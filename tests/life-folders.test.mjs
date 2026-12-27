// LIFE-L2(요청 #4634): 생활이 관리하는 폴더 판정(app/life-folders.mjs) — 화면 없는 시험. 자료는 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {lifeFolderMap, withoutLife, splitLife, lifeOf, lifeViewOf} from '../app/life-folders.mjs';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const F = (n, parent, name, view = null) => ({id: U(n), parent_id: parent && U(parent), name, sort_order: n, table_view: view});
const folders = [F(1, null, '옷장', {life: 'wardrobe'}), F(2, 1, '상의'), F(3, 2, '셔츠'), F(4, null, '서랍'), F(5, 4, '옷장')];
const N = (id, metadata) => ({id, metadata});

test('표시가 붙은 폴더와 그 아래 모두, 화면이 아직 없는 값·모르는 값은 노트에 그대로', () => {
  assert.deepEqual([...lifeFolderMap(folders)], [[U(1), 'wardrobe'], [U(2), 'wardrobe'], [U(3), 'wardrobe']]);
  assert.deepEqual(withoutLife(folders).map(f => f.id), [U(4), U(5)]);
  for (const life of ['constructor', 'plant', null, true]) assert.equal(lifeOf({table_view: {life}}), null);
  assert.equal(lifeOf({table_view: {life: 'plants'}}), 'plants'); // LIFE-L3: 식물 화면이 생겨 이제 아는 값
  const plain = [F(4, null, '서랍')]; assert.equal(withoutLife(plain), plain);
});

test('노트 가르기: 폴더 id, 이름만 적힌 옛 노트(맨 위 폴더 이름), 폴더 없는 노트', () => {
  const s = splitLife([N('a', {folder_id: U(3)}), N('b', {folder_id: U(5)}), N('c', {folder: '옷장'}), N('d', {}), N('e', null)], folders);
  assert.deepEqual(s.notes.map(n => n.id), ['b', 'd', 'e']);
  assert.deepEqual(s.life.map(x => [x.note.id, x.kind]), [['a', 'wardrobe'], ['c', 'wardrobe']]);
});

test('습관의 그날 내용(metadata.habit)은 폴더와 상관없이 생활 것 — 노트 목록에서 빠지고 습관 화면이 연다', () => {
  const rows = [{id: 'a', metadata: {habit: {track: 't', day: '2026-10-05'}}}, {id: 'b', metadata: {habit: 'x'}}, {id: 'c', metadata: null}];
  const got = splitLife(rows, []);
  assert.deepEqual(got.notes.map(n => n.id), ['b', 'c']);
  assert.deepEqual(got.life.map(x => [x.note.id, lifeViewOf(x.kind)]), [['a', 'habits']]);
  assert.equal(lifeViewOf('plants'), 'plants'); assert.equal(lifeViewOf('none'), null);
});
