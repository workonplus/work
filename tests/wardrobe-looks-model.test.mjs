// 요청 #5215 그날 사진 줄·데일리룩 계산(app/wardrobe-looks-model.mjs, 설계 docs/design/wardrobe-looks.md 1~3절). 가짜 사진 이름만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {LOOK_WORD, cleanLooks, lookPairs, lookRows, lookSpan, monthSpan, phoneIds, pickRow} from '../app/wardrobe-looks-model.mjs';

const od = (key, at, name = `${key}.jpg`) => ({kind: 'od', source: 'onedrive', key, day: '2026-10-04', name, taken_at: at});
const phone = (id, at, name) => ({kind: 'phone', source: 'phone', key: `ms:${id}`, phoneId: id, day: '2026-10-04', name, taken_at: at, video: false, size_bytes: 9});

test('줄 세우기: 확실한 추천부터, 나머지는 별표 → 찍은 차례 → 화면 캡처. 연속 촬영도 모두', () => {
  const items = [od('a', '2026-10-04T01:00:00Z'), od('b', '2026-10-04T01:00:01Z'), od('c', '2026-10-04T02:00:00Z', 'Screenshot_1.png'), od('d', '2026-10-04T03:00:00Z'), od('e', '2026-10-04T04:00:00Z')];
  const row = pickRow(items, {starred: new Set(['onedrive:e']), ranks: new Map([['onedrive:b', 1], ['onedrive:d', 3]])}); assert.deepEqual(row.map(i => i.key), ['d', 'b', 'e', 'a', 'c']); assert.deepEqual(row.map(i => !!i.look), [true, true, false, false, false]);
  assert.deepEqual(pickRow(items).map(i => i.key), ['a', 'b', 'd', 'e', 'c']); assert.deepEqual(pickRow([]), []);
});
test('서버 답은 모양이 맞는 것만', () => {
  const got = cleanLooks({days: {'2026-10-04': 2, 'x': 1, '2026-10-05': 0, '2026-10-06': '3'}, photos: [{s: 'phone', k: 'ms:1', d: '2026-10-04', r: 2, l: true}, {s: 'face', k: 'x', d: '2026-10-04', r: 2}, {s: 'phone', k: '', d: '2026-10-04', r: 2}, null]});
  assert.deepEqual([...got.days], [['2026-10-04', 2]]); assert.deepEqual(got.photos, [{s: 'phone', k: 'ms:1', d: '2026-10-04', r: 2, l: true}]); assert.deepEqual([...cleanLooks(null).days], []); assert.deepEqual(phoneIds([...got.photos, {s: 'onedrive', k: 'ms:4'}]), ['1']);
});
test('읽는 범위: 보는 달까지 열두 달, 달 끝 날까지', () => {
  assert.deepEqual(lookSpan('2026-02'), {from: '2025-03-01', to: '2026-02-28'}); assert.deepEqual(monthSpan('2028-02'), {from: '2028-02-01', to: '2028-02-29'}); assert.ok((Date.parse(lookSpan('2026-12').to) - Date.parse(lookSpan('2026-12').from)) / 864e5 <= 400);
});
test('폰 사진 → 같은 원드라이브 사진: 이름과 찍은 때가 같은 것만, 애매하면 잇지 않고, 사진마다 한 줄', () => {
  const phones = [phone('1', '2026-10-04T01:00:00Z', 'A.jpg'), phone('2', '2026-10-04T02:00:00Z', 'B.jpg'), phone('3', '2026-10-04T03:00:00Z', 'C.jpg')], ods = [od('o1', '2026-10-04T01:00:01Z', 'a.JPG'), od('o2', '2026-10-04T05:00:00Z', 'B.jpg'), od('o3', '2026-10-04T03:00:00Z', 'C.jpg'), od('o4', '2026-10-04T03:00:01Z', 'C.jpg')];
  const pairs = lookPairs(phones, ods); assert.deepEqual(pairs.map(p => [p.phone.phoneId, p.od.key]), [['1', 'o1']]);
  assert.deepEqual(lookRows('w', pairs), [{workspace_id: 'w', source: 'onedrive', item_key: 'o1', word: LOOK_WORD, origin: 'auto', label: 'ms:1', score: null, taken_day: '2026-10-04'}]);
});
