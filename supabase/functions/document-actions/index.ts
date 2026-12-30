import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { readBoundedJson } from '../_shared/bounded-json.mjs';
import { createHwpEdit, HwpEditError, restFolderStore } from '../_shared/hwp-edit.ts';
import { createDocumentText } from '../_shared/document-text.ts';
import { pdfText } from '../_shared/pdf-text.mjs';
import { AgreementError, agreementSplit } from './agreement-run.mjs';
import { renameFile } from './file-rename.ts';
import { trashFile, restoreFile } from './file-trash.ts';
import { sendDevInbox, readDevMade } from './dev-inbox.ts';
import { briefAction } from './brief.ts';
import { BriefError } from './brief-run.mjs';
// 이용자 기능 줄이기(이슈 #5071): 동작 표·판정은 _shared/slim-gate.mjs 한 곳.
import { createSlimGate, slimAttachedDocument, SLIM_CODE, SLIM_MESSAGE, SLIM_STATUS } from '../_shared/slim-gate.mjs';
import { withWebCors } from "../_shared/web-cors.ts";
import { callerOwnerWorkspace, WorkspaceDriveError, workspaceDriveToken } from '../_shared/workspace-drive-token.ts';
import { safeErrorLog, safeErrorMessage } from "../_shared/safe-error.ts";
import { calendarAccessToken, CalendarTokenError } from '../_shared/google-calendar-token.ts';
import { purgeDocument } from '../_shared/document-purge.ts';
import { EventAttachError, eventFolderOrigin, findEventAttachment, isEventRef } from '../_shared/event-attach-file.ts';

const SB = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY') || '';

const cors = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Web2-Hwp',
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
});

async function db(path: string, opts: { method?: string; body?: unknown; prefer?: string; range?: [number, number] } = {}) {
  const headers: Record<string, string> = {
    apikey: SERVICE,
    Authorization: `Bearer ${SERVICE}`,
    'Content-Type': 'application/json',
  };
  if (opts.prefer) headers.Prefer = opts.prefer;
  if (opts.range) { headers.Range = opts.range.join('-'); headers['Range-Unit'] = 'items'; }
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  if (opts.range && path.startsWith('app_notes?')) {
    const data = await readBoundedJson(r);
    if (!r.ok) throw new Error('DB 요청 실패');
    return { rows: data, contentRange: r.headers.get('Content-Range') };
  }
  const text = await r.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) throw new Error(data?.message || data?.hint || data?.details || `DB 요청 실패 ${r.status}`);
  return opts.range ? { rows: data, contentRange: r.headers.get('Content-Range') } : data;
}

async function getUser(req: Request) {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) throw new Error('로그인이 필요합니다.');
  const r = await fetch(`${SB}/auth/v1/user`, {
    headers: { apikey: SERVICE, Authorization: `Bearer ${token}` },
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data?.id) throw new Error('로그인 세션을 확인할 수 없습니다.');
  if (isDelegatedToken(token)) throw new Error('로그인 세션을 확인할 수 없습니다.');
  return data;
}

// MULTI ②-2: Drive 토큰은 부른 사람(로그인)의 owner 작업공간(정확히 1개) 연결만(_shared/workspace-drive-token.ts). id=1의 갱신 열쇠는 읽지 않는다.
// expectedWorkspace를 주면(자료·메모 행의 작업공간) 그것이 본인 작업공간과 같을 때만. 요청마다 새로 만들고(모듈 전역 상태 없음), 한 요청 안에서만 토큰을 재사용한다.
function driveTokenFor(userId: string, expectedWorkspace?: string) {
  let pending: Promise<string> | null = null;
  return () => pending ??= (async () => {
    const reader = { rest: (path: string) => db(path) };
    const own = await callerOwnerWorkspace(reader, userId);
    if (!own || (expectedWorkspace !== undefined && own !== expectedWorkspace)) {
      throw Object.assign(new Error('워크스페이스 소유자 권한이 필요합니다.'), { code: 'FORBIDDEN' });
    }
    try {
      return await workspaceDriveToken(reader, own, { fetch, log: code => console.error('document-actions drive_token failed', { code }) });
    } catch (e) {
      if (e instanceof WorkspaceDriveError && e.code === 'drive_not_connected') {
        throw Object.assign(new Error('Google Drive가 아직 연결되지 않았어요. 자료실에서 Drive를 연결해 주세요.'), { code: 'DRIVE_NOT_CONNECTED' });
      }
      // SEC-정리묶음: Google 원문은 서버 로그에만. 화면은 이 글(토큰 갱신 실패 판정 글)만 받는다.
      throw new Error('Google Drive 토큰 갱신에 실패했습니다.');
    }
  })();
}


// ATT-이름고치기: 이름 바꾸기의 DB 읽기·쓰기는 내 로그인 토큰으로(RLS 소유자 정책). 서버 키는 쓰지 않는다.
function userDbFor(token: string) {
  return async (path: string, opts: { method?: string; body?: unknown; prefer?: string } = {}) => {
    if (!ANON) throw Object.assign(new Error('서버 설정을 확인하지 못했습니다.'), { code: 'CONFIG_MISSING' });
    const headers: Record<string, string> = { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    if (opts.prefer) headers.Prefer = opts.prefer;
    const r = await fetch(`${SB}/rest/v1/${path}`, { method: opts.method || 'GET', headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const text = await r.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!r.ok) throw Object.assign(new Error(`DB 요청 실패 ${r.status}`), { status: r.status });
    return data;
  };
}

const fail = (message: string, code: string) => Object.assign(new Error(message), { code });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRIVE_ID = /^[A-Za-z0-9_-]{1,255}$/;

async function assertDeleteAccess(userId: string, doc: any) {
  const members = await db(`app_workspace_members?workspace_id=eq.${encodeURIComponent(doc.workspace_id)}&user_id=eq.${encodeURIComponent(userId)}&select=role&limit=1`);
  if (members?.[0]?.role !== 'owner') {
    throw new Error('워크스페이스 소유자 권한이 필요합니다.');
  }
}

// TRASH-자료실자료 ②(요청 #3636, 설계 docs/design/library-document-trash.md): 자료 [삭제]는 휴지통으로 = deleted_at만 채운다.
// 행·연결·폴더 칸·브리핑과 Drive 원본은 그대로(되살리기 = app_trash_restore('document')). 파일까지 지우는 것은 영구 삭제(purge)와 30일 자동 비우기뿐이다.
// 부른 사람의 owner 작업공간은 서버가 auth 사용자로 찾고(화면이 보낸 작업공간 값은 받지 않음) 그 작업공간의 자료만 표시한다.
// 이미 휴지통인 자료는 성공으로 본다(다시 눌러도 영구 삭제되지 않음). 이미 내준 내려받기 열쇠는 함께 지운다.
// 답의 drive_result·reason은 앞 화면(휴지통을 모르는 판)도 사실대로 안내하는 값이다: '목록에서 뺐어요. 드라이브 원본은 그대로 뒀어요.'
const DOCUMENTS_MAX = 50, PURGE_PARALLEL = 6;
const TRASHED = { trashed: true, drive_result: 'preserved', drive_preserved: true, reason: 'linked_original' };
const unknownTrash = () => fail('휴지통으로 옮겼는지 확인하지 못했습니다. 목록을 새로 확인해 주세요.', 'RESULT_UNKNOWN');
async function trashDocuments(userId: string, ids: string[]) {
  const own = await callerOwnerWorkspace({ rest: (path: string) => db(path) }, userId);
  if (!own) throw fail('워크스페이스 소유자 권한이 필요합니다.', 'FORBIDDEN');
  const list = ids.map(encodeURIComponent).join(',');
  const rows = await db(`app_documents?id=in.(${list})&select=id,workspace_id,deleted_at&limit=${ids.length}`);
  if (!Array.isArray(rows)) throw fail('자료를 확인하지 못했습니다.', 'LOOKUP_FAILED');
  const found = new Map<string, any>(rows.map((r: any) => [String(r?.id), r]));
  const live = ids.filter(id => { const r = found.get(id); return r && r.workspace_id === own && !r.deleted_at; });
  const done = new Set<string>(ids.filter(id => { const r = found.get(id); return r && r.workspace_id === own && r.deleted_at; }));
  let unknown = false;
  if (live.length) {
    const mine = `id=in.(${live.map(encodeURIComponent).join(',')})&workspace_id=eq.${encodeURIComponent(own)}`;
    try {
      const marked = await db(`app_documents?${mine}&deleted_at=is.null&select=id`, { method: 'PATCH', prefer: 'return=representation', body: { deleted_at: new Date().toISOString() } });
      if (!Array.isArray(marked)) throw unknownTrash();
      for (const r of marked) done.add(String(r?.id));
    } catch { unknown = true; }
    if (done.size) {
      try { await db(`app_drive_download_tokens?document_id=in.(${[...done].map(encodeURIComponent).join(',')})`, { method: 'DELETE' }); }
      catch { console.error('document-actions trash token cleanup failed'); } // 열쇠는 짧게 살고 내려받기 때 자료를 다시 확인한다 — 휴지통 넣기는 이미 됐다
    }
  }
  return ids.map(id => {
    if (done.has(id)) return { id, ok: true, ...TRASHED };
    const r = found.get(id);
    return { id, ok: false, code: !r ? 'NOT_FOUND' : r.workspace_id !== own ? 'FORBIDDEN' : unknown ? 'RESULT_UNKNOWN' : 'DOCUMENT_CHANGED' };
  });
}
async function trashOne(userId: string, documentId: string) {
  const [r] = await trashDocuments(userId, [documentId]);
  if (r.ok) return r;
  const code = (r as { code: string }).code;
  if (code === 'NOT_FOUND') throw fail('파일을 찾을 수 없습니다.', code);
  if (code === 'FORBIDDEN') throw fail('워크스페이스 소유자 권한이 필요합니다.', code);
  if (code === 'DOCUMENT_CHANGED') throw fail('자료가 그사이 바뀌었습니다. 다시 확인해 주세요.', code);
  throw unknownTrash();
}
function documentIds(body: any): string[] {
  const raw = body?.document_ids;
  if (!Array.isArray(raw) || !raw.length || raw.length > DOCUMENTS_MAX || raw.some(v => typeof v !== 'string' || !UUID.test(v)) || new Set(raw).size !== raw.length) {
    throw fail('지울 자료 목록을 확인하지 못했습니다.', 'INVALID_REQUEST');
  }
  return raw;
}
async function deleteMany(userId: string, body: any) {
  return { ok: true, stopped: false, results: await trashDocuments(userId, documentIds(body)) };
}

// 영구 삭제(action 'purge', {document_ids}): 휴지통에 든 자료만. 자료마다 공용 _shared/document-purge.ts(원본 판정 → Drive 휴지통 → 자료 행)를 돌린다.
// 한 요청에 DOCUMENTS_MAX개까지, 동시에 PURGE_PARALLEL개씩. Drive 토큰은 한 요청에서 한 번만 받는다.
// Drive 연결 문제(토큰 갱신 실패·연결 없음)면 남은 것은 손대지 않고 SKIPPED로 돌려준다(stopped). 결과는 자료마다 {id, ok, ...}.
const driveAuthFailure = (e: any) => e?.code === 'DRIVE_NOT_CONNECTED' || /Google Drive 토큰 갱신/.test(String(e?.message || ''));
async function purgeMany(userId: string, body: any) {
  const ids = documentIds(body);
  const own = await callerOwnerWorkspace({ rest: (path: string) => db(path) }, userId);
  if (!own) throw fail('워크스페이스 소유자 권한이 필요합니다.', 'FORBIDDEN');
  // 토큰을 못 받은 까닭은 원본 판정이 다른 오류로 감싸므로 따로 적어 둔다(묶음을 멈출지 정함).
  let tokenError: unknown;
  const inner = driveTokenFor(userId, own);
  const deps = { db, fetch, driveToken: () => inner().catch(e => { tokenError ??= e; throw e; }) };
  const results: Record<string, unknown>[] = new Array(ids.length);
  let next = 0, stopped = false;
  const work = async () => {
    while (next < ids.length) {
      const i = next++, id = ids[i];
      if (stopped) { results[i] = { id, ok: false, code: 'SKIPPED' }; continue; }
      try {
        const r = await purgeDocument({ userId, workspaceId: own, documentId: id }, deps);
        results[i] = { id, ok: true, drive_result: r.drive_result, drive_preserved: r.drive_preserved, reason: r.reason };
      } catch (e) {
        const auth = driveAuthFailure(e) || driveAuthFailure(tokenError);
        if (auth) stopped = true;
        const code = auth ? 'DRIVE_AUTH' : typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'FAILED';
        const phases = ['drive_result', 'token_delete_result', 'document_delete_result'].filter(k => typeof (e as Record<string, unknown>)?.[k] === 'string');
        results[i] = { id, ok: false, code, ...Object.fromEntries(phases.map(k => [k, (e as Record<string, unknown>)[k]])) };
        console.error('document-actions purge item failed', { code });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PURGE_PARALLEL, ids.length) }, work));
  return { ok: true, stopped, results };
}

// BASKET-4b-1 B: register a basket note attachment in the library as a second
// reference to the same Drive file. No copy, move or upload: deleting either side
// later keeps the original (inspectBasketOriginal in _shared/document-purge.ts, basket note-delete).
// No unique index on app_documents.file_id exists, so the duplicate check is a
// read before the write; the caller holds one request per attachment.
// meetingId를 주면 그 사업 보고에 이은 자료만 본다(CAL-일정첨부 6번: 같은 원본도 보고마다 자료 행 하나).
async function registeredDocument(workspaceId: string, fileId: string, meetingId?: string) {
  const inMeeting = meetingId ? `&meeting_id=eq.${encodeURIComponent(meetingId)}` : '';
  const rows = await db(`app_documents?workspace_id=eq.${encodeURIComponent(workspaceId)}&file_id=eq.${encodeURIComponent(fileId)}${inMeeting}&select=id,title,deleted_at&order=deleted_at.desc.nullsfirst,created_at.asc&limit=1`);
  if (!Array.isArray(rows)) throw fail('자료실 등록 여부를 확인하지 못했습니다.', 'LOOKUP_FAILED');
  // TRASH-자료실자료 ②(설계 3-1): 살아 있는 자료가 먼저다(nullsfirst). 휴지통에만 있으면 새로 만들지 않고 되살리라고 알린다(되살린 뒤 같은 자료가 둘이 되지 않게).
  if (rows[0]?.deleted_at) throw fail('같은 자료가 휴지통에 있어요. 휴지통에서 되살려 주세요.', 'DOCUMENT_IN_TRASH');
  return rows[0] ? { id: String(rows[0].id), title: String(rows[0].title ?? '') } : null;
}

// TRASH-다른삭제 5단계: 서버 키(service_role)는 RLS(휴지통 숨김 정책)를 건너뛰므로 노트 id로 직접 읽을 때는 휴지통 노트(deleted_at 있음)를 뺀다.
// DB 적용 전에는 app_notes에 deleted_at 칸이 없어 PostgREST가 "column app_notes.deleted_at does not exist"(42703)로 거절한다.
// 그 거절이면 거르기 없이 한 번 더 읽는다(그때는 휴지통 행이 있을 수 없다). 다른 오류는 그대로 던진다. (같은 규칙의 짝: _shared/hwp-edit.ts readLiveNoteRows)
async function readLiveNoteRows(path: string) {
  try {
    return await db(`${path}&deleted_at=is.null`);
  } catch (error) {
    const text = String((error as { message?: unknown } | null)?.message ?? '');
    if (!/deleted_at/.test(text) || !/does not exist|42703/i.test(text)) throw error;
    return await db(path);
  }
}

type Attachment = { drive_file_id?: unknown; file_name?: unknown; mime_type?: unknown; size_bytes?: unknown };

async function registerBasketAttachment(userId: string, body: { note_id?: unknown; drive_file_id?: unknown }) {
  const noteId = String(body?.note_id || ''), fileId = String(body?.drive_file_id || '');
  if (!UUID.test(noteId) || !DRIVE_ID.test(fileId)) throw fail('보낼 바구니 첨부를 확인할 수 없습니다.', 'INVALID_REQUEST');
  // Workspace, file name, type and size come from the server-read note, never the client.
  // TRASH-다른삭제 5단계: 서버 키는 RLS를 건너뛰므로 휴지통 노트의 첨부는 자료로 등록하지 않는다(DB 적용 전 칸이 없을 때는 거르기 없이 읽는다).
  const notes = await readLiveNoteRows(`app_notes?id=eq.${encodeURIComponent(noteId)}&select=id,workspace_id,attachments&limit=1`);
  const note = notes?.[0];
  if (!note || note.id !== noteId || typeof note.workspace_id !== 'string') throw fail('메모를 찾을 수 없습니다.', 'NOTE_NOT_FOUND');
  await assertDeleteAccess(userId, note);
  const workspaceId = note.workspace_id;
  const attachment: Attachment | undefined = Array.isArray(note.attachments)
    ? note.attachments.find((a: unknown) => !!a && typeof a === 'object' && (a as Attachment).drive_file_id === fileId)
    : undefined;
  if (!attachment) throw fail('이 메모의 첨부가 아닙니다.', 'ATTACHMENT_NOT_FOUND');
  const existing = await registeredDocument(workspaceId, fileId);
  if (existing) return { ok: true, result: 'exists', document: existing };
  return await registerDriveDocument(userId, workspaceId, fileId, attachment, '바구니 메모 첨부에서 등록(같은 Drive 원본)');
}

// BASKET-4b-1 B 등록의 뒷부분(FILES-자료실로보내기도 같이 씀): 그 작업공간 Drive 연결로 원본을 다시 읽어(내 소유·휴지통 아님) 같은 Drive 원본을
// 가리키는 자료 행 하나를 만든다. 복사·이동·올리기 없음. 이름·종류·크기는 known(서버가 읽은 값)이 먼저, 없으면 Drive 값.
type KnownFile = { file_name?: unknown; mime_type?: unknown; size_bytes?: unknown };
// place(CAL-일정첨부 6번): 서버가 읽은 사업 보고에 바로 잇는 자료(meeting_id·사업영역·종류·날짜). 없으면 지금처럼 자료실 자료 하나(이어진 곳 없음).
type DocLink = { meeting_id: string; project_id: string | null; category: string; document_date: string | null };
async function registerDriveDocument(userId: string, workspaceId: string, fileId: string, known: KnownFile, note: string, place?: DocLink, getToken?: () => Promise<string>) {
  const token = await (getToken ?? driveTokenFor(userId, workspaceId))();
  let r: Response;
  try {
    r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,webViewLink,trashed,ownedByMe`, {
      headers: { Authorization: `Bearer ${token}` }, redirect: 'error',
    });
  } catch {
    throw fail('Google Drive 원본을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'DRIVE_UNAVAILABLE');
  }
  if (r.status === 404) throw fail('Drive 원본을 찾을 수 없습니다.', 'DRIVE_FILE_MISSING');
  if (!r.ok) throw fail('Google Drive 원본을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'DRIVE_UNAVAILABLE');
  const file = await r.json().catch(() => null);
  if (!file || file.id !== fileId || file.ownedByMe !== true || typeof file.trashed !== 'boolean') throw fail('Drive 원본을 확인하지 못했습니다.', 'DRIVE_FILE_INVALID');
  if (file.trashed) throw fail('Drive 원본이 휴지통에 있어 보내지 않았습니다.', 'DRIVE_FILE_TRASHED');

  const fileName = typeof known.file_name === 'string' && known.file_name.trim() ? known.file_name.trim().slice(0, 255) : String(file.name || '첨부').slice(0, 255);
  const title = fileName.replace(/\.[^.]+$/, '').trim() || fileName;
  const size = typeof known.size_bytes === 'number' && Number.isSafeInteger(known.size_bytes) && known.size_bytes >= 0 ? known.size_bytes : (Number.isSafeInteger(Number(file.size)) ? Number(file.size) : null);
  const link = typeof file.webViewLink === 'string' && file.webViewLink.startsWith('https://') ? file.webViewLink : `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
  const row = {
    workspace_id: workspaceId, project_id: place?.project_id ?? null, meeting_id: place?.meeting_id ?? null, title, category: place?.category || '기타', source: null, document_date: place?.document_date ?? null, description: null, tags: [],
    drive_url: link, file_id: fileId, file_name: fileName,
    mime_type: typeof known.mime_type === 'string' && known.mime_type ? known.mime_type : String(file.mimeType || 'application/octet-stream'),
    file_size: size, visibility: 'private', uploaded_by: userId, auto_classified: false,
    classification_note: note,
  };
  // Re-check right before the write to narrow the window of a parallel send.
  const again = await registeredDocument(workspaceId, fileId, place?.meeting_id);
  if (again) return { ok: true, result: 'exists', document: again };
  const unknown = () => fail('자료실 등록 결과를 확인하지 못했습니다. 다시 보내지 말고 자료실 목록을 먼저 확인해 주세요.', 'RESULT_UNKNOWN');
  let w: Response;
  try {
    w = await fetch(`${SB}/rest/v1/app_documents?select=id,title,workspace_id,file_id`, {
      method: 'POST',
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(row),
    });
  } catch {
    throw unknown();
  }
  // A 5xx or a lost/odd body may still have committed; never send again from here.
  if (w.status >= 500) throw unknown();
  if (!w.ok) throw fail('자료실에 등록하지 못했습니다.', 'REGISTER_REJECTED');
  const created = await w.json().catch(() => null);
  if (!Array.isArray(created) || created.length !== 1 || created[0]?.file_id !== fileId || created[0]?.workspace_id !== workspaceId || typeof created[0]?.id !== 'string') throw unknown();
  return { ok: true, result: 'created', document: { id: created[0].id, title: String(created[0].title ?? title) } };
}

// FILES-자료실로보내기(S52-26, 사용자 11/07 11:41 '(가) 연결만'): [파일]의 구글 드라이브 파일을 사본 없이 자료실 자료로 연결한다.
// 작업공간은 부른 사람의 owner 작업공간 하나(화면 값 믿지 않음). 그 파일은 그 작업공간의 [파일] 색인(app_cloud_items, 서버만 씀)에
// 구글(gd)·파일(폴더 아님)·휴지통 아님으로 있어야 하고, 등록은 그 작업공간 Drive 연결로 원본을 다시 읽은 뒤(registerDriveDocument:
// 내 소유·휴지통 아님) 한다. 다른 작업공간의 색인·Drive 연결은 읽지도 쓰지도 않는다. 이미 같은 원본 자료가 있으면 새로 만들지 않는다(exists).
// 이름·종류·크기는 색인 값. 제목·분류·사업영역 등은 화면이 그 뒤 자기 로그인(owner RLS)으로 고친다(자료실 [정보 수정]과 같은 길).
async function registerDriveFile(userId: string, body: { drive_file_id?: unknown }) {
  const fileId = String(body?.drive_file_id || '');
  if (!DRIVE_ID.test(fileId)) throw fail('보낼 구글 드라이브 파일을 확인할 수 없습니다.', 'INVALID_REQUEST');
  const own = await callerOwnerWorkspace({ rest: (path: string) => db(path) }, userId);
  if (!own) throw fail('워크스페이스 소유자 권한이 필요합니다.', 'FORBIDDEN');
  const rows = await db(`app_cloud_items?workspace_id=eq.${encodeURIComponent(own)}&source=eq.gd&item_id=eq.${encodeURIComponent(fileId)}&select=item_id,name,is_folder,mime,size_bytes,trashed&limit=1`);
  const item = Array.isArray(rows) ? rows[0] : null;
  if (!item || item.item_id !== fileId || item.is_folder !== false || item.trashed !== false) throw fail('[파일]의 구글 드라이브 파일이 아닙니다.', 'FILE_NOT_FOUND');
  const existing = await registeredDocument(own, fileId);
  if (existing) return { ok: true, result: 'exists', document: existing };
  return await registerDriveDocument(userId, own, fileId, { file_name: item.name, mime_type: item.mime, size_bytes: Number.isSafeInteger(Number(item.size_bytes)) && item.size_bytes != null ? Number(item.size_bytes) : undefined }, '[파일]의 구글 드라이브에서 연결(같은 Drive 원본)');
}

// CAL-일정첨부 요청 6번 '사업 보고로 넘기기'(S59-23, 설계 docs/design/event-attach.md 5절, 시안 ③): 사업 보고 쓰기 창에서 고른
// '일정에 붙인 사진'을 같은 Drive 원본을 가리키는 자료 행으로 그 사업 보고에 잇는다. 올리기·복사·옮기기 없음(registerDriveDocument).
// - 사업 보고·작업공간은 서버가 읽은 값(휴지통 아님 + 부른 사람의 owner 작업공간과 같음). 화면이 보낸 작업공간·이름·형식은 쓰지 않는다.
// - 그 파일이 지금 그 일정의 사진 첨부인지는 부른 사람 자기 캘린더 토큰으로 일정을 다시 읽어 확인한다(_shared/event-attach-file.ts).
// - 이 작업공간 '자료실 › 일정 첨부' 폴더의 원본만 넘긴다. 그래야 사업 보고에서 그 자료를 지울 때 'Drive 원본은 둔다'(_shared/document-purge.ts)가 늘 맞는다.
// - 같은 보고에 같은 원본 자료가 이미 있으면 새로 만들지 않는다(exists). 종류·날짜는 화면이 고른 값(모양만 확인, 없으면 '기타'·빈 값).
const EVENT_PHOTO_NOTE = '일정에 붙인 사진에서 기록으로(같은 Drive 원본)';
const CATEGORY_TEXT = /^[^\u0000-\u001f\u007f]{1,60}$/;
const DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;
const CALENDAR_TEXT: Record<string, [string, string]> = {
  calendar_not_connected: ['CALENDAR_NOT_CONNECTED', 'Google 캘린더가 연결되지 않았습니다.'],
  calendar_auth: ['CALENDAR_AUTH', 'Google 캘린더 연결을 다시 해 주세요.'],
  calendar_unavailable: ['CALENDAR_UNAVAILABLE', 'Google 캘린더를 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'],
  calendar_token_failed: ['CALENDAR_UNAVAILABLE', 'Google 캘린더를 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'],
  event_not_found: ['EVENT_NOT_FOUND', 'Google 일정을 찾을 수 없습니다.'],
  attachment_not_found: ['ATTACHMENT_NOT_FOUND', '이 일정에 붙어 있지 않은 사진입니다.'],
  not_photo: ['NOT_PHOTO', '사진만 기록에 넣을 수 있습니다.'],
  invalid_request: ['INVALID_REQUEST', '넣을 사진을 확인할 수 없습니다.'],
};
const calendarFail = (e: unknown) => {
  const known = (e instanceof CalendarTokenError || e instanceof EventAttachError) ? CALENDAR_TEXT[e.code] : undefined;
  const [code, message] = known ?? CALENDAR_TEXT.calendar_unavailable;
  return fail(message, code);
};
async function linkEventPhoto(userId: string, body: Record<string, unknown>) {
  const meetingId = String(body?.meeting_id || '').toLowerCase(), fileId = String(body?.drive_file_id || '');
  const calendarId = String(body?.calendar_id ?? 'primary'), eventId = String(body?.event_id || '');
  if (!UUID.test(meetingId) || !DRIVE_ID.test(fileId) || !isEventRef(calendarId, eventId)) throw fail('넣을 사진을 확인할 수 없습니다.', 'INVALID_REQUEST');
  const category = body?.category == null || body.category === '' ? '기타' : String(body.category).trim();
  const day = body?.document_date == null || body.document_date === '' ? null : String(body.document_date);
  const dayOk = (d: string) => { const t = Date.parse(d + 'T00:00:00Z'); return DAY_TEXT.test(d) && Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d; };
  if (!CATEGORY_TEXT.test(category) || (day !== null && !dayOk(day))) {
    throw fail('넣을 사진을 확인할 수 없습니다.', 'INVALID_REQUEST');
  }
  // TRASH-Edge거르기2와 같게 휴지통 사업 보고에는 잇지 않는다.
  const rows = await db(`app_meetings?id=eq.${encodeURIComponent(meetingId)}&deleted_at=is.null&select=id,workspace_id,project_id,business_area_id&limit=1`);
  const meeting = Array.isArray(rows) ? rows[0] : null;
  if (!meeting || meeting.id !== meetingId || typeof meeting.workspace_id !== 'string') throw fail('그 기록을 찾을 수 없습니다.', 'MEETING_NOT_FOUND');
  const own = await callerOwnerWorkspace({ rest: (path: string) => db(path) }, userId);
  if (!own || own !== meeting.workspace_id) throw fail('워크스페이스 소유자 권한이 필요합니다.', 'FORBIDDEN');
  try {
    const calendar = await calendarAccessToken({ rest: (path: string) => db(path) }, userId, { fetch, log: code => console.error('document-actions calendar_token failed', { code }) });
    await findEventAttachment({ calendarId, eventId, fileId }, calendar, { fetch });
  } catch (e) {
    throw calendarFail(e);
  }
  const getToken = driveTokenFor(userId, own);
  let where: 'event' | 'other' | 'missing';
  try {
    where = await eventFolderOrigin({ rest: (path: string) => db(path) }, own, fileId, getToken, { fetch });
  } catch (e) {
    if (e instanceof EventAttachError) throw fail('일정 첨부 원본인지 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'EVENT_ORIGIN_UNKNOWN');
    throw e;
  }
  if (where === 'missing') throw fail('Drive 원본을 찾을 수 없습니다.', 'DRIVE_FILE_MISSING');
  if (where !== 'event') throw fail('일정 창에서 붙인 사진만 기록에 넣을 수 있습니다.', 'NOT_EVENT_FILE');
  const existing = await registeredDocument(own, fileId, meetingId);
  if (existing) return { ok: true, result: 'exists', document: existing };
  const projectId = typeof meeting.business_area_id === 'string' && meeting.business_area_id ? meeting.business_area_id : typeof meeting.project_id === 'string' && meeting.project_id ? meeting.project_id : null;
  return await registerDriveDocument(userId, own, fileId, {}, EVENT_PHOTO_NOTE, { meeting_id: meetingId, project_id: projectId, category, document_date: day }, getToken);
}

// HWP-편집기 2단계: open an HWP/HWPX library document or basket attachment in the
// editor and overwrite an HWP original (../_shared/hwp-edit.ts). Saving as a new
// file goes through the existing library-files / basket-files uploads.
// MULTI ②-2: Drive 토큰이 부른 사람의 작업공간 연결이어야 하므로 요청마다 만든다.
// DRVFIX: 편집 백업 폴더 id 저장·잠금(서버 키 REST, 작업공간은 hwp-edit가 서버에서 읽은 자료 행의 것만).
// 처음 쓸 때 만든다(편집 백업이 필요할 때만).
let folderRest: ReturnType<typeof restFolderStore> | null = null;
const rest = () => folderRest ?? (folderRest = restFolderStore({ url: SB, key: SERVICE }));
const folderStore = {
  get: (ws: string, column: string) => rest().get(ws, column),
  save: (ws: string, column: string, id: string) => rest().save(ws, column, id),
  lock: (ws: string, key: string, seconds: number) => rest().lock(ws, key, seconds),
  unlock: (ws: string, key: string, ticket: string) => rest().unlock(ws, key, ticket),
};
const hwpEditFor = (userId: string) => createHwpEdit({ db: path => db(path), driveToken: driveTokenFor(userId), assertOwner: assertDeleteAccess, fetch, folderStore });
function hwpFailure(e: unknown) {
  const known = e instanceof HwpEditError;
  const backup = (e as { backup?: unknown })?.backup;
  if (!known) console.error('document-actions hwp failed', safeErrorLog(e));
  // Anything not classified happened before a Drive write: a refusal that changed nothing.
  return json({ error: safeErrorMessage(e), code: known ? e.code : 'HWP_REFUSED', ...(backup ? { backup } : {}) }, known ? e.status : 400);
}

// LIB-AI자동분류: 자료 파일의 본문 글자 앞부분을 읽어 이미 있는 app_documents.extracted_text 칸에 둔다(../_shared/document-text.ts).
// 자료·업무공간·Drive 파일 ID는 서버가 DB에서 읽는다(화면 값 믿지 않음). 원본 Drive 파일은 읽기만 한다(이름·위치 그대로).
// 글자는 화면에 돌려주지 않는다(상태만). 이미 읽은 자료는 다시 읽지 않는다. AI는 부르지 않는다(ai-assist가 이 칸을 읽음).
// MULTI ②-2: 자료 행의 작업공간(본인 owner 확인됨)의 Drive 연결로만 읽는다. 요청마다 만든다.
// S67-33: HWP(구형)는 document-text가 자체 읽기(_shared/hwp-text.mjs, 섹션을 흘려 풀기)로 읽는다.
// S67-28의 npm:@ssabrojs/hwpxjs hwpToText는 작은 HWP에서도 Edge 메모리 한도를 넘겨 함수가 죽어 이 함수에서는 쓰지 않는다.
const textReader = (userId: string, workspaceId: string) => createDocumentText({ driveToken: driveTokenFor(userId, workspaceId), fetch, log: code => console.error(JSON.stringify({ fn: 'document-actions', code })) });
async function readDocumentText(userId: string, body: { document_id?: unknown }) {
  const id = String(body?.document_id || '').toLowerCase();
  if (!UUID.test(id)) throw fail('자료를 확인할 수 없습니다.', 'INVALID_REQUEST');
  // TRASH-자료실자료 ①: 휴지통 자료는 글자를 읽지 않는다(서버 키는 숨김 정책을 건너뛰므로 직접 거른다).
  const rows = await db(`app_documents?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=id,workspace_id,file_id,file_name,mime_type,file_size,extraction_status&limit=1`);
  const doc = rows?.[0];
  if (!doc || doc.id !== id || typeof doc.workspace_id !== 'string') throw fail('자료를 찾을 수 없습니다.', 'DOCUMENT_NOT_FOUND');
  try { await assertDeleteAccess(userId, doc); } catch { throw fail('워크스페이스 소유자 권한이 필요합니다.', 'FORBIDDEN'); }
  if (doc.extraction_status === 'ready') return { ok: true, status: 'ready', reason: 'cached' };
  const result = await textReader(userId, doc.workspace_id).extract({
    fileId: typeof doc.file_id === 'string' ? doc.file_id : '', name: String(doc.file_name || ''), mime: String(doc.mime_type || ''),
    size: Number.isSafeInteger(doc.file_size) ? doc.file_size : null,
  });
  const status = result.source === 'content' ? 'ready' : 'error';
  await db(`app_documents?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(doc.workspace_id)}`, {
    method: 'PATCH', prefer: 'return=minimal',
    body: { extracted_text: result.text || null, extraction_status: status, extraction_error: status === 'ready' ? null : result.reason, extracted_at: new Date().toISOString() },
  });
  return { ok: true, status, reason: result.reason };
}

// ---- 이용자 기능 줄이기(이슈 #5071, docs/design/slim-users.md 3-2) ----
// 요청 하나에 문 하나. 작업공간은 부른 사람의 owner 작업공간(서버가 정함), 판정은 서버 허용 표(app_workspace_is_full, 서버 키·읽기만).
// keep 동작은 판정을 읽지 않는다. full 동작과 split 동작의 '업무 자료 줄'은 Drive·DB 쓰기 전에 403 feature_off. 못 읽으면 닫힌 쪽.
function slimGateFor(userId: string) {
  let own: Promise<string | null> | null = null;
  const workspace = () => own ??= callerOwnerWorkspace({ rest: (path: string) => db(path) }, userId);
  const gate = createSlimGate('document-actions', async () => {
    const ws = await workspace();
    return ws ? await db('rpc/app_workspace_is_full', { method: 'POST', body: { p_workspace: ws } }) : false;
  });
  // 남기는 기록에 붙은 자료 줄인가: 모두 내 작업공간 자료이고, 줄마다 사업 보고·사업·조직에 이어졌거나 내 노트가 그 파일을 가리킨다.
  // (지우기 보호 _shared/basket-file-origin.ts의 '노트가 가리킴'과 같은 기준 — 휴지통 노트도 센다.) 하나라도 아니면 false.
  const attached = async (ids: unknown) => {
    if (!Array.isArray(ids) || !ids.length || ids.length > DOCUMENTS_MAX || ids.some(v => typeof v !== 'string' || !UUID.test(v)) || new Set(ids).size !== ids.length) return false;
    const ws = await workspace();
    if (!ws) return false;
    const rows = await db(`app_documents?id=in.(${ids.map(encodeURIComponent).join(',')})&workspace_id=eq.${encodeURIComponent(ws)}&select=id,workspace_id,file_id,meeting_id,project_id,organization_id&limit=${ids.length}`);
    if (!Array.isArray(rows) || rows.length !== ids.length) return false;
    for (const row of rows) {
      if (row?.workspace_id !== ws) return false;
      if (slimAttachedDocument(row)) continue;
      if (typeof row?.file_id !== 'string' || !DRIVE_ID.test(row.file_id)) return false;
      const notes = await db(`app_notes?workspace_id=eq.${encodeURIComponent(ws)}&attachments=cs.${encodeURIComponent(JSON.stringify([{ drive_file_id: row.file_id }]))}&select=id&limit=1`);
      if (!slimAttachedDocument(row, Array.isArray(notes) && notes.length === 1)) return false;
    }
    return true;
  };
  return { gate, attached };
}
const slimRefused = () => json({ error: SLIM_MESSAGE, code: SLIM_CODE }, SLIM_STATUS);

Deno.serve(withWebCors(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const user = await getUser(req);
    const slim = slimGateFor(user.id);
    if ((req.headers.get('content-type') || '').toLowerCase().startsWith('multipart/form-data')) {
      let form: FormData;
      try { form = await req.formData(); } catch { return json({ error: '저장 요청을 읽지 못했습니다. 아무것도 바꾸지 않았습니다.', code: 'INVALID_REQUEST' }, 400); }
      if (form.get('action') !== 'hwp-overwrite') return json({ error: 'Unknown action' }, 400);
      if (!(await slim.gate.ok('hwp-overwrite'))) return slimRefused();
      try { return json(await hwpEditFor(user.id).overwrite(user.id, form)); } catch (e) { return hwpFailure(e); }
    }
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '');
    // split 동작(자료 줄을 다루는 이름 바꾸기·휴지통·영구 삭제)은 대상 줄을 서버에서 읽어 가른다. 그 밖은 표대로(표에 없는 동작은 전체 기능만).
    if (slim.gate.verdict(action) === 'split') {
      const kept = action === 'rename-file'
        ? () => body?.target === 'document' ? slim.attached([String(body?.id || '').toLowerCase()]) : Promise.resolve(body?.target === 'note' || body?.target === 'task')
        : () => slim.attached(action === 'delete' ? [String(body?.document_id || '').toLowerCase()] : body?.document_ids);
      if (!(await slim.gate.okSplit(action, kept))) return slimRefused();
    } else if (!(await slim.gate.ok(action))) return slimRefused();
    if (action === 'hwp-open') {
      try {
        const { bytes, info } = await hwpEditFor(user.id).open(user.id, body);
        return new Response(bytes, { headers: { ...cors, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Web2-Hwp': encodeURIComponent(JSON.stringify(info)) } });
      } catch (e) { return hwpFailure(e); }
    }
    if (action === 'html-view') {
      try {
        const r = json(await hwpEditFor(user.id).openHtml(user.id, body));
        r.headers.set('Cache-Control', 'no-store');
        return r;
      } catch (e) { return hwpFailure(e); }
    }
    if (action === 'document-text') {
      try {
        return json(await readDocumentText(user.id, body));
      } catch (e) {
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'TEXT_FAILED';
        console.error('document-actions read-text failed', safeErrorLog(e));
        return json({ error: safeErrorMessage(e), code }, code === 'TEXT_FAILED' ? 503 : 400);
      }
    }
    // AGREEMENT ②(agreement-run.mjs): 합의서 파일 글을 끝까지 읽어 조항 줄로 나눠 둔다. DB는 내 로그인 열쇠로만(주인 + 운영자 기능 bargaining 정책).
    // 글은 돌려주지 않는다(상태·개수만). AI 호출 없음.
    if (action === 'agreement-split') {
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      try {
        return json(await agreementSplit(body, { userDb: userDbFor(token), extractFor: (workspaceId: string) => textReader(user.id, workspaceId), pdfText }));
      } catch (e) {
        const known = e instanceof AgreementError;
        if (!known) console.error('document-actions agreement-split failed', safeErrorLog(e));
        return json({ error: known ? e.code : 'AGREEMENT_FAILED', code: known ? e.code : 'AGREEMENT_FAILED' }, known ? e.status : 503);
      }
    }
    // BRIEF-브리핑룸(docs/design/brief-room.md 4절, brief.ts): 긴 자료 브리핑 시작·잇기. 응답은 작업 상태만(글·브리핑 내용은 화면이 표를 owner RLS로 읽음).
    if (action === 'brief-start' || action === 'brief-step') {
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
      try {
        return json(await briefAction(action, body, {
          userId: user.id, db: (path, opts = {}) => db(path, opts), userDb: userDbFor(token),
          extractFor: (workspaceId: string) => (file, opts) => textReader(user.id, workspaceId).extract(file, opts),
          env: (name: string) => Deno.env.get(name),
          waitUntil: (p) => { if (rt?.waitUntil) rt.waitUntil(p); else p.catch(() => {}); },
          continueLater: async (briefId: string) => {
            const r = await fetch(`${SB}/functions/v1/document-actions`, {
              method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'brief-step', brief_id: briefId }), signal: AbortSignal.timeout(15000),
            });
            await r.body?.cancel().catch(() => {});
          },
        }));
      } catch (e) {
        const known = e instanceof BriefError;
        if (!known) console.error('document-actions brief failed', safeErrorLog(e));
        return json({ error: known ? e.code : 'brief_unavailable', code: known ? e.code : 'brief_unavailable' }, known ? e.status : 503);
      }
    }
    if (action === 'rename-file') {
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      try {
        return json(await renameFile(body, { userDb: userDbFor(token), trashDb: (path, opts = {}) => db(path, opts), driveToken: driveTokenFor(user.id), fetch, now: Date.now }));
      } catch (e) {
        // 400: 아무것도 바꾸지 않고 거절. 503: Drive 또는 일부 줄이 바뀌었을 수 있다 — 화면이 다시 읽는다.
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'RESULT_UNKNOWN';
        console.error('document-actions rename-file failed', { code });
        const known = ['INVALID_REQUEST', 'INVALID_NAME', 'NOT_FOUND', 'ATTACHMENT_NOT_FOUND', 'DRIVE_FILE_MISSING', 'DRIVE_FORBIDDEN', 'DRIVE_NOT_OWNER', 'DRIVE_UNAVAILABLE', 'RESULT_UNKNOWN', 'CONFIG_MISSING'].includes(code);
        const message = known && e instanceof Error ? e.message : '이름 바꾸기 결과를 확인하지 못했습니다. 다시 열어 확인해 주세요.';
        return json({ error: message, code: known ? code : 'RESULT_UNKNOWN' }, code === 'RESULT_UNKNOWN' || !known || code === 'DRIVE_UNAVAILABLE' || code === 'CONFIG_MISSING' ? 503 : 400);
      }
    }
    if (action === 'trash-file' || action === 'restore-file') {
      // FILE-첨부삭제: 첨부 ⋯ [삭제]·[되돌리기]. 이름 고치기와 같은 길(내 로그인 토큰 RLS + 내 owner 작업공간 Drive 토큰, ./file-trash.ts).
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      try {
        const deps = { userDb: userDbFor(token), refDb: (path: string) => db(path), driveToken: driveTokenFor(user.id), fetch, now: Date.now };
        return json(action === 'trash-file' ? await trashFile(body, deps) : await restoreFile(body, deps));
      } catch (e) {
        // 400·409: 아무것도 바꾸지 않고 거절. 503: 일부가 바뀌었을 수 있다 — 화면이 다시 읽는다.
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'RESULT_UNKNOWN';
        console.error('document-actions ' + action + ' failed', { code });
        const known = ['INVALID_REQUEST', 'NOT_FOUND', 'ATTACHMENT_NOT_FOUND', 'NOTE_CHANGED', 'REFERENCE_UNKNOWN', 'TOO_MANY_ATTACHMENTS', 'FORBIDDEN', 'DRIVE_FILE_MISSING', 'DRIVE_FORBIDDEN', 'DRIVE_UNAVAILABLE', 'RESULT_UNKNOWN', 'CONFIG_MISSING'].includes(code);
        const message = known && e instanceof Error ? e.message : '결과를 확인하지 못했어요. 다시 열어 확인해 주세요.';
        const status = !known || ['RESULT_UNKNOWN', 'DRIVE_UNAVAILABLE', 'CONFIG_MISSING'].includes(code) ? 503 : code === 'NOTE_CHANGED' || code === 'REFERENCE_UNKNOWN' ? 409 : code === 'FORBIDDEN' ? 403 : 400;
        return json({ error: message, code: known ? code : 'RESULT_UNKNOWN' }, status);
      }
    }
    if (action === 'dev-inbox') {
      // WEEKLY-개발후보연결(S48-49): [만들기]로 보낸 개선 제안 한 건을 'Web2 요청함' 문서 끝에 더한다(./dev-inbox.ts — 로그인·owner·운영자 기능·저장값 다시 확인).
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      try {
        return json(await sendDevInbox(body, { userId: user.id, db: (path, opts = {}) => db(path, opts), userDb: userDbFor(token), driveToken: driveTokenFor(user.id), fetch, now: Date.now, docId: Deno.env.get('WEB2_DEV_INBOX_DOC_ID') }));
      } catch (e) {
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'RESULT_UNKNOWN';
        const known = ['INVALID_REQUEST', 'FORBIDDEN', 'FEATURE_REQUIRED', 'NOT_FOUND', 'NOT_ANSWERED', 'READ_FAILED', 'DOC_UNAVAILABLE', 'RESULT_UNKNOWN', 'CONFIG_MISSING'].includes(code);
        const status = known && typeof (e as { status?: unknown })?.status === 'number' ? (e as { status: number }).status : 503;
        console.error('document-actions dev-inbox failed', { code: known ? code : 'RESULT_UNKNOWN' });
        return json({ error: known && e instanceof Error ? e.message : '요청함에 더했는지 확인하지 못했습니다.', code: known ? code : 'RESULT_UNKNOWN' }, status);
      }
    }
    if (action === 'dev-made') {
      // WEEKLY-개발후보CC 2단계(S48-57): 요청함 덩어리 아래 CC가 적은 '완료 #NNN'을 서버가 읽어 그 주 만들기 제안에 made 번호를 남긴다(./dev-inbox.ts readDevMade — 같은 로그인·owner·운영자 기능 확인).
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      try {
        return json(await readDevMade(body, { userId: user.id, db: (path, opts = {}) => db(path, opts), userDb: userDbFor(token), driveToken: driveTokenFor(user.id), fetch, now: Date.now, docId: Deno.env.get('WEB2_DEV_INBOX_DOC_ID') }));
      } catch (e) {
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'RESULT_UNKNOWN';
        const known = ['INVALID_REQUEST', 'FORBIDDEN', 'FEATURE_REQUIRED', 'NOT_FOUND', 'READ_FAILED', 'DOC_UNAVAILABLE', 'WRITE_FAILED', 'CONFIG_MISSING'].includes(code);
        const status = known && typeof (e as { status?: unknown })?.status === 'number' ? (e as { status: number }).status : 503;
        console.error('document-actions dev-made failed', { code: known ? code : 'RESULT_UNKNOWN' });
        return json({ error: known && e instanceof Error ? e.message : '번호를 읽지 못했습니다.', code: known ? code : 'RESULT_UNKNOWN' }, status);
      }
    }
    if (action === 'register-drive-file') {
      try {
        return json(await registerDriveFile(user.id, body));
      } catch (e) {
        // 400: refused before any write. 503: the write may have happened (check the library first).
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : undefined;
        console.error('document-actions register-drive failed', safeErrorLog(e));
        return json({ error: safeErrorMessage(e), ...(code ? { code } : {}) }, code === 'RESULT_UNKNOWN' ? 503 : 400);
      }
    }
    if (action === 'link-event-photo') {
      // CAL-일정첨부 6번: 일정에 붙인 사진을 사업 보고 자료로 잇기(linkEventPhoto). register-drive-file과 같은 응답 규칙.
      try {
        return json(await linkEventPhoto(user.id, body));
      } catch (e) {
        // 400: refused before any write. 503: the write may have happened (open the report before sending again).
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : undefined;
        console.error('document-actions link-event-photo failed', safeErrorLog(e));
        return json({ error: safeErrorMessage(e), ...(code ? { code } : {}) }, code === 'RESULT_UNKNOWN' ? 503 : 400);
      }
    }
    if (action === 'register-basket-attachment') {
      try {
        return json(await registerBasketAttachment(user.id, body));
      } catch (e) {
        // 400: refused before any write. 503: the write may have happened; the
        // caller must check the library instead of sending again.
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : undefined;
        console.error('document-actions register failed', safeErrorLog(e));
        return json({ error: safeErrorMessage(e), ...(code ? { code } : {}) }, code === 'RESULT_UNKNOWN' ? 503 : 400);
      }
    }
    if (action === 'delete-many' || action === 'purge') {
      try {
        return json(action === 'purge' ? await purgeMany(user.id, body) : await deleteMany(user.id, body));
      } catch (e) {
        const code = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'RESULT_UNKNOWN';
        console.error('document-actions ' + action + ' failed', safeErrorLog(e));
        return json({ error: safeErrorMessage(e), code }, code === 'INVALID_REQUEST' || code === 'FORBIDDEN' ? 400 : 503);
      }
    }
    const documentId = String(body?.document_id || '');
    if (!documentId) return json({ error: 'document_id가 필요합니다.' }, 400);
    if (action === 'delete') return json(await trashOne(user.id, documentId));
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error('document-actions failed', safeErrorLog(e));
    const details = e as Record<string, unknown>;
    return json({ error: safeErrorMessage(e), ...Object.fromEntries(['code', 'drive_result', 'token_delete_result', 'document_delete_result'].filter(key => typeof details?.[key] === 'string').map(key => [key, details[key]])) }, 400);
  }
}));
