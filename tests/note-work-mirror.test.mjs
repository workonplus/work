// WORKNOTE PR-2(요청 4393): 노트 화면이 업무 자료 거울 폴더(서버 표시 work_root·work)를 다루는 규칙 — 순수 부분과 소스 계약.
// 글·이름은 모두 지어낸 것. 화면 동작은 tests/app-e2e/note-work-mirror-folders.spec.mjs가 지킨다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isWorkRoot, isWorkChild, isWorkFolder, workRootOf, workMoveBlock, canMoveWork, workBase, workEditBody, workErrorKind, workErrorText,
  WORK_MOVE_OUT_TEXT, WORK_MOVE_IN_TEXT, WORK_ROOT_STAY_TEXT, WORK_CHANGED_TEXT, WORK_SERVER_PART_TEXT} from '../app/note-work-mirror.mjs';
import {noteFolderErrorText} from '../app/note-tree.mjs';

const src = p => readFileSync(new URL(`../app/${p}`, import.meta.url), 'utf8');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const R = id(1), W1 = id(2), W2 = id(3), P = id(4), Q = id(5);
const folders = [
  {id: R, parent_id: null, name: '업무 메모', record_role: 'work_root', record_ref: null},
  {id: W1, parent_id: R, name: '가 자료', sort_order: 3, record_role: 'work', record_ref: id(12)},
  {id: W2, parent_id: W1, name: '가 하위', sort_order: 1, record_role: 'work', record_ref: id(13)},
  {id: P, parent_id: null, name: '회의', record_role: null, record_ref: null},
  {id: Q, parent_id: P, name: '회의 안', record_role: null, record_ref: null},
];

test('거울 표시 알아보기: work_root·work(record_ref 있음)만, 표시 없는 폴더·기록 폴더는 아님', () => {
  assert.equal(isWorkRoot(folders[0]), true);
  assert.equal(isWorkChild(folders[1]), true);
  assert.equal(isWorkChild({id: 'x', record_role: 'work', record_ref: null}), false);
  assert.equal(isWorkFolder(folders[3]), false);
  assert.equal(isWorkFolder({id: 'o', record_role: 'org_root'}), false);
  assert.equal(workRootOf(folders).id, R);
  assert.equal(workRootOf([folders[3]]), null);
});

test('옮길 곳: 거울 폴더는 거울 나무 안에서만, 보통 폴더는 거울 나무 안으로 못 들어간다, 맨 위 업무 메모는 옮길 수 없다', () => {
  assert.equal(workMoveBlock(folders, [W2], R), '');
  assert.equal(workMoveBlock(folders, [W2], null), WORK_MOVE_OUT_TEXT);
  assert.equal(workMoveBlock(folders, [W2], P), WORK_MOVE_OUT_TEXT);
  assert.equal(workMoveBlock(folders, [Q], W1), WORK_MOVE_IN_TEXT);
  assert.equal(workMoveBlock(folders, [Q], R), WORK_MOVE_IN_TEXT);
  assert.equal(workMoveBlock(folders, [Q], null), '');
  assert.equal(workMoveBlock(folders, [R], P), WORK_ROOT_STAY_TEXT);
  assert.equal(workMoveBlock(folders, [R], null), '', '맨 위 순서 바꾸기는 자리가 그대로라 된다');
  assert.equal(canMoveWork(folders, W1, W2) === true, true, '깊이·순환은 canMoveFolder가 본다 — 이 규칙은 거울 안팎만');
});

test('저장 인자: 거울 폴더 이름·옮기기·순서는 서버 함수 인자로(판 = 화면이 본 이름·위 폴더), 보통 폴더·맨 위 업무 메모는 null(표에 직접)', () => {
  assert.deepEqual(workBase(folders[1]), {name: '가 자료', parent_id: R});
  assert.deepEqual(workEditBody(folders[1], {name: '새 이름'}), {p_folder: W1, p_name: '새 이름', p_target: null, p_sort: null, p_color: null, p_notes: null, p_base: {name: '가 자료', parent_id: R}, p_action: 'rename'});
  assert.deepEqual(workEditBody(folders[1], {parent_id: W2 === W1 ? null : R, sort_order: 7}), {p_folder: W1, p_name: null, p_target: R, p_sort: 7, p_color: null, p_notes: null, p_base: {name: '가 자료', parent_id: R}, p_action: 'move'});
  // 순서만 바꿀 때는 위 폴더가 그대로(판의 위 폴더)
  assert.equal(workEditBody(folders[2], {sort_order: 5}).p_target, W1);
  assert.equal(workEditBody(folders[0], {name: '이름'}), null);
  assert.equal(workEditBody(folders[3], {name: '이름'}), null);
  assert.equal(workEditBody(folders[1], {}), null);
});

test('서버 거절 글: 다른 곳에서 바뀜·서버 몫 → 일상어, noteFolderErrorText가 같은 말을 쓴다', () => {
  const changed = {message: 'WORK_FOLDER_CHANGED', code: '40001'};
  assert.equal(workErrorKind(changed), 'changed');
  assert.equal(workErrorText(changed), WORK_CHANGED_TEXT);
  assert.equal(noteFolderErrorText(changed), '다른 곳에서 바뀌었어요. 다시 불러왔어요.');
  assert.equal(workErrorKind({message: 'WORK_FOLDER_NOT_FOUND'}), 'changed');
  assert.equal(noteFolderErrorText({message: 'WORK_FOLDER_SERVER_PART: x'}), WORK_SERVER_PART_TEXT);
  assert.equal(workErrorKind({message: 'NOTE_FOLDER_DEPTH'}), '');
  assert.equal(noteFolderErrorText({message: 'NOTE_FOLDER_DEPTH limited to 100 levels'}), '폴더는 100단까지만 만들 수 있어요.');
});

// 소스 계약: 거울 폴더를 고치는 모든 길이 서버 함수 한 곳(note-folders-data.js)을 지난다 — 빠진 길이 있으면 서버가 WORK_FOLDER_SERVER_PART로 거절하므로 여기서 먼저 잡는다.
test('note-folders-data: 거울 폴더 이름·옮기기·색·새 폴더·지우기는 app_note_work_folder_edit 하나, 드라이브 맞추기는 drive-follow 한 길', () => {
  const data = src('note-folders-data.js');
  assert.equal((data.match(/\/rest\/v1\/rpc\/app_note_work_folder_edit/g) || []).length, 1, '서버 함수를 부르는 곳은 한 곳');
  assert.match(data, /export async function updateNoteFolder\(id, changes, rt = window\.KPTURuntime, folder = null\) \{\n  const call = workEditBody\(folder, changes\);\n  if \(call\) \{/);
  assert.match(data, /if \(isWorkChild\(folder\)\) \{ await editWorkFolder\(\{p_folder: id, p_action: 'color'/);
  assert.match(data, /parent\.record_role === 'work' \|\| parent\.record_role === 'work_root'\)\) \{\n    const result = await editWorkFolder\(\{p_folder: parent\.id, p_action: 'create'/);
  assert.match(data, /p_action: 'trash'/);
  assert.match(data, /askDriveFollow\(\(path, opts\) => rt\.api\(path, opts\)\)/);
  assert.doesNotMatch(data, /app_note_work_root_set/, '거울 처음 켜기는 화면이 아니라 CC가 SQL로 한 번(AGENTS.md 4절)');
  assert.match(data, /FIELDS_MIRROR = FIELDS_BASE \+ ',record_role,record_ref'/);
});

test('basket-notes: 폴더 쓰기 호출은 모두 그 폴더 줄을 함께 넘긴다(거울이면 서버 함수로 가게) · 옮길 곳 규칙 · 거울 폴더 지우기는 업무 자료와 같은 질문', () => {
  const n = src('basket-notes.js');
  // 이름·옮기기·순서 쓰기(updateNoteFolder)는 마지막 인자로 폴더 줄이 있다.
  const calls = [...n.matchAll(/await updateNoteFolder\([^\n]*?\);/g)].map(m => m[0]);
  assert.ok(calls.length >= 5, `updateNoteFolder 호출 ${calls.length}개`);
  for (const c of calls) assert.match(c, /, rt, (f|k|folderById\([^)]*\)( \|\| f)?)\)/, `폴더 줄 없이 쓰는 호출: ${c}`);
  assert.match(src('note-folder-order.js'), /await updateNoteFolder\(id, .*, sent, \{\.\.\.f, parent_id: now\.parent_id\}\);/); // 순서 끌기(뗀 모듈): 폴더 줄 + 서버에 실제로 있는 위 폴더
  const creates = [...n.matchAll(/await createNoteFolder\(\{[^\n]*\}, rt\)/g)].map(m => m[0]).filter(c => !c.includes('id, name:f.name'));
  assert.ok(creates.length >= 2);
  for (const c of creates) assert.match(c, /parent:parentId \? folderById\(parentId\) : null/, `위 폴더 없이 만드는 호출: ${c}`);
  assert.match(n, /setNoteFolderColor\(id, color, rt, f\)/);
  // 옮길 곳 규칙: 고르기 창·끌기(자리 정하기·넣기)·옮기기 실행 모두 canMoveWork
  assert.ok((n.match(/canMoveWork\(folders,/g) || []).length >= 4); // 옮길 곳 창·옮기기 실행·끌어 자리 정하기·끌어 넣기
  assert.match(n, /workMoveBlock\(folders, items\.folders, null\) && !items\.notes\.length \? null/); // '폴더 없음'으로 끌기
  assert.match(n, /workMoveBlock\(folders, items\.folders, id\) \|\| '자기 안이나 지금 자리로는 옮길 수 없어요'/);
  // 지우기: 거울 폴더는 업무 자료 휴지통(서버 함수) — 노트 폴더 DELETE·노트 한 단 위 옮기기를 화면이 따로 하지 않는다
  assert.match(n, /if \(isWorkChild\(f\)\) \{ await deleteWorkFolder\(f, trigger\); return; \}/);
  assert.match(n, /library\.askFolderNotes\(api, f\.record_ref, trigger\)/);
  assert.match(n, /kind:'library_folder', id:f\.record_ref/);
  assert.match(n, /remove:\(\) => trashWorkFolder\(f, pickAsk\.mode \|\| 'keep', rt\)/);
  // 판이 다르면 알리고 다시 읽는다(쓰는 중이면 끝난 뒤)
  assert.match(n, /function folderFail\(error\)/);
  assert.match(n, /reloadIfWorkChanged\(\)/);
  // 표시: 흐린 '업무 자료' 꼬리표, 메뉴: 맨 위 업무 메모에는 옮기기·삭제가 처음부터 없다
  assert.match(n, /isWorkFolder\(folderById\(r\.id\)\) \? WORK_TAG : ''/);
  assert.match(n, /\.\.\.\(mirrorRoot \? \[\] : \[\['data-nx-move-folder', '옮기기…'\]\]\)/);
  assert.match(n, /\.\.\.\(mirrorRoot \? \[\] : \[\['data-nx-delete-folder', '삭제', 'basket-menu-danger'\]\]\)/);
});

test('노트 폴더 표 직접 쓰기(REST) 호출은 note-folders-data.js 안 일반 폴더 길에만 있다 — 화면 파일은 표를 직접 부르지 않는다', () => {
  for (const f of ['basket-notes.js', 'note-folder-pick.js', 'forget-list.js']) assert.doesNotMatch(src(f), /rest\/v1\/app_note_folders/, f);
});

test('업무 자료에서 열기: 노트 화면이 폴더를 넘기고 업무 자료가 같은 길(주소 ?folder=와 같은 luApplyPlaceFolder)로 들어간다', () => {
  const send = src('basket-library-send.js'), lib = src('library-upload.js'), notes = src('basket-notes.js');
  assert.match(send, /export function requestLibraryFolder/);
  assert.match(send, /export function takeLibraryFolderRequest/);
  assert.match(lib, /takeLibraryFolderRequest\(\)/);
  assert.match(lib, /function luFolderRequested\(\)\{[^\n]*luPlaceFolder=id;luApplyPlaceFolder\(\)/);
  assert.match(notes, /requestLibraryFolder\(isWorkChild\(f\) \? f\.record_ref : '', rt\)/);
});
