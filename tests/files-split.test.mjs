import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFilesSplit, encodeFilesSplit} from '../app/files-split.mjs';
import {validValue} from '../app/view-prefs.js';
// 드라이브: 폴더 나무 몫과 두 목록 중 왼쪽 몫을 서버의 수 하나(split_ratio.files)에 담는다(요청 5553번).
test('전에 저장한 나무 몫(소수 네 자리)은 그대로 읽고, 왼쪽 몫은 없음', () => {
  assert.deepEqual(decodeFilesSplit(undefined), {tree: null, pane: null});
  for (const v of [.3, .2234, .5, .0501]) assert.deepEqual(decodeFilesSplit(v), {tree: v, pane: null});
});
test('둘을 담았다 꺼내면 같고(천분율), 서버가 받는 값이다', () => {
  for (const tree of [null, .15, .3, .471]) for (const pane of [.25, .5, .612, .7]) {
    const v = encodeFilesSplit({tree, pane}), back = decodeFilesSplit(v);
    assert.ok(validValue('split_ratio', {files: v}));
    assert.equal(back.tree, tree); assert.ok(Math.abs(back.pane - pane) <= .0011, `${pane} → ${back.pane}`);
  }
});
test('왼쪽 몫을 지우면 나무 몫만, 둘 다 기본이면 저장하지 않음', () => {
  assert.equal(encodeFilesSplit({tree: .3}), .3);
  assert.equal(encodeFilesSplit({}), null);
});
