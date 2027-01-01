import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {dirname, resolve,normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const read=path=>readFileSync(resolve(root,path),'utf8');

function loadedAppScripts(){
  const found=new Set(),queue=[];
  const html=read('app/index.html');
  for(const match of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["'](\.\/[^"']+\.js(?:\?[^"']*)?)["'][^>]*>/g))queue.push(`app/${match[1]}`);
  while(queue.length){
    const path=normalize(queue.shift().split('?')[0]); // 부른 파일의 폴더를 기준으로 따라간다(app/study/ 안의 './'·'../' 포함)
    if(found.has(path))continue;
    found.add(path);
    const source=read(path);
    for(const match of source.matchAll(/\b(?:import|module)\s*\(\s*["'](\.{1,2}\/[^"']+\.js(?:\?[^"']*)?)["']/g))queue.push(`${dirname(path)}/${match[1]}`);
  }
  return found;
}

function callEnd(source,opening){
  let depth=0,quote='';
  for(let i=opening;i<source.length;i++){
    const char=source[i];
    if(quote){
      if(char==='\\'){i++;continue}
      if(char===quote)quote='';
      continue;
    }
    if(char==='\''||char==='"'||char==='`'){quote=char;continue}
    if(char==='(')depth++;
    if(char===')'&&!--depth)return i+1;
  }
  throw new Error('Unclosed API call');
}

function appTasksWrites(source){
  const writes=[];
  // Direct REST calls, including multiline options and template literal URLs.
  for(const match of source.matchAll(/\b[A-Za-z_$][\w$]*\s*\(\s*["'`]\/rest\/v1\/app_tasks\b/g)){
    const opening=source.indexOf('(',match.index);
    const call=source.slice(opening,callEnd(source,opening));
    if(/\bmethod\s*:\s*["'`](?:POST|PATCH|DELETE)["'`]/i.test(call))writes.push(source.slice(0,match.index).split('\n').length);
  }
  // Supabase query-builder writes use the table name without a REST URL.
  for(const match of source.matchAll(/\.from\s*\(\s*["'`]app_tasks["'`]\s*\)\s*\.\s*(?:insert|update|delete|upsert)\s*\(/g)){
    writes.push(source.slice(0,match.index).split('\n').length);
  }
  return writes;
}

test('write detector catches REST and query-builder operations',()=>{
  for(const method of ['POST','PATCH','DELETE']){
    assert.deepEqual(appTasksWrites(`api('/rest/v1/app_tasks', {\n method: '${method}'\n})`),[1]);
  }
  for(const method of ['insert','update','delete','upsert']){
    assert.deepEqual(appTasksWrites(`db.from('app_tasks').${method}({})`),[1]);
  }
  assert.deepEqual(appTasksWrites("api('/rest/v1/app_tasks?select=id')"),[]);
});

test('app files reachable from the live loader do not write app_tasks',()=>{
  const loaded=loadedAppScripts();
  assert.ok(loaded.has('app/project-system-v3.js'));
  assert.ok(loaded.has('app/team.js'));
  // 앱 점검 08: 로더에 없던 옛 파일 둘은 지웠다 — 되살아나지 않는다.
  for(const removed of ['task-layout.js','workflow-ai-v3.js']){
    assert.ok(!loaded.has(`app/${removed}`)&&!existsSync(`app/${removed}`),`${removed} is removed`);
  }
  assert.ok([...loaded].every(path=>!path.startsWith('app/legacy/')),'legacy modules stay outside the live loader');
  const violations=[...loaded].flatMap(path=>appTasksWrites(read(path)).map(line=>`${path}:${line}`));
  assert.deepEqual(violations,[]);
});

test('app files reachable from the live loader have no app_tasks references',()=>{
  const violations=[...loadedAppScripts()].filter(path=>/\bapp_tasks\b/.test(read(path)));
  assert.deepEqual(violations,[]);
});
