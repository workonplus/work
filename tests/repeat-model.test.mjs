// HAB-홈(요청 #4184): '습관' 숫자·글자 계산(app/repeat-model.mjs). 가짜 날짜만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {addDays, isoWeekday, weekStartOf, weekDaysOf, VIEW_ISO_ORDER, WEEK_HEAD_NAMES, viewWeekIndex, dueOn, lineCount, dailyStreak, filledWeeks, trackStat, chipValue, cadenceLabel, monthCells, shiftMonth,
  trackDraft, checkValues, isDay, cleanMealGoal, mealGoalOf, cleanCheckGoal, checkGoalOf} from '../app/repeat-model.mjs';

const T = '2026-12-12'; // 토요일
const set = (...days) => new Set(days);

test('날짜 셈: 서울 날짜 글자, 일요일 시작 주(요청 4599)', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(isoWeekday(T), 6);
  assert.equal(weekStartOf(T), '2026-12-06');
  assert.equal(weekStartOf('2026-12-06'), '2026-12-06');
  assert.equal(weekStartOf('2026-12-07'), '2026-12-06');
  assert.equal(weekStartOf('2026-12-13'), '2026-12-13'); // 일요일 = 새 주 첫날
  assert.equal(isDay('2026-02-30'), false);
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('그날 셀지(n/m): 매일·요일·주 n회·기록만', () => {
  const daily = {id: 'a', cadence: 'daily'}, wd = {id: 'b', cadence: 'weekdays', weekdays: [1, 3, 5]}, wk = {id: 'c', cadence: 'weekly_n', per_week: 2}, log = {id: 'd', cadence: 'log'};
  assert.equal(dueOn(daily, T, set()), true);
  assert.equal(dueOn(wd, T, set()), false);
  assert.equal(dueOn(wd, '2026-12-11', set()), true);
  assert.equal(dueOn(log, T, set(T)), false);
  assert.equal(dueOn(wk, T, set()), true);
  assert.equal(dueOn(wk, T, set('2026-12-08', '2026-12-09')), false); // 이번 주 이미 2번 = 채움
  assert.equal(dueOn(wk, T, set('2026-12-08', '2026-12-09', T)), true); // 그날 했으면 셈
  const done = new Map([['a', set(T)], ['b', set()], ['c', set()], ['d', set(T)]]);
  assert.deepEqual(lineCount([daily, wd, wk, log], done, T), {done: 1, total: 2});
});

test('연속·주 채움·시트 숫자: 오늘 아직이면 어제까지, 꺾이면 횟수만', () => {
  assert.equal(dailyStreak(set('2026-12-10', '2026-12-11'), T), 2);
  assert.equal(dailyStreak(set('2026-12-10', '2026-12-11', T), T), 3);
  assert.equal(dailyStreak(set('2026-12-09'), T), 0);
  assert.deepEqual(trackStat({cadence: 'daily'}, set('2026-12-11', T), T), {big: '연속 2일', small: '최근 30일 2번'});
  assert.deepEqual(trackStat({cadence: 'daily'}, set('2026-12-01'), T), {big: '최근 30일 1번', small: ''});
  const weeks = set('2026-11-24', '2026-11-25', '2026-12-01', '2026-12-03', '2026-12-08');
  assert.equal(filledWeeks(weeks, T, 2), 2);
  assert.deepEqual(trackStat({cadence: 'weekly_n', per_week: 2}, weeks, T), {big: '이번 주 1/2', small: '연속 2주 채움'});
  assert.deepEqual(trackStat({cadence: 'weekdays', weekdays: [1, 3, 5]}, set('2026-12-07', '2026-12-11'), T).big, '이번 주 2/3');
  assert.deepEqual(trackStat({cadence: 'log'}, set('2026-12-08', T), T), {big: '이번 주 2일', small: '최근 30일 2일'});
});

test('칩 값·주기 글자·달 격자', () => {
  assert.equal(chipValue({fields: {number_unit: '잔', minutes: true}}, {num: 6, minutes: 30}), '6잔 · 30분');
  assert.equal(chipValue({fields: {memo: true}}, {memo: '메모'}), '');
  assert.equal(cadenceLabel({cadence: 'weekdays', weekdays: [5, 1, 3]}), '월·수·금');
  assert.equal(cadenceLabel({cadence: 'weekdays', weekdays: [6, 1, 7]}), '일·월·토'); // 화면 순서(일요일 먼저), 저장 값(월=1…일=7)은 그대로
  assert.equal(cadenceLabel({cadence: 'weekly_n', per_week: 3}), '주 3회');
  const cells = monthCells('2026-12', set('2026-12-01'), T);
  assert.equal(cells.length, 42); // 늘 여섯 줄(요청 5175·5186)
  assert.equal(cells[0].day, '2026-11-29'); // 일요일부터
  assert.equal(cells.at(-1).day, '2027-01-09'); // 토요일까지
  assert.equal(cells.filter(c => c.inMonth).length, 31);
  assert.equal(cells.find(c => c.day === '2026-12-01').done, true);
  assert.equal(cells.find(c => c.day === T).today, true);
  assert.equal(cells.find(c => c.day === '2026-12-13').future, true);
});

test('만들기 칸 검사: 서버 제약과 같은 규칙', () => {
  assert.equal(trackDraft({name: '  '}).error, '이름을 적어 주세요.');
  assert.match(trackDraft({name: 'x'.repeat(21)}).error, /20자/);
  assert.deepEqual(trackDraft({name: ' 걷기 ', shape: 'check', cadence: 'daily', fields: {minutes: true}}).value, {name: '걷기', cadence: 'daily', per_week: null, weekdays: null, fields: {minutes: true}});
  assert.deepEqual(trackDraft({name: '웨이트', shape: 'sets', cadence: 'weekly_n', perWeek: 3, fields: {memo: true}}).value.fields, {});
  assert.equal(trackDraft({name: '웨이트', shape: 'sets', cadence: 'weekly_n', perWeek: 9}).error, '주 몇 회인지 1~7로 선택해 주세요.');
  assert.equal(trackDraft({name: '연락', shape: 'check', cadence: 'weekdays', weekdays: []}).error, '요일을 하나 이상 선택해 주세요.');
  assert.deepEqual(trackDraft({name: '연락', shape: 'check', cadence: 'weekdays', weekdays: [5, 1, 5]}).value.weekdays, [1, 5]);
  assert.match(trackDraft({name: '물', shape: 'check', fields: {number_unit: '잔', minutes: true, memo: true}}).error, /2개/);
  assert.equal(trackDraft({name: '물', shape: 'check', fields: {number_unit: true}}).value.fields.number_unit, '번');
  assert.equal(trackDraft({name: '식사', shape: 'meal'}).value.cadence, 'log');
});

test('기록 칸 값: 빈 칸은 null, 범위 밖은 버림, 있는 칸만', () => {
  const t = {fields: {number_unit: '잔', memo: true}};
  assert.deepEqual(checkValues(t, {num: '6', memo: '  공원 '}), {num: 6, memo: '공원'});
  assert.deepEqual(checkValues(t, {num: '', memo: ''}), {num: null, memo: null});
  assert.deepEqual(checkValues(t, {num: '-1', memo: 'x'.repeat(120)}).num, null);
  assert.equal([...checkValues(t, {memo: 'x'.repeat(120)}).memo].length, 100);
  assert.deepEqual(checkValues({fields: {minutes: true}}, {minutes: '2000'}), {minutes: null});
});

// HAB-모양바꾸기(요청 #4270): 음주 = 기록만 고정. 옛 서버 값이 '주 2회'여도 목표·연속·n/m을 세지 않고, 보내는 주기는 늘 log.
test('음주는 기록만: 목표·연속 없음, 머리 n/m 밖, 만들기·고치기 값은 log', async () => {
  const {isLog, isLogOnlyShape} = await import('../app/repeat-model.mjs');
  const T = '2026-12-12', set = (...d) => new Set(d);
  const old = {id: 'd', shape: 'drink', cadence: 'weekly_n', per_week: 2};
  assert.equal(isLogOnlyShape('drink'), true);
  assert.equal(isLogOnlyShape('meal'), false);
  assert.equal(isLog(old), true);
  assert.equal(cadenceLabel(old), '정하지 않음');
  const weeks = set('2026-11-30', '2026-12-01', '2026-12-07', '2026-12-08');
  const st = trackStat(old, weeks, T);
  assert.deepEqual(st, {big: '이번 주 2일', small: '최근 30일 4일'});
  assert.doesNotMatch(`${st.big} ${st.small}`, /\/|연속|채움/);
  assert.equal(dueOn(old, T, set(T)), false);
  assert.deepEqual(lineCount([old], new Map([['d', set(T)]]), T), {done: 0, total: 0});
  for (const cadence of ['daily', 'weekly_n', 'weekdays', 'log', undefined])
    assert.deepEqual(trackDraft({name: '음주', shape: 'drink', cadence, perWeek: 2, weekdays: [5]}).value, {name: '음주', cadence: 'log', per_week: null, weekdays: null, fields: {}});
  // 식사는 기록만이 기본일 뿐 고를 수 있다(설계 2-2: 고정은 음주만).
  assert.equal(trackDraft({name: '식사', shape: 'meal', cadence: 'weekly_n', perWeek: 3}).value.cadence, 'weekly_n');
});

// MEALPHOTO(요청 #4344): 식사 하루 목표(fields.goal) — 서버 검사(private.app_repeat_goal_ok)와 같은 범위.
test('식사 하루 목표: 빈 칸 = 그 목표 없음, 숫자만·범위 안, 식사 모양만 저장', () => {
  assert.deepEqual(cleanMealGoal({kcal: '2,000', carb_g: '', protein_g: '90', fat_g: null}), {goal: {kcal: 2000, protein_g: 90}});
  assert.deepEqual(cleanMealGoal({kcal: '', carb_g: ''}), {goal: null});
  assert.match(cleanMealGoal({kcal: '0'}).error, /kcal/);
  assert.match(cleanMealGoal({fat_g: '2001'}).error, /지/);
  assert.match(cleanMealGoal({carb_g: 'abc'}).error, /탄/);
  assert.deepEqual(trackDraft({name: '식사', shape: 'meal', fields: {goal: {kcal: '1800', fat_g: '55.55'}}}).value.fields, {goal: {kcal: 1800, fat_g: 55.6}});
  assert.deepEqual(trackDraft({name: '식사', shape: 'meal', fields: {goal: {kcal: ''}}}).value.fields, {});
  assert.deepEqual(trackDraft({name: '걷기', shape: 'check', fields: {goal: {kcal: '1800'}}}).value.fields, {});
  assert.match(trackDraft({name: '식사', shape: 'meal', fields: {goal: {kcal: '99999'}}}).error, /하루 목표/);
  assert.deepEqual(mealGoalOf({shape: 'meal', fields: {goal: {kcal: 2000, carb_g: 'x'}}}), {kcal: 2000});
  assert.equal(mealGoalOf({shape: 'check', fields: {goal: {kcal: 2000}}}), null);
  assert.equal(mealGoalOf({shape: 'meal', fields: {}}), null);
});

test('걸음 목표(요청 4424): 숫자 칸이 있는 했다·안 했다 습관만 하루 목표 num 하나, 범위 밖은 오류, 비우면 목표 없음', () => {
  assert.deepEqual(trackDraft({name: '걷기', shape: 'check', fields: {number_unit: '보', goal: {num: '10,000'}}}).value.fields, {number_unit: '보', goal: {num: 10000}});
  assert.deepEqual(trackDraft({name: '걷기', shape: 'check', fields: {number_unit: '보', goal: {num: ''}}}).value.fields, {number_unit: '보'});
  assert.deepEqual(trackDraft({name: '걷기', shape: 'check', fields: {minutes: true, goal: {num: 5}}}).value.fields, {minutes: true}, '숫자 칸이 없으면 목표는 버린다');
  assert.deepEqual(trackDraft({name: '걷기', shape: 'check', fields: {number_unit: '보', minutes: true, memo: true, goal: {num: 5}}}).error, '기록 칸은 2개까지예요.', '목표는 기록 칸 수에 안 센다');
  assert.deepEqual(trackDraft({name: '걷기', shape: 'check', fields: {number_unit: '보', minutes: true, goal: {num: 5}}}).value.fields, {number_unit: '보', minutes: true, goal: {num: 5}});
  assert.match(trackDraft({name: '걷기', shape: 'check', fields: {number_unit: '보', goal: {num: '0'}}}).error, /1~1,000,000/);
  assert.match(cleanCheckGoal({num: '2000000'}).error, /하루 목표/);
  assert.equal(checkGoalOf({shape: 'check', fields: {number_unit: '보', goal: {num: 10000}}}), 10000);
  assert.equal(checkGoalOf({shape: 'check', fields: {goal: {num: 10000}}}), null);
  assert.equal(checkGoalOf({shape: 'meal', fields: {number_unit: '보', goal: {num: 10000}}}), null);
  assert.equal(checkGoalOf({shape: 'check', fields: {number_unit: '보', goal: {num: '1'}}}), null, '글자 값은 버린다');
});

test('화면 주 일~토(요청 4599): 요일 머리 첫 칸 일, 칸 자리, 주 경계 토→일 횟수', () => {
  assert.deepEqual(WEEK_HEAD_NAMES, ['일', '월', '화', '수', '목', '금', '토']);
  assert.deepEqual(VIEW_ISO_ORDER, [7, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...Array(7)].map((_, i) => viewWeekIndex(addDays('2026-12-06', i))), [0, 1, 2, 3, 4, 5, 6]); // 12-06 = 일요일
  assert.equal(WEEK_HEAD_NAMES[viewWeekIndex(T)], '토'); // 오늘 칸 자리
  assert.deepEqual(weekDaysOf(T), ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
  assert.deepEqual(weekDaysOf('2026-12-13')[0], '2026-12-13');
  // 주 경계: 토요일(12-05)은 지난 주, 일요일(12-06)부터 이번 주. 일요일은 월요일 시작이었을 땐 지난 주로 셌다.
  const done = set('2026-12-05', '2026-12-06', '2026-12-12');
  assert.deepEqual(trackStat({cadence: 'weekly_n', per_week: 3}, done, T).big, '이번 주 2/3');
  assert.deepEqual(trackStat({cadence: 'weekly_n', per_week: 3}, set('2026-12-05', '2026-12-13'), '2026-12-13').big, '이번 주 1/3'); // 일요일 오늘 = 새 주 첫날
  assert.equal(filledWeeks(set('2026-12-05', '2026-12-04', '2026-12-06'), T, 2), 1); // 지난 주(11-29~12-05) 2번 = 채움, 이번 주는 1번
  assert.equal(dueOn({id: 'w', cadence: 'weekly_n', per_week: 1}, '2026-12-06', set('2026-12-05')), true); // 토요일 한 것은 새 주를 채우지 않음
  assert.equal(dueOn({id: 'w', cadence: 'weekly_n', per_week: 1}, '2026-12-07', set('2026-12-06')), false);
});
