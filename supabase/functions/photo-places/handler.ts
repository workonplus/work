// photo-places: 사진 장소별 보기(세계 지도, 이슈 #5455, 설계 docs/design/photo-more-features.md 4절)의 서버 문 하나.
//
// 동작 둘:
// - config: 지도 그리기용 브라우저 열쇠를 로그인한 운영자에게만 준다. 열쇠가 없으면 {on:false}('아직 켜지 않음') — 화면은 목록만 보인다.
// - name {cells}: 장소 칸(약 150m)의 이름. DB가 '아직 모르는 칸'만 골라 하루 몫에서 먼저 뺀 뒤(한 번 20칸·하루 200칸, 서버가 셈) 구글 Geocoding v4로 칸 가운데만 묻고,
//   받은 이름을 DB에 넣고 돌려준다. 열쇠가 없으면 {on:false}이고 세지 않는다.
//
// 누가(verify_jwt=true + 함수 코드에서 다시 확인, plant-info와 같은 방식):
// - Authorization: Bearer <사용자 로그인>을 Auth 서버로 확인한다. 위임 열쇠(AI 연결 열쇠)는 401.
// - 서버 허용 표 기능 full_app이 있는 작업공간만(app_my_features, 인자 없이 로그인으로만 답). 없음·읽기 실패는 403(닫힌 쪽).
//   이름 셈·넣기 DB 함수도 주인 + full_app을 다시 본다(app_photo_place_names_take·put). 화면이 보낸 작업공간 값은 받지 않는다.
// - DB는 모두 그 사람의 로그인 토큰으로 닿는다(서버 키 없음).
// 바깥으로 나가는 것: 칸 가운데 좌표뿐(사진 번호·이름·그림·한 장 한 장의 좌표 없음). 서버 열쇠는 머리글(X-Goog-Api-Key)로만 보내고 주소·답·로그에 싣지 않는다.
// 로그·응답: 코드와 숫자만. 칸·좌표·이름·열쇠·오류 원문은 싣지 않는다.
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { readBoundedJson } from "../_shared/bounded-json.mjs";
import { CELL_RE, cellCenter, placeName, placeRequest } from "./model.mjs";

export const BROWSER_KEY = "MAPS_BROWSER_KEY";
export const GEOCODE_KEY = "MAPS_GEOCODE_KEY";
export const MAP_ID = "MAPS_MAP_ID";
export const GEOCODE_URL = "https://geocode.googleapis.com/v4/geocode/location/";
export const GEOCODE_FIELDS = "results.addressComponents";
export const LANES = 5;
export const GEOCODE_TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 1024;
const KEY_RE = /^[A-Za-z0-9_-]{10,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Env = (name: string) => string | undefined;
type Log = (code: string, detail?: Record<string, number>) => void;
export type PhotoPlacesDeps = { env: Env; fetch?: typeof fetch; log?: Log };

const cors = { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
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
const drop = async (r: Response) => { try { await r.body?.cancel(); } catch { /* ignore */ } };
type Ctx = { sb: string; anon: string; token: string; doFetch: typeof fetch };

// 닿는 DB 함수는 셋뿐이다.
async function rpc(ctx: Ctx, fn: "app_my_features" | "app_photo_place_names_take" | "app_photo_place_names_put", args: Record<string, unknown>): Promise<unknown> {
  const r = await ctx.doFetch(`${ctx.sb}/rest/v1/rpc/${fn}`, {
    method: "POST", body: JSON.stringify(args), signal: AbortSignal.timeout(15000),
    headers: { apikey: ctx.anon, Authorization: `Bearer ${ctx.token}`, Accept: "application/json", "Content-Type": "application/json" },
  });
  if (!r.ok) {
    await drop(r);
    throw r.status === 401 || r.status === 403 ? new Fail(403, "feature_off") : new Fail(503, "places_unavailable");
  }
  return await readBoundedJson(r, { maxBytes: 64 * 1024 });
}

async function authenticate(req: Request, sb: string, anon: string, doFetch: typeof fetch): Promise<string> {
  const match = (req.headers.get("Authorization") || "").match(/^Bearer\s+([A-Za-z0-9._-]{1,4096})$/);
  if (!match) throw new Fail(401, "session_required");
  let r: Response;
  try { r = await doFetch(`${sb}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${match[1]}` }, signal: AbortSignal.timeout(10000) }); }
  catch { throw new Fail(503, "auth_unavailable"); }
  if (!r.ok) { await drop(r); throw [400, 401, 403, 404].includes(r.status) ? new Fail(401, "session_required") : new Fail(503, "auth_unavailable"); }
  let user: unknown;
  try { user = await readBoundedJson(r, { maxBytes: 64 * 1024 }); } catch { throw new Fail(503, "auth_unavailable"); }
  const id = (user as { id?: unknown })?.id;
  if (typeof id !== "string" || !UUID.test(id) || isDelegatedToken(match[1])) throw new Fail(401, "session_required");
  return match[1];
}

async function fullOn(ctx: Ctx): Promise<boolean> {
  let v: unknown;
  try { v = await rpc(ctx, "app_my_features", {}); } catch { return false; }
  return Array.isArray(v) && v.every((x) => typeof x === "string") && v.includes("full_app");
}

// 한 칸 묻기. 이름(''=이름 없는 곳) 또는 null(못 받음). stop = 열쇠·한도 문제라 남은 칸도 묻지 않는다.
async function askName(doFetch: typeof fetch, key: string, cell: string): Promise<{ name: string | null; stop: boolean }> {
  const at = cellCenter(cell);
  if (!at) return { name: null, stop: false };
  try {
    const r = await doFetch(`${GEOCODE_URL}${at.lat},${at.lon}?languageCode=ko`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": GEOCODE_FIELDS, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
    });
    if (!r.ok) { await drop(r); return { name: null, stop: [400, 401, 403, 429].includes(r.status) }; }
    return { name: placeName(await readBoundedJson(r, { maxBytes: 256 * 1024 })), stop: false };
  } catch { return { name: null, stop: false }; }
}

export function createPhotoPlacesHandler(deps: PhotoPlacesDeps) {
  const doFetch = deps.fetch ?? fetch;
  const log: Log = deps.log ?? ((code, detail) => console.warn(JSON.stringify({ fn: "photo-places", code, ...(detail ?? {}) })));
  const secret = (name: string) => { const v = (deps.env(name) ?? "").trim(); return KEY_RE.test(v) ? v : ""; };
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      const sb = (deps.env("SUPABASE_URL") ?? "").replace(/\/+$/, ""), anon = deps.env("SUPABASE_ANON_KEY") ?? "";
      if (!sb || !anon) throw new Fail(503, "not_configured");
      // 로그인·운영자 기능 확인이 먼저다. 그 전에는 몸통을 읽지 않는다.
      const token = await authenticate(req, sb, anon, doFetch);
      if (req.method !== "POST") throw new Fail(405, "method_not_allowed");
      const ctx: Ctx = { sb, anon, token, doFetch };
      if (!await fullOn(ctx)) throw new Fail(403, "feature_off");
      if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) throw new Fail(413, "body_too_large");
      let body: unknown;
      try { body = await readBoundedJson(req, { maxBytes: MAX_BODY_BYTES }); } catch { throw new Fail(400, "invalid_request"); }
      const ask = placeRequest(body);
      if (!ask) throw new Fail(400, "invalid_request");
      const geoKey = secret(GEOCODE_KEY);
      if (ask.action === "config") {
        const key = secret(BROWSER_KEY);
        return json({ ok: true, on: !!key, names: !!geoKey, ...(key ? { key, map_id: secret(MAP_ID) || "DEMO_MAP_ID" } : {}) });
      }
      if (!geoKey) return json({ ok: true, on: false, names: [], left: 0 });
      const taken = await rpc(ctx, "app_photo_place_names_take", { p_cells: ask.cells }) as { cells?: unknown; left?: unknown };
      const cells = Array.isArray(taken?.cells) ? taken.cells.filter((c): c is string => typeof c === "string" && CELL_RE.test(c)).slice(0, ask.cells!.length) : [];
      const left = Number.isInteger(taken?.left) ? taken.left as number : 0;
      const names: [string, string][] = [];
      let failed = 0, stop = false;
      for (let i = 0; i < cells.length && !stop; i += LANES) {
        const part = cells.slice(i, i + LANES);
        const got = await Promise.all(part.map((c) => askName(doFetch, geoKey, c)));
        got.forEach((g, k) => { if (g.name === null) failed++; else names.push([part[k], g.name]); if (g.stop) stop = true; });
      }
      if (names.length) await rpc(ctx, "app_photo_place_names_put", { p_names: names });
      if (failed) log(stop ? "geocode_refused" : "geocode_failed", { failed });
      // stopped: 지도 서비스가 열쇠·한도로 거절했다(화면은 이번에 더 묻지 않는다).
      return json({ ok: true, on: true, names, left, stopped: stop });
    } catch (e) {
      const f = e instanceof Fail ? e : new Fail(500, "internal_error");
      if (f.status >= 500) log(f.code);
      return json({ ok: false, error: f.code }, f.status);
    }
  };
}
