// WORKNOTE PR-2(요청 4393, 설계 docs/design/work-notes-library.md 4절 (다)): 노트 화면이 '업무 자료 거울 폴더'를 알아보는 순수 부분
// (화면·네트워크 없음, node --test로 시험). 거울 표시는 서버가 붙이는 app_note_folders.record_role — work_root(맨 위 '업무 메모') · work(업무 자료 폴더 하나에 하나, record_ref = 업무 자료 폴더 id).
// 사람이 표시를 만들 수 없으므로(서버만) 화면은 읽어서 알아보기만 한다. 거울 폴더의 이름·자리·색·순서·지우기·그 아래 새 폴더는 서버 함수 하나
// app_note_work_folder_edit로만 보낸다(노트 폴더 표에 직접 쓰면 서버가 WORK_FOLDER_SERVER_PART로 거절).
export const WORK_ROOT = 'work_root';
export const WORK = 'work';
export const WORK_TAG = '업무 자료';
export const WORK_OPEN_LABEL = '업무 자료에서 열기';
export const WORK_CHANGED_TEXT = '다른 곳에서 바뀌었어요. 다시 불러왔어요.';
export const WORK_SERVER_PART_TEXT = '업무 자료 폴더는 업무 자료와 함께 바뀌어요. 다시 해 주세요.';
export const WORK_LATE_TEXT = '업무 자료에 폴더를 만들었어요. 노트에는 조금 뒤 보여요.';
export const WORK_MOVE_OUT_TEXT = '업무 자료 폴더는 업무 메모 안에서만 옮길 수 있어요';
export const WORK_MOVE_IN_TEXT = '업무 자료 폴더 안에는 폴더를 옮겨 넣을 수 없어요';
export const WORK_ROOT_STAY_TEXT = '업무 메모 맨 위 폴더는 옮길 수 없어요';

export const isWorkRoot = f => f?.record_role === WORK_ROOT;
export const isWorkChild = f => f?.record_role === WORK && typeof f?.record_ref === 'string' && !!f.record_ref;
// 거울 나무(업무 메모 맨 위 폴더와 그 아래 거울 폴더)에 든 폴더인가.
export const isWorkFolder = f => isWorkRoot(f) || isWorkChild(f);
export const workRootOf = folders => (Array.isArray(folders) ? folders.find(isWorkRoot) : null) || null;
const byId = (folders, id) => (id ? (Array.isArray(folders) ? folders.find(f => f.id === id) : null) || null : null);

// 폴더 id들을 target(폴더 id, null = 맨 위)으로 옮겨도 되는가. 되면 '', 아니면 까닭 한 줄.
// 거울 폴더(work)는 거울 나무 안에서만, 보통 폴더는 거울 나무 안으로 못 들어간다(서버가 거절하는 것과 같은 규칙 — 화면에서 먼저 막는다).
export function workMoveBlock(folders, ids, targetId) {
  const target = byId(folders, targetId), into = isWorkFolder(target);
  for (const id of ids) {
    const f = byId(folders, id);
    if (!f) continue;
    if (isWorkRoot(f)) { if ((f.parent_id || null) !== (targetId || null)) return WORK_ROOT_STAY_TEXT; continue; }
    if (isWorkChild(f) && !into) return WORK_MOVE_OUT_TEXT;
    if (!isWorkChild(f) && into) return WORK_MOVE_IN_TEXT;
  }
  return '';
}
export const canMoveWork = (folders, id, targetId) => !workMoveBlock(folders, [id], targetId);

// 판 확인: 화면이 본 그 폴더의 이름·위 폴더. 서버가 지금과 다르면 WORK_FOLDER_CHANGED.
export const workBase = f => ({name: f?.name ?? '', parent_id: f?.parent_id ?? null});

// 노트 폴더 표 쓰기 → 서버 함수 인자. folder = 화면이 가진 그 폴더 줄(work 또는 work_root).
// 반환 null = 표에 직접 써도 되는 일(work_root의 이름·색·순서, 보통 폴더).
export function workEditBody(folder, changes = {}) {
  if (!isWorkChild(folder)) return null;
  const body = {p_folder: folder.id, p_name: null, p_target: null, p_sort: null, p_color: null, p_notes: null, p_base: workBase(folder)};
  if (Object.hasOwn(changes, 'name')) return {...body, p_action: 'rename', p_name: changes.name};
  if (Object.hasOwn(changes, 'parent_id') || Object.hasOwn(changes, 'sort_order')) {
    return {...body, p_action: 'move', p_target: Object.hasOwn(changes, 'parent_id') ? changes.parent_id : folder.parent_id, p_sort: Number.isInteger(changes.sort_order) ? changes.sort_order : null};
  }
  return null;
}

// 서버 거절 → 일상어. changed = 다시 불러와야 하는 경우.
export function workErrorKind(error) {
  const m = `${error?.message || ''} ${error?.code || ''} ${error?.details || ''}`;
  if (/WORK_FOLDER_CHANGED/.test(m)) return 'changed';
  if (/WORK_FOLDER_SERVER_PART/.test(m)) return 'server_part';
  if (/WORK_FOLDER_LATE/.test(m)) return 'late';
  if (/WORK_FOLDER_NOT_FOUND/.test(m)) return 'changed';
  return '';
}
export function workErrorText(error) {
  const kind = workErrorKind(error);
  return kind === 'changed' ? WORK_CHANGED_TEXT : kind === 'server_part' ? WORK_SERVER_PART_TEXT : kind === 'late' ? WORK_LATE_TEXT : '';
}
