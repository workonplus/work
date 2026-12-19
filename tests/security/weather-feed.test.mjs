// 오늘 날씨 받기(Edge weather-feed, 요청 #4756) 안전 범위와 날씨 DB 변경의 정적 지킴. 네트워크·DB 없음, 자료는 모두 가짜.
// 로그인이 방법보다 먼저(401) · 위임 열쇠 거절 · owner 하나(403) · 지역은 DB 함수가 정함(요청 값 안 읽음) · 목록 격자만 바깥으로 · 하루 한 번 · 로그는 코드만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { REGIONS } from '../../app/weather-regions.mjs';
import { prepareMigration } from '../../scripts/ops/db-migration-plan.mjs';

const H = await import('../../supabase/functions/weather-feed/handler.ts'), G = await import('../../supabase/functions/weather-feed/grids.mjs');
const SB = 'https://synthetic.supabase.test', OWNER = 'b0000000-0000-4000-8000-000000000001', WS = 'a0000000-0000-4000-8000-000000000001', NOW = Date.parse('2026-12-20T07:00:00+09:00');
const jwt = p => ['e30', Buffer.from(JSON.stringify(p)).toString('base64url'), 'sig'].join('.'), TOKEN = jwt({ sub: OWNER }), DELEGATED = jwt({ sub: OWNER, client_id: 'claude-connector' });
const send = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const DAILY = { time: ['2026-12-20', '2026-12-21', '2026-12-22'], weather_code: [61, 1, 73], temperature_2m_max: [4.2, 6, -1], temperature_2m_min: [-2.1, 0, -8], apparent_temperature_min: [-6.4, -3, -14], precipitation_sum: [3.2, 0, 1], precipitation_probability_max: [80, 5, 60], wind_speed_10m_max: [7.5, 3, 4] };
function harness({ owner = true, region = '59,127 서울 마포구', fresh = false, out = () => send({ daily: DAILY }), saveFails = false } = {}) {
  const calls = { out: [], saved: [], logs: [], rpc: 0 }, at = { now: NOW };
  const handler = H.createWeatherFeedHandler({
    env: n => ({ SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon-synthetic' })[n], now: () => at.now, log: c => calls.logs.push(c), ownerWorkspace: async id => (owner && id === OWNER ? WS : null),
    save: async (rows, today) => { if (saveFails) throw new Error('x'); calls.saved.push([rows, today]); },
    fetch: async (url, init) => {
      const u = new URL(url); assert.equal(init.redirect, 'error'); assert.ok(init.signal, '시간 제한');
      if (u.href === `${SB}/auth/v1/user`) return [TOKEN, DELEGATED].includes(init.headers.Authorization.slice(7)) ? send({ id: OWNER }) : send({}, 401);
      if (u.href === `${SB}/rest/v1/rpc/app_weather_today`) { calls.rpc++; assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN); assert.equal(init.body, '{}'); return send({ region, fresh: fresh || calls.saved.length > 0, days: calls.saved.length ? [{ day: '2026-12-20' }] : [] }); }
      assert.equal(u.origin + u.pathname, 'https://api.open-meteo.com/v1/forecast'); assert.deepEqual(Object.keys(init.headers), ['Accept']); calls.out.push(u.searchParams); return out();
    },
  });
  const req = async ({ token = TOKEN, method = 'POST', body } = {}) => { const r = await handler(new Request(`${SB}/functions/v1/weather-feed?region=1,1`, { method, body, headers: token ? { Authorization: 'Bearer ' + token } : {} })); return { status: r.status, body: r.status === 204 ? null : await r.json() }; };
  return { req, calls, at };
}

test('로그인이 먼저: 방법과 상관없이 401, 위임 열쇠 401, 주인 아님 403 — 바깥도 DB도 부르지 않음', async () => {
  const h = harness(); for (const method of ['GET', 'POST', 'DELETE']) for (const token of [null, 'bad', DELEGATED]) assert.equal((await h.req({ token, method })).status, 401);
  assert.equal((await h.req({ method: 'GET' })).status, 405); assert.equal((await h.req({ method: 'OPTIONS', token: null })).status, 204); assert.deepEqual([h.calls.out, h.calls.rpc], [[], 0]);
  const n = harness({ owner: false }); assert.equal((await n.req()).status, 403); assert.equal(n.calls.rpc, 0);
});
test('지역은 DB 함수가 정하고(요청 값 안 읽음), 5km 칸의 위도·경도만 나가며, 사흘 줄을 검사해 저장', async () => {
  const h = harness(), got = await h.req({ body: '{"region":"1,1","grid":"1,1"}' }); assert.equal(got.status, 200); assert.equal(got.body.fresh, true); assert.equal(h.calls.out.length, 1);
  const q = h.calls.out[0]; assert.ok(Math.abs(+q.get('latitude') - 37.57) < .05 && Math.abs(+q.get('longitude') - 126.93) < .05); assert.deepEqual([...q.keys()].sort(), ['daily', 'forecast_days', 'latitude', 'longitude', 'timezone', 'wind_speed_unit']);
  const [[rows, today]] = h.calls.saved; assert.equal(today, '2026-12-20'); assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { grid: '59,127', day: '2026-12-20', tmin: -2.1, tmax: 4.2, feel_min: -6.4, pop: 80, rain_mm: 3.2, wind_max: 7.5, sky: '흐림', ptype: '비', source: 'open_meteo', fetched_at: new Date(NOW).toISOString() }); assert.deepEqual([rows[1].sky, rows[1].ptype, rows[2].ptype], ['맑음', '', '눈']);
});
test('바깥을 안 부르는 때: 오늘 이미 받음 · 지역 없음 · 목록에 없는 격자 · 방금 실패', async () => {
  for (const o of [{ fresh: true }, { region: null }, { region: '1,1 없는 곳' }, { region: 'https://x 1' }]) { const h = harness(o); assert.equal((await h.req()).status, 200); assert.deepEqual([h.calls.out.length, h.calls.saved.length], [0, 0]); }
  const h = harness({ out: () => send({}, 500) }); assert.deepEqual(await h.req(), { status: 502, body: { ok: false, error: 'WEATHER_UNAVAILABLE' } }); assert.equal((await h.req()).status, 200); assert.equal(h.calls.out.length, 1); h.at.now += 61_000; await h.req(); assert.equal(h.calls.out.length, 2); assert.deepEqual(h.calls.logs, ['WEATHER_UNAVAILABLE', 'WEATHER_UNAVAILABLE']);
});
test('이상한 답은 저장하지 않음: 글 아님·오늘 없음·범위 밖·너무 큼, 저장 실패는 오류', async () => {
  const bad = [() => send('<html>'), () => send({}), () => send({ daily: { ...DAILY, time: ['2026-12-18', '2026-12-19', 'x'] } }), () => send({ daily: { ...DAILY, temperature_2m_min: [999, 0, 0] } }), () => send({ daily: { ...DAILY, weather_code: ['<b>', 1, 1] } }), () => send('"' + 'x'.repeat(70000) + '"')];
  for (const out of bad) { const h = harness({ out }); assert.equal((await h.req()).body.error, 'WEATHER_SHAPE'); assert.deepEqual(h.calls.saved, []); }
  const h = harness({ saveFails: true }); assert.equal((await h.req()).body.error, 'SAVE_FAILED');
  assert.deepEqual([0, 2, 3, 45, 51, 66, 71, 80, 86, 95].map(c => Object.values(H.wordsOf(c)).join()), ['맑음,', '구름,', '흐림,', '흐림,', '흐림,비', '흐림,비눈', '흐림,눈', '흐림,비', '흐림,눈', '흐림,비']);
});
test('앱의 지역 목록과 서버 격자 목록이 같고, 저장 글은 폴더 보기 설정 상한(40자) 안', () => {
  const values = REGIONS.flatMap(r => r.list.map(x => x.value)); assert.equal(REGIONS.length, 17); assert.ok(values.length > 220); assert.equal(new Set(values).size, values.length);
  for (const v of values) assert.match(v, /^\d{1,3},\d{1,3} [가-힣]{2} [가-힣]+$/); assert.ok(values.every(v => v.length <= 40)); assert.deepEqual(new Set(values.map(v => v.split(' ')[0])), G.GRIDS);
  for (const g of G.GRIDS) { const p = G.placeOf(g); assert.ok(p.lat > 33 && p.lat < 38.7 && p.lon > 124.5 && p.lon < 131, g); } assert.equal(G.placeOf('1,1'), null);
  const jongno = G.placeOf('60,127'); assert.ok(Math.abs(jongno.lat - 37.58) < .03 && Math.abs(jongno.lon - 126.99) < .03);
});

const V = '20261220003000_weather_days', sql = readFileSync(`supabase/migrations/${V}.sql`, 'utf8'), flat = s => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').toLowerCase();
test('날씨 DB: 짝 파일 5개·일상어 3줄·승인형 계획이 받음, 표는 service_role만·함수는 authenticated만, 사람을 알 수 있는 칸 없음', () => {
  for (const x of ['precheck.sql', 'snapshot.sql', 'postcheck.sql', 'rollback.sql', 'summary.md']) assert.ok(existsSync(`docs/${V}.${x}`), x);
  const lines = readFileSync(`docs/${V}.summary.md`, 'utf8').trim().split('\n'); assert.equal(lines.length, 3); assert.match(lines[0], /^무엇이 바뀌나:/); assert.match(lines[1], /^잘못되면:/); assert.match(lines[2], /^되돌리는 법:/);
  assert.equal(prepareMigration({ mode: 'apply', version: V.slice(0, 14), runId: '1', root: process.cwd() }).name, 'weather_days');
  const body = flat(sql); assert.deepEqual([...body.matchAll(/grant [^;]+;/g)].map(m => m[0]), ['grant select, insert, update, delete on table public.app_weather_days to service_role;', 'grant execute on function public.app_weather_today() to authenticated;']);
  assert.match(body, /enable row level security/); assert.doesNotMatch(body, /create policy|rtw_|cron\./); assert.match(body, /security definer set search_path = ''/); assert.match(body, /commit;\s*$/);
  assert.doesNotMatch(body.slice(body.indexOf('create table'), body.indexOf('alter table')), /workspace|user|owner|email/);
});
