// NOTE-탐색기: 노트 폴더 표(app_note_folders, migration 20261028170000) 읽기·쓰기. 기존 owner-RLS REST 길(rt.api)만 쓴다.
// 표가 아직 없으면(DB 적용 전, PostgREST 404/PGRST205) readNoteFolders가 {ready:false}를 돌려주고 화면은 노트에 적힌 이름 폴더를 읽기 전용으로 보인다.
// 기기 저장 없음. 노트가 어느 폴더에 있는지는 basket-data.js setNoteFolderRef(노트 metadata)가 적는다.
import {isWorkChild, workEditBody, workBase} from './note-work-mirror.mjs';
import {askDriveFollow} from './drive-follow.mjs';
import {FIELDS_BASE, FIELDS_FULL, noteFoldersPath} from './view-first-reads.mjs';
import {readList, writeThenAsk} from './list-sync.mjs';
const ws = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return encodeURIComponent(id); };
// color: FOLDER-순서·색 ②(migration 20261104200500, 1~8 또는 null). note_sort: NOR1(migration 20261211000000, 폴더마다 정렬 changed·manual 또는 null).
// 적용 전이면 그 칸 읽기가 400(42703)이라 뒤 칸부터 하나씩 빼고 다시 읽는다(readNoteFolders).
// WORKNOTE PR-2: 서버가 붙이는 거울 표시(record_role·record_ref, migration 20261210100000·20261214090000). 없는 DB(적용 전)면 이 두 칸부터 빼고 다시 읽는다.
const FIELDS_MIRROR = FIELDS_BASE + ',record_role,record_ref'; // 맨 앞 묶음(FIELDS_FULL)의 칸은 view-first-reads.mjs 한 곳
// NTP 노트 속성(migration 20261211080000): props_def(칸 세트)·table_view(표 설정). 적용 전이면 이 두 칸부터 빼고 다시 읽는다.
const FIELDS_TRIES = [FIELDS_FULL, FIELDS_BASE + ',color,note_sort,props_def,table_view', FIELDS_BASE + ',color,note_sort', FIELDS_BASE + ',color', FIELDS_BASE];
const missingColumn = error => /(^|\D)400(\D|$)|42703|color|note_sort|props_def|table_view|record_role|record_ref/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`);
// 목록은 앱에 한 벌(list-sync.mjs)이고 읽을 때마다 바뀐 것만 받는다. 판을 모르는 서버(null)면 아래 예전 길로 통째로 읽는다.
const save = (rt, path, options) => writeThenAsk((p, o) => rt.api(p, o), path, options);
export async function readNoteFolders(rt = window.KPTURuntime) {
  try {
    let rows = await readList('note_folders', {rt});
    if (rows === null) for (let i = 0; ; i++) {
      try { rows = await rt.api(noteFoldersPath(ws(rt), FIELDS_TRIES[i])); break; }
      catch (error) { if (i === FIELDS_TRIES.length - 1 || !missingColumn(error)) throw error; } // 칸 이름 때문에 거절됐으면 칸을 하나 빼고 다시. 그 밖의 오류는 아래 처리 그대로.
    }
    return {ready: true, folders: Array.isArray(rows) ? rows : []};
  } catch (error) {
    // 표가 없거나(적용 전) 읽기가 실패해도 노트 목록은 그대로 보인다: 이름 폴더 읽기 전용(missing: 표 없음, 아니면 일시 실패).
    const text = `${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`;
    return {ready: false, folders: [], missing: /404|PGRST205|42P01|app_note_folders/.test(text)};
  }
}
const one = rows => { if (!Array.isArray(rows) || rows.length !== 1) throw new Error('폴더를 저장하지 못했어요.'); return rows[0]; };
// id(선택): 지운 폴더 되돌리기에서 같은 id로 다시 만든다(노트의 metadata.folder_id가 그대로 이어짐).
// parent(선택): 위 폴더 줄. 거울 폴더(work·work_root) 안에 새 폴더를 만들 때는 업무 자료 폴더를 만드는 서버 함수로 보낸다(거울은 서버가 만든다).
export async function createNoteFolder({id, name, parent_id = null, sort_order = 0, parent = null}, rt = window.KPTURuntime) {
  if (parent && (parent.record_role === 'work' || parent.record_role === 'work_root')) {
    const result = await editWorkFolder({p_folder: parent.id, p_action: 'create', p_name: name, p_target: null, p_sort: Number.isInteger(sort_order) ? sort_order : null, p_color: null, p_notes: null, p_base: workBase(parent)}, rt);
    // 업무 자료에는 만들었는데 노트 쪽 거울이 아직이다(다음 폴더 변경 때 서버가 맞춘다): '저장하지 못했어요'라고 하면 같은 폴더를 또 만들게 된다.
    if (!result?.folder_id) throw Object.assign(new Error('WORK_FOLDER_LATE'), {code: 'WORK_FOLDER_LATE'});
    return readOneFolder(result.folder_id, rt);
  }
  const body = {workspace_id: rt.context.read()?.workspace?.id, parent_id, name, sort_order, ...(id ? {id} : {})};
  return one(await save(rt, '/rest/v1/app_note_folders?select=' + FIELDS_BASE, {method: 'POST', prefer: 'return=representation', body}));
}
// folder(선택): 지금 화면이 가진 그 폴더 줄. 거울 폴더(work)의 이름·자리·순서는 서버 함수로(판 확인 포함) 보내고 서버가 고친 줄을 다시 읽어 돌려준다.
export async function updateNoteFolder(id, changes, rt = window.KPTURuntime, folder = null) {
  const call = workEditBody(folder, changes);
  if (call) {
    await editWorkFolder(call, rt);
    return readOneFolder(id, rt);
  }
  const body = {};
  for (const key of ['name', 'parent_id', 'sort_order']) if (Object.hasOwn(changes, key)) body[key] = changes[key];
  return one(await save(rt, `/rest/v1/app_note_folders?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${ws(rt)}&select=${FIELDS_BASE}`, {method: 'PATCH', prefer: 'return=representation', body}));
}
// 지우면 DB 트리거가 아래 폴더를 한 단 위로 올린다. 노트는 부르는 쪽이 먼저 한 단 위로 옮긴다.
export async function deleteNoteFolder(id, rt = window.KPTURuntime) {
  const rows = await save(rt, `/rest/v1/app_note_folders?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${ws(rt)}&select=id`, {method: 'DELETE', prefer: 'return=representation'});
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('폴더를 삭제하지 못했어요.');
}
// 폴더 색 고르기(1~8, null = 기본): 표 권한을 넓히지 않고 서버 함수(owner만)로만 쓴다. 적용 전이면 이 호출이 404/42883으로 실패해 부르는 쪽이 되돌리고 알린다.
export async function setNoteFolderColor(id, color, rt = window.KPTURuntime, folder = null) {
  if (color !== null && !(Number.isInteger(color) && color >= 1 && color <= 8)) throw new Error('폴더 색을 확인하지 못했어요.');
  if (isWorkChild(folder)) { await editWorkFolder({p_folder: id, p_action: 'color', p_name: null, p_target: null, p_sort: null, p_color: color, p_notes: null, p_base: null}, rt, {follow: false}); return color; }
  const result = await save(rt, '/rest/v1/rpc/app_note_folder_set_color', {method: 'POST', body: {p_id: id, p_color: color}, singleFlight: false});
  if (!result || result.ok !== true) throw new Error('폴더 색을 저장하지 못했어요.');
  return color;
}
// WORKNOTE PR-2: 거울 폴더 손질의 서버 길 하나. 서버 함수가 업무 자료 폴더를 고치고 거울은 같은 거래에서 따라간다. 판이 다르면 WORK_FOLDER_CHANGED(부르는 쪽이 다시 읽음).
// 이름·옮기기·새 폴더는 그 뒤 업무 자료와 같은 드라이브 맞추기를 부탁한다(drive-follow.mjs 한 길). 색·휴지통은 드라이브와 상관없다.
export async function editWorkFolder(body, rt = window.KPTURuntime, {follow = true} = {}) {
  const result = await save(rt, '/rest/v1/rpc/app_note_work_folder_edit', {method: 'POST', body, singleFlight: false});
  if (!result || result.ok !== true) throw new Error('폴더를 저장하지 못했어요.');
  if (follow) askDriveFollow((path, opts) => rt.api(path, opts));
  // 업무 자료 화면이 이미 열려 있던 앱이면 그 폴더 목록도 바로 새로 읽게 알린다(업무 자료 폴더를 고치는 다른 길과 같은 알림).
  globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:library-folders-changed', {detail: {}}));
  return result;
}
async function readOneFolder(id, rt) {
  let rows;
  for (let i = 0; ; i++) {
    try { rows = await rt.api(`/rest/v1/app_note_folders?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${ws(rt)}&select=${FIELDS_TRIES[i]}`, {singleFlight: false}); break; }
    catch (error) { if (i === FIELDS_TRIES.length - 1 || !missingColumn(error)) throw error; }
  }
  return one(rows);
}
// 거울 폴더 지우기(질문 1): 업무 자료 폴더를 휴지통에 넣는다. notes = 'trash'(안 노트도 노트 휴지통) | 'keep'(노트는 한 단 위로). 되살리기는 업무 자료 휴지통 되살리기와 같다.
export const trashWorkFolder = (folder, notes, rt = window.KPTURuntime) =>
  editWorkFolder({p_folder: folder.id, p_action: 'trash', p_name: null, p_target: null, p_sort: null, p_color: null, p_notes: notes === 'trash' ? 'trash' : 'keep', p_base: workBase(folder)}, rt, {follow: false});
// NOR1 폴더마다 노트 정렬('changed'·'manual', null = 작업공간 설정 note_sort를 따름): 표 권한을 넓히지 않고 서버 함수(owner만)로만 쓴다.
// 적용 전이면 이 호출이 404/42883으로 실패해 부르는 쪽이 알린다(순서 값은 그대로 남는다).
export async function setNoteFolderSort(id, sort, rt = window.KPTURuntime) {
  if (sort !== null && sort !== 'changed' && sort !== 'manual') throw new Error('폴더 정렬을 확인하지 못했어요.');
  const result = await save(rt, '/rest/v1/rpc/app_note_folder_set_sort', {method: 'POST', body: {p_id: id, p_sort: sort}, singleFlight: false});
  if (!result || result.ok !== true) throw new Error('폴더 정렬을 저장하지 못했어요.');
  return sort;
}
// NTP 노트 속성: 폴더 칸 세트(props_def, 배열 또는 null) — 표 권한을 넓히지 않고 서버 함수(owner만, 모양 검사)로만 쓴다.
// 적용 전이면 이 호출이 404/42883으로 실패해 부르는 쪽이 앞 칸 세트로 되돌리고 알린다.
export async function setNoteFolderProps(id, def, rt = window.KPTURuntime) {
  const result = await save(rt, '/rest/v1/rpc/app_note_folder_set_props_def', {method: 'POST', body: {p_id: id, p_def: def}, singleFlight: false});
  if (!result || result.ok !== true) throw new Error('속성 칸을 저장하지 못했어요.');
  return result.props_def ?? null;
}
// NTP-표(요청 3640번 ③, 설계 docs/design/note-properties.md 3-1): 폴더마다 [목록] 표 설정(table_view — 보일 속성 칸 cols·정렬 sort). 같은 주인 판정 서버 함수 하나로만 쓴다.
export async function setNoteFolderTableView(id, view, rt = window.KPTURuntime) {
  const result = await save(rt, '/rest/v1/rpc/app_note_folder_set_table_view', {method: 'POST', body: {p_id: id, p_view: view}, singleFlight: false});
  if (!result || result.ok !== true) throw new Error('표 설정을 저장하지 못했어요.');
  return result.table_view ?? null;
}
