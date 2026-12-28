// HAB-보기(요청 #4184, docs/design/approved/repeat-carry.md A①·C①): 그날 '꾸준히' 한 줄과 [노트로] 새 노트 글(app/repeat-day-model.mjs). 가짜 습관·가짜 숫자만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {dayValue, steadyItems, steadyLine, noteDraft} from '../app/repeat-day-model.mjs';

const TODAY = '2026-12-16', DAY = '2026-12-15';
const walk = {id: 'w', name: '걷기', shape: 'check', cadence: 'daily', fields: {number_unit: '보'}, created_at: '2026-12-01T00:00:00Z'};
const pill = {id: 'p', name: '약', shape: 'check', cadence: 'daily', fields: {}, created_at: '2026-12-01T00:00:00Z'};
const run = {id: 'r', name: '달리기', shape: 'distance', cadence: 'weekly_n', per_week: 3, fields: {}, created_at: '2026-12-01T00:00:00Z'};
const gym = {id: 'g', name: '근력', shape: 'sets', cadence: 'weekly_n', per_week: 2, fields: {}, created_at: '2026-12-01T00:00:00Z'};
const meal = {id: 'm', name: '식사', shape: 'meal', cadence: 'log', fields: {}, created_at: '2026-12-01T00:00:00Z'};
const drink = {id: 'd', name: '음주', shape: 'drink', cadence: 'log', fields: {}, created_at: '2026-12-01T00:00:00Z'};
const late = {id: 'l', name: '영어', shape: 'check', cadence: 'daily', fields: {}, created_at: '2026-12-16T00:00:00Z'};
const gone = {id: 'x', name: '그만둔 것', shape: 'check', cadence: 'daily', fields: {}, archived_at: '2026-12-10T00:00:00Z'};
const checks = [
  {track_id: 'w', day: DAY, num: 3200, memo: '공원 한 바퀴'},
  {track_id: 'd', day: DAY, num: 1},
  {track_id: 'x', day: DAY},
];
const entries = [
  {track_id: 'r', day: DAY, kind: 'distance', data: {sport: 'run', meters: 5200, seconds: 1800}},
  {track_id: 'g', day: DAY, kind: 'sets', data: {exercise: '스쿼트', sets: [{kg: 60, reps: 8}, {kg: 60, reps: 8}, {kg: 60, reps: 8}]}},
  {track_id: 'g', day: DAY, kind: 'sets', data: {exercise: '지운 것', sets: [{kg: 1, reps: 1}]}, deleted_at: '2026-12-15T10:00:00Z'},
  {track_id: 'm', day: DAY, kind: 'meal', data: {slot: 'lunch', items: [{name: '비빔밥', kcal: 600}, {name: '국', kcal: 150}]}},
  {track_id: 'm', day: '2026-12-14', kind: 'meal', data: {slot: 'lunch', items: [{name: '다른 날', kcal: 999}]}},
];

test('그날 값: 모양마다 칩과 같은 짧은 글, 기록 없으면 빈 글', () => {
  assert.equal(dayValue(walk, checks[0]), '3200보');
  assert.equal(dayValue(pill, {track_id: 'p', day: DAY}), '함');
  assert.equal(dayValue(pill, null), '');
  assert.equal(dayValue(run, null, [entries[0]]), '5.20km');
  assert.equal(dayValue(gym, null, [entries[1]]), '1종목');
  assert.equal(dayValue(meal, null, [entries[3]]), '750kcal');
  assert.equal(dayValue(drink, checks[1], []), '조금');
});

test('꾸준히 한 줄: 한 것은 값과 함께, 매일 습관을 지난날 안 했으면 ✕, 그만둔 습관·만들기 전 날·지운 기록은 없음', () => {
  const items = steadyItems([walk, pill, run, gym, meal, drink, late, gone], checks, entries, DAY, TODAY);
  assert.deepEqual(items.map(i => [i.name, i.text, i.missed]), [
    ['걷기', '3200보', false], ['약', '', true], ['달리기', '5.20km', false], ['근력', '1종목', false], ['식사', '750kcal', false], ['음주', '조금', false],
  ]);
  assert.equal(steadyLine(items), '습관 · 걷기 3200보 · 약 ✕ · 달리기 5.20km · 근력 1종목 · 식사 750kcal · 음주 조금');
  // 오늘은 아직 할 수 있으니 ✕가 없다.
  assert.deepEqual(steadyItems([pill], [], [], TODAY, TODAY), []);
  // 보일 것이 없으면 줄 자체가 없다.
  assert.equal(steadyLine([]), '');
  assert.equal(steadyLine(steadyItems([run], [], [], DAY, TODAY)), '');
  assert.deepEqual(steadyItems([walk], checks, entries, 'bad', TODAY), []);
});

test('[노트로] 새 노트: 제목 = 이름 + 월.일, 첫 줄 = 날짜·이름·값, 세부·메모 줄. 기록 없으면 만들지 않음', () => {
  assert.deepEqual(noteDraft(walk, DAY, checks[0]), {title: '걷기 12.15', text: '2026-12-15 걷기 3200보\n공원 한 바퀴'});
  assert.deepEqual(noteDraft(gym, DAY, null, [entries[1]]), {title: '근력 12.15', text: '2026-12-15 근력 1종목\n스쿼트 60kg × 8회 × 3세트'});
  assert.deepEqual(noteDraft(meal, DAY, null, [entries[3]]), {title: '식사 12.15', text: '2026-12-15 식사 750kcal\n비빔밥, 국 · 750kcal'});
  const r = noteDraft(run, DAY, null, [entries[0]]);
  assert.equal(r.title, '달리기 12.15');
  assert.match(r.text, /^2026-12-15 달리기 5\.20km\n5\.20km · /);
  assert.equal(noteDraft(pill, DAY, null, []), null);
  assert.equal(noteDraft(walk, '12월 15일', checks[0]), null);
});

test('등산(HAB-등산): 일기 한 줄과 [노트로]가 산 이름·왕복 시간, 거리 없음', () => {
  const hike = {track_id: 'r', day: DAY, kind: 'distance', data: {sport: 'hike', mountain: '가상산', seconds: 12000}};
  assert.equal(steadyLine(steadyItems([run], [], [hike], DAY, TODAY)), '습관 · 달리기 가상산 3시간 20분');
  assert.equal(noteDraft(run, DAY, null, [hike]).text, `${DAY} 달리기 가상산 3시간 20분`);
  assert.equal(noteDraft(run, DAY, null, [entries[0], hike]).text, `${DAY} 달리기 5.20km, 가상산 3시간 20분\n5.20km · 30:00 · 5'46"/km\n가상산 3시간 20분`);
});

test('기능 점검 12/28: 만든 날은 한국 날짜로 본다 — 아침 9시 전에 만든 습관이 만들기 전날 ✕가 되지 않는다', () => {
  const early = {...pill, id: 'e', created_at: '2026-12-13T22:30:00+00:00'}; // 12월 14일 07:30 KST
  assert.deepEqual(steadyItems([early], [], [], '2026-12-13', TODAY), []);
  assert.deepEqual(steadyItems([early], [], [], '2026-12-14', TODAY).map(i => i.missed), [true]);
});
