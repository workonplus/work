import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createGoogleTask} from '../app/quick-save.js';

function runtime(ownerAfterRefresh='owner-a'){
  const rows=new Map(),calls=[];
  const localStorage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k),get length(){return rows.size},key:i=>[...rows.keys()][i]};
  const window={dispatchEvent(){}};
  const session={access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'owner-a'}};
  const fetch=async(url,options)=>{const path=new URL(url).pathname;calls.push({path,body:JSON.parse(options.body||'null')});
    if(path==='/auth/v1/token')return new Response(JSON.stringify({...session,user:{id:ownerAfterRefresh},access_token:'synthetic-next',refresh_token:'synthetic-next-refresh'}),{status:200});
    const count=calls.filter(c=>c.path.endsWith('google-tasks')).length;
    return new Response(JSON.stringify(count===1?{message:'expired'}:{ok:true,task:{id:'task-confirmed'}}),{status:count===1?401:200});
  };
  vm.runInNewContext(readFileSync(new URL('../app/runtime-client.js',import.meta.url),'utf8'),{window,localStorage,fetch,performance,URL,URLSearchParams,AbortController,FormData,CustomEvent:class{},setTimeout,clearTimeout,console});
  window.KPTURuntime.session.write(session);return{rt:window.KPTURuntime,calls};
}
test('quick create binds a 401 retry to its submitted authentication epoch',async()=>{
  const {rt,calls}=runtime('owner-b'),expectedSessionEpoch=rt.session.epoch();
  await assert.rejects(createGoogleTask({title:'원래 입력',links:[{project_id:'project-a'}],expectedSessionEpoch},rt),e=>e.code==='session_changed');
  assert.equal(calls.filter(c=>c.path.endsWith('google-tasks')).length,1);
  assert.equal(calls.filter(c=>c.path==='/auth/v1/token').length,1);
  assert.equal(Object.hasOwn(calls[0].body,'expectedSessionEpoch'),false);
});
test('same-owner token refresh keeps the bound quick create retry available',async()=>{
  const {rt,calls}=runtime(),expectedSessionEpoch=rt.session.epoch();
  const data=await createGoogleTask({title:'유지할 입력',due:'2026-10-07',expectedSessionEpoch},rt);
  assert.equal(data.task.id,'task-confirmed');assert.equal(calls.filter(c=>c.path.endsWith('google-tasks')).length,2);
  assert.deepEqual(calls[0].body,{action:'create',task_id:null,title:'유지할 입력',notes:'',due:'2026-10-07',links:[]});
});
test('project update saves the same row shape as the project screen progress input',async()=>{
  const {saveProjectProgress}=await import('../app/quick-save.js');const sent=[];
  await saveProjectProgress({project_id:'project-a',raw_text:'내용',created_by:'owner-a'},{api:(path,options)=>{sent.push({path,options});return Promise.resolve([]);}});
  assert.equal(sent[0].path,'/rest/v1/app_project_progress_updates');assert.equal(sent[0].options.method,'POST');
  const {effective_on,id,...rest}=sent[0].options.body;assert.match(id,/^[0-9a-f-]{36}$/); // 앱 점검 04: 새 줄 id는 화면이 정한다
 
  assert.deepEqual(rest,{project_id:'project-a',workstream_id:null,author_id:'owner-a',status_label:null,summary:'내용',next_step:null,metadata:{}});
  assert.match(effective_on,/^\d{4}-\d{2}-\d{2}$/);
});

// SPEEDNAV(요청 #4488): 차례 — 화면 요청이 먼저, 뒤에서 하는 요청(back)은 조용해진 뒤(app/runtime-client.js quiet).
const sleep = ms => new Promise(r => setTimeout(r, ms));
function boot(ms = 120, setTimeout = globalThis.setTimeout) {
  const sent = [], listeners = {}, rows = new Map();
  const localStorage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k),get length(){return rows.size},key:i=>[...rows.keys()][i]};
  const window = {addEventListener: (t, f) => (listeners[t] ||= []).push(f), dispatchEvent: () => true};
  const fetch = (url, {signal}) => new Promise((ok, no) => {
    sent.push({path: new URL(url).pathname, at: performance.now()});
    const timer = setTimeout(() => ok(new Response('[]', {status: 200})), ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); no(Object.assign(new Error('x'), {name: 'AbortError'})); });
  });
  vm.runInNewContext(readFileSync(new URL('../app/runtime-client.js',import.meta.url),'utf8'),{window,localStorage,fetch,performance,URL,URLSearchParams,AbortController,FormData,CustomEvent:class{},setTimeout,clearTimeout,console});
  window.KPTURuntime.session.write({access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: 'owner-a'}});
  return {rt: window.KPTURuntime, sent, go: () => listeners['kptu:view-changed'].forEach(f => f({detail: {}}))};
}

test('오래 걸리는 화면 요청을 기다리는 동안 되풀이해 깨지 않는다(끝나면 바로 이어 간다)', async () => {
  let woke = 0;
  const {rt, sent} = boot(1500, (f, ms) => setTimeout(() => { if (ms !== 1500) woke++; f(); }, ms)); // 1500 = 흉내 서버의 답
  const slow = rt.api('/rest/v1/slow'), t = performance.now();
  await rt.api('/functions/v1/sync', {method: 'POST', body: {}, singleFlight: false, back: true}); await slow;
  assert.deepEqual(sent.map(x => x.path), ['/rest/v1/slow', '/functions/v1/sync']);
  assert.ok(sent[1].at - t < 2300, `끝난 뒤 ${Math.round(sent[1].at - t)}ms에 감`);
  assert.ok(woke <= 3, `깬 수 ${woke}`);
});

test('뒤에서 하는 요청은 화면 요청이 모두 끝나 조용해진 뒤에 간다', async () => {
  const {rt, sent} = boot();
  const back = rt.api('/functions/v1/sync', {method: 'POST', body: {}, singleFlight: false, back: true});
  const first = rt.api('/rest/v1/one');
  await first; await rt.api('/rest/v1/two'); const done = performance.now();
  await back;
  assert.deepEqual(sent.map(x => x.path), ['/rest/v1/one', '/rest/v1/two', '/functions/v1/sync']);
  assert.ok(sent[2].at - done >= 250, '마지막 화면 요청 뒤 잠깐 더 조용할 때까지');
});
test('화면을 옮기면 뒤 요청은 새 화면 요청까지 기다린다', async () => {
  const {rt, sent, go} = boot();
  await rt.api('/rest/v1/one');
  const back = rt.api('/functions/v1/sync', {method: 'POST', body: {}, singleFlight: false, back: true});
  await sleep(150); go(); await sleep(150);
  await rt.api('/rest/v1/next'); await back;
  assert.deepEqual(sent.map(x => x.path), ['/rest/v1/one', '/rest/v1/next', '/functions/v1/sync']);
});
test('signal로 거둔 요청은 시간 초과가 아니라 aborted로 끝난다', async () => {
  const {rt} = boot(500), stop = new AbortController();
  const p = rt.api('/functions/v1/photos', {method: 'POST', body: {}, singleFlight: false, signal: stop.signal});
  await sleep(50); stop.abort();
  await assert.rejects(p, e => e.code === 'aborted');
});
// 요청 4823: 미리 보낸 읽기(prefetch)가 시간 초과면 그대로 실패로 넘긴다(같은 요청을 또 끝까지 기다리지 않음). 다른 실패는 전처럼 새로 읽는다.
test('미리 보낸 읽기의 시간 초과는 다시 보내지 않고, 그 뒤 다시 물으면 새로 읽는다', async () => {
  const {rt, sent} = boot(400), path = '/functions/v1/google-calendar?action=events';
  rt.config.timeoutMs = 100;
  rt.prefetch(path);
  await assert.rejects(rt.api(path), e => e.code === 'timeout');
  assert.equal(sent.length, 1);
  rt.config.timeoutMs = 2000;
  assert.equal((await rt.api(path)).length, 0);
  assert.equal(sent.length, 2);
});

// 요청 5206번: 반복 일정의 한 회차를 열 때 묶음 전체에 건 사업영역(묶음 id 줄)도 함께 읽는다. 반복이 아닌 일정은 주소가 지금 그대로다.
test('eventAreaRows: 회차 id와 묶음 id의 줄을 함께 읽고, 묶음 id가 없으면 지금 주소 그대로',async()=>{
  const {eventAreaRows}=await import('../app/quick-save.js');
  const seen=[],rt={api:async url=>{seen.push(url);return [{id:'row-1',project_id:'p-1'},{id:'',project_id:'x'}]}};
  assert.deepEqual(await eventAreaRows('one',rt),[{id:'row-1',project_id:'p-1'}]);
  assert.equal(seen[0],'/rest/v1/app_project_milestones?google_event_id=eq.one&select=id,project_id');
  await eventAreaRows('ser_20261021T010000Z',rt,{seriesId:'ser'});
  assert.equal(decodeURIComponent(seen[1]),'/rest/v1/app_project_milestones?google_event_id=in.("ser_20261021T010000Z","ser")&select=id,project_id');
  await eventAreaRows('ser',rt,{seriesId:'ser'});
  assert.equal(seen[2],'/rest/v1/app_project_milestones?google_event_id=eq.ser&select=id,project_id');
});
