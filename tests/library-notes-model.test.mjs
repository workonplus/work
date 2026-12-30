import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workMirror, workNoteRows, noteLibraryFolder, noteRowDate, noteMenuItems, folderNoteAsk} from '../app/library-notes-model.mjs';
import {nodeDocumentIds} from '../app/library-select.js';
import {findTwins} from '../app/library-twins.mjs';
// WORKNOTE PR-3(요청 #4393): 업무 자료 목록의 업무 메모 노트 — 순수 부분. 이름은 모두 지어낸 것이다.
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ROWS = [{id: U(1), record_role: 'work_root', record_ref: null}, {id: U(2), record_role: 'work', record_ref: U(11)}, {id: U(3), record_role: 'work', record_ref: U(12)}];
const note = (id, folder, extra = {}) => ({id, title: '가상 ' + id, updated_at: '2026-12-05T01:00:00Z', metadata: {folder_id: folder}, ...extra});

test('거울 표시: work_root + work가 있어야 켜짐, 노트 폴더 → 업무 자료 폴더 자리', () => {
  assert.equal(workMirror([]).on, false);
  assert.equal(workMirror([ROWS[0]]).on, false, 'work 폴더가 없으면 노트를 그리지 않는다');
  assert.equal(workMirror(ROWS.slice(1)).on, false, 'work_root가 없으면 그리지 않는다');
  const m = workMirror(ROWS);
  assert.equal(m.on, true);
  assert.equal(m.rootId, U(1));
  assert.equal(noteLibraryFolder(note('a', U(1)), m), null, '맨 위 바로 아래 = 폴더 밖');
  assert.equal(noteLibraryFolder(note('a', U(2)), m), U(11));
  assert.equal(noteLibraryFolder(note('a', U(99)), m), undefined, '업무 메모 밖 노트는 보이지 않음');
  assert.equal(m.mirrorOf.get(U(12)), U(3));
});

test('줄: 하위 노트·기록 노트·잠김·지운 노트·휴지통 폴더 안 노트는 빼고, 폴더 자리는 items로', () => {
  const m = workMirror(ROWS), folders = [{id: U(11)}];
  const notes = [note('n1', U(2)), note('n2', U(1)), note('n3', U(3)), note('n4', U(2), {parent_note_id: 'n1'}), note('n5', U(2), {record_kind: 'org'}), note('n6', U(2)), note('n7', U(2))];
  const {docs, items} = workNoteRows(notes, m, folders, {hidden: n => n.id === 'n6', gone: new Set(['n7'])});
  assert.deepEqual(docs.map(d => d.id), ['n1', 'n2']);
  assert.ok(docs.every(d => d.note === true));
  assert.deepEqual(items, [{document_id: 'n1', folder_id: U(11)}]);
  assert.deepEqual(workNoteRows(notes, m, folders, {match: n => n.title.endsWith('n2')}).docs.map(d => d.id), ['n2']);
  assert.deepEqual(workNoteRows(notes, workMirror([]), folders).docs, []);
});

test('노트 줄은 고르기·같은 글 묶기에 들어가지 않는다', () => {
  const node = {files: [{id: 'd1', title: '같은 글', file_name: 'a.pdf', document_date: ''}, {id: 'n1', note: true, title: '같은 글'}, {id: 'd2', title: '같은 글', file_name: 'a.html', document_date: ''}], children: []};
  assert.deepEqual(nodeDocumentIds(node), ['d1', 'd2']);
  assert.deepEqual([...findTwins(node.files).values()].flat().map(d => d.id).sort(), ['d1', 'd2']);
});

test('날짜·메뉴 항목·폴더 지우기 질문', () => {
  assert.equal(noteRowDate('2026-12-04T16:00:00Z'), '12.05', '서울 시간');
  assert.equal(noteRowDate(''), '');
  assert.deepEqual(noteMenuItems(), ['open', 'rename', 'move', 'view', 'delete']);
  assert.deepEqual(noteMenuItems({goFolder: true})[0], 'goto');
  // 이슈 5467: 읽는 노트 위의 메뉴 = [열기] 자리에 [수정], 나머지는 줄 메뉴와 같은 차례.
  assert.deepEqual(noteMenuItems({read: true}), ['edit', ...noteMenuItems().slice(1)]);
  assert.deepEqual(noteMenuItems({read: true, goFolder: true}), ['edit', 'goto', ...noteMenuItems().slice(1)]);
  assert.ok(noteMenuItems({goFolder: true}).length <= 8, 'MN1 8줄 안쪽');
  assert.deepEqual(folderNoteAsk({ok: true, on: true, notes: 3}), {ask: true, notes: 3});
  assert.deepEqual(folderNoteAsk({ok: true, on: true, notes: 0}), {ask: false});
  assert.deepEqual(folderNoteAsk({ok: true, on: false, notes: 2}), {ask: false}, '거울을 켜지 않은 작업공간은 묻지 않음');
  assert.deepEqual(folderNoteAsk(null), {ask: false});
});
