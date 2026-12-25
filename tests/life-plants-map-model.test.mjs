// 식물 › 장소 그림 계산(요청 4187, app/life-plants-map-model.mjs): 보드 이음·점 자리·바탕 칸이 서버 검사 범위 안.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../app/life-plants-map-model.mjs';
import {BOARD_ID_RE, withBoardPlace, newBoardId} from '../app/note-boards-model.mjs';

test('장소 항목 → 보드 id: 늘 같은 값, 항목마다 다르고, 서버가 받는 모양이며 사람이 만든 보드와 겹치지 않는다', () => {
  const ids = ['o_place001', 'o_place002', 'o_00000000', 'o_zzzzzzzz', 'o_AbCdEfGh', 'o_aBcDeFgH'].map(M.placeBoardId);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) { assert.match(id, BOARD_ID_RE); assert.equal(id.length, 11); }
  assert.equal(M.placeBoardId('o_place001'), ids[0]);
  assert.notEqual(newBoardId([]).length, 11);
  for (const bad of ['', null, 'o_short', 'p_place001', 'o_place0010', 'o_plac-001']) assert.equal(M.placeBoardId(bad), null);
});
test('새 보드 이름 = 장소 이름, 같은 이름이 있으면 뒤에 그림(20자 안)', () => {
  assert.equal(M.placeBoardName('가상 거실', []), '가상 거실');
  assert.equal(M.placeBoardName('가상 거실', [{name: '가상 거실'}]), '가상 거실 그림');
  const long = '가'.repeat(20); assert.ok([...M.placeBoardName(long, [{name: long}])].length <= 20);
});
test('점 자리: 판 안으로 맞추고 노트 보드 자리 칸과 같은 모양으로 저장·읽기', () => {
  assert.deepEqual(M.pinAt(-50, 9000), {x: 0, y: 700, r: 0, z: 0});
  const board = M.placeBoardId('o_place001'), meta = withBoardPlace({folder_id: 'f', plant: {rev: 3}, boards: {b12345678: {x: 1, y: 2, r: 0, z: 0}}}, board, M.pinAt(123.4, 55.6));
  assert.deepEqual(M.pinOf({metadata: meta}, board), {x: 123, y: 56, r: 0, z: 0});
  assert.deepEqual(meta.plant, {rev: 3}); assert.deepEqual(meta.boards.b12345678, {x: 1, y: 2, r: 0, z: 0});
});
test('누르기로 놓을 때 빈자리: 서로 떨어져 있고, 다 차도 판 안', () => {
  const pins = []; for (let i = 0; i < 20; i++) pins.push(M.freeSpot(pins));
  for (const [i, p] of pins.entries()) for (const q of pins.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 80);
  for (let i = 0; i < 100; i++) pins.push(M.freeSpot(pins));
  assert.ok(pins.every(p => p.x >= 0 && p.x <= 1000 && p.y >= 0 && p.y <= 700));
});
test('바탕 칸: 옮기기·크기가 판과 서버 범위(폭 60~600, 높이 30~1200)를 벗어나지 않는다', () => {
  const s = {...M.newShape('b1smdzscwdd', 'rect'), id: 'a'};
  assert.deepEqual([s.kind, s.shape, s.body], ['shape', 'rect', '']);
  assert.deepEqual(M.moveShape(s, -9999, 9999), {x: 0, y: 700 - s.h});
  assert.deepEqual(M.sizeShape({...s, x: 0, y: 0}, 9999, 9999), {w: 600, h: 700});
  assert.deepEqual(M.sizeShape(s, -9999, -9999), {w: 60, h: 30});
  assert.deepEqual(M.sizeShape({...s, x: 900}, 500, 0).w, 100);
  assert.ok(M.newShape('b', 'rect', [{id: 'x', z: 7}]).z > 7, '새 칸은 맨 앞');
});
test('노트 보드에서 판 밖에 그린 칸도 보이게 범위를 넓히고, 사진 칸은 빼고, 겹침 순서는 z', () => {
  assert.deepEqual(M.mapBox([]), {x: 0, y: 0, w: 1000, h: 700});
  assert.deepEqual(M.mapBox([{x: -100, y: 0, w: 50, h: 50}, {x: 1100, y: 800, w: 100, h: 100}]), {x: -100, y: 0, w: 1300, h: 900});
  assert.deepEqual(M.mapShapes([{id: 'a', kind: 'shape', z: 3}, {id: 'p', kind: 'photo'}, {id: 'b', kind: 'topic', z: 1}]).map(s => [s.id, s.w, s.h]), [['b', 160, 40], ['a', 120, 80]]);
});
test('칸 이름은 한 줄 20자, 글자 칸은 비우지 않는다. 점 글자 = 종류 첫 글자', () => {
  assert.equal(M.shapeText('  창가\n 화단  ', 'shape'), '창가 화단');
  assert.equal([...M.shapeText('가'.repeat(50), 'shape')].length, 20);
  assert.equal(M.shapeText('  ', 'shape'), ''); assert.equal(M.shapeText('  ', 'label'), null);
  assert.equal(M.pinLetter('몬스테라', '거실 1번'), '몬'); assert.equal(M.pinLetter('', '율마'), '율'); assert.equal(M.pinLetter('', ''), '·');
});
