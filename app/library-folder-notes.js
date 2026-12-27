// 업무 자료 폴더를 삭제할 때만 받는 부분(첫 화면 무게 밖): 안에 든 노트를 함께 삭제할지 묻기와 그 저장 길. 업무 자료(library-folders.js)와 노트 화면(basket-notes.js)이 같이 쓴다.
import {folderNoteAsk} from './library-notes-model.mjs';
import {askActions} from './small-notice.js';

export const FOLDER_NOTES_WORDS = Object.freeze({ask: n => `이 폴더 안 노트 ${n}개도 함께 삭제할까요?`, note: '폴더를 되살리면 노트도 함께 돌아와요.', trash: '함께 삭제', keep: '노트는 남기기', cancel: '취소'});
// 업무 자료 폴더 [삭제] 앞 질문(사용자 결정 2026-12-14 질문 1). 서버 함수가 없거나(적용 전 404) 읽기에 실패하면 묻지 않고 지금 길(폴더 DELETE).
// 돌려줌: {mode:null}(지금 길) | {cancel:true} | {mode:'trash'|'keep', notes:N}.
export async function askFolderNotes(api, folderId, anchor) {
  let reply;
  try { reply = await api('/rest/v1/rpc/app_library_folder_note_count', {method: 'POST', body: {p_id: folderId}}); }
  catch { return {mode: null}; }
  const plan = folderNoteAsk(reply);
  if (!plan.ask) return {mode: null};
  const w = FOLDER_NOTES_WORDS;
  const pick = await askActions(anchor?.isConnected ? anchor : globalThis.document?.activeElement, {text: w.ask(plan.notes), note: w.note,
    actions: [{label: w.trash, value: 'trash', kind: 'primary'}, {label: w.keep, value: 'keep', kind: 'secondary'}, {label: w.cancel, value: '', kind: 'row-act'}]});
  return pick === 'trash' || pick === 'keep' ? {mode: pick, notes: plan.notes} : {cancel: true};
}
export const folderTrashRpc = (api, folderId, mode) => api('/rest/v1/rpc/app_library_folder_trash', {method: 'POST', body: {p_id: folderId, p_notes: mode}});
