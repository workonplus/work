// 옷장 펼친 코디의 자리 계산(요청 4756번, 사용자 확정 12/20 — docs/design/approved/wardrobe-lay/index.html). 가짜 모양만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {LAY, RULE, carryLay, cleanLay, excess, isSmall, keepIn, layFrom, layIn, layPlaces, measureLay, nextSeed, putLay, shapeOfAlpha, turn} from '../app/wardrobe-lay-model.mjs';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// 실제 그림처럼 본 모양과 다른 옷 모양들: 반팔·긴팔·카라티·앞이 열린 겉옷·긴 코트·바지·반바지·신발·모자.
const N = 60, shapeFrom = f => { const bits = new Uint8Array(N * N); for (let i = 0; i < bits.length; i++) bits[i] = f((i % N + .5) / N, ((i / N | 0) + .5) / N) ? 1 : 0; return {cols: N, rows: N, bits}; };
const body = (x, y, low, arm) => (y > .04 && Math.abs(x - .5) < .28) || (y > .05 && y < low && Math.abs(x - .5) < .28 + arm * Math.min(1, (y + .25) / .6)), KIND = {
  반팔: [1.15, shapeFrom((x, y) => body(x, y, .42, .22))], 긴팔: [1.05, shapeFrom((x, y) => body(x, y, .85, .22))], 벌린팔: [1.5, shapeFrom((x, y) => (Math.abs(x - .5) < .2) || (y > .04 && y < .45))], 네모: [1, shapeFrom(() => true)],
  점퍼: [.95, shapeFrom((x, y) => body(x, y, .85, .22) && !(Math.abs(x - .5) < .04))], 코트: [.6, shapeFrom((x, y) => Math.abs(x - .5) < .5 - .1 * y)],
  바지: [.48, shapeFrom((x, y) => Math.abs(x - .5) < .4 + .1 * y && !(y > .4 && Math.abs(x - .5) < .06))], 반바지: [1, shapeFrom((x, y) => !(y > .5 && Math.abs(x - .5) < .05))], 신발: [1.6, shapeFrom((x, y) => y > .2 || x < .5)], 모자: [1.7, shapeFrom((x, y) => Math.hypot(x - .5, (y - .6) * .8) < .5)], 비니: [1.2, shapeFrom(() => true)]};
const make = list => list.map(([slot, kind], i) => ({id: U(i + 1), slot, ratio: KIND[kind][0], shape: KIND[kind][1]}));
const OUTFITS = {
  '2벌(반팔·반바지)': [['top', '반팔'], ['bottom', '반바지']], '2벌(긴팔·바지)': [['top', '긴팔'], ['bottom', '바지']], '2벌(네모 그림)': [['top', '네모'], ['bottom', '네모']],
  '3벌(카라티·바지·신발)': [['top', '반팔'], ['bottom', '바지'], ['shoes', '신발']], '3벌(점퍼)': [['outer', '점퍼'], ['top', '긴팔'], ['bottom', '바지']],
  '4벌(안쪽 상의)': [['outer', '코트'], ['top', '긴팔'], ['inner', '긴팔'], ['bottom', '바지']], '4벌(모자·신발)': [['top', '벌린팔'], ['bottom', '바지'], ['shoes', '신발'], ['hat', '모자']],
  '5벌': [['outer', '점퍼'], ['top', '긴팔'], ['inner', '긴팔'], ['bottom', '바지'], ['shoes', '신발']], '6벌': [['outer', '점퍼'], ['top', '긴팔'], ['inner', '반팔'], ['bottom', '바지'], ['shoes', '신발'], ['hat', '비니']], '6벌(네모 그림)': [['outer', '네모'], ['top', '네모'], ['inner', '네모'], ['bottom', '바지'], ['shoes', '신발'], ['hat', '모자']]};
const withShape = (items, rows) => rows.map(g => ({...g, shape: items.find(x => x.id === g.id).shape}));

for (const [label, kinds] of Object.entries(OUTFITS)) test(`씨앗 200개에서 가림 규칙을 모두 지킨다: ${label}`, () => {
  const items = make(kinds), bad = []; let touch = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const rows = layPlaces(items, {seed: seed * 7919}), marks = measureLay(withShape(items, rows)); assert.equal(rows.length, items.length);
    for (const m of marks) if (isSmall(m.slot) ? m.hide > RULE.small || m.over > RULE.over || m.edge > RULE.edge : m.hide > RULE.hide || m.key > RULE.key) bad.push([seed, m]);
    if (marks.some(m => m.edge < -.8)) bad.push([seed, '칸 밖', marks.map(m => m.edge)]);
    if (marks.some(m => m.hide > 0)) touch++;
  }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length}건`); assert.ok(touch >= 150, `겹친 코디 ${touch}/200`);
});
test('자리는 무작위: 씨앗마다 다르고 정해진 자리 몇 개를 돌려 쓰지 않는다, 같은 씨앗이면 늘 같은 자리', () => {
  const items = make(OUTFITS['5벌']), seen = new Set(), quarter = new Set(); let seed = 5;
  for (let n = 0; n < 60; n++) { seed = nextSeed(seed); const rows = layPlaces(items, {seed}), top = rows.find(g => g.slot === 'top'); seen.add(JSON.stringify(rows.map(g => [g.id, Math.round(g.x / 4), Math.round(g.y / 4)]))); quarter.add(`${top.x > 50}${top.y > 59}`); assert.deepEqual(layPlaces(items, {seed}), rows); }
  assert.ok(seen.size >= 58, `${seen.size}`); assert.equal(quarter.size, 4);
});
test('같은 자리의 옷만 바꾸면 자리가 그대로, 그림 크기가 조금 달라도 기기가 달라도 같은 자리', () => {
  const items = make(OUTFITS['5벌']), was = layPlaces(items, {seed: 77}), near = items.map(x => (x.slot === 'top' ? {...x, id: U(99), ratio: 1.07} : x)), now = layPlaces(near, {seed: 77});
  assert.deepEqual(now.map(g => [g.slot, g.x, g.y, g.r]), was.map(g => [g.slot, g.x, g.y, g.r]));
});
test('신발·모자가 없으면 빈자리를 남기지 않는다: 없는 옷은 자리를 안 받고 남은 옷이 더 크게 가운데로', () => {
  const four = make(OUTFITS['4벌(안쪽 상의)']), five = make(OUTFITS['5벌']);
  for (let seed = 1; seed <= 40; seed++) {
    const a = layPlaces(four, {seed}), b = layPlaces(five, {seed}), top = rows => rows.find(g => g.slot === 'top'); assert.equal(a.length, 4); assert.ok(top(a).w > top(b).w);
    const all = a.reduce((n, g) => n + g.w * g.h, 0), mid = k => a.reduce((n, g) => n + g[k] * g.w * g.h, 0) / all; assert.ok(Math.abs(mid('x') - LAY.w / 2) < 9 && Math.abs(mid('y') - LAY.h / 2) < 11, `${seed}`);
  }
  assert.deepEqual(layPlaces([], {seed: 1}), []); assert.equal(layPlaces(make([['shoes', '신발']]), {seed: 1}).length, 1); const many = make([...OUTFITS['6벌'], ['acc', '비니'], ['acc', '비니'], ['acc', '비니'], ['acc', '비니'], ['outer', '코트'], ['bottom', '바지']]); assert.equal(layPlaces(many, {seed: 3}).length, 12);
});
test('사람이 옮긴 자리: 통째로 적고 그대로 읽는다, 새로 들어온 옷만 계산한 자리, 잘못된 값은 버린다', () => {
  const items = make(OUTFITS['3벌(점퍼)']), rows = layPlaces(items, {seed: 9}), moved = rows.map(g => (g.slot === 'top' ? {...g, x: 70.04, y: 20, r: 200} : g)), lay = layFrom(9, moved);
  assert.deepEqual(lay.at[U(2)], [70, 20, -160]); const again = layPlaces(items, JSON.parse(JSON.stringify(lay))); assert.deepEqual(again.map(g => [g.id, g.x, g.y]), moved.map(g => [g.id, Math.round(g.x * 10) / 10, g.y]));
  const front = layPlaces(items, {...lay, z: [U(1), U(3), U(2)]}); assert.equal(front.at(-1).id, U(2));
  assert.equal(cleanLay(null), null); assert.equal(cleanLay([1]), null); assert.deepEqual(cleanLay({seed: -1, at: {x: [1, 2, 3], [U(1)]: [1, 'a', 2], [U(2)]: [900, -900, 725]}, z: [U(2), U(2), 'x']}), {seed: 0, at: {[U(2)]: [96, 4, 5]}, z: [U(2)]});
  assert.deepEqual(keepIn(-3, 400), [4, 114]); assert.equal(turn(190), -170); assert.ok(excess([{slot: 'top', hide: .3, key: 0, edge: 2}]) > 0);
});
test('옷 바꾸기: 새 옷이 옮겨 둔 자리를 잇고, 벌 수가 달라지면 새로 놓는다', () => {
  const lay = {seed: 4, at: {[U(1)]: [10, 20, 5], [U(2)]: [50, 60, 0]}, z: [U(2), U(1)]}, was = {top: [U(1)], bottom: [U(2)]};
  assert.deepEqual(carryLay(lay, was, {top: [U(3)], bottom: [U(2)]}), {seed: 4, at: {[U(3)]: [10, 20, 5], [U(2)]: [50, 60, 0]}, z: [U(2), U(3)]});
  assert.deepEqual(carryLay(lay, was, {top: [U(1)], bottom: [U(2)], shoes: [U(5)]}), {seed: 4}); assert.deepEqual(carryLay({seed: 8}, was, {top: []}), {seed: 8});
});
test('저장하지 않은 오늘 코디의 자리: 옷 묶음마다 따로, 새것 먼저 여섯까지, 다른 칸은 그대로', () => {
  let w = {worn: ['2026-10-01']}; for (let n = 1; n <= 8; n++) w = {...w, lays: putLay(w, [U(1), U(n + 10)], {seed: n})};
  assert.equal(w.lays.length, 6); assert.deepEqual(layIn(w, [U(18), U(1)]), {seed: 8}); assert.equal(layIn(w, [U(1), U(11)]), null); assert.equal(layIn({lays: 'x'}, [U(1)]), null); assert.equal(putLay(w, [U(1), U(18)], null).length, 5);
});
test('그림 알파에서 옷이 있는 자리만의 모양을 뜬다', () => {
  const n = 10, alpha = new Uint8Array(100); for (let y = 2; y < 8; y++) for (let x = 3; x < 6; x++) alpha[y * n + x] = 255; alpha[3 * n + 4] = 0;
  const s = shapeOfAlpha(alpha, n, {x: .3, y: .2, w: .3, h: .6}); assert.deepEqual([s.cols, s.rows, s.bits.reduce((a, b) => a + b, 0)], [3, 6, 17]);
});
