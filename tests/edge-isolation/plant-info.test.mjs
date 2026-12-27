import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,mkdir,rm,realpath,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

// Analyze and bundle the actual deployment artifact; never serve/run or deploy it.
// 식물 정보 채우기(요청 4910번): 실제 배포 묶음을 형 검사·묶기만 한다. 실행·배포·AI 호출은 하지 않는다.
test('real plant-info graph checks/bundles with functions-only sources',{timeout:120000},async()=>{
 const isolated=await mkdtemp(join(tmpdir(),'plant-info-isolation-'));
 try{
  const functions=join(isolated,'supabase','functions');await mkdir(dirname(functions),{recursive:true});
  await cp(new URL('../../supabase/functions',import.meta.url),functions,{recursive:true,verbatimSymlinks:true});
  const entry=join(functions,'plant-info','index.ts');
  const run=args=>{const r=spawnSync(process.env.DENO_BIN||'deno',args,{cwd:isolated,encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});if(r.error)throw r.error;assert.equal(r.status,0,r.stderr);return r.stdout;};
  const graph=JSON.parse(run(['info','--no-config','--json',entry])),local=[];
  for(const module of graph.modules){
   if(!module.specifier.startsWith('file:'))continue;
   const file=fileURLToPath(module.specifier),path=relative(functions,await realpath(file));
   assert.ok(path!=='..'&&!path.startsWith('..'+sep)&&!isAbsolute(path),'import outside deployment artifact');
   local.push(relative(functions,file).split(sep).join('/'));
  }
  // ai-assist 파일은 묶음에 들어오지 않는다(공용 AI 길만 같이 씀).
  assert.deepEqual(local.sort(),['_shared/ai-daily-usage.mjs','_shared/ai-features.mjs','_shared/ai-model.ts','_shared/ai-prices.mjs','_shared/ai-user-cap.mjs','_shared/bounded-json.mjs','_shared/delegated-token-guard.mjs','_shared/openai-responses.ts','_shared/web-cors.ts','plant-info/handler.ts','plant-info/index.ts','plant-info/model.mjs']);
  run(['check','--no-config',entry]);const bundle=join(isolated,'plant-info.bundle.js');run(['bundle','--no-config',entry,'--output',bundle]);assert.ok((await stat(bundle)).size>0);
 }finally{await rm(isolated,{recursive:true,force:true});}
});
