// NOTE-블록메뉴종류별: 블록 종류 → 메뉴 항목 표(app/ed-block-menu-model.mjs). 브라우저 없이 본다(화면은 tests/app-e2e/note-block-menu-kind.spec.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {menuKindOf, menuKeysFor, MENU_BY_KIND} from '../app/ed-block-menu-model.mjs';

const turns = keys => keys.filter(k => k.startsWith('turn:'));

test('노드 이름 → 메뉴 종류: 글 블록·접기·코드·사진·묶음·표·구분선·첨부·모르는 것', () => {
  const k = n => menuKindOf(n);
  assert.deepEqual(['paragraph', 'heading', 'bullet_list', 'ordered_list', 'blockquote'].map(k), Array(5).fill('text'));
  assert.equal(k('toggle'), 'toggle'); assert.equal(k('code_block'), 'code'); assert.equal(k('image'), 'photo');
  assert.equal(k('table'), 'table'); assert.equal(k('horizontal_rule'), 'rule'); assert.equal(k('file'), 'file');
  assert.equal(k('something_new'), 'other');
});

test('사진 묶음: 사진 한 장을 골랐으면 사진 메뉴, 아니면 묶음 전체(복제·삭제)', () => {
  assert.equal(menuKindOf('photo_row', {photoChosen: true}), 'photo');
  assert.equal(menuKindOf('photo_row'), 'photoRow');
  assert.deepEqual(menuKeysFor('photoRow'), ['x:lead', 'x:wide', 'copy', 'del']);   // x:lead = 대표 1장 + 작은 사진(요청 3713), x:wide = 글 폭 넘게 보기(글 폭 쓰는 화면에서만 편집기가 준다)
});

test('사진 메뉴에는 바꾸기가 없고 자르기·정렬·크기·따로 놓기가 있다', () => {
  const keys = menuKeysFor('photo');
  assert.deepEqual(turns(keys), []);
  for (const key of ['x:crop', 'x:align-left', 'x:align-center', 'x:align-right', 'x:size-reset', 'x:apart', 'x:join', 'x:lead-pick', 'x:lead', 'x:wide', 'copy', 'del']) assert.ok(keys.includes(key), key);
});

test('글 블록 메뉴에는 바꾸기(본문·제목 1~3·글머리·번호·할 일·인용·접기·코드)와 복제·삭제', () => {
  assert.deepEqual(menuKeysFor('text'), ['copy', 'del', ...['p', 'h1', 'h2', 'h3', 'bullet', 'ordered', 'check', 'quote', 'toggle', 'code'].map(k => 'turn:' + k)]);
});

test('표 메뉴: 줄·칸 넣기/빼기·머리줄·들여쓰기·복제·삭제, 바꾸기 없음', () => {
  const keys = menuKeysFor('table');
  assert.deepEqual(turns(keys), []);
  assert.deepEqual(keys, ['x:rowBefore', 'x:rowAfter', 'x:colBefore', 'x:colAfter', 'x:rowDel', 'x:colDel', 'x:head', 'x:indent', 'x:outdent', 'x:wide', 'copy', 'del']);
});

test('접기·코드는 본문으로만, 구분선·첨부·모르는 종류는 복제·삭제만 · 표에 없는 종류 이름은 기본', () => {
  // TGH1(요청 #3973): 접기 블록은 ▸ 줄 크기 바꾸기(본문·제목 1~3, 접기는 그대로)도 있다.
  assert.deepEqual(menuKeysFor('toggle'), ['copy', 'del', 'head:p', 'head:h1', 'head:h2', 'head:h3', 'turn:p']);
  assert.deepEqual(menuKeysFor('code'), ['copy', 'del', 'turn:p']);
  for (const kind of ['rule', 'file', 'other', 'never-heard']) assert.deepEqual(menuKeysFor(kind), ['copy', 'del']);
});

test('모든 종류에 복제·삭제가 있고, 돌려준 목록을 고쳐도 표는 그대로', () => {
  // NTB2: 하위 노트 블록은 복제가 없다(같은 노트 블록 둘은 첫 것만 보인다) — 삭제만.
  for (const [kind, keys] of Object.entries(MENU_BY_KIND)) { if (kind === 'subnote') { assert.deepEqual(keys, ['del']); continue; } if (kind === 'embed') continue; /* 넣은 기록: 복제 없음(아래 시험) */ assert.ok(keys.includes('copy') && keys.includes('del'), kind); }
  assert.equal(menuKindOf('subnote'), 'subnote');
  menuKeysFor('text').pop();
  assert.equal(MENU_BY_KIND.text.length, 12);
});

// 기록 넣기 07(요청 #4980): 넣은 기록 칸의 메뉴 — 원본 열기 / 한 줄 · 앞 몇 줄 · 전체 글 / 빼기, 이 차례. 복제는 없고 삭제 말은 '빼기'.
test('넣은 기록 칸: 종류 embed의 항목과 차례, 삭제 말은 빼기', async () => {
  const {DEL_LABELS} = await import('../app/ed-block-menu-model.mjs');
  assert.equal(menuKindOf('record_embed'), 'embed');
  assert.deepEqual(menuKeysFor('embed'), ['x:embed-open', 'x:embed-line', 'x:embed-mid', 'x:embed-full', 'del']);
  assert.equal(DEL_LABELS.embed, '빼기');
  assert.ok(menuKeysFor('embed').length <= 8);
});
