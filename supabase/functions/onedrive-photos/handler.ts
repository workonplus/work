import { createSlimGate, slimFullReader } from "../_shared/slim-gate.mjs";
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import {
  AUTO_SYNC_BUDGET_MS, AUTO_SYNC_MAX_PAGES, cleanFolderName, DELTA_SELECT, folderPathOf, GRAPH, GRAPH_BATCH_MAX, GRAPH_BATCH_PHOTOS, graphNextLink, insideFolder,
  isMediaMime, LIBRARY_DEFAULT, LIBRARY_MAX, LIBRARY_SCAN_PAGES, MAX_FOLDER_DEPTH, MAX_IMAGE_BYTES, MAX_ITEMS, MEDIA_URL_TTL_S, mediaFields,
  MOVE_MAX, PHOTO_URLS_MAX, directAddress, normalizeScopes, retryAfterSeconds, safeDownloadUrl, SCOPE, scopeAllowed, seoulDay, SIZES, STAR_IDS_MAX,
  SYNC_BUDGET_MS, SYNC_LOCK_MS, SYNC_MAX_PAGES, SYNC_STALE_MS, TAKEN_FIX_AT, takenOf, TRASH_DAYS, TRASH_LIST_MAX, TRASH_KNOWN_NAMES, TRASH_NAME, TRASH_OLD_NAMES, isTrashName, TRASH_PURGE_STEP, validItemId,
  SORTS, VIDEO_MIME,
} from "./graph.ts";
import type { OneDriveItem, Sort } from "./graph.ts";
import { readJpegMeta, validLoc, writeJpegMeta } from "../_shared/jpeg-exif.ts";

// 일기 2차(JOURNAL-일기원드라이브): 원드라이브 연결·폴더 지정·사진 읽기·사진 지우기(휴지통 이동). 권한 Files.ReadWrite(고른 폴더 안 사진만 다룸).
// 사진 메뉴 ①(PHOTO-사진메뉴): 최신순 쪽 읽기(library)·달별(months)·날별(days) 장수, 재생·받기 주소(media-url), 여러 장 지우기,
//   지운 사진은 고른 폴더 안 'Web2 휴지통' 폴더로 옮기고(되살리기 trash-restore, 30일 뒤 원드라이브 휴지통), 동영상·크기·위치·sha1 색인.
//   권한 범위·소유자 확인·폴더 밖 거절은 그대로다(DB 20261028220000 적용 뒤 배포).
// 사진 메뉴 ②(폴더 보기): 새 폴더(folder-create)·이름 바꾸기(folder-rename)·폴더 옮기기(folder-move)·빈 폴더 지우기(folder-delete)·
//   여러 장 폴더로 옮기기(photos-move). 모두 고른 맨 위 폴더 안에서만(색인 폴더 나무 + Graph 경로 이중 확인), 권한 범위는 그대로(Files.ReadWrite).
// 사진 정보 고치기 ②(S50-31 PHOTO-정보고치기, 사용자 결정 E3 (가)·E4·E5): 고른 사진의 찍은 시각·위치 읽기(photos-meta-read, 파일 앞 256KB만)·
//   고치기(photos-meta-write, confirm:true). 원본을 메모리로만 받아 EXIF 칸만 바꾸고 같은 파일의 새 판으로 올린다(If-Match eTag — 그 사이 바뀌었으면 멈춤).
//   JPEG만, 한 장 30MB·한 번 10장까지. 사진은 디스크·Storage·DB에 두지 않는다. 권한 범위·고른 폴더 안 확인은 그대로(Files.ReadWrite).
// 로그인한 작업공간 소유자만 쓴다. 갱신 토큰은 service role로만 읽고 쓰며 응답·로그에 싣지 않는다.
// 비밀값이 없으면 status가 configured:false로 답하고 나머지 동작은 424 onedrive_not_configured 로 멈춘다.
const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

class Fail extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;
  constructor(status: number, code: string, extra?: Record<string, unknown>) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// PHOTO-폴더스위치(요청함 10/31 11:04): 맨 위 = 원드라이브 전체(루트). 이 경로 표시가 '전체 보기' 연결이다(옛 연결은 고른 폴더 경로).
// 전체 보기에서는 폴더마다 스위치가 따로다(켜짐 = 그 폴더 바로 안 사진이 보임, 위 폴더를 따라가지 않음). 새로 색인에 들어온 폴더는 꺼진 채 시작.
export const WHOLE_PATH = "/drive/root:";
const CONN = "app_onedrive_connections", FOLDERS = "app_onedrive_folders", PHOTOS = "app_onedrive_photos";
// S47-16: 폰에서 지운 사진 기록(20261101040000_phone_trash_log). 사본 확인은 한 번에 100장, 다음 확인 때 다시 보는 기록은 30일 안 최근 200개.
const TRASH_LOG = "app_phone_trash_log";
const COPY_CHECK_MAX = 100, TRASH_LOG_MAX = 100, WATCH_MAX = 200, WATCH_DAYS = 30, LOG_KEEP_DAYS = 60;
// S56-46 PHOTO-같은사진오판: copy-check 한 짝 = {id, size, video?, w?, h?, taken_at?}. 크기·id는 꼭 있어야 하고(없으면 400),
// 종류·가로세로·찍은 시각은 옛 화면이 보내지 않을 수 있다 — 빠지면 그 짝은 '확인 못 함'(지우지 않음).
const SAME_TAKEN_MS = 2000, DIM_MAX = 100000;
type CopyWant = { id: string; size: number; video: boolean | null; w: number | null; h: number | null; taken: number | null };
function copyWant(x: unknown): CopyWant | null {
  const o = (x ?? {}) as Record<string, unknown>;
  const dim = (v: unknown) => (v === undefined || v === null ? null : Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= DIM_MAX ? v as number : NaN);
  if (!validItemId(o.id) || !Number.isSafeInteger(o.size) || (o.size as number) <= 0) return null;
  if (o.video !== undefined && o.video !== null && typeof o.video !== "boolean") return null;
  const w = dim(o.w), h = dim(o.h);
  if (Number.isNaN(w) || Number.isNaN(h)) return null;
  let taken: number | null = null;
  if (o.taken_at !== undefined && o.taken_at !== null) {
    if (typeof o.taken_at !== "string" || o.taken_at.length > 40 || !Number.isFinite(Date.parse(o.taken_at))) return null;
    taken = Date.parse(o.taken_at);
  }
  return { id: o.id as string, size: o.size as number, video: typeof o.video === "boolean" ? o.video : null, w, h, taken };
}
// 지금 Graph 항목과 폰 사진이 같은 사진인가. 다르면 그 이유(missing), 알 수 없으면 "unknown"(unsure), 같으면 null.
function copyMismatch(it: OneDriveItem, w: CopyWant): string | null {
  if (it.size !== w.size) return "size";
  const isVideo = VIDEO_MIME.test(String(it.file?.mimeType || "").toLowerCase());
  if (w.video === null) return "unknown";
  if (isVideo !== w.video) return "kind";
  const m = mediaFields(it);
  if (!w.w || !w.h || !m.width || !m.height) return "unknown";
  if (!((m.width === w.w && m.height === w.h) || (m.width === w.h && m.height === w.w))) return "dims";
  const taken = takenOf(it);
  if (w.taken === null || !taken || taken.approx) return "unknown";
  return Math.abs(Date.parse(taken.at) - w.taken) <= SAME_TAKEN_MS ? null : "taken";
}
// S48-17 PHOTO-지우기두갈래: '폰 공간만 비우기'로 비운 사진(keep) 목록은 최근 찍은 것부터 KEPT_MAX개, 지우기는 한 번에 100개.
//   keep 기록은 60일이 지나도 지우지 않는다(사진이 원드라이브에 있는 동안 목록에 남는다). 원래 폴더(rel_path)는 MediaStore 상대 경로 모양만 받는다.
const KEPT_MAX = 2000, KEPT_DROP_MAX = 100;
const LOG_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// deno-lint-ignore no-control-regex
const validRelPath = (v: unknown) => typeof v === "string" && v.length >= 1 && v.length <= 255 && !/[\u0000-\u001f\u007f]/.test(v) && !/(^|\/)\.\.(\/|$)/.test(v) && !v.startsWith("/");
const DB_PAGE = 1000, READ_LANES = 8, UPSERT_CHUNK = 500, IN_CHUNK = 100;
type FolderRow = { item_id: string; parent_id: string | null; name: string; enabled: boolean; role?: string | null };
type PhotoRow = { item_id: string; parent_id: string; name: string; taken_at: string; approx: boolean; taken_day: string; lat?: number | null; lon?: number | null };
// 색인의 찍은 곳 → {lat, lon}(둘 다 있고 범위 안일 때만, 소수 다섯째 자리). 없으면 빈 객체.
const round5 = (v: number) => Math.round(v * 1e5) / 1e5;
export function placeOf(r: { lat?: unknown; lon?: unknown }): { lat?: number; lon?: number } {
  const lat = typeof r.lat === "number" ? r.lat : Number.NaN, lon = typeof r.lon === "number" ? r.lon : Number.NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return {};
  return { lat: round5(lat), lon: round5(lon) };
}
type MediaRow = PhotoRow & {
  kind: string; mime: string | null; width: number | null; height: number | null; duration_ms: number | null; screenshot: boolean;
  trashed_at?: string | null; orig_parent_id?: string | null; size_bytes?: number | null; uploaded_at?: string | null;
};
const MEDIA_COLS = "item_id,parent_id,name,taken_at,approx,taken_day,kind,mime,width,height,duration_ms,screenshot,size_bytes,uploaded_at";
const FILTERS = ["all", "star", "video", "shot"] as const;
type Filter = typeof FILTERS[number];
const iso = (v: unknown) => new Date(String(v)).toISOString();

// 이 함수가 쓰는 Supabase 부분만 적는다(시험에서 지어낸 것으로 바꿀 수 있게).
// deno-lint-ignore no-explicit-any
type Query = any;
export type OneDriveAdmin = {
  // deno-lint-ignore no-explicit-any
  auth: { getUser(token: string): Promise<any> };
  from(table: string): Query;
  // S68-02: 서버 허용 표 확인(app_operator_feature_workspace, service role). S69-42부터 휴지통 이름은 누구나 같아 지금은 부르지 않는다(모양만 남김).
  // deno-lint-ignore no-explicit-any
  rpc?(fn: string, args: Record<string, unknown>): PromiseLike<{ data: any; error: any }>;
};
export type OneDriveOptions = {
  env?: (name: string) => string | undefined;
  // 전체 기능 판정 읽기(시험이 바꿔 끼운다). 없으면 admin.rpc("app_workspace_is_full")로 읽고, 못 읽으면 닫힌 쪽.
  fullApp?: (workspaceId: string) => Promise<unknown>;
  fetch?: typeof fetch;
  now?: () => number;
  log?: (code: string) => void;
  takenFixAt?: string;
};

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_BODY = 16 * 1024;
const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const enc = new TextEncoder();

async function stateKey(secret: string) {
  // 앱 비밀값에서 상태 서명 전용 열쇠를 따로 만든다(비밀값 원문을 서명에 그대로 쓰지 않음).
  const raw = await crypto.subtle.digest("SHA-256", enc.encode("onedrive-state-v1:" + secret));
  return await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export function createOneDriveHandler(admin: OneDriveAdmin, options: OneDriveOptions = {}) {
  const env = options.env ?? (() => undefined);
  const request = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const log = options.log ?? ((code: string) => console.error(code));
  const takenFixAt = Date.parse(options.takenFixAt ?? TAKEN_FIX_AT);
  // 이용자 기능 줄이기(이슈 #5071): 그 작업공간이 전체 기능(full_app)인가. 기본은 서버 허용 표를 서버 키로 읽는다(app_workspace_is_full, 읽기만).
  // deno-lint-ignore no-explicit-any
  const fullApp = options.fullApp ?? ((workspaceId: string) => slimFullReader(admin as any, workspaceId)());
  // 찍은 시각 규칙(graph.ts cameraClockToUtc)을 고치기 전에 다 받은 색인인가. 그렇다면 한 번 처음부터 다시 받는다.
  const needsTakenRefix = (done: string | null | undefined) => !!done && Date.parse(done) < takenFixAt;

  function config() {
    const clientId = env("ONEDRIVE_CLIENT_ID") || "", secret = env("ONEDRIVE_CLIENT_SECRET") || "",
      redirect = env("ONEDRIVE_REDIRECT_URI") || "", tenant = env("ONEDRIVE_TENANT") || "common";
    if (!clientId || secret.length < 16 || !/^https:\/\/[^\s]+$/.test(redirect) || !/^[A-Za-z0-9.-]{1,80}$/.test(tenant)) return null;
    return { clientId, secret, redirect, tenant };
  }
  const needConfig = () => {
    const c = config();
    if (!c) throw new Fail(424, "onedrive_not_configured");
    return c;
  };

  async function call(stage: string, url: string, init: RequestInit = {}) {
    try {
      return await request(url, { redirect: "error", ...init, signal: AbortSignal.timeout(20000) });
    } catch {
      log(stage + "_failed");
      throw new Fail(503, "onedrive_unavailable");
    }
  }
  async function bodyJson(r: Response) {
    try {
      return await r.json();
    } catch {
      return {};
    }
  }

  async function tokenRequest(c: NonNullable<ReturnType<typeof config>>, params: Record<string, string>) {
    const r = await call("onedrive_token", `https://login.microsoftonline.com/${c.tenant}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: c.clientId, client_secret: c.secret, scope: SCOPE, ...params }),
    });
    const d = await bodyJson(r);
    if (!r.ok || typeof d.access_token !== "string" || !d.access_token) {
      // HTTP 상태와 Microsoft 오류 이름(예 invalid_client)만 남긴다. 오류 설명문은 남기지 않는다.
      log("onedrive_token_rejected:" + r.status + (typeof d.error === "string" && /^[a-z_]{1,40}$/.test(d.error) ? ":" + d.error : ""));
      if (d.error === "invalid_grant" || r.status === 400 || r.status === 401) throw new Fail(424, "onedrive_auth_expired");
      throw new Fail(503, "onedrive_unavailable");
    }
    return d as { access_token: string; refresh_token?: string; scope?: string; expires_in?: number };
  }

  // 실패 단계 로그: 단계 이름 + DB 오류 번호(SQLSTATE 5글자, 예 42501)만 남긴다. 오류 문장·토큰·코드·비밀값은 남기지 않는다.
  const dbFail = (stage: string, error: unknown): never => {
    const code = (error as { code?: unknown } | null)?.code;
    log(stage + (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) ? ":" + code : ""));
    throw new Fail(503, "onedrive_unavailable");
  };

  // 색인 이어 받기 주소(delta_link·next_link)는 길어서 여기서 읽지 않는다. 쓰는 곳은 syncStep 하나이고, 잠금을 잡을 때 함께 받는다(요청 #4954).
  async function readConnection(workspaceId: string) {
    const { data, error } = await admin.from(CONN)
      .select("refresh_token,scope,folder_id,folder_name,folder_path,connected_at,index_done_at,synced_at")
      .eq("workspace_id", workspaceId).maybeSingle();
    if (error) dbFail("onedrive_read_failed", error);
    return data as null | {
      refresh_token: string; scope?: string | null; folder_id: string | null; folder_name: string | null; folder_path: string | null; connected_at: string;
      index_done_at?: string | null; synced_at?: string | null;
    };
  }

  // 연결 1행 저장. upsert(INSERT … ON CONFLICT DO UPDATE)는 쓰지 않는다: PostgREST가 SET 절에 보낸 모든 칸(workspace_id 포함)을 넣는데,
  // service_role에는 workspace_id 고치기 권한이 없어서(20261026140000 migration, 칸 단위 권한) 행이 없어도 42501로 거절된다.
  // 대신 넣기를 먼저 하고, 이미 있으면(23505) 허용된 칸만 고친다. 두 동작 모두 기존 권한 안이다.
  type ConnectionFields = {
    refresh_token: string; scope: string; folder_id: null; folder_name: null; folder_path: null; connected_at: string; updated_at: string;
  };
  async function saveConnection(workspaceId: string, fields: ConnectionFields) {
    const inserted = await admin.from("app_onedrive_connections").insert({ workspace_id: workspaceId, ...fields });
    if (!inserted.error) return;
    if (inserted.error.code !== "23505") dbFail("onedrive_save_failed:insert", inserted.error);
    const { data, error } = await admin.from("app_onedrive_connections").update(fields).eq("workspace_id", workspaceId).select("workspace_id");
    if (error) dbFail("onedrive_save_failed:update", error);
    if (!Array.isArray(data) || data.length !== 1) {
      log("onedrive_save_failed:update_missing");
      throw new Fail(503, "onedrive_unavailable");
    }
  }

  // 갱신 토큰으로 접근 토큰을 받는다. 새 갱신 토큰이 오면 바로 바꿔 저장한다(Microsoft는 갱신 때마다 새 토큰을 줄 수 있다).
  // 접근 토큰은 만료 1분 전까지 이 함수 안에서만 기억한다(사진 여러 장을 연달아 받을 때 갱신 요청을 줄임).
  // SPEEDNAV(요청 4488): 이 기억은 '같은 연결'(connected_at)이면 쓴다. 전에는 저장된 갱신 토큰 글자가 같은지로 봤는데, 함수가 여러 벌 동시에 떠 있으면
  // 한 벌이 갱신할 때마다 저장된 글자가 바뀌어 다른 벌의 (아직 유효한) 기억이 버려지고, 번갈아 매번 새로 갱신했다(요청마다 왕복 하나 더).
  // 연결을 끊으면 연결 행이 없어 쓰지 못하고, 다시 연결하면 connected_at이 바뀌어 옛 기억을 쓰지 않는다.
  const cached = new Map<string, { token: string; connected: string; until: number }>();
  // 같은 순간에 여러 요청이 오면(사진 묶음 여러 개) 갱신 요청은 하나만 보내고 함께 기다린다(OD-속도).
  const tokenFlights = new Map<string, { connected: string; flight: Promise<string> }>();
  function accessToken(workspaceId: string, conn: { refresh_token: string; connected_at: string }): Promise<string> {
    const hit = cached.get(workspaceId);
    if (hit && hit.connected === conn.connected_at && hit.until > now()) return Promise.resolve(hit.token);
    const going = tokenFlights.get(workspaceId);
    if (going && going.connected === conn.connected_at) return going.flight;
    const flight = freshToken(workspaceId, conn).finally(() => { if (tokenFlights.get(workspaceId)?.flight === flight) tokenFlights.delete(workspaceId); });
    tokenFlights.set(workspaceId, { connected: conn.connected_at, flight });
    return flight;
  }
  async function freshToken(workspaceId: string, conn: { refresh_token: string; connected_at: string }) {
    const c = needConfig();
    cached.delete(workspaceId);
    const d = await tokenRequest(c, { grant_type: "refresh_token", refresh_token: conn.refresh_token });
    if (typeof d.refresh_token === "string" && d.refresh_token && d.refresh_token !== conn.refresh_token) {
      const { error } = await admin.from("app_onedrive_connections")
        .update({ refresh_token: d.refresh_token, updated_at: new Date(now()).toISOString() }).eq("workspace_id", workspaceId);
      if (error) dbFail("onedrive_token_save_failed", error);
    }
    const expires = Number(d.expires_in);
    if (Number.isFinite(expires) && expires > 120) {
      cached.set(workspaceId, { token: d.access_token, connected: conn.connected_at, until: now() + (expires - 60) * 1000 });
    }
    return d.access_token;
  }

  const graph = (stage: string, token: string, path: string) =>
    call(stage, path.startsWith("https://") ? path : GRAPH + path, { headers: { Authorization: `Bearer ${token}` } });

  // Graph 응답 상태를 화면이 구분할 수 있는 코드로 바꾼다. 429·503(요청이 많음)은 Retry-After를 존중해 onedrive_throttled + retry_after(초).
  function graphCheck(stage: string, r: Response, missing: string) {
    if (r.status === 429 || r.status === 503) {
      log(stage + "_throttled:" + r.status);
      throw new Fail(429, "onedrive_throttled", { retry_after: retryAfterSeconds(r.headers.get("retry-after"), now()) });
    }
    if (r.status === 404) throw new Fail(404, missing);
    if (r.status === 401 || r.status === 403) throw new Fail(424, "onedrive_auth_expired");
    if (!r.ok) {
      log(stage + "_rejected:" + r.status);
      throw new Fail(502, "onedrive_unavailable");
    }
  }

  async function listChildren(token: string, parentId: string | null, select: string, budget: { left: number }) {
    const out: OneDriveItem[] = [];
    let url: string | null = (parentId ? `/me/drive/items/${encodeURIComponent(parentId)}/children` : "/me/drive/root/children") +
      `?$select=${select}&$top=200`;
    while (url) {
      if (budget.left-- <= 0) throw new Fail(413, "onedrive_too_many_requests");
      const r = await graph("onedrive_list", token, url);
      graphCheck("onedrive_list", r, "onedrive_folder_missing");
      const d = await bodyJson(r);
      if (Array.isArray(d.value)) out.push(...(d.value as OneDriveItem[]));
      url = graphNextLink(d["@odata.nextLink"]);
      if (out.length > MAX_ITEMS) throw new Fail(413, "onedrive_too_many_items");
    }
    return out;
  }

  async function getItem(token: string, id: string, select: string) {
    const r = await graph("onedrive_item", token, `/me/drive/items/${encodeURIComponent(id)}?$select=${select}`);
    graphCheck("onedrive_item", r, "onedrive_item_missing");
    return (await bodyJson(r)) as OneDriveItem;
  }

  // 파일 하나의 받기 주소(graph.ts directAddress). 정보 답에 주소가 빠져 오면 /content의 302 주소를 쓴다. 토큰은 Graph에만 보낸다.
  const directOf = (stage: string, token: string, id: string, item: OneDriveItem) => directAddress({
    stage, id, raw: item["@microsoft.graph.downloadUrl"], check: safeDownloadUrl, log,
    ask: async (at, url, init) => {
      const r = await call(at, url, { ...init, headers: { Authorization: `Bearer ${token}` } });
      if (r.status < 300 || r.status >= 400) graphCheck(at, r, "onedrive_item_missing");
      return r;
    },
  });

  const folderOf = (conn: Awaited<ReturnType<typeof readConnection>>) => {
    if (!conn) throw new Fail(424, "onedrive_not_connected");
    if (!conn.folder_id || !conn.folder_path) throw new Fail(424, "onedrive_folder_not_set");
    return { id: conn.folder_id, path: conn.folder_path, whole: conn.folder_path === WHOLE_PATH };
  };

  // ── 사진 색인(서버 표) ──────────────────────────────────────────────────────────────
  // 모든 읽기·쓰기는 이 작업공간(workspace_id) 행만 다룬다. 사진 이름 등 목록 내용은 로그에 남기지 않는다.
  // SPEEDNAV(요청 4488): 첫 쪽이 꽉 찼을 때만 다음 쪽들을 함께 읽는다(4쪽 → 그 뒤 READ_LANES쪽씩). 전에는 한 쪽을 받은 뒤에야 다음 쪽을 읽어
  // 사진이 3만 장이면 달별 장수 한 번에 30번 넘게 앞뒤로 기다렸다. 순서는 쪽 차례 그대로이고 한 쪽이라도 실패하면 전체 실패다.
  async function readAll<T>(stage: string, build: () => Query): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0, lanes = 1;; from += DB_PAGE * lanes, lanes = lanes === 1 ? 4 : READ_LANES) {
      const pages = await Promise.all(Array.from({ length: lanes }, (_, i) => build().range(from + i * DB_PAGE, from + (i + 1) * DB_PAGE - 1)));
      for (const { data, error } of pages) {
        if (error && isMissingFn(error)) throw error;
        if (error) dbFail(stage, error);
        const rows = Array.isArray(data) ? data as T[] : [];
        for (const row of rows) out.push(row);
        if (rows.length < DB_PAGE) return out;
      }
    }
  }
  const readFolders = (workspaceId: string) => readAll<FolderRow>("onedrive_index_read_failed:folders", () =>
    admin.from(FOLDERS).select("item_id,parent_id,name,enabled,role").eq("workspace_id", workspaceId).order("item_id"));

  // 맨 위 폴더에서 부모 id로 이어지는 폴더만 트리에 든다(이어지지 않는 폴더 = 지워졌거나 밖으로 옮겨짐 → 보이지 않음).
  // 사진이 보이려면 맨 위 폴더 아래로 거치는 모든 폴더가 켜져 있어야 한다(맨 위 폴더 자체는 늘 켜짐).
  // 'Web2 휴지통' 폴더(role='trash')와 그 아래는 트리에 넣지 않는다(일기·사진·폴더 보기 어디에도 보이지 않음).
  // PHOTO-폴더스위치: independent(전체 보기)면 폴더마다 제 스위치만 본다(위 폴더가 꺼져도 켠 폴더는 보임). 맨 위(루트) 줄도 스위치가 있다(없으면 꺼짐).
  function folderTree(rows: FolderRow[], topId: string, independent = false) {
    const byId = new Map(rows.map((r) => [r.item_id, r]));
    const kids = new Map<string, FolderRow[]>();
    for (const r of rows) {
      if (r.item_id === topId || !r.parent_id || r.role === "trash") continue;
      (kids.get(r.parent_id) || kids.set(r.parent_id, []).get(r.parent_id)!).push(r);
    }
    const topOn = independent ? byId.get(topId)?.enabled === true : true;
    const reach = new Map<string, { visible: boolean; depth: number }>([[topId, { visible: topOn, depth: 0 }]]);
    const stack = [topId];
    while (stack.length) {
      const id = stack.pop()!, cur = reach.get(id)!;
      if (cur.depth >= MAX_FOLDER_DEPTH) continue;
      for (const k of kids.get(id) || []) {
        if (reach.has(k.item_id)) continue;
        reach.set(k.item_id, { visible: (independent || cur.visible) && k.enabled !== false, depth: cur.depth + 1 });
        stack.push(k.item_id);
      }
    }
    return { byId, kids, reach };
  }

  // ── 색인을 DB에서 고르고 세기(요청 #4954, 20261223170000_onedrive_index_reads) ─────────────────────────
  // 폴더 줄·사진 줄을 통째로 받아 버리지 않고, 보이는 폴더 계산·달별 세기·쪽 자르기를 DB 함수가 한다(답은 아래 옛 길과 같다 — 시험으로 지킴).
  // 함수가 아직 없으면(적용 전·되돌린 뒤) null을 돌려주고 부른 쪽이 옛 길로 간다. 없다는 것은 5분 기억해 부를 때마다 실패 요청을 보내지 않는다.
  const FN_MISSING_MS = 5 * 60 * 1000;
  let fnMissingUntil = 0;
  type Folder = { id: string; whole: boolean };
  const isMissingFn = (error: unknown) => ["PGRST202", "42883"].includes(String((error as { code?: unknown } | null)?.code));
  const indexArgs = (workspaceId: string, folder: Folder) => ({ p_workspace: workspaceId, p_top: folder.id, p_whole: folder.whole });
  async function viaFn<T>(read: () => Promise<T>): Promise<T | null> {
    if (!admin.rpc || fnMissingUntil > now()) return null;
    try {
      return await read();
    } catch (e) {
      if (!isMissingFn(e)) throw e;
      fnMissingUntil = now() + FN_MISSING_MS;
      log("onedrive_index_fn_missing");
      return null;
    }
  }
  // 줄이 1,000개를 넘을 수 있는 함수는 readAll로 이어 읽는다(order는 쪽 나누기를 결정적으로 만든다).
  const fnRows = <T>(stage: string, fn: string, args: Record<string, unknown>, cols: string, order: string) =>
    viaFn(() => readAll<T>("onedrive_index_read_failed:" + stage, () => (admin.rpc!(fn, args) as Query).select(cols).order(order)));
  // 맨 위 폴더에서 이어진 폴더 → 보임 여부(folderTree의 reach와 같은 답, 이름·부모는 받지 않는다).
  async function visibleFolders(workspaceId: string, folder: Folder): Promise<Map<string, boolean>> {
    const rows = await fnRows<{ folder_id: string; visible: boolean }>("visible_folders", "app_onedrive_visible_folders", indexArgs(workspaceId, folder),
      "folder_id,visible", "folder_id");
    if (rows) return new Map(rows.map((r) => [r.folder_id, r.visible === true]));
    const { reach } = folderTree(await readFolders(workspaceId), folder.id, folder.whole);
    return new Map([...reach].map(([id, r]) => [id, r.visible]));
  }
  // 보이는 폴더의 달별 장수.
  async function countMonths(workspaceId: string, folder: Folder, filter: Filter, stars: Set<string> | null, photoOnly = false) {
    const months: Record<string, number> = {};
    let total = 0;
    const add = (m: string, n: number) => {
      months[m] = (months[m] || 0) + n;
      total += n;
    };
    const counted = filter === "star" ? null : await fnRows<{ month: string; photos: number }>("months", "app_onedrive_months",
      { ...indexArgs(workspaceId, folder), p_filter: filter, p_photo_only: photoOnly }, "month,photos", "month");
    if (counted) {
      for (const r of counted) add(r.month, Number(r.photos));
      return { months, total };
    }
    const shown = await visibleFolders(workspaceId, folder);
    const rows = await readVisible(workspaceId, "item_id,parent_id,taken_day,kind,screenshot", filter, stars, photoOnly ? (q) => q.eq("kind", "photo") : undefined);
    for (const r of rows) if (shown.get(r.parent_id) && passes(r, filter, stars)) add(String(r.taken_day).slice(0, 7), 1);
    return { months, total };
  }

  async function deleteIn(stage: string, table: string, workspaceId: string, column: string, ids: string[]) {
    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      const { error } = await admin.from(table).delete().eq("workspace_id", workspaceId).in(column, ids.slice(i, i + IN_CHUNK));
      if (error) dbFail(stage, error);
    }
  }
  async function upsertRows(stage: string, table: string, rows: Record<string, unknown>[]) {
    for (let i = 0; i < rows.length; i += UPSERT_CHUNK) {
      const { error } = await admin.from(table).upsert(rows.slice(i, i + UPSERT_CHUNK), { onConflict: "workspace_id,item_id" });
      if (error) dbFail(stage, error);
    }
  }

  // 색인 비우기: 맨 위 폴더를 바꾸거나 다시 연결하거나 Graph가 처음부터 다시 받으라고(410) 할 때.
  const INDEX_RESET = { delta_link: null, next_link: null, index_done_at: null, synced_at: null, index_lock_until: null };
  async function clearIndexRows(workspaceId: string, keepFolders = false) {
    for (const table of keepFolders ? [PHOTOS] : [PHOTOS, FOLDERS]) {
      const { error } = await admin.from(table).delete().eq("workspace_id", workspaceId);
      if (error) dbFail("onedrive_index_clear_failed", error);
    }
  }

  // delta 한 쪽을 표에 반영한다. 지워진 항목·사진/동영상 아님·찍은 시각 없음은 색인에서 뺀다. 같은 쪽 안 중복 id는 마지막 것만.
  // 여러 행 upsert는 보낸 칸만 고치되 한 묶음 안에서 빠진 칸은 null이 되므로, 칸 모양이 다른 행은 묶음을 나눈다:
  //  ① 맨 위 폴더 바로 아래 'Web2 휴지통' 폴더 = 꺼짐·role trash로 ② 그 밖 폴더 = 켜짐·role 칸은 건드리지 않음
  //  ③ 휴지통 안 사진 = 휴지통 칸(trashed_at·orig_parent_id)을 건드리지 않음 ④ 그 밖 사진 = 휴지통 칸을 비움(원드라이브에서 꺼냈으면 휴지통에서 빠짐).
  // 반환: 이 쪽에서 찾은 휴지통 폴더 id(없으면 받은 값 그대로).
  // 돌려주는 값: 휴지통 폴더 id와 이 쪽에서 바뀐 사진·동영상 수(새로·고침·휴지통으로·지움. 폴더·사진 아닌 파일은 세지 않는다).
  async function applyDelta(workspaceId: string, topId: string, items: OneDriveItem[], stamp: string, trashId: string | null = null, whole = false) {
    let removed = 0;
    const folders = new Map<string, Record<string, unknown>>(), photos = new Map<string, Record<string, unknown>>(), gone = new Set<string>();
    const trashFolders = new Map<string, Record<string, unknown>>(), trashed = new Map<string, Record<string, unknown>>();
    for (const it of items) {
      if (!it || !validItemId(it.id)) continue;
      const parent = it.parentReference?.id;
      if (it.deleted) {
        gone.add(it.id);
        removed++;
        continue;
      }
      if (it.folder) {
        if (typeof it.name !== "string" || !it.name || it.name.length > 400) continue;
        const row = {
          workspace_id: workspaceId, item_id: it.id, parent_id: it.id === topId ? null : (validItemId(parent) ? parent : null),
          name: it.name, updated_at: stamp,
        };
        const isTrash = it.id !== topId && (trashId ? trashId === it.id : parent === topId && isTrashName(it.name));
        if (isTrash) {
          trashId = it.id;
          trashFolders.set(it.id, { ...row, enabled: false, role: "trash" });
        } else folders.set(it.id, row);
        continue;
      }
      const taken = isMediaMime(it.file?.mimeType) ? takenOf(it) : null;
      const day = taken && seoulDay(taken.at);
      if (!taken || !day || !validItemId(parent)) {
        gone.add(it.id);
        continue;
      }
      const name = typeof it.name === "string" && it.name ? it.name.slice(0, 400) : it.id;
      const row = {
        workspace_id: workspaceId, item_id: it.id, parent_id: parent, name, taken_at: taken.at, approx: taken.approx, taken_day: day, updated_at: stamp,
        ...mediaFields(it),
      };
      photos.set(it.id, row);
    }
    for (const id of gone) {
      folders.delete(id);
      trashFolders.delete(id);
      photos.delete(id);
    }
    // 휴지통 폴더가 이 쪽에서 정해졌으면 사진을 그 기준으로 나눈다(쪽 안 순서와 상관없이).
    for (const [id, row] of photos) {
      if (trashId && row.parent_id === trashId) {
        photos.delete(id);
        trashed.set(id, row);
      } else Object.assign(row, { trashed_at: null, orig_parent_id: null });
    }
    // 전체 보기: 색인에 처음 들어오는 폴더는 꺼진 채(enabled:false)로 넣는다. 이미 있는 폴더는 스위치 칸을 보내지 않아 그대로 둔다.
    if (whole && folders.size) {
      const known = new Set<string>(), ids = [...folders.keys()];
      for (let i = 0; i < ids.length; i += IN_CHUNK) {
        const { data, error } = await admin.from(FOLDERS).select("item_id").eq("workspace_id", workspaceId).in("item_id", ids.slice(i, i + IN_CHUNK));
        if (error) dbFail("onedrive_index_read_failed:known_folders", error);
        for (const r of Array.isArray(data) ? data : []) known.add(r.item_id);
      }
      const fresh: Record<string, unknown>[] = [];
      for (const [id, row] of [...folders]) {
        if (known.has(id)) continue;
        fresh.push({ ...row, enabled: false });
        folders.delete(id);
      }
      await upsertRows("onedrive_index_save_failed:new_folders", FOLDERS, fresh);
    }
    await upsertRows("onedrive_index_save_failed:folders", FOLDERS, [...folders.values()]);
    await upsertRows("onedrive_index_save_failed:trash_folder", FOLDERS, [...trashFolders.values()]);
    await upsertRows("onedrive_index_save_failed:photos", PHOTOS, [...photos.values()]);
    await upsertRows("onedrive_index_save_failed:trashed", PHOTOS, [...trashed.values()]);
    if (gone.size) {
      const ids = [...gone];
      await deleteIn("onedrive_index_delete_failed:photos", PHOTOS, workspaceId, "item_id", ids);
      await deleteIn("onedrive_index_delete_failed:in_folder", PHOTOS, workspaceId, "parent_id", ids);
      await deleteIn("onedrive_index_delete_failed:folders", FOLDERS, workspaceId, "item_id", ids);
    }
    return { trashId, changed: photos.size + trashed.size + removed };
  }

  // 처음부터 다 받은 뒤: 고친 기준 시각 전에 마지막으로 적힌 줄(이번에 다시 받지 않은 줄)을 지운다.
  async function sweepBefore(workspaceId: string, topId: string, before: string) {
    const { error } = await admin.from(PHOTOS).delete().eq("workspace_id", workspaceId).lt("updated_at", before);
    if (error) dbFail("onedrive_index_delete_failed:sweep_photos", error);
    const { error: e2 } = await admin.from(FOLDERS).delete().eq("workspace_id", workspaceId).lt("updated_at", before).neq("item_id", topId);
    if (e2) dbFail("onedrive_index_delete_failed:sweep_folders", e2);
  }

  // 이 작업공간의 'Web2 휴지통' 폴더 id(색인에 있으면). 없으면 null.
  async function readTrashId(workspaceId: string): Promise<string | null> {
    const { data, error } = await admin.from(FOLDERS).select("item_id").eq("workspace_id", workspaceId).eq("role", "trash").maybeSingle();
    if (error) dbFail("onedrive_index_read_failed:trash", error);
    return data && validItemId(data.item_id) ? data.item_id : null;
  }

  // 색인 한 걸음: 잠금 → (처음이면 다음 쪽 주소, 끝났으면 변경 주소)부터 시간·쪽 상한까지 받기 → 진행 저장·잠금 풀기.
  // 이미 다른 요청이 받는 중이면 409 onedrive_index_busy. 쪽마다 바로 표에 반영하므로 중간에 멈춰도 다음 요청이 이어 간다.
  type Conn = NonNullable<Awaited<ReturnType<typeof readConnection>>>;
  async function syncStep(workspaceId: string, conn: Conn, folder: { id: string; whole?: boolean }, budgetMs: number, maxPages: number) {
    const startAt = now(), stamp = new Date(startAt).toISOString();
    const { data: locked, error } = await admin.from(CONN)
      .update({ index_lock_until: new Date(startAt + SYNC_LOCK_MS).toISOString() })
      .eq("workspace_id", workspaceId)
      .or(`index_lock_until.is.null,index_lock_until.lt.${stamp}`)
      .select("workspace_id,delta_link,next_link,index_done_at,synced_at");
    if (error) dbFail("onedrive_index_lock_failed", error);
    if (!Array.isArray(locked) || locked.length !== 1) throw new Fail(409, "onedrive_index_busy");
    const first = `${GRAPH}/me/drive/items/${encodeURIComponent(folder.id)}/delta?$select=${DELTA_SELECT}`;
    // 진행 네 칸은 잠금을 잡은 줄에서 함께 읽는다(연결을 읽은 뒤 다른 요청이 더 받았어도 주소와 시각이 서로 맞는다).
    const at = locked[0] as { delta_link?: string | null; next_link?: string | null; index_done_at?: string | null; synced_at?: string | null };
    let next = graphNextLink(at.next_link), delta = graphNextLink(at.delta_link), done = at.index_done_at || null;
    // 옛 시각 규칙으로 다 받은 색인: 이어 받기 주소를 버리고 처음부터 다시 받는다(줄은 지우지 않으므로 그동안에도 사진이 보이고,
    // 다시 받는 줄마다 새 규칙의 시각·날짜로 덮인다). 진행 칸이 '처음 받는 중'이 되므로 다음 요청들은 이어서 받는다.
    if (needsTakenRefix(done)) {
      log("onedrive_taken_refix");
      next = null;
      delta = null;
      done = null;
    }
    let synced = at.synced_at || null, url = next || delta || first, more = true, pages = 0, changed = 0;
    try {
      let trashId = await readTrashId(workspaceId);
      const token = await accessToken(workspaceId, conn);
      while (pages < maxPages && now() - startAt < budgetMs) {
        pages++;
        const r = await graph("onedrive_delta", token, url);
        if (r.status === 410) {
          // Graph가 이어 받기 주소를 버렸다: 색인을 비우고 처음부터 다시 받는다.
          log("onedrive_delta_resync");
          // 전체 보기는 폴더 줄(켜고 끈 스위치)을 남기고 사진 줄만 비운다(다시 받으면 같은 폴더는 스위치 그대로).
          await clearIndexRows(workspaceId, folder.whole);
          next = null;
          delta = null;
          done = null;
          trashId = null;
          url = first;
          continue;
        }
        graphCheck("onedrive_delta", r, "onedrive_folder_missing");
        const d = await bodyJson(r);
        const applied = await applyDelta(workspaceId, folder.id, Array.isArray(d.value) ? d.value as OneDriveItem[] : [], stamp, trashId, folder.whole);
        trashId = applied.trashId;
        changed += applied.changed;
        const nl = graphNextLink(d["@odata.nextLink"]), dl = graphNextLink(d["@odata.deltaLink"]);
        if (nl) {
          next = nl;
          url = nl;
          continue;
        }
        if (!dl) {
          log("onedrive_delta_link_missing");
          throw new Fail(502, "onedrive_unavailable");
        }
        delta = dl;
        next = null;
        // 처음부터 다 받았다: 이번에 한 번도 안 보인 줄(고치기 전 시각 그대로)은 원드라이브에 없는 항목이므로 지운다.
        // 이어 받기 주소를 버리고 다시 받은 경우(위) 그 사이 지운 사진은 delta로 오지 않기 때문이다. 맨 위 폴더 줄은 남긴다.
        if (!done) await sweepBefore(workspaceId, folder.id, new Date(takenFixAt).toISOString());
        done = done || stamp;
        synced = stamp;
        more = false;
        break;
      }
    } finally {
      const { error: saveError } = await admin.from(CONN)
        .update({ next_link: next, delta_link: delta, index_done_at: done, synced_at: synced, index_lock_until: null })
        .eq("workspace_id", workspaceId);
      // 진행 저장이 실패해도 이미 반영한 쪽은 다음에 다시 받아도 같은 결과다(잠금은 1분 뒤 풀림). 원래 오류를 덮지 않게 기록만 한다.
      if (saveError) log("onedrive_index_progress_failed" + (/^[0-9A-Z]{5}$/.test(String(saveError.code)) ? ":" + saveError.code : ""));
    }
    return { more, indexing: !done, changed };
  }

  async function sign(payload: Record<string, unknown>, secret: string) {
    const body = b64u(enc.encode(JSON.stringify(payload)));
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await stateKey(secret), enc.encode(body)));
    return body + "." + b64u(mac);
  }
  async function verifyState(state: unknown, secret: string): Promise<Record<string, unknown> | null> {
    if (typeof state !== "string" || state.length > 2000) return null;
    const [body, mac, extra] = state.split(".");
    if (!body || !mac || extra !== undefined) return null;
    try {
      const ok = await crypto.subtle.verify("HMAC", await stateKey(secret), unb64u(mac), enc.encode(body));
      if (!ok) return null;
      const p = JSON.parse(new TextDecoder().decode(unb64u(body)));
      return p && typeof p === "object" ? p : null;
    } catch {
      return null;
    }
  }

  const validMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  const monthEnd = (month: string) => {
    const [y, m] = month.split("-").map(Number);
    return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  };

  // 색인이 덜 됐거나 10분 넘게 안 받았으면 짧게 한 걸음 받는다. 바쁨·요청 많음·일시 장애면 기록만 하고 지금까지의 색인으로 답한다.
  // PHOTO-속도(2026-10-30): 화면이 sync:false를 보내면(사진 메뉴는 스스로 'sync'를 따로 부른다) Microsoft를 부르지 않고 지금 색인으로 바로 답한다.
  // 첫 쪽이 원드라이브 delta 받기(토큰 새로 받기 + delta 한 쪽, 최대 3초)를 기다리지 않게 한다. 보내지 않으면 예전처럼 받는다(일기 등).
  async function autoSync(workspaceId: string, conn: Conn, folder: { id: string; whole?: boolean }, body: Record<string, unknown> = {}) {
    let indexing = !conn.index_done_at || needsTakenRefix(conn.index_done_at);
    if (body.sync !== undefined && typeof body.sync !== "boolean") throw new Fail(400, "onedrive_request_invalid");
    if (body.sync === false) return indexing;
    const synced = conn.synced_at ? Date.parse(conn.synced_at) : NaN;
    if (indexing || !Number.isFinite(synced) || now() - synced > SYNC_STALE_MS) {
      try {
        indexing = (await syncStep(workspaceId, conn, folder, AUTO_SYNC_BUDGET_MS, AUTO_SYNC_MAX_PAGES)).indexing;
      } catch (e) {
        if (!(e instanceof Fail) || !["onedrive_index_busy", "onedrive_throttled", "onedrive_unavailable"].includes(e.code)) throw e;
        log("onedrive_auto_sync_skipped:" + e.code);
      }
    }
    return indexing;
  }

  // 거르기(all·star·video·shot). 별표는 화면이 자기 별표(app_diary_stars, owner RLS)에서 고른 사진 id를 star_ids로 보낸다:
  // 이 함수(service_role)에는 별표 표 권한이 없고 더하지 않는다. star_ids는 내 색인 안에서 고르는 데만 쓴다(권한 판단에 쓰지 않음).
  function readFilter(body: Record<string, unknown>) {
    const filter = body.filter === undefined ? "all" : body.filter;
    if (typeof filter !== "string" || !(FILTERS as readonly string[]).includes(filter)) throw new Fail(400, "onedrive_request_invalid");
    let stars: Set<string> | null = null;
    if (body.star_ids !== undefined) {
      const ids = body.star_ids;
      if (!Array.isArray(ids) || ids.length > STAR_IDS_MAX || !ids.every(validItemId)) throw new Fail(400, "onedrive_request_invalid");
      stars = new Set(ids as string[]);
    }
    if (filter === "star" && !stars) throw new Fail(400, "onedrive_request_invalid");
    return { filter: filter as Filter, stars };
  }
  const passes = (r: MediaRow, filter: Filter, stars: Set<string> | null) =>
    filter === "video" ? r.kind === "video" : filter === "shot" ? r.screenshot === true : filter === "star" ? !!stars?.has(r.item_id) : true;
  // S59-12 OPS-빠진일2차 6: folder = 사진이 든 원드라이브 폴더 id(색인 parent_id = delta가 이미 주는 parentReference.id, 새 Graph 요청·권한 없음).
  // gdrive-photos list의 folder(구글 드라이브 폴더 id)와 같은 칸·같은 모양이다. 화면은 folders-tree 나무로 이름을 이어 '있는 곳' 경로를 그린다.
  const itemOut = (r: MediaRow) => ({
    id: r.item_id, name: r.name, taken_at: iso(r.taken_at), approx: r.approx === true, day: String(r.taken_day).slice(0, 10), kind: r.kind === "video" ? "video" : "photo",
    mime: r.mime ?? null, width: r.width ?? null, height: r.height ?? null, duration_ms: r.duration_ms ?? null, screenshot: r.screenshot === true,
    size_bytes: r.size_bytes ?? null, uploaded_at: r.uploaded_at ? iso(r.uploaded_at) : null, folder: validItemId(r.parent_id) ? r.parent_id : null,
  });
  // PHOTO-정렬: 찍은 날 최근 먼저(taken_desc)가 아닌 기준. 화면 photos-model.mjs sortCompare와 같은 규칙이어야 한다(쪽을 이을 때 화면도 같은 순서로 합친다).
  // 값이 없는 칸(옛 줄의 올린 시각·크기, 사진의 길이)은 올린 시각이면 찍은 시각으로 대신하고, 크기·길이는 맨 뒤로 보낸다. 같은 값이면 id로 순서를 정한다.
  const nameOrder = new Intl.Collator("ko", { numeric: true });
  type SortKey = string | number;
  const sortKey = (sort: Sort, r: MediaRow): SortKey => sort === "taken_asc" ? iso(r.taken_at)
    : sort === "uploaded_desc" ? iso(r.uploaded_at || r.taken_at) : sort === "name_asc" ? String(r.name || "")
    : sort === "size_desc" ? (Number.isFinite(r.size_bytes) ? Number(r.size_bytes) : -1) : (Number.isFinite(r.duration_ms) ? Number(r.duration_ms) : -1);
  const idAsc = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  function sortCmp(sort: Sort, ka: SortKey, ia: string, kb: SortKey, ib: string) {
    if (sort === "name_asc") return nameOrder.compare(String(ka), String(kb)) || idAsc(ia, ib);
    if (sort === "taken_asc") return String(ka).localeCompare(String(kb)) || idAsc(ia, ib);
    const d = typeof ka === "number" && typeof kb === "number" ? kb - ka : String(kb).localeCompare(String(ka));
    return d || idAsc(ib, ia);
  }
  function readSort(body: Record<string, unknown>): Sort {
    const sort = body.sort === undefined ? "taken_desc" : body.sort;
    if (typeof sort !== "string" || !(SORTS as readonly string[]).includes(sort)) throw new Fail(400, "onedrive_request_invalid");
    return sort as Sort;
  }
  // 보이는(켠 폴더, 휴지통 아님) 색인 행을 거르기에 맞춰 읽는다. 별표는 고른 id만 묶음으로 읽는다.
  async function readVisible(workspaceId: string, cols: string, filter: Filter, stars: Set<string> | null, more?: (q: Query) => Query) {
    const base = () => {
      let q = admin.from(PHOTOS).select(cols).eq("workspace_id", workspaceId).is("trashed_at", null);
      if (filter === "video") q = q.eq("kind", "video");
      if (filter === "shot") q = q.eq("screenshot", true);
      return more ? more(q) : q;
    };
    if (filter !== "star") return await readAll<MediaRow>("onedrive_index_read_failed:media", () => base().order("item_id"));
    const out: MediaRow[] = [], ids = [...stars!];
    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      const { data, error } = await base().in("item_id", ids.slice(i, i + IN_CHUNK));
      if (error) dbFail("onedrive_index_read_failed:stars", error);
      if (Array.isArray(data)) out.push(...data as MediaRow[]);
    }
    return out;
  }

  // PHOTO-정렬: 찍은 날 최근 먼저가 아닌 기준의 쪽 읽기. 보이는 줄을 모두 읽어(달별 장수·별표와 같은 방식) 기준대로 줄 세운 뒤 cursor 다음 limit장.
  // cursor = 앞 쪽 마지막 {v: 그 기준 값, id}. 같은 값은 id로 순서가 정해져 빠지거나 겹치지 않는다. folder_id·거르기는 찍은 날 기준과 같다.
  async function sortedLibrary(workspaceId: string, conn: Conn, folder: Folder, body: Record<string, unknown>, filter: Filter,
    stars: Set<string> | null, limit: number, sort: Sort) {
    let cursor: { v: SortKey; id: string } | null = null;
    if (body.cursor !== undefined && body.cursor !== null) {
      const c = body.cursor as Record<string, unknown>;
      const okV = typeof c?.v === "number" ? Number.isInteger(c.v) && c.v >= -1 : typeof c?.v === "string" && c.v.length <= 400;
      if (!c || typeof c !== "object" || Array.isArray(c) || !okV || !validItemId(c.id)) throw new Fail(400, "onedrive_request_invalid");
      if ((sort === "size_desc" || sort === "duration_desc") !== (typeof c.v === "number")) throw new Fail(400, "onedrive_request_invalid");
      cursor = { v: c.v as SortKey, id: c.id as string };
    }
    let folderId: string | null = null;
    if (body.folder_id !== undefined && body.folder_id !== null) {
      if (!validItemId(body.folder_id)) throw new Fail(400, "onedrive_request_invalid");
      folderId = body.folder_id;
    }
    const indexing = await autoSync(workspaceId, conn, folder, body);
    const shown = await visibleFolders(workspaceId, folder);
    if (folderId && !shown.has(folderId)) throw new Fail(404, "onedrive_folder_missing");
    const shows = (r: MediaRow) => folderId ? r.parent_id === folderId : !!shown.get(r.parent_id);
    // 꺼진 폴더가 있으면 켠 폴더 줄만 묶음으로 받는다(꺼진 폴더 사진을 받아 버리지 않게). 켠 폴더가 아주 많으면 지금처럼 한 번에 읽고 거른다.
    const on = [...shown].filter(([, v]) => v).map(([id]) => id);
    const chunks = folderId || filter === "star" || on.length === shown.size || on.length > IN_CHUNK * 4 ? null
      : Array.from({ length: Math.ceil(on.length / IN_CHUNK) }, (_, i) => on.slice(i * IN_CHUNK, (i + 1) * IN_CHUNK));
    const read = chunks
      ? (await Promise.all(chunks.map((ids) => readVisible(workspaceId, MEDIA_COLS, filter, stars, (q) => q.in("parent_id", ids))))).flat()
      : await readVisible(workspaceId, MEDIA_COLS, filter, stars, (q) => folderId ? q.eq("parent_id", folderId) : q);
    const rows = read
      .filter(shows).map((r) => ({ r, k: sortKey(sort, r) })).sort((a, b) => sortCmp(sort, a.k, a.r.item_id, b.k, b.r.item_id));
    const start = cursor ? rows.findIndex((x) => sortCmp(sort, x.k, x.r.item_id, cursor!.v, cursor!.id) > 0) : 0;
    const page = start < 0 ? [] : rows.slice(start, start + limit);
    const last = page[page.length - 1];
    const next = last && start + limit < rows.length ? { v: last.k, id: last.r.item_id } : null;
    return json({ items: page.map((x) => itemOut(x.r)), next_cursor: next, indexing });
  }

  const actions: Record<string, (ctx: { userId: string; workspaceId: string; body: Record<string, unknown> }) => Promise<Response>> = {
    async status({ workspaceId }) {
      const configured = config() !== null;
      if (!configured) return json({ configured: false, connected: false, folder: null });
      const conn = await readConnection(workspaceId);
      return json({
        configured: true,
        connected: !!conn,
        folder: conn?.folder_id ? { name: conn.folder_name } : null,
        whole: !!conn?.folder_id && conn.folder_path === WHOLE_PATH,
        connected_at: conn?.connected_at ?? null,
        can_delete: !!conn && scopeAllowed(normalizeScopes(conn.scope)),
      });
    },

    async "auth-start"({ userId, workspaceId }) {
      const c = needConfig();
      const state = await sign({ u: userId, w: workspaceId, e: now() + STATE_TTL_MS, n: crypto.randomUUID() }, c.secret);
      const q = new URLSearchParams({
        client_id: c.clientId, response_type: "code", redirect_uri: c.redirect, response_mode: "query",
        scope: SCOPE, state, prompt: "select_account",
      });
      return json({ url: `https://login.microsoftonline.com/${c.tenant}/oauth2/v2.0/authorize?${q}` });
    },

    async "auth-finish"({ userId, workspaceId, body }) {
      const c = needConfig();
      const st = await verifyState(body.state, c.secret);
      if (!st || st.u !== userId || st.w !== workspaceId || typeof st.e !== "number" || st.e < now()) {
        throw new Fail(400, "onedrive_state_invalid");
      }
      if (typeof body.code !== "string" || body.code.length < 8 || body.code.length > 4096) throw new Fail(400, "onedrive_code_invalid");
      const d = await tokenRequest(c, { grant_type: "authorization_code", code: body.code, redirect_uri: c.redirect });
      // 받은 허용 범위가 맞는지 확인한다: Files.ReadWrite가 있어야 하고, 전체 범위(.All)·앱 폴더·선택 범위가 섞이면 저장하지 않고 거절한다.
      const granted = normalizeScopes(d.scope);
      if (!scopeAllowed(granted)) {
        log("onedrive_scope_rejected");
        throw new Fail(400, "onedrive_scope_invalid");
      }
      if (typeof d.refresh_token !== "string" || !d.refresh_token || d.refresh_token.length > 4096) {
        log("onedrive_refresh_token_missing");
        throw new Fail(502, "onedrive_unavailable");
      }
      cached.delete(workspaceId);
      const wasWhole = (await readConnection(workspaceId))?.folder_path === WHOLE_PATH;
      const stamp = new Date(now()).toISOString();
      // 다시 연결하면 다른 계정일 수 있으므로 폴더 지정은 비운다.
      await saveConnection(workspaceId, {
        refresh_token: d.refresh_token, folder_id: null, folder_name: null, folder_path: null,
        scope: granted.join(" "), connected_at: stamp, updated_at: stamp,
      });
      // 다른 계정일 수 있으므로 이전 색인도 비운다. 전체 보기였으면 폴더 줄(스위치)은 남긴다: 같은 계정이면 스위치가 그대로 이어지고,
      // 다른 계정이면 그 줄들은 새 루트에서 이어지지 않아 어디에도 보이지 않는다.
      await clearIndexRows(workspaceId, wasWhole);
      const { error } = await admin.from(CONN).update(INDEX_RESET).eq("workspace_id", workspaceId);
      if (error) dbFail("onedrive_index_clear_failed:progress", error);
      return json({ connected: true });
    },

    async folders({ workspaceId, body }) {
      const conn = await readConnection(workspaceId);
      if (!conn) throw new Fail(424, "onedrive_not_connected");
      let parent: string | null = null;
      if (body.parent_id !== undefined && body.parent_id !== null) {
        if (!validItemId(body.parent_id)) throw new Fail(400, "onedrive_request_invalid");
        parent = body.parent_id;
      }
      const token = await accessToken(workspaceId, conn);
      const items = await listChildren(token, parent, "id,name,folder", { left: 5 });
      const folders = items.filter((i) => i.folder && validItemId(i.id) && typeof i.name === "string")
        .map((i) => ({ id: i.id, name: i.name as string }))
        .sort((a, b) => a.name.localeCompare(b.name, "ko"));
      return json({ folders });
    },

    async "folder-set"({ workspaceId, body }) {
      const conn = await readConnection(workspaceId);
      if (!conn) throw new Fail(424, "onedrive_not_connected");
      if (!validItemId(body.folder_id)) throw new Fail(400, "onedrive_request_invalid");
      // PHOTO-폴더스위치: 전체 보기로 바꾼 뒤에는 폴더 하나로 좁히지 않는다(폴더마다 스위치로 고른다).
      if (conn.folder_path === WHOLE_PATH) throw new Fail(409, "onedrive_whole_drive");
      const token = await accessToken(workspaceId, conn);
      const item = await getItem(token, body.folder_id, "id,name,folder,parentReference");
      const path = folderPathOf(item);
      // 폴더가 아니거나, 원드라이브 맨 위(루트) 자체면 거절한다. 사진을 읽을 범위는 사용자가 고른 폴더 하나로 좁힌다.
      if (!item.folder || !path || item.id !== body.folder_id) throw new Fail(400, "onedrive_folder_invalid");
      // 맨 위 폴더가 바뀌면 색인을 비우고 처음부터 다시 받는다(같은 폴더를 다시 고르면 켜고 끈 설정을 그대로 둔다).
      const changed = conn.folder_id !== item.id;
      if (changed) await clearIndexRows(workspaceId);
      const { error } = await admin.from(CONN)
        .update({ folder_id: item.id, folder_name: item.name, folder_path: path, updated_at: new Date(now()).toISOString(), ...(changed ? INDEX_RESET : {}) })
        .eq("workspace_id", workspaceId);
      if (error) dbFail("onedrive_folder_save_failed", error);
      return json({ folder: { name: item.name } });
    },

    // PHOTO-폴더스위치(요청함 10/31 11:04): 원드라이브 전체 보기로 바꾼다(한 번, 화면이 연결 상태를 읽을 때 부른다). 이미 전체면 그대로 답한다.
    // 옛 연결(고른 폴더 하나)이면: 고른 폴더와, 그 아래에서 지금 보이던 폴더(켜짐이고 위 폴더도 모두 켜짐)를 켠 채로 두고 나머지는 끈다.
    // 고른 폴더에서 루트까지의 위 폴더 줄을 꺼진 채 미리 넣어, 색인을 루트부터 다시 받는 동안에도 지금 보이던 사진이 그대로 보이게 한다.
    // 사진 줄은 지우지 않는다(다시 받는 줄마다 덮임). 루트 줄과 새로 들어오는 폴더는 꺼진 채 시작(사용자 결정 10/31 11:04).
    async "whole-drive"({ workspaceId }) {
      const conn = await readConnection(workspaceId);
      if (!conn) throw new Fail(424, "onedrive_not_connected");
      if (conn.folder_id && conn.folder_path === WHOLE_PATH) return json({ whole: true, changed: false });
      const token = await accessToken(workspaceId, conn);
      const r = await graph("onedrive_root", token, "/me/drive/root?$select=id,name,folder");
      graphCheck("onedrive_root", r, "onedrive_folder_missing");
      const root = (await bodyJson(r)) as OneDriveItem;
      if (!validItemId(root.id) || !root.folder) {
        log("onedrive_root_invalid");
        throw new Fail(502, "onedrive_unavailable");
      }
      const stamp = new Date(now()).toISOString();
      const old = conn.folder_id;
      if (old && old !== root.id && validItemId(old)) {
        const rows = await readFolders(workspaceId);
        const { reach } = folderTree(rows, old);
        const on: string[] = [], off: string[] = [];
        for (const row of rows) {
          if (row.role === "trash" || row.item_id === old) continue;
          (reach.get(row.item_id)?.visible ? on : off).push(row.item_id);
        }
        for (const [ids, enabled] of [[on, true], [off, false]] as const) {
          for (let i = 0; i < ids.length; i += IN_CHUNK) {
            const { error } = await admin.from(FOLDERS).update({ enabled, updated_at: stamp })
              .eq("workspace_id", workspaceId).in("item_id", ids.slice(i, i + IN_CHUNK));
            if (error) dbFail("onedrive_whole_save_failed:switch", error);
          }
        }
        // 고른 폴더 → 루트까지 위 폴더(16단까지). 고른 폴더 줄은 켜짐, 위 폴더 줄은 꺼짐.
        const chain: Record<string, unknown>[] = [];
        let id = old, name = conn.folder_name || "폴더";
        for (let depth = 0; depth < 16; depth++) {
          const item = await getItem(token, id, "id,name,folder,parentReference");
          const parent = item.parentReference?.id;
          if (item.id !== id || !item.folder || !validItemId(parent)) break;
          if (typeof item.name === "string" && item.name) name = item.name.slice(0, 400);
          chain.push({ workspace_id: workspaceId, item_id: id, parent_id: parent, name, enabled: id === old, updated_at: stamp });
          if (parent === root.id) break;
          id = parent;
          name = "폴더";
        }
        if (!chain.length) chain.push({ workspace_id: workspaceId, item_id: old, parent_id: null, name: conn.folder_name || "폴더", enabled: true, updated_at: stamp });
        await upsertRows("onedrive_whole_save_failed:chain", FOLDERS, chain);
      }
      const { error } = await admin.from(CONN)
        .update({ folder_id: root.id, folder_name: "OneDrive", folder_path: WHOLE_PATH, updated_at: stamp, ...INDEX_RESET })
        .eq("workspace_id", workspaceId);
      if (error) dbFail("onedrive_whole_save_failed", error);
      return json({ whole: true, changed: true });
    },

    // 달 사진: 서버 색인에서 읽는다(켠 폴더와 그 아래만, 서울 날짜 기준). 색인이 덜 됐거나 10분 넘게 안 받았으면 짧게 한 걸음 받는다.
    // 그 한 걸음이 바쁨·요청 많음·일시 장애로 못 가면 기록만 하고 지금까지의 색인으로 답한다(연결 풀림은 그대로 알린다).
    // 일기 날짜 화면은 사진(kind='photo')만 보인다(동영상은 사진 메뉴에서만). Web2 휴지통 안 사진은 빠진다(폴더 트리 밖).
    async photos({ workspaceId, body }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const month = body.month;
      if (!validMonth(month)) throw new Fail(400, "onedrive_request_invalid");
      const indexing = await autoSync(workspaceId, conn!, folder);
      let rows = await fnRows<Omit<PhotoRow, "parent_id">>("month_rows", "app_onedrive_month_rows",
        { ...indexArgs(workspaceId, folder), p_month: `${month}-01`, p_filter: "all", p_photo_only: true }, "item_id,name,taken_at,approx,taken_day,lat,lon", "item_id");
      if (!rows) {
        const shown = await visibleFolders(workspaceId, folder), end = monthEnd(month);
        rows = (await readAll<PhotoRow>("onedrive_index_read_failed:photos", () =>
          admin.from(PHOTOS).select("item_id,parent_id,name,taken_at,approx,taken_day,lat,lon").eq("workspace_id", workspaceId).eq("kind", "photo")
            .is("trashed_at", null).gte("taken_day", `${month}-01`).lt("taken_day", end).order("item_id"))).filter((r) => shown.get(r.parent_id));
      }
      // S48-58 그 장소 사진: 찍은 곳(색인 lat·lon, 원드라이브가 준 사진 자체의 위치)이 있으면 소수 다섯째 자리(약 1m)로 함께 준다.
      // 소유자 본인 요청에만 답하는 기존 경로 그대로다(새 저장·외부 호출 없음).
      const days: Record<string, { id: string; name: string; taken_at: string; approx: boolean; lat?: number; lon?: number }[]> = {};
      for (const r of rows) {
        const day = String(r.taken_day).slice(0, 10);
        if (!day.startsWith(month + "-")) continue;
        const at = placeOf(r);
        (days[day] ||= []).push({ id: r.item_id, name: r.name, taken_at: new Date(r.taken_at).toISOString(), approx: r.approx === true, ...at });
      }
      for (const list of Object.values(days)) list.sort((a, b) => a.taken_at.localeCompare(b.taken_at) || a.id.localeCompare(b.id));
      return json({ month, days, truncated: false, indexing });
    },

    // 색인 이어 받기(화면이 more:false가 될 때까지 부른다). 한 요청은 20초·30쪽까지만.
    async sync({ workspaceId }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const r = await syncStep(workspaceId, conn!, folder, SYNC_BUDGET_MS, SYNC_MAX_PAGES);
      return json(r);
    },

    // 맨 위 폴더 아래 하위 폴더 트리: 폴더마다 켜짐·바로 안 사진 장수(count)·아래 전체 장수(total, 꺼진 폴더도 셈).
    async "folders-tree"({ workspaceId }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const { byId, kids, reach } = folderTree(await readFolders(workspaceId), folder.id, folder.whole);
      const count = new Map<string, number>();
      const counted = await fnRows<{ parent_id: string; photos: number }>("counts", "app_onedrive_folder_counts", { p_workspace: workspaceId }, "parent_id,photos", "parent_id");
      if (counted) for (const r of counted) count.set(r.parent_id, Number(r.photos));
      else {
        const parents = await readAll<{ parent_id: string }>("onedrive_index_read_failed:counts", () =>
          admin.from(PHOTOS).select("parent_id").eq("workspace_id", workspaceId).order("item_id"));
        for (const p of parents) count.set(p.parent_id, (count.get(p.parent_id) || 0) + 1);
      }
      const total = new Map<string, number>();
      // 깊은 폴더부터 더한다(재귀 없이).
      const order = [...reach.entries()].sort((a, b) => b[1].depth - a[1].depth).map(([id]) => id);
      for (const id of order) {
        let t = count.get(id) || 0;
        for (const k of kids.get(id) || []) t += total.get(k.item_id) || 0;
        total.set(id, t);
      }
      const folders = [...reach.keys()].filter((id) => id !== folder.id).map((id) => {
        const r = byId.get(id)!;
        return { id, name: r.name, parent_id: r.parent_id, enabled: r.enabled !== false, count: count.get(id) || 0, total: total.get(id) || 0 };
      }).sort((a, b) => a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id));
      return json({
        top: {
          id: folder.id, name: conn!.folder_name, count: count.get(folder.id) || 0, total: total.get(folder.id) || 0,
          enabled: folder.whole ? byId.get(folder.id)?.enabled === true : true,
        },
        folders, indexing: !conn!.index_done_at, whole: folder.whole,
      });
    },

    // 하위 폴더 켜기·끄기. 맨 위 폴더는 끌 수 없다(끄려면 다른 맨 위 폴더를 고른다). 'Web2 휴지통' 폴더는 켤 수 없다(없는 폴더로 답함).
    async "folder-toggle"({ workspaceId, body }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      // 전체 보기(PHOTO-폴더스위치)에서는 루트 줄도 켜고 끌 수 있다(루트 바로 안 사진).
      if (!validItemId(body.folder_id) || typeof body.enabled !== "boolean" || (body.folder_id === folder.id && !folder.whole)) {
        throw new Fail(400, "onedrive_request_invalid");
      }
      const { data, error } = await admin.from(FOLDERS).update({ enabled: body.enabled, updated_at: new Date(now()).toISOString() })
        .eq("workspace_id", workspaceId).eq("item_id", body.folder_id).is("role", null).select("item_id");
      if (error) dbFail("onedrive_folder_toggle_failed", error);
      if (!Array.isArray(data) || data.length !== 1) throw new Fail(404, "onedrive_folder_missing");
      return json({ folder: { id: body.folder_id, enabled: body.enabled } });
    },

    // 최신순 쪽 읽기(사진 메뉴 '사진' 보기). 켠 폴더(휴지통 제외)의 사진·동영상을 찍은 시각 내림차순으로 limit장씩.
    // cursor = 앞 쪽 마지막 {t: 찍은 시각, id}. 같은 시각 묶음은 이 함수가 통째로 읽어 id 순서로 자르므로 빠지거나 겹치지 않는다.
    // folder_id를 주면 그 폴더 바로 안만(꺼진 폴더도 열어 볼 수 있음). DB 함수가 없을 때의 옛 길은 한 요청에 2만 줄까지만 훑고, 못 채우면 그 자리 cursor를 준다.
    async library({ workspaceId, body }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const { filter, stars } = readFilter(body);
      const limit = body.limit === undefined ? LIBRARY_DEFAULT : body.limit;
      if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > LIBRARY_MAX) throw new Fail(400, "onedrive_request_invalid");
      const sort = readSort(body);
      if (sort !== "taken_desc") return await sortedLibrary(workspaceId, conn!, folder, body, filter, stars, limit, sort);
      let cursor: { t: string; id: string } | null = null;
      if (body.cursor !== undefined && body.cursor !== null) {
        const c = body.cursor as Record<string, unknown>;
        if (!c || typeof c !== "object" || Array.isArray(c) || typeof c.t !== "string" || c.t.length > 40 || !Number.isFinite(Date.parse(c.t)) ||
          !validItemId(c.id)) throw new Fail(400, "onedrive_request_invalid");
        cursor = { t: iso(c.t), id: c.id };
      }
      let folderId: string | null = null;
      if (body.folder_id !== undefined && body.folder_id !== null) {
        if (!validItemId(body.folder_id)) throw new Fail(400, "onedrive_request_invalid");
        folderId = body.folder_id;
      }
      const indexing = await autoSync(workspaceId, conn!, folder, body);
      // 한 쪽 + 한 줄만 받는다(한 줄이 더 있으면 다음 쪽이 있음). 별표 거르기는 고른 id만 읽는 아래 길 그대로.
      const page = filter === "star" ? null : await viaFn(async () => {
        const { data, error } = await admin.rpc!("app_onedrive_recent", { ...indexArgs(workspaceId, folder), p_filter: filter, p_folder: folderId,
          p_before_at: cursor?.t ?? null, p_before_id: cursor?.id ?? null, p_limit: limit + 1 });
        if (error && isMissingFn(error)) throw error;
        if (error) dbFail("onedrive_index_read_failed:recent", error);
        return Array.isArray(data) ? data as MediaRow[] : [];
      });
      if (page) {
        // 폴더 하나 보기에서 0줄이면 빈 폴더인지 나무 밖 폴더인지 확인한다.
        if (folderId && !page.length && !(await visibleFolders(workspaceId, folder)).has(folderId)) throw new Fail(404, "onedrive_folder_missing");
        const items = page.slice(0, limit), last = items[items.length - 1];
        return json({ items: items.map(itemOut), next_cursor: page.length > limit ? { t: iso(last.taken_at), id: last.item_id } : null, indexing });
      }
      const shown = await visibleFolders(workspaceId, folder);
      if (folderId && !shown.has(folderId)) throw new Fail(404, "onedrive_folder_missing");
      const shows = (r: MediaRow) => folderId ? r.parent_id === folderId : !!shown.get(r.parent_id);
      const after = (r: MediaRow) => {
        if (!cursor) return true;
        const t = iso(r.taken_at);
        return t < cursor.t || (t === cursor.t && r.item_id < cursor.id);
      };
      const order = (a: MediaRow, b: MediaRow) => iso(b.taken_at).localeCompare(iso(a.taken_at)) || (a.item_id < b.item_id ? 1 : a.item_id > b.item_id ? -1 : 0);
      const inFolder = (q: Query) => folderId ? q.eq("parent_id", folderId) : q;
      const seen = new Map<string, MediaRow>();
      const add = (rows: MediaRow[]) => { for (const r of rows) if (after(r)) seen.set(r.item_id, r); };
      let exhausted = true;
      if (filter === "star") add(await readVisible(workspaceId, MEDIA_COLS, filter, stars, inFolder));
      else {
        const sameTime = (t: string) => readVisible(workspaceId, MEDIA_COLS, filter, stars, (q) => inFolder(q).eq("taken_at", t));
        if (cursor) add(await sameTime(cursor.t));
        let found = 0, lastT: string | null = null;
        exhausted = false;
        // 첫 쪽은 달라는 장수에 맞춰 작게(DB 함수가 없을 때도 120장에 1,000줄을 받지 않게), 모자라면 두 배씩 1,000줄까지 키운다. 훑는 상한(2만 줄)은 그대로다.
        const most = LIBRARY_SCAN_PAGES * DB_PAGE;
        for (let from = 0, size = Math.max(limit * 2, 240); from < most; from += size, size = Math.min(size * 2, DB_PAGE)) {
          size = Math.min(size, most - from);
          let q = admin.from(PHOTOS).select(MEDIA_COLS).eq("workspace_id", workspaceId).is("trashed_at", null);
          if (filter === "video") q = q.eq("kind", "video");
          if (filter === "shot") q = q.eq("screenshot", true);
          q = inFolder(q);
          if (cursor) q = q.lt("taken_at", cursor.t);
          // item_id 2차 정렬은 쪽 나누기를 결정적으로 만들 뿐이다(DB 정렬 규칙과 이 함수의 id 순서가 달라도, 같은 시각 묶음은 아래에서 통째로 다시 읽어 맞춘다).
          const { data, error } = await q.order("taken_at", { ascending: false }).order("item_id", { ascending: false })
            .range(from, from + size - 1);
          if (error) dbFail("onedrive_index_read_failed:library", error);
          const rows = Array.isArray(data) ? data as MediaRow[] : [];
          add(rows);
          for (const r of rows) if (shows(r)) found++;
          if (rows.length) lastT = iso(rows[rows.length - 1].taken_at);
          if (rows.length < size) {
            exhausted = true;
            break;
          }
          if (found > limit) break;
        }
        // 마지막으로 읽은 시각의 묶음을 통째로 채운다(쪽 경계에서 잘린 같은 시각 사진).
        if (!exhausted && lastT) add(await sameTime(lastT));
      }
      const rows = [...seen.values()].sort(order);
      const items: MediaRow[] = [];
      let next: { t: string; id: string } | null = null;
      for (const r of rows) {
        if (!shows(r)) continue;
        if (items.length === limit) {
          next = { t: iso(items[items.length - 1].taken_at), id: items[items.length - 1].item_id };
          break;
        }
        items.push(r);
      }
      if (!next && !exhausted && rows.length) {
        const last = rows[rows.length - 1];
        next = { t: iso(last.taken_at), id: last.item_id };
      }
      return json({ items: items.map(itemOut), next_cursor: next, indexing });
    },

    // 달별 장수(빠른 이동 막대·달 눈금): {"2026-10": 14, …}. 거르기는 library와 같다.
    async months({ workspaceId, body }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const { filter, stars } = readFilter(body);
      const indexing = await autoSync(workspaceId, conn!, folder, body);
      return json({ ...await countMonths(workspaceId, folder, filter, stars), indexing });
    },

    // 달별 '사진' 장수(photos가 그 달에 주는 사진 수와 같다: 동영상·꺼진 폴더·휴지통 제외). 화면 미리 받기가 바뀐 달만 받게 한다.
    // 색인만 읽고 원드라이브(Microsoft)는 부르지 않는다.
    async "photo-months"({ workspaceId }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const indexing = !conn!.index_done_at || needsTakenRefix(conn!.index_done_at);
      return json({ ...await countMonths(workspaceId, folder, "all", null, true), indexing });
    },

    // 한 달의 날별 장수와 대표 1장(달력 보기). 대표 = 그날 별표한 첫 장(star_ids), 없으면 첫 장(찍은 시각 오름차순).
    async days({ workspaceId, body }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const month = body.month;
      if (!validMonth(month)) throw new Fail(400, "onedrive_request_invalid");
      const { filter, stars } = readFilter(body);
      type DayRow = Pick<MediaRow, "item_id" | "taken_at" | "taken_day" | "kind">;
      let picked: DayRow[] | null = filter === "star" ? null : await fnRows<DayRow>("month_rows", "app_onedrive_month_rows",
        { ...indexArgs(workspaceId, folder), p_month: `${month}-01`, p_filter: filter, p_photo_only: false }, "item_id,taken_at,taken_day,kind", "item_id");
      if (!picked) {
        const shown = await visibleFolders(workspaceId, folder);
        picked = (await readVisible(workspaceId, "item_id,parent_id,taken_at,taken_day,kind,screenshot", filter, stars, (q) =>
          q.gte("taken_day", `${month}-01`).lt("taken_day", monthEnd(month)))).filter((r) => shown.get(r.parent_id) && passes(r, filter, stars));
      }
      const rows = picked.filter((r) => String(r.taken_day).startsWith(month + "-"))
        .sort((a, b) => iso(a.taken_at).localeCompare(iso(b.taken_at)) || (a.item_id < b.item_id ? -1 : a.item_id > b.item_id ? 1 : 0));
      const days: Record<string, { count: number; cover: { id: string; kind: string } }> = {};
      for (const r of rows) {
        const day = String(r.taken_day).slice(0, 10);
        const cur = days[day];
        const cover = { id: r.item_id, kind: r.kind === "video" ? "video" : "photo" };
        if (!cur) days[day] = { count: 1, cover };
        else {
          cur.count++;
          if (stars?.has(r.item_id) && !stars.has(cur.cover.id)) cur.cover = cover;
        }
      }
      return json({ month, days });
    },

    // Web2 휴지통 목록. 원드라이브 앱에서 넣은 것처럼 옮긴 시각이 없는 사진은 지금을 옮긴 시각으로 적는다.
    // 열 때마다 30일 지난 것을 오래된 순으로 20장까지 원드라이브 휴지통으로 보낸다(권한이 맞을 때만, 새 예약 작업 없음).
    async "trash-list"({ workspaceId }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const trashId = await readTrashId(workspaceId);
      if (!trashId) return json({ items: [], purged: 0, truncated: false });
      const stamp = new Date(now()).toISOString();
      const { error } = await admin.from(PHOTOS).update({ trashed_at: stamp }).eq("workspace_id", workspaceId).eq("parent_id", trashId).is("trashed_at", null);
      if (error) dbFail("onedrive_trash_stamp_failed", error);
      let rows = await readAll<MediaRow>("onedrive_index_read_failed:trash", () =>
        admin.from(PHOTOS).select(MEDIA_COLS + ",trashed_at,orig_parent_id").eq("workspace_id", workspaceId).eq("parent_id", trashId).order("item_id"));
      let purged = 0;
      const limitAt = new Date(now() - TRASH_DAYS * 86400000).toISOString();
      const old = rows.filter((r) => r.trashed_at && iso(r.trashed_at || stamp) < limitAt)
        .sort((a, b) => iso(a.trashed_at || stamp).localeCompare(iso(b.trashed_at || stamp))).slice(0, TRASH_PURGE_STEP);
      if (old.length && scopeAllowed(normalizeScopes(conn!.scope))) {
        try {
          const token = await accessToken(workspaceId, conn!);
          const done = await purge(token, workspaceId, old.map((r) => r.item_id), trashId, folder, new Map());
          purged = done.length;
          const gone = new Set(done);
          rows = rows.filter((r) => !gone.has(r.item_id));
        } catch (e) {
          // 비우기는 다음에 다시 한다. 목록은 그대로 보여 준다(연결 풀림은 그대로 알린다).
          if (!(e instanceof Fail) || e.code === "onedrive_auth_expired") throw e;
          log("onedrive_trash_purge_skipped:" + e.code);
        }
      }
      const { byId } = folderTree(await readFolders(workspaceId), folder.id, folder.whole);
      rows.sort((a, b) => iso(b.trashed_at || stamp).localeCompare(iso(a.trashed_at || stamp)) || (a.item_id < b.item_id ? 1 : -1));
      const truncated = rows.length > TRASH_LIST_MAX;
      const items = rows.slice(0, TRASH_LIST_MAX).map((r) => ({
        ...itemOut(r), trashed_at: iso(r.trashed_at || stamp),
        purge_at: new Date(Date.parse(iso(r.trashed_at || stamp)) + TRASH_DAYS * 86400000).toISOString(),
        from: r.orig_parent_id ? { id: r.orig_parent_id, name: byId.get(r.orig_parent_id)?.name ?? null } : null,
      }));
      return json({ items, purged, truncated });
    },

    // 되살리기: Web2 휴지통 안 사진을 원래 폴더로(원래 폴더가 없어졌거나 휴지통이면 맨 위 폴더로) 옮긴다. 같은 이름이 있으면 원드라이브가 이름을 바꿔 넣는다(덮어쓰지 않음).
    async "trash-restore"({ workspaceId, body }) {
      const { conn, folder, ids } = await writeRequest(workspaceId, body, false);
      const trashId = await readTrashId(workspaceId);
      if (!trashId) throw new Fail(404, "onedrive_trash_missing");
      const token = await accessToken(workspaceId, conn);
      const { ok, failed, retryAfter } = await checkMedia(token, ids, folder, (it) => it.parentReference?.id === trashId ? null : "not_in_trash");
      const { reach } = folderTree(await readFolders(workspaceId), folder.id, folder.whole);
      const origin = new Map<string, string>();
      for (let i = 0; i < ids.length; i += IN_CHUNK) {
        const { data, error } = await admin.from(PHOTOS).select("item_id,orig_parent_id").eq("workspace_id", workspaceId).in("item_id", ids.slice(i, i + IN_CHUNK));
        if (error) dbFail("onedrive_index_read_failed:restore", error);
        for (const r of (Array.isArray(data) ? data : []) as { item_id: string; orig_parent_id: string | null }[]) {
          if (r.orig_parent_id && reach.has(r.orig_parent_id)) origin.set(r.item_id, r.orig_parent_id);
        }
      }
      const groups = new Map<string, OneDriveItem[]>();
      for (const it of ok.values()) {
        const target = origin.get(it.id) || folder.id;
        (groups.get(target) || groups.set(target, []).get(target)!).push(it);
      }
      const restored: string[] = [];
      let wait = retryAfter;
      for (const [target, items] of groups) {
        const moved = await moveItems(token, items, target, failed);
        wait = Math.max(wait, moved.retryAfter);
        await indexMoved(workspaceId, moved.done, { parent_id: target, trashed_at: null, orig_parent_id: null });
        restored.push(...moved.done.keys());
      }
      return json({ restored, failed: Object.fromEntries(failed), ...(wait ? { retry_after: wait } : {}) });
    },

    // 바로 지우기·모두 비우기: Web2 휴지통 안 사진만 원드라이브 휴지통으로 보낸다(Graph DELETE, 원드라이브에서 30일 더 보관). confirm:true 필수.
    async "trash-purge"({ workspaceId, body }) {
      const { conn, folder, ids } = await writeRequest(workspaceId, body, true);
      const trashId = await readTrashId(workspaceId);
      if (!trashId) throw new Fail(404, "onedrive_trash_missing");
      const token = await accessToken(workspaceId, conn);
      const failed = new Map<string, string>();
      const purged = await purge(token, workspaceId, ids, trashId, folder, failed);
      return json({ purged, failed: Object.fromEntries(failed) });
    },

    // ── 사진 메뉴 ②: 폴더 보기 ─────────────────────────────────────────────────────────────
    // 새 폴더: 맨 위 폴더 또는 그 아래 폴더(휴지통 제외) 안에. 같은 이름이 있으면 409 onedrive_name_taken(덮어쓰지 않음).
    async "folder-create"({ workspaceId, body }) {
      const w = await folderWrite(workspaceId);
      const name = cleanFolderName(body.name);
      if (!validItemId(body.parent_id) || !name) throw new Fail(400, "onedrive_request_invalid");
      const parent = body.parent_id;
      inTree(w, parent);
      await folderInTop(w.token, parent, w.folder);
      const r = await call("onedrive_folder_create", `${GRAPH}/me/drive/items/${encodeURIComponent(parent)}/children`, {
        method: "POST",
        headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
      });
      if (r.status === 409) throw new Fail(409, "onedrive_name_taken");
      graphCheck("onedrive_folder_create", r, "onedrive_folder_missing");
      const item = (await bodyJson(r)) as OneDriveItem;
      if (!item.folder || !validItemId(item.id) || item.parentReference?.id !== parent) {
        log("onedrive_folder_create_invalid");
        throw new Fail(502, "onedrive_unavailable");
      }
      const made = typeof item.name === "string" && item.name ? item.name.slice(0, 400) : name;
      await upsertRows("onedrive_folder_save_failed:create", FOLDERS, [{
        workspace_id: workspaceId, item_id: item.id, parent_id: parent, name: made, enabled: true, updated_at: new Date(now()).toISOString(),
      }]);
      return json({ folder: { id: item.id, name: made, parent_id: parent } });
    },

    // 폴더 이름 바꾸기. 맨 위 폴더 자체는 거절(연결 기준이 바뀜). 같은 이름이 있으면 409.
    async "folder-rename"({ workspaceId, body }) {
      const w = await folderWrite(workspaceId);
      const name = cleanFolderName(body.name);
      if (!validItemId(body.folder_id) || !name || body.folder_id === w.folder.id) throw new Fail(400, "onedrive_request_invalid");
      const id = body.folder_id;
      inTree(w, id);
      await folderInTop(w.token, id, w.folder);
      const r = await patchItem("onedrive_folder_rename", w.token, id, { name });
      const made = typeof r.name === "string" && r.name ? r.name.slice(0, 400) : name;
      const { error } = await admin.from(FOLDERS).update({ name: made, updated_at: new Date(now()).toISOString() }).eq("workspace_id", workspaceId).eq("item_id", id);
      if (error) dbFail("onedrive_folder_save_failed:rename", error);
      return json({ folder: { id, name: made } });
    },

    // 폴더를 다른 폴더 아래로. 맨 위 폴더·자기 자신·자기 아래로는 거절. 같은 이름이 옮길 곳에 있으면 409.
    async "folder-move"({ workspaceId, body }) {
      const w = await folderWrite(workspaceId);
      if (!validItemId(body.folder_id) || !validItemId(body.parent_id) || body.folder_id === w.folder.id || body.folder_id === body.parent_id) {
        throw new Fail(400, "onedrive_request_invalid");
      }
      const id = body.folder_id, parent = body.parent_id;
      inTree(w, id);
      inTree(w, parent);
      if (below(w, id).has(parent)) throw new Fail(400, "onedrive_request_invalid");
      if (w.tree.byId.get(id)?.parent_id === parent) return json({ folder: { id, parent_id: parent }, moved: false });
      await folderInTop(w.token, id, w.folder);
      await folderInTop(w.token, parent, w.folder);
      await patchItem("onedrive_folder_move", w.token, id, { parentReference: { id: parent } });
      const { error } = await admin.from(FOLDERS).update({ parent_id: parent, updated_at: new Date(now()).toISOString() }).eq("workspace_id", workspaceId).eq("item_id", id);
      if (error) dbFail("onedrive_folder_save_failed:move", error);
      return json({ folder: { id, parent_id: parent }, moved: true });
    },

    // 빈 폴더 지우기(원드라이브 휴지통으로, 원드라이브에서 30일 보관). 색인에 하위 폴더·사진이 있거나 원드라이브에 다른 파일이라도 있으면
    // 409 onedrive_folder_not_empty(사진이 아닌 파일이 함께 지워지지 않게). 사진 든 폴더째 휴지통은 ③단계. confirm:true 필수.
    async "folder-delete"({ workspaceId, body }) {
      const w = await folderWrite(workspaceId);
      if (!validItemId(body.folder_id) || body.confirm !== true || body.folder_id === w.folder.id) throw new Fail(400, "onedrive_request_invalid");
      const id = body.folder_id;
      inTree(w, id);
      // PHOTO-폴더스위치 ②: contents:true = 사진·하위 폴더가 든 폴더도 지운다(화면이 확인 한 번 받은 뒤). 원드라이브가 폴더째 휴지통으로 옮긴다
      // (원드라이브 휴지통에서 되살림). 색인은 그 폴더 나무의 폴더 줄·사진 줄만 지운다. Web2 휴지통 폴더가 그 안에 있으면 지우지 않는다(409).
      if (body.contents === true) {
        const all = [...below(w, id)];
        const { data: bins, error: binErr } = await admin.from(FOLDERS).select("item_id,parent_id").eq("workspace_id", workspaceId).eq("role", "trash");
        if (binErr) dbFail("onedrive_index_read_failed:folder_delete", binErr);
        if ((bins || []).some((b: { item_id: string; parent_id: string | null }) => all.includes(b.item_id) || (b.parent_id !== null && all.includes(b.parent_id)))) {
          throw new Fail(409, "onedrive_folder_has_trash");
        }
        await folderInTop(w.token, id, w.folder);
        const gone = await call("onedrive_folder_delete", `${GRAPH}/me/drive/items/${encodeURIComponent(id)}`, {
          method: "DELETE", headers: { Authorization: `Bearer ${w.token}` },
        });
        if (gone.status !== 404) graphCheck("onedrive_folder_delete", gone, "onedrive_folder_missing");
        await deleteIn("onedrive_index_delete_failed:folder_photos", PHOTOS, workspaceId, "parent_id", all);
        await deleteIn("onedrive_index_delete_failed:folder", FOLDERS, workspaceId, "item_id", all);
        return json({ deleted: true, folders: all.length });
      }
      if ((w.tree.kids.get(id) || []).length) throw new Fail(409, "onedrive_folder_not_empty");
      const { data, error } = await admin.from(PHOTOS).select("item_id").eq("workspace_id", workspaceId).eq("parent_id", id).range(0, 0);
      if (error) dbFail("onedrive_index_read_failed:folder_delete", error);
      if (Array.isArray(data) && data.length) throw new Fail(409, "onedrive_folder_not_empty");
      await folderInTop(w.token, id, w.folder);
      const kids = await graph("onedrive_folder_children", w.token, `/me/drive/items/${encodeURIComponent(id)}/children?$select=id&$top=1`);
      graphCheck("onedrive_folder_children", kids, "onedrive_folder_missing");
      const d = await bodyJson(kids);
      if (!Array.isArray(d.value) || d.value.length) throw new Fail(409, "onedrive_folder_not_empty");
      const r = await call("onedrive_folder_delete", `${GRAPH}/me/drive/items/${encodeURIComponent(id)}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${w.token}` },
      });
      if (r.status !== 404) graphCheck("onedrive_folder_delete", r, "onedrive_folder_missing");
      await deleteIn("onedrive_index_delete_failed:folder", FOLDERS, workspaceId, "item_id", [id]);
      return json({ deleted: true });
    },

    // 여러 장(ids ≤ 50)을 한 폴더로 옮기기(원드라이브에서도 실제 이동, 같은 이름이면 원드라이브가 이름을 바꿔 넣음 = 덮어쓰지 않음).
    // 옮길 곳은 맨 위 폴더 또는 그 아래 폴더(휴지통 제외). 하나라도 고른 폴더 밖이면 하나도 옮기지 않는다(403). 휴지통 안 사진은 trash-restore로.
    // 답의 moved[].from(원래 폴더 id)으로 화면이 되돌리기(같은 동작으로 원래 폴더에)를 한다.
    async "photos-move"({ workspaceId, body }) {
      const { conn, folder, ids } = await writeRequest(workspaceId, body, false);
      if (!validItemId(body.parent_id)) throw new Fail(400, "onedrive_request_invalid");
      const target = body.parent_id;
      const tree = folderTree(await readFolders(workspaceId), folder.id, folder.whole);
      if (!tree.reach.has(target)) throw new Fail(404, "onedrive_folder_missing");
      const token = await accessToken(workspaceId, conn);
      await folderInTop(token, target, folder);
      const trashId = await readTrashId(workspaceId);
      const { ok, failed, retryAfter } = await checkMedia(token, ids, folder, (it) => trashId && it.parentReference?.id === trashId ? "in_trash" : null);
      if ([...failed.values()].includes("outside")) throw new Fail(403, "onedrive_outside_folder");
      const here = [...ok.values()].filter((it) => it.parentReference?.id === target);
      const moved = await moveItems(token, [...ok.values()].filter((it) => it.parentReference?.id !== target), target, failed);
      await indexMoved(workspaceId, moved.done, { parent_id: target });
      const wait = Math.max(retryAfter, moved.retryAfter);
      const out = [...[...moved.done].map(([id, m]) => ({ id, from: m.from, name: m.name })), ...here.map((it) => ({ id: it.id, from: target, name: null }))];
      return json({ moved: out, failed: Object.fromEntries(failed), ...(wait ? { retry_after: wait } : {}) });
    },

    // S47-16 PHOTO-폰지우기안전장치(요청함 10/31 22:52): 사진 정리 [폰에서만 지우기]·[나머지 지우기]의 원드라이브 사본 확인과 지운 기록.
    // 폰 사진은 서버로 오지 않는다. 화면이 짝지은 원드라이브 항목 id와 폰 사진의 크기·종류·가로세로·찍은 시각만 받아, 그 항목이 지금도 고른 폴더 안에 있고
    // (Web2 휴지통 아님) 같은 사진인지 Graph에 다시 묻는다. 기록 표(app_phone_trash_log)에는 폰 사진 번호·사본 id·시각만 둔다.
    // S56-46 PHOTO-같은사진오판: 크기만 같은 다른 사진을 '사본 있음'으로 보지 않는다 — 크기 + 종류(사진·동영상) + 가로세로(돌린 것 포함)
    // + 찍은 시각(원드라이브 사진 정보의 찍은 시각, SAME_TAKEN_MS 안)이 모두 같아야 ok. 어느 한쪽이라도 모르면 확인 못 함(unsure).
    // 답: ok(사본 확인됨)·missing(없음·폴더 밖·휴지통·크기·종류·가로세로·시각 다름)·unsure(요청 많음·Graph 실패·같은 사진인지 알 수 없음). 화면은 ok만 지운다.
    async "copy-check"({ workspaceId, body }) {
      const conn = await readConnection(workspaceId);
      const folder = folderOf(conn);
      const pairs = body.pairs;
      if (!Array.isArray(pairs) || !pairs.length || pairs.length > COPY_CHECK_MAX) throw new Fail(400, "onedrive_request_invalid");
      const want = new Map<string, CopyWant>();
      for (const x of pairs) {
        const w = copyWant(x);
        if (!w) throw new Fail(400, "onedrive_request_invalid");
        const had = want.get(w.id);
        if (had && JSON.stringify(had) !== JSON.stringify(w)) throw new Fail(400, "onedrive_request_invalid");
        want.set(w.id, w);
      }
      const token = await accessToken(workspaceId, conn!);
      const trashId = await readTrashId(workspaceId);
      const { ok, failed, retryAfter } = await checkMedia(token, [...want.keys()], folder,
        (it) => (trashId && it.parentReference?.id === trashId ? "in_trash" : copyMismatch(it, want.get(it.id as string)!)),
        "id,name,size,file,folder,parentReference,image,video,photo,fileSystemInfo");
      const unsure = [...failed].filter(([, why]) => why === "throttled" || why === "unavailable" || why === "unknown").map(([id]) => id);
      const missing = [...failed].filter(([, why]) => why !== "throttled" && why !== "unavailable" && why !== "unknown").map(([id]) => id);
      return json({ ok: [...ok.keys()], missing, unsure, ...(retryAfter ? { retry_after: retryAfter } : {}) });
    },

    // 폰 휴지통으로 옮긴 뒤(앱 다리 성공) 화면이 부른다: [{phone_id, copy_id, keep?, rel_path?, taken_at?}] ≤ 100.
    // S48-17: keep=true = '폰 공간만 비우기'(목록에 남김) — 원래 폰 폴더(rel_path)·찍은 시각(taken_at)을 함께 남긴다. 사진 이름·내용·크기는 받지 않는다.
    async "trash-log"({ workspaceId, body }) {
      const pairs = body.pairs;
      if (!Array.isArray(pairs) || !pairs.length || pairs.length > TRASH_LOG_MAX) throw new Fail(400, "onedrive_request_invalid");
      const stamp = new Date(now()).toISOString();
      const rows = pairs.map((x) => {
        const o = (x ?? {}) as Record<string, unknown>;
        const phone = o.phone_id, copy = o.copy_id;
        if (typeof phone !== "string" || !/^[0-9]{1,18}$/.test(phone) || !validItemId(copy)) throw new Fail(400, "onedrive_request_invalid");
        const row: Record<string, unknown> = { workspace_id: workspaceId, phone_id: phone, source: "onedrive", copy_id: copy, trashed_at: stamp };
        if (o.keep !== undefined) {
          if (typeof o.keep !== "boolean") throw new Fail(400, "onedrive_request_invalid");
          const path = o.rel_path ?? null, taken = o.taken_at ?? null;
          if (path !== null && !validRelPath(path)) throw new Fail(400, "onedrive_request_invalid");
          if (taken !== null && (typeof taken !== "string" || taken.length > 40 || !Number.isFinite(Date.parse(taken)))) throw new Fail(400, "onedrive_request_invalid");
          Object.assign(row, { keep: o.keep, rel_path: path, taken_at: taken === null ? null : iso(taken) });
        }
        return row;
      });
      const { error } = await admin.from(TRASH_LOG).insert(rows);
      if (error) dbFail("onedrive_trash_log_failed", error);
      return json({ saved: rows.length });
    },

    // S48-17: 폰에서 비운 사진 목록(keep, 사본이 사라졌다고 본 것은 뺌). 사본이 지금 색인에 있고 Web2 휴지통이 아닌 것만, 그 원드라이브 칸과 함께.
    // 답 items = [{log_id, phone_id, rel_path, taken_at(원래 찍은 시각), photo(library와 같은 모양)}]. 연결이 없으면 빈 목록.
    async "kept-list"({ workspaceId }) {
      const conn = await readConnection(workspaceId);
      if (!conn?.folder_id || !conn.folder_path) return json({ items: [] });
      const { data, error } = await admin.from(TRASH_LOG).select("id,phone_id,copy_id,rel_path,taken_at").eq("workspace_id", workspaceId)
        .eq("source", "onedrive").eq("keep", true).is("gone_at", null).order("taken_at", { ascending: false }).range(0, KEPT_MAX - 1);
      if (error) dbFail("onedrive_trash_log_failed:kept", error);
      const logs = ((data || []) as { id: string; phone_id: string; copy_id: string; rel_path: string | null; taken_at: string | null }[])
        .filter((r) => validItemId(r.copy_id));
      const ids = [...new Set(logs.map((r) => r.copy_id))], media = new Map<string, MediaRow>();
      for (let i = 0; i < ids.length; i += IN_CHUNK) {
        const { data: got, error: e } = await admin.from(PHOTOS).select(MEDIA_COLS).eq("workspace_id", workspaceId).is("trashed_at", null)
          .in("item_id", ids.slice(i, i + IN_CHUNK));
        if (e) dbFail("onedrive_index_read_failed:kept", e);
        for (const r of (got || []) as MediaRow[]) media.set(r.item_id, r);
      }
      const items = logs.filter((r) => media.has(r.copy_id)).map((r) => ({
        log_id: r.id, phone_id: r.phone_id, rel_path: r.rel_path ?? null, taken_at: r.taken_at ? iso(r.taken_at) : null, photo: itemOut(media.get(r.copy_id)!),
      }));
      return json({ items });
    },

    // S48-17: 비운 사진 기록 지우기 — [폰으로 되돌리기]로 폰에 다시 넣었거나, '완전히 지우기'로 원드라이브 사본까지 지울 때. {ids: [기록 id]} ≤ 100.
    async "kept-drop"({ workspaceId, body }) {
      const ids = body.ids;
      if (!Array.isArray(ids) || !ids.length || ids.length > KEPT_DROP_MAX || !ids.every((x) => typeof x === "string" && LOG_ID.test(x))) {
        throw new Fail(400, "onedrive_request_invalid");
      }
      const { error } = await admin.from(TRASH_LOG).delete().eq("workspace_id", workspaceId).eq("keep", true).in("id", [...new Set(ids as string[])]);
      if (error) dbFail("onedrive_trash_log_failed:drop", error);
      return json({ dropped: true });
    },

    // 다음 사진 확인 때: 30일 안에 폰에서 지운 기록 중 아직 사라짐을 못 본 것(최근 것부터 WATCH_MAX개)의 사본이 지금도 있는지 Graph에 묻고,
    // 없어졌으면(없음·Web2 휴지통) gone_at을 적는다. 요청 많음·실패는 다음 확인으로 미룬다. 60일 지난 기록은 지운다.
    // 답 gone = 사라졌는데 아직 확인(trash-seen)하지 않은 30일 안 기록 수.
    async "trash-watch"({ workspaceId }) {
      const nowIso = new Date(now()).toISOString(), since = new Date(now() - WATCH_DAYS * 86400000).toISOString();
      // 60일 지난 기록은 지운다. 단 S48-17 '폰 공간만 비우기'(keep)로 비운 사진은 사본이 사라졌다고 보기 전까지 남긴다(목록에 남김).
      const { data: old, error: oldReadError } = await admin.from(TRASH_LOG).select("id,keep,gone_at").eq("workspace_id", workspaceId)
        .lt("trashed_at", new Date(now() - LOG_KEEP_DAYS * 86400000).toISOString()).range(0, 9999);
      if (oldReadError) dbFail("onedrive_trash_log_failed:clean", oldReadError);
      const drop = ((old || []) as { id: string; keep?: boolean | null; gone_at: string | null }[]).filter((r) => !(r.keep === true && r.gone_at == null)).map((r) => r.id);
      for (let i = 0; i < drop.length; i += IN_CHUNK) {
        const { error: oldError } = await admin.from(TRASH_LOG).delete().eq("workspace_id", workspaceId).in("id", drop.slice(i, i + IN_CHUNK));
        if (oldError) dbFail("onedrive_trash_log_failed:clean", oldError);
      }
      const { data: open, error } = await admin.from(TRASH_LOG).select("id,copy_id").eq("workspace_id", workspaceId).eq("source", "onedrive")
        .is("gone_at", null).gte("trashed_at", since).order("trashed_at", { ascending: false }).range(0, WATCH_MAX - 1);
      if (error) dbFail("onedrive_trash_log_failed:read", error);
      // S48-17: 목록에 남긴(keep) 비운 사진은 30일이 지나도 다시 본다(사라졌으면 목록에서 빼고 경고).
      const { data: kept, error: keptError } = await admin.from(TRASH_LOG).select("id,copy_id").eq("workspace_id", workspaceId).eq("source", "onedrive")
        .eq("keep", true).is("gone_at", null).lt("trashed_at", since).order("trashed_at", { ascending: false }).range(0, WATCH_MAX - 1);
      if (keptError) dbFail("onedrive_trash_log_failed:read", keptError);
      let checked = 0, unsure = 0;
      const rows = ([...(open || []), ...(kept || [])] as { id: string; copy_id: string }[]).filter((r) => validItemId(r.copy_id));
      const conn = rows.length ? await readConnection(workspaceId) : null;
      if (rows.length && conn?.folder_id && conn.folder_path) {
        const folder = folderOf(conn);
        const token = await accessToken(workspaceId, conn);
        const trashId = await readTrashId(workspaceId);
        const { failed } = await checkMedia(token, [...new Set(rows.map((r) => r.copy_id))], folder, (it) => (trashId && it.parentReference?.id === trashId ? "in_trash" : null));
        const goneIds = new Set([...failed].filter(([, why]) => why === "missing" || why === "in_trash").map(([id]) => id));
        unsure = [...failed.values()].filter((why) => why === "throttled" || why === "unavailable").length;
        checked = rows.length;
        const mark = rows.filter((r) => goneIds.has(r.copy_id)).map((r) => r.id);
        for (let i = 0; i < mark.length; i += IN_CHUNK) {
          const { error: e } = await admin.from(TRASH_LOG).update({ gone_at: nowIso }).eq("workspace_id", workspaceId).in("id", mark.slice(i, i + IN_CHUNK));
          if (e) dbFail("onedrive_trash_log_failed:mark", e);
        }
      }
      const { data: gone, error: goneError } = await admin.from(TRASH_LOG).select("id").eq("workspace_id", workspaceId)
        .is("seen_at", null).gte("gone_at", since).range(0, 9999);
      if (goneError) dbFail("onedrive_trash_log_failed:gone", goneError);
      return json({ gone: (gone || []).length, checked, ...(unsure ? { unsure } : {}) });
    },

    // 경고 한 줄 [알았어요]: 사라진 기록에 확인 시각을 적는다(다시 띄우지 않음).
    async "trash-seen"({ workspaceId }) {
      const { error } = await admin.from(TRASH_LOG).update({ seen_at: new Date(now()).toISOString() }).eq("workspace_id", workspaceId)
        .is("seen_at", null).not("gone_at", "is", null);
      if (error) dbFail("onedrive_trash_log_failed:seen", error);
      return json({ seen: true });
    },

    async disconnect({ workspaceId }) {
      cached.delete(workspaceId);
      await clearIndexRows(workspaceId);
      const { error } = await admin.from(CONN).delete().eq("workspace_id", workspaceId);
      if (error) dbFail("onedrive_disconnect_failed", error);
      return json({ connected: false });
    },
  };

  // 폴더 쓰기 공통(사진 메뉴 ②): 연결·맨 위 폴더·쓰기 권한 범위·접근 토큰·색인 폴더 나무.
  async function folderWrite(workspaceId: string) {
    const conn = await readConnection(workspaceId);
    const folder = folderOf(conn);
    if (!scopeAllowed(normalizeScopes(conn!.scope))) throw new Fail(424, "onedrive_reconnect_needed");
    const tree = folderTree(await readFolders(workspaceId), folder.id, folder.whole);
    const token = await accessToken(workspaceId, conn!);
    return { conn: conn!, folder, tree, token };
  }
  // 색인 폴더 나무(맨 위 폴더에서 이어지는 폴더, 휴지통과 그 아래 제외)에 있어야 한다. 없으면 404.
  const inTree = (w: { tree: ReturnType<typeof folderTree> }, id: string) => {
    if (!w.tree.reach.has(id)) throw new Fail(404, "onedrive_folder_missing");
  };
  // 그 폴더 아래 모든 폴더 id(자기 포함).
  function below(w: { tree: ReturnType<typeof folderTree> }, id: string) {
    const out = new Set<string>([id]), stack = [id];
    while (stack.length) for (const k of w.tree.kids.get(stack.pop()!) || []) if (!out.has(k.item_id)) { out.add(k.item_id); stack.push(k.item_id); }
    return out;
  }
  // 원드라이브에서도 맨 위 폴더(자기) 또는 그 아래 폴더인지(경로) 확인한다. 아니면 403(폴더 밖)·404(폴더 아님·없음).
  async function folderInTop(token: string, id: string, folder: { id: string; path: string }) {
    const item = await getItem(token, id, "id,name,folder,parentReference");
    if (item.id !== id || !item.folder) throw new Fail(404, "onedrive_folder_missing");
    if (id !== folder.id && !insideFolder(item.parentReference?.path, folder.path)) throw new Fail(403, "onedrive_outside_folder");
    return item;
  }
  // 항목 하나 고치기(이름·부모). 같은 이름이 있으면 덮어쓰지 않고 409 onedrive_name_taken.
  async function patchItem(stage: string, token: string, id: string, patch: Record<string, unknown>) {
    const r = await call(stage, `${GRAPH}/me/drive/items/${encodeURIComponent(id)}?@microsoft.graph.conflictBehavior=fail`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (r.status === 409) throw new Fail(409, "onedrive_name_taken");
    graphCheck(stage, r, "onedrive_folder_missing");
    return (await bodyJson(r)) as OneDriveItem;
  }

  // 사진·동영상이 맞고 고른 폴더 안에 있는지 확인한다(읽기·지우기가 함께 쓴다). 아니면 404(사진·동영상 아님·없음) 또는 403(폴더 밖).
  async function photoInFolder(token: string, id: string, folder: { path: string }) {
    const item = await getItem(token, id, "id,file,folder,parentReference");
    if (item.id !== id || item.folder || !isMediaMime(item.file?.mimeType)) throw new Fail(404, "onedrive_item_missing");
    if (!insideFolder(item.parentReference?.path, folder.path)) throw new Fail(403, "onedrive_outside_folder");
  }

  // 쓰기 요청 공통: 연결·맨 위 폴더·ids(1~50, 같은 id는 하나로)·(지우기류는 confirm:true)·쓰기 권한 범위.
  async function writeRequest(workspaceId: string, body: Record<string, unknown>, needConfirm: boolean) {
    const conn = await readConnection(workspaceId);
    const folder = folderOf(conn);
    const ids = body.ids;
    if ((needConfirm && body.confirm !== true) || !Array.isArray(ids) || !ids.length || ids.length > MOVE_MAX || !ids.every(validItemId)) {
      throw new Fail(400, "onedrive_request_invalid");
    }
    if (!scopeAllowed(normalizeScopes(conn!.scope))) throw new Fail(424, "onedrive_reconnect_needed");
    return { conn: conn!, folder, ids: [...new Set(ids as string[])] };
  }

  type Part = { status?: number; headers?: Record<string, string>; body?: Record<string, unknown> };
  // Graph $batch 한 번(하위 요청 20개까지). 묶음 전체가 429·503이면 throttled(초)로, 그 밖의 실패는 빈 답으로 돌려준다(각 항목이 unavailable).
  async function graphBatch(stage: string, token: string, requests: Record<string, unknown>[]) {
    const r = await call(stage, `${GRAPH}/$batch`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ requests }),
    });
    const parts = new Map<string, Part>();
    if (r.status === 429 || r.status === 503) {
      log(stage + "_throttled:" + r.status);
      return { parts, throttled: retryAfterSeconds(r.headers.get("retry-after"), now()) };
    }
    if (r.status === 401 || r.status === 403) throw new Fail(424, "onedrive_auth_expired");
    if (!r.ok) {
      log(stage + "_rejected:" + r.status);
      return { parts, throttled: 0 };
    }
    const d = await bodyJson(r);
    for (const x of Array.isArray(d.responses) ? d.responses : []) if (x && typeof x.id === "string") parts.set(x.id, x);
    return { parts, throttled: 0 };
  }
  const partWait = (p: Part | undefined) => {
    if (!p || (p.status !== 429 && p.status !== 503)) return 0;
    const h: Record<string, string> = p.headers || {};
    return retryAfterSeconds(String(h["Retry-After"] ?? h["retry-after"] ?? "") || null, now());
  };

  // 여러 장이 사진·동영상이고 고른 폴더 안인지 Graph에 묻는다(+ 추가 조건 extra). 통과한 항목과 실패 이름(missing·outside·throttled·unavailable·…)을 돌려준다.
  async function checkMedia(token: string, ids: string[], folder: { path: string }, extra: (it: OneDriveItem) => string | null, select = "id,name,file,folder,parentReference") {
    const ok = new Map<string, OneDriveItem>(), failed = new Map<string, string>();
    let retryAfter = 0;
    for (let i = 0; i < ids.length; i += GRAPH_BATCH_MAX) {
      const chunk = ids.slice(i, i + GRAPH_BATCH_MAX);
      const { parts, throttled } = await graphBatch("onedrive_check", token, chunk.map((id, k) => ({
        id: `m${k}`, method: "GET", url: `/me/drive/items/${encodeURIComponent(id)}?$select=${select}`,
      })));
      retryAfter = Math.max(retryAfter, throttled);
      chunk.forEach((id, k) => {
        const p = parts.get(`m${k}`), wait = partWait(p);
        if (throttled || wait) {
          retryAfter = Math.max(retryAfter, wait);
          return void failed.set(id, "throttled");
        }
        if (!p || p.status === 404) return void failed.set(id, p ? "missing" : "unavailable");
        if (p.status !== 200) return void failed.set(id, "unavailable");
        const item = (p.body || {}) as OneDriveItem;
        const bad = photoCheck(id, item, folder) || extra(item);
        if (bad) return void failed.set(id, bad);
        ok.set(id, item);
      });
    }
    return { ok, failed, retryAfter };
  }

  // 여러 장을 한 폴더로 옮긴다(Graph PATCH parentReference, 같은 이름이면 원드라이브가 이름을 바꿔 넣음 = 덮어쓰지 않음).
  // 성공은 done(id → 새 이름·원래 부모 id), 실패는 failed에 적는다.
  async function moveItems(token: string, items: OneDriveItem[], targetId: string, failed: Map<string, string>) {
    const done = new Map<string, { name: string | null; from: string | null }>();
    let retryAfter = 0;
    for (let i = 0; i < items.length; i += GRAPH_BATCH_MAX) {
      const chunk = items.slice(i, i + GRAPH_BATCH_MAX);
      const { parts, throttled } = await graphBatch("onedrive_move", token, chunk.map((it, k) => ({
        id: `v${k}`, method: "PATCH", url: `/me/drive/items/${encodeURIComponent(it.id)}?@microsoft.graph.conflictBehavior=rename`,
        headers: { "Content-Type": "application/json" }, body: { parentReference: { id: targetId } },
      })));
      retryAfter = Math.max(retryAfter, throttled);
      chunk.forEach((it, k) => {
        const p = parts.get(`v${k}`), wait = partWait(p);
        if (throttled || wait) {
          retryAfter = Math.max(retryAfter, wait);
          return void failed.set(it.id, "throttled");
        }
        if (!p) return void failed.set(it.id, "unavailable");
        if (p.status === 404) return void failed.set(it.id, "missing");
        if (p.status === 401 || p.status === 403) return void failed.set(it.id, "forbidden");
        if (p.status !== 200 && p.status !== 201) return void failed.set(it.id, "move_failed");
        const name = typeof p.body?.name === "string" && p.body.name ? (p.body.name as string).slice(0, 400) : null;
        done.set(it.id, { name, from: validItemId(it.parentReference?.id) ? it.parentReference!.id! : null });
      });
    }
    return { done, retryAfter };
  }

  // 옮긴 사진의 색인 행을 바로 고친다(부모·휴지통 칸, 이름이 바뀌었으면 이름). 실패해도 다음 변경 받기(delta)가 맞추므로 기록만 한다.
  async function indexMoved(workspaceId: string, done: Map<string, { name: string | null; from: string | null }>, fields: Record<string, unknown>, keepFrom = false) {
    if (keepFrom) {
      // Graph 답에 원래 부모 id가 없으면 색인의 지금 부모로 채운다(되살리기 자리).
      const missing = [...done].filter(([, m]) => !m.from).map(([id]) => id);
      for (let i = 0; i < missing.length; i += IN_CHUNK) {
        const { data } = await admin.from(PHOTOS).select("item_id,parent_id").eq("workspace_id", workspaceId).in("item_id", missing.slice(i, i + IN_CHUNK));
        for (const r of (Array.isArray(data) ? data : []) as { item_id: string; parent_id: string }[]) {
          const m = done.get(r.item_id);
          if (m && validItemId(r.parent_id)) m.from = r.parent_id;
        }
      }
    }
    const groups = new Map<string, string[]>();
    for (const [id, m] of done) {
      const key = keepFrom ? (m.from ?? "") : "";
      (groups.get(key) || groups.set(key, []).get(key)!).push(id);
    }
    for (const [from, ids] of groups) {
      for (let i = 0; i < ids.length; i += IN_CHUNK) {
        const { error } = await admin.from(PHOTOS).update({ ...fields, ...(keepFrom ? { orig_parent_id: from || null } : {}) })
          .eq("workspace_id", workspaceId).in("item_id", ids.slice(i, i + IN_CHUNK));
        if (error) log("onedrive_index_move_failed" + (/^[0-9A-Z]{5}$/.test(String(error.code)) ? ":" + error.code : ""));
      }
    }
    for (const [id, m] of done) {
      if (!m.name) continue;
      const { error } = await admin.from(PHOTOS).update({ name: m.name }).eq("workspace_id", workspaceId).eq("item_id", id).neq("name", m.name);
      if (error) log("onedrive_index_move_failed:name" + (/^[0-9A-Z]{5}$/.test(String(error.code)) ? ":" + error.code : ""));
    }
  }

  // Web2 휴지통 안 사진을 원드라이브 휴지통으로 보낸다(Graph DELETE는 영구 삭제가 아니다). 휴지통 밖 사진은 거절(not_in_trash).
  async function purge(token: string, workspaceId: string, ids: string[], trashId: string, folder: { path: string }, failed: Map<string, string>) {
    const { ok, failed: bad } = await checkMedia(token, ids, folder, (it) => it.parentReference?.id === trashId ? null : "not_in_trash");
    for (const [id, why] of bad) {
      // 원드라이브에서 이미 사라졌으면 색인만 지운다.
      if (why === "missing") ok.set(id, { id });
      else failed.set(id, why);
    }
    const done: string[] = [], list = [...ok.keys()];
    for (let i = 0; i < list.length; i += GRAPH_BATCH_MAX) {
      const chunk = list.slice(i, i + GRAPH_BATCH_MAX);
      const real = chunk.filter((id) => bad.get(id) !== "missing");
      const { parts, throttled } = real.length
        ? await graphBatch("onedrive_purge", token, real.map((id, k) => ({ id: `d${k}`, method: "DELETE", url: `/me/drive/items/${encodeURIComponent(id)}` })))
        : { parts: new Map<string, Part>(), throttled: 0 };
      chunk.forEach((id) => {
        const k = real.indexOf(id);
        if (k < 0) return void done.push(id);
        const p = parts.get(`d${k}`);
        if (throttled || partWait(p)) return void failed.set(id, "throttled");
        if (p && (p.status === 204 || p.status === 200 || p.status === 404)) return void done.push(id);
        failed.set(id, p && (p.status === 401 || p.status === 403) ? "forbidden" : "delete_failed");
      });
    }
    if (done.length) await deleteIn("onedrive_index_delete_failed:purge", PHOTOS, workspaceId, "item_id", done);
    return done;
  }

  // S69-42: 휴지통 폴더 이름이 옛 이름(".노조+ 휴지통"·".Web2 휴지통")이면 지금 이름(".WORK ON+ 휴지통")으로 바꾼다 — 누구나(nojo_words여도).
  // 덤이다: 실패하거나 같은 자리에 지금 이름 폴더가 이미 있으면(conflictBehavior=fail → 409) 합치지 않고 옛 이름 그대로 쓴다(다음에 쓸 때 다시).
  // 이름(name)만 바꾼다. 폴더 id·안 사진·색인의 휴지통 표시(role)는 그대로.
  async function renameTrash(token: string, workspaceId: string, item: { id: string; name?: string }) {
    if (typeof item.name !== "string" || !TRASH_OLD_NAMES.includes(item.name.normalize("NFC"))) return;
    const r = await call("onedrive_trash_rename", `${GRAPH}/me/drive/items/${encodeURIComponent(item.id)}?@microsoft.graph.conflictBehavior=fail`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: TRASH_NAME }),
    }).catch(() => null);
    if (r?.status === 409) { log("onedrive_trash_rename_taken"); return; }
    if (!r?.ok) return;
    const { error } = await admin.from(FOLDERS).update({ name: TRASH_NAME }).eq("workspace_id", workspaceId).eq("item_id", item.id);
    if (error) log("onedrive_trash_rename_save_failed");
  }

  // 휴지통 폴더(맨 위 폴더 바로 아래 .WORK ON+ 휴지통, 옛 이름 .노조+ 휴지통·.Web2 휴지통)를 찾거나 만든다. 색인에 있으면 원드라이브에 아직 있는지 확인하고,
  // 없으면(지워짐·밖으로 옮겨짐) 표시를 떼고 새로 만든다. 같은 이름이 이미 있으면(다른 기기에서 먼저 만듦) 그 폴더를 쓴다. 폴더는 꺼짐(일기·사진에 안 보임).
  async function ensureTrash(token: string, workspaceId: string, folder: { id: string }) {
    const known = await readTrashId(workspaceId);
    if (known) {
      try {
        const it = await getItem(token, known, "id,name,folder,parentReference");
        if (it.folder && it.id === known && it.parentReference?.id === folder.id) {
          await renameTrash(token, workspaceId, it);
          return known;
        }
      } catch (e) {
        if (!(e instanceof Fail) || e.code !== "onedrive_item_missing") throw e;
      }
      const { error } = await admin.from(FOLDERS).update({ role: null }).eq("workspace_id", workspaceId).eq("item_id", known);
      if (error) dbFail("onedrive_trash_save_failed:reset", error);
    }
    // 색인에 없어도 이미 있는 휴지통(.WORK ON+ → 옛 .노조+ → 옛 .Web2 차례)이 있으면 그것을 쓴다(휴지통을 하나 더 만들지 않는다).
    // 요청 #5424: 앞으로 쓸 이름의 폴더가 이미 있어도 그것을 쓴다(TRASH_KNOWN_NAMES — 지금 이름이 맨 앞).
    for (const existingName of TRASH_KNOWN_NAMES) {
      const old = await graph("onedrive_trash_find", token,
        `/me/drive/items/${encodeURIComponent(folder.id)}:/${encodeURIComponent(existingName)}:?$select=id,name,folder,parentReference`);
      if (old.status === 404) continue;
      graphCheck("onedrive_trash_find", old, "onedrive_trash_missing");
      const item = (await bodyJson(old)) as OneDriveItem;
      if (item.folder && validItemId(item.id) && item.parentReference?.id === folder.id) {
        const { error } = await admin.from(FOLDERS).upsert([{
          workspace_id: workspaceId, item_id: item.id, parent_id: folder.id, name: item.name ?? existingName, enabled: false, role: "trash", updated_at: new Date(now()).toISOString(),
        }], { onConflict: "workspace_id,item_id" });
        if (error) dbFail("onedrive_trash_save_failed", error);
        await renameTrash(token, workspaceId, item);
        return item.id;
      }
    }
    const trashName = TRASH_NAME;
    const r = await call("onedrive_trash_create", `${GRAPH}/me/drive/items/${encodeURIComponent(folder.id)}/children`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: trashName, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
    });
    let item: OneDriveItem;
    if (r.status === 409) {
      const found = await graph("onedrive_trash_find", token,
        `/me/drive/items/${encodeURIComponent(folder.id)}:/${encodeURIComponent(trashName)}:?$select=id,name,folder,parentReference`);
      graphCheck("onedrive_trash_find", found, "onedrive_trash_missing");
      item = (await bodyJson(found)) as OneDriveItem;
    } else {
      graphCheck("onedrive_trash_create", r, "onedrive_folder_missing");
      item = (await bodyJson(r)) as OneDriveItem;
    }
    if (!item.folder || !validItemId(item.id) || item.parentReference?.id !== folder.id) {
      log("onedrive_trash_invalid");
      throw new Fail(502, "onedrive_unavailable");
    }
    const { error } = await admin.from(FOLDERS).upsert([{
      workspace_id: workspaceId, item_id: item.id, parent_id: folder.id, name: trashName, enabled: false, role: "trash", updated_at: new Date(now()).toISOString(),
    }], { onConflict: "workspace_id,item_id" });
    if (error) dbFail("onedrive_trash_save_failed", error);
    return item.id;
  }

  // 지우기(사용자 결정 1) = 고른 폴더 안 'Web2 휴지통' 폴더로 옮기기(되살리기는 trash-restore, 30일 뒤 원드라이브 휴지통).
  // 한 장(id, 예전 화면과 같은 답) 또는 여러 장(ids ≤ 50). 고른 폴더 안 사진·동영상만, confirm:true가 있을 때만. 이미 휴지통 안이면 옮긴 것으로 친다.
  async function photoDelete(workspaceId: string, body: Record<string, unknown>): Promise<Response> {
    const single = body.ids === undefined;
    if (single && !validItemId(body.id)) throw new Fail(400, "onedrive_request_invalid");
    const { conn, folder, ids } = await writeRequest(workspaceId, single ? { ...body, ids: [body.id] } : body, true);
    const token = await accessToken(workspaceId, conn);
    const trashId = await ensureTrash(token, workspaceId, folder);
    const { ok, failed, retryAfter } = await checkMedia(token, ids, folder, () => null);
    const already = [...ok.values()].filter((it) => it.parentReference?.id === trashId);
    const moved = await moveItems(token, [...ok.values()].filter((it) => it.parentReference?.id !== trashId), trashId, failed);
    const stamp = new Date(now()).toISOString();
    await indexMoved(workspaceId, moved.done, { parent_id: trashId, trashed_at: stamp }, true);
    const wait = Math.max(retryAfter, moved.retryAfter);
    const done = [...moved.done.keys(), ...already.map((it) => it.id)];
    if (single) {
      const why = failed.get(ids[0]);
      if (why === "missing" || why === "not_in_trash") throw new Fail(404, "onedrive_item_missing");
      if (why === "outside") throw new Fail(403, "onedrive_outside_folder");
      if (why === "throttled") throw new Fail(429, "onedrive_throttled", { retry_after: wait || 30 });
      if (why === "forbidden") throw new Fail(424, "onedrive_reconnect_needed");
      if (why) throw new Fail(502, "onedrive_delete_failed");
      return json({ deleted: true, trashed: true });
    }
    return json({ deleted: failed.size === 0, moved: done, failed: Object.fromEntries(failed), ...(wait ? { retry_after: wait } : {}) });
  }

  // 동영상 재생·원본 받기 주소(media-url): 고른 폴더 안 사진·동영상 한 장의 짧게 사는(약 1시간) 사전 인증 주소만 돌려준다.
  // 주소에는 접근 토큰·갱신 토큰이 들어가지 않는다. 화면은 메모리에만 두고 expires_in초 뒤 다시 받는다(저장하지 않음). 재생(play)은 동영상만.
  async function mediaUrl(workspaceId: string, body: Record<string, unknown>): Promise<Response> {
    const conn = await readConnection(workspaceId);
    const folder = folderOf(conn);
    const purpose = body.purpose === undefined ? "download" : body.purpose;
    if (!validItemId(body.id) || (purpose !== "play" && purpose !== "download")) throw new Fail(400, "onedrive_request_invalid");
    const token = await accessToken(workspaceId, conn!);
    const item = await getItem(token, body.id, "id,name,size,file,folder,parentReference,@microsoft.graph.downloadUrl");
    const bad = photoCheck(body.id, item, folder);
    if (bad === "outside") throw new Fail(403, "onedrive_outside_folder");
    if (bad) throw new Fail(404, "onedrive_item_missing");
    const mime = String(item.file?.mimeType || "").toLowerCase();
    if (purpose === "play" && !VIDEO_MIME.test(mime)) throw new Fail(400, "onedrive_request_invalid");
    const url = await directOf("onedrive_media_url", token, body.id, item);
    if (!url) throw new Fail(502, "onedrive_media_unavailable");
    return json({
      url: url.toString(), expires_in: MEDIA_URL_TTL_S, kind: VIDEO_MIME.test(mime) ? "video" : "photo", mime,
      size: typeof item.size === "number" ? item.size : null, name: typeof item.name === "string" ? item.name : null,
    });
  }

  // 사진·동영상이면서 고른 폴더 안인지(photoInFolder와 같은 판단, Graph 응답 본문만 보고). 맞으면 null, 아니면 실패 이름.
  const photoCheck = (id: string, item: OneDriveItem, folder: { path: string }): string | null => {
    if (!item || item.id !== id || item.folder || !isMediaMime(item.file?.mimeType)) return "missing";
    if (!insideFolder(item.parentReference?.path, folder.path)) return "outside";
    return null;
  };

  // 여러 장의 썸네일 주소(photo-urls). 사진마다 ① 사진 정보(폴더 안인지 확인) ② 썸네일 목록을 Graph $batch 한 번에 묻는다.
  // 돌려주는 주소는 Microsoft가 그 썸네일 하나에만 준 짧게 사는 사전 인증 주소다(기존 photo의 302 위치와 같은 종류). 접근 토큰·갱신 토큰은 주소에 들어가지 않고 응답에도 싣지 않는다.
  // 폴더 밖·사진 아님·없음·요청 많음은 사진별 failed로 알려 준다(주소를 주지 않음). 요청 많음이면 retry_after(초)를 함께 준다.
  // 걸린 시간(밀리초)만 Server-Timing 머리글로 알린다(db = 연결 읽기, token = 접근 토큰, graph = 원드라이브 답) — 어디서 늦는지 브라우저에서 보기 위해. 사진 id·주소·이름은 싣지 않는다.
  async function photoUrls(workspaceId: string, body: Record<string, unknown>): Promise<Response> {
    const began = now();
    const conn = await readConnection(workspaceId);
    const read = now();
    const folder = folderOf(conn);
    const size = body.size === undefined ? "small" : body.size;
    const ids = body.ids;
    if (typeof size !== "string" || !Object.hasOwn(SIZES, size)) throw new Fail(400, "onedrive_request_invalid");
    if (!Array.isArray(ids) || !ids.length || ids.length > PHOTO_URLS_MAX || !ids.every(validItemId)) throw new Fail(400, "onedrive_request_invalid");
    const unique = [...new Set(ids as string[])];
    const sizeKey = SIZES[size as keyof typeof SIZES];
    const token = await accessToken(workspaceId, conn!);
    const ready = now();
    const urls = new Map<string, string>(), failed = new Map<string, string>();
    let retryAfter = 0;
    const throttled = (id: string, header: string | null) => {
      failed.set(id, "throttled");
      retryAfter = Math.max(retryAfter, retryAfterSeconds(header, now()));
    };
    const chunks: string[][] = [];
    for (let i = 0; i < unique.length; i += GRAPH_BATCH_PHOTOS) chunks.push(unique.slice(i, i + GRAPH_BATCH_PHOTOS));
    await Promise.all(chunks.map(async (chunk) => {
      const requests = chunk.flatMap((id, k) => [
        { id: `m${k}`, method: "GET", url: `/me/drive/items/${encodeURIComponent(id)}?$select=id,file,folder,parentReference` },
        { id: `t${k}`, method: "GET", url: `/me/drive/items/${encodeURIComponent(id)}/thumbnails?select=${sizeKey}` },
      ]);
      const r = await call("onedrive_batch", `${GRAPH}/$batch`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ requests }),
      });
      if (r.status === 429 || r.status === 503) {
        log("onedrive_batch_throttled:" + r.status);
        for (const id of chunk) throttled(id, r.headers.get("retry-after"));
        return;
      }
      if (r.status === 401 || r.status === 403) throw new Fail(424, "onedrive_auth_expired");
      if (!r.ok) {
        log("onedrive_batch_rejected:" + r.status);
        for (const id of chunk) failed.set(id, "unavailable");
        return;
      }
      const d = await bodyJson(r);
      const byId = new Map<string, { status?: number; headers?: Record<string, string>; body?: Record<string, unknown> }>();
      for (const x of Array.isArray(d.responses) ? d.responses : []) if (x && typeof x.id === "string") byId.set(x.id, x);
      chunk.forEach((id, k) => {
        const meta = byId.get(`m${k}`), thumbs = byId.get(`t${k}`);
        for (const part of [meta, thumbs]) {
          if (part && (part.status === 429 || part.status === 503)) {
            const h: Record<string, string> = part.headers || {};
            return throttled(id, String(h["Retry-After"] ?? h["retry-after"] ?? "") || null);
          }
        }
        if (!meta || meta.status === 404) return void failed.set(id, "missing");
        if (meta.status !== 200) return void failed.set(id, "unavailable");
        const bad = photoCheck(id, (meta.body || {}) as OneDriveItem, folder);
        if (bad) return void failed.set(id, bad);
        const set = thumbs?.status === 200 && Array.isArray(thumbs.body?.value) ? (thumbs.body!.value as Record<string, unknown>[])[0] : null;
        const raw = (set?.[sizeKey] as { url?: unknown } | undefined)?.url;
        const safe = typeof raw === "string" ? safeDownloadUrl(raw) : null;
        if (!safe) return void failed.set(id, "unavailable");
        urls.set(id, safe.toString());
      });
    }));
    const reply = json({ urls: Object.fromEntries(urls), failed: Object.fromEntries(failed), ...(retryAfter ? { retry_after: retryAfter } : {}) });
    reply.headers.set("Server-Timing", `db;dur=${read - began}, token;dur=${ready - read}, graph;dur=${now() - ready}`);
    return reply;
  }

  // 사진 한 장(작게/크게). 지정 폴더 안의 사진만 돌려주고, 바이트는 서버가 받아 그대로 전달한다(원드라이브 주소·토큰은 화면에 가지 않음).
  async function photo(workspaceId: string, body: Record<string, unknown>): Promise<Response> {
    const conn = await readConnection(workspaceId);
    const folder = folderOf(conn);
    const size = body.size === undefined ? "small" : body.size;
    if (!validItemId(body.id) || typeof size !== "string" || !Object.hasOwn(SIZES, size)) throw new Fail(400, "onedrive_request_invalid");
    const token = await accessToken(workspaceId, conn!);
    await photoInFolder(token, body.id, folder);
    // 썸네일 내용 주소는 임시 주소로 넘어간다(302). 따라가지 않고 주소만 읽은 뒤, 토큰 없이 한 번만 받는다.
    const first = await call("onedrive_thumb", `${GRAPH}/me/drive/items/${encodeURIComponent(body.id)}/thumbnails/0/${SIZES[size as keyof typeof SIZES]}/content`, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "manual",
    });
    if (first.status >= 300 && first.status < 400) {
      const target = safeDownloadUrl(first.headers.get("location"));
      if (!target) throw new Fail(502, "onedrive_photo_unavailable");
      return await thumbnail(await call("onedrive_thumb_file", target.toString()));
    }
    return await thumbnail(first);
  }

  async function thumbnail(first: Response): Promise<Response> {
    if (!first.ok) throw new Fail(502, "onedrive_photo_unavailable");
    const type = (first.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const bytes = new Uint8Array(await first.arrayBuffer());
    if (!/^image\/(jpeg|png|webp|gif)$/.test(type) || !bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Fail(502, "onedrive_photo_unavailable");
    return new Response(bytes, { headers: { ...cors, "Content-Type": type, "Cache-Control": "private, max-age=3600" } });
  }

  // ── 사진 정보 고치기 ②(photos-meta-read·photos-meta-write) ─────────────────────────────
  // 고칠 수 있는 사진: 고른 폴더 안(휴지통 제외), JPEG, 30MB 이하. 아니면 사진별 실패 이름(missing·outside·trashed·not_jpeg·too_big·…).
  const META_MAX = 10, META_BYTES = 30 * 1024 * 1024, META_HEAD = 256 * 1024;
  const META_SELECT = "id,name,size,eTag,file,folder,parentReference,@microsoft.graph.downloadUrl";
  const isJpeg = (it: OneDriveItem) => /^image\/(jpeg|jpg|pjpeg)$/.test(String(it.file?.mimeType || "").toLowerCase());
  function metaIds(list: unknown) {
    if (!Array.isArray(list) || !list.length || list.length > META_MAX) throw new Fail(400, "onedrive_request_invalid");
    return list;
  }
  async function metaItem(token: string, id: string, folder: { path: string }, trashId: string | null) {
    const r = await graph("onedrive_meta_item", token, `/me/drive/items/${encodeURIComponent(id)}?$select=${META_SELECT}`);
    if (r.status === 404) return { why: "missing" } as const;
    if (r.status === 429 || r.status === 503) return { why: "throttled", wait: retryAfterSeconds(r.headers.get("retry-after"), now()) } as const;
    if (r.status === 401 || r.status === 403) throw new Fail(424, "onedrive_auth_expired");
    if (!r.ok) return { why: "unavailable" } as const;
    const item = (await bodyJson(r)) as OneDriveItem & { eTag?: string };
    const bad = photoCheck(id, item, folder);
    if (bad) return { why: bad } as const;
    if (trashId && item.parentReference?.id === trashId) return { why: "trashed" } as const;
    if (!isJpeg(item)) return { why: "not_jpeg" } as const;
    if (typeof item.size !== "number" || item.size <= 0 || item.size > META_BYTES) return { why: "too_big" } as const;
    if (typeof item.eTag !== "string" || !item.eTag || item.eTag.length > 300) return { why: "unavailable" } as const;
    let url: URL | null;
    try {
      url = await directOf("onedrive_meta_url", token, id, item);
    } catch (e) {
      // 이 사진만의 실패는 사진별 이름으로(위 정보 답과 같은 가르기). 연결 끊김·연결 풀림은 요청 전체 실패 그대로.
      if (e instanceof Fail && e.status === 404) return { why: "missing" } as const;
      if (e instanceof Fail && e.status === 429) return { why: "throttled", wait: Number(e.extra?.retry_after) || 30 } as const;
      if (e instanceof Fail && e.status === 502) return { why: "unavailable" } as const;
      throw e;
    }
    if (!url) return { why: "unavailable" } as const;
    return { item, url, etag: item.eTag } as const;
  }
  // 사전 인증 주소에서 받는다(토큰 없이). 앞부분만(head) 또는 전부. 크기 한도를 넘으면 중간에 멈춘다.
  async function download(url: URL, head: boolean, expect: number) {
    let r: Response;
    try {
      r = await request(url.toString(), { redirect: "error", headers: head ? { Range: `bytes=0-${META_HEAD - 1}` } : {}, signal: AbortSignal.timeout(60000) });
    } catch {
      log("onedrive_meta_download_failed");
      return null;
    }
    if (!r.ok || !r.body) {
      log("onedrive_meta_download_rejected:" + r.status);
      try { await r.body?.cancel(); } catch { /* ignore */ }
      return null;
    }
    const limit = head ? META_HEAD : META_BYTES, parts: Uint8Array[] = [];
    let got = 0;
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (got > limit) {
        if (head) {
          parts.push(value.subarray(0, value.length - (got - limit)));
          got = limit;
          try { await reader.cancel(); } catch { /* ignore */ }
          break;
        }
        try { await reader.cancel(); } catch { /* ignore */ }
        return null;
      }
      parts.push(value);
    }
    if (!head && got !== expect) return null;
    const out = new Uint8Array(got);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  const place = (m: { taken: string | null; lat: number | null; lon: number | null }) => ({ taken: m.taken, lat: m.lat, lon: m.lon });

  // 읽기: 고른 사진(≤10)의 EXIF 찍은 시각·위치·카메라(앞 256KB만 받음). 고칠 수 있는지(can)도 함께.
  async function photosMetaRead(workspaceId: string, body: Record<string, unknown>): Promise<Response> {
    const conn = await readConnection(workspaceId);
    const folder = folderOf(conn);
    const ids = metaIds(body.ids);
    if (!ids.every(validItemId)) throw new Fail(400, "onedrive_request_invalid");
    const token = await accessToken(workspaceId, conn!);
    const trashId = await readTrashId(workspaceId);
    const items: Record<string, unknown>[] = [];
    let retryAfter = 0;
    for (const id of [...new Set(ids as string[])]) {
      const got = await metaItem(token, id, folder, trashId);
      if ("why" in got) {
        if (got.why === "throttled") retryAfter = Math.max(retryAfter, got.wait || 30);
        items.push({ id, can: false, why: got.why });
        continue;
      }
      const bytes = await download(got.url, true, 0);
      const meta = bytes ? readJpegMeta(bytes, true) : null;
      if (!meta || !meta.ok) {
        items.push({ id, can: false, why: meta ? meta.reason : "unavailable" });
        continue;
      }
      items.push({ id, can: true, ...meta.meta });
    }
    return json({ items, ...(retryAfter ? { retry_after: retryAfter } : {}) });
  }

  // 고치기: items = [{id, taken?(ISO), loc?({lat,lon}|null)}] ≤10, confirm:true. 사진마다 받기 → EXIF만 다시 쓰기 → 같은 파일 새 판으로 올리기(If-Match).
  // 성공한 사진은 앞·뒤 값(되돌리기 기록용 — 화면이 사용자 로그인으로 app_photo_info_edits에 적는다)을 돌려주고, 색인을 그 사진만 바로 다시 읽는다.
  async function photosMetaWrite(workspaceId: string, body: Record<string, unknown>): Promise<Response> {
    if (body.confirm !== true) throw new Fail(400, "onedrive_request_invalid");
    const list = metaIds(body.items);
    const seen = new Set<string>();
    const wants = list.map((x) => {
      const it = x as Record<string, unknown> | null;
      if (!it || typeof it !== "object" || Array.isArray(it) || !validItemId(it.id) || seen.has(it.id)) throw new Fail(400, "onedrive_request_invalid");
      seen.add(it.id);
      const taken = it.taken, loc = it.loc;
      if (taken !== undefined && (typeof taken !== "string" || !Number.isFinite(Date.parse(taken)))) throw new Fail(400, "onedrive_request_invalid");
      if (loc !== undefined && loc !== null && !validLoc(loc)) throw new Fail(400, "onedrive_request_invalid");
      if (taken === undefined && loc === undefined) throw new Fail(400, "onedrive_request_invalid");
      return { id: it.id, change: { ...(taken !== undefined ? { taken: taken as string } : {}), ...(loc !== undefined ? { loc: loc as { lat: number; lon: number } | null } : {}) } };
    });
    const conn = await readConnection(workspaceId);
    const folder = folderOf(conn);
    if (!scopeAllowed(normalizeScopes(conn!.scope))) throw new Fail(424, "onedrive_reconnect_needed");
    const token = await accessToken(workspaceId, conn!);
    const trashId = await readTrashId(workspaceId);
    const done: Record<string, unknown>[] = [], failed: Record<string, string> = {}, fresh: OneDriveItem[] = [];
    let retryAfter = 0;
    for (const want of wants) {
      const got = await metaItem(token, want.id, folder, trashId);
      if ("why" in got) {
        if (got.why === "throttled") retryAfter = Math.max(retryAfter, got.wait || 30);
        failed[want.id] = String(got.why);
        continue;
      }
      const bytes = await download(got.url, false, got.item.size!);
      if (!bytes) {
        failed[want.id] = "unavailable";
        continue;
      }
      const edited = writeJpegMeta(bytes, want.change);
      if (!edited.ok) {
        log("onedrive_meta_write_skipped:" + edited.reason);
        failed[want.id] = edited.reason;
        continue;
      }
      let up: Response;
      try {
        up = await request(`${GRAPH}/me/drive/items/${encodeURIComponent(want.id)}/content`, {
          method: "PUT", redirect: "error", signal: AbortSignal.timeout(60000),
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg", "If-Match": got.etag },
          body: edited.bytes,
        });
      } catch {
        log("onedrive_meta_upload_failed");
        failed[want.id] = "unavailable";
        continue;
      }
      if (up.status === 412 || up.status === 409) {
        failed[want.id] = "changed";
        try { await up.body?.cancel(); } catch { /* ignore */ }
        continue;
      }
      if (up.status === 429 || up.status === 503) {
        retryAfter = Math.max(retryAfter, retryAfterSeconds(up.headers.get("retry-after"), now()) || 30);
        failed[want.id] = "throttled";
        try { await up.body?.cancel(); } catch { /* ignore */ }
        continue;
      }
      if (up.status === 401 || up.status === 403) {
        try { await up.body?.cancel(); } catch { /* ignore */ }
        throw new Fail(424, "onedrive_auth_expired");
      }
      if (!up.ok) {
        log("onedrive_meta_upload_rejected:" + up.status);
        try { await up.body?.cancel(); } catch { /* ignore */ }
        failed[want.id] = "unavailable";
        continue;
      }
      try { await up.body?.cancel(); } catch { /* ignore */ }
      done.push({ id: want.id, before: place(edited.before), after: place(edited.after) });
      // 색인은 그 사진만 바로 다시 읽는다(원드라이브가 다시 뽑은 찍은 시각·위치 그대로 — 색인 규칙은 같다).
      try {
        const r = await graph("onedrive_meta_reindex", token, `/me/drive/items/${encodeURIComponent(want.id)}?$select=${DELTA_SELECT}`);
        if (r.ok) fresh.push((await bodyJson(r)) as OneDriveItem);
        else try { await r.body?.cancel(); } catch { /* ignore */ }
      } catch {
        log("onedrive_meta_reindex_failed");
      }
    }
    if (fresh.length) {
      try {
        await applyDelta(workspaceId, folder.id, fresh, new Date(now()).toISOString(), trashId, folder.whole);
      } catch {
        log("onedrive_meta_reindex_save_failed");
      }
    }
    return json({ done, failed, ...(retryAfter ? { retry_after: retryAfter } : {}) });
  }

  // actions 표 밖에서 바로 가르는 동작(아래 if 줄). 문(slim-gate)이 이 이름들도 표에서 찾는다 — 시험이 if 줄과 이 묶음을 맞춰 본다.
  const DIRECT_ACTIONS = new Set(["photo", "photo-urls", "photo-delete", "media-url", "photos-meta-read", "photos-meta-write"]);
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
      if (!m) throw new Fail(401, "session_required");
      const { data, error } = await admin.auth.getUser(m[1]);
      if (error && ![400, 401, 403, 404].includes(Number(error.status))) throw new Fail(503, "auth_unavailable");
      if (error || !data.user) throw new Fail(401, "session_required");
      if (isDelegatedToken(m[1])) throw new Fail(401, "session_required");
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      const { data: member, error: memberError } = await admin.from("app_workspace_members")
        .select("workspace_id,role").eq("user_id", data.user.id).maybeSingle();
      if (memberError) {
        log("onedrive_member_read_failed");
        throw new Fail(503, "authorize_unavailable");
      }
      if (member?.role !== "owner") throw new Fail(403, "forbidden");
      if ((req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/json") throw new Fail(415, "json_required");
      const text = await req.text();
      if (text.length > MAX_BODY) throw new Fail(413, "body_too_large");
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(text);
      } catch {
        throw new Fail(400, "json_invalid");
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Fail(400, "json_invalid");
      const action = body.action;
      // 이용자 기능 줄이기(이슈 #5071): 원드라이브·사진 기록에 쓰는 동작(지우기·옮기기·폴더·휴지통 되살리기/비우기·찍은 정보 쓰기)은 전체 기능 작업공간만.
      // 연결·읽기(일기의 그날 사진, 보드에 사진 넣기)는 그대로 — 판정을 읽지도 않는다. 동작 표는 _shared/slim-gate.mjs 한 곳.
      // 모르는 동작은 아래에서 전처럼 400. 아는 동작은 원드라이브·색인에 닿기 전에 거절하고, 판정을 못 읽으면 닫힌 쪽(403).
      if (typeof action === "string" && (DIRECT_ACTIONS.has(action) || Object.hasOwn(actions, action))) {
        const gate = createSlimGate("onedrive-photos", () => fullApp(member.workspace_id));
        if (!(await gate.ok(action))) throw new Fail(403, "feature_off");
      }
      if (action === "photo") return await photo(member.workspace_id, body);
      if (action === "photo-urls") return await photoUrls(member.workspace_id, body);
      if (action === "photo-delete") return await photoDelete(member.workspace_id, body);
      if (action === "media-url") return await mediaUrl(member.workspace_id, body);
      if (action === "photos-meta-read") return await photosMetaRead(member.workspace_id, body);
      if (action === "photos-meta-write") return await photosMetaWrite(member.workspace_id, body);
      if (typeof action !== "string" || !Object.hasOwn(actions, action)) throw new Fail(400, "action_invalid");
      return await actions[action]({ userId: data.user.id, workspaceId: member.workspace_id, body });
    } catch (e) {
      if (e instanceof Fail) return json({ ...(e.extra || {}), error: e.code }, e.status);
      log("onedrive_unexpected");
      return json({ error: "onedrive_unavailable" }, 500);
    }
  };
}
