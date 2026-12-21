// 사진 받기 공용 규칙(app/photo-queue.mjs): 동시에 4장까지, 크게 보기 먼저, 화면 가까이 올 때만 시작. 고치기 전에는 사진 수만큼 한꺼번에 불렀다.
import test from 'node:test';
import assert from 'node:assert/strict';
const tick = () => new Promise(r => setImmediate(r));
const Q = await import('../app/photo-queue.mjs');

test('동시에 4장까지만 받고, 실패해도 자리를 놓으며, 크게 보기는 기다리는 작은 그림보다 먼저', async () => {
  let now = 0, peak = 0; const order = [], ends = [];
  const job = name => () => { order.push(name); now++; peak = Math.max(peak, now); return new Promise((ok, no) => ends.push(fail => { now--; fail ? no(new Error(name)) : ok(name); })); };
  const all = Array.from({length: 10}, (_, i) => Q.inPhotoLane(job('s' + i)).catch(e => 'x' + e.message));
  const big = Q.inPhotoLane(job('big'), {front: true});
  await tick(); assert.deepEqual(order, ['s0', 's1', 's2', 's3']);
  ends.shift()(true); await tick(); assert.equal(order[4], 'big');
  while (ends.length) { ends.shift()(false); await tick(); }
  assert.equal(peak, Q.PHOTO_LANES); assert.equal(await big, 'big');
  assert.deepEqual(await Promise.all(all), ['xs0', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']);
});

test('화면 가까이 올 때 한 번만 시작한다(관찰할 수 없는 환경은 바로)', async () => {
  let started = 0; const box = {};
  Q.whenNear(box, () => started++); assert.equal(started, 1);
  let tell; const left = [];
  globalThis.IntersectionObserver = class { constructor(fn) { tell = fn; } observe() {} unobserve(x) { left.push(x); } };
  try {
    started = 0; Q.whenNear(box, () => started++); assert.equal(started, 0);
    tell([{target: box, isIntersecting: false}]); assert.equal(started, 0);
    tell([{target: box, isIntersecting: true}]); tell([{target: box, isIntersecting: true}]);
    assert.equal(started, 1); assert.deepEqual(left[0], box);
  } finally { delete globalThis.IntersectionObserver; }
});

test('사진 주소 받기(diaryPhotoUrl)도 서버에 동시에 4장까지만 묻는다', async () => {
  const m = await import('../app/diary-data.js');
  const rt = {config: {url: 'https://x.test', key: 'k'}, context: {read: () => ({user: {id: 'q'}, workspace: {id: 'w'}})}, session: {ensure: async () => true, read: () => ({access_token: 't'})}};
  let now = 0, peak = 0;
  const fetcher = async (url, init) => { assert.ok(init.signal); now++; peak = Math.max(peak, now); await new Promise(r => setTimeout(r, 2)); now--; return new Response(new Blob(['x']), {headers: {'content-type': 'image/png'}}); };
  const urls = await Promise.all(Array.from({length: 46}, (_, i) => m.diaryPhotoUrl('n', 'f' + i, 'small', {rt, fetcher})));
  assert.equal(urls.length, 46); assert.equal(peak, 4); m.clearPhotoCache();
});

test('곧 보일 곳 여유 폭은 하나만: scrollMargin을 아는 브라우저는 scrollMargin만, 모르면 rootMargin만(둘을 같이 주면 문서 스크롤 화면에서 여유가 두 배)', () => {
  assert.deepEqual(Q.nearOptions('300px 0px', true), {scrollMargin: '300px 0px'});
  assert.deepEqual(Q.nearOptions('300px 0px', false), {rootMargin: '300px 0px'});
});
