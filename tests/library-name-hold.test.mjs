// 업무 자료 이름 칸을 쓰는 동안 목록 다시 그리기를 미루는 판정(app/library-rename.js createNameHold).
// 파일 이름 그대로 보이는 자료의 공용 칸(.fr-box)이 빠져, 그 칸에 쓰던 이름이 뒤에서 온 다시 그리기에 말없이 사라졌다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NAME_CLOSED, createNameHold} from '../app/library-rename.js';

const BOXES = '.own-a,.own-b', SHARED = '.shared';

// 가짜 목록 칸: open.own = 자료·노트·폴더 이름 칸, open.shared = 공용 칸(.fr-box) 요소. open.focus = 지금 초점이 있는 요소.
const cardWith = open => ({querySelector: sel => sel === BOXES ? (open.own || null) : sel === SHARED ? (open.shared || null) : assert.fail(sel)});
function setup() {
  const open = {own: null, shared: null, focus: null}, target = new EventTarget(), later = [], drawn = [];
  const hold = createNameHold({card: () => cardWith(open), boxes: BOXES, shared: SHARED, render: () => drawn.push(1), target, later: fn => later.push(fn), active: () => open.focus});
  const flush = () => { while (later.length) later.shift()(); };
  const close = () => { target.dispatchEvent(new Event(NAME_CLOSED)); flush(); };
  return {open, hold, drawn, flush, close};
}

test('칸이 없으면 미루지 않고, 닫힘 알림이 와도 그리지 않는다', () => {
  const s = setup();
  assert.equal(s.hold(), false);
  s.close();
  assert.equal(s.drawn.length, 0);
});

test('자료·노트·폴더 칸: 열린 동안 미루고, 닫힘 알림에 한 번만 그린다', () => {
  const s = setup();
  s.open.own = {};
  assert.equal(s.hold(), true);
  assert.equal(s.hold(), true);
  s.flush();
  assert.equal(s.drawn.length, 0);
  s.open.own = null;
  s.close();
  assert.equal(s.drawn.length, 1);
  s.close();
  assert.equal(s.drawn.length, 1);
});

test('공용 칸: 초점이 칸 안인 동안 미루고, 닫히면 한 번만 그린다', () => {
  const s = setup(), input = {};
  s.open.shared = {contains: el => el === input}; s.open.focus = input;
  assert.equal(s.hold(), true);
  assert.equal(s.hold(), true);
  s.flush();
  assert.equal(s.drawn.length, 0);
  s.open.shared = null; s.open.focus = null;
  s.close();
  assert.equal(s.drawn.length, 1);
  s.close(); // 미뤄 둔 것이 없으면 그리지 않는다
  assert.equal(s.drawn.length, 1);
});

test('공용 칸이 열려 있어도 초점이 밖이면(찾기·삭제·선택·접기) 미루지 않고, 그렸으면 닫힐 때 또 그리지 않는다', () => {
  const s = setup(), input = {};
  s.open.shared = {contains: el => el === input}; s.open.focus = input;
  assert.equal(s.hold(), true);
  s.open.focus = {};
  assert.equal(s.hold(), false);
  s.open.shared = null;
  s.close();
  assert.equal(s.drawn.length, 0);
});

test('목록은 이 판정으로만 미룬다', () => {
  const list = readFileSync(new URL('../app/library-upload.js', import.meta.url), 'utf8');
  assert.match(list, /function luRenderLibrary\(\)\{if\(!luBooted\)return;if\(luHoldRender\(\)\)return;/);
  // 이름 칸 넷을 모두 본다: 자료 제목·노트(.lu-rename-input)·폴더(.lu-folder-rename)·파일 이름 공용 칸(.fr-box).
  assert.match(list, /createNameHold\(\{card:\(\)=>document\.querySelector\('#libraryListCard'\),render:\(\)=>luRenderLibrary\(\),boxes:'\.lu-rename-input,\.lu-folder-rename',shared:'\.fr-box'\}\)/);
  assert.match(readFileSync(new URL('../app/file-rename.js', import.meta.url), 'utf8'), /box\.className = 'fr-box'/);
  // 넷 다 닫힐 때 같은 알림을 보낸다 — 빠지면 미뤄 둔 그리기가 영영 안 된다.
  for (const f of ['file-rename.js', 'library-notes.js', 'library-folders.js', 'library-upload.js']) assert.match(readFileSync(new URL('../app/' + f, import.meta.url), 'utf8'), /dispatchEvent\(new Event\('kptu:library-name-closed'\)\)/, f);
});
