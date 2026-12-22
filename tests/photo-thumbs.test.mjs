// 옷 그림 작은 사본(app/photo-thumbs.js): 한 번에 묶어 읽기 · 표가 없으면 원본 길 · 바뀐 그림의 사본만 지우기 · 계정이 바뀌면 넣지 않음.
import test from 'node:test';
import assert from 'node:assert/strict';
const T = await import('../app/photo-thumbs.js');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(30, 1)]).toString('base64');
const login = {config: {url: 'https://x.test', key: 'k'}, session: {ensure: async () => true, read: () => ({access_token: 't'})}};
// 사본 본문은 rt.api가 아니라 fetch로 받는다(브라우저 HTTP 캐시).
function serve(t, body) { const asked = [], old = globalThis.fetch; globalThis.fetch = async (url, opt) => { asked.push({url: String(url), cache: opt.cache, auth: opt.headers.Authorization}); return body(String(url), opt); }; t.after(() => { globalThis.fetch = old; }); return asked; }
const image = text => new Response(JSON.stringify(text ? [{image: text}] : []));
function runtime(answer) { const calls = []; let ws = 'w1'; return {calls, ...login, move: v => { ws = v; }, context: {read: () => ({workspace: {id: ws}})}, api: async (url, opt = {}) => { calls.push({url, ...opt}); return answer(url, opt); }}; }

test('같은 순간에 찾는 그림은 있는지를 한 번에 묻고, 본문은 만든 시각이 든 주소로 HTTP 캐시를 써서 받는다. 없는 그림은 null', async t => {
  const asked = serve(t, () => image(WEBP)), rt = runtime(() => [{file_id: 'a', created_at: '2026-12-01T00:00:00+00:00'}]);
  const [a, again, b] = await Promise.all([T.findThumb('a', rt), T.findThumb('a', rt), T.findThumb('b', rt)]);
  assert.equal(rt.calls.length, 1); assert.match(rt.calls[0].url, /workspace_id=eq\.w1&file_id=in\.\(a,b\)&select=file_id,created_at$/);
  assert.deepEqual(asked, [{url: 'https://x.test/rest/v1/app_photo_thumbs?workspace_id=eq.w1&file_id=eq.a&created_at=eq.2026-12-01T00%3A00%3A00%2B00%3A00&select=image', cache: 'force-cache', auth: 'Bearer t'}]);
  assert.equal(a.type, 'image/webp'); assert.equal(again.size, 34); assert.equal(b, null);
});
test('표가 없거나 읽지 못하면 null(원본 길로)', async () => {
  assert.equal(await T.findThumb('a', runtime(() => { throw Object.assign(new Error('x'), {status: 404}); })), null);
});
test('받아 둔 것이 그림이 아니면 한 번 새로 받고, 그래도 안 되면 null. 묻는 사이 계정이 바뀌면 본문을 받지 않는다', async t => {
  let good = false; const asked = serve(t, (_u, o) => o.cache === 'reload' && good ? image(WEBP) : new Response('x', {status: 500}));
  const row = [{file_id: 'a', created_at: '2026-12-01T00:00:00Z'}];
  assert.equal(await T.findThumb('a', runtime(() => row)), null); assert.deepEqual(asked.map(a => a.cache), ['force-cache', 'reload']);
  good = true; assert.equal((await T.findThumb('a', runtime(() => row))).size, 34);
  asked.length = 0; const moved = runtime(() => { moved.move('w2'); return row; }); assert.equal(await T.findThumb('a', moved), null); assert.equal(asked.length, 0);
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
test('시트 그림은 원본에서(exact) 받고 지문이 다르면 새 주소로, 서버가 확인하지 못한 그림은 사본으로 남기지 않고 잊었다가 다시 받는다', async () => {
  const m = await import('../app/diary-data.js'), asked = [], posts = []; let sure = '1';
  const rt = {config: {url: 'https://x.test', key: 'k'}, context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w8'}})}, session: {ensure: async () => true, read: () => ({access_token: 't'})}, api: async (u, o) => { if (o.method === 'POST') posts.push(o.body.file_id); return []; }};
  const fetcher = async u => { const q = new URL(u).searchParams; asked.push([q.get('v'), q.get('exact')]); return new Response(new Blob(['x']), {headers: {'content-type': 'image/jpeg', ...(sure ? {'X-Photo-Exact': sure} : {})}}); }, get = (ver, size = 'large') => m.diaryPhotoUrl('n', 'f', size, {rt, fetcher, via: 'photo', ver});
  const a = await get('v1'); assert.equal(await get('v1'), a); m.dropLoosePhotos(); assert.equal(await get('v1'), a); assert.notEqual(await get('v2'), a); assert.deepEqual(asked, [['v1', '1'], ['v2', '1']]); assert.equal(m.readyDiaryPhotoUrl('n', 'f', 'large', 'v1'), a);
  sure = '0'; const b = await get('v3'); assert.equal(m.isLoosePhoto('n', 'f', 'large', 'v3'), true); assert.equal(await get('v3'), b); m.dropLoosePhotos(); sure = '1'; assert.notEqual(await get('v3'), b); assert.equal(m.isLoosePhoto('n', 'f', 'large', 'v3'), false); assert.equal(asked.length, 4);
  // 작은 그림: 이 시험에는 그림 줄이기가 없어 줄인 것처럼 흉내 낸다
  const old = [globalThis.createImageBitmap, globalThis.document]; globalThis.createImageBitmap = async () => ({width: 10, height: 10, close() {}}); globalThis.document = {createElement: () => ({getContext: () => ({drawImage() {}}), toBlob: done => done(new Blob([Buffer.from(WEBP, 'base64')], {type: 'image/webp'}))})};
  try { for (const [value, ver] of [['0', 's0'], ['1', 's1'], ['', 's2']]) { sure = value; await get(ver, 'small'); await new Promise(r => setTimeout(r, 5)); } } finally { [globalThis.createImageBitmap, globalThis.document] = old; }
  assert.equal(posts.length, 2, '확인한 것과 예전 서버 함수(머리글 없음)만'); m.clearPhotoCache();
});

test('첨부의 작은 그림만 HTTP 캐시 것을 쓰고, 화면이 못 그린 그림은 새로 받는다', async () => {
  const m = await import('../app/diary-data.js'), modes = [];
  const rt = {...login, context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w7'}})}};
  const fetcher = async (_u, o) => { modes.push(o.cache || ''); return new Response(new Blob(['x']), {headers: {'content-type': 'image/jpeg'}}); };
  const url = await m.diaryPhotoUrl('n', 'f', 'small', {rt, fetcher}); await m.diaryPhotoUrl('n', 'f', 'large', {rt, fetcher});
  await m.forgetDiaryPhoto('n', 'f', 'small', url); await m.diaryPhotoUrl('n', 'f', 'small', {rt, fetcher});
  assert.deepEqual(modes, ['force-cache', '', 'reload']); m.clearPhotoCache();
});

test('keep한 첨부 사진은 사본이 있으면 서버 사진 길을 부르지 않고, keep이 아니면 사본을 찾지 않는다', async t => {
  const m = await import('../app/diary-data.js'), calls = [];
  const rt = {config: {url: 'https://x.test', key: 'k'}, context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w9'}})}, session: {ensure: async () => true, read: () => ({access_token: 't'})}, api: async url => { calls.push(url); return [{file_id: 'cover', created_at: '2026-12-01T00:00:00Z'}]; }};
  serve(t, () => image(WEBP));
  let fetched = 0; const fetcher = async () => { fetched++; return new Response(new Blob(['x']), {headers: {'content-type': 'image/jpeg'}}); };
  await m.diaryPhotoUrl('n', 'cover', 'small', {rt, fetcher, keep: true}); assert.equal(fetched, 0); assert.equal(calls.length, 1);
  await m.diaryPhotoUrl('n', 'other', 'small', {rt, fetcher}); await m.diaryPhotoUrl('n', 'cover', 'large', {rt, fetcher, keep: true});
  assert.equal(fetched, 2); assert.equal(calls.length, 1); m.clearPhotoCache();
});
