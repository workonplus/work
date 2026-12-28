// TGSEND2 주소록 [텔레그램 연락처 모두 가져오기](12/28 사용자 결정, 설계 docs/design/tg-send-2.md 3.6절) — Edge tg-send의 app-import-preview.
// 모의 응답·가짜 텔레그램 클라이언트만(운영·텔레그램·Supabase 접속 없음, 지어낸 이름·번호·세션).
// 지키는 것: 일반 로그인만(위임 열쇠 401 → DB·텔레그램 0건), 연락처인 사람만(봇·지워진 계정·나·연락처 아님 제외, 같은 사람 한 번),
//   답은 숫자와 명단 번호뿐(이름·번호·access_hash 없음)·기록에도 없음, 횟수 상한은 텔레그램보다 먼저, 텔레그램이 막음·끊김·'바뀐 것 없음'·0명을 가려 답함, 보내기 0건.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTgSendHandler, importRows, sessionKeyOf, seal, TG_SEND_LIMITS } from '../../supabase/functions/tg-send/handler.ts';

const SB = 'https://synthetic.supabase.test', USER = '50000000-0000-4000-8000-000000000001', WS = '10000000-0000-4000-8000-000000000001', IMPORT = '60000000-0000-4000-8000-000000000001';
const SERVICE = 'synthetic-service-key-not-real', KEY_HEX = 'ab'.repeat(32), SESSION = 'SYNTHETIC-SESSION-STRING-1234567890';
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const jwt = (extra) => `${b64u({ alg: 'none' })}.${b64u({ sub: USER, role: 'authenticated', ...extra })}.signature-part-xx`;
const LOGIN = jwt({}), DELEGATED = jwt({ client_id: 'claude-synthetic' });
const env = { supabaseUrl: SB, anonKey: 'public-anon', serviceKey: SERVICE, apiId: '12345', apiHash: 'c'.repeat(32), sessionKey: KEY_HEX };
const SEALED = await seal(await sessionKeyOf(KEY_HEX), 'session', SESSION);
const ok = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const u = (id, extra = {}) => ({ id: String(id), accessHash: String(9000 + Number(id)), firstName: `가상${id}`, lastName: null, username: `user_${id}x`, contact: true, ...extra });
const COUNTS = { ok: true, import_id: IMPORT, total: 5, already: 1, trashed: 1, unnamed: 1, fresh: 2, room: 1990, max: 2000 };

function world({ list = [], open = null, put = null, connectError = null, allowed = true } = {}) {
  const calls = [], tg = [], logs = [];
  const fetch = async (url, init = {}) => {
    const name = url.replace(`${SB}/rest/v1/rpc/`, ''), body = init.body ? JSON.parse(init.body) : null;
    calls.push({ name, body, service: init.headers?.Authorization === `Bearer ${SERVICE}` });
    if (url === `${SB}/auth/v1/user`) return ok({ id: USER, role: 'authenticated' });
    if (name === 'app_tg_send_login_check') return ok({ allowed });
    if (name === 'app_tg_app_import_open') return open ? open() : ok({ workspace_id: WS, session_ct: SEALED, import_id: IMPORT });
    if (name === 'app_tg_app_import_put') return put ? put(body) : ok(COUNTS);
    if (name === 'app_tg_send_session_lost') return ok({ ok: true });
    return ok({ message: 'unexpected' }, 500);
  };
  const connect = async () => {
    tg.push('connect');
    if (connectError) throw connectError;
    return { contactList: async () => { tg.push('contactList'); if (list?.errorMessage) throw list; return list; }, close: async () => { tg.push('close'); } }; // 보내기·찾기 함수는 아예 없다(부르면 오류)
  };
  const handler = createTgSendHandler({ env, fetch, connect, log: (x) => logs.push(x) });
  const run = async (token = LOGIN, body = {}) => { const res = await handler(new Request(`${SB}/functions/v1/tg-send?action=app-import-preview`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })); const text = await res.text(); return { status: res.status, text, body: JSON.parse(text) }; };
  return { run, calls, tg, logs, svc: () => calls.filter((c) => c.service).map((c) => c.name) };
}

test('고르기: 연락처인 사람만 — 봇·지워진 계정·나·연락처 아님·이상한 번호 제외, 같은 사람 한 번, 이름은 적힌 그대로·없으면 @아이디·그것도 없으면 null', () => {
  const rows = importRows([u(1, { firstName: ' 가상 ', lastName: '이\u202e름' }), u(1, { firstName: '두 번째' }), u(2, { bot: true }), u(3, { deleted: true }), u(4, { self: true }), u(5, { contact: false }), u('0'), u(6, { firstName: null }),
    u(7, { firstName: '\u200b', username: null }), u(8, { firstName: '', username: 'a b', accessHash: 'x' }), u(9, { firstName: '가'.repeat(127), lastName: '나다' }), null, u(10, { firstName: '😀'.repeat(130), accessHash: '-77' })]);
  assert.deepEqual(rows.map((r) => r.user_id), ['1', '6', '7', '8', '9', '10']);
  assert.deepEqual(rows[0], { user_id: '1', access_hash: '9001', name: '가상 이름', username: 'user_1x' });
  assert.deepEqual([rows[1].name, rows[2].name, rows[3]], ['@user_6x', null, { user_id: '8', access_hash: null, name: null, username: null }]);
  assert.equal(rows[4].name, '가'.repeat(127)); // 128자에서 잘린 끝 빈칸을 남기지 않는다(남으면 DB가 명단 전체를 거절)
  assert.equal([...rows[5].name].length, 128); assert.equal(rows[5].access_hash, '-77');
});

test('미리 보기: 일반 로그인 → 횟수(DB) → 연락처 → 서버 전용 함수, 답은 숫자와 명단 번호뿐, 이름·번호는 답·기록 어디에도 없음', async () => {
  const w = world({ list: [u(101), u(102, { firstName: '가상비밀이름' }), u(103, { bot: true })], put: () => ok({ ...COUNTS, people: ['가상비밀이름'], session_ct: SEALED }) });
  const r = await w.run();
  assert.equal(r.status, 200); assert.deepEqual(r.body, COUNTS);
  assert.deepEqual(w.svc(), ['app_tg_app_import_open', 'app_tg_app_import_put']); assert.deepEqual(w.tg, ['connect', 'contactList', 'close']);
  const put = w.calls.find((c) => c.name === 'app_tg_app_import_put').body;
  assert.deepEqual([put.p_user, put.p_import, put.p_rows.map((x) => x.user_id)], [USER, IMPORT, ['101', '102']]);
  assert.doesNotMatch(r.text + w.logs.join(), /가상|user_|10[123]\b|910[12]|SYNTHETIC|v1\./);
});

test('열쇠·입력: 위임 열쇠 401, 허용 안 된 계정 403, 딸린 값 400 — 서버 키·텔레그램 0건', async () => {
  for (const [w, token, body, status] of [[world(), DELEGATED, {}, 401], [world({ allowed: false }), LOGIN, {}, 403], [world(), LOGIN, { workspace_id: WS }, 400]]) {
    const r = await w.run(token, body); assert.equal(r.status, status); assert.deepEqual(w.svc(), []); assert.deepEqual(w.tg, []);
  }
});

test('횟수 상한·연결 없음·DB 준비 전은 텔레그램을 부르기 전에 멈춘다', async () => {
  for (const [message, dbStatus, status, code] of [['RATE_LIMITED', 429, 429, 'RATE_LIMITED'], ['TG_NOT_CONNECTED', 403, 409, 'TG_NOT_CONNECTED'], ['Could not find the function', 404, 503, 'UPSTREAM_UNAVAILABLE']]) {
    const w = world({ open: () => ok({ message }, dbStatus) }), r = await w.run();
    assert.deepEqual([r.status, r.body.code, r.body.error], [status, code, code]); assert.deepEqual(w.tg, []);
  }
  const broken = world({ open: () => ok({ workspace_id: WS, session_ct: 'v1.x', import_id: IMPORT }) }), r = await broken.run();
  assert.equal(r.body.code, 'TG_NOT_CONNECTED'); assert.deepEqual(broken.tg, []); assert.ok(broken.svc().includes('app_tg_send_session_lost'));
});

test('텔레그램 답 가르기: 0명은 숫자 0, 바뀐 것 없음·속도 제한·끊김·너무 많음은 저마다 코드 — 명단을 넘기지 않고 연결은 닫는다', async () => {
  const none = world({ list: [], put: (b) => { assert.deepEqual(b.p_rows, []); return ok({ ...COUNTS, import_id: null, total: 0, already: 0, trashed: 0, unnamed: 0, fresh: 0 }); } }), zero = await none.run();
  assert.equal(zero.status, 200); assert.deepEqual([zero.body.total, zero.body.import_id], [0, null]);
  for (const [list, status, code] of [[null, 502, 'TG_NO_LIST'], [{ errorMessage: 'FLOOD_WAIT_90', seconds: 90 }, 429, 'TG_BLOCKED'], [{ errorMessage: 'AUTH_KEY_UNREGISTERED' }, 409, 'TG_NOT_CONNECTED'], [{ errorMessage: 'TIMEOUT' }, 502, 'TG_ERROR'],
    [Array.from({ length: TG_SEND_LIMITS.importPeople + 1 }, (_, i) => u(i + 1)), 413, 'LIST_TOO_BIG']]) {
    const w = world({ list }), r = await w.run();
    assert.deepEqual([r.status, r.body.code], [status, code]); assert.ok(!w.svc().includes('app_tg_app_import_put')); assert.equal(w.tg.at(-1), 'close');
    assert.equal(w.svc().includes('app_tg_send_session_lost'), code === 'TG_NOT_CONNECTED'); if (code === 'TG_BLOCKED') assert.equal(r.body.wait_seconds, 90);
  }
  const off = world({ connectError: { errorMessage: 'CONNECT_FAILED' } }); assert.equal((await off.run()).body.code, 'TG_ERROR');
  assert.equal((await world({ list: [u(1)], put: () => ok({ ok: true }) }).run()).status, 503); // 숫자가 아닌 답은 화면에 넘기지 않는다
});

test('정적: 어댑터는 목록이 없는 답을 null로 가리고 30초 안에 끊음, 미리 보기 길에는 보내기·후보 표·AI 연결 길이 없음, AI 연결은 이 길을 모른다', () => {
  const read = (p) => readFileSync(new URL('../../supabase/functions/' + p, import.meta.url), 'utf8');
  assert.match(read('tg-send/telegram.ts'), /async contactList\(\) \{\s*const r: Any = await within\([^\n]*GetContacts[^\n]*30_000\);\s*return Array\.isArray\(r\?\.users\) \?[^\n]*: null;/);
  const src = read('tg-send/handler.ts'), part = src.slice(src.indexOf('async function appImportPreview'), src.indexOf('// 확인 칸의 그림 작은 보기'));
  assert.ok(part.length > 500); assert.doesNotMatch(part, /startJob|sendJob|\.send\(|candidates_put|app_mcp_write|log\(/);
  assert.doesNotMatch(read('mcp-read/core.mjs'), /app-import-preview|app_tg_contact_app_import|app_tg_app_import/);
});
