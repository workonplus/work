// photo-looks-drive: 사진 '뜻 숫자 묶음'을 그 사람 본인 구글 드라이브의 보이는 앱 폴더 '사진 뜻 숫자'에 두고 읽는 서버 입구.
// DBSIZE125 PR-B 1단계(요청 #3646, 조사 docs/qa/db-size-20261217.md 8절 A, 사용자 결정 12/17 4번 '보이는 앱 폴더 — 권한 그대로').
//
// 누가(verify_jwt=true + 함수 코드에서 다시 확인, record-backup과 같은 방식):
// - Authorization: Bearer <사용자 로그인>을 Auth 서버(/auth/v1/user)로 확인한다. Claude 위임 열쇠는 거절한다.
// - 그 사람이 owner인 작업공간이 정확히 하나일 때만 받는다(callerOwnerWorkspace). 작업공간은 서버가 정한다(요청 값 안 읽음).
// - 드라이브는 그 작업공간의 연결만 쓴다(workspaceDriveToken). 새 Google 권한 없음(지금 받은 drive 권한), 남의 연결·운영자 드라이브 안 씀.
// 입구(폰 앱만 부름, 몸통·응답은 JSON, 조각 바이트는 base64):
//   GET  ?action=list&ver=<모델 판>           → {parts:[{b,size}]}     폴더가 없으면 빈 목록
//   GET  ?action=get&ver=<판>&b=<조각 번호>   → {b,data}               없으면 404 NOT_FOUND
//   POST ?action=put  {ver,b,data}            → {ok:true}              폴더·조각이 없으면 만들고, 있으면 내용만 바꿈
// 폴더: 앱 표식(appProperties kptu_looks=folder)·내 소유·휴지통 아님으로 찾는다(사용자가 옮겨도 같은 폴더). 처음 넣을 때만 맨 위 앱 폴더
//   (app_drive_settings.root_folder_id, 없으면 내 드라이브 맨 위) 바로 아래 만든다. 표식 폴더가 둘이면 만들지 않고 409.
// 조각: 그 폴더 안 앱 표식(part)·판·조각 번호로 찾는다. 서버는 조각 머리(PLK1·판·길이·번호 구간)만 확인하고 숫자는 읽지 않는다(model.mjs parsePart).
// 서버(DB)에는 아무것도 저장하지 않는다. 로그·응답에 파일 id·이름·내용을 싣지 않는다(코드와 숫자만).
import { createSlimGate } from "../_shared/slim-gate.mjs";
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import {
  BUCKET_KEY, FOLDER_DESCRIPTION, FOLDER_NAME, MARK_FOLDER, MARK_KEY, MARK_PART, MAX_PARTS, MAX_PART_BYTES, VER_KEY,
  folderQuery, fromBase64, parseBucket, parsePart, partList, partName, partsQuery, toBase64, verOk,
} from "./model.mjs";

export type Env = (name: string) => string | undefined;
export type LooksDeps = {
  env: Env;
  ownerWorkspace: (userId: string) => Promise<string | null>;
  driveToken: (workspaceId: string) => Promise<string>; // 연결 없음: Error code 'drive_not_connected' / 만료 'drive_auth_expired'
  appRootId?: (workspaceId: string) => Promise<string | null>;
  // 이용자 기능 줄이기(이슈 #5071): 그 작업공간이 전체 기능(full_app)인가(서버 허용 표, 서버 키로 읽음). 없거나 못 읽으면 닫힌 쪽.
  fullApp?: (workspaceId: string) => Promise<unknown>;
  fetch?: typeof fetch;
  log?: (code: string) => void;
};

const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRIVE_ID = /^[A-Za-z0-9_-]{1,255}$/;
const MAX_BODY = Math.ceil(MAX_PART_BYTES / 3) * 4 + 1024;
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

export function createPhotoLooksDriveHandler(deps: LooksDeps) {
  const doFetch = deps.fetch ?? fetch;
  const log = deps.log ?? ((code: string) => console.error(JSON.stringify({ fn: "photo-looks-drive", code })));
  const SB = deps.env("SUPABASE_URL") || "", ANON = deps.env("SUPABASE_ANON_KEY") || "";

  async function call(url: string, init: RequestInit, code: string): Promise<Response> {
    try { return await doFetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(30000) }); }
    catch { throw new Fail(502, code); }
  }
  async function okJson(res: Response, code: string): Promise<any> {
    if (res.status === 401) throw new Fail(409, "DRIVE_AUTH_EXPIRED");
    if (!res.ok) throw new Fail(502, code);
    try { return await res.json(); } catch { throw new Fail(502, code); }
  }

  // 사진 뜻 묶음은 사진 화면 찾기용이라 전체 기능 작업공간만(동작 표는 _shared/slim-gate.mjs). 드라이브에 닿기 전에 거절한다.
  async function who(req: Request, action: string): Promise<string> {
    const workspaceId = await caller(req);
    const gate = createSlimGate("photo-looks-drive", () => deps.fullApp ? deps.fullApp(workspaceId) : Promise.reject(new Error("no_reader")));
    if (!(await gate.ok(action))) throw new Fail(403, "feature_off");
    return workspaceId;
  }
  async function caller(req: Request): Promise<string> {
    const auth = req.headers.get("Authorization") || "";
    if (!/^Bearer\s+\S+$/i.test(auth)) throw new Fail(401, "UNAUTHORIZED");
    if (!SB || !ANON) throw new Fail(500, "SERVER_CONFIG_MISSING");
    const res = await call(`${SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } }, "AUTH_UNAVAILABLE");
    if (res.status >= 500) throw new Fail(502, "AUTH_UNAVAILABLE");
    if (!res.ok) throw new Fail(401, "UNAUTHORIZED");
    const user = await res.json().catch(() => null);
    const userId = typeof user?.id === "string" && UUID.test(user.id) ? user.id : null;
    if (!userId) throw new Fail(401, "UNAUTHORIZED");
    if (isDelegatedToken(auth)) throw new Fail(401, "UNAUTHORIZED");
    const workspaceId = await deps.ownerWorkspace(userId).catch(() => null);
    if (!workspaceId || !UUID.test(workspaceId)) throw new Fail(403, "FORBIDDEN");
    return workspaceId;
  }

  async function token(workspaceId: string): Promise<string> {
    try { return await deps.driveToken(workspaceId); }
    catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === "drive_not_connected") throw new Fail(409, "DRIVE_NOT_CONNECTED");
      if (code === "drive_auth_expired") throw new Fail(409, "DRIVE_AUTH_EXPIRED");
      throw new Fail(502, "DRIVE_TOKEN_FAILED");
    }
  }

  const bearer = (t: string, extra: Record<string, string> = {}) => ({ Authorization: `Bearer ${t}`, ...extra });

  async function listFiles(t: string, query: string, fields: string, cap: number): Promise<any[]> {
    const out: any[] = [];
    let page = "";
    for (let i = 0; i < 20 && out.length <= cap; i++) {
      const p = new URLSearchParams({ q: query, fields: `nextPageToken,files(${fields})`, pageSize: "1000", spaces: "drive" });
      if (page) p.set("pageToken", page);
      const body = await okJson(await call(`${DRIVE}?${p}`, { headers: bearer(t) }, "DRIVE_LIST_FAILED"), "DRIVE_LIST_FAILED");
      for (const f of Array.isArray(body?.files) ? body.files : []) out.push(f);
      page = typeof body?.nextPageToken === "string" ? body.nextPageToken : "";
      if (!page) break;
    }
    return out;
  }

  /** 표식 폴더 id. 없으면 null(make면 만듦). 둘 이상이면 409. */
  async function folder(t: string, workspaceId: string, make: boolean): Promise<string | null> {
    const found = (await listFiles(t, folderQuery(), "id", 10)).filter((f) => typeof f?.id === "string" && DRIVE_ID.test(f.id));
    if (found.length > 1) throw new Fail(409, "LOOKS_FOLDER_AMBIGUOUS");
    if (found.length === 1) return found[0].id;
    if (!make) return null;
    const root = deps.appRootId ? await deps.appRootId(workspaceId).catch(() => null) : null;
    const parent = typeof root === "string" && DRIVE_ID.test(root) ? root : "root";
    const res = await call(`${DRIVE}?fields=id`, {
      method: "POST",
      headers: bearer(t, { "Content-Type": "application/json; charset=utf-8" }),
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME, parents: [parent], description: FOLDER_DESCRIPTION, appProperties: { [MARK_KEY]: MARK_FOLDER } }),
    }, "DRIVE_FOLDER_CREATE_FAILED");
    const made = await okJson(res, "DRIVE_FOLDER_CREATE_FAILED");
    if (typeof made?.id !== "string" || !DRIVE_ID.test(made.id)) throw new Fail(502, "DRIVE_FOLDER_CREATE_FAILED");
    log("LOOKS_FOLDER_CREATED");
    return made.id;
  }

  async function parts(t: string, folderId: string, ver: string, b: number | null = null) {
    return partList(await listFiles(t, partsQuery(folderId, ver, b), `id,size,modifiedTime,appProperties`, MAX_PARTS));
  }

  async function list(workspaceId: string, ver: string) {
    const t = await token(workspaceId);
    const f = await folder(t, workspaceId, false);
    if (!f) return json({ parts: [] });
    const got = await parts(t, f, ver);
    if (got.length > MAX_PARTS) throw new Fail(409, "LOOKS_TOO_MANY_PARTS");
    return json({ parts: got.map(({ b, size }) => ({ b, size })) });
  }

  async function get(workspaceId: string, ver: string, b: number) {
    const t = await token(workspaceId);
    const f = await folder(t, workspaceId, false);
    const hit = f ? (await parts(t, f, ver, b))[0] : undefined;
    if (!hit) throw new Fail(404, "NOT_FOUND");
    const res = await call(`${DRIVE}/${hit.id}?alt=media`, { headers: bearer(t) }, "DRIVE_READ_FAILED");
    if (res.status === 401) throw new Fail(409, "DRIVE_AUTH_EXPIRED");
    if (!res.ok) throw new Fail(502, "DRIVE_READ_FAILED");
    const bytes = new Uint8Array(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
    // 사람이 고쳤거나 깨진 파일은 주지 않는다(폰은 그 구간을 다시 계산).
    if (!parsePart(bytes, ver, b)) throw new Fail(422, "LOOKS_PART_BROKEN");
    return json({ b, data: toBase64(bytes) });
  }

  async function put(workspaceId: string, body: any) {
    const ver = body?.ver, b = Number.isSafeInteger(body?.b) ? body.b : null;
    if (!verOk(ver) || b === null || parseBucket(String(b)) === null) throw new Fail(400, "BAD_REQUEST");
    const bytes = fromBase64(body?.data);
    if (!bytes || !parsePart(bytes, ver, b)) throw new Fail(400, "BAD_PART");
    const t = await token(workspaceId);
    const f = (await folder(t, workspaceId, true))!;
    const hit = (await parts(t, f, ver, b))[0];
    if (hit) {
      const res = await call(`${UPLOAD}/${hit.id}?uploadType=media&fields=id`, {
        method: "PATCH", headers: bearer(t, { "Content-Type": "application/octet-stream" }), body: bytes,
      }, "DRIVE_WRITE_FAILED");
      await okJson(res, "DRIVE_WRITE_FAILED");
      return json({ ok: true });
    }
    const boundary = "kptu" + crypto.randomUUID().replace(/-/g, "");
    const meta = JSON.stringify({
      name: partName(ver, b), parents: [f], mimeType: "application/octet-stream",
      appProperties: { [MARK_KEY]: MARK_PART, [VER_KEY]: ver, [BUCKET_KEY]: String(b) },
    });
    const enc = new TextEncoder();
    const head = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`);
    const tail = enc.encode(`\r\n--${boundary}--\r\n`);
    const all = new Uint8Array(head.length + bytes.length + tail.length);
    all.set(head, 0); all.set(bytes, head.length); all.set(tail, head.length + bytes.length);
    const res = await call(`${UPLOAD}?uploadType=multipart&fields=id`, {
      method: "POST", headers: bearer(t, { "Content-Type": `multipart/related; boundary=${boundary}` }), body: all,
    }, "DRIVE_WRITE_FAILED");
    await okJson(res, "DRIVE_WRITE_FAILED");
    return json({ ok: true });
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const url = new URL(req.url);
      const action = url.searchParams.get("action");
      if (req.method === "GET" && (action === "list" || action === "get")) {
        const ver = url.searchParams.get("ver");
        if (!verOk(ver)) throw new Fail(400, "BAD_REQUEST");
        let b: number | null = null;
        if (action === "get") { b = parseBucket(url.searchParams.get("b") ?? ""); if (b === null) throw new Fail(400, "BAD_REQUEST"); }
        const ws = await who(req, action);
        return action === "list" ? await list(ws, ver!) : await get(ws, ver!, b!);
      }
      if (req.method === "POST" && action === "put") {
        const ws = await who(req, action);
        const len = Number(req.headers.get("Content-Length") || "0");
        if (len > MAX_BODY) throw new Fail(413, "TOO_LARGE");
        const text = await req.text().catch(() => "");
        if (text.length > MAX_BODY) throw new Fail(413, "TOO_LARGE");
        let body: unknown = null;
        try { body = JSON.parse(text); } catch { throw new Fail(400, "BAD_REQUEST"); }
        return await put(ws, body);
      }
      throw new Fail(405, "METHOD_NOT_ALLOWED");
    } catch (e) {
      const f = e instanceof Fail ? e : new Fail(500, "INTERNAL");
      log(f.code);
      return json({ ok: false, error: f.code }, f.status);
    }
  };
}
