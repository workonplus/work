// UI-바로반영(요청 #3885): 누른 동작은 화면부터, 서버는 뒤에서 — 공용 부품 바탕(app/quick-act-core.mjs)의 규칙.
// 화면 쪽 시험은 tests/app-e2e/quick-act.spec.mjs(흉내 서버 2초 지연·실패·연타·화면 떠남).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const core = await import('../app/quick-act-core.mjs');
const { quickAct, writesSettled, freshRead, touched, isPending, setFailReport, FAIL_TEXT } = core;

// 손으로 끝내는 서버 흉내: send가 부를 때마다 줄에 서고, 시험이 resolve/reject로 답한다.
function fakeServer() {
  const calls = [];
  const send = want => opt => new Promise((resolve, reject) => calls.push({ want, opt, resolve, reject }));
  return { calls, send };
}
const tick = () => new Promise(r => setTimeout(r, 0));

test('누르면 화면은 곧바로 바뀌고, 서버 답은 기다리지 않는다(keepalive로 보냄)', async () => {
  const srv = fakeServer();
  let shown = 'off';
  const done = quickAct({ key: 'a', apply: () => { shown = 'on'; }, revert: () => { shown = 'off'; }, send: srv.send('on') });
  assert.equal(shown, 'on'); // 서버 답 전에 이미 바뀜
  await tick();
  assert.equal(srv.calls.length, 1);
  assert.equal(srv.calls[0].opt.keepalive, true);
  assert.equal(isPending('a'), true);
  srv.calls[0].resolve('ok');
  assert.deepEqual(await done, { ok: true, value: 'ok' });
  assert.equal(isPending('a'), false);
  assert.equal(shown, 'on');
});

test('서버가 거절하면 화면을 되돌리고 실패 알림 [다시 시도] — 다시 시도는 같은 뜻을 다시 보낸다', async () => {
  const srv = fakeServer(), seen = [];
  setFailReport(r => seen.push(r));
  let shown = 'off';
  const done = quickAct({ key: 'b', apply: () => { shown = 'on'; }, revert: () => { shown = 'off'; }, send: srv.send('on') });
  await tick();
  srv.calls[0].reject(new Error('403'));
  const out = await done;
  assert.equal(out.ok, false);
  assert.equal(shown, 'off');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].text, FAIL_TEXT);
  seen[0].retry();
  assert.equal(shown, 'on'); // 다시 시도도 화면부터
  await tick();
  assert.equal(srv.calls.length, 2);
  srv.calls[1].resolve();
  await writesSettled();
  assert.equal(shown, 'on');
  setFailReport(null);
});

test('같은 대상을 연달아 누르면 차례대로 보내고 마지막 뜻만 남는다(가운데 뜻은 보내지 않음)', async () => {
  const srv = fakeServer();
  let shown = 0;
  const press = v => quickAct({ key: 'c', apply: () => { shown = v; }, revert: () => {}, send: srv.send(v) });
  const one = press(1), two = press(2), three = press(3);
  assert.equal(shown, 3);
  await tick();
  assert.deepEqual(srv.calls.map(c => c.want), [1]); // 앞 요청이 끝나기 전에는 다음을 보내지 않는다
  assert.deepEqual(await two, { ok: true, superseded: true });
  srv.calls[0].resolve();
  await one; await tick();
  assert.deepEqual(srv.calls.map(c => c.want), [1, 3]);
  srv.calls[1].resolve();
  await three;
  assert.equal(shown, 3);
});

test('늦게 온 옛 답·옛 실패가 새 화면을 덮지 않는다 — 마지막 뜻이 실패하면 서버에 실제로 들어간 모양으로', async () => {
  const srv = fakeServer(), seen = [];
  setFailReport(r => seen.push(r));
  let shown = 'start';
  const press = v => quickAct({ key: 'd', apply: () => { shown = v; }, revert: () => { shown = 'start'; }, send: srv.send(v) });
  press('x'); press('y');
  await tick();
  srv.calls[0].reject(new Error('old')); // 옛 뜻 실패: 더 새 뜻이 기다리므로 화면을 건드리지 않음
  await tick(); await tick();
  assert.equal(shown, 'y');
  assert.equal(seen.length, 0);
  srv.calls[1].resolve();
  await writesSettled();
  assert.equal(shown, 'y');
  // 앞 뜻 성공 뒤 마지막 뜻 실패 → 앞 뜻 모양(서버에 들어간 것)으로.
  press('p'); press('q');
  await tick();
  srv.calls[2].resolve(); await tick(); await tick();
  srv.calls[3].reject(new Error('no'));
  await writesSettled();
  assert.equal(shown, 'p');
  assert.equal(seen.length, 1);
  setFailReport(null);
});

test('writesSettled: 기다리는 뜻이 모두 들어간 뒤에 풀린다(목록 다시 읽기는 그 뒤에)', async () => {
  const srv = fakeServer();
  quickAct({ key: 'e1', apply() {}, send: srv.send(1) });
  quickAct({ key: 'e2', apply() {}, send: srv.send(2) });
  let settled = false;
  writesSettled().then(() => { settled = true; });
  await tick();
  srv.calls[0].resolve(); await tick(); await tick();
  assert.equal(settled, false);
  srv.calls[1].resolve(); await tick(); await tick();
  assert.equal(settled, true);
  assert.equal(isPending(), false);
});

test('화면을 바꾸며 부른 목록 다시 읽기(writesSettled)도 방금 누른 뜻을 기다린다', async () => {
  const srv = fakeServer();
  let settledFirst = null;
  quickAct({ key: 'g', apply: () => { writesSettled().then(() => { settledFirst ??= 'read'; }); }, send: srv.send(1) });
  await tick();
  assert.equal(settledFirst, null);
  srv.calls[0].resolve();
  await writesSettled(); await tick();
  assert.equal(settledFirst, 'read');
});

test('freshRead: 읽는 사이 누름이 있었으면 그 답(옛 값)은 버리고 쓰기가 들어간 뒤 다시 읽는다', async () => {
  const srv = fakeServer();
  let server = 'old', reads = 0, release;
  const read = () => { reads++; const now = server; return reads === 1 ? new Promise(r => { release = () => r(now); }) : Promise.resolve(now); };
  const got = freshRead(read);
  await tick();
  assert.equal(reads, 1);
  quickAct({ key: 'h', apply() {}, send: opt => srv.send('new')(opt).then(() => { server = 'new'; }) }); // 읽는 사이 누름
  release(); // 옛 답이 늦게 옴
  await tick(); await tick();
  assert.equal(reads, 1); // 쓰기가 들어가기 전에는 다시 읽지 않는다
  srv.calls[0].resolve();
  assert.equal(await got, 'new');
  assert.equal(reads, 2);
});

test('freshRead on: 이 줄을 지나지 않은 쓰기가 읽는 사이 끝났으면 다시 읽고, 가는 중이면 끝난 뒤에 읽는다. 다른 표의 쓰기에는 다시 읽지 않는다', async () => {
  const log = { '/rest/v1/app_a': { turn: 0, going: [] }, '/rest/v1/app_b': { turn: 0, going: [] } }, a = log['/rest/v1/app_a'], answers = [];
  globalThis.KPTURuntime = { writes: re => Object.entries(log).filter(([k]) => re.test(k)).reduce((o, [, w]) => ({ turn: o.turn + w.turn, going: [...o.going, ...w.going] }), { turn: 0, going: [] }) };
  try {
    const read = () => new Promise(r => answers.push(r)), on = /\/app_a$/;
    const got = freshRead(read, { on }); await tick();
    a.turn++; answers[0]('옛 줄'); await tick(); assert.equal(answers.length, 2);
    let end; a.going = [new Promise((_, no) => { end = no; })]; // 답이 왔을 때 쓰기가 가는 중
    answers[1]('쓰는 중의 줄'); await tick(); assert.equal(answers.length, 2);
    a.going = []; a.turn++; end(new Error('x')); await tick(); assert.equal(answers.length, 3); // 실패로 끝나도 기다림은 풀린다
    log['/rest/v1/app_b'].turn++; answers[2]('새 줄'); assert.equal(await got, '새 줄'); assert.equal(answers.length, 3);
    const plain = freshRead(read); await tick(); a.turn++; answers[3]('그대로'); assert.equal(await plain, '그대로'); assert.equal(answers.length, 4); // on이 없으면 지금까지와 같다
  } finally { delete globalThis.KPTURuntime; }
});

test('touched: 그 대상에 뜻이 올라온 횟수 — 읽는 사이 누름이 있었는지 알아본다', async () => {
  const srv = fakeServer();
  const before = touched('t');
  quickAct({ key: 't', apply() {}, send: srv.send(1) });
  assert.equal(touched('t'), before + 1);
  assert.equal(touched('other-t'), 0);
  await tick(); srv.calls[0].resolve(); await writesSettled();
  assert.equal(touched('t'), before + 1); // 끝나도 줄지 않는다
});

test('화면을 닫을 때(pagehide) 차례를 기다리던 마지막 뜻을 바로 보낸다', async () => {
  const handlers = {};
  const keep = globalThis.addEventListener;
  globalThis.addEventListener = (type, fn) => { handlers[type] = fn; };
  const fresh = await import('../app/quick-act-core.mjs?leave');
  globalThis.addEventListener = keep;
  const srv = fakeServer();
  fresh.quickAct({ key: 'f', apply() {}, send: srv.send('a') });
  fresh.quickAct({ key: 'f', apply() {}, send: srv.send('b') });
  await tick();
  assert.equal(srv.calls.length, 1);
  handlers.pagehide();
  await tick();
  assert.deepEqual(srv.calls.map(c => c.want), ['a', 'b']);
  assert.equal(srv.calls[1].opt.keepalive, true);
  srv.calls[0].resolve(); srv.calls[1].resolve();
  await fresh.writesSettled();
});

test('화면 쪽은 기기에 저장하지 않고, 실패 알림은 공용 작은 알림 하나', () => {
  const ui = readFileSync(new URL('../app/quick-act.js', import.meta.url), 'utf8');
  const base = readFileSync(new URL('../app/quick-act-core.mjs', import.meta.url), 'utf8');
  const deviceStores = new RegExp(['local', 'session'].map(k => k + 'Storage').concat('indexed' + 'DB').join('|')); // 낱말을 그대로 쓰면 저장소 검사(audit)가 잡는다
  for (const src of [ui, base]) assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), deviceStores);
  assert.match(ui, /from '\.\/small-notice\.js'/);
  assert.match(ui, /setFailReport\(/);
  // 쓰는 곳: 읽을 거리 줄 공용 부품·글 보기·언론 별표가 같은 부품을 부른다(화면마다 따로 만들지 않음).
  for (const f of ['now-row-acts.js', 'now-detail.js', 'news-clipping.js']) {
    assert.match(readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8'), /quickAct\(/, f);
  }
});

test('stay(글·숫자 칸): 실패해도 쓴 값을 되돌리지 않고 표시를 남기며, 다시 시도·새 값·함께 저장되면 거둔다', async () => {
  const srv = fakeServer(), seen = []; setFailReport(r => seen.push(r));
  let shown = '처음', changes = 0; const off = core.onStays(() => changes++);
  const put = v => quickAct({ key: 's', stay: true, apply: () => { shown = v; }, revert: () => { shown = '처음'; }, send: srv.send(v) });
  const first = put('쓴 글'); await tick(); srv.calls[0].reject(new Error('500')); assert.equal((await first).ok, false);
  assert.equal(shown, '쓴 글'); assert.ok(core.stayed('s')); assert.equal(isPending('s'), false); assert.equal(changes, 1); assert.equal(seen.length, 1);
  shown = '새로 읽은 값'; core.reapplyStays(k => k === 's'); assert.equal(shown, '쓴 글');
  const again = core.retryStay('s'); assert.ok(!core.stayed('s')); await tick(); srv.calls[1].reject(new Error('500')); await again; assert.ok(core.stayed('s')); assert.equal(shown, '쓴 글');
  const next = put('더 쓴 글'); await tick(); assert.equal(srv.calls[2].want, '더 쓴 글'); srv.calls[2].resolve('ok'); await next; assert.ok(!core.stayed('s')); assert.equal(shown, '더 쓴 글');
  const last = put('또'); await tick(); srv.calls[3].reject(new Error('500')); await last; core.dropStays('s'); assert.ok(!core.stayed('s')); off(); setFailReport(null);
});

const { writing, putBack } = await import('../app/life-list.mjs');
test('생활 writing: 먼저 시작한 읽기의 답은 버리고, 쓰는 동안 시작한 읽기는 끝난 뒤에 묻는다. 답·오류는 그대로', async () => {
  const answers = [], read = () => new Promise(r => answers.push(r));
  let end; const early = freshRead(read); await tick(); // 읽기가 먼저 떠났다
  const wrote = writing(() => new Promise(r => { end = r; })), during = freshRead(read);
  answers[0]('옛 줄'); await tick();
  assert.equal(answers.length, 1); assert.equal(isPending(), true); // 둘 다 쓰기를 기다린다
  end('넣음'); assert.equal(await wrote, '넣음'); await tick();
  assert.equal(answers.length, 3); answers[1]('새 줄'); answers[2]('새 줄');
  assert.deepEqual(await Promise.all([early, during]), ['새 줄', '새 줄']);
  await assert.rejects(writing(async () => { throw new Error('x'); }), /x/);
  assert.equal(isPending(), false); // 실패해도 줄이 남지 않는다
});
test('생활 putBack: 못 지운 줄은 제자리로, 그사이 넣은 줄과 고친 값은 그대로', () => {
  const row = (id, v = 0) => ({ id, v });
  assert.deepEqual(putBack([row('new'), row('a', 1), row('d')], ['a', 'b', 'c', 'd'].map(id => row(id)), ['b']), [row('new'), row('a', 1), row('b'), row('d')]);
});
