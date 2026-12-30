// TRASH-자료실자료 ②(요청 #3636, 설계 docs/design/library-document-trash.md 2·5절): 휴지통에 든 자료실 자료 하나를 영구 삭제한다.
// 부르는 곳 둘이 같은 길을 쓴다: document-actions 'purge'(사람이 [영구 삭제]를 누름) · drive-summary 'document_trash_purge'(30일 자동 비우기).
// 예전 document-actions deleteDocument(바로 지우기)를 옮겨 온 것이라 검사·차례가 같다:
//   ① 서버가 자료 행을 읽는다(휴지통에 든 것만, 부른 쪽이 준 작업공간과 같을 때만) → 주인 확인
//   ② 원본 판정: 연결만 한 드라이브 원본·노트 첨부·바구니 원본·일정 첨부·같은 파일을 쓰는 다른 자료·할 일 첨부면 Drive는 그대로 둔다
//   ③ 다시 읽어 그사이 되살아났거나 파일이 바뀌었으면 멈춘다(아무것도 바꾸지 않음)
//   ④ Drive 원본을 Drive 휴지통으로(trashed=true, Drive에서 바로 지우지 않음) → 내려받기 열쇠 → 자료 행(휴지통이고 같은 파일일 때만)
// 확인하지 못하면 지우지 않는 쪽으로 멈춘다. Drive와 DB는 한 묶음 거래가 아니므로 불확실한 결과는 RESULT_UNKNOWN으로 알린다.
// 제목·파일 이름은 오류·로그·답에 싣지 않는다.
import { inspectBasketOriginal } from './basket-file-origin.ts';
import { eventFolderOrigin } from './event-attach-file.ts';
import { taskUsesFile } from './task-file-refs.mjs';

// deno-lint-ignore no-explicit-any
type Db = (path: string, opts?: { method?: string; body?: unknown; prefer?: string; range?: [number, number] }) => Promise<any>;
export type PurgeDeps = { db: Db; driveToken: () => Promise<string>; fetch: typeof fetch };
// trashedBefore: 자동 비우기만 쓴다 — 지우기 직전에도 그 시각보다 먼저 휴지통에 든 것인지 다시 본다(되살렸다 다시 지운 자료를 일찍 비우지 않게).
export type PurgeInput = { userId: string; workspaceId: string; documentId: string; trashedBefore?: string };
export type PurgeResult = { ok: true; drive_result: string; drive_preserved: boolean; reason: string };

const enc = encodeURIComponent;
const fail = (message: string, code: string, extra: Record<string, unknown> = {}) => Object.assign(new Error(message), { code, ...extra });

// S70 LIB-묶음삭제 ③: [드라이브에서 가져오기]·'드라이브 정리 대기'에서 등록한 자료는 앱이 만든 파일이 아니라 사용자 드라이브 원본을 '연결만' 한 것이다.
// 그 자료는 자료실 행만 지우고 드라이브 파일은 건드리지 않는다(drive_result 'preserved', reason 'linked_original').
// 표식은 등록할 때 남기는 classification_note 앞머리(library-files drive-import.mjs·top-files.mjs).
const LINKED_NOTES = ['드라이브에서 가져옴', '드라이브 정리 대기에서 등록'];
const isLinkedOriginal = (doc: { classification_note?: unknown }) => LINKED_NOTES.some((p) => String(doc?.classification_note || '').startsWith(p));

async function assertOwner(db: Db, userId: string, workspaceId: string) {
  const members = await db(`app_workspace_members?workspace_id=eq.${enc(workspaceId)}&user_id=eq.${enc(userId)}&select=role&limit=1`);
  if (members?.[0]?.role !== 'owner') throw fail('워크스페이스 소유자 권한이 필요합니다.', 'FORBIDDEN');
}

// 같은 작업공간에서 이 파일을 쓰는 다른 자료(휴지통 포함 — 되살아날 수 있음, 이전 파일 목록 포함)나 할 일 첨부가 있나. 노트 첨부는 inspectBasketOriginal이 본다.
async function usedElsewhere(db: Db, workspaceId: string, documentId: string, fileId: string): Promise<string | null> {
  const ws = `workspace_id=eq.${enc(workspaceId)}`, other = `id=neq.${enc(documentId)}`;
  const reads: [string, string][] = [
    ['document_reference', `app_documents?${ws}&${other}&file_id=eq.${enc(fileId)}&select=id&limit=1`],
    ['document_reference', `app_documents?${ws}&${other}&previous_files=cs.${enc(JSON.stringify([{ file_id: fileId }]))}&select=id&limit=1`],
  ];
  const unknown = () => fail('같은 파일을 쓰는 곳이 있는지 확인하지 못했습니다. 삭제하지 않고 다시 확인해 주세요.', 'REFERENCE_UNKNOWN');
  for (const [reason, path] of reads) {
    let rows: unknown;
    try { rows = await db(path); } catch { rows = null; }
    if (!Array.isArray(rows)) throw unknown();
    if (rows.length) return reason;
  }
  // 할 일 첨부 표는 서버 키로 읽을 수 없어 좁은 함수로 묻는다. 못 물으면 지우지 않는다.
  try { return await taskUsesFile((path: string) => db(path), workspaceId, fileId) ? 'task_reference' : null; } catch { throw unknown(); }
}

export async function purgeDocument(input: PurgeInput, deps: PurgeDeps): Promise<PurgeResult> {
  const { userId, workspaceId, documentId, trashedBefore } = input, { db } = deps;
  const rows = await db(`app_documents?id=eq.${enc(documentId)}&select=id,workspace_id,file_id,classification_note,deleted_at&limit=1`);
  const doc = rows?.[0];
  if (!doc) throw fail('파일을 찾을 수 없습니다.', 'NOT_FOUND');
  if (doc.id !== documentId || typeof doc.workspace_id !== 'string' || (doc.file_id != null && typeof doc.file_id !== 'string')) {
    throw fail('자료의 원본 연결을 확인하지 못했습니다. 삭제하지 않고 다시 확인해 주세요.', 'DOCUMENT_CHANGED');
  }
  if (doc.workspace_id !== workspaceId) throw fail('워크스페이스 소유자 권한이 필요합니다.', 'FORBIDDEN');
  await assertOwner(db, userId, workspaceId);
  const inTrash = (d: { deleted_at?: unknown }) => typeof d?.deleted_at === 'string' && d.deleted_at !== '' && (trashedBefore === undefined || Date.parse(d.deleted_at) < Date.parse(trashedBefore));
  if (!inTrash(doc)) throw fail('휴지통에 있는 자료만 영구 삭제할 수 있습니다.', 'NOT_IN_TRASH');

  // Fix the server-read source; a late request must not delete a replacement or a restored document.
  const sourceFile: string | null = doc.file_id ?? null;
  let driveResult = sourceFile ? 'unchanged' : 'no_file';
  const recheckSource = async () => {
    try {
      const current = await db(`app_documents?id=eq.${enc(documentId)}&select=id,workspace_id,file_id,deleted_at&limit=1`);
      if (current?.[0]?.id !== doc.id || current[0].workspace_id !== workspaceId || (current[0].file_id ?? null) !== sourceFile || !inTrash(current[0])) {
        throw fail('자료가 그사이 바뀌었습니다. 다시 확인해 주세요.', 'DOCUMENT_CHANGED');
      }
      await assertOwner(db, userId, workspaceId);
    } catch (e) {
      throw Object.assign(e instanceof Error ? e : new Error('자료의 현재 상태를 확인하지 못했습니다.'), { drive_result: driveResult });
    }
  };

  let preserved = false, reason = 'ordinary_library', missing = false, trashed = false;
  if (sourceFile && isLinkedOriginal(doc)) {
    preserved = true; reason = 'linked_original';
  } else if (sourceFile) {
    const used = await usedElsewhere(db, workspaceId, documentId, sourceFile);
    if (used) {
      preserved = true; reason = used;
    } else {
      const origin = await inspectBasketOriginal({ userId, workspaceId, fileId: sourceFile }, {
        readPage: (path, start, end) => db(path, { prefer: 'count=exact', range: [start, end] }),
        driveToken: deps.driveToken, fetch: deps.fetch,
      });
      preserved = origin.preserveDrive; reason = origin.reason; missing = origin.missing === true; trashed = origin.trashed === true;
    }
  }
  // CAL-일정첨부 요청 6번(S59-23): '자료실 › 일정 첨부' 폴더의 원본은 자료 행만 지우고 Drive 원본은 둔다. 그 파일을 쓰는 Google 일정이 있는지는
  // 서버가 다 알 수 없으므로 되돌리기 어려운 쪽을 피한다. 확인하지 못하면 아무것도 바꾸지 않고 멈춘다.
  if (sourceFile && !preserved && !missing && !trashed) {
    try {
      if (await eventFolderOrigin({ rest: (path: string) => db(path) }, workspaceId, sourceFile, deps.driveToken, { fetch: deps.fetch }) === 'event') {
        preserved = true; reason = 'event_attachment';
      }
    } catch {
      throw fail('일정 첨부 원본인지 확인하지 못했습니다. 삭제하지 않고 다시 확인해 주세요.', 'EVENT_ORIGIN_UNKNOWN');
    }
  }
  driveResult = preserved ? 'preserved' : missing ? 'missing' : trashed ? 'already_trashed' : driveResult;
  await recheckSource();
  if (sourceFile && !preserved && !missing && !trashed) {
    let dr: Response;
    try {
      dr = await deps.fetch(`https://www.googleapis.com/drive/v3/files/${enc(sourceFile)}`, {
        method: 'PATCH', redirect: 'error',
        headers: { Authorization: `Bearer ${await deps.driveToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      });
    } catch {
      throw fail('Google Drive 휴지통 이동 결과를 확인하지 못했습니다.', 'RESULT_UNKNOWN', { drive_result: 'unknown' });
    }
    if (!dr.ok && dr.status !== 404) throw fail('Google Drive 휴지통 이동에 실패했습니다.', 'RESULT_UNKNOWN', { drive_result: 'unknown' });
    driveResult = dr.status === 404 ? 'missing' : 'trashed';
  }
  await recheckSource();
  let tokenDeleteResult = 'not_started', documentDeleteResult = 'not_started';
  try {
    tokenDeleteResult = 'unknown';
    await db(`app_drive_download_tokens?document_id=eq.${enc(documentId)}`, { method: 'DELETE' });
    tokenDeleteResult = 'confirmed';
    const matchFile = sourceFile === null ? 'is.null' : `eq.${enc(sourceFile)}`;
    documentDeleteResult = 'unknown';
    const removed = await db(`app_documents?id=eq.${enc(documentId)}&workspace_id=eq.${enc(workspaceId)}&file_id=${matchFile}&deleted_at=not.is.null`, { method: 'DELETE', prefer: 'return=representation' });
    if (!Array.isArray(removed) || removed.length !== 1 || removed[0].id !== doc.id) throw new Error('Delete result not confirmed');
    documentDeleteResult = 'confirmed';
  } catch {
    throw fail('자료 영구 삭제 결과를 확인하지 못했습니다. 다시 삭제하지 말고 휴지통을 새로 확인해 주세요.', 'RESULT_UNKNOWN', { drive_result: driveResult, token_delete_result: tokenDeleteResult, document_delete_result: documentDeleteResult });
  }
  return { ok: true, drive_result: driveResult, drive_preserved: preserved, reason };
}
