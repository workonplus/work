// 그림 여러 장을 볼 때 드라이브 열쇠는 작업공간마다 한 번만 받아 잠깐 같이 쓴다(_shared/drive-photo.ts). 고치기 전에는 그림마다 새로 받았다.
// 다른 작업공간 열쇠는 섞이지 않고, 구글이 거절(401)하면 버리고 새로 받으며, 본인 파일 검사는 그림마다 그대로다.
import test from 'node:test';
import assert from 'node:assert/strict';
const { createDrivePhoto } = await import('../../supabase/functions/_shared/drive-photo.ts');
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
function harness({ deny = () => false, owned = true, tokenFails = () => false } = {}) {
  const c = { grants: [], metas: [] }; let at = 0;
  const admin = { from: table => { let key; const b = { select: () => b, eq: (_k, v) => { key = v; return b; }, maybeSingle: async () => ({ error: null,
    data: table === 'public_policy_drive_config' ? { google_client_id: 'c', google_client_secret: 's' } : table === 'app_drive_connections' ? { google_refresh_token: 'r-' + key } : null }) }; return b; } };
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com') { const who = new URLSearchParams(String(init.body)).get('refresh_token'); c.grants.push(who); return tokenFails(c.grants.length) ? new Response('{}', { status: 500 }) : Response.json({ access_token: `${who}-${c.grants.length}` }); }
    if (u.hostname.endsWith('googleusercontent.com')) return new Response(JPEG, { headers: { 'Content-Type': 'image/jpeg' } });
    const auth = init.headers.Authorization; c.metas.push(auth);
    if (deny(auth)) return new Response('{}', { status: 401 });
    return Response.json({ id: decodeURIComponent(u.pathname.split('/').at(-1)), mimeType: 'image/jpeg', ownedByMe: owned, trashed: false, size: '4', thumbnailLink: 'https://lh3.googleusercontent.com/a=s220' });
  };
  return { c, photo: createDrivePhoto(admin, { fetch, log: () => {}, now: () => at }), later: ms => { at += ms; } };
}
test('한꺼번에 여러 장이어도 열쇠는 한 번, 시간이 지나면 새로, 작업공간마다 따로', async () => {
  const h = harness();
  await Promise.all(['a', 'b', 'c', 'd'].map(id => h.photo(id, 'image/jpeg', 'small', 'ws1')));
  assert.equal(h.c.grants.length, 1); assert.equal(h.c.metas.length, 4);
  await h.photo('a', 'image/jpeg', 'small', 'ws2'); assert.deepEqual(h.c.grants, ['r-ws1', 'r-ws2']); assert.match(h.c.metas.at(-1), /r-ws2/);
  h.later(5 * 60 * 1000); await h.photo('a', 'image/jpeg', 'small', 'ws1'); assert.equal(h.c.grants.length, 3);
});
test('구글이 열쇠를 거절하면 한 번만 새로 받고, 열쇠 받기 실패는 기억하지 않는다', async () => {
  const h = harness({ deny: a => a.endsWith('-1') });
  assert.equal((await h.photo('a', 'image/jpeg', 'small', 'ws1')).status, 200); assert.equal(h.c.grants.length, 2);
  const f = harness({ tokenFails: n => n === 1 });
  await assert.rejects(f.photo('a', 'image/jpeg', 'small', 'ws1'), e => e.status === 503);
  assert.equal((await f.photo('a', 'image/jpeg', 'small', 'ws1')).status, 200);
});
test('본인 파일이 아니면 열쇠를 같이 써도 그림마다 거절한다', async () => {
  const h = harness({ owned: false });
  for (const id of ['a', 'b']) await assert.rejects(h.photo(id, 'image/jpeg', 'small', 'ws1'), e => e.status === 404);
});
test('원본 그대로(original): 구글이 줄여 둔 그림을 쓰지 않고 지문과 함께, 20MB를 넘으면 null, 남의 파일·휴지통·이미지 아님은 404', async () => {
  const run = async (meta = {}) => {
    const seen = [], admin = { from: t => { const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ error: null, data: t === 'public_policy_drive_config' ? { google_client_id: 'c', google_client_secret: 's' } : { google_refresh_token: 'r' } }) }; return b; } };
    const fetch = async url => { const u = new URL(url); if (u.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 't', expires_in: 3600 }); seen.push(u.hostname + (u.searchParams.get('alt') || '')); if (u.searchParams.get('alt') === 'media') return new Response(JPEG); return Response.json({ id: 'a', mimeType: 'image/jpeg', ownedByMe: true, trashed: false, size: '7000000', md5Checksum: 'AB'.repeat(16), thumbnailLink: 'https://lh3.googleusercontent.com/a=s220', ...meta }); };
    const got = await createDrivePhoto(admin, { fetch, log: () => {} }).original('a', 'ws1'); return { got, seen };
  };
  const { got, seen } = await run(); assert.deepEqual([got.type, got.md5, (await new Response(got.body).arrayBuffer()).byteLength, seen.some(x => /googleusercontent/.test(x))], ['image/jpeg', 'ab'.repeat(16), 4, false]);
  assert.equal((await run({ size: String(21 * 1024 * 1024) })).got, null); for (const bad of [{ ownedByMe: false }, { trashed: true }, { mimeType: 'text/plain' }]) await assert.rejects(run(bad), e => e.status === 404);
});
