// X2-2 노트 기록 읽기·쓰기(요청 4187번, migration 20261217030000). 기존 owner-RLS REST 길(rt.api)만 쓴다 — 새 권한 없음.
// 작업공간은 서버가 노트에서 채우고(보내지 않음), 고치기는 읽은 판(version)이 그대로일 때만, 지우기는 휴지통(deleted_at)만.
// 표가 아직 없으면(DB 적용 전) 읽기가 404/42P01로 실패하고 화면은 기록 탭을 그리지 않는다(listNoteTimeline → null). 기기 저장 없음.
// 조각 순서 칸(pieces, migration 20261220110000)이 아직 없으면 첫 읽기에서 알아채고 옛 칸만 쓴다(이번 접속 동안). 화면은 timelinePieces()로 [＋ 영상]을 보일지 정한다.
const BASE = 'id,note_id,day,marks,nums,memo,photo_files,source,version,created_at,updated_at,deleted_at';
let pieces = true;
const fields = () => (pieces ? `${BASE},pieces` : BASE);
const noPieces = error => /pieces/.test(`${error?.message || ''}`) && /42703|PGRST204|400/.test(`${error?.status || ''} ${error?.code || ''}`);
export const timelinePieces = () => pieces;
const bodyOf = body => { if (pieces || !('pieces' in body)) return body; const {pieces: _, ...rest} = body; return rest; };
const missing = error => /404|PGRST205|42P01|app_note_timeline/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`);
const one = (rows, text) => { if (!Array.isArray(rows) || rows.length !== 1) throw Object.assign(new Error(text), {code: 'timeline_changed'}); return rows[0]; };
const SERVER_TEXT = {NOTE_TIMELINE_NOTE: '이 노트에는 기록을 더할 수 없어요.', NOTE_TIMELINE_DAY: '오늘 뒤 날짜는 선택할 수 없어요.',
  NOTE_TIMELINE_PHOTO: '이 노트에 붙은 사진만 선택할 수 있어요.', NOTE_TIMELINE_LIMIT: '이 노트의 기록이 너무 많아요.'};
function friendly(error, fallback) {
  const text = `${error?.message || ''} ${error?.code || ''}`;
  const hit = Object.keys(SERVER_TEXT).find(k => text.includes(k));
  return Object.assign(new Error(hit ? SERVER_TEXT[hit] : fallback), {cause: error});
}

/** 그 노트의 기록(휴지통 빼고). 표가 없으면 null(화면은 기록 탭을 그리지 않음), 그 밖의 실패는 throw. */
export async function listNoteTimeline(noteId, rt = window.KPTURuntime) {
  try {
    const rows = await rt.api(`/rest/v1/app_note_timeline?note_id=eq.${encodeURIComponent(noteId)}&deleted_at=is.null&select=${fields()}&order=day.desc,created_at.desc&limit=1000`);
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    if (pieces && noPieces(error)) { pieces = false; return listNoteTimeline(noteId, rt); }
    if (missing(error)) return null;
    throw error;
  }
}
export async function addNoteTimeline(noteId, body, rt = window.KPTURuntime) {
  try {
    const rows = await rt.api(`/rest/v1/app_note_timeline?select=${fields()}`, {method: 'POST', prefer: 'return=representation', body: {note_id: noteId, ...bodyOf(body)}, singleFlight: false});
    return one(rows, '기록을 저장하지 못했어요.');
  } catch (error) { throw error?.code === 'timeline_changed' ? error : friendly(error, '기록을 저장하지 못했어요.'); }
}
// 읽은 판(version)이 그대로일 때만 고친다(그사이 바뀌었으면 timeline_changed).
export async function editNoteTimeline(row, body, rt = window.KPTURuntime) {
  try {
    const rows = await rt.api(`/rest/v1/app_note_timeline?id=eq.${encodeURIComponent(row.id)}&version=eq.${Number(row.version) || 0}&deleted_at=is.null&select=${fields()}`,
      {method: 'PATCH', prefer: 'return=representation', body: bodyOf(body), singleFlight: false});
    return one(rows, '기록이 그사이 바뀌었어요. 다시 연 뒤 수정해 주세요.');
  } catch (error) { throw error?.code === 'timeline_changed' ? error : friendly(error, '기록을 수정하지 못했어요.'); }
}
// 휴지통으로(되돌리기 = restore). 판 확인 없이 그 줄만.
export async function trashNoteTimeline(id, rt = window.KPTURuntime, now = new Date()) {
  const rows = await rt.api(`/rest/v1/app_note_timeline?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=${fields()}`,
    {method: 'PATCH', prefer: 'return=representation', body: {deleted_at: now.toISOString()}, singleFlight: false});
  return one(rows, '기록을 휴지통으로 옮기지 못했어요.');
}
export async function restoreNoteTimeline(id, rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_note_timeline?id=eq.${encodeURIComponent(id)}&select=${fields()}`,
    {method: 'PATCH', prefer: 'return=representation', body: {deleted_at: null}, singleFlight: false});
  return one(rows, '기록을 되살리지 못했어요.');
}
