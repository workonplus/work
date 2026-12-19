// PLANTSHARE(요청 4187): 폰 공유로 받은 사진 → 식물에 넣을 사진 칸, 같은 사진 판정.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sharedPhotos, sharedPreview} from '../app/photo-plant-share.mjs';
import {inPlant, plantFileId, photoDay, photoKey} from '../app/photo-plant-model.mjs';

const now = Date.parse('2026-12-20T01:00:00Z');
const file = (name, text, lastModified = now) => new File([text], name, {type:'image/jpeg', lastModified});

test('찍은 날: 이름의 날짜 → 없으면 모름(오늘 기록)', async () => {
  const [a, b] = await sharedPhotos([file('20261203_101530.jpg', 'a'), file('그림.jpg', 'b')], {now});
  assert.equal(a.day, '2026-12-03'); assert.equal(a.taken_at, '2026-12-03T01:15:30.000Z'); assert.equal(a.approx, false);
  assert.equal(b.day, null); assert.equal(b.approx, true); assert.equal(photoDay(b, '2026-12-20'), '2026-12-20');
});
test('같은 사진: 내용 지문이 같으면 이름이 달라도 같은 사진, 한 번에 둘이면 하나만', async () => {
  const got = await sharedPhotos([file('a.jpg', 'same'), file('b.jpg', 'same'), file('c.jpg', 'other')], {now});
  assert.equal(got.length, 2); assert.match(photoKey(got[0]), /^share:[0-9a-f]{64}$/);
  const note = {attachments:[{drive_file_id:'f1', file_name:'x.jpg', mime_type:'image/jpeg'}], metadata:{plant_photos:{f1:photoKey(got[0])}}};
  assert.equal(plantFileId(note, got[0]), 'f1'); assert.equal(inPlant(note, got[1]), false);
});
test('받기 전 칸은 사진만, 이름에 찍은 때가 없으면 같은 사진으로 단정하지 않는다', () => {
  const list = sharedPreview([{name:'20261203_101530.jpg', type:'image/jpeg'}, {name:'x.jpg', type:'image/heic'}, {name:'v.mp4', type:'video/mp4'}]);
  assert.deepEqual(list.map(x => x.approx), [false, true]);
  const note = {attachments:[{drive_file_id:'f1', file_name:'x.jpg', mime_type:'image/jpeg', taken_at:'2026-12-03T01:15:30Z'}], metadata:{}};
  assert.equal(inPlant(note, list[1]), false); assert.equal(photoKey(list[0]), '');
});
test('새 서버 길·기기 저장을 만들지 않고 사진 화면과 같은 판을 부른다', () => {
  const src = ['share-target.js', 'photo-plant-share.mjs'].map(f => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8')).join('\n');
  assert.match(src, /import\('\.\/photo-plant\.js'\)/);
  assert.doesNotMatch(src, /\/rest\/v1\/|\/functions\/v1\//);
  for (const word of ['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB']) assert.equal(src.includes(word), false, word);
});
