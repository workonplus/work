// 할 일 알림·목록 뒤에 말로 옮기기·끝내기(2026-12-28 사용자 결정): '다음주 월요일로' · '2번 금요일로' · '1번 끝냄'.
// 웹훅 → 문지기 → 날짜 풀기 → 목록 찾기 → 구글 쓰기까지 가짜 텔레그램·가짜 DB·가짜 구글로 돈다. 제목은 모두 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTgBot, sessionKeyOf, seal, refreshScope, SECRET_HEADER, TICK_HEADER, SERVER_FNS } from '../supabase/functions/_shared/tg-bot/core.mjs';
import * as commands from '../supabase/functions/_shared/tg-bot/commands.mjs';
import { FEATURES } from '../supabase/functions/_shared/tg-bot/registry.mjs';
import * as engine from '../supabase/functions/_shared/tg-bot/alert-engine.mjs';

const at = (day, hm) => Date.parse(`${day}T${hm}:00+09:00`);
const NOW = at('2026-12-28', '17:32'); // 월요일
const word = (text, now = NOW) => commands.parseTaskWord?.(text, now) ?? null;
const move = (text, now) => { const w = word(text, now); return w && [w.op, w.date, w.numbers]; };

// ---- 말 풀기 --------------------------------------------------------------------------------------------------------
test('말 풀기: 날짜만 있는 글 + 로/으로', () => {
  for (const [text, date, numbers = null] of [
    ['다음주 월요일로', '2027-01-04'], ['다음 주 월요일로', '2027-01-04'], ['담주 화욜로', '2027-01-05'], ['다다음주 월요일로', '2027-01-11'],
    ['이번주 금요일로', '2027-01-01'], ['다음주 일요일로', '2027-01-10'],
    ['금요일로', '2027-01-01'], ['월요일로', '2027-01-04'], ['내일로', '2026-12-29'], ['모레로 미뤄', '2026-12-30'], ['오늘로', '2026-12-28'],
    ['1/4로', '2027-01-04'], ['1월 4일로 옮겨줘', '2027-01-04'], ['2027-01-04로 바꿔 주세요', '2027-01-04'], ['3일 뒤로', '2026-12-31'], ['2주 뒤로', '2027-01-11'], ['일주일 후로', '2027-01-04'],
    ['내일로 옮겨.', '2026-12-29'], ['그거 내일로', '2026-12-29'],
    ['2번 금요일로', '2027-01-01', [2]], ['2 다음주 월요일로', '2027-01-04', [2]], ['1,3번 내일로', '2026-12-29', [1, 3]], ['1번 3번 내일로', '2026-12-29', [1, 3]],
    ['2번을 1/4로', '2027-01-04', [2]], ['2번 3일 뒤로', '2026-12-31', [2]], ['3번 1월 4일로 미뤄줘', '2027-01-04', [3]], ['2번금요일로', '2027-01-01', [2]], ['1, 1, 2번 내일로', '2026-12-29', [1, 2]],
  ]) assert.deepEqual(move(text), ['move', date, numbers], text);
});

test('말 풀기: 한 주는 월요일부터 — 일요일 밤·한국 자정·연말 넘김', () => {
  assert.equal(word('다음주 월요일로', at('2027-01-03', '23:59')).date, '2027-01-04'); // 일요일 → 바로 다음 날
  assert.equal(word('다음주 일요일로', at('2027-01-03', '23:59')).date, '2027-01-10');
  assert.equal(word('이번주 일요일로', at('2027-01-03', '10:00')).date, '2027-01-03');
  assert.equal(word('다음주 월요일로', at('2027-01-04', '00:00')).date, '2027-01-11'); // 월요일이 되면 그다음 주
  assert.equal(word('다음주 금요일로', at('2026-12-31', '09:00')).date, '2027-01-08');
  const past = word('이번주 월요일로', at('2026-12-31', '09:00'));
  assert.deepEqual([past.date, past.past], ['2026-12-28', true]);
});

test('말 풀기: 요일 없는 주는 되물을 것(week), 못 알아듣는 날짜·시각은 bad', () => {
  assert.deepEqual([word('다음주로').week, word('다음주로').date], ['2027-01-04', null]);
  assert.equal(word('이번 주로 옮겨줘').week, '2026-12-28');
  assert.deepEqual([word('2번 담주로').week, word('2번 담주로').numbers], ['2027-01-04', [2]]);
  for (const t of ['13/45로', '글피로', '주말로', '다음달로', '15일로', '0일 뒤로']) assert.equal(word(t)?.bad, 'date', t);
  assert.equal(word('내일 15:00로').bad, 'time');
});

test('말 풀기: 끝냄', () => {
  for (const [text, numbers, all] of [['1번 끝냄', [1], false], ['1 끝', [1], false], ['1,3번 끝냈어', [1, 3], false], ['끝냄', null, false], ['완료', null, false], ['다 끝냄', null, true], ['모두 완료', null, true], ['다끝냄', null, true]]) {
    const w = word(text);
    assert.deepEqual(w && [w.op, w.numbers, w.all], ['done', numbers, all], text);
  }
  assert.deepEqual([word('다 내일로').all, word('다 내일로').date], [true, '2026-12-29']);
});

test('말 풀기: 제목이 있는 글·보통 글·긴 글은 옮기기가 아니다', () => {
  for (const t of ['다음주 월요일 치과', '다음주 월요일', '내일', '금요일 회의로 정함', '내일 회의실로', '치과 내일로', '2번 출구로', '서울로', '일로', '수로', '화로', '3시로', '할일 내일로', '내일로?', '1 4로',
    '내일로 옮겨\n둘째 줄', '끝냄 보고', '1번 끝냄 취소', '끝까지', '다음주 월요일로 옮기자는 얘기가 나와서 다시 의논하기로 했다고 함', '', '2번']) assert.equal(word(t), null, t);
  assert.equal(commands.parseMessage('다음주 월요일 치과', { now: NOW }).name, null);
});

test('할일·일정: 다음주 월요일 + 제목도 날짜로 읽는다(다음주만 쓰면 여전히 되묻는다)', () => {
  const t = commands.parseTask('다음주 월요일 가상 보고', NOW);
  assert.deepEqual([t.unknown, t.date, t.title], [false, '2027-01-04', '가상 보고']);
  assert.equal(commands.parseTask('다음주 가상 보고', NOW).unknown, true);
  assert.equal(commands.parseTask('지난주 월요일 가상 보고', NOW).unknown, true);
});

test('도움말에 말로 옮기는 법이 한 줄 있다', () => {
  assert.match(commands.helpText(), /다음주 월요일로.*2번 금요일로.*1번 끝냄/);
});

// ---- 가짜 세상 ------------------------------------------------------------------------------------------------------
const SB = 'https://project.example';
const WS = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const ITEM = '66666666-6666-4666-8666-666666666666';
const TG = 700001;
const KEY = 'ab'.repeat(32);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const DELEGATED = `${b64({ alg: 'none' })}.${b64({ sub: USER, role: 'authenticated', client_id: 'bot-client' })}.sig-sig-sig`;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ENV = { supabaseUrl: SB, anonKey: 'anon', serviceKey: 'service-key', botToken: '1:tok', webhookSecret: 'webhook-secret-0123456789', sessionKey: KEY, tickSecret: 'tick-secret-0123456789abcdef', oauthClientId: 'bot-client', oauthClientSecret: '', botUsername: 'gasang_bot', appUrl: 'https://app.example/work/app/', functionUrl: `${SB}/functions/v1/tg-bot` };
const realFetch = globalThis.fetch;
test.after(() => { globalThis.fetch = realFetch; });
const gtask = (id, title, due = '2026-12-28', done = false) => ({ id, title, due: `${due}T00:00:00.000Z`, status: done ? 'completed' : 'needsAction', etag: '"e1"', updated: '2026-12-28T00:00:00.000Z' });

async function world({ now = at('2026-12-28', '17:30'), tasks = [gtask('tA', '가상 자료 보내기')], items = [], failFind = false } = {}) {
  const key = await sessionKeyOf(KEY);
  const w = { now, tasks, items, failFind, writes: [], alarms: [], sent: [], logs: [], buttons: new Map(), expect: null, holds: new Map(), messages: new Map(), claims: new Set(), sentKeys: [], mid: 9000, tools: [] };
  const db = {
    app_tg_bot_link_find: (a) => (a.p_tg_user_id === TG ? { status: 'ok', workspace_id: WS, user_id: USER } : { status: 'NONE' }),
    app_tg_bot_update_claim: () => ({ status: 'ok' }), app_tg_bot_update_done: () => ({ status: 'ok' }),
    app_tg_bot_create_claim: (a) => (w.claims.has(a.p_message_id) ? { status: 'DUPLICATE' } : (w.claims.add(a.p_message_id), { status: 'ok' })),
    app_tg_bot_key_take: async () => ({ status: 'ok', lock: '44444444-4444-4444-8444-444444444444', refresh_ct: await seal(key, refreshScope(WS), 'refresh') }),
    app_tg_bot_key_save: () => ({ status: 'ok' }), app_tg_bot_key_release: () => ({ status: 'ok' }), app_tg_bot_key_broken: () => ({ status: 'ok' }),
    app_tg_bot_buttons_make: (a) => {
      for (const b of a.p_buttons) { assert.ok(Buffer.byteLength(JSON.stringify(b.data)) <= 1500); w.buttons.set(b.key_hash, { ...b, used: false }); }
      return { status: 'ok' };
    },
    app_tg_bot_button_use: (a) => { const b = w.buttons.get(a.p_key_hash); if (!b || (b.used && !b.reuse)) return { status: 'NONE' }; b.used = true; return { status: 'ok', workspace_id: WS, user_id: USER, action: b.action, data: b.data, reuse: b.reuse }; },
    app_tg_bot_expect_set: (a) => { w.expect = { action: a.p_action, data: a.p_data }; return { status: 'ok' }; },
    app_tg_bot_expect_take: () => { const e = w.expect; w.expect = null; return e ? { status: 'ok', ...e } : { status: 'NONE' }; },
    app_tg_bot_expect_clear: () => { w.expect = null; return { status: 'ok' }; },
    app_tg_bot_hold_put: (a) => { const id = `55555555-5555-4555-8555-${String(w.holds.size + 1).padStart(12, '0')}`; w.holds.set(id, a.p_body); return { status: 'ok', hold_id: id }; },
    app_tg_bot_hold_take: (a) => ({ status: 'ok', body: w.holds.get(a.p_hold_id) }),
    // 운영 함수와 같은 조건: 번호 0 이상, 객체, 1 KB 이하.
    app_tg_bot_message_save: (a) => {
      assert.ok(a.p_message_id >= 0 && Buffer.byteLength(JSON.stringify(a.p_record)) <= 1024);
      w.messages.set(a.p_message_id, { record: a.p_record, at: w.now });
      return { status: 'ok' };
    },
    app_tg_bot_message_find: (a) => {
      if (w.failFind) return null;
      const m = w.messages.get(a.p_message_id);
      return m ? { status: 'ok', record: m.record, created_at: new Date(m.at).toISOString(), now: new Date(w.now).toISOString() } : { status: 'NONE' };
    },
    app_tg_bot_links_active: () => [{ workspace_id: WS, user_id: USER, tg_chat_id: TG }],
    app_tg_bot_alerts_wake: () => [WS],
  };
  const tool = (name, args) => {
    w.tools.push(name);
    const ok = (more = {}) => ({ result: { ok: true, ...more } });
    if (name === 'tgb_google_gate') return ok({ mode: args.mode, user_id: USER, workspace_id: WS });
    if (name === 'tgb_alerts_due') return ok({ prefs: {}, sent: w.sentKeys, items: w.items, muted: [], cache: null, waiting: null });
    if (name === 'tgb_alerts_get') return ok({ prefs: {}, items: w.items });
    if (name === 'tgb_alert_mark') { if (args.claim) { if (w.sentKeys.includes(args.claim)) return ok({ claimed: false }); w.sentKeys.push(args.claim); return ok({ claimed: true }); } return ok(); }
    if (name === 'tgb_alert_time_set') { w.alarms.push(args); return ok({ id: ITEM }); }
    return ok({ id: ITEM });
  };
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url));
    const body = typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : null;
    const service = (init.headers || {}).Authorization === 'Bearer service-key';
    if (u.host === 'api.telegram.org') {
      const method = u.pathname.split('/').pop();
      const message_id = method === 'sendMessage' ? ++w.mid : undefined;
      w.sent.push({ method, message_id, ...body });
      return json({ ok: true, result: message_id ? { message_id } : true });
    }
    if (u.pathname === '/auth/v1/oauth/token') return json({ access_token: DELEGATED, refresh_token: 'refresh', expires_in: 3600 });
    const rpc = /\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u.pathname);
    if (rpc && service) {
      assert.ok(SERVER_FNS.includes(rpc[1]));
      const out = db[rpc[1]] ? await db[rpc[1]](body) : null;
      return out ? json(out) : json({ message: 'no' }, 500);
    }
    if (rpc) return json(rpc[1] === 'app_mcp_write' ? tool(body.p_tool, body.p_args || {}) : { records: [] });
    if (u.pathname === '/rest/v1/app_google_calendar_connections') return json([{ user_id: USER, access_token: 'g', refresh_token: 'r', token_expires_at: '2099-01-01T00:00:00Z', calendar_ids: [] }]);
    if (u.pathname.startsWith('/rest/v1/')) return json([{ google_client_id: 'c', google_client_secret: 's', report_calendar: null }]);
    if (u.host === 'tasks.googleapis.com') {
      const id = /\/tasks\/([^/]+)$/.exec(decodeURIComponent(u.pathname))?.[1];
      if (init.method === 'POST') { const t = { ...gtask(`new${w.tasks.length}`, ''), ...body }; w.tasks.push(t); return json(t); }
      if (!id) return json({ items: w.tasks.filter((t) => t.status !== 'completed') });
      const t = w.tasks.find((x) => x.id === id);
      if (!t) return json({ error: {} }, 404);
      if (init.method === 'PATCH') { if (w.failPatch?.(id)) return json({ error: {} }, 500); w.writes.push({ id, ...body }); Object.assign(t, body); if (!t.due) delete t.due; }
      return json(t);
    }
    if (u.pathname.endsWith('/calendarList')) return json({ items: [] });
    return json({ error: {} }, 404);
  };
  globalThis.fetch = fetchImpl;
  w.bot = createTgBot({ env: ENV, fetchImpl, now: () => new Date(w.now), commands, features: FEATURES, engine, log: (code, detail) => w.logs.push(JSON.stringify([code, detail])), sleep: async () => {} });
  let uid = 1; let mid = 500;
  const post = (update) => w.bot.handle(new Request(ENV.functionUrl, { method: 'POST', headers: { [SECRET_HEADER]: ENV.webhookSecret }, body: JSON.stringify({ update_id: ++uid, ...update }) }));
  const said = async (fn) => { const n = w.sent.length; await fn(); return w.sent.slice(n).filter((s) => s.method === 'sendMessage').at(-1); };
  w.say = (text, extra = {}) => said(() => post({ message: { message_id: ++mid, date: 1, from: { id: TG, is_bot: false }, chat: { id: TG, type: 'private' }, text, ...extra } }));
  w.reply = (text, message, extra = {}) => w.say(text, { reply_to_message: { message_id: message.message_id }, ...extra });
  w.labels = (message) => (message.reply_markup?.inline_keyboard || []).flat().map((b) => b.text);
  w.tap = (message, label) => {
    const b = message.reply_markup.inline_keyboard.flat().find((x) => x.text === label);
    assert.ok(b, `단추 ${label}: ${w.labels(message)}`);
    return said(() => post({ callback_query: { id: 'q', from: { id: TG }, data: b.callback_data, message: { message_id: message.message_id, chat: { id: TG, type: 'private' } } } }));
  };
  w.tick = () => said(() => w.bot.handle(new Request(`${ENV.functionUrl}?action=tick`, { method: 'POST', headers: { [TICK_HEADER]: ENV.tickSecret } })));
  w.due = (id) => w.tasks.find((t) => t.id === id).due?.slice(0, 10) ?? null;
  return w;
}
const three = () => [gtask('tA', '가상 가'), gtask('tB', '가상 나'), gtask('tC', '가상 다')];

// ---- 옮기기 ---------------------------------------------------------------------------------------------------------
test('저녁 알림의 할 일 하나 → "다음주 월요일로" → 바로 옮기고 [원래 날짜로]로 돌린다', async () => {
  const w = await world();
  const alert = await w.tick();
  assert.match(alert.text, /^오늘 마감인데 남은 할 일 1개\n1\. 가상 자료 보내기 \(오늘\)$/);
  w.now = NOW;
  const done = await w.say('다음주 월요일로');
  assert.equal(done.text, '2027년 1월 4일(월)로 옮겼어요 · 가상 자료 보내기');
  assert.deepEqual(w.labels(done), ['원래 날짜로']);
  assert.equal(w.due('tA'), '2027-01-04');
  const back = await w.tap(done, '원래 날짜로');
  assert.equal(back.text, '12월 28일(월)로 옮겼어요 · 가상 자료 보내기');
  assert.equal(w.due('tA'), '2026-12-28');
});

test('할 일 여럿인데 번호가 없으면 되묻고 쓰기 0, 번호 단추를 누르면 그것만 옮긴다', async () => {
  const w = await world({ tasks: three() });
  await w.tick();
  const ask = await w.say('금요일로');
  assert.match(ask.text, /^어느 것을 옮길까요\?/);
  assert.match(ask.text, /1\. 가상 가\n2\. 가상 나\n3\. 가상 다/);
  assert.deepEqual(w.labels(ask), ['1번', '2번', '3번']);
  assert.deepEqual(w.writes, []);
  assert.match((await w.tap(ask, '2번')).text, /^2027년 1월 1일\(금\)로 옮겼어요 · 가상 나$/);
  assert.deepEqual([w.due('tA'), w.due('tB'), w.due('tC')], ['2026-12-28', '2027-01-01', '2026-12-28']);
});

test('번호를 쓰면 그 번호만: 하나 · 여럿 · 없는 번호는 쓰기 0', async () => {
  const w = await world({ tasks: three() });
  await w.tick();
  const none = await w.say('1,4번 내일로');
  assert.match(none.text, /4번은 없어요/);
  assert.deepEqual(w.writes, []);
  await w.say('2번 금요일로');
  assert.equal(w.due('tB'), '2027-01-01');
  // 하나를 옮긴 뒤에도 번호는 처음 목록의 번호다.
  const two = await w.say('1,3번 내일로');
  assert.equal(two.text, '12월 29일(화)로 옮겼어요 · 가상 가\n12월 29일(화)로 옮겼어요 · 가상 다');
  assert.deepEqual(w.labels(two), ['1 원래 날짜로', '3 원래 날짜로']);
  await w.tap(two, '3 원래 날짜로');
  assert.deepEqual([w.due('tA'), w.due('tC')], ['2026-12-29', '2026-12-28']);
});

test('답장이면 그 메시지의 목록(새 목록이 와 있어도), 답장 대상에 할 일이 없으면 쓰기 0', async () => {
  const w = await world({ tasks: three() });
  const first = await w.tick();
  const made = await w.say('할일 내일 가상 라');
  assert.match(made.text, /^할 일 만들었어요/);
  const writes = w.writes.length;
  await w.reply('1번 다음주 월요일로', first);
  assert.equal(w.due('tA'), '2027-01-04');
  // 답장이 아니면 가장 최근 것(방금 만든 할 일)
  assert.match((await w.say('모레로')).text, /^12월 30일\(수\)로 옮겼어요 · 가상 라$/);
  assert.equal(w.writes.length, writes + 2);
  const help = await w.say('명령');
  const no = await w.reply('내일로', help);
  assert.match(no.text, /어디에 넣을까요\?[\s\S]*할일[\s\S]*금요일로/);
  // 다른 방 글을 물고 온 답장·일부만 따온 답장은 대상으로 보지 않는다.
  await w.reply('내일로', first, { external_reply: { origin: {} } });
  assert.equal(w.writes.length, writes + 2);
});

test('번호는 번호가 붙은 가장 최근 목록의 것이다: 번호 없는 할 일이 뒤에 와도 다른 것을 옮기지 않는다', async () => {
  const w = await world({ tasks: three() });
  await w.tick();
  await w.say('할일 내일 가상 라');
  await w.say('1번 금요일로');
  assert.deepEqual([w.due('tA'), w.tasks[3].due.slice(0, 10)], ['2027-01-01', '2026-12-29']);
  // 할일 목록을 새로 열면 그 번호를 따른다(기한 순서라 1번이 달라진다).
  const list = await w.say('할일');
  assert.match(list.text, /1\. 가상 나 /);
  await w.say('1번 모레로');
  assert.equal(w.due('tB'), '2026-12-30');
});

test('하루가 지난 목록은 답장 없이는 쓰지 않는다(쓰기 0), 답장이면 된다', async () => {
  const w = await world();
  const alert = await w.tick();
  w.now = at('2026-12-29', '17:31');
  const old = await w.say('다음주 월요일로');
  assert.match(old.text, /어디에 넣을까요\?[\s\S]*할일/);
  assert.deepEqual(w.writes, []);
  await w.reply('다음주 월요일로', alert);
  assert.equal(w.due('tA'), '2027-01-04');
});

test('목록이 없으면 지금처럼 답하고 쓰는 법 한 줄, 목록을 못 읽으면 옮기지 않는다', async () => {
  const w = await world();
  assert.match((await w.say('내일로')).text, /^어디에 넣을까요\?[\s\S]*\n할 일을 옮기려면/);
  await w.tick();
  w.failFind = true;
  assert.match((await w.say('내일로')).text, /확인하지 못했어요/);
  assert.deepEqual(w.writes, []);
});

test('전달한 글·고친 글·붙여 온 글·파일 설명·제목 있는 글·다른 사람은 쓰기 0', async () => {
  const w = await world();
  const alert = await w.tick();
  await w.say('내일로', { forward_origin: { type: 'hidden_user', date: 1 } });
  await w.reply('내일로', alert, { forward_origin: { type: 'user', date: 1, sender_user: { id: TG } } });
  w.expect = null; // 전달한 글 묻기를 치운다
  await w.say('내일로\n그리고 다른 줄');
  await w.say('다음주 월요일 치과');
  await w.say(undefined, { caption: '내일로', document: { file_id: 'file-000000001', file_name: 'a.txt', file_size: 3 } });
  w.expect = null;
  await w.say('내일로', { from: { id: 5, is_bot: false }, chat: { id: 5, type: 'private' } });
  await w.say('내일로', { chat: { id: -100, type: 'group' } });
  await w.bot.handle(new Request(ENV.functionUrl, { method: 'POST', headers: { [SECRET_HEADER]: ENV.webhookSecret }, body: JSON.stringify({ update_id: 999, edited_message: { message_id: 501, date: 1, from: { id: TG }, chat: { id: TG, type: 'private' }, text: '내일로' } }) }));
  assert.deepEqual(w.writes, []);
});

test('다음 글을 기다리는 중이면 그쪽이 먼저다', async () => {
  const w = await world();
  await w.tick();
  const list = await w.say('할일');
  await w.tap(list, '새 할 일');
  await w.say('내일로');
  assert.deepEqual(w.writes, []);
  assert.equal(w.tasks.at(-1).title, '내일로'); // 물어본 새 할 일의 답으로 갔다
});

test('다음주로: 요일 단추로 되묻고, 고른 날로 옮긴다. 이번 주는 지난 요일을 빼고 보인다', async () => {
  const w = await world();
  await w.tick();
  const ask = await w.say('다음주로');
  assert.match(ask.text, /^다음 주 무슨 요일로 옮길까요\?/);
  assert.deepEqual(w.labels(ask), ['월 1/4', '화 1/5', '수 1/6', '목 1/7', '금 1/8', '토 1/9', '일 1/10']);
  assert.deepEqual(w.writes, []);
  await w.tap(ask, '수 1/6');
  assert.equal(w.due('tA'), '2027-01-06');
  w.now = at('2026-12-31', '09:00'); // 목요일: 목록이 오래됐으니 새로 연다
  await w.say('할일');
  assert.deepEqual(w.labels(await w.say('이번주로')), ['목 12/31', '금 1/1', '토 1/2', '일 1/3']);
  // 여럿이면 요일을 고른 뒤 어느 것인지 묻는다.
  const many = await world({ tasks: three() });
  await many.tick();
  const which = await many.tap(await many.say('다음주로'), '월 1/4');
  assert.match(which.text, /^어느 것을 옮길까요\?/);
  assert.deepEqual(many.writes, []);
  await many.tap(which, '3번');
  assert.deepEqual([many.due('tC'), many.writes.length], ['2027-01-04', 1]);
});

test('이미 끝낸 할 일·없어진 할 일·이미 그 날짜·지난 날짜·못 알아들은 날짜는 쓰기 0', async () => {
  const w = await world();
  await w.tick();
  assert.match((await w.say('오늘로')).text, /^이미 12월 28일\(월\)이에요 · 가상 자료 보내기$/);
  assert.match((await w.say('어제로')).text, /지난 날짜예요/);
  assert.match((await w.say('13/45로')).text, /못 알아들었어요/);
  assert.match((await w.say('내일 15:00로')).text, /날짜만/);
  w.tasks[0].status = 'completed';
  assert.match((await w.say('내일로')).text, /^이미 끝낸 할 일이에요/);
  assert.match((await w.say('끝냄')).text, /^이미 끝낸 할 일이에요/);
  w.tasks = [];
  assert.match((await w.say('내일로')).text, /^찾지 못했어요/);
  assert.deepEqual(w.writes, []);
});

// ---- 끝냄 -----------------------------------------------------------------------------------------------------------
test('끝냄: 번호 하나는 바로(끝냄 취소 단추), 번호 없이 여럿이면 되묻고, 다 끝냄은 확인 단추를 먼저', async () => {
  const w = await world({ tasks: three() });
  await w.tick();
  const one = await w.say('1번 끝냄');
  assert.match(one.text, /^끝냈어요 · 가상 가$/);
  assert.deepEqual(w.labels(one), ['끝냄 취소']);
  const ask = await w.say('끝냄');
  assert.match(ask.text, /^어느 것을 끝낼까요\?\n2\. 가상 나\n3\. 가상 다$/); // 끝낸 것은 빼고 처음 번호 그대로
  assert.equal(w.writes.length, 1);
  const all = await w.say('다 끝냄');
  assert.match(all.text, /^할 일 2개를 모두 끝낼까요\?\n2\. 가상 나\n3\. 가상 다$/);
  assert.equal(w.writes.length, 1);
  await w.tap(all, '모두 끝냄');
  assert.deepEqual(w.tasks.map((t) => t.status), ['completed', 'completed', 'completed']);
  const again = await w.say('다 끝냄');
  assert.match(again.text, /남은 할 일이 없어요/);
});

test('다 끝냄 → [그만]은 쓰기 0', async () => {
  const w = await world({ tasks: three() });
  await w.tick();
  assert.match((await w.tap(await w.say('다 끝냄'), '그만')).text, /^그만뒀어요\. 바뀐 것은 없어요\.$/);
  assert.deepEqual(w.writes, []);
});

// ---- 시각 알림 ------------------------------------------------------------------------------------------------------
test('시각 있는 할 일 알림 → 옮기면 알림도 같은 시각으로 그날에, 원래 날짜로 돌리면 지난 시각이라 닫는다', async () => {
  const w = await world({ now: at('2026-12-28', '15:01'), items: [{ id: ITEM, kind: 'task', task_id: 'tA', at: '2026-12-28T15:00:00+09:00' }] });
  const alert = await w.tick();
  assert.match(alert.text, /^할 일 · 가상 자료 보내기$/);
  w.items = []; // 보낸 예약은 기다리는 목록에 없다
  const moved = await w.say('다음주 월요일로');
  assert.deepEqual(w.alarms, [{ id: ITEM, at: '2027-01-04T15:00:00+09:00' }]);
  await w.tap(moved, '원래 날짜로');
  assert.deepEqual(w.alarms.at(-1), { id: ITEM, state: 'cancelled' });
});

test('목록에서 옮긴 할 일에 기다리는 시각 알림이 있으면 함께 옮긴다. 없으면 알림 쓰기 0', async () => {
  const w = await world({ tasks: three(), items: [{ id: ITEM, kind: 'task', task_id: 'tB', at: '2026-12-28T21:00:00+09:00' }] });
  await w.tick();
  await w.say('1번 내일로');
  assert.deepEqual(w.alarms, []);
  await w.say('2번 내일로');
  assert.deepEqual(w.alarms, [{ id: ITEM, at: '2026-12-29T21:00:00+09:00' }]);
});

test('여럿 가운데 하나만 실패하면 줄마다 따로 알린다', async () => {
  const w = await world({ tasks: three() });
  await w.tick();
  w.failPatch = (id) => id === 'tB';
  const r = await w.say('1,2번 내일로');
  assert.match(r.text, /^12월 29일\(화\)로 옮겼어요 · 가상 가\n2번: /);
  assert.equal(w.due('tB'), '2026-12-28');
});

// ---- 보관·로그 ------------------------------------------------------------------------------------------------------
test('자리표에는 할 일 번호만(제목·글 없음), 로그에도 제목·친 글이 없다', async () => {
  const w = await world({ tasks: three() });
  await w.tick();
  await w.say('다음주 월요일로');
  await w.say('2번 다음주 월요일로');
  const saved = JSON.stringify([...w.messages.values()]);
  assert.match(saved, /tB/);
  assert.doesNotMatch(saved, /가상/);
  assert.doesNotMatch(JSON.stringify([...w.buttons.values()]), /가상/);
  assert.doesNotMatch(w.logs.join('\n'), /가상|월요일/);
});

test('정적: 가장 최근 목록 자리(0번)는 운영 함수가 받는 번호다', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261226000000_tg_bot_db.sql', import.meta.url), 'utf8');
  const fn = sql.slice(sql.indexOf('create function public.app_tg_bot_message_save'), sql.indexOf('create function public.app_tg_bot_message_find'));
  assert.match(fn, /p_message_id < 0/);
  assert.match(fn, /octet_length\(p_record::text\) > 1024/);
});
