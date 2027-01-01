// record-backup: '내 기록 백업' 서버 입구(PRIVACY-백업안내, 시안 #2677 사용자 확정 11/15·11/16).
//
// 하는 일: 로그인한 사람의 기록을 그 사람 구글 드라이브 '노조+ 백업/날짜'(새 사용자는 'WORK ON+ 백업/날짜', S68-02) 폴더에 종류별 읽기용 문서 1개 + 표마다 csv 1개로 저장한다.
// 노조+ 서버에는 사본을 두지 않는다(만든 파일은 응답·로그·DB 어디에도 싣지 않음). 운영자는 기록 내용을 보지 않는다(AGENTS.md 3절).
//
// 누가(verify_jwt=true + 함수 코드에서 다시 확인, note-import와 같은 방식):
// - Authorization: Bearer <사용자 로그인>을 Auth 서버(/auth/v1/user)로 확인한다.
// - 그 사람이 owner인 작업공간이 정확히 하나일 때만 받는다(_shared/workspace-drive-token.ts callerOwnerWorkspace). 작업공간은 서버가 정한다.
// - 드라이브는 그 작업공간의 연결만 쓴다(workspaceDriveToken). 다른 작업공간 연결·id=1 열쇠는 읽지 않는다.
// 무엇을 읽나: 기록 표는 사용자 토큰 + anon 키로만 읽는다(기존 owner RLS 그대로, 서비스 역할로 기록을 읽지 않음). 표·조건은 model.mjs 목록뿐.
// 입구: GET  ?action=status → {connected, last_at, last_count, kinds:[{key,label,note,count}]} (개수만)
//       GET  ?action=tables → {date, kinds:[{key,label,tables:[{name,label,path,drop?}]}]} (이슈 #5561 [파일로 받기]: 화면이 본인 로그인으로 직접 읽을 표 목록. 기록 내용·개수 없음, 드라이브를 보지 않음)
//       POST ?action=run   몸통 {kinds:[...]} → {date, count, folder_url, root_url, root_name}(status에는 folder_name: 맨 위 폴더 실제 이름)
// 종류 목록(요청 #3648 B2): 텔레그램·통화처럼 운영자 기능 종류는 서버 허용 표(로그인 토큰으로 부른 app_my_features)에 그 기능이 있을 때만
// status에 싣고 run에서 받는다(없으면 BAD_KINDS). 기능을 못 읽으면 기능 종류는 빼고 나머지는 그대로. 각 종류의 default(false면 기본 꺼짐)를 화면에 알린다.
// 같은 날 다시 하면 그날 폴더를 휴지통으로 보내고 새로 만든다. 오늘 기준 4주가 지난 날짜 폴더는 드라이브 휴지통으로(영구 삭제 안 함, 요청 #3648 B3).
// 휴지통으로 보내는 것은 앱이 만든 것만: 날짜 폴더는 표식(kptu_backup=day)·내 소유로 찾고, 그 안에 사람이 넣은 파일이 있으면 폴더는 두고 앱이 만든 파일(kptu_backup=file)만 보낸다.
// 로그·응답: 코드와 숫자만. 기록 내용·제목·파일 ID를 로그에 싣지 않는다.
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { appNameFor, knownFolderNames, newFolderName } from "../_shared/brand-folders.mjs";
// S69-22: 백업 맨 위 폴더는 내 드라이브 맨 위 또는 맨 위 앱 폴더 바로 아래 어디에 있어도 같은 폴더.
// DRVFIX(12/15): 맨 위 폴더는 저장한 id(app_drive_settings.backup_folder_id)로 찾는다. 없으면 표식(어느 창구든)·같은 이름 하나를 채택해 저장,
// 못 찾거나 둘이면 새로 만들지 않고 실패(화면이 알림 줄). 처음 쓰는 사람만 새로 만든다. 백업 실행은 작업공간마다 한 번에 하나(DB 잠금).
import { AppFolderError, anyMarkClause, createParentFor, isDriveId, markBody, mergedProps, renameIfOld, resolveAppFolder, topParents } from "../_shared/app-folders.mjs";
import { DOC_BYTES, KEEP_WEEKS, ROWS_PER_TABLE, autoResting, availableCategories, cleanRow, foldersToTrash, kstDate, tablePlan, trashPlan, parseKinds, readableHtml, tableQuery, toCsv } from "./model.mjs";

// 파일을 하나씩 올리면 42개에 93초가 걸렸다(2026-12-16). 표가 늘어 서버 시간 한도(150초)를 넘지 않게 몇 개씩 함께 한다. 결과 차례는 받은 차례.
const LANES = 4;
export async function pool<T, R>(items: T[], run: (item: T) => Promise<R>, lanes = LANES): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0, failed = false;
  await Promise.all(Array.from({ length: Math.min(lanes, items.length) }, async () => {
    while (!failed && next < items.length) {
      const i = next++;
      try { out[i] = await run(items[i]); } catch (e) { failed = true; throw e; }
    }
  }));
  return out;
}

export type Env = (name: string) => string | undefined;
export type BackupDeps = {
  env: Env;
  ownerWorkspace: (userId: string) => Promise<string | null>;
  driveToken: (workspaceId: string) => Promise<string>; // 연결 없음: Error code 'drive_not_connected' / 만료 'drive_auth_expired'
  // S69-22: 맨 위 앱 폴더 id(app_drive_settings.root_folder_id, 서버 키). 없거나 못 읽으면 null(→ 내 드라이브 맨 위만).
  appRootId?: (workspaceId: string) => Promise<string | null>;
  // DRVFIX: 앱 폴더 id 저장·잠금(_shared/app-folder-store.mjs restFolderStore, 서버 키). 없으면 드라이브 폴더 일은 SERVER_CONFIG_MISSING.
  folderStore?: FolderStore;
  fetch?: typeof fetch;
  now?: () => number;
  log?: (code: string) => void;
};
type Row = Record<string, unknown>;
export type FolderStore = {
  get: (ws: string, column: string) => Promise<string | null>;
  save: (ws: string, column: string, id: string) => Promise<void>;
  lock: (ws: string, key: string, seconds: number) => Promise<string | null>;
  unlock: (ws: string, key: string, ticket: string) => Promise<boolean>;
};
// 폴더 고르기 실패 → 화면이 아는 코드(app/record-backup.js ERRORS). 새로 만들지 않고 멈춘 것들은 409.
const FOLDER_FAIL: Record<string, [number, string]> = {
  APP_FOLDER_GONE: [409, "BACKUP_FOLDER_GONE"],
  APP_FOLDER_AMBIGUOUS: [409, "BACKUP_FOLDER_AMBIGUOUS"],
  APP_FOLDER_BUSY: [409, "BACKUP_BUSY"],
  APP_FOLDER_LOOKUP_FAILED: [502, "DRIVE_LIST_FAILED"],
  APP_FOLDER_SAVE_FAILED: [502, "BACKUP_FOLDER_SAVE_FAILED"],
  APP_FOLDER_CREATE_FAILED: [502, "DRIVE_FOLDER_CREATE_FAILED"],
};
const FOLDER_PROBLEMS = new Set(["BACKUP_FOLDER_GONE", "BACKUP_FOLDER_AMBIGUOUS"]);
const TRIED_AT = "kptu_backup_tried_at"; // 맨 위 백업 폴더 표식: 마지막으로 백업을 시작한 때(성공하면 kptu_backup_last_at이 이것과 같거나 뒤)
const RUN_LOCK = "record_backup", RUN_LOCK_SECONDS = 300;
type Table = { name: string; label: string; by: string; alias?: string; parent?: string; fk?: string; filter?: Record<string, string> };
type Category = { key: string; label: string; note?: string; defaultOn?: boolean; feature?: string; tables: Table[] };

const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const DOC_MIME = "application/vnd.google-apps.document";
const PAGE = 500;
const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
export class Fail extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export function createRecordBackupHandler(deps: BackupDeps) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? (() => Date.now());
  const log = deps.log ?? ((code: string) => console.error(JSON.stringify({ fn: "record-backup", code })));
  const SB = deps.env("SUPABASE_URL") || "", ANON = deps.env("SUPABASE_ANON_KEY") || "";

  async function call(url: string, init: RequestInit, code: string, timeout = 30000): Promise<Response> {
    try { return await doFetch(url, { ...init, signal: AbortSignal.timeout(timeout) }); }
    catch { throw new Fail(502, code); }
  }
  async function okJson(res: Response, code: string): Promise<any> {
    if (!res.ok) throw new Fail(res.status === 401 || res.status === 403 ? 403 : 502, code);
    try { return await res.json(); } catch { throw new Fail(502, code); }
  }

  // ---- 누가 -------------------------------------------------------------------------------------------------
  async function who(req: Request): Promise<{ userId: string; workspaceId: string; auth: string }> {
    const auth = req.headers.get("Authorization") || "";
    if (!/^Bearer\s+\S+$/i.test(auth)) throw new Fail(401, "UNAUTHORIZED");
    if (!SB || !ANON) throw new Fail(500, "SERVER_CONFIG_MISSING");
    const res = await call(`${SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } }, "AUTH_UNAVAILABLE");
    if (res.status >= 500) throw new Fail(502, "AUTH_UNAVAILABLE");
    if (!res.ok) throw new Fail(401, "UNAUTHORIZED");
    const user = await res.json().catch(() => null);
    const userId = typeof user?.id === "string" && UUID.test(user.id) ? user.id : null;
    if (!userId) throw new Fail(401, "UNAUTHORIZED");
    // MCP-Claude읽기 M-2: Auth가 받은 같은 열쇠가 OAuth 위임 열쇠(client_id)면 거절한다.
    if (isDelegatedToken(auth)) throw new Fail(401, "UNAUTHORIZED");
    const workspaceId = await deps.ownerWorkspace(userId).catch(() => null);
    if (!workspaceId || !UUID.test(workspaceId)) throw new Fail(403, "FORBIDDEN");
    return { userId, workspaceId, auth };
  }

  // ---- 기록 읽기(사용자 토큰, owner RLS) --------------------------------------------------------------------------
  const userHeaders = (auth: string, extra: Record<string, string> = {}) => ({ apikey: ANON, Authorization: auth, Accept: "application/json", ...extra });
  async function readTable(table: Table, who_: { userId: string; workspaceId: string; auth: string }): Promise<Row[] | null> {
    const rows: Row[] = [];
    for (let offset = 0; offset <= ROWS_PER_TABLE; offset += PAGE) {
      const res = await call(`${SB}/rest/v1/${tableQuery(table, who_, { limit: PAGE, offset })}`, { headers: userHeaders(who_.auth) }, "RECORD_READ_FAILED");
      if (res.status === 404) return null; // 아직 없는 표(적용 전 단계)는 건너뜀
      const page = await okJson(res, "RECORD_READ_FAILED");
      if (!Array.isArray(page)) throw new Fail(502, "RECORD_READ_FAILED");
      rows.push(...page.map((r: Row) => cleanRow(table, r) as Row));
      if (rows.length > ROWS_PER_TABLE) break;
      if (page.length < PAGE) return rows;
    }
    throw new Fail(413, "RECORD_READ_LIMIT"); // 잘린 백업은 만들지 않는다
  }
  async function countTable(table: Table, who_: { userId: string; workspaceId: string; auth: string }): Promise<number> {
    const res = await call(`${SB}/rest/v1/${tableQuery(table, who_, { limit: 1, count: true })}`, { method: "HEAD", headers: userHeaders(who_.auth, { Prefer: "count=exact" }) }, "RECORD_COUNT_FAILED");
    if (res.status === 404) return 0;
    if (!res.ok && res.status !== 206) throw new Fail(502, "RECORD_COUNT_FAILED");
    const total = Number((res.headers.get("Content-Range") || "").split("/")[1]);
    return Number.isFinite(total) && total >= 0 ? total : 0;
  }

  // ---- 드라이브(그 작업공간 연결) ------------------------------------------------------------------------------
  async function token(workspaceId: string): Promise<string | null> {
    try { return await deps.driveToken(workspaceId); }
    catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === "drive_not_connected") return null;
      if (code === "drive_auth_expired") throw new Fail(409, "DRIVE_AUTH_EXPIRED");
      throw new Fail(502, "DRIVE_TOKEN_FAILED");
    }
  }
  const auth = (t: string, extra: Record<string, string> = {}) => ({ Authorization: `Bearer ${t}`, ...extra });
  async function list(t: string, query: string): Promise<Row[]> {
    const files: Row[] = []; let pageToken = "";
    do {
      const p = new URLSearchParams({ q: query, spaces: "drive", pageSize: "100", fields: "files(id,name,parents,appProperties,properties),nextPageToken,incompleteSearch" });
      if (pageToken) p.set("pageToken", pageToken);
      const data = await okJson(await call(`${DRIVE}?${p}`, { headers: auth(t) }, "DRIVE_LIST_FAILED"), "DRIVE_LIST_FAILED");
      if (data.incompleteSearch || !Array.isArray(data.files)) throw new Fail(502, "DRIVE_LIST_FAILED");
      // DRVFIX: 표식은 이 창구 것(appProperties)과 공개 속성(properties)을 합쳐 본다(model.mjs는 appProperties 하나만 읽음).
      files.push(...data.files.map((f: Row) => ({ ...f, appProperties: mergedProps(f) }))); pageToken = data.nextPageToken || "";
    } while (pageToken);
    return files;
  }
  const mine = (kind: string, parent: string) =>
    `trashed = false and 'me' in owners and mimeType = '${FOLDER_MIME}' and ${anyMarkClause({ key: "kptu_backup", value: kind })} and '${q(parent)}' in parents`;
  async function appRootOf(workspaceId: string): Promise<string | null> {
    if (!deps.appRootId) return null;
    try { const id = await deps.appRootId(workspaceId); return isDriveId(id) ? id : null; } catch { return null; }
  }
  // S68-02: 맨 위 폴더는 이름이 아니라 표식(kptu_backup=root)으로 찾으므로 이미 있는 폴더('노조+ 백업' 등)는 이름 그대로 계속 쓴다.
  // 없을 때만 만든다: 운영자 기능 nojo_words(사용자 화면, 로그인 토큰으로 부른 app_my_features 답)·확인 실패는 '노조+ 백업', 그 밖은 'WORK ON+ 백업'.
  // S68-21: 같은 답으로 새로 만드는 읽기용 문서 첫 줄의 앱 이름도 정한다(run에서 한 번 확인).
  // 내 작업공간의 운영자 기능 목록(서버 허용 표, 로그인 토큰 — 서비스 역할 아님). 못 읽으면 null.
  async function myFeatures(auth: string): Promise<string[] | null> {
    try {
      const res = await call(`${SB}/rest/v1/rpc/app_my_features`, { method: "POST", headers: userHeaders(auth, { "Content-Type": "application/json" }), body: "{}" }, "FEATURE_READ_FAILED");
      if (!res.ok) return null;
      const list = await res.json().catch(() => null);
      return Array.isArray(list) ? list.filter((f: unknown) => typeof f === "string") : null;
    } catch { return null; }
  }
  const driveWith = (t: string) => (url: string, init: RequestInit = {}) =>
    doFetch(url, { ...init, headers: auth(t, (init.headers || {}) as Record<string, string>), signal: AbortSignal.timeout(30000) });
  function store(): FolderStore {
    if (!deps.folderStore) throw new Fail(500, "SERVER_CONFIG_MISSING");
    return deps.folderStore;
  }
  // create=false(상태 보기): 찾기만(잠금·저장·만들기 없음). create=true(백업): 저장 id → 채택·저장 → 처음 쓰는 사람만 만들기.
  async function rootFolder(t: string, workspaceId: string, create: boolean, full: boolean | null = null): Promise<Row | null> {
    const folderStore = store();
    const appRoot = await appRootOf(workspaceId);
    try {
      const r = await resolveAppFolder({
        drive: driveWith(t), store: folderStore, workspaceId, kind: "record_backup",
        marks: [{ key: "kptu_backup", value: "root" }], names: [...knownFolderNames("record_backup")], parents: topParents(appRoot),
        readOnly: !create,
        create: create ? async () => ({ name: newFolderName("record_backup", full), parent: createParentFor(appRoot), props: { kptu_backup: "root" } }) : null,
      });
      return r ? { ...r.folder, appProperties: mergedProps(r.folder) } as Row : null;
    } catch (e) {
      if (e instanceof AppFolderError) { const [status, code] = FOLDER_FAIL[e.code] || [502, "DRIVE_LIST_FAILED"]; throw new Fail(status, code); }
      throw e;
    }
  }
  async function makeFolder(t: string, name: string, parent: string, props: Record<string, string>): Promise<Row> {
    const body = JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parent], ...markBody(props) });
    const f = await okJson(await call(`${DRIVE}?fields=id,name,appProperties`, { method: "POST", headers: auth(t, { "Content-Type": "application/json" }), body }, "DRIVE_FOLDER_CREATE_FAILED"), "DRIVE_FOLDER_CREATE_FAILED");
    if (!f?.id) throw new Fail(502, "DRIVE_FOLDER_CREATE_FAILED");
    return f;
  }
  async function trash(t: string, id: string): Promise<boolean> {
    const res = await call(`${DRIVE}/${encodeURIComponent(id)}?fields=id`, { method: "PATCH", headers: auth(t, { "Content-Type": "application/json" }), body: JSON.stringify({ trashed: true }) }, "DRIVE_TRASH_FAILED").catch(() => null);
    return !!res?.ok;
  }
  // 앱이 만든 날짜 폴더 하나를 휴지통으로: 안이 모두 앱 백업 파일이면 폴더째, 사람이 넣은 것이 있으면 앱 파일만(trashPlan). 하나라도 못 보내면 false.
  async function trashDay(t: string, id: string): Promise<boolean> {
    let children: Row[];
    try { children = await list(t, `trashed = false and '${q(id)}' in parents`); } catch { return false; }
    const plan = trashPlan(children);
    if (plan.folder) return await trash(t, id);
    let ok = true;
    for (const fid of plan.files) if (!await trash(t, String(fid))) ok = false;
    return ok;
  }
  // 모두에게·도메인 공유가 걸린 폴더에는 쓰지 않는다(drive-summary assertPrivate와 같은 규칙).
  async function assertPrivate(t: string, id: string) {
    let pageToken = "";
    do {
      const p = new URLSearchParams({ fields: "permissions(type),nextPageToken", pageSize: "100" });
      if (pageToken) p.set("pageToken", pageToken);
      const data = await okJson(await call(`${DRIVE}/${encodeURIComponent(id)}/permissions?${p}`, { headers: auth(t) }, "DRIVE_PERMISSION_CHECK_FAILED"), "DRIVE_PERMISSION_CHECK_FAILED");
      if (!Array.isArray(data.permissions)) throw new Fail(502, "DRIVE_PERMISSION_CHECK_FAILED");
      if (data.permissions.some((x: Row) => x.type === "anyone" || x.type === "domain")) throw new Fail(409, "DRIVE_PUBLIC_SHARING_FOUND");
      pageToken = data.nextPageToken || "";
    } while (pageToken);
  }
  async function upload(t: string, parent: string, name: string, mime: string, contentType: string, text: string) {
    const boundary = `backup_${crypto.randomUUID()}`;
    const meta = { name, mimeType: mime, parents: [parent], ...markBody({ kptu_backup: "file" }) };
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${contentType}; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--\r\n`;
    const f = await okJson(await call(`${UPLOAD}?uploadType=multipart&fields=id`, { method: "POST", headers: auth(t, { "Content-Type": `multipart/related; boundary=${boundary}` }), body }, "DRIVE_UPLOAD_FAILED", 60000), "DRIVE_UPLOAD_FAILED");
    if (!f?.id) throw new Fail(502, "DRIVE_UPLOAD_FAILED");
  }
  async function setStatus(t: string, id: string, props: Record<string, string>) {
    await okJson(await call(`${DRIVE}/${encodeURIComponent(id)}?fields=id`, { method: "PATCH", headers: auth(t, { "Content-Type": "application/json" }), body: JSON.stringify(markBody(props)) }, "DRIVE_STATUS_WRITE_FAILED"), "DRIVE_STATUS_WRITE_FAILED");
  }
  const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;

  // ---- 입구 ------------------------------------------------------------------------------------------------
  async function status(req: Request) {
    const w = await who(req);
    const t = await token(w.workspaceId);
    const kinds = [];
    for (const c of availableCategories(await myFeatures(w.auth)) as Category[]) {
      let count = 0;
      for (const table of c.tables) count += await countTable(table, w);
      kinds.push({ key: c.key, label: c.label, note: c.note || null, count, default: c.defaultOn !== false });
    }
    let last_at = null, tried_at = null, last_count = null, folder_url = null, folder_name = null, folder_error: string | null = null;
    if (t) {
      // DRVFIX: 폴더를 못 찾았거나(저장한 폴더가 없어짐) 같은 이름이 둘이면 상태는 그대로 주고 folder_error로 알린다(화면이 알림 줄, 자동 백업 안 함).
      let root: Row | null = null;
      try { root = await rootFolder(t, w.workspaceId, false); }
      catch (e) { if (e instanceof Fail && FOLDER_PROBLEMS.has(e.code)) folder_error = e.code; else throw e; }
      const props = (root?.appProperties || {}) as Record<string, string>;
      if (root) folder_url = folderUrl(String(root.id));
      if (root && typeof root.name === "string") folder_name = root.name;
      if (typeof props.kptu_backup_last_at === "string" && !Number.isNaN(Date.parse(props.kptu_backup_last_at))) last_at = props.kptu_backup_last_at;
      if (typeof props[TRIED_AT] === "string" && !Number.isNaN(Date.parse(props[TRIED_AT]))) tried_at = props[TRIED_AT];
      if (/^\d{1,9}$/.test(props.kptu_backup_last_count || "")) last_count = Number(props.kptu_backup_last_count);
    }
    return json({ ok: true, connected: !!t, last_at, tried_at, last_count, folder_url, folder_name, folder_error, keep_weeks: KEEP_WEEKS, kinds });
  }

  // 이슈 #5561: 구글 드라이브 없이 받는 길. 기록은 화면이 같은 로그인으로 읽는다(owner RLS 그대로) — 여기서는 이 작업공간이 받을 수 있는 종류와 읽는 조건만 준다.
  async function tables(req: Request) {
    const w = await who(req);
    const kinds = (availableCategories(await myFeatures(w.auth)) as Category[])
      .map((c) => ({ key: c.key, label: c.label, tables: c.tables.map((t) => tablePlan(t, w)) }));
    return json({ ok: true, date: kstDate(now()), kinds });
  }

  async function run(req: Request) {
    const w = await who(req);
    const raw = await req.text().catch(() => "");
    if (raw.length > 2000) throw new Fail(413, "BODY_TOO_LARGE");
    let body: unknown = null;
    try { body = JSON.parse(raw || "null"); } catch { body = null; }
    // 받을 수 있는 종류는 서버 허용 표로 정한다(화면이 보낸 목록을 믿지 않음). 이 답은 맨 위 폴더 이름·문서 첫 줄에도 쓴다(S68-21).
    const features = await myFeatures(w.auth);
    const allowed = availableCategories(features) as Category[];
    const kinds = parseKinds(body, allowed.map(c => c.key));
    if (!kinds) throw new Fail(400, "BAD_KINDS");
    const t = await token(w.workspaceId);
    if (!t) throw new Fail(409, "DRIVE_NOT_CONNECTED");
    // DRVFIX: 작업공간마다 백업은 한 번에 하나. 이미 도는 중이면 바로 끝낸다(BACKUP_BUSY). 잠금은 5분이 지나면 저절로 풀린다.
    const folderStore = store();
    let ticket: string | null;
    try { ticket = await folderStore.lock(w.workspaceId, RUN_LOCK, RUN_LOCK_SECONDS); } catch { throw new Fail(502, "BACKUP_LOCK_FAILED"); }
    if (!ticket) throw new Fail(409, "BACKUP_BUSY");
    try { return await runLocked(w, t, allowed, kinds, features, new URL(req.url).searchParams.get("auto") === "1"); }
    finally { await folderStore.unlock(w.workspaceId, RUN_LOCK, ticket).catch(() => false); }
  }

  async function runLocked(w: { userId: string; workspaceId: string; auth: string }, t: string, allowed: Category[], kinds: string[], features: string[] | null, auto: boolean) {
    const at = now(), date = kstDate(at);
    // S68-21: 이번 실행에서 한 번만 확인한다 — 새로 만드는 맨 위 폴더 이름과 새로 만드는 읽기용 문서 첫 줄의 앱 이름이 같은 답을 쓴다.
    // 이슈 5561: 전체 기능(full_app)이 없는 작업공간이면 'WORK ON+ …'. 기능을 못 읽었으면(null) 이미 있는 폴더 이름은 바꾸지 않는다.
    const full = features ? features.includes("full_app") : null, appName = appNameFor(full);
    const root = await rootFolder(t, w.workspaceId, true, full) as Row;
    await assertPrivate(t, String(root.id));
    // S69-42: 맨 위 백업 폴더가 옛 이름('노조+ 백업')이면 쓸 때 새 이름으로(같은 자리에 새 이름 폴더가 있으면 그대로). 이름만 — id·안 파일은 그대로, 실패해도 백업은 한다.
    const renamed = await renameIfOld({
      drive: driveWith(t),
      kind: "record_backup", file: { id: String(root.id), name: root.name, parents: root.parents }, full,
    });
    if (renamed === "renamed") root.name = newFolderName("record_backup", full);
    // 요청 4954: 드라이브 쪽 문제(폴더 없음·둘·공유 켜짐)는 위에서 먼저 걸러, 기록을 다 읽은 뒤에야 실패하는 일이 없게 한다.
    // 자동 백업은 앞선 시도가 실패로 끝났으면 AUTO_RETRY_DAYS 동안 기록을 읽지 않고 그만둔다(전에는 앱을 켤 때마다 전부 다시 읽었다).
    const props = (root.appProperties || {}) as Record<string, string>;
    if (auto && autoResting(props[TRIED_AT], props.kptu_backup_last_at, at)) throw new Fail(409, "BACKUP_RESTING");
    await setStatus(t, String(root.id), { [TRIED_AT]: new Date(at).toISOString() });
    // 쓰기 전에 전부 읽는다: 읽기가 실패하면 드라이브에 반쪽 백업을 만들지 않는다.
    const picked = allowed.filter(c => kinds.includes(c.key));
    const read: { category: Category; tables: { table: Table; rows: Row[] }[] }[] = [];
    let count = 0;
    const got = await pool(picked.flatMap((category) => category.tables.map((table) => ({ category, table }))), async (x) => ({ ...x, rows: await readTable(x.table, w) }));
    for (const category of picked) {
      const tables = [];
      for (const x of got) if (x.category === category && x.rows !== null) { tables.push({ table: x.table, rows: x.rows }); count += x.rows.length; }
      read.push({ category, tables });
    }
    for (const old of await list(t, mine("day", String(root.id)))) {
      if ((old.appProperties as Record<string, string>)?.kptu_backup_date === date) await trashDay(t, String(old.id));
    }
    const day = await makeFolder(t, date, String(root.id), { kptu_backup: "day", kptu_backup_date: date });
    let docSkipped = 0;
    const jobs: (() => Promise<unknown>)[] = [];
    for (const { category, tables } of read) {
      for (const { table, rows } of tables) jobs.push(() => upload(t, String(day.id), `${category.label} - ${table.label}.csv`, "text/csv", "text/csv", toCsv(rows)));
      jobs.push(async () => {
        const doc = readableHtml(category, tables, date, appName);
        if (new TextEncoder().encode(doc).length > DOC_BYTES) { docSkipped++; return; }
        await upload(t, String(day.id), `${category.label} (읽기용)`, DOC_MIME, "text/html", doc);
      });
    }
    await pool(jobs, (job) => job()); // 하나라도 실패하면 여기서 멈추고 '마지막 백업'을 적지 않는다
    let trimFailed = 0;
    for (const old of foldersToTrash(await list(t, mine("day", String(root.id))), date)) if (!await trashDay(t, String(old.id))) trimFailed++;
    await setStatus(t, String(root.id), { kptu_backup_last_at: new Date(at).toISOString(), kptu_backup_last_count: String(count) });
    return json({ ok: true, date, count, folder_url: folderUrl(String(day.id)), root_url: folderUrl(String(root.id)), root_name: typeof root.name === "string" ? root.name : null, doc_skipped: docSkipped, trim_failed: trimFailed });
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    const action = new URL(req.url).searchParams.get("action") || "";
    try {
      // 상태는 읽기만(GET), 백업은 POST. 다른 짝은 405.
      if (action === "status") { if (req.method !== "GET") throw new Fail(405, "METHOD_NOT_ALLOWED"); return await status(req); }
      if (action === "tables") { if (req.method !== "GET") throw new Fail(405, "METHOD_NOT_ALLOWED"); return await tables(req); }
      if (action === "run") { if (req.method !== "POST") throw new Fail(405, "METHOD_NOT_ALLOWED"); return await run(req); }
      throw new Fail(400, "UNKNOWN_ACTION");
    } catch (e) {
      const f = e instanceof Fail ? e : new Fail(500, "INTERNAL_ERROR");
      log(f.code);
      return json({ ok: false, error: f.code }, f.status);
    }
  };
}
