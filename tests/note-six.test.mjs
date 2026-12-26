import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// MENU125b(2026-12-17 03:27 사용자 결정, 안 A): [노트] 안 6칸 — 연결(소스) 확인. 칸 목록·눌린 칸·갈 곳은 read-bar-model.test.mjs, 줄 표는 menu-model.test.mjs.
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('노트 화면 머리 전환은 [폴더|목록|태그]와 [밑줄|메모] 둘뿐 — 보드·달력은 칸이다', () => {
  const js = read('app/basket-notes.js');
  assert.match(js, /data-nv-group="note"><button[^>]*data-note-view="folder"[^>]*>폴더<\/button><button[^>]*data-note-view="list"[^>]*>목록<\/button><button[^>]*data-note-view="tag"[^>]*>태그<\/button>/);
  assert.match(js, /data-nv-group="marks" hidden><button[^>]*data-note-view="highlight"[^>]*>밑줄<\/button><button[^>]*data-note-view="comment"[^>]*>메모<\/button>/);
  assert.doesNotMatch(js, /data-note-view="board" aria-pressed|data-note-view="calendar" aria-pressed/, '보드·달력 단추는 머리 전환에 없다');
  assert.match(js, /window\.addEventListener\('kptu:note-view'/, '아래 막대·왼쪽 메뉴가 부탁하는 길');
  assert.match(js, /setPlace\?\.\('basket', \{nv:view\}\)/, '보기는 주소 nv에 적어 새로고침 제자리');
});

test('옛 주소 ?view=reading&tab=marks·memos는 노트 안 밑줄·메모 칸으로 연다(주소만 고쳐 쓴다)', () => {
  const js = read('app/app-router.js');
  assert.match(js, /\{marks:'highlight',memos:'comment'\}\[params\.get\('tab'\)\]/);
  assert.match(js, /params\.set\(VIEW_PARAM,'basket'\);params\.set\('pane','note'\);params\.set\('nv',nv\)/);
  assert.match(js, /history\.replaceState/, '기록 칸을 늘리지 않는다');
  assert.match(js, /basket:\['note','doc','folder','nv'\]/, 'nv는 노트 화면의 자리 값');
});

test('저장한 글 화면에는 옛 [밑줄]·[메모] 보기가 없다(모아 보기는 노트 화면 한 곳)', () => {
  const js = read('app/reading.js');
  assert.doesNotMatch(js, /marksEl|memosEl|myMemos|openMemoLine|KPTUReadingTabAsk|kptu:reading-tab/);
  const model = read('app/reading-model.mjs');
  assert.match(model, /FILTERS = Object\.freeze\(\['all', 'unread'\]\)/);
});

test('아래 막대는 폰 노트 화면에도 서고, 머리 전환(.nv-switch)은 아래에 붙지 않는다', () => {
  const css = read('app/ui-standard.css');
  assert.match(css, /#outsideView,#recsView,#arsenalView,#readingView,#reviewView,#basketView\):not\(\.hidden\) \.rd-bar/);
  assert.doesNotMatch(css, /:is\([^)]*\.nv-switch,\.orgbiz-tabs,\.rd-bar,\.menu-sub-tabs-dock\):not\(\[hidden\]\)\{/, '.nv-switch는 아래 고정 줄 목록에 없다');
  const bar = read('app/read-bar.js');
  assert.match(bar, /basket: 'basketView'/);
});
