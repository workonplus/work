// S46-24 사진 출처 구글 드라이브(사용자 G1 2026-10-31: 드라이브 읽기·쓰기). 설계: docs/design/photo-gdrive-permission.md 0·6절.
// S62-11 MULTI-구글드라이브사진모두(설계: docs/design/gdrive-photos-all.md 2절, 사용자 11/15 결정 2 '예'): Drive를 연결한 사람 모두 각자 자기 드라이브만.
// 문(모두 서버에서): ① 로그인(Auth) ② 그 사람이 owner인 작업공간 정확히 1개 ③ 그 작업공간의 Drive 연결(app_drive_connections 그 행)로만 토큰을 받는다.
//   운영자 기능 키(gdrive_photos)·단 하나 작업공간(slug) 판정은 없앴다. 화면이 보낸 작업공간·사용자 값은 쓰지 않는다.
//   연결이 없으면 424 drive_not_connected. 다른 작업공간 연결이나 프로젝트 전체 연결(public_policy_drive_config id=1의 갱신 토큰)로 넘어가는 길은 없다.
//   토큰 실제 권한에 drive가 없으면 403 scope_missing(상태는 scope:false) — 화면 '[Drive 다시 연결]'.
// 쓰기(이름 바꾸기·옮기기·휴지통으로·폴더 만들기·이름·휴지통으로)는 화면이 confirm:true를 보낼 때만(사용자가 누르고 확인 한 번). 자동·일괄 정리 없음.
// 지우기는 Drive 휴지통으로 옮기기(files.update trashed=true)만 쓴다. 영구 삭제(files.delete)·휴지통 비우기는 이 함수에 없다.
// 토큰은 service role로만 읽고 응답·로그에 싣지 않는다. 기존 Drive 함수들이 부르는 API는 바꾸지 않는다(쓰기는 이 함수에만).
// 사진 정보 고치기 ②(S50-31, 사용자 결정 E3 (가)·E4·E5): photos-meta-read(앞 256KB만 받아 EXIF 찍은 시각·위치)·photos-meta-write(confirm:true).
//   원본을 메모리로만 받아 EXIF 칸만 바꾸고 같은 파일의 새 판(revision)으로 올린다. 받기 전 headRevisionId를 적고 올리기 직전 다시 확인(바뀌었으면 멈춤).
//   JPEG만, 한 장 30MB·한 번 10장까지. 권한(drive)·위 문은 그대로.
// 원본·썸네일은 저장하지 않는다. DB에는 켠 폴더와 그 폴더 사진 목록 사본만 둔다(migration 20261031120000).
// S71-21 PHOTO-내용찾기 ②(설계 docs/design/photo-content-search.md 4-3절): content-find = 사진을 설명 낱말로 찾기(읽기만).
//   위 문 셋에 ④ 운영자 기능 키 photo_content(서버 허용 표, service role 함수 app_operator_feature_workspace)를 더한다 — 다른 작업공간은 403.
//   색인은 그 작업공간 Drive 연결 드라이브 안 'WORK ON+' 폴더(맨 위 앱 폴더 root_folder_id 또는 그 이름 폴더) 바로 안, 주인 본인·휴지통 아닌
//   스프레드시트 '사진 색인' 정확히 1개(0개 = 빈 결과, 2개 이상 = 409). 화면이 보낸 시트 id는 받지 않는다. 첫 탭을 CSV로 내보내 읽는다.
//   돌려주는 것은 걸린 드라이브 파일 id 목록(최대 2,000개)뿐 — 설명 낱말 글은 응답·로그에 싣지 않는다. 읽은 색인은 이 인스턴스 메모리에만 몇 분.

import { createSlimGate, slimFullRestReader } from "../_shared/slim-gate.mjs";
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { readJpegMeta, validLoc, writeJpegMeta } from "../_shared/jpeg-exif.ts";
import { DRIVE_FULL_SCOPE as SHARED_DRIVE_FULL_SCOPE, DriveCredentialError, driveRefreshCredentials, refreshAccessToken } from "../_shared/google-oauth-clients.mjs";
import { ROOT_BRAND_NAMES } from "../_shared/brand-folders.mjs";

type Env = (name: string) => string | undefined;
export type GdriveOptions = { fetch?: typeof fetch; env: Env; now?: () => number };

// 드라이브 전체 권한 글자는 공용 도우미 한 곳에만(S71-01). 여기서는 받은 토큰에 있는지 확인만 한다.
export const DRIVE_FULL_SCOPE = SHARED_DRIVE_FULL_SCOPE;
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const META_MAX = 10, META_BYTES = 30 * 1024 * 1024, META_HEAD = 256 * 1024;
const FOLDER_MIME = "application/vnd.google-apps.folder";
const MAX_BODY = 16 * 1024;
const MAX_IDS = 50;
const MAX_FOLDERS_ON = 50;
const MAX_PAGES = 10;
const MAX_IMAGE = 8 * 1024 * 1024;
const LOCK_MS = 2 * 60 * 1000;
const THUMB = { small: 480, large: 1600 } as const;
export const TRASH_NOTE = "드라이브 휴지통에서 30일 안에 되살릴 수 있어요";
// S71-21 사진 설명 색인(content-find).
export const PHOTO_CONTENT_FEATURE = "photo_content";
export const PHOTO_INDEX_SHEET = "사진 색인";
const SHEET_MIME = "application/vnd.google-apps.spreadsheet";
const INDEX_BYTES = 8 * 1024 * 1024, INDEX_ROWS = 60000, INDEX_HITS = 2000, INDEX_KEEP_MS = 5 * 60 * 1000, INDEX_NONE_KEEP_MS = 60 * 1000;
// S71-62 사진 설명(드라이브 파일 description 칸) · 드라이브 글자 찾기(fullText contains).
export const DESC_MAX = 500;
export const DESC_PROP = "workon_desc";
const DESC_READ_MAX = 2000, DESC_WORDS = 12, FIND_PICK = 150;

const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, range",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "content-length, content-range, content-type",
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

export const isDriveId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(v);
// 이름: 1~200자, 제어문자 없음, 앞뒤 공백 없음, '.'·'..'만은 안 됨.
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFC");
  if (!s || s.length > 200 || s !== s.trim() || /[\u0000-\u001f\u007f]/.test(s) || s === "." || s === "..") return null;
  return s;
}
// 서울 날짜(YYYY-MM-DD).
export function seoulDay(ms: number) {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
// EXIF 찍은 시각("2026:10:01 12:34:56", 시간대 없음)은 서울 시각으로 읽는다. 없거나 이상하면 만든 시각(추정).
export function takenOf(file: Record<string, unknown>): { taken_at: string; approx: boolean } | null {
  const exif = (file.imageMediaMetadata as Record<string, unknown> | undefined)?.time;
  const m = typeof exif === "string" ? /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(exif) : null;
  if (m) {
    const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+09:00`);
    if (Number.isFinite(ms) && Number(m[1]) >= 1990) return { taken_at: new Date(ms).toISOString(), approx: false };
  }
  const created = Date.parse(String(file.createdTime || ""));
  return Number.isFinite(created) ? { taken_at: new Date(created).toISOString(), approx: true } : null;
}
export function photoRow(workspaceId: string, parentId: string, file: Record<string, unknown>, stamp: string) {
  const mime = String(file.mimeType || "");
  if (!isDriveId(file.id) || !/^(image|video)\//.test(mime) || file.trashed === true) return null;
  const name = typeof file.name === "string" && file.name.length >= 1 && file.name.length <= 400 ? file.name : null;
  const t = takenOf(file);
  if (!name || !t) return null;
  const size = Number(file.size);
  return {
    workspace_id: workspaceId, item_id: file.id, parent_id: parentId, name, video: mime.startsWith("video/"),
    size_bytes: Number.isFinite(size) && size >= 0 ? Math.floor(size) : null,
    taken_at: t.taken_at, approx: t.approx, taken_day: seoulDay(Date.parse(t.taken_at)), updated_at: stamp,
  };
}
export function scopeHas(scope: unknown) {
  return typeof scope === "string" && scope.split(/\s+/).includes(DRIVE_FULL_SCOPE);
}
const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const inList = (ids: string[]) => `in.(${ids.map((id) => `"${id}"`).join(",")})`;

// 색인 줄 묶음에서 같은 item_id는 마지막 것 하나만(순서는 마지막으로 나온 자리). cloud-files의 lastById와 같은 방식.
export function lastById<T extends Record<string, unknown>>(list: T[]): T[] {
  const m = new Map<string, T>();
  for (const r of list) {
    const k = String(r.item_id);
    m.delete(k);
    m.set(k, r);
  }
  return [...m.values()];
}

// 사진 목록 한 줄 → 화면 칸 정보(list·content-find·drive-find 같은 모양).
const listItem = (r: Record<string, unknown>) => ({
  id: r.item_id, folder: r.parent_id, name: r.name, video: r.video === true, size_bytes: r.size_bytes ?? null,
  taken_at: r.taken_at, approx: r.approx === true, day: r.taken_day,
});

// ---- 사진 설명 색인(S71-21) — 순수 함수(네트워크 없음) ----
// 찾는 글자: 1~50자, 제어문자 없음. NFC·소문자·빈칸 하나로. 아니면 null.
export function cleanQuery(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
  if (!s || s.length > 50 || /[\u0000-\u001f\u007f]/.test(s)) return null;
  return s;
}
// CSV(RFC 4180: 따옴표 안 쉼표·줄바꿈·"" 허용) → 줄마다 칸 목록. 줄 수 한도를 넘으면 거기서 멈춘다.
export function parseCsv(text: string, maxRows = INDEX_ROWS + 1): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, i = 0;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const end = () => { row.push(cell); cell = ""; out.push(row); row = []; };
  while (i < src.length && out.length < maxRows) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 2; continue; }
        quoted = false; i++; continue;
      }
      cell += ch; i++; continue;
    }
    if (ch === '"' && cell === "") { quoted = true; i++; continue; }
    if (ch === ",") { row.push(cell); cell = ""; i++; continue; }
    if (ch === "\r" || ch === "\n") { end(); i += ch === "\r" && src[i + 1] === "\n" ? 2 : 1; continue; }
    cell += ch; i++;
  }
  if (out.length < maxRows && (cell !== "" || row.length)) end();
  return out;
}
const squash = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
export type IndexEntry = { id: string; words: string; tight: string };
// 색인 시트(첫 탭) CSV → 찾을 줄 목록. 머리 줄에 id 칸이 있어야 한다(없으면 null = 모양 다름).
// 칸은 머리 글자로 찾는다(id·방법·낱말). 방법이 skip이거나 낱말이 비었거나 id 모양이 아니면 뺀다.
export function indexFromCsv(text: string): IndexEntry[] | null {
  const rows = parseCsv(text);
  const head = (rows[0] || []).map((h) => squash(h));
  const col = (name: string) => head.indexOf(name);
  const idAt = col("id"), wordsAt = col("낱말"), howAt = col("방법");
  if (idAt < 0 || wordsAt < 0) return null;
  const out: IndexEntry[] = [];
  for (const r of rows.slice(1, INDEX_ROWS + 1)) {
    const id = (r[idAt] || "").trim();
    if (!isDriveId(id)) continue;
    if (howAt >= 0 && squash(r[howAt] || "") === "skip") continue;
    const words = squash(r[wordsAt] || "").slice(0, 2000);
    if (!words) continue;
    out.push({ id, words, tight: words.replace(/ /g, "") });
  }
  return out;
}
// 찾는 글자(cleanQuery 결과)에 걸린 id(같은 id는 한 번, 최대 INDEX_HITS개). 낱말마다 모두 들어 있거나, 띄어쓰기를 뺀 글 전체가 들어 있으면 걸림.
export function matchIndex(entries: IndexEntry[], q: string) {
  const tokens = q.split(" ").filter(Boolean).slice(0, 8), tight = q.replace(/ /g, "");
  const seen = new Set<string>();
  let more = false;
  for (const e of entries) {
    if (seen.has(e.id)) continue;
    if (!(tokens.every((t) => e.words.includes(t)) || (tight.length >= 2 && e.tight.includes(tight)))) continue;
    if (seen.size >= INDEX_HITS) { more = true; break; }
    seen.add(e.id);
  }
  return { ids: [...seen], more };
}

// ---- 사진 설명·드라이브 글자 찾기(S71-62) — 순수 함수 ----
// 설명 글: 문자열, NFC, 줄바꿈은 그대로(빈 줄은 하나까지), 다른 제어문자 없음(탭은 빈칸), 앞뒤 빈칸 없음, DESC_MAX자 이하. 빈 글 = 지우기(""). 아니면 null.
// 다듬는 법은 화면(app/photo-desc-model.mjs tidyDesc)과 같다.
export function cleanDesc(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\t ]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (/[\u0000-\u0009\u000b-\u001f\u007f]/.test(s) || [...s].length > DESC_MAX) return null;
  return s;
}
// 있던 설명 뒤에 더하기(빈칸 하나). 이미 같은 글로 끝나면 그대로.
export function joinDesc(old: unknown, add: string) {
  const a = typeof old === "string" ? old.trim() : "";
  if (!a) return add;
  if (!add || a === add || a.endsWith(" " + add)) return a;
  return a + " " + add;
}
// 드라이브 검색 글(낱말마다 fullText contains, 사진·동영상, 내 파일, 휴지통 아님). 낱말 8개까지.
export function driveFindQuery(text: string) {
  const words = text.split(" ").filter(Boolean).slice(0, 8);
  return [...words.map((w) => `fullText contains '${q(w)}'`), "(mimeType contains 'image/' or mimeType contains 'video/')", "trashed = false", "'me' in owners"].join(" and ");
}
// 설명들에서 자주 쓴 낱말(많이 쓴 순, 같으면 먼저 나온 순). 1~20자, 숫자만인 것·문장부호는 뺀다.
export function descWords(texts: unknown[], max = DESC_WORDS) {
  const n = new Map<string, number>();
  for (const t of texts) {
    if (typeof t !== "string") continue;
    const seen = new Set<string>();
    for (const raw of t.normalize("NFC").split(/[\s,.;:!?()[\]{}"'·…/|#]+/)) {
      const w = raw.trim();
      if (!w || [...w].length > 20 || /^\d+$/.test(w) || seen.has(w)) continue;
      seen.add(w);
      n.set(w, (n.get(w) || 0) + 1);
    }
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([w]) => w);
}

export function createGdriveHandler(options: GdriveOptions) {
  const request = options.fetch ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const SB = options.env("SUPABASE_URL") || "";
  const SERVICE = options.env("SUPABASE_SERVICE_ROLE_KEY") || "";
  const log = (code: string) => console.error("gdrive_photos:" + code);

  async function call(stage: string, url: string, init: RequestInit = {}) {
    try {
      return await request(url, { ...init, redirect: "error", signal: AbortSignal.timeout(30000) });
    } catch {
      log(stage + "_unreachable");
      throw new Fail(503, "gdrive_unavailable");
    }
  }
  async function body(r: Response) {
    try {
      return await r.json();
    } catch {
      return null;
    }
  }
  // ---- Supabase(service role, PostgREST) ----
  const svcHeaders = (extra: Record<string, string> = {}) => ({
    apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Accept: "application/json", "Content-Type": "application/json", ...extra,
  });
  async function db(stage: string, path: string, init: RequestInit = {}, prefer = "") {
    const r = await call("db_" + stage, `${SB}/rest/v1/${path}`, {
      ...init, headers: svcHeaders(prefer ? { Prefer: prefer } : {}),
    });
    if (!r.ok) {
      log("db_" + stage + "_" + r.status);
      try { await r.body?.cancel(); } catch { /* ignore */ }
      throw new Fail(503, "gdrive_store_unavailable");
    }
    if (r.status === 204) return null;
    return await body(r);
  }
  const rows = async (stage: string, path: string) => {
    const v = await db(stage, path);
    return Array.isArray(v) ? v as Record<string, unknown>[] : [];
  };

  // ---- 문: 로그인 → 본인 owner 작업공간(정확히 1개). 토큰은 그 작업공간 연결로만(driveToken) ----
  async function authorize(jwt: string) {
    const ur = await call("auth", `${SB}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${jwt}` } });
    const user = await body(ur);
    if (ur.status >= 500) throw new Fail(503, "auth_unavailable");
    if (!ur.ok || typeof user?.id !== "string") throw new Fail(401, "session_required");
    if (isDelegatedToken(jwt)) throw new Fail(401, "session_required");
    const members = await rows("member", `app_workspace_members?user_id=eq.${encodeURIComponent(user.id)}&role=eq.owner&select=workspace_id`);
    if (members.length !== 1 || typeof members[0].workspace_id !== "string") throw new Fail(403, "forbidden");
    const workspaceId = members[0].workspace_id as string;
    return { userId: user.id as string, workspaceId };
  }

  // ---- Drive 토큰. 권한(scope)도 함께 확인 ----
  // S54-16: 접근 토큰만 이 인스턴스 안에서 약 50분 기억한다(사진 한 장마다 구글 토큰을 새로 받지 않게, onedrive-photos와 같은 방식).
  // 키 = 작업공간 id + 갱신 토큰 지문(SHA-256 앞 16자). 갱신 토큰이 바뀌거나(다시 연결) 작업공간이 다르면 다른 키라 섞이지 않는다.
  // 갱신 토큰은 요청마다 그 작업공간 연결 행(app_drive_connections)에서 그대로 읽는다 — 연결을 끊으면 바로 drive_not_connected.
  // 앱 값(client id/secret)은 그 연결을 내준 창구의 것(S71-01, _shared/google-oauth-clients.mjs). 위 문(authorize)도 요청마다 그대로다.
  // 같은 순간 여러 요청(썸네일 묶음)은 토큰 교환 하나를 함께 기다린다. 구글이 401을 주면 기억한 토큰을 버린다(drive()).
  const tokenCache = new Map<string, { token: string; full: boolean; until: number }>();
  const tokenFlights = new Map<string, Promise<{ token: string; full: boolean }>>();
  const TOKEN_KEEP_MS = 50 * 60 * 1000;
  async function fingerprint(refresh: string) {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(refresh)));
    return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function driveToken(workspaceId: string): Promise<{ token: string; full: boolean }> {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(workspaceId)) throw new Fail(500, "drive_workspace_missing");
    // S71-01: 갱신 열쇠와 그 열쇠를 내준 창구(심사용 / 운영자 전용)의 앱 값은 공용 도우미 한 곳에서 고른다.
    let c: { kind: string; client: { client_id: string; client_secret: string }; refreshToken: string };
    try {
      c = await driveRefreshCredentials((path: string) => rows("drive_cred", path), workspaceId, { env: options.env });
    } catch (e) {
      if (e instanceof Fail) throw e;
      const code = e instanceof DriveCredentialError ? e.code : "read_failed";
      if (code === "config_missing") throw new Fail(503, "drive_config_missing");
      if (code === "not_connected") throw new Fail(424, "drive_not_connected");
      throw new Fail(503, "gdrive_store_unavailable");
    }
    const key = workspaceId + ":" + c.kind + ":" + await fingerprint(c.refreshToken);
    const hit = tokenCache.get(key);
    if (hit && hit.until > now()) return { token: hit.token, full: hit.full };
    const going = tokenFlights.get(key);
    if (going) return await going;
    const flight = exchangeToken(key, c).finally(() => { if (tokenFlights.get(key) === flight) tokenFlights.delete(key); });
    tokenFlights.set(key, flight);
    return await flight;
  }
  async function exchangeToken(key: string, c: { client: { client_id: string; client_secret: string }; refreshToken: string }): Promise<{ token: string; full: boolean }> {
    tokenCache.delete(key);
    const res = await refreshAccessToken((url: string, init: RequestInit) => call("drive_token", url, init), c);
    const d = res.data as { access_token?: unknown; error?: unknown; scope?: unknown; expires_in?: unknown };
    if (!res.ok || typeof d?.access_token !== "string" || !d.access_token) {
      log("drive_token_" + res.status);
      if (d?.error === "invalid_grant" || [400, 401].includes(res.status)) throw new Fail(424, "drive_auth_expired");
      throw new Fail(503, "gdrive_unavailable");
    }
    let full = scopeHas(d.scope);
    if (typeof d.scope !== "string") {
      const ti = await call("tokeninfo", "https://oauth2.googleapis.com/tokeninfo", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ access_token: d.access_token }),
      });
      full = ti.ok && scopeHas((await body(ti))?.scope);
    }
    // 만료 10분 전까지만, 길어도 50분. 만료 정보가 없거나 짧으면 기억하지 않는다.
    const expires = Number(d.expires_in);
    if (Number.isFinite(expires) && expires > 900) {
      tokenCache.set(key, { token: d.access_token, full, until: now() + Math.min((expires - 600) * 1000, TOKEN_KEEP_MS) });
    }
    return { token: d.access_token, full };
  }
  const forgetToken = (token: string) => {
    for (const [k, v] of tokenCache) if (v.token === token) tokenCache.delete(k);
  };
  async function fullToken(workspaceId: string) {
    const t = await driveToken(workspaceId);
    if (!t.full) throw new Fail(403, "scope_missing");
    return t.token;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function drive(stage: string, token: string, url: string, init: RequestInit = {}) {
    const r = await call("drive_" + stage, url, { ...init, headers: { ...auth(token), ...(init.headers || {}) } });
    if (r.status === 401) forgetToken(token);
    if (r.status === 404) throw new Fail(404, "not_found");
    if (r.status === 403 && stage !== "media") throw new Fail(403, "drive_denied");
    if (!r.ok) {
      log("drive_" + stage + "_" + r.status);
      throw new Fail(502, "gdrive_unavailable");
    }
    return r;
  }
  async function getFile(token: string, id: string, fields = "id,name,mimeType,parents,trashed") {
    const r = await drive("get", token, `${DRIVE}/${encodeURIComponent(id)}?fields=${encodeURIComponent(fields)}`);
    const f = await body(r);
    if (!f || f.id !== id) throw new Fail(404, "not_found");
    return f as Record<string, unknown>;
  }
  async function liveFolder(token: string, id: string) {
    if (id === "root") return { id: "root", name: "", parents: [] as string[] };
    const f = await getFile(token, id);
    if (f.mimeType !== FOLDER_MIME || f.trashed === true) throw new Fail(404, "folder_not_found");
    return f;
  }
  async function listAll(token: string, query: string, fields: string, pages = MAX_PAGES) {
    const out: Record<string, unknown>[] = [];
    let pageToken = "";
    for (let i = 0; i < pages; i++) {
      const u = new URL(DRIVE);
      u.searchParams.set("q", query);
      u.searchParams.set("fields", `nextPageToken,files(${fields})`);
      u.searchParams.set("pageSize", "1000");
      u.searchParams.set("spaces", "drive");
      if (pageToken) u.searchParams.set("pageToken", pageToken);
      const d = await body(await drive("list", token, u.toString()));
      for (const f of Array.isArray(d?.files) ? d.files : []) out.push(f);
      pageToken = typeof d?.nextPageToken === "string" ? d.nextPageToken : "";
      if (!pageToken) return { files: out, complete: true };
    }
    return { files: out, complete: false };
  }
  const PHOTO_FIELDS = "id,name,mimeType,size,createdTime,trashed,imageMediaMetadata(time),videoMediaMetadata(durationMillis)";

  // ---- 색인 ----
  async function folderRows(workspaceId: string) {
    return await rows("folders", `app_gdrive_folders?workspace_id=eq.${workspaceId}&select=item_id,parent_id,name,enabled&order=name.asc&limit=1000`);
  }
  // PHOTO-드라이브폴더통일: 색인에 든 사진 장수(PostgREST count=exact, 본문 1행만). 세지 못하면 null(화면은 '—'). 폴더 목록 응답은 막지 않는다.
  async function countPhotos(workspaceId: string, parentFilter: string) {
    const r = await call("db_photo_count", `${SB}/rest/v1/app_gdrive_photos?workspace_id=eq.${workspaceId}&parent_id=${parentFilter}&select=item_id&limit=1`, {
      headers: svcHeaders({ Prefer: "count=exact" }),
    }).catch(() => null);
    if (!r) return null;
    try { await r.body?.cancel(); } catch { /* ignore */ }
    if (!r.ok) {
      log("db_photo_count_" + r.status);
      return null;
    }
    const m = /\/(\d+)$/.exec(r.headers.get("content-range") || "");
    return m ? Number(m[1]) : null;
  }
  async function enabledIds(workspaceId: string) {
    return (await folderRows(workspaceId)).filter((f) => f.enabled === true).map((f) => f.item_id as string);
  }
  async function indexFolder(workspaceId: string, token: string, folderId: string) {
    const stamp = new Date(now()).toISOString();
    const { files, complete } = await listAll(token,
      `'${q(folderId)}' in parents and trashed=false and (mimeType contains 'image/' or mimeType contains 'video/')`, PHOTO_FIELDS);
    // 여러 쪽을 합친 목록에 같은 id가 두 번 와도(쪽 사이에 바뀜) 한 번의 upsert에는 하나만: 마지막 것.
    const list = lastById(files.map((f) => photoRow(workspaceId, folderId, f, stamp)).filter(Boolean) as Record<string, unknown>[]);
    for (let i = 0; i < list.length; i += 500) {
      await db("photos_upsert", "app_gdrive_photos?on_conflict=workspace_id,item_id",
        { method: "POST", body: JSON.stringify(list.slice(i, i + 500)) }, "resolution=merge-duplicates,return=minimal");
    }
    // 다 받았을 때만 이번에 안 보인 사진(지워짐·옮겨짐)을 목록에서 뺀다.
    if (complete) {
      await db("photos_sweep", `app_gdrive_photos?workspace_id=eq.${workspaceId}&parent_id=eq.${encodeURIComponent(folderId)}&updated_at=lt.${encodeURIComponent(stamp)}`,
        { method: "DELETE" }, "return=minimal");
    }
    return { count: list.length, complete };
  }
  async function lock(workspaceId: string) {
    await db("sync_row", "app_gdrive_sync?on_conflict=workspace_id", { method: "POST", body: JSON.stringify({ workspace_id: workspaceId }) },
      "resolution=ignore-duplicates,return=minimal");
    const at = new Date(now()).toISOString(), until = new Date(now() + LOCK_MS).toISOString();
    const got = await db("sync_lock",
      `app_gdrive_sync?workspace_id=eq.${workspaceId}&or=(index_lock_until.is.null,index_lock_until.lt.${encodeURIComponent(at)})`,
      { method: "PATCH", body: JSON.stringify({ index_lock_until: until, updated_at: at }) }, "return=representation");
    return Array.isArray(got) && got.length === 1;
  }
  async function unlock(workspaceId: string, synced: boolean) {
    const at = new Date(now()).toISOString();
    await db("sync_unlock", `app_gdrive_sync?workspace_id=eq.${workspaceId}`,
      { method: "PATCH", body: JSON.stringify(synced ? { index_lock_until: null, synced_at: at, updated_at: at } : { index_lock_until: null, updated_at: at }) },
      "return=minimal");
  }

  // ---- 확인 한 번 + 대상이 목록 안에 있는지 ----
  function needConfirm(b: Record<string, unknown>) {
    if (b.confirm !== true) throw new Fail(400, "confirm_required");
  }
  function idList(v: unknown) {
    if (!Array.isArray(v) || !v.length || v.length > MAX_IDS || !v.every(isDriveId) || new Set(v).size !== v.length) throw new Fail(400, "ids_invalid");
    return v as string[];
  }
  async function indexedPhotos(workspaceId: string, ids: string[]) {
    // 켠 폴더 목록과 사진 줄은 서로 기다릴 필요가 없어 함께 읽는다(S54-16). 판단(켠 폴더 안 사진인지)은 그대로.
    const [onIds, got] = await Promise.all([
      enabledIds(workspaceId),
      rows("photos_pick", `app_gdrive_photos?workspace_id=eq.${workspaceId}&item_id=${inList(ids)}&select=item_id,parent_id,name,video`),
    ]);
    const on = new Set(onIds);
    const ok = got.filter((r) => on.has(r.parent_id as string));
    if (ok.length !== ids.length) throw new Fail(404, "photo_not_in_index");
    return new Map(ok.map((r) => [r.item_id as string, r]));
  }
  const patchFile = async (stage: string, token: string, id: string, query: string, patch: Record<string, unknown>) => {
    const r = await drive(stage, token, `${DRIVE}/${encodeURIComponent(id)}?fields=id,name,parents,trashed${query}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
    });
    return await body(r);
  };

  // ---- 사진 정보 고치기 ② ----
  const isJpeg = (mime: unknown) => /^image\/(jpeg|jpg|pjpeg)$/.test(String(mime || "").toLowerCase());
  // 응답 본문을 한도까지만 읽는다. head면 한도에서 끊고, 아니면 한도를 넘을 때 null.
  async function readBytes(r: Response, limit: number, head: boolean) {
    if (!r.body) return null;
    const reader = r.body.getReader(), parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (got > limit) {
        try { await reader.cancel(); } catch { /* ignore */ }
        if (!head) return null;
        parts.push(value.subarray(0, value.length - (got - limit)));
        got = limit;
        break;
      }
      parts.push(value);
    }
    const out = new Uint8Array(got);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  // 고칠 수 있는 사진인가: 목록(켠 폴더) 안 → Drive에서 휴지통 아님·JPEG·30MB 이하. 아니면 실패 이름.
  async function metaFile(token: string, id: string) {
    let f: Record<string, unknown>;
    try {
      f = await getFile(token, id, "id,mimeType,size,trashed,headRevisionId");
    } catch (e) {
      if (e instanceof Fail && e.status === 404) return { why: "missing" } as const;
      if (e instanceof Fail && e.status === 403) return { why: "forbidden" } as const;
      return { why: "unavailable" } as const;
    }
    if (f.trashed === true) return { why: "missing" } as const;
    if (!isJpeg(f.mimeType)) return { why: "not_jpeg" } as const;
    const size = Number(f.size);
    if (!Number.isFinite(size) || size <= 0 || size > META_BYTES) return { why: "too_big" } as const;
    if (typeof f.headRevisionId !== "string" || !f.headRevisionId) return { why: "unavailable" } as const;
    return { size, rev: f.headRevisionId } as const;
  }
  // 이번 목록 안에 있는 사진만(없는 것은 실패 이름 missing으로). indexedPhotos와 같은 판단을 사진별로.
  async function inIndex(workspaceId: string, ids: string[]) {
    const [onIds, got] = await Promise.all([
      enabledIds(workspaceId),
      rows("photos_pick", `app_gdrive_photos?workspace_id=eq.${workspaceId}&item_id=${inList(ids)}&select=item_id,parent_id`),
    ]);
    const on = new Set(onIds);
    return new Map(got.filter((r) => on.has(r.parent_id as string)).map((r) => [r.item_id as string, r.parent_id as string]));
  }
  const place = (m: { taken: string | null; lat: number | null; lon: number | null }) => ({ taken: m.taken, lat: m.lat, lon: m.lon });
  function metaList(v: unknown) {
    if (!Array.isArray(v) || !v.length || v.length > META_MAX) throw new Fail(400, "ids_invalid");
    return v;
  }

  // ---- 사진 설명 색인(S71-21) ----
  // ④ 운영자 기능 키: 허용된 작업공간이 정확히 하나이고 그것이 부른 사람의 작업공간일 때만. 못 읽으면 닫힌 쪽(503).
  async function needFeature(workspaceId: string, feature: string) {
    const v = await db("feature", "rpc/app_operator_feature_workspace", { method: "POST", body: JSON.stringify({ p_feature: feature }) });
    if (typeof v !== "string" || v.toLowerCase() !== workspaceId.toLowerCase()) throw new Fail(403, "feature_off");
  }
  // 앱 폴더: 맨 위 앱 폴더(저장한 id)와 앱 이름(지금·옛·앞으로 쓸 이름, brand-folders.mjs ROOT_BRAND_NAMES)의 내 폴더(휴지통 아님). 그 바로 안 '사진 색인' 시트가 정확히 1개여야 한다.
  async function findIndexSheet(workspaceId: string, token: string): Promise<string | null> {
    const [settings, named] = await Promise.all([
      rows("drive_settings", `app_drive_settings?workspace_id=eq.${workspaceId}&select=root_folder_id&limit=1`),
      listAll(token, `(${ROOT_BRAND_NAMES.map((n: string) => `name = '${q(n)}'`).join(" or ")}) and mimeType = '${FOLDER_MIME}' and trashed = false and 'me' in owners`, "id", 1),
    ]);
    const parents = [...new Set([settings[0]?.root_folder_id, ...named.files.map((f) => f.id)].filter(isDriveId))].slice(0, 20) as string[];
    if (!parents.length) return null;
    const { files } = await listAll(token,
      `name = '${q(PHOTO_INDEX_SHEET)}' and mimeType = '${SHEET_MIME}' and trashed = false and 'me' in owners and (${parents.map((p) => `'${p}' in parents`).join(" or ")})`,
      "id", 1);
    const ids = [...new Set(files.map((f) => f.id).filter(isDriveId))] as string[];
    if (ids.length > 1) throw new Fail(409, "index_ambiguous");
    return ids[0] ?? null;
  }
  const indexCache = new Map<string, { until: number; entries: IndexEntry[] | null }>();
  async function photoIndex(workspaceId: string, token: string): Promise<IndexEntry[] | null> {
    const hit = indexCache.get(workspaceId);
    if (hit && hit.until > now()) return hit.entries;
    indexCache.delete(workspaceId);
    const keep = (entries: IndexEntry[] | null, ms: number) => {
      if (indexCache.size >= 8) indexCache.clear();
      indexCache.set(workspaceId, { until: now() + ms, entries });
      return entries;
    };
    const sheet = await findIndexSheet(workspaceId, token);
    if (!sheet) return keep(null, INDEX_NONE_KEEP_MS);
    const r = await drive("index_export", token, `${DRIVE}/${encodeURIComponent(sheet)}/export?mimeType=${encodeURIComponent("text/csv")}`);
    const raw = await readBytes(r, INDEX_BYTES, false);
    if (!raw) throw new Fail(413, "index_too_large");
    const entries = indexFromCsv(new TextDecoder().decode(raw));
    if (!entries) throw new Fail(422, "index_shape");
    return keep(entries, INDEX_KEEP_MS);
  }

  // S71-62 드라이브 글자 찾기: 그 사람 드라이브 검색(이름·설명·사진 속 글자) 결과 중 색인(켠 폴더 안 사진)에 든 것만, 드라이브가 준 순서로.
  async function driveHits(workspaceId: string, token: string, text: string) {
    const { files, complete } = await listAll(token, driveFindQuery(text), "id", 1);
    const found = [...new Set(files.map((f) => f.id).filter(isDriveId))] as string[];
    if (!found.length) return { ids: [] as string[], more: false };
    const on = new Set(await enabledIds(workspaceId));
    const known = new Set<string>();
    for (let i = 0; i < found.length; i += FIND_PICK) {
      const got = await rows("photos_find", `app_gdrive_photos?workspace_id=eq.${workspaceId}&item_id=${inList(found.slice(i, i + FIND_PICK))}&select=item_id,parent_id`);
      for (const r of got) if (on.has(r.parent_id as string)) known.add(r.item_id as string);
    }
    return { ids: found.filter((id) => known.has(id)), more: !complete };
  }
  // S73-126 PHOTO-색인바로보이기: 걸린 id의 사진 정보(목록 list와 같은 모양)를 한 번에. 켠 폴더 안 사진만, 찍은 시각 새것부터.
  // 화면이 아직 받지 않은 사진도 찾기 결과에 바로 그리려고(받은 칸에만 표시하던 원인). 설명 글은 싣지 않는다.
  async function hitItems(workspaceId: string, ids: string[]) {
    if (!ids.length) return [];
    const on = new Set(await enabledIds(workspaceId));
    if (!on.size) return [];
    const got: Record<string, unknown>[] = [];
    for (let i = 0; i < ids.length; i += FIND_PICK) {
      got.push(...await rows("photos_hits", `app_gdrive_photos?workspace_id=eq.${workspaceId}&item_id=${inList(ids.slice(i, i + FIND_PICK))}` +
        `&select=item_id,parent_id,name,video,size_bytes,taken_at,approx,taken_day`));
    }
    return got.filter((r) => on.has(r.parent_id as string))
      .sort((a, b2) => String(b2.taken_at).localeCompare(String(a.taken_at)) || (String(a.item_id) < String(b2.item_id) ? 1 : -1))
      .map(listItem);
  }
  const mergeIds = (a: string[], b: string[]) => {
    const all = [...new Set([...a, ...b])];
    return { ids: all.slice(0, INDEX_HITS), more: all.length > INDEX_HITS };
  };
  // 설명 한 장 쓰기: description + 표시 속성(자주 쓴 낱말을 찾으려고, 값은 "1"뿐). 빈 글이면 표시도 지운다.
  async function writeDesc(token: string, id: string, description: string) {
    const r = await drive("desc", token, `${DRIVE}/${encodeURIComponent(id)}?fields=id,description`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description, properties: { [DESC_PROP]: description ? "1" : null } }),
    });
    const f = await body(r);
    if (!f || f.id !== id) throw new Fail(502, "desc_unconfirmed");
    return typeof f.description === "string" ? f.description : description;
  }

  type Ctx = { workspaceId: string; body: Record<string, unknown>; req: Request };
  const actions: Record<string, (c: Ctx) => Promise<Response>> = {
    // S71-21 사진을 설명 낱말로 찾기(읽기만). 걸린 드라이브 파일 id만 돌려준다(낱말 글은 보내지 않음). 색인 시트가 없으면 index:false·빈 목록.
    async "content-find"({ workspaceId, body: b }) {
      const text = cleanQuery(b.q);
      if (!text) throw new Fail(400, "q_invalid");
      await needFeature(workspaceId, PHOTO_CONTENT_FEATURE);
      const token = await fullToken(workspaceId);
      // S71-62: 색인 시트 결과 + 드라이브 글자 찾기 결과를 합친다(같은 id는 한 번, 시트 것 먼저). 낱말 글은 보내지 않는다.
      const [entries, found] = await Promise.all([photoIndex(workspaceId, token), driveHits(workspaceId, token, text)]);
      const sheet = entries ? matchIndex(entries, text) : { ids: [] as string[], more: false };
      const m = mergeIds(sheet.ids, found.ids);
      return json({ ok: true, index: !!entries, ids: m.ids, items: await hitItems(workspaceId, m.ids), more: m.more || sheet.more || found.more });
    },
    // S71-62 드라이브 글자 찾기만(운영자 기능 photo_content가 없는 사람). 드라이브 전체 권한이 있어야 하고, 색인에 든 사진 id만 돌려준다.
    async "drive-find"({ workspaceId, body: b }) {
      const text = cleanQuery(b.q);
      if (!text) throw new Fail(400, "q_invalid");
      const token = await fullToken(workspaceId);
      const found = await driveHits(workspaceId, token, text);
      const m = mergeIds(found.ids, []);
      return json({ ok: true, ids: m.ids, items: await hitItems(workspaceId, m.ids), more: m.more || found.more });
    },
    // S71-62 사진 설명 읽기(한 장). 색인(켠 폴더) 안 사진만 — 남의 파일 id·목록 밖 id는 드라이브를 부르기 전에 404.
    async "desc-get"({ workspaceId, body: b }) {
      if (!isDriveId(b.id)) throw new Fail(400, "id_invalid");
      await indexedPhotos(workspaceId, [b.id]);
      const token = await fullToken(workspaceId);
      const f = await getFile(token, b.id, "id,description,trashed");
      const d = typeof f.description === "string" ? f.description.slice(0, DESC_READ_MAX) : "";
      return json({ ok: true, id: b.id, description: d });
    },
    // S71-62 사진 설명 쓰기(≤50장, confirm:true). mode 'set' = 바꾸기(한 장), 'add' = 있던 설명 뒤에 더하기(여러 장). 저장 자리 = 드라이브 파일 description.
    async "desc-set"({ workspaceId, body: b }) {
      needConfirm(b);
      const ids = idList(b.ids);
      const mode = b.mode === "add" ? "add" : b.mode === "set" ? "set" : null;
      if (!mode) throw new Fail(400, "mode_invalid");
      const text = cleanDesc(b.text);
      if (text === null || (mode === "add" && !text)) throw new Fail(400, "text_invalid");
      if (mode === "set" && ids.length !== 1) throw new Fail(400, "ids_invalid");
      await indexedPhotos(workspaceId, ids);
      const token = await fullToken(workspaceId);
      const done: { id: string; description: string }[] = [], failed: { id: string; why: string }[] = [];
      for (const id of ids) {
        try {
          let next = text;
          if (mode === "add") {
            const f = await getFile(token, id, "id,description,trashed");
            next = joinDesc(f.description, text);
            if ([...next].length > DESC_MAX) { failed.push({ id, why: "too_long" }); continue; }
          }
          done.push({ id, description: (await writeDesc(token, id, next)).slice(0, DESC_READ_MAX) });
        } catch (e) {
          if (e instanceof Fail && e.code === "scope_missing") throw e;
          failed.push({ id, why: e instanceof Fail && e.status === 404 ? "missing" : e instanceof Fail && e.status === 403 ? "forbidden" : "unavailable" });
        }
      }
      return json({ ok: true, done, failed });
    },
    // S71-62 자주 쓴 낱말(설명 칸 아래 고르기 칩). 이 앱이 설명을 붙인 내 사진(표시 속성)만 읽어 센다. 낱말만 돌려준다.
    async "desc-words"({ workspaceId }) {
      const token = await fullToken(workspaceId);
      const { files } = await listAll(token,
        `properties has { key='${DESC_PROP}' and value='1' } and trashed = false and 'me' in owners`, "id,description", 1);
      return json({ ok: true, words: descWords(files.map((f) => f.description)) });
    },
    // 상태: 권한이 없으면 오류 대신 scope:false로 답한다(화면이 [Drive 다시 연결] 안내).
    async status({ workspaceId }) {
      const t = await driveToken(workspaceId);
      const sync = await rows("sync_read", `app_gdrive_sync?workspace_id=eq.${workspaceId}&select=synced_at`);
      return json({ ok: true, scope: t.full, folders_on: t.full ? (await enabledIds(workspaceId)).length : 0, synced_at: sync[0]?.synced_at ?? null });
    },
    // 폴더 목록(맨 위 'root'부터 한 층씩). 켬 여부는 DB에서.
    async folders({ workspaceId, body: b }) {
      const parent = b.parent === undefined ? "root" : b.parent;
      if (parent !== "root" && !isDriveId(parent)) throw new Fail(400, "parent_invalid");
      const token = await fullToken(workspaceId);
      const here = await liveFolder(token, parent as string);
      const { files, complete } = await listAll(token, `'${q(parent as string)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`,
        "id,name", 3);
      const on = new Map((await folderRows(workspaceId)).map((f) => [f.item_id as string, f.enabled === true]));
      const list = files.filter((f) => isDriveId(f.id) && typeof f.name === "string")
        .map((f) => ({ id: f.id as string, name: f.name as string, enabled: on.get(f.id as string) === true }))
        .sort((a, b2) => a.name.localeCompare(b2.name, "ko"));
      // PHOTO-드라이브폴더통일: 켠 폴더마다 색인에 든 바로 안 사진 장수(count), 끈 폴더는 색인이 없어 null. total = 켠 폴더 전체 장수.
      // 장수는 색인(app_gdrive_photos)만 센다 — Drive를 더 부르지 않는다.
      const onIds = [...on].filter(([, v]) => v).map(([id]) => id);
      const [counts, total] = await Promise.all([
        Promise.all(list.map((f) => (f.enabled ? countPhotos(workspaceId, `eq.${f.id}`) : Promise.resolve(null)))),
        onIds.length ? countPhotos(workspaceId, inList(onIds)) : Promise.resolve(0),
      ]);
      const folders = list.map((f, i) => ({ ...f, count: counts[i] }));
      return json({ ok: true, parent, name: here.name || "", up: Array.isArray(here.parents) && isDriveId(here.parents[0]) ? here.parents[0] : null, folders, complete, total });
    },
    // 폴더 켜기·끄기. 켜면 그 폴더 바로 안 사진·동영상만 목록에 넣고, 끄면 그 폴더 사진을 목록에서 뺀다(Drive 파일은 그대로).
    async "folder-toggle"({ workspaceId, body: b }) {
      if (!isDriveId(b.id) || b.id === "root" || typeof b.enabled !== "boolean") throw new Fail(400, "folder_invalid");
      const token = await fullToken(workspaceId);
      const f = await liveFolder(token, b.id);
      const at = new Date(now()).toISOString();
      if (b.enabled) {
        if ((await enabledIds(workspaceId)).filter((id) => id !== b.id).length >= MAX_FOLDERS_ON) throw new Fail(409, "too_many_folders");
        const parent = Array.isArray(f.parents) && isDriveId(f.parents[0]) ? f.parents[0] : null;
        await db("folder_upsert", "app_gdrive_folders?on_conflict=workspace_id,item_id", {
          method: "POST", body: JSON.stringify({ workspace_id: workspaceId, item_id: b.id, parent_id: parent, name: cleanName(f.name) || "(이름 없음)", enabled: true, updated_at: at }),
        }, "resolution=merge-duplicates,return=minimal");
        const r = await indexFolder(workspaceId, token, b.id);
        return json({ ok: true, id: b.id, enabled: true, indexed: r.count, complete: r.complete });
      }
      await db("folder_off", `app_gdrive_folders?workspace_id=eq.${workspaceId}&item_id=eq.${b.id}`,
        { method: "PATCH", body: JSON.stringify({ enabled: false, updated_at: at }) }, "return=minimal");
      await db("photos_off", `app_gdrive_photos?workspace_id=eq.${workspaceId}&parent_id=eq.${b.id}`, { method: "DELETE" }, "return=minimal");
      return json({ ok: true, id: b.id, enabled: false });
    },
    // 켠 폴더들을 Drive에서 다시 받는다(동시에 두 번 받지 않게 잠금). 사라진 폴더는 끈다.
    async sync({ workspaceId }) {
      const token = await fullToken(workspaceId);
      if (!(await lock(workspaceId))) return json({ ok: true, busy: true });
      let done = false;
      try {
        let photos = 0, partial = 0;
        for (const id of await enabledIds(workspaceId)) {
          try {
            await liveFolder(token, id);
          } catch (e) {
            if (e instanceof Fail && e.status === 404) {
              await db("folder_gone", `app_gdrive_folders?workspace_id=eq.${workspaceId}&item_id=eq.${id}`,
                { method: "PATCH", body: JSON.stringify({ enabled: false, updated_at: new Date(now()).toISOString() }) }, "return=minimal");
              await db("photos_gone", `app_gdrive_photos?workspace_id=eq.${workspaceId}&parent_id=eq.${id}`, { method: "DELETE" }, "return=minimal");
              continue;
            }
            throw e;
          }
          const r = await indexFolder(workspaceId, token, id);
          photos += r.count;
          if (!r.complete) partial++;
        }
        done = true;
        return json({ ok: true, photos, partial });
      } finally {
        await unlock(workspaceId, done).catch(() => log("sync_unlock_failed"));
      }
    },
    // 사진 목록: 켠 폴더 사진만, 찍은 시각 새것부터. before = {t, id}(앞 쪽 마지막 사진).
    async list({ workspaceId, body: b }) {
      const limit = Number.isInteger(b.limit) && (b.limit as number) >= 1 && (b.limit as number) <= 300 ? b.limit as number : 120;
      const on = await enabledIds(workspaceId);
      if (!on.length) return json({ ok: true, items: [], more: false });
      let filter = "";
      const before = b.before as Record<string, unknown> | undefined;
      if (before !== undefined) {
        const t = typeof before?.t === "string" && Number.isFinite(Date.parse(before.t)) ? new Date(Date.parse(before.t)).toISOString() : null;
        if (!t || !isDriveId(before.id)) throw new Fail(400, "before_invalid");
        filter = `&or=(taken_at.lt.${encodeURIComponent(t)},and(taken_at.eq.${encodeURIComponent(t)},item_id.lt.${before.id}))`;
      }
      const got = await rows("list", `app_gdrive_photos?workspace_id=eq.${workspaceId}&parent_id=${inList(on)}${filter}` +
        `&select=item_id,parent_id,name,video,size_bytes,taken_at,approx,taken_day&order=taken_at.desc,item_id.desc&limit=${limit + 1}`);
      const items = got.slice(0, limit).map(listItem);
      return json({ ok: true, items, more: got.length > limit });
    },
    // 썸네일(서버 중계). 켠 폴더 목록 안 사진만.
    async thumb({ workspaceId, body: b }) {
      if (!isDriveId(b.id)) throw new Fail(400, "id_invalid");
      const size = b.size === "large" ? "large" : "small";
      await indexedPhotos(workspaceId, [b.id]);
      const token = await fullToken(workspaceId);
      const f = await getFile(token, b.id, "id,mimeType,trashed,thumbnailLink");
      if (f.trashed === true) throw new Fail(404, "not_found");
      const link = typeof f.thumbnailLink === "string" ? new URL(f.thumbnailLink) : null;
      if (!link || link.protocol !== "https:" || !link.hostname.endsWith(".googleusercontent.com")) throw new Fail(404, "thumb_unavailable");
      const r = await call("thumb", link.href.replace(/=s\d+$/, "") + `=s${THUMB[size]}`, { headers: auth(token) });
      const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const bytes = r.ok ? new Uint8Array(await r.arrayBuffer()) : new Uint8Array();
      if (!/^image\/(jpeg|png|webp|gif)$/.test(type) || !bytes.length || bytes.length > MAX_IMAGE) throw new Fail(502, "thumb_unavailable");
      return new Response(bytes, { headers: { ...cors, "Content-Type": type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
    },
    // 원본 사진·동영상(서버 중계, Range 그대로 전달). 켠 폴더 목록 안 사진만.
    async media({ workspaceId, body: b, req }) {
      if (!isDriveId(b.id)) throw new Fail(400, "id_invalid");
      await indexedPhotos(workspaceId, [b.id]);
      const token = await fullToken(workspaceId);
      const range = req.headers.get("range");
      const headers: Record<string, string> = range && /^bytes=\d*-\d*$/.test(range) ? { Range: range } : {};
      const r = await drive("media", token, `${DRIVE}/${encodeURIComponent(b.id)}?alt=media`, { headers });
      const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!/^(image|video)\/[a-z0-9.+-]+$/.test(type)) {
        try { await r.body?.cancel(); } catch { /* ignore */ }
        throw new Fail(415, "media_unsupported");
      }
      const out: Record<string, string> = { ...cors, "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
      for (const h of ["content-length", "content-range", "accept-ranges"]) {
        const v = r.headers.get(h);
        if (v) out[h] = v;
      }
      return new Response(r.body, { status: r.status === 206 ? 206 : 200, headers: out });
    },
    // 사진 이름 바꾸기(누를 때만, 확인 한 번).
    async rename({ workspaceId, body: b }) {
      needConfirm(b);
      if (!isDriveId(b.id)) throw new Fail(400, "id_invalid");
      const name = cleanName(b.name);
      if (!name) throw new Fail(400, "name_invalid");
      await indexedPhotos(workspaceId, [b.id]);
      const token = await fullToken(workspaceId);
      await patchFile("rename", token, b.id, "", { name });
      await db("photo_rename", `app_gdrive_photos?workspace_id=eq.${workspaceId}&item_id=eq.${b.id}`,
        { method: "PATCH", body: JSON.stringify({ name, updated_at: new Date(now()).toISOString() }) }, "return=minimal");
      return json({ ok: true, id: b.id, name });
    },
    // 다른 폴더로 옮기기. 받는 폴더는 Drive에서 실제 폴더인지 확인한다. 한 장씩 결과를 돌려준다.
    async move({ workspaceId, body: b }) {
      needConfirm(b);
      const ids = idList(b.ids);
      if (b.to !== "root" && !isDriveId(b.to)) throw new Fail(400, "target_invalid");
      await indexedPhotos(workspaceId, ids);
      const token = await fullToken(workspaceId);
      const target = b.to as string;
      await liveFolder(token, target);
      const targetOn = (await enabledIds(workspaceId)).includes(target);
      const moved: string[] = [], failed: string[] = [];
      for (const id of ids) {
        try {
          const f = await getFile(token, id, "id,parents,trashed");
          const from = (Array.isArray(f.parents) ? f.parents : []).filter(isDriveId).join(",");
          await patchFile("move", token, id, `&addParents=${encodeURIComponent(target)}${from ? `&removeParents=${encodeURIComponent(from)}` : ""}`, {});
          moved.push(id);
        } catch (e) {
          if (!(e instanceof Fail) || e.status >= 500) log("move_failed");
          failed.push(id);
        }
      }
      if (moved.length) {
        const where = `app_gdrive_photos?workspace_id=eq.${workspaceId}&item_id=${inList(moved)}`;
        if (targetOn) await db("photos_moved", where, { method: "PATCH", body: JSON.stringify({ parent_id: target, updated_at: new Date(now()).toISOString() }) }, "return=minimal");
        else await db("photos_moved_out", where, { method: "DELETE" }, "return=minimal");
      }
      return json({ ok: failed.length === 0, moved, failed });
    },
    // 지우기 = Drive 휴지통으로 옮기기만(30일 안에 되살릴 수 있음). 영구 삭제 없음.
    async trash({ workspaceId, body: b }) {
      needConfirm(b);
      const ids = idList(b.ids);
      await indexedPhotos(workspaceId, ids);
      const token = await fullToken(workspaceId);
      const trashed: string[] = [], failed: string[] = [];
      for (const id of ids) {
        try {
          const r = await patchFile("trash", token, id, "", { trashed: true });
          if (r?.trashed !== true) throw new Fail(502, "trash_unconfirmed");
          trashed.push(id);
        } catch (e) {
          if (!(e instanceof Fail) || e.status >= 500) log("trash_failed");
          failed.push(id);
        }
      }
      if (trashed.length) await db("photos_trashed", `app_gdrive_photos?workspace_id=eq.${workspaceId}&item_id=${inList(trashed)}`, { method: "DELETE" }, "return=minimal");
      return json({ ok: failed.length === 0, trashed, failed, note: TRASH_NOTE });
    },
    // 사진 정보 읽기(≤10장): EXIF 찍은 시각·위치·카메라. 파일 앞 256KB만 받는다. 고칠 수 있는지(can)도 함께.
    async "photos-meta-read"({ workspaceId, body: b }) {
      const ids = metaList(b.ids);
      if (!ids.every(isDriveId) || new Set(ids).size !== ids.length) throw new Fail(400, "ids_invalid");
      const known = await inIndex(workspaceId, ids as string[]);
      const token = await fullToken(workspaceId);
      const items: Record<string, unknown>[] = [];
      for (const id of ids as string[]) {
        if (!known.has(id)) {
          items.push({ id, can: false, why: "missing" });
          continue;
        }
        const f = await metaFile(token, id);
        if ("why" in f) {
          items.push({ id, can: false, why: f.why });
          continue;
        }
        const r = await call("meta_head", `${DRIVE}/${encodeURIComponent(id)}?alt=media`, { headers: { ...auth(token), Range: `bytes=0-${META_HEAD - 1}` } });
        const bytes = r.ok ? await readBytes(r, META_HEAD, true) : null;
        if (!r.ok) try { await r.body?.cancel(); } catch { /* ignore */ }
        const meta = bytes ? readJpegMeta(bytes, true) : null;
        if (!meta || !meta.ok) {
          items.push({ id, can: false, why: meta ? meta.reason : "unavailable" });
          continue;
        }
        items.push({ id, can: true, ...meta.meta });
      }
      return json({ ok: true, items });
    },
    // 사진 정보 고치기(≤10장, confirm:true): items = [{id, taken?(ISO), loc?({lat,lon}|null)}].
    // 사진마다 받기 → EXIF만 다시 쓰기 → 판 번호가 그대로인지 확인 → 같은 파일 새 판으로 올리기 → 색인 그 사진만 다시 읽기.
    // 성공한 사진은 앞·뒤 값을 돌려준다(되돌리기 기록은 화면이 사용자 로그인으로 app_photo_info_edits에 적는다).
    async "photos-meta-write"({ workspaceId, body: b }) {
      needConfirm(b);
      const list = metaList(b.items);
      const seen = new Set<string>();
      const wants = list.map((x) => {
        const it = x as Record<string, unknown> | null;
        if (!it || typeof it !== "object" || Array.isArray(it) || !isDriveId(it.id) || seen.has(it.id)) throw new Fail(400, "items_invalid");
        seen.add(it.id);
        const taken = it.taken, loc = it.loc;
        if (taken !== undefined && (typeof taken !== "string" || !Number.isFinite(Date.parse(taken)))) throw new Fail(400, "items_invalid");
        if (loc !== undefined && loc !== null && !validLoc(loc)) throw new Fail(400, "items_invalid");
        if (taken === undefined && loc === undefined) throw new Fail(400, "items_invalid");
        return { id: it.id, change: { ...(taken !== undefined ? { taken: taken as string } : {}), ...(loc !== undefined ? { loc: loc as { lat: number; lon: number } | null } : {}) } };
      });
      const known = await inIndex(workspaceId, wants.map((w) => w.id));
      const token = await fullToken(workspaceId);
      const done: Record<string, unknown>[] = [], failed: Record<string, string> = {};
      for (const want of wants) {
        const parent = known.get(want.id);
        if (!parent) {
          failed[want.id] = "missing";
          continue;
        }
        const f = await metaFile(token, want.id);
        if ("why" in f) {
          failed[want.id] = String(f.why);
          continue;
        }
        const r = await call("meta_get", `${DRIVE}/${encodeURIComponent(want.id)}?alt=media`, { headers: auth(token) });
        const bytes = r.ok ? await readBytes(r, META_BYTES, false) : null;
        if (!r.ok) try { await r.body?.cancel(); } catch { /* ignore */ }
        if (!bytes || bytes.length !== f.size) {
          failed[want.id] = "unavailable";
          continue;
        }
        const edited = writeJpegMeta(bytes, want.change);
        if (!edited.ok) {
          log("meta_write_skipped_" + edited.reason);
          failed[want.id] = edited.reason;
          continue;
        }
        // 받은 뒤 누가 바꿨으면(판 번호 다름) 덮어쓰지 않는다.
        const again = await metaFile(token, want.id);
        if ("why" in again || again.rev !== f.rev) {
          failed[want.id] = "changed";
          continue;
        }
        let up: Response;
        try {
          up = await request(`${DRIVE_UPLOAD}/${encodeURIComponent(want.id)}?uploadType=media&fields=id`, {
            method: "PATCH", redirect: "error", signal: AbortSignal.timeout(60000),
            headers: { ...auth(token), "Content-Type": "image/jpeg" }, body: edited.bytes,
          });
        } catch {
          log("meta_upload_unreachable");
          failed[want.id] = "unavailable";
          continue;
        }
        try { await up.body?.cancel(); } catch { /* ignore */ }
        if (!up.ok) {
          log("meta_upload_" + up.status);
          failed[want.id] = up.status === 403 ? "forbidden" : up.status === 429 ? "throttled" : "unavailable";
          continue;
        }
        done.push({ id: want.id, before: place(edited.before), after: place(edited.after) });
        // 색인: 그 사진만 Drive가 다시 뽑은 찍은 시각 그대로(색인 규칙 같음). 실패해도 고친 결과는 그대로 알린다(다음 다시 받기 때 맞춰짐).
        try {
          const fresh = await getFile(token, want.id, PHOTO_FIELDS);
          const row = photoRow(workspaceId, parent, fresh, new Date(now()).toISOString());
          if (row) {
            await db("meta_reindex", "app_gdrive_photos?on_conflict=workspace_id,item_id",
              { method: "POST", body: JSON.stringify([row]) }, "resolution=merge-duplicates,return=minimal");
          }
        } catch {
          log("meta_reindex_failed");
        }
      }
      return json({ ok: Object.keys(failed).length === 0, done, failed });
    },
    // 폴더 만들기(맨 위 또는 실제 폴더 안). 새 폴더는 꺼진 채.
    async "folder-create"({ workspaceId, body: b }) {
      needConfirm(b);
      const parent = b.parent === undefined ? "root" : b.parent;
      if (parent !== "root" && !isDriveId(parent)) throw new Fail(400, "parent_invalid");
      const name = cleanName(b.name);
      if (!name) throw new Fail(400, "name_invalid");
      const token = await fullToken(workspaceId);
      await liveFolder(token, parent as string);
      const r = await drive("folder_create", token, `${DRIVE}?fields=id,name`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parent] }),
      });
      const f = await body(r);
      if (!isDriveId(f?.id)) throw new Fail(502, "gdrive_unavailable");
      return json({ ok: true, id: f.id, name, enabled: false });
    },
    async "folder-rename"({ workspaceId, body: b }) {
      needConfirm(b);
      if (!isDriveId(b.id) || b.id === "root") throw new Fail(400, "folder_invalid");
      const name = cleanName(b.name);
      if (!name) throw new Fail(400, "name_invalid");
      const token = await fullToken(workspaceId);
      await liveFolder(token, b.id);
      await patchFile("folder_rename", token, b.id, "", { name });
      await db("folder_renamed", `app_gdrive_folders?workspace_id=eq.${workspaceId}&item_id=eq.${b.id}`,
        { method: "PATCH", body: JSON.stringify({ name, updated_at: new Date(now()).toISOString() }) }, "return=minimal");
      return json({ ok: true, id: b.id, name });
    },
    // 폴더 지우기 = 휴지통으로(안의 파일도 함께 휴지통, 30일 안에 되살릴 수 있음). 맨 위(root)는 안 됨.
    async "folder-trash"({ workspaceId, body: b }) {
      needConfirm(b);
      if (!isDriveId(b.id) || b.id === "root") throw new Fail(400, "folder_invalid");
      const token = await fullToken(workspaceId);
      await liveFolder(token, b.id);
      const r = await patchFile("folder_trash", token, b.id, "", { trashed: true });
      if (r?.trashed !== true) throw new Fail(502, "trash_unconfirmed");
      await db("folder_trashed_photos", `app_gdrive_photos?workspace_id=eq.${workspaceId}&parent_id=eq.${b.id}`, { method: "DELETE" }, "return=minimal");
      await db("folder_trashed", `app_gdrive_folders?workspace_id=eq.${workspaceId}&item_id=eq.${b.id}`, { method: "DELETE" }, "return=minimal");
      return json({ ok: true, id: b.id, note: TRASH_NOTE });
    },
  };

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      if (!SB || !SERVICE) throw new Fail(503, "not_ready");
      const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
      if (!m) throw new Fail(401, "session_required");
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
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
      // 이용자 기능 줄이기(이슈 #5071): 드라이브에 쓰는 동작(이름·옮기기·휴지통·폴더·설명)은 전체 기능 작업공간만. 읽기·연결은 그대로(판정을 읽지 않음).
      // 동작 표는 _shared/slim-gate.mjs 한 곳. 드라이브·색인 쓰기 전에 거절하고, 판정을 못 읽으면 닫힌 쪽(403).
      const gate = createSlimGate("gdrive-photos", slimFullRestReader((path: string, init: RequestInit) => db("full_app", path, init), who.workspaceId));
      if (!(await gate.ok(action))) throw new Fail(403, "feature_off");
      return await actions[action]({ workspaceId: who.workspaceId, body: b, req });
    } catch (e) {
      if (e instanceof Fail) return json({ ok: false, error: e.code }, e.status);
      log("unexpected");
      return json({ ok: false, error: "gdrive_unavailable" }, 500);
    }
  };
}
