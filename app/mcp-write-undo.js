// AI 연결이 쓴 것 되돌리기 한 곳(설계 docs/design/mcp-claude-write.md 5.2·11.6·13·16절, docs/design/mcp-other-ai.md 4절).
// 설정 'AI 연결' 장의 Claude 칸(mcp-read-settings.js)과 다른 AI 묶음(ai-clients-settings.js)이 같이 쓴다 — 되돌리기 길을 연결마다 따로 만들지 않는다.
// 되돌리기는 일반 로그인만 통과하는 서버 함수가 한다(위임 열쇠 거절): 어느 AI 열쇠로도 자기가 쓴 것을 되돌리거나 되돌림 표시를 못 바꾼다.
// who: 화면에 보일 AI 이름(연결 표의 이름). 내용은 기록에 없다 — 종류·동작·글자 수만.
import {isAttachRow, attachDone, isExtRow, isLifeRow} from './mcp-read-model.mjs';
import {askConfirm} from './small-notice.js';

const UNDO = '/rest/v1/rpc/app_mcp_write_undo';
// 원장·통화·가족 줄·옷·업무 자료·식사·식물 기록 되돌리기(일반 로그인만 통과). 원장은 지우지 않고 '거둠'·'대체 풀기'.
const UNDO_EXT = '/rest/v1/rpc/app_mcp_write_undo_ext';
// 첨부 되돌리기: 기존 첨부 [삭제] 서버 길(document-actions trash-file — 그 노트에서 떼고 이 앱 파일이면 Drive 휴지통)을 부른 뒤 되돌림 표시.
const FILE_TRASH = '/functions/v1/document-actions';
const ATTACH_UNDONE = '/rest/v1/rpc/app_mcp_attach_undone';

/** 이 줄을 되돌릴 수 있는지(붙이지 못한 첨부 시도는 되돌릴 것이 없다). */
export const canUndo = row => !!row && !row.undone_at && !(isAttachRow(row) && !attachDone(row));

/** 되돌리기 전 확인 글(종류마다). */
export function undoAsk(row, who = 'Claude') {
  // 업무 자료에 바로 올린 줄(kind document)은 노트에서 떼는 것이 아니라 자료를 휴지통으로 보낸다(app_mcp_write_undo_ext).
  if (row?.kind === 'document') return {text: `${who}가 올린 자료를 휴지통으로 옮길까요?`, note: '휴지통에서 되살릴 수 있어요.', ok: '되돌리기'};
  if (isLifeRow(row) && row.kind === 'outfit') return {text: `${who}가 올린 입은 옷 사진을 되돌릴까요?`, note: '옷장 코디 달력에서 빠져요. 휴지통에서 되살릴 수 있어요.', ok: '되돌리기'};
  // 식사·식물 기록(설계 16절)도 같은 되돌리기 함수가 기록·사진을 함께 뗀다.
  if (isLifeRow(row)) return {text: `${who}가 올린 ${row.kind === 'habit' ? '식사' : '식물'} 기록을 되돌릴까요?`, note: '올린 기록과 사진이 앱에서 빠져요. 전부터 있던 기록·사진은 그대로예요.', ok: '되돌리기'};
  if (row?.kind === 'meal') return row.action === 'trash' ? {text: `${who}가 삭제한 식사 기록을 되살릴까요?`, note: '휴지통에서 그 날짜로 돌아와요.', ok: '되살리기'}
    : {text: `${who}가 수정한 식사 기록을 되돌릴까요?`, note: '수정 전 끼니와 음식으로 돌아가요.', ok: '되돌리기'};
  if (row?.kind === 'marks') return {text: `${who}가 수정한 형광펜·댓글을 되돌릴까요?`, note: '그때 한 번에 한 일이 모두 되돌아가요. 새로 칠한 형광펜과 새로 단 댓글은 삭제돼요.', ok: '되돌리기'};
  if (isAttachRow(row)) return {text: `${who}가 붙인 파일을 뺄까요?`, note: '노트에서 떼고 파일은 Drive 휴지통으로 가요(30일 안에 되살릴 수 있어요).', ok: '되돌리기'};
  if (row?.kind === 'ledger') return {text: `${who}가 한 이 원장 일을 되돌릴까요?`, note: '원장은 삭제하지 않아요. 더한 기록은 거둠으로, 대체는 옛 기록을 다시 살려요.', ok: '되돌리기'};
  return {text: `${who}가 한 이 일을 되돌릴까요?`, note: '새로 쓴 노트·잊지 말기는 휴지통으로, 수정한 글은 수정 전으로 돌아가요.', ok: '되돌리기'};
}
export const confirmUndo = (anchor, row, who) => askConfirm(anchor, undoAsk(row, who));

/** 서버에 되돌리기를 시킨다. 실패하면 던진다(화면이 undoError로 일상어를 고른다). */
export async function runUndo(rt, row) {
  if (isAttachRow(row) && !isExtRow(row)) {
    // 파일마다 첨부 [삭제] 길로 떼기(이미 빠졌으면 그 거절은 넘어감) → 서버가 '더는 안 붙어 있음'을 확인하고 되돌림 표시.
    for (const f of row.files) {
      try { await rt.api(FILE_TRASH, {method: 'POST', body: {action: 'trash-file', target: 'note', id: row.target_id, drive_file_id: f.drive_file_id}, refreshSession: false, singleFlight: false}); }
      catch { /* 이미 뗀 파일 — 아래 확인이 판정한다 */ }
    }
    await rt.api(ATTACH_UNDONE, {method: 'POST', body: {p_log_id: row.id}, singleFlight: false});
    return;
  }
  const done = await rt.api(isExtRow(row) ? UNDO_EXT : UNDO, {method: 'POST', body: {p_log_id: row.id}, singleFlight: false});
  // 일기에서 뗀 식사 사진의 Drive 파일은 일기 사진 [빼기]와 같은 길로 Drive 휴지통에(다른 기록이 쓰면 서버가 남긴다, 실패해도 되돌리기는 된 것).
  if (isLifeRow(row) && row.kind === 'habit' && done?.photos?.length) void import('./diary-data.js').then(m => m.pruneDiaryPhotos(done.photos, {rt})).catch(() => {});
}
