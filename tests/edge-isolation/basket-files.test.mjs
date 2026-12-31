import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,mkdir,rm,realpath,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

// Analyze and bundle the actual deployment artifact; never serve/run or deploy it.
test('real basket-files OCR and upload graph checks/bundles with functions-only sources',{timeout:120000},async()=>{
 const isolated=await mkdtemp(join(tmpdir(),'basket-files-isolation-'));
 try{
  const functions=join(isolated,'supabase','functions');await mkdir(dirname(functions),{recursive:true});
  await cp(new URL('../../supabase/functions',import.meta.url),functions,{recursive:true,verbatimSymlinks:true});
  const entry=join(functions,'basket-files','index.ts');
  const run=args=>{const r=spawnSync(process.env.DENO_BIN||'deno',args,{cwd:isolated,encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});if(r.error)throw r.error;assert.equal(r.status,0,r.stderr);return r.stdout;};
  const graph=JSON.parse(run(['info','--no-config','--json',entry])),local=[];
  for(const module of graph.modules){
   if(!module.specifier.startsWith('file:'))continue;
   const file=fileURLToPath(module.specifier),path=relative(functions,await realpath(file));
   assert.ok(path!=='..'&&!path.startsWith('..'+sep)&&!isAbsolute(path),'import outside deployment artifact');
   local.push(relative(functions,file).split(sep).join('/'));
  }
  assert.deepEqual(local.sort(),['_shared/app-folders.mjs','_shared/basket-ocr-text.mjs','_shared/brand-folders.mjs','_shared/delegated-token-guard.mjs','_shared/drive-ocr.ts','_shared/drive-photo.ts','_shared/drive-trash.ts','_shared/drive-upload.ts','_shared/google-oauth-clients.mjs','_shared/jpeg-exif.ts','_shared/library-file-name.mjs','_shared/multipart.ts','_shared/slim-gate.mjs','_shared/tg-bot/life-app-copies.mjs','_shared/web-cors.ts','_shared/workspace-drive-token.ts','basket-files/attach-common.ts','basket-files/handler.ts','basket-files/index.ts','basket-files/mcp-attach.ts','basket-files/mcp-library.ts','basket-files/mcp-life.ts','basket-files/mcp-photo.ts','basket-files/note-delete.ts','basket-files/ocr.ts','basket-files/photo-prune.ts','basket-files/photo.ts']);
  run(['check','--no-config',entry]);const bundle=join(isolated,'basket-files.bundle.js');run(['bundle','--no-config',entry,'--output',bundle]);assert.ok((await stat(bundle)).size>0);
 }finally{await rm(isolated,{recursive:true,force:true});}
});
