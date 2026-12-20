// 옷 그림 작은 사본(app/photo-thumbs.js): 한 번에 묶어 읽기 · 표가 없으면 원본 길 · 바뀐 그림의 사본만 지우기 · 계정이 바뀌면 넣지 않음.
import test from 'node:test';
import assert from 'node:assert/strict';
const T = await import('../app/photo-thumbs.js');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(30, 1)]).toString('base64');
function runtime(answer) { const calls = []; let ws = 'w1'; return {calls, move: v => { ws = v; }, context: {read: () => ({workspace: {id: ws}})}, api: async (url, opt = {}) => { calls.push({url, ...opt}); return answer(url, opt); }}; }

test('같은 순간에 찾는 그림은 한 번에 읽고, 없는 그림은 null', async () => {
  const rt = runtime(() => [{file_id: 'a', image: WEBP}]);
  const [a, again, b] = await Promise.all([T.findThumb('a', rt), T.findThumb('a', rt), T.findThumb('b', rt)]);
  assert.equal(rt.calls.length, 1); assert.match(rt.calls[0].url, /workspace_id=eq\.w1&file_id=in\.\(a,b\)/);
  assert.equal(a.type, 'image/webp'); assert.equal(again.size, 34); assert.equal(b, null);
});
test('표가 없거나 읽지 못하면 null(원본 길로)', async () => {
  assert.equal(await T.findThumb('a', runtime(() => { throw Object.assign(new Error('x'), {status: 404}); })), null);
});
test('사본 넣기는 겹치면 그대로 두고, 너무 크거나 계정이 바뀌었으면 넣지 않는다', async () => {
  const rt = runtime(() => null), small = new Blob([Buffer.from(WEBP, 'base64')]);
  assert.equal(await T.saveThumb('a', small, rt), true); assert.match(rt.calls[0].prefer, /ignore-duplicates/); assert.deepEqual(rt.calls[0].body, {workspace_id: 'w1', file_id: 'a', image: WEBP});
  assert.equal(await T.saveThumb('a', new Blob([Buffer.alloc(100000)]), rt), false);
  assert.equal(await T.saveThumb('a', small, rt, 'other'), false); assert.equal(rt.calls.length, 1);
});
test('원본을 나중에 고친 그림의 사본만 지운다', async () => {
  const rt = runtime((_u, o) => o.method ? null : [{file_id: 'old', created_at: '2026-12-01T00:00:00Z'}, {file_id: 'same', created_at: '2026-12-01T00:00:00Z'}, {file_id: 'gone', created_at: '2026-12-01T00:00:00Z'}]);
  assert.equal(await T.dropOldThumbs([{id: 'old', time: '2026-12-02T00:00:00Z'}, {id: 'same', time: '2026-11-30T00:00:00Z'}], rt), 1);
  assert.match(rt.calls[0].url, /file_id=in\.\(old,same\)&select=file_id,created_at$/); assert.match(rt.calls[1].url, /file_id=in\.\(old\)$/); assert.equal(rt.calls[1].method, 'DELETE');
  const none = runtime(() => []); assert.equal(await T.dropOldThumbs([{id: 'x'}], none), 0); assert.equal(none.calls.length, 0);
});

test('표가 커도(사본 수천 장) 물은 그림은 빠짐없이: 40개씩 묶어 묻고, 지문이 달라진 것은 묻지 않고 지운다', async () => {
  const rt = runtime((u, o) => o.method ? null : u.match(/in\.\((.*)\)/)[1].split(',').map(file_id => ({file_id, created_at: '2026-12-01T00:00:00Z'})));
  assert.equal(await T.dropOldThumbs(Array.from({length: 90}, (_, i) => ({id: 'f' + i, time: '2026-12-02T00:00:00Z'})), rt), 90); assert.deepEqual(rt.calls.map(c => c.method || 'GET'), ['GET', 'GET', 'GET', 'DELETE', 'DELETE', 'DELETE']);
  const now = runtime(() => null); assert.equal(await T.dropThumbs(['a', 'b', 'a'], now), 2); assert.match(now.calls[0].url, /workspace_id=eq\.w1&file_id=in\.\(a,b\)$/); assert.equal(await T.dropThumbs([], now), 0); assert.equal(now.calls.length, 1);
  await assert.rejects(T.dropThumbs(['a'], runtime(() => { throw new Error('x'); })), /x/);
});
test('시트 그림의 지문: 처음 알게 된 지문으로는 다시 받지 않고, 달라지면 새 주소로 다시 받는다', async () => {
  const m = await import('../app/diary-data.js'), urls = [];
  assert.equal(m.photoTag('n', 'f', ''), ''); assert.equal(m.photoTag('n', 'f', 'v1'), ''); assert.equal(m.photoTag('n', 'f', ''), ''); assert.equal(m.photoTag('n', 'f', 'v2'), 'v2'); assert.equal(m.photoTag('n', 'f', 'v2'), 'v2'); assert.equal(m.photoTag('n', 'g', 'v1'), 'v1');
  const rt = {config: {url: 'https://x.test', key: 'k'}, context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w8'}})}, session: {ensure: async () => true, read: () => ({access_token: 't'})}, api: async () => []};
  const fetcher = async u => { urls.push(new URL(u).searchParams.get('v')); return new Response(new Blob(['x']), {headers: {'content-type': 'image/jpeg'}}); }, get = ver => m.diaryPhotoUrl('n', 'f', 'large', {rt, fetcher, via: 'photo', ver});
  const a = await get('v1'); assert.equal(await get('v1'), a); assert.notEqual(await get('v2'), a); assert.deepEqual(urls, ['v1', 'v2']); assert.equal(m.readyDiaryPhotoUrl('n', 'f', 'large', 'v1'), a); m.clearPhotoCache();
});

test('keep한 첨부 사진은 사본이 있으면 서버 사진 길을 부르지 않고, keep이 아니면 사본을 찾지 않는다', async () => {
  const m = await import('../app/diary-data.js'), calls = [];
  const rt = {config: {url: 'https://x.test', key: 'k'}, context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w9'}})}, session: {ensure: async () => true, read: () => ({access_token: 't'})}, api: async url => { calls.push(url); return [{file_id: 'cover', image: WEBP}]; }};
  let fetched = 0; const fetcher = async () => { fetched++; return new Response(new Blob(['x']), {headers: {'content-type': 'image/jpeg'}}); };
  await m.diaryPhotoUrl('n', 'cover', 'small', {rt, fetcher, keep: true}); assert.equal(fetched, 0); assert.equal(calls.length, 1);
  await m.diaryPhotoUrl('n', 'other', 'small', {rt, fetcher}); await m.diaryPhotoUrl('n', 'cover', 'large', {rt, fetcher, keep: true});
  assert.equal(fetched, 2); assert.equal(calls.length, 1); m.clearPhotoCache();
});
