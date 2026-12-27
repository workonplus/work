// PLANTFIND ②(요청 4187): '이 식물 같은 사진' 물음 계산. 가짜 사진만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {askItems, askTitle, chunks, putBack, undoRecord} from '../app/life-plant-asks-model.mjs';

const pic = (key, x = {}) => ({key, id: key, source: 'onedrive', name: `${key}.jpg`, video: false, taken_at: '2026-05-05T03:00:00.000Z', ...x});
const keys = list => list.map(x => x.key);

test('확신 큰 것부터(같으면 최근 것), 목록에 없는 사진·동영상·이미 든 사진·겹친 줄은 뺀다', () => {
  const rows = [['a', .5], ['b', .9], ['c', .9], ['gone', 1], ['v', 1], ['in', 1], ['a', .7], ['n', null]].map(([item_key, score]) => ({item_key, score}));
  const photos = [pic('a'), pic('b'), pic('c', {taken_at: '2026-06-05T03:00:00.000Z'}), pic('v', {video: true}), pic('in'), pic('n')];
  const note = {attachments: [{drive_file_id: 'f1', mime_type: 'image/jpeg'}], metadata: {plant_photos: {f1: 'onedrive:in'}}};
  assert.deepEqual(keys(askItems(rows, photos, note)), ['c', 'b', 'a', 'n']); assert.deepEqual(askItems([], photos, note), []); assert.deepEqual(askItems(null, null, null), []);
});
test('되돌린 사진은 제자리로, 이미 있으면 한 번만', () => {
  const items = [{...pic('a'), score: .9}, {...pic('c'), score: .5}];
  assert.deepEqual(keys(putBack(items, [{...pic('b'), score: .7}, items[0]])), ['a', 'b', 'c']);
});
test('되돌릴 기록: 넣은 사진이 없으면 그대로, 남는 것이 없으면 휴지통, 글·표시·다른 사진이 있으면 사진만 뺀다', () => {
  assert.equal(undoRecord({photo_files: ['x']}, ['y']), null); assert.deepEqual(undoRecord({photo_files: ['y'], marks: [], memo: null}, ['y']), {trash: true});
  assert.deepEqual(undoRecord({photo_files: ['x', 'y'], marks: []}, ['y']), {photos: ['x']}); assert.deepEqual(undoRecord({photo_files: ['y'], marks: ['water']}, ['y']), {photos: []});
  assert.deepEqual(undoRecord({photo_files: ['y'], memo: '글'}, ['y']), {photos: []});
});
test('20장씩 나누기, 줄 글', () => { assert.deepEqual(chunks([...Array(45).keys()], 20).map(c => c.length), [20, 20, 5]); assert.deepEqual(chunks([], 20), []); assert.equal(askTitle(12), '이 식물 같은 사진 12장'); });
