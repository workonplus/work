// MEALPHOTO(요청 #4344): 식사 사진 남기기(app/repeat-meal-photos.js keepPhotos·phoneIds) 단위 시험. 가짜 폰 사진첩·가짜 일기 길만.
// 지킬 것: 폰 앱에서 고른 사진이 폰 사진첩에 있으면 번호만 가리키고 올리지 않는다 · 없으면(또는 폰 밖) 일기 길로 올려 그 첨부를 가리킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {keepPhotos, phoneIds, picsHtml} from '../app/repeat-meal-photos.js';

const NOTE = '00000000-0000-4000-8000-0000000000aa';
const file = (name, size) => ({name, size, type: 'image/jpeg'});
const ph = (id, name, size) => ({kind: 'phone', phoneId: id, name, size_bytes: size, taken_at: '2026-12-13T03:00:00.000Z', video: false});
function fakePhone(pages, {usable = true, key = 'K'} = {}) {
  const reads = [];
  return {reads, usable, hello: async () => ({key}), page: async ({offset}) => { reads.push(offset); const i = pages.findIndex(p => p.offset === offset); return pages[i] || {items: [], next: null}; }};
}
function fakePut() {
  const calls = [];
  return {calls, put: async (files, opts) => { calls.push({names: files.map(f => f.name), day: opts.day}); return {ok: true, note: NOTE, added: Object.fromEntries(files.map((_, i) => [i, `drv_${calls.length}_${i}`]))}; }};
}

test('폰 앱: 사진첩에 있는 사진은 번호만(올리기 없음), 없는 사진만 일기 길, 고른 순서 그대로', async () => {
  const phone = fakePhone([{offset: 0, items: [ph('101', 'IMG_A.jpg', 1000), ph('102', 'IMG_B.jpg', 2000)], next: 200}, {offset: 200, items: [ph('7', 'IMG_C.jpg', 3000)], next: null}]);
  const {calls, put} = fakePut();
  const got = await keepPhotos([file('IMG_B.jpg', 2000), file('new.jpg', 50), file('IMG_C.jpg', 3000)], '2026-12-13', {phone, put, rt: {}});
  assert.deepEqual(got, {photo: [{src: 'ph', id: '102'}, {src: 'att', id: `${NOTE}:drv_1_0`}, {src: 'ph', id: '7'}], failed: 0});
  assert.deepEqual(calls, [{names: ['new.jpg'], day: '2026-12-13'}]);
  assert.deepEqual(phone.reads, [0, 200]);
});

test('폰 사진첩 맞추기는 이름·크기가 같아야(이름만·크기만 같으면 아님), 같은 사진 두 번 가리키지 않음', async () => {
  const phone = fakePhone([{offset: 0, items: [ph('1', 'IMG_A.jpg', 1000)], next: null}]);
  assert.deepEqual(await phoneIds([file('IMG_A.jpg', 999), file('other.jpg', 1000), file('IMG_A.jpg', 1000), file('IMG_A.jpg', 1000)], {phone}), [null, null, '1', null]);
});

test('폰 밖(또는 사진 접근 없음): 사진첩을 읽지 않고 모두 일기 길', async () => {
  for (const phone of [fakePhone([], {usable: false}), fakePhone([], {key: ''})]) {
    const {calls, put} = fakePut();
    const got = await keepPhotos([file('a.jpg', 1), file('b.jpg', 2)], '2026-12-13', {phone, put, rt: {}});
    assert.deepEqual(got.photo.map(r => r.src), ['att', 'att']);
    assert.equal(calls.length, 1);
    assert.deepEqual(phone.reads, []);
  }
});

test('일기 길 실패: 못 남긴 장 수만 알리고 폰 사진은 그대로, 4장 넘으면 앞 4장만', async () => {
  const phone = fakePhone([{offset: 0, items: [ph('5', 'p.jpg', 10)], next: null}]);
  const got = await keepPhotos([file('p.jpg', 10), file('x.jpg', 1)], '2026-12-13', {phone, rt: {}, put: async () => { throw new Error('offline'); }});
  assert.deepEqual(got, {photo: [{src: 'ph', id: '5'}], failed: 1});
  const none = await keepPhotos([file('x.jpg', 1)], '2026-12-13', {phone: fakePhone([], {usable: false}), rt: {}, put: async () => ({ok: false, message: '20장까지'})});
  assert.deepEqual(none, {photo: null, failed: 1});
  const {calls, put} = fakePut();
  await keepPhotos(Array.from({length: 6}, (_, i) => file(`f${i}.jpg`, i + 1)), '2026-12-13', {phone: fakePhone([], {usable: false}), put, rt: {}});
  assert.equal(calls[0].names.length, 4);
});

test('사진 칸 글: 장마다 단추 하나(크기 고정 칸), 없으면 빈 글', () => {
  const html = picsHtml('e1', [{src: 'ph', id: '5'}, {src: 'att', id: `${NOTE}:f`}]);
  assert.equal((html.match(/data-meal-pic="e1"/g) || []).length, 2);
  assert.match(html, /data-pic-key="ph:5"/);
  assert.equal(picsHtml('e1', null), '');
});

// ---- MEALFIX4 ----
import {photoWithout} from '../app/repeat-meal-model.mjs';
import {uploadDiaryPhoto} from '../app/diary-data.js';

test('사진 빼기: i번째 가리키기만 지우고(순서 유지), 다 빠지면 null, 없는 번호면 그대로', () => {
  const a = {src: 'ph', id: '101'}, b = {src: 'att', id: `${NOTE}:drv_1`}, c = {src: 'ph', id: '7'};
  assert.deepEqual(photoWithout([a, b, c], 1), [a, c]);
  assert.deepEqual(photoWithout([a, b, c], 0), [b, c]);
  assert.equal(photoWithout([a], 0), null);
  assert.deepEqual(photoWithout([a, b], 5), [a, b]);
  assert.equal(photoWithout(null, 0), null);
});

test('사진 칸마다 ✕(사진 N 빼기)가 있고 크게 보기 단추와 따로다', () => {
  const html = picsHtml('e1', [{src: 'ph', id: '101'}, {src: 'ph', id: '102'}]);
  assert.equal((html.match(/data-meal-pic-x="e1"/g) || []).length, 2);
  assert.match(html, /aria-label="식사 사진 2 빼기"/);
  assert.equal((html.match(/data-meal-pic="e1"/g) || []).length, 2);
});

test('식사 사진 올리기는 끝 알림을 스스로 맡는다(하단 올림 알림 없음): ownEnd 표시를 request에 넘김, 기본은 job 없음', async () => {
  const row = {id: NOTE, attachments: []};
  const seen = [];
  const request = async (fd, f, rt, fetcher, isCurrent, opts) => { seen.push(opts.job); opts.job?.done(); return {ok: true, note_id: NOTE, attachments: [{drive_file_id: 'd1'}]}; };
  await uploadDiaryPhoto(row, file('a.jpg', 5), {rt: {}, request, ownEnd: true});
  assert.equal(seen[0]?.ownEnd, true);
  await uploadDiaryPhoto(row, file('b.jpg', 5), {rt: {}, request});
  assert.equal(seen[1], null);
});

test('keepPhotos는 일기 올리기에 ownEnd를 켠다', async () => {
  const opts = [];
  await keepPhotos([file('x.jpg', 1)], '2026-12-13', {phone: fakePhone([], {usable: false}), rt: {}, put: async (files, o) => { opts.push(o); return {ok: true, note: NOTE, added: {0: 'd'}}; }});
  assert.equal(opts[0].ownEnd, true);
});

// ---- TODAYPHOTO(요청 #4377) ----
test('일기 사진 올리기는 원본의 찍은 때를 taken_at으로 함께 보낸다(모르면 안 보냄)', async () => {
  const row = {id: NOTE, attachments: []};
  const sent = [];
  const request = async fd => { sent.push(fd.get('taken_at')); return {ok: true, note_id: NOTE, attachments: [{drive_file_id: 'd1'}]}; };
  const old = new File(['x'], 'old.png', {type: 'image/png', lastModified: Date.parse('2026-10-01T03:00:00Z')});
  await uploadDiaryPhoto(row, old, {rt: {}, request, source: old});
  await uploadDiaryPhoto(row, new File(['x'], 'now.png', {type: 'image/png'}), {rt: {}, request});
  assert.deepEqual(sent, ['2026-10-01T03:00:00.000Z', null]);
});
