// 사진 고르기 창 계산(app/photo-pick-model.mjs)과 읽기(app/photo-streams.js) 시험. 자료는 모두 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {arrangePicks, shownPhotos, picksInside} from '../app/photo-pick-model.mjs';
import {createPhotoStreams} from '../app/photo-streams.js';
import {originKey} from '../app/diary-list-model.mjs';

const order = ['a', 'b', 'c', 'd', 'e', 'f'];
test('고른 차례: 아래로 끌면 화면 차례, 위로 끌면 누른 칸부터', () => {
  assert.deepEqual(arrangePicks([], new Set(['b', 'c', 'd']), order, {anchor: 'b'}).keys, ['b', 'c', 'd']);
  assert.deepEqual(arrangePicks([], new Set(['b', 'c', 'd']), order, {anchor: 'd'}).keys, ['d', 'c', 'b']);
  assert.deepEqual(arrangePicks(['f', 'a'], new Set(['a', 'b', 'c', 'f']), order, {anchor: 'c'}).keys, ['f', 'a', 'c', 'b'], '앞에 고른 것은 그 차례 그대로');
});
test('고른 차례: 뺀 것은 빠지고, 화면에 없는 앞의 것은 남고, 고를 수 없는 새 것은 버린다', () => {
  assert.deepEqual(arrangePicks(['a', 'z', 'b'], new Set(['z', 'b', 'x']), order), {keys: ['z', 'b'], over: 0});
});
test('상한에서 멈추고 넘친 수를 준다', () => {
  assert.deepEqual(arrangePicks(['a'], new Set(order), order, {max: 3}), {keys: ['a', 'b', 'c'], over: 3});
  assert.deepEqual(arrangePicks([], new Set(['a']), order, {max: 0}), {keys: [], over: 1});
});
test('보일 사진: 동영상 빼기 · 그날 · 거르기', () => {
  const l = [{id: 1, day: 'x'}, {id: 2, day: 'x', video: true}, {id: 3, day: 'y', screenshot: true}, {id: 4, day: 'y'}], ids = o => shownPhotos(l, o).map(i => i.id);
  assert.deepEqual(ids({}), [1, 3, 4]); assert.deepEqual(ids({day: 'y'}), [3, 4]); assert.deepEqual(ids({filter: 'shot'}), [3]); assert.deepEqual(ids({filter: 'star', starred: i => i.id === 4}), [4]);
});
test('앱 안 창을 여는 때: 전체 기능이 확인되고, 잠기지 않았고, 가져올 곳이 없다고 확인되지 않았을 때', () => {
  const full = ['full_app'], yes = o => picksInside({features: full, ...o});
  assert.equal(yes({phone: true}), true); assert.equal(yes({drive: true}), true); assert.equal(yes({drive: null}), true); assert.equal(yes({drive: false, gdrive: true}), true);
  assert.equal(yes({drive: false}), false); assert.equal(yes({phone: true, locked: true}), false);
  assert.equal(picksInside({features: ['files'], phone: true}), false); assert.equal(picksInside({features: null, phone: true}), false);
});
test('구글 드라이브에서 넣은 사진도 원본 표시를 적는다', () => assert.equal(originKey('gdrive', 'gd:abc'), 'gdrive:gd:abc'));

// ---- 읽기 ----
const iso = (day, min) => new Date(Date.parse(day + 'T00:00:00+09:00') + min * 60000).toISOString();
const photo = (n, day, min) => ({kind: 'phone', source: 'phone', id: 'ph:' + n, key: 'ms:' + n, name: n + '.jpg', day, taken_at: iso(day, min), video: false, width: null, height: null, size_bytes: n});
function fakePhone(all, {size = 120, fail = 0} = {}) {
  const calls = [];
  return {calls, usable: true, available: () => true, state: () => ({access: 'full', key: 'k'}), hello: async () => ({access: 'full', key: 'k'}),
    async page({offset, before}) { calls.push({offset, before}); if (fail-- > 0) throw Object.assign(new Error('phone_read_failed'), {phone: {status: 500, error: 'query', detail: ''}});
      const l = all.filter(p => !before || Date.parse(p.taken_at) < before), items = l.slice(offset, offset + size); return {items, next: offset + size < l.length ? offset + size : null}; }};
}
const many = Array.from({length: 1000}, (_, i) => photo(i + 1, `2026-09-${String(30 - Math.floor(i / 50)).padStart(2, '0')}`, 1400 - i % 50));
test('모든 사진: 한 번에 한 쪽만 읽고 이어 읽는다', async () => {
  const phone = fakePhone(many), s = createPhotoStreams({rt: {}, phone, use: ['phone']});
  await s.more(); assert.equal(s.items.length, 120); assert.equal(phone.calls.length, 1); assert.equal(s.ended, false);
  await Promise.all([s.more(), s.more()]); assert.equal(s.items.length, 240); assert.equal(phone.calls.length, 2, '겹친 부탁은 한 번');
});
test('그날 보기: 그날 끝에서 시작해 그날 것만, 앞날이 나오면 멈춘다', async () => {
  const phone = fakePhone(many, {size: 30}), s = createPhotoStreams({rt: {}, phone, use: ['phone'], day: '2026-09-20'});
  await s.more(); assert.equal(s.items.length, 50); assert.ok(s.items.every(i => i.day === '2026-09-20')); assert.equal(s.ended, true); assert.equal(phone.calls.length, 2);
  assert.equal(phone.calls[0].before, Date.parse('2026-09-21T00:00:00+09:00'));
});
test('실패하면 까닭을 주고, 다시 하면 멈춘 자리부터', async () => {
  const phone = fakePhone(many, {fail: 1}), s = createPhotoStreams({rt: {}, phone, use: ['phone']});
  await s.more(); assert.equal(s.errors.length, 1); assert.match(s.errors[0], /폰 사진/); await s.retry(); assert.deepEqual(s.errors, []); assert.equal(s.items.length, 120);
});
test('폰 사진 접근이 없으면 읽지 않고 gate로 알린다', async () => {
  const phone = {...fakePhone(many), hello: async () => ({access: 'none', key: ''})}, s = createPhotoStreams({rt: {}, phone, use: ['phone']});
  await s.more(); assert.equal(s.gate('phone'), 'denied'); assert.equal(s.ended, true); assert.deepEqual(s.items, []);
});
