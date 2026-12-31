// TGBOT 통합(갈래 side/tg-bot-integration 전용): 여덟 갈래를 합친 뒤 가짜 텔레그램·가짜 Supabase로
// 명령마다 한 번씩 웹훅 → 문지기 → 기능 → 답 보내기까지 끝까지 도는지 본다. 지어낸 자료만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createTgBot, sessionKeyOf, seal, refreshScope, SECRET_HEADER, TICK_HEADER, SERVER_FNS } from '../supabase/functions/_shared/tg-bot/core.mjs';
import * as commands from '../supabase/functions/_shared/tg-bot/commands.mjs';
import { FEATURES } from '../supabase/functions/_shared/tg-bot/registry.mjs';
import * as engine from '../supabase/functions/_shared/tg-bot/alert-engine.mjs';

const SB = 'https://project.example';
const WS = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const REC = '33333333-3333-4333-8333-333333333333';
const V1 = '2026-12-24T00:00:00.000000+00:00';
const TG = 700001;
const KEY = 'ab'.repeat(32);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const DELEGATED = `${b64({ alg: 'none' })}.${b64({ sub: USER, role: 'authenticated', client_id: 'bot-client' })}.sig-sig-sig`;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ENV = { supabaseUrl: SB, anonKey: 'anon', serviceKey: 'service-key', botToken: '1:tok', webhookSecret: 'webhook-secret-0123456789', sessionKey: KEY, tickSecret: 'tick-secret-0123456789abcdef', oauthClientId: 'bot-client', oauthClientSecret: '', botUsername: 'gasang_bot', appUrl: 'https://app.example/work/app/', functionUrl: `${SB}/functions/v1/tg-bot` };

async function world() {
  const key = await sessionKeyOf(KEY);
  const w = { args: [], calls: [], sent: [], logs: [], buttons: new Map(), expect: null, holds: new Map(), messages: new Map(), creates: new Set(), updates: new Set(), n: 0, mid: 9000, outside: [] };
  const row = (extra = {}) => ({ id: REC, title: '가상회의 준비', name: '가상지부', date: '2026-12-20', day: '2026-12-20', text: '가상 자료', version: V1, ...extra });
  const db = {
    app_tg_bot_link_find: () => ({ status: 'ok', workspace_id: WS, user_id: USER }),
    app_tg_bot_update_claim: (a) => (w.updates.has(a.p_update_id) ? { status: 'DUPLICATE' } : (w.updates.add(a.p_update_id), { status: 'ok' })),
    app_tg_bot_update_done: () => ({ status: 'ok' }),
    app_tg_bot_create_claim: (a) => (w.creates.has(a.p_message_id) ? { status: 'DUPLICATE' } : (w.creates.add(a.p_message_id), { status: 'ok' })),
    app_tg_bot_create_release: () => ({ status: 'ok' }),
    app_tg_bot_key_take: async () => ({ status: 'ok', lock: '44444444-4444-4444-8444-444444444444', refresh_ct: await seal(key, refreshScope(WS), 'refresh') }),
    app_tg_bot_key_save: () => ({ status: 'ok' }),
    app_tg_bot_key_release: () => ({ status: 'ok' }),
    app_tg_bot_key_broken: () => ({ status: 'ok' }),
    app_tg_bot_buttons_make: (a) => { for (const b of a.p_buttons) w.buttons.set(b.key_hash, { ...b, used: false }); return { status: 'ok', count: a.p_buttons.length }; },
    app_tg_bot_button_use: (a) => { const b = w.buttons.get(a.p_key_hash); if (!b) return { status: 'NONE' }; if (b.used && !b.reuse) return { status: 'USED' }; b.used = true; return { status: 'ok', workspace_id: WS, user_id: USER, action: b.action, data: b.data, reuse: b.reuse }; },
    app_tg_bot_expect_set: (a) => { w.expect = { action: a.p_action, data: a.p_data }; return { status: 'ok' }; },
    app_tg_bot_expect_take: () => { const e = w.expect; w.expect = null; return e ? { status: 'ok', ...e } : { status: 'NONE' }; },
    app_tg_bot_expect_clear: () => { w.expect = null; return { status: 'ok' }; },
    app_tg_bot_hold_put: (a) => { const id = `55555555-5555-4555-8555-${String(++w.n).padStart(12, '0')}`; w.holds.set(id, a.p_body); return { status: 'ok', hold_id: id }; },
    app_tg_bot_hold_take: (a) => { const body = w.holds.get(a.p_hold_id); if (!a.p_keep) w.holds.delete(a.p_hold_id); return body ? { status: 'ok', body } : { status: 'NONE' }; },
    app_tg_bot_message_save: (a) => { w.messages.set(a.p_message_id, a.p_record); return { status: 'ok' }; },
    app_tg_bot_message_find: (a) => (w.messages.has(a.p_message_id) ? { status: 'ok', record: w.messages.get(a.p_message_id) } : { status: 'NONE' }),
    app_tg_bot_links_active: () => [{ workspace_id: WS, user_id: USER, tg_chat_id: TG }],
    app_tg_bot_alerts_wake: () => [WS],
  };
  const tool = (name, args) => {
    if (name === 'tgb_names_find') return { result: { ok: true, kind: args.kind, exact: [{ id: REC, name: args.query, day: '2026-12-20' }], near: [], more: false } };
    if (name === 'tgb_recent_targets') return { result: { ok: true, orgs: [{ id: REC, name: '가상지부' }], businesses: [{ id: REC, name: '가상사업' }], plants: [{ id: REC, name: '가상나무' }] } };
    if (name === 'tgb_google_gate') return { result: { ok: true, mode: args.mode, user_id: USER, workspace_id: WS } };
    if (name === 'tgb_habits_week') return { result: { ok: true, from: '2026-12-21', to: '2026-12-27', tracks: [{ id: REC, name: '근력', title: '근력', shape: 'check', kind: 'check' }], checks: [], entries: [] } };
    if (name === 'web2_record_get') return { untrusted_text: true, records: [row({ type: args.kind, body: '가상 본문' })] };
    if (name === 'tgb_reading_add') return { result: { ok: true, kind: 'reading', id: REC, version: V1, action: 'create', created: true, title: null, site: 'news.example.com', memo_added: null } };
    const kind = { web2_note_create: 'note', web2_update_create: 'update', web2_org_record_add: 'org_record', web2_business_record_add: 'business_record', web2_work_line_add: 'work' }[name] || 'note';
    return { result: { ok: true, kind, id: REC, version: V1, day: '2026-12-24', action: 'create', items: [], records: [], rows: [], folders: [], files: [], notes: [], habits: [], plants: [], alerts: [], list: [], due: [], settings: {}, total: 0 } };
  };
  w.fetch = async (url, init = {}) => {
    const u = String(url);
    const auth = (init.headers || {}).Authorization || '';
    const body = typeof init.body === 'string' ? init.body : null;
    const call = { url: u, auth, service: auth === 'Bearer service-key' };
    w.calls.push(call);
    if (u.startsWith('https://api.telegram.org/')) {
      const method = u.split('/').pop();
      w.sent.push({ method, ...(body ? JSON.parse(body) : {}) });
      return json({ ok: true, result: method === 'sendMessage' ? { message_id: ++w.mid } : true });
    }
    if (u === `${SB}/auth/v1/oauth/token`) return json({ access_token: DELEGATED, refresh_token: 'refresh', expires_in: 3600 });
    const rpc = /\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u);
    if (rpc) {
      const args = JSON.parse(body || '{}');
      call.rpc = rpc[1];
      if (call.service) { call.known = SERVER_FNS.includes(rpc[1]); return db[rpc[1]] ? json(await db[rpc[1]](args)) : json({ message: 'no function' }, 404); }
      if (rpc[1] === 'app_mcp_write') { call.tool = args.p_tool; w.args.push({ tool: args.p_tool, args: args.p_args || {} }); return json(tool(args.p_tool, args.p_args || {})); }
      return json({ records: [row()], truncated: false });
    }
    if (u.startsWith(`${SB}/rest/v1/`)) return json([]); // 구글·드라이브 연결 줄 없음(연결 전 상태)
    w.outside.push(u.split('?')[0]);
    return json({ error: 'not connected' }, 401);
  };
  // 기능 모듈이 전역 fetch로 바깥(구글)을 부르는 길도 가짜로 막는다 — 시험이 실제 망에 나가지 않게.
  globalThis.fetch = w.fetch;
  w.bot = createTgBot({ env: ENV, fetchImpl: w.fetch, now: () => new Date('2026-12-24T01:00:00Z'), commands, features: FEATURES, engine, log: (code, detail) => w.logs.push({ code, ...detail }), sleep: async () => {} });
  return w;
}
let uid = 1000;
let mid = 500;
const hook = (update) => new Request(`${SB}/functions/v1/tg-bot`, { method: 'POST', headers: { [SECRET_HEADER]: ENV.webhookSecret }, body: JSON.stringify({ update_id: ++uid, ...update }) });
const msg = (text, extra = {}) => ({ message_id: ++mid, date: 1, from: { id: TG, is_bot: false }, chat: { id: TG, type: 'private' }, text, ...extra });

// 명령마다 보낼 글(설계 2절의 예). 지어낸 이름만.
const LINES = {
  노트: '노트 가상회의 준비\n자료 챙기기', 조직: '조직 가상지부\n오늘 간담회', 사업: '사업 가상사업\n진행 내용', 보고: '보고 가상회의\n결과', 할일: '할일 내일 자료 보내기', 일정: '일정 12/28 14:00 가상회의 @회의실',
  오늘한일: '오늘 한 일 자료 정리함', 잊지말기: '잊지말기 전화 다시 하기', 가족: '가족', 오늘: '오늘', 내일: '내일', 이번주: '이번주', 찾기: '찾기 가상회의', 교섭: '교섭 가상지부', 원장: '원장 합의', 하루: '하루 12/20',
  통화: '통화', 녹음: '녹음', 텔레: '텔레 간담회', 명령: '명령', 폴더: '폴더', 파일: '파일 가상', 노트목록: '노트목록', 열기: '열기 가상회의 준비', 근력: '근력', 음주: '음주 조금', 달리기: '달리기 5.2', 식사: '식사 점심',
  습관: '습관', 알림: '알림 15:00 전화하기', 알림설정: '알림설정', 약속: '약속', 한장: '한장 가상지부', 저장: '저장 https://news.example/a1\n나중에 읽기',
};
const BAD_LOGS = new Set(['handle_failed', 'command_failed', 'action_failed', 'webhook_failed', 'buttons_failed', 'db_failed']);
const report = [];
const realFetch = globalThis.fetch;
test.after(() => { globalThis.fetch = realFetch; });

test('통합: 등록된 명령이 모두 명령 규칙에 있고, 이름이 겹치지 않는다', () => {
  const known = new Set(commands.COMMANDS.map((c) => c.name)); known.add('옛명령'); // 이름이 바뀐 명령(일지·메모)의 안내
  const owner = new Map();
  const dup = []; const unknown = [];
  for (const f of FEATURES) for (const name of Object.keys(f.commands || {})) { if (owner.has(name)) dup.push(name); owner.set(name, f.id); if (!known.has(name)) unknown.push(`${name}(${f.id})`); }
  assert.deepEqual(dup, []);
  assert.deepEqual(unknown, [], '기능이 등록한 명령은 모두 명령 규칙(COMMANDS)에 있어 글로 닿는다');
  report.push(`명령 ${owner.size}개, 겹침 0. 명령 규칙에 없어 글로는 닿지 않는 이름: ${unknown.join(', ') || '없음'}`);
  for (const name of Object.keys(LINES)) assert.ok(owner.has(name), `${name} 명령을 맡은 기능이 있다`);
});

for (const [name, line] of Object.entries(LINES)) {
  test(`통합: '${name}' 한 번 — 웹훅에서 답까지`, async () => {
    const w = await world();
    const res = await w.bot.handle(hook({ message: msg(line) }));
    assert.equal(res.status, 200);
    const bad = w.logs.filter((l) => BAD_LOGS.has(l.code));
    const texts = w.sent.filter((s) => s.method === 'sendMessage' || s.method === 'sendDocument').map((s) => String(s.text || ''));
    const tools = [...new Set(w.calls.filter((c) => c.rpc && !c.service).map((c) => c.tool || c.rpc))];
    report.push(`${name}: ${bad.length ? `실패 로그 ${bad.map((l) => l.code).join(',')}` : '끝까지 돎'} · 답 "${(texts[0] || '(답 없음)').split('\n')[0].slice(0, 46)}" · 부른 도구 ${tools.join(',') || '없음'}${w.outside.length ? ` · 바깥 ${[...new Set(w.outside)].length}곳` : ''}`);
    assert.deepEqual(bad, [], JSON.stringify(bad));
    // 구글·드라이브 연결 줄이 없는 상태다: Supabase와 텔레그램 말고는 어디도 부르지 않아야 한다(가짜 fetch가 바깥 주소로 불리면 실패).
    assert.deepEqual(w.outside, [], `바깥 호출 ${w.outside.join(', ')}`);
    assert.ok(texts.length >= 1, '답을 하나는 보낸다');
    assert.ok(w.logs.some((l) => l.code === 'handled' && l.kind === 'command'), '명령으로 처리됐다');
    // 서버 키는 봇 상태 함수(고정 목록 + 구글·드라이브 연결 읽기)에만 쓰였다.
    for (const c of w.calls.filter((x) => x.service && x.rpc)) assert.ok(c.known, `서버 키로 부른 함수 ${c.rpc}`);
    for (const c of w.calls.filter((x) => x.rpc && /^app_mcp_/.test(x.rpc))) assert.equal(c.auth, `Bearer ${DELEGATED}`);
    // 텔레그램에 보낸 단추 값은 뜻 없는 값뿐.
    for (const s of w.sent) for (const b of ((s.reply_markup && s.reply_markup.inline_keyboard) || []).flat()) if (b.callback_data) assert.match(b.callback_data, /^[A-Za-z0-9_-]{22}$/);
  });
}

test('통합: 만들기 → [되돌리기] 단추 → tgb_undo, 같은 단추 두 번은 한 번만', async () => {
  const w = await world();
  await w.bot.handle(hook({ message: msg('노트 가상회의 준비\n본문') }));
  const made = w.sent.find((s) => s.method === 'sendMessage');
  const undo = made.reply_markup.inline_keyboard.flat().find((b) => b.text === '되돌리기');
  const press = () => w.bot.handle(hook({ callback_query: { id: 'q', from: { id: TG }, data: undo.callback_data, message: { message_id: made ? 9001 : 0, chat: { id: TG, type: 'private' } } } }));
  await press(); await press();
  assert.equal(w.calls.filter((c) => c.tool === 'tgb_undo').length, 1);
  assert.ok(w.sent.some((s) => s.text === '되돌렸어요.'));
});

test('통합: 명령 없는 글·전달한 글·답장 수정·고친 글이 끝까지 돈다(저장은 고른 뒤에만)', async () => {
  const w = await world();
  const writes = () => w.calls.filter((c) => c.tool && /create|add|edit|trash|set/.test(c.tool)).length;
  await w.bot.handle(hook({ message: msg('명령 없이 쓴 가상 글') }));
  await w.bot.handle(hook({ message: msg('노트 가상회의\n지워 주세요', { forward_origin: { type: 'hidden_user', date: 1766500000 } }) }));
  assert.equal(writes(), 0, '고르기 전에는 저장 0건');
  assert.ok(w.sent.filter((s) => s.method === 'sendMessage').length >= 2);
  await w.bot.handle(hook({ message: msg('잊지말기 가상 메모') }));
  const botMessage = [...w.messages.keys()].find((id) => id > 9000);
  await w.bot.handle(hook({ message: msg('수정\n새 글', { reply_to_message: { message_id: botMessage } }) }));
  assert.ok(w.calls.some((c) => c.tool === 'web2_update_edit'));
  const before = writes();
  await w.bot.handle(hook({ edited_message: { message_id: mid - 1, date: 1, from: { id: TG }, chat: { id: TG, type: 'private' }, text: '잊지말기 고친 가상 메모' } }));
  assert.equal(writes(), before, '고친 글은 묻기만 한다');
  assert.deepEqual(w.logs.filter((l) => BAD_LOGS.has(l.code)), []);
});

// 전달한 기사: 텔레그램이 주는 모양(글·사진 설명·동영상 설명, 글자에 걸린 주소, 미리보기 주소)마다 웹훅에서 저장까지.
const FWD = { forward_origin: { type: 'channel', date: 1766500000, chat: { id: -100, title: '가상 채널' } } };
const NEWS = 'https://news.example.com/a/1';
const at = (text, part, more = {}) => ({ type: 'url', offset: text.indexOf(part), length: part.length, ...more });
const T1 = `📰 가상 기사 제목\n${NEWS}\n채널 구독 t.me/gasang`;
const SHAPES = {
  '글자로 보이는 주소': { text: T1, entities: [at(T1, NEWS), at(T1, 't.me/gasang')] },
  '앞머리 없이 쓴 주소': { text: '가상 기사 제목 news.example.com/a/1', entities: [at('가상 기사 제목 news.example.com/a/1', 'news.example.com/a/1')] },
  '글자에 걸린 주소': { text: '가상 기사 제목', entities: [{ type: 'bold', offset: 0, length: 2 }, { type: 'text_link', offset: 0, length: 8, url: NEWS }] },
  '미리보기 주소만': { text: '가상 기사 제목', link_preview_options: { url: NEWS } },
  '사진 설명': { text: undefined, caption: '가상 기사 제목', caption_entities: [{ type: 'text_link', offset: 0, length: 8, url: NEWS }], photo: [{ file_id: 'photo-file-0001', file_size: 10 }] },
  '동영상 설명': { text: undefined, caption: `가상 기사 제목\n${NEWS}`, caption_entities: [at(`가상 기사 제목\n${NEWS}`, NEWS)], video: { file_id: 'video-file-0001' } },
};
const lastAsk = (w) => w.sent.filter((s) => s.method === 'sendMessage').at(-1);
const buttonsOf = (s) => ((s.reply_markup && s.reply_markup.inline_keyboard) || []).flat();
const tap = (w, b) => w.bot.handle(hook({ callback_query: { id: 'q', from: { id: TG }, data: b.callback_data, message: { message_id: w.mid, chat: { id: TG, type: 'private' } } } }));
const adds = (w) => w.args.filter((c) => c.tool === 'tgb_reading_add').map((c) => c.args);

for (const [shape, part] of Object.entries(SHAPES)) {
  test(`통합: 기사 전달(${shape}) → [저장한 글] → 두 번 눌러도 한 번만 저장`, async () => {
    const w = await world();
    await w.bot.handle(hook({ message: msg(part.text, { ...FWD, ...part }) }));
    const save = buttonsOf(lastAsk(w)).find((b) => b.text === '저장한 글');
    assert.ok(save, '단추가 나온다');
    assert.equal(adds(w).length, 0, '고르기 전 저장 0건');
    await tap(w, save); await tap(w, save);
    assert.deepEqual(adds(w), [{ url: NEWS }]);
    assert.match(w.sent.filter((s) => s.method === 'sendMessage').at(-1).text, /^저장한 글에 넣었어요 · /);
    assert.deepEqual(w.outside, [], '받은 주소를 서버가 열지 않는다');
    assert.deepEqual(w.logs.filter((l) => BAD_LOGS.has(l.code)), []);
  });
}

// [열기]가 홈으로 가지 않고 그 기록으로 간다(2026-12-26 사용자 요청). 앱이 알아듣는지는 tests/phone-reopen.test.mjs, 눌러 보는 것은 bot-open-target.spec.mjs.
test('통합: 만들고 나온 [열기]는 모두 그 기록의 주소다 — 앱 첫 화면으로 가는 것이 없다', async () => {
  const APP = 'https://app.example/work/app/';
  const openOf = (w) => buttonsOf(lastAsk(w)).find((b) => b.text === '열기')?.url;
  for (const [line, want] of [
    ['노트 가상회의 준비\n본문', `?view=basket&note=${REC}`], ['잊지 말기 가상 메모', `?view=basket&note=${REC}`],
    ['조직 가상지부\n가상 간담회', `?view=team&org=${REC}&rec=${REC}`],
    ['오늘 한 일 자료 정리함', '?view=home&day=2026-12-24'], ['저장 https://news.example.com/a/1', `?view=reading&rec=${REC}`],
  ]) {
    const w = await world();
    await w.bot.handle(hook({ message: msg(line) }));
    assert.equal(openOf(w), APP + want, line);
  }
  // 전달한 글을 넣은 답, 답장으로 고친 답도 같다.
  for (const [label, want] of [['잊지 말기', `?view=basket&note=${REC}`], ['노트', `?view=basket&note=${REC}`], ['저장한 글', `?view=reading&rec=${REC}`]]) {
    const w = await world();
    await w.bot.handle(hook({ message: msg(T1, { ...FWD, ...SHAPES['글자로 보이는 주소'] }) }));
    await tap(w, buttonsOf(lastAsk(w)).find((b) => b.text === label));
    assert.equal(openOf(w), APP + want, label);
  }
  const org = await world();
  await org.bot.handle(hook({ message: msg('가상 글', FWD) }));
  await tap(org, buttonsOf(lastAsk(org)).find((b) => b.text === '조직'));
  await tap(org, buttonsOf(lastAsk(org)).find((b) => b.text === '가상지부'));
  assert.equal(openOf(org), `${APP}?view=team&org=${REC}&rec=${REC}`);
  for (const [line, want] of [['조직 가상지부\n가상 간담회', `?view=team&rec=${REC}`]]) {
    const w = await world();
    await w.bot.handle(hook({ message: msg(line) }));
    await w.bot.handle(hook({ message: msg('수정\n새 글', { reply_to_message: { message_id: w.mid } }) }));
    assert.equal(openOf(w), APP + want, `수정: ${line}`);
  }
});
test('정적: [열기] 주소는 open-path.mjs에서 만든다 — 기능 파일이 앱 첫 화면이나 손으로 쓴 주소를 싣지 않는다', () => {
  const dir = new URL('../supabase/functions/_shared/tg-bot/', import.meta.url);
  const allowed = { 'core.mjs': ['?view=settings&pane='], 'alert-engine.mjs': ['?view=basket'], 'features/reports.mjs': ['?view=meetings', '?view=meetings&meeting='], 'open-path.mjs': ['?view='] };
  for (const name of readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.mjs'))) {
    const code = readFileSync(new URL(name, dir), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /[aA]ppUrl\((?:ctx, )?''\)/, name);
    for (const [found] of code.matchAll(/\?view=[a-z]*(?:&[a-z]+=)*/g)) assert.ok(allowed[name]?.includes(found), `${name}: ${found}`);
  }
});

test('정적: 서버 함수가 보내는 내 프로필·설정 주소는 그 화면에 있는 장을 적는다(요청 5505번 — 옛 자리·장 없는 첫 화면으로 보내지 않는다)', () => {
  const root = new URL('../supabase/functions/', import.meta.url);
  const router = readFileSync(new URL('../app/app-router.js', import.meta.url), 'utf8');
  const panes = (view) => [...new RegExp(`${view}:\\{param:'pane',values:\\[([^\\]]+)\\]`).exec(router)[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  const known = { profile: panes('profile'), settings: panes('settings') };
  const found = [];
  for (const name of readdirSync(root, { recursive: true }).map(String).filter((f) => /\.(mjs|js|ts)$/.test(f))) {
    const code = readFileSync(new URL(name, root), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    assert.doesNotMatch(code, /내 프로필 ?[>›]/, `${name}: 옮긴 장의 옛 이름`);
    assert.doesNotMatch(code, /searchParams\.set\('view', ?'(profile|settings)'\)/, `${name}: 주소는 한 글로 적는다`);
    for (const [, view, pane] of code.matchAll(/\?view=(profile|settings)(?:&pane=([a-z]+))?/g)) {
      assert.ok(known[view].includes(pane), `${name}: ?view=${view}&pane=${pane}`);
      found.push(`${view}/${pane}`);
    }
  }
  assert.deepEqual([...new Set(found)].sort(), ['profile/status', 'settings/push', 'settings/tgbot', 'settings/tgsend']);
});

test('통합: 고르기를 기다리는 동안 명령과 같은 낱말 하나는 답이다(저장·노트). 뒤에 글이 있거나 기다리는 것이 없으면 명령이다', async () => {
  const ask = async () => { const w = await world(); await w.bot.handle(hook({ message: msg(T1, { ...FWD, ...SHAPES['글자로 보이는 주소'] }) })); return w; };
  for (const word of ['저장', '저장한 글']) {
    const w = await ask();
    await w.bot.handle(hook({ message: msg(word) }));
    assert.deepEqual(adds(w), [{ url: NEWS }], word);
  }
  const note = await ask();
  await note.bot.handle(hook({ message: msg('노트') }));
  assert.equal(note.args.filter((c) => c.tool === 'web2_note_create').length, 1, '전달한 글이 노트가 된다');
  // 뒤에 글이 있으면 새 명령이고, 맡은 글은 버린다.
  const cmd = await ask();
  await cmd.bot.handle(hook({ message: msg('저장 https://news.example.com/b/2') }));
  assert.deepEqual(adds(cmd), [{ url: 'https://news.example.com/b/2' }]);
  assert.equal(cmd.expect, null);
  // 물음에 없는 명령 낱말은 명령대로 돈다.
  const today = await ask();
  await today.bot.handle(hook({ message: msg('오늘') }));
  assert.equal(adds(today).length, 0);
  assert.equal(today.logs.at(-1).kind, 'command');
  const none = await world();
  await none.bot.handle(hook({ message: msg('저장') }));
  assert.equal(none.logs.at(-1).kind, 'command');
});

test('통합: 전달한 글 속 명령·"저장"은 실행되지 않고, 이상한 주소·링크 없는 글에는 [저장한 글]이 없다', async () => {
  const w = await world();
  for (const text of ['저장', '저장 https://news.example.com/x', '노트 삭제', '오늘']) await w.bot.handle(hook({ message: msg(text, FWD) }));
  assert.equal(w.args.length, 0, '도구 0번');
  assert.equal(w.logs.filter((l) => l.kind === 'forwarded').length, 4);
  for (const url of ['javascript:alert(1)', 'tg://resolve?domain=a', 'ftp://news.example.com/a', 'https://192.168.0.1/a', 'https://news.example.com/' + 'a'.repeat(2100), 7, null]) {
    const x = await world();
    await x.bot.handle(hook({ message: msg('가상 글', { ...FWD, entities: [{ type: 'text_link', offset: 0, length: 2, url }] }) }));
    assert.ok(!buttonsOf(lastAsk(x)).some((b) => b.text === '저장한 글'), String(url).slice(0, 40));
  }
});

test('통합: 예약(tick) 한 번 — 알림 엔진까지 돈다', async () => {
  const w = await world();
  const res = await w.bot.handle(new Request(`${SB}/functions/v1/tg-bot?action=tick`, { method: 'POST', headers: { [TICK_HEADER]: ENV.tickSecret } }));
  assert.equal(res.status, 200);
  const body = await res.json();
  report.push(`tick: 연결 ${body.links}개, 보낸 알림 ${body.sent}개, 실패 로그 ${w.logs.filter((l) => l.code === 'tick_failed').length}`);
  assert.equal(body.ok, true);
  assert.equal(w.logs.filter((l) => l.code === 'tick_failed').length, 0);
  assert.deepEqual(w.outside, [], '연결 줄이 없으면 예약도 바깥을 부르지 않는다');
});

test('통합: 결과 표', () => { console.log(`\n=== 통합 결과 ===\n${report.join('\n')}\n`); });
