import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {declaration,reference,prepare} from '../scripts/bridge.js';

const ids=['apple-mail','apple-calendar','apple-reminders'];
const paths=['/mailboxes','/calendars','/lists'];
const owner='sample';
const root=mkdtempSync(join(tmpdir(),'local-bridge-'));
test.after(()=>rmSync(root,{recursive:true,force:true}));
const binary=join(root,'fake');
writeFileSync(binary,'#!'+process.execPath+'\n'+`
  let bytes='';
  process.stdin.on('data',chunk=>{bytes+=chunk});
  process.stdin.on('end',()=>{
    const input=JSON.parse(bytes);
    const body=input.operation==='authorize'?{name:'Sample',scope:{email:input.email,accountId:'one'}}:{items:[input.operation]};
    process.stdout.write(JSON.stringify({status:200,body}));
  });
`);
const draft={to:['reader@example.org'],subject:'sample',text:'fixture',idempotencyKey:'test-only-key'};
for(const [index,id] of ids.entries())test(id+' only invokes native operations after approval',async()=>{
  const descriptor=JSON.parse(readFileSync('plugins/'+id+'/plugin.json'));
  assert.deepEqual(descriptor.permissions,declaration(id));
  assert.deepEqual(JSON.parse(readFileSync('plugins/'+id+'/openapi.json')),await reference(id));
  const folder=join(root,id);
  const state=join(root,id+'-data');
  const decision=await prepare(id,folder,binary,owner,['read']);
  assert.match(decision.sha256,/^[a-f0-9]{64}$/);
  const send=request=>{
    const child=spawnSync(process.execPath,[join(folder,'entry.mjs'),state],{input:JSON.stringify(request),encoding:'utf8'});
    assert.equal(child.status,0,child.stderr);
    return JSON.parse(child.stdout);
  };
  const signed=send({operation:'connect',account:'owner@example.org',actions:['read']});
  assert.equal(signed.status,200);
  const base={operation:'request',scope:signed.body.scope,actions:['read']};
  const get=send({...base,path:paths[index],method:'GET'});
  assert.equal(get.status,200);
  assert.equal(get.body.items.length,1);
  if(index===0){
    const mail={...base,path:'/messages/send',method:'POST',body:draft,actions:['read','write']};
    assert.equal(send(mail).status,403);
    const allowed={...mail,actions:['read','send']};
    assert.equal(send(allowed).status,200);
    assert.equal(send(allowed).body.replayed,true);
    assert.equal(send({...allowed,path:'/drafts'}).status,403);
  } else {
    const remove={...base,path:index===1?'/events':'/reminders',method:'POST',body:index===1?
      {title:'sample',startDate:'2026-03-04T10:00:00Z',endDate:'2026-03-04T11:00:00Z',idempotencyKey:'test-only-key'}:{title:'sample'}};
    assert.equal(send(remove).status,403);
    assert.equal(send({...remove,actions:['read','write']}).status,200);
  }
});

test('host checks helper, imported modules and owner at each invocation',{skip:!process.env.SWITCHBOARD_CORE},async t=>{
  process.env.SWITCHBOARD_DATA_DIR=join(root,'host');
  mkdirSync(process.env.SWITCHBOARD_DATA_DIR);
  const load=(file)=>import(pathToFileURL(resolve(process.env.SWITCHBOARD_CORE, 'server',file+'.ts')).href);
  const db=await load('db');
  const {initKey}=await load('crypto');
  initKey(); db.initDb();
  t.after(()=>db.db.close());
  const {approve,isolatedPackage,saveDecision}=await load('plugins/sandbox/approval');
  const {isolatedInstance,localDispatch}=await load('plugins/sandbox/instance');
  const {bridgeOwners}=await load('plugins/sandbox/program-bridge');
  for(const [index,id] of ids.entries()){
    const dir=resolve('plugins',id);
    const manifest=JSON.parse(readFileSync(join(dir,'plugin.json')));
    const folder=join(root,id+'-host');
    const entry=await prepare(id,folder,binary,owner,['read']);
    const source={type:'github',repo:entry.repository,path:'plugins/'+id,commit:'a'.repeat(40)};
    const pkg=isolatedPackage(dir,manifest,source);
    saveDecision(id,approve(pkg,'admin',[]));
    const plugin=await isolatedInstance({id,manifest,dir,source,enabled:true});
    t.after(()=>plugin.dispose());
    const [service]=plugin.services;
    const [method]=service.authMethods;
    const args={config:index===0?{account:'owner@example.org'}:{}};
    bridgeOwners.set(args,owner);
    const policy=join(process.env.SWITCHBOARD_DATA_DIR,'isolated-private','plugin-resources.json');
    writeFileSync(policy,JSON.stringify({bridges:[entry]}));
    const {config,credentials}=await method.connect(args);
    const run=user=>localDispatch.get(service)(new URL('https://isolated.invalid'+paths[index]),'GET',undefined,
      {user,connection:'test',session:credentials.session,values:config});
    await assert.rejects(run('other'));
    assert.equal((await run(owner)).status,200);
    writeFileSync(join(folder,'lib','runtime.js'),'changed');
    await assert.rejects(run(owner));
  }
});
