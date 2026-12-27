import { test } from 'node:test';
import assert from 'node:assert/strict';
// OD-속도: 원드라이브 사진 받기 대기열(app/od-thumb-loader.js). 지어낸 받기 함수와 지어낸 시계만 쓴다(네트워크 없음).
const {createThumbLoader, retryDelay, VISIBLE, NEAR, IDLE, ThumbError, LOADER_DEFAULTS, BATCH_REST_S, GATHER_MS, HOLD_MAX_MS} = await import('../app/od-thumb-loader.js');

const tick = () => new Promise(r => setTimeout(r, 0));
async function settle(n = 6) { for (let i = 0; i < n; i++) await tick(); }
// 손으로 푸는 요청: 부른 순서대로 쌓이고, 시험이 하나씩 답한다.
function manual() {
  const calls = [];
  const fn = (...args) => new Promise((resolve, reject) => calls.push({args, resolve, reject}));
  return {calls, fn};
}
function clock() {
  let t = 1000; const timers = [];
  return {now: () => t, setTimer: (f, ms) => { timers.push({at: t + ms, f}); return timers.length; },
    advance(ms) { t += ms; for (const x of timers.splice(0)) { if (x.at <= t) x.f(); else timers.push(x); } }, timers};
}

test('defaults: four at a time, twenty per address batch, three hundred kept in memory', () => {
  assert.deepEqual({...LOADER_DEFAULTS}, {limit: 4, idleLimit: 2, batchMax: 20, memMax: 300, ttlMs: 20 * 60 * 1000});
});

test('bytes path: never more than the limit at once, visible ones first, same photo asked once', async () => {
  const m = manual();
  const l = createThumbLoader({fetchBytes: m.fn, limit: 2});
  const order = [];
  const ps = ['a', 'b', 'c', 'd'].map(id => l.get(id, 'small', NEAR).then(u => order.push(u)));
  const dup = l.get('a', 'small', NEAR);
  const v = l.get('v', 'small', VISIBLE).then(u => order.push(u));
  await settle();
  assert.equal(m.calls.length, 2, 'only two in flight');
  assert.deepEqual(m.calls.map(c => c.args[0]), ['v', 'a'], 'a visible cell goes first');
  const w = l.get('w', 'small', VISIBLE).then(u => order.push(u));
  m.calls[0].resolve('blob:v'); await settle();
  assert.equal(m.calls[2].args[0], 'w', 'a cell that became visible jumps the waiting ones');
  for (const c of m.calls.slice(1)) c.resolve('blob:' + c.args[0]);
  await settle();
  for (const c of m.calls.slice(3)) c.resolve('blob:' + c.args[0]);
  await settle();
  for (const c of m.calls.slice(5)) c.resolve('blob:' + c.args[0]);
  await Promise.all([...ps, v, w]);
  assert.equal(await dup, 'blob:a');
  assert.equal(m.calls.length, 6, 'a was asked once');
  assert.equal(l.stats.maxActive, 2);
  // 이미 받은 것은 다시 묻지 않는다
  assert.equal(await l.get('a', 'small'), 'blob:a'); assert.equal(m.calls.length, 6);
  assert.ok(l.has('a', 'small')); assert.equal(l.has('a', 'large'), false);
});

test('address path: one request carries up to the batch size of the same size; missing and outside photos fail without retry', async () => {
  const m = manual();
  const l = createThumbLoader({fetchUrls: m.fn, fetchBytes: async () => 'blob:x', batchMax: 3});
  const got = ['a', 'b', 'c', 'd'].map(id => l.get(id, 'small'));
  const big = l.get('a', 'large');
  await settle();
  assert.deepEqual(m.calls.map(c => c.args.slice(0, 2)), [[['a', 'b', 'c'], 'small'], [['d'], 'small'], [['a'], 'large']]);
  m.calls[0].resolve({urls: {a: 'https://t.example/a', b: 'https://t.example/b'}, failed: {c: 'outside'}});
  m.calls[1].resolve({urls: new Map(), failed: new Map([['d', 'missing']])});
  m.calls[2].resolve({urls: {a: 'https://t.example/A'}, failed: {}});
  assert.equal(await got[0], 'https://t.example/a'); assert.equal(await got[1], 'https://t.example/b');
  await assert.rejects(got[2], e => e instanceof ThumbError && e.code === 'outside');
  await assert.rejects(got[3], e => e.code === 'missing');
  assert.equal(await big, 'https://t.example/A');
  assert.equal(l.mode, 'urls');
});

test('a server that does not know photo-urls yet: switch to one by one for good, and skip the idle prefetch', async () => {
  const urls = manual(), bytes = manual();
  const l = createThumbLoader({fetchUrls: urls.fn, fetchBytes: bytes.fn});
  const pre = l.get('p', 'small', IDLE);
  const a = l.get('a', 'small', VISIBLE);
  await settle();
  assert.equal(urls.calls.length, 1);
  urls.calls[0].reject(new ThumbError('unsupported'));
  await settle();
  assert.equal(l.mode, 'bytes');
  assert.deepEqual(bytes.calls.map(c => c.args[0]), ['a'], 'the idle prefetch is not turned into a byte download');
  await assert.rejects(pre, e => e.code === 'dropped');
  bytes.calls[0].resolve('blob:a'); assert.equal(await a, 'blob:a');
  l.get('b'); await settle();
  assert.equal(urls.calls.length, 1, 'no more address requests');
});

test('an address the server could not make: that photo alone goes one by one', async () => {
  const urls = manual(), bytes = manual();
  const l = createThumbLoader({fetchUrls: urls.fn, fetchBytes: bytes.fn});
  const a = l.get('a');
  await settle(); urls.calls[0].resolve({urls: {}, failed: {a: 'unavailable'}}); await settle();
  assert.deepEqual(bytes.calls.map(c => c.args), [['a', 'small']]);
  bytes.calls[0].resolve('blob:a'); assert.equal(await a, 'blob:a');
  // 주소로 받은 그림이 안 뜨면(bad) 그 사진은 다음부터 한 장씩
  const b = l.get('b'); await settle(); urls.calls[1].resolve({urls: {b: 'https://t.example/b'}}); assert.equal(await b, 'https://t.example/b');
  l.bad('b', 'small', 'https://t.example/b');
  const again = l.get('b'); await settle();
  assert.equal(urls.calls.length, 2); assert.deepEqual(bytes.calls[1].args, ['b', 'small']);
  bytes.calls[1].resolve('blob:b'); assert.equal(await again, 'blob:b');
});

test('too many requests: the whole queue rests for retry_after, then the same photos are asked again', async () => {
  const c = clock(), urls = manual();
  const l = createThumbLoader({fetchUrls: urls.fn, fetchBytes: async () => 'blob', now: c.now, setTimer: c.setTimer});
  const a = l.get('a'), b = l.get('b');
  await settle();
  urls.calls[0].resolve({urls: {a: 'https://t.example/a'}, failed: {b: 'throttled'}, retryAfter: 7});
  assert.equal(await a, 'https://t.example/a');
  await settle();
  const z = l.get('z'); await settle();
  assert.equal(urls.calls.length, 1, 'nothing goes out while resting');
  c.advance(6000); await settle(); assert.equal(urls.calls.length, 1);
  c.advance(1000); await settle();
  assert.deepEqual(urls.calls[1].args[0].sort(), ['b', 'z']);
  urls.calls[1].resolve({urls: {b: 'https://t.example/b', z: 'https://t.example/z'}});
  assert.equal(await b, 'https://t.example/b'); assert.equal(await z, 'https://t.example/z');
  // 요청 전체가 429여도 같다(retry_after는 1~120초로 묶는다)
  const y = l.get('y'); await settle();
  urls.calls[2].reject(new ThumbError('throttled', {retryAfter: 9999}));
  await settle(); c.advance(119000); await settle(); assert.equal(urls.calls.length, 3);
  c.advance(1000); await settle(); assert.equal(urls.calls.length, 4);
  urls.calls[3].resolve({urls: {y: 'https://t.example/y'}}); assert.equal(await y, 'https://t.example/y');
});

test('a cell that scrolls away before its turn takes its request back, unless another cell still waits for it', async () => {
  const m = manual();
  const l = createThumbLoader({fetchBytes: m.fn, limit: 1});
  l.get('busy'); await settle();
  const a1 = l.get('a', 'small', NEAR), a2 = l.get('a', 'small', NEAR), b = l.get('b', 'small', NEAR);
  l.drop('a'); l.drop('b');
  await assert.rejects(b, e => e.code === 'dropped');
  m.calls[0].resolve('blob:busy'); await settle();
  assert.deepEqual(m.calls.map(c => c.args[0]), ['busy', 'a'], 'a still had one cell waiting; b was taken back');
  m.calls[1].resolve('blob:a'); assert.equal(await a1, 'blob:a'); assert.equal(await a2, 'blob:a');
  // 이미 보낸 요청은 거두지 않는다
  const c = l.get('c'); await settle(); l.drop('c'); m.calls[2].resolve('blob:c'); assert.equal(await c, 'blob:c');
});

test('memory keeps at most memMax pictures, drops the least recently used and lets go of its object URL', async () => {
  const revoked = [];
  const l = createThumbLoader({fetchBytes: async id => 'blob:' + id, memMax: 3, revoke: u => revoked.push(u)});
  for (const id of ['a', 'b', 'c']) await l.get(id);
  await l.get('a'); // a를 최근으로
  await l.get('d');
  assert.equal(l.size, 3);
  assert.deepEqual(revoked, ['blob:b']);
  assert.ok(l.has('a')); assert.equal(l.has('b'), false);
  l.forget('a'); assert.deepEqual(revoked, ['blob:b', 'blob:a']);
  l.clear(); assert.equal(l.size, 0); assert.deepEqual(revoked.sort(), ['blob:a', 'blob:b', 'blob:c', 'blob:d']);
});

test('an address is reused only while it is fresh; failures are not remembered', async () => {
  const c = clock(); let n = 0, fail = true;
  const l = createThumbLoader({fetchUrls: async ids => { n++; if (fail) throw new Error('session'); return {urls: Object.fromEntries(ids.map(id => [id, 'https://t.example/' + id + n]))}; },
    now: c.now, setTimer: c.setTimer, ttlMs: 1000});
  await assert.rejects(l.get('a'));
  fail = false;
  assert.equal(await l.get('a'), 'https://t.example/a2');
  assert.equal(await l.get('a'), 'https://t.example/a2');
  c.advance(1001);
  assert.equal(await l.get('a'), 'https://t.example/a3');
});

test('a batch that fails as a whole (server timeout etc.) does not fail its photos: rest, then those photos one by one', async () => {
  const c = clock(), bytes = [];
  const l = createThumbLoader({fetchUrls: async () => { throw Object.assign(new Error('onedrive_unavailable'), {status: 503}); },
    fetchBytes: async id => { bytes.push(id); return 'blob:' + id; }, now: c.now, setTimer: c.setTimer, limit: 1});
  const got = ['a', 'b'].map(id => l.get(id));
  await settle();
  assert.deepEqual(bytes, [], 'rests first');
  c.advance(BATCH_REST_S * 1000); await settle();
  c.advance(1); await settle();
  assert.deepEqual(await Promise.all(got), ['blob:a', 'blob:b']);
  assert.deepEqual(bytes, ['a', 'b']);
  // 로그인·연결 문제는 그대로 실패로 끝난다.
  const s = createThumbLoader({fetchUrls: async () => { throw new Error('onedrive_auth_expired'); }, fetchBytes: async () => 'blob:x'});
  await assert.rejects(s.get('z'), /onedrive_auth_expired/);
});

test('retry waits: 3s doubling to 60s, then stops after four failures in a row', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(retryDelay), [3000, 6000, 12000, 24000, null, null]);
});

// PHOTO-속도(2026-10-30): 첫 화면 칸들은 폰 보관본을 먼저 찾아본 뒤 하나씩 따로 대기열에 온다. 모으지 않으면 빈 자리 4개가
// 1장짜리 묶음 4개로 나가고 나머지는 그 답을 기다렸다. gatherMs 동안 모으면 첫 화면이 꽉 찬 묶음으로 한 번에 나간다.
test('gather: cells that arrive one by one within gatherMs leave as full batches, not one-photo requests', async () => {
  const run = async gatherMs => {
    const m = manual(), c = clock();
    const l = createThumbLoader({fetchUrls: m.fn, fetchBytes: async () => 'blob:x', now: c.now, setTimer: c.setTimer, gatherMs});
    // 40칸이 서로 다른 순간(따로 끝난 보관본 찾기)에 온다.
    for (let i = 0; i < 40; i++) { l.get('p' + i, 'small', i < 24 ? VISIBLE : NEAR).catch(() => {}); await tick(); }
    c.advance(gatherMs); await settle();
    return m.calls.map(x => x.args[0].length);
  };
  assert.deepEqual(await run(0), [1, 1, 1, 1], 'without gathering: four one-photo requests, 36 cells wait for a second round trip');
  assert.deepEqual(await run(GATHER_MS), [20, 20], 'with gathering: two full batches at once, nobody waits behind them');
});

// FIX-main시험(이슈 3270): 기기가 바쁘면 보관본 찾기 답이 GATHER_MS보다 늦게 와서 첫 묶음이 1~4장짜리로 쪼개졌다(CI 사진 속도 시험 간헐 실패).
// 찾는 동안 hold()로 알리면, 모으기는 그 칸들이 다 답할 때까지 한다 — 답이 언제 오든 꽉 찬 묶음. 답이 안 와도 HOLD_MAX_MS 뒤에는 보낸다.
test('gather: cells still looking in the phone copy are waited for, so slow lookups do not split the first batches', async () => {
  const m = manual(), c = clock();
  const l = createThumbLoader({fetchUrls: m.fn, fetchBytes: async () => 'blob:x', now: c.now, setTimer: c.setTimer, gatherMs: GATHER_MS});
  const releases = Array.from({length: 40}, () => l.hold());
  // 첫 칸은 바로, 나머지는 모으기 창이 지난 뒤에 하나씩 답이 온다.
  l.get('p0', 'small', VISIBLE).catch(() => {}); releases[0]();
  c.advance(GATHER_MS * 3); await settle();
  assert.equal(m.calls.length, 0, 'waits while other cells are still looking');
  for (let i = 1; i < 40; i++) { l.get('p' + i, 'small', i < 24 ? VISIBLE : NEAR).catch(() => {}); releases[i](); c.advance(5); await tick(); }
  c.advance(GATHER_MS); await settle();
  assert.deepEqual(m.calls.map(x => x.args[0].length), [20, 20], 'two full batches, not a one-photo request first');
});

test('gather: a lookup that never answers holds the queue at most HOLD_MAX_MS, and a cleared queue forgets old holds', async () => {
  const m = manual(), c = clock();
  const l = createThumbLoader({fetchUrls: m.fn, fetchBytes: async () => 'blob:x', now: c.now, setTimer: c.setTimer, gatherMs: GATHER_MS});
  l.hold(); // 답하지 않는 칸
  l.get('a', 'small', VISIBLE).catch(() => {});
  c.advance(GATHER_MS); await settle();
  assert.equal(m.calls.length, 0);
  c.advance(HOLD_MAX_MS); await settle();
  assert.deepEqual(m.calls.map(x => x.args[0]), [['a']], 'sent once the hold limit passed');
  const old = l.hold(); l.clear(); old();
  l.get('b', 'small', VISIBLE).catch(() => {});
  c.advance(GATHER_MS); await settle();
  assert.equal(m.calls.length, 2, 'holds from before clear() do not delay the new queue');
  const bytes = createThumbLoader({fetchBytes: async () => 'blob:x', gatherMs: GATHER_MS});
  assert.equal(typeof bytes.hold(), 'function', 'one-by-one path: hold is a no-op');
});

test('gather: visible cells still go before nearby ones, and the bytes path is not delayed', async () => {
  const m = manual(), c = clock();
  const l = createThumbLoader({fetchUrls: m.fn, fetchBytes: async () => 'blob:x', now: c.now, setTimer: c.setTimer, gatherMs: GATHER_MS, batchMax: 3});
  for (const id of ['n1', 'n2']) { l.get(id, 'small', NEAR).catch(() => {}); await tick(); }
  for (const id of ['v1', 'v2']) { l.get(id, 'small', VISIBLE).catch(() => {}); await tick(); }
  assert.equal(m.calls.length, 0, 'waits for the gather window');
  c.advance(GATHER_MS); await settle();
  assert.deepEqual(m.calls[0].args[0], ['v1', 'v2', 'n1']);
  const b = manual();
  const bytes = createThumbLoader({fetchBytes: b.fn, now: c.now, setTimer: c.setTimer, gatherMs: GATHER_MS});
  bytes.get('x', 'small', VISIBLE).catch(() => {}); await settle();
  assert.equal(b.calls.length, 1, 'one-by-one path asks at once');
});

// SPEEDNAV(요청 #4488): 화면을 옮기면 떠난 화면의 사진 주소 요청이 새 화면 자리를 막지 않고, 미리 받기는 조용할 때만 간다.
test('yieldTurn: batches nobody looks at are taken back, a visible one stays, idle ones wait for the next quiet turn', async () => {
  const m = manual(); let open = [];
  const quiet = () => new Promise(done => open.push(done));
  const l = createThumbLoader({fetchUrls: m.fn, fetchBytes: async () => 'blob:x', batchMax: 1, quiet});
  const left = l.get('left', 'small', VISIBLE), seen = l.get('seen', 'small', VISIBLE), idle = l.get('idle', 'small', IDLE);
  left.catch(() => {}); seen.catch(() => {});
  await settle();
  assert.deepEqual(m.calls.map(c => c.args[0][0]), ['left', 'seen'], 'idle waits while the screen is busy');
  open.splice(0).forEach(done => done()); await settle();
  assert.equal(m.calls[2].args[0][0], 'idle');
  l.drop('left', 'small');
  assert.equal(l.yieldTurn(), 2);
  assert.deepEqual(m.calls.map(c => c.args[2].signal.aborted), [true, false, true]);
  m.calls[0].reject(new Error('aborted')); m.calls[2].reject(new Error('aborted'));
  await assert.rejects(left, e => e.code === 'dropped');
  await settle();
  assert.equal(m.calls.length, 3, 'the idle one is asked again only after the screen is quiet');
  open.splice(0).forEach(done => done()); await settle();
  assert.equal(m.calls[3].args[0][0], 'idle');
  m.calls[3].resolve({urls: {idle: 'https://t.example/i'}}); m.calls[1].resolve({urls: {seen: 'https://t.example/s'}});
  assert.equal(await idle, 'https://t.example/i'); assert.equal(await seen, 'https://t.example/s');
});
