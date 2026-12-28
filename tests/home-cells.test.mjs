import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME_CELLS, HOME_ROWS, homeRowsMemory, pairCols, applyHomeCells} from '../app/home-cells.mjs';
// HOME-줄마다두칸(요청 #3949 재발): 폴드 펼침 홈 칸은 칸 수가 몇이든 줄마다 두 칸씩 짝지어지고, 짝 없는 마지막 칸만 전체 폭(solo)이다.
test('pairCols: 칸 수가 바뀌어도 1·2 번갈아, 홀수면 마지막만 solo', () => {
  assert.deepEqual(pairCols(0), []);
  assert.deepEqual(pairCols(1), ['solo']);
  assert.deepEqual(pairCols(2), ['1', '2']);
  assert.deepEqual(pairCols(5), ['1', '2', '1', '2', 'solo']);
  assert.deepEqual(pairCols(6), ['1', '2', '1', '2', '1', '2']);
  assert.deepEqual(pairCols(7), ['1', '2', '1', '2', '1', '2', 'solo']);
});
// 속 없는 흉내 칸 — 숨김(hidden 조상)·비어 있음(:empty)만 본다.
const cell = (name, {hidden = false, empty = false} = {}) => {
  const attrs = new Map();
  return {name, attrs, closest: () => (hidden ? {} : null), matches: sel => sel === ':empty' && empty,
    hasAttribute: k => attrs.has(k), getAttribute: k => attrs.get(k) ?? null, setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k)};
};
const day = cells => ({querySelectorAll: sel => { assert.equal(sel, HOME_CELLS.join(',')); return cells; }});
test('applyHomeCells: 보이는 칸만 읽는 순서대로 짝짓고 숨김·빈 칸은 자리를 만들지 않는다', () => {
  const cells = [cell('일정'), cell('할 일'), cell('한 일'), cell('사진'), cell('읽을 글', {hidden: true}), cell('재료', {empty: true})];
  applyHomeCells(day(cells));
  assert.deepEqual(cells.map(c => c.attrs.get('data-cell-col') ?? null), ['1', '2', '1', '2', null, null]);
  // 읽을 글이 나타나면(칸 +1) 같은 규칙으로 다시: 마지막이 홀수 칸 → solo
  const reads = cells[4]; reads.closest = () => null;
  applyHomeCells(day(cells));
  assert.deepEqual(cells.map(c => c.attrs.get('data-cell-col') ?? null), ['1', '2', '1', '2', 'solo', null]);
  // 사진이 사라지면(칸 −1) 읽을 글이 짝을 이룬다
  cells[3].closest = () => ({});
  applyHomeCells(day(cells));
  assert.deepEqual(cells.map(c => c.attrs.get('data-cell-col') ?? null), ['1', '2', '1', null, '2', null]);
});
test('applyHomeCells: day가 없으면 아무것도 안 한다', () => { assert.doesNotThrow(() => applyHomeCells(null)); });

test('홈 뼈대 줄 수: 처음은 기본값, 읽은 뒤는 그 개수(한도 안), 사람이 바뀌면 처음부터', () => {
  let id = 'a';
  const rows = homeRowsMemory({context: {read: () => ({user: {id}})}});
  assert.deepEqual(rows.read(), {...HOME_ROWS});
  rows.keep({e: 0, d: 0, s: 9}); rows.keep({t: 3});
  assert.deepEqual(rows.read(), {e: 0, d: 0, s: 2, t: 3});
  id = 'b';
  assert.deepEqual(rows.read(), {...HOME_ROWS});
  assert.deepEqual(HOME_ROWS, {e: 2, d: 1, s: 1, t: 1});
});
