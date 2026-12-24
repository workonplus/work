// PHOTO-더하기 P4b 비슷한 사진 묶음 계산(photo-alike-groups-model.mjs). 사진·점수는 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {alikeEdges, edgeKeys, alikeGroups, pickKeep, groupView, groupHead, alikeSummary, dropLabel, KEEP_REASON, ALIKE_MIN} from '../app/photo-alike-groups-model.mjs';

const it = (n, day, extra = {}) => ({id: `ph:${n}`, key: `ms:${n}`, day, taken_at: `${day}T0${n % 10}:00:00.000Z`, width: 100, height: 100, video: false, ...extra});
const row = (a, b, score, extra = {}) => ({source: 'phone', item_key: `ms:${a}`, kind: 'look', other_source: 'phone', other_key: `ms:${b}`, score, ...extra});

test('짝: 폰 사진끼리 생김새 줄만, 점수 문턱, 한 방향 줄도 한 짝, 같은 짝은 높은 점수 한 번', () => {
  const edges = alikeEdges([row(1, 2, 0.95), row(2, 1, 0.97), row(3, 4, ALIKE_MIN - 0.01), row(5, 6, 0.99, {kind: 'face'}), row(7, 8, 0.99, {other_source: 'onedrive'}),
    row(9, 9, 0.99), {item_key: 'x', other_key: 'ms:1', score: 1}, row(3, 5, 0.94), null]);
  assert.deepEqual(edges, [{a: 'ms:2', b: 'ms:1', score: 0.97}, {a: 'ms:3', b: 'ms:5', score: 0.94}]);
  assert.deepEqual(edgeKeys(edges), ['ms:2', 'ms:1', 'ms:3', 'ms:5']);
  assert.deepEqual(edgeKeys(edges, 3), ['ms:2', 'ms:1']);
  assert.deepEqual(alikeEdges(null), []);
});
test('묶음: 이어진 사진끼리 한 묶음, 같은 날만, 없는 사진·동영상은 빼고, 최근 날 먼저', () => {
  const items = [it(1, '2026-10-01'), it(2, '2026-10-01'), it(3, '2026-10-01'), it(4, '2026-10-02'), it(5, '2026-10-03'), it(6, '2026-10-03'), it(7, '2026-10-03', {video: true})];
  const byKey = new Map(items.map(x => [x.key, x]));
  const groups = alikeGroups(alikeEdges([row(1, 2, 0.95), row(2, 3, 0.95), row(3, 4, 0.99), row(5, 6, 0.96), row(6, 7, 0.99), row(5, 8, 0.99)]), byKey);
  assert.deepEqual(groups.map(g => [g.day, g.items.map(x => x.id)]), [['2026-10-03', ['ph:5', 'ph:6']], ['2026-10-01', ['ph:1', 'ph:2', 'ph:3']]]);
  assert.deepEqual(groupHead(groups[1]), {count: '3장', day: '10월 1일'});
  assert.deepEqual(alikeGroups([], byKey), []);
});
test('남길 한 장: ★ → 앨범 → 큰 사진, 이유 한 줄', () => {
  const a = it(1, '2026-10-01'), b = it(2, '2026-10-01', {width: 400, height: 300}), c = it(3, '2026-10-01');
  assert.deepEqual(pickKeep([a, b, c]), {keep: b, reason: 'big'});
  assert.deepEqual(pickKeep([a, b, c], {held: x => (x === c ? 'star' : '')}), {keep: c, reason: 'star'});
  assert.deepEqual(pickKeep([a, b, c], {held: x => (x === a ? 'album' : '')}), {keep: a, reason: 'album'});
  assert.deepEqual(pickKeep([a, b, c], {held: x => (x === a ? 'album' : x === c ? 'star' : '')}), {keep: c, reason: 'star'});
  // ★가 둘이면 그 둘 가운데 큰 사진, 이유는 처음 갈린 기준(★)
  assert.deepEqual(pickKeep([a, b, c], {held: x => (x === c ? '' : 'star')}), {keep: b, reason: 'star'});
  // 모두 같으면 첫 칸, '가장 큰 사진이에요'
  assert.deepEqual(pickKeep([a, c]), {keep: a, reason: 'big'});
});
test('화면 값: ★·앨범 사진은 지울 것에 넣지 않고, 남길 칸을 바꾸면 두 칸만 자리를 바꾼다', () => {
  const g = {id: 'ms:1', day: '2026-10-01', items: [it(1, '2026-10-01'), it(2, '2026-10-01', {width: 400, height: 300}), it(3, '2026-10-01'), it(4, '2026-10-01')]};
  const held = x => (x.id === 'ph:4' ? 'album' : '');
  const v = groupView(g, {held});
  assert.deepEqual(v, {keepId: 'ph:4', slots: ['ph:4', 'ph:1', 'ph:2', 'ph:3'], drop: ['ph:1', 'ph:2', 'ph:3'], safe: [], why: KEEP_REASON.album});
  const v2 = groupView(g, {held, hand: 'ph:2', slots: v.slots});
  assert.deepEqual(v2, {keepId: 'ph:2', slots: ['ph:2', 'ph:1', 'ph:4', 'ph:3'], drop: ['ph:1', 'ph:3'], safe: ['ph:4'], why: KEEP_REASON.hand});
  const v3 = groupView(g, {held, hand: 'ph:4', slots: v2.slots});
  assert.equal(v3.why, KEEP_REASON.album); assert.deepEqual(v3.slots, ['ph:4', 'ph:1', 'ph:2', 'ph:3']);
  assert.equal(alikeSummary([v, v2]), '비슷한 묶음 2 · 삭제할 사진 5장'); assert.equal(alikeSummary([]), ''); assert.equal(dropLabel(2), '나머지 2장 삭제');
});
