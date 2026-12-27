// 수집 점검 신호(heartbeat)가 DB 문지기의 순간 거절(401 PGRST303) 한 번에 실패하지 않게 — 그 코드일 때만, 읽기만, 한 번만 다시 묻는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../supabase/functions/drive-summary/core.mjs';

const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'server-key', COLLECTOR_HEARTBEAT_SECRET: 'beat' };
const beat = (secret = 'beat') => new Request('https://edge.test/drive-summary?action=heartbeat', { method: 'POST', headers: { 'x-collector-heartbeat-secret': secret },
  body: JSON.stringify({ source: 'telegram', last_at: '2026-12-19T21:00:00Z', count: 3 }) });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// refuse = 첫 표 읽기마다 차례로 줄 거절 코드. 거절이 끝나면 빈 줄을 준다(그 뒤 단계는 이 시험의 관심이 아니다).
function run(refuse) {
  const calls = [], waits = [], left = new Map();
  const handler = createHandler({ env, now: () => new Date('2026-12-19T21:13:00Z'), wait: async ms => { waits.push(ms); },
    fetcher: async (url, init = {}) => {
      const u = new URL(String(url)); calls.push({ path: u.pathname, method: init.method || 'GET', key: init.headers?.apikey });
      if (u.pathname !== '/rest/v1/public_policy_drive_config') return u.pathname.startsWith('/rest/v1/') ? json([]) : json({}, 500);
      const queue = left.get(u.pathname) || left.set(u.pathname, [...refuse]).get(u.pathname), code = queue.shift();
      return code ? json({ code, message: 'JWT issued at future' }, 401) : json([]);
    } });
  return { calls, waits, handler, reads: () => calls.filter(c => c.path === '/rest/v1/public_policy_drive_config') };
}

test('순간 거절(PGRST303) 한 번은 기다렸다 같은 열쇠로 다시 읽는다', async () => {
  const r = run(['PGRST303']); const body = await (await r.handler(beat())).json();
  assert.equal(r.reads().length, 2); assert.deepEqual(r.waits, [1200]);
  assert.ok(r.reads().every(c => c.method === 'GET' && c.key === 'server-key'));
  assert.notEqual(body.error, 'DB_READ_FAILED'); // 읽기는 통과하고 다음 단계로 간다
});
test('두 번 잇달아 거절되면 더 묻지 않고 실패한다', async () => {
  const r = run(['PGRST303', 'PGRST303']); const res = await r.handler(beat());
  assert.equal(r.reads().length, 2); assert.equal(res.status, 502); assert.equal((await res.json()).error, 'DB_READ_FAILED');
});
test('다른 401(틀린 열쇠 등)은 다시 묻지 않는다', async () => {
  const r = run(['PGRST301']); const res = await r.handler(beat());
  assert.equal(r.reads().length, 1); assert.deepEqual(r.waits, []); assert.equal((await res.json()).error, 'DB_READ_FAILED');
});
test('비밀값이 틀린 신호는 DB를 읽기 전에 401', async () => {
  const r = run([]); const res = await r.handler(beat('nope')); assert.equal(res.status, 401); assert.equal(r.calls.length, 0);
});
