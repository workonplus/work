// '이 Drive 파일을 할 일 첨부로 쓰나'를 서버 키로 묻는 길 하나(자료 영구 삭제 document-purge.ts · 이전 파일 정리 library-prev-prune.mjs).
// 표 app_task_attachments는 서버 키(service_role)에 권한이 없다(20261022003000). 표를 직접 읽으면 늘 거절되므로, 그 작업공간에서 물은 파일 번호 가운데
// 할 일 첨부로 쓰는 것만 돌려주는 읽기 전용 함수(20270131003000_task_attachment_refs)로 묻는다. 로그인 토큰이 있는 길은 이것을 쓰지 않고 그 토큰(RLS)으로 표를 읽는다.
// 답은 '지워도 되나'의 근거다. 함수가 없거나, 거절되거나, 답 모양이 다르면 예외 — 부른 쪽은 지우지 않는 쪽으로 멈춘다.
const DRIVE_ID = /^[A-Za-z0-9_-]{1,255}$/;

/** @param {(path: string) => Promise<unknown>} read 서버 키로 PostgREST를 읽어 행 배열을 돌려주는 함수 @param {string} workspaceId @param {string} fileId @returns {Promise<boolean>} */
export async function taskUsesFile(read, workspaceId, fileId) {
  if (typeof workspaceId !== 'string' || !workspaceId || !DRIVE_ID.test(String(fileId))) throw new Error('TASK_FILE_REFS_ARGS');
  const rows = await read(`rpc/app_task_attachment_refs?p_workspace=${encodeURIComponent(workspaceId)}&p_file_ids=${encodeURIComponent(`{"${fileId}"}`)}`);
  if (!Array.isArray(rows) || rows.some(r => r?.drive_file_id !== fileId)) throw new Error('TASK_FILE_REFS_UNREADABLE');
  return rows.length > 0;
}
