// S48-12b 파일 탐색기 ③ Edge(FILES-클라우드탐색기, 사용자 결정 F1~F9 11/02). 설계: docs/design/files-explorer.md 3·4·5절, 7절 ③.
// 읽기: status(맞춘 상태) · sync(바뀐 것만 색인에 반영) · thumb(썸네일 중계) · media(원본 중계, Range) · preview(오피스·구글 문서 → PDF)
//   · media-url(요청 #4954: 원드라이브 원본을 화면·폰 앱이 직접 받는 짧게 사는 주소만 — 바이트는 이 함수를 거치지 않음)
//   · open-url(클라우드 보기 주소) · trash_list(S69-62 구글 휴지통 목록, 원드라이브는 웹 휴지통 주소만).
// 쓰기(S48-45 ⑤·⑦, 모두 confirm:true + 색인 안 항목만): rename(이름) · mkdir(새 폴더) · move(같은 클라우드 안, 한 번에 200개까지)
//   · trash(그 클라우드 휴지통으로, F1: 원드라이브는 원드라이브 자체 휴지통) · across(원드라이브↔구글, F8: 한 번에 1개·200MB까지,
//   받는 대로 보내며 크기·해시를 맞춘 뒤에만 원본을 휴지통으로). 쓰기 결과는 같은 요청 안에서 색인에 반영하고 바뀐 줄을 돌려준다.
//   copy(FILES-통합 2-①: 1개씩, 같은 클라우드는 파일·폴더째, 클라우드 사이는 파일만 across와 같은 길, 원본은 그대로).
//   untrash(S69-62: 구글 휴지통의 내 파일을 되살리기 trashed:false, confirm:true).
//   purge(FILES-휴지통영구삭제: 구글 휴지통의 내 파일을 영구 삭제, confirm:true, 1~100개, 줄마다 구글에 휴지통·내 것·내 드라이브·canDelete를 다시 확인한 것만).
//   같은 이름은 덮어쓰지 않고 번호를 붙인다(H-3: copy·across는 늘, move는 numbered:true일 때). 자동·예약 쓰기는 없다(사람이 누른 요청만).
// 문(모두 서버에서, 매 요청): ① 로그인(Auth) ② 그 사람이 작업공간 owner(owner 행 정확히 1개)
//   ③ (구글) 그 작업공간의 Drive 연결(app_drive_connections 그 행)의 갱신 토큰만 ④ (원드라이브) 그 작업공간의 app_onedrive_connections 행.
//   화면이 보낸 작업공간·사용자 값은 쓰지 않는다. 다른 작업공간 연결·프로젝트 전체 연결(public_policy_drive_config id=1의 갱신 토큰)로 넘어가는 길은 없다.
// S62-11 MULTI-구글드라이브사진모두(설계: docs/design/gdrive-photos-all.md 2절, 사용자 11/14 22:18): 운영자 기능 키 files·단 하나 작업공간(slug) 판정을 뺐다.
//   Drive·원드라이브를 연결한 사람 모두 각자 자기 드라이브·자기 작업공간 색인만(색인 표 읽기도 owner RLS, migration 20261115120000).
// 새 OAuth 범위 없음: 원드라이브는 이미 받은 Files.ReadWrite(onedrive-photos/graph.ts SCOPE, .All 섞이면 거절), 구글은 연결 때 받은 drive
//   (drive.file만 받은 연결은 gd_scope_missing → 화면 '[Drive 다시 연결]').
// 1단계는 내 드라이브만(F6): 구글은 ownedByMe 파일만, 공유 드라이브·'공유 문서함'은 넣지 않는다. 원드라이브는 /me/drive만.
// 함수에 없는 것(시험이 문자열로 막음): 휴지통 비우기, 휴지통 밖 파일의 영구 삭제, 원드라이브 영구 삭제, 공유 링크·권한 만들기, 소유자 바꾸기.
//   영구 삭제는 purge 한 곳의 구글 DELETE뿐이고 그 앞에서 휴지통에 있는 내 파일인지 구글에 다시 묻는다(시험이 막음).
// 토큰은 service role로만 읽고 응답·로그에 싣지 않는다. 임시 받기 주소는 media-url이 그 파일 하나 것만 그 응답 하나에 싣고(로그·DB에는 없음),
//   다른 응답에는 싣지 않는다. 파일 본문은 저장하지 않는다(중계만).
import { createSlimGate, slimFullRestReader } from "../_shared/slim-gate.mjs";
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { directAddress, GRAPH, MEDIA_URL_TTL_S, normalizeScopes, redirectAddress, safeDownloadUrl, SCOPE as OD_SCOPE, scopeAllowed, validItemId } from "../onedrive-photos/graph.ts";
import { scopeHas } from "../gdrive-photos/handler.ts";
import { DriveCredentialError, driveRefreshCredentials, refreshAccessToken } from "../_shared/google-oauth-clients.mjs";
import { checkFileBase, numberedName } from "../_shared/file-rename-name.mjs";
import { Md5, Sha1 } from "./hash.ts";
import {
  ACTIVE as JOB_ACTIVE, BIG_BYTES, BIG_MAX_BYTES, JOB_ADD_MAX, JOB_COLUMNS, JOB_LIST_HOURS, JOB_LIST_MAX, JOB_STEP_MS, LEASE_MS, MAX_ATTEMPTS,
  TICK_HEADER, TICK_TTL_MS, gdOffset, jobCode, jobView, needsKick, nextRange, odOffset, parseAdd, parseIds, rangeOk, tickCheck, tickSign,
  CRON_HEADER, CRON_SCAN_MAX, CRON_WS_MAX, CRON_SECRET_NAME, FOREIGN_SECRET_HEADERS, cronSecretMatches, isUuid,
  DEVICE_CHUNK, DEVICE_STALE_MS, deviceStale, parseDeviceRef, parseStar, parseUpload, JOB_CANCELLED, CANCELABLE,
} from "./jobs.mjs";
import { isPiece, maybePiece, PIECE_MONTH } from "./pieces.mjs";
import { WEB2_ORIGINS } from "../_shared/web-cors.ts";

type Env = (name: string) => string | undefined;
export type CloudFilesOptions = { fetch?: typeof fetch; env: Env; now?: () => number; background?: (p: Promise<unknown>) => void };
export type Source = "od" | "gd";

const DRIVE = "https://www.googleapis.com/drive/v3";
// S69-62: 원드라이브 웹 휴지통(개인 계정). 화면이 [원드라이브 휴지통 열기]로 새 창에 연다.
export const OD_TRASH_URL = "https://onedrive.live.com/?v=recyclebin";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const MAX_BODY = 16 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;
const LOCK_MS = 60 * 1000;
// F2: 화면은 열 때와 2분마다 sync를 부른다. 마지막으로 맞춘 지 2분이 안 됐으면 클라우드를 부르지 않는다(force여도 30초).
export const FRESH_MS = 2 * 60 * 1000;
export const FORCE_MIN_MS = 30 * 1000;
// 한 번 부를 때 새 쪽은 8초까지만 시작하고 15쪽까지만(사진 색인과 같은 틀). 남으면 next_page에 이어 받기.
export const SYNC_BUDGET_MS = 8000;
export const SYNC_MAX_PAGES = 15;
// 응답에 싣는 바뀐 줄 상한. 넘으면 reload:true(화면이 지금 폴더를 다시 읽음).
export const CHANGED_MAX = 1000;
// 폴더 직접 읽기: 클라우드 쪽 상한(원드라이브 200개×쪽, 구글 1000개×쪽).
const FOLDER_MAX_PAGES = 10;
const ROWS_ALL_PAGE = 500, ROWS_ALL_MAX_PAGES = 400;
const PIECE_FOLDER_LANES = 8;
const UPSERT_CHUNK = 500, IN_CHUNK = 100, MAX_DELETE_DEPTH = 40;
const OD_SELECT = "id,name,size,file,folder,root,deleted,parentReference,lastModifiedDateTime,createdDateTime";
const GD_FIELDS = "id,name,mimeType,parents,size,modifiedTime,createdTime,md5Checksum,trashed,ownedByMe";
const THUMB = { od: { small: "c480x480", large: "c1600x1600" }, gd: { small: 480, large: 1600 } } as const;
// F4 미리보기: 원드라이브는 이 확장자만 PDF로 바꿔 준다(Graph driveitem-get-content-format, 2026-11-02 문서 확인).
export const OD_PDF_EXT = /\.(docx?|dotx?|dotm|pptx?|ppsx?|xlsx?|xlsm|odt|odp|ods|rtf)$/i;
// 구글 문서류(문서·시트·슬라이드·그림)는 files.export로 PDF(내보내기 상한 10MB, 구글 문서). 올린 오피스 파일은 [열기]만(설계 Q4).
export const GD_EXPORT_MIME = /^application\/vnd\.google-apps\.(document|spreadsheet|presentation|drawing)$/;
const PREVIEW_MAX = 20 * 1024 * 1024;

const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, range",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "content-length, content-range, content-type, content-disposition",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

class Fail extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const isSource = (v: unknown): v is Source => v === "od" || v === "gd";
// 두 클라우드 id를 함께 받는 모양(DB 검사와 같음). 구글 id는 이 안의 부분집합이다.
export const isItemId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9!_.-]{1,200}$/.test(v);
const isGdId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(v);
const isoOrNull = (v: unknown) => {
  if (typeof v !== "string" || v.length > 40) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};
const sizeOrNull = (v: unknown) => {
  const n = typeof v === "string" && /^\d{1,16}$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
};
const nameOrNull = (v: unknown) => (typeof v === "string" && v.length >= 1 && v.length <= 400 ? v : null);
const mimeOrNull = (v: unknown) => (typeof v === "string" && v.length >= 1 && v.length <= 200 ? v : null);

// 원드라이브 항목 → 색인 줄. 뿌리 폴더 자체는 넣지 않고, 뿌리에 바로 든 것은 parent_id null. 이상하면 null(넣지 않음).
export function odRow(ws: string, rootId: string, it: Record<string, unknown>, stamp: string) {
  if (!validItemId(it.id) || it.root || it.deleted || it.id === rootId) return null;
  const name = nameOrNull(it.name);
  const parent = (it.parentReference as Record<string, unknown> | undefined)?.id;
  if (!name || !validItemId(parent)) return null;
  const file = it.file as Record<string, unknown> | undefined;
  const hashes = (file?.hashes ?? {}) as Record<string, unknown>;
  const sha1 = typeof hashes.sha1Hash === "string" ? hashes.sha1Hash.toLowerCase() : "";
  const qx = typeof hashes.quickXorHash === "string" ? hashes.quickXorHash : "";
  const hash = /^[0-9a-f]{40}$/.test(sha1) ? "sha1:" + sha1 : /^[A-Za-z0-9+/=]{1,100}$/.test(qx) ? "qx:" + qx : null;
  const folder = !!it.folder && !file;
  // 폴더도 파일도 아닌 항목(개인 중요 보관소 vault·OneNote 묶음 등)은 색인에 넣지 않는다. 넣으면 종류 없는 0B 파일로 보인다(열어서 읽지도 않음).
  if (!folder && !file) return null;
  return {
    workspace_id: ws, source: "od", item_id: it.id, parent_id: parent === rootId ? null : parent, name, is_folder: folder,
    mime: folder ? null : mimeOrNull(file?.mimeType), size_bytes: folder ? null : sizeOrNull(it.size),
    modified_at: isoOrNull(it.lastModifiedDateTime), created_at: isoOrNull(it.createdDateTime), hash, trashed: false,
    seen_at: stamp, updated_at: stamp,
  };
}

// 구글 파일 → 색인 줄. 내 파일(ownedByMe)만(F6). 뿌리에 바로 든 것·부모 없는 것은 parent_id null.
export function gdRow(ws: string, rootId: string, f: Record<string, unknown>, stamp: string) {
  if (!isGdId(f.id) || f.ownedByMe !== true || f.id === rootId) return null;
  const name = nameOrNull(f.name);
  if (!name) return null;
  const parents = Array.isArray(f.parents) ? f.parents.filter(isGdId) : [];
  const parent = parents[0] && parents[0] !== rootId ? parents[0] : null;
  const folder = f.mimeType === FOLDER_MIME;
  const md5 = typeof f.md5Checksum === "string" ? f.md5Checksum.toLowerCase() : "";
  return {
    workspace_id: ws, source: "gd", item_id: f.id, parent_id: parent, name, is_folder: folder,
    mime: mimeOrNull(f.mimeType), size_bytes: folder ? null : sizeOrNull(f.size),
    modified_at: isoOrNull(f.modifiedTime), created_at: isoOrNull(f.createdTime), hash: /^[0-9a-f]{32}$/.test(md5) ? "md5:" + md5 : null,
    trashed: f.trashed === true, seen_at: stamp, updated_at: stamp,
  };
}

// 색인 줄 묶음에서 같은 item_id는 마지막 것 하나만(순서는 마지막으로 나온 자리). 한 번의 upsert에 같은 키가 두 번 들어가지 않게.
export function lastById<T extends Record<string, unknown>>(list: T[]): T[] {
  const m = new Map<string, T>();
  for (const r of list) {
    const k = String(r.item_id);
    m.delete(k);
    m.set(k, r);
  }
  return [...m.values()];
}
// 원드라이브 delta 한 쪽: 같은 id는 마지막에 온 것 하나만(지움·되살림·이름 바꿈이 한 쪽에 섞여 와도 마지막 상태).
export function lastDeltaItems(items: Record<string, unknown>[]): Record<string, unknown>[] {
  const m = new Map<string, Record<string, unknown>>();
  const odd: Record<string, unknown>[] = [];
  for (const it of items) {
    if (typeof it?.id !== "string") {
      odd.push(it);
      continue;
    }
    m.delete(it.id);
    m.set(it.id, it);
  }
  return [...odd, ...m.values()];
}

// 열기 주소는 그 클라우드 보기 화면일 때만 돌려준다.
export function safeOpenUrl(source: Source, v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const h = u.hostname.toLowerCase();
    const ok = source === "gd"
      ? h === "docs.google.com" || h === "drive.google.com"
      : h === "onedrive.live.com" || h === "1drv.ms" || h.endsWith(".sharepoint.com");
    return ok ? u.toString() : null;
  } catch {
    return null;
  }
}

// 중계로 내보내는 종류. 그림·동영상·소리·PDF·글(plain)만 그 종류로, 나머지는 받기(attachment)로만 — 함수 주소에서 HTML·스크립트가 열리지 않게.
export function servedType(raw: string | null): { type: string; inline: boolean } {
  const t = (raw || "").split(";")[0].trim().toLowerCase();
  if (/^(image\/(jpeg|png|webp|gif|heic|heif|bmp)|video\/[a-z0-9.+-]{1,40}|audio\/[a-z0-9.+-]{1,40}|application\/pdf|text\/plain)$/.test(t)) {
    return { type: t, inline: true };
  }
  return { type: "application/octet-stream", inline: false };
}

// ---- 쓰기 규칙(S48-45) ----
// 같은 클라우드 안 옮기기·휴지통은 한 번에 200개까지(설계 3절). 클라우드 사이는 1개·200MB까지(F8).
export const WRITE_MAX = 200;
// 구글 휴지통 영구 삭제(FILES-휴지통영구삭제)는 한 번에 100개까지(휴지통 목록 한 쪽 크기와 같음). 화면은 100개씩 나눠 부른다.
export const PURGE_MAX = 100;
const PURGE_PICK_FIELDS = "id,trashed,ownedByMe,driveId,capabilities(canDelete)";
export const ACROSS_MAX_BYTES = 200 * 1024 * 1024;
// 이어 올리기 조각: 원드라이브는 320KiB, 구글은 256KiB의 배수여야 한다(10MiB = 둘 다의 배수).
export const UPLOAD_CHUNK = 10 * 1024 * 1024;
const OD_SIMPLE_MAX = 4 * 1024 * 1024;
const WRITE_CONCURRENCY = 4, WRITE_BUDGET_MS = 40000, ACROSS_MS = 300000;
// 복사(2-①): 원드라이브 뒤 진행 확인은 1초 간격 20번까지(늦으면 pending — 다음 맞추기가 들여온다), 구글 폴더째 복사는 안쪽 200개·120초까지.
export const COPY_TREE_MAX = 200;
const COPY_POLLS = 20, COPY_POLL_MS = 1000, COPY_TREE_MS = 120000;

// 새 이름 검사: 자료실 이름 고치기와 같은 규칙(_shared/file-rename-name.mjs — 빈 이름·/ \ : * ? " < > |·제어 글자·점으로 끝남·120자 넘음 거절).
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const r = checkFileBase(v);
  return r.ok ? r.base as string : null;
}
// 여러 개 고른 id: 1~200개, 모양이 맞고 겹치지 않을 때만.
export function idList(v: unknown, source: Source): string[] | null {
  if (!Array.isArray(v) || !v.length || v.length > WRITE_MAX) return null;
  const ok = v.every((id) => isItemId(id) && (source !== "gd" || isGdId(id)));
  return ok && new Set(v).size === v.length ? v as string[] : null;
}
// 같은 이름이 있으면 '이름 (2).확장자'처럼 비는 이름을 찾는다(대소문자 무시 — 원드라이브 규칙). 규칙은 화면과 같은 공용 함수 하나(H-3).
export function uniqueName(name: string, taken: Iterable<string>): string {
  return numberedName(name, taken);
}
// Microsoft 파일 호스트(끝자리)는 여기 한 곳에만 적는다 — 올리기·받기·복사 확인이 따로 적혀 있다가 올리기만 개인용 원드라이브의 새 주소
// (*.microsoftpersonalcontent.com)를 몰라 자리를 열고도 거절했다. 화면 CSP(cloudflare/web2-csp.mjs ONEDRIVE_MEDIA)·폰 앱(BackPut.kt·BackDown.kt)도 같은 묶음이다.
export const OD_FILE_HOSTS = [".sharepoint.com", ".1drv.com", ".microsoftpersonalcontent.com"];
const hostIn = (h: string, tails: string[]) => tails.some((t) => h.endsWith(t));
// 원드라이브 서비스 쪽(올리기 자리·복사 확인): 파일 호스트 + *.onedrive.com(api.onedrive.com 포함).
const odServiceHost = (h: string) => h.endsWith(".onedrive.com") || hostIn(h, OD_FILE_HOSTS);
// 이어 올리기 주소는 그 클라우드 올리기 주소일 때만 따라간다(토큰 없이 조각을 보내는 주소).
export function safeUploadUrl(dest: Source, v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const h = u.hostname.toLowerCase();
    const ok = dest === "gd"
      ? h === "www.googleapis.com" && u.pathname.startsWith("/upload/drive/v3/files")
      : h === "graph.microsoft.com" || odServiceHost(h);
    return ok ? u.toString() : null;
  } catch {
    return null;
  }
}
// 요청 #4954: 화면·폰 앱이 직접 받는 원드라이브 주소는 Microsoft 파일 배달 호스트일 때만 내준다.
// 화면 CSP(cloudflare/web2-csp.mjs ONEDRIVE_MEDIA)가 이미 여는 묶음과 같다(시험이 맞춰 본다). 넓히려면 두 곳을 함께 고친다.
export const DIRECT_HOSTS = [...OD_FILE_HOSTS, ".livefilestore.com", ".svc.ms"];
export function safeDirectUrl(v: unknown): string | null {
  const u = safeDownloadUrl(typeof v === "string" ? v : null);
  if (!u || u.port) return null;
  const h = u.hostname.toLowerCase();
  return hostIn(h, DIRECT_HOSTS) ? u.toString() : null;
}
// 원드라이브 복사 진행 확인 주소(토큰 없이 읽음)는 원드라이브 주소일 때만 따라간다.
export function safeMonitorUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const h = u.hostname.toLowerCase();
    return odServiceHost(h) ? u.toString() : null;
  } catch {
    return null;
  }
}
// 화면에 돌려주는 색인 줄 모양(sync 응답과 같음).
const pickRow = (r: Record<string, unknown>) => ({
  source: r.source, item_id: r.item_id, parent_id: r.parent_id, name: r.name, is_folder: r.is_folder, mime: r.mime,
  size_bytes: r.size_bytes, modified_at: r.modified_at, hash: r.hash, trashed: r.trashed,
});

const inList = (ids: string[]) => `in.(${ids.map((id) => `"${id}"`).join(",")})`;

export function createCloudFilesHandler(options: CloudFilesOptions) {
  const request = options.fetch ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const SB = options.env("SUPABASE_URL") || "";
  const SERVICE = options.env("SUPABASE_SERVICE_ROLE_KEY") || "";
  const ANON = options.env("SUPABASE_ANON_KEY") || "";
  const log = (code: string) => console.error("cloud_files:" + code);
  const at = () => new Date(now()).toISOString();

  async function call(stage: string, url: string, init: RequestInit = {}, ms = 25000) {
    try {
      const r = await request(url, { redirect: "error", ...init, signal: AbortSignal.timeout(ms) });
      // 바깥(구글·원드라이브)이 기억한 접근 토큰을 401로 거절하면 그 토큰을 버린다(다음 요청에서 새로 받음).
      if (r.status === 401) forgetToken((init.headers as Record<string, string> | undefined)?.Authorization);
      return r;
    } catch {
      log(stage + "_unreachable");
      throw new Fail(503, "cloud_unavailable");
    }
  }
  async function body(r: Response) {
    try {
      return await r.json();
    } catch {
      return null;
    }
  }
  const drop = async (r: Response) => {
    try { await r.body?.cancel(); } catch { /* ignore */ }
  };

  // ---- Supabase(service role, PostgREST) ----
  async function db(stage: string, path: string, init: RequestInit = {}, prefer = "") {
    const r = await call("db_" + stage, `${SB}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Accept: "application/json", "Content-Type": "application/json",
        ...(prefer ? { Prefer: prefer } : {}),
      },
    });
    if (!r.ok) {
      log("db_" + stage + "_" + r.status);
      await drop(r);
      throw new Fail(503, "store_unavailable");
    }
    if (r.status === 204) return null;
    return await body(r);
  }
  const rows = async (stage: string, path: string) => {
    const v = await db(stage, path);
    return Array.isArray(v) ? v as Record<string, unknown>[] : [];
  };
  // 색인 줄을 끝까지(FILES-천개넘는폴더): PostgREST는 답 하나를 정해 둔 줄 수(운영 1,000줄)에서 말없이 자른다 — limit=5000이라 적어도 1,000줄만 왔다.
  //   item_id 차례로 '마지막으로 받은 id 다음부터' 이어 읽는다(건너뛰기 없음 — 읽는 사이 줄이 바뀌어도 빠짐·겹침 없음). path는 app_cloud_items 조건(select에 item_id 포함).
  //   쪽 크기는 서버가 자르는 줄 수의 절반이라, 적게 온 것이 '끝'인지 '잘림'인지 헷갈리지 않는다.
  const rowsAll = async (stage: string, path: string) => {
    const out: Record<string, unknown>[] = [];
    let after = "";
    for (let turn = 0; turn < ROWS_ALL_MAX_PAGES; turn++) {
      const part = await rows(stage, `${path}&order=item_id.asc&limit=${ROWS_ALL_PAGE}` + (after ? `&item_id=gt.${encodeURIComponent(after)}` : ""));
      out.push(...part);
      if (part.length < ROWS_ALL_PAGE) return out;
      after = String(part[part.length - 1].item_id);
    }
    log(stage + "_too_many");
    throw new Fail(503, "store_unavailable");
  };

  // 전체 기능(full_app) 판정: 서버 허용 표를 서버 키로 읽는다(app_workspace_is_full, 읽기만). 못 읽으면 닫힌 쪽.
  const fullGate = (ws: string) => createSlimGate("cloud-files", slimFullRestReader(
    (path: string, init: RequestInit) => db("full_app", path, init), ws));

  // ---- 문: 로그인 → owner(정확히 1개). 연결은 그 작업공간 행으로만(gdToken·odToken) ----
  async function authorize(jwt: string) {
    const ur = await call("auth", `${SB}/auth/v1/user`, { headers: { apikey: ANON || SERVICE, Authorization: `Bearer ${jwt}` } });
    const user = await body(ur);
    if (ur.status >= 500) throw new Fail(503, "auth_unavailable");
    if (!ur.ok || typeof user?.id !== "string") throw new Fail(401, "session_required");
    if (isDelegatedToken(jwt)) throw new Fail(401, "session_required");
    const members = await rows("member", `app_workspace_members?user_id=eq.${encodeURIComponent(user.id)}&role=eq.owner&select=workspace_id`);
    if (members.length !== 1 || typeof members[0].workspace_id !== "string") throw new Fail(403, "forbidden");
    return { workspaceId: members[0].workspace_id as string, userId: user.id as string };
  }
  // 구글 연결: 그 작업공간의 app_drive_connections 행(작업공간 id는 늘 서버가 정한 값). 행이 없으면 null.
  async function gdConnection(workspaceId: string) {
    if (!isUuid(workspaceId)) throw new Fail(500, "drive_workspace_missing");
    const c = (await rows("gd_conn", `app_drive_connections?workspace_id=eq.${workspaceId}&select=google_refresh_token&limit=1`))[0];
    return typeof c?.google_refresh_token === "string" && c.google_refresh_token ? c.google_refresh_token : null;
  }

  // ---- 접근 토큰 기억(S54-16) ----
  // 바깥 접근 토큰만 이 인스턴스 안에서 만료 10분 전까지(길어도 50분) 기억한다. 문(authorize)·연결 행 읽기는 요청마다 그대로.
  // 키 = 출처 + 작업공간 id + 갱신 토큰 지문(SHA-256 앞 16자): 작업공간이 다르거나 다시 연결하면 다른 키라 섞이지 않는다.
  // 같은 순간 같은 키 요청은 토큰 교환 하나를 함께 기다린다. 모범: onedrive-photos/handler.ts accessToken.
  const tokenCache = new Map<string, { token: string; until: number }>();
  const tokenFlights = new Map<string, Promise<string>>();
  const TOKEN_KEEP_MS = 50 * 60 * 1000;
  async function fingerprint(refresh: string) {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(refresh)));
    return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  const tokenKey = async (source: Source, workspaceId: string, refresh: string) => `${source}:${workspaceId}:${await fingerprint(refresh)}`;
  function keepToken(key: string, token: string, expiresIn: unknown) {
    const expires = Number(expiresIn);
    if (Number.isFinite(expires) && expires > 900) tokenCache.set(key, { token, until: now() + Math.min((expires - 600) * 1000, TOKEN_KEEP_MS) });
  }
  function forgetToken(authorization: unknown) {
    if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) return;
    const token = authorization.slice(7);
    for (const [k, v] of tokenCache) if (v.token === token) tokenCache.delete(k);
  }
  async function cachedToken(key: string, fresh: () => Promise<string>): Promise<string> {
    const hit = tokenCache.get(key);
    if (hit && hit.until > now()) return hit.token;
    const going = tokenFlights.get(key);
    if (going) return await going;
    const flight = fresh().finally(() => { if (tokenFlights.get(key) === flight) tokenFlights.delete(key); });
    tokenFlights.set(key, flight);
    return await flight;
  }

  // ---- 구글 토큰(drive 범위 확인). 갱신 토큰은 그 작업공간 연결 행, 앱 값은 그 연결을 내준 창구의 것(S71-01, _shared/google-oauth-clients.mjs) ----
  async function gdToken(workspaceId: string): Promise<string> {
    if (!isUuid(workspaceId)) throw new Fail(500, "drive_workspace_missing");
    let c: { kind: string; client: { client_id: string; client_secret: string }; refreshToken: string };
    try {
      c = await driveRefreshCredentials((path: string) => rows("gd_cred", path), workspaceId, { env: options.env });
    } catch (e) {
      if (e instanceof Fail) throw e;
      const code = e instanceof DriveCredentialError ? e.code : "read_failed";
      if (code === "not_connected") throw new Fail(424, "gd_not_connected");
      throw new Fail(503, "cloud_unavailable");
    }
    const key = await tokenKey("gd", workspaceId + ":" + c.kind, c.refreshToken);
    return await cachedToken(key, () => gdExchange(key, c));
  }
  async function gdExchange(key: string, c: { client: { client_id: string; client_secret: string }; refreshToken: string }): Promise<string> {
    tokenCache.delete(key);
    const res = await refreshAccessToken((url: string, init: RequestInit) => call("gd_token", url, init), c);
    const d = res.data as { access_token?: unknown; error?: unknown; scope?: unknown; expires_in?: unknown };
    if (!res.ok || typeof d?.access_token !== "string" || !d.access_token) {
      log("gd_token_" + res.status);
      if (d?.error === "invalid_grant" || [400, 401].includes(res.status)) throw new Fail(424, "gd_auth_expired");
      throw new Fail(503, "cloud_unavailable");
    }
    let full = scopeHas(d.scope);
    if (typeof d.scope !== "string") {
      const ti = await call("gd_tokeninfo", "https://oauth2.googleapis.com/tokeninfo", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: d.access_token }),
      });
      full = ti.ok && scopeHas((await body(ti))?.scope);
    }
    if (!full) throw new Fail(424, "gd_scope_missing");
    keepToken(key, d.access_token, d.expires_in);
    return d.access_token;
  }

  // ---- 원드라이브 토큰(연결 행의 갱신 토큰, 범위 Files.ReadWrite 확인. 새 갱신 토큰이 오면 바꿔 저장) ----
  function odConfig() {
    const clientId = options.env("ONEDRIVE_CLIENT_ID") || "", secret = options.env("ONEDRIVE_CLIENT_SECRET") || "",
      tenant = options.env("ONEDRIVE_TENANT") || "common";
    if (!clientId || secret.length < 16 || !/^[A-Za-z0-9.-]{1,80}$/.test(tenant)) throw new Fail(424, "od_not_configured");
    return { clientId, secret, tenant };
  }
  async function odConnection(workspaceId: string) {
    const c = (await rows("od_conn", `app_onedrive_connections?workspace_id=eq.${workspaceId}&select=refresh_token,scope`))[0];
    if (!c || typeof c.refresh_token !== "string" || !c.refresh_token) throw new Fail(424, "od_not_connected");
    if (!scopeAllowed(normalizeScopes(c.scope))) throw new Fail(424, "od_reconnect_needed");
    return c as { refresh_token: string; scope: string };
  }
  async function odToken(workspaceId: string): Promise<string> {
    const conn = await odConnection(workspaceId);
    const c = odConfig();
    return await cachedToken(await tokenKey("od", workspaceId, conn.refresh_token), () => odExchange(workspaceId, conn, c));
  }
  async function odExchange(workspaceId: string, conn: { refresh_token: string }, c: { clientId: string; secret: string; tenant: string }): Promise<string> {
    const r = await call("od_token", `https://login.microsoftonline.com/${c.tenant}/oauth2/v2.0/token`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: c.clientId, client_secret: c.secret, scope: OD_SCOPE, grant_type: "refresh_token", refresh_token: conn.refresh_token }),
    });
    const d = await body(r);
    if (!r.ok || typeof d?.access_token !== "string" || !d.access_token) {
      log("od_token_" + r.status);
      if (d?.error === "invalid_grant" || [400, 401].includes(r.status)) throw new Fail(424, "od_auth_expired");
      throw new Fail(503, "cloud_unavailable");
    }
    let refresh = conn.refresh_token;
    if (typeof d.refresh_token === "string" && d.refresh_token && d.refresh_token !== conn.refresh_token && d.refresh_token.length <= 4096) {
      await db("od_token_save", `app_onedrive_connections?workspace_id=eq.${workspaceId}`,
        { method: "PATCH", body: JSON.stringify({ refresh_token: d.refresh_token, updated_at: at() }) }, "return=minimal");
      refresh = d.refresh_token;
    }
    // 새 갱신 토큰을 저장했으면 다음 요청이 읽을 그 갱신 토큰의 키로 기억한다(onedrive-photos와 같음).
    tokenCache.delete(await tokenKey("od", workspaceId, conn.refresh_token));
    keepToken(await tokenKey("od", workspaceId, refresh), d.access_token, d.expires_in);
    return d.access_token;
  }

  // ---- 클라우드 호출(상태 → 코드) ----
  async function cloud(stage: string, token: string, url: string, init: RequestInit = {}, ms = 25000) {
    const r = await call(stage, url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } }, ms);
    if (r.status === 404) {
      await drop(r);
      throw new Fail(404, "not_found");
    }
    if (r.status === 429 || r.status === 503) {
      await drop(r);
      throw new Fail(503, "cloud_throttled");
    }
    if (r.status === 401 || r.status === 403) {
      await drop(r);
      log(stage + "_" + r.status);
      throw new Fail(424, "cloud_denied");
    }
    return r;
  }
  async function cloudJson(stage: string, token: string, url: string) {
    const r = await cloud(stage, token, url);
    if (!r.ok) {
      log(stage + "_" + r.status);
      await drop(r);
      if (r.status === 410) throw new Fail(410, "cursor_expired");
      if (r.status === 400) throw new Fail(400, "cloud_bad_request");
      throw new Fail(502, "cloud_unavailable");
    }
    const d = await body(r);
    if (!d || typeof d !== "object") throw new Fail(502, "cloud_unavailable");
    return d as Record<string, unknown>;
  }
  // 원드라이브가 302로 주는 임시 받기 주소(사전 인증, 토큰 없이)를 안전할 때만 따라간다.
  async function odRedirect(stage: string, token: string, url: string, headers: Record<string, string> = {}, ms = 25000) {
    const first = await redirectAddress(await cloud(stage, token, url, { redirect: "manual" }), safeDownloadUrl);
    if (!first.moved) {
      log(stage + "_" + first.status);
      throw new Fail(first.status === 406 || first.status === 400 ? 415 : 502, first.status === 406 || first.status === 400 ? "preview_unsupported" : "cloud_unavailable");
    }
    const loc = first.url;
    if (!loc) throw new Fail(502, "cloud_unavailable");
    const r = await call(stage + "_get", loc.toString(), { headers }, ms);
    if (!r.ok) {
      log(stage + "_get_" + r.status);
      await drop(r);
      throw new Fail(502, "cloud_unavailable");
    }
    return r;
  }

  // ---- 색인 ----
  // 자동 수집 조각(pieces.mjs) 가르기. 위 폴더 두 단계를 이번 묶음 → 색인 → 드라이브(색인에 아직 없는 폴더만) 차례로 찾는다.
  //   드라이브에서 찾은 폴더 줄은 색인에 넣어 다음 쪽이 다시 묻지 않게 한다. 폴더를 못 찾으면(404·남의 폴더) 조각으로 보지 않는다.
  type Folder = { name: unknown; parent_id: unknown } | null;
  async function splitPieces(list: Record<string, unknown>[]) {
    const maybe = list.filter(maybePiece);
    if (!maybe.length) return { keep: list, pieces: [] as Record<string, unknown>[] };
    const ws = String(maybe[0].workspace_id);
    const folders = new Map<string, Folder>();
    for (const r of list) if (r.source === "gd" && r.is_folder === true) folders.set(String(r.item_id), { name: r.name, parent_id: r.parent_id });
    const load = async (ids: string[]) => {
      let need = [...new Set(ids)].filter((id) => !folders.has(id));
      for (let i = 0; i < need.length; i += IN_CHUNK) {
        for (const r of await rows("piece_folders", `app_cloud_items?workspace_id=eq.${ws}&source=eq.gd&is_folder=is.true&item_id=${inList(need.slice(i, i + IN_CHUNK))}&select=item_id,name,parent_id`)) {
          folders.set(String(r.item_id), { name: r.name, parent_id: r.parent_id });
        }
      }
      need = need.filter((id) => !folders.has(id));
      if (!need.length) return;
      const token = await gdToken(ws), root = await rootId("gd", token);
      const found: Record<string, unknown>[] = [];
      for (let i = 0; i < need.length; i += PIECE_FOLDER_LANES) {
        await Promise.all(need.slice(i, i + PIECE_FOLDER_LANES).map(async (id) => {
          const d = await cloudJson("gd_piece_folder", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=${GD_FIELDS}`).catch((e) => {
            if (e instanceof Fail && e.status === 404) return null;
            throw e;
          });
          const row = d ? gdRow(ws, root, d, at()) : null;
          folders.set(id, row?.is_folder === true ? { name: row.name, parent_id: row.parent_id } : null);
          if (row?.is_folder === true) found.push(row);
        }));
      }
      if (found.length) await putRows("piece_folder_upsert", found);
    };
    await load(maybe.map((r) => String(r.parent_id)));
    const up = (r: Record<string, unknown>) => folders.get(String(r.parent_id)) ?? null;
    // 달 폴더처럼 생긴 것의 위만 더 묻는다(보통 폴더의 숫자 이름 json 때문에 드라이브를 더 부르지 않게).
    const months = maybe.map(up).filter((m) => typeof m?.name === "string" && PIECE_MONTH.test(m.name) && typeof m.parent_id === "string");
    if (months.length) await load(months.map((m) => String(m?.parent_id)));
    const out = new Set(maybe.filter((r) => {
      const month = up(r);
      return isPiece(r, month, typeof month?.parent_id === "string" ? folders.get(month.parent_id) : null);
    }));
    return { keep: list.filter((r) => !out.has(r)), pieces: [...out] };
  }
  // 색인에 쓰는 유일한 길. 조각은 넣지 않고, 전에 들어간 조각 줄이 있으면 색인에서만 뺀다(드라이브는 부르지 않음).
  //   kept = 실제로 넣은 줄, removed = 색인에 있다가 빠진 id, pieces = 이번 묶음의 조각 수.
  async function upsertRows(stage: string, list: Record<string, unknown>[]) {
    const { keep, pieces } = await splitPieces(lastById(list));
    await putRows(stage, keep);
    const removed = pieces.length ? await dropIndexed(String(pieces[0].workspace_id), "gd", pieces.map((r) => String(r.item_id))) : [];
    return { kept: keep, removed, pieces: pieces.length };
  }
  async function putRows(stage: string, list: Record<string, unknown>[]) {
    // 한 번에 보내는 줄에 같은 id가 두 번 있으면 Postgres가 그 묶음 전체를 거절한다(ON CONFLICT … cannot affect row a second time).
    // 그러면 그 쪽을 넘기지 못해 처음 훑기가 영원히 그 쪽에서 멈춘다(S50-14). 같은 id는 마지막 것 하나만 보낸다.
    const rows = lastById(list);
    for (let i = 0; i < rows.length; i += UPSERT_CHUNK) {
      await db(stage, "app_cloud_items?on_conflict=workspace_id,source,item_id",
        { method: "POST", body: JSON.stringify(rows.slice(i, i + UPSERT_CHUNK)) }, "resolution=merge-duplicates,return=minimal");
    }
  }
  // 지운 항목과 그 아래(폴더였다면)를 함께 뺀다. 폴더 아래는 40단계까지 따라간다.
  async function deleteTree(ws: string, source: Source, ids: string[]) {
    let level = [...new Set(ids)];
    const removed: string[] = [];
    for (let depth = 0; level.length && depth < MAX_DELETE_DEPTH; depth++) {
      const next: string[] = [];
      for (let i = 0; i < level.length; i += IN_CHUNK) {
        const part = level.slice(i, i + IN_CHUNK);
        const gone = await db("items_delete", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&item_id=${inList(part)}&select=item_id`,
          { method: "DELETE" }, "return=representation");
        for (const g of Array.isArray(gone) ? gone : []) removed.push(String(g.item_id));
        const kids = await rowsAll("items_children", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&parent_id=${inList(part)}&select=item_id`);
        for (const k of kids) next.push(String(k.item_id));
      }
      level = [...new Set(next)];
    }
    if (removed.length) {
      for (let i = 0; i < removed.length; i += IN_CHUNK) {
        await db("stars_delete", `app_cloud_stars?workspace_id=eq.${ws}&source=eq.${source}&item_id=${inList(removed.slice(i, i + IN_CHUNK))}`,
          { method: "DELETE" }, "return=minimal");
      }
    }
    return removed;
  }
  // 색인 줄만 뺀다(파일이라 아래 줄이 없음). 별표 줄도 함께.
  async function dropIndexed(ws: string, source: Source, ids: string[]) {
    const removed: string[] = [];
    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      const gone = await db("items_drop", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&item_id=${inList(ids.slice(i, i + IN_CHUNK))}&select=item_id`,
        { method: "DELETE" }, "return=representation");
      for (const g of Array.isArray(gone) ? gone : []) removed.push(String(g.item_id));
    }
    for (let i = 0; i < removed.length; i += IN_CHUNK) {
      await db("stars_drop", `app_cloud_stars?workspace_id=eq.${ws}&source=eq.${source}&item_id=${inList(removed.slice(i, i + IN_CHUNK))}`,
        { method: "DELETE" }, "return=minimal");
    }
    return removed;
  }
  async function syncRow(ws: string, source: Source) {
    await db("sync_row", "app_cloud_sync?on_conflict=workspace_id,source", { method: "POST", body: JSON.stringify({ workspace_id: ws, source }) },
      "resolution=ignore-duplicates,return=minimal");
    return (await rows("sync_read", `app_cloud_sync?workspace_id=eq.${ws}&source=eq.${source}` +
      "&select=source,cursor,next_page,scan_started_at,index_done_at,synced_at,lock_until,last_error"))[0];
  }
  async function lock(ws: string, source: Source) {
    const t = at(), until = new Date(now() + LOCK_MS).toISOString();
    const got = await db("sync_lock", `app_cloud_sync?workspace_id=eq.${ws}&source=eq.${source}&or=(lock_until.is.null,lock_until.lt.${encodeURIComponent(t)})`,
      { method: "PATCH", body: JSON.stringify({ lock_until: until, updated_at: t }) }, "return=representation");
    return Array.isArray(got) && got.length === 1;
  }
  async function save(ws: string, source: Source, patch: Record<string, unknown>) {
    await db("sync_save", `app_cloud_sync?workspace_id=eq.${ws}&source=eq.${source}`,
      { method: "PATCH", body: JSON.stringify({ ...patch, updated_at: at() }) }, "return=minimal");
  }
  // 처음 훑기가 끝나면 이번 훑기에서 안 보인 옛 줄(지워졌거나 내 것이 아니게 된 것)을 뺀다.
  async function sweep(ws: string, source: Source, since: string) {
    const gone = await db("items_sweep", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&seen_at=lt.${encodeURIComponent(since)}&select=item_id`,
      { method: "DELETE" }, "return=representation");
    const ids = (Array.isArray(gone) ? gone : []).map((g) => String(g.item_id));
    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      await db("stars_sweep", `app_cloud_stars?workspace_id=eq.${ws}&source=eq.${source}&item_id=${inList(ids.slice(i, i + IN_CHUNK))}`,
        { method: "DELETE" }, "return=minimal");
    }
    return ids;
  }

  type Step = { changed: Record<string, unknown>[]; removed: string[]; more: boolean; done: boolean };

  // 원드라이브: /me/drive/root/delta 하나로 처음 훑기와 따라가기를 함께 한다(쪽 주소 next_page, 끝 주소 cursor).
  async function odStep(ws: string, s: Record<string, unknown>, token: string, step: Step) {
    const root = await cloudJson("od_root", token, `${GRAPH}/me/drive/root?$select=id`);
    if (!validItemId(root.id)) throw new Fail(502, "cloud_unavailable");
    const start = now();
    let url = (s.next_page as string) || (s.cursor as string) || `${GRAPH}/me/drive/root/delta?$select=${OD_SELECT}`;
    let scanFrom = s.scan_started_at as string | null;
    if (!s.cursor && !s.next_page) {
      scanFrom = at();
      await save(ws, "od", { scan_started_at: scanFrom, index_done_at: null });
    }
    for (let page = 0; page < SYNC_MAX_PAGES && now() - start < SYNC_BUDGET_MS; page++) {
      const safe = safeGraph(url);
      if (!safe) throw new Fail(502, "cloud_unavailable");
      let d: Record<string, unknown>;
      try {
        d = await cloudJson("od_delta", token, safe);
      } catch (e) {
        // 410(resyncRequired): 커서가 만료됐다. 그 출처만 처음부터 다시 훑는다(기존 색인은 남겨 둠, 끝나면 옛 줄만 뺌).
        if (e instanceof Fail && e.status === 410) {
          scanFrom = at();
          await save(ws, "od", { cursor: null, next_page: null, scan_started_at: scanFrom, index_done_at: null });
          url = `${GRAPH}/me/drive/root/delta?$select=${OD_SELECT}`;
          continue;
        }
        throw e;
      }
      const stamp = at();
      // 원드라이브 delta는 같은 항목을 한 쪽 안에 여러 번 줄 수 있다(Graph 문서: 마지막 것을 쓴다). 지움 → 다시 생김도 마지막 상태만 본다.
      const items = lastDeltaItems(Array.isArray(d.value) ? d.value as Record<string, unknown>[] : []);
      const list = items.map((it) => odRow(ws, root.id as string, it, stamp)).filter(Boolean) as Record<string, unknown>[];
      await upsertRows("od_upsert", list);
      step.changed.push(...lastById(list));
      const gone = items.filter((it) => it.deleted && validItemId(it.id)).map((it) => it.id as string);
      if (gone.length) step.removed.push(...await deleteTree(ws, "od", gone));
      const next = safeGraph(d["@odata.nextLink"]), delta = safeGraph(d["@odata.deltaLink"]);
      if (next) {
        url = next;
        await save(ws, "od", { next_page: next });
        continue;
      }
      if (!delta) throw new Fail(502, "cloud_unavailable");
      const patch: Record<string, unknown> = { cursor: delta, next_page: null, synced_at: at(), last_error: null };
      if (scanFrom) {
        step.removed.push(...await sweep(ws, "od", scanFrom));
        Object.assign(patch, { scan_started_at: null, index_done_at: at() });
      }
      await save(ws, "od", patch);
      step.done = true;
      return;
    }
    step.more = true;
  }
  const safeGraph = (v: unknown) => {
    if (typeof v !== "string") return null;
    try {
      const u = new URL(v);
      return u.protocol === "https:" && u.hostname === "graph.microsoft.com" && !u.username && !u.password && !u.port ? u.toString() : null;
    } catch {
      return null;
    }
  };

  // 구글: 처음 훑기는 changes 시작 토큰을 먼저 받아 cursor에 두고 files.list로 끝까지(next_page = "list:" + 쪽 토큰).
  //   끝나면 그 시작 토큰으로 changes.list를 따라간다(토큰은 만료되지 않음, Drive v3 changes.list 문서 2026-11-02 확인).
  async function gdStep(ws: string, s: Record<string, unknown>, token: string, step: Step) {
    const root = await cloudJson("gd_root", token, `${DRIVE}/files/root?fields=id`);
    if (!isGdId(root.id)) throw new Fail(502, "cloud_unavailable");
    const start = now();
    let cursor = s.cursor as string | null, nextPage = s.next_page as string | null, scanFrom = s.scan_started_at as string | null;
    if (!cursor || (!nextPage && !s.index_done_at)) {
      const t = await cloudJson("gd_start", token, `${DRIVE}/changes/startPageToken`);
      if (typeof t.startPageToken !== "string" || t.startPageToken.length > 4000) throw new Fail(502, "cloud_unavailable");
      cursor = t.startPageToken;
      nextPage = "list:";
      scanFrom = at();
      await save(ws, "gd", { cursor, next_page: nextPage, scan_started_at: scanFrom, index_done_at: null });
    }
    for (let page = 0; page < SYNC_MAX_PAGES && now() - start < SYNC_BUDGET_MS; page++) {
      const stamp = at();
      if (nextPage && nextPage.startsWith("list:")) {
        const u = new URL(`${DRIVE}/files`);
        u.searchParams.set("q", "'me' in owners and trashed=false");
        u.searchParams.set("spaces", "drive");
        u.searchParams.set("pageSize", "1000");
        u.searchParams.set("fields", `nextPageToken,files(${GD_FIELDS})`);
        if (nextPage.length > 5) u.searchParams.set("pageToken", nextPage.slice(5));
        const d = await cloudJson("gd_list", token, u.toString());
        const list = (Array.isArray(d.files) ? d.files as Record<string, unknown>[] : [])
          .map((f) => gdRow(ws, root.id as string, f, stamp)).filter(Boolean) as Record<string, unknown>[];
        const put = await upsertRows("gd_upsert", list);
        step.changed.push(...put.kept);
        step.removed.push(...put.removed);
        if (typeof d.nextPageToken === "string" && d.nextPageToken && d.nextPageToken.length < 3990) {
          nextPage = "list:" + d.nextPageToken;
          await save(ws, "gd", { next_page: nextPage });
          continue;
        }
        if (scanFrom) step.removed.push(...await sweep(ws, "gd", scanFrom));
        nextPage = null;
        await save(ws, "gd", { next_page: null, scan_started_at: null, index_done_at: at() });
        continue;
      }
      const u = new URL(`${DRIVE}/changes`);
      u.searchParams.set("pageToken", cursor as string);
      u.searchParams.set("spaces", "drive");
      u.searchParams.set("restrictToMyDrive", "true");
      u.searchParams.set("includeRemoved", "true");
      u.searchParams.set("pageSize", "1000");
      u.searchParams.set("fields", `nextPageToken,newStartPageToken,changes(fileId,removed,file(${GD_FIELDS}))`);
      let d: Record<string, unknown>;
      try {
        d = await cloudJson("gd_changes", token, u.toString());
      } catch (e) {
        // 토큰이 받아들여지지 않으면(구글 400·410) 그 출처만 처음부터 다시 훑는다(일시 오류 5xx는 그대로 실패로 두고 다음에 다시).
        if (e instanceof Fail && (e.status === 410 || e.status === 400)) {
          await save(ws, "gd", { cursor: null, next_page: null, index_done_at: null, last_error: "GD_CURSOR_RESET" });
          step.more = true;
          return;
        }
        throw e;
      }
      // 같은 파일의 바뀜이 한 쪽에 두 번 오면 마지막 것만(위 원드라이브와 같은 규칙).
      const byFile = new Map<string, Record<string, unknown>>();
      for (const c of Array.isArray(d.changes) ? d.changes as Record<string, unknown>[] : []) {
        const k = isGdId(c.fileId) ? c.fileId as string : isGdId((c.file as Record<string, unknown> | undefined)?.id) ? String((c.file as Record<string, unknown>).id) : "";
        if (!k) continue;
        byFile.delete(k);
        byFile.set(k, c);
      }
      const changes = [...byFile.values()];
      const up: Record<string, unknown>[] = [], gone: string[] = [];
      for (const c of changes) {
        const row = c.removed === true || !c.file ? null : gdRow(ws, root.id as string, c.file as Record<string, unknown>, stamp);
        if (row) up.push(row);
        else if (isGdId(c.fileId)) gone.push(c.fileId as string);
      }
      const put = await upsertRows("gd_upsert", up);
      step.changed.push(...put.kept);
      step.removed.push(...put.removed);
      if (gone.length) step.removed.push(...await deleteTree(ws, "gd", gone));
      const next = typeof d.nextPageToken === "string" ? d.nextPageToken : null;
      const fresh = typeof d.newStartPageToken === "string" ? d.newStartPageToken : null;
      if (next && next.length <= 4000) {
        cursor = next;
        await save(ws, "gd", { cursor });
        continue;
      }
      if (!fresh || fresh.length > 4000) throw new Fail(502, "cloud_unavailable");
      await save(ws, "gd", { cursor: fresh, synced_at: at(), last_error: null });
      step.done = true;
      return;
    }
    step.more = true;
  }

  // ---- 대상 확인: 색인 안(그 작업공간·출처)에 있고 휴지통이 아닌 파일만 ----
  async function indexed(ws: string, source: Source, id: string, folderOk = false) {
    const r = (await rows("item_pick", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&item_id=eq.${encodeURIComponent(id)}` +
      "&select=item_id,name,is_folder,mime,trashed&limit=1"))[0];
    if (!r || r.trashed === true || (!folderOk && r.is_folder === true)) throw new Fail(404, "not_in_index");
    return r;
  }
  function target(b: Record<string, unknown>) {
    if (!isSource(b.source)) throw new Fail(400, "source_invalid");
    if (!isItemId(b.id) || (b.source === "gd" && !isGdId(b.id))) throw new Fail(400, "id_invalid");
    return { source: b.source, id: b.id };
  }
  const tokenFor = (ws: string, source: Source) => (source === "od" ? odToken(ws) : gdToken(ws));
  function stream(r: Response, extra: Record<string, string> = {}, name?: string) {
    const t = servedType(r.headers.get("content-type"));
    const out: Record<string, string> = {
      ...cors, "Content-Type": t.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox", ...extra,
    };
    if (!t.inline) out["Content-Disposition"] = "attachment" + (name ? `; filename*=UTF-8''${encodeURIComponent(name)}` : "");
    for (const h of ["content-length", "content-range", "accept-ranges"]) {
      const v = r.headers.get(h);
      if (v) out[h] = v;
    }
    return new Response(r.body, { status: r.status === 206 ? 206 : 200, headers: out });
  }

  // ---- 쓰기 도움(S48-45) ----
  // 클라우드에 바꾸는 요청. 같은 이름(409·412)은 name_taken. 그 밖 실패는 코드로만(본문·이름은 로그에 남기지 않음).
  async function cloudWrite(stage: string, token: string, url: string, method: "POST" | "PATCH" | "DELETE", payload?: unknown) {
    const r = await cloud(stage, token, url, {
      method, ...(payload === undefined ? {} : { body: JSON.stringify(payload), headers: { "Content-Type": "application/json; charset=utf-8" } }),
    });
    if (r.status === 409 || r.status === 412) {
      await drop(r);
      throw new Fail(409, "name_taken");
    }
    if (!r.ok) {
      log(stage + "_" + r.status);
      await drop(r);
      throw new Fail(r.status === 400 ? 400 : 502, r.status === 400 ? "cloud_bad_request" : "cloud_unavailable");
    }
    if (r.status === 204) return {} as Record<string, unknown>;
    return ((await body(r)) || {}) as Record<string, unknown>;
  }
  const mustConfirm = (b: Record<string, unknown>) => {
    if (b.confirm !== true) throw new Fail(400, "confirm_required");
  };
  async function rootId(source: Source, token: string) {
    const d = source === "od" ? await cloudJson("od_root", token, `${GRAPH}/me/drive/root?$select=id`) : await cloudJson("gd_root", token, `${DRIVE}/files/root?fields=id`);
    if (source === "od" ? !validItemId(d.id) : !isGdId(d.id)) throw new Fail(502, "cloud_unavailable");
    return d.id as string;
  }
  const rowOf = (ws: string, source: Source, root: string, d: Record<string, unknown>) => {
    const row = source === "od" ? odRow(ws, root, d, at()) : gdRow(ws, root, d, at());
    if (!row) throw new Fail(502, "cloud_unavailable");
    return row as Record<string, unknown>;
  };
  async function manyIndexed(ws: string, source: Source, ids: string[]) {
    const found: Record<string, unknown>[] = [];
    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      found.push(...await rows("items_pick", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&item_id=${inList(ids.slice(i, i + IN_CHUNK))}` +
        "&select=item_id,parent_id,name,is_folder,mime,size_bytes,hash,trashed&limit=200"));
    }
    const byId = new Map(found.map((r) => [String(r.item_id), r]));
    const list = ids.map((id) => byId.get(id));
    if (list.some((r) => !r || r.trashed === true)) throw new Fail(404, "not_in_index");
    return list as Record<string, unknown>[];
  }
  // 옮길 곳 폴더(null = 맨 위). 색인 안 폴더만.
  async function folderOrRoot(ws: string, source: Source, v: unknown) {
    if (v === null || v === undefined || v === "") return null;
    if (!isItemId(v) || (source === "gd" && !isGdId(v))) throw new Fail(400, "dest_invalid");
    const f = await indexed(ws, source, v, true);
    if (f.is_folder !== true) throw new Fail(400, "dest_invalid");
    return v;
  }
  async function siblingNames(ws: string, source: Source, parent: string | null) {
    // 같은 이름 검사는 그 폴더 전부를 봐야 한다: 앞 1,000줄만 보면 그 뒤에 있는 같은 이름을 놓쳐 번호를 붙이지 않고 올리다 클라우드가 거절한다.
    const list = await rowsAll("items_siblings", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}` +
      `&parent_id=${parent ? "eq." + encodeURIComponent(parent) : "is.null"}&trashed=eq.false&select=item_id,name`);
    return list;
  }
  // 폴더 자기 자신이나 그 아래로 옮기지 않게: 옮길 곳에서 맨 위까지 올라가며 고른 것이 있는지 본다.
  async function ancestors(ws: string, source: Source, id: string | null) {
    const out: string[] = [];
    for (let cur = id, depth = 0; cur && depth <= MAX_DELETE_DEPTH; depth++) {
      out.push(cur);
      const r = (await rows("items_up", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&item_id=eq.${encodeURIComponent(cur)}&select=parent_id&limit=1`))[0];
      cur = typeof r?.parent_id === "string" ? r.parent_id : null;
    }
    return out;
  }
  // 그 클라우드 휴지통으로(F1). 원드라이브 DELETE /me/drive/items/{id}는 원드라이브 휴지통으로 간다(영구 삭제는 별도 동작이고 쓰지 않음).
  //   구글은 trashed:true로만(구글 DELETE는 영구 삭제라 여기서는 쓰지 않음 — 영구 삭제는 purge에서 휴지통 확인 뒤에만).
  async function toTrash(source: Source, token: string, id: string) {
    if (source === "od") await cloudWrite("od_trash", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}`, "DELETE");
    else await cloudWrite("gd_trash", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=id,trashed`, "PATCH", { trashed: true });
  }
  // 여러 개를 4개씩 동시에, 40초 안에 시작한 것만. 못 한 것은 left로 돌려주고 화면이 이어서 부른다.
  async function eachLimited(ids: string[], work: (id: string) => Promise<void>) {
    const start = now(), failed: { id: string; error: string }[] = [], left: string[] = [];
    let next = 0;
    const lane = async () => {
      for (;;) {
        const i = next++;
        if (i >= ids.length) return;
        if (now() - start > WRITE_BUDGET_MS) {
          left.push(ids[i]);
          continue;
        }
        try {
          await work(ids[i]);
        } catch (e) {
          if (!(e instanceof Fail)) log("write_unexpected");
          failed.push({ id: ids[i], error: e instanceof Fail ? e.code : "cloud_unavailable" });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(WRITE_CONCURRENCY, ids.length) }, lane));
    return { failed, left };
  }

  // ---- 클라우드 사이 옮기기(⑦): 받는 대로 조각을 보낸다. 크기·해시를 센다. ----
  type Sent = { bytes: number; md5: string; sha1: string; result: Record<string, unknown> };
  async function* chunks(r: Response) {
    const reader = r.body?.getReader();
    if (!reader) return;
    let buf = new Uint8Array(UPLOAD_CHUNK), fill = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let i = 0;
      while (i < value.length) {
        const n = Math.min(UPLOAD_CHUNK - fill, value.length - i);
        buf.set(value.subarray(i, i + n), fill);
        fill += n;
        i += n;
        if (fill === UPLOAD_CHUNK) {
          yield buf;
          buf = new Uint8Array(UPLOAD_CHUNK);
          fill = 0;
        }
      }
    }
    if (fill) yield buf.subarray(0, fill);
  }
  // 이어 올리기 자리를 연다(원드라이브 upload session·구글 resumable). 주소 자체가 쓰기 권한이라 응답·로그에 싣지 않는다.
  //   origin: 브라우저가 조각을 직접 보낼 때(2-④ 올리기)만 Web2 주소 — 구글은 자리를 연 Origin에서 온 조각만 CORS로 받는다.
  async function openUpload(dest: Source, token: string, parent: string | null, name: string, size: number, mime: string, origin = ""): Promise<string> {
    let upUrl: string | null;
    if (dest === "od") {
      const where = parent ? `items/${encodeURIComponent(parent)}` : "root";
      const d = await cloudWrite("od_session", token, `${GRAPH}/me/drive/${where}:/${encodeURIComponent(name)}:/createUploadSession`, "POST",
        { item: { "@microsoft.graph.conflictBehavior": "rename", name } });
      upUrl = safeUploadUrl("od", d.uploadUrl);
      // 주소(그 자체가 쓰기 권한)는 적지 않고 까닭만: 주소가 없었나, 허용한 호스트가 아니었나.
      if (!upUrl) log(typeof d.uploadUrl === "string" && d.uploadUrl ? "od_session_host" : "od_session_no_url");
    } else {
      const r = await cloud("gd_session", token, `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=${GD_FIELDS}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": mime || "application/octet-stream",
          ...(origin ? { Origin: origin } : {}),
        },
        body: JSON.stringify({ name, parents: [parent ?? "root"] }),
      });
      const loc = r.headers.get("location");
      upUrl = r.ok ? safeUploadUrl("gd", loc) : null;
      if (!r.ok) log("gd_session_" + r.status);
      else if (!upUrl) log(loc ? "gd_session_host" : "gd_session_no_url");
      await drop(r);
    }
    if (!upUrl) throw new Fail(502, "upload_failed");
    return upUrl;
  }
  async function sendAcross(dest: Source, token: string, parent: string | null, name: string, size: number, mime: string, src: Response): Promise<Sent> {
    const md5 = new Md5(), sha1 = new Sha1();
    let sent = 0, result: Record<string, unknown> | null = null;
    if (dest === "od" && size <= OD_SIMPLE_MAX) {
      // 작은 파일(0바이트 포함)은 한 번에(이어 올리기는 0바이트를 받지 않음).
      const parts: Uint8Array[] = [];
      for await (const c of chunks(src)) parts.push(c.slice());
      const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      parts.reduce((o, p) => (all.set(p, o), o + p.length), 0);
      if (all.length !== size) throw new Fail(502, "size_mismatch");
      md5.update(all); sha1.update(all); sent = all.length;
      const where = parent ? `items/${encodeURIComponent(parent)}` : "root";
      const r = await cloud("od_put", token, `${GRAPH}/me/drive/${where}:/${encodeURIComponent(name)}:/content?@microsoft.graph.conflictBehavior=rename`,
        { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: all });
      if (!r.ok) {
        log("od_put_" + r.status);
        await drop(r);
        throw new Fail(502, "upload_failed");
      }
      result = await body(r);
      return { bytes: sent, md5: md5.hex(), sha1: sha1.hex(), result: result || {} };
    }
    const upUrl = await openUpload(dest, token, parent, name, size, mime);
    const put = async (part: Uint8Array<ArrayBuffer> | null) => {
      const range = part ? `bytes ${sent}-${sent + part.length - 1}/${size}` : `bytes */${size}`;
      // 이어 올리기 주소는 그 자체가 권한이라 토큰을 붙이지 않는다.
      const r = await call(dest + "_chunk", upUrl as string, {
        method: "PUT", headers: { "Content-Range": range, "Content-Length": String(part ? part.length : 0) }, body: part ?? new Uint8Array(),
      }, 120000);
      if (r.status === 308 || r.status === 202) {
        await drop(r);
        return null;
      }
      if (!r.ok) {
        log(dest + "_chunk_" + r.status);
        await drop(r);
        throw new Fail(502, "upload_failed");
      }
      return (await body(r)) as Record<string, unknown> | null;
    };
    for await (const c of chunks(src)) {
      if (sent + c.length > size) throw new Fail(502, "size_mismatch");
      md5.update(c); sha1.update(c);
      result = await put(c);
      sent += c.length;
    }
    if (sent !== size) throw new Fail(502, "size_mismatch");
    if (!result && size === 0) result = await put(null);
    if (!result) throw new Fail(502, "upload_failed");
    return { bytes: sent, md5: md5.hex(), sha1: sha1.hex(), result };
  }

  // 클라우드 사이 보내기(across 옮기기·copy 복사 공용, ⑦·2-①): 파일 1개·200MB까지. 구글 문서류(받을 수 없는 것)·폴더는 안 됨.
  //   원본을 받는 대로 새 곳에 조각으로 보내고, 보낸 크기 = 원본 크기 = 새 파일 크기, 해시(원본 색인·새 파일이 주는 것)가 맞을 때만 새 줄을 색인에 넣는다.
  //   맞지 않으면 새로 만든 것을 그 클라우드 휴지통으로 보내고 verify_failed. 원본은 여기서 건드리지 않는다(옮기기면 부른 쪽이 휴지통으로).
  //   받을 곳에 같은 이름이 있으면 번호를 붙여 둘 다 둔다(H-3, 덮어쓰기 없음).
  async function sendBetween(ws: string, source: Source, id: string, dest: Source, toRaw: unknown) {
    const item = (await manyIndexed(ws, source, [id]))[0];
    if (item.is_folder === true) throw new Fail(400, "across_folder");
    const mime = String(item.mime || "");
    if (source === "gd" && mime.startsWith("application/vnd.google-apps.")) throw new Fail(415, "across_unsupported");
    const size = Number(item.size_bytes);
    if (item.size_bytes === null || !Number.isSafeInteger(size) || size < 0) throw new Fail(400, "size_unknown");
    if (size > ACROSS_MAX_BYTES) throw new Fail(413, "too_large");
    const to = await folderOrRoot(ws, dest, toRaw);
    const name = uniqueName(String(item.name), (await siblingNames(ws, dest, to)).map((r) => String(r.name)));
    const [srcToken, dstToken] = await Promise.all([tokenFor(ws, source), tokenFor(ws, dest)]);
    const dstRoot = await rootId(dest, dstToken);
    const src = source === "od"
      ? await odRedirect("od_across_get", srcToken, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}/content`, {}, ACROSS_MS)
      : await cloud("gd_across_get", srcToken, `${DRIVE}/files/${encodeURIComponent(id)}?alt=media`, {}, ACROSS_MS);
    if (!src.ok) {
      log("across_get_" + src.status);
      await drop(src);
      throw new Fail(502, "cloud_unavailable");
    }
    const len = src.headers.get("content-length");
    if (len !== null && Number(len) !== size) {
      await drop(src);
      throw new Fail(409, "changed_since_index");
    }
    const sent = await sendAcross(dest, dstToken, to, name, size, mime, src);
    const row = rowOf(ws, dest, dstRoot, sent.result);
    // 맞추기: 크기, 원본 색인 해시, 새 파일 해시(구글 md5 / 원드라이브 sha1, 있는 것만).
    const srcHash = String(item.hash || ""), dstHash = String(row.hash || "");
    const mine = (h: string) => h.startsWith("md5:") ? h === "md5:" + sent.md5 : h.startsWith("sha1:") ? h === "sha1:" + sent.sha1 : true;
    const good = sent.bytes === size && row.size_bytes === size && mine(srcHash) && mine(dstHash);
    if (!good) {
      log("across_verify_failed");
      await toTrash(dest, dstToken, String(row.item_id)).catch(() => log("across_cleanup_failed"));
      throw new Fail(502, "verify_failed");
    }
    await upsertRows("write_upsert", [row]);
    return { row, srcToken };
  }

  // ---- 같은 클라우드 안 복사(2-①) ----
  // 원드라이브 copy는 뒤에서 진행한다(202 + 진행 확인 주소). 진행 확인 주소는 토큰 없이 읽는 주소라 그 클라우드 주소일 때만 따라간다.
  async function odCopy(ws: string, token: string, root: string, id: string, to: string | null, name: string, folder: boolean) {
    const drive = await cloudJson("od_drive", token, `${GRAPH}/me/drive?$select=id`);
    if (typeof drive.id !== "string" || !/^[A-Za-z0-9!_.-]{1,200}$/.test(drive.id)) throw new Fail(502, "cloud_unavailable");
    const r = await cloud("od_copy", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}/copy?@microsoft.graph.conflictBehavior=rename`, {
      method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ parentReference: { driveId: drive.id, id: to ?? root }, name }),
    });
    if (r.status === 409 || r.status === 412) {
      await drop(r);
      throw new Fail(409, "name_taken");
    }
    if (r.status !== 202) {
      log("od_copy_" + r.status);
      await drop(r);
      throw new Fail(r.status === 400 ? 400 : 502, r.status === 400 ? "cloud_bad_request" : "cloud_unavailable");
    }
    const monitor = safeMonitorUrl(r.headers.get("location"));
    await drop(r);
    if (!monitor) return { ok: true, changed: [], removed: [], pending: true };
    let newId: string | null = null;
    for (let i = 0; i < COPY_POLLS; i++) {
      if (i) await new Promise((ok) => setTimeout(ok, COPY_POLL_MS));
      const m = await call("od_copy_monitor", monitor, { redirect: "manual" }, 15000);
      const d = m.status === 200 || m.status === 202 ? await body(m) as Record<string, unknown> | null : (await drop(m), null);
      if (m.status >= 300 && m.status < 400) break; // 끝났고 새 항목으로 넘기는 경우: 다음 맞추기가 들여온다.
      const st = String(d?.status || "");
      if (st === "failed") throw new Fail(502, "copy_failed");
      if (st === "completed") {
        newId = validItemId(d?.resourceId) ? String(d?.resourceId) : null;
        break;
      }
    }
    if (!newId) return { ok: true, changed: [], removed: [], pending: true };
    const it = await cloudJson("od_copy_item", token, `${GRAPH}/me/drive/items/${encodeURIComponent(newId)}?$select=${OD_SELECT}`);
    const row = rowOf(ws, "od", root, it);
    await upsertRows("write_upsert", [row]);
    // 폴더째 복사면 안쪽 줄은 다음 맞추기(delta)가 들여온다.
    return { ok: true, changed: [pickRow(row)], removed: [], reload: folder };
  }
  // 구글 files.copy는 파일만 된다. 폴더는 같은 이름 폴더를 만들고 안을 차례로(폴더는 새로 만들고, 파일은 copy) — 먼저 읽기만으로 개수를 세어
  //   COPY_TREE_MAX를 넘거나 너무 깊으면 아무것도 쓰기 전에 folder_too_big. 다 만든 줄은 같은 요청 안에서 색인에 넣는다.
  async function gdChildren(token: string, pid: string) {
    const out: Record<string, unknown>[] = [];
    let pageToken = "";
    for (let page = 0; page < FOLDER_MAX_PAGES; page++) {
      const u = new URL(`${DRIVE}/files`);
      u.searchParams.set("q", `'${pid}' in parents and 'me' in owners and trashed=false`);
      u.searchParams.set("spaces", "drive");
      u.searchParams.set("pageSize", "1000");
      u.searchParams.set("fields", `nextPageToken,files(${GD_FIELDS})`);
      if (pageToken) u.searchParams.set("pageToken", pageToken);
      const d = await cloudJson("gd_children", token, u.toString());
      for (const f of Array.isArray(d.files) ? d.files as Record<string, unknown>[] : []) if (isGdId(f.id) && f.ownedByMe === true) out.push(f);
      pageToken = typeof d.nextPageToken === "string" && d.nextPageToken.length < 3990 ? d.nextPageToken : "";
      if (!pageToken) return out;
    }
    throw new Fail(413, "folder_too_big");
  }
  async function gdCopyFile(token: string, id: string, parent: string, name: string) {
    return await cloudWrite("gd_copy", token, `${DRIVE}/files/${encodeURIComponent(id)}/copy?fields=${GD_FIELDS}`, "POST", { name, parents: [parent] });
  }
  async function gdCopy(ws: string, token: string, root: string, item: Record<string, unknown>, to: string | null, name: string) {
    const id = String(item.item_id);
    if (item.is_folder !== true) {
      const row = rowOf(ws, "gd", root, await gdCopyFile(token, id, to ?? root, name));
      await upsertRows("write_upsert", [row]);
      return { ok: true, changed: [pickRow(row)], removed: [] };
    }
    // 1) 읽기만: 안을 모두 세어 본다.
    type Node = { id: string; name: string; folder: boolean; kids: Node[] };
    const top: Node = { id, name, folder: true, kids: [] };
    let count = 0;
    let level = [top];
    for (let depth = 0; level.length; depth++) {
      if (depth > MAX_DELETE_DEPTH) throw new Fail(413, "folder_too_big");
      const next: Node[] = [];
      for (const n of level) {
        for (const f of await gdChildren(token, n.id)) {
          if (++count > COPY_TREE_MAX) throw new Fail(413, "folder_too_big");
          const k: Node = { id: String(f.id), name: String(f.name || ""), folder: f.mimeType === FOLDER_MIME, kids: [] };
          n.kids.push(k);
          if (k.folder) next.push(k);
        }
      }
      level = next;
    }
    // 2) 쓰기: 폴더를 만들고 안을 채운다(파일은 4개씩 동시에).
    const made: Record<string, unknown>[] = [];
    const start = now();
    let partial = false;
    const mk = async (parent: string, nm: string) => {
      const d = await cloudWrite("gd_mkdir", token, `${DRIVE}/files?fields=${GD_FIELDS}`, "POST", { name: nm, mimeType: FOLDER_MIME, parents: [parent] });
      const row = rowOf(ws, "gd", root, d);
      made.push(row);
      return String(row.item_id);
    };
    const fill = async (n: Node, into: string): Promise<void> => {
      const files = n.kids.filter((k) => !k.folder);
      let i = 0;
      const lane = async () => {
        for (;;) {
          const k = files[i++];
          if (!k) return;
          if (now() - start > COPY_TREE_MS) { partial = true; return; }
          made.push(rowOf(ws, "gd", root, await gdCopyFile(token, k.id, into, k.name)));
        }
      };
      await Promise.all(Array.from({ length: Math.min(WRITE_CONCURRENCY, files.length) }, lane));
      for (const k of n.kids.filter((x) => x.folder)) {
        if (now() - start > COPY_TREE_MS) { partial = true; return; }
        await fill(k, await mk(into, k.name));
      }
    };
    try {
      await fill(top, await mk(to ?? root, name));
    } finally {
      await upsertRows("write_upsert", made);
    }
    const first = made[0];
    return { ok: true, changed: first ? [pickRow(first)] : [], removed: [], copied: made.length, partial };
  }

  // 같은 클라우드 안 복사 한 건(copy action과 작업표 공용). 받을 곳에 같은 이름이 있으면 번호를 붙인다(H-3).
  async function copySame(ws: string, source: Source, id: string, toRaw: unknown) {
    const item = (await manyIndexed(ws, source, [id]))[0];
    const to = await folderOrRoot(ws, source, toRaw);
    if (item.is_folder === true && to && (await ancestors(ws, source, to)).includes(id)) throw new Fail(400, "copy_into_self");
    const name = uniqueName(String(item.name), (await siblingNames(ws, source, to)).map((r) => String(r.name)));
    const token = await tokenFor(ws, source);
    const root = await rootId(source, token);
    return source === "od" ? await odCopy(ws, token, root, id, to, name, item.is_folder === true) : await gdCopy(ws, token, root, item, to, name);
  }

  // ---- 전송 작업표(FILES-통합 2-②, app_cloud_jobs) ----
  // 사람이 누른 job_add(confirm:true)·job_resume만 줄을 '기다림'으로 만든다. 서버 실행(runJobs)은 '기다림·보내는 중'인 줄만 이어 가고,
  //   '일시 정지'·'끝'·'실패'·'건너뜀'은 건드리지 않는다. 한 번 실행은 JOB_STEP_MS만 일하고, 남으면 같은 함수의 job_tick을 다시 부른다
  //   (서버 키 HMAC 열쇠 — 화면은 받지 않음, meeting-transcribe와 같은 방식). 화면이 열려 있으면 job_list가 멈춘 실행을 다시 깨운다.
  // 200MB 넘는 클라우드 사이 파일(big): 원본에서 10MB씩 Range로 받아 이어 올리기 자리에 붙이고, 조각마다 '보낸 바이트'와 해시 중간값을 적는다.
  //   다음 실행은 받을 클라우드에 '어디까지 받았나'를 물어 끊긴 조각부터 잇는다. 다 붙이면 크기·지문(해시)을 맞춘다(sendBetween과 같은 규칙).
  // 이어 올리기 자리 주소는 app_cloud_job_uploads(서버만 읽음)에만 두고 응답·로그에 싣지 않는다.
  const JOBS = "app_cloud_jobs", UPLOADS = "app_cloud_job_uploads";
  class Paused extends Error {}
  const background = options.background ?? ((p: Promise<unknown>) => {
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime as { waitUntil?: (p: Promise<unknown>) => void } | undefined;
    if (rt?.waitUntil) rt.waitUntil(p);
  });
  async function patchJob(stage: string, id: string, guard: string, patch: Record<string, unknown>) {
    const v = await db(stage, `${JOBS}?id=eq.${id}${guard}`, { method: "PATCH", body: JSON.stringify({ ...patch, updated_at: at() }) }, "return=representation");
    return Array.isArray(v) && v.length ? v[0] as Record<string, unknown> : null;
  }
  async function kickTick(ws: string) {
    if (!ANON) return;
    const exp = now() + TICK_TTL_MS;
    try {
      const sig = await tickSign(SERVICE, ws, exp);
      const r = await request(`${SB}/functions/v1/cloud-files`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { Authorization: `Bearer ${ANON}`, apikey: ANON, "Content-Type": "application/json", [TICK_HEADER]: sig },
        body: JSON.stringify({ workspace_id: ws, exp }),
      });
      if (!r.ok) log("job_tick_" + r.status);
      await drop(r);
    } catch {
      log("job_tick_unsent"); // 화면이 열려 있으면 job_list가 다시 깨운다
    }
  }
  // 이어 올리기 자리에 '어디까지 받았나'. gone = 자리가 없어짐(기한 지남) → 처음부터.
  async function remoteOffset(dest: Source, url: string, size: number): Promise<{ gone: boolean; offset: number; result: Record<string, unknown> | null }> {
    const r = dest === "od"
      ? await call("od_up_status", url, { method: "GET" }, 25000)
      : await call("gd_up_status", url, { method: "PUT", headers: { "Content-Range": `bytes */${size}`, "Content-Length": "0" }, body: new Uint8Array() }, 25000);
    if (r.status === 404 || r.status === 410) {
      await drop(r);
      return { gone: true, offset: 0, result: null };
    }
    if (dest === "gd" && r.status === 308) {
      const off = gdOffset(r.headers.get("range"));
      await drop(r);
      if (off === null) throw new Fail(502, "upload_failed");
      return { gone: false, offset: off, result: null };
    }
    if (dest === "gd" && (r.status === 200 || r.status === 201)) return { gone: false, offset: size, result: (await body(r)) as Record<string, unknown> | null };
    if (dest === "od" && r.status === 200) {
      const off = odOffset(await body(r));
      return off === null ? { gone: true, offset: 0, result: null } : { gone: false, offset: off, result: null };
    }
    log("up_status_" + r.status);
    await drop(r);
    throw new Fail(502, "cloud_unavailable");
  }
  // 원본에서 조각 하나(끝 포함). 원본 크기가 그사이 바뀌었으면 changed_since_index.
  async function readRange(src: Source, token: string, id: string, start: number, end: number, size: number) {
    const headers = { Range: `bytes=${start}-${end}` };
    const r = src === "od"
      ? await odRedirect("od_job_get", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}/content`, headers, 120000)
      : await cloud("gd_job_get", token, `${DRIVE}/files/${encodeURIComponent(id)}?alt=media`, { headers }, 120000);
    const whole = r.status === 200 && start === 0 && end === size - 1 && Number(r.headers.get("content-length")) === size;
    if (!(r.status === 206 && rangeOk(r.headers.get("content-range"), start, end, size)) && !whole) {
      log("job_get_" + r.status);
      await drop(r);
      throw new Fail(409, "changed_since_index");
    }
    const part = new Uint8Array(await r.arrayBuffer());
    if (part.length !== end - start + 1) throw new Fail(409, "changed_since_index");
    return part;
  }
  // 조각 하나를 이어 올리기 자리에(토큰 없이). 끝 조각이면 새 파일 정보를 돌려준다.
  async function putPart(dest: Source, url: string, part: Uint8Array, start: number, size: number) {
    const r = await call(dest + "_job_chunk", url, {
      method: "PUT", headers: { "Content-Range": `bytes ${start}-${start + part.length - 1}/${size}`, "Content-Length": String(part.length) },
      body: part as Uint8Array<ArrayBuffer>,
    }, 120000);
    if (r.status === 308 || r.status === 202) {
      await drop(r);
      return null;
    }
    if (r.status === 200 || r.status === 201) return ((await body(r)) || null) as Record<string, unknown> | null;
    log(dest + "_job_chunk_" + r.status);
    await drop(r);
    if (r.status === 404 || r.status === 410) throw new Fail(410, "session_expired");
    if (r.status === 507) throw new Fail(507, "no_space");
    if (r.status === 429 || r.status === 503) throw new Fail(503, "cloud_throttled");
    throw new Fail(502, "upload_failed");
  }
  // 받은 파일 맞추기(sendBetween과 같은 규칙): 크기, 원본 해시, 새 파일 해시. 다르면 새로 만든 것을 휴지통으로.
  async function verifyNew(ws: string, dest: Source, dstToken: string, result: Record<string, unknown>, size: number, srcHash: string,
    sent: { bytes: number; md5: string; sha1: string }) {
    const row = rowOf(ws, dest, await rootId(dest, dstToken), result);
    const dstHash = String(row.hash || "");
    const mine = (h: string) => h.startsWith("md5:") ? h === "md5:" + sent.md5 : h.startsWith("sha1:") ? h === "sha1:" + sent.sha1 : true;
    if (!(sent.bytes === size && row.size_bytes === size && mine(srcHash) && mine(dstHash))) {
      log("job_verify_failed");
      await toTrash(dest, dstToken, String(row.item_id)).catch(() => log("job_cleanup_failed"));
      throw new Fail(502, "verify_failed");
    }
    await upsertRows("write_upsert", [row]);
    return row;
  }
  // 옮기기면 원본을 휴지통으로(맞춘 뒤에만). 못 보내면 원본을 남기고 kept_original.
  async function trashOriginal(ws: string, src: Source, token: string, id: string) {
    try {
      await toTrash(src, token, id);
    } catch {
      return true;
    }
    await deleteTree(ws, src, [id]);
    return false;
  }
  // 큰 파일 한 번 실행분. 'more'면 다음 실행이 잇는다.
  async function bigStep(ws: string, job: Record<string, unknown>, until: number): Promise<"more" | Record<string, unknown>> {
    const id = String(job.id), size = Number(job.size_bytes), src = job.src_source as Source, dest = job.dest_source as Source;
    const srcId = String(job.src_id);
    const [srcToken, dstToken] = await Promise.all([tokenFor(ws, src), tokenFor(ws, dest)]);
    const saved = (await rows("job_upload", `${UPLOADS}?job_id=eq.${id}&select=upload_url,hash_state&limit=1`))[0];
    let url = saved ? safeUploadUrl(dest, saved.upload_url) : null;
    let md5 = new Md5(), sha1 = new Sha1(), hashed = 0, remote = 0;
    let result: Record<string, unknown> | null = null;
    if (url) {
      try {
        const st = saved.hash_state as { sent: number; md5: unknown; sha1: unknown };
        md5 = Md5.from(st.md5);
        sha1 = Sha1.from(st.sha1);
        hashed = st.sent;
        if (!Number.isSafeInteger(hashed) || hashed < 0 || hashed > size || hashed !== (st.md5 as { total: number }).total) throw new Error("state");
      } catch {
        url = null;
      }
    }
    if (url) {
      const q = await remoteOffset(dest, url, size);
      // 받을 쪽이 우리가 센 것보다 덜 받았거나, 조각 경계가 아니면 처음부터(이름이 같은 반쪽 파일은 생기지 않는다 — 자리는 끝나기 전엔 파일이 아님).
      if (q.gone || q.offset < hashed || q.offset > size || (q.offset !== size && q.offset % UPLOAD_CHUNK)) url = null;
      else {
        remote = q.offset;
        result = q.result;
      }
    }
    if (!url) {
      const item = (await manyIndexed(ws, src, [srcId]))[0];
      if (Number(item.size_bytes) !== size) throw new Fail(409, "changed_since_index");
      const to = await folderOrRoot(ws, dest, job.dest_parent);
      const name = uniqueName(String(job.name), (await siblingNames(ws, dest, to)).map((r) => String(r.name)));
      url = await openUpload(dest, dstToken, to, name, size, String(job.mime || ""));
      md5 = new Md5();
      sha1 = new Sha1();
      hashed = 0;
      remote = 0;
      result = null;
      await db("job_upload_open", `${UPLOADS}?on_conflict=job_id`, {
        method: "POST", body: JSON.stringify({ job_id: id, upload_url: url, hash_state: { sent: 0, md5: md5.state(), sha1: sha1.state() }, updated_at: at() }),
      }, "resolution=merge-duplicates,return=minimal");
      if (!(await patchJob("job_progress", id, "&status=eq.running", { sent_bytes: 0 }))) throw new Paused();
    }
    while (!result && hashed < size) {
      if (now() > until) {
        await patchJob("job_release", id, "&status=eq.running", { lease_until: null });
        return "more";
      }
      const rg = nextRange(hashed, size, UPLOAD_CHUNK) as { start: number; end: number };
      const part = await readRange(src, srcToken, srcId, rg.start, rg.end, size);
      md5.update(part);
      sha1.update(part);
      // 받을 쪽이 이미 받은 조각(앞 실행이 붙이고 적기 전에 끊긴 것)은 해시만 다시 센다.
      if (rg.start >= remote) result = await putPart(dest, url, part, rg.start, size);
      hashed = rg.end + 1;
      if (!result && hashed < size) {
        await db("job_upload_save", `${UPLOADS}?job_id=eq.${id}`, {
          method: "PATCH", body: JSON.stringify({ hash_state: { sent: hashed, md5: md5.state(), sha1: sha1.state() }, updated_at: at() }),
        }, "return=minimal");
        if (!(await patchJob("job_progress", id, "&status=eq.running", { sent_bytes: hashed }))) throw new Paused();
      }
    }
    if (!result && dest === "gd") result = (await remoteOffset(dest, url, size)).result;
    if (!result) throw new Fail(502, "upload_failed");
    const row = await verifyNew(ws, dest, dstToken, result, size, String(job.src_hash || ""), { bytes: hashed, md5: md5.hex(), sha1: sha1.hex() });
    const kept = job.kind === "move" ? await trashOriginal(ws, src, srcToken, srcId) : false;
    await db("job_upload_drop", `${UPLOADS}?job_id=eq.${id}`, { method: "DELETE" }, "return=minimal").catch(() => log("job_upload_drop_failed"));
    return { result_item_id: row.item_id, result_name: row.name, kept_original: kept, sent_bytes: size };
  }
  // 작은 것(200MB 이하·같은 클라우드)은 지금 길 그대로 한 번에.
  async function smallStep(ws: string, job: Record<string, unknown>) {
    const src = job.src_source as Source, dest = job.dest_source as Source, srcId = String(job.src_id);
    if (src !== dest) {
      const { row, srcToken } = await sendBetween(ws, src, srcId, dest, job.dest_parent);
      const kept = job.kind === "move" ? await trashOriginal(ws, src, srcToken, srcId) : false;
      return { result_item_id: row.item_id, result_name: row.name, kept_original: kept, sent_bytes: job.size_bytes ?? 0 };
    }
    const d = await copySame(ws, src, srcId, job.dest_parent) as { changed?: Record<string, unknown>[] };
    const first = d.changed?.[0];
    return { result_item_id: first?.item_id ?? null, result_name: first?.name ?? null, sent_bytes: job.size_bytes ?? 0 };
  }
  async function stepJob(ws: string, job: Record<string, unknown>, until: number) {
    const id = String(job.id);
    try {
      if (Number(job.attempts) > MAX_ATTEMPTS) throw new Fail(500, "too_many_steps");
      const out = job.big === true ? await bigStep(ws, job, until) : await smallStep(ws, job);
      if (out === "more") return "more";
      // 끝: 마지막 조각 뒤에 멈춤을 눌렀어도 파일은 이미 옮겨졌으므로 '끝'으로 적는다.
      await patchJob("job_done", id, "&status=in.(running,paused)", { ...out, status: "done", error_code: null, lease_until: null, finished_at: at() });
    } catch (e) {
      if (e instanceof Paused) return "stop";
      if (!(e instanceof Fail)) log("job_unexpected");
      await patchJob("job_failed", id, "&status=eq.running", {
        status: "failed", error_code: jobCode(e instanceof Fail ? e.code : ""), lease_until: null, finished_at: at(),
      }).catch(() => log("job_fail_save_failed"));
    }
    return "next";
  }
  // 한 번 실행: 그 작업공간의 가장 오래된 '기다림·보내는 중' 줄부터 차례로(한 번에 한 줄씩 — 조금씩 차례로).
  async function runJobs(ws: string) {
    const until = now() + JOB_STEP_MS;
    // 사람 없는 실행이라 줄마다 '만든 사람이 지금도 그 작업공간 owner인지'를 다시 본다(아래 job_owner). 연결도 그 작업공간 행으로만.
    if (!isUuid(ws)) {
      log("job_workspace_invalid");
      return;
    }
    // 이용자 기능 줄이기(이슈 #5071): 줄인 작업공간의 기다리는 클라우드 사이 일은 받지 않고 끝낸다(feature_required, 원본 파일은 그대로).
    // 판정을 읽지 못한 실행은 아무것도 하지 않는다(줄을 끝내지도 받지도 않음 — 다음 실행이 다시 본다).
    let full: boolean;
    try { full = (await db("job_full_app", "rpc/app_workspace_is_full", { method: "POST", body: JSON.stringify({ p_workspace: ws }) })) === true; }
    catch { log("job_full_app_unknown"); return; }
    if (!full) {
      await db("job_slim_end", `${JOBS}?workspace_id=eq.${ws}&origin=eq.cloud&status=in.(queued,running)`, {
        method: "PATCH", body: JSON.stringify({ status: "failed", error_code: "feature_required", lease_until: null, finished_at: at(), updated_at: at() }),
      }, "return=minimal");
      return;
    }
    for (let n = 0; n <= JOB_ADD_MAX; n++) {
      const next = (await rows("job_next", `${JOBS}?workspace_id=eq.${ws}&origin=eq.cloud&status=in.(queued,running)&select=${JOB_COLUMNS}&order=created_at.asc&limit=1`))[0];
      if (!next) return;
      if (now() > until) break;
      const stamp = at();
      const job = await patchJob("job_lease", String(next.id), `&status=in.(queued,running)&or=(lease_until.is.null,lease_until.lt.${stamp})`, {
        status: "running", lease_until: new Date(now() + LEASE_MS).toISOString(), attempts: Number(next.attempts) + 1, started_at: next.started_at ?? stamp,
      });
      if (!job) return; // 다른 실행이 잡고 있다 — 그쪽이 이어 부른다.
      const owner = await rows("job_owner", `app_workspace_members?user_id=eq.${encodeURIComponent(String(job.created_by))}&workspace_id=eq.${ws}&role=eq.owner&select=workspace_id`);
      if (owner.length !== 1) {
        await patchJob("job_failed", String(job.id), "&status=eq.running", { status: "failed", error_code: "feature_required", lease_until: null, finished_at: at() });
        continue;
      }
      const r = await stepJob(ws, job, until);
      if (r === "more") break;
    }
    await kickTick(ws);
  }
  // 서버 안 입구(다음 실행): 사용자 로그인이 아니라 서버 키 HMAC으로만 받는다. 바로 202를 주고 뒤에서 돈다.
  async function jobTick(req: Request) {
    const raw = req.method === "POST" ? await req.text() : "";
    if (raw.length > 512) return json({ ok: false }, 401);
    let b: Record<string, unknown> | null = null;
    try {
      b = JSON.parse(raw);
    } catch {
      b = null;
    }
    if (!SERVICE || !b || !(await tickCheck(SERVICE, b, req.headers.get(TICK_HEADER), now()))) return json({ ok: false }, 401);
    background(runJobs(String(b.workspace_id)).catch(() => log("job_run_failed")));
    return json({ ok: true }, 202);
  }
  // 서버 예약 입구(S49-32, H-6 '화면을 닫아도 계속'): 서버 실행이 조각 도중 강제로 끝나 다음 부름(job_tick)이 끊기고 화면도 닫혀 있으면
  //   멈춘 채로 남는다. GitHub 예약이 5분마다 이 입구를 불러, 멈춘 줄이 있으면 다음 실행 한 번을 깨운다(job_list의 needsKick과 같은 판정).
  //   열쇠: 비밀 머리(CLOUD_FILES_CRON_SECRET)만. 사용자 문을 거치지 않으므로 할 수 있는 일을 이것 하나로 좁힌다:
  //   - 작업공간은 서버가 표에서 정한다(기다림·보내는 중 클라우드 줄이 있는 작업공간들, 많아야 CRON_WS_MAX곳). 몸통은 빈 {}만.
  //     작업공간마다 아래 판정·lease를 따로 한다(S62-11: 운영자 작업공간 하나에서 여러 작업공간으로).
  //   - 'origin cloud'(사람이 job_add·job_resume로 시작한 클라우드 사이 줄)의 '기다림·보내는 중'만 본다. 일시 정지·끝·실패·건너뜀·기기 줄은 보지 않는다.
  //   - 누가 잡고 있으면(lease 기한 안) 깨우지 않는다. 깨운 실행도 줄마다 lease를 다시 잡으므로 두 실행이 한 줄을 동시에 잡지 않는다.
  //   - 한 번에: 살펴보기 CRON_SCAN_MAX줄, 이어 받기는 runJobs 한 번(JOB_STEP_MS 안, 한 줄씩, 남으면 job_tick 사슬로 이어 감).
  async function cronSweep(req: Request) {
    if (req.method !== "POST" || req.headers.has(TICK_HEADER) || FOREIGN_SECRET_HEADERS.some((h) => req.headers.has(h))) return json({ ok: false }, 401);
    if (!(await cronSecretMatches(req.headers.get(CRON_HEADER), options.env(CRON_SECRET_NAME)))) return json({ ok: false }, 401);
    const raw = (await req.text()).trim();
    if (raw !== "" && raw !== "{}") return json({ ok: false, error: "body_invalid" }, 400);
    if (!SB || !SERVICE) throw new Fail(503, "not_ready");
    const seen = await rows("cron_ws", `${JOBS}?origin=eq.cloud&status=in.(${JOB_ACTIVE.join(",")})` +
      `&select=workspace_id&order=created_at.asc&limit=${CRON_SCAN_MAX}`);
    const spaces = [...new Set(seen.map((r) => r.workspace_id).filter((w): w is string => typeof w === "string" && isUuid(w)))].slice(0, CRON_WS_MAX);
    let active = 0, kicked = 0;
    for (const ws of spaces) {
      const list = await rows("cron_active", `${JOBS}?workspace_id=eq.${ws}&origin=eq.cloud&status=in.(${JOB_ACTIVE.join(",")})` +
        `&select=${JOB_COLUMNS}&order=created_at.asc&limit=${CRON_SCAN_MAX}`);
      active += list.length;
      if (needsKick(list, now())) {
        kicked++;
        background(runJobs(ws).catch(() => log("cron_run_failed")));
      }
    }
    return json({ ok: true, active, kicked: kicked > 0 });
  }
  function jobsIn(ws: string, ids: { all: boolean; ids: string[] }) {
    return `${JOBS}?workspace_id=eq.${ws}` + (ids.all ? "" : `&id=${inList(ids.ids)}`);
  }

  // ---- 올리기(FILES-통합 2-④, S49-33) ----
  // 기기 줄(origin device)만. 작업공간은 로그인으로 정해진 것(화면이 보낸 값을 쓰지 않음).
  async function deviceJob(ws: string, id: string) {
    const j = (await rows("up_job", `${JOBS}?workspace_id=eq.${ws}&id=eq.${id}&origin=eq.device&select=${JOB_COLUMNS}&limit=1`))[0];
    if (!j) throw new Fail(404, "job_not_found");
    return j;
  }
  // 조각을 보낼 브라우저 주소. Web2 주소가 아니면 자리를 열지 않는다(머리 없음 = 브라우저 밖 호출, CORS와 무관).
  function webOrigin(req: Request) {
    const o = req.headers.get("Origin");
    if (!o) return "";
    if (!WEB2_ORIGINS.has(o)) throw new Fail(403, "origin_invalid");
    return o;
  }
  // 올라간 파일 맞추기: 클라우드에 직접 물어(화면이 준 값을 믿지 않음) 받을 폴더·크기가 같고 이 줄을 연 뒤에 만들어진 것만 '끝'.
  async function finishUpload(ws: string, job: Record<string, unknown>, d: Record<string, unknown>) {
    const dest = job.dest_source as Source, size = Number(job.size_bytes);
    const token = await tokenFor(ws, dest);
    const row = rowOf(ws, dest, await rootId(dest, token), d);
    const made = Date.parse(String((dest === "od" ? d.createdDateTime : d.createdTime) || ""));
    const opened = Date.parse(String(job.created_at || ""));
    if (row.size_bytes !== size || (row.parent_id ?? null) !== (job.dest_parent ?? null) || row.trashed === true ||
      !Number.isFinite(made) || !Number.isFinite(opened) || made < opened - 5 * 60 * 1000) {
      log("up_verify_failed");
      throw new Fail(409, "upload_mismatch");
    }
    await upsertRows("write_upsert", [row]);
    const done = await patchJob("up_done", String(job.id), `&workspace_id=eq.${ws}&origin=eq.device&status=in.(queued,running,paused,failed)`, {
      status: "done", sent_bytes: size, result_item_id: row.item_id, result_name: row.name, error_code: null, lease_until: null, finished_at: at(),
    });
    await db("up_drop", `${UPLOADS}?job_id=eq.${job.id}`, { method: "DELETE" }, "return=minimal").catch(() => log("up_drop_failed"));
    return { job: done ?? { ...job, status: "done" }, row };
  }
  async function cloudItem(dest: Source, token: string, id: string) {
    return dest === "od"
      ? await cloudJson("od_up_item", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}?$select=${OD_SELECT}`)
      : await cloudJson("gd_up_item", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=${GD_FIELDS}`);
  }
  // 받을 폴더에 이어 올리기 자리를 열고(이름은 번호를 붙여 비는 이름) 자리 주소를 서버 표에 둔다.
  async function openDeviceSlot(ws: string, jobId: string, dest: Source, to: string | null, name: string, size: number, mime: string, origin: string) {
    const token = await tokenFor(ws, dest);
    const nm = uniqueName(name, (await siblingNames(ws, dest, to)).map((r) => String(r.name)));
    const url = await openUpload(dest, token, to, nm, size, mime, origin);
    await db("up_slot", `${UPLOADS}?on_conflict=job_id`, {
      method: "POST", body: JSON.stringify({ job_id: jobId, upload_url: url, hash_state: null, updated_at: at() }),
    }, "resolution=merge-duplicates,return=minimal");
    return { url, name: nm };
  }

  // 이번 훑기(scan_started_at 뒤)에 받은 색인 줄 수. PostgREST count=exact, 본문 1행만. 세지 못하면 null(화면은 개수 없이 '맞추기…').
  async function countSeen(ws: string, source: Source, since: string) {
    const r = await call("db_items_count", `${SB}/rest/v1/app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&seen_at=gte.${encodeURIComponent(since)}&select=item_id&limit=1`, {
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Accept: "application/json", Prefer: "count=exact" },
    }).catch(() => null);
    if (!r) return null;
    await drop(r);
    if (!r.ok) {
      log("db_items_count_" + r.status);
      return null;
    }
    const m = /\/(\d+)$/.exec(r.headers.get("content-range") || "");
    return m ? Number(m[1]) : null;
  }

  // 작업표 줄 수(그 작업공간만). PostgREST count=exact, 본문 1행만. 세지 못하면 null(화면은 받은 줄로만 센다).
  async function countJobs(ws: string, filter: string) {
    const r = await call("db_jobs_count", `${SB}/rest/v1/${JOBS}?workspace_id=eq.${ws}${filter}&select=id&limit=1`, {
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Accept: "application/json", Prefer: "count=exact" },
    }).catch(() => null);
    if (!r) return null;
    await drop(r);
    if (!r.ok) {
      log("db_jobs_count_" + r.status);
      return null;
    }
    const m = /\/(\d+)$/.exec(r.headers.get("content-range") || "");
    return m ? Number(m[1]) : null;
  }

  type Ctx = { workspaceId: string; userId: string; body: Record<string, unknown>; req: Request };
  const actions: Record<string, (c: Ctx) => Promise<Response>> = {
    // 맞춘 상태(두 출처). 클라우드를 부르지 않는다(연결 여부는 저장된 값만).
    async status({ workspaceId }) {
      const sync = await rows("sync_all", `app_cloud_sync?workspace_id=eq.${workspaceId}&select=source,next_page,scan_started_at,index_done_at,synced_at,last_error`);
      const od = (await rows("od_conn", `app_onedrive_connections?workspace_id=eq.${workspaceId}&select=scope`))[0];
      const gd = !!(await gdConnection(workspaceId));
      const one = async (source: Source, connected: boolean) => {
        const s = sync.find((x) => x.source === source);
        const scanning = !!s && (!s.index_done_at || !!s.next_page);
        // S50-20: 처음 받는 중이면 이번 훑기에서 받은 줄 수(내 것만 색인에 들어감 — 공유받은 파일은 처음부터 안 넣음). 세지 못하면 null.
        const got = connected && scanning && typeof s?.scan_started_at === "string" ? await countSeen(workspaceId, source, s.scan_started_at) : null;
        return {
          connected, scanning, index_done_at: s?.index_done_at ?? null,
          synced_at: s?.synced_at ?? null, error: s?.last_error ?? null, received: got,
        };
      };
      return json({ ok: true, od: await one("od", !!od && scopeAllowed(normalizeScopes(od.scope))), gd: await one("gd", gd) });
    },
    // 바뀐 것만 색인에 반영하고 바뀐 줄을 돌려준다. 2분 안에 맞췄으면 클라우드를 부르지 않는다(F2). 동시에 두 번 돌지 않게 잠금.
    async sync({ workspaceId, body: b }) {
      const want: Source[] = b.source === undefined ? ["od", "gd"] : isSource(b.source) ? [b.source] : [];
      if (!want.length) throw new Fail(400, "source_invalid");
      const force = b.force === true;
      const out: Record<string, unknown> = {};
      const changed: Record<string, unknown>[] = [], removed: { source: Source; id: string }[] = [];
      for (const source of want) {
        let s: Record<string, unknown>, token: string;
        try {
          s = await syncRow(workspaceId, source);
          const age = s?.synced_at ? now() - Date.parse(String(s.synced_at)) : Infinity;
          const settled = !!s?.index_done_at && !s?.next_page;
          if (settled && (age < (force ? FORCE_MIN_MS : FRESH_MS))) {
            out[source] = { fresh: true };
            continue;
          }
          token = await tokenFor(workspaceId, source);
          if (!(await lock(workspaceId, source))) {
            out[source] = { busy: true };
            continue;
          }
        } catch (e) {
          if (e instanceof Fail && e.status === 424) {
            out[source] = { error: e.code };
            continue;
          }
          throw e;
        }
        const step: Step = { changed: [], removed: [], more: false, done: false };
        try {
          if (source === "od") await odStep(workspaceId, s, token, step);
          else await gdStep(workspaceId, s, token, step);
        } catch (e) {
          const code = e instanceof Fail ? e.code.toUpperCase() : "UNEXPECTED";
          await save(workspaceId, source, { last_error: (source.toUpperCase() + "_" + code).slice(0, 80) }).catch(() => log("sync_error_save_failed"));
          if (!(e instanceof Fail)) log("sync_unexpected");
          out[source] = { error: e instanceof Fail ? e.code : "cloud_unavailable" };
        } finally {
          await save(workspaceId, source, { lock_until: null }).catch(() => log("sync_unlock_failed"));
        }
        changed.push(...step.changed);
        removed.push(...step.removed.map((id) => ({ source, id })));
        out[source] = { ...(out[source] as object || {}), more: step.more, done: step.done };
        // S50-20: 이어 받을 쪽이 남았으면 이번 훑기에서 받은 줄 수도(화면 '맞추기… n개').
        if (step.more) {
          const since = (await rows("sync_since", `app_cloud_sync?workspace_id=eq.${workspaceId}&source=eq.${source}&select=scan_started_at`).catch(() => []))[0]?.scan_started_at;
          (out[source] as Record<string, unknown>).received = typeof since === "string" ? await countSeen(workspaceId, source, since) : null;
        }
      }
      const reload = changed.length + removed.length > CHANGED_MAX;
      return json({ ok: true, ...out, reload, changed: reload ? [] : changed.map(pickRow), removed: reload ? [] : removed });
    },
    // 썸네일(서버 중계). 색인 안 파일만. 그림만 돌려준다.
    async thumb({ workspaceId, body: b }) {
      const { source, id } = target(b);
      const size = b.size === "large" ? "large" : "small";
      await indexed(workspaceId, source, id);
      const token = await tokenFor(workspaceId, source);
      let r: Response;
      if (source === "od") {
        r = await odRedirect("od_thumb", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}/thumbnails/0/${THUMB.od[size]}/content`);
      } else {
        const f = await cloudJson("gd_thumb_meta", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=id,trashed,thumbnailLink`);
        const link = typeof f.thumbnailLink === "string" ? new URL(f.thumbnailLink) : null;
        if (f.trashed === true || !link || link.protocol !== "https:" || !link.hostname.endsWith(".googleusercontent.com")) throw new Fail(404, "thumb_unavailable");
        r = await call("gd_thumb", link.href.replace(/=s\d+$/, "") + `=s${THUMB.gd[size]}`, { headers: { Authorization: `Bearer ${token}` } });
      }
      const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const bytes = r.ok ? new Uint8Array(await r.arrayBuffer()) : new Uint8Array();
      if (!/^image\/(jpeg|png|webp|gif)$/.test(type) || !bytes.length || bytes.length > MAX_IMAGE) throw new Fail(502, "thumb_unavailable");
      return new Response(bytes, { headers: { ...cors, "Content-Type": type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
    },
    // 폴더 하나를 클라우드에서 바로 읽어 색인에 합친다(S48-65). 색인이 덜 찼거나 놓친 파일이 있어도 폴더를 열면 빈 화면이 되지 않게.
    // 읽기만 한다(클라우드에 쓰지 않음). 지우지도 않는다(지워진 것은 따라가기·처음 훑기가 뺌). 폴더는 색인 안 폴더이거나 맨 위(id 없음)만.
    async folder({ workspaceId: ws, body: b }) {
      if (!isSource(b.source)) throw new Fail(400, "source_invalid");
      const source = b.source;
      const parent = b.id === undefined || b.id === null ? null : b.id;
      if (parent !== null && (!isItemId(parent) || (source === "gd" && !isGdId(parent)))) throw new Fail(400, "id_invalid");
      if (parent !== null) await indexed(ws, source, parent as string, true);
      const token = await tokenFor(ws, source);
      const stamp = at();
      const list: Record<string, unknown>[] = [];
      let truncated = false;
      if (source === "od") {
        const root = await cloudJson("od_root", token, `${GRAPH}/me/drive/root?$select=id`);
        if (!validItemId(root.id)) throw new Fail(502, "cloud_unavailable");
        let url: string | null = parent === null
          ? `${GRAPH}/me/drive/root/children?$select=${OD_SELECT}&$top=200`
          : `${GRAPH}/me/drive/items/${encodeURIComponent(parent as string)}/children?$select=${OD_SELECT}&$top=200`;
        for (let page = 0; url && page < FOLDER_MAX_PAGES; page++) {
          const safe = safeGraph(url);
          if (!safe) throw new Fail(502, "cloud_unavailable");
          const d = await cloudJson("od_children", token, safe);
          for (const it of Array.isArray(d.value) ? d.value as Record<string, unknown>[] : []) {
            const row = odRow(ws, root.id as string, it, stamp);
            if (row && (row.parent_id ?? null) === parent) list.push(row);
          }
          url = safeGraph(d["@odata.nextLink"]);
        }
        truncated = !!url;
      } else {
        const root = await cloudJson("gd_root", token, `${DRIVE}/files/root?fields=id`);
        if (!isGdId(root.id)) throw new Fail(502, "cloud_unavailable");
        const pid = parent === null ? (root.id as string) : (parent as string);
        let pageToken = "";
        for (let page = 0; page < FOLDER_MAX_PAGES; page++) {
          const u = new URL(`${DRIVE}/files`);
          u.searchParams.set("q", `'${pid}' in parents and 'me' in owners and trashed=false`);
          u.searchParams.set("spaces", "drive");
          u.searchParams.set("pageSize", "1000");
          u.searchParams.set("fields", `nextPageToken,files(${GD_FIELDS})`);
          if (pageToken) u.searchParams.set("pageToken", pageToken);
          const d = await cloudJson("gd_children", token, u.toString());
          for (const f of Array.isArray(d.files) ? d.files as Record<string, unknown>[] : []) {
            const row = gdRow(ws, root.id as string, f, stamp);
            if (row && (row.parent_id ?? null) === parent) list.push(row);
          }
          pageToken = typeof d.nextPageToken === "string" && d.nextPageToken.length < 3990 ? d.nextPageToken : "";
          if (!pageToken) break;
          if (page === FOLDER_MAX_PAGES - 1) truncated = true;
        }
      }
      // 쪽을 넘기는 사이 같은 항목이 두 번 올 수 있다: 마지막 것 하나만(아래 upsert가 거절되지 않게).
      // 자동 수집 조각은 목록에 넣지 않고 개수만 돌려준다(화면이 이 폴더를 '빈 폴더'로 보이지 않게).
      const { keep: once, pieces } = await splitPieces(lastById(list));
      list.length = 0;
      list.push(...once);
      // 이미 색인에 같은 값으로 있는 줄은 되돌려 주지 않는다(바뀐 것·새로 찾은 것만 → 화면이 빈틈을 알아챔).
      const same = (r: Record<string, unknown>) =>
        [r.name, r.parent_id ?? "", r.trashed, r.modified_at ? Date.parse(String(r.modified_at)) : "", r.mime ?? "", r.size_bytes ?? "", r.hash ?? ""].join("|");
      const have = new Map<string, string>();
      for (let i = 0; i < list.length; i += IN_CHUNK) {
        const ids = list.slice(i, i + IN_CHUNK).map((r) => String(r.item_id));
        for (const r of await rows("folder_have", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&item_id=${inList(ids)}&select=item_id,name,parent_id,trashed,modified_at,mime,size_bytes,hash`)) {
          have.set(String(r.item_id), same(r));
        }
      }
      const fresh = list.filter((r) => have.get(String(r.item_id)) !== same(r));
      // 바뀐 줄만 쓴다. 폴더를 열 때마다 안 바뀐 줄까지 다시 쓰면(원드라이브 2,000줄·구글 10,000줄까지) DB가 바빠져 다른 화면의 읽기까지 늦어진다.
      if (fresh.length) await upsertRows("folder_upsert", fresh);
      return json({ ok: true, found: list.length, added: fresh.length, pieces: pieces.length, truncated, changed: fresh.slice(0, CHANGED_MAX).map(pickRow), reload: fresh.length > CHANGED_MAX });
    },
    // 원드라이브 원본을 직접 받는 주소(요청 #4954: 원본 바이트가 이 함수를 거쳐 나가 한 달 전송량을 넘김). media와 같은 문(로그인·주인·색인 안 파일)을
    //   지난 뒤 Microsoft가 그 파일 하나에 준 사전 인증 주소만 돌려준다(onedrive-photos media-url과 같은 종류). 접근·갱신 토큰은 싣지 않고, 로그·DB에 남기지 않는다.
    //   구글 드라이브는 그런 주소가 없다(접근 토큰을 화면에 줘야 함) → 415. 화면은 구글만 media를 쓴다.
    async "media-url"({ workspaceId, body: b }) {
      const { source, id } = target(b);
      if (source !== "od") throw new Fail(415, "direct_unsupported");
      await indexed(workspaceId, source, id);
      const token = await tokenFor(workspaceId, source);
      const d = await cloudJson("od_media_url", token,
        `${GRAPH}/me/drive/items/${encodeURIComponent(id)}?$select=id,size,file,@microsoft.graph.downloadUrl`);
      if (d.id !== id || !d.file) throw new Fail(415, "media_unsupported");
      // 정보 답에 주소가 빠져 오면 /content의 302 주소를 쓴다(같은 호스트 검사, 토큰은 Graph에만 — onedrive-photos와 공용).
      const url = await directAddress({ stage: "od_media_url", id, raw: d["@microsoft.graph.downloadUrl"], check: safeDirectUrl, log,
        ask: (stage, to, init) => cloud(stage, token, to, init) });
      if (!url) throw new Fail(502, "direct_unavailable");
      return json({ ok: true, url, expires_in: MEDIA_URL_TTL_S, size: typeof d.size === "number" ? d.size : null });
    },
    // 원본(서버 중계, Range 그대로). 원드라이브는 옛 폰 앱·옛 화면만 쓴다(새 것은 media-url). 색인 안 파일만. 그림·동영상·소리·PDF·글만 그 종류로, 나머지는 받기로.
    async media({ workspaceId, body: b, req }) {
      const { source, id } = target(b);
      const item = await indexed(workspaceId, source, id);
      if (source === "gd" && typeof item.mime === "string" && item.mime.startsWith("application/vnd.google-apps.")) throw new Fail(415, "media_unsupported");
      const token = await tokenFor(workspaceId, source);
      const range = req.headers.get("range");
      const headers: Record<string, string> = range && /^bytes=\d{0,15}-\d{0,15}$/.test(range) ? { Range: range } : {};
      const r = source === "od"
        ? await odRedirect("od_media", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}/content`, headers)
        : await cloud("gd_media", token, `${DRIVE}/files/${encodeURIComponent(id)}?alt=media`, { headers });
      if (!r.ok) {
        log("media_" + r.status);
        await drop(r);
        throw new Fail(502, "cloud_unavailable");
      }
      return stream(r, {}, String(item.name || ""));
    },
    // 미리보기 PDF(F4): 원드라이브 오피스는 Graph format=pdf, 구글 문서류는 export pdf. 올린 오피스(구글)·그 밖은 415(화면은 [열기]).
    async preview({ workspaceId, body: b }) {
      const { source, id } = target(b);
      const item = await indexed(workspaceId, source, id);
      const name = String(item.name || ""), mime = String(item.mime || "");
      const token = await tokenFor(workspaceId, source);
      let r: Response;
      if (source === "od") {
        if (!OD_PDF_EXT.test(name)) throw new Fail(415, "preview_unsupported");
        r = await odRedirect("od_pdf", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}/content?format=pdf`);
      } else {
        if (!GD_EXPORT_MIME.test(mime)) throw new Fail(415, "preview_unsupported");
        r = await cloud("gd_pdf", token, `${DRIVE}/files/${encodeURIComponent(id)}/export?mimeType=application%2Fpdf`);
        if (!r.ok) {
          log("gd_pdf_" + r.status);
          await drop(r);
          throw new Fail(r.status === 403 || r.status === 400 ? 415 : 502, r.status === 403 || r.status === 400 ? "preview_unsupported" : "cloud_unavailable");
        }
      }
      const len = Number(r.headers.get("content-length"));
      if (Number.isFinite(len) && len > PREVIEW_MAX) {
        await drop(r);
        throw new Fail(413, "preview_too_large");
      }
      const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (type !== "application/pdf" && type !== "application/octet-stream") {
        await drop(r);
        throw new Fail(502, "preview_unavailable");
      }
      return new Response(r.body, {
        headers: {
          ...cors, "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox", ...(Number.isFinite(len) && len > 0 ? { "content-length": String(len) } : {}),
        },
      });
    },
    // 클라우드 보기 주소(새 창으로 엶). 그때 받아 돌려주고 저장하지 않는다. 폴더도 된다.
    async "open-url"({ workspaceId, body: b }) {
      const { source, id } = target(b);
      await indexed(workspaceId, source, id, true);
      const token = await tokenFor(workspaceId, source);
      const d = source === "od"
        ? await cloudJson("od_open", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}?$select=id,webUrl`)
        : await cloudJson("gd_open", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=id,webViewLink`);
      const url = safeOpenUrl(source, source === "od" ? d.webUrl : d.webViewLink);
      if (!url) throw new Fail(502, "open_unavailable");
      return json({ ok: true, url });
    },
    // ---- 쓰기(S48-45 ⑤·⑦). 모두 confirm:true, 대상은 그 작업공간 색인 안(휴지통 아님), 결과 줄을 색인에 바로 반영. ----
    // 이름 바꾸기. 같은 폴더에 같은 이름(대소문자 무시)이 있으면 name_taken.
    async rename({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      const { source, id } = target(b);
      const name = cleanName(b.name);
      if (!name) throw new Fail(400, "name_invalid");
      const item = await indexed(ws, source, id, true);
      const sib = await rows("item_parent", `app_cloud_items?workspace_id=eq.${ws}&source=eq.${source}&item_id=eq.${encodeURIComponent(id)}&select=parent_id&limit=1`);
      const parent = typeof sib[0]?.parent_id === "string" ? sib[0].parent_id as string : null;
      if ((await siblingNames(ws, source, parent)).some((r) => r.item_id !== id && String(r.name).toLowerCase() === name.toLowerCase())) throw new Fail(409, "name_taken");
      if (name === item.name) return json({ ok: true, changed: [], removed: [] });
      const token = await tokenFor(ws, source);
      const root = await rootId(source, token);
      const d = source === "od"
        ? await cloudWrite("od_rename", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}?@microsoft.graph.conflictBehavior=fail`, "PATCH", { name })
        : await cloudWrite("gd_rename", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=${GD_FIELDS}`, "PATCH", { name });
      const put = await upsertRows("write_upsert", [rowOf(ws, source, root, d)]);
      return json({ ok: true, changed: put.kept.map(pickRow), removed: put.removed.map((x) => ({ source, id: x })) });
    },
    // 새 폴더(parent null = 맨 위).
    async mkdir({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      if (!isSource(b.source)) throw new Fail(400, "source_invalid");
      const source = b.source;
      const name = cleanName(b.name);
      if (!name) throw new Fail(400, "name_invalid");
      const parent = await folderOrRoot(ws, source, b.parent);
      if ((await siblingNames(ws, source, parent)).some((r) => String(r.name).toLowerCase() === name.toLowerCase())) throw new Fail(409, "name_taken");
      const token = await tokenFor(ws, source);
      const root = await rootId(source, token);
      const d = source === "od"
        ? await cloudWrite("od_mkdir", token, `${GRAPH}/me/drive/${parent ? `items/${encodeURIComponent(parent)}` : "root"}/children`, "POST",
          { name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" })
        : await cloudWrite("gd_mkdir", token, `${DRIVE}/files?fields=${GD_FIELDS}`, "POST", { name, mimeType: FOLDER_MIME, parents: [parent ?? root] });
      const row = rowOf(ws, source, root, d);
      await upsertRows("write_upsert", [row]);
      return json({ ok: true, changed: [pickRow(row)], removed: [] });
    },
    // 같은 클라우드 안 옮기기(부모 바꾸기). 1~200개. 폴더를 자기 아래로는 못 옮김. 같은 이름이 있으면 그것만 실패(name_taken).
    async move({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      if (!isSource(b.source)) throw new Fail(400, "source_invalid");
      const source = b.source;
      const ids = idList(b.ids, source);
      if (!ids) throw new Fail(400, "ids_invalid");
      const items = await manyIndexed(ws, source, ids);
      const to = await folderOrRoot(ws, source, b.to);
      if (to && (await ancestors(ws, source, to)).some((a) => ids.includes(a))) throw new Fail(400, "move_into_self");
      const token = await tokenFor(ws, source);
      const root = await rootId(source, token);
      const byId = new Map(items.map((r) => [String(r.item_id), r]));
      // numbered:true(사람이 '같은 이름이 있어요 → 그래도 하기'를 고른 것): 받을 곳에 같은 이름이 있으면 번호를 붙여 옮긴다(H-3, 덮어쓰기 없음).
      //   없으면 지금처럼 같은 이름은 그 줄만 name_taken.
      const renameTo = new Map<string, string>();
      if (b.numbered === true) {
        const taken = (await siblingNames(ws, source, to)).filter((r) => !ids.includes(String(r.item_id))).map((r) => String(r.name));
        for (const id of ids) {
          const it = byId.get(id);
          if (!it || (it.parent_id ?? null) === to) continue;
          const nm = uniqueName(String(it.name), taken);
          taken.push(nm);
          if (nm !== it.name) renameTo.set(id, nm);
        }
      }
      const changed: Record<string, unknown>[] = [];
      const { failed, left } = await eachLimited(ids, async (id) => {
        if ((byId.get(id)?.parent_id ?? null) === to) return;
        const nm = renameTo.get(id);
        let d: Record<string, unknown>;
        if (source === "od") {
          d = await cloudWrite("od_move", token, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}?@microsoft.graph.conflictBehavior=fail`, "PATCH",
            { parentReference: { id: to ?? root }, ...(nm ? { name: nm } : {}) });
        } else {
          const cur = await cloudJson("gd_parents", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=parents,ownedByMe`);
          if (cur.ownedByMe !== true) throw new Fail(403, "not_owner");
          const old = (Array.isArray(cur.parents) ? cur.parents : []).filter(isGdId) as string[];
          const u = new URL(`${DRIVE}/files/${encodeURIComponent(id)}`);
          u.searchParams.set("addParents", to ?? root);
          if (old.length) u.searchParams.set("removeParents", old.join(","));
          u.searchParams.set("fields", GD_FIELDS);
          d = await cloudWrite("gd_move", token, u.toString(), "PATCH", nm ? { name: nm } : {});
        }
        changed.push(rowOf(ws, source, root, d));
      });
      const put = await upsertRows("write_upsert", changed);
      return json({ ok: true, changed: put.kept.map(pickRow), removed: put.removed.map((x) => ({ source, id: x })), failed, left });
    },
    // 휴지통으로(F1: 그 클라우드 휴지통, 되살리기는 그 클라우드 화면에서). 1~200개. 폴더면 색인에서 그 아래까지 뺀다.
    async trash({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      if (!isSource(b.source)) throw new Fail(400, "source_invalid");
      const source = b.source;
      const ids = idList(b.ids, source);
      if (!ids) throw new Fail(400, "ids_invalid");
      await manyIndexed(ws, source, ids);
      const token = await tokenFor(ws, source);
      const done: string[] = [];
      const { failed, left } = await eachLimited(ids, async (id) => {
        await toTrash(source, token, id);
        done.push(id);
      });
      const removed = done.length ? await deleteTree(ws, source, done) : [];
      return json({ ok: true, changed: [], removed: removed.map((id) => ({ source, id })), failed, left });
    },
    // S69-62 휴지통 보기(사용자 11/24 18:17 "휴지통을 볼 수 있어야 돼. 지운파일 복구하려면"): 구글 드라이브 휴지통 목록(읽기만).
    //   내 파일('me' in owners)이고 사람이 직접 휴지통에 넣은 것(explicitlyTrashed)만 — 폴더째 지운 안쪽 파일은 그 폴더 줄 하나로 보인다.
    //   한 번에 100개, page(구글이 준 다음 쪽 표시)로 이어 받는다. 이름·크기·지운 시각만 돌려주고 색인에는 쓰지 않는다.
    //   원드라이브는 개인 계정 휴지통 목록을 주는 Graph API가 없어(2026-11 기준) unsupported:true + 원드라이브 웹 휴지통 주소만.
    async trash_list({ workspaceId: ws, body: b }) {
      if (!isSource(b.source)) throw new Fail(400, "source_invalid");
      if (b.source === "od") {
        await odToken(ws); // 연결 확인(연결 안 됨·다시 연결은 같은 오류 코드)
        return json({ ok: true, source: "od", unsupported: true, items: [], web: OD_TRASH_URL });
      }
      if (b.page !== undefined && (typeof b.page !== "string" || !/^[A-Za-z0-9_~.-]{1,400}$/.test(b.page))) throw new Fail(400, "page_invalid");
      const token = await gdToken(ws);
      const u = new URL(`${DRIVE}/files`);
      u.searchParams.set("q", "'me' in owners and trashed=true");
      u.searchParams.set("fields", "nextPageToken,files(id,name,mimeType,size,trashedTime,modifiedTime,explicitlyTrashed,ownedByMe)");
      u.searchParams.set("pageSize", "100");
      u.searchParams.set("spaces", "drive");
      if (b.page) u.searchParams.set("pageToken", b.page);
      const d = await cloudJson("gd_trash_list", token, u.href);
      const items = (Array.isArray(d.files) ? d.files : []).filter((f: Record<string, unknown>) => isGdId(f?.id) && f.ownedByMe === true && f.explicitlyTrashed !== false)
        .map((f: Record<string, unknown>) => ({
          id: f.id, name: nameOrNull(f.name) ?? "", is_folder: f.mimeType === FOLDER_MIME,
          size_bytes: f.mimeType === FOLDER_MIME ? null : sizeOrNull(f.size), trashed_at: isoOrNull(f.trashedTime) ?? isoOrNull(f.modifiedTime),
        }));
      const next = typeof d.nextPageToken === "string" && /^[A-Za-z0-9_~.-]{1,400}$/.test(d.nextPageToken) ? d.nextPageToken : null;
      return json({ ok: true, source: "gd", items, next });
    },
    // S69-62 되살리기: 구글 드라이브 휴지통의 내 파일을 원래 자리로(trashed:false, 1~200개). 휴지통에 있는 내 파일인지 먼저 본다.
    //   되살린 줄은 같은 요청 안에서 색인에 넣고 돌려준다. 원드라이브는 되살리기 길이 없다(화면은 원드라이브 웹 휴지통으로 안내).
    async untrash({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      if (b.source !== "gd") throw new Fail(400, "source_invalid");
      const ids = idList(b.ids, "gd");
      if (!ids) throw new Fail(400, "ids_invalid");
      const token = await gdToken(ws);
      const root = await rootId("gd", token);
      const changed: Record<string, unknown>[] = [];
      const { failed, left } = await eachLimited(ids, async (id) => {
        const f = await cloudJson("gd_untrash_pick", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=id,trashed,ownedByMe`);
        if (f.ownedByMe !== true || f.trashed !== true) throw new Fail(404, "not_in_trash");
        const d = await cloudWrite("gd_untrash", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=${GD_FIELDS}`, "PATCH", { trashed: false });
        const row = gdRow(ws, root, d, at());
        if (row) changed.push(row);
      });
      const put = changed.length ? await upsertRows("untrash_upsert", changed) : { kept: [], removed: [] };
      return json({ ok: true, changed: put.kept.map(pickRow), removed: put.removed.map((id) => ({ source: "gd", id })), failed, left });
    },
    // FILES-휴지통영구삭제(사용자 결정 2026-11-28 "1 서버에 길을 둬요"): 구글 드라이브 휴지통의 내 파일을 영구 삭제(1~100개, confirm:true).
    //   화면이 보낸 id를 믿지 않고 줄마다 구글에 다시 묻는다: 지금 휴지통에 있고(trashed) 내 것이며(ownedByMe) 내 드라이브이고(driveId 없음 —
    //   공유 드라이브 아님) 구글이 내가 지울 수 있다고 하는 것(capabilities.canDelete)만 DELETE /files/{id}. 하나라도 아니면 그 줄만 실패.
    //   휴지통에 넣지 않은 파일은 이 길로 지울 수 없다(일반 [삭제]는 계속 trashed:true). 원드라이브는 길이 없다(웹 휴지통 안내 그대로).
    //   기록에는 단계 이름·상태 숫자만 남긴다(파일 이름·id 없음). 휴지통 비우기(emptyTrash)는 두지 않는다 — 한 줄씩 확인한 것만 지운다.
    async purge({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      if (b.source !== "gd") throw new Fail(400, "source_invalid");
      const ids = idList(b.ids, "gd");
      if (!ids || ids.length > PURGE_MAX) throw new Fail(400, "ids_invalid");
      const token = await gdToken(ws);
      const done: string[] = [];
      const { failed, left } = await eachLimited(ids, async (id) => {
        const f = await cloudJson("gd_purge_pick", token, `${DRIVE}/files/${encodeURIComponent(id)}?fields=${PURGE_PICK_FIELDS}`);
        if (f.id !== id || f.trashed !== true || f.ownedByMe !== true || f.driveId !== undefined) throw new Fail(404, "not_in_trash");
        const caps = f.capabilities as Record<string, unknown> | undefined;
        if (caps?.canDelete !== true) throw new Fail(403, "cannot_delete");
        await cloudWrite("gd_purge", token, `${DRIVE}/files/${encodeURIComponent(id)}`, "DELETE");
        done.push(id);
      });
      // 휴지통 줄은 보통 색인에 없지만(휴지통으로 보낼 때 뺌), 남아 있는 옛 줄이 있으면 함께 뺀다.
      const removed = done.length ? await deleteTree(ws, "gd", done) : [];
      return json({ ok: true, changed: [], removed: [...new Set([...done, ...removed])].map((id) => ({ source: "gd", id })), failed, left });
    },
    // 클라우드 사이 옮기기(⑦, F8): 파일 1개, 200MB까지. 구글 문서류(받을 수 없는 것)·폴더는 안 됨.
    //   원본을 받는 대로 새 곳에 조각으로 보내고, 보낸 크기 = 원본 크기 = 새 파일 크기, 해시(원본 색인·새 파일이 주는 것)가 맞을 때만
    //   원본을 그 클라우드 휴지통으로 보낸다. 맞지 않으면 새로 만든 것을 휴지통으로 보내고 원본은 그대로 둔다.
    async across({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      const { source, id } = target(b);
      if (!isSource(b.to_source) || b.to_source === source) throw new Fail(400, "dest_invalid");
      const { row, srcToken } = await sendBetween(ws, source, id, b.to_source, b.to);
      let keptOriginal = false;
      try {
        await toTrash(source, srcToken, id);
      } catch {
        keptOriginal = true;
      }
      const removed = keptOriginal ? [] : await deleteTree(ws, source, [id]);
      return json({ ok: true, changed: [pickRow(row)], removed: removed.map((x) => ({ source, id: x })), kept_original: keptOriginal });
    },
    // 복사(FILES-통합 2-①): 1개씩, 원본은 그대로. 받을 곳에 같은 이름이 있으면 번호를 붙여 둘 다 둔다(H-3, 덮어쓰기 없음).
    //   같은 클라우드: 파일·폴더(폴더째는 같은 클라우드 안에서만, H-5) — 원드라이브 copy·구글 files.copy(폴더는 안을 차례로).
    //   다른 클라우드: 파일만, across와 같은 받으며 보내기·크기·해시 확인(200MB까지, H-4 — 넘으면 too_large, 큰 파일 이어 보내기는 2-②).
    async copy({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      const { source, id } = target(b);
      const dest = b.to_source === undefined ? source : b.to_source;
      if (!isSource(dest)) throw new Fail(400, "dest_invalid");
      if (dest !== source) {
        const { row } = await sendBetween(ws, source, id, dest, b.to);
        return json({ ok: true, changed: [pickRow(row)], removed: [] });
      }
      return json(await copySame(ws, source, id, b.to));
    },
    // ---- 전송 작업표(2-②) ----
    // 넣기: 사람이 고른 복사·옮기기(다른 저장소로 옮기기)를 한 건 = 한 줄로. 같은 저장소 안 옮기기는 move가 맡는다(작업표로 받지 않음).
    //   items[].skip = 같은 이름 [건너뛰기](줄은 '건너뜀'으로만), numbered = [그래도 하기](번호 붙임), big = 200MB 넘는 것 [그래도 보내기].
    //   못 보내는 것(다른 저장소로 폴더·구글 문서·크기 모름·2GB 넘음·200MB 넘는데 묻지 않음)은 '실패'와 까닭으로 남긴다.
    async job_add({ workspaceId: ws, userId, body: b }) {
      mustConfirm(b);
      const p = parseAdd(b);
      if (!p) throw new Fail(400, "jobs_invalid");
      const to = await folderOrRoot(ws, p.toSource, p.to);
      const found = new Map<string, Record<string, unknown>>();
      for (const source of ["od", "gd"] as Source[]) {
        const ids = p.items.filter((it) => it.source === source).map((it) => it.id);
        if (ids.length) for (const r of await manyIndexed(ws, source, ids)) found.set(source + ":" + r.item_id, r);
      }
      const up = to ? await ancestors(ws, p.toSource, to) : [];
      const stamp = at();
      const list = p.items.map((it) => {
        const r = found.get(it.source + ":" + it.id) as Record<string, unknown>;
        const across = it.source !== p.toSource, folder = r.is_folder === true, mime = typeof r.mime === "string" ? r.mime : null;
        const size = r.size_bytes === null || r.size_bytes === undefined ? null : Number(r.size_bytes);
        const hash = typeof r.hash === "string" && /^(md5|sha1|sha256|qx):[A-Za-z0-9+/=]{1,100}$/.test(r.hash) ? r.hash : null;
        let error: string | null = null;
        if (across && folder) error = "across_folder";
        else if (across && it.source === "gd" && String(mime || "").startsWith("application/vnd.google-apps.")) error = "across_unsupported";
        else if (across && (size === null || !Number.isSafeInteger(size) || size < 0)) error = "size_unknown";
        else if (across && (size as number) > BIG_MAX_BYTES) error = "too_large";
        else if (across && (size as number) > BIG_BYTES && !it.big) error = "big_not_confirmed";
        else if (!across && folder && up.includes(it.id)) error = "copy_into_self";
        const status = it.skip ? "skipped" : error ? "failed" : "queued";
        return {
          workspace_id: ws, created_by: userId, kind: p.kind, origin: "cloud", src_source: it.source, src_id: it.id, dest_source: p.toSource,
          dest_parent: to, name: String(r.name), result_name: null, same_name: it.skip ? "skipped" : it.numbered ? "numbered" : null,
          is_folder: folder, size_bytes: size !== null && Number.isSafeInteger(size) && size >= 0 ? size : null, mime, src_hash: hash,
          big: status === "queued" && across && (size as number) > BIG_BYTES, status, error_code: it.skip ? null : error,
          finished_at: status === "queued" ? null : stamp,
        };
      });
      const made = await db("job_add", `${JOBS}?select=${JOB_COLUMNS}`, { method: "POST", body: JSON.stringify(list) }, "return=representation");
      const jobs = Array.isArray(made) ? made as Record<string, unknown>[] : [];
      if (jobs.some((j) => j.status === "queued")) await kickTick(ws);
      return json({ ok: true, jobs: jobs.map(jobView) });
    },
    // 목록: 기다림·보내는 중·일시 정지(오래된 것부터 JOB_LIST_MAX줄 — 지금 보내는 줄이 늘 들어가게) + 하루 안에 끝난 것(새것부터 JOB_LIST_MAX줄).
    //   FILES-옮기기한도없앰 ②: 폴더째 보내기에 개수 한도가 없어 줄이 JOB_LIST_MAX를 넘을 수 있다. 그때는 이번 묶음(가장 오래된 열린 줄 뒤에 넣은 줄)의
    //   전체·끝난 개수를 세어(batch) 함께 준다 — 화면 전송 줄 'n/전체'. 개수만(count=exact), 이름·내용은 세지 않는다.
    //   멈춘 실행이 있으면 다시 깨운다(화면이 열려 있는 동안).
    async job_list({ workspaceId: ws }) {
      const since = new Date(now() - JOB_LIST_HOURS * 3600 * 1000).toISOString();
      const open = await rows("job_list", `${JOBS}?workspace_id=eq.${ws}&status=in.(queued,running,paused)` +
        `&select=${JOB_COLUMNS}&order=created_at.asc&limit=${JOB_LIST_MAX}`);
      // 취소한 줄(건너뜀 + cancelled, FILES-전송취소)은 목록에 싣지 않는다 — 사람이 끝내고 목록에서 뺀 것.
      const ended = await rows("job_list_ended", `${JOBS}?workspace_id=eq.${ws}&status=in.(done,failed,skipped)&created_at=gt.${since}` +
        `&or=(error_code.is.null,error_code.neq.${JOB_CANCELLED})` +
        `&select=${JOB_COLUMNS}&order=created_at.desc&limit=${JOB_LIST_MAX}`);
      const list = [...open, ...ended].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
      let batch: { total: number; ended: number } | null = null;
      if (open.length && (open.length >= JOB_LIST_MAX || ended.length >= JOB_LIST_MAX)) {
        const first = open.map((r) => String(r.created_at || "")).filter(Boolean).sort()[0];
        if (first) {
          const at0 = encodeURIComponent(first);
          const total = await countJobs(ws, `&created_at=gte.${at0}`);
          const done = await countJobs(ws, `&created_at=gte.${at0}&status=in.(done,failed,skipped)`);
          if (total != null && done != null) batch = { total, ended: done };
        }
      }
      // 기기 줄(올리기)이 보내는 중인데 오래 소식이 없으면 화면이 닫힌 것 → 일시 정지로(H-6). 다시 열어 같은 파일을 고르면 남은 조각부터.
      const stale = deviceStale(list, now());
      if (stale.length) {
        const cut = new Date(now() - DEVICE_STALE_MS).toISOString();
        const v = await db("job_device_pause", `${JOBS}?workspace_id=eq.${ws}&origin=eq.device&status=in.(queued,running)&id=${inList(stale)}&updated_at=lt.${cut}&select=id`,
          { method: "PATCH", body: JSON.stringify({ status: "paused", lease_until: null, updated_at: at() }) }, "return=representation");
        const hit = new Set((Array.isArray(v) ? v : []).map((x: Record<string, unknown>) => x.id));
        for (const x of list) if (hit.has(x.id)) x.status = "paused";
      }
      if (needsKick(list, now())) await kickTick(ws);
      return json({ ok: true, jobs: list.map(jobView), ...(batch ? { batch } : {}) });
    },
    // 멈춤: 기다림·보내는 중 → 일시 정지. 보내는 중인 큰 파일은 조각 하나를 마친 뒤 멈춘다(받은 조각은 자리에 남아 이어 하기에 씀).
    async job_pause({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      const ids = parseIds(b);
      if (!ids) throw new Fail(400, "jobs_invalid");
      const v = await db("job_pause", `${jobsIn(ws, ids)}&status=in.(${JOB_ACTIVE.join(",")})&select=${JOB_COLUMNS}`,
        { method: "PATCH", body: JSON.stringify({ status: "paused", lease_until: null, updated_at: at() }) }, "return=representation");
      return json({ ok: true, jobs: (Array.isArray(v) ? v : []).map(jobView) });
    },
    // 이어 하기·다시: 일시 정지·실패 → 기다림(서버가 잇는 것만, origin cloud). 큰 파일은 끊긴 조각부터.
    async job_resume({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      const ids = parseIds(b);
      if (!ids) throw new Fail(400, "jobs_invalid");
      const v = await db("job_resume", `${jobsIn(ws, ids)}&origin=eq.cloud&status=in.(paused,failed)&select=${JOB_COLUMNS}`,
        { method: "PATCH", body: JSON.stringify({ status: "queued", error_code: null, finished_at: null, lease_until: null, updated_at: at() }) },
        "return=representation");
      const jobs = Array.isArray(v) ? v as Record<string, unknown>[] : [];
      if (jobs.length) await kickTick(ws);
      return json({ ok: true, jobs: jobs.map(jobView) });
    },
    // 취소(FILES-전송취소): 멈춤·실패 줄만 끝낸다 — 상태 '건너뜀' + 까닭 cancelled(이미 있는 끝난 상태, 표 바꿈 없음).
    //   끝난 줄은 서버 실행(runJobs)·예약 깨우기·이어 올리기(upload_resume·upload_done)가 다시 잡지 않고, job_list에도 싣지 않는다.
    //   그 작업공간(로그인에서 정함)·그 사람이 만든 줄만 — 화면이 준 id는 그 안에서만 찾는다. 기기 줄(origin device)도 같은 길.
    //   클라우드 사이 줄의 보내는 중·기다림은 바꾸지 않는다(먼저 [멈춤] — 서버 실행이 잡고 있을 수 있음). 이미 다 보낸 파일·원본은 건드리지 않는다(지우는 요청 없음).
    //   이어 올리기 자리(app_cloud_job_uploads)는 지운다. 원드라이브 자리는 취소 요청(DELETE 자리 주소 — Graph 'Cancel the upload session')을
    //   보내고, 구글은 자리 취소 길이 문서에 없어 보내지 않는다(끝내지 않은 자리는 파일이 되지 않고 기한(1주) 뒤 사라짐).
    async job_cancel({ workspaceId: ws, userId, body: b }) {
      mustConfirm(b);
      const ids = parseIds(b);
      if (!ids) throw new Fail(400, "jobs_invalid");
      const end = { method: "PATCH", body: JSON.stringify({ status: "skipped", error_code: JOB_CANCELLED, lease_until: null, finished_at: at(), updated_at: at() }) };
      const mine = `${jobsIn(ws, ids)}&created_by=eq.${encodeURIComponent(userId)}`;
      const v = await db("job_cancel", `${mine}&status=in.(${CANCELABLE.join(",")})&select=id,dest_source`, end, "return=representation");
      // 기기 줄은 그 기기 화면이 잇는다 — 다른 탭·닫힌 화면의 줄은 화면에 '멈춤'으로 보이지만(H-6) 서버에는 아직 보내는 중일 수 있어,
      //   화면이 그 줄 id를 집어 보냈을 때만 함께 끝낸다(all:true는 멈춤·실패만 — 이 탭이 올리는 중인 줄은 그대로).
      const d = ids.all ? [] : await db("job_cancel_device", `${mine}&origin=eq.device&status=in.(${JOB_ACTIVE.join(",")})&select=id,dest_source`, end, "return=representation");
      const gone = [...(Array.isArray(v) ? v : []), ...(Array.isArray(d) ? d : [])] as Record<string, unknown>[];
      for (let i = 0; i < gone.length; i += 100) {
        const part = gone.slice(i, i + 100), dest = new Map(part.map((j) => [String(j.id), j.dest_source as Source]));
        const slots = await rows("job_cancel_slots", `${UPLOADS}?job_id=${inList([...dest.keys()])}&select=job_id,upload_url`);
        for (const s of slots) {
          const url = dest.get(String(s.job_id)) === "od" ? safeUploadUrl("od", s.upload_url) : null;
          if (!url) continue;
          try { await drop(await call("od_up_cancel", url, { method: "DELETE" }, 15000)); } catch { /* 자리는 기한 뒤 사라짐 */ }
        }
        await db("job_cancel_drop", `${UPLOADS}?job_id=${inList([...dest.keys()])}`, { method: "DELETE" }, "return=minimal")
          .catch(() => log("job_cancel_drop_failed"));
      }
      return json({ ok: true, cancelled: gone.map((j) => String(j.id)) });
    },
    // ---- 올리기(FILES-통합 2-④, S49-33): 기기 → 클라우드. 파일은 Edge를 거치지 않는다. ----
    // 열기: 받을 폴더(색인 안)·이름 규칙·크기(200MB 넘으면 big:true, 2GB까지)를 본 뒤 작업표 한 줄(origin device)을 만들고
    //   그 클라우드의 이어 올리기 자리를 연다. 자리 주소는 이 응답(이 한 건)에만 싣는다 — job_list·다른 응답에는 없다.
    //   같은 이름이 있으면 번호를 붙여 둘 다 둔다(H-3, 덮어쓰기 없음). 0바이트는 서버가 바로 만든다(이어 올리기 자리는 0바이트를 받지 않음).
    //   줄은 '기다림'으로 만든다 — 화면이 차례가 오면 upload_resume으로 '보내는 중'으로 바꾸고 보낸다(여러 개를 한 번에 열어 목록에 모두 보이게).
    async upload_open({ workspaceId: ws, userId, body: b, req }) {
      mustConfirm(b);
      const p = parseUpload(b);
      if (!p) throw new Fail(400, "upload_invalid");
      const base = cleanName(p.name);
      if (!base) throw new Fail(400, "name_invalid");
      if (p.size > BIG_MAX_BYTES) throw new Fail(413, "too_large");
      if (p.size > BIG_BYTES && !p.big) throw new Fail(400, "big_not_confirmed");
      const origin = webOrigin(req);
      const to = await folderOrRoot(ws, p.toSource, p.to);
      const token = await tokenFor(ws, p.toSource);
      const row = {
        workspace_id: ws, created_by: userId, kind: "copy", origin: "device", src_source: "dev", src_id: null, dest_source: p.toSource, dest_parent: to,
        name: base, result_name: null, same_name: null, is_folder: false, size_bytes: p.size, mime: p.mime, src_hash: null,
        big: p.size > BIG_BYTES, status: "queued", error_code: null, finished_at: null,
      };
      const made = await db("up_add", `${JOBS}?select=${JOB_COLUMNS}`, { method: "POST", body: JSON.stringify([row]) }, "return=representation");
      const job = Array.isArray(made) ? made[0] as Record<string, unknown> : null;
      if (!job) throw new Fail(503, "store_unavailable");
      const id = String(job.id);
      try {
        if (p.size === 0) {
          const nm = uniqueName(base, (await siblingNames(ws, p.toSource, to)).map((r) => String(r.name)));
          let d: Record<string, unknown> | null;
          if (p.toSource === "od") {
            const where = to ? `items/${encodeURIComponent(to)}` : "root";
            const r = await cloud("od_up_empty", token, `${GRAPH}/me/drive/${where}:/${encodeURIComponent(nm)}:/content?@microsoft.graph.conflictBehavior=rename`,
              { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: new Uint8Array() });
            d = r.ok ? await body(r) : null;
            if (!r.ok) { log("od_up_empty_" + r.status); await drop(r); }
          } else {
            const url = await openUpload("gd", token, to, nm, 0, p.mime || "", "");
            d = (await remoteOffset("gd", url, 0)).result;
          }
          if (!d) throw new Fail(502, "upload_failed");
          const out = await finishUpload(ws, job, d);
          return json({ ok: true, job: jobView(out.job), upload: null, changed: [pickRow(out.row)] });
        }
        const slot = await openDeviceSlot(ws, id, p.toSource, to, base, p.size, p.mime || "", origin);
        const named = base !== slot.name ? await patchJob("up_named", id, `&workspace_id=eq.${ws}`, { result_name: slot.name }) : null;
        return json({ ok: true, job: jobView({ ...job, ...(named ?? {}), same_name: base !== slot.name ? "numbered" : null }), upload: { url: slot.url, offset: 0, chunk: DEVICE_CHUNK } });
      } catch (e) {
        await patchJob("up_open_failed", id, `&workspace_id=eq.${ws}&status=eq.queued`, {
          status: "failed", error_code: jobCode(e instanceof Fail ? e.code : ""), finished_at: at(),
        }).catch(() => log("up_fail_save_failed"));
        throw e;
      }
    },
    // 이어 올리기(H-6): 다시 연 화면에서 사람이 같은 파일을 다시 고른 것만(이름·크기가 줄과 같을 때). 자리에 '어디까지 받았나'를 물어
    //   남은 조각부터. 자리가 끝났으면 새 자리를 연다(처음부터). 다 받았으면(구글) 바로 끝으로.
    async upload_resume({ workspaceId: ws, body: b, req }) {
      mustConfirm(b);
      const r = parseDeviceRef(b, "resume");
      if (!r) throw new Fail(400, "upload_invalid");
      const j = await deviceJob(ws, r.id);
      if (!["queued", "running", "paused", "failed"].includes(String(j.status))) throw new Fail(409, "job_not_resumable");
      if (cleanName(r.name) !== j.name || Number(j.size_bytes) !== r.size) throw new Fail(409, "file_mismatch");
      const origin = webOrigin(req);
      const dest = j.dest_source as Source, size = Number(j.size_bytes);
      await folderOrRoot(ws, dest, j.dest_parent);
      const saved = (await rows("up_saved", `${UPLOADS}?job_id=eq.${r.id}&select=upload_url&limit=1`))[0];
      let url = saved ? safeUploadUrl(dest, saved.upload_url) : null, offset = 0, name = String(j.result_name || j.name);
      if (url) {
        const q = await remoteOffset(dest, url, size);
        if (q.result) {
          const out = await finishUpload(ws, j, q.result);
          return json({ ok: true, job: jobView(out.job), upload: null, changed: [pickRow(out.row)] });
        }
        if (q.gone || q.offset > size) url = null;
        else offset = q.offset;
      }
      if (!url) {
        const slot = await openDeviceSlot(ws, r.id, dest, (j.dest_parent ?? null) as string | null, String(j.name), size, String(j.mime || ""), origin);
        url = slot.url;
        name = slot.name;
        offset = 0;
      }
      const v = await patchJob("up_resume", r.id, `&workspace_id=eq.${ws}&origin=eq.device&status=in.(queued,running,paused,failed)`, {
        status: "running", sent_bytes: offset, result_name: name, error_code: null, finished_at: null, lease_until: null,
      });
      if (!v) throw new Fail(409, "job_not_resumable");
      return json({ ok: true, job: jobView(v), upload: { url, offset, chunk: DEVICE_CHUNK } });
    },
    // 진행: 조각 하나를 보낼 때마다 보낸 바이트(또는 정해 둔 실패 까닭). 보내는 중인 줄만 바뀐다 — 다른 곳에서 멈춤을 눌렀으면
    //   지금 줄을 돌려주고 화면은 보내기를 멈춘다.
    async upload_progress({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      const r = parseDeviceRef(b, "progress");
      if (!r) throw new Fail(400, "upload_invalid");
      const j = await deviceJob(ws, r.id);
      if (r.sent !== undefined && r.sent > Number(j.size_bytes)) throw new Fail(400, "upload_invalid");
      const patch = r.error ? { status: "failed", error_code: r.error, finished_at: at() } : { sent_bytes: r.sent };
      const v = await patchJob("up_progress", r.id, `&workspace_id=eq.${ws}&origin=eq.device&status=eq.running`, patch);
      return json({ ok: true, job: jobView(v ?? j) });
    },
    // 끝: 마지막 조각 뒤. 화면이 준 새 파일 id(없으면 구글은 자리에, 원드라이브는 받을 폴더의 그 이름으로)를 클라우드에 직접 물어 맞춘 뒤 색인에 넣는다.
    async upload_done({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      const r = parseDeviceRef(b, "done");
      if (!r) throw new Fail(400, "upload_invalid");
      const j = await deviceJob(ws, r.id);
      if (j.status === "done") return json({ ok: true, job: jobView(j), changed: [] });
      if (!["queued", "running", "paused", "failed"].includes(String(j.status))) throw new Fail(409, "job_not_resumable");
      const dest = j.dest_source as Source, size = Number(j.size_bytes);
      const token = await tokenFor(ws, dest);
      let d: Record<string, unknown> | null = null;
      if (r.item && (dest === "od" || isGdId(r.item))) d = await cloudItem(dest, token, r.item);
      else if (dest === "gd") {
        const saved = (await rows("up_saved", `${UPLOADS}?job_id=eq.${r.id}&select=upload_url&limit=1`))[0];
        const url = saved ? safeUploadUrl("gd", saved.upload_url) : null;
        d = url ? (await remoteOffset("gd", url, size)).result : null;
      } else {
        const where = j.dest_parent ? `items/${encodeURIComponent(String(j.dest_parent))}` : "root";
        d = await cloudJson("od_up_find", token, `${GRAPH}/me/drive/${where}:/${encodeURIComponent(String(j.result_name || j.name))}?$select=${OD_SELECT}`);
      }
      if (!d) throw new Fail(409, "upload_mismatch");
      const out = await finishUpload(ws, j, d);
      return json({ ok: true, job: jobView(out.job), changed: [pickRow(out.row)] });
    },
    // ---- 별표(FILES-통합 2-④): 켜고 끄기. 그 작업공간 색인 안(휴지통 아님) 항목만, 1~200개. 별표 표는 서버(service role)만 쓴다. ----
    async star({ workspaceId: ws, body: b }) {
      mustConfirm(b);
      const p = parseStar(b);
      if (!p) throw new Fail(400, "ids_invalid");
      await manyIndexed(ws, p.source, p.ids);
      if (p.on) {
        await db("star_add", "app_cloud_stars?on_conflict=workspace_id,source,item_id", {
          method: "POST", body: JSON.stringify(p.ids.map((id: string) => ({ workspace_id: ws, source: p.source, item_id: id }))),
        }, "resolution=ignore-duplicates,return=minimal");
      } else {
        for (let i = 0; i < p.ids.length; i += IN_CHUNK) {
          await db("star_drop", `app_cloud_stars?workspace_id=eq.${ws}&source=eq.${p.source}&item_id=${inList(p.ids.slice(i, i + IN_CHUNK))}`,
            { method: "DELETE" }, "return=minimal");
        }
      }
      return json({ ok: true, source: p.source, ids: p.ids, starred: p.on });
    },
  };

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      // 서버 안 입구(작업표 다음 실행)는 열쇠 머리가 있을 때만, 맨 앞에서 가른다(사용자 문을 거치지 않고 HMAC만 본다).
      // 서버 예약 입구(S49-32)도 열쇠 머리가 있을 때만 맨 앞에서 가른다(비밀 머리만 본다, 두 열쇠가 함께 오면 거절).
      if (req.headers.has(CRON_HEADER)) return await cronSweep(req);
      if (req.headers.has(TICK_HEADER)) return await jobTick(req);
      if (!SB || !SERVICE) throw new Fail(503, "not_ready");
      const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
      if (!m) throw new Fail(401, "session_required");
      if (req.method !== "POST") return json({ ok: false, error: "post_only" }, 405);
      const who = await authorize(m[1]);
      if ((req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/json") throw new Fail(415, "json_required");
      const text = await req.text();
      if (text.length > MAX_BODY) throw new Fail(413, "body_too_large");
      let b: Record<string, unknown>;
      try {
        b = JSON.parse(text);
      } catch {
        throw new Fail(400, "json_invalid");
      }
      if (!b || typeof b !== "object" || Array.isArray(b)) throw new Fail(400, "json_invalid");
      const action = b.action;
      if (typeof action !== "string" || !Object.hasOwn(actions, action)) throw new Fail(400, "action_invalid");
      // 이용자 기능 줄이기(이슈 #5071): 드라이브 화면·폰 앱 받기/보내기는 전체 기능 작업공간만. 동작 표는 _shared/slim-gate.mjs 한 곳.
      // 색인·클라우드 읽기·쓰기 전에 거절한다. 판정을 못 읽으면 닫힌 쪽(403).
      if (!(await fullGate(who.workspaceId).ok(action))) throw new Fail(403, "feature_off");
      return await actions[action]({ workspaceId: who.workspaceId, userId: who.userId, body: b, req });
    } catch (e) {
      if (e instanceof Fail) return json({ ok: false, error: e.code }, e.status);
      log("unexpected");
      return json({ ok: false, error: "cloud_unavailable" }, 500);
    }
  };
}
