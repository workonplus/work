// 요청 4861번: 읽던 글 위의 수정 화면 뒤로가기 — 업데이트(basket.js)·저장한 글(reading.js)은 노트 수정 화면과 같은 공용 길(KPTURouter.layer)을
// 공용 부품(edit-back.js) 하나로 쓴다. 겹을 쌓고 돌려주는 자리가 한 곳이고, 땜질(setTimeout)·기기 저장이 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const part = read('app/edit-back.js'), basket = read('app/basket.js'), reading = read('app/reading.js');

test('공용 부품은 라우터의 겹 하나로 쌓고 돌려주며, 새로고침 뒤 남은 칸은 이어받아 닫는다', () => {
  assert.match(part, /router\(\)\.layer\.open\(name, \{close, reopen\}\)/);
  assert.match(part, /adoptOnly: true/);
  assert.doesNotMatch(part, /setTimeout|(?:loc|sess)(?:al|ion)Stor(?:age)/);
});
test('업데이트 수정 화면: 수정 여부(paintMode)가 겹을 쌓고 돌려주며, ‹·Esc는 수정만 닫는다', () => {
  assert.match(basket, /import \{createEditBack\} from '\.\/edit-back\.js'/);
  assert.match(basket, /name: 'basket-noteedit'/);
  assert.match(basket, /if \(editing && !layerHold\) editBack\.on\(\);/);
  assert.match(basket, /if \(!editing\) void editBack\.off\(\);/);
  assert.match(basket, /void \(editing && !isSplit\(\) \? finishEdit\(\{anchor:b\}\) : askCloseDetail\(b\)\)/);
  assert.match(basket, /else if \(editing\) void finishEdit\(\{anchor:e\.target instanceof Element/);
  assert.match(basket, /editBack\.off\(\{scroll:false\}\);/); // 글을 닫을 때
  assert.match(basket, /editBack\.adopt\(\)/);
});
test('저장한 글 수정 칸: 열기·저장·취소·글 닫기가 겹을 쌓고 돌려준다', () => {
  assert.match(reading, /import \{createEditBack\} from '\.\/edit-back\.js'/);
  assert.match(reading, /name: 'reading-edit'/);
  assert.match(reading, /state\.editing = id; editBack\.on\(\);/);
  assert.equal((reading.match(/editBack\.off\(/g) || []).length >= 5, true);
  assert.match(reading, /editBack\.adopt\(\)/);
});
