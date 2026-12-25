// NOTE-노트편집기PC ②: 서식 창의 단추 표·색 목록·방향키 이동(브라우저 없이). 화면은 tests/app-e2e/ed-format-pop.spec.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FORMAT_BUTTONS, QUOTE_BUTTON, FORMAT_SHORTCUTS, HIGHLIGHT_PICK, COLOR_PICK, highlightChoices, colorChoices, nextIndex, tipText} from '../app/ed-format-model.mjs';
import {HIGHLIGHTS} from '../app/ed-schema.mjs';

test('서식 창 단추: 글자 서식 4개 | 형광펜·글자색 | 링크·서식 삭제 (코드는 아직 없음)', () => {
  assert.deepEqual(FORMAT_BUTTONS.map(b => b[0]), ['strong', 'em', 'underline', 'strike', 'highlight', 'color', 'link', 'clear']);
  assert.equal(QUOTE_BUTTON[0], 'quote'); // 손가락 기기에서만 맨 끝에 더한다(PC 단추 표에는 없다)
  assert.deepEqual([...new Set(FORMAT_BUTTONS.map(b => b[4]))], ['mark', 'paint', 'more']);
  assert.equal(FORMAT_BUTTONS.find(b => b[0] === 'strike')[3], 'Ctrl+Shift+S');
  assert.equal(FORMAT_BUTTONS.find(b => b[0] === 'highlight')[3], 'Ctrl+Shift+H');
  assert.deepEqual(FORMAT_SHORTCUTS, {strike: 'Mod-Shift-s', highlight: 'Mod-Shift-h', enter: 'Mod-/'});
});

test('색 목록은 한 곳: 형광펜 4색(노랑·초록·파랑·분홍)은 옛 글의 형광펜 키 안에서만 고르고, 글자색은 6색 전부', () => {
  assert.deepEqual(HIGHLIGHT_PICK, ['yellow', 'green', 'blue', 'pink']);
  assert.deepEqual(highlightChoices().map(c => c[0]), HIGHLIGHT_PICK);
  for (const k of HIGHLIGHT_PICK) assert.ok(HIGHLIGHTS.some(([v]) => v === k), k);
  assert.equal(colorChoices().length, 6);
  assert.deepEqual(COLOR_PICK, colorChoices().map(c => c[0]));
});

test('방향키 이동은 처음·끝에서 돌고, Home·End는 양 끝', () => {
  assert.equal(nextIndex(0, 8, 'ArrowRight'), 1);
  assert.equal(nextIndex(7, 8, 'ArrowRight'), 0);
  assert.equal(nextIndex(0, 8, 'ArrowLeft'), 7);
  assert.equal(nextIndex(3, 8, 'Home'), 0);
  assert.equal(nextIndex(3, 8, 'End'), 7);
  assert.equal(nextIndex(3, 8, 'a'), 3);
  assert.equal(nextIndex(0, 0, 'ArrowRight'), 0);
  assert.equal(tipText('굵게', 'Ctrl+B'), '굵게 (Ctrl+B)');
  assert.equal(tipText('글자색', null), '글자색');
});
