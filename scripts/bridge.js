import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { pathToFileURL } from 'node:url';

const ids = ['apple-reminders','apple-mail','apple-calendar'];
const root = path.resolve(import.meta.dirname,'..');
const repository = 'tader/switchboard-plugin-macos';

export function declaration(id) {
  const bridge = id === 'apple-mail' ? {account:true} : {};
  const grant = action => ({type:'program',name:id,repository,actions:[action],bridge});
  return {version:1, required:[grant('read')], optional:[
    {feature:'write',reason:id === 'apple-mail' ? 'Save drafts, update flags and move messages.' : 'Create, edit and delete items.',grants:[grant('write')]},
    ...(id === 'apple-mail' ? [{feature:'send',reason:'Send new messages and replies from the selected account.',grants:[grant('send')]}] : []),
  ]};
}

export async function reference(id) {
  const app = await import('../plugins/'+id+'/index.'+(id==='apple-reminders'?'ts':'js'));
  const {openapi,info,paths,components} = structuredClone(app.openapi);
  for (const resource of Object.values(paths)) {
    const common = resource.parameters;
    delete resource.parameters;
    for (const op of Object.values(resource)) {
      if (common) op.parameters=[...common,...op.parameters??[]];
      delete op.responses;
      const json=op.requestBody?.content?.['application/json'];
      if (json?.schema.$ref) json.schema=components.schemas[json.schema.$ref.split('/').pop()];
    }
  }
  return {openapi,info,paths};
}

async function sync(id) {
  const dir=path.join(root,'plugins',id);
  const manifest=JSON.parse(await fs.readFile(path.join(dir,'plugin.json')));
  const save=(file,data)=>fs.writeFile(path.join(dir,file),JSON.stringify(data,null,2)+'\n');
  await save('plugin.json',{...manifest,main:'isolated.js',apiReference:'openapi.json',permissions:declaration(id)});
  await save('openapi.json',await reference(id));
  await fs.writeFile(path.join(dir,'isolated.js'),`export default function describe(_ctx, args) {
  if (args.action !== 'describe') throw new Error('Unsupported operation');
  return { name: ${JSON.stringify(manifest.name)} };
}
`);
}

export async function prepare(id, destination, binary, owner, actions) {
  if (!ids.includes(id) || !owner || !actions.includes('read') ||
    !actions.every(a=>['read','write',...(id==='apple-mail'?['send']:[])].includes(a))) throw Error('Invalid local program decision.');
  const source=path.join(root,'plugins',id);
  await fs.mkdir(destination,{mode:0o700});
  const directory=await fs.realpath(destination);
  const hashes={};
  async function add(name,buffer,mode=0o600) {
    await fs.writeFile(path.join(directory,name),buffer,{flag:'wx',mode});
    hashes[name]=createHash('sha256').update(buffer).digest('hex');
  }
  await fs.mkdir(path.join(directory,'lib'),{mode:0o700});
  await add('package.json','{"type":"module"}');
  await add('entry.mjs',await fs.readFile(path.join(root,'shared/bridge.mjs')));
  await add('helper',await fs.readFile(binary),0o700);
  await add('lib/runtime.js',await fs.readFile(path.join(root,'shared/runtime.js')));
  const reminder = id==='apple-reminders';
  const adapter=await fs.readFile(path.join(source,reminder?'index.ts':'index.js'),'utf8');
  await add('adapter.js',reminder?stripTypeScriptTypes(adapter):adapter);
  if (!reminder) {
    const file=id==='apple-mail'?'mail.js':'recurrence.js';
    await add(file,await fs.readFile(path.join(source,file)));
  }
  const sha256=createHash('sha256').update(JSON.stringify(Object.keys(hashes).sort().map(key=>[key,hashes[key]]))).digest('hex');
  return {plugin:id,user:owner,source:repository+'/plugins/'+id,name:id,repository,directory,sha256,actions,allowUnrestrictedProcess:true};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if (process.argv[2]==='--sync') for (const id of ids) await sync(id);
  else {
    if (process.platform!=='darwin') throw Error('Requires macOS.');
    const [id,destination,owner,...actions]=process.argv.slice(2);
    if(!ids.includes(id) || !destination || !owner) throw Error('Expected plugin ID, new directory, user ID and actions.');
    const binary=path.join(root,'.build',id,id+'-helper');
    console.log(JSON.stringify(await prepare(id,destination,binary,owner,actions),null,2));
  }
}
