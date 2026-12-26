import test from 'node:test';
import assert from 'node:assert/strict';
import {runApp, parseRuns, pickRun, planRuns, runNote, isRunTrack} from '../app/repeat-runs-model.mjs';
import {trackDraft} from '../app/repeat-model.mjs';
// HLTH-달리기(요청 4321번, 설계 docs/design/health-runs.md): 숫자는 모두 지어낸 값.
const UA = 'Mozilla/5.0 (Linux; Android 14)';
const T = (id, extra = {}) => ({id, name: id, shape: 'distance', cadence: 'weekly_n', per_week: 3, fields: {}, archived_at: null, ...extra});
const row = (id, day, data, extra = {}) => ({id, track_id: 'r', day, kind: 'distance', data, deleted_at: null, updated_at: 'u-' + id, ...extra});
const run = (day, start, seconds, meters) => ({day, start, seconds, meters});

test('달리기 다리는 표시 2 이상인 폰 앱만', () => {
  assert.equal(runApp(`${UA} KPTUAndroid/0.5.62 KPTUHealth/2`), 'yes');
  assert.equal(runApp(`${UA} KPTUAndroid/0.5.66 KPTUHealth/3`), 'yes');
  assert.equal(runApp(`${UA} KPTUAndroid/0.5.61 KPTUHealth/1`), 'old');
  assert.equal(runApp(`${UA} KPTUAndroid/0.5.60`), 'old');
  assert.equal(runApp(`${UA} KPTUAndroid/0.5.62 KPTUHealth/2 WorkOnPlay`), '');
  assert.equal(runApp(UA), '');
});

test('다리 글: 모양이 맞는 달리기만, 시작 순서, 같은 시작은 하나', () => {
  const got = parseRuns('health:runs:' + JSON.stringify({runs: [
    {d: '2026-10-05', start: '19:30', sec: 1200, m: 3000}, {d: '2026-10-05', start: '07:00', sec: 1800, m: 5012, app: '가상 워치'},
    {d: '2026-10-05', start: '07:00', sec: 1, m: 1}, {d: '2026-10-05', start: '24:00', sec: 60, m: 100}, {d: '2026-10-05', start: '08:00', sec: 0, m: 100},
    {d: '2026-10-05', start: '09:00', sec: 60, m: 0}, {d: '2026-10-05', start: '10:00', sec: 60.5, m: 100}, {d: '10-05', start: '11:00', sec: 60, m: 100}, null]}));
  assert.deepEqual(got, {runs: [run('2026-10-05', '07:00', 1800, 5012), run('2026-10-05', '19:30', 1200, 3000)]});
  assert.deepEqual(parseRuns('health:runs:{"none":"no-permission"}'), {none: 'no-permission'});
  assert.deepEqual(parseRuns('health:runs:{"none":"<x>"}'), {none: 'failed'});
  for (const bad of ['health:runs:{', 'health:runs:{}', 'health:days:{"days":[]}', 'health:state:ready', null, 3]) assert.equal(parseRuns(bad), null);
});

test('받는 습관: 켠 거리 습관 하나, 없으면 수영만 적은 습관을 뺀 거리 습관에 [가져오기]', () => {
  const run1 = T('r'), swim = T('s'), empty = T('e'), old = T('o', {archived_at: 'x', fields: {phone_run: true}}), check = {id: 'c', shape: 'check', fields: {}};
  const entries = [{track_id: 'r', kind: 'distance', data: {sport: 'run'}}, {track_id: 's', kind: 'distance', data: {sport: 'swim'}}];
  assert.deepEqual(pickRun([check, old, run1, swim, empty], entries), {on: null, offer: [run1, empty]});
  const on = T('r', {fields: {phone_run: true}});
  assert.deepEqual(pickRun([on, empty], entries), {on, offer: []});
  assert.equal(isRunTrack(old), false);
  // 설정을 저장해도 표시는 남고, 다른 모양에는 붙지 않는다.
  assert.deepEqual(trackDraft({name: '달리기', shape: 'distance', cadence: 'weekly_n', perWeek: 3, fields: {phone_run: true}}).value.fields, {phone_run: true});
  assert.deepEqual(trackDraft({name: '달리기', shape: 'distance', cadence: 'weekly_n', perWeek: 3, fields: {}}).value.fields, {});
  assert.deepEqual(trackDraft({name: '약', shape: 'check', cadence: 'daily', fields: {phone_run: true}}).value.fields, {});
});

test('새 달리기만 넣는다: 다시 읽어도 그대로, 겹친 것·지운 것은 안 넣음', () => {
  const a = run('2026-10-05', '07:00', 1800, 5012), b = run('2026-10-05', '19:30', 1200, 3000);
  assert.deepEqual(planRuns([a, b], [], 'r'), {mark: [], add: [
    {day: '2026-10-05', data: {sport: 'run', meters: 5012, seconds: 1800, start: '07:00'}}, {day: '2026-10-05', data: {sport: 'run', meters: 3000, seconds: 1200, start: '19:30'}}]});
  const saved = [row('1', '2026-10-05', {sport: 'run', meters: 5012, seconds: 1800, start: '07:00'}), row('2', '2026-10-05', {sport: 'run', meters: 3000, seconds: 1200, start: '19:30'})];
  assert.deepEqual(planRuns([a, b], saved, 'r'), {add: [], mark: []});
  // 넣은 뒤 손으로 숫자를 고친 줄(시작 시각 그대로)은 건드리지 않는다.
  assert.deepEqual(planRuns([a], [row('1', '2026-10-05', {sport: 'run', meters: 4000, seconds: 1700, start: '07:00'})], 'r'), {add: [], mark: []});
  // 휴지통에 있는 줄과 같은 달리기는 다시 들어오지 않는다(다른 습관에 있어도 같다).
  assert.deepEqual(planRuns([a], [row('1', '2026-10-05', {sport: 'run', meters: 5012, seconds: 1800, start: '07:00'}, {deleted_at: 'x'})], 'r'), {add: [], mark: []});
  assert.deepEqual(planRuns([a], [row('1', '2026-10-05', {sport: 'run', meters: 5012, seconds: 1800, start: '07:00'}, {track_id: 'z'})], 'r'), {add: [], mark: []});
  // 다른 앱이 조금 다른 시각으로 넣었던 같은 달리기(절반 이상 겹침)도 하나로 본다. 조금만 겹치면 다른 달리기.
  assert.deepEqual(planRuns([a], [row('1', '2026-10-05', {sport: 'run', meters: 5100, seconds: 1860, start: '07:02'})], 'r'), {add: [], mark: []});
  assert.equal(planRuns([a], [row('1', '2026-10-05', {sport: 'run', meters: 5100, seconds: 1800, start: '07:20'})], 'r').add.length, 1);
  // 다른 날의 같은 시각은 다른 달리기.
  assert.equal(planRuns([a], [row('1', '2026-10-04', {sport: 'run', meters: 5012, seconds: 1800, start: '07:00'})], 'r').add.length, 1);
});

test('손으로 적은 달리기: 거리 차이 10% 안이면 숫자는 그대로 두고 시작 시각만 채운다', () => {
  const a = run('2026-10-05', '07:00', 1800, 5012);
  const hand = row('h', '2026-10-05', {sport: 'run', meters: 5000, seconds: 1750});
  assert.deepEqual(planRuns([a], [hand], 'r'), {add: [], mark: [{id: 'h', updatedAt: 'u-h', data: {sport: 'run', meters: 5000, seconds: 1750, start: '07:00'}}]});
  // 차이가 크면·수영이면·다른 습관이면·휴지통이면 다른 달리기로 더한다.
  for (const other of [row('h', '2026-10-05', {sport: 'run', meters: 3000, seconds: 1750}), row('h', '2026-10-05', {sport: 'swim', meters: 5000, seconds: 1750}),
    row('h', '2026-10-05', {sport: 'run', meters: 5000, seconds: 1750}, {track_id: 'z'}), row('h', '2026-10-05', {sport: 'run', meters: 5000, seconds: 1750}, {deleted_at: 'x'})]) {
    assert.deepEqual(planRuns([a], [other], 'r').mark, []);
    assert.equal(planRuns([a], [other], 'r').add.length, 1);
  }
  // 손 기록 한 줄은 한 번만 쓴다(하루 두 번 달린 날).
  const two = planRuns([a, run('2026-10-05', '19:00', 1800, 5020)], [hand], 'r');
  assert.equal(two.mark.length, 1); assert.equal(two.add.length, 1); assert.equal(two.add[0].data.start, '19:00');
});

test('안내 한 줄', () => {
  const base = {app: 'yes', state: 'ready', fields: ['steps', 'm', 'min']};
  assert.equal(runNote({...base}), null); // 거리 습관이 아니거나 수영 습관
  assert.deepEqual(runNote({...base, offer: true}), {text: '달리기를 폰에서 저절로 가져올 수 있어요', act: 'start', label: '가져오기'});
  assert.equal(runNote({...base, on: true}), null); // 잘 들어오는 중에는 아무것도 없음
  assert.equal(runNote({...base, on: true, fail: true}).act, 'again');
  assert.deepEqual(runNote({...base, fields: ['steps'], on: true}), {text: '거리·운동 읽기는 꺼져 있어요', act: 'settings', label: '설정 열기'});
  assert.equal(runNote({app: 'yes', state: 'ask', on: true}).act, 'ask');
  assert.equal(runNote({app: 'yes', state: 'ask', on: true, denied: true}).act, 'settings');
  assert.equal(runNote({app: 'yes', state: 'ask', offer: true}).act, 'start');
  assert.equal(runNote({app: 'yes', state: 'no-app', on: true}).act, 'install');
  assert.equal(runNote({app: 'yes', state: 'no-app', offer: true}), null);
  assert.equal(runNote({app: 'yes', state: '', offer: true}), null); // 상태를 받기 전에는 자리만
  assert.deepEqual(runNote({app: 'old', on: true}), {text: '폰 앱을 새 판으로 바꾸면 달리기가 저절로 들어와요'});
  assert.equal(runNote({app: 'old', offer: true}), null);
  assert.equal(runNote({app: '', on: true}), null); // 브라우저: 저장된 줄만 본다
});

test('등산 줄(HAB-등산): 폰 달리기 받기 고르기에서 세지 않고, 손 달리기로 보지 않으며, 달리기에서 바꾼 등산(시작 시각 있음)은 다시 들어오지 않는다', () => {
  const t = {id: 'r', shape: 'distance', fields: {}}, hike = {sport: 'hike', mountain: '가상산', seconds: 7200};
  const e = data => ({id: 'x', track_id: 'r', day: '2026-12-20', kind: 'distance', data, updated_at: 'v'});
  assert.deepEqual(pickRun([t], [e(hike)]).offer, [t]);
  assert.deepEqual(pickRun([t], [e(hike), e({sport: 'swim', meters: 100, seconds: 100})]).offer, []);
  const runs = [{day: '2026-12-20', start: '09:00', seconds: 7200, meters: 8000}];
  assert.equal(planRuns(runs, [e(hike)], 'r').add.length, 1);
  assert.deepEqual(planRuns(runs, [e(hike)], 'r').mark, []);
  assert.deepEqual(planRuns(runs, [e({...hike, start: '09:00'})], 'r'), {add: [], mark: []});
});
