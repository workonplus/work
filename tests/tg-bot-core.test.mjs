// TGBOT PR3: 텔레그램 봇 core(supabase/functions/_shared/tg-bot/core.mjs) 단위 시험. 지어낸 자료만(가상지부·가상회의).
// 바깥(Supabase·Auth·텔레그램)은 모두 가짜 fetch로 대신한다. 설계 docs/design/tg-bot-commands.md 5·6·10절의 거절·한 번만·정적 시험.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import {
  createTgBot, sameSecret, sessionKeyOf, seal, unseal, refreshScope, splitPlain, pkceVerifier, safeDetail, sha256Hex,
  SERVER_FNS, SCREEN_FNS, SERVICE_READS, SERVICE_SELECTS, DRIVE_READS, BOT_TOOLS, BOT_ATTACH_TOOLS, SECRET_HEADER, TICK_HEADER, LIMITS,
} from '../supabase/functions/_shared/tg-bot/core.mjs';
import * as commands from '../supabase/functions/_shared/tg-bot/commands.mjs';
import { feature as records } from '../supabase/functions/_shared/tg-bot/features/records.mjs';

const SB = 'https://project.example';
const WS = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const NOTE = '33333333-3333-4333-8333-333333333333';
const TG = 700001;
const V1 = '2026-12-24T00:00:00.000000+00:00';
const V2 = '2026-12-24T00:05:00.000000+00:00';
const KEY_HEX = 'ab'.repeat(32);
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const jwt = (payload) => `${b64({ alg: 'none' })}.${b64(payload)}.sig-sig-sig`;
const LOGIN = jwt({ sub: USER, role: 'authenticated' });
const DELEGATED = jwt({ sub: USER, role: 'authenticated', client_id: 'bot-client' });
const ENV = {
  supabaseUrl: SB, anonKey: 'anon-key', serviceKey: 'service-key', botToken: '123:bot-token', webhookSecret: 'webhook-secret-0123456789', sessionKey: KEY_HEX,
  tickSecret: 'tick-secret-0123456789abcdef', oauthClientId: 'bot-client', oauthClientSecret: '', botUsername: 'gasang_bot', appUrl: 'https://app.example/work/app/', functionUrl: `${SB}/functions/v1/tg-bot`,
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// 가짜 세계: 부른 것을 모두 적고, 이름마다 답을 바꿀 수 있다.
async function world(over = {}) {
  const key = await sessionKeyOf(KEY_HEX);
  const w = {
    calls: [], sent: [], logs: [], waits: [], tgMessageId: 9000, refreshCount: 0,
    db: {
      app_tg_bot_link_find: () => ({ status: 'ok', workspace_id: WS, user_id: USER }),
      app_tg_bot_update_claim: () => ({ status: 'ok' }),
      app_tg_bot_update_done: () => ({ status: 'ok' }),
      app_tg_bot_create_claim: () => ({ status: 'ok' }),
      app_tg_bot_key_take: async () => ({ status: 'ok', lock: '44444444-4444-4444-8444-444444444444', refresh_ct: await seal(key, refreshScope(WS), `refresh-${w.refreshCount}`) }),
      app_tg_bot_key_save: () => ({ status: 'ok' }),
      app_tg_bot_key_release: () => ({ status: 'ok' }),
      app_tg_bot_key_broken: () => ({ status: 'ok' }),
      app_tg_bot_buttons_make: (a) => ({ status: 'ok', count: a.p_buttons.length }),
      app_tg_bot_button_use: () => ({ status: 'NONE' }),
      app_tg_bot_expect_set: () => ({ status: 'ok' }),
      app_tg_bot_expect_take: () => ({ status: 'NONE' }),
      app_tg_bot_expect_clear: () => ({ status: 'ok' }),
      app_tg_bot_hold_put: () => ({ status: 'ok', hold_id: '55555555-5555-4555-8555-555555555555' }),
      app_tg_bot_hold_take: () => ({ status: 'NONE' }),
      app_tg_bot_message_save: () => ({ status: 'ok' }),
      app_tg_bot_message_find: () => ({ status: 'NONE' }),
      app_tg_bot_links_active: () => [{ workspace_id: WS, user_id: USER, tg_chat_id: TG }],
      app_tg_bot_alerts_wake: () => [WS],
      app_tg_bot_code_take: () => ({ status: 'ok', user_id: USER, workspace_id: WS }),
      app_tg_bot_link_save: () => ({ status: 'ok', workspace_id: WS }),
      app_tg_bot_pair_claim: () => ({ status: 'ok', workspace_id: WS }),
      ...(over.db || {}),
    },
    user: {
      app_mcp_write: (a) => (a.p_tool === 'web2_note_create'
        ? { result: { ok: true, kind: 'note', id: NOTE, version: '2026-12-24T00:00:00Z', action: 'create' } }
        : { result: { ok: true } }),
      app_tg_bot_status: () => ({ available: true, enabled: true, state: 'off' }),
      app_tg_bot_code_start: () => ({ status: 'ok', code: 'c'.repeat(32), expires_in: 600 }),
      app_tg_bot_unlink: () => ({ ok: true, state: 'off' }),
      ...(over.user || {}),
    },
    token: over.token || (() => { w.refreshCount += 1; return json({ access_token: DELEGATED, refresh_token: `refresh-${w.refreshCount}`, expires_in: 3600 }); }),
    userinfo: over.userinfo || (() => json({ sub: USER })),
    authUser: over.authUser || (() => json({ id: USER })),
  };
  w.fetch = async (url, init = {}) => {
    const u = String(url);
    const headers = init.headers || {};
    const auth = headers.Authorization || '';
    const body = typeof init.body === 'string' ? init.body : null;
    const call = { url: u, method: init.method || 'GET', auth, body, form: init.body instanceof FormData ? init.body : null, signal: init.signal || null };
    w.calls.push(call);
    if (u.startsWith('https://api.telegram.org/')) {
      const method = u.split('/').pop();
      const payload = body ? JSON.parse(body) : {};
      w.sent.push({ method, ...payload });
      if (over.telegram) return over.telegram(method, payload);
      if (method === 'getChat') return json({ ok: true, result: { id: payload.chat_id, type: 'private', first_name: '가상', last_name: '사람', username: 'gasang_person' } });
      return json({ ok: true, result: method === 'sendMessage' ? { message_id: ++w.tgMessageId } : true });
    }
    if (u === `${SB}/auth/v1/oauth/token`) return w.token(new URLSearchParams(body));
    if (u === `${SB}/auth/v1/oauth/userinfo`) return w.userinfo(auth);
    if (u === `${SB}/auth/v1/user`) return w.authUser(auth);
    const rpc = /\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u);
    if (rpc) {
      const args = JSON.parse(body || '{}');
      call.rpc = rpc[1]; call.args = args; call.service = auth === 'Bearer service-key';
      const table = call.service ? w.db : w.user;
      const fn = table[rpc[1]];
      if (!fn) return json({ message: 'no function' }, 404);
      const out = await fn(args, call);
      return out instanceof Response ? out : json(out);
    }
    if (u === `${SB}/functions/v1/basket-files?action=mcp-attach`) return json({ ok: true, result: { ok: true, kind: 'note', id: NOTE, action: 'attach' }, file: { drive_file_id: 'drive-1', file_name: '가상.pdf' } });
    if (u.includes('/rest/v1/')) { call.service = auth === 'Bearer service-key'; return json([{ ok: true }]); }
    return json({ message: 'unexpected' }, 500);
  };
  w.bot = createTgBot({ tickKeyOk: over.tickKeyOk ?? null, env: { ...ENV, ...(over.env || {}) }, fetchImpl: w.fetch, now: () => new Date('2026-12-24T01:00:00Z'), commands,
    features: over.features || [records], engine: over.engine || null, log: (code, detail) => w.logs.push({ code, detail }), sleep: async (ms) => { w.waits.push(ms); },
    ...(over.waitUntil ? { waitUntil: over.waitUntil } : {}),
  });
  w.rpcs = (name) => w.calls.filter((c) => c.rpc === name);
  w.userCalls = () => w.calls.filter((c) => c.rpc && !c.service);
  w.texts = () => w.sent.filter((s) => s.method === 'sendMessage').map((s) => s.text);
  return w;
}
let updateId = 100;
const msg = (text, extra = {}) => ({ message_id: 501, date: 1, from: { id: TG, is_bot: false }, chat: { id: TG, type: 'private' }, text, ...extra });
const hook = (update, secret = ENV.webhookSecret) => new Request(`${SB}/functions/v1/tg-bot`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(secret === null ? {} : { [SECRET_HEADER]: secret }) },
  body: JSON.stringify({ update_id: ++updateId, ...update }),
});
const screen = (action, token = LOGIN, body = '{}') => new Request(`${SB}/functions/v1/tg-bot?action=${action}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body,
});

test('웹훅: 비밀 머리글이 없거나 틀리면 401이고 아무것도 부르지 않는다(같은 짧은 답)', async () => {
  const w = await world();
  const answers = [];
  for (const secret of [null, '', 'wrong', `${ENV.webhookSecret}x`, ENV.webhookSecret.slice(0, -1)]) {
    const res = await w.bot.handle(hook({ message: msg('노트 가상회의') }, secret));
    assert.equal(res.status, 401);
    answers.push(await res.text());
  }
  assert.equal(new Set(answers).size, 1);
  assert.equal(answers[0], '{"ok":false}');
  assert.equal(w.calls.length, 0);
  assert.equal(await sameSecret('abcdefghijklmnopqrstu', 'abcdefghijklmnopqrstu'), true);
  assert.equal(await sameSecret('abcdefghijklmnopqrstu', 'abcdefghijklmnopqrstv'), false);
  assert.equal(await sameSecret('short', 'short'), false, '짧은 비밀값은 설정 실수로 보고 늘 거절');
});

test('웹훅: 몸통 상한을 넘으면 413, 깨진 몸통·모르는 종류는 200으로 조용히 버린다', async () => {
  const w = await world();
  const big = new Request(`${SB}/functions/v1/tg-bot`, { method: 'POST', headers: { [SECRET_HEADER]: ENV.webhookSecret }, body: 'x'.repeat(LIMITS.webhookBytes + 1) });
  assert.equal((await w.bot.handle(big)).status, 413);
  const broken = new Request(`${SB}/functions/v1/tg-bot`, { method: 'POST', headers: { [SECRET_HEADER]: ENV.webhookSecret }, body: '{' });
  assert.equal((await w.bot.handle(broken)).status, 200);
  for (const update of [{ channel_post: msg('노트 가상회의') }, { my_chat_member: {} }, { inline_query: { id: '1', from: { id: TG } } }]) {
    assert.equal((await w.bot.handle(hook(update))).status, 200);
  }
  assert.equal(w.calls.length, 0, '받는 종류(글·고친 글·단추) 밖은 DB도 부르지 않는다');
});

test('거절: 단체방·보낸 이≠방·봇·채널 이름 글·다른 봇을 거친 글·모르는 사람·꺼진 연결 → 200, 기록 0건, 답 없음', async () => {
  const cases = [
    msg('노트 가상회의', { chat: { id: -100123, type: 'group' } }),
    msg('노트 가상회의', { chat: { id: -100123, type: 'supergroup' } }),
    msg('노트 가상회의', { chat: { id: TG + 1, type: 'private' } }),
    msg('노트 가상회의', { from: { id: TG, is_bot: true } }),
    msg('노트 가상회의', { sender_chat: { id: -5, type: 'channel' } }),
    msg('노트 가상회의', { via_bot: { id: 9, is_bot: true } }),
  ];
  for (const m of cases) {
    const w = await world();
    assert.equal((await w.bot.handle(hook({ message: m }))).status, 200);
    assert.equal(w.calls.length, 0, '사람 확인에서 떨어지면 DB도 부르지 않는다');
  }
  for (const status of ['NONE', 'OFF']) {
    const w = await world({ db: { app_tg_bot_link_find: () => ({ status }) } });
    assert.equal((await w.bot.handle(hook({ message: msg('노트 가상회의') }))).status, 200);
    assert.deepEqual(w.calls.map((c) => c.rpc), ['app_tg_bot_link_find']);
    assert.equal(w.sent.length, 0);
  }
  // 묶인 값 확인은 사람 번호와 방 번호 둘 다 DB에 넘긴다.
  const w = await world();
  await w.bot.handle(hook({ message: msg('명령') }));
  assert.deepEqual(w.rpcs('app_tg_bot_link_find')[0].args, { p_tg_user_id: TG, p_tg_chat_id: TG });
});

test('자동 잠금: 묶인 사람에게 안내 한 줄과 [앱에서 열기]만, 열쇠·기록은 건드리지 않는다', async () => {
  const w = await world({ db: { app_tg_bot_link_find: () => ({ status: 'LOCKED' }) } });
  await w.bot.handle(hook({ message: msg('찾기 가상회의') }));
  assert.deepEqual(w.calls.filter((c) => c.rpc).map((c) => c.rpc), ['app_tg_bot_link_find']);
  assert.equal(w.sent.length, 1);
  assert.equal(w.sent[0].text, '오래 안 써서 잠갔어요. 앱에서 다시 연결해 주세요.');
  assert.equal(w.sent[0].reply_markup.inline_keyboard[0][0].url, 'https://app.example/work/app/?view=settings&pane=tgbot', '다시 연결하는 장(설정 › 텔레그램 봇 연결)으로');
  assert.equal(w.sent[0].reply_markup.inline_keyboard[0][0].text, '앱에서 열기');
  assert.match(w.sent[0].reply_markup.inline_keyboard[0][0].url, /^https:\/\/app\.example\//);
});

test('자동 잠금 안내는 한 번만: 같은 묶음이 다시 와도, 단추를 눌러도 메시지 하나에 안내 하나', async () => {
  const w = await world({ db: { app_tg_bot_link_find: () => ({ status: 'LOCKED' }) } });
  const same = { update_id: 777001, message: msg('노트 가상회의') };
  const send = () => w.bot.handle(new Request(`${SB}/functions/v1/tg-bot`, { method: 'POST', headers: { [SECRET_HEADER]: ENV.webhookSecret }, body: JSON.stringify(same) }));
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200); // 텔레그램이 같은 묶음을 다시 보냄
  assert.equal(w.texts().length, 1, '같은 묶음에는 안내를 한 번만');
  // 다른 메시지에는 그 메시지의 안내 하나, 단추를 눌러도 안내 하나(실행은 없음).
  await w.bot.handle(hook({ message: msg('찾기 가상지부', { message_id: 502 }) }));
  await w.bot.handle(hook({ callback_query: { id: 'q', from: { id: TG }, data: 'L'.repeat(22), message: { message_id: 9001, chat: { id: TG, type: 'private' } } } }));
  assert.deepEqual(w.texts(), Array(3).fill('오래 안 써서 잠갔어요. 앱에서 다시 연결해 주세요.'));
  // 잠긴 동안에는 열쇠·기록·단추·받은 번호 어느 것도 건드리지 않는다.
  assert.deepEqual([...new Set(w.calls.filter((c) => c.rpc).map((c) => c.rpc))], ['app_tg_bot_link_find']);
  assert.equal(w.calls.some((c) => c.url.includes('/auth/v1/')), false);
  // 모르는 사람(NONE)·꺼진 연결(OFF)에는 안내도 나가지 않는다.
  for (const status of ['NONE', 'OFF']) {
    const quiet = await world({ db: { app_tg_bot_link_find: () => ({ status }) } });
    await quiet.bot.handle(hook({ message: msg('노트 가상회의') }));
    assert.equal(quiet.sent.length, 0);
  }
});

test('노트 만들기: 위임 열쇠로 app_mcp_write 한 번, 답에 [열기]·[되돌리기], 단추 값에는 뜻 없는 값만', async () => {
  const w = await world();
  const res = await w.bot.handle(hook({ message: msg('노트 가상회의 준비\n자료 챙기기') }));
  assert.equal(res.status, 200);
  const writes = w.rpcs('app_mcp_write');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].service, false);
  assert.equal(writes[0].auth, `Bearer ${DELEGATED}`);
  assert.deepEqual(writes[0].args, { p_tool: 'web2_note_create', p_args: { title: '가상회의 준비', body: '자료 챙기기' } });
  const sent = w.sent.find((s) => s.method === 'sendMessage');
  assert.match(sent.text, /^노트 만들었어요 · 가상회의 준비/);
  assert.equal(sent.parse_mode, undefined, '꾸밈 없이 일반 글자로 보낸다');
  const row = sent.reply_markup.inline_keyboard.at(-1);
  assert.deepEqual(row.map((b) => b.text), ['열기', '되돌리기']);
  assert.match(row[1].callback_data, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(JSON.stringify(sent.reply_markup).includes(NOTE.slice(0, 8)) && !row[0].url.includes(NOTE), false, '기록 번호는 [열기] 주소에만');
  // 단추의 동작·자료는 서버 표에만(해시로), 되돌리기는 봇 전용 좁은 길 tgb_undo.
  const made = w.rpcs('app_tg_bot_buttons_make')[0].args;
  assert.equal(made.p_workspace_id, WS);
  assert.equal(made.p_buttons[0].key_hash, await sha256Hex(row[1].callback_data));
  assert.deepEqual({ action: made.p_buttons[0].action, data: made.p_buttons[0].data, reuse: made.p_buttons[0].reuse, ttl: made.p_buttons[0].ttl_seconds },
    { action: 'core.undo', data: { tool: 'tgb_undo', args: { kind: 'note', id: NOTE } }, reuse: false, ttl: 600 });
  // 답장 대상 자리표: 봇이 보낸 메시지와 사용자의 메시지 번호 → 기록(번호만).
  const saved = w.rpcs('app_tg_bot_message_save').map((c) => c.args);
  assert.deepEqual(saved.map((a) => a.p_message_id).sort(), [501, 9001]);
  assert.deepEqual(saved[0].p_record, { kind: 'note', id: NOTE, version: '2026-12-24T00:00:00Z', day: null });
  // 먼저 적고 처리, 끝나면 표시. 직접 보낸 글이라 p_direct 참.
  assert.deepEqual(w.rpcs('app_tg_bot_update_claim')[0].args.p_direct, true);
  assert.equal(w.rpcs('app_tg_bot_update_done')[0].args.p_status, 'done');
});

test('한 번만: 같은 묶음 번호가 다시 오거나 같은 메시지 번호가 다시 오면 기록은 1건', async () => {
  let claimed = 0;
  const w = await world({ db: { app_tg_bot_update_claim: () => ({ status: claimed++ ? 'DUPLICATE' : 'ok' }) } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(w.rpcs('app_mcp_write').length, 1);
  assert.equal(w.rpcs('app_tg_bot_key_take').length, 1, '두 번째는 열쇠도 꺼내지 않는다');

  let made = 0;
  const w2 = await world({ db: { app_tg_bot_create_claim: () => ({ status: made++ ? 'DUPLICATE' : 'ok' }) } });
  await w2.bot.handle(hook({ message: msg('노트 가상회의') }));
  await w2.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(w2.rpcs('app_mcp_write').length, 1);
  assert.equal(w2.texts().length, 1);
});

test('빨리 200: 뒤 처리 길이 있으면 200을 먼저 돌려주고 처리는 뒤에서 한다', async () => {
  const later = [];
  const w = await world({ waitUntil: (p) => later.push(p) });
  const res = await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(res.status, 200);
  assert.equal(later.length, 1);
  assert.equal(w.rpcs('app_tg_bot_update_claim').length, 1, '먼저 적는다');
  await Promise.all(later);
  assert.equal(w.rpcs('app_mcp_write').length, 1);
});

test('갱신 열쇠: 암호문만 저장·접근 열쇠는 저장하지 않음, 덧붙임 자료는 작업공간 + 용도', async () => {
  const w = await world();
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  const save = w.rpcs('app_tg_bot_key_save');
  assert.equal(save.length, 1);
  assert.deepEqual(Object.keys(save[0].args).sort(), ['p_lock', 'p_refresh_ct', 'p_workspace_id']);
  assert.match(save[0].args.p_refresh_ct, /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
  const key = await sessionKeyOf(KEY_HEX);
  assert.equal(await unseal(key, refreshScope(WS), save[0].args.p_refresh_ct), 'refresh-1');
  assert.equal(await unseal(key, refreshScope(USER), save[0].args.p_refresh_ct), null, '다른 작업공간 줄에 옮겨 붙이면 풀리지 않는다');
  assert.equal(await unseal(await sessionKeyOf('cd'.repeat(32)), refreshScope(WS), save[0].args.p_refresh_ct), null);
  // 서버 키로 가는 어떤 요청에도 접근 열쇠·갱신 열쇠 원문이 없다.
  for (const c of w.calls.filter((x) => x.service)) {
    assert.equal(String(c.body).includes(DELEGATED), false);
    assert.equal(/refresh-\d/.test(String(c.body)), false);
  }
  // 한 요청 안에서는 한 번만 갱신한다.
  assert.equal(w.rpcs('app_tg_bot_key_take').length, 1);
});

test('갱신 겹침: 다른 요청이 잡고 있으면 기다렸다가 한 번만 갱신한다', async () => {
  let n = 0;
  const key = await sessionKeyOf(KEY_HEX);
  const w = await world({ db: { app_tg_bot_key_take: async () => (n++ < 2 ? { status: 'BUSY' } : { status: 'ok', lock: '44444444-4444-4444-8444-444444444444', refresh_ct: await seal(key, refreshScope(WS), 'refresh-0') }) } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(w.waits.length, 2);
  assert.equal(w.calls.filter((c) => c.url.endsWith('/auth/v1/oauth/token')).length, 1);
  assert.equal(w.rpcs('app_mcp_write').length, 1);
});

test('갱신 실패: Auth가 거절하면 열쇠 줄을 비우고 다시 연결 안내, 잠깐 실패면 값은 두고 놓는다, 저장을 못 하면 비운다', async () => {
  const refused = await world({ token: () => json({ error: 'invalid_grant' }, 400) });
  await refused.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(refused.rpcs('app_tg_bot_key_broken').length, 1);
  assert.equal(refused.userCalls().length, 0, '기록은 하나도 읽거나 쓰지 않는다');
  assert.deepEqual(refused.texts(), ['연결이 끊겼어요. 앱 설정에서 다시 연결하세요.']);

  const flaky = await world({ token: () => json({ error: 'server' }, 503) });
  await flaky.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(flaky.rpcs('app_tg_bot_key_broken').length, 0);
  assert.equal(flaky.rpcs('app_tg_bot_key_release').length, 1);
  assert.equal(flaky.userCalls().length, 0);
  assert.match(flaky.texts()[0], /확인 못 했어요/);

  // Auth가 '너무 자주'(429)로 답해도 연결을 비우지 않는다(값은 두고 놓는다).
  const limited = await world({ token: () => json({ error: 'over_request_rate_limit' }, 429) });
  await limited.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(limited.rpcs('app_tg_bot_key_broken').length, 0);
  assert.equal(limited.rpcs('app_tg_bot_key_release').length, 1);
  assert.equal(limited.userCalls().length, 0);
  assert.match(limited.texts()[0], /확인 못 했어요/);

  const lost = await world({ db: { app_tg_bot_key_save: () => ({ status: 'LOST' }) } });
  await lost.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(lost.rpcs('app_tg_bot_key_broken').length, 1);
  assert.equal(lost.userCalls().length, 0, '새 갱신 열쇠를 저장하지 못했으면 그 접근 열쇠도 쓰지 않는다');

  const off = await world({ db: { app_tg_bot_key_take: () => ({ status: 'OFF' }) } });
  await off.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.equal(off.calls.some((c) => c.url.endsWith('/auth/v1/oauth/token')), false);
  assert.equal(off.userCalls().length, 0);
});

test('끊긴 연결: 문지기가 DISCONNECTED를 주면 바로 멈추고 뒤 도구를 부르지 않는다', async () => {
  const seen = [];
  const feature = { id: 'probe', commands: { 노트: { help: '', run: async (ctx) => {
    seen.push(await ctx.tool('web2_note_create', { title: '가상회의' }));
    seen.push(await ctx.tool('web2_note_create', { title: '가상회의 2' }));
    return { text: '만들었어요' };
  } } }, actions: {} };
  const w = await world({ features: [feature], user: { app_mcp_write: () => json({ message: 'DISCONNECTED' }, 403) } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.deepEqual(seen, [{ ok: false, code: 'DISCONNECTED' }, { ok: false, code: 'DISCONNECTED' }]);
  assert.equal(w.rpcs('app_mcp_write').length, 1);
  assert.deepEqual(w.texts(), ['연결이 끊겼어요. 앱 설정에서 다시 연결하세요.'], '만들었다고 답하지 않는다');
});

test('ctx.tool: 기존 읽기 함수와 app_mcp_write만, 보내기·첨부·모르는 도구는 부르지 않는다. 거절 코드는 DB 값 그대로', async () => {
  const out = {};
  const feature = { id: 'probe', commands: { 노트: { help: '', run: async (ctx) => {
    out.send = await ctx.tool('tg_send_prepare', { text: '가상' });
    out.closed = await ctx.tool('web2_tg_send', {});
    out.attach = await ctx.tool('attach_file', {});
    out.unknown = await ctx.tool('app_tg_bot_link_find', {});
    out.badArgs = await ctx.tool('web2_note_create', { nope: 1 });
    out.read = await ctx.tool('web2_notes_search', { query: ' 가상회의 ' });
    out.tgb = await ctx.tool('tgb_names_find', { kind: 'org', query: '가상지부' });
    out.locked = await ctx.tool('web2_note_edit', { note_id: NOTE, base_version: '2026-12-24T00:00:00Z', body: '새 글' });
    out.broken = await ctx.tool('web2_update_create', { body: '가상 메모' });
    return null;
  } } }, actions: {} };
  const w = await world({ features: [feature], user: {
    app_mcp_notes_search: () => ({ records: [{ id: NOTE, title: '가상\u200b회의' }] }),
    app_mcp_write: (a) => (a.p_tool === 'tgb_names_find' ? { result: { ok: true, exact: [] } } : a.p_tool === 'web2_note_edit' ? json({ message: 'LOCKED' }, 403) : json({ message: 'boom' }, 500)),
  } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  for (const k of ['send', 'closed', 'attach', 'unknown']) assert.deepEqual(out[k], { ok: false, code: 'NOT_ALLOWED' }, k);
  assert.deepEqual(out.badArgs, { ok: false, code: 'BAD_INPUT' });
  assert.deepEqual(out.read, { ok: true, data: { records: [{ id: NOTE, title: '가상회의' }] } }, '보이지 않는 글자는 지운다');
  assert.deepEqual(out.tgb, { ok: true, data: { ok: true, exact: [] } });
  assert.deepEqual(out.locked, { ok: false, code: 'LOCKED' });
  assert.deepEqual(out.broken, { ok: false, code: 'UNKNOWN' }, '5xx는 저장됐는지 모름');
  const user = w.userCalls();
  assert.deepEqual(user.map((c) => c.rpc), ['app_mcp_notes_search', 'app_mcp_write', 'app_mcp_write', 'app_mcp_write']);
  assert.deepEqual(user[0].args, { p_query: '가상회의' });
  assert.deepEqual(user[1].args, { p_tool: 'tgb_names_find', p_args: { kind: 'org', query: '가상지부' } });
  for (const c of user) assert.equal(c.auth, `Bearer ${DELEGATED}`);
  assert.equal(w.sent.length, 0, 'null 답은 아무것도 보내지 않는다');
});

test('ctx.serviceFetch: 정한 세 표의 그 사용자 한 줄만, GET만, tgb_google_gate를 지난 뒤에만 서버 키를 쓴다', async () => {
  const out = [];
  const feature = (gateOk) => ({ id: 'probe', commands: { 노트: { help: '', run: async (ctx) => {
    for (const [path, init] of [
      [`/rest/v1/app_google_calendar_connections?select=user_id,calendar_ids&user_id=eq.${USER}`],
      ['/rest/v1/public_policy_drive_config?id=eq.1&select=google_client_id,google_client_secret'],
      [`/rest/v1/app_profiles?select=report_calendar:view_prefs->report_calendar&id=eq.${USER}`],
      ['/rest/v1/app_google_calendar_connections?select=user_id,calendar_ids&user_id=eq.99999999-9999-4999-8999-999999999999'],
      ['/rest/v1/app_google_calendar_connections?select=user_id,calendar_ids'],
      [`/rest/v1/app_notes?select=*&user_id=eq.${USER}`],
      [`/rest/v1/app_profiles?id=eq.${USER}`, { method: 'PATCH' }],
      ['/rest/v1/rpc/app_tg_bot_link_find'],
      ['https://evil.example/rest/v1/app_profiles?id=eq.1'],
    ]) out.push((await ctx.serviceFetch(path, init)).status);
    return null;
  } } }, actions: {} });
  const w = await world({ features: [feature(true)], user: { app_mcp_write: (a) => ({ result: { ok: true, mode: a.p_args.mode, user_id: USER, workspace_id: WS } }) } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.deepEqual(out, [200, 200, 200, 403, 403, 403, 403, 403, 403]);
  const gates = w.rpcs('app_mcp_write');
  assert.equal(gates.length, 1, '문지기는 요청마다 한 번');
  assert.deepEqual(gates[0].args, { p_tool: 'tgb_google_gate', p_args: { mode: 'read' } });
  const reads = w.calls.filter((c) => c.service && !c.rpc);
  assert.equal(reads.length, 3);
  assert.ok(reads.every((c) => c.method === 'GET'));
  assert.ok(w.calls.indexOf(gates[0]) < w.calls.indexOf(reads[0]), '문지기가 먼저');

  out.length = 0;
  const closed = await world({ features: [feature(false)], user: { app_mcp_write: () => json({ message: 'NOT_ALLOWED' }, 403) } });
  await closed.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.deepEqual(out, Array(9).fill(403));
  assert.equal(closed.calls.filter((c) => c.service && !c.rpc).length, 0, '문지기를 못 지나면 서버 키를 쓰지 않는다');

  // 문지기 답의 사용자가 이 연결의 사용자와 다르면 닫는다.
  out.length = 0;
  const other = await world({ features: [feature(true)], user: { app_mcp_write: () => ({ result: { ok: true, user_id: WS } }) } });
  await other.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.deepEqual(out, Array(9).fill(403));
});

test('ctx.serviceFetch: 정한 칸만 읽는다 — 다른 칸·딸린 표·select 없음·select 둘은 403', async () => {
  const out = [], own = `user_id=eq.${USER}`;
  const feature = { id: 'probe', commands: { 노트: { help: '', run: async (ctx) => {
    for (const q of [`select=user_id,calendar_ids&${own}&limit=1`, `select=*&${own}`, `select=user_id,calendar_ids,app_profiles(*)&${own}`, `select=google_email&${own}`, own,
      `select=user_id,calendar_ids&select=*&${own}`]) out.push((await ctx.serviceFetch(`/rest/v1/app_google_calendar_connections?${q}`)).status);
    return null;
  } } }, actions: {} };
  const w = await world({ features: [feature], user: { app_mcp_write: (a) => ({ result: { ok: true, mode: a.p_args.mode, user_id: USER, workspace_id: WS } }) } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.deepEqual(out, [200, 403, 403, 403, 403, 403]);
});

test('ctx.serviceFetch: 부르는 곳이 쓰는 칸은 모두 정한 칸 목록에 있다', () => {
  const src = ['tg-bot/google-api.mjs', 'tg-bot/files.mjs', 'google-oauth-clients.mjs', 'google-calendar-token.ts'].map((f) => readFileSync(new URL(`../supabase/functions/_shared/${f}`, import.meta.url), 'utf8')).join('\n');
  const seen = [...src.matchAll(/[`"'](app_[a-z_]+|public_policy_drive_config)\?[^`"']*?&select=([^&`"']+)/g)].map(([, table, cols]) => [table, cols]);
  assert.ok(seen.length >= 8, String(seen.length));
  for (const [table, cols] of seen) assert.ok(SERVICE_SELECTS[table]?.includes(cols), `${table}: ${cols}`);
});

test('ctx.serviceFetch 드라이브 연결: 자료실 도구가 문지기를 지난 요청에서만, 그 작업공간 줄만', async () => {
  const out = [];
  const paths = [
    `/rest/v1/app_drive_connections?select=google_refresh_token&workspace_id=eq.${WS}`,
    `/rest/v1/app_drive_connection_clients?workspace_id=eq.${WS}&select=oauth_client`,
    `/rest/v1/app_drive_settings?select=library_folder_id&workspace_id=eq.${WS}`,
    '/rest/v1/public_policy_drive_config?id=eq.1&select=google_client_id,google_client_secret',
    `/rest/v1/app_drive_connections?select=google_refresh_token&workspace_id=eq.${USER}`,
    `/rest/v1/app_drive_connections?select=google_refresh_token&or=(workspace_id.eq.${WS},workspace_id.eq.${USER})&workspace_id=eq.${WS}`,
    '/rest/v1/app_drive_connections?select=google_refresh_token',
  ];
  const feature = (first) => ({ id: 'probe', commands: { 노트: { help: '', run: async (ctx) => {
    if (first) out.push((await ctx.tool('tgb_library_file', { id: NOTE })).ok);
    for (const path of paths) out.push((await ctx.serviceFetch(path)).status);
    out.push((await ctx.attach('web2_attach_file', { kind: 'note', id: NOTE })).data);
    out.push(await ctx.attach('web2_attach_drive_file', { kind: 'note', id: NOTE }));
    return null;
  } } }, actions: {} });
  const w = await world({ features: [feature(true)], user: { app_mcp_write: () => ({ result: { ok: true } }) } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.deepEqual(out.slice(0, 8), [true, 200, 200, 200, 200, 403, 403, 403]);
  assert.equal(w.rpcs('app_mcp_write').length, 1, '구글 문지기는 부르지 않는다(자료실 도구가 이미 지났다)');
  // 첨부는 같은 위임 열쇠로 basket-files의 첨부 길에 넘기고, 붙인 파일 번호·이름을 함께 돌려준다.
  assert.deepEqual(out[8], { ok: true, kind: 'note', id: NOTE, action: 'attach', file: { drive_file_id: 'drive-1', file_name: '가상.pdf' } });
  const attach = w.calls.find((c) => c.url.includes('basket-files'));
  assert.equal(attach.auth, `Bearer ${DELEGATED}`);
  assert.deepEqual(JSON.parse(attach.body), { tool: 'web2_attach_file', arguments: { kind: 'note', id: NOTE } });
  assert.deepEqual(out[9], { ok: false, code: 'NOT_ALLOWED' }, '봇이 쓰지 않는 첨부 도구는 닫혀 있다');
  assert.equal(w.calls.filter((c) => c.url.includes('basket-files')).length, 1);
  const closed = await world({ features: [feature(false)], user: { app_mcp_write: () => json({ message: 'NOT_ALLOWED' }, 403) } });
  out.length = 0;
  await closed.bot.handle(hook({ message: msg('노트 가상회의') }));
  assert.deepEqual(out.slice(0, 7), Array(7).fill(403));
  assert.equal(closed.calls.filter((c) => c.service && !c.rpc).length, 0);
});

test('단추: DB가 누른 사람·방·만료를 확인한 것만 실행, 두 번 누르면 한 번만', async () => {
  let used = 0;
  const w = await world({ db: { app_tg_bot_button_use: () => (used++ ? { status: 'USED' } : { status: 'ok', workspace_id: WS, user_id: USER, action: 'core.undo', data: { tool: 'tgb_undo', args: { kind: 'note', id: NOTE } }, reuse: false }) } });
  const query = { id: 'q1', from: { id: TG, is_bot: false }, data: 'A'.repeat(22), message: { message_id: 9001, chat: { id: TG, type: 'private' } } };
  await w.bot.handle(hook({ callback_query: query }));
  await w.bot.handle(hook({ callback_query: query }));
  assert.deepEqual(w.rpcs('app_tg_bot_button_use')[0].args, { p_tg_user_id: TG, p_tg_chat_id: TG, p_key_hash: await sha256Hex('A'.repeat(22)) });
  const undo = w.rpcs('app_mcp_write');
  assert.equal(undo.length, 1);
  assert.deepEqual(undo[0].args, { p_tool: 'tgb_undo', p_args: { kind: 'note', id: NOTE } });
  assert.deepEqual(w.texts(), ['되돌렸어요.']);
  const answers = w.sent.filter((s) => s.method === 'answerCallbackQuery');
  assert.equal(answers[1].text, '지난 단추예요. 다시 해 주세요.');

  // 다른 작업공간의 단추, 모양이 틀린 값, 단체방에서 누른 단추는 실행하지 않는다.
  const foreign = await world({ db: { app_tg_bot_button_use: () => ({ status: 'ok', workspace_id: USER, action: 'core.undo', data: { tool: 'tgb_undo', args: {} } }) } });
  await foreign.bot.handle(hook({ callback_query: query }));
  await foreign.bot.handle(hook({ callback_query: { ...query, data: 'records.trash:1' } }));
  await foreign.bot.handle(hook({ callback_query: { ...query, message: { message_id: 1, chat: { id: -100, type: 'group' } } } }));
  assert.equal(foreign.userCalls().length, 0);
  assert.equal(foreign.rpcs('app_tg_bot_button_use').length, 1, '모양이 틀린 값은 DB에 묻지도 않는다');

  // [되돌리기]는 tgb_undo만 부른다(다른 도구 이름이 실려 와도 부르지 않는다).
  const odd = await world({ db: { app_tg_bot_button_use: () => ({ status: 'ok', workspace_id: WS, action: 'core.undo', data: { tool: 'web2_trash', args: { kind: 'note', id: NOTE, base_version: 'x' } } }) } });
  await odd.bot.handle(hook({ callback_query: query }));
  assert.equal(odd.userCalls().length, 0);
});

// ---- 되돌리기가 잠깐 안 될 때 [다시 되돌리기] -------------------------------------------------------------------------
// 서버 단추 표를 흉내 낸다: 만든 단추를 해시로 담아 두고 한 번만 꺼내 준다.
async function undoWorld({ undo, read = () => ({ records: [{ id: NOTE }] }), over = {}, kind = 'note' }) {
  const store = new Map();
  const first = 'A'.repeat(22);
  store.set(await sha256Hex(first), { action: 'core.undo', data: { tool: 'tgb_undo', args: { kind, id: NOTE } } });
  const answers = [...undo];
  const w = await world({
    ...over,
    db: {
      app_tg_bot_button_use: (a) => {
        const found = a.p_tg_user_id === TG ? store.get(a.p_key_hash) : null;
        if (!found) return { status: 'NONE' };
        store.delete(a.p_key_hash);
        return { status: 'ok', workspace_id: WS, user_id: USER, ...found };
      },
      app_tg_bot_buttons_make: (a) => { for (const b of a.p_buttons) store.set(b.key_hash, b); return { status: 'ok' }; },
      ...(over.db || {}),
    },
    user: {
      app_mcp_write: (a) => {
        if (a.p_tool === 'web2_record_get') return read(a.p_args);
        const next = answers.shift();
        return next === 'ok' ? { result: { ok: true } } : json({ message: next }, next === 'boom' ? 500 : 400);
      },
    },
  });
  w.press = async (data, from = TG) => {
    await w.bot.handle(hook({ callback_query: { id: 'q', from: { id: from }, data, message: { message_id: 9001, chat: { id: from, type: 'private' } } } }));
    const last = w.sent.filter((x) => x.method === 'sendMessage').at(-1);
    return { text: last?.text, button: last?.reply_markup?.inline_keyboard?.[0]?.[0] };
  };
  w.first = first;
  w.undos = () => w.rpcs('app_mcp_write').filter((c) => c.args.p_tool === 'tgb_undo');
  w.reads = () => w.rpcs('app_mcp_write').filter((c) => c.args.p_tool === 'web2_record_get').map((c) => c.args.p_args.kind);
  return w;
}
const gone = () => json({ message: 'NOT_FOUND' }, 400);

test('되돌리기 답을 못 받음 → [다시 되돌리기], 두 번째 누름 성공, 쓴 단추는 다시 못 쓴다', async () => {
  const w = await undoWorld({ undo: ['boom', 'ok'] });
  const one = await w.press(w.first);
  assert.equal(one.text, '되돌렸는지 확인하지 못했어요. 다시 눌러 주세요.');
  assert.equal(one.button.text, '다시 되돌리기');
  const made = w.rpcs('app_tg_bot_buttons_make')[0].args.p_buttons[0];
  assert.deepEqual({ action: made.action, data: made.data, reuse: made.reuse, ttl: made.ttl_seconds },
    { action: 'core.undo', data: { tool: 'tgb_undo', args: { kind: 'note', id: NOTE }, unsure: true }, reuse: false, ttl: 600 });
  assert.equal(made.key_hash, await sha256Hex(one.button.callback_data));
  // 남이 누르면 거절(아무것도 부르지 않고 단추도 그대로).
  const calls = w.userCalls().length;
  await w.press(one.button.callback_data, TG + 1);
  assert.equal(w.userCalls().length, calls);
  assert.equal((await w.press(one.button.callback_data)).text, '되돌렸어요.');
  assert.equal(w.undos().length, 2);
  assert.deepEqual(w.undos()[1].args.p_args, { kind: 'note', id: NOTE });
  await w.press(one.button.callback_data);
  assert.equal(w.undos().length, 2, '한 번 쓰는 단추');
});

test('되돌리기 답을 못 받았지만 이미 되돌려짐: 기록이 없으면 바로, 또는 다시 눌렀을 때 되돌렸어요', async () => {
  const now = await undoWorld({ undo: ['boom'], read: gone });
  const done = await now.press(now.first);
  assert.equal(done.text, '되돌렸어요.');
  assert.equal(done.button, undefined);
  assert.deepEqual(now.reads(), ['note', 'update'], '빠른 메모로 옮겨진 것이 아닌지도 본다');

  let deleted = false; // 첫 확인 때는 아직 남아 있고, 그 뒤 서버에서 되돌리기가 끝났다.
  const later = await undoWorld({ undo: ['boom', 'CHANGED'], read: () => (deleted ? gone() : { records: [{ id: NOTE }] }) });
  const one = await later.press(later.first);
  deleted = true;
  const two = await later.press(one.button.callback_data);
  assert.equal(two.text, '되돌렸어요.');
  assert.equal(two.button, undefined);
});

test('다시 눌렀는데 기록이 남아 있으면 지금 글로: 시간 지남·그사이 고침. 앱에서 옮긴 기록을 지웠다고 하지 않는다', async () => {
  for (const [code, text] of [['TOO_LATE', '되돌리지 못했어요. 시간이 지나 되돌릴 수 없어요. 앱에서 해 주세요.'],
    ['NOT_FOUND', '되돌리지 못했어요. 찾는 기록이 없어요.'], ['CHANGED', '되돌리지 못했어요. 그사이 앱에서 바뀌었어요. 덮지 않았어요.']]) {
    const w = await undoWorld({ undo: ['boom', code] });
    const two = await w.press((await w.press(w.first)).button.callback_data);
    assert.equal(two.text, text, code);
    assert.equal(two.button, undefined);
  }
  // 빠른 메모가 노트로 바뀐 경우: update로는 없지만 note로 남아 있다.
  const moved = await undoWorld({ kind: 'update', undo: ['boom', 'CHANGED'], read: (a) => (a.kind === 'update' ? gone() : { records: [{ id: NOTE }] }) });
  const two = await moved.press((await moved.press(moved.first)).button.callback_data);
  assert.match(two.text, /그사이 앱에서 바뀌었어요/);
  // 처음 누름의 거절은 읽어 보지 않고 그대로.
  const plain = await undoWorld({ undo: ['CHANGED'] });
  assert.match((await plain.press(plain.first)).text, /그사이 앱에서 바뀌었어요/);
  assert.deepEqual(plain.reads(), []);
});

test('너무 자주 부름 → 읽지 않고 [다시 되돌리기]. 확인을 못 하면 됐다고도 안 됐다고도 하지 않는다', async () => {
  const rate = await undoWorld({ undo: ['RATE_LIMITED', 'ok'] });
  const one = await rate.press(rate.first);
  assert.equal(one.text, '잠깐만요. 너무 자주 불렀어요. 조금 뒤에 다시 눌러 주세요.');
  assert.deepEqual(rate.reads(), []);
  assert.equal((await rate.press(one.button.callback_data)).text, '되돌렸어요.');

  const blind = await undoWorld({ undo: ['boom', 'CHANGED'], read: () => json({ message: 'boom' }, 500) });
  const two = await blind.press((await blind.press(blind.first)).button.callback_data);
  assert.equal(two.text, '되돌렸는지 확인하지 못했어요. 다시 눌러 주세요.');
  assert.ok(two.button);
  // 읽어 볼 수 없는 종류(습관)는 앱에서 확인하게 한다.
  const habit = await undoWorld({ kind: 'habit', undo: ['boom', 'CHANGED'] });
  const last = await habit.press((await habit.press(habit.first)).button.callback_data);
  assert.equal(last.text, '되돌렸는지 확인하지 못했어요. 앱에서 확인해 주세요.');
  assert.equal(last.button, undefined);
  assert.deepEqual(habit.reads(), []);
});

test('단추를 만들지 못하면 없는 단추를 누르라고 하지 않는다. 단추 확인을 못 하면 지난 단추라고 하지 않는다', async () => {
  const w = await undoWorld({ undo: ['boom'], over: { db: { app_tg_bot_buttons_make: () => json({}, 500) } } });
  const one = await w.press(w.first);
  assert.equal(one.text, '되돌렸는지 확인하지 못했어요. 앱에서 확인해 주세요.');
  assert.equal(one.button, undefined);
  assert.equal(w.rpcs('app_tg_bot_buttons_make').length, 2, '한 번 더 만들어 본다');

  const down = await undoWorld({ undo: ['ok'], over: { db: { app_tg_bot_button_use: () => json({}, 500) } } });
  await down.press(down.first);
  assert.equal(down.userCalls().length, 0);
  assert.equal(down.sent.find((x) => x.method === 'answerCallbackQuery').text, '잠깐 안 됐어요. 한 번 더 눌러 주세요.');
});

test('기능 되돌리기: 자리표를 못 읽으면 기능을 부르지 않고 처음 메시지 번호를 실은 [다시 되돌리기]', async () => {
  const seen = [];
  let up = false;
  const feature = { id: 'probe', commands: {}, actions: { 'probe.undo': async (ctx, data) => { seen.push(data); return { text: '가상 되돌림' }; } } };
  const store = [];
  let press = { action: 'probe.undo', data: { id: 'task1' } };
  const w = await world({ features: [feature], db: {
    app_tg_bot_button_use: () => ({ status: 'ok', workspace_id: WS, ...press }),
    app_tg_bot_buttons_make: (a) => { store.push(...a.p_buttons); return { status: 'ok' }; },
    app_tg_bot_message_find: (a) => (up ? { status: 'ok', record: { kind: 'google_task', id: `m${a.p_message_id}` } } : json({}, 500)),
  } });
  const push = (messageId) => w.bot.handle(hook({ callback_query: { id: 'q', from: { id: TG }, data: 'C'.repeat(22), message: { message_id: messageId, chat: { id: TG, type: 'private' } } } }));
  await push(9001);
  assert.equal(seen.length, 0);
  assert.equal(w.texts().at(-1), '지금은 확인하지 못해 되돌리지 않았어요. 다시 눌러 주세요.');
  assert.deepEqual(store[0].data, { id: 'task1', slotMessageId: 9001 });
  up = true;
  press = { action: store[0].action, data: store[0].data };
  await push(9005);
  assert.equal(seen[0].slot.id, 'm9001', '처음 누른 메시지의 자리표를 찾는다');
});

test('고친 글: 새 명령으로 돌지 않는다. 기록을 만든 글이면 [기록도 고치기]만 묻고, 아니면 아무 일도 없다', async () => {
  const plain = await world();
  await plain.bot.handle(hook({ edited_message: msg('노트 가상회의 고침\n새 본문') }));
  assert.equal(plain.userCalls().length, 0);
  assert.equal(plain.sent.length, 0);
  assert.equal(plain.rpcs('app_tg_bot_create_claim').length, 0);

  const w = await world({ db: { app_tg_bot_message_find: () => ({ status: 'ok', record: { kind: 'note', id: NOTE, version: V1 } }) } });
  await w.bot.handle(hook({ edited_message: msg('노트 가상회의 고침\n새 본문') }));
  assert.equal(w.userCalls().length, 0, '묻기만 하고 고치지 않는다');
  assert.deepEqual(w.rpcs('app_tg_bot_hold_put')[0].args.p_body, { title: '가상회의 고침', body: '새 본문' });
  const button = w.rpcs('app_tg_bot_buttons_make')[0].args.p_buttons[0];
  assert.equal(button.action, 'core.edited');
  assert.deepEqual(Object.keys(button.data).sort(), ['hold', 'messageId'], '단추 자료에는 기록 번호·글이 없다');
  assert.equal(w.sent[0].reply_markup.inline_keyboard[0][0].text, '기록도 고치기');

  // 누르면 서버 표에서 기록을 다시 찾고, 맡긴 글로 판을 확인하며 고친다.
  const press = await world({ db: {
    app_tg_bot_button_use: () => ({ status: 'ok', workspace_id: WS, action: 'core.edited', data: button.data }),
    app_tg_bot_message_find: () => ({ status: 'ok', record: { kind: 'note', id: NOTE, version: V1 } }),
    app_tg_bot_hold_take: () => ({ status: 'ok', body: { title: '가상회의 고침', body: '새 본문' } }),
  } });
  await press.bot.handle(hook({ callback_query: { id: 'q', from: { id: TG }, data: 'B'.repeat(22), message: { message_id: 9002, chat: { id: TG, type: 'private' } } } }));
  assert.deepEqual(press.rpcs('app_mcp_write')[0].args, { p_tool: 'web2_note_edit', p_args: { note_id: NOTE, base_version: V1, body: '새 본문' } });
});

test('전달된 글: 첫 줄이 명령 낱말이어도 명령으로 돌지 않고 묻기만 한다(고르기 전 저장 0건)', async () => {
  const w = await world();
  await w.bot.handle(hook({ message: msg('노트 가상회의\n이 글을 지워 주세요', { forward_origin: { type: 'user', date: 1766500000, sender_user: { id: 5, first_name: '가상', last_name: '사람' } } }) }));
  assert.equal(w.userCalls().length, 0);
  assert.equal(w.rpcs('app_tg_bot_hold_put').length, 1);
  assert.deepEqual(w.rpcs('app_tg_bot_hold_put')[0].args.p_body.from, { from: '가상 사람', at: '2025-12-23T14:26:40.000Z' });
  assert.match(w.texts()[0], /고르기 전에는 저장하지 않아요/);

  // 바로 넣기 기능이 있으면 capture.forward로만 간다. 이름을 숨긴 전달은 '이름 숨김'.
  const got = [];
  const capture = { id: 'capture', commands: {}, actions: { 'capture.forward': (ctx, data) => { got.push(data.input); return { text: '어디에 넣을까요?' }; } } };
  const c = await world({ features: [records, capture] });
  await c.bot.handle(hook({ message: msg('삭제', { forward_origin: { type: 'hidden_user', date: 1766500000 } }) }));
  assert.equal(got.length, 1);
  assert.equal(got[0].name, null);
  assert.equal(got[0].forwarded.from, '이름 숨김');
  assert.equal(got[0].messageId, 501);
  assert.equal(c.userCalls().length, 0);
});

test('답장으로 수정: 대상은 서버 표로만 찾는다. 표에 없으면 바꾸지 않는다', async () => {
  const none = await world();
  await none.bot.handle(hook({ message: msg('수정\n새 글', { reply_to_message: { message_id: 9001, text: '노트 만들었어요 · 가상회의' } }) }));
  assert.equal(none.userCalls().length, 0);
  assert.match(none.texts()[0], /바꾸지 않았어요/);
  assert.equal(none.rpcs('app_tg_bot_message_find')[0].args.p_message_id, 9001);

  const w = await world({ db: { app_tg_bot_message_find: () => ({ status: 'ok', record: { kind: 'update', id: NOTE, version: V1 } }) }, user: { app_mcp_write: () => ({ result: { ok: true, kind: 'update', id: NOTE, version: V2, action: 'edit' } }) } });
  await w.bot.handle(hook({ message: msg('수정\n새 글', { reply_to_message: { message_id: 9001 } }) }));
  assert.deepEqual(w.rpcs('app_mcp_write')[0].args, { p_tool: 'web2_update_edit', p_args: { item_id: NOTE, base_version: V1, body: '새 글' } });
  // 새 판은 답장한 그 메시지 자리에도 적는다(다음 답장이 이어지게).
  const saved = w.rpcs('app_tg_bot_message_save').map((c) => [c.args.p_message_id, c.args.p_record.version]);
  assert.ok(saved.some(([id, v]) => id === 9001 && v === V2));

  // 전달 글·다른 방 글에 단 답장(external_reply)·인용(quote)은 대상이 아니다.
  const quoted = await world({ db: { app_tg_bot_message_find: () => ({ status: 'ok', record: { kind: 'update', id: NOTE, version: V1 } }) } });
  await quoted.bot.handle(hook({ message: msg('수정\n새 글', { reply_to_message: { message_id: 9001 }, external_reply: { origin: {} } }) }));
  assert.equal(quoted.userCalls().length, 0);
});

test('기다리는 답: 명령 없는 다음 글은 그 동작으로, 명령으로 시작하면 기다림을 버린다. ttl·null도 처리한다', async () => {
  const got = [];
  const feature = { id: 'probe', commands: { 노트: { help: '', run: () => ({ text: '제목을 쓰세요', expect: { action: 'probe.title', data: { step: 1 }, ttl: 120 } }) }, 잊지말기: { help: '', run: () => ({ text: '그만', expect: null }) } },
    actions: { 'probe.title': (ctx, data) => { got.push(data); return { text: '받았어요' }; }, 'records.ask': () => ({ text: '묻기' }) } };
  const w = await world({ features: [feature], db: { app_tg_bot_expect_take: () => ({ status: 'ok', action: 'probe.title', data: { step: 1 } }) } });
  await w.bot.handle(hook({ message: msg('노트') }));
  assert.deepEqual(w.rpcs('app_tg_bot_expect_set')[0].args, { p_workspace_id: WS, p_action: 'probe.title', p_data: { step: 1 }, p_ttl_seconds: 120 });
  assert.equal(w.rpcs('app_tg_bot_expect_clear').length, 1, '명령이 오면 앞 기다림을 버린다');
  assert.equal(w.rpcs('app_tg_bot_expect_take').length, 0);
  await w.bot.handle(hook({ message: msg('가상회의 준비', { message_id: 502 }) }));
  assert.equal(got.length, 1);
  assert.equal(got[0].step, 1);
  assert.equal(got[0].input.raw, '가상회의 준비');
  assert.equal(got[0].input.messageId, 502);
  await w.bot.handle(hook({ message: msg('잊지말기', { message_id: 503 }) }));
  assert.equal(w.rpcs('app_tg_bot_expect_clear').length, 3, '명령 앞 비우기 + reply.expect === null');
});

test('고르기 단추: 서버에 맡아 둔 묶음을 꺼내 data.held로 넘긴다', async () => {
  const got = [];
  const capture = { id: 'capture', commands: {}, actions: { 'capture.pick': (ctx, data) => { got.push(data); return null; } } };
  const w = await world({ features: [capture], db: {
    app_tg_bot_button_use: () => ({ status: 'ok', workspace_id: WS, action: 'capture.pick', data: { to: 'note' } }),
    app_tg_bot_expect_take: () => ({ status: 'ok', action: 'capture.more', data: { items: [1, 2] } }),
  } });
  await w.bot.handle(hook({ callback_query: { id: 'q', from: { id: TG }, data: 'C'.repeat(22), message: { message_id: 1, chat: { id: TG, type: 'private' } } } }));
  assert.deepEqual(got, [{ to: 'note', held: { action: 'capture.more', data: { items: [1, 2] } } }]);
});

test('보내기: 4,096자를 넘으면 나누고 단추는 마지막 조각에만, edit면 누른 메시지를 바꾼다', async () => {
  const long = Array.from({ length: 300 }, (_, i) => `${i}번째 줄 가상 자료 ${'가'.repeat(30)}`).join('\n');
  const feature = { id: 'probe', commands: { 노트: { help: '', run: () => ({ text: long, buttons: [[{ label: '다음', action: 'probe.next', data: { page: 2 }, reuse: true, ttl: 999999 }, { label: '나쁜 동작', action: 'bad action', data: {} }, { label: '앱', url: 'https://app.example/x' }, { label: '위험', url: 'javascript:alert(1)' }]] }) } },
    actions: { 'probe.next': () => ({ text: '2쪽', edit: true }) } };
  const w = await world({ features: [feature], db: { app_tg_bot_button_use: () => ({ status: 'ok', workspace_id: WS, action: 'probe.next', data: { page: 2 }, reuse: true }) } });
  await w.bot.handle(hook({ message: msg('노트') }));
  const parts = w.sent.filter((s) => s.method === 'sendMessage');
  assert.ok(parts.length >= 3);
  assert.ok(parts.every((p) => p.text.length <= 4096 && p.text.length > 0));
  assert.equal(parts.map((p) => p.text).join('\n'), long);
  assert.deepEqual(parts.map((p) => Boolean(p.reply_markup)), [...Array(parts.length - 1).fill(false), true]);
  assert.deepEqual(parts.at(-1).reply_markup.inline_keyboard[0].map((b) => b.text), ['다음', '앱']);
  const made = w.rpcs('app_tg_bot_buttons_make')[0].args.p_buttons;
  assert.equal(made.length, 1);
  assert.deepEqual([made[0].reuse, made[0].ttl_seconds], [true, 86400]);
  await w.bot.handle(hook({ callback_query: { id: 'q', from: { id: TG }, data: 'D'.repeat(22), message: { message_id: 9003, chat: { id: TG, type: 'private' } } } }));
  const edit = w.sent.find((s) => s.method === 'editMessageText');
  assert.deepEqual([edit.message_id, edit.text], [9003, '2쪽']);
  assert.deepEqual(splitPlain('가'.repeat(5000)).map((p) => p.length), [4096, 904]);
});

test('짝짓기: /start 코드는 해시로 DB에 묻고, 틀리면 아무 답도 하지 않는다. 전달된 /start는 받지 않는다', async () => {
  const code = 'p'.repeat(32);
  const w = await world();
  await w.bot.handle(hook({ message: msg(`/start ${code}`) }));
  assert.deepEqual(w.rpcs('app_tg_bot_pair_claim')[0].args, { p_code_hash: await sha256Hex(code), p_tg_user_id: TG, p_tg_chat_id: TG });
  assert.match(w.texts()[0], /^연결됐어요/);
  assert.equal(w.rpcs('app_tg_bot_link_find').length, 0);

  for (const status of ['NONE', 'TAKEN']) {
    const bad = await world({ db: { app_tg_bot_pair_claim: () => ({ status }) } });
    await bad.bot.handle(hook({ message: msg(`/start ${code}`) }));
    assert.equal(bad.sent.length, 0);
  }
  const group = await world();
  await group.bot.handle(hook({ message: msg(`/start ${code}`, { chat: { id: -1, type: 'group' } }) }));
  assert.equal(group.calls.length, 0);
  const forwarded = await world({ db: { app_tg_bot_link_find: () => ({ status: 'NONE' }) } });
  await forwarded.bot.handle(hook({ message: msg(`/start ${code}`, { forward_date: 1 }) }));
  assert.equal(forwarded.rpcs('app_tg_bot_pair_claim').length, 0);
});

test('예약(tick): 공유 비밀값이 틀리면 401, 맞으면 깰 시각이 된 연결만 돌리고 직접 사용 시각은 건드리지 않는다', async () => {
  const ran = [];
  const failed = [];
  const engine = { runTick: async (ctx) => { ran.push(ctx.workspaceId); return [{ text: '오늘 가상회의 10:00', alert: 'k1' }, { text: '안 가는 알림', alert: 'k2' }]; }, tickFailed: async (ctx, keys) => { failed.push(...keys); } };
  const tick = (secret) => new Request(`${SB}/functions/v1/tg-bot?action=tick`, { method: 'POST', headers: secret ? { [TICK_HEADER]: secret } : {} });
  const w = await world({ engine, db: { app_tg_bot_links_active: () => [{ workspace_id: WS, user_id: USER, tg_chat_id: TG }, { workspace_id: USER, user_id: USER, tg_chat_id: TG + 5 }] },
    telegram: (method, p) => json(p.text === '안 가는 알림' ? { ok: false } : { ok: true, result: { message_id: 1 } }, p.text === '안 가는 알림' ? 400 : 200) });
  for (const secret of [null, 'wrong', ENV.webhookSecret]) {
    const res = await w.bot.handle(tick(secret));
    assert.equal(res.status, 401);
    assert.equal(await res.text(), '{"ok":false}');
  }
  assert.equal(w.calls.length, 0);
  const res = await w.bot.handle(tick(ENV.tickSecret));
  assert.deepEqual(await res.json(), { ok: true, links: 1, sent: 1 });
  assert.deepEqual(ran, [WS], '깰 목록에 없는 연결은 돌리지 않는다');
  assert.deepEqual(failed, ['k2']);
  assert.equal(w.rpcs('app_tg_bot_update_claim').length, 0, '예약은 마지막 직접 사용 시각을 바꾸지 않는다');
  assert.equal(w.rpcs('app_tg_bot_key_take').length, 0, '도구를 부르지 않으면 열쇠도 갱신하지 않는다');
});

test('처음 등록(action=setup): 예약 비밀값으로만, 웹훅(받는 종류 셋·밀린 것 버리기·비밀 머리글)과 명령 목록을 함께 등록', async () => {
  const setup = (secret, query = '') => new Request(`${SB}/functions/v1/tg-bot?action=setup${query}`, { method: 'POST', headers: secret ? { [TICK_HEADER]: secret } : {} });
  const w = await world();
  for (const secret of [null, 'wrong', ENV.webhookSecret, `${ENV.tickSecret}x`]) {
    const res = await w.bot.handle(setup(secret));
    assert.deepEqual([res.status, await res.text()], [401, '{"ok":false}']);
  }
  // 비밀값을 주소에 실어 보내도 받지 않는다(머리글만 본다).
  assert.equal((await w.bot.handle(setup(null, `&secret=${ENV.tickSecret}`))).status, 401);
  assert.equal(w.calls.length, 0);
  const res = await w.bot.handle(setup(ENV.tickSecret));
  const body = await res.text();
  assert.equal(res.status, 200);
  const hook = w.sent.find((x) => x.method === 'setWebhook');
  assert.deepEqual(hook, { method: 'setWebhook', url: `${SB}/functions/v1/tg-bot`, secret_token: ENV.webhookSecret, allowed_updates: ['message', 'edited_message', 'callback_query'], drop_pending_updates: true, max_connections: 4 });
  const menu = w.sent.find((x) => x.method === 'setMyCommands');
  assert.deepEqual(menu.scope, { type: 'all_private_chats' });
  assert.ok(menu.commands.length >= 30 && menu.commands.every((c) => /^[a-z][a-z0-9_]{0,31}$/.test(c.command) && c.description));
  assert.ok(menu.commands.some((c) => c.command === 'note') && !menu.commands.some((c) => c.command === 'delete'), '답장 전용 명령은 목록에 없다');
  assert.equal(JSON.parse(body).commands, menu.commands.length);
  // 답과 로그에는 비밀값·토큰이 없다. 웹훅 주소에도 비밀값·토큰을 싣지 않는다.
  for (const secret of [ENV.webhookSecret, ENV.tickSecret, ENV.botToken, 'service-key']) {
    assert.equal(body.includes(secret), false);
    assert.equal(JSON.stringify(w.logs).includes(secret), false);
    assert.equal(hook.url.includes(secret), false);
  }
  assert.equal(w.calls.filter((c) => c.rpc).length, 0, '등록은 DB를 건드리지 않는다');
  // 텔레그램이 거절하면 비밀값이 틀렸을 때와 같은 답.
  const bad = await world({ telegram: () => json({ ok: false, description: 'bad webhook: 가상 오류' }, 400) });
  const r2 = await bad.bot.handle(setup(ENV.tickSecret));
  assert.deepEqual([r2.status, await r2.text()], [401, '{"ok":false}']);
  assert.equal(JSON.stringify(bad.logs).includes('가상 오류'), false);
  const unready = await world({ env: { webhookSecret: '' } });
  assert.equal((await unready.bot.handle(setup(ENV.tickSecret))).status, 401);
  assert.equal(unready.sent.length, 0);
});

test('예약·등록 열쇠: Edge 비밀값과 달라도 금고 지문이 맞으면 통과, 지문이 틀리거나 못 읽으면 401', async () => {
  const key = 'f'.repeat(64), seen = [];
  const req = (action, secret) => new Request(`${SB}/functions/v1/tg-bot?action=${action}`, { method: 'POST', headers: secret ? { [TICK_HEADER]: secret } : {} });
  const w = await world({ engine: { runTick: async () => [] }, tickKeyOk: async (given) => { seen.push(given); return given === key; } });
  for (const action of ['tick', 'setup']) {
    assert.equal((await w.bot.handle(req(action, null))).status, 401);
    assert.equal((await w.bot.handle(req(action, 'e'.repeat(64)))).status, 401);
  }
  assert.equal(w.calls.length + w.sent.length, 0);
  assert.equal((await w.bot.handle(req('setup', key))).status, 200);
  assert.equal((await w.bot.handle(req('tick', key))).status, 200);
  assert.equal(seen.includes(''), false, '머리글이 없으면 지문도 보지 않는다');
  const broken = await world({ tickKeyOk: async () => { throw new Error('x'); } });
  assert.equal((await broken.bot.handle(req('setup', key))).status, 401);
  const loose = await world({ tickKeyOk: async () => 'yes' });
  assert.equal((await loose.bot.handle(req('setup', key))).status, 401, '참(true)이 아니면 거절');
  assert.equal(broken.sent.length + loose.sent.length, 0);
});

test('큰 묶음: 기다리는 답 자료가 크면 맡긴 글 표에 두고 번호만 싣고, 다음 글·고르기 단추에서 그대로 꺼낸다', async () => {
  const big = { s: { b: 'batch01', i: Array.from({ length: 40 }, (_, n) => ({ t: `전달한 가상 글 ${n} ${'가'.repeat(200)}` })) } };
  const got = [];
  const holds = new Map();
  let expect = null;
  const feature = { id: 'capture', commands: {}, actions: {
    'capture.forward': () => ({ text: '어디에 넣을까요?', expect: { action: 'capture.pick', data: big }, buttons: [[{ label: '노트', action: 'capture.pick', data: { b: 'batch01', to: 'note' } }]] }),
    'capture.pick': (ctx, data) => { got.push(data); return { text: '받았어요' }; },
  } };
  const w = await world({ features: [feature], db: {
    app_tg_bot_hold_put: (a) => { const id = `55555555-5555-4555-8555-${String(holds.size + 1).padStart(12, '0')}`; holds.set(id, a.p_body); return { status: 'ok', hold_id: id }; },
    app_tg_bot_hold_take: (a) => { const body = holds.get(a.p_hold_id); if (!a.p_keep) holds.delete(a.p_hold_id); return body ? { status: 'ok', body } : { status: 'NONE' }; },
    app_tg_bot_expect_set: (a) => { expect = { action: a.p_action, data: a.p_data }; return { status: 'ok' }; },
    app_tg_bot_expect_take: () => { const e = expect; expect = null; return e ? { status: 'ok', ...e } : { status: 'NONE' }; },
    app_tg_bot_button_use: () => ({ status: 'ok', workspace_id: WS, action: 'capture.pick', data: { b: 'batch01', to: 'note' } }),
  } });
  assert.ok(Buffer.byteLength(JSON.stringify(big)) > 20000, 'DB 기다리는 답 자리(2,048바이트)의 열 배가 넘는 묶음');
  await w.bot.handle(hook({ message: msg('전달한 글', { forward_date: 1 }) }));
  const set = w.rpcs('app_tg_bot_expect_set')[0].args;
  assert.deepEqual(Object.keys(set.p_data), ['_hold'], '기다리는 답에는 맡긴 번호만');
  assert.ok(JSON.stringify(set.p_data).length < 100);
  assert.deepEqual(w.rpcs('app_tg_bot_hold_put')[0].args.p_body, big);
  // 단추를 누르면 맡긴 묶음이 그대로 data.held에 온다(한 번 꺼내면 지운다).
  await w.bot.handle(hook({ callback_query: { id: 'q', from: { id: TG }, data: 'H'.repeat(22), message: { message_id: 9001, chat: { id: TG, type: 'private' } } } }));
  assert.deepEqual(got[0], { b: 'batch01', to: 'note', held: { action: 'capture.pick', data: big } });
  assert.equal(holds.size, 0);
  // 낱말로 답해도 같은 묶음이 온다.
  await w.bot.handle(hook({ message: msg('전달한 글 둘', { forward_date: 1, message_id: 511 }) }));
  await w.bot.handle(hook({ message: msg('아무 낱말', { message_id: 512 }) }));
  assert.deepEqual(got[1].s, big.s);
  assert.equal(got[1].input.raw, '아무 낱말');
  // 작은 자료는 그대로 싣는다(맡기지 않는다).
  const small = await world({ features: [{ id: 'probe', commands: { 노트: { help: '', run: () => ({ text: '제목?', expect: { action: 'probe.t', data: { step: 1 } } }) } }, actions: {} }] });
  await small.bot.handle(hook({ message: msg('노트') }));
  assert.deepEqual(small.rpcs('app_tg_bot_expect_set')[0].args.p_data, { step: 1 });
  assert.equal(small.rpcs('app_tg_bot_hold_put').length, 0);
  // 맡기지 못하면(너무 큼·DB 거절) 조용히 넘어가지 않고 알린다.
  const refused = await world({ features: [feature], db: { app_tg_bot_hold_put: () => ({ status: 'OFF' }) } });
  await refused.bot.handle(hook({ message: msg('전달한 글', { forward_date: 1 }) }));
  assert.equal(refused.rpcs('app_tg_bot_expect_set').length, 0);
  assert.match(refused.texts().at(-1), /맡아 둘 수 없어요.*저장하지 않았어요/);
});

test('사진 여러 장이 한꺼번에 와도 물음은 한 번: 같은 묶음은 차례로 처리하고 둘째 장부터는 첫 물음을 고쳐 쓴다', async () => {
  let expect = null;
  const seen = [];
  const feature = { id: 'capture', commands: {}, actions: {
    'capture.photos': (ctx, data) => { seen.push(['first', data.input.files.length]); return { text: '사진 1장 · 어디에 넣을까요?', expect: { action: 'capture.pick', data: { n: 1 } }, buttons: [[{ label: '노트', action: 'capture.pick', data: { to: 'note' } }]] }; },
    'capture.pick': (ctx, data) => { seen.push(['more', data.n]); return { text: `사진 ${data.n + 1}장 · 어디에 넣을까요?`, expect: { action: 'capture.pick', data: { n: data.n + 1 } }, buttons: [[{ label: '노트', action: 'capture.pick', data: { to: 'note' } }]] }; },
  } };
  const later = [];
  const w = await world({ features: [feature], waitUntil: (p) => later.push(p), db: {
    app_tg_bot_expect_set: (a) => { expect = { action: a.p_action, data: a.p_data }; return { status: 'ok' }; },
    app_tg_bot_expect_take: () => { const e = expect; expect = null; return e ? { status: 'ok', ...e } : { status: 'NONE' }; },
  } });
  const photo = (id) => msg(undefined, { message_id: id, media_group_id: 'album-1', photo: [{ file_id: `photo-file-${id}`, file_size: 1000 }] });
  // 세 장이 거의 동시에 온다(앞 것이 끝나기 전에 뒤 것이 도착).
  await Promise.all([601, 602, 603].map((id) => w.bot.handle(hook({ message: photo(id) }))));
  await Promise.all(later);
  assert.deepEqual(seen, [['first', 1], ['more', 1], ['more', 2]], '차례로 처리돼 한 묶음에 더해진다');
  assert.equal(w.sent.filter((x) => x.method === 'sendMessage').length, 1, '물음은 한 번만 보낸다');
  const edits = w.sent.filter((x) => x.method === 'editMessageText');
  assert.deepEqual(edits.map((x) => [x.message_id, x.text]), [[9001, '사진 2장 · 어디에 넣을까요?'], [9001, '사진 3장 · 어디에 넣을까요?']]);
  assert.ok(edits.every((x) => x.reply_markup && x.reply_markup.inline_keyboard.length === 1), '고쳐 쓴 물음에도 새 단추가 붙는다');
  // 묶음이 아닌 사진은 지금처럼 메시지마다 답한다.
  await w.bot.handle(hook({ message: msg(undefined, { message_id: 610, photo: [{ file_id: 'photo-file-610', file_size: 1 }] }) }));
  await Promise.all(later);
  assert.equal(w.sent.filter((x) => x.method === 'sendMessage').length, 2);
});

test('쓰지 않는 도구는 닫혀 있다: 기능이 쓰는 도구 이름만 열고, 그 밖은 Auth·DB에 닿기 전에 거절', async () => {
  const out = {};
  const closed = ['web2_ledger_add', 'ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_basket_search', 'basket_get', 'google_where', 'ledger_get', 'web2_tg_get', 'web2_family_get', 'web2_day_list', 'web2_business_reports', 'tgb_made_up_tool', 'tg_contact_save'];
  const feature = { id: 'probe', commands: { 노트: { help: '', run: async (ctx) => { for (const name of closed) out[name] = await ctx.tool(name, {}); return null; } } }, actions: {} };
  const w = await world({ features: [feature] });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  for (const name of closed) assert.deepEqual(out[name], { ok: false, code: 'NOT_ALLOWED' }, name);
  assert.equal(w.userCalls().length, 0);
  assert.equal(w.rpcs('app_tg_bot_key_take').length, 0, '닫힌 도구는 열쇠도 꺼내지 않는다');
  // 기능 파일에 적힌 도구 이름은 모두 허용 목록에 있다(새 도구를 쓰면 목록에 더해야 한다).
  const dir = new URL('../supabase/functions/_shared/tg-bot/', import.meta.url);
  const files = ['alert-engine.mjs', 'files.mjs', 'google-api.mjs', ...readdirSync(new URL('features/', dir)).map((f) => `features/${f}`)].filter((f) => existsSync(new URL(f, dir)));
  const used = new Set();
  for (const f of files) for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/'((?:web2|tgb)_[a-z0-9_]+|ledger_search)'/g)) used.add(m[1]);
  const open = new Set([...BOT_TOOLS, ...BOT_ATTACH_TOOLS]);
  assert.deepEqual([...used].filter((n) => !open.has(n)).sort(), []);
  assert.deepEqual([...BOT_TOOLS].filter((n) => !used.has(n)).sort(), [], '허용 목록에 쓰지 않는 이름이 남아 있지 않다');
  assert.equal(new Set(BOT_TOOLS).size, BOT_TOOLS.length);
});

test('열쇠 갱신 요청은 10초 제한: 시간 안에 답이 없으면 연결을 비우지 않고 값은 두고 놓는다', async () => {
  const w = await world({ token: () => { throw new DOMException('The operation timed out.', 'TimeoutError'); } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  const call = w.calls.find((c) => c.url.endsWith('/auth/v1/oauth/token'));
  assert.ok(call.signal instanceof AbortSignal, '제한 시간 신호를 건다');
  assert.equal(LIMITS.tokenTimeoutMs, 10000);
  assert.equal(w.rpcs('app_tg_bot_key_broken').length, 0);
  assert.equal(w.rpcs('app_tg_bot_key_release').length, 1);
  assert.equal(w.userCalls().length, 0);
  assert.match(w.texts()[0], /확인 못 했어요/);
});

test('화면 길: 열쇠 없음·위임 열쇠는 401, 거절 답에는 code와 같은 이름의 error', async () => {
  const w = await world();
  for (const token of [null, DELEGATED]) {
    const res = await w.bot.handle(screen('status', token));
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { ok: false, code: 'NOT_ALLOWED', error: 'NOT_ALLOWED' });
  }
  assert.equal(w.calls.length, 0, '위임 열쇠는 Auth에 묻기 전에 거절한다');
  const bad = await world({ authUser: () => json({ message: 'bad jwt' }, 401) });
  assert.equal((await bad.bot.handle(screen('status'))).status, 401);
  assert.equal(bad.userCalls().length, 0);
  // 모르는 길·다른 방식은 같은 짧은 답.
  assert.equal((await w.bot.handle(screen('nope'))).status, 401);
  assert.equal((await w.bot.handle(new Request(`${SB}/functions/v1/tg-bot`, { method: 'GET' }))).status, 405);
  assert.equal((await w.bot.handle(new Request(`${SB}/functions/v1/tg-bot?action=status`, { method: 'GET' }))).status, 405);
  assert.equal((await w.bot.handle(new Request(`${SB}/functions/v1/tg-bot`, { method: 'OPTIONS' }))).status, 204);
  const big = await w.bot.handle(screen('status', LOGIN, 'x'.repeat(LIMITS.screenBytes + 1)));
  assert.deepEqual([big.status, (await big.json()).error], [413, 'TOO_LARGE']);
});

test('화면 길: 상태·끊기는 화면의 로그인 열쇠를 그대로 실어 DB에 묻는다(서버 키 아님)', async () => {
  const w = await world({ user: { app_tg_bot_status: () => ({ available: true, enabled: true, state: 'ready', linked_at: '2026-12-24T00:00:00Z', paired_at: '2026-12-24T00:01:00Z', client_id: 'bot-client' }) } });
  const status = await (await w.bot.handle(screen('status'))).json();
  assert.deepEqual(status, { ok: true, ready: true, available: true, enabled: true, state: 'ready', bot_username: 'gasang_bot', linked_at: '2026-12-24T00:00:00Z', paired_at: '2026-12-24T00:01:00Z', locked: false, tg_name: '가상 사람 · @gasang_person' });
  const done = await (await w.bot.handle(screen('disconnect'))).json();
  assert.deepEqual(done, { ok: true, state: 'off', cleared: true });
  assert.ok(w.userCalls().every((c) => c.auth === `Bearer ${LOGIN}`));
  // 서버 키는 이름을 찾을 때 '켜진 연결의 번호 목록' 한 번만(그 사람 줄만 골라 텔레그램에 이름을 묻는다). 이름·번호는 로그에 없다.
  assert.deepEqual(w.calls.filter((c) => c.service).map((c) => c.rpc), ['app_tg_bot_links_active']);
  assert.deepEqual(w.sent.filter((x) => x.method === 'getChat').map((x) => x.chat_id), [TG]);
  assert.equal(/가상|gasang_person|700001/.test(JSON.stringify(w.logs)), false);
  // 쓰는 중이 아니면 이름을 묻지 않는다. 남의 줄만 있으면 이름이 없다(null).
  const linked = await world({ user: { app_tg_bot_status: () => ({ available: true, enabled: true, state: 'linked' }) } });
  assert.equal((await (await linked.bot.handle(screen('status'))).json()).tg_name, null);
  assert.equal(linked.calls.filter((c) => c.service).length + linked.sent.length, 0);
  const others = await world({ user: { app_tg_bot_status: () => ({ available: true, enabled: true, state: 'ready' }) }, db: { app_tg_bot_links_active: () => [{ workspace_id: USER, user_id: WS, tg_chat_id: TG + 9 }] } });
  assert.equal((await (await others.bot.handle(screen('status'))).json()).tg_name, null);
  assert.equal(others.sent.length, 0, '남의 방 이름은 묻지 않는다');

  // DB가 비웠다고 답하지 않으면 끊었다고 하지 않는다.
  for (const answer of [{ ok: false }, { ok: true, state: 'ready' }, json({ message: 'x' }, 500)]) {
    const bad = await world({ user: { app_tg_bot_unlink: () => answer } });
    const res = await bad.bot.handle(screen('disconnect'));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).ok, false);
  }
  // 모르는 상태 이름은 off로.
  const odd = await world({ user: { app_tg_bot_status: () => ({ available: true, state: 'weird' }) } });
  assert.equal((await (await odd.bot.handle(screen('status'))).json()).state, 'off');
});

test('동의 시작·짝짓기 코드: 코드는 DB가 로그인 열쇠로 만들고, 주소는 우리 Supabase의 authorize, PKCE S256', async () => {
  const w = await world();
  const start = await (await w.bot.handle(screen('oauth-start'))).json();
  const url = new URL(start.authorize_url);
  assert.equal(`${url.origin}${url.pathname}`, `${SB}/auth/v1/oauth/authorize`);
  assert.deepEqual([url.searchParams.get('response_type'), url.searchParams.get('client_id'), url.searchParams.get('code_challenge_method'), url.searchParams.get('state')], ['code', 'bot-client', 'S256', 'c'.repeat(32)]);
  assert.equal(url.searchParams.get('redirect_uri'), `${SB}/functions/v1/tg-bot?action=oauth-callback`);
  const verifier = await pkceVerifier(KEY_HEX, 'c'.repeat(32));
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url');
  assert.equal(url.searchParams.get('code_challenge'), digest);
  assert.equal(start.authorize_url.includes(verifier), false);
  assert.deepEqual(w.rpcs('app_tg_bot_code_start')[0].args, { p_kind: 'oauth' });
  assert.equal(w.rpcs('app_tg_bot_code_start')[0].auth, `Bearer ${LOGIN}`);

  const pair = await (await w.bot.handle(screen('pair-code'))).json();
  assert.deepEqual(pair, { ok: true, code: 'c'.repeat(32), url: `https://t.me/gasang_bot?start=${'c'.repeat(32)}`, expires_in: 600 });
  assert.equal(w.calls.filter((c) => c.service).length, 0, '서버 키로는 코드를 만들지 않는다');

  // 봇 줄이 없거나 꺼져 있으면(SQL로만 켠다) 시작하지 않는다. 동의 전 짝짓기는 NOT_LINKED. 비밀값이 없으면 NOT_READY.
  const off = await world({ user: { app_tg_bot_status: () => ({ available: true, enabled: false, state: 'off' }) } });
  for (const action of ['oauth-start', 'pair-code']) {
    const res = await off.bot.handle(screen(action));
    assert.deepEqual([res.status, (await res.json()).error], [403, 'NOT_ENABLED']);
  }
  assert.equal(off.rpcs('app_tg_bot_code_start').length, 0);
  const early = await world({ user: { app_tg_bot_code_start: () => ({ status: 'NOT_LINKED' }) } });
  assert.equal((await early.bot.handle(screen('pair-code'))).status, 409);
  const unready = await world({ env: { botToken: '' } });
  const res = await unready.bot.handle(screen('oauth-start'));
  assert.deepEqual([res.status, (await res.json()).code], [503, 'NOT_READY']);
  assert.equal((await (await unready.bot.handle(screen('status'))).json()).ready, false);
});

test('되돌아오기: state 한 번 쓰기 + PKCE + 사람 확인 뒤에만 갱신 열쇠를 암호문으로 저장한다', async () => {
  const back = (query) => new Request(`${SB}/functions/v1/tg-bot?action=oauth-callback&${query}`, { method: 'GET' });
  const state = 's'.repeat(32);
  const w = await world();
  const res = await w.bot.handle(back(`state=${state}&code=auth-code-123`));
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('Location'), 'https://app.example/work/app/?view=settings&pane=tgbot&tgbot=linked');
  assert.deepEqual(w.rpcs('app_tg_bot_code_take')[0].args, { p_kind: 'oauth', p_code_hash: await sha256Hex(state) });
  const tokenCall = w.calls.find((c) => c.url.endsWith('/auth/v1/oauth/token'));
  const form = new URLSearchParams(tokenCall.body);
  assert.deepEqual([form.get('grant_type'), form.get('code'), form.get('client_id'), form.get('code_verifier')], ['authorization_code', 'auth-code-123', 'bot-client', await pkceVerifier(KEY_HEX, state)]);
  const save = w.rpcs('app_tg_bot_link_save')[0].args;
  assert.deepEqual([save.p_user_id, save.p_client_id], [USER, 'bot-client']);
  assert.equal(await unseal(await sessionKeyOf(KEY_HEX), refreshScope(WS), save.p_refresh_ct), 'refresh-1');
  assert.equal(JSON.stringify(save).includes(DELEGATED), false, '접근 열쇠는 저장하지 않는다');

  const fails = [
    [await world({ db: { app_tg_bot_code_take: () => ({ status: 'NONE' }) } }), `state=${state}&code=auth-code-123`, 'failed'], // 이미 쓴·모르는 state
    [await world(), 'state=short&code=auth-code-123', 'failed'],
    [await world(), `state=${state}&error=access_denied`, 'denied'],
    [await world({ token: () => json({ error: 'invalid_grant' }, 400) }), `state=${state}&code=auth-code-123`, 'failed'],
    [await world({ userinfo: () => json({ sub: WS }) }), `state=${state}&code=auth-code-123`, 'failed'], // 다른 사람의 열쇠
    [await world({ token: () => json({ access_token: LOGIN, refresh_token: 'r' }) }), `state=${state}&code=auth-code-123`, 'failed'], // 위임 열쇠가 아님
    [await world({ db: { app_tg_bot_link_save: () => ({ status: 'NOT_ALLOWED' }) } }), `state=${state}&code=auth-code-123`, 'failed'],
  ];
  for (const [bad, query, result] of fails) {
    const r = await bad.bot.handle(back(query));
    assert.equal(r.headers.get('Location'), `https://app.example/work/app/?view=settings&pane=tgbot&tgbot=${result}`);
    if (result === 'denied' || bad.rpcs('app_tg_bot_link_save').length) continue;
    assert.equal(bad.rpcs('app_tg_bot_link_save').length, 0);
  }
  assert.equal(fails[0][0].calls.some((c) => c.url.endsWith('/auth/v1/oauth/token')), false, 'state가 틀리면 Auth에 묻지도 않는다');
  assert.equal(fails[4][0].rpcs('app_tg_bot_link_save').length, 0);
});

test('로그: 단계 코드와 숫자·짧은 고정 낱말만 남는다', async () => {
  const w = await world();
  await w.bot.handle(hook({ message: msg('노트 가상회의 준비\n비밀스러운 본문') }));
  await w.bot.handle(hook({ message: msg('찾기 가상지부', { chat: { id: -1, type: 'group' } }) }));
  const dump = JSON.stringify(w.logs);
  for (const bad of ['가상', '본문', 'bot-token', 'service-key', 'api.telegram.org', String(TG), NOTE, WS, DELEGATED.slice(0, 20)]) assert.equal(dump.includes(bad), false, bad);
  assert.ok(w.logs.some((l) => l.code === 'handled' && l.detail.kind === 'command'));
  assert.deepEqual(safeDetail({ status: 500, method: 'sendMessage', url: 'https://api.telegram.org/bot123:abc/x', text: '가상 본문', id: 123456789, nested: { a: 1 } }), { status: 500, method: 'sendMessage' });
});

// ---- 정적 시험(설계 10절 10·11번): 서버 키를 쓰는 곳, 로그에 주소·몸통이 없는지.
const coreSrc = readFileSync(new URL('../supabase/functions/_shared/tg-bot/core.mjs', import.meta.url), 'utf8');
const handlerSrc = readFileSync(new URL('../supabase/functions/tg-bot/handler.ts', import.meta.url), 'utf8');
const indexSrc = readFileSync(new URL('../supabase/functions/tg-bot/index.ts', import.meta.url), 'utf8');
const recordsSrc = readFileSync(new URL('../supabase/functions/_shared/tg-bot/features/records.mjs', import.meta.url), 'utf8');
const noComments = (src) => src.split('\n').map((l) => l.replace(/^\s*\/\/.*$/, '')).join('\n');

test('정적: 서버 키는 서버 전용 봇 함수와 구글 연결 읽기 두 곳에서만 쓴다', () => {
  const code = noComments(coreSrc);
  const uses = code.split('\n').filter((l) => l.includes('env.serviceKey'));
  // ready()의 있는지 확인 1줄 + db()의 머리글 1줄 + serviceFetch의 머리글 1줄.
  assert.equal(uses.length, 3, uses.join('\n'));
  const fnOf = (needle) => { const at = code.indexOf(needle); return code.slice(at, code.indexOf('\n  }\n', at)); };
  const db = fnOf('async function db(name, args) {');
  assert.match(db, /if \(!SERVER_FNS\.includes\(name\)\) throw/);
  assert.match(db, /`\$\{sb\}\/rest\/v1\/rpc\/\$\{name\}`/);
  assert.ok(db.includes('env.serviceKey'));
  const sf = fnOf('async function serviceFetch(path, init = {}) {');
  assert.ok(sf.includes('env.serviceKey'));
  assert.ok(sf.indexOf('SERVICE_READS.includes') < sf.indexOf('env.serviceKey') && sf.indexOf('DRIVE_READS.includes') < sf.indexOf('env.serviceKey'));
  assert.ok(sf.indexOf('state.libraryOk') < sf.indexOf('env.serviceKey'));
  assert.ok(sf.indexOf("tool('tgb_google_gate'") < sf.indexOf('env.serviceKey'), '문지기를 지난 뒤에만');
  assert.ok(sf.indexOf('link.user_id') < sf.indexOf('env.serviceKey'), '그 사용자 줄인지 core가 확인');
  assert.match(sf, /method: 'GET'/);
  // 서버 전용 함수 이름은 모두 봇 상태 함수다(기록을 읽거나 쓰는 함수가 없다).
  assert.ok(SERVER_FNS.length > 10 && SERVER_FNS.every((n) => /^app_tg_bot_[a-z_]+$/.test(n)));
  assert.ok(SERVER_FNS.every((n) => !/mcp|note|org|ledger|record|family|call/.test(n)));
  assert.deepEqual([...SCREEN_FNS], ['app_tg_bot_status', 'app_tg_bot_code_start', 'app_tg_bot_unlink']);
  assert.deepEqual([...SERVICE_READS], ['app_google_calendar_connections', 'app_profiles', 'public_policy_drive_config']);
  assert.deepEqual([...DRIVE_READS], ['app_drive_connections', 'app_drive_connection_clients', 'app_drive_settings']);
  // 기록 함수(app_mcp_*)는 위임 열쇠로만: 그 주소를 만드는 줄에 서버 키가 없다.
  const mcp = code.split('\n').filter((l) => l.includes('/rest/v1/rpc/${rpc}'));
  assert.equal(mcp.length, 1);
  assert.ok(mcp[0].includes('userHeaders(access.token)'));
  // 표를 직접 만지는 주소(rest/v1/app_…)는 코드에 없다.
  assert.equal(/rest\/v1\/app_/.test(code), false);
  // 기능 모듈·처리기·입구에는 서버 키를 쓰는 코드가 없다(입구는 env로 넘기기만).
  assert.equal(/serviceKey|SERVICE_ROLE|fetch\(/.test(noComments(recordsSrc)), false);
  assert.equal(noComments(handlerSrc).includes('SERVICE_ROLE'), false);
  assert.equal((noComments(indexSrc).match(/SUPABASE_SERVICE_ROLE_KEY/g) || []).length, 1);
});

test('정적: 로그에 주소·받은 몸통·텔레그램 답 원문·본문이 들어갈 길이 없다', () => {
  const code = noComments(coreSrc);
  assert.equal(/console\./.test(code), false);
  assert.equal(/console\./.test(noComments(recordsSrc)), false);
  assert.equal(/console\./.test(noComments(handlerSrc)), false);
  // core의 log 호출: 첫 인자는 고정 낱말, 둘째 인자는 없거나 고정 칸(method·status·kind·why·fn·action)만.
  const calls = [...code.matchAll(/\blog\(([^;]*?)\);/g)].map((m) => m[1]);
  assert.ok(calls.length > 20);
  for (const c of calls) assert.match(c, /^'[a-z_]+'(, \{ (method|status|kind|why|fn|action)(: ([a-zA-Z.]+|'[a-z_]+'))?(, (method|status|kind|why|fn|action)(: ([a-zA-Z.]+|'[a-z_]+'))?)* \})?$/, c);
  // 로그는 한 곳에서 걸러 넘긴다.
  assert.match(code, /rawLog\(String\(code\)\.replace\(\/\[\^a-z0-9_\]\/gi, ''\)\.slice\(0, 40\), safeDetail\(detail\)\)/);
  // 입구의 console.log는 코드와 거른 값만.
  const logs = noComments(indexSrc).split('\n').filter((l) => l.includes('console.'));
  assert.deepEqual(logs.map((l) => l.trim()), ['const log = (code: string, detail?: Record<string, unknown>) => console.log(JSON.stringify({ fn: "tg-bot", code, ...detail }));']);
  // 텔레그램 주소(봇 토큰 포함)를 만드는 곳은 두 줄뿐이고, 오류를 던지거나 글로 돌려주지 않는다.
  const tokenLines = code.split('\n').filter((l) => l.includes('env.botToken'));
  assert.equal(tokenLines.length, 3, tokenLines.join('\n'));
  assert.equal(/throw new Error\([^)]*(\$\{|url|text|body)/.test(code), false);
});

test('정적: AI를 부르지 않고, 입구는 verify_jwt=false 함수 표에 등록돼 있다', () => {
  for (const src of [coreSrc, recordsSrc, handlerSrc, indexSrc]) assert.equal(/gemini|anthropic|openai|ai-assist|generativelanguage/i.test(noComments(src)), false);
  const table = readFileSync(new URL('../docs/web2-env6b-edge-source.md', import.meta.url), 'utf8');
  const row = table.split('\n').find((l) => /^\| \d+ \| `tg-bot` \|/.test(l));
  assert.ok(row, '5절 표에 tg-bot 줄');
  assert.match(row, /\| false \|/);
  assert.match(row, /first_deploy=true/);
});

test('정적: 화면 길의 사용자 확인은 위임 열쇠 검사 뒤에만 한다(공용 검사 시험이 함수 폴더만 보므로 여기서 지킨다)', () => {
  const code = noComments(coreSrc);
  assert.match(code, /^import \{ isDelegatedToken \} from '\.\.\/delegated-token-guard\.mjs';$/m);
  const sites = [...code.matchAll(/\/auth\/v1\/user`/g)];
  assert.equal(sites.length, 1);
  const fn = code.slice(code.indexOf('async function screenUser(req) {'), sites[0].index);
  assert.ok(fn.includes("if (isDelegatedToken(token)) throw new Refusal(401, 'NOT_ALLOWED');"), '위임 열쇠는 Auth에 묻기 전에 401');
  // 화면 길은 모두 screenUser를 지난다.
  assert.match(code, /async function screen\(req, action\) \{[\s\S]{0,200}const who = await screenUser\(req\);/);
});

test('열쇠 모양: 32바이트 hex·base64url만 받는다', async () => {
  assert.ok(await sessionKeyOf(KEY_HEX));
  assert.ok(await sessionKeyOf(Buffer.alloc(32, 7).toString('base64url')));
  for (const bad of ['', 'short', 'zz'.repeat(32), 'ab'.repeat(31)]) assert.equal(await sessionKeyOf(bad), null);
  const key = await sessionKeyOf(KEY_HEX);
  const a = await seal(key, refreshScope(WS), '가상 값');
  const b = await seal(key, refreshScope(WS), '가상 값');
  assert.notEqual(a, b, '같은 값도 매번 다른 암호문');
  assert.equal(await unseal(key, refreshScope(WS), a), '가상 값');
  // 끝 글자를 정해진 글자로 바꾸면 우연히 같은 암호문이 될 수 있다 — 가운데 한 바이트를 뒤집어 늘 다른 값으로 만든다.
  const head = a.slice(0, a.lastIndexOf('.') + 1), broken = Buffer.from(a.slice(head.length), 'base64url');
  broken[broken.length >> 1] ^= 1;
  assert.equal(await unseal(key, refreshScope(WS), head + broken.toString('base64url')), null);
  assert.equal(await unseal(key, refreshScope(WS), 'plain'), null);
});

// 요청 #5557(docs/design/tg-search-d1.md 7절): 봇 명령 '텔레'의 글은 텔레그램 찾기 Worker에서 온다. DB 함수는 문지기로만 부른다(옛 표의 글을 읽지 않는 하루로 못 박음).
const TG_FIND = 'https://find.example';
const tgProbe = async (over = {}, args = { query: ' 가상 낱말 ' }) => {
  const out = [], finds = [];
  const feature = { id: 'probe', commands: { 노트: { help: '', run: async (ctx) => { out.push(await ctx.tool('web2_tg_search', args)); return null; } } }, actions: {} };
  const w = await world({ features: [feature], env: { tgSearchUrl: over.url ?? TG_FIND }, user: { app_mcp_tg_search: over.gate || (() => ({ records: [{ text: '옛 표의 글' }] })) } });
  const inner = w.fetch;
  w.bot = createTgBot({ env: { ...ENV, tgSearchUrl: over.url ?? TG_FIND }, now: () => new Date('2026-12-24T01:00:00Z'), commands, features: [feature], engine: null, log: (code, detail) => w.logs.push({ code, detail }), sleep: async () => {},
    fetchImpl: async (url, init) => { if (!String(url).startsWith('https://find.')) return inner(url, init); finds.push({ url: String(url), init }); return over.find ? over.find() : new Response(JSON.stringify({ ok: true, items: [{ id: '1', text: '찾은 글' }], total: 1, more: false })); } });
  await w.bot.handle(hook({ message: msg('노트 가상회의') }));
  return { w, got: out[0], finds };
};
test("명령 '텔레': 문지기를 지난 뒤에만 Worker를 부르고, 옛 표의 글은 쓰지 않으며, 봇의 위임 열쇠만 보낸다", async () => {
  const { w, got, finds } = await tgProbe();
  assert.deepEqual(got, { ok: true, data: { records: [{ id: '1', text: '찾은 글' }], truncated: false } });
  assert.deepEqual(JSON.parse(w.rpcs('app_mcp_tg_search')[0].body), { p_query: '가상 낱말', p_from: '2000-01-01', p_to: '2000-01-01', p_limit: 1 });
  assert.equal(finds.length, 1);
  assert.equal(finds[0].url, `${TG_FIND}/find`, '찾는 말은 주소에 없다');
  assert.deepEqual(JSON.parse(finds[0].init.body), { query: '가상 낱말', limit: 8 });
  assert.equal(finds[0].init.headers.Authorization, `Bearer ${DELEGATED}`);
  assert.doesNotMatch(JSON.stringify(finds[0].init), /service-key|bot-token|webhook-secret/);
  assert.doesNotMatch(JSON.stringify(w.logs), /가상 낱말|찾은 글/);
  const mcp = await import('../supabase/functions/mcp-read/core.mjs');
  assert.equal(mcp.findTool('web2_tg_search'), null, 'AI 연결 도구에는 없다');
});
test("명령 '텔레': 문지기가 거절하면(영역 꺼짐·끊김·상한) Worker를 부르지 않고, 모르는 칸은 문지기도 부르지 않는다", async () => {
  for (const [status, message, code] of [[403, 'AREA_OFF', 'AREA_OFF'], [403, 'DISCONNECTED', 'DISCONNECTED'], [429, 'RATE_LIMITED', 'RATE_LIMITED'], [403, 'NOT_ALLOWED', 'NOT_ALLOWED']]) {
    const { got, finds } = await tgProbe({ gate: () => json({ message }, status) });
    assert.deepEqual(got, { ok: false, code });
    assert.equal(finds.length, 0, message);
  }
  for (const args of [{ query: '가상 낱말', limit: 5 }, { query: '가상', from: '2020-01-01' }]) {
    const { w, got, finds } = await tgProbe({}, args);
    assert.deepEqual(got, { ok: false, code: 'BAD_INPUT' });
    assert.equal(w.rpcs('app_mcp_tg_search').length + finds.length, 0);
  }
});
test("명령 '텔레': Worker가 없거나 답이 이상하면 못 찾았다고만 한다", async () => {
  assert.equal((await tgProbe({ url: '' })).got.code, 'NOT_READY');
  assert.equal((await tgProbe({ url: 'http://find.example' })).got.code, 'NOT_READY');
  assert.equal((await tgProbe({ find: () => { throw new TypeError('no route'); } })).got.code, 'UNKNOWN');
  assert.equal((await tgProbe({ find: () => json({ ok: false, error: 'NOT_READY' }, 503) })).got.code, 'NOT_READY');
  assert.equal((await tgProbe({ find: () => json({ ok: false, error: 'BAD_QUERY' }, 400) })).got.code, 'SHORT_QUERY');
  assert.equal((await tgProbe({ find: () => json({ ok: true }) })).got.code, 'UNKNOWN');
});
