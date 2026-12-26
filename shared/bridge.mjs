import { createHash } from 'node:crypto';
import path from 'node:path';
import { Ledger, object, runHelper, pageResult } from './lib/runtime.js';
import * as app from './adapter.js';

function reminders(method, url, body) {
  const match = url.pathname.match(/^\/reminders\/([^/]+)$/);
  if (method === 'GET' && ['/lists','/reminders'].includes(url.pathname)) {
    const page = app.pagination(url);
    const filters = url.pathname === '/lists' ? {} : app.reminderFilters(url);
    return { input: { operation:url.pathname === '/lists' ? 'lists' : 'list', ...filters, offset:page.offset, limit:page.limit }, page };
  }
  if (method === 'POST' && url.pathname === '/reminders') return { input: { ...object(body), operation:'create' } };
  if (match && ['GET','PATCH','DELETE'].includes(method)) {
    const operation = { GET:'get', PATCH:'update', DELETE:'delete' }[method];
    return { input:{ ...(method === 'PATCH' ? object(body) : {}), operation, id:decodeURIComponent(match[1]) } };
  }
}

async function invoke(request) {
  const definition = app.definition;
  const { operation, account, scope, method, actions, body } = request;
  const args = definition?.helperArgs?.({dir:import.meta.dirname}) ?? [];
  const native = input => runHelper(path.join(import.meta.dirname,'helper'), input, { args });
  if (!actions.includes('read')) return {status:403,body:{error:'Read access required.'}};
  if (operation === 'connect') {
    const result = await native(definition?.connectInput({ email:account }) ?? {operation:'authorize'});
    if (result.status !== 200) return result;
    return { status:200, body:definition?.connected(result.body) ??
      {scope:{local:true},account:{id:'local',label:'Reminders on this Mac'}} };
  }
  if (operation !== 'request' || !request.path.startsWith('/') || request.path.startsWith('//'))
    return {status:400,body:{error:'Invalid local request.'}};
  if (definition) definition.validateScope(scope);
  else if (scope.local !== true) return {status:403,body:{error:'Invalid local scope.'}};
  const url = new URL(request.path,'https://local.invalid');
  const route = (definition?.route ?? reminders)(method,url,body,scope);
  if (!route) return {status:404,body:{error:'Unknown operation.'}};
  const action = method === 'GET' ? 'read' : ['send','reply'].includes(route.input.operation) ? 'send' : 'write';
  if (!actions.includes(action)) return {status:403,body:{error:'Missing '+action+' permission.'}};
  const execute = () => native(definition ? {...route.input,scope} : route.input);
  const filename = createHash('sha256').update(JSON.stringify(scope)).digest('hex');
  const result = route.idempotencyKey
    ? await new Ledger(path.join(process.argv[2],'ledgers',filename+'.json')).run(route.idempotencyKey,[scope,route.input],execute)
    : await execute();
  if (route.page && result.status === 200) result.body = (definition ? pageResult : app.pageResult)(result.body,route.page.fingerprint);
  return result;
}
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
try {
  process.stdout.write(JSON.stringify(await invoke(JSON.parse(Buffer.concat(chunks).toString()))));
} catch (error) {
  const known = typeof error.code === 'string' && Number.isInteger(error.status);
  process.stdout.write(JSON.stringify({status:known ? error.status : 400,body:{error:{
    code:known ? error.code : 'invalid_request',message:known ? error.message : 'Check input and native permission before retrying.',
  }}}));
}
