// NOTE-하위노트: 화면 연결 정적 확인 — 폴더 목록·나무는 하위 노트를 빼고(찾는 중 제외) 읽고, 칸이 서버에 없으면 기능만 빠지고 읽기·저장은 지금 칸으로 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const notes = read('app/basket-notes.js'), data = read('app/basket-data.js'), blocks = read('app/ed-blocks.js'), editor = read('app/ed-editor.js'), css = read('app/basket.css');

test('폴더 나무·목록은 listed()로 읽는다(하위 노트 제외, 찾는 중은 모두)', () => {
  assert.match(notes, /const listed = \(\) => \(query \|\| !noteParentReady\(\) \? notes : listedNotes\(notes\)\)/);
  for (const fn of ['treeRows', 'paneRows', 'recentRows', 'paneHead']) {
    assert.doesNotMatch(notes, new RegExp(`${fn}\\(\\{folders, notes,`), `${fn}는 notes 그대로 읽지 않는다`);
    assert.match(notes, new RegExp(`${fn}\\(\\{folders, notes:(?:listed|placed)\\(\\)`), `${fn}는 listed()(폴더별로 놓는 곳은 거기서 저장한 글에만 있는 노트를 뺀 placed())로 읽는다`);
  }
  // WP1(2026-12-28): 저장한 글에 직접 쓴 글은 '폴더 없음'에 세지도 보이지도 않는다 — 계산 한 곳(savedOnly·isOutside·inPlace·placed).
  // 요청 5426: 폴더별로 놓고 세는 노트를 고르는 곳은 folderNotes 하나(보드의 노트 목록·붙이기 창도 같은 placed()).
  assert.match(notes, /const placed = \(searching = !!query\) => folderNotes\(notes, \{searching, savedOnly, parents:noteParentReady\(\)\}\);/);
  assert.match(notes, /placed:searching => placed\(searching\)/);
  assert.match(notes, /const isOutside = n => folderOf\(n\) === null && !written\.has\(n\.id\);/);
  assert.match(notes, /const outCount = listed\(\)\.filter\(isOutside\)/);
  assert.doesNotMatch(notes, /listed\(\)\.filter\(n => folderOf\(n\) === null\)/);
});
test('읽기 화면: 상위 노트 줄은 칸이 없을 때 숨김, NTB2 하위 노트는 본문 블록(글 아래 \'하위 노트 n\' 칸 없음)', () => {
  assert.match(notes, /data-note-crumb aria-label="상위 노트" hidden/);
  // 본문(doc)이 없는 노트만 글 바로 아래 칸에 같은 블록으로(제목 줄 없음).
  assert.match(notes, /aria-label="노트 본문"><\/div><section class="note-sub-box" data-note-subs aria-label="하위 노트" hidden><\/section>/);
  assert.doesNotMatch(notes, /note-sub-head|하위 노트 \$\{kids\.length\}/);
  assert.match(notes, /const ready = noteParentReady\(\) && !!selected;/);
  assert.match(notes, /paintRelatedNow\(\); paintSubs\(\);/);
  assert.match(notes, /selected = notes\.find\(n => n\.id === id\); if \(!selected\) return;/);
  assert.match(notes, /shape:docSubs \? withBlocks : null, subnote:subTitle/);
  assert.match(css, /\.note-crumb-up/);
  assert.doesNotMatch(css, /\.note-sub-row/);
});
test('/ 메뉴 하위 노트는 칸이 준비됐을 때만(subnote null이면 항목 없음), 만들기는 기존 노트 저장 길(createNoteDoc)로', () => {
  assert.match(notes, /subnote:noteParentReady\(\) && canAddSubnote\(notes, id\) \? \(\) => makeSubnote\(id\) : null/); // NT3: 세 단계째에는 없음
  assert.match(notes, /createNoteDoc\(newSubnote\(parent\), rt\)/);
  assert.match(blocks, /it\[0\] !== 'subnote' \|\| !!insert\.subnote/);
  assert.match(editor, /const makeSubnote = noteLinks\?\.subnote \? async \(\) =>/); // '/' 목록과 [넣기 ▾]가 같은 함수(#4981)
  assert.match(editor, /subnote: addSubnote,/);
  assert.match(editor, /insertBlock\(N\.subnote\.create\(\{id: String\(made\.id\)\.toLowerCase\(\)\}\)\);/); // NTB2: 링크 줄 대신 블록
});
test('서버에 칸이 없으면 지금 칸으로 읽고 보내지 않는다(깨지지 않음), 칸이 있으면 모든 읽기·저장 답에 같이 받는다', () => {
  assert.match(data, /let parentColumn = null;/);
  assert.match(data, /catch \(error\) \{ if \(!missingParentColumn\(error\)\) throw error; parentColumn = false; \}/);
  assert.match(data, /uuid\(parent_note_id\) && parentColumn \?/);
  assert.doesNotMatch(data, /select=\$\{NOTE_FIELDS\}/, '저장·읽기 답은 noteFields()로(상위 노트 칸 포함)');
  // NTK1: 사업 보고 노트 표시 칸(record_kind·record_ref)도 같은 규칙 — 칸이 없으면 그 둘만 빼고 읽는다(상위 노트 칸은 남김).
  assert.match(data, /const noteFields = \(\) => \(parentColumn \? NOTE_FIELDS \+ ',parent_note_id' \+ \(recordColumn \? RECORD_FIELDS : ''\) : NOTE_FIELDS\);/);
  assert.match(data, /catch \(error\) \{ if \(!missingParentColumn\(error\)\) throw error; recordColumn = false; \}/);
  // NRI2: 조직 노트 판정에 쓰는 record_kind는 위 RECORD_FIELDS 묶음으로 받는다.
  assert.match(data, /const RECORD_FIELDS = ',record_kind,record_ref';/);
});

test('하위 노트 뒤로가기: 열 때 겹을 쌓고, 뒤로가기·Esc·위 줄이 같은 겹 구조로 돌려준다(타이머·땜질 없음)', () => {
  assert.match(notes, /let subLayers = \[\];/);
  assert.match(notes, /layer\?\.open\(`basket-notesub-\$\{subLayers\.length \+ 1\}`/);
  assert.match(notes, /if \(downFrom\) pushSubLayer\(downFrom, selected\.id\);\n    showDetail\(\);/);
  assert.match(notes, /releaseSubLayers\(\); const openedLayer = layer; layer = null; pageOwnsScroll\(false\); if \(!fromBack\) openedLayer\?\.close\(\);/);
  assert.match(notes, /else void askUp\(/);
  assert.match(notes, /void goUp\(id\)/);
  const back = notes.slice(notes.indexOf('function pushSubLayer'), notes.indexOf('// 뒤로가기(겹 닫기)는 라우터가'));
  assert.doesNotMatch(back, /setTimeout|requestAnimationFrame|MutationObserver/);
});
test('위 줄은 공용 row-act 버튼 + 왼쪽 정렬 글자 줄만(버튼 모양 선언은 화면 CSS에 쓰지 않음, px 직접값 없음)', () => {
  const rules = css.split('\n').filter(l => /note-crumb-up|note-crumb \{/.test(l)).join('\n');
  assert.match(rules, /button\.row-act\.note-crumb-up \{[^}]*text-align:left[^}]*\}/);
  assert.doesNotMatch(rules, /(?:^|[;{ ])(?:min-)?height:|border(?:-radius)?:|background:/m, '높이·모서리·바탕·테두리는 ui-standard.css 공용 규칙에 맡김');
  assert.doesNotMatch(rules, /\d+px/, 'px 직접값 금지');
  assert.match(notes, /b\.className = 'row-act ' \+ cls/);
});
test('하위 노트를 만들다 서버가 거절하면 영어 원문 대신 일상어 안내', () => {
  assert.match(notes, /catch \(e\) \{ showToast\(subnoteErrorText\(e\)\); return null; \}/);
});

test('NT3: 노트를 휴지통에 보내면 목록에서 하위 노트까지 함께 뺀다(한 개·여러 개 지우기·일기로 보내기)', () => {
  assert.match(notes, /function dropTrashed\(id\) \{\n    const gone = new Set\(subtreeIds\(notes, id\)\);/);
  assert.equal((notes.match(/dropTrashed\(id\);/g) || []).length, 3, '한 개 지우기·여러 개 지우기·일기로 보내기');
  assert.doesNotMatch(notes, /notes = notes\.filter\(n => n\.id !== id\); links = links\.filter\(l => l\.note_id !== id\)/);
});
test('NT3: 하위 노트가 있는 노트를 지울 때 묻는 글에 하위 노트 수(휴지통 공용 글 한 곳)', async () => {
  const {otherDeleteText} = await import('../app/project-trash-model.mjs');
  assert.match(otherDeleteText('note', '', {noteKind: 'note', subnotes: 2}).confirm, /\n하위 노트 2개도 함께 들어가고, 되돌리면 함께 돌아옵니다\./);
  assert.doesNotMatch(otherDeleteText('note', '', {noteKind: 'note'}).confirm, /하위 노트/);
  assert.match(notes, /const subnotes = subtreeIds\(notes, id\)\.length - 1;/);
  assert.match(notes, /deleteNoteOriginal\(id, \{rt, isCurrent:current, trash:true, confirmed, confirmWords\}\)/);
});
