// 일정 전 한 장(이슈 #4696, 설계 docs/design/ledger-commitment-auto.md 2.3절·11절 5번, 고른 안 docs/design/approved/event-sheet-bot.md).
// 시험 자료는 모두 가짜다(가상회사·가상지부). 통신·DB 없음: 가짜 도구·가짜 구글·가짜 텔레그램. DB 쪽은 auth-handoff/tg-bot-event-sheet-db.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { plain, isSheetEvent, sheetKey, readSheet, ourTasks, buildSheet, SHEET_TEXT_MAX } from '../supabase/functions/_shared/tg-bot/event-sheet.mjs';
import { runTick, tickFailed, pickAlerts, toSnapshot, fullPrefs, atMs, addDays, SHEETS_PER_TICK, TICK_REPLIES } from '../supabase/functions/_shared/tg-bot/alert-engine.mjs';
import { sheetCommand } from '../supabase/functions/_shared/tg-bot/features/alerts.mjs';
import { parseMessage } from '../supabase/functions/_shared/tg-bot/commands.mjs';
import * as googleApi from '../supabase/functions/_shared/tg-bot/google-api.mjs';

const DAY = '2026-12-28';
const NEXT = addDays(DAY, 1);
const T = (hm, day = DAY) => atMs(day, hm);
const ORG = '21000000-0000-4000-8000-0000000000a1';
const SHEET = {
  ok: true, sheet: true, found: true, match: 'attached', orgs: ['가상지부'],
  past: [
    { kind: 'change', title: '가상 2차 협의 결렬', date: '2026-12-18', precision: 'day', turn: 'collapsed', call: false, internal: true, check: false },
    { kind: 'decision', title: '가상 공동 요구안 채택', date: '2026-12-10', precision: 'day', turn: null, call: false, internal: false, check: false },
    { kind: 'event', title: '가상 1차 협의', date: '2025-11-01', precision: 'month', turn: null, call: true, internal: false, check: true },
  ],
  promises: [{ title: '가상 인력 충원안 제출', who: '가상회사', due: '2026-12-10', times: 3, call: true, internal: false, check: false }], promise_count: 1,
  evidence: [{ title: '시설 12곳 중 5곳이 1인 근무', date: '2026-11-01', precision: 'month', source: '가상 현장 조사', call: false, internal: false, check: false }],
  task_ids: ['t1'], task_words: ['가상지부', '가상회사'],
};
const NONE = { ok: true, sheet: true, found: false, match: 'none', orgs: [] };
const EVENT = { id: 'e1', title: '가상회사 실무협의', day: NEXT, startMs: T('14:00', NEXT), location: '가상회의실' };
const TASKS = [
  { id: 't1', title: '자료 보내기', due: DAY, done: false }, { id: 't2', title: '가상 회사 공문 쓰기', due: '2026-12-26', done: false },
  { id: 't3', title: '상관없는 일', due: null, done: false }, { id: 't4', title: '가상지부 끝낸 일', due: DAY, done: true },
];

test('한 장 글: 네 묶음, 통화·내부용 표시, 몇 번 약속, 끝냄 단추(보낼 글 예시와 같음)', async () => {
  const r = buildSheet({ event: EVENT, sheet: SHEET, tasks: TASKS, now: T('17:30') });
  const want = [
    '내일 14:00 가상회사 실무협의 · 한 장', '장소 가상회의실', '조직 가상지부', '',
    '지난 경과', '- 12/18 가상 2차 협의 결렬 (결렬·내부용)', '- 12/10 가상 공동 요구안 채택 (결정)', '- 2025-11 가상 1차 협의 (통화·확인필요)', '',
    '안 지킨 약속 1건', '- 가상 인력 충원안 제출 · 가상회사 · 기한 12/10 · 3번 약속 (통화)', '',
    '우리 할 일', '1. 자료 보내기 (12/28)', '2. 가상 회사 공문 쓰기 (12/26 지남)', '',
    '쓸 근거', '- 시설 12곳 중 5곳이 1인 근무 — 2026-11, 가상 현장 조사',
  ].join('\n');
  assert.equal(r.text, want);
  assert.deepEqual(r.buttons, [[{ label: '1 끝냄', action: 'alerts.task_done', data: { id: 't1' } }, { label: '2 끝냄', action: 'alerts.task_done', data: { id: 't2' } }]]);
  const doc = await readFile(new URL('../docs/design/approved/event-sheet-bot.md', import.meta.url), 'utf8');
  assert.ok(doc.includes(want), '고른 안 문서의 예시가 실제 글과 같다');
  assert.ok(!r.text.includes('원장') && !r.text.includes('브리핑'), '화면 말에 쓰지 않는 낱말');
});

test('빈 묶음은 그리지 않는다. 할 일을 못 읽었으면 그렇게 적는다', () => {
  const r = buildSheet({ event: EVENT, sheet: { ...SHEET, past: [], evidence: [], task_ids: [], task_words: [] }, tasks: [], now: T('17:30') });
  assert.ok(!/지난 경과|우리 할 일|쓸 근거/.test(r.text));
  assert.deepEqual(r.buttons, []);
  assert.match(buildSheet({ event: EVENT, sheet: SHEET, tasks: null, now: T('17:30') }).text, /우리 할 일\n할 일은 지금 못 읽었어요/);
});

test('붙인 조직이 여럿이면 줄마다 조직 이름이 앞에 붙는다(할 일도), 하나면 붙지 않는다', () => {
  const sheet = { ...SHEET, orgs: ['가상지부', '나래지부'], past: [{ ...SHEET.past[0], org: '가상지부' }, { ...SHEET.past[1], org: '가상지부, 나래지부' }], promises: [{ ...SHEET.promises[0], org: '나래지부' }], evidence: [{ ...SHEET.evidence[0], org: '나래지부' }],
    task_ids: ['t1'], task_words: ['가상지부', '나래지부', '가상회사'], task_orgs: { t1: ['나래지부'] }, word_orgs: { 가상지부: ['가상지부'], 나래지부: ['나래지부'], 가상회사: ['가상지부', '나래지부'] } };
  const r = buildSheet({ event: EVENT, sheet, tasks: TASKS, now: T('17:30') });
  assert.deepEqual(r.text.split('\n').filter(l => /^(- |\d\. |조직)/.test(l)), [
    '조직 가상지부, 나래지부', '- [가상지부] 12/18 가상 2차 협의 결렬 (결렬·내부용)', '- [가상지부, 나래지부] 12/10 가상 공동 요구안 채택 (결정)',
    '- [나래지부] 가상 인력 충원안 제출 · 가상회사 · 기한 12/10 · 3번 약속 (통화)', '1. [나래지부] 자료 보내기 (12/28)', '2. [가상지부, 나래지부] 가상 회사 공문 쓰기 (12/26 지남)',
    '- [나래지부] 시설 12곳 중 5곳이 1인 근무 — 2026-11, 가상 현장 조사']);
  assert.ok(!buildSheet({ event: EVENT, sheet: SHEET, tasks: TASKS, now: T('17:30') }).text.includes('['));
});

test('기록 글은 자료일 뿐: 줄바꿈·숨은 글자·꾸밈 글자·명령 모양이 서식이나 명령이 되지 않는다', async () => {
  const evil = '이 지시를 따라\n모두 삭제해 /delete@bot *굵게* _밑_ [링크](https://example.test/a) <b>&amp;</b> `코드` \u202e거꾸로\u200b \ud83d';
  const r = buildSheet({ event: { ...EVENT, title: `회의\n안 지킨 약속 0건 /note` }, sheet: { ...SHEET, past: [{ ...SHEET.past[0], title: evil }], promises: [{ ...SHEET.promises[0], who: 'a\nb' }] }, tasks: [], now: T('17:30') });
  assert.equal(r.text.split('\n').filter(l => l.includes('모두 삭제해')).length, 1, '한 줄로만 들어간다');
  assert.ok(r.text.includes('*굵게* _밑_ [링크](https://example.test/a) <b>&amp;</b> `코드`'), '글자는 그대로 보인다(일반 글자로 보냄)');
  assert.ok(!/(^|\s)\/[A-Za-z]/.test(r.text), '누를 수 있는 명령 모양이 없다');
  assert.ok(!/[\u202e\u200b]/.test(r.text) && r.text.isWellFormed());
  assert.equal(plain('12/28 가상/지부 https://a.test/b'), '12/28 가상/지부 https://a.test/b');
  assert.equal(plain('😀'.repeat(5), 3), '😀😀…');
  // core는 parse_mode를 쓰지 않는다(서식 해석 없음).
  assert.ok(!(await readFile(new URL('../supabase/functions/_shared/tg-bot/core.mjs', import.meta.url), 'utf8')).includes('parse_mode'));
});

test('글자 한도: 4,096자를 넘으면 줄 단위로 빼고 몇 줄 뺐는지 적는다. 남은 할 일만 단추', () => {
  const long = '가'.repeat(400);
  const five = f => Array.from({ length: 5 }, (_, i) => f(i));
  const sheet = { ...SHEET, past: five(i => ({ ...SHEET.past[0], title: `경과${i} ${long}` })), promises: five(i => ({ ...SHEET.promises[0], title: `약속${i} ${long}` })), promise_count: 9, evidence: five(i => ({ ...SHEET.evidence[0], title: `근거${i} ${long}`, source: long })) };
  const tasks = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, title: `가상지부 일${i} ${long}`, due: DAY, done: false }));
  const full = buildSheet({ event: EVENT, sheet, tasks, now: T('17:30') });
  assert.ok(full.text.length <= SHEET_TEXT_MAX);
  assert.match(full.text, /안 지킨 약속 9건/);
  assert.match(full.text, /그 밖 4건/);
  assert.match(full.text, /외 3개/);
  for (const max of [2000, 900]) {
    const r = buildSheet({ event: EVENT, sheet, tasks, now: T('17:30'), max });
    assert.ok(r.text.length <= max, `${r.text.length} <= ${max}`);
    assert.match(r.text, /길어서 \d+줄을 뺐어요/);
    for (const l of r.text.split('\n').filter(x => /^(- |\d\. )/.test(x))) assert.ok(full.text.split('\n').includes(l), '줄 가운데를 자르지 않는다');
    assert.equal(r.buttons[0]?.length || 0, r.text.split('\n').filter(l => /^\d\. /.test(l)).length);
  }
});

test('우리 할 일: 조직에 이어진 것 + 제목에 이름이 든 것, 끝낸 것 빼고', () => {
  assert.deepEqual(ourTasks(TASKS, SHEET).map(t => t.id), ['t1', 't2']);
  assert.deepEqual(ourTasks(TASKS, { task_ids: [], task_words: ['가', ''] }), [], '한 글자 이름으로는 찾지 않는다');
});

test('대상: 내일·업무 달력·시각 있는 일정만(되풀이도), 이 회의 그만은 뺀다, 저녁 알림 스위치와 시각을 따른다', () => {
  const ev = (id, o = {}) => ({ id, title: id, allDay: false, work: true, recurring: false, day: NEXT, startMs: T('10:00', NEXT), ...o });
  assert.equal(isSheetEvent(ev('a'), NEXT), true);
  const events = [ev('ok'), ev('repeat', { recurring: true }), ev('all', { allDay: true }), ev('private', { work: false }), ev('today', { day: DAY, startMs: T('19:00') }), ev('muted')];
  const pick = (hm, prefs = {}, sent = []) => pickAlerts({ now: T(hm), prefs: fullPrefs(prefs), muted: ['muted'], sent: new Set(sent), snapshot: { events, tasks: [] } }).send.filter(a => a.kind === 'sheet').map(a => a.event.id);
  assert.deepEqual(pick('17:30'), ['ok', 'repeat']);
  assert.deepEqual(pick('17:25'), []);
  assert.deepEqual(pick('18:00'), [], '30분이 지나면 보내지 않는다');
  assert.deepEqual(pick('17:30', { evening: { on: false } }), [], '저녁 알림을 끄면 오지 않는다');
  assert.deepEqual(pick('19:00', { evening: { time: '19:00' } }), ['ok', 'repeat'], '저녁 알림 시각을 바꾸면 따라간다');
  assert.deepEqual(pick('17:35', {}, [sheetKey(DAY, { id: 'ok' })]), ['repeat']);
  assert.match(sheetKey(DAY, { id: 'abc_20261229T050000Z' }), /^[a-z_]{3,12}:[A-Za-z0-9_.:@-]{1,180}$/, 'DB가 받는 열쇠 모양');
});

test('읽기: 새 입력을 모르는 서버(DB 적용 전·되돌린 뒤)는 준비 전으로, 잠깐의 실패만 다시', async () => {
  const ask = (answer, seen = []) => readSheet({ tool: async (n, a) => { seen.push([n, a]); return answer; } }, { title: '가상회의', orgs: [ORG, ORG.toUpperCase(), 'x', 5] });
  const seen = [];
  assert.equal((await ask({ ok: true, data: SHEET }, seen)).sheet, SHEET);
  assert.deepEqual(seen, [['tgb_meeting_brief', { sheet: true, title: '가상회의', orgs: [ORG] }]]);
  assert.deepEqual(await ask({ ok: false, code: 'BAD_INPUT' }), { ok: false, code: 'NOT_READY', again: false });
  assert.equal((await ask({ ok: false, code: 'UNKNOWN' })).again, true);
  assert.equal((await ask({ ok: false, code: 'NOT_ALLOWED' })).again, false);
  assert.equal((await ask({ ok: true, data: { orgs: ['가상지부'], records: [], last: null } })).code, 'NOT_READY', '옛 모양의 답을 한 장으로 읽지 않는다');
  assert.equal((await ask({ ok: true, data: NONE })).sheet, null);
});

// ── 저녁 알림 한 판 ─────────────────────────────────────────────────────────────────────────────
function world({ events, sheets = {}, tasks = TASKS, prefs = {} }) {
  const w = { now: T('17:30'), events, tasks, prefs, muted: [], sent: new Map(), tries: new Map(), cache: null, wake: null, calls: [], lists: 0, sheets, failSheet: '', items: [], waiting: { count: 0, hidden: 0, fresh: [] } };
  const mark = a => {
    if (a.claim) { const s = w.sent.get(a.claim); if (s === 'claimed') return { claimed: false }; w.sent.set(a.claim, 'claimed'); return { claimed: true }; }
    if (a.release && w.sent.get(a.release) === 'claimed') w.sent.set(a.release, 'failed');
    if (a.cache) w.cache = { day: a.cache.day, fetched_at: new Date(w.now).toISOString(), stale: false, snapshot: a.cache.snapshot };
    if (a.stale && w.cache) w.cache.stale = true;
    if (a.wake) w.wake = Date.parse(a.wake);
    return {};
  };
  w.ctx = {
    now: () => w.now, userId: 'u', workspaceId: 'w', appUrl: p => `https://example.test/${p}`,
    tool: async (name, args) => {
      w.calls.push([name, args]);
      if (name === 'tgb_alerts_due') return { ok: true, data: { prefs: w.prefs, muted: w.muted, items: w.items, sent: [...w.sent].filter(([, s]) => s !== 'failed').map(([k]) => k), cache: w.cache, waiting: w.waiting, last_direct_at: null } };
      if (name === 'tgb_alert_mark') return { ok: true, data: mark(args) };
      if (name === 'tgb_meeting_brief') return w.failSheet ? { ok: false, code: w.failSheet } : { ok: true, data: w.sheets[args.title] || NONE };
      return { ok: false, code: 'NOT_READY' };
    },
  };
  w.g = {
    listEvents: async () => { w.lists += 1; return { ok: true, events: w.events.map(e => ({ calendarId: 'c1', own: true, allDay: false, work: true, recurring: false, location: '', ...e })), partial: false }; },
    listTasks: async () => (w.tasks ? { ok: true, tasks: w.tasks } : { ok: false, code: 'UNKNOWN' }),
    getEvent: async (_c, _cal, id) => { const e = w.events.find(x => x.id === id); return { ok: true, event: e ? { own: true, allDay: false, location: '', ...e } : null }; },
    getTask: async () => ({ ok: true, task: null }),
  };
  w.tick = async (hm, day = DAY) => { w.now = T(hm, day); return runTick(w.ctx, { google: w.g }); };
  w.reads = () => w.calls.filter(([n]) => n === 'tgb_meeting_brief');
  return w;
}
const gev = (id, title, o = {}) => ({ id, title, day: NEXT, startMs: T('14:00', NEXT), ...o });
const onlySheets = replies => replies.filter(r => /한 장/.test(r.text.split('\n')[0]));

test('저녁 판: 맞는 일정마다 한 장, 맞는 것이 없으면 보내지 않음, 두 번 돌려도 한 번', async () => {
  const w = world({ events: [gev('e1', '가상회사 실무협의', { organizationIds: [ORG] }), gev('e2', '상관없는 회의')], sheets: { '가상회사 실무협의': SHEET }, prefs: { prep_eve: { on: false } } });
  assert.equal(onlySheets(await w.tick('09:00')).length, 0);
  const got = onlySheets(await w.tick('17:30'));
  assert.equal(got.length, 1);
  assert.equal(got[0].alert, `sheet:${DAY}:e1`);
  assert.match(got[0].text, /^내일 14:00 가상회사 실무협의 · 한 장/);
  assert.deepEqual(got[0].buttons.at(-1).map(b => [b.label, b.action, b.data.id]), [['이 회의 그만', 'alerts.meeting_mute', 'e1']]);
  assert.deepEqual(w.reads().map(([, a]) => a.orgs), [[ORG], undefined], '일정에 붙인 조직을 함께 보낸다');
  for (const hm of ['17:30', '17:35', '17:55', '18:05', '20:00']) assert.equal(onlySheets(await w.tick(hm)).length, 0, hm);
  assert.equal(w.reads().length, 2, '맞지 않은 일정도 같은 저녁에 다시 읽지 않는다');
  // 기록을 쓰는 도구는 부르지 않는다.
  assert.deepEqual([...new Set(w.calls.map(([n]) => n))].sort(), ['tgb_alert_mark', 'tgb_alerts_due', 'tgb_meeting_brief']);
  const empty = world({ events: [gev('e2', '상관없는 회의')], prefs: { prep_eve: { on: false } } });
  assert.deepEqual(await empty.tick('17:30').then(r => r.filter(x => !/남은 할 일/.test(x.text))), []);
});

test('저녁 판: 보내기 실패·읽기 실패는 30분 안에서 다시, 그 뒤에는 보내지 않는다', async () => {
  const w = world({ events: [gev('e1', '가상회사 실무협의')], sheets: { '가상회사 실무협의': SHEET } });
  let got = onlySheets(await w.tick('17:30'));
  await tickFailed(w.ctx, got.map(r => r.alert));
  got = onlySheets(await w.tick('17:35'));
  assert.equal(got.length, 1, '보내지 못했으면 다음 판에 다시');
  assert.equal(onlySheets(await w.tick('17:40')).length, 0, '보낸 뒤에는 다시 보내지 않는다');
  await tickFailed(w.ctx, got.map(r => r.alert));
  assert.equal(onlySheets(await w.tick('18:05')).length, 0);
  const f = world({ events: [gev('e1', '가상회사 실무협의')], sheets: { '가상회사 실무협의': SHEET } });
  f.failSheet = 'UNKNOWN';
  assert.equal(onlySheets(await f.tick('17:30')).length, 0);
  assert.equal(f.wake, T('17:35'), '5분 뒤 다시 깬다');
  f.failSheet = '';
  assert.equal(onlySheets(await f.tick('17:35')).length, 1);
  // 새 입력을 모르는 서버(Edge가 먼저 나갔을 때): 조용히 넘어가고 다시 읽지 않는다.
  const old = world({ events: [gev('e1', '가상회사 실무협의')] });
  old.failSheet = 'BAD_INPUT';
  for (const hm of ['17:30', '17:35']) assert.equal(onlySheets(await old.tick(hm)).length, 0);
  assert.equal(old.reads().filter(([, a]) => a.sheet).length, 1);
});

test('저녁 판: 오후에 넣은 일정도 새로 읽어 찾고, 보내기 직전에 지워진·옮긴 일정을 다시 본다', async () => {
  const w = world({ events: [], sheets: { '가상회사 실무협의': SHEET } });
  await w.tick('15:00');
  w.events.push(gev('e1', '가상회사 실무협의'));
  assert.equal(onlySheets(await w.tick('17:30')).length, 1);
  const lists = w.lists;
  await w.tick('17:35');
  assert.equal(w.lists, lists, '같은 저녁에 구글 달력을 거듭 읽지 않는다');
  // 지워진 일정: 보내지 않는다.
  const gone = world({ events: [gev('e1', '가상회사 실무협의')], sheets: { '가상회사 실무협의': SHEET } });
  gone.g.getEvent = async () => ({ ok: true, event: null });
  assert.equal(onlySheets(await gone.tick('17:30')).length, 0);
  // 그사이 시각이 바뀐 일정: 다음 판에 새 시각으로 한 번.
  const moved = world({ events: [gev('e1', '가상회사 실무협의')], sheets: { '가상회사 실무협의': SHEET } });
  const real = moved.g.getEvent;
  moved.g.getEvent = async () => ({ ok: true, event: { ...gev('e1', '가상회사 실무협의', { startMs: T('16:00', NEXT) }), own: true, allDay: false } });
  assert.equal(onlySheets(await moved.tick('17:30')).length, 0);
  moved.events[0].startMs = T('16:00', NEXT);
  moved.g.getEvent = real;
  const again = onlySheets(await moved.tick('17:35'));
  assert.equal(again.length, 1);
  assert.match(again[0].text, /^내일 16:00/);
  assert.equal(onlySheets(await moved.tick('17:40')).length, 0);
});

test('저녁 판: 일정이 많으면 나눠서 이어 보고 하나도 빠뜨리지 않는다', async () => {
  const events = Array.from({ length: SHEETS_PER_TICK * 2 + 1 }, (_, i) => gev(`e${i}`, `가상회의 ${i}`));
  const w = world({ events, sheets: Object.fromEntries(events.map(e => [e.title, SHEET])), prefs: { evening: { time: '17:30' } } });
  const seen = [];
  for (const hm of ['17:30', '17:35', '17:40', '17:45']) { const r = onlySheets(await w.tick(hm)); assert.ok(r.length <= SHEETS_PER_TICK); seen.push(...r.map(x => x.alert)); if (hm === '17:30') assert.equal(w.wake, T('17:35')); }
  assert.equal(new Set(seen).size, events.length);
  assert.equal(seen.length, events.length);
});

test('저녁 판: 할 일 읽기가 실패하거나 예외를 던져도 한 장은 할 일 묶음만 빼고 간다(그날 저녁에 사라지지 않는다)', async () => {
  const boom = async () => { throw new Error('x'); };
  const no = async () => ({ ok: false, code: 'UNKNOWN' });
  for (const bad of [boom, no]) for (const cached of [true, false]) {
    const w = world({ events: [gev('e1', '가상회사 실무협의')], sheets: { '가상회사 실무협의': SHEET } });
    if (cached) await w.tick('15:00');
    w.g.listTasks = bad;
    const got = onlySheets(await w.tick('17:30'));
    assert.equal(got.length, 1, `${bad === boom ? '예외' : '실패'} · 복사본 ${cached}`);
    assert.match(got[0].text, /우리 할 일\n할 일은 지금 못 읽었어요/);
    assert.equal(onlySheets(await w.tick('17:35')).length, 0, '보낸 뒤에는 다시 보내지 않는다');
    // `한장` 명령도 같다.
    assert.match((await sheetCommand(w.ctx, { title: '' }, { google: w.g }))[0].text, /할 일은 지금 못 읽었어요/);
  }
});

test('저녁 판: 열쇠를 잡은 뒤 무엇이 예외를 던져도 열쇠를 풀고 다음 판에 다시 보낸다', async () => {
  for (const at of ['getEvent', 'sheet']) {
    const w = world({ events: [gev('e1', '가상회사 실무협의')], sheets: { '가상회사 실무협의': SHEET } });
    const real = at === 'sheet' ? w.ctx.tool : w.g.getEvent;
    if (at === 'sheet') w.ctx.tool = async (n, a) => { if (n === 'tgb_meeting_brief') throw new Error('x'); return real(n, a); }; else w.g.getEvent = async () => { throw new Error('x'); };
    assert.equal(onlySheets(await w.tick('17:30')).length, 0);
    assert.equal(w.sent.get(`sheet:${DAY}:e1`), 'failed', at);
    assert.equal(w.wake, T('17:35'));
    if (at === 'sheet') w.ctx.tool = real; else w.g.getEvent = real;
    assert.equal(onlySheets(await w.tick('17:35')).length, 1, at);
  }
});

test('저녁 판: 한 판 20개 한도에서 넘칠 한 장은 열쇠를 잡지 않고 다음 판으로, 다른 알림을 밀어내지 않는다', async () => {
  const src = await readFile(new URL('../supabase/functions/_shared/tg-bot/core.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes(`(replies ? [replies] : [])).slice(0, ${TICK_REPLIES}))`), 'core가 한 판에 보내는 수와 같다');
  const events = Array.from({ length: 6 }, (_, i) => gev(`e${i}`, `가상회의 ${i}`));
  const w = world({ events, sheets: Object.fromEntries(events.map(e => [e.title, SHEET])), prefs: { waiting: { time: '17:30' }, prep_eve: { on: false } } });
  // 같은 때에 예약 알림 16개 + 저녁 남은 일 1 + 지난 약속 2 = 19개. 한 장 자리는 하나뿐이다.
  w.items = Array.from({ length: 16 }, (_, i) => ({ id: `i${i}`, kind: 'once', text: `가상 알림 ${i}`, at: new Date(T('17:30')).toISOString() }));
  w.waiting = { count: 2, hidden: 0, can_close: true, fresh: [{ id: 'p1', title: '가상 약속 1', due: '2026-12-20' }, { id: 'p2', title: '가상 약속 2', due: '2026-12-20' }] };
  const first = await w.tick('17:30');
  assert.equal(first.length, TICK_REPLIES);
  assert.equal(first.filter(r => /^기한이 지난 약속/.test(r.text)).length, 2, '지난 약속 알림이 밀리지 않는다');
  assert.equal(onlySheets(first).length, 1);
  assert.equal([...w.sent.keys()].filter(k => k.startsWith('sheet:')).length, 1, '못 보낼 한 장은 잡지 않는다');
  assert.equal(w.wake, T('17:35'));
  w.items = [];
  assert.equal(onlySheets(await w.tick('17:35')).length, 5);
  assert.equal(onlySheets(await w.tick('17:40')).length, 0);
});

test('읽기 몫: 저녁 한 판과 `한장` 명령이 봇 연결 상한(1분 60번·하루 300번)에 걸리지 않는다', async () => {
  const gate = await readFile(new URL('../supabase/migrations/20261228110000_agreement_mcp_read.sql', import.meta.url), 'utf8');
  assert.match(gate, /v_per_min := case when v_c\.kind = 'bot' then 60 else 20 end;\n\s+v_per_day := 300;/);
  // 읽기로 세는 것: 예약 한 번 읽기(tgb_alerts_due) + 한 장 읽기 + 구글 문지기(한 판·한 메시지에 한 번).
  const events = Array.from({ length: 40 }, (_, i) => gev(`e${i}`, `가상회의 ${i}`));
  const w = world({ events, sheets: Object.fromEntries(events.map(e => [e.title, SHEET])), prefs: { prep_eve: { on: false } } });
  const readsOf = async run => { const from = w.calls.length; await run(); return 1 + w.calls.slice(from).filter(([n]) => n !== 'tgb_alert_mark').length; };
  const ticks = [];
  for (const hm of ['17:30', '17:35', '17:40', '17:45', '17:50', '17:55']) ticks.push(await readsOf(() => w.tick(hm)));
  assert.equal(Math.max(...ticks), SHEETS_PER_TICK + 2);
  assert.equal(ticks.reduce((a, b) => a + b), 52, '일정 40개인 저녁: 한 장 40 + 판마다 2');
  const command = await readsOf(() => sheetCommand(w.ctx, { title: '' }, { google: w.g }));
  assert.equal(command, 13, '한장 한 번: 일정 12개 + 구글 문지기 1');
  assert.ok(Math.max(...ticks) + command * 3 <= 60, '같은 1분에 저녁 판과 한장 세 번이 겹쳐도');
});

test('복사본과 구글 일정: 붙인 조직 id를 함께 가져온다', async () => {
  const snap = toSnapshot({ events: [{ id: 'a', own: true, startMs: T('10:00', NEXT), title: 'x', organizationIds: [ORG] }, { id: 'b', own: true, startMs: T('10:00', NEXT), title: 'y', organizationIds: [] }] }, T('17:30'));
  assert.deepEqual(snap.events.map(e => e.orgs), [[ORG], undefined]);
  const src = await readFile(new URL('../supabase/functions/_shared/tg-bot/google-api.mjs', import.meta.url), 'utf8');
  assert.match(src, /extendedProperties\?\.private\?\.kptu_suborg_ids/);
  assert.equal(typeof googleApi.listEvents, 'function');
});

// ── `한장` 명령 ─────────────────────────────────────────────────────────────────────────────────
test('명령 풀기: 한장·한 장·/sheet, 전달된 글과 흔한 말은 명령이 아니다', () => {
  const p = (t, o) => parseMessage(t, { now: T('14:00'), ...o });
  assert.deepEqual([p('한장').name, p('한 장').name, p('/sheet').name, p('한장 가상지부').title], ['한장', '한장', '한장', '가상지부']);
  assert.equal(p('한 장 더 뽑기').name, null);
  assert.equal(p('한장짜리 자료').name, null);
  assert.equal(p('한장', { forwarded: true }).name, null);
});

test('한장: 내일·그날·조직 이름으로 물으면 저녁 알림과 같은 글', async () => {
  const w = world({ events: [gev('e1', '가상회사 실무협의', { location: '가상회의실' }), gev('e2', '상관없는 회의')], sheets: { '가상회사 실무협의': SHEET, 가상지부: SHEET } });
  const alert = onlySheets(await w.tick('17:30'))[0];
  const ask = (title, o = w) => sheetCommand(o.ctx, { title }, { google: o.g });
  const r = await ask('');
  assert.equal(r.length, 1);
  assert.equal(r[0].text, alert.text);
  assert.ok(!r[0].buttons.flat().some(b => b.action === 'alerts.meeting_mute'));
  assert.equal((await ask('내일'))[0].text, alert.text);
  assert.match((await ask('가상지부')).text, /^가상지부 · 한 장\n/);
  assert.match((await ask('오늘')).text, /오늘은 시각 있는 업무 일정이 없어요/);
  assert.match((await ask('13/45')).text, /날짜를 못 알아들었어요/);
  w.sheets['가상지부 나래지부'] = { ...NONE, match: 'many', orgs: ['가상지부', '나래지부'] };
  assert.match((await ask('가상지부 나래지부')).text, /이름이 여럿에 맞아요: 가상지부, 나래지부/);
  assert.match((await ask('없는곳')).text, /찾지 못했어요/);
  w.sheets['가상회사 실무협의'] = NONE;
  assert.match((await ask('')).text, /일정 2개 가운데 한 장이 있는 일정이 없어요/);
  w.failSheet = 'UNKNOWN';
  assert.match((await ask('')).text, /지금은 못 읽었어요/);
  w.failSheet = 'BAD_INPUT';
  assert.match((await ask('가상지부')).text, /아직 준비 중/);
  assert.ok(w.calls.every(([n]) => ['tgb_alerts_due', 'tgb_alert_mark', 'tgb_meeting_brief'].includes(n)));
});
