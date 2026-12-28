import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

// S69 STORE-계정삭제: Edge 함수 account-delete. 실제 handler, 가짜 Supabase(가짜 fetch) — 운영 접속 없음.
// 지키는 것: 비로그인·위임 열쇠 401, 확인 글자 틀리면 DB를 부르지 않음, 화면이 보낸 id는 DB에 넘기지 않음,
// 파일은 DB가 돌려준 받는 모양만 서버 키로 지움, 지운 뒤 모든 로그인 끊기, 거절 이유는 이름만, 로그에 경로·토큰 없음.
const { createAccountDeleteHandler, filesByBucket, CONFIRM_WORD } = await import('../../supabase/functions/account-delete/handler.ts');
const SB = 'https://synthetic.supabase.test';
const USER = '20000000-0000-4000-8000-000000000001';
const PAGE = '31000000-0000-4000-8000-00000000000a', MEDIA = '32000000-0000-4000-8000-00000000000a', EVENT = '33000000-0000-4000-8000-00000000000a';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = payload => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.sig`;
const at = ago => Math.floor(Date.now() / 1000) - ago;
const LOGIN = jwt({ sub: USER, role: 'authenticated', aud: 'authenticated', iat: at(5) });
const DELEGATED = jwt({ sub: USER, role: 'authenticated', aud: 'authenticated', iat: at(5), client_id: 'outside-app' });
const env = key => ({ SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'synthetic-anon', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-only' })[key];

const WS = '40000000-0000-4000-8000-000000000001';
const DRIVE_RT = 'synthetic-drive-refresh-1234', CAL_RT = 'synthetic-cal-refresh-5678', CAL_AT = 'synthetic-cal-access-0000';
function fake({ check = { ok: true }, del = { ok: true, files: [] }, delStatus = 200, storageStatus = 200,
  owners = [{ workspace_id: WS, role: 'owner' }], drive = [{ refresh_token: DRIVE_RT }], cal = [{ refresh_token: CAL_RT, access_token: CAL_AT }],
  revoke = () => new Response('{}', { status: 200 }) } = {}) {
  const calls = [];
  const fn = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const headers = Object.fromEntries(new Headers(init.headers || {}).entries());
    calls.push({ url, method: init.method || 'GET', headers, body: init.body ? String(init.body) : '' });
    const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (url === `${SB}/auth/v1/user`) return headers.authorization === 'Bearer bad' ? out({ msg: 'bad' }, 401) : out({ id: USER, role: 'authenticated' });
    if (url === `${SB}/rest/v1/rpc/app_account_delete_check`) return out(check);
    if (url === `${SB}/rest/v1/rpc/app_account_delete`) return out(del, delStatus);
    if (url.startsWith(`${SB}/storage/v1/object/`)) return out([], storageStatus);
    if (url === `${SB}/auth/v1/logout?scope=global`) return new Response(null, { status: 204 });
    if (url.startsWith(`${SB}/rest/v1/app_workspace_members?`)) return out(owners);
    if (url.startsWith(`${SB}/rest/v1/app_drive_connections?`)) return out(drive);
    if (url.startsWith(`${SB}/rest/v1/app_google_calendar_connections?`)) return out(cal);
    if (url === 'https://oauth2.googleapis.com/revoke') return revoke(init);
    return out({}, 404);
  };
  return { fn, calls };
}
const logs = [];
const make = f => createAccountDeleteHandler({ env, fetch: f.fn, log: c => logs.push(c) });
const post = (token, body, extra = {}) => new Request(`${SB}/functions/v1/account-delete`, {
  method: 'POST', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body),
});

test('no login, bad login and delegated key are 401 before any DB call', async () => {
  for (const token of ['', 'bad', DELEGATED]) {
    const f = fake(); const res = await make(f)(post(token, { action: 'delete', confirm: CONFIRM_WORD }));
    assert.equal(res.status, 401, token || 'none');
    assert.ok(!f.calls.some(c => c.url.includes('/rest/v1/') || c.url.includes('/storage/')), 'no DB or storage call');
  }
  const opt = await make(fake())(new Request(`${SB}/functions/v1/account-delete`, { method: 'OPTIONS' }));
  assert.equal(opt.status, 204);
  assert.equal((await make(fake())(new Request(`${SB}/functions/v1/account-delete`, { method: 'GET', headers: { Authorization: `Bearer ${LOGIN}` } }))).status, 405);
});

test('check passes the DB answer through with the user token only; refusal names only', async () => {
  let f = fake(); let res = await make(f)(post(LOGIN, { action: 'check', workspace_id: 'someone-else', user_id: 'someone-else' }));
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { ok: true });
  const rpc = f.calls.find(c => c.url.endsWith('/rpc/app_account_delete_check'));
  assert.equal(rpc.headers.authorization, `Bearer ${LOGIN}`);
  assert.equal(rpc.headers.apikey, 'synthetic-anon');
  assert.equal(rpc.body, '{}', '화면이 보낸 id는 DB에 넘기지 않는다');
  f = fake({ check: { ok: false, code: 'ACCOUNT_OPERATOR_KEEP' } });
  assert.deepEqual(await (await make(f)(post(LOGIN, { action: 'check' }))).json(), { ok: false, code: 'ACCOUNT_OPERATOR_KEEP' });
  f = fake({ check: { ok: false, code: 'SOMETHING<script>' } });
  assert.deepEqual(await (await make(f)(post(LOGIN, { action: 'check' }))).json(), { ok: false, code: 'ACCOUNT_DELETE_UNAVAILABLE' });
});

test('delete needs the confirm word; wrong word never reaches the DB', async () => {
  for (const confirm of ['', '지우기', 'delete', null]) {
    const f = fake(); const res = await make(f)(post(LOGIN, { action: 'delete', confirm }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { ok: false, code: 'ACCOUNT_CONFIRM_MISMATCH', error: 'ACCOUNT_CONFIRM_MISMATCH' });
    assert.ok(!f.calls.some(c => c.url.includes('/rest/v1/')));
  }
  const f = fake(); assert.equal((await make(f)(post(LOGIN, { action: 'wipe' }))).status, 400);
});

test('delete: DB with user token, only accepted file shapes removed with the server key, then every login ends', async () => {
  logs.length = 0;
  const files = [
    { b: 'share-page-media', p: `${PAGE}/${MEDIA}.jpg` },
    { b: 'team-event-media', p: `${EVENT}/p1.jpg` },
    { b: 'team-event-media', p: `${EVENT}/p1-thumb.jpg` },
    { b: 'team-event-media', p: `${EVENT}/p1.jpg` },
    { b: 'other-bucket', p: `${PAGE}/${MEDIA}.jpg` },
    { b: 'share-page-media', p: `../${PAGE}/x.jpg` },
    { b: 'share-page-media', p: `${PAGE}/${MEDIA}.png` },
  ];
  const f = fake({ del: { ok: true, files } });
  const res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD, workspace_id: 'someone-else' }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, files_left: 0, google_revoke: 'done' });
  const rpc = f.calls.find(c => c.url.endsWith('/rpc/app_account_delete'));
  assert.equal(rpc.headers.authorization, `Bearer ${LOGIN}`);
  assert.deepEqual(JSON.parse(rpc.body), { p_confirm: '삭제' });
  const storage = f.calls.filter(c => c.url.includes('/storage/'));
  assert.deepEqual(storage.map(c => [c.method, c.url.slice(SB.length), JSON.parse(c.body)]), [
    ['DELETE', '/storage/v1/object/share-page-media', { prefixes: [`${PAGE}/${MEDIA}.jpg`] }],
    ['DELETE', '/storage/v1/object/team-event-media', { prefixes: [`${EVENT}/p1.jpg`, `${EVENT}/p1-thumb.jpg`] }],
  ]);
  for (const c of storage) assert.equal(c.headers.authorization, 'Bearer synthetic-service-only');
  const out = f.calls.at(-1);
  assert.equal(out.url, `${SB}/auth/v1/logout?scope=global`);
  assert.equal(out.headers.authorization, `Bearer ${LOGIN}`);
  // 서버 키는 버킷 요청과 삭제 흐름의 토큰 읽기에만, 사용자 토큰은 Auth·DB 함수에만.
  const tokenRead = c => /\/rest\/v1\/(app_workspace_members|app_drive_connections|app_google_calendar_connections)\?/.test(c.url);
  for (const c of f.calls.filter(c => !c.url.includes('/storage/') && !tokenRead(c))) assert.notEqual(c.headers.authorization, 'Bearer synthetic-service-only');
  for (const c of f.calls.filter(tokenRead)) assert.equal(c.method, 'GET');
  assert.ok(logs.every(l => /^[a-z_]+$/.test(l)), 'logs are codes only');
});

test('delete: refusal names and failures; storage failure still reports done with a count', async () => {
  let f = fake({ del: { message: 'ACCOUNT_GROUP_ADMIN_MOVE' }, delStatus: 400 });
  let res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }));
  assert.equal(res.status, 409); assert.deepEqual(await res.json(), { ok: false, code: 'ACCOUNT_GROUP_ADMIN_MOVE', error: 'ACCOUNT_GROUP_ADMIN_MOVE' });
  assert.ok(!f.calls.some(c => c.url.includes('/storage/') || c.url.includes('/logout')));
  f = fake({ del: { message: 'function public.app_account_delete(text) does not exist' }, delStatus: 404 });
  res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }));
  assert.equal(res.status, 503); assert.deepEqual(await res.json(), { ok: false, code: 'NOT_READY', error: 'NOT_READY' });
  f = fake({ del: { message: 'boom' }, delStatus: 500 });
  res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }));
  assert.equal(res.status, 502); assert.deepEqual(await res.json(), { ok: false, code: 'DB_FAILED', error: 'DB_FAILED' });
  f = fake({ del: { ok: true, files: [{ b: 'share-page-media', p: `${PAGE}/${MEDIA}.jpg` }] }, storageStatus: 500 });
  res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }));
  assert.deepEqual(await res.json(), { ok: true, files_left: 1, google_revoke: 'done' });
  assert.ok(f.calls.some(c => c.url.endsWith('/logout?scope=global')));
});

test('filesByBucket keeps only known buckets and shapes, without duplicates', () => {
  assert.deepEqual([...filesByBucket([{ b: 'share-page-media', p: `${PAGE}/${MEDIA}.jpg` }, { b: 'x', p: 'y' }, null, 'z']).entries()], [['share-page-media', [`${PAGE}/${MEDIA}.jpg`]]]);
  assert.equal(filesByBucket('nope').size, 0);
});

test('static: index wires only env, web CORS and the handler; no new secret names', () => {
  const index = readFileSync('supabase/functions/account-delete/index.ts', 'utf8');
  assert.match(index, /withWebCors\(createAccountDeleteHandler\(\{ env: \(name: string\) => Deno\.env\.get\(name\) \}\)\)/);
  const handler = readFileSync('supabase/functions/account-delete/handler.ts', 'utf8');
  const names = [...new Set([...handler.matchAll(/env\("([A-Z_]+)"\)/g)].map(m => m[1]))].sort();
  assert.deepEqual(names, ['SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL']);
  assert.doesNotMatch(handler, /console\.log|admin\.auth|deleteUser|\/admin\/users/);
});

// 요청 #3648 L2(2026-12-11 사용자 결정): 탈퇴 때 구글 연결 자동으로 끊기.
const revokes = f => f.calls.filter(c => c.url === 'https://oauth2.googleapis.com/revoke');
const tokenReads = f => f.calls.filter(c => /\/rest\/v1\/(app_workspace_members|app_drive_connections|app_google_calendar_connections)\?/.test(c.url));

test('L2 delete: stored Google tokens are read just before the DB delete and revoked after it, body is the token only', async () => {
  const f = fake();
  const res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD, workspace_id: 'someone-else', user_id: 'someone-else' }));
  assert.deepEqual(await res.json(), { ok: true, files_left: 0, google_revoke: 'done' });
  const idx = u => f.calls.findIndex(c => c.url.includes(u));
  const reads = tokenReads(f);
  assert.equal(reads.length, 3);
  // 로그인 id로만 고른다(화면이 보낸 id는 쓰지 않음).
  assert.ok(reads[0].url.includes(`user_id=eq.${USER}`) && reads[0].url.includes('role=eq.owner'));
  assert.ok(reads[1].url.includes(`workspace_id=eq.${WS}`));
  assert.ok(reads[2].url.includes(`user_id=eq.${USER}`));
  assert.ok(!reads.some(c => c.url.includes('someone-else')));
  for (const c of reads) assert.equal(c.headers.authorization, 'Bearer synthetic-service-only');
  const rpcAt = idx('/rpc/app_account_delete');
  assert.ok(f.calls.indexOf(reads.at(-1)) < rpcAt, '토큰은 DB 삭제 전에 읽는다');
  const rv = revokes(f);
  assert.deepEqual(rv.map(c => c.body), [`token=${DRIVE_RT}`, `token=${CAL_RT}`], '갱신 열쇠 우선, 몸통은 token 하나');
  for (const c of rv) {
    assert.ok(f.calls.indexOf(c) > rpcAt, 'revoke는 DB 삭제가 끝난 뒤');
    assert.equal(c.method, 'POST');
    assert.equal(c.headers['content-type'], 'application/x-www-form-urlencoded');
    assert.equal(c.headers.authorization, undefined, 'revoke에 로그인·서버 키를 싣지 않는다');
  }
  assert.ok(f.calls.indexOf(rv.at(-1)) < idx('/auth/v1/logout'));
});

test('L2 delete: revoke failure or Google down still deletes; result says failed in one line, logs a code only', async () => {
  logs.length = 0;
  let f = fake({ revoke: () => new Response(JSON.stringify({ error: 'server_error' }), { status: 503 }) });
  let res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, { ok: true, files_left: 0, google_revoke: 'failed' });
  assert.ok(f.calls.some(c => c.url.endsWith('/logout?scope=global')));
  assert.ok(logs.includes('google_revoke_failed'));
  assert.ok(!JSON.stringify(body).includes('synthetic-') && logs.every(l => /^[a-z_]+$/.test(l)), '응답·로그에 토큰 없음');
  f = fake({ revoke: () => { throw new Error('network'); } });
  assert.equal((await (await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }))).json()).google_revoke, 'failed');
  // 갱신 열쇠가 이미 무효면(연결이 이미 끊김) 끊긴 것으로 본다.
  f = fake({ cal: [], revoke: () => new Response(JSON.stringify({ error: 'invalid_token' }), { status: 400 }) });
  assert.equal((await (await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }))).json()).google_revoke, 'done');
  // 접근 토큰만 남은 캘린더 연결이 무효면 끊었다고 하지 않는다.
  f = fake({ drive: [], cal: [{ access_token: CAL_AT }], revoke: () => new Response(JSON.stringify({ error: 'invalid_token' }), { status: 400 }) });
  assert.equal((await (await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }))).json()).google_revoke, 'failed');
  // 토큰 읽기가 실패해도 삭제는 진행.
  f = fake({ owners: [], drive: [], cal: [] });
  res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }));
  assert.deepEqual(await res.json(), { ok: true, files_left: 0, google_revoke: 'none' });
  assert.equal(revokes(f).length, 0);
  // 같은 토큰은 한 번만.
  f = fake({ drive: [{ refresh_token: CAL_RT }] });
  await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }));
  assert.equal(revokes(f).length, 1);
});

test('L2: check, wrong confirm word and DB refusal never read tokens or revoke', async () => {
  let f = fake(); await make(f)(post(LOGIN, { action: 'check' }));
  assert.equal(tokenReads(f).length, 0); assert.equal(revokes(f).length, 0);
  f = fake(); await make(f)(post(LOGIN, { action: 'delete', confirm: '지우기' }));
  assert.equal(tokenReads(f).length, 0); assert.equal(revokes(f).length, 0);
  f = fake({ del: { message: 'ACCOUNT_OPERATOR_KEEP' }, delStatus: 400 });
  const res = await make(f)(post(LOGIN, { action: 'delete', confirm: CONFIRM_WORD }));
  assert.equal(res.status, 409);
  assert.equal(revokes(f).length, 0, 'DB가 거절하면 구글 연결을 끊지 않는다(계정이 남음)');
  for (const token of ['', 'bad', DELEGATED]) {
    f = fake(); await make(f)(post(token, { action: 'delete', confirm: CONFIRM_WORD }));
    assert.equal(tokenReads(f).length, 0); assert.equal(revokes(f).length, 0);
  }
});

test('L2 static: the server-key token read lives only in the delete branch of account-delete', () => {
  const handler = readFileSync('supabase/functions/account-delete/handler.ts', 'utf8');
  // 토큰 칸 이름은 읽기 함수 몸통 안에만.
  const start = handler.indexOf('async function readGoogleTokensForDelete(');
  const end = handler.indexOf('\n  }\n', start);
  assert.ok(start > 0 && end > start);
  const outside = handler.slice(0, start) + handler.slice(end);
  assert.doesNotMatch(outside.replace(/^\s*\/\/.*$/gm, ''), /refresh_token|access_token|app_drive_connections|app_google_calendar_connections/);
  // 읽기 함수는 한 곳에서만, 삭제 갈래(확인 글자 검사 뒤·DB 삭제 전)에서 부른다.
  const calls = [...handler.matchAll(/readGoogleTokensForDelete\(/g)].map(m => m.index);
  assert.equal(calls.length, 2, '정의 1 + 부르기 1');
  const at = calls[1];
  assert.ok(at > handler.indexOf('if (action !== "delete")'));
  assert.ok(at > handler.indexOf('if (body?.confirm !== CONFIRM_WORD)'));
  assert.ok(at < handler.indexOf('rpc(auth, "app_account_delete", {'));
  // revoke 주소는 Google 한 곳뿐.
  assert.deepEqual([...new Set(handler.match(/https:\/\/[a-z0-9.-]+\/[a-z/]*/g))], ['https://oauth2.googleapis.com/revoke']);
  // 이 길을 다른 Edge 함수가 쓰지 않는다: revoke 주소는 account-delete 안에만.
  const hits = [];
  const walk = d => { for (const n of readdirSync(d)) { const p = `${d}/${n}`; if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|mjs|js)$/.test(n) && readFileSync(p, 'utf8').includes('oauth2.googleapis.com/revoke')) hits.push(p); } };
  walk('supabase/functions');
  assert.deepEqual(hits, ['supabase/functions/account-delete/handler.ts']);
});

test('L1: 삭제 확인 창은 백업을 권하지 않는다(백업 단계·백업 칸 연결 없음)', () => {
  const src = readFileSync('app/account-delete.js', 'utf8');
  assert.doesNotMatch(src, /record-backup|recordBackup|백업할까요|먼저 백업|지금 백업/);
});

test('delete는 방금 갱신한 로그인만: 오래된 열쇠·발급 시각 없는 열쇠는 401, DB·토큰·파일·구글 호출 0번. check는 그대로', async () => {
  const base = { sub: USER, role: 'authenticated', aud: 'authenticated' };
  for (const claims of [{ ...base, iat: at(200) }, { ...base, iat: at(-300) }, base, { ...base, iat: '1' }]) {
    const f = fake(), res = await make(f)(post(jwt(claims), { action: 'delete', confirm: CONFIRM_WORD }));
    assert.equal(res.status, 401); assert.equal((await res.json()).error, 'FRESH_LOGIN_NEEDED');
    assert.deepEqual(f.calls.map(c => c.url), [`${SB}/auth/v1/user`]);
  }
  const old = fake(); assert.deepEqual(await (await make(old)(post(jwt({ ...base, iat: at(3000) }), { action: 'check' }))).json(), { ok: true });
  assert.equal((await make(fake())(post(jwt({ ...base, iat: at(100) }), { action: 'delete', confirm: CONFIRM_WORD }))).status, 200);
});

test('새 로그인 기준은 위젯 발급(auth-handoff)과 같다', async () => {
  const F = await import('../../supabase/functions/_shared/fresh-login.mjs');
  const src = readFileSync(new URL('../../supabase/functions/auth-handoff/index.ts', import.meta.url), 'utf8');
  for (const k of ['FRESH_SECONDS', 'AHEAD_SECONDS']) assert.match(src, new RegExp(`const ${k} = ${F[k]};`));
});
