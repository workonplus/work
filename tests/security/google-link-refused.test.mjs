import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { withOwner } from './helpers/owner-member.mjs';
import { withEdgeShared } from './helpers/edge-shared.mjs';

// google-tasks·google-calendar 실제 코드가 앱에 주는 답: 갱신 거절('재인증')·잠깐 오류·권한 모자람·사용량 제한을 가른다. 구글·DB는 흉내.
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const NO_SCOPE = { error: { code: 403, message: 'Request had insufficient authentication scopes.', errors: [{ reason: 'insufficientPermissions' }] } };
const RATE = { error: { code: 403, message: 'Rate Limit Exceeded', errors: [{ reason: 'rateLimitExceeded' }] } };
const TASKS = 'https://www.googleapis.com/auth/tasks';

function world(fn, { fresh = true, refresh = () => json({ access_token: 'new', expires_in: 3600 }), api = () => json({ items: [] }), tokeninfo = () => json({ scope: `openid ${TASKS}` }) } = {}) {
  const source = stripTypeScriptTypes(withEdgeShared(readFileSync(new URL(`../../supabase/functions/${fn}/index.ts`, import.meta.url), 'utf8')).replace(/^import .*$/gm, ''), { mode: 'strip' });
  const conn = { user_id: 'user-a', enabled: true, calendar_ids: ['primary', 'work'], calendar_colors: {}, google_email: null, access_token: 'old', refresh_token: 'r', token_expires_at: new Date(Date.now() + (fresh ? 3600000 : -1)).toISOString() };
  const client = { auth: { getUser: async () => ({ data: { user: { id: 'user-a' } }, error: null }) }, from: table => {
    const row = () => table === 'public_policy_drive_config' ? { google_client_id: 'cid', google_client_secret: 'cs' } : conn;
    const b = { select: () => b, eq: () => b, in: () => b, update: () => b, single: async () => ({ data: row(), error: null }), maybeSingle: async () => ({ data: row(), error: null }), then: (ok, no) => Promise.resolve({ data: [], error: null }).then(ok, no) };
    return b;
  } };
  let handler;
  const Deno = { env: { get: () => 'https://sb.example' }, serve: f => { handler = f; } };
  const fetchMock = async raw => {
    const u = new URL(String(raw));
    if (u.pathname === '/token') return refresh();
    if (u.pathname === '/tokeninfo') return tokeninfo();
    if (u.pathname.endsWith('/colors')) return json({ event: {} });
    return api(u);
  };
  const quiet = { log() {}, error() {}, warn() {} };
  new Function('Deno', 'createClient', 'createTaskFiles', 'createEventFiles', 'createSeries', 'fetch', 'console', source)(Deno, withOwner(() => client), () => ({}), () => ({}), () => ({}), fetchMock, quiet);
  return async action => { const r = await handler(new Request(`https://sb.example/f?action=${action}`, { headers: { Authorization: 'Bearer token-a' } })); return { status: r.status, body: await r.json() }; };
}

for (const [fn, action] of [['google-tasks', 'overview'], ['google-calendar', 'events'], ['google-calendar', 'status']]) test(`${fn} ${action}: 갱신 거절만 '재인증', 잠깐의 오류·앱 값 문제는 아니다`, async () => {
  const refused = await world(fn, { fresh: false, refresh: () => json({ error: 'invalid_grant' }, 400) })(action);
  assert.equal(refused.status, 400); assert.match(refused.body.error, /재인증/);
  for (const refresh of [() => json({ error: 'invalid_client' }, 401), () => json({}, 503), () => json({ error: 'rate' }, 429), () => new Response('<html>', { status: 502 }), () => { throw new Error('net'); }]) {
    const r = await world(fn, { fresh: false, refresh })(action);
    assert.equal(r.status, 400); assert.doesNotMatch(JSON.stringify(r.body), /재인증|needs_reconnect|scope_missing/);
  }
  const back = await world(fn, { fresh: false })(action);
  assert.equal(back.status, 200); assert.equal(back.body.error, undefined);
});

test('google-tasks overview: 권한 칸 빠짐만 needs_reconnect, 사용량 제한 403과 권한 확인이 잠깐 안 된 것은 아니다', async () => {
  assert.equal((await world('google-tasks', { api: () => json(NO_SCOPE, 403) })('overview')).body.needs_reconnect, true);
  assert.equal((await world('google-tasks', { tokeninfo: () => json({ scope: 'openid' }) })('overview')).body.needs_reconnect, true);
  const rate = await world('google-tasks', { api: () => json(RATE, 403) })('overview');
  assert.equal(rate.status, 400); assert.equal(rate.body.needs_reconnect, undefined); assert.doesNotMatch(rate.body.error, /재인증|권한/);
  for (const tokeninfo of [() => json({}, 503), () => json({}, 429), () => { throw new Error('net'); }]) {
    const r = await world('google-tasks', { tokeninfo })('overview');
    assert.deepEqual([r.status, r.body.authorized, r.body.needs_reconnect], [200, true, false]);
  }
});

test('google-calendar: 권한 칸 빠짐이면 scope_missing, 사용량 제한·한 달력만 막힌 것은 아니다', async () => {
  for (const action of ['events', 'status']) {
    const no = await world('google-calendar', { api: () => json(NO_SCOPE, 403) })(action);
    assert.equal(no.status, 200); assert.equal(no.body.scope_missing, true, action); assert.match(no.body.warning, /권한/);
    for (const body of [RATE, { error: { message: 'The caller does not have permission' } }]) {
      const r = await world('google-calendar', { api: () => json(body, 403) })(action);
      assert.equal(r.body.scope_missing, undefined); assert.match(r.body.warning, /요청 실패 \(403\)/);
    }
  }
  const part = await world('google-calendar', { api: u => u.pathname.includes('/work/') ? json(RATE, 403) : json({ items: [] }) })('events');
  assert.equal(part.body.scope_missing, undefined); assert.equal(part.body.failedCalendars.length, 1);
});
