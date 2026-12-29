// 업무 자료 이름 칸을 쓰는 동안 목록 다시 그리기를 미루는 판정(app/library-rename.js createNameHold).
// 파일 이름 그대로 보이는 자료의 공용 칸(.fr-box)이 빠져, 그 칸에 쓰던 이름이 뒤에서 온 다시 그리기에 말없이 사라졌다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NAME_BOXES, NAME_CLOSED, namingIn, createNameHold} from '../app/library-rename.js';

// 가짜 목록 칸: open.own = 자료·노트·폴더 이름 칸, open.shared = 공용 칸(.fr-box) 요소.
const cardWith = open => ({querySelector: sel => sel === NAME_BOXES ? (open.own || open.shared || null) : sel === '.fr-box' ? (open.shared || null) : assert.fail(sel)});
function setup() {
  const open = {own: null, shared: null}, target = new EventTarget(), later = [], drawn = [], watched = [];
  const hold = createNameHold({card: () => cardWith(open), render: () => drawn.push(1), target, later: fn => later.push(fn), watch: (box, tell) => watched.push({box, tell})});
  const flush = () => { while (later.length) later.shift()(); };
  return {open, target, hold, drawn, watched, flush};
}

test('이름 칸 넷을 모두 본다(파일 이름 공용 칸 포함)', () => {
  for (const box of ['.lu-rename-input', '.lu-folder-rename', '.fr-box']) assert.ok(NAME_BOXES.split(',').includes(box), box);
  assert.equal(namingIn(null), false);
  assert.equal(namingIn(cardWith({shared: {}})), true);
  assert.equal(namingIn(cardWith({own: {}})), true);
  assert.equal(namingIn(cardWith({})), false);
});

test('칸이 없으면 미루지 않고, 닫힘 알림이 와도 그리지 않는다', () => {
  const s = setup();
  assert.equal(s.hold(), false);
  s.target.dispatchEvent(new Event(NAME_CLOSED));
  s.flush();
  assert.equal(s.drawn.length, 0);
  assert.equal(s.watched.length, 0);
});

test('자료·노트·폴더 칸: 열린 동안 미루고, 닫힘 알림에 한 번만 그린다', () => {
  const s = setup();
  s.open.own = {};
  assert.equal(s.hold(), true);
  assert.equal(s.hold(), true);
  s.flush();
  assert.equal(s.drawn.length, 0);
  assert.equal(s.watched.length, 0); // 알려 주는 칸은 따로 지켜보지 않는다
  s.open.own = null;
  s.target.dispatchEvent(new Event(NAME_CLOSED));
  s.flush();
  assert.equal(s.drawn.length, 1);
  s.target.dispatchEvent(new Event(NAME_CLOSED));
  s.flush();
  assert.equal(s.drawn.length, 1);
});

test('공용 칸: 열린 동안 미루고, 그 칸이 빠지면 한 번만 그린다(같은 칸은 한 번만 지켜봄)', () => {
  const s = setup(), box = {};
  s.open.shared = box;
  assert.equal(s.hold(), true);
  assert.equal(s.hold(), true);
  assert.equal(s.watched.length, 1);
  assert.equal(s.watched[0].box, box);
  s.flush();
  assert.equal(s.drawn.length, 0);
  s.open.shared = null;
  s.watched[0].tell();
  s.flush();
  assert.equal(s.drawn.length, 1);
  s.watched[0].tell(); // 미뤄 둔 것이 없으면 그리지 않는다
  s.flush();
  assert.equal(s.drawn.length, 1);
  // 다른 칸을 새로 열면 그 칸을 다시 지켜본다
  s.open.shared = {};
  assert.equal(s.hold(), true);
  assert.equal(s.watched.length, 2);
});

test('목록은 이 판정으로만 미룬다', () => {
  const list = readFileSync(new URL('../app/library-upload.js', import.meta.url), 'utf8');
  assert.match(list, /function luRenderLibrary\(\)\{if\(!luBooted\)return;if\(luHoldRender\(\)\)return;/);
  assert.match(list, /createNameHold\(\{card:\(\)=>document\.querySelector\('#libraryListCard'\)/);
  assert.match(readFileSync(new URL('../app/file-rename.js', import.meta.url), 'utf8'), /box\.className = 'fr-box'/);
});
