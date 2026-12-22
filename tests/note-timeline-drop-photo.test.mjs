import test from 'node:test';
import assert from 'node:assert/strict';
import {dropPhoto, putPhotoBack} from '../app/note-timeline-pieces.mjs';

const p = (id, memo) => ({t: 'photo', id, ...(memo ? {memo} : {})});
test('사진 한 장 빼기: 나머지 순서 유지, 설명은 앞 사진이나 글로 남는다', () => {
  assert.deepEqual(dropPhoto([p('a'), p('b'), p('c', '설명')], 'b'), [p('a'), p('c', '설명')]);
  assert.deepEqual(dropPhoto([p('a'), p('b', '설명')], 'b'), [p('a', '설명')]);
  assert.deepEqual(dropPhoto([p('a', '가'), p('b', '나')], 'b'), [p('a', '가'), {t: 'text', text: '나'}]);
  assert.equal(dropPhoto([p('a')], 'x'), null);
});
test('되돌리기: 그대로면 원래대로, 그사이 바뀌었으면 그 사진만 다시 넣는다', () => {
  const before = [p('a'), p('b', '설명')], after = dropPhoto(before, 'b');
  assert.equal(putPhotoBack(after, before, after, 'b'), before);
  assert.deepEqual(putPhotoBack([...after, p('z')], before, after, 'b'), [p('a'), p('b', '설명'), p('z')]);
});
