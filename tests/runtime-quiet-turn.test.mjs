// SPEEDNAV(요청 #4488): 차례 — 화면 요청이 먼저, 뒤에서 하는 요청(back)은 조용해진 뒤(app/runtime-client.js quiet).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
function boot(ms = 120) {
  const sent = [], listeners = {};
  const store = {kptu_collab_session_v1: JSON.stringify({access_token: 'a', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: {id: 'u'}})};
  const localStorage = {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; }, key: () => null, length: 0};
  const window = {addEventListener: (t, f) => (listeners[t] ||= []).push(f), dispatchEvent: () => true};
  const fetch = (url, {signal}) => new Promise((ok, no) => {
    sent.push({path: new URL(url).pathname, at: performance.now()});
    const timer = setTimeout(() => ok(new Response('[]', {status: 200})), ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); no(Object.assign(new Error('x'), {name: 'AbortError'})); });
  });
  vm.runInNewContext(readFileSync(new URL('../app/runtime-client.js', import.meta.url), 'utf8'), {window, localStorage, fetch, performance, URL, URLSearchParams, AbortController, FormData, Blob, CustomEvent: class {}, setTimeout, clearTimeout, console});
  return {rt: window.KPTURuntime, sent, go: () => listeners['kptu:view-changed'].forEach(f => f({detail: {}}))};
}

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
