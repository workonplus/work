// 요청 5426: 표 읽기의 여벌(app/runtime-client.js withSpare) — 읽기 하나가 서버 줄에서 막히거나 한 번 실패해도 그 답을 기다리는 화면이 함께 멈추지 않는다.
// 쓰기는 두 번 보내지 않고, 늦어서 겹쳐 보내는 여벌은 앱 전체에 두 개까지.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const SPARE = 3000, LIMIT = 15000;
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise(done => setImmediate(done)); };
function boot(t) {
  t.mock.timers.enable({apis: ['setTimeout']});
  const sent = [], rows = new Map();
  const deviceStore = {getItem: k => rows.get(k) ?? null, setItem: (k, v) => rows.set(k, v), removeItem: k => rows.delete(k), get length() { return rows.size; }, key: i => [...rows.keys()][i]};
  const window = {addEventListener() {}, dispatchEvent: () => true};
  const fetch = (url, {method = 'GET', signal}) => new Promise((ok, no) => {
    const u = new URL(url), row = {path: u.pathname, method, aborted: false, reply: (status, body) => ok(new Response(JSON.stringify(body), {status})), drop: () => no(new TypeError('fetch failed'))};
    sent.push(row);
    signal.addEventListener('abort', () => { row.aborted = true; no(Object.assign(new Error('x'), {name: 'AbortError'})); });
  });
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  vm.runInNewContext(readFileSync(new URL('../app/runtime-client.js', import.meta.url), 'utf8'), {window, ['local' + 'Storage']: deviceStore, fetch, performance, URL, URLSearchParams, AbortController, FormData, CustomEvent, Response, TextEncoder, crypto, location: {href: 'https://example.com/app/', origin: 'https://example.com', pathname: '/app/', search: '', hash: ''}, history: {replaceState() {}}, setTimeout: (...a) => globalThis.setTimeout(...a), clearTimeout: (...a) => globalThis.clearTimeout(...a), console, document: undefined});
  const rt = window.KPTURuntime;
  rt.session.write({access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: 'owner-a'}});
  const call = (path, options) => { const p = rt.api(path, options); p.catch(() => {}); return p; };
  return {rt, sent, call, tick: async ms => { t.mock.timers.tick(ms); await flush(); }};
}

test('제때 온 읽기는 한 번만 보낸다', async t => {
  const {sent, call, tick} = boot(t);
  const got = call('/rest/v1/a'); await flush();
  sent[0].reply(200, [1]);
  assert.deepEqual([...await got], [1]);
  await tick(LIMIT);
  assert.equal(sent.length, 1);
});
test('답이 늦으면 여벌을 하나 더 보내 먼저 온 답을 쓰고 남은 것은 거둔다', async t => {
  const {sent, call, tick} = boot(t);
  const got = call('/rest/v1/a'); await flush();
  await tick(SPARE - 1); assert.equal(sent.length, 1);
  await tick(1); assert.equal(sent.length, 2);
  sent[1].reply(200, ['여벌']);
  assert.deepEqual([...await got], ['여벌']);
  assert.equal(sent[0].aborted, true);
  assert.equal(sent[1].aborted, false);
});
test('연결 끊김·5xx는 바로 한 번 더, 두 번째도 실패하면 그대로 실패(끝없이 되풀이하지 않는다)', async t => {
  const {sent, call} = boot(t);
  const good = call('/rest/v1/a'); await flush();
  sent[0].reply(500, {message: 'canceling statement due to statement timeout'}); await flush();
  assert.equal(sent.length, 2);
  sent[1].reply(200, ['다시']);
  assert.deepEqual([...await good], ['다시']);
  const bad = call('/rest/v1/b'); await flush();
  sent[2].drop(); await flush();
  assert.equal(sent.length, 4);
  sent[3].reply(503, {message: 'x'});
  await assert.rejects(bad, e => e.status === 503);
  assert.equal(sent.length, 4);
});
test('4xx는 다시 보내지 않는다', async t => {
  const {sent, call, tick} = boot(t);
  const got = call('/rest/v1/a'); await flush();
  sent[0].reply(400, {message: 'x'});
  await assert.rejects(got, e => e.status === 400);
  await tick(LIMIT);
  assert.equal(sent.length, 1);
});
test('쓰기와 서버 함수는 늦어도 두 번 보내지 않는다', async t => {
  const {sent, call, tick} = boot(t);
  call('/rest/v1/a', {method: 'POST', body: {x: 1}}); call('/functions/v1/google-tasks');
  call('/rest/v1/rpc/app_input_draft_drop', {method: 'POST', readOnly: true, body: {y: 1}}); await flush(); // readOnly = '저장됨'을 알리지 않는 표시일 뿐, 쓰기일 수 있다
  await tick(SPARE * 2);
  assert.deepEqual(sent.map(r => r.path), ['/rest/v1/a', '/functions/v1/google-tasks', '/rest/v1/rpc/app_input_draft_drop']);
});
test('늦어서 겹쳐 보내는 여벌은 한꺼번에 두 개까지, 기다리는 한도는 그대로 15초', async t => {
  const {sent, call, tick} = boot(t);
  const all = ['a', 'b', 'c', 'd'].map(x => call('/rest/v1/' + x)); await flush();
  await tick(SPARE);
  assert.equal(sent.length, 4 + 2);
  await tick(LIMIT - SPARE);
  for (const one of all) await assert.rejects(one, e => e.code === 'timeout');
  assert.ok(sent.every(r => r.aborted));
});
test('화면을 떠나 거둔 읽기는 여벌까지 함께 거두고 다시 보내지 않는다', async t => {
  const {sent, call, tick} = boot(t);
  const leave = new AbortController(), got = call('/rest/v1/a', {signal: leave.signal, singleFlight: false}); await flush();
  await tick(SPARE);
  leave.abort();
  await assert.rejects(got, e => e.code === 'aborted');
  assert.ok(sent.every(r => r.aborted)); assert.equal(sent.length, 2);
});
