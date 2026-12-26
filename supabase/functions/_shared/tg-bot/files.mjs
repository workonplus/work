// 텔레그램 봇: 드라이브에서 받기·드라이브에 올리기(설계 docs/design/tg-bot-commands.md 2.3절·10절, 약속 docs/design/tg-bot-build.md).
// 주인: side/tg-bot-7-browse. 다른 기능(capture·life·records)은 불러 쓰기만 한다. 모든 함수는 예외를 던지지 않는다.
//
// 지키는 것
//  - 드라이브 열쇠(서버 키로 읽는 갱신 열쇠)는 **DB 문지기를 지난 도구가 방금 ok를 준 뒤에만** 읽는다(gate()가 준 표식 없이는 driveToken이 거절).
//    받기는 tgb_library_file이 돌려준 파일 번호만 드라이브에 묻는다(사용자가 친 값·단추 값의 파일 번호를 쓰지 않는다).
//  - 받기: 한 파일 10 MB·하루 30 MB(셈은 DB tgb_library_file의 take). 넘으면 드라이브 링크만 준다. 공유 권한은 읽지도 바꾸지도 않는다.
//    구글 문서·시트·슬라이드는 PDF로 바꿔 받는다.
//  - 올리기: 8 MB. 부르는 순간부터 저장이다(고르기 전에는 부르지 않는다 — 부르는 쪽은 파일 번호만 맡겨 둔다). 같은 이름은 DB가 번호를 붙이고
//    드라이브 파일 이름도 그 이름으로 맞춘다. 드라이브에는 올렸는데 DB가 분명히 거절하면 방금 올린 파일을 지운다(결과를 모르면 지우지 않는다).
//  - 로그를 남기지 않는다(파일 이름·주소·토큰·답 원문 모두). 텔레그램 파일 주소는 core의 ctx.file 안에서만 쓰인다.
import { driveRefreshCredentials, refreshAccessToken } from '../google-oauth-clients.mjs';
import { fileNameTitle, isMeaninglessName } from '../library-file-name.mjs';
import { openPath } from './open-path.mjs';

const MB = 1024 * 1024;
export const FILE_LIMITS = Object.freeze({ upload: 8 * MB, download: 10 * MB, downloadDay: 30 * MB });
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_ID = /^[A-Za-z0-9_-]{10,255}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIME = /^[^/\s]{1,127}\/[^/\s]{1,127}$/;
// PDF로 바꿔 받는 구글 파일 종류. 그 밖의 구글 종류(폴더·설문·그림 등)는 링크만 준다.
const GOOGLE_EXPORT = Object.freeze(['application/vnd.google-apps.document', 'application/vnd.google-apps.spreadsheet', 'application/vnd.google-apps.presentation']);
const TIMEOUT_MS = 20000;

const fail = (code, more = {}) => ({ ok: false, code, ...more });
const net = (ctx) => (typeof ctx?.fetch === 'function' ? ctx.fetch : globalThis.fetch);
const unwrap = (r) => (r && r.data && typeof r.data === 'object' ? r.data : {});
const withTimeout = (init = {}) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) } : init);

// ---- 문지기 표식: 이 요청에서 DB 도구가 ok를 준 것을 적어 둔다. 표식이 없으면 드라이브 열쇠를 읽지 않는다.
const PROOFS = new WeakSet();
async function gate(ctx, tool, args) {
  let r;
  try { r = await ctx.tool(tool, args); } catch { r = null; }
  if (!r || r.ok !== true) return { ok: false, code: (r && typeof r.code === 'string' && r.code) || 'UNKNOWN' };
  const proof = Object.freeze({ tool });
  PROOFS.add(proof);
  return { ok: true, data: unwrap(r), proof };
}

// 서버 키 읽기(그 작업공간의 드라이브 연결·설정 한 줄). core의 ctx.serviceFetch가 허용한 표만 읽힌다.
async function serviceRows(ctx, path) {
  const res = await ctx.serviceFetch('/rest/v1/' + path, { method: 'GET' });
  if (!res || !res.ok) throw new Error('read_failed');
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error('read_failed');
  return rows;
}

// 이 작업공간 드라이브 연결의 짧은 접근 열쇠. 요청(ctx)마다 한 번만 받는다. 저장하지 않는다.
const TOKENS = new WeakMap();
async function driveToken(ctx, proof) {
  if (!proof || !PROOFS.has(proof)) return fail('NOT_ALLOWED');
  if (!ctx || typeof ctx.serviceFetch !== 'function' || !UUID.test(String(ctx.workspaceId || ''))) return fail('DRIVE_FAILED');
  const cached = TOKENS.get(ctx);
  if (cached) return cached;
  let out;
  try {
    const cred = await driveRefreshCredentials((path) => serviceRows(ctx, path), ctx.workspaceId);
    const res = await refreshAccessToken(net(ctx), cred);
    const token = res.data && res.data.access_token;
    if (res.ok && typeof token === 'string' && token) out = { ok: true, token };
    else out = fail(res.data?.error === 'invalid_grant' || [400, 401].includes(res.status) ? 'DRIVE_NOT_CONNECTED' : 'DRIVE_FAILED');
  } catch (e) {
    out = fail(e && e.code === 'not_connected' ? 'DRIVE_NOT_CONNECTED' : 'DRIVE_FAILED');
  }
  if (out.ok) TOKENS.set(ctx, out);
  return out;
}

async function driveCall(ctx, token, url, init = {}) {
  try {
    return await net(ctx)(url, withTimeout({ ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` }, redirect: 'error' }));
  } catch {
    return null;
  }
}

// 몸통을 상한까지만 읽는다. 넘으면 그만 읽고 null.
async function readCapped(res, max) {
  try {
    const length = Number(res.headers?.get?.('Content-Length') || 0);
    if (length > max) { try { await res.body?.cancel?.(); } catch { /* 이미 끊김 */ } return null; }
    const reader = res.body?.getReader?.();
    if (!reader) {
      const all = new Uint8Array(await res.arrayBuffer());
      return all.length > max ? null : all;
    }
    const parts = [];
    let size = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > max) { try { await reader.cancel(); } catch { /* 이미 끊김 */ } return null; }
      parts.push(chunk.value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  } catch {
    return null;
  }
}

// ---- 이름
const clean = (text, max) => [...String(text ?? '').replace(/[\u0000-\u001f\u007f/\\]+/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
const pad = (n) => String(n).padStart(2, '0');
function seoulStamp(ctx) {
  let ms;
  try { const now = typeof ctx?.now === 'function' ? ctx.now() : Date.now(); ms = now instanceof Date ? now.getTime() : Number(now); } catch { ms = Date.now(); }
  const d = new Date((Number.isFinite(ms) ? ms : Date.now()) + 9 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
}
const EXT_OF = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf' });
// 텔레그램 '사진'은 이름이 없다(core가 '사진.jpg'로 채움) → '사진 2026-12-24 0935.jpg'. 이름이 비면 '파일 …'.
export function uploadName(ctx, file, fetched = null) {
  const mime = String(file?.mime || fetched?.mime || '').toLowerCase();
  const given = clean(file?.name, 200);
  if (file?.kind === 'photo' || !given || given === '사진.jpg' || given === '파일') {
    const ext = EXT_OF[mime] || (file?.kind === 'photo' ? 'jpg' : (clean(fetched?.name, 200).match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || ''));
    return `${file?.kind === 'photo' || mime.startsWith('image/') ? '사진' : '파일'} ${seoulStamp(ctx)}${ext ? '.' + ext.toLowerCase() : ''}`;
  }
  return given;
}
const mimeOf = (file, fetched) => {
  const m = String(file?.mime || fetched?.mime || '').split(';')[0].trim().toLowerCase();
  return MIME.test(m) ? m : 'application/octet-stream';
};
// 자료 제목: 뜻 있는 파일 이름이면 앱과 같은 규칙으로 정돈한 이름, 아니면 DB가 파일 이름을 그대로 쓴다(AI 없음).
const titleFor = (name) => { try { return !isMeaninglessName(name) ? (clean(fileNameTitle(name), 200) || null) : null; } catch { return null; } };

// 텔레그램에서 파일을 받는다(8 MB까지). 주소·토큰은 core 안에서만 쓰인다.
async function fetchIncoming(ctx, file) {
  if (!file || typeof file.fileId !== 'string' || !file.fileId) return fail('BAD_INPUT');
  if (Number(file.size) > FILE_LIMITS.upload) return fail('TOO_LARGE');
  let got;
  try { got = await ctx.file(file.fileId, FILE_LIMITS.upload); } catch { got = null; }
  if (!got || got.ok !== true || !(got.bytes instanceof Uint8Array)) return fail(got && got.code === 'TOO_LARGE' ? 'TOO_LARGE' : 'FETCH_FAILED');
  if (got.bytes.length === 0) return fail('EMPTY');
  if (got.bytes.length > FILE_LIMITS.upload) return fail('TOO_LARGE');
  return { ok: true, bytes: got.bytes, name: got.name, mime: got.mime };
}

// ---- 올리기
// 이번 요청이 올린 드라이브 파일(되돌리기는 이것만).
const UPLOADED = new WeakMap();
function multipartBody(meta, bytes, mime) {
  const boundary = 'tgb' + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const enc = new TextEncoder();
  const head = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`);
  const tail = enc.encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
  return { body, type: `multipart/related; boundary=${boundary}` };
}
async function driveCreate(ctx, token, { name, mime, bytes, parents }) {
  // 짝 드라이브 폴더가 있으면 거기에 먼저, 그 폴더가 없어졌거나 거절되면 자료실 맨 위에(앱 올리기와 같은 차례).
  for (const parent of parents) {
    const { body, type } = multipartBody({ name, parents: [parent] }, bytes, mime);
    const res = await driveCall(ctx, token, `${DRIVE_UPLOAD}?uploadType=multipart&fields=id,name,mimeType,size,webViewLink`, { method: 'POST', headers: { 'Content-Type': type }, body });
    if (!res || !res.ok) continue;
    const d = await res.json().catch(() => null);
    if (d && typeof d.id === 'string' && DRIVE_ID.test(d.id)) return { ok: true, fileId: d.id, webViewLink: typeof d.webViewLink === 'string' ? d.webViewLink : null };
  }
  return fail('DRIVE_FAILED');
}
// 이번 요청이 방금 올린 파일만 지운다. true = 지웠거나 이미 없음.
export async function discardDriveFile(ctx, fileId) {
  const mine = UPLOADED.get(ctx);
  if (!mine || !mine.has(fileId)) return false;
  const res = await driveCall(ctx, mine.get(fileId), `${DRIVE}/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
  const gone = Boolean(res && (res.ok || res.status === 404));
  if (gone) mine.delete(fileId);
  return gone;
}

// 올릴 자리(문지기 + 폴더 확인 + 드라이브 폴더). 요청마다 폴더별로 한 번만 묻는다(쓰기 상한 1분 10번을 아낀다).
const PLANS = new WeakMap();
async function uploadPlan(ctx, folderId, firstName) {
  const key = folderId || '';
  let map = PLANS.get(ctx);
  if (!map) { map = new Map(); PLANS.set(ctx, map); }
  if (map.has(key)) return map.get(key);
  const planned = await gate(ctx, 'tgb_library_file_add', { plan: true, ...(folderId ? { folder_id: folderId } : {}), names: [firstName] });
  if (!planned.ok) return planned; // 거절은 담아 두지 않는다(다음 파일에서 다시 물을 수 있게)
  const token = await driveToken(ctx, planned.proof);
  if (!token.ok) return token;
  let library = null;
  try {
    const rows = await serviceRows(ctx, `app_drive_settings?workspace_id=eq.${encodeURIComponent(ctx.workspaceId)}&select=library_folder_id&limit=1`);
    library = rows[0] && DRIVE_ID.test(String(rows[0].library_folder_id || '')) ? rows[0].library_folder_id : null;
  } catch { library = null; }
  const pair = planned.data.folder && DRIVE_ID.test(String(planned.data.folder.drive_folder_id || '')) ? planned.data.folder.drive_folder_id : null;
  const parents = [...new Set([pair, library].filter(Boolean))];
  // 드라이브 '자료실' 폴더가 아직 없으면(앱 자료실을 한 번도 안 연 사람) 만들지 않고 알린다 — 폴더 만들기는 앱의 기존 길이 맡는다.
  const out = parents.length ? { ok: true, token: token.token, parents, firstName: planned.data.names?.[0] || firstName } : fail('DRIVE_NOT_READY');
  if (out.ok) map.set(key, out);
  return out;
}

// 낮은 단계: 자료 줄을 만들지 않고 드라이브에만 올린다. 부른 쪽이 DB에 못 넣으면 discardDriveFile을 부를 것.
export async function uploadToDrive(ctx, { file, folderId = null, name = null } = {}) {
  try {
    if (folderId !== null && !UUID.test(String(folderId))) return fail('BAD_INPUT');
    if (Number(file?.size) > FILE_LIMITS.upload) return fail('TOO_LARGE');
    const guess = name || uploadName(ctx, file);
    const plan = await uploadPlan(ctx, folderId, guess);
    if (!plan.ok) return plan;
    const got = await fetchIncoming(ctx, file);
    if (!got.ok) return got;
    const finalName = name || uploadName(ctx, file, got);
    const mime = mimeOf(file, got);
    const made = await driveCreate(ctx, plan.token, { name: finalName, mime, bytes: got.bytes, parents: plan.parents });
    if (!made.ok) return made;
    let mine = UPLOADED.get(ctx);
    if (!mine) { mine = new Map(); UPLOADED.set(ctx, mine); }
    mine.set(made.fileId, plan.token);
    return { ok: true, fileId: made.fileId, name: finalName, mime, size: got.bytes.length, webViewLink: made.webViewLink };
  } catch {
    return fail('UNKNOWN');
  }
}

// ① 자료실에 저장(폴더 없으면 자료실 맨 위).
export async function saveToLibrary(ctx, { file, folderId = null, title = null } = {}) {
  try {
    const up = await uploadToDrive(ctx, { file, folderId });
    if (!up.ok) return up;
    const wanted = clean(title, 200) || titleFor(up.name);
    let saved;
    try {
      saved = await ctx.tool('tgb_library_file_add', { ...(folderId ? { folder_id: folderId } : {}), file_id: up.fileId, name: up.name, mime: up.mime, size: up.size, ...(wanted ? { title: wanted } : {}) });
    } catch { saved = null; }
    if (!saved || saved.ok !== true) {
      const code = (saved && typeof saved.code === 'string' && saved.code) || 'UNKNOWN';
      // 결과를 모르면(끊김) 지우지 않는다 — DB에는 들어갔을 수 있다. 분명한 거절만 되돌린다.
      if (code !== 'UNKNOWN') await discardDriveFile(ctx, up.fileId);
      return fail(code);
    }
    const doc = unwrap(saved).document || {};
    const name = typeof doc.name === 'string' && doc.name ? doc.name : up.name;
    // 같은 이름이라 DB가 번호를 붙였으면 드라이브 파일 이름도 맞춘다(못 맞춰도 저장은 된 것).
    if (name !== up.name) {
      await driveCall(ctx, UPLOADED.get(ctx)?.get(up.fileId), `${DRIVE}/${encodeURIComponent(up.fileId)}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    }
    const folder = typeof doc.folder_id === 'string' ? doc.folder_id : null;
    return {
      ok: true, renamed: name !== up.name,
      document: { id: doc.id || null, title: doc.title || name, name, fileId: up.fileId, folderId: folder, url: appLink(ctx, openPath('file', doc.id, { folder })) },
    };
  } catch {
    return fail('UNKNOWN');
  }
}
function appLink(ctx, path) { try { return typeof ctx?.appUrl === 'function' ? ctx.appUrl(path) : null; } catch { return null; } }

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
  return btoa(bin);
}
// ② 노트·빠른 메모에 첨부로 붙이기 — 기존 첨부 길(web2_attach_file → basket-files의 위임 열쇠 길)을 그대로 쓴다. 폴더 고르기·DB 줄·되돌리기는 그 길이 한다.
export async function attachToRecord(ctx, { kind, id, baseVersion, file } = {}) {
  try {
    if (!['note', 'update'].includes(kind) || !UUID.test(String(id || '')) || typeof baseVersion !== 'string' || !baseVersion) return fail('BAD_INPUT');
    if (typeof ctx?.attach !== 'function') return fail('NOT_READY');
    const got = await fetchIncoming(ctx, file);
    if (!got.ok) return got;
    const name = uploadName(ctx, file, got);
    let r;
    try {
      r = await ctx.attach('web2_attach_file', { kind, id, base_version: baseVersion, file_name: name, mime_type: mimeOf(file, got), content_base64: toBase64(got.bytes) });
    } catch { r = null; }
    if (!r || r.ok !== true) return fail((r && typeof r.code === 'string' && r.code) || 'UNKNOWN');
    const d = unwrap(r);
    const fileId = d.file && DRIVE_ID.test(String(d.file.drive_file_id || '')) ? d.file.drive_file_id : null;
    return { ok: true, attachment: { name, fileId }, version: typeof d.version === 'string' ? d.version : null };
  } catch {
    return fail('UNKNOWN');
  }
}

const WHY = Object.freeze({ TOO_LARGE: '너무 커요', EMPTY: '빈 파일이에요', FETCH_FAILED: '텔레그램에서 받지 못했어요', DRIVE_NOT_CONNECTED: '드라이브 연결이 필요해요', DRIVE_NOT_READY: '앱에서 자료실을 한 번 열어 주세요',
  DRIVE_FAILED: '드라이브에 올리지 못했어요', RATE_LIMITED: '잠시 뒤 다시', UNKNOWN: '확인 못 했어요', NOT_FOUND: '넣을 곳을 찾지 못했어요', LOCKED: '잠겨 있어요', CHANGED: '그사이 바뀌었어요', TOO_MANY: '첨부가 너무 많아요',
  NOT_READY: '아직 준비 중이에요' });
export const failWord = (code) => WHY[code] || '올리지 못했어요';
// ③ 여러 개를 차례로(동시에 돌리지 않는다 — 메모리). 결과는 하나씩. one = (file, i, prev) => saveToLibrary(…) | attachToRecord(…)
export async function saveMany(ctx, files, one) {
  const list = Array.isArray(files) ? files : [];
  const done = [];
  let prev = null;
  for (let i = 0; i < list.length; i++) {
    let result;
    try { result = await one(list[i], i, prev); } catch { result = fail('UNKNOWN'); }
    if (!result || typeof result !== 'object') result = fail('UNKNOWN');
    done.push({ file: list[i], result });
    prev = result;
  }
  const ok = done.filter((d) => d.result.ok === true).length, failed = done.length - ok;
  const groups = new Map();
  for (const d of done) if (d.result.ok !== true) groups.set(failWord(d.result.code), (groups.get(failWord(d.result.code)) || 0) + 1);
  const tail = [...groups].map(([word, n]) => `${n}개는 ${word}`).join(' · ');
  const text = !done.length ? '올릴 파일이 없어요' : failed === 0 ? `${ok}개 올림` : `${done.length}개 중 ${ok}개 올림 · ${tail}`;
  return { done, ok, failed, text };
}

// ---- 받기(앱 → 텔레그램)
// ref = { id: 자료 uuid } 또는 { noteId, index }. 답:
//   { ok:true, send:'file', document:{name,mime,bytes}, file }           → reply.document로 보낸다
//   { ok:true, send:'link', why:'FILE_LIMIT'|'DAY_LIMIT'|'GOOGLE_TYPE', url, file } → 드라이브 링크(본인 로그인이 있어야 열림, 공유 상태 그대로)
//   { ok:false, code }  code: DB 코드('NOT_FOUND'·'LOCKED'·'RATE_LIMITED'…) | 'NO_FILE' | 'DRIVE_NOT_CONNECTED' | 'DRIVE_FAILED' | 'UNKNOWN'
export async function downloadFile(ctx, ref = {}) {
  try {
    const args = UUID.test(String(ref.id || '')) ? { id: ref.id }
      : UUID.test(String(ref.noteId || '')) && Number.isInteger(ref.index) && ref.index >= 0 && ref.index < 200 ? { note_id: ref.noteId, index: ref.index } : null;
    if (!args) return fail('BAD_INPUT');
    const info = await gate(ctx, 'tgb_library_file', args);
    if (!info.ok) return info;
    const file = info.data.file || {};
    const driveId = typeof file.drive_file_id === 'string' && DRIVE_ID.test(file.drive_file_id) ? file.drive_file_id : null;
    if (!driveId) return fail('NO_FILE');
    const token = await driveToken(ctx, info.proof);
    if (!token.ok) return token;
    const metaRes = await driveCall(ctx, token.token, `${DRIVE}/${encodeURIComponent(driveId)}?fields=id,name,mimeType,size,webViewLink,trashed`);
    if (!metaRes) return fail('DRIVE_FAILED');
    if (metaRes.status === 404) return fail('NO_FILE');
    const meta = metaRes.ok ? await metaRes.json().catch(() => null) : null;
    if (!meta || meta.id !== driveId) return fail('DRIVE_FAILED');
    if (meta.trashed === true) return fail('NO_FILE');
    const url = typeof meta.webViewLink === 'string' && /^https:\/\/(drive|docs)\.google\.com\//.test(meta.webViewLink) ? meta.webViewLink : `https://drive.google.com/file/d/${driveId}/view`;
    const shown = { id: file.id || null, title: file.title || null, name: clean(file.name || meta.name, 200) || '파일', size: null };
    const link = (why) => ({ ok: true, send: 'link', why, url, file: shown });
    const take = async (bytes) => {
      const t = await gate(ctx, 'tgb_library_file', { ...args, take: bytes });
      if (!t.ok) return t;
      return t.data.take && t.data.take.ok === true ? { ok: true } : { ok: true, link: t.data.take?.why === 'FILE_LIMIT' ? 'FILE_LIMIT' : 'DAY_LIMIT' };
    };
    const mime = String(meta.mimeType || '');
    if (mime.startsWith('application/vnd.google-apps.')) {
      if (!GOOGLE_EXPORT.includes(mime)) return link('GOOGLE_TYPE');
      // 구글 문서는 크기를 미리 모른다 → PDF로 받아 본 뒤(10 MB에서 끊음) 합계에 더한다. 넘으면 링크.
      const res = await driveCall(ctx, token.token, `${DRIVE}/${encodeURIComponent(driveId)}/export?mimeType=application%2Fpdf`);
      if (!res || !res.ok) return res && res.status === 403 ? link('FILE_LIMIT') : fail('DRIVE_FAILED');
      const bytes = await readCapped(res, FILE_LIMITS.download);
      if (!bytes) return link('FILE_LIMIT');
      if (!bytes.length) return fail('DRIVE_FAILED');
      const counted = await take(bytes.length);
      if (!counted.ok) return counted;
      if (counted.link) return link(counted.link);
      return { ok: true, send: 'file', document: { name: `${shown.name.replace(/\.pdf$/i, '')}.pdf`, mime: 'application/pdf', bytes }, file: { ...shown, size: bytes.length } };
    }
    const size = Number(meta.size);
    if (!Number.isFinite(size) || size <= 0) return fail('DRIVE_FAILED');
    shown.size = size;
    if (size > FILE_LIMITS.download) return link('FILE_LIMIT');
    // 크기를 아는 파일은 받기 전에 합계부터 잡는다(넘으면 드라이브에서 받지도 않는다).
    const counted = await take(size);
    if (!counted.ok) return counted;
    if (counted.link) return link(counted.link);
    const res = await driveCall(ctx, token.token, `${DRIVE}/${encodeURIComponent(driveId)}?alt=media`);
    if (!res || !res.ok) return fail('DRIVE_FAILED', { url });
    const bytes = await readCapped(res, FILE_LIMITS.download);
    if (!bytes || !bytes.length) return fail('DRIVE_FAILED', { url });
    return { ok: true, send: 'file', document: { name: shown.name, mime: MIME.test(mime) ? mime : 'application/octet-stream', bytes }, file: shown };
  } catch {
    return fail('UNKNOWN');
  }
}
