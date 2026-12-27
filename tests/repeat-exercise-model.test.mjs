// HAB-운동(요청 4184): 웨이트·달리기·수영 숫자 계산(app/repeat-exercise-model.mjs). 가짜 값만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {setsStat, setsSummary, volumeText, stepSet, addSet, removeSet, recentExercises, lastSets, exerciseTrend, weekSets, parseDuration, fmtDuration,
  parseDistance, distanceText, paceText, weekDistance, chipExtra, exerciseName, parseHikeTime, hikeTimeInput, hikeTimeText, mountainName, recentMountains, distanceLine, SPORTS} from '../app/repeat-exercise-model.mjs';

const E = (day, data, extra = {}) => ({day, data, created_at: `${day}T01:00:00Z`, ...extra});
test('세트: 볼륨 = Σ(무게×횟수), 같은 세트면 곱셈 모양, 맨몸은 횟수만', () => {
  assert.deepEqual(setsStat([{kg: 60, reps: 8}, {kg: 62.5, reps: 6}]), {volume: 855, sets: 2, reps: 14, maxKg: 62.5, uniform: false});
  assert.equal(setsSummary(Array(5).fill({kg: 60, reps: 8})), '60kg × 8회 × 5세트');
  assert.equal(setsSummary([{kg: 0, reps: 10}, {kg: 0, reps: 10}]), '10회 × 2세트');
  assert.equal(setsSummary([{kg: 60, reps: 8}, {kg: 62.5, reps: 6}]), '2세트 · 14회');
  assert.equal(volumeText(Array(5).fill({kg: 60, reps: 8})), '볼륨 2,400kg');
  assert.equal(volumeText([{kg: 0, reps: 10}]), '');
});
test('세트 고치기: ‒＋ 범위·단위, 윗줄 복사, 빼기', () => {
  assert.deepEqual(stepSet([{kg: 60, reps: 8}], 0, 'kg', 2.5), [{kg: 62.5, reps: 8}]);
  assert.deepEqual(stepSet([{kg: 1, reps: 1}], 0, 'kg', -2.5), [{kg: 0, reps: 1}]);
  assert.deepEqual(stepSet([{kg: 1, reps: 1}], 0, 'reps', -1), [{kg: 1, reps: 1}]);
  assert.deepEqual(stepSet([{kg: 500, reps: 100}], 0, 'reps', 1), [{kg: 500, reps: 100}]);
  assert.deepEqual(addSet([{kg: 40, reps: 10}]), [{kg: 40, reps: 10}, {kg: 40, reps: 10}]);
  assert.deepEqual(addSet([]), [{kg: 20, reps: 10}]);
  assert.equal(addSet(Array(30).fill({kg: 1, reps: 1})).length, 30);
  assert.deepEqual(removeSet([{kg: 1, reps: 1}, {kg: 2, reps: 2}], 0), [{kg: 2, reps: 2}]);
});
test('최근 종목·지난번 세트·추이·이번 주 합', () => {
  const list = [E('2026-10-01', {exercise: '스쿼트', sets: [{kg: 60, reps: 8}]}), E('2026-09-28', {exercise: '스쿼트 ', sets: [{kg: 55, reps: 8}]}), E('2026-10-02', {exercise: '턱걸이', sets: [{kg: 0, reps: 10}]}), E('2026-10-06', {exercise: '벤치', sets: [{kg: 40, reps: 10}]})];
  assert.deepEqual(recentExercises(list), ['벤치', '턱걸이', '스쿼트']);
  assert.deepEqual(lastSets(list, '스쿼트', '2026-10-06'), [{kg: 60, reps: 8}]);
  assert.deepEqual(lastSets(list, '데드리프트', '2026-10-06'), [{kg: 20, reps: 10}]);
  const tr = exerciseTrend(list, '스쿼트');
  assert.deepEqual(tr.points.map(p => p.day), ['2026-09-28', '2026-10-01']);
  assert.equal(tr.bestKg, 60); assert.equal(tr.bestVolume, 480);
  assert.deepEqual(weekSets(list, '2026-10-06'), {days: 1, items: [{name: '벤치', volume: 400, reps: 10}]}); // 주는 월요일(10-05)부터
  assert.deepEqual(weekSets(list, '2026-10-02'), {days: 3, items: [{name: '스쿼트', volume: 920, reps: 16}, {name: '턱걸이', volume: 0, reps: 10}]});
  assert.equal(exerciseName('  스쿼트   (하이바) '), '스쿼트 (하이바)');
});
test('거리·시간: 시간 칸 읽기, 거리 단위, 페이스, 이번 주 합, 칩 글자', () => {
  assert.equal(parseDuration('28:04'), 1684);
  assert.equal(parseDuration('1:02:30'), 3750);
  assert.equal(parseDuration('30'), 1800);
  assert.equal(parseDuration('28:75'), null);
  assert.equal(parseDuration('abc'), null);
  assert.equal(fmtDuration(1684), '28:04');
  assert.equal(parseDistance('run', '5.02'), 5020);
  assert.equal(parseDistance('swim', '1000'), 1000);
  assert.equal(parseDistance('run', '0'), null);
  assert.equal(distanceText('run', 5020), '5.02km');
  assert.equal(paceText('run', 5020, 1684), `5'35"/km`);
  assert.equal(paceText('swim', 1000, 1250), `2'05"/100m`);
  const runs = [E('2026-10-05', {sport: 'run', meters: 5000, seconds: 1500}), E('2026-10-06', {sport: 'run', meters: 6100, seconds: 2100}), E('2026-09-30', {sport: 'run', meters: 9000, seconds: 3000})];
  assert.deepEqual(weekDistance(runs, '2026-10-06'), [{sport: 'run', count: 2, meters: 11100, seconds: 3600, longest: 6100, pace: `5'24"/km`}]);
  assert.equal(chipExtra('distance', [runs[1]]), '6.10km');
  assert.equal(chipExtra('sets', [E('2026-10-06', {exercise: '스쿼트', sets: []}), E('2026-10-06', {exercise: '벤치', sets: []})]), '2종목');
});

// HAB-등산: 산 이름과 왕복 시간. 거리·페이스 없음, 달리기·수영 합에 섞이지 않음. 산 이름은 가짜.
const H = (day, mountain, seconds, extra = {}) => ({day, data: {sport: 'hike', mountain, seconds}, ...extra});
test('등산: 종류 셋, 왕복 시간 읽기(시:분·쌍점 없는 숫자·글)와 쓰기', () => {
  assert.deepEqual(SPORTS.map(s => s.name), ['달리기', '수영', '등산']);
  for (const [text, want] of [['3:20', '3:20'], ['3시간 20분', '3:20'], ['3시간', '3:00'], ['320', '3:20'], ['1005', '10:05'], ['3', '3:00'], ['45', '0:45'], ['25분', '0:25'], ['24:00', '24:00']]) assert.equal(hikeTimeInput(parseHikeTime(text)), want, text);
  for (const text of ['', '0', '0:00', '3:75', '24:01', '가', '-3', '3:20:10', '2500']) assert.equal(parseHikeTime(text), null, text);
  assert.equal(hikeTimeText(12000), '3시간 20분'); assert.equal(hikeTimeText(7200), '2시간'); assert.equal(hikeTimeText(2700), '45분');
  assert.equal(mountainName('  가상   산 '), '가상 산'); assert.equal(mountainName('가'.repeat(29) + ' 나'), '가'.repeat(29)); // 자른 끝 빈칸 없음(서버가 거절)
});
test('등산: 전에 적은 산은 최근 순 한 번씩, 그날 글·이번 주 합은 거리와 따로', () => {
  assert.deepEqual(recentMountains([H('2026-10-01', '가상산', 60), H('2026-10-03', '모의봉', 60), H('2026-10-04', '가상산', 60), {day: '2026-10-05', data: {sport: 'run', meters: 1, seconds: 1}}]), ['가상산', '모의봉']);
  const run = {day: '2026-10-05', data: {sport: 'run', meters: 5000, seconds: 1500}};
  assert.equal(chipExtra('distance', [H('2026-10-05', '가상산', 12000)]), '가상산 3시간 20분');
  assert.equal(chipExtra('distance', [run, H('2026-10-05', '가상산', 12000)]), '5.00km, 가상산 3시간 20분');
  assert.equal(chipExtra('distance', [H('2026-10-05', '가상산', 3600), H('2026-10-05', '모의봉', 5400)]), '등산 2번 2시간 30분');
  assert.equal(distanceLine(H('', '가상산', 12000).data), '가상산 3시간 20분');
  const week = weekDistance([run, H('2026-10-06', '가상산', 12000)], '2026-10-06');
  assert.deepEqual(week.map(w => [w.sport, w.count, w.meters, w.seconds, w.pace]), [['run', 1, 5000, 1500, `5'00"/km`], ['hike', 1, 0, 12000, '']]);
});
