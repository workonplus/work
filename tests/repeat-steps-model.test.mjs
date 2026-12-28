// HLTH-걷기 ③(요청 4321번): 걷기 계산(app/repeat-steps-model.mjs)과 카드·노트 글. 숫자는 모두 지어낸 값.
import test from 'node:test';
import assert from 'node:assert/strict';
import {healthApp, samsungOnlyApp, parseHealth, handData, mergeDay, EMPTY_DAY, withSteps, fromPhone, dayText, readInput, pickWalk, noteLine, onHomeLine} from '../app/repeat-steps-model.mjs';
import {habitData, habitView, cardHtml, detailHtml} from '../app/habit-view.mjs';
import {editDraft, editValue} from '../app/habit-edit.mjs';
import {checkGoalOf, trackDraft} from '../app/repeat-model.mjs';
import {dayValue, noteDraft} from '../app/repeat-day-model.mjs';

const UA = 'Mozilla/5.0 (Linux; Android 14; wv)';
test('앱 가리기: 걷기 다리가 있는 앱 yes, 옛 앱 old, 브라우저·플레이 판은 빈 값', () => {
  assert.equal(healthApp(`${UA} KPTUAndroid/0.5.61 KPTUVoice/1 KPTUHealth/1`), 'yes');
  assert.equal(healthApp(`${UA} KPTUAndroid/0.5.62 KPTUVoice/1 KPTUHealth/2`), 'yes'); // 다음 판도 걷기 다리를 가진다
  assert.equal(healthApp(`${UA} KPTUAndroid/0.5.60 KPTUVoice/1`), 'old');
  assert.equal(healthApp(`${UA} KPTUAndroid/0.5.61 WorkOnPlay`), '');
  assert.equal(healthApp(UA), '');
});

test('다리 글: 상태·허용 칸, 날짜별 걸음(범위 밖·겹친 날·깨진 글 버림). 옛 앱이 보내는 거리·운동 시간은 읽지 않는다', () => {
  assert.deepEqual(parseHealth('health:state:ready:steps,min'), {type: 'state', state: 'ready', fields: ['steps', 'min']});
  assert.deepEqual(parseHealth('health:state:ask'), {type: 'state', state: 'ask', fields: []});
  assert.equal(parseHealth('health:state:bogus'), null);
  assert.deepEqual(parseHealth('health:none:failed'), {type: 'none', reason: 'failed'});
  const got = parseHealth('health:days:{"app":"가상 건강","days":[{"d":"2026-10-05","steps":4000,"m":2500,"min":20},{"d":"2026-10-05","steps":1},{"d":"2026-10-06","steps":999999,"m":100},{"d":"x","steps":3}]}');
  assert.deepEqual(got, {type: 'days', app: '가상 건강', days: [{day: '2026-10-05', steps: 4000}]});
  assert.equal(parseHealth('health:days:{'), null);
  assert.equal(parseHealth('bar:#fff'), null);
});

const E = data => ({data});
test('가져온 날 합치기: 새 날은 걸음만 넣고, 같으면 보내지 않고, 고친 날은 지키고, 0은 덮지도 새로 적지도 않는다', () => {
  assert.deepEqual(mergeDay(null, null, {steps: 4000}, '가상 건강'), {steps: 4000, app: '가상 건강'});
  assert.equal(mergeDay(null, null, {steps: 0}), null);
  assert.equal(mergeDay(E({steps: 4000, app: '가상 건강'}), null, {steps: 4000}, '가상 건강'), null);
  assert.equal(mergeDay(E({steps: 5000, edited: ['steps']}), null, {steps: 4000}), null);
  assert.equal(mergeDay(E({steps: 4000}), null, {steps: 0}), null);
  assert.equal(mergeDay(E({m: 2500}), null, {steps: 0}), null);
  assert.equal(mergeDay(E({steps: 4000, app: '가상 건강'}), null, {steps: 4000}, ''), null); // 앱 이름을 못 찾은 날 때문에 다시 보내지 않는다
});

test('전에 저장한 거리·운동 시간은 가져오기·고치기·비우기 어느 길에서도 그대로 남는다', () => {
  const old = {steps: 4000, m: 2500, min: 20, app: '가상 건강'};
  assert.deepEqual(mergeDay(E(old), null, {steps: 4300}, '가상 건강'), {...old, steps: 4300});
  assert.deepEqual(mergeDay(E({...old, edited: ['m']}), null, {steps: 4300}), {...old, steps: 4300, edited: ['m']});
  assert.deepEqual(withSteps(old, 5000, {hand: true}), {...old, steps: 5000, edited: ['steps']});
  assert.deepEqual(withSteps({...old, edited: ['steps', 'min']}, 4100), {...old, steps: 4100, edited: ['min']}); // [다시 가져오기]
  assert.deepEqual(withSteps(old, null), {m: 2500, min: 20, app: '가상 건강'}); // 걸음만 뺀다
  assert.deepEqual(mergeDay(E(old), null, {steps: 0, was: 4000}), {m: 2500, min: 20, app: '가상 건강'});
  assert.equal(withSteps({steps: 4000, m: 0, min: 0}, null), null);
  assert.equal(dayText(old), '4,000걸음'); // 남아 있어도 보이지 않는다
  assert.equal(dayText({m: 2500, min: 20}), '');
  assert.equal(fromPhone({m: 2500}), false);
});

test('삼성 헬스 것만 넘기는 앱(표시 3)과 옛 기준 걸음(was) 읽기: 0인 날의 양수만', () => {
  assert.deepEqual([1, 2, 3, 10].map(v => samsungOnlyApp(`${UA} KPTUAndroid/0.5.66 KPTUHealth/${v}`)), [false, false, true, true]);
  assert.equal(samsungOnlyApp(`${UA} KPTUAndroid/0.5.60`), false);
  assert.equal(samsungOnlyApp(`${UA} KPTUAndroid/0.5.66 KPTUHealth/3 WorkOnPlay`), false);
  const got = parseHealth('health:days:{"days":[{"d":"2026-10-05","steps":0,"was":{"steps":4000,"m":10}},{"d":"2026-10-06","steps":0,"was":"x"},{"d":"2026-10-07","steps":5,"was":{"steps":9}},{"d":"2026-10-08","steps":0,"was":{"steps":-1}}]}');
  assert.deepEqual(got.days, [{day: '2026-10-05', steps: 0, was: 4000}, {day: '2026-10-06', steps: 0}, {day: '2026-10-07', steps: 5}, {day: '2026-10-08', steps: 0}]);
});

test('저장된 걸음을 새 기준으로: 다른 앱 것이던 날은 비운다. 고친 날·더 큰 숫자는 지킨다', () => {
  const none = {steps: 0, was: 4000};
  assert.equal(mergeDay(E({steps: 4000}), null, none), EMPTY_DAY);
  assert.equal(mergeDay(E({steps: 3500, min: 0}), null, none), EMPTY_DAY); // 덜 찼을 때 저장된 숫자, 남는 것이 0뿐
  assert.equal(mergeDay(E({steps: 8000}), null, none), null); // 새 폰: 저장된 숫자가 더 크면 그대로
  assert.equal(mergeDay(E({steps: 3000, edited: ['steps']}), null, none), null); // 고친 날
  assert.deepEqual(mergeDay(E({steps: 9500}), null, {steps: 8000}, '삼성 헬스'), {steps: 8000, app: '삼성 헬스'});
  assert.equal(mergeDay(null, null, none), null); // 저장된 것이 없으면 만들지도 않는다
  assert.equal(mergeDay(null, {num: 3000}, none), null);
});

test('손으로 적어 둔 걸음(했음 줄 num)은 고친 값으로 이어진다(가져오기가 줄을 만들지 않음)', () => {
  assert.deepEqual(handData({num: 6000, minutes: 30}), {steps: 6000, edited: ['steps']});
  assert.equal(handData({num: null, minutes: 30}), null);
  assert.equal(mergeDay(null, {num: 6000}, {steps: 6500}, '가상 건강'), null);
});

test('손으로 고치기: 새 값과 고친 표시, 다 비우면 null / 입력 칸은 걸음 수 하나', () => {
  assert.deepEqual(withSteps({steps: 4000, app: 'A'}, 5000, {hand: true}), {steps: 5000, edited: ['steps'], app: 'A'});
  assert.equal(withSteps({steps: 5000, edited: ['steps']}, null), null);
  assert.deepEqual(withSteps(null, 0, {hand: true}), {steps: 0, edited: ['steps']});
  assert.deepEqual(readInput('8,000'), {value: 8000});
  assert.deepEqual(readInput(''), {value: null});
  assert.match(readInput('300000').error, /0~200,000/);
  assert.match(readInput('-1').error, /0~200,000/);
});

test('하루 글: 걸음 수만(없는 칸 자리·– 없음)', () => {
  assert.equal(dayText({steps: 4000}), '4,000걸음');
  assert.equal(dayText({steps: 4000, edited: ['steps']}), '4,000걸음');
  assert.equal(dayText(null), '');
});

test('이어 쓸 습관: 걷기가 있으면 그것, 없으면 숫자 칸 보·걸음 습관(그만 챙긴 것·다른 단위 빼고)', () => {
  const hand = {id: 'h', shape: 'check', fields: {number_unit: '보'}}, cup = {id: 'c', shape: 'check', fields: {number_unit: '잔'}}, walk = {id: 'w', shape: 'steps', fields: {}};
  assert.equal(pickWalk([cup, hand]).hand.id, 'h');
  assert.equal(pickWalk([cup, {...hand, archived_at: 'x'}]).hand, null);
  assert.deepEqual([pickWalk([hand, walk]).walk.id, pickWalk([hand, walk]).hand], ['w', null]);
});

test('안내 한 줄: 상황마다 하나, 잘 들어오면 없음', () => {
  const t = o => noteLine({app: 'yes', state: 'ready', fields: ['steps', 'm', 'min'], ...o});
  assert.equal(t({}), null);
  assert.equal(noteLine({app: ''}).text, '폰 앱에서 가져와요');
  assert.equal(noteLine({app: '', any: true}), null);
  assert.equal(noteLine({app: '', walk: false}), null);
  assert.match(noteLine({app: 'old', any: true}).text, /새 판으로/);
  assert.equal(t({state: 'ask'}).act, 'ask');
  assert.equal(t({state: 'ask', denied: true}).act, 'settings');
  assert.equal(t({state: 'no-app'}).act, 'install');
  assert.equal(t({fields: ['steps']}), null); // 거리·운동 권한은 걷기에 쓰지 않는다
  assert.match(t({fields: ['m', 'min']}).text, /^걸음 읽기는 꺼져/);
  assert.equal(t({state: 'ask'}).text, '걸음을 폰에서 읽어요');
  assert.equal(t({zero: true}).how.length, 3);
  assert.equal(t({fail: true}).act, 'again');
  assert.equal(t({walk: false}).act, 'start');
  assert.equal(t({state: ''}), null); // 앱 답을 받기 전에는 아무 말도 하지 않는다
});

const T = {id: 'w', name: '걷기', shape: 'steps', cadence: 'daily', fields: {goal: {num: 5000}}}, TODAY = '2026-12-15';
const row = (day, data) => ({id: day, track_id: 'w', day, kind: 'steps', data});
test('카드: 오늘 걸음 수 + 지난 7일 + 막대(걸음만), 출처, 손 기록도 막대에', () => {
  const H = habitData(T, {checks: new Map([['2026-12-13', {num: 6000}], ['2026-12-14', {num: null}]]), entries: [row(TODAY, {steps: 5200, m: 3300, min: 25, app: '가상 건강'}), row('2026-12-14', {steps: 3000})]});
  const html = cardHtml(T, H, TODAY, '<i>안내</i>');
  assert.match(html, /data-walk-today><b>5,200걸음<\/b><\/div>/);
  assert.doesNotMatch(html, /km|분|–/);
  assert.match(html, /class="hv-c-src">가상 건강</);
  assert.match(html, /하루 4,500걸음/); // 12/13 손 6,000 + 12/14 3,000
  assert.match(html, /<i>안내<\/i>/);
  assert.equal((habitView(T, H, TODAY).full.match(/class="hv-goal"/g) || []).length, 2);
  const d = detailHtml(T, H, {month: '2026-12', today: TODAY, monthLabel: '', canNext: false});
  assert.match(d, /이 달 14,200걸음 · 하루 평균 4,733/);
  assert.match(d, /class="hv-cd hv-on" data-repeat-day="2026-12-13"/);
  assert.match(d, /class="hv-cd" data-repeat-day="2026-12-14"/); // 목표를 못 넘긴 날은 칠하지 않는다
  assert.doesNotMatch(cardHtml({...T, name: '<img>'}, H, TODAY), /<img>/);
});

test('목표: 비우면 7,000, 설정 저장은 fields.goal만', () => {
  assert.equal(checkGoalOf({shape: 'steps', fields: {}}), 7000);
  assert.equal(checkGoalOf(T), 5000);
  const v = trackDraft(editValue(T, {...editDraft(T), goal: '8,000'})).value;
  assert.deepEqual(v.fields, {goal: {num: 8000}});
  assert.deepEqual(trackDraft(editValue(T, {...editDraft(T), goal: ''})).value.fields, {});
  assert.ok(trackDraft(editValue(T, {...editDraft(T), goal: '0'})).error);
});

test('노트로: 걷기 하루 글, 숫자 없는 했음 줄만 남은 날은 기록 없음', () => {
  assert.equal(dayValue(T, null, [row(TODAY, {steps: 5200, m: 3300, min: 25})]), '5,200걸음');
  assert.equal(noteDraft(T, TODAY, {num: null}, []), null);
  assert.equal(noteDraft(T, TODAY, {num: null}, [row(TODAY, {m: 3300, min: 25})]), null);
  assert.equal(noteDraft(T, TODAY, {num: 6000}, []).text, '2026-12-15 걷기 6,000걸음');
});

test('설정을 저장해도 지난 30일을 맞춘 표시(walk_basis)는 남고, 다른 모양·다른 값에는 붙지 않는다', () => {
  const draft = (shape, fields) => trackDraft({name: '걷기', shape, cadence: 'daily', perWeek: 3, fields}).value.fields;
  assert.deepEqual(draft('steps', {goal: {num: '8000'}, walk_basis: 3}), {goal: {num: 8000}, walk_basis: 3});
  assert.deepEqual(draft('steps', {goal: {num: ''}, walk_basis: 3}), {walk_basis: 3});
  assert.deepEqual(draft('steps', {goal: {num: 8000}}), {goal: {num: 8000}});
  assert.deepEqual(draft('steps', {goal: {num: 8000}, walk_basis: 2}), {goal: {num: 8000}});
  assert.deepEqual(draft('check', {number_unit: '보', walk_basis: 3}), {number_unit: '보'});
  assert.deepEqual(draft('distance', {walk_basis: 3}), {});
});

test('홈 습관 줄: 저절로 들어오는 걷기·달리기만 빼고, 이름이 아니라 기록 방식으로 가른다(HV10)', () => {
  const on = (shape, name, extra = {}) => onHomeLine({id: 't', name, shape, fields: {}, ...extra});
  assert.deepEqual(['steps', 'distance', 'sets', 'meal', 'drink', 'check'].map(s => on(s, '가상')), [false, false, true, true, true, true]);
  assert.equal(on('check', '걷기', {fields: {number_unit: '보'}}), true); // 손으로 적는 걸음 수 칸은 그대로
  assert.equal(on('steps', '가상 산책'), false);
  assert.equal(onHomeLine(undefined), false);
});
