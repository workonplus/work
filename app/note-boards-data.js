// NOTE-보드폴더(사용자 요청 2026-12-05 14:54): 노트 보드·보드 폴더 표(app_note_boards·app_note_board_folders, migration 20261205140000) 읽기·쓰기.
// 기존 owner-RLS REST 길(rt.api)만 쓴다. 기기 저장 없음. 표가 아직 없으면(DB 적용 전·되돌린 뒤, PostgREST 404/PGRST205) readBoardData가 {ready:false}를
// 돌려주고 화면은 옛 화면 기억 목록(view_prefs.note_boards)을 읽기만 한다. 보드 안 내용(노트 자리·선·글 상자)은 보드 id에 걸려 있어 이 모듈이 손대지 않는다.
const ws = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return encodeURIComponent(id); };
const FOLDER_FIELDS = 'id,parent_id,name,sort_order,created_at';
const BOARD_FIELDS = 'id,folder_id,name,sort_order,bg,created_at';
const one = (rows, text) => { if (!Array.isArray(rows) || rows.length !== 1) throw new Error(text); return rows[0]; };

export async function readBoardData(rt = window.KPTURuntime) {
  try {
    const w = ws(rt);
    const [folders, boards] = await Promise.all([
      rt.api(`/rest/v1/app_note_board_folders?workspace_id=eq.${w}&select=${FOLDER_FIELDS}&order=sort_order.asc,created_at.asc&limit=1000`),
      rt.api(`/rest/v1/app_note_boards?workspace_id=eq.${w}&select=${BOARD_FIELDS}&order=sort_order.asc,created_at.asc&limit=200`)]);
    return {ready: true, folders: Array.isArray(folders) ? folders : [], boards: Array.isArray(boards) ? boards : []};
  } catch (error) {
    const text = `${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`;
    return {ready: false, folders: [], boards: [], missing: /404|PGRST205|42P01|app_note_board/.test(text)};
  }
}
export async function createBoardRow({id, name, folder_id = null, sort_order = 0, bg = null}, rt = window.KPTURuntime) {
  const body = {workspace_id: rt.context.read()?.workspace?.id, id, name, folder_id, sort_order, ...(bg ? {bg} : {})};
  return one(await rt.api('/rest/v1/app_note_boards?select=' + BOARD_FIELDS, {method: 'POST', prefer: 'return=representation', body}), '보드를 저장하지 못했어요.');
}
export async function updateBoardRow(id, changes, rt = window.KPTURuntime) {
  const body = {};
  for (const key of ['name', 'folder_id', 'sort_order', 'bg']) if (Object.hasOwn(changes, key)) body[key] = changes[key];
  return one(await rt.api(`/rest/v1/app_note_boards?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${ws(rt)}&select=${BOARD_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body}), '보드를 저장하지 못했어요.');
}
export async function deleteBoardRow(id, rt = window.KPTURuntime) {
  one(await rt.api(`/rest/v1/app_note_boards?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${ws(rt)}&select=id`, {method: 'DELETE', prefer: 'return=representation'}), '보드를 삭제하지 못했어요.');
}
// id(선택): 지운 폴더 되돌리기에서 같은 id로 다시 만든다.
export async function createBoardFolder({id, name, parent_id = null, sort_order = 0}, rt = window.KPTURuntime) {
  const body = {workspace_id: rt.context.read()?.workspace?.id, parent_id, name, sort_order, ...(id ? {id} : {})};
  return one(await rt.api('/rest/v1/app_note_board_folders?select=' + FOLDER_FIELDS, {method: 'POST', prefer: 'return=representation', body}), '폴더를 저장하지 못했어요.');
}
export async function updateBoardFolder(id, changes, rt = window.KPTURuntime) {
  const body = {};
  for (const key of ['name', 'parent_id', 'sort_order']) if (Object.hasOwn(changes, key)) body[key] = changes[key];
  return one(await rt.api(`/rest/v1/app_note_board_folders?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${ws(rt)}&select=${FOLDER_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body}), '폴더를 저장하지 못했어요.');
}
// 지우면 DB 트리거가 안의 폴더·보드를 한 단 위로 올린다(보드는 지워지지 않음).
export async function deleteBoardFolder(id, rt = window.KPTURuntime) {
  one(await rt.api(`/rest/v1/app_note_board_folders?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${ws(rt)}&select=id`, {method: 'DELETE', prefer: 'return=representation'}), '폴더를 삭제하지 못했어요.');
}
