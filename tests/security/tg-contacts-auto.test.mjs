// TGSEND2 텔레그램 연락처를 하루 한 번 저절로 주소록에(12/28 사용자 결정, 설계 docs/design/tg-send-2.md 3.7절) — Edge tg-send의 contacts-tick.
// 모의 응답·가짜 텔레그램 클라이언트만(운영·텔레그램·Supabase 접속 없음, 지어낸 이름·번호·세션·열쇠).
// 지키는 것: 이 일 전용 열쇠(금고 값의 지문)만 — 없음·틀림·로그인·위임 열쇠·지문 없음은 401이고 DB 함수·텔레그램 0건, 그 열쇠로 다른 길은 안 열림,
//   작업공간은 DB가 정하고 몸통은 읽지 않음, 실패는 조용히 넘기고 다시 부르지 않음, 끊긴 연결만 표시, 답·기록에 이름·번호·작업공간 없음, 보내기 0건.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createTgSendHandler, seal, sessionKeyOf, TG_SEND_LIMITS, TICK_HEADER, TICK_KEY_NAME } from '../../supabase/functions/tg-send/handler.ts';

const SB = 'https://synthetic.supabase.test', USER = '50000000-0000-4000-8000-000000000001', SERVICE = 'synthetic-service-key-not-real';
const WS = (n) => `10000000-0000-4000-8000-00000000000${n}`, RUN = (n) => `60000000-0000-4000-8000-00000000000${n}`;
const KEY_HEX = 'ab'.repeat(32), TICK = 'synthetic-tick-key-'.repeat(3), PRINT = createHash('sha256').update(TICK).digest('hex');
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const jwt = (extra) => `${b64u({ alg: 'none' })}.${b64u({ sub: USER, role: 'authenticated', ...extra })}.signature-part-xx`;
const LOGIN = jwt({}), DELEGATED = jwt({ client_id: 'claude-synthetic' });
const ENV = { supabaseUrl: SB, anonKey: 'public-anon', serviceKey: SERVICE, apiId: '12345', apiHash: 'c'.repeat(32), sessionKey: KEY_HEX };
const SEALED = await seal(await sessionKeyOf(KEY_HEX), 'session', 'SYNTHETIC-SESSION-STRING-1234567890');
const ok = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const u = (id, extra = {}) => ({ id: String(id), accessHash: String(9000 + Number(id)), firstName: `가상${id}`, lastName: null, username: `user_${id}x`, contact: true, ...extra });

function world({ due = 1, lists = [[u(101)]], print = PRINT, session = SEALED, put = null, open = null, connectError = null, env = ENV } = {}) {
  const calls = [], tg = [], logs = [];
  let turn = 0;
  const fetch = async (url, init = {}) => {
    const name = url.replace(`${SB}/rest/v1/rpc/`, ''), body = init.body ? JSON.parse(init.body) : null;
    calls.push({ name, body, service: init.headers?.Authorization === `Bearer ${SERVICE}` });
    if (url.startsWith(`${SB}/rest/v1/app_cron_keys?`)) { assert.match(url, new RegExp(`name=eq\\.${TICK_KEY_NAME}&`)); return ok(print ? [{ secret_sha256: print }] : []); }
    if (url === `${SB}/auth/v1/user`) return ok({ id: USER });
    if (name === 'app_tg_send_login_check') return ok({ allowed: true });
    if (name === 'app_tg_app_auto_open') { if (open) return open(); turn++; return ok(turn > due ? { run_id: null } : { run_id: RUN(turn), workspace_id: WS(turn), session_ct: session }); }
    if (name === 'app_tg_app_auto_put') return put ? put(body) : ok({ ok: true, added: body.p_rows.length, no_room: 0 });
    if (name === 'app_tg_send_session_lost') return ok({ ok: true });
    return ok({ message: 'unexpected' }, 500);
  };
  const connect = async () => {
    tg.push('connect');
    if (connectError) throw connectError;
    const list = lists[Math.min(tg.filter((x) => x === 'connect').length, lists.length) - 1];
    return { contactList: async () => { tg.push('contactList'); if (list?.errorMessage) throw list; return list; }, close: async () => { tg.push('close'); } }; // 보내기·찾기 함수는 아예 없다(부르면 오류)
  };
  const handler = createTgSendHandler({ env, fetch, connect, log: (x, y) => logs.push(x + (y ? JSON.stringify(y) : '')) });
  const run = async ({ key = TICK, token = null, action = 'contacts-tick', body = '{}', method = 'POST' } = {}) => {
    const headers = { ...(key === null ? {} : { [TICK_HEADER]: key }), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    const res = await handler(new Request(`${SB}/functions/v1/tg-send?action=${action}`, { method, headers, ...(method === 'POST' ? { body } : {}) })), text = await res.text();
    return { status: res.status, text, body: JSON.parse(text) };
  };
  return { run, calls, tg, logs, rpc: () => calls.filter((c) => /^app_tg_(app|send)_/.test(c.name)).map((c) => c.name) };
}

test('열쇠: 없음·짧음·틀림·로그인·위임 열쇠·지문 없음은 401 — DB 함수·텔레그램 0건', async () => {
  for (const [opt, req] of [[{}, { key: null }], [{}, { key: 'short' }], [{}, { key: `${TICK}x` }], [{}, { key: null, token: LOGIN }], [{}, { key: null, token: DELEGATED }], [{}, { key: LOGIN, token: LOGIN }], [{}, { key: SERVICE, token: SERVICE }],
    [{ print: null }, {}], [{ print: 'x' }, {}], [{ env: { ...ENV, serviceKey: '' } }, {}]]) {
    const w = world(opt), r = await w.run(req);
    assert.deepEqual([r.status, r.body.code], [401, 'NOT_ALLOWED']); assert.deepEqual(w.rpc(), []); assert.deepEqual(w.tg, []);
    assert.ok(!(r.text + w.logs.join()).includes(PRINT) && !(r.text + w.logs.join()).includes(TICK));
  }
  assert.equal((await world().run({ method: 'GET' })).status, 405);
});

test('예약 열쇠로는 다른 길이 열리지 않는다: 찾기·초안·확인·단추·연결·끊기 모두 401, 서버 함수 0건', async () => {
  const src = readFileSync(new URL('../../supabase/functions/tg-send/handler.ts', import.meta.url), 'utf8');
  const names = ['MCP_ACTIONS', 'SCREEN_ACTIONS'].flatMap((k) => [...new RegExp(`const ${k} = new Set\\(\\[([^\\]]+)\\]`).exec(src)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  assert.ok(names.length >= 14 && !names.includes('contacts-tick'));
  for (const action of [...names, '', 'contacts-tick-x']) { const w = world(), r = await w.run({ action }); assert.equal(r.status, 401, action); assert.deepEqual(w.calls, []); assert.deepEqual(w.tg, []); }
  const screen = world(), r = await screen.run({ action: 'no-such', token: LOGIN }); assert.equal(r.status, 404); // 로그인 길은 그대로
});

test('차례인 곳마다 한 번: 새 연락처를 거르는 규칙은 단추와 같고, 작업공간은 DB가 정한 것만(몸통은 무시), 답·기록에 이름·번호·작업공간 없음', async () => {
  const w = world({ due: 2, lists: [[u(101), u(102, { firstName: '가상비밀이름' }), u(103, { bot: true }), u(104, { deleted: true }), u(105, { self: true }), u(106, { contact: false }), u(101)], []] });
  const r = await w.run({ body: JSON.stringify({ workspace_id: WS(9), p_user: USER, action: 'mcp-confirm' }) });
  assert.equal(r.status, 200); assert.deepEqual(r.body, { ok: true, checked: 2, failed: 0 });
  assert.deepEqual(w.rpc(), ['app_tg_app_auto_open', 'app_tg_app_auto_put', 'app_tg_app_auto_open', 'app_tg_app_auto_put', 'app_tg_app_auto_open']);
  assert.deepEqual(w.calls.filter((c) => c.name === 'app_tg_app_auto_open').map((c) => c.body), [{}, {}, {}]);
  const puts = w.calls.filter((c) => c.name === 'app_tg_app_auto_put').map((c) => c.body);
  assert.deepEqual(puts.map((p) => [Object.keys(p).sort(), p.p_run, p.p_rows.map((x) => x.user_id)]), [[['p_rows', 'p_run'], RUN(1), ['101', '102']], [['p_rows', 'p_run'], RUN(2), []]]); // 0명도 그대로 넘김(DB는 넣기만 한다)
  assert.deepEqual(w.tg, ['connect', 'contactList', 'close', 'connect', 'contactList', 'close']); assert.ok(w.calls.every((c) => c.service));
  assert.doesNotMatch(r.text + w.logs.join(), /가상|user_|10[1-6]\b|910[1-6]|SYNTHETIC|v1\.|10000000|60000000|synthetic/);
  const many = world({ due: 9 }); assert.equal((await many.run()).body.checked, TG_SEND_LIMITS.autoRuns); // 한 번에 몇 곳까지만
});

test('막힘·끊김·바뀐 것 없음·너무 많음: 명단을 넘기지 않고 다시 부르지 않는다. 다음 곳은 계속, 끊긴 연결만 표시', async () => {
  for (const [list, code] of [[null, 'TG_NO_LIST'], [{ errorMessage: 'FLOOD_WAIT_90', seconds: 90 }, 'TG_BLOCKED'], [{ errorMessage: 'AUTH_KEY_UNREGISTERED' }, 'TG_NOT_CONNECTED'], [{ errorMessage: 'TIMEOUT' }, 'TG_ERROR'],
    [Array.from({ length: TG_SEND_LIMITS.importPeople + 1 }, (_, i) => u(i + 1)), 'LIST_TOO_BIG']]) {
    const w = world({ due: 2, lists: [list, [u(7)]] }), r = await w.run();
    assert.deepEqual([r.status, r.body], [200, { ok: true, checked: 2, failed: 1 }]); assert.deepEqual(w.logs, [`tg_contacts_auto_${code}`]);
    assert.deepEqual(w.calls.filter((c) => c.name === 'app_tg_app_auto_put').map((c) => c.body.p_run), [RUN(2)]); assert.equal(w.tg.filter((x) => x === 'contactList').length, 2); assert.equal(w.tg.at(-1), 'close');
    assert.deepEqual(w.calls.filter((c) => c.name === 'app_tg_send_session_lost').map((c) => c.body), code === 'TG_NOT_CONNECTED' ? [{ p_workspace: WS(1) }] : []);
  }
  const off = world({ connectError: { errorMessage: 'CONNECT_FAILED' } }); assert.equal((await off.run()).body.failed, 1); assert.equal(off.tg.length, 1); assert.ok(!off.rpc().includes('app_tg_send_session_lost'));
  const locked = world({ session: 'v1.x' }); assert.equal((await locked.run()).body.failed, 1); assert.deepEqual(locked.tg, []); assert.ok(locked.rpc().includes('app_tg_send_session_lost'));
  const late = world({ put: () => ok({ message: 'NOT_FOUND' }, 404) }); assert.equal((await late.run()).body.failed, 1); assert.ok(!late.rpc().includes('app_tg_send_session_lost'));
});

test('준비가 안 됐으면 오늘 몫을 쓰지 않는다: 비밀값 없음 503(열기 0건), DB가 아직 옛 판 503', async () => {
  for (const env of [{ ...ENV, sessionKey: '' }, { ...ENV, sessionKey: 'short' }, { ...ENV, apiHash: '' }]) { const w = world({ env }), r = await w.run(); assert.deepEqual([r.status, r.body.code], [503, 'TG_NOT_READY']); assert.deepEqual(w.rpc(), []); }
  const w = world({ open: () => ok({ message: 'Could not find the function' }, 404) }); assert.equal((await w.run()).status, 503); assert.deepEqual(w.tg, []);
});

test('정적: 저절로 넣기 길에는 보내기·후보 표·AI 연결이 없고, AI 연결·봇은 이 길을 모른다. 예약은 이 길 하나만 부른다', () => {
  const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  const src = read('supabase/functions/tg-send/handler.ts'), part = src.slice(src.indexOf('async function readContacts'), src.indexOf('// 확인 칸의 그림 작은 보기'));
  assert.ok(part.length > 1500); assert.doesNotMatch(part, /startJob|sendJob|\.send\(|candidates_put|app_mcp_write|req\.|userId/); assert.equal(src.match(/importRows\(/g).length, 2); // 거르기는 한 곳(정의 1·부름 1)
  for (const f of ['mcp-read/core.mjs', '_shared/tg-bot/core.mjs', 'tg-bot/handler.ts']) assert.doesNotMatch(read('supabase/functions/' + f), /contacts-tick|app_tg_app_auto|web2_tg_contacts_tick/, f);
  const cron = read('supabase/migrations/20270107001000_tg_contacts_auto_cron.sql').replace(/--[^\n]*/g, '');
  assert.deepEqual(cron.match(/functions\/v1\/[^']+/g), ['functions/v1/tg-send?action=contacts-tick']); assert.ok(cron.includes(`'${TICK_HEADER}'`) && cron.includes(`'${TICK_KEY_NAME}'`)); assert.doesNotMatch(cron, /[0-9a-f]{64}/);
  const db = read('supabase/migrations/20270107000000_tg_contacts_auto.sql').replace(/--[^\n]*/g, '');
  assert.equal(db.match(/insert into public\.app_tg_contacts\(/g).length, 1); assert.doesNotMatch(db, /update public\.app_tg_contacts |app_tg_send_enqueue|app_tg_drafts/); assert.equal(db.match(/delete from public\.app_tg_contacts /g).length, 1);
});
