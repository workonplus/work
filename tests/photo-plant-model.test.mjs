// PLANTPICK(요청 4187): 사진 → 식물 계산(화면 없음). 가짜 이름만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {photoKey, plantPhotoKeys, withPlantPhotos, inPlant, photoDay, dayGroups, recentFirst, findPlants, doneText} from '../app/photo-plant-model.mjs';

const od = (key, extra = {}) => ({source: 'onedrive', key, name: `${key}.jpg`, day: '2026-10-05', taken_at: '2026-10-05T03:00:00.500Z', ...extra});
const pic = (id, extra = {}) => ({drive_file_id: id, file_name: `${id}.jpg`, mime_type: 'image/jpeg', ...extra});

test('식별값은 세 출처만, 첨부가 빠진 표시는 없는 것으로 본다', () => {
  assert.equal(photoKey(od('A')), 'onedrive:A'); assert.equal(photoKey({source: 'phone', key: 'ms:1'}), 'phone:ms:1'); assert.equal(photoKey({source: 'gdrive', key: 'gd:1'}), 'gdrive:gd:1');
  assert.equal(photoKey({source: 'upload', key: 'x'}), ''); assert.equal(photoKey(null), '');
  const note = {attachments: [pic('f1')], metadata: {folder_id: 'k', plant_photos: {f1: 'onedrive:A', gone: 'onedrive:B'}}};
  assert.deepEqual(plantPhotoKeys(note), {f1: 'onedrive:A'});
  assert.equal(inPlant(note, od('A')), true); assert.equal(inPlant(note, od('B')), false);
  assert.equal(inPlant(note, {source: 'phone', key: 'ms:1'}, [od('A')]), true); // 같은 사진의 다른 출처 사본
});
test('표시 더하기·빼기는 다른 metadata를 그대로 두고, 비면 칸도 없앤다', () => {
  const meta = {folder_id: 'k', pin: true}, on = withPlantPhotos(meta, {f1: 'onedrive:A'});
  assert.deepEqual(on, {folder_id: 'k', pin: true, plant_photos: {f1: 'onedrive:A'}}); assert.deepEqual(withPlantPhotos(on, {}, ['f1']), meta); assert.deepEqual(withPlantPhotos(null), {});
});
test('식별값 없는 사진은 이름과 찍은 초가 모두 같을 때만 같은 사진', () => {
  const note = {attachments: [pic('f1', {file_name: 'A.JPEG', taken_at: '2026-10-05T03:00:00.000Z'})]};
  assert.equal(inPlant(note, od('A')), true); assert.equal(inPlant(note, od('A2')), false);
  assert.equal(inPlant(note, od('A', {taken_at: '2026-10-05T03:00:01.000Z'})), false); assert.equal(inPlant(note, od('A', {approx: true})), false);
});
test('기록 날짜 = 찍은 날(모르거나 오늘 뒤면 오늘), 날짜마다 한 묶음·찍은 차례', () => {
  assert.equal(photoDay(od('A'), '2026-10-06'), '2026-10-05'); assert.equal(photoDay({day: ''}, '2026-10-06'), '2026-10-06'); assert.equal(photoDay({day: '2026-10-07'}, '2026-10-06'), '2026-10-06');
  const list = [{id: 'f3', item: od('C')}, {id: 'f1', item: od('A', {taken_at: '2026-10-05T01:00:00Z'})}, {id: 'f2', item: od('B', {day: '2026-09-01', taken_at: '2026-09-01T01:00:00Z'})}];
  assert.deepEqual(dayGroups(list, '2026-10-06').map(g => [g.day, g.list.map(x => x.id)]), [['2026-09-01', ['f2']], ['2026-10-05', ['f1', 'f3']]]);
});
test('최근에 넣은 식물 먼저(나머지는 원래 차례), 찾기, 알림 글', () => {
  const notes = [{id: 'a'}, {id: 'b'}, {id: 'c'}];
  assert.deepEqual(recentFirst(notes, [{note_id: 'c'}, {note_id: 'b'}, {note_id: 'c'}]).map(n => n.id), ['c', 'b', 'a']);
  assert.deepEqual(recentFirst(notes, []).map(n => n.id), ['a', 'b', 'c']);
  assert.deepEqual(findPlants([{t: '가상 허브'}, {t: '가상 난초'}], ' 허브', n => n.t).length, 1);
  assert.equal(doneText('가상 허브', {added: 1}), '가상 허브에 넣었어요'); assert.equal(doneText('가상 허브', {added: 2, dup: 1}), '가상 허브에 2장 넣었어요 · 1장은 이미 있어요');
  assert.equal(doneText('가상 허브', {dup: 2}), '이미 있어요 · 가상 허브'); assert.equal(doneText('가상 허브', {failed: 1}), '가상 허브에 넣지 못했어요');
  assert.equal(doneText('가상 허브', {added: 1, failed: 2}), '가상 허브에 1장 넣었어요 · 2장은 넣지 못했어요');
});
