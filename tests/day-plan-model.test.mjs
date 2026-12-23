// DAY-열고닫기(고른 안 docs/design/approved/day-open-close.md): 시작 전 준비·퇴근 전 정리 계산 한 곳(app/day-plan-model.mjs). 가짜 자료만(가상지부·가상회사).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/day-plan-model.mjs';

const TODAY = '2026-12-24', YDAY = '2026-12-23';
const item = (id, title, due, extra = {}) => ({id, text: title, task: {id, title, due: due ? `${due}T00:00:00.000Z` : null, status: 'needsAction', ...extra}, open: {type: 'task', id}});
const TASKS = {loading: false, overdue: [item('t1', '가상지부 회비 정리', '2026-12-21'), item('t2', '교섭 자료 2차 수정', YDAY)], todo: [item('t3', '홍보물 시안 검토', TODAY), item('t4', '가상회사 답장', TODAY)],
  done: [item('t5', '회의실 예약', TODAY, {status: 'completed'})]};
const K = Object.fromEntries(['t1', 't2', 't3', 't4', 't5', 't9'].map(id => [id, M.taskKey(id)]));
const H = i => `ab12cd${String(i).padStart(2, '0')}`;

test('열쇠: 할 일 id → 소문자 영문·숫자 8자(같은 id면 같은 열쇠, 제목이 들어가지 않음)', () => {
  for (const k of Object.values(K)) assert.match(k, /^[0-9a-z]{8}$/);
  assert.equal(new Set(Object.values(K)).size, 6);
  assert.equal(M.taskKey('t1'), K.t1);
});

test('모양 검사: DB 검사(migration 20261226140000)와 같은 표', () => {
  // tests/auth-handoff/profile-view-prefs-day-plan.test.mjs의 GOOD·BAD와 같은 값
  const GOOD = [{open: {day: TODAY}}, {open: {day: TODAY, picks: []}}, {open: {day: TODAY, picks: [H(1), H(2), H(3)]}}, {close: {day: TODAY}}, {close: {day: TODAY, at: '2026-12-24T09:02:03Z'}},
    {close: {day: TODAY, first: H(1)}}, {close: {day: TODAY, moved: Array.from({length: 20}, (_, i) => H(i))}}, {open: {day: '2026-12-25'}, close: {day: TODAY, moved: [H(1)]}},
    {open: {day: TODAY, picks: [H(1), '0123abcd']}, close: {day: TODAY, at: '2026-12-24T09:02:03.456Z', first: H(1), moved: [H(1)]}}];
  const BAD = [null, {}, [], 'x', 1, {open: {}}, {open: []}, {open: 'x'}, {close: {}}, {open: {picks: [H(1)]}}, {open: {day: TODAY, picks: [H(1), H(2), H(3), H(4)]}}, {open: {day: TODAY, picks: ['AB12CD34']}},
    {open: {day: TODAY, picks: ['가상 제목']}}, {open: {day: TODAY, picks: [1]}}, {open: {day: TODAY, picks: 'ab12cd34'}}, {open: {day: '12-24'}}, {open: {day: 20261224}}, {open: {day: TODAY, title: '가상 제목'}},
    {open: {day: TODAY, at: '2026-12-24T09:02:03Z'}}, {close: {day: TODAY, at: '2026-12-24'}}, {close: {day: TODAY, at: '2026-12-24T09:02:03+09:00'}}, {close: {day: TODAY, at: 1}},
    {close: {day: TODAY, first: 'ab12'}}, {close: {day: TODAY, first: 1}}, {close: {day: TODAY, moved: []}}, {close: {day: TODAY, moved: ['ab12cd3']}}, {close: {day: TODAY, moved: Array.from({length: 21}, (_, i) => H(i))}},
    {close: {day: TODAY, moved: 'ab12cd34'}}, {close: {day: TODAY, picks: [H(1)]}}, {close: {at: '2026-12-24T09:02:03Z'}}, {open: {day: TODAY}, close: {}}, {open: {day: TODAY}, days: 3}, {open: {day: TODAY}, streak: 5}];
  for (const v of GOOD) assert.equal(M.dayPlanOk(v), true, JSON.stringify(v));
  for (const v of BAD) assert.equal(M.dayPlanOk(v), false, JSON.stringify(v));
  const sql = readFileSync(new URL('../supabase/migrations/20261226140000_profile_view_prefs_day_plan.sql', import.meta.url), 'utf8');
  assert.match(sql, /jsonb_array_length\(view_prefs -> 'day_plan' -> 'open' -> 'picks'\) > 3/);
  assert.match(sql, /jsonb_array_length\(view_prefs -> 'day_plan' -> 'close' -> 'moved'\) > 20/);
  assert.equal(M.readPlan({open: {}}), null);
});

test('만드는 값은 모두 모양 검사를 지난다(시작·넘김·첫 일·닫기·다시 열기), 가장 최근 하루치만 남는다', () => {
  let plan = M.withStart(null, TODAY, [K.t1, K.t3, K.t1]);
  assert.deepEqual(plan, {open: {day: TODAY, picks: [K.t1, K.t3]}});
  assert.equal(M.dayPlanOk(M.withStart(null, TODAY, [])), true, '아무것도 고르지 않고 [시작]');
  plan = M.withMoved(plan, TODAY, K.t2); plan = M.withMoved(plan, TODAY, K.t2); plan = M.withMoved(plan, TODAY, K.t4);
  assert.deepEqual(plan.close, {day: TODAY, moved: [K.t2, K.t4]});
  plan = M.withFirst(plan, TODAY, K.t2);
  assert.equal(plan.close.first, K.t2);
  assert.equal(M.withFirst(plan, TODAY, K.t2).close.first, undefined, '같은 것을 다시 누르면 뺀다');
  plan = M.withShut(plan, TODAY, Date.parse('2026-12-24T09:00:00Z'));
  assert.equal(plan.close.at, '2026-12-24T09:00:00.000Z');
  assert.equal(M.shutToday(plan, TODAY), true);
  assert.equal(M.dayPlanOk(plan), true);
  const reopened = M.withReopen(plan, TODAY);
  assert.equal(M.shutToday(reopened, TODAY), false);
  assert.deepEqual(reopened.close, {day: TODAY, first: K.t2, moved: [K.t2, K.t4]}, '넘긴 일·첫 일은 그대로');
  const back = M.withoutMoved(M.withoutMoved(reopened, TODAY, K.t2), TODAY, K.t4);
  assert.equal('moved' in back.close, false);
  assert.equal(M.dayPlanOk(back), true);
  // 다음 날 [시작]: 어제 닫은 값은 남고 어제 고른 것은 버린다. 그다음 날 닫으면 그제 값은 없다.
  const next = M.withStart(plan, '2026-12-25', [K.t3]);
  assert.deepEqual(next, {open: {day: '2026-12-25', picks: [K.t3]}, close: plan.close});
  const later = M.withShut(next, '2026-12-25', Date.parse('2026-12-25T09:00:00Z'));
  assert.equal(later.close.day, '2026-12-25'); assert.equal('moved' in later.close, false);
  assert.deepEqual(M.withStart(plan, '2026-12-27', []), {open: {day: '2026-12-27', picks: []}}, '며칠 건너뛰면 옛 닫음은 버린다(쌓이지 않음)');
  // 넘긴 일은 20개까지(오래된 것부터 버림)
  let many = null; for (let i = 0; i < 25; i++) many = M.withMoved(many, TODAY, H(i));
  assert.equal(many.close.moved.length, 20); assert.equal(many.close.moved[0], H(5)); assert.equal(M.dayPlanOk(many), true);
});

test('[꼭]은 셋까지 — 넷째는 받지 않고 full', () => {
  let r = M.togglePick([], K.t1); r = M.togglePick(r.picks, K.t2); r = M.togglePick(r.picks, K.t3);
  assert.deepEqual(r, {picks: [K.t1, K.t2, K.t3], full: false});
  assert.deepEqual(M.togglePick(r.picks, K.t4), {picks: [K.t1, K.t2, K.t3], full: true});
  assert.deepEqual(M.togglePick(r.picks, K.t2), {picks: [K.t1, K.t3], full: false});
});

test('입구(C①): 허용일 때만, 정오 전 준비 · 17시 뒤 정리 · 닫은 날 다시 열기 — 낮에는 없음', () => {
  const at = (hour, plan = null, allowed = true) => M.entryFor({allowed, hour, plan, today: TODAY});
  assert.deepEqual(at(8), {key: 'open', label: '시작 전 준비'});
  assert.deepEqual(at(11), {key: 'open', label: '시작 전 준비'});
  assert.equal(at(12), null); assert.equal(at(16), null);
  assert.deepEqual(at(17), {key: 'close', label: '퇴근 전 정리'});
  assert.deepEqual(at(21), {key: 'close', label: '퇴근 전 정리'});
  const shut = M.withShut(null, TODAY, Date.parse('2026-12-24T09:00:00Z'));
  assert.deepEqual(at(21, shut), {key: 'reopen', label: '다시 열기'});
  assert.deepEqual(at(8, shut), {key: 'reopen', label: '다시 열기'});
  assert.deepEqual(at(8, M.withShut(null, YDAY, 0)), {key: 'open', label: '시작 전 준비'}, '어제 닫은 것은 오늘과 무관');
  // 허용이 아니면(운영자 작업공간이 아니거나 DB 적용 전) 어느 시각에도 입구가 없다
  for (const h of [8, 14, 17, 21]) { assert.equal(at(h, null, false), null); assert.equal(at(h, shut, false), null); }
  assert.equal(M.entryFor({hour: 8, today: TODAY}), null, '허용 답이 없으면 없음');
});

test('홈 줄 꼭 할 것 n/m: 고른 것 가운데 오늘 끝낸 것을 센다, 고른 것이 없으면 칸이 없다', () => {
  assert.equal(M.picksPart({plan: null, tasks: TASKS, today: TODAY}), null);
  assert.equal(M.picksPart({plan: M.withStart(null, TODAY, []), tasks: TASKS, today: TODAY}), null);
  const plan = M.withStart(null, TODAY, [K.t1, K.t3, K.t5]);
  assert.deepEqual(M.picksPart({plan, tasks: TASKS, today: TODAY}), {key: 'picks', label: '꼭 할 것', count: 1, total: 3, text: '1/3', late: false});
  assert.equal(M.picksPart({plan, tasks: TASKS, today: '2026-12-25'}), null, '어제 고른 것은 오늘 줄에 없다');
});

test('준비 한 장: 지남 → 오늘 마감 차례, 어제 넘김 표시, 어제 남긴 한 줄, 첫 일은 [꼭]이 미리 켜짐', () => {
  assert.deepEqual(M.openSheet({tasks: {loading: true}, today: TODAY}), {ready: false});
  const plain = M.openSheet({tasks: TASKS, plan: null, today: TODAY});
  assert.deepEqual(plain.items.map(i => i.id), ['t1', 't2', 't3', 't4']);
  assert.deepEqual(plain.items.map(i => i.dayText), ['3일 지남', '1일 지남', '오늘', '오늘']);
  assert.equal(plain.note, ''); assert.deepEqual(plain.picks, []); assert.equal(plain.items.some(i => i.moved || i.picked), false);
  const yesterday = {close: {day: YDAY, at: '2026-12-23T09:00:00.000Z', first: K.t3, moved: [K.t3, K.t2]}};
  const lines = ['거래처 통화', `${M.NOTE_HEAD} 시안은 2안으로 정리하기`];
  const s = M.openSheet({tasks: TASKS, plan: yesterday, today: TODAY, lastLines: lines});
  assert.equal(s.note, '시안은 2안으로 정리하기');
  assert.deepEqual(s.items.filter(i => i.moved).map(i => i.id), ['t2', 't3']);
  assert.deepEqual(s.picks, [K.t3]); assert.equal(s.items.find(i => i.id === 't3').picked, true);
  // 화면이 들고 있는 고름이 이긴다(첫 일을 껐을 때)
  assert.deepEqual(M.openSheet({tasks: TASKS, plan: yesterday, today: TODAY, picks: []}).picks, []);
  // 오늘 [시작]한 뒤 다시 열면 저장한 고름. 사라진 할 일의 열쇠는 뺀다.
  const started = M.withStart(yesterday, TODAY, [K.t1, K.t9]);
  assert.deepEqual(M.openSheet({tasks: TASKS, plan: started, today: TODAY}).picks, [K.t1]);
  assert.equal(M.openSheet({tasks: TASKS, plan: M.withStart(null, TODAY, [K.t1, K.t2, K.t3]), today: TODAY}).full, true);
});

test('건너뛴 날 탓하지 않음: 어제가 아닌 닫음은 한 줄·어제 넘김·미리 켠 [꼭]이 그냥 없다', () => {
  const old = {close: {day: '2026-12-22', at: '2026-12-22T09:00:00.000Z', first: K.t3, moved: [K.t2]}};
  const s = M.openSheet({tasks: TASKS, plan: old, today: TODAY, lastLines: [`${M.NOTE_HEAD} 지난 글`]});
  assert.equal(s.note, ''); assert.deepEqual(s.picks, []); assert.equal(s.items.some(i => i.moved), false);
  // 모델이 내는 글자 어디에도 탓하는 말·세는 말이 없다
  const src = readFileSync(new URL('../app/day-plan-model.mjs', import.meta.url), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  assert.doesNotMatch(src, /연속|달성|점수|안 했|못 했|streak/);
});

test("머리말 줄: '내일의 나에게:' 줄 찾기(마지막 것) · 주간 재료에서 빼기", () => {
  assert.equal(M.noteLine('  시안은\n2안으로  '), '내일의 나에게: 시안은 2안으로');
  assert.equal(M.noteFrom(['한 일', '내일의 나에게: 처음', '또 한 일', '내일의 나에게:   나중  ']), '나중');
  assert.equal(M.noteFrom(['한 일']), ''); assert.equal(M.noteFrom(null), '');
  assert.deepEqual(M.withoutNoteLines(['한 일', '내일의 나에게: 처음', ' 내일의 나에게: 둘', '내일 할 일']), ['한 일', '내일 할 일']);
});

test('정리 한 장: 끝낸 것(할 일·오늘 한 일 줄·보고 — 머리말 줄 빼고), 남은 것, 넘긴 일·첫 일 이름', () => {
  assert.deepEqual(M.closeSheet({tasks: null, today: TODAY}), {ready: false});
  const all = [...TASKS.overdue, ...TASKS.todo, ...TASKS.done].map(i => i.task).concat([{id: 't9', title: '내일로 넘긴 일', due: '2026-12-25T00:00:00.000Z'}]);
  let plan = M.withMoved(null, TODAY, K.t9); plan = M.withFirst(plan, TODAY, K.t9);
  const s = M.closeSheet({tasks: TASKS, plan, today: TODAY, lines: ['거래처 통화', '내일의 나에게: 시안 2안'], reports: ['가상지부 방문 기록', ''], all});
  assert.deepEqual(s.done, [{kind: 'task', text: '회의실 예약'}, {kind: 'line', text: '거래처 통화'}, {kind: 'report', text: '가상지부 방문 기록'}]);
  assert.deepEqual(s.left.map(i => i.id), ['t1', 't2', 't3', 't4']);
  assert.deepEqual(s.moved, [{key: K.t9, text: '내일로 넘긴 일'}]);
  assert.equal(s.first, K.t9); assert.equal(s.firstText, '내일로 넘긴 일'); assert.equal(s.note, '시안 2안');
  const empty = M.closeSheet({tasks: {loading: false, todo: [], overdue: [], done: []}, plan: null, today: TODAY});
  assert.deepEqual([empty.done, empty.left, empty.moved, empty.first, empty.note], [[], [], [], '', '']);
});

test('닫은 뒤 줄 글(E 조용히): 첫 일이 있으면 이름까지, 닫지 않았으면 빈 글', () => {
  const all = [{id: 't9', title: '내일로 넘긴 일'}];
  assert.equal(M.shutText({plan: null, today: TODAY, all}), '');
  let plan = M.withShut(null, TODAY, 0);
  assert.equal(M.shutText({plan, today: TODAY, all}), '오늘은 닫았어요');
  plan = M.withShut(M.withFirst(null, TODAY, K.t9), TODAY, 0);
  assert.equal(M.shutText({plan, today: TODAY, all}), '오늘은 닫았어요 · 내일 첫 일 내일로 넘긴 일');
  assert.equal(M.shutText({plan, today: TODAY, all: []}), '오늘은 닫았어요', '이름을 못 찾으면 이름 없이');
  assert.equal(M.shutText({plan, today: '2026-12-25', all}), '');
});

test("주간 정리 재료: 하루 기록 줄을 모으는 한 곳(journal-weekly.js)이 '내일의 나에게:' 머리말 줄을 뺀다", async () => {
  const src = readFileSync(new URL('../app/journal-weekly.js', import.meta.url), 'utf8');
  assert.match(src, /perDay\('lines', \(read, day\) => withoutNoteLines\(workLines\(read\?\.get\?\.\(day\)\)\)\)/);
  assert.equal((src.match(/workLines\(read/g) || []).length, 1, '하루 기록 줄을 재료로 모으는 곳은 하나뿐');
  // 실제 계산으로도: 머리말 줄이 든 하루 기록 행에서 재료 줄에는 한 일만 남는다.
  const {dayLines} = await import('../app/day-lines-model.mjs');
  assert.deepEqual(M.withoutNoteLines(dayLines({raw_text: '가상회사 통화\n\n내일의 나에게: 시안은 2안으로\n자료 정리'})), ['가상회사 통화', '자료 정리']);
});
