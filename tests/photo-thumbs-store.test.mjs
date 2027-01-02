// 작은 사진의 바깥 저장(app/photo-thumbs-store.js, 이슈 #5560): 함께 쓰기 알림 · 읽기 스위치 · 답이 없을 때 전부터 있던 길. 네트워크 없음, 그림은 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
const T = await import('../app/photo-thumbs.js'), S = await import('../app/photo-thumbs-store.js');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(30, 1)]).toString('base64'), OTHER = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(60, 2)]).toString('base64');
const id = n => `pictureFile${n}`, tick = () => new Promise(r => setTimeout(r, 20));
function runtime(answer = () => null) {
  const calls = [];
  return {calls, context: {read: () => ({workspace: {id: 'w1'}})}, session: {ensure: async () => true, read: () => ({access_token: 'tok'})}, api: async (url, opt = {}) => { calls.push({url, ...opt}); return answer(url, opt); }};
}
const withFetch = async (fetcher, run) => { const was = globalThis.fetch; globalThis.fetch = fetcher; T.STORE.read = true; try { await run(); } finally { globalThis.fetch = was; T.STORE.read = false; } };

test('읽기 스위치는 꺼져 있다: 바깥 저장에 묻지 않고 전처럼 Supabase에서 받는다', async () => {
  assert.equal(T.STORE.read, false); let asked = 0; const was = globalThis.fetch; globalThis.fetch = async () => { asked++; return new Response(''); };
  const rt = runtime(() => [{file_id: `${id(1)}--v1`, image: WEBP}]);
  try { assert.equal((await T.findThumb(id(1), rt, {ver: 'v1'})).size, 34); } finally { globalThis.fetch = was; }
  assert.equal(asked, 0); assert.equal(rt.calls.length, 1);
});
test('함께 쓰기: Supabase에 넣고 지운 뒤 이름만 알린다(그림은 보내지 않음). 알림이 실패해도 저장은 된 것이다', async () => {
  const rt = runtime(url => { if (url.startsWith('/functions/')) throw new Error('502'); return null; }), blob = new Blob([Buffer.from(WEBP, 'base64')]);
  assert.equal(await T.saveThumb(id(1), blob, rt, 'w1', {ver: 'v1'}), true); await tick();
  assert.equal(await T.dropThumbs([`${id(1)}--v1`, 'short'], rt), 2); await tick();
  const told = rt.calls.filter(c => c.url === '/functions/v1/store-copy');
  assert.deepEqual(told.map(c => c.body), [{action: 'sync', keys: [`${id(1)}--v1`]}, {action: 'sync', keys: [`${id(1)}--v1`]}]);
  assert.equal(rt.calls[0].method, 'POST'); assert.match(rt.calls[0].url, /app_photo_thumbs/, '원본 표가 먼저');
});
test('알림은 스무 개씩, 서버가 꺼짐이라고 하면 멈춘다', async () => {
  const many = Array.from({length: 45}, (_, i) => id(i)), rt = runtime(() => ({saved: 1})), off = runtime(() => ({off: true}));
  await S.syncKeys([...many, many[0]], rt); assert.deepEqual(rt.calls.map(c => c.body.keys.length), [20, 20, 5]);
  await S.syncKeys(many, off); assert.equal(off.calls.length, 1);
});
test('읽기를 켜면 바깥 저장부터 묻고, 없는 것만 Supabase에 묻는다. 작업공간·쿠키는 보내지 않고 판을 모르는 그림은 묻지 않는다', async () => {
  const sent = [], rt = runtime(url => decodeURIComponent(url).match(/in\.\(([^)]*)\)/)[1].split(',').map(file_id => ({file_id, image: OTHER})));
  await withFetch(async (url, init) => { sent.push({url, ...init}); return Response.json({ok: true, rows: [{key: `${id(1)}--v1`, image: WEBP}, {key: 'notAskedFor1', image: WEBP}]}); }, async () => {
    const got = await Promise.all([T.findThumb(id(1), rt, {ver: 'v1'}), T.findThumb(id(2), rt, {ver: 'v2'}), T.findThumb(id(3), rt)]);
    assert.deepEqual(got.map(b => b.size), [34, 64, 64]);
  });
  assert.equal(sent.length, 1); assert.equal(sent[0].url, 'https://store.bokdoong.com/thumbs/get'); assert.deepEqual(JSON.parse(sent[0].body), {keys: [`${id(1)}--v1`, `${id(2)}--v2`]}); assert.equal(sent[0].credentials, 'omit');
  assert.match(decodeURIComponent(rt.calls[0].url), /in\.\(pictureFile2--v2,pictureFile3\)/); assert.equal(rt.calls.length, 1);
});
test('바깥 저장이 멈추거나 한도를 넘으면 Supabase에서 받고, 5분 동안은 다시 묻지 않는다', async () => {
  let asked = 0, now = 1e12; const rt = runtime(), fetcher = async () => { asked++; return new Response('{"ok":false}', {status: 503}); }, ask = () => S.readKeys([id(1)], rt, {fetcher, now: () => now});
  assert.equal((await ask()).size, 0); await ask(); assert.equal(asked, 1);
  now += S.REST_MS + 1; await ask(); assert.equal(asked, 2);
});
