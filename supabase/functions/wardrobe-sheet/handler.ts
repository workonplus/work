// wardrobe-sheet: 옷장이 사용자 본인 드라이브의 옷 시트와 그림 폴더를 읽는 서버 입구(요청 #4756, 설계 docs/design/wardrobe-sheet.md). 읽기만 한다.
//
// 누가(verify_jwt=true + 함수 코드에서 다시 확인, photo-looks-drive와 같은 차례 — 동작 이름·방법을 보기 전에 먼저):
// - Authorization: Bearer <사용자 로그인>을 Auth 서버(/auth/v1/user)로 확인한다. Claude 위임 열쇠는 거절한다.
// - 그 사람이 owner인 작업공간이 정확히 하나일 때만 받는다. 작업공간은 서버가 정한다(요청 값 안 읽음).
// - 그 작업공간에 운영자 기능 키 life(생활)가 있을 때만 받는다(요청 4882번 — 생활은 운영자 전용).
// - 드라이브는 그 작업공간의 연결만 쓴다. 새 Google 권한·비밀값 없음, DB·드라이브에 아무것도 쓰지 않는다(드라이브 호출은 GET뿐).
// 입구(모두 GET):
//   ?action=pick&kind=sheet|folder[&q=이름][&id=지금 고른 것]  → {files:[{id,name}]}  내 것만, 최근 고친 차례 30개(지금 고른 것은 맨 앞)
//   ?action=read&sheet=<id>[&folder=<id>][&stamp=<지난 판>]     → {same:true,stamp} 또는 {stamp,rows,over,pics:[{id,name,time,at,w,h,v}],links,outfits}
//     w·h = 드라이브가 알려 준 그림 크기(모르면 0). v = 파일 내용의 짧은 지문(드라이브 md5 — 고친 시각은 옛 날짜 그대로 올라올 수 있어 내용으로 본다).
//     at = 만든 때와 고친 때 가운데 늦은 것(같은 이름이 둘이면 새것을 고르는 데 씀).
//     links = 옷 노트에 적혀 있지만 그림 폴더에 없는 파일(시트 '사진' 칸 등): {id,v,time} 그대로 있음 | {id,now,v,time} 지워졌거나 이름이 _OLD로 바뀌었고, 같은 폴더에 같은 이름의 새 파일(now)이 있음(다른 옷에 이어진 파일은 끼우지 않음) | {id,gone:true} 볼 수 없음. 드라이브가 잠깐 답하지 못한 파일은 빠진다(나머지는 그대로).
//     outfits = 탭 '코디'의 줄(첫 줄 = 제목). 탭이 없거나 비었거나 못 읽으면 빈 목록 — 옷 읽기를 막지 않는다.
//   ?action=picture&note_id=<옷>&which=pic|photo|wear|body|plain-pic|plain-wear&file_id=<id>[&size=small|large][&exact=1][&v=<지문>] → 줄인 그림 바이트
//     exact=1 = 원본 그대로(20MB까지). 머리글 X-Photo-Exact: 1 = 이 그림이 지문 v의 내용임(v가 없으면 지금 원본), 0 = 확인 못 함(화면은 사본으로 남기지 않고 다음에 다시 받는다).
// 그림 보기 권한: 노트 첨부만 보여 주는 basket-files의 검사는 그대로 두고 여기에 따로 둔다. 그 사람 로그인(RLS)으로 읽은 옷 노트가
//   metadata.wardrobe.sheet(기본 무지티는 metadata.wardrobe.plain)에 적어 둔 파일이고, 본인 소유·휴지통 아님·이미지일 때만 준다(_shared/drive-photo.ts가 다시 확인).
// 시트 글은 자료일 뿐이다(뜻을 읽거나 실행하지 않음). 로그·오류에는 코드만 싣는다(파일 id·이름·칸 글 없음).
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { openBook } from "./xlsx.mjs";

// OPS-생활주간운영자만(요청 4882번): 생활의 운영자 기능 키(서버 허용 표 app_operator_features와 같은 글자).
export const LIFE_FEATURE = "life";
export type SheetDeps = {
  env: (name: string) => string | undefined;
  ownerWorkspace: (userId: string) => Promise<string | null>;
  driveToken: (workspaceId: string) => Promise<string>;
  photo: (fileId: string, mime: string, size: "small" | "large", workspaceId: string, keepAlpha?: boolean) => Promise<Response>;
  original?: (fileId: string, workspaceId: string) => Promise<{ body: BodyInit; type: string; md5: string } | null>;
  fetch?: typeof fetch;
  log?: (code: string) => void;
};
export const TAB = "전체목록", OUTFIT_TAB = "코디";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const SHEET_MIME = "application/vnd.google-apps.spreadsheet", FOLDER_MIME = "application/vnd.google-apps.folder";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_ROWS = 500, MAX_OUTFITS = 100, MAX_OUTFIT_COLS = 20, MAX_PICS = 1000, MAX_PICK = 30, MAX_FILE = 10 * 1024 * 1024, MAX_CHARS = 1_500_000, TIMEOUT = 25000;
const MAX_NOTED = 1000, MAX_LINK_ASKS = 20, MAX_LINK_FOLDERS = 4; // 폴더 밖 사진: 파일 하나를 물으면 그 파일이 든 폴더를 한 번에 읽어 나머지를 맞춘다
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
const PLAIN: Record<string, string> = { "plain-pic": "flat", "plain-wear": "on" }; // 같은 옷 노트의 metadata.wardrobe.plain에 적힌 기본 무지티 그림(요청 #5277): 펼친 그림·입은 그림
type Pic = { id: string; name: string; time: string; at: string; w: number; h: number; v: string };
type Link = { id: string; now?: string; v?: string; time?: string; gone?: true };
const PIC_FIELDS = "id,name,mimeType,createdTime,modifiedTime,md5Checksum,imageMediaMetadata(width,height)";
const bare = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, "").trim().toUpperCase();
const OLD = /_OLD(?:_[A-Z0-9]+)*$/, SHOWN = /^image\/(jpeg|png|webp|gif)$/i;
const md5Short = (v: unknown) => (typeof v === "string" && /^[0-9a-f]{32}$/i.test(v) ? v.slice(0, 12).toLowerCase() : "");
// 파일 id → 그 파일을 쓰는 옷의 코드들.
type Who = Map<string, Set<string>>;
// 같은 폴더에서 이 이름(확장자·'_OLD' 꼬리 빼고)의 가장 새 파일. 다른 옷이 쓰는 파일은 뺀다(이름이 그 옷의 코드 자체면 그 옷 것이다).
function newest(id: string, name: string, list: Pic[], who: Who) {
  const key = bare(name).replace(OLD, ""), mine = who.get(id) ?? new Set();
  return list.filter((x) => x.id !== id && bare(x.name) === key && (mine.has(key) || [...who.get(x.id) ?? []].every((c) => mine.has(c)))).sort((a, b) => b.at.localeCompare(a.at))[0];
}
// deno-lint-ignore no-explicit-any
const picOf = (f: any): Pic => { const time = String(f.modifiedTime || ""), made = String(f.createdTime || ""); return { id: f.id, name: oneLine(f.name), time, at: made > time ? made : time, w: edge(f.imageMediaMetadata?.width), h: edge(f.imageMediaMetadata?.height), v: md5Short(f.md5Checksum) || `t${(Date.parse(time) || 0).toString(36)}` }; };
async function short(lines: string[]) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lines.sort().join("\n"))));
  return [...h.slice(0, 10)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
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
    await needLife(auth);
    return { workspaceId, auth };
  }
  // OPS-생활주간운영자만(요청 4882번): 옷장은 생활 화면의 것 — 운영자 기능 키 life가 있는 작업공간만 받는다(서버 허용 표, 그 사람 로그인으로
  // app_my_features()를 GET으로 읽음 — stable 함수, 서버 키 없음). 못 읽으면 닫는다(502), 키가 없으면 403. 드라이브는 부르기 전이다.
  async function needLife(auth: string): Promise<void> {
    const res = await call(`${SB}/rest/v1/rpc/app_my_features`, { apikey: ANON, Authorization: auth, Accept: "application/json" }, "FEATURE_UNAVAILABLE");
    if (!res.ok) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new Fail(502, "FEATURE_UNAVAILABLE"); }
    const list = await res.json().catch(() => null);
    if (!Array.isArray(list)) throw new Fail(502, "FEATURE_UNAVAILABLE");
    if (!list.includes(LIFE_FEATURE)) throw new Fail(403, "FEATURE_OFF");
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

  async function images(folder: string, head: Record<string, string>) {
    const files: Pic[] = [];
    for (let page = ""; files.length < MAX_PICS;) {
      const p = new URLSearchParams({ q: `'${folder}' in parents and mimeType contains 'image/' and 'me' in owners and trashed=false`, fields: `nextPageToken,files(${PIC_FIELDS})`, pageSize: "1000", orderBy: "name", spaces: "drive" });
      if (page) p.set("pageToken", page);
      const got = await drive(`?${p}`, head, "FOLDER_NOT_FOUND");
      for (const f of Array.isArray(got?.files) ? got.files : []) if (typeof f?.id === "string" && DRIVE_ID.test(f.id) && SHOWN.test(String(f.mimeType))) files.push(picOf(f));
      page = typeof got?.nextPageToken === "string" ? got.nextPageToken : "";
      if (!page) break;
    }
    return files.slice(0, MAX_PICS);
  }
  async function pictures(folder: string, head: Record<string, string>) {
    await owned(folder, FOLDER_MIME, head, "FOLDER_NOT_FOUND");
    return await images(folder, head);
  }
  // 옷 노트에 적힌 그림·사진 파일(부른 사람의 로그인으로 읽음 — 화면이 보낸 id는 받지 않는다).
  async function noted(workspaceId: string, auth: string): Promise<Who> {
    const p = new URLSearchParams({ workspace_id: `eq.${workspaceId}`, kind: "eq.note", "metadata->wardrobe->sheet": "not.is.null", select: "sheet:metadata->wardrobe->sheet", order: "id", limit: String(MAX_NOTED) });
    const res = await call(`${SB}/rest/v1/app_notes?${p}`, { apikey: ANON, Authorization: auth }, "NOTE_READ_FAILED");
    const rows = res.ok ? await res.json().catch(() => null) : null;
    if (!Array.isArray(rows)) throw new Fail(502, "NOTE_READ_FAILED");
    const who: Who = new Map();
    rows.forEach((r, i) => {
      const code = typeof r?.sheet?.code === "string" ? r.sheet.code.trim().toUpperCase() : `#${i}`;
      // from = 갈아 끼우기 전 시트 링크. 그 파일이 되살아났는지도 본다.
      for (const id of [...WHICH.map((k) => r?.sheet?.[k]), r?.sheet?.from?.pic, r?.sheet?.from?.photo]) if (typeof id === "string" && DRIVE_ID.test(id)) who.set(id, (who.get(id) ?? new Set()).add(code));
    });
    return who;
  }
  // 그 가운데 그림 폴더에 없는 것: 바뀌었나(v), 지우거나 _OLD로 바꾸고 같은 이름으로 새로 올렸나(now). 본인 소유 이미지만.
  async function linked(who: Who, folder: string, pics: Pic[], head: Record<string, string>): Promise<{ links: Link[]; skipped: string[] }> {
    const homeOf = new Map<string, Pic[]>(), inFolder = new Set(pics.map((f) => f.id)), folders = new Map<string, Pic[]>(folder ? [[folder, pics]] : []), seen = new Map<string, Pic>(), out: Link[] = [], skipped: string[] = [];
    const swaps: { at: number; id: string; next: Pic; name: string; plain: Link }[] = [];
    const say = (id: string, plain: Link, name: string, list: Pic[]) => { const next = newest(id, name, list, who); if (next) swaps.push({ at: out.length, id, next, name, plain }); out.push(next ? { id, now: next.id, v: next.v, time: next.time } : plain); };
    // 살아 있는 파일은 링크가 이긴다. 이름이 _OLD로 바뀐 것만 새 파일을 찾는다.
    const live = (id: string, x: Pic, list: Pic[]) => { const plain = { id, v: x.v, time: x.time }; if (OLD.test(bare(x.name))) say(id, plain, x.name, list); else out.push(plain); };
    // 한 장(또는 그 폴더)을 잠깐 못 읽은 것은 그 사진만 건너뛴다 — 시트와 나머지는 그대로 읽는다. 열쇠가 끊긴 것만 모두의 문제다.
    const mild = (e: unknown) => { if (e instanceof Fail && e.status !== 409) return e.status === 404 ? null : undefined; throw e; };
    let asks = 0, bad = 0;
    for (const id of [...who.keys()].sort()) {
      if (inFolder.has(id)) continue;
      const had = seen.get(id);
      if (had) { live(id, had, homeOf.get(id) ?? []); continue; }
      if (asks >= MAX_LINK_ASKS) continue;
      if (bad >= 3) { skipped.push(id); continue; } // 드라이브가 계속 답하지 않으면 더 묻지 않는다
      asks++;
      const f = await drive(`/${encodeURIComponent(id)}?fields=${PIC_FIELDS},ownedByMe,trashed,parents`, head, "NOT_FOUND").catch(mild);
      if (f === undefined) { skipped.push(id); bad++; continue; }
      const mine = f?.id === id && f.ownedByMe === true && SHOWN.test(String(f.mimeType)), home = mine && typeof f.parents?.[0] === "string" && DRIVE_ID.test(f.parents[0]) ? f.parents[0] : "";
      if (home && !folders.has(home) && folders.size < MAX_LINK_FOLDERS + 1) {
        const list = await images(home, head).catch(mild);
        if (list === undefined) bad++;
        folders.set(home, list ?? []);
        for (const x of list ?? []) { seen.set(x.id, x); homeOf.set(x.id, list!); }
      }
      const list = folders.get(home) ?? [];
      if (mine && f.trashed === false) live(id, picOf(f), list);
      else if (mine) say(id, { id, gone: true }, oneLine(f.name), list);
      else out.push({ id, gone: true });
    }
    // 서로 다른 옷의 옛 파일 둘이 새 파일 하나를 가리키면 누구 것인지 알 수 없으니 끼우지 않는다.
    for (const s of swaps) {
      const same = swaps.filter((x) => x.next.id === s.next.id), codes = new Set(same.flatMap((x) => [...who.get(x.id) ?? []]));
      if (same.length > 1 && codes.size > 1 && !who.get(s.id)?.has(bare(s.name).replace(OLD, ""))) out[s.at] = s.plain;
    }
    return { links: out, skipped };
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
  async function read(workspaceId: string, auth: string, q: URLSearchParams) {
    const sheet = q.get("sheet") || "", folder = q.get("folder") || "";
    if (!DRIVE_ID.test(sheet) || (folder && !DRIVE_ID.test(folder))) throw new Fail(400, "BAD_REQUEST");
    const head = await bearer(workspaceId);
    const [file, pics, who] = await Promise.all([owned(sheet, SHEET_MIME, head, "SHEET_NOT_FOUND"), folder ? pictures(folder, head) : [], noted(workspaceId, auth)]);
    const { links, skipped } = await linked(who, folder, pics, head);
    // 판 = 읽는 모양(2 = 코디 탭도 읽음, 3 = 입은 그림도 이음, 4 = 사진마다 내용 지문 — 예전 판을 적어 둔 사람도 한 번은 다시 읽게) + 시트 고친 시각 + 그림 수 + 모든 그림·사진의 이름과 내용(더하기·빼기·바꾸기가 모두 다른 값).
    const stamp = `4|${file.time}|${pics.length}|${await short([...pics.map((f) => `${f.id} ${f.v} ${f.at} ${f.name}`), ...links.map((f) => `${f.id} ${f.v || ""} ${f.now || ""}`), ...skipped.map((id) => `${id} ?`)])}`.slice(0, 90);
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
    return json({ stamp, rows: tab.rows, over: tab.over, pics, links, outfits });
  }

  async function picture(workspaceId: string, auth: string, q: URLSearchParams) {
    const note = q.get("note_id") || "", which = q.get("which") || "", want = q.get("file_id") || "", size = q.get("size") || "small";
    if (!UUID.test(note) || !DRIVE_ID.test(want) || !(WHICH.includes(which) || Object.hasOwn(PLAIN, which)) || (size !== "small" && size !== "large")) throw new Fail(400, "BAD_REQUEST");
    const p = new URLSearchParams({ id: `eq.${note}`, workspace_id: `eq.${workspaceId}`, kind: "eq.note", select: `id,sheet:metadata->wardrobe->${PLAIN[which] ? "plain" : "sheet"}`, limit: "1" });
    const res = await call(`${SB}/rest/v1/app_notes?${p}`, { apikey: ANON, Authorization: auth }, "NOTE_READ_FAILED");
    const rows = res.ok ? await res.json().catch(() => null) : null;
    if (!Array.isArray(rows)) throw new Fail(502, "NOTE_READ_FAILED");
    const kept = rows[0]?.sheet, has = PLAIN[which] ? Object.values(kept?.[PLAIN[which]] ?? {}).some((f) => (f as { id?: unknown } | null)?.id === want) : kept?.[which] === want;
    if (rows[0]?.id !== note || !has) throw new Fail(404, "PICTURE_NOT_FOUND");
    const exact = q.get("exact") === "1", v = q.get("v") || "";
    if (v && !/^[a-z0-9]{1,40}$/.test(v)) throw new Fail(400, "BAD_REQUEST");
    const tell = (body: BodyInit | null, type: string, sure: boolean) => new Response(body, { headers: { ...cors, "Content-Type": type, "X-Content-Type-Options": "nosniff", "Access-Control-Expose-Headers": "X-Photo-Exact",
      "X-Photo-Exact": sure ? "1" : "0", "Cache-Control": sure && v ? "private, max-age=2592000, immutable" : "no-store" } }); // 지문이 주소에 든 그림은 내용이 바뀌지 않는다
    try {
      if (exact && deps.original) {
        const got = await deps.original(want, workspaceId);
        if (got) return tell(got.body, got.type, !v || md5Short(got.md5) === v);
        const small = await deps.photo(want, "image/png", size, workspaceId, which !== "photo");
        return tell(small.body, small.headers.get("Content-Type") || "image/jpeg", false);
      }
      return await deps.photo(want, "image/png", size, workspaceId, which !== "photo"); }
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
      if (action === "read") return await read(workspaceId, auth, q);
      if (action === "picture") return await picture(workspaceId, auth, q);
      throw new Fail(400, "BAD_REQUEST");
    } catch (e) {
      const f = e instanceof Fail ? e : new Fail(500, "INTERNAL");
      log(f.code);
      return json({ ok: false, error: f.code }, f.status);
    }
  };
}
