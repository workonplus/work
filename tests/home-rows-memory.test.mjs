import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HOME_ROWS, homeRowsMemory} from '../app/home-cells.mjs';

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
