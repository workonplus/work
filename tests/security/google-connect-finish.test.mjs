// 구글 연결의 마지막 단계: 돌아오기(callback)는 값을 넘기기만 하고, 로그인한 화면이 finish로 마무리한다.
// 실제 public-policy-drive 함수를 지어낸 Supabase·지어낸 Google로 돌린다. 네트워크·비밀값 없음(모두 가짜 글자).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sealBox } from '../../supabase/functions/_shared/sealed-box.mjs';

const SB = 'https://sb.example.test', SERVICE = 'synthetic-service-key', LABEL = 'kptu-google-connect-v1:';
const ME = 'b0000000-0000-4000-8000-000000000001', OTHER = 'b0000000-0000-4000-8000-000000000002';
const WS = { [ME]: 'a0000000-0000-4000-8000-000000000001', [OTHER]: 'a0000000-0000-4000-8000-000000000002' };
const part = v => Buffer.from(JSON.stringify(v)).toString('base64url');
const DELEGATED = `${part({ alg: 'none' })}.${part({ sub: ME, client_id: 'synthetic-app' })}.x`;
const JWT = { 'me-jwt': ME, 'other-jwt': OTHER, [DELEGATED]: ME };
const sha = s => createHash('sha256').update(s).digest('hex');
const reply = (v, status = 200) => new Response(v === null ? null : JSON.stringify(v), { status });

let W, logs, offset = 0;
function reset(o = {}) {
  offset = 0;
  logs = [];
  W = { states: new Map(), calls: [], saved: [], drive: [], refresh: 'synthetic-refresh-token', prev: null, auth: 200, token: 200, ...o };
}
async function fakeFetch(url, init = {}) {
  const u = new URL(url), method = init.method || 'GET', p = u.pathname, q = u.searchParams;
  W.calls.push({ method, host: u.host, path: p });
  if (p === '/auth/v1/user') {
    assert.equal(init.headers.apikey, 'synthetic-anon', '사용자 확인에는 공개 키');
    if (W.auth === 'down') throw new TypeError('synthetic network');
    if (W.auth !== 200) return reply({}, W.auth);
    const id = JWT[init.headers.Authorization.replace('Bearer ', '')];
    return id ? reply({ id }) : reply({}, 401);
  }
  if (p === '/rest/v1/app_google_oauth_states') {
    if (method === 'POST') { const r = JSON.parse(init.body); W.states.set(r.state_hash, r); return reply(null, 201); }
    const hash = q.get('state_hash').replace('eq.', ''), row = W.states.get(hash);
    const hit = row && Date.parse(row.expires_at) > Date.parse(q.get('expires_at').replace('gt.', '')) ? [row] : [];
    if (method === 'GET') return reply(hit);
    assert.equal(method, 'DELETE');
    assert.equal(init.headers.Prefer, 'return=representation');
    if (hit.length) W.states.delete(hash);
    return reply(hit.map(r => ({ user_id: r.user_id })));
  }
  if (p === '/rest/v1/public_policy_drive_config') return reply([{ google_client_id: 'synthetic-client', google_client_secret: 'synthetic-secret' }]);
  if (p === '/rest/v1/rpc/app_operator_feature_workspace') return reply(null);
  if (p === '/rest/v1/app_workspace_members') return reply([{ workspace_id: WS[q.get('user_id').replace('eq.', '')], role: 'owner' }]);
  if (p === '/rest/v1/app_drive_settings') return reply([]);
  if (p === '/rest/v1/app_drive_connections' || p === '/rest/v1/app_drive_connection_clients') {
    if (method === 'PATCH') return reply([]);
    if (p.endsWith('connections')) W.drive.push(JSON.parse(init.body));
    return reply(null, 201);
  }
  if (p === '/rest/v1/app_google_calendar_connections') {
    if (method === 'GET') return reply(W.prev ? [{ refresh_token: W.prev }] : []);
    W.saved.push(JSON.parse(init.body));
    return reply(null, 201);
  }
  if (u.host === 'oauth2.googleapis.com') {
    const body = new URLSearchParams(String(init.body));
    assert.equal(body.get('code'), 'synthetic-code');
    assert.equal(body.get('redirect_uri'), `${SB}/functions/v1/public-policy-drive/callback`);
    return reply({ access_token: 'synthetic-access', refresh_token: W.refresh, expires_in: 3600, scope: '' }, W.token);
  }
  if (p === '/oauth2/v2/userinfo') return reply({ email: 'synthetic@example.test' });
  if (p === '/drive/v3/about') return reply({ user: {} });
  throw new Error('unexpected fetch ' + method + ' ' + u.host + p);
}
let handler;
globalThis.Deno = { env: { get: k => ({ SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: 'synthetic-anon' })[k] }, serve: h => { handler = h; } };
globalThis.fetch = fakeFetch;
const realNow = Date.now;
Date.now = () => realNow() + offset;
console.error = (...args) => logs.push(JSON.stringify(args));
await import('../../supabase/functions/public-policy-drive/index.ts');

const seed = (state, user = ME, ms = 10 * 60_000) => W.states.set(sha(state), { state_hash: sha(state), user_id: user, expires_at: new Date(Date.now() + ms).toISOString() });
async function back(state, query = `code=synthetic-code&state=${state}`) {
  const r = await handler(new Request(`${SB}/functions/v1/public-policy-drive/callback?${query}`));
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const u = new URL(r.headers.get('location'));
  // 이슈 5561: 돌아갈 주소는 둘 중 하나 — 서버가 만든 state에 'won' 칸이 있으면 workonplus.com, 그 밖은 모두 bokdoong.com.
  const asked = new URLSearchParams(query).get('state') || '';
  assert.equal(u.origin + u.pathname, asked.split('.').includes('won') ? 'https://workonplus.com/work/app/' : 'https://bokdoong.com/work/app/');
  return { u, ticket: new URLSearchParams(u.hash.slice(1)).get('gfin') };
}
async function finish(ticket, jwt = 'me-jwt', origin = 'https://workonplus.com') {
  const r = await handler(new Request(`${SB}/functions/v1/public-policy-drive`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) }, body: JSON.stringify({ action: 'finish', ticket }),
  }));
  return { status: r.status, origin: r.headers.get('access-control-allow-origin'), d: await r.json() };
}
const google = () => W.calls.filter(c => c.host.endsWith('googleapis.com')).length;
const count = (method, path) => W.calls.filter(c => c.method === method && c.path === '/rest/v1/' + path).length;
const noSave = () => assert.equal(W.saved.length + W.drive.length, 0);
async function ticketFor(state, user = ME) { seed(state, user); const { ticket } = await back(state); assert.ok(ticket); W.calls = []; return ticket; }

test('돌아오기는 표만 넘긴다: 구글 호출·저장·state 지우기 없음, 값은 # 뒤 봉인 안에만', async () => {
  for (const [state, view, key, native] of [
    ['calendar.won.s1', 'calendar', 'google', null], ['tasks.android.s2', 'calendar', 'google', 'android'], ['tasks.android.won.s6', 'calendar', 'google', 'android'], ['drive.won.s7', 'library', 'drive', null], ['drive.android.won.s8', 'library', 'google', 'android'],
    ['drive.s3', 'library', 'drive', null], ['drive.full.android.s4', 'library', 'google', 'android'], ['calendar.nojo.s5', 'calendar', 'google', null],
  ]) {
    reset(); seed(state);
    const { u, ticket } = await back(state);
    assert.match(ticket, /^[A-Za-z0-9_-]{40,2000}$/);
    assert.equal(u.searchParams.get('view'), view);
    assert.equal(u.searchParams.get('native'), native);
    // 화면이 옛 판이어도 조용하지 않게: 마무리 전에는 '아직 끝나지 않음'.
    assert.equal(u.searchParams.get(key), 'error');
    assert.equal(u.searchParams.get('reason'), (view === 'library' && native ? 'drive.' : '') + 'not_finished');
    assert.doesNotMatch(u.href, /synthetic-code|\.s\d/);
    assert.deepEqual(W.calls.map(c => c.method), ['GET']);
    assert.equal(W.states.size, 1);
    noSave();
  }
});

test('돌아오기: state 없음·만료·취소(코드 없음)는 표 없이 실패 주소로', async () => {
  reset();
  assert.equal((await back('calendar.won.x')).u.search, '?view=calendar&google=error&reason=invalid_state');
  assert.equal((await back('drive.x')).u.search, '?view=library&drive=error&reason=invalid_state');
  assert.equal((await back('drive.android.x')).u.search, '?view=library&google=error&reason=drive.invalid_state&native=android');
  assert.equal((await back('', 'error=access_denied&state=tasks.android.x')).u.search, '?view=calendar&google=error&reason=missing_oauth_params&native=android');
  assert.equal((await back('', 'code=synthetic-code')).ticket, null);
  seed('calendar.won.old', ME, -1);
  const old = await back('calendar.won.old');
  assert.equal(old.ticket, null);
  assert.equal(old.u.searchParams.get('reason'), 'invalid_state');
});

test('정상 길 셋: 부른 사람의 연결에 저장한다(다시 연결도 같음)', async () => {
  for (const [state, kind] of [['calendar.won.a', 'calendar'], ['tasks.android.a', 'tasks'], ['drive.a', 'drive'], ['drive.android.b', 'drive']]) {
    reset();
    const r = await finish(await ticketFor(state));
    assert.deepEqual([r.status, r.d], [200, { ok: true, kind }]);
    assert.equal(r.origin, 'https://workonplus.com');
    if (kind === 'drive') assert.equal(W.drive[0].workspace_id, WS[ME]);
    else assert.deepEqual([W.saved[0].user_id, W.saved[0].refresh_token, W.saved[0].google_email], [ME, 'synthetic-refresh-token', 'synthetic@example.test']);
    assert.equal(W.states.size, 0);
  }
});

test('캘린더: 구글이 갱신 열쇠를 다시 주지 않으면 있던 것을 유지한다', async () => {
  reset({ refresh: undefined, prev: 'synthetic-kept' });
  assert.equal((await finish(await ticketFor('calendar.won.keep'))).status, 200);
  assert.equal(W.saved[0].refresh_token, 'synthetic-kept');
});

test('다른 계정이 시작한 연결은 마무리되지 않는다: 구글 호출·저장 없음, 그 값은 끝', async () => {
  for (const state of ['calendar.won.o', 'tasks.android.o', 'drive.o']) {
    reset();
    const ticket = await ticketFor(state, OTHER);
    const r = await finish(ticket);
    assert.deepEqual([r.status, r.d.error], [403, 'owner_mismatch']);
    assert.ok(r.d.message);
    assert.equal(google(), 0);
    noSave();
    assert.equal((await finish(ticket, 'other-jwt')).d.error, 'state_used');
    noSave();
  }
});

test('같은 값은 한 번만: 차례로 두 번도, 동시에 두 번도', async () => {
  reset();
  let ticket = await ticketFor('calendar.won.twice');
  assert.equal((await finish(ticket)).status, 200);
  assert.deepEqual([(await finish(ticket)).status, W.saved.length], [409, 1]);
  reset();
  ticket = await ticketFor('calendar.won.race');
  const both = await Promise.all([finish(ticket), finish(ticket)]);
  assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
  assert.equal(W.calls.filter(c => c.host === 'oauth2.googleapis.com').length, 1);
});

test('여러 탭: 탭마다 시작한 연결이 따로 끝난다', async () => {
  reset();
  const a = await ticketFor('calendar.won.tab1'), b = await ticketFor('drive.tab2');
  assert.equal((await finish(b)).d.kind, 'drive');
  assert.equal((await finish(a)).d.kind, 'calendar');
});

test('시간이 지나면 거절: 표 5분, state는 제 만료까지', async () => {
  reset();
  let ticket = await ticketFor('calendar.won.late');
  offset = 5 * 60_000 + 1000;
  assert.deepEqual([(await finish(ticket)).status, (await finish(ticket)).d.error], [400, 'ticket_invalid']);
  reset(); seed('calendar.won.soon', ME, 60_000);
  ticket = (await back('calendar.won.soon')).ticket;
  offset = 61_000;
  assert.equal((await finish(ticket)).d.error, 'ticket_invalid');
  // 표는 살아 있는데 state 줄만 지난 때.
  reset(); seed('calendar.won.gone', ME, -1);
  ticket = await sealBox(LABEL, SERVICE, { v: 1, sh: sha('calendar.won.gone'), c: 'synthetic-code', k: 'calendar', f: 'review', e: Date.now() + 60_000 });
  assert.deepEqual([(await finish(ticket)).status, (await finish(ticket)).d.error], [409, 'state_used']);
  assert.equal(google(), 0);
  noSave();
});

test('바뀌거나 잘리거나 다른 이름표의 표는 거절하고 DB를 부르지 않는다', async () => {
  reset();
  const ticket = await ticketFor('calendar.won.bad');
  const good = { v: 1, sh: sha('calendar.won.bad'), c: 'synthetic-code', k: 'calendar', f: 'review', e: Date.now() + 60_000 };
  const bad = [ticket.slice(0, 30) + (ticket[30] === 'A' ? 'B' : 'A') + ticket.slice(31), ticket.slice(0, -5), '', undefined, 7, 'x'.repeat(5000), await sealBox('kptu-auth-handoff-v1:', SERVICE, good)];
  for (const odd of [{ v: 2 }, { sh: 'x' }, { c: '' }, { k: 'other' }, { f: 'other' }, { e: 'later' }]) bad.push(await sealBox(LABEL, SERVICE, { ...good, ...odd }));
  for (const t of bad) assert.deepEqual([(await finish(t)).status, (await finish(t)).d.error], [400, 'ticket_invalid']);
  assert.ok(W.calls.every(c => c.path === '/auth/v1/user'));
  assert.equal((await finish(ticket)).status, 200, '거절은 진짜 표를 못 쓰게 만들지 않는다');
});

test('로그인 없음·위임 열쇠 401, 로그인 서버가 답하지 않음 503: state 줄은 그대로라 이어서 끝낼 수 있다', async () => {
  reset();
  const ticket = await ticketFor('calendar.won.login');
  for (const jwt of ['', 'unknown-jwt', DELEGATED]) assert.deepEqual([(await finish(ticket, jwt)).status, (await finish(ticket, jwt)).d.error], [401, 'login_required']);
  for (const auth of ['down', 500, 503, 429]) { W.auth = auth; assert.deepEqual([(await finish(ticket)).status, (await finish(ticket)).d.error], [503, 'auth_unavailable']); }
  assert.equal(count('DELETE', 'app_google_oauth_states'), 0);
  W.auth = 200;
  assert.equal((await finish(ticket)).status, 200);
});

test('구글이 거절하면 이름과 글을 함께 답하고 저장하지 않는다', async () => {
  reset({ token: 400 });
  const r = await finish(await ticketFor('drive.refused'));
  assert.deepEqual([r.status, r.d.error], [400, 'token_exchange_failed']);
  assert.ok(r.d.message);
  reset({ refresh: undefined });
  assert.equal((await finish(await ticketFor('drive.norefresh'))).d.error, 'refresh_token_missing');
  noSave();
});

test('답·기록에 표·코드·state·사람 id·열쇠가 남지 않는다', async () => {
  reset({ token: 400 });
  const seen = [];
  const ticket = await ticketFor('drive.quiet');
  seen.push((await finish(ticket)).d, (await finish(ticket)).d, (await finish('x')).d, (await finish(ticket, '')).d);
  const all = JSON.stringify(seen) + logs.join('');
  assert.ok(logs.length);
  for (const word of [ticket, sha('drive.quiet'), 'drive.quiet', ME, 'synthetic-', 'me-jwt']) assert.ok(!all.includes(word), word);
});

test('드라이브 시작: platform이 정확히 android일 때만 state에 표시, 다른 값은 무시', async () => {
  for (const [platform, marked] of [['android', true], ['web', false], ['Android', false], ['android.full', false], [['android'], false], [undefined, false]]) {
    reset();
    const r = await handler(new Request(`${SB}/functions/v1/public-policy-drive`, { method: 'POST', headers: { Authorization: 'Bearer me-jwt' }, body: JSON.stringify({ action: 'drive-start', platform }) }));
    const state = new URL((await r.json()).url).searchParams.get('state');
    assert.match(state, marked ? /^drive\.android\.[0-9a-f-]{72}$/ : /^drive\.[0-9a-f-]{72}$/);
  }
});

test('돌아오기 안에는 구글에 묻거나 저장하는 줄이 없다', () => {
  const source = readFileSync(new URL('../../supabase/functions/public-policy-drive/index.ts', import.meta.url), 'utf8');
  const body = source.match(/async function handleCallback\([^]*?\n}/)[0];
  assert.doesNotMatch(body, /googleapis|_connections|servicePost|servicePatch|serviceTake|exchangeCode/);
  assert.match(source, /if \(req\.method !== 'GET' \|\| action !== 'callback'\)[^]*?return await handleCallback\(url\);\n\}\);\n$/);
});
