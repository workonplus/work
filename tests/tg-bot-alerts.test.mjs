// 텔레그램 봇 알림(TGBOT 6-alerts, 설계 docs/design/tg-bot-commands.md 2.5절·10절). 시험 자료는 모두 가짜다(가상회의·가상지부).
// 통신·DB 없음: 가짜 ctx(도구를 메모리로 흉내)와 가짜 구글 읽기로 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  pickAlerts, needsRefresh, nextWake, fullPrefs, toSnapshot, runTick, tickFailed, kst, atMs, addDays, isNight, lockInDays,
  buildMorning, buildPromise, buildEvent, eventKey, REFRESH_SLOTS,
} from '../supabase/functions/_shared/tg-bot/alert-engine.mjs';
import { feature, parseOnce, parseTime, PROMISE_UNDO_TTL } from '../supabase/functions/_shared/tg-bot/features/alerts.mjs';

const DAY = '2026-12-28'; // 월요일(가짜 날짜)
const T = (hm, day = DAY) => atMs(day, hm);
const MIN = 60000;
const ev = (id, hm, over = {}) => ({ id, cal: 'c1', title: `가상회의 ${id}`, allDay: false, startMs: T(hm, over.day || DAY), day: over.day || DAY, location: '', recurring: false, work: true, ...over });
const task = (id, due, title = `가상 할 일 ${id}`) => ({ id, title, due });
const prefs = (over = {}) => fullPrefs(over);
const kinds = r => r.send.map(a => a.kind);
const pick = (hm, o = {}) => pickAlerts({ now: T(hm, o.day || DAY), prefs: o.prefs || prefs(), muted: o.muted || [], sent: new Set(o.sent || []), items: o.items || [], snapshot: o.snapshot === undefined ? { events: o.events || [], tasks: o.tasks || [] } : o.snapshot, waiting: o.waiting || null, lastDirectMs: o.lastDirectMs ?? null });

test('시각이 겹치는 경우 표: 무엇이 가고 무엇이 건너뛰는지', () => {
  const meeting = ev('m1', '10:00');
  const personal = ev('p1', '10:00', { work: false });
  const repeat = ev('r1', '10:00', { recurring: true });
  const quiet = prefs({ prep_eve: { on: false }, waiting: { on: false } });
  const rows = [
    // [설명, 시각, 조건, 기대 종류(차례 무관)]
    ['회의 1시간 전: 당일 준비만', '09:00', { events: [meeting], prefs: quiet }, ['prep_day']],
    ['회의 30분 전인데 당일 준비가 나갔다: 일정 알림 건너뜀', '09:30', { events: [meeting], sent: [eventKey('prep_day', meeting)] }, []],
    ['회의 30분 전인데 당일 준비가 안 나갔다(끔): 일정 알림', '09:30', { events: [meeting], prefs: prefs({ prep_day: { on: false } }) }, ['event']],
    ['업무 달력이 아닌 일정: 준비 없음', '09:00', { events: [personal], prefs: quiet }, []],
    ['업무 달력이 아닌 일정 30분 전', '09:30', { events: [personal] }, ['event']],
    ['반복 회의: 준비 없음, 30분 전만', '09:30', { events: [repeat] }, ['event']],
    ['이 회의 그만: 준비는 안 간다', '09:00', { events: [meeting], muted: ['m1'], prefs: quiet }, []],
    ['이 회의 그만 뒤 30분 전은 간다', '09:30', { events: [meeting], muted: ['m1'] }, ['event']],
    ['하루 종일 일정: 일정 알림 없음', '09:30', { events: [ev('a1', '00:00', { allDay: true })] }, []],
    ['09:00에 겹침: 하루 전 준비(내일 회의) + 기다리는 약속 + 오늘 회의 당일 준비', '09:00', {
      events: [meeting, ev('m2', '14:00', { day: addDays(DAY, 1) })], waiting: { count: 1, hidden: 0, fresh: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', title: '가상 약속', who: '가상지부', due: addDays(DAY, -1) }] },
    }, ['prep_day', 'prep_eve', 'waiting']],
    ['아침 07:30에 07:45 회의: 아침 알림 + 일정 알림(준비는 밤이라 안 감)', '07:30', { events: [ev('e7', '07:45')] }, ['event', 'morning']],
    ['같은 시각 할 일 알림과 한 번 알림', '15:00', { items: [{ id: 'i1', kind: 'task', taskId: 't1', atMs: T('15:00') }, { id: 'i2', kind: 'once', text: '가상 전화', atMs: T('15:00') }] }, ['once', 'task']],
    ['저녁 17:30: 오늘 마감이 남았을 때만', '17:30', { tasks: [task('t1', DAY)] }, ['evening']],
    ['저녁 17:30: 오늘 마감 없음(내일 것만) → 안 감', '17:30', { tasks: [task('t2', addDays(DAY, 1))] }, []],
    ['끈 종류는 안 감(아침)', '07:30', { prefs: prefs({ morning: { on: false } }), tasks: [task('t1', DAY)] }, []],
    ['끈 종류는 안 감(일정)', '09:30', { events: [personal], prefs: prefs({ event: { on: false } }) }, []],
    ['끈 종류는 안 감(할 일 알림) — 한 번 알림은 감', '15:00', { prefs: prefs({ task: { on: false } }), items: [{ id: 'i1', kind: 'task', taskId: 't1', atMs: T('15:00') }, { id: 'i2', kind: 'once', text: '가상', atMs: T('15:00') }] }, ['once']],
    ['30분이 지난 알림은 보내지 않음(아침 08:00)', '08:00', { tasks: [task('t1', DAY)] }, []],
    ['구글을 못 읽었을 때: 한 번 알림과 약속만', '09:00', { snapshot: null, items: [{ id: 'i2', kind: 'once', text: '가상', atMs: T('09:00') }, { id: 'i1', kind: 'task', taskId: 't1', atMs: T('09:00') }], waiting: { count: 1, hidden: 0, fresh: [{ id: 'aaaaaaaa-0000-4000-8000-000000000002', title: '가상 약속' }] } }, ['once', 'waiting']],
  ];
  for (const [name, hm, o, want] of rows) assert.deepEqual(kinds(pick(hm, o)).sort(), [...want].sort(), name);
});

test('같은 알림은 한 번만: 잡은 열쇠가 있으면 다시 고르지 않는다', () => {
  const e = ev('p1', '10:00', { work: false });
  const first = pick('09:30', { events: [e] });
  assert.deepEqual(kinds(first), ['event']);
  assert.deepEqual(kinds(pick('09:35', { events: [e], sent: first.send.map(a => a.key) })), []);
  assert.deepEqual(kinds(pick('07:35', { tasks: [task('t', DAY)], sent: [`morning:${DAY}`] })), []);
  // 시각이 바뀐 일정은 열쇠가 달라 새 시각에 다시 알린다.
  const moved = { ...e, startMs: T('11:00') };
  assert.deepEqual(kinds(pick('10:30', { events: [moved], sent: first.send.map(a => a.key) })), ['event']);
});

test('밤 시간(22:00~07:00): 내가 시각을 정한 알림과 일정 알림만, 밀린 준비 알림은 아침 알림에 합친다', () => {
  assert.equal(isNight(22 * 60), true);
  assert.equal(isNight(7 * 60), false);
  assert.equal(isNight(6 * 60 + 59), true);
  const early = ev('m6', '07:30'); // 1시간 전 = 06:30(밤)
  const night = pick('06:30', { events: [early], items: [{ id: 'i1', kind: 'once', text: '가상', atMs: T('06:30') }] });
  assert.deepEqual(kinds(night), ['once'], '밤에는 당일 준비 알림을 보내지 않는다');
  assert.deepEqual(kinds(pick('07:00', { events: [early] })), ['event'], '일정 알림(30분 전)은 간다');
  assert.deepEqual(kinds(pick('22:30', { events: [ev('late', '23:00', { work: false })] })), ['event']);
  const morning = pick('07:30', { events: [ev('m8', '07:50')] }).send.find(a => a.kind === 'morning');
  assert.deepEqual(morning.held, ['m8']);
  assert.match(buildMorning(morning).text, /밤사이 준비 알림을 보내지 않았어요/);
  // 내가 아침 알림 시각을 06:00으로 정했으면 그 시각에 간다.
  assert.deepEqual(kinds(pick('06:00', { prefs: prefs({ morning: { time: '06:00' } }) })), ['morning']);
});

test('구독한 남의 달력은 복사본에 들어가지 않는다(모든 알림에서 빠짐)', () => {
  const now = T('07:30');
  const snap = toSnapshot({
    events: [
      { id: 'mine', calendarId: 'c1', title: '가상회의', startMs: T('09:00'), day: DAY, own: true, work: true },
      { id: 'theirs', calendarId: 'c9', title: '남의 일정', startMs: T('09:00'), day: DAY, own: false, work: true },
    ],
    tasks: [{ id: 't1', title: '가상 할 일', due: DAY, done: false }, { id: 't2', title: '끝낸 것', due: DAY, done: true }, { id: 't3', title: '먼 것', due: addDays(DAY, 9), done: false }],
  }, now);
  assert.deepEqual(snap.events.map(e => e.id), ['mine']);
  assert.deepEqual(snap.tasks.map(t => t.id), ['t1']);
  const text = buildMorning(pickAlerts({ now, prefs: prefs(), snapshot: snap }).send.find(a => a.kind === 'morning')).text;
  assert.ok(!text.includes('남의 일정'));
});

test('아침 알림: 할 일 위 5개 + 외 n개, 줄마다 [끝냄]·[내일로], 잠기기 사흘 전 한 줄과 [계속 쓰기]', () => {
  const tasks = Array.from({ length: 8 }, (_, i) => task(`t${i}`, i < 2 ? addDays(DAY, -1) : i < 6 ? DAY : addDays(DAY, 1)));
  const now = T('07:30');
  const a = pick('07:30', { tasks, events: [ev('a', '00:00', { allDay: true }), ev('m', '14:00', { location: '가상회의실' })], waiting: { count: 2, fresh: [] } }).send.find(x => x.kind === 'morning');
  const r = buildMorning(a);
  assert.match(r.text, /외 3개/);
  assert.match(r.text, /지남 2 · 오늘 4 · 내일 2/);
  assert.match(r.text, /종일 가상회의 a/);
  assert.match(r.text, /14:00 가상회의 m @가상회의실/);
  assert.match(r.text, /기다리는 약속 2건/);
  assert.equal(r.buttons.length, 5);
  assert.deepEqual(r.buttons[0].map(b => b.action), ['alerts.task_done', 'alerts.task_tomorrow']);
  assert.ok(!r.text.includes('잠겨요'));
  // 마지막 직접 사용이 27.5일 전 → 사흘 안에 잠김.
  assert.equal(lockInDays(now, now - 27.5 * 86400000), 3);
  const warn = buildMorning(pick('07:30', { lastDirectMs: now - 27.5 * 86400000 }).send[0]);
  assert.match(warn.text, /사흘 뒤 잠겨요/);
  assert.equal(warn.buttons.at(-1)[0].action, 'alerts.keep_using');
  assert.ok(!buildMorning(pick('07:30', { lastDirectMs: now - 10 * 86400000 }).send[0]).text.includes('잠겨요'));
  assert.match(buildMorning(pick('07:30', { lastDirectMs: now - 29.5 * 86400000 }).send[0]).text, /내일 잠겨요/);
});

test('기다리는 약속: 스위치가 꺼져 있으면 [지킴]·[됐어] 대신 [앱에서 열기]', () => {
  const p = { id: 'aaaaaaaa-0000-4000-8000-000000000001', title: '가상 약속', who: '가상지부', due: '2026-12-27' };
  const closed = buildPromise({ key: `promise:${p.id}`, promise: p, canClose: false, more: 2, hidden: 1 }, 'https://example.test/app/?view=basket');
  assert.deepEqual(closed.buttons, [[{ label: '앱에서 열기', url: 'https://example.test/app/?view=basket' }]]);
  assert.match(closed.text, /그 밖 2건/);
  assert.match(closed.text, /내용을 넣지 않은 약속 1건/);
  const open = buildPromise({ key: `promise:${p.id}`, promise: p, canClose: true, more: 0, hidden: 0 }, '');
  assert.deepEqual(open.buttons[0].map(b => [b.label, b.action, b.data.to]), [['지킴', 'alerts.promise_close', 'fulfilled'], ['됐어', 'alerts.promise_close', 'cancelled']]);
});

test('구글을 다시 읽는 규칙: 5분마다 읽지 않는다', () => {
  const cache = { day: DAY, fetchedAt: T('07:30'), stale: false };
  assert.equal(needsRefresh({ now: T('07:35'), cache }), false);
  assert.equal(needsRefresh({ now: T('11:55'), cache }), false);
  assert.equal(needsRefresh({ now: T('12:00'), cache }), true, '정해진 시각을 지남');
  assert.equal(needsRefresh({ now: T('12:05'), cache: { ...cache, fetchedAt: T('12:00') } }), false);
  assert.equal(needsRefresh({ now: T('07:35'), cache: { ...cache, stale: true } }), true, '봇이 할 일·일정을 바꿈');
  assert.equal(needsRefresh({ now: T('07:35'), cache: null }), true);
  assert.equal(needsRefresh({ now: T('00:10', addDays(DAY, 1)), cache }), true, '어제 복사본');
  assert.equal(needsRefresh({ now: T('07:45'), cache, digest: true }), true, '묶음 알림 직전, 10분 넘음');
  assert.equal(needsRefresh({ now: T('07:35'), cache, digest: true }), false);
});

test('다음에 깰 시각: 가장 가까운 할 일(정한 시각·다시 읽기·예약·일정 전)', () => {
  const p = prefs();
  assert.equal(kst(nextWake({ now: T('07:35'), prefs: p, snapshot: { events: [] } })).hm, '09:00');
  assert.equal(kst(nextWake({ now: T('09:05'), prefs: p, snapshot: { events: [ev('m', '11:00')] } })).hm, '10:00', '회의 1시간 전');
  assert.equal(kst(nextWake({ now: T('10:05'), prefs: p, snapshot: { events: [ev('m', '11:00')] } })).hm, '10:30', '회의 30분 전');
  assert.equal(kst(nextWake({ now: T('09:05'), prefs: p, snapshot: { events: [] }, items: [{ kind: 'once', atMs: T('09:40') }] })).hm, '09:40');
  assert.equal(nextWake({ now: T('09:05'), prefs: p, snapshot: { events: [] }, retry: true }), T('09:10'));
  assert.equal(nextWake({ now: T('09:05'), prefs: p, snapshot: null }), T('09:35'), '달력을 못 읽었으면 30분 뒤');
  assert.equal(kst(nextWake({ now: T('20:05'), prefs: p, snapshot: { events: [] } })).hm, '00:05');
});

// ── 실행 시험: 가짜 ctx와 가짜 구글 ─────────────────────────────────────────────────────────────
function makeWorld({ start, events = [], tasks = [], promises = [], canClose = false, lastDirect = null } = {}) {
  const w = {
    now: start, events, tasks, promises, canClose, prefs: {}, muted: [], items: [], sent: new Map(), cache: null, wake: null, calls: [], google: { list: 0, one: 0 }, itemSeq: 0,
  };
  const tools = {
    tgb_alerts_due: () => ({
      prefs: w.prefs, muted: w.muted,
      items: w.items.filter(i => i.state === 'waiting' && i.at <= w.now + 2 * 86400000).map(i => ({ id: i.id, kind: i.kind, text: i.text, task_id: i.taskId, at: new Date(i.at).toISOString() })),
      sent: [...w.sent].filter(([, s]) => s !== 'failed').map(([k]) => k),
      cache: w.cache && { day: w.cache.day, fetched_at: new Date(w.cache.at).toISOString(), stale: w.cache.stale, snapshot: w.cache.snapshot },
      waiting: { count: w.promises.length, hidden: 0, can_close: w.canClose, fresh: w.promises.filter(p => !w.sent.has(`promise:${p.id}`)) },
      last_direct_at: lastDirect === null ? null : new Date(lastDirect).toISOString(),
    }),
    tgb_alert_mark: a => {
      if (a.claim) {
        const s = w.sent.get(a.claim);
        if (s && s !== 'failed') return { claimed: false };
        if (a.item) { const it = w.items.find(i => i.id === a.item); if (!it || it.state !== 'waiting') return { claimed: false }; it.state = 'sent'; }
        if (a.promise && !w.promises.some(p => p.id === a.promise)) return { claimed: false };
        w.sent.set(a.claim, 'claimed'); return { claimed: true };
      }
      if (a.release) { if (w.sent.get(a.release) === 'claimed') w.sent.set(a.release, 'failed'); const m = /^item:([^:]+):/.exec(a.release); if (m) { const it = w.items.find(i => i.id === m[1]); if (it) it.state = 'waiting'; } w.wake = w.now; }
      if (a.skip) { w.sent.set(a.skip, 'skipped'); if (a.item) w.items.find(i => i.id === a.item).state = 'missed'; }
      if (a.cache) w.cache = { day: a.cache.day, at: w.now, stale: false, snapshot: a.cache.snapshot };
      if (a.stale) { if (w.cache) w.cache.stale = true; w.wake = w.now; }
      if (a.wake) w.wake = Date.parse(a.wake);
      if (a.item_done) w.items.find(i => i.id === a.item_done).state = 'done';
      if (a.item_move) { const it = w.items.find(i => i.id === a.item_move); it.at = Date.parse(a.at); it.state = 'waiting'; }
      return {};
    },
    tgb_meeting_brief: () => ({ orgs: ['가상지부'], records: [{ date: '2026-12-20', text: '가상 간담회 기록' }], last: null }),
  };
  w.ctx = {
    now: () => w.now, userId: 'u', workspaceId: 'w', appUrl: path => `https://example.test/app/${path}`,
    tool: async (name, args) => { w.calls.push(name); if (!tools[name]) return { ok: false, code: 'NOT_READY' }; return { ok: true, data: tools[name](args) }; },
  };
  w.g = {
    listEvents: async (_c, _f, _t, opt) => { w.google.list += 1; assert.equal(opt.ownOnly, true, '알림은 내 달력만 읽는다'); return { ok: true, events: w.events.map(e => ({ ...e, calendarId: 'c1', own: true })), partial: false }; },
    listTasks: async () => { w.google.list += 1; return { ok: true, tasks: w.tasks }; },
    getEvent: async (_c, _cal, id) => { w.google.one += 1; const e = w.events.find(x => x.id === id); return { ok: true, event: e ? { ...e, own: true } : null }; },
    getTask: async (_c, id) => { w.google.one += 1; return { ok: true, task: w.tasks.find(t => t.id === id) || null }; },
  };
  w.tick = async (hm, day = DAY) => { w.now = T(hm, day); return runTick(w.ctx, { google: w.g }); };
  w.addItem = (kind, hm, extra = {}) => { const it = { id: `i${++w.itemSeq}`, kind, state: 'waiting', at: T(hm), text: extra.text || null, taskId: extra.taskId || null }; w.items.push(it); return it; };
  return w;
}
const gEvent = (id, hm, over = {}) => ({ id, title: `가상회의 ${id}`, allDay: false, startMs: T(hm), day: DAY, location: '', recurring: false, work: true, ...over });
const PROMISE = { id: 'aaaaaaaa-0000-4000-8000-000000000001', title: '가상 약속', who: '가상지부', due: '2026-12-27' };

test('runTick: 같은 판을 두 번 돌려도 알림은 한 번', async () => {
  const w = makeWorld({ tasks: [{ id: 't1', title: '가상 할 일', due: DAY, done: false }] });
  const a = await w.tick('07:30');
  assert.equal(a.length, 1);
  assert.match(a[0].text, /아침 알림/);
  assert.equal(a[0].alert, `morning:${DAY}`);
  assert.equal((await w.tick('07:30')).length, 0);
  assert.equal((await w.tick('07:35')).length, 0);
});

test('runTick: 보내기 직전에 그 한 건을 다시 확인 — 끝낸 할 일, 지워진 일정, 시각이 바뀐 일정', async () => {
  // 끝낸 할 일은 알리지 않고 예약을 닫는다.
  let w = makeWorld({ tasks: [{ id: 't1', title: '가상 할 일', due: DAY, done: false }] });
  const it = w.addItem('task', '15:00', { taskId: 't1' });
  await w.tick('14:00');
  w.tasks[0].done = true;
  assert.equal((await w.tick('15:00')).length, 0);
  assert.equal(it.state, 'done');
  // 안 끝낸 할 일은 알린다(단추 셋).
  w = makeWorld({ tasks: [{ id: 't1', title: '가상 할 일', due: DAY, done: false }] });
  w.addItem('task', '15:00', { taskId: 't1' });
  const sent = await w.tick('15:00');
  assert.deepEqual(sent[0].buttons[0].map(b => b.label), ['끝냄', '1시간 뒤', '내일로']);
  assert.match(sent[0].text, /가상 할 일/);
  // 날짜를 내일로 옮긴 할 일: 오늘은 안 알리고 내일 같은 시각으로 옮긴다.
  w = makeWorld({ tasks: [{ id: 't1', title: '가상 할 일', due: DAY, done: false }] });
  const mv = w.addItem('task', '15:00', { taskId: 't1' });
  await w.tick('14:00');
  w.tasks[0].due = addDays(DAY, 1);
  assert.equal((await w.tick('15:00')).length, 0);
  assert.equal(mv.at, T('15:00', addDays(DAY, 1)));
  assert.equal(mv.state, 'waiting');
  // 지워진 일정.
  w = makeWorld({ events: [gEvent('p1', '10:00', { work: false })] });
  await w.tick('09:00');
  w.events.length = 0;
  assert.equal((await w.tick('09:30')).length, 0);
  assert.equal(w.cache.stale, true, '다음 판에 달력을 다시 읽는다');
  // 시각이 바뀐 일정: 옛 시각에는 안 가고 새 시각 30분 전에 간다.
  w = makeWorld({ events: [gEvent('p1', '10:00', { work: false })] });
  await w.tick('09:00');
  w.events[0].startMs = T('11:00');
  assert.equal((await w.tick('09:30')).length, 0);
  assert.equal((await w.tick('09:35')).length, 0);
  const again = await w.tick('10:30');
  assert.equal(again.length, 1);
  assert.match(again[0].text, /11:00/);
});

test('runTick: 준비 알림이 나간 회의는 30분 전 알림을 건너뛴다(하루 흐름)', async () => {
  const w = makeWorld({ events: [gEvent('m1', '14:00', { location: '가상회의실' })] });
  const texts = [];
  for (const hm of ['12:00', '13:00', '13:05', '13:30', '13:35', '14:00']) for (const r of await w.tick(hm)) texts.push(r.text);
  assert.equal(texts.length, 1);
  assert.match(texts[0], /1시간 뒤 회의/);
  assert.match(texts[0], /가상회의실/);
  assert.ok(w.calls.includes('tgb_meeting_brief'));
});

test('runTick: 구글 확인을 못 하면 풀어 두고 다음 판에 다시(30분 안), core가 실패를 알리면 다시 보냄', async () => {
  const w = makeWorld({ events: [gEvent('p1', '10:00', { work: false })] });
  await w.tick('09:00');
  const real = w.g.getEvent;
  w.g.getEvent = async () => ({ ok: false, code: 'UNKNOWN' });
  assert.equal((await w.tick('09:30')).length, 0);
  assert.equal(w.wake, T('09:35'), '5분 뒤에 다시 깬다');
  w.g.getEvent = real;
  const r = await w.tick('09:35');
  assert.equal(r.length, 1);
  assert.equal((await w.tick('09:40')).length, 0);
  await tickFailed(w.ctx, [r[0].alert]);
  assert.equal((await w.tick('09:45')).length, 1, '보내지 못했다고 알리면 30분 안에서 다시');
  w.now = T('09:50');
  await tickFailed(w.ctx, [r[0].alert]);
  assert.equal((await w.tick('10:05')).length, 0, '시작 뒤에는 다시 보내지 않는다');
});

test('runTick: 예약은 알림 장부 도구와 읽기 도구만 부른다, 약속 단추는 스위치가 닫혀 있으면 앱 링크', async () => {
  const w = makeWorld({ events: [gEvent('m1', '10:00')], tasks: [{ id: 't1', title: '가상', due: DAY, done: false }], promises: [PROMISE] });
  w.addItem('once', '09:00', { text: '가상 전화' });
  const all = [];
  for (const hm of ['00:05', '07:30', '09:00', '09:30', '12:00', '15:00', '17:30', '20:00']) all.push(...await w.tick(hm));
  assert.deepEqual([...new Set(w.calls)].sort(), ['tgb_alert_mark', 'tgb_alerts_due', 'tgb_meeting_brief']);
  const promise = all.find(r => /기한이 지난 약속/.test(r.text));
  assert.deepEqual(promise.buttons, [[{ label: '앱에서 열기', url: 'https://example.test/app/?view=basket' }]]);
  assert.equal(all.filter(r => /기한이 지난 약속/.test(r.text)).length, 1, '약속마다 한 번');
  const open = makeWorld({ promises: [PROMISE], canClose: true });
  assert.deepEqual((await open.tick('09:00'))[0].buttons[0].map(b => b.label), ['지킴', '됐어']);
});

test('요청 수: 깰 시각에만 도는 하루 — 읽기 도구와 구글 요청이 상한 안', async () => {
  // 회의 2개 + 개인 일정 2개 + 할 일 시각 3개 + 한 번 알림 2개인 바쁜 날.
  const w = makeWorld({
    events: [gEvent('m1', '10:00'), gEvent('m2', '15:00'), gEvent('p1', '12:30', { work: false }), gEvent('p2', '19:00', { work: false })],
    tasks: [1, 2, 3].map(i => ({ id: `t${i}`, title: `가상 할 일 ${i}`, due: DAY, done: false })),
  });
  [['task', '11:00', { taskId: 't1' }], ['task', '14:00', { taskId: 't2' }], ['task', '16:00', { taskId: 't3' }], ['once', '13:00', { text: '가상 전화' }], ['once', '18:00', { text: '가상 서류' }]]
    .forEach(([k, hm, x]) => w.addItem(k, hm, x));
  let ticks = 0;
  let sentCount = 0;
  w.wake = T('00:00');
  // 서버 예약은 5분마다 돌지만, 깰 시각이 된 때만 runTick을 부른다.
  for (let t = T('00:00'); t < T('00:00', addDays(DAY, 1)); t += 5 * MIN) {
    if (w.wake !== null && w.wake > t) continue;
    w.now = t;
    sentCount += (await runTick(w.ctx, { google: w.g })).length;
    ticks += 1;
  }
  const due = w.calls.filter(n => n === 'tgb_alerts_due').length;
  const brief = w.calls.filter(n => n === 'tgb_meeting_brief').length;
  // 하루 288번이 아니라 깰 때만. 읽기 = 알림 읽기(판마다 1) + 회의 준비 읽기 + 구글 문지기(판마다 많아야 1).
  assert.ok(ticks <= 30, `판 수 ${ticks}`);
  assert.ok(due + brief + ticks <= 75, `읽기 ${due + brief + ticks}`);
  assert.ok(w.google.list <= 20, `구글 목록 ${w.google.list}`);
  assert.ok(w.google.one <= 12, `구글 한 건 ${w.google.one}`);
  assert.ok(sentCount >= 10, `보낸 알림 ${sentCount}`);
  assert.equal(REFRESH_SLOTS.length, 4);
  console.log(`# 하루 흉내: 판 ${ticks} · 알림 읽기 ${due} · 회의 준비 읽기 ${brief} · 구글 목록 ${w.google.list} · 구글 한 건 ${w.google.one} · 보낸 알림 ${sentCount}`);
});

// ── 명령과 단추 ──────────────────────────────────────────────────────────────────────────────
test('알림 HH:MM 글: 시각 풀기', () => {
  const now = T('14:00');
  assert.equal(parseTime('15:00'), '15:00');
  assert.equal(parseTime('오후3시'), '15:00');
  assert.equal(parseTime('오전9시30분'), '09:30');
  assert.equal(parseTime('25:00'), null);
  assert.deepEqual(parseOnce('15:00 가상 전화하기', now), { at: T('15:00'), text: '가상 전화하기' });
  assert.deepEqual(parseOnce('오후 3시 30분 가상 전화', now), { at: T('15:30'), text: '가상 전화' });
  assert.deepEqual(parseOnce('09:00 가상 서류', now), { at: T('09:00', addDays(DAY, 1)), text: '가상 서류' }, '지난 시각은 내일');
  assert.deepEqual(parseOnce('내일 09:00 가상 서류', now), { at: T('09:00', addDays(DAY, 1)), text: '가상 서류' });
  assert.equal(parseOnce('오늘 09:00 가상 서류', now).error, 'past');
  assert.equal(parseOnce('가상 전화하기', now).error, 'time');
  assert.equal(parseOnce('15:00', now).error, 'text');
});

function cmdCtx(handlers, now = T('14:00')) {
  const calls = [];
  return { calls, now: () => now, appUrl: p => `https://example.test/app/${p}`, tool: async (name, args) => { calls.push([name, args]); return handlers[name] ? handlers[name](args) : { ok: false, code: 'NOT_READY' }; } };
}
const cmd = (name, title = '', body = '') => ({ name, title, body, raw: '', messageId: 1, replyTo: null, forwarded: null, files: [], date: 0 });

test('명령: 알림(목록·새로)·알림설정·약속', async () => {
  assert.deepEqual(Object.keys(feature.commands), ['알림', '알림설정', '약속', '한장']);
  // 새 알림: 저장 도구를 한 번, 못 알아들으면 부르지 않는다.
  let ctx = cmdCtx({ tgb_alert_time_set: () => ({ ok: true, data: { id: 'i1' } }) });
  let r = await feature.commands['알림'].run(ctx, cmd('알림', '15:00 가상 전화하기'));
  assert.match(r.text, /알림 예약했어요 · 오늘 15:00 · 가상 전화하기/);
  assert.deepEqual(ctx.calls, [['tgb_alert_time_set', { text: '가상 전화하기', at: new Date(T('15:00')).toISOString() }]]);
  ctx = cmdCtx({});
  r = await feature.commands['알림'].run(ctx, cmd('알림', '가상 전화하기'));
  assert.equal(ctx.calls.length, 0, '못 알아들으면 만들지 않는다');
  // 저장됐는지 모르면 만들었다고 하지 않는다.
  ctx = cmdCtx({ tgb_alert_time_set: () => ({ ok: false, code: 'UNKNOWN' }) });
  r = await feature.commands['알림'].run(ctx, cmd('알림', '15:00 가상'));
  assert.match(r.text, /확인 못 했어요/);
  // 목록.
  ctx = cmdCtx({ tgb_alerts_get: () => ({ ok: true, data: { prefs: {}, items: [{ id: 'i1', kind: 'once', text: '가상 전화', at: new Date(T('15:00')).toISOString() }, { id: 'i2', kind: 'task', task_id: 't', at: new Date(T('09:00', addDays(DAY, 1))).toISOString() }] } }) });
  r = await feature.commands['알림'].run(ctx, cmd('알림'));
  assert.match(r.text, /1\. 오늘 15:00 · 가상 전화\n2\. 내일 09:00 · 할 일 알림/);
  assert.deepEqual(r.buttons[0].map(b => b.action), ['alerts.item_off', 'alerts.item_off']);
  // 설정.
  ctx = cmdCtx({ tgb_alerts_set: a => ({ ok: true, data: { prefs: { [a.kind]: { on: a.on, time: a.time } } } }) });
  r = await feature.commands['알림설정'].run(ctx, cmd('알림설정', '아침 08:00'));
  assert.deepEqual(ctx.calls[0], ['tgb_alerts_set', { kind: 'morning', time: '08:00', on: true }]);
  assert.match(r.text, /켬 · 아침 알림 08:00/);
  r = await feature.commands['알림설정'].run(ctx, cmd('알림설정', '저녁 끄기'));
  assert.deepEqual(ctx.calls[1], ['tgb_alerts_set', { kind: 'evening', on: false }]);
  assert.match(r.text, /끔 · 저녁 남은 일/);
  ctx = cmdCtx({});
  r = await feature.commands['알림설정'].run(ctx, cmd('알림설정', '일정 08:00'));
  assert.equal(ctx.calls.length, 0);
  assert.match(r.text, /시각을 바꿀 수 없어요/);
  // 약속: 서버에서 꺼 둔 작업공간이면 [앱에서 열기]만, 아니면 줄마다 [지킴]·[됐어].
  r = await feature.commands['약속'].run(cmdCtx({ tgb_waiting_list: () => ({ ok: true, data: { rows: [PROMISE], count: 1, hidden: 0, can_close: false } }) }), cmd('약속'));
  assert.deepEqual(r.buttons, [[{ label: '앱에서 열기', url: 'https://example.test/app/?view=basket' }]]);
  r = await feature.commands['약속'].run(cmdCtx({ tgb_waiting_list: () => ({ ok: true, data: { rows: [PROMISE], count: 1, hidden: 0, can_close: true } }) }), cmd('약속'));
  assert.deepEqual(r.buttons[0].map(b => b.label), ['1 지킴', '1 됐어']);
});

test('단추: 1시간 뒤·10분 뒤·이 회의 그만·지킴·됐어와 되돌리기(꺼 둔 곳은 앱으로)·계속 쓰기', async () => {
  const names = Object.keys(feature.actions);
  for (const n of names) assert.match(n, /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$/, n);
  for (const n of ['alerts.task_done', 'alerts.task_tomorrow', 'alerts.item_later', 'alerts.event_again', 'alerts.promise_close', 'alerts.promise_undo', 'alerts.meeting_mute', 'alerts.keep_using']) assert.ok(names.includes(n), n);
  const now = T('14:00');
  let ctx = cmdCtx({ tgb_alert_time_set: () => ({ ok: true, data: {} }) }, now);
  let r = await feature.actions['alerts.item_later'](ctx, { item: 'i1', minutes: 60 });
  assert.deepEqual(ctx.calls[0], ['tgb_alert_time_set', { id: 'i1', at: new Date(now + 60 * MIN).toISOString() }]);
  assert.match(r.text, /15:00에 다시/);
  r = await feature.actions['alerts.event_again'](ctx, { title: '가상회의', start: T('14:30') });
  assert.deepEqual(ctx.calls[1], ['tgb_alert_time_set', { text: '14:30 가상회의', at: new Date(now + 10 * MIN).toISOString() }]);
  ctx = cmdCtx({ tgb_alerts_set: () => ({ ok: true, data: { prefs: {} } }) });
  await feature.actions['alerts.meeting_mute'](ctx, { id: 'm1' });
  assert.deepEqual(ctx.calls[0], ['tgb_alerts_set', { mute: 'm1' }]);
  ctx = cmdCtx({ tgb_commitment_close: () => ({ ok: false, code: 'CLOSED' }) });
  r = await feature.actions['alerts.promise_close'](ctx, { id: PROMISE.id, to: 'fulfilled' });
  assert.deepEqual(r.buttons, [[{ label: '앱에서 열기', url: 'https://example.test/app/?view=basket' }]]);
  // 닫으면 그 줄 하나만 처리하고, 새 약속 id로 [되돌리기]를 10분 동안 붙인다(한 번만 눌린다).
  const NEW_ID = 'bbbbbbbb-0000-4000-8000-000000000002';
  ctx = cmdCtx({ tgb_commitment_close: a => ({ ok: true, data: { status: a.to, id: NEW_ID, action: 'close' } }) });
  r = await feature.actions['alerts.promise_close'](ctx, { id: PROMISE.id, to: 'cancelled' });
  assert.match(r.text, /됐어으로 닫았어요/);
  assert.deepEqual(ctx.calls, [['tgb_commitment_close', { id: PROMISE.id, to: 'cancelled' }]]);
  assert.deepEqual(r.buttons, [[{ label: '되돌리기', action: 'alerts.promise_undo', data: { id: NEW_ID }, ttl: 600 }]]);
  assert.equal(PROMISE_UNDO_TTL, 600);
  assert.ok(!r.buttons[0][0].reuse, '되돌리기 단추는 한 번만');
  r = await feature.actions['alerts.promise_close'](ctx, { id: 'x', to: 'deleted' });
  assert.equal(ctx.calls.length, 1, '모르는 값은 도구를 부르지 않는다');
  r = await feature.actions['alerts.promise_close'](ctx, { id: PROMISE.id, to: 'undo' });
  assert.equal(ctx.calls.length, 1, '닫기 단추로는 되돌리기를 부르지 못한다');
  // 두 번 누름·옛 단추·그사이 앱에서 바뀐 줄: DB 거절을 그대로 알리고 단추를 붙이지 않는다.
  for (const code of ['CHANGED', 'NOT_FOUND']) {
    ctx = cmdCtx({ tgb_commitment_close: () => ({ ok: false, code }) });
    r = await feature.actions['alerts.promise_close'](ctx, { id: PROMISE.id, to: 'fulfilled' });
    assert.match(r.text, /이미 처리됐거나 그사이 앱에서 바뀐 약속/);
    assert.ok(!r.buttons || !r.buttons.length);
  }
  // 되돌리기: 새 약속 id로 to='undo' 한 번. 10분 지남·이미 되돌림(NOT_FOUND), 그사이 바뀜(CHANGED)은 거절을 알린다.
  ctx = cmdCtx({ tgb_commitment_close: () => ({ ok: true, data: { action: 'undo' } }) });
  r = await feature.actions['alerts.promise_undo'](ctx, { id: NEW_ID });
  assert.deepEqual(ctx.calls, [['tgb_commitment_close', { id: NEW_ID, to: 'undo' }]]);
  assert.match(r.text, /되돌렸어요/);
  assert.ok(!r.buttons || !r.buttons.length);
  ctx = cmdCtx({ tgb_commitment_close: () => ({ ok: false, code: 'NOT_FOUND' }) });
  assert.match((await feature.actions['alerts.promise_undo'](ctx, { id: NEW_ID })).text, /10분이 지났거나 이미 되돌렸어요/);
  ctx = cmdCtx({ tgb_commitment_close: () => ({ ok: false, code: 'CHANGED' }) });
  assert.match((await feature.actions['alerts.promise_undo'](ctx, { id: NEW_ID })).text, /그사이 앱에서 바뀌어서 되돌리지 못했어요/);
  ctx = cmdCtx({ tgb_commitment_close: () => ({ ok: false, code: 'UNKNOWN' }) });
  r = await feature.actions['alerts.promise_undo'](ctx, { id: NEW_ID });
  assert.equal(r.text, '되돌렸는지 확인하지 못했어요. 다시 눌러 주세요.', '모르면 되돌렸다고 하지 않는다');
  assert.deepEqual(r.buttons, [[{ label: '다시 되돌리기', action: 'alerts.promise_undo', data: { id: NEW_ID, unsure: true } }]]);
  ctx = cmdCtx({ tgb_commitment_close: () => ({ ok: false, code: 'RATE_LIMITED' }) });
  r = await feature.actions['alerts.promise_undo'](ctx, { id: NEW_ID });
  assert.deepEqual(r.buttons[0][0].data, { id: NEW_ID });
  // 다시 눌러 성공.
  ctx = cmdCtx({ tgb_commitment_close: () => ({ ok: true, data: { action: 'undo' } }) });
  assert.match((await feature.actions['alerts.promise_undo'](ctx, { id: NEW_ID, unsure: true })).text, /^되돌렸어요/);
  ctx = cmdCtx({});
  r = await feature.actions['alerts.keep_using'](ctx, {});
  assert.equal(ctx.calls.length, 0);
  assert.match(r.text, /계속 쓸게요/);
  assert.deepEqual(buildEvent({ key: 'k', event: ev('p', '10:00') }).buttons[0].map(b => b.label), ['10분 뒤 다시']);
});

// ── 정적 시험 ────────────────────────────────────────────────────────────────────────────────
const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const stripComments = s => s.replace(/^\s*(\/\/|--)[^\n]*/gm, '').replace(/\s(\/\/|--) [^\n]*/g, '');

test('정적: 로그 없음, 가족·통화 도구를 부르지 않음, 열쇠·서버 키를 다루지 않음, 예약은 읽기만', async () => {
  for (const p of ['supabase/functions/_shared/tg-bot/alert-engine.mjs', 'supabase/functions/_shared/tg-bot/features/alerts.mjs']) {
    const src = stripComments(await read(p));
    assert.ok(!/console\./.test(src), `${p}: 로그 호출 없음`);
    assert.ok(!/web2_family|web2_call|web2_recording|web2_tg_|web2_day/.test(src), `${p}: 가족·통화·녹음·텔레그램·일기 도구 없음`);
    assert.ok(!/serviceFetch|SERVICE_ROLE|refresh_token|Deno\.env|\bfetch\(/.test(src), `${p}: 열쇠·서버 키·직접 통신 없음`);
  }
  // 예약 실행 파일은 기록을 바꾸는 도구를 부르지 않는다(알림 장부 도구와 읽기 도구만), 구글에도 쓰지 않는다.
  const engine = stripComments(await read('supabase/functions/_shared/tg-bot/alert-engine.mjs'));
  const tools = [...engine.matchAll(/'(tgb_[a-z_]+|web2_[a-z_]+)'/g)].map(m => m[1]);
  assert.deepEqual([...new Set(tools)].sort(), ['tgb_alert_mark', 'tgb_alerts_due', 'tgb_meeting_brief']);
  assert.ok(!/setTaskDone|moveTask|addTask|addEvent/.test(engine), '예약은 구글에 쓰지 않는다');
});

test('정적: migration — 함수마다 첫 문지기, 가족·통화 표 없음, 스위치·권한, 5분 예약', async () => {
  const code = stripComments(await read('supabase/migrations/20261226010000_tgb_alerts.sql'));
  const fns = [...code.matchAll(/create or replace function private\.app_mcp_w_(tgb_[a-z_]+)\(p_args jsonb\)([\s\S]*?)\n\$\$;/g)];
  assert.deepEqual(fns.map(m => m[1]).sort(), ['tgb_alert_mark', 'tgb_alert_time_set', 'tgb_alerts_due', 'tgb_alerts_get', 'tgb_alerts_set', 'tgb_commitment_close', 'tgb_meeting_brief', 'tgb_waiting_list']);
  const READ = ['tgb_alerts_get', 'tgb_alerts_due', 'tgb_waiting_list', 'tgb_meeting_brief'];
  for (const [, name, body] of fns) {
    assert.match(body, /security invoker\s+set search_path = ''/, `${name}: INVOKER·search_path`);
    const gate = READ.includes(name) ? `private.app_mcp_tgb_read_gate('${name}')` : `private.app_mcp_write_gate('${name}')`;
    const at = body.indexOf(gate);
    assert.ok(at > 0, `${name}: 문지기 ${gate}`);
    // 문지기 앞에는 입력 칸 검사 한 줄뿐: 표를 읽거나 쓰지 않는다.
    const before = body.slice(body.indexOf('\nbegin'), at);
    assert.ok(!/public\./.test(before), `${name}: 문지기 앞에 표 접근 없음`);
    assert.ok(new RegExp(`revoke all on function private\\.app_mcp_w_${name}\\(jsonb\\) from public, anon, service_role;\\s*grant execute on function private\\.app_mcp_w_${name}\\(jsonb\\) to authenticated;`).test(code), `${name}: 권한`);
    if (READ.includes(name)) assert.ok(!/\b(insert into|delete from)\b|\bupdate public\./.test(body), `${name}: 읽기 도구는 쓰지 않는다`);
  }
  assert.ok(!/app_family|app_call|app_feed|app_recording|app_meeting_recordings|app_diary|rtw_/.test(code), '가족·통화·녹음·수집 표를 읽지 않는다');
  const mark = fns.find(m => m[1] === 'tgb_alert_mark')[2];
  assert.ok(!/app_mcp_write_note/.test(mark), '알림 장부 표시는 쓰기 기록·쓰기 상한에 세지 않는다');
  assert.ok(!/(insert into|update|delete from) public\.(?!app_tg_bot_alert_)/.test(mark), '알림 장부 표만 바꾼다');
  const close = fns.find(m => m[1] === 'tgb_commitment_close')[2];
  assert.match(close, /promise_close_on[\s\S]*'CLOSED'[\s\S]*public\.app_ledger_commitment_close\(v_id, v_to\)/, '스위치를 먼저 보고 기존 함수를 그대로 부른다');
  assert.ok(!/(insert into|update) public\.app_ledger/.test(close), '원장 표를 직접 고치지 않는다');
  assert.match(code, /promise_close_on boolean not null default false/);
  assert.match(code, /grant insert \(workspace_id\) on table public\.app_tg_bot_alert_state to authenticated;/);
  assert.ok(!/grant update \([^)]*promise_close_on/.test(code), '스위치 칸은 API 역할이 못 고친다');
  assert.ok(!/\bto (anon|public)\b/i.test(code), 'anon·PUBLIC 권한 없음');
  // 지난 약속 봇 단추 열기(20261226060000): 문지기의 따로 막기 줄을 빼고, 스위치는 '끄는 스위치'(처음 값 켜짐, SQL로만), 되돌리기는 기존 함수로.
  const open = await readFile(new URL('../supabase/migrations/20261226060000_tgb_commitment_close_open.sql', import.meta.url), 'utf8');
  const gate = open.match(/create or replace function private\.app_mcp_write_gate\(p_tool text\)[\s\S]*?\n\$\$;\n/)[0];
  assert.ok(!/app_workspace_has_feature/.test(gate) && /app_mcp_bot_write_tools\(\)/.test(gate) && /pg_catalog\.left\(p_tool, 4\) = 'tgb_' and coalesce\(v_c ->> 'kind', ''\) <> 'bot'/.test(gate), '봇 연결만·봇 목록만은 그대로, 별도 이름 줄만 없다');
  const close2 = open.match(/create or replace function private\.app_mcp_w_tgb_commitment_close\(p_args jsonb\)[\s\S]*?\n\$\$;\n/)[0];
  assert.match(close2, /app_mcp_write_gate\('tgb_commitment_close'\)[\s\S]*promise_close_on[\s\S]*'CLOSED'[\s\S]*interval '10 minutes'[\s\S]*public\.app_ledger_commitment_close_undo\(v_id\)[\s\S]*public\.app_ledger_commitment_close\(v_id, v_to\)/);
  assert.ok(!/(insert into|update|delete from) public\.app_ledger/.test(close2), '원장 표를 직접 고치지 않는다(지우기 없음)');
  assert.match(open, /alter column promise_close_on set default true;/);
  assert.ok(!/grant [^;]*promise_close_on/.test(open) && !/\bto (anon|public)\b/i.test(open) && !/app_operator_features_feature_check/.test(open), '스위치 칸 권한·기능 이름 제약은 건드리지 않는다');
  for (const t of ['state', 'items', 'sent']) assert.match(code, new RegExp(`alter table public\\.app_tg_bot_alert_${t} enable row level security;`));
  assert.match(code, /revoke all on function public\.app_tg_bot_alerts_wake\(\) from public, anon, authenticated, service_role;\s*grant execute on function public\.app_tg_bot_alerts_wake\(\) to service_role;/);
  assert.ok(!/cron\.schedule|net\.http/.test(code), '이 파일에는 예약·바깥 호출이 없다');
  // 5분 예약 파일: 값이 본문에 없고, 깰 사람이 없으면 부르지 않는다.
  const cron = stripComments(await read('supabase/migrations/20261226010100_tgb_alert_cron.sql'));
  assert.match(cron, /cron\.schedule\('web2_tgb_alert_tick', '\*\/5 \* \* \* \*'/);
  const job = cron.slice(cron.indexOf('do $tick$'), cron.indexOf('$tick$;'));
  const wakeAt = job.indexOf('app_tg_bot_alerts_wake()) = 0');
  assert.ok(wakeAt > 0 && wakeAt < job.indexOf('net.http_post('), '깨울 사람을 먼저 본다');
  assert.ok(job.indexOf('vault.decrypted_secrets') > wakeAt, '깰 사람이 없으면 금고도 읽지 않는다');
  assert.ok(!/https:\/\/[a-z0-9]{20}\.supabase\.co/.test(cron) && !/eyJ|sb_secret/.test(cron), '주소·열쇠 값 없음');
});

test('승인형 DB 검사(확장 규칙)를 통과한다', async () => {
  const { prepareMigration } = await import('../scripts/ops/db-migration-plan.mjs');
  const plan = prepareMigration({ mode: 'dry-run', version: '20261226010000', runId: '1', root: new URL('../', import.meta.url).pathname });
  assert.equal(plan.name, 'tgb_alerts');
});

// ── 구글 연결이 끊긴 날 ──────────────────────────────────────────────────────────────────────
const cutLink = (w, r = { ok: false, code: 'NOT_CONNECTED', reconnect: true }) => { for (const k of ['listEvents', 'listTasks', 'getEvent', 'getTask']) w.g[k] = async () => r; };
const linkTexts = rs => rs.filter(r => /구글 연결이 끊겨/.test(r.text));

test('연결 끊김: 하루 한 번 한 줄과 [앱에서 열기], 밤에는 미루고 다음 날 다시', async () => {
  const w = makeWorld();
  cutLink(w);
  assert.equal((await w.tick('00:05')).length, 0, '밤에는 보내지 않는다');
  const first = await w.tick('07:00');
  assert.equal(linkTexts(first).length, 1);
  assert.equal(first[0].text.split('\n').length, 1);
  assert.deepEqual(first[0].buttons, [[{ label: '앱에서 열기', url: 'https://example.test/app/?view=tasks' }]]);
  assert.equal(first[0].alert, `glink:${DAY}`);
  assert.match(first[0].alert, /^[a-z_]{3,12}:[A-Za-z0-9_.:@-]{1,180}$/, 'DB가 받는 열쇠 모양');
  let more = 0;
  for (const hm of ['07:05', '09:00', '12:00', '17:30', '21:55']) more += linkTexts(await w.tick(hm)).length;
  assert.equal(more, 0, '같은 날 다시 없음');
  assert.equal(linkTexts(await w.tick('07:00', addDays(DAY, 1))).length, 1);
  // 보내지 못했으면 다시 보낸다.
  const f = makeWorld(); cutLink(f);
  const [r] = await f.tick('10:00');
  await tickFailed(f.ctx, [r.alert]);
  assert.equal(linkTexts(await f.tick('10:05')).length, 1);
});

test('연결 끊김: 잠깐의 오류·한 번도 연결 안 함·구글 알림을 다 끈 사람에게는 보내지 않는다', async () => {
  for (const r of [{ ok: false, code: 'UNAVAILABLE' }, { ok: false, code: 'UNKNOWN' }, { ok: false, code: 'NOT_CONNECTED' }]) {
    const w = makeWorld(); cutLink(w, r);
    assert.equal((await w.tick('10:00')).length, 0, r.code);
  }
  const off = makeWorld(); cutLink(off);
  off.prefs = Object.fromEntries(['morning', 'prep_eve', 'prep_day', 'event', 'evening'].map(k => [k, { on: false }]));
  assert.equal((await off.tick('10:00')).length, 0);
});

test('연결 끊김: 복사본이 아직 새것이어도 보내기 직전 확인에서 끊긴 것을 알면 알린다', async () => {
  const w = makeWorld({ events: [gEvent('p1', '10:00', { work: false })] });
  await w.tick('09:00');
  cutLink(w);
  assert.equal(linkTexts(await w.tick('09:30')).length, 1);
});

test('권한 빠짐: 무엇이 안 되는지 하루 한 번, 끊김 알림과 같은 열쇠라 겹치지 않는다. 사용량 제한은 없음', async () => {
  const noScope = { ok: false, code: 'NOT_CONNECTED', scope: true };
  const cal = makeWorld(); cal.g.listEvents = async () => noScope;
  const [c] = (await cal.tick('10:00')).filter(r => /권한/.test(r.text));
  assert.equal(c.text, '구글 캘린더 권한이 빠져 일정 알림이 멈췄어요. 앱에서 다시 연결해 주세요.');
  assert.equal(c.alert, `glink:${DAY}`);
  assert.deepEqual(c.buttons, [[{ label: '앱에서 열기', url: 'https://example.test/app/?view=calendar' }]]);
  cutLink(cal);
  assert.equal((await cal.tick('12:00')).filter(r => /다시 연결/.test(r.text)).length, 0, '같은 날 한 번');
  const tasks = makeWorld(); tasks.g.listTasks = async () => noScope;
  const [t] = (await tasks.tick('10:00')).filter(r => /권한/.test(r.text));
  assert.equal(t.text, '구글 할 일 권한이 빠져 할 일 알림이 멈췄어요. 앱에서 다시 연결해 주세요.');
  assert.deepEqual(t.buttons, [[{ label: '앱에서 열기', url: 'https://example.test/app/?view=tasks' }]]);
  const busy = makeWorld(); cutLink(busy, { ok: false, code: 'RATE_LIMITED' });
  assert.equal((await busy.tick('10:00')).length, 0);
  // 할 일을 쓰는 알림을 모두 끈 사람에게 할 일 권한 이야기는 하지 않는다.
  const off = makeWorld(); off.g.listTasks = async () => noScope;
  off.prefs = Object.fromEntries(['morning', 'evening'].map(k => [k, { on: false }]));
  assert.equal((await off.tick('10:00')).filter(r => /권한/.test(r.text)).length, 0);
});
