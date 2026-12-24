// 기본 이름 칸(app/fresh-name.js, 요청 4327번 NPSHEET N5): 표시(data-fresh-name)가 붙은 칸만 처리하고, 첫 입력 뒤 표시가 사라진다.
// 브라우저 없이 가짜 문서(EventTarget)로 본다 — 실제 손가락·자판은 tests/app-e2e/note-props-sheet.spec.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {installFreshNames, markFreshName} from '../app/fresh-name.js';

function fakeDoc() {
  const doc = new EventTarget(); doc.activeElement = null;
  const input = (value, fresh) => {
    const attrs = new Map(fresh ? [['data-fresh-name', '']] : []);
    const el = {value, defaultValue: value, selected: 0, ownerDocument: doc,
      hasAttribute: k => attrs.has(k), setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k),
      select() { this.selected += 1; }, focus() { doc.activeElement = this; }};
    return el;
  };
  // 잡는 단계 듣기(capture)가 먼저 돌고, 멈추면 뒤 듣기는 돌지 않는 것만 흉내 낸다.
  const fire = (type, target, extra = {}) => {
    const event = new Event(type, {cancelable: true});
    Object.defineProperty(event, 'target', {value: target});
    Object.assign(event, extra);
    doc.dispatchEvent(event);
    return event;
  };
  return {doc, input, fire};
}

test('표시가 붙은 칸만: 초점이 오면 글 전체를 고르고, 손가락·마우스를 떼도 고름이 유지된다', () => {
  const {doc, input, fire} = fakeDoc(); const timers = [];
  installFreshNames(doc, fn => timers.push(fn));
  const fresh = input('항목 2', true), plain = input('회의일', false);
  doc.activeElement = fresh; fire('focusin', fresh);
  assert.equal(fresh.selected, 1);
  timers.forEach(fn => fn()); assert.equal(fresh.selected, 2); // 초점 직후 브라우저가 커서를 옮겨도 다시 고름
  for (const type of ['mouseup', 'touchend']) { const e = fire(type, fresh); assert.equal(e.defaultPrevented, true); }
  assert.equal(fresh.selected, 4);
  doc.activeElement = plain; fire('focusin', plain);
  const e = fire('mouseup', plain);
  assert.equal(plain.selected, 0); assert.equal(e.defaultPrevented, false);
});

test('첫 입력 뒤 표시가 사라지고 보통 칸이 된다(다시 눌러도 고르지 않음)', () => {
  const {doc, input, fire} = fakeDoc();
  installFreshNames(doc, () => {});
  const el = input('항목 2', true);
  doc.activeElement = el; fire('focusin', el);
  el.value = '가'; fire('input', el);
  assert.equal(el.hasAttribute('data-fresh-name'), false);
  const before = el.selected, e = fire('mouseup', el);
  assert.equal(el.selected, before); assert.equal(e.defaultPrevented, false);
});

test('비우고 떠나면 기본 이름으로 돌아가고 그 change는 화면 쪽으로 가지 않는다(저장 없음). 글이 있으면 그대로 간다', () => {
  const {doc, input, fire} = fakeDoc(); let heard = 0;
  installFreshNames(doc, () => {});
  doc.addEventListener('change', () => { heard += 1; });
  const el = input('항목 2', true);
  doc.activeElement = el; fire('focusin', el);
  el.value = ''; fire('input', el); fire('change', el);
  assert.equal(el.value, '항목 2'); assert.equal(heard, 0);
  assert.equal(el.hasAttribute('data-fresh-name'), true); // 다시 기본 이름 칸
  el.value = '가상장소'; fire('input', el); fire('change', el);
  assert.equal(el.value, '가상장소'); assert.equal(heard, 1);
  const plain = input('', false); fire('change', plain); // 표시가 없던 빈 칸은 건드리지 않는다
  assert.equal(plain.value, ''); assert.equal(heard, 2);
});

test('markFreshName은 표시를 붙이고 같은 문서에 한 번만 듣는다', () => {
  const {doc, input, fire} = fakeDoc();
  const el = markFreshName(input('글', false)); markFreshName(el);
  assert.equal(el.hasAttribute('data-fresh-name'), true);
  doc.activeElement = el; fire('focusin', el);
  assert.equal(el.selected, 1);
});
