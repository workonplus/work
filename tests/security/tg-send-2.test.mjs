// TGSEND2 PR3(요청 #4636, 설계 docs/design/tg-send-2.md 2·6·8.2·8.3절) — Edge tg-send 초안·확인 길과 Claude 연결 도구 여섯.
// 모의 응답·가짜 텔레그램 클라이언트만(운영·텔레그램·Supabase 접속 없음, 지어낸 자료·번호·세션).
// 지키는 것:
// - mcp-prepare·mcp-confirm은 위임 열쇠만, app-confirm은 일반 로그인만(위임 열쇠 401 → DB·서버 키·텔레그램 0건).
// - DB(같은 열쇠)가 거절하면 서버 키 요청·텔레그램 연결 0건(NEEDS_APP_CONFIRM·DRAFT_EXPIRED·DRAFT_USED·CHANGED 그대로 코드로).
// - 초안: 보내지 않는다(send 0건), 받는 사람을 텔레그램에서 다시 확인해 이름만 미리 보기에 채움(해시는 DB 몫), 사람이 없어졌으면 초안 안 보냄 + GONE,
//   텔레그램 연결 오류면 초안은 두고 checked=false.
// - 단체방(PR5): 초안은 strict·방 하나일 때만, 방 이름·인원수를 텔레그램에서 읽어 미리 보기에 — 못 읽으면 초안 안 보냄. 대화 확인으로는 못 보냄(DB),
//   화면 [보내기] 뒤에도 보내기 직전 방·인원수를 다시 보고(없는 방·방송 채널·20% 넘게 늘어남이면 보내지 않음) 방 하나에만 보낸다. 찾기(app-find-groups)는 일반 로그인만·보내지 않음.
// - 확인: DB가 줄 세운 일만 잡아 1단계와 같이 사람마다 다시 확인 후 보냄(주소록 access_hash), 사이 3초 넘게.
// - mcp-read: 초안·확인은 같은 열쇠를 tg-send 한 길에, 주소록·안 보냄은 app_mcp_write 하나에. 응답은 고른 칸만(access_hash 없음), 미리 보기 글은 보이지 않는 글자를 지움.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createTgSendHandler, pickGroups, sessionKeyOf, seal, TG_SEND_LIMITS } from '../../supabase/functions/tg-send/handler.ts';
import { createHandler, findTool, validateArguments, mapRpcFailure, tgDbResult, tgSendResult } from '../../supabase/functions/mcp-read/core.mjs';

const SB = 'https://synthetic.supabase.test';
const USER = '50000000-0000-4000-8000-000000000001';
const WS = '10000000-0000-4000-8000-000000000001';
const DRAFT = '70000000-0000-4000-8000-0000000000d1';
const ITEM1 = '80000000-0000-4000-8000-000000000001';
const ITEM2 = '80000000-0000-4000-8000-000000000002';
const CONTACT = '90000000-0000-4000-8000-000000000001';
const HASH = 'ab'.repeat(32);
const SERVICE = 'synthetic-service-key-not-real';
const KEY_HEX = 'ab'.repeat(32);
const SESSION = 'SYNTHETIC-SESSION-STRING-1234567890';
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const DELEGATED = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, client_id: 'claude-synthetic', role: 'authenticated' })}.signature-part-xx`;
const LOGIN = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, role: 'authenticated' })}.signature-part-xx`;
const env = { supabaseUrl: SB, anonKey: 'public-anon', serviceKey: SERVICE, apiId: '12345', apiHash: 'c'.repeat(32), sessionKey: KEY_HEX };
const KEY = await sessionKeyOf(KEY_HEX);
const SEALED = await seal(KEY, 'session', SESSION);
const u = (id, extra = {}) => ({ id: String(id), accessHash: String(9000 + Number(id)), firstName: `사람${id}`, lastName: null, username: `user_${id}x`, ...extra });
const ok = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const PREVIEW = '텔레그램에서는 이렇게 보입니다\n받는 곳(2):\n- 홍길동 · A노조 위원장 (텔레그램: 홍길동 · …0101)\n────────\n가상 공지\n────────\n확인: ...';
function fakeDb({ write = null, appConfirm = null, draftItems = null, claimItems = null, groupBase = null, groupsOpen = null, previewPut = null, draftOpen = null } = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const auth = init.headers?.Authorization || '';
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, auth, body });
    if (url === `${SB}/auth/v1/oauth/userinfo`) return ok({ sub: USER });
    if (url === `${SB}/auth/v1/user`) return ok({ id: USER, role: 'authenticated' });
    const name = url.replace(`${SB}/rest/v1/rpc/`, '');
    if (name === 'app_mcp_write') {
      if (write) { const r = write(body); if (r) return r; }
      if (body.p_tool === 'web2_tg_send_prepare') return ok({ result: { ok: true, kind: 'tg_send', action: 'prepare', draft_id: DRAFT, content_hash: HASH, confirm_level: 'normal',
        expires_at: '2026-12-17T00:10:00Z', preview_text: PREVIEW, recipients: [{ item_id: ITEM1, name: '홍길동', id_tail: '0101', contact_id: CONTACT, status: 'draft', reason: null },
          { item_id: ITEM2, name: '김가상', id_tail: '0102', contact_id: null, status: 'draft', reason: null }] } });
      if (body.p_tool === 'web2_tg_send_confirm') return ok({ result: { ok: true, kind: 'tg_send', action: 'confirm', job_id: DRAFT,
        recipients: [{ item_id: ITEM1, name: '홍길동', status: 'sending', reason: null }, { item_id: ITEM2, name: '김가상', status: 'sending', reason: null }] } });
      if (body.p_tool === 'web2_tg_send_cancel') return ok({ result: { ok: true, kind: 'tg_send', action: 'cancel', draft_id: DRAFT } });
      return ok({ message: 'unexpected tool' }, 500);
    }
    if (name === 'app_tg_send_login_check') return ok({ allowed: true });
    if (name === 'app_tg_send_app_confirm') return appConfirm ? appConfirm(body) : ok({ ok: true, job_id: DRAFT, confirm_via: 'app',
      recipients: [{ item_id: ITEM1, name: '홍길동', status: 'sending', reason: null }] });
    if (name === 'app_tg_send_draft_open' && draftOpen) return draftOpen();
    if (name === 'app_tg_send_draft_open') return ok({ draft_id: DRAFT, workspace_id: WS, confirm_level: 'normal', session_ct: SEALED,
      items: draftItems ?? [{ item_id: ITEM1, peer_kind: 'user', peer_id: '101', name: '홍길동', access_hash: '-5001' }, { item_id: ITEM2, peer_kind: 'user', peer_id: '102', name: '김가상', access_hash: '5002' }] });
    if (name === 'app_tg_send_preview_put' && previewPut) return previewPut(body);
    if (name === 'app_tg_send_preview_put') return ok({ ok: true, preview_text: PREVIEW + '\n(채움)' });
    if (name === 'app_tg_send_claim') return ok({ ok: true, job_id: DRAFT, workspace_id: WS, text: '가상 공지', session_ct: SEALED,
      items: claimItems ?? [{ item_id: ITEM1, user_id: '101', peer_kind: 'user', name: '홍길동', access_hash: '-5001' }, { item_id: ITEM2, user_id: '102', peer_kind: 'user', name: '김가상', access_hash: '5002' }] });
    if (name === 'app_tg_send_group_base') return groupBase ? ok(groupBase) : ok({ message: 'missing function' }, 404);
    if (name === 'app_tg_app_groups_open') return groupsOpen ? groupsOpen() : ok({ workspace_id: WS, session_ct: SEALED });
    if (name === 'app_tg_app_groups_put') return ok({ ok: true, count: body.p_rows.length });
    if (name === 'app_tg_send_item_done' || name === 'app_tg_send_finish' || name === 'app_tg_send_session_lost') return ok({ ok: true });
    return ok({ message: 'unexpected' }, 500);
  };
  return {
    fn, calls,
    svc: () => calls.filter((c) => c.auth === `Bearer ${SERVICE}`).map((c) => c.url.replace(`${SB}/rest/v1/rpc/`, '')),
    user: () => calls.filter((c) => c.url.includes('/rest/v1/rpc/') && c.auth !== `Bearer ${SERVICE}`),
  };
}
function fakeTg({ users = {}, connectError = null, groups = {}, dialogs = [] } = {}) {
  const log = [];
  const connect = async (session) => {
    log.push(['connect', session]);
    if (connectError) throw connectError;
    return {
      getUser: async (id, hash) => { log.push(['getUser', id, hash]); const r = users[id]; if (r instanceof Error || (r && r.errorMessage)) throw r; return r === undefined ? u(id) : r; },
      getGroup: async (kind, id, hash) => { log.push(['getGroup', kind, id, hash]); const r = groups[id]; if (r && r.errorMessage) throw r; return r ?? null; },
      groups: async (q) => { log.push(['groups', q]); return dialogs; },
      send: async (user, text) => { log.push(user.kind ? ['send', user.id, text, user.kind] : ['send', user.id, text]); return 100 + Number(user.id); },
      close: async () => { log.push(['close']); },
    };
  };
  return { connect, log };
}
const req = (action, token, body) => new Request(`${SB}/functions/v1/tg-send?action=${action}`, {
  method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
});
function make(db, tg) {
  const sleeps = [], pending = [];
  const handler = createTgSendHandler({ env, fetch: db.fn, connect: tg.connect, log: () => {}, random: () => 0.5,
    sleep: (ms) => { sleeps.push(ms); return ms === TG_SEND_LIMITS.answerMs ? new Promise((r) => setTimeout(r, 200)) : Promise.resolve(); },
    waitUntil: (p) => pending.push(p) });
  return { handler, sleeps, pending };
}
const TO = [{ contact_id: CONTACT }, { candidate_user_id: '102' }];

// ---------------------------------------------------------------- 열쇠 경계 ----
test('열쇠: mcp-prepare·mcp-confirm은 위임 열쇠만, app-confirm은 일반 로그인만 — 틀린 열쇠는 DB·서버 키·텔레그램 0건', async () => {
  for (const [action, token, body] of [['mcp-prepare', LOGIN, { text: '가상', to: TO }], ['mcp-confirm', LOGIN, { draft_id: DRAFT, content_hash: HASH }],
    ['app-confirm', DELEGATED, { draft_id: DRAFT, content_hash: HASH }]]) {
    const db = fakeDb(), tg = fakeTg();
    const res = await make(db, tg).handler(req(action, token, body));
    assert.equal(res.status, 401, action);
    assert.equal(db.user().length, 0, action);
    assert.deepEqual(db.svc(), [], action);
    assert.deepEqual(tg.log, [], action);
  }
});

// ---------------------------------------------------------------- 초안 ----
test('초안: DB(같은 열쇠) → 서버 키로 초안 열기 → 텔레그램에서 받는 사람 다시 확인(주소록 access_hash) → 이름만 미리 보기에, 보내지 않음', async () => {
  const db = fakeDb(), tg = fakeTg();
  const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상 공지', to: TO }));
  assert.equal(res.status, 200);
  const r = (await res.json()).result;
  assert.equal(r.action, 'prepare');assert.equal(r.draft_id, DRAFT);assert.equal(r.content_hash, HASH);assert.equal(r.checked, true);assert.equal(r.next, 'chat');
  assert.match(r.preview_text, /\(채움\)$/);
  const w = db.user()[0];
  assert.equal(w.auth, `Bearer ${DELEGATED}`);assert.deepEqual(w.body, { p_tool: 'web2_tg_send_prepare', p_args: { text: '가상 공지', to: TO } });
  assert.deepEqual(db.svc(), ['app_tg_send_draft_open', 'app_tg_send_preview_put']);
  const put = db.calls.find((c) => c.url.endsWith('app_tg_send_preview_put')).body;
  assert.deepEqual(put.p_preview.recipients, [{ item_id: ITEM1, tg_name: '사람101' }, { item_id: ITEM2, tg_name: '사람102' }]);
  assert.deepEqual(tg.log.filter((l) => l[0] === 'getUser'), [['getUser', '101', '-5001'], ['getUser', '102', '5002']]);
  assert.equal(tg.log.some((l) => l[0] === 'send'), false);
  assert.ok(!JSON.stringify(r).includes('5001') && !JSON.stringify(r).includes(SESSION));
});
test('초안: 엄격 등급이면 next=app, 사람이 없어졌으면 초안 안 보냄 + GONE, 텔레그램 연결 오류면 초안은 두고 checked=false', async () => {
  {
    const db = fakeDb({ write: (b) => b.p_tool === 'web2_tg_send_prepare' ? ok({ result: { draft_id: DRAFT, content_hash: HASH, confirm_level: 'strict', preview_text: PREVIEW, recipients: [] } }) : null });
    const r = (await (await make(db, fakeTg()).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: TO }))).json()).result;
    assert.equal(r.confirm_level, 'strict');assert.equal(r.next, 'app');
  }
  {
    const db = fakeDb(), tg = fakeTg({ users: { 102: u(102, { deleted: true }) } });
    const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: TO }));
    assert.equal(res.status, 409);assert.equal((await res.json()).code, 'GONE');
    assert.ok(db.user().some((c) => c.body.p_tool === 'web2_tg_send_cancel' && c.body.p_args.draft_id === DRAFT));
    assert.ok(!db.svc().includes('app_tg_send_preview_put'));
  }
  {
    const db = fakeDb(), tg = fakeTg({ connectError: Object.assign(new Error('x'), { errorMessage: 'NETWORK_TIMEOUT' }) });
    const r = (await (await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: TO }))).json()).result;
    assert.equal(r.checked, false);assert.equal(r.preview_text, PREVIEW);
    assert.ok(!db.user().some((c) => c.body.p_tool === 'web2_tg_send_cancel'));
  }
});
test('초안: 입력 모양(받는 곳 칸 하나·아이디 모양·20곳·글 제어 문자)은 DB 전에 거절, DB 거절이면 서버 키·텔레그램 0건', async () => {
  for (const body of [{ text: '가상', to: [] }, { text: '가상', to: [{ contact_id: CONTACT, candidate_user_id: '1' }] }, { text: '가상', to: [{ candidate_user_id: '0x1' }] },
    { text: '가상', to: Array.from({ length: 21 }, (_, i) => ({ candidate_user_id: String(i + 1) })) }, { text: '가\u0001상', to: TO }, { text: '가상', to: TO, files: [] }]) {
    const db = fakeDb(), tg = fakeTg();
    const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, body));
    assert.equal(res.status, 400, JSON.stringify(body));assert.equal(db.user().length, 0);
  }
  for (const code of ['NOT_CONFIRMED', 'DAILY_LIMIT', 'DUPLICATE', 'TG_NOT_CONNECTED', 'NOT_ALLOWED']) {
    const db = fakeDb({ write: () => ok({ message: code }, 403) }), tg = fakeTg();
    const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: TO }));
    assert.equal((await res.json()).code, code);assert.deepEqual(db.svc(), []);assert.deepEqual(tg.log, []);
  }
});

// ---------------------------------------------------------------- 확인 ----
test('대화 확인: DB가 거절(NEEDS_APP_CONFIRM·DRAFT_EXPIRED·DRAFT_USED·DRAFT_CANCELLED·CHANGED·BUSY)하면 잡기·텔레그램 0건', async () => {
  for (const code of ['NEEDS_APP_CONFIRM', 'DRAFT_EXPIRED', 'DRAFT_USED', 'DRAFT_CANCELLED', 'CHANGED', 'BUSY']) {
    const db = fakeDb({ write: () => ok({ message: code }, 409) }), tg = fakeTg();
    const res = await make(db, tg).handler(req('mcp-confirm', DELEGATED, { draft_id: DRAFT, content_hash: HASH }));
    const body = await res.json();
    assert.equal(body.code, code);assert.equal(res.status, code === 'NEEDS_APP_CONFIRM' ? 403 : 409);
    assert.deepEqual(db.svc(), []);assert.deepEqual(tg.log, []);
  }
  for (const body of [{ draft_id: DRAFT }, { draft_id: 'x', content_hash: HASH }, { draft_id: DRAFT, content_hash: 'AB'.repeat(32) }, { draft_id: DRAFT, content_hash: HASH, text: '바꿈' }]) {
    const db = fakeDb();
    assert.equal((await make(db, fakeTg()).handler(req('mcp-confirm', DELEGATED, body))).status, 400);assert.equal(db.user().length, 0);
  }
});
test('대화 확인: DB가 줄 세운 일만 잡고(서버 키), 사람마다 다시 확인 후 1:1 보냄(주소록 access_hash), 사이 3초 넘게, 결과는 줄마다', async () => {
  const db = fakeDb(), tg = fakeTg();
  const m = make(db, tg);
  const res = await m.handler(req('mcp-confirm', DELEGATED, { draft_id: DRAFT, content_hash: HASH }));
  const r = (await res.json()).result;
  await Promise.all(m.pending);
  assert.equal(r.action, 'send');assert.equal(r.confirm_via, 'chat');assert.equal(r.job_id, DRAFT);
  assert.deepEqual(db.user()[0].body, { p_tool: 'web2_tg_send_confirm', p_args: { draft_id: DRAFT, content_hash: HASH } });
  assert.deepEqual(db.svc(), ['app_tg_send_claim', 'app_tg_send_item_done', 'app_tg_send_item_done', 'app_tg_send_finish']);
  assert.deepEqual(tg.log.filter((l) => l[0] !== 'connect' && l[0] !== 'close'), [['getUser', '101', '-5001'], ['send', '101', '가상 공지'], ['getUser', '102', '5002'], ['send', '102', '가상 공지']]);
  assert.ok(m.sleeps.some((ms) => ms >= TG_SEND_LIMITS.gapMs));
  assert.deepEqual(r.recipients.map((x) => x.status).sort(), ['sent', 'sent']);
});
// ---------------------------------------------------------------- PR5: 단체방 ----
const ROOM = { kind: 'channel', id: '880', accessHash: '77', title: '가상지부 간부방', members: 12, admin: false, slow: true };
const ROOM_DRAFT = [{ item_id: ITEM1, peer_kind: 'channel', peer_id: '880', name: '가상지부 간부방', access_hash: '77' }];
const ROOM_CLAIM = [{ item_id: ITEM1, user_id: '880', peer_kind: 'channel', name: '가상지부 간부방', access_hash: '77' }];
const strictWrite = (b) => b.p_tool === 'web2_tg_send_prepare' ? ok({ result: { draft_id: DRAFT, content_hash: HASH, confirm_level: 'strict', preview_text: PREVIEW,
  recipients: [{ item_id: ITEM1, peer_kind: 'channel', name: '가상지부 간부방', id_tail: '0880', contact_id: CONTACT, status: 'draft', reason: null }] } }) : null;
const sends = (tg) => tg.log.filter((l) => l[0] === 'send');
test('단체방 초안: 방 이름·지금 인원수를 텔레그램에서 읽어 미리 보기에 채우고 보내지 않음 — 늘 WORK ON+ 확인(next=app)', async () => {
  const db = fakeDb({ write: strictWrite, draftItems: ROOM_DRAFT }), tg = fakeTg({ groups: { 880: ROOM } });
  const r = (await (await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: [{ contact_id: CONTACT }] }))).json()).result;
  assert.equal(r.confirm_level, 'strict');assert.equal(r.next, 'app');assert.equal(r.checked, true);
  assert.deepEqual(tg.log.filter((l) => l[0] === 'getGroup'), [['getGroup', 'channel', '880', '77']]);
  assert.deepEqual(db.calls.find((c) => c.url.endsWith('app_tg_send_preview_put')).body.p_preview.recipients,
    [{ item_id: ITEM1, tg_name: '가상지부 간부방', member_count: 12, is_admin: false, slow_mode: true }]);
  assert.deepEqual(sends(tg), []);assert.ok(!db.svc().includes('app_tg_send_claim'));
});
test('단체방 초안: 방을 확인하지 못하면(없는 방·방송 채널·인원수 모름·연결 오류·다른 방) 초안을 안 보냄으로 — 확인 안 된 단체방 초안은 남지 않는다', async () => {
  const cases = [[{}, 409, 'GONE'], [{ 880: { ...ROOM, members: null } }, 409, 'GONE'], [{ 880: { ...ROOM, members: 0 } }, 409, 'GONE'], [{ 880: { ...ROOM, id: '881' } }, 409, 'GONE'], [{ 880: { ...ROOM, kind: 'chat' } }, 409, 'GONE'],
    [{ 880: { errorMessage: 'CHANNEL_PRIVATE' } }, 409, 'GONE'], [{ 880: { errorMessage: 'RPC_CALL_FAIL' } }, 502, 'TG_ERROR'], [{ 880: { errorMessage: 'FLOOD_WAIT_30' } }, 429, 'TG_BLOCKED']];
  for (const [groups, status, code] of cases) {
    const db = fakeDb({ write: strictWrite, draftItems: ROOM_DRAFT }), tg = fakeTg({ groups });
    const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: [{ contact_id: CONTACT }] }));
    assert.equal(res.status, status, code);assert.equal((await res.json()).code, code);
    assert.ok(db.user().some((c) => c.body.p_tool === 'web2_tg_send_cancel' && c.body.p_args.draft_id === DRAFT), code);
    assert.ok(!db.svc().includes('app_tg_send_preview_put'));assert.deepEqual(sends(tg), []);
  }
  { // 연결 자체가 안 되면: 사람 초안은 남기지만(checked=false) 단체방 초안은 남기지 않는다
    const db = fakeDb({ write: strictWrite, draftItems: ROOM_DRAFT }), tg = fakeTg({ connectError: Object.assign(new Error('x'), { errorMessage: 'NETWORK_TIMEOUT' }) });
    const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: [{ contact_id: CONTACT }] }));
    assert.equal(res.status, 502);assert.ok(db.user().some((c) => c.body.p_tool === 'web2_tg_send_cancel'));
  }
  { // 초안을 서버 키로 열지 못하면(DB 응답 없음·거절): 텔레그램에 닿기 전이라도 단체방 초안은 남기지 않는다
    const db = fakeDb({ write: strictWrite, draftOpen: () => ok({ message: 'x' }, 500) }), tg = fakeTg({ groups: { 880: ROOM } });
    const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: [{ contact_id: CONTACT }] }));
    assert.ok(res.status >= 400);assert.ok(db.user().some((c) => c.body.p_tool === 'web2_tg_send_cancel' && c.body.p_args.draft_id === DRAFT));assert.deepEqual(tg.log, []);
  }
  { // 방·인원수는 읽었지만 미리 보기에 적지 못하면(DB 거절·응답 없음): 사람이 볼 인원수가 없는 단체방 초안도 남기지 않는다
    for (const previewPut of [() => ok({ message: 'NOT_FOUND' }, 404), () => ok({ message: 'x' }, 500)]) {
      const db = fakeDb({ write: strictWrite, draftItems: ROOM_DRAFT, previewPut }), tg = fakeTg({ groups: { 880: ROOM } });
      const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: [{ contact_id: CONTACT }] }));
      assert.ok(res.status >= 400);
      assert.ok(db.user().some((c) => c.body.p_tool === 'web2_tg_send_cancel' && c.body.p_args.draft_id === DRAFT));assert.deepEqual(sends(tg), []);
    }
  }
  // DB가 어긋난 초안(보통 등급·사람과 섞임·모르는 종류)을 주면 텔레그램에 연결하지 않고 안 보냄으로
  for (const [write, items] of [[null, ROOM_DRAFT], [strictWrite, [...ROOM_DRAFT, { item_id: ITEM2, peer_kind: 'user', peer_id: '102', name: '김가상', access_hash: '1' }]],
    [strictWrite, [{ ...ROOM_DRAFT[0], peer_kind: 'broadcast' }]]]) {
    const db = fakeDb({ write, draftItems: items }), tg = fakeTg({ groups: { 880: ROOM } });
    const res = await make(db, tg).handler(req('mcp-prepare', DELEGATED, { text: '가상', to: [{ contact_id: CONTACT }] }));
    assert.equal(res.status, 400);assert.equal((await res.json()).code, 'BAD_INPUT');
    assert.ok(db.user().some((c) => c.body.p_tool === 'web2_tg_send_cancel'));assert.deepEqual(tg.log, []);
  }
});
test('단체방 보내기: 대화 확인은 DB가 거절(NEEDS_APP_CONFIRM) → 잡기·텔레그램 0건. 화면 [보내기] 뒤에만 방·인원수를 다시 보고 그 방 하나에 보냄', async () => {
  {
    const db = fakeDb({ write: (b) => b.p_tool === 'web2_tg_send_confirm' ? ok({ message: 'NEEDS_APP_CONFIRM' }, 403) : null, claimItems: ROOM_CLAIM, groupBase: [{ item_id: ITEM1, member_count: 12 }] }), tg = fakeTg({ groups: { 880: ROOM } });
    const res = await make(db, tg).handler(req('mcp-confirm', DELEGATED, { draft_id: DRAFT, content_hash: HASH }));
    assert.equal(res.status, 403);assert.equal((await res.json()).code, 'NEEDS_APP_CONFIRM');assert.deepEqual(db.svc(), []);assert.deepEqual(tg.log, []);
  }
  {
    const db = fakeDb({ claimItems: ROOM_CLAIM, groupBase: [{ item_id: ITEM1, member_count: 12 }] }), tg = fakeTg({ groups: { 880: { ...ROOM, members: 14 } } }); // 12 → 14(20% 안)
    const m = make(db, tg);
    const body = await (await m.handler(req('app-confirm', LOGIN, { draft_id: DRAFT, content_hash: HASH }))).json();
    await Promise.all(m.pending);
    assert.equal(body.confirm_via, 'app');
    assert.deepEqual(tg.log.filter((l) => l[0] !== 'connect' && l[0] !== 'close'), [['getGroup', 'channel', '880', '77'], ['send', '880', '가상 공지', 'channel']]);
    assert.deepEqual(db.calls.find((c) => c.url.endsWith('app_tg_send_group_base')).body, { p_job: DRAFT });
    const done = db.calls.filter((c) => c.url.endsWith('app_tg_send_item_done')).map((c) => c.body);
    assert.equal(done.length, 1);assert.equal(done[0].p_status, 'sent');assert.equal(done[0].p_item, ITEM1);
    assert.deepEqual(db.calls.filter((c) => c.url.endsWith('app_tg_send_finish')).map((c) => c.body.p_status), ['done']);
  }
});
test('단체방 보내기: 보내기 직전 방이 없거나·방송 채널이 됐거나·인원이 20% 넘게 늘었으면 보내지 않고 그대로 적는다. 글쓰기 막힘·나간 방은 실패 이유로', async () => {
  const run = async ({ groups, base = [{ item_id: ITEM1, member_count: 12 }], send = null, claimItems = ROOM_CLAIM }) => {
    const db = fakeDb({ claimItems, groupBase: base }), tg = fakeTg({ groups });
    if (send) { const c = tg.connect; tg.connect = async (s) => ({ ...(await c(s)), send }); }
    const m = make(db, tg);
    await m.handler(req('app-confirm', LOGIN, { draft_id: DRAFT, content_hash: HASH }));
    await Promise.all(m.pending);
    return { tg, done: db.calls.filter((c) => c.url.endsWith('app_tg_send_item_done')).map((c) => [c.body.p_status, c.body.p_reason, c.body.p_detail]),
      finish: db.calls.filter((c) => c.url.endsWith('app_tg_send_finish')).map((c) => [c.body.p_status, c.body.p_reason]) };
  };
  let r = await run({ groups: { 880: { ...ROOM, members: 15 } } }); // 12 → 15: 20% 넘음
  assert.deepEqual(r.done, [['failed', 'CHANGED', 'CHANGED_GROUP']]);assert.deepEqual(sends(r.tg), []);
  r = await run({ groups: {} });assert.deepEqual(r.done, [['failed', 'GONE', null]]);assert.deepEqual(sends(r.tg), []);
  r = await run({ groups: { 880: { ...ROOM, members: null } } });assert.deepEqual(r.done, [['failed', 'GONE', null]]);assert.deepEqual(sends(r.tg), []);
  r = await run({ groups: { 880: { ...ROOM, members: 0 } } });assert.deepEqual(r.done, [['failed', 'GONE', null]]);assert.deepEqual(sends(r.tg), []);
  r = await run({ groups: { 880: { ...ROOM, kind: 'chat' } } });assert.deepEqual(r.done, [['failed', 'CHANGED', null]]);assert.deepEqual(sends(r.tg), []);
  r = await run({ groups: { 880: { errorMessage: 'CHANNEL_PRIVATE' } } });assert.deepEqual(r.done, [['failed', 'GONE', 'CHANNEL_PRIVATE']]);assert.deepEqual(sends(r.tg), []);
  r = await run({ groups: { 880: ROOM }, send: async () => { throw { errorMessage: 'CHAT_WRITE_FORBIDDEN' }; } });assert.deepEqual(r.done, [['failed', 'PRIVACY', 'CHAT_WRITE_FORBIDDEN']]);
  r = await run({ groups: { 880: ROOM }, send: async () => { throw { errorMessage: 'SLOWMODE_WAIT_30' }; } });assert.deepEqual(r.done, [['failed', 'TG_BLOCKED', 'SLOWMODE_WAIT_30']]);assert.deepEqual(r.finish, [['stopped', 'TG_BLOCKED']]);
  // 초안 때 인원수가 없거나(확인 안 된 초안)·견줄 값을 못 읽거나·방이 둘이거나·사람과 섞였으면 텔레그램에 연결하지 않고 멈춘다
  for (const over of [{ base: [] }, { base: [{ item_id: ITEM1, member_count: null }] }, { base: [{ item_id: ITEM1, member_count: 0 }] }, { base: null },
    { claimItems: [...ROOM_CLAIM, { ...ROOM_CLAIM[0], item_id: ITEM2, user_id: '881' }], base: [{ item_id: ITEM1, member_count: 12 }, { item_id: ITEM2, member_count: 12 }] },
    { claimItems: [...ROOM_CLAIM, { item_id: ITEM2, user_id: '102', peer_kind: 'user', name: '김가상', access_hash: '1' }] }]) {
    r = await run({ groups: { 880: ROOM, 881: ROOM }, ...over });
    assert.deepEqual(r.tg.log, []);assert.deepEqual(r.finish, [['stopped', 'ERROR']]);
  }
});
test('단체방 찾기(app-find-groups): 일반 로그인만, 내 대화의 방을 이름으로 추려 후보에 넣고 서버 전용 칸은 돌려주지 않음 — 아무 글도 보내지 않음', async () => {
  const dialogs = [ROOM, { ...ROOM, id: '881', title: '가상지부 간부방', members: 40 }, { ...ROOM }, { kind: 'chat', id: '55', accessHash: null, title: '가상 \u202e동호회', members: null, admin: true, slow: false },
    { kind: 'broadcast', id: '9', accessHash: '1', title: '가상지부 소식', members: 900, admin: false, slow: false }, { ...ROOM, id: '0', title: '가상지부 영번' }];
  {
    const db = fakeDb(), tg = fakeTg({ dialogs });
    const res = await make(db, tg).handler(req('app-find-groups', DELEGATED, { query: '가상지부' }));
    assert.equal(res.status, 401);assert.deepEqual(db.svc(), []);assert.deepEqual(tg.log, []);
  }
  const db = fakeDb(), tg = fakeTg({ dialogs });
  const body = await (await make(db, tg).handler(req('app-find-groups', LOGIN, { query: ' 가상지부 ' }))).json();
  // 이름이 같은 방 둘은 둘 다(인원수로 가려 고름), 같은 방은 한 번, 방송 채널·이상한 아이디는 뺌
  assert.deepEqual(body, { ok: true, groups: [{ kind: 'channel', peer_id: '880', title: '가상지부 간부방', member_count: 12 }, { kind: 'channel', peer_id: '881', title: '가상지부 간부방', member_count: 40 }] });
  assert.deepEqual(db.calls.find((c) => c.url.endsWith('app_tg_app_groups_open')).body, { p_user: USER });
  assert.deepEqual(db.calls.find((c) => c.url.endsWith('app_tg_app_groups_put')).body.p_rows[0], { kind: 'channel', peer_id: '880', access_hash: '77', title: '가상지부 간부방', member_count: 12 });
  assert.deepEqual(tg.log.map((l) => l[0]), ['connect', 'groups', 'close']);
  // 빈 말 = 최근 대화의 방 모두(보이지 않는 글자는 지움)
  const all = await (await make(fakeDb(), fakeTg({ dialogs })).handler(req('app-find-groups', LOGIN, { query: '' }))).json();
  assert.deepEqual(all.groups.map((g) => g.title), ['가상지부 간부방', '가상지부 간부방', '가상 동호회']);assert.equal(all.groups[2].member_count, null);
  for (const bad of [{}, { query: 1 }, { query: 'a', extra: 1 }, { query: 'a\u0000' }]) {
    const d = fakeDb(), t = fakeTg({ dialogs });
    assert.equal((await make(d, t).handler(req('app-find-groups', LOGIN, bad))).status, 400);assert.deepEqual(d.svc(), []);assert.deepEqual(t.log, []);
  }
  { // DB가 거절(허용 안 됨·너무 많이 찾음)하면 텔레그램 0건
    const d = fakeDb({ groupsOpen: () => ok({ message: 'RATE_LIMITED' }, 429) }), t = fakeTg({ dialogs });
    const res = await make(d, t).handler(req('app-find-groups', LOGIN, { query: 'a' }));
    assert.equal(res.status, 429);assert.deepEqual(t.log, []);
  }
  assert.equal(pickGroups('', Array.from({ length: 40 }, (_, i) => ({ ...ROOM, id: String(i + 1) }))).length, TG_SEND_LIMITS.groupCandidates);
});
test('단체방 정적: 방송 채널·나간 방은 방으로 치지 않고, 단체방을 대화 확인으로 보내거나 확인 없이 보내는 길이 없다', () => {
  const tgSrc = readFileSync(new URL('../../supabase/functions/tg-send/telegram.ts', import.meta.url), 'utf8');
  const src = readFileSync(new URL('../../supabase/functions/tg-send/handler.ts', import.meta.url), 'utf8');
  assert.match(tgSrc, /if \(!c\.megagroup \|\| c\.broadcast \|\| c\.left\) return null;/);
  assert.match(tgSrc, /if \(c\.left \|\| c\.deactivated \|\| c\.migratedTo\) return null;/);
  // 보내는 호출은 sendJob의 stepsFor 안에만 있고, sendJob은 DB가 줄 세운 일을 잡은(startJob) 뒤에만 불린다.
  assert.equal(src.match(/c\.send\(|c\.sendMedia\(/g).length, 2);assert.equal(src.match(/\bsendJob\(/g).length, 2);assert.equal(src.match(/\bstartJob\(/g).length, 3);
  const find = src.slice(src.indexOf('async function appFindGroups'), src.indexOf('// 확인 칸의 그림 작은 보기'));
  assert.doesNotMatch(find, /startJob|sendJob|\.send\(|app_tg_send_claim|app_mcp_write/);
  assert.doesNotMatch(src, /NOT_YET", \{ detail: "GROUP"/);
});
test('화면 확인: 일반 로그인 → 화면 확인 함수(같은 열쇠, 초안 id·해시) → 잡기·보내기. 만료면 409, 화면 함수 거절이면 잡기 0건', async () => {
  {
    const db = fakeDb(), tg = fakeTg();
    const m = make(db, tg);
    const body = await (await m.handler(req('app-confirm', LOGIN, { draft_id: DRAFT, content_hash: HASH }))).json();
    await Promise.all(m.pending);
    assert.equal(body.ok, true);assert.equal(body.confirm_via, 'app');
    const call = db.calls.find((c) => c.url.endsWith('app_tg_send_app_confirm'));
    assert.equal(call.auth, `Bearer ${LOGIN}`);assert.deepEqual(call.body, { p_job: DRAFT, p_hash: HASH });
    assert.deepEqual(db.svc()[0], 'app_tg_send_claim');
    assert.ok(tg.log.some((l) => l[0] === 'send'));
  }
  {
    const db = fakeDb({ appConfirm: () => ok({ ok: false, reason: 'DRAFT_EXPIRED' }) }), tg = fakeTg();
    const res = await make(db, tg).handler(req('app-confirm', LOGIN, { draft_id: DRAFT, content_hash: HASH }));
    assert.equal(res.status, 409);assert.equal((await res.json()).code, 'DRAFT_EXPIRED');assert.deepEqual(db.svc(), []);assert.deepEqual(tg.log, []);
  }
  for (const code of ['NOT_ALLOWED', 'CHANGED', 'NOT_FOUND', 'DRAFT_USED']) {
    const db = fakeDb({ appConfirm: () => ok({ message: code }, code === 'NOT_ALLOWED' ? 403 : 409) }), tg = fakeTg();
    const res = await make(db, tg).handler(req('app-confirm', LOGIN, { draft_id: DRAFT, content_hash: HASH }));
    assert.equal((await res.json()).code, code);assert.deepEqual(db.svc(), []);assert.deepEqual(tg.log, []);
  }
});

// ---------------------------------------------------------------- PR4: 휴대폰 알림·그림 작은 보기 ----
const PAIR = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const FCM = JSON.stringify({ type: 'service_account', project_id: 'synthetic-project', client_email: 'push@synthetic-project.iam.gserviceaccount.com', private_key: PAIR.privateKey });
const DEVICE = 'a0000000-0000-4000-8000-000000000001';
// strict 초안을 만들고, 폰 기기·FCM을 가짜로 답한다.
function phoneWorld({ level = 'strict', devices = [{ id: DEVICE, fcm_token: 'synthetic-device-token-0001' }], fcm = FCM, send = () => ok({ name: 'sent' }) } = {}) {
  const db = fakeDb({ write: (b) => b.p_tool === 'web2_tg_send_prepare' ? ok({ result: { draft_id: DRAFT, content_hash: HASH, confirm_level: level, expires_at: 'x', preview_text: PREVIEW, recipients: [] } }) : null });
  const pushes = [], device = [], inner = db.fn;
  const fetch = async (url, init = {}) => {
    if (url === 'https://oauth2.googleapis.com/token') return ok({ access_token: 'synthetic-google-access' });
    if (url.startsWith('https://fcm.googleapis.com/')) { pushes.push(JSON.parse(init.body)); return send(); }
    if (url.includes('/rest/v1/app_push_devices')) { device.push([init.method || 'GET', url, init.headers.Authorization]); return init.method === 'PATCH' ? new Response(null, { status: 204 }) : ok(devices); }
    return inner(url, init);
  };
  const tg = fakeTg();
  const handler = createTgSendHandler({ env: { ...env, fcm }, fetch, connect: tg.connect, log: () => {}, sleep: async () => {}, waitUntil: () => {} });
  return { db, tg, pushes, device, handler };
}
const prepareBody = { text: '가상 공지 비밀 낱말', to: [{ contact_id: CONTACT }] };
test('휴대폰 알림: WORK ON+에서만 확인되는 초안만, 정해진 제목·자리만 싣고(이름·글 없음) notified=true', async () => {
  const w = phoneWorld();
  const r = (await (await w.handler(req('mcp-prepare', DELEGATED, prepareBody))).json()).result;
  assert.equal(r.notified, true);assert.equal(r.next, 'app');assert.equal(w.pushes.length, 1);
  assert.deepEqual(w.pushes[0].message.data, { kind: 'test', title: '텔레그램 보낼 글 확인 · 2명', open: '/work/app/?view=profile&pane=tgsend' });
  assert.doesNotMatch(JSON.stringify(w.pushes), /홍길동|가상 공지|사람101/);
  assert.ok(w.device[0][1].includes(`workspace_id=eq.${WS}`));assert.equal(w.device[0][2], `Bearer ${SERVICE}`);
  assert.equal(w.db.calls.filter((c) => c.url.endsWith('app_tg_send_preview_put')).at(-1).body.p_preview.notified, true);
  assert.equal(w.tg.log.some((l) => l[0] === 'send'), false);
});
test('휴대폰 알림: 보통 초안·비밀값 없음·기기 없음·보내기 실패는 알림 없이 초안 그대로, 등록 풀린 기기는 끊음', async () => {
  for (const over of [{ level: 'normal' }, { fcm: '' }, { devices: [] }, { send: () => ok({ error: {} }, 500) }]) {
    const w = phoneWorld(over);
    const res = await w.handler(req('mcp-prepare', DELEGATED, prepareBody));
    assert.equal(res.status, 200);const r = (await res.json()).result;
    assert.equal(r.notified, false);assert.equal(r.draft_id, DRAFT);
    if (over.level) assert.deepEqual(w.device, []);
  }
  const w = phoneWorld({ send: () => ok({ error: { status: 'NOT_FOUND', details: [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode: 'UNREGISTERED' }] } }, 404) });
  await w.handler(req('mcp-prepare', DELEGATED, prepareBody));
  assert.deepEqual(w.device.map((d) => d[0]), ['GET', 'PATCH']);assert.ok(w.device[1][1].endsWith(`id=eq.${DEVICE}`));
});
test('그림 작은 보기(app-file): 일반 로그인만, 본인의 열린 초안에 적힌 첨부만(요청은 자리 번호뿐) 드라이브에서 읽음', async () => {
  const FILES = [{ src: 'drive', id: 'drive-photo-0001', name: '가상.jpg', size: 10, mime: 'image/jpeg', as: 'photo' }, { src: 'drive', id: 'drive-pdf-0001', name: '가상.pdf', size: 10, mime: 'application/pdf', as: 'file' }];
  const run = async (token, body, { rows = [{ workspace_id: WS, files: FILES }], owned = true } = {}) => {
    const db = fakeDb(), seen = [];
    const fetch = async (url, init = {}) => {
      if (url.includes('/rest/v1/app_tg_sends?')) { seen.push(['draft', url, init.headers.Authorization]); return ok(rows); }
      if (url.includes('/rest/v1/public_policy_drive_config')) return ok([{ google_client_id: 'synthetic', google_client_secret: 'synthetic' }]);
      if (url.includes('/rest/v1/app_drive_connections?')) { assert.ok(url.includes(WS)); return ok([{ google_refresh_token: 'synthetic-refresh' }]); }
      if (url.includes('/rest/v1/app_drive_connection_clients?')) return ok([]);
      if (url === 'https://oauth2.googleapis.com/token') return ok({ access_token: 'synthetic-access' });
      if (url.startsWith('https://www.googleapis.com/drive/v3/files/')) { seen.push(['drive', url]); return ok({ id: 'drive-photo-0001', mimeType: 'image/jpeg', ownedByMe: owned, trashed: false, size: '10', thumbnailLink: 'https://lh3.googleusercontent.com/synthetic=s220' }); }
      if (url.startsWith('https://lh3.googleusercontent.com/')) return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/jpeg' } });
      return db.fn(url, init);
    };
    const res = await createTgSendHandler({ env, fetch, connect: async () => assert.fail('텔레그램 연결 없음'), log: () => {} })(req('app-file', token, body));
    return { res, seen };
  };
  const good = await run(LOGIN, { draft_id: DRAFT, index: 0 });
  assert.equal(good.res.status, 200);assert.equal(good.res.headers.get('content-type'), 'image/jpeg');
  assert.equal(good.seen[0][2], `Bearer ${LOGIN}`, '초안은 같은 로그인으로 읽는다(주인 읽기 정책)');assert.match(good.seen[0][1], /status=eq\.draft/);
  const denied = await run(DELEGATED, { draft_id: DRAFT, index: 0 });
  assert.equal(denied.res.status, 401);assert.deepEqual(denied.seen, []);
  for (const [body, over, status] of [[{ draft_id: DRAFT, index: 1 }, {}, 404], [{ draft_id: DRAFT, index: 5 }, {}, 404], [{ draft_id: DRAFT, index: 0 }, { rows: [] }, 404],
    [{ draft_id: DRAFT, index: 0, id: 'other' }, {}, 400], [{ draft_id: 'x', index: 0 }, {}, 400], [{ draft_id: DRAFT, index: -1 }, {}, 400]]) {
    const r = await run(LOGIN, body, over);
    assert.equal(r.res.status, status);assert.equal(r.seen.some((x) => x[0] === 'drive'), false);
  }
  assert.equal((await run(LOGIN, { draft_id: DRAFT, index: 0 }, { owned: false })).res.status, 404);
});

// ---------------------------------------------------------------- mcp-read ----
const mcpEnv = { supabaseUrl: SB, anonKey: 'public-anon', resourceUrl: `${SB}/functions/v1/mcp-read` };
const post = (body) => new Request(mcpEnv.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${DELEGATED}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
function entry(calls, { edge, db } = {}) {
  return async (url, init = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/oauth/userinfo')) return ok({ sub: USER });
    if (url.endsWith('/rpc/app_mcp_write_tools')) return ok({ allowed: true, tg_send: true });
    if (url.includes('/functions/v1/tg-send')) return ok(edge?.body ?? { ok: true, result: {} }, edge?.status ?? 200);
    if (url.endsWith('/rpc/app_mcp_write')) return ok(db ?? { result: { ok: true } });
    return ok({ records: [] });
  };
}
const call = (h, name, args) => h(post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).then((r) => r.json());

test('mcp-read: 초안·확인은 같은 열쇠를 tg-send?action=mcp-prepare|mcp-confirm 한 길에, 주소록·안 보냄은 app_mcp_write 하나에(서버 키 없음)', async () => {
  const c1 = [];
  const prep = await call(createHandler({ env: mcpEnv, fetchImpl: entry(c1, { edge: { body: { ok: true, result: { ok: true, kind: 'tg_send', action: 'prepare', draft_id: DRAFT,
    content_hash: HASH, confirm_level: 'strict', checked: true, next: 'app', preview_text: '미리\u200b 보기\n둘째 줄', recipients: [{ name: '홍\u200b길동', id_tail: '0101', contact_id: CONTACT, access_hash: '-5001' }] } } } }) }),
    'tg_send_prepare', { text: '가상 공지', to: TO });
  const edgeCall = c1.find((c) => c.url.includes('/functions/v1/tg-send'));
  assert.equal(edgeCall.url, `${SB}/functions/v1/tg-send?action=mcp-prepare`);
  assert.equal(edgeCall.init.headers.Authorization, `Bearer ${DELEGATED}`);
  assert.ok(!JSON.stringify(c1).includes(SERVICE));
  const s = prep.result.structuredContent;
  assert.equal(s.result.preview_text, '미리 보기\n둘째 줄');assert.equal(s.result.recipients[0].name, '홍길동');
  assert.equal('access_hash' in s.result.recipients[0], false);
  assert.match(s.note, /WORK ON\+ → 텔레그램 보내기 → 보낼 글 확인/);
  const c2 = [];
  await call(createHandler({ env: mcpEnv, fetchImpl: entry(c2) }), 'tg_send_confirm', { draft_id: DRAFT, content_hash: HASH });
  assert.equal(c2.find((c) => c.url.includes('/functions/v1/tg-send')).url, `${SB}/functions/v1/tg-send?action=mcp-confirm`);
  for (const [name, args, dbName] of [['tg_contacts_resolve', { query: 'A 위원장' }, 'web2_tg_contacts_resolve'], ['tg_send_cancel', { draft_id: DRAFT }, 'web2_tg_send_cancel'],
    ['tg_contact_trash', { id: CONTACT, base_version: '2026-12-17T00:00:00.123456+00:00' }, 'web2_tg_contact_trash'],
    ['tg_contact_save', { candidate_user_id: '101', name: '홍길동', aliases: ['길동 선배'], roles: [{ org: 'A노조', title: '위원장' }] }, 'web2_tg_contact_save']]) {
    const c = [];
    await call(createHandler({ env: mcpEnv, fetchImpl: entry(c) }), name, args);
    const w = c.find((x) => x.url.endsWith('/rpc/app_mcp_write'));
    assert.deepEqual(JSON.parse(w.init.body), { p_tool: dbName, p_args: args }, name);
    assert.ok(!c.some((x) => x.url.includes('/functions/v1/tg-send')), name);
  }
});
test('mcp-read: 맞추기·주소록 결과는 고른 칸만(아이디·access_hash 없음), 보이지 않는 글자 지움, 안내 붙임', () => {
  const view = { contact_id: CONTACT, kind: 'person', name: '홍\u200b길동', aliases: ['길동 선배', 3], roles: [{ org: 'A노조', title: '위원장', past: false, until: null, org_id: 'x' }],
    peer_kind: 'user', peer_id: '101', access_hash: '-5001', tg_name: 'Hong\u202eGD', id_tail: '0101', trusted: true, version: 'v' };
  const r = tgDbResult({ untrusted_text: true, result: 'past_title', candidates: [view], current_holders: [view], orgs: ['A노조'] }).structuredContent;
  assert.equal(r.result.match, 'past_title');assert.equal(r.untrusted_text, true);
  const c = r.result.candidates[0];
  assert.equal(c.name, '홍길동');assert.equal(c.tg_name, 'HongGD');assert.deepEqual(c.aliases, ['길동 선배']);
  assert.deepEqual(c.roles, [{ org: 'A노조', title: '위원장', past: false, until: null }]);
  assert.equal('peer_id' in c || 'access_hash' in c, false);
  const w = tgDbResult({ result: { ok: true, kind: 'tg_contact', action: 'create', contact: view, secret: 'x' } }).structuredContent;
  assert.equal(w.result.contact.contact_id, CONTACT);assert.equal('secret' in w.result, false);assert.equal('access_hash' in w.result.contact, false);
  const p = tgSendResult({ action: 'prepare', confirm_level: 'normal', preview_text: '가', draft_id: DRAFT, content_hash: HASH, session_ct: 'x' }).structuredContent;
  assert.equal('session_ct' in p.result, false);assert.match(p.note, /"예"라고 하면 tg_send_confirm/);
});
test('mcp-read: 입력 검사(받는 곳 칸 하나·모양, 별칭 길이, 직책 칸), 거절 코드 일상어', () => {
  const prep = findTool('tg_send_prepare');
  assert.equal(validateArguments(prep, { text: '줄1\n줄2', to: TO }), null);
  assert.equal(validateArguments(prep, { text: '가', to: [] }), 'to length');
  assert.equal(validateArguments(prep, { text: '가', to: [{}] }), 'to format');
  assert.equal(validateArguments(prep, { text: '가', to: [{ contact_id: CONTACT, candidate_user_id: '1' }] }), 'to format');
  assert.equal(validateArguments(prep, { text: '가', to: [{ contact_id: 'x' }] }), 'to format');
  assert.equal(validateArguments(prep, { text: '가', to: [{ user_id: '1' }] }), 'to format');
  assert.equal(validateArguments(prep, { text: '가', to: ['1'] }), 'to format');
  const save = findTool('tg_contact_save');
  assert.equal(validateArguments(save, { candidate_user_id: '101', aliases: ['길동 선배'], roles: [{ org: 'A노조', title: '위원장', until: '2025-12-31' }] }), null);
  assert.equal(validateArguments(save, { candidate_user_id: '101', aliases: ['x'] }), 'aliases format');
  assert.equal(validateArguments(save, { candidate_user_id: '101', roles: [{ org: 'A노조', boss: '1' }] }), 'roles format');
  assert.equal(validateArguments(save, { candidate_user_id: '101', peer_id: '5' }), 'unknown argument: peer_id');
  assert.equal(validateArguments(findTool('tg_send_confirm'), { draft_id: DRAFT, content_hash: 'x' }), 'content_hash format');
  // 읽기·초안 도구는 보내지 않으므로 늘 허용 가능, 확인만 '되돌릴 수 없음' 표시.
  assert.equal(findTool('tg_send_confirm').annotations.destructiveHint, true);
  assert.equal(findTool('tg_send_prepare').annotations.destructiveHint, false);
  assert.match(findTool('tg_send_prepare').description, /preview_text를 고치지 말고 그대로/);
  for (const code of ['NEEDS_APP_CONFIRM', 'DRAFT_EXPIRED', 'DRAFT_USED', 'DRAFT_CANCELLED', 'GONE', 'NOT_YET', 'EXISTS']) assert.equal(mapRpcFailure(409, { message: code })[0], code);
  assert.equal(mapRpcFailure(409, { message: 'CHANGED' })[0], 'CHANGED');
});
test('정적: tg-send는 수집 표·공유 함수를 부르지 않고, 초안·확인 길은 DB 확인 뒤에만 서버 키를 쓴다', () => {
  const src = readFileSync('supabase/functions/tg-send/handler.ts', 'utf8');
  assert.doesNotMatch(src, /app_tg_archive|app_feed_items|app_collab_|collector-feed/);
  const prep = src.slice(src.indexOf('async function mcpPrepare'), src.indexOf('const confirmArgs'));
  assert.ok(prep.indexOf('userRpc(token, "app_mcp_write"') < prep.indexOf('svc("app_tg_send_draft_open"'));
  const app = src.slice(src.indexOf('async function appConfirm'));
  assert.ok(app.indexOf('userRpc(token, "app_tg_send_app_confirm"') < app.indexOf('startJob('));
  assert.match(src, /SCREEN_ACTIONS = new Set\(\[[^\]]*"app-confirm"/);
  assert.doesNotMatch(src.match(/MCP_ACTIONS = new Set\(\[[^\]]*\]/)[0], /app-confirm/);
  const core = readFileSync('supabase/functions/mcp-read/core.mjs', 'utf8');
  assert.doesNotMatch(core, /SERVICE_ROLE|serviceKey/);
});
