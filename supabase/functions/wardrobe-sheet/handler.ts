// wardrobe-sheet: 옷장이 사용자 본인 드라이브의 옷 시트와 그림 폴더를 읽는 서버 입구(요청 #4756, 설계 docs/design/wardrobe-sheet.md). 읽기만 한다.
//
// 누가(verify_jwt=true + 함수 코드에서 다시 확인, photo-looks-drive와 같은 차례 — 동작 이름·방법을 보기 전에 먼저):
// - Authorization: Bearer <사용자 로그인>을 Auth 서버(/auth/v1/user)로 확인한다. Claude 위임 열쇠는 거절한다.
// - 그 사람이 owner인 작업공간이 정확히 하나일 때만 받는다. 작업공간은 서버가 정한다(요청 값 안 읽음).
// - 드라이브는 그 작업공간의 연결만 쓴다. 새 Google 권한·비밀값 없음, DB·드라이브에 아무것도 쓰지 않는다(드라이브 호출은 GET뿐).
// 입구(모두 GET):
//   ?action=pick&kind=sheet|folder[&q=이름][&id=지금 고른 것]  → {files:[{id,name}]}  내 것만, 최근 고친 차례 30개(지금 고른 것은 맨 앞)
//   ?action=read&sheet=<id>[&folder=<id>][&stamp=<지난 판>]     → {same:true,stamp} 또는 {stamp,rows,over,pics:[{id,name,time,w,h}],outfits}
//     w·h = 드라이브가 알려 준 그림 크기(모르면 0).
//     outfits = 탭 '코디'의 줄(첫 줄 = 제목). 탭이 없거나 비었거나 못 읽으면 빈 목록 — 옷 읽기를 막지 않는다.
//   ?action=picture&note_id=<옷>&which=pic|photo|wear|body&file_id=<id>[&size=small|large] → 줄인 그림 바이트
// 그림 보기 권한: 노트 첨부만 보여 주는 basket-files의 검사는 그대로 두고 여기에 따로 둔다. 그 사람 로그인(RLS)으로 읽은 옷 노트가
//   metadata.wardrobe.sheet에 적어 둔 파일이고, 본인 소유·휴지통 아님·이미지일 때만 준다(_shared/drive-photo.ts가 다시 확인).
// 시트 글은 자료일 뿐이다(뜻을 읽거나 실행하지 않음). 로그·오류에는 코드만 싣는다(파일 id·이름·칸 글 없음).
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { openBook } from "./xlsx.mjs";

export type SheetDeps = {
  env: (name: string) => string | undefined;
  ownerWorkspace: (userId: string) => Promise<string | null>;
  driveToken: (workspaceId: string) => Promise<string>;
  photo: (fileId: string, mime: string, size: "small" | "large", workspaceId: string, keepAlpha?: boolean) => Promise<Response>;
  fetch?: typeof fetch;
  log?: (code: string) => void;
};
export const TAB = "전체목록", OUTFIT_TAB = "코디";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const SHEET_MIME = "application/vnd.google-apps.spreadsheet", FOLDER_MIME = "application/vnd.google-apps.folder";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_ROWS = 500, MAX_OUTFITS = 100, MAX_OUTFIT_COLS = 20, MAX_PICS = 1000, MAX_PICK = 30, MAX_FILE = 10 * 1024 * 1024, MAX_CHARS = 1_500_000, TIMEOUT = 25000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRIVE_ID = /^[A-Za-z0-9_-]{10,128}$/;
const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
class Fail extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}
const oneLine = (v: unknown) => [...String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim()].slice(0, 200).join("");
const edge = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? v as number : 0);
const WHICH = ["pic", "photo", "wear", "body"]; // 옷 노트에 적힌 네 자리: 옷 그림·사진·입은 그림·기준 몸
const quote = (v: string) => v.replace(/[\\']/g, "\\$&");

export function createWardrobeSheetHandler(deps: SheetDeps) {
  const doFetch = deps.fetch ?? fetch;
  const log = deps.log ?? ((code: string) => console.error(JSON.stringify({ fn: "wardrobe-sheet", code })));
  const SB = deps.env("SUPABASE_URL") || "", ANON = deps.env("SUPABASE_ANON_KEY") || "";

  async function call(url: string, headers: Record<string, string>, code: string): Promise<Response> {
    try { return await doFetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(TIMEOUT) }); }
    catch { throw new Fail(502, code); }
  }
  async function who(req: Request): Promise<{ workspaceId: string; auth: string }> {
    const auth = req.headers.get("Authorization") || "";
    if (!/^Bearer\s+\S+$/i.test(auth)) throw new Fail(401, "UNAUTHORIZED");
    if (!SB || !ANON) throw new Fail(500, "SERVER_CONFIG_MISSING");
    const res = await call(`${SB}/auth/v1/user`, { apikey: ANON, Authorization: auth }, "AUTH_UNAVAILABLE");
    if (res.status >= 500) throw new Fail(502, "AUTH_UNAVAILABLE");
    if (!res.ok) throw new Fail(401, "UNAUTHORIZED");
    const user = await res.json().catch(() => null);
    const userId = typeof user?.id === "string" && UUID.test(user.id) ? user.id : null;
    if (!userId || isDelegatedToken(auth)) throw new Fail(401, "UNAUTHORIZED");
    const workspaceId = await deps.ownerWorkspace(userId).catch(() => null);
    if (!workspaceId || !UUID.test(workspaceId)) throw new Fail(403, "FORBIDDEN");
    return { workspaceId, auth };
  }
  async function bearer(workspaceId: string): Promise<Record<string, string>> {
    try { return { Authorization: `Bearer ${await deps.driveToken(workspaceId)}` }; }
    catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === "drive_not_connected") throw new Fail(409, "DRIVE_NOT_CONNECTED");
      if (code === "drive_auth_expired") throw new Fail(409, "DRIVE_AUTH_EXPIRED");
      throw new Fail(502, "DRIVE_TOKEN_FAILED");
    }
  }
  // deno-lint-ignore no-explicit-any
  async function drive(path: string, head: Record<string, string>, missing: string): Promise<any> {
    const res = await call(DRIVE + path, head, "DRIVE_READ_FAILED");
    if (res.status === 401) throw new Fail(409, "DRIVE_AUTH_EXPIRED");
    if (res.status === 404) throw new Fail(404, missing);
    if (!res.ok) throw new Fail(502, "DRIVE_READ_FAILED");
    try { return await res.json(); } catch { throw new Fail(502, "DRIVE_READ_FAILED"); }
  }
  // 본인 소유·휴지통 아님·그 종류일 때만. 아니면 '없음'과 같은 답(무엇인지 알려 주지 않는다).
  async function owned(id: string, mime: string, head: Record<string, string>, missing: string) {
    const f = await drive(`/${encodeURIComponent(id)}?fields=id,name,mimeType,ownedByMe,trashed,modifiedTime`, head, missing);
    if (f?.id !== id || f.mimeType !== mime || f.ownedByMe !== true || f.trashed !== false) throw new Fail(404, missing);
    return { id, name: oneLine(f.name), time: String(f.modifiedTime || "") };
  }

  async function pick(workspaceId: string, q: URLSearchParams) {
    const kind = q.get("kind"), words = oneLine(q.get("q")).slice(0, 100), id = q.get("id") || "";
    if ((kind !== "sheet" && kind !== "folder") || (id && !DRIVE_ID.test(id))) throw new Fail(400, "BAD_REQUEST");
    const head = await bearer(workspaceId), mime = kind === "sheet" ? SHEET_MIME : FOLDER_MIME;
    const query = `mimeType='${mime}' and 'me' in owners and trashed=false${words ? ` and name contains '${quote(words)}'` : ""}`;
    const p = new URLSearchParams({ q: query, fields: "files(id,name)", pageSize: String(MAX_PICK), orderBy: "modifiedTime desc", spaces: "drive" });
    const [list, now] = await Promise.all([
      drive(`?${p}`, head, "DRIVE_READ_FAILED"),
      id ? owned(id, mime, head, "NOT_FOUND").catch((e) => { if (e instanceof Fail && e.status === 404) return null; throw e; }) : null,
    ]);
    const files = (Array.isArray(list?.files) ? list.files : []).filter((f: { id?: unknown }) => typeof f?.id === "string" && DRIVE_ID.test(f.id) && f.id !== now?.id)
      .slice(0, MAX_PICK).map((f: { id: string; name?: unknown }) => ({ id: f.id, name: oneLine(f.name) }));
    return json({ files: now ? [{ id: now.id, name: now.name }, ...files] : files });
  }

  async function pictures(folder: string, head: Record<string, string>) {
    await owned(folder, FOLDER_MIME, head, "FOLDER_NOT_FOUND");
    const files: { id: string; name: string; time: string; w: number; h: number }[] = [];
    for (let page = ""; files.length < MAX_PICS;) {
      const p = new URLSearchParams({ q: `'${folder}' in parents and mimeType contains 'image/' and 'me' in owners and trashed=false`, fields: "nextPageToken,files(id,name,modifiedTime,imageMediaMetadata(width,height))", pageSize: "1000", orderBy: "name", spaces: "drive" });
      if (page) p.set("pageToken", page);
      const got = await drive(`?${p}`, head, "FOLDER_NOT_FOUND");
      for (const f of Array.isArray(got?.files) ? got.files : []) if (typeof f?.id === "string" && DRIVE_ID.test(f.id)) files.push({ id: f.id, name: oneLine(f.name), time: String(f.modifiedTime || ""), w: edge(f.imageMediaMetadata?.width), h: edge(f.imageMediaMetadata?.height) });
      page = typeof got?.nextPageToken === "string" ? got.nextPageToken : "";
      if (!page) break;
    }
    return files.slice(0, MAX_PICS);
  }
  async function bytes(res: Response): Promise<Uint8Array> {
    const reader = res.body?.getReader(), parts: Uint8Array[] = [];
    let size = 0;
    if (!reader) throw new Fail(502, "DRIVE_READ_FAILED");
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_FILE) throw new Fail(413, "SHEET_TOO_LARGE");
        parts.push(value);
      }
    } catch (e) { throw e instanceof Fail ? e : new Fail(502, "DRIVE_READ_FAILED"); } finally { await reader.cancel().catch(() => {}); }
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.byteLength; }
    return out;
  }
  async function read(workspaceId: string, q: URLSearchParams) {
    const sheet = q.get("sheet") || "", folder = q.get("folder") || "";
    if (!DRIVE_ID.test(sheet) || (folder && !DRIVE_ID.test(folder))) throw new Fail(400, "BAD_REQUEST");
    const head = await bearer(workspaceId);
    const [file, pics] = await Promise.all([owned(sheet, SHEET_MIME, head, "SHEET_NOT_FOUND"), folder ? pictures(folder, head) : []]);
    // 판 = 읽는 모양(2 = 코디 탭도 읽음, 3 = 입은 그림도 이음 — 예전 판을 적어 둔 사람도 한 번은 다시 읽게) + 시트 고친 시각 + 그림 수 + 가장 늦게 고친 그림(더하기·빼기·바꾸기가 모두 다른 값).
    const stamp = `3|${file.time}|${pics.length}|${pics.reduce((a, f) => (f.time > a ? f.time : a), "")}`.slice(0, 100);
    if (stamp === q.get("stamp")) return json({ same: true, stamp });
    const res = await call(`${DRIVE}/${encodeURIComponent(sheet)}/export?mimeType=${encodeURIComponent(XLSX_MIME)}`, head, "DRIVE_READ_FAILED");
    if (res.status === 401) throw new Fail(409, "DRIVE_AUTH_EXPIRED");
    if (!res.ok) throw new Fail(res.status === 403 ? 413 : 502, res.status === 403 ? "SHEET_TOO_LARGE" : "DRIVE_READ_FAILED");
    let tab, outfits: string[][] = [];
    try {
      const book = await openBook(await bytes(res));
      tab = await book(TAB, { maxRows: MAX_ROWS + 1 });
      if (tab) outfits = (await book(OUTFIT_TAB, { maxRows: MAX_OUTFITS + 1, maxCols: MAX_OUTFIT_COLS }).catch(() => null))?.rows ?? [];
    }
    catch (e) {
      if (e instanceof Fail) throw e;
      throw (e as { code?: string })?.code === "XLSX_TOO_LARGE" ? new Fail(413, "SHEET_TOO_LARGE") : new Fail(422, "SHEET_BROKEN");
    }
    if (!tab) throw new Fail(422, "SHEET_TAB_MISSING");
    if (tab.rows.reduce((n: number, r: string[]) => n + r.reduce((m, v) => m + v.length, 0), 0) > MAX_CHARS) throw new Fail(413, "SHEET_TOO_LARGE");
    return json({ stamp, rows: tab.rows, over: tab.over, pics, outfits });
  }

  async function picture(workspaceId: string, auth: string, q: URLSearchParams) {
    const note = q.get("note_id") || "", which = q.get("which") || "", want = q.get("file_id") || "", size = q.get("size") || "small";
    if (!UUID.test(note) || !DRIVE_ID.test(want) || !WHICH.includes(which) || (size !== "small" && size !== "large")) throw new Fail(400, "BAD_REQUEST");
    const p = new URLSearchParams({ id: `eq.${note}`, workspace_id: `eq.${workspaceId}`, kind: "eq.note", select: "id,sheet:metadata->wardrobe->sheet", limit: "1" });
    const res = await call(`${SB}/rest/v1/app_notes?${p}`, { apikey: ANON, Authorization: auth }, "NOTE_READ_FAILED");
    const rows = res.ok ? await res.json().catch(() => null) : null;
    if (!Array.isArray(rows)) throw new Fail(502, "NOTE_READ_FAILED");
    if (rows[0]?.id !== note || rows[0]?.sheet?.[which] !== want) throw new Fail(404, "PICTURE_NOT_FOUND");
    try { return await deps.photo(want, "image/png", size, workspaceId, which !== "photo"); }
    catch (e) {
      const status = (e as { status?: unknown })?.status;
      throw status === 404 ? new Fail(404, "PICTURE_NOT_FOUND") : new Fail(502, "PICTURE_UNAVAILABLE");
    }
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const { workspaceId, auth } = await who(req);
      if (req.method !== "GET") throw new Fail(405, "METHOD_NOT_ALLOWED");
      const q = new URL(req.url).searchParams, action = q.get("action");
      if (action === "pick") return await pick(workspaceId, q);
      if (action === "read") return await read(workspaceId, q);
      if (action === "picture") return await picture(workspaceId, auth, q);
      throw new Fail(400, "BAD_REQUEST");
    } catch (e) {
      const f = e instanceof Fail ? e : new Fail(500, "INTERNAL");
      log(f.code);
      return json({ ok: false, error: f.code }, f.status);
    }
  };
}
