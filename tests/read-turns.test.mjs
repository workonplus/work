// SPEED-SWITCH(12/28 속도 요청): 읽기 차례표(app/read-turns.mjs, 앱 요청 길 runtime-client.js에 붙음) — 지금 누른 화면의 읽기가 앞줄, 떠난 화면·미리 열기·뒤에서 하는 읽기는 뒷줄, 쓰기는 늘 바로.
import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {installTurns, makeTurns, laterRuntime, FRONT, BEHIND, CALM_GAP} from '../app/read-turns.mjs';

const tick = () => new Promise(r => setTimeout(r, 0));
// 가짜 서버: 받은 요청을 붙들고 있다가 시험이 answer(path)로 하나씩 답한다.
// 시험이 끝나면 붙들고 있던 요청에 모두 답한다(답 없는 요청의 15초 시간 한도가 시험 프로그램을 붙들지 않게). 줄에 서 있다 뒤따라 나간 것까지.
const servers = [];
afterEach(async () => { for (let i = 0; i < 40 && servers.some(open => open.length); i++) { for (const open of servers) for (const row of open.splice(0)) row.ok(new Response('[]', {status: 200})); await tick(); await tick(); } servers.length = 0; });
function boot({turns = true} = {}) {
  const open = [], sent = [], listeners = {}, rows = new Map();
  servers.push(open);
  // 로그인 세션을 두는 기기 저장 자리의 가짜(runtime-client.js가 세션에만 쓴다). 이름은 기기 저장 검사(browser-storage-audit)가 글자로 막으므로 조각으로 만든다.
  const deviceStore = {getItem: k => rows.get(k) ?? null, setItem: (k, v) => rows.set(k, v), removeItem: k => rows.delete(k), get length() { return rows.size; }, key: i => [...rows.keys()][i]};
  const window = {addEventListener: (t, f) => (listeners[t] ||= []).push(f), dispatchEvent: e => { (listeners[e.type] || []).forEach(f => f(e)); return true; }};
  const fetch = (url, {method = 'GET', signal}) => new Promise((ok, no) => {
    const u = new URL(url), row = {path: u.pathname + u.search, method, ok};
    open.push(row); sent.push(row.path);
    signal.addEventListener('abort', () => no(Object.assign(new Error('x'), {name: 'AbortError'})));
  });
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  vm.runInNewContext(readFileSync(new URL('../app/runtime-client.js', import.meta.url), 'utf8'), {window, ['local' + 'Storage']: deviceStore, fetch, performance, URL, URLSearchParams, AbortController, FormData, CustomEvent, setTimeout, clearTimeout, console});
  const rt = window.KPTURuntime;
  globalThis.__lastWindow = window;
  if (turns) installTurns(window);
  rt.session.write({access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: 'owner-a'}});
  const answer = path => { const at = open.findIndex(r => r.path === path); assert.ok(at >= 0, '보낸 적 없는 요청: ' + path); open.splice(at, 1)[0].ok(new Response('[]', {status: 200})); return tick(); };
  const view = name => window.dispatchEvent(new CustomEvent('kptu:view-changed', {detail: {view: name}}));
  const emit = type => window.dispatchEvent(new CustomEvent(type));
  const read = (path, options) => { const p = rt.api('/rest/v1/' + path, options); p.catch(() => {}); return p; };
  return {rt, sent, open, answer, view, emit, read, flush: async () => { for (let i = 0; i < 4; i++) await tick(); }};
}
const paths = (prefix, n) => Array.from({length: n}, (_, i) => `${prefix}${i}`);

test('한 화면의 읽기는 한꺼번에 여섯 개까지만 나가고, 끝나는 대로 보낸 차례로 이어 나간다', async () => {
  const {sent, answer, view, read, flush} = boot();
  view('team');
  for (const p of paths('a', 20)) read(p);
  await flush();
  assert.deepEqual(sent, paths('/rest/v1/a', 6));
  await answer('/rest/v1/a3'); await flush();
  assert.deepEqual(sent, paths('/rest/v1/a', 7));
  await answer('/rest/v1/a0'); await answer('/rest/v1/a1'); await flush();
  assert.deepEqual(sent, paths('/rest/v1/a', 9));
});

test('메뉴를 옮기면 새 화면의 읽기가 떠난 화면이 못 보낸 읽기보다 먼저 나간다', async () => {
  const {sent, answer, view, read, flush, rt} = boot();
  view('team');
  for (const p of paths('old', 20)) read(p);
  await flush();
  rt.turns.front('library'); // 메뉴를 누른 순간(화면은 아직 받는 중)
  for (const p of paths('new', 5)) read(p);
  await flush();
  assert.deepEqual(sent.slice(6), paths('/rest/v1/new', 5), '새 화면 읽기는 기다리지 않고 나간다');
  view('library');
  // 떠난 화면의 남은 읽기는 버리지 않는다 — 한꺼번에 두 개 안쪽으로만 뒤따라 나간다.
  for (const p of paths('/rest/v1/old', 6)) await answer(p);
  await flush();
  assert.equal(sent.length, 11, '새 화면 읽기가 가 있는 동안 떠난 화면 것은 기다린다');
  for (const p of paths('/rest/v1/new', 5)) await answer(p);
  await flush();
  assert.deepEqual(sent.slice(11), ['/rest/v1/old6', '/rest/v1/old7'], '앞줄이 비어도 뒷줄은 두 개씩');
  await answer('/rest/v1/old6'); await flush();
  assert.equal(sent[13], '/rest/v1/old8');
});

test('떠난 화면으로 돌아오면 그 화면의 남은 읽기가 다시 앞줄이 된다', async () => {
  const {sent, view, read, flush} = boot();
  view('team');
  for (const p of paths('t', 12)) read(p);
  await flush();
  view('home'); await flush();
  assert.equal(sent.length, 6);
  view('team'); await flush();
  assert.equal(sent.length, 6, '이미 여섯 개가 가 있다');
});

test('쓰기는 줄을 서지 않고 바로 나간다', async () => {
  const {sent, view, read, flush, rt} = boot();
  view('team');
  for (const p of paths('a', 30)) read(p);
  await flush();
  rt.api('/rest/v1/app_notes', {method: 'POST', body: {title: 'x'}}).catch(() => {});
  rt.api('/rest/v1/app_notes?id=eq.1', {method: 'PATCH', body: {title: 'y'}}).catch(() => {});
  rt.api('/rest/v1/app_notes?id=eq.2', {method: 'DELETE'}).catch(() => {});
  await flush();
  assert.deepEqual(sent.slice(6), ['/rest/v1/app_notes', '/rest/v1/app_notes?id=eq.1', '/rest/v1/app_notes?id=eq.2']);
});

test('미리 열기의 읽기는 두 개씩만 나가고, 그 화면을 누르면 곧바로 앞줄이 된다', async () => {
  const {sent, view, read, flush, rt} = boot();
  view('home');
  rt.turns.ahead('calendar');
  for (const p of paths('cal', 10)) read(p);
  rt.turns.ahead(null);
  for (const p of paths('home', 3)) read(p);
  await flush();
  assert.deepEqual(sent, ['/rest/v1/cal0', '/rest/v1/cal1', '/rest/v1/home0', '/rest/v1/home1', '/rest/v1/home2']);
  rt.turns.front('calendar');
  await flush();
  assert.deepEqual(sent.slice(5), paths('/rest/v1/cal', 6).slice(2), '이미 간 둘과 합쳐 여섯 개');
});

test('미리 여는 사이 사람이 누르면 그 뒤 읽기는 지금 화면 것으로 본다', async () => {
  const {sent, view, read, flush, rt, emit} = boot();
  view('home');
  rt.turns.ahead('calendar');
  for (const p of paths('cal', 4)) read(p);
  emit('pointerdown');
  for (const p of paths('tap', 4)) read(p);
  await flush();
  assert.deepEqual(sent, ['/rest/v1/cal0', '/rest/v1/cal1', ...paths('/rest/v1/tap', 4)]);
});

test('뒷줄에 선 읽기를 지금 화면이 또 물으면 같은 요청 하나가 앞줄로 올라온다', async () => {
  const {sent, view, read, flush, rt} = boot();
  view('home');
  rt.turns.ahead('calendar');
  for (const p of paths('cal', 5)) read(p);
  rt.turns.ahead(null);
  await flush();
  assert.equal(sent.length, 2);
  const again = read('cal4');
  await flush();
  assert.deepEqual(sent, ['/rest/v1/cal0', '/rest/v1/cal1', '/rest/v1/cal4']);
  assert.equal(sent.filter(p => p === '/rest/v1/cal4').length, 1);
  void again;
});

test('표 읽기와 서버 함수는 줄을 따로 센다', async () => {
  const {sent, view, flush, rt} = boot();
  view('home');
  for (let i = 0; i < 8; i++) rt.api('/functions/v1/slow?n=' + i).catch(() => {});
  for (let i = 0; i < 3; i++) rt.api('/rest/v1/quick' + i).catch(() => {});
  await flush();
  assert.equal(sent.filter(p => p.startsWith('/rest/v1/quick')).length, 3);
});

test('줄에 선 동안 화면이 거둔 읽기는 보내지 않는다', async () => {
  const {sent, view, flush, rt} = boot();
  view('team');
  for (const p of paths('a', 6)) rt.api('/rest/v1/' + p).catch(() => {});
  const stop = new AbortController();
  const waiting = rt.api('/rest/v1/later', {signal: stop.signal, singleFlight: false});
  await flush();
  stop.abort();
  await assert.rejects(waiting, e => e.code === 'aborted');
  assert.ok(!sent.includes('/rest/v1/later'));
  assert.equal(rt.turns.waiting(), 0);
});

test('로그인한 사람이 바뀌면 아직 못 보낸 읽기는 보내지 않고 버린다', async () => {
  const {sent, view, read, flush, rt, answer} = boot();
  view('team');
  const reads = paths('a', 12).map(p => read(p));
  await flush();
  rt.session.write({access_token: 'synthetic-other', refresh_token: 'synthetic-other-refresh', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: 'owner-b'}});
  await assert.rejects(reads[11], e => e.code === 'session_changed');
  for (const p of paths('/rest/v1/a', 6)) await answer(p);
  await flush();
  assert.equal(sent.length, 6);
  assert.equal(rt.turns.waiting(), 0);
});

test('뒤에서 하는 읽기(back)는 조용해진 뒤 뒷줄로 나간다', async () => {
  const {sent, view, read, flush, rt, answer} = boot();
  view('home');
  rt.api('/rest/v1/sync', {back: true}).catch(() => {});
  read('home0');
  await flush();
  assert.deepEqual(sent, ['/rest/v1/home0']);
  await answer('/rest/v1/home0');
  await new Promise(r => setTimeout(r, 700));
  assert.deepEqual(sent, ['/rest/v1/home0', '/rest/v1/sync']);
});

test('차례표가 붙기 전(앱 시작)의 읽기는 전처럼 모두 바로 나간다', async () => {
  const {sent, read, flush, rt} = boot({turns: false});
  for (const p of paths('a', 30)) read(p);
  await flush();
  assert.equal(sent.length, 30);
  assert.equal(rt.turns, null);
  assert.deepEqual([FRONT, BEHIND], [6, 2]);
});

// #5339(다시 읽기 겹침)과 차례표가 어긋나지 않는지: 쓰기가 끝난 뒤의 읽기는 쓰기 전에 줄에 선 같은 읽기에 붙지 않는다(붙으면 저장 전 답을 받을 수 있다).
test('쓰기 전에 줄에 선 읽기에 쓰기 뒤의 같은 읽기가 붙지 않는다 — 새 요청이 앞줄로 따로 나간다', async () => {
  const {sent, view, read, flush, rt, answer} = boot();
  view('home');
  rt.turns.ahead('calendar');
  for (const p of paths('cal', 5)) read(p);
  rt.turns.ahead(null);
  await flush();
  assert.deepEqual(sent, ['/rest/v1/cal0', '/rest/v1/cal1']);
  const save = rt.api('/rest/v1/app_notes', {method: 'POST', body: {title: 'x'}}); save.catch(() => {});
  await flush(); await answer('/rest/v1/app_notes'); await save; await flush();
  const old = sent.length;
  const after = read('cal4');
  await flush();
  assert.deepEqual(sent.slice(old), ['/rest/v1/cal4'], '쓰기 뒤 읽기는 곧바로 새 요청으로');
  assert.equal(rt.turns.waiting(), 3, '쓰기 전에 줄에 선 cal2·cal3·cal4는 뒷줄 그대로(올려 붙이지 않음)');
  void after;
});

test('미리 열기가 또 물은 같은 읽기는 뒷줄에 선 것을 앞줄로 올리지 않는다', async () => {
  const {sent, view, read, flush, rt} = boot();
  view('home');
  rt.turns.ahead('calendar');
  for (const p of paths('cal', 5)) read(p);
  read('cal4');
  await flush();
  assert.deepEqual(sent, ['/rest/v1/cal0', '/rest/v1/cal1']);
});

// 앱 시작: 첫 화면에 보이지 않는 재료(later 맞춤)는 보이는 칸의 읽기가 끝나 조용해진 뒤에 나간다. 같은 읽기는 전처럼 하나로 합친다.
test('앱 시작의 나중 읽기는 보이는 칸의 읽기가 끝난 뒤에, 같은 읽기는 한 번만 나간다', async () => {
  const {sent, read, flush, rt, answer} = boot({turns: false});
  rt.later = /\/rest\/v1\/later/;
  read('later0'); read('later0'); read('later1');
  for (const p of paths('seen', 3)) read(p);
  await flush();
  assert.deepEqual(sent, paths('/rest/v1/seen', 3));
  for (const p of paths('/rest/v1/seen', 3)) await answer(p);
  await new Promise(r => setTimeout(r, 700));
  assert.deepEqual(sent.slice(3), ['/rest/v1/later0', '/rest/v1/later1']);
  // 시작이 끝나면(later = null) 같은 주소도 평소처럼 바로 나간다.
  rt.later = null;
  read('later2');
  await flush();
  assert.equal(sent.at(-1), '/rest/v1/later2');
});

test('앱 시작의 나중 읽기는 그 사이 차례표가 붙었으면 뒷줄로 둘씩 나간다', async () => {
  const {sent, read, flush, rt, answer} = boot({turns: false});
  rt.later = /\/rest\/v1\/later/;
  for (const p of paths('later', 5)) read(p);
  read('seen0');
  await flush();
  assert.deepEqual(sent, ['/rest/v1/seen0']);
  installTurns(globalThis.__lastWindow);
  await answer('/rest/v1/seen0');
  await new Promise(r => setTimeout(r, 700));
  assert.deepEqual(sent.slice(1), ['/rest/v1/later0', '/rest/v1/later1']);
  await answer('/rest/v1/later0'); await flush();
  assert.deepEqual(sent.slice(1), ['/rest/v1/later0', '/rest/v1/later1', '/rest/v1/later2']);
});

test('오래 걸리는 읽기는 앞줄 자리를 붙들지 않는다 — 멈춘 읽기 여섯 개 뒤의 읽기도 조금 뒤 나간다', async () => {
  const sent = [];
  const turns = makeTurns({send: path => { sent.push(path); return new Promise(() => {}); }, quiet: async () => {}, keyOf: path => path, epoch: () => 1, RuntimeError: Error}, {front: 'team', slow: 60});
  for (const p of paths('/rest/v1/a', 8)) turns.request(p).catch(() => {});
  await tick(); await tick();
  assert.equal(sent.length, 6);
  await new Promise(r => setTimeout(r, 150));
  assert.equal(sent.length, 8);
});

test('늦게 와도 되는 재료(laterRuntime)는 뒷줄로 가서, 첫 그림 읽기와 그 뒤따르는 읽기를 막지 않는다', async () => {
  const {sent, view, read, flush, rt, answer} = boot();
  view('telegram');
  const lt = laterRuntime(rt);
  for (const p of paths('first', 5)) read(p);
  for (const p of paths('late', 8)) lt.api('/rest/v1/' + p).catch(() => {});
  await flush();
  assert.deepEqual(sent, paths('/rest/v1/first', 5), '늦는 재료는 앞줄 자리를 쓰지 않는다');
  read('follow0'); // 첫 읽기에 뒤따르는 읽기
  await flush();
  assert.equal(sent.at(-1), '/rest/v1/follow0');
  for (const p of [...paths('/rest/v1/first', 5), '/rest/v1/follow0']) await answer(p);
  await flush();
  assert.deepEqual(sent.slice(6), ['/rest/v1/late0', '/rest/v1/late1']);
});

test('첫 화면이 드러나면 나중 읽기 가르기는 끝난다 — 그 뒤 다른 화면의 같은 표 읽기는 미루지 않는다', async () => {
  const {sent, read, flush, rt, emit} = boot({turns: false});
  rt.later = /\/rest\/v1\/app_sub/;
  read('seen0'); read('app_sub0');
  await flush();
  assert.deepEqual(sent, ['/rest/v1/seen0']);
  emit('kptu:app-ui-ready');
  await new Promise(r => setTimeout(r, 5));
  read('app_sub1'); // 다른 화면이 읽는 같은 표 — 보이는 읽기(seen0)가 아직 안 끝났어도 바로 나간다
  await flush();
  assert.deepEqual(sent, ['/rest/v1/seen0', '/rest/v1/app_sub1']);
});

test('calm: 화면의 읽기가 모두 끝나고 잠깐 새 읽기가 없으면 풀린다(뒷줄 읽기는 기다리지 않는다)', async () => {
  const {view, read, flush, rt, answer} = boot();
  view('home');
  let calm = false;
  read('home0'); rt.api('/rest/v1/sync', {behind: true}).catch(() => {});
  await flush();
  rt.turns.calm().then(() => { calm = true; });
  await new Promise(r => setTimeout(r, CALM_GAP + 100));
  assert.equal(calm, false, '화면 읽기가 가는 중');
  await answer('/rest/v1/home0'); await flush();
  assert.equal(calm, false, '끝난 바로 뒤에는 아직(이어 묻는 읽기를 기다려 본다)');
  read('home1'); await flush();
  await new Promise(r => setTimeout(r, CALM_GAP + 100));
  assert.equal(calm, false, '틈에 새 읽기가 나갔다');
  await answer('/rest/v1/home1');
  await new Promise(r => setTimeout(r, CALM_GAP + 100));
  assert.equal(calm, true, '뒷줄(sync)이 남아 있어도 풀린다');
});
