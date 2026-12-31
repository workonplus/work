import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,mkdir,rm,realpath,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

// TGSEND PR3: 실제 배포 묶음(GramJS 판 고정 포함)을 형 검사·묶기만 한다. 실행·배포·텔레그램 접속은 하지 않는다.
test('real tg-send graph checks/bundles with functions-only sources and the pinned GramJS',{timeout:180000},async()=>{
 const isolated=await mkdtemp(join(tmpdir(),'tg-send-isolation-'));
 try{
  const functions=join(isolated,'supabase','functions');await mkdir(dirname(functions),{recursive:true});
  await cp(new URL('../../supabase/functions',import.meta.url),functions,{recursive:true,verbatimSymlinks:true});
  const entry=join(functions,'tg-send','index.ts');
  const run=args=>{const r=spawnSync(process.env.DENO_BIN||'deno',args,{cwd:isolated,encoding:'utf8',timeout:150000,maxBuffer:32*1024*1024});if(r.error)throw r.error;assert.equal(r.status,0,r.stderr);return r.stdout;};
  const graph=JSON.parse(run(['info','--no-config','--json',entry])),local=[],npm=new Set();
  for(const module of graph.modules){
   if(module.specifier.startsWith('npm:'))npm.add(module.specifier);
   if(!module.specifier.startsWith('file:'))continue;
   const file=fileURLToPath(module.specifier),path=relative(functions,await realpath(file));
   assert.ok(path!=='..'&&!path.startsWith('..'+sep)&&!isAbsolute(path),'import outside deployment artifact');
   local.push(relative(functions,file).split(sep).join('/'));
  }
  // TGSEND-CONN: GramJS는 Node 판 2.26.22만(2.26.21은 TCP 소켓이 빈 껍데기인 브라우저 판).
  const gram=[...npm].filter(s=>/^npm:\/?telegram@/.test(s));assert.ok(gram.length>0,'GramJS not in graph');
  assert.deepEqual(gram.filter(s=>!/^npm:\/?telegram@2\.26\.22(\/|$)/.test(s)),[]);
  assert.deepEqual(local.sort(),['_shared/app-folders.mjs','_shared/bounded-json.mjs','_shared/brand-folders.mjs','_shared/cron-key.ts','_shared/delegated-token-guard.mjs','_shared/drive-photo.ts','_shared/drive-trash.ts','_shared/drive-upload.ts','_shared/fcm-send.ts','_shared/google-oauth-clients.mjs','_shared/slim-gate.mjs','_shared/web-cors.ts','_shared/workspace-drive-token.ts','tg-send/files.ts','tg-send/handler.ts','tg-send/index.ts','tg-send/notify.ts','tg-send/telegram.ts']);
  run(['check','--no-config',entry]);const bundle=join(isolated,'tg-send.bundle.js');run(['bundle','--no-config',entry,'--output',bundle]);
  const size=(await stat(bundle)).size;assert.ok(size>0&&size<20*1024*1024,`bundle ${size}`);
 }finally{await rm(isolated,{recursive:true,force:true});}
});
