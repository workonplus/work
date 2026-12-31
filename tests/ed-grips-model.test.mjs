// EDGRIP2(요청 4326): 줄 손잡이 양쪽 설정의 뜻(ed-grips-model.mjs)과 저장 칸 검사(view-prefs.js)·프로필 장·주소 목록이 한 짝인지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GRIP_SIDES, offSides, sidesOn, toggledSide, savedOffSides, gripsOffOk} from '../app/ed-grips-model.mjs';

test('기본은 양쪽 켜짐, 모양이 틀린 값도 양쪽 켜짐', () => {
  assert.deepEqual(sidesOn(undefined), {left: true, right: true});
  assert.deepEqual(sidesOn(null), {left: true, right: true});
  assert.deepEqual(sidesOn('left'), {left: true, right: true});
  assert.deepEqual(sidesOn([]), {left: true, right: true});
});
test('끈 쪽만 꺼지고 모르는 이름·겹침은 버린다', () => {
  assert.deepEqual(sidesOn(['right']), {left: true, right: false});
  assert.deepEqual(sidesOn(['left']), {left: false, right: true});
  assert.deepEqual(sidesOn(['left', 'right']), {left: false, right: false});
  assert.deepEqual(offSides(['right', 'right', 'top', 7]), ['right']);
});
test('한 쪽 켜고 끄기: 모르는 쪽은 그대로, 둘 다 켜면 저장 값은 null', () => {
  assert.deepEqual(toggledSide([], 'left', false), ['left']);
  assert.deepEqual(toggledSide(['left'], 'right', false), ['left', 'right']);
  assert.deepEqual(toggledSide(['left', 'right'], 'left', true), ['right']);
  assert.deepEqual(toggledSide(['left'], 'top', false), ['left']);
  assert.equal(savedOffSides(toggledSide(['left'], 'left', true)), null);
  assert.deepEqual(savedOffSides(['right']), ['right']);
});
test('저장 칸 검사(DB 검사와 같은 모양): 1~2개, 아는 이름, 겹침 없음', () => {
  assert.equal(gripsOffOk(['left']), true);
  assert.equal(gripsOffOk(['right', 'left']), true);
  for (const bad of [[], ['left', 'left'], ['top'], 'left', null, {}, ['left', 'right', 'left'], [1]]) assert.equal(gripsOffOk(bad), false, JSON.stringify(bad));
  assert.deepEqual([...GRIP_SIDES], ['left', 'right']);
});
test('view-prefs.js가 ed_grips_off를 아는 칸으로 두고 같은 검사를 쓴다', () => {
  const src = readFileSync(new URL('../app/view-prefs.js', import.meta.url), 'utf8');
  assert.match(src, /'ed_grips_off'[,\]]/); // 칸 목록(KEYS)에 있다 — 뒤에 칸이 더 붙어도 그대로
  assert.match(src, /case 'ed_grips_off': return gripsOffOk\(value\);/);
});
test('설정 장 \'edit\'이 장 목록·주소 목록·머리글·본문에 모두 있다', () => {
  const ps = readFileSync(new URL('../app/settings-view.js', import.meta.url), 'utf8');
  const router = readFileSync(new URL('../app/app-router.js', import.meta.url), 'utf8');
  assert.match(ps, /\{page:'home'\},\s*\{page:'edit'\}/);
  assert.match(ps, /\['edit','글쓰기 손잡이',/);
  assert.match(ps, /psEdGripsPanel/);
  assert.match(ps, /mountEdGripsSettings/);
  assert.match(router, /settings:\{param:'pane',values:\['home','edit','push'/);
});
test('손잡이 모양·여백 기준값은 theme-tokens.css 한 곳, 글 칸 여백은 ed-doc.css 한 곳', () => {
  const tokens = readFileSync(new URL('../app/theme-tokens.css', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/ed-doc.css', import.meta.url), 'utf8');
  assert.match(tokens, /--ds-line-grip-w:36px; --ds-line-grip-h:44px; --ds-line-grip-edge:4px/);
  assert.match(css, /\.ed-grip-l \.ed-input\{padding-left:calc\(var\(--ds-line-grip-edge\) \+ var\(--ds-line-grip-w\)\)\}/);
  assert.match(css, /\.ed-grip-r \.ed-input\{padding-right:calc\(var\(--ds-line-grip-edge\) \+ var\(--ds-line-grip-w\)\)\}/);
});
