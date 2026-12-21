import test from 'node:test';
import assert from 'node:assert/strict';
import {mealBand, mealBaseOf, cleanMealGoal, mealGoalOf, trackDraft} from '../app/repeat-model.mjs';
// 요청 4886: 식사 달력 구간 — 기준 ±10% 유지, 감량 10/20/30%, 증가 10/25/40%, 경계값은 윗 단계(단 ±10%는 유지).
const B = 2000, at = pct => Math.round(B * (1 + pct / 100));
test('유지: 기준 ±10% 안(경계 포함)', () => {
  for (const p of [0, 5, -5, 10, -10]) assert.deepEqual(mealBand(at(p), B), {band: 'keep', level: 0}, String(p));
});
test('감량 단계: 10 초과~20 미만 1, 20~30 미만 2, 30 이상 3', () => {
  const lv = p => mealBand(at(p), B);
  assert.deepEqual(lv(-10.05), {band: 'down', level: 1}); assert.deepEqual(lv(-19.95), {band: 'down', level: 1});
  assert.deepEqual(lv(-20), {band: 'down', level: 2}); assert.deepEqual(lv(-29.95), {band: 'down', level: 2});
  assert.deepEqual(lv(-30), {band: 'down', level: 3}); assert.deepEqual(lv(-80), {band: 'down', level: 3});
});
test('증가 단계: 10 초과~25 미만 1, 25~40 미만 2, 40 이상 3', () => {
  const lv = p => mealBand(at(p), B);
  assert.deepEqual(lv(10.05), {band: 'up', level: 1}); assert.deepEqual(lv(24.95), {band: 'up', level: 1});
  assert.deepEqual(lv(25), {band: 'up', level: 2}); assert.deepEqual(lv(39.95), {band: 'up', level: 2});
  assert.deepEqual(lv(40), {band: 'up', level: 3}); assert.deepEqual(lv(120), {band: 'up', level: 3});
});
test('기록 없음(0)·기준 없음 = null', () => {
  assert.equal(mealBand(0, B), null); assert.equal(mealBand(undefined, B), null);
  assert.equal(mealBand(1500, null), null); assert.equal(mealBand(1500, 0), null);
});
test('기준: 유지 칼로리가 있으면 그것, 없으면 열량 목표, 둘 다 없으면 null', () => {
  assert.equal(mealBaseOf({kcal: 1850, maintain_kcal: 2300}), 2300);
  assert.equal(mealBaseOf({kcal: 1850}), 1850);
  assert.equal(mealBaseOf({carb_g: 200}), null); assert.equal(mealBaseOf(null), null);
});
test('유지 칼로리 저장 값: 1~10,000, 빈 칸 = 없음, 목표 칸과 따로', () => {
  assert.deepEqual(cleanMealGoal({kcal: '1850', maintain_kcal: '2,300'}).goal, {kcal: 1850, maintain_kcal: 2300});
  assert.deepEqual(cleanMealGoal({maintain_kcal: ''}), {goal: null});
  assert.match(cleanMealGoal({maintain_kcal: '0'}).error, /유지 칼로리/); assert.match(cleanMealGoal({maintain_kcal: '10001'}).error, /유지 칼로리/);
  assert.deepEqual(mealGoalOf({shape: 'meal', fields: {goal: {kcal: 1850, maintain_kcal: 2300}}}), {kcal: 1850, maintain_kcal: 2300});
  const d = trackDraft({name: '식사', shape: 'meal', fields: {goal: {kcal: 1850, maintain_kcal: 2300}}});
  assert.deepEqual(d.value.fields, {goal: {kcal: 1850, maintain_kcal: 2300}});
});
