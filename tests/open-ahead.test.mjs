// SPEED-SWITCH(12/28 속도 요청): 미리 열기(app/open-ahead.mjs)가 지키는 것 — 잠긴 화면·기능 키 없는 화면은 열지 않음, 한 번에 하나·화면마다 한 번,
// 누르는 동안은 쉼, 로그인이 바뀌면 멈춤, 데이터 아끼기면 하지 않음. 화면 없이 가짜 창으로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startAhead as start, AHEAD_VIEWS, BIG_VIEWS, BIG_STAY_MS, CALM_MS, FIRST_MS} from '../app/open-ahead.mjs';
// 큰 화면을 기다리는 시간은 따로 본다(맨 아래) — 나머지 시험은 기다림 없이.
const startAhead = (win, options) => start(win, {stay: 0, ...options});
const ORDER = [...AHEAD_VIEWS.filter(view => !BIG_VIEWS.includes(view)), ...BIG_VIEWS];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const NEED = {recs: 'outside', outside: 'outside', calls: 'calls', telegram: 'telegram', habits: 'life', wardrobe: 'life', plants: 'life', weekly: 'weekly_report', files: 'full_app', photos: 'full_app'};
const LOCKABLE = {diary: 'diary', photos: 'photos', calls: 'calls', telegram: 'telegram'};
let wins = 0;
function fakeWin({features = ['full_app'], lock = {features: []}, lockKnown = true, saveData = false, loadMs = 0} = {}) {
  const listeners = {}, opened = [], turnLog = [], loadedSet = new Set(), busy = new Set();
  let now = 10000, open = 0, peak = 0; const seq = ++wins;
  const win = {
    opened, turnLog, loadedSet, peak: () => peak,
    addEventListener: (t, f) => (listeners[t] ||= []).push(f),
    emit: type => (listeners[type] || []).forEach(f => f({type, detail: {}})),
    setTimeout, performance: {now: () => now}, tick: ms => { now += ms; },
    navigator: {connection: {saveData}},
    document: {visibilityState: 'visible', addEventListener() {}},
    KPTURouter: {current: 'home'},
    KPTUFeatureLock: {settings: () => lockKnown ? lock : null, locked: view => !!LOCKABLE[view] && lock.features.includes(LOCKABLE[view])},
    KPTUViewLoader: {isLoaded: view => loadedSet.has(view), ahead: {
      need: view => NEED[view] || '', busy: () => [...busy],
      load: view => { opened.push(view); open++; peak = Math.max(peak, open); const p = sleep(loadMs).then(() => { open--; loadedSet.add(view); busy.delete(p); }); busy.add(p); return p; }}},
    KPTURuntime: {
      turns: null, quiet: () => Promise.resolve(), context: {read: () => ({user: {id: 'u' + seq}, workspace: {id: 'w' + seq}})}, // 기능 답은 사람·작업공간마다 기억된다(my-features.js) — 시험마다 다른 사람
      api: async () => features,
      setTurns(make) { this.turns = {lastAt: () => Date.now(), front() {}, touch() {}, drop() {}, ahead: view => turnLog.push(view)}; void make; return this.turns; },
    },
  };
  return win;
}
const settle = async (win, want) => { for (let i = 0; i < 400 && win.opened.length < want; i++) await sleep(5); await sleep(120); };

test('전체 기능 계정: 잠금이 없으면 목록의 화면을 차례로 한 번씩, 한 번에 하나만 연다', async () => {
  const all = ['full_app', 'outside', 'life', 'weekly_report', 'calls', 'telegram'];
  const win = fakeWin({features: all, loadMs: 3});
  assert.equal(startAhead(win, {first: 0}), true);
  assert.equal(startAhead(win, {first: 0}), false, '두 번 시작하지 않는다');
  await settle(win, AHEAD_VIEWS.length);
  assert.deepEqual(win.opened, ORDER);
  assert.equal(win.peak(), 1);
  // 여는 동안만 그 화면의 뒷줄로 표시하고, 끝나면 푼다.
  assert.deepEqual(win.turnLog, ORDER.flatMap(view => [view, null]));
});

test('잠근 기능의 화면과 기능 키가 없는 화면은 열지 않는다', async () => {
  const win = fakeWin({features: ['full_app', 'outside', 'calls'], lock: {features: ['diary', 'photos', 'calls']}});
  startAhead(win, {first: 0});
  await settle(win, 10);
  assert.deepEqual(win.opened, ['basket', 'calendar', 'tasks', 'team', 'meetings', 'files', 'reading', 'recs', 'outside', 'library']);
});

test('잠금 설정을 아직 모르면 아무것도 열지 않는다', async () => {
  const win = fakeWin({lockKnown: false});
  startAhead(win, {first: 0});
  await sleep(200);
  assert.deepEqual(win.opened, []);
});

test('기능 답을 못 읽었으면 운영자 화면은 열지 않는다(누를 때의 판정보다 좁다)', async () => {
  const win = fakeWin({features: null});
  startAhead(win, {first: 0});
  await settle(win, 8);
  assert.deepEqual(win.opened, ['basket', 'calendar', 'tasks', 'team', 'meetings', 'reading', 'diary', 'library']);
});

test('데이터 아끼기 설정이면 미리 열지 않는다(읽기 차례표는 붙인다)', async () => {
  const win = fakeWin({saveData: true});
  assert.equal(startAhead(win, {first: 0}), false);
  await sleep(100);
  assert.deepEqual(win.opened, []);
  assert.ok(win.KPTURuntime.turns);
});

test('방금 누르거나 쳤으면 그동안은 열지 않고, 조용해진 뒤에 잇는다', async () => {
  const win = fakeWin();
  startAhead(win, {first: 0});
  win.emit('pointerdown');
  await sleep(200);
  assert.deepEqual(win.opened, []);
  win.tick(CALM_MS + 1); // 시계가 조용한 시간만큼 흐름(기다림 자체는 실제 시간)
  await sleep(CALM_MS + 300);
  assert.ok(win.opened.length >= 1);
});

test('로그인이 바뀌면 그만둔다', async () => {
  const win = fakeWin({loadMs: 1});
  startAhead(win, {first: 0});
  await settle(win, 1);
  const before = win.opened.length;
  assert.ok(before >= 1);
  win.emit('kptu:session-changed');
  await sleep(150);
  assert.ok(win.opened.length <= before + 1, '바뀐 뒤에는 새 화면을 열지 않는다');
  const stopped = win.opened.length;
  await sleep(150);
  assert.equal(win.opened.length, stopped);
  assert.ok(CALM_MS >= 1000);
});

test('이미 연 화면은 다시 열지 않는다', async () => {
  const win = fakeWin();
  win.loadedSet.add('basket'); win.loadedSet.add('tasks');
  startAhead(win, {first: 0});
  await settle(win, 6);
  assert.ok(!win.opened.includes('basket') && !win.opened.includes('tasks'));
  assert.equal(new Set(win.opened).size, win.opened.length);
});

test('첫 화면이 뜬 직후에는 시작하지 않는다(FIRST_MS 뒤부터)', async () => {
  const win = fakeWin({features: ['full_app']});
  startAhead(win, {first: 150});
  await sleep(80);
  assert.deepEqual(win.opened, []);
  await settle(win, 1);
  assert.ok(win.opened.length > 0);
  assert.ok(FIRST_MS >= 3000);
});

// CC151-I('1초 안'): 연 바로 뒤 그 화면에 알리고, 맡긴 첫 읽기(hold)가 끝날 때까지 다음 화면을 열지 않는다(그동안도 그 화면의 뒷줄).
test('연 화면에 첫 읽기를 부탁하고, 맡긴 약속이 끝난 뒤(실패해도) 다음 화면으로 간다', async () => {
  const win = fakeWin(), log = [];
  let go; const wait = new Promise(done => { go = done; });
  win.dispatchEvent = event => {
    if (event.type !== 'kptu:view-ahead') return;
    log.push(event.detail.view);
    if (event.detail.view === 'basket') event.detail.hold(wait);
    if (event.detail.view === 'calendar') event.detail.hold(Promise.reject(new Error('x')));
  };
  startAhead(win, {first: 0});
  await settle(win, 1);
  assert.deepEqual(win.opened, ['basket']); assert.deepEqual(log, ['basket']); assert.deepEqual(win.turnLog, ['basket']);
  go(); await settle(win, 3);
  assert.deepEqual(log.slice(0, 3), ['basket', 'calendar', 'tasks']);
  assert.deepEqual(win.turnLog.slice(0, 4), ['basket', null, 'calendar', null]);
});
test('잠겨서 열리지 않은 화면에는 첫 읽기를 부탁하지 않는다', async () => {
  const win = fakeWin(), log = [];
  win.KPTUViewLoader.ahead.load = async view => { win.loadedSet.add(view); return view === 'basket' ? {ok: false, locked: true} : {ok: true}; };
  win.dispatchEvent = event => { log.push(event.detail.view); };
  startAhead(win, {first: 0});
  for (let i = 0; i < 400 && !log.length; i++) await sleep(5);
  assert.equal(log[0], 'calendar');
});

// 요청 4954(12/29): 목록을 통째로 받는 화면은 켜자마자 받지 않는다.
test('큰 목록을 받는 화면은 이어서 보고 있은 지 BIG_STAY_MS가 지난 뒤에만, 맨 뒤에 연다. 가렸다 다시 보면 처음부터 센다', async () => {
  const win = fakeWin({features: ['full_app', 'calls']}), seen = [];
  win.document.addEventListener = (type, fn) => { if (type === 'visibilitychange') seen.push(fn); };
  start(win, {first: 0, stay: 200});
  win.setTimeout = (fn, ms) => setTimeout(() => { win.tick(ms); fn(); }, 0); // 이 뒤의 기다림은 그만큼 시계만 넘긴다
  win.document.visibilityState = 'hidden'; await sleep(150);
  assert.ok(!win.opened.some(view => BIG_VIEWS.includes(view)), '가려져 있으면 열지 않는다');
  win.document.visibilityState = 'visible'; for (const fn of seen.splice(0)) fn();
  await settle(win, 12);
  const at = win.opened.findIndex(view => BIG_VIEWS.includes(view));
  assert.ok(at > 0); assert.deepEqual(win.opened.slice(at), ['library', 'calls']);
  assert.ok(BIG_STAY_MS >= 10000 && BIG_STAY_MS <= 60000);
});
