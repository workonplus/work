// weather-feed: 옷장 [코디]가 쓰는 오늘 날씨를 하루 한 번 받아 표에 넣는 서버 입구(요청 #4756, 설계 docs/design/wardrobe-weather.md).
//
// 누가(verify_jwt=true + 함수 코드에서 다시 확인 — 방법·내용을 보기 전에 먼저):
// - Authorization: Bearer <사용자 로그인>을 Auth 서버(/auth/v1/user)로 확인한다. Claude 위임 열쇠는 거절한다.
// - 그 사람이 owner인 작업공간이 정확히 하나일 때만 받는다.
// 무엇을: POST(내용은 읽지 않음) → {region, fresh, days}. 지역은 그 사람 로그인으로 부른 DB 함수 app_weather_today가 정한다(요청 값 안 읽음).
//   - 오늘 이미 받은 격자면 바깥을 부르지 않고 그대로 돌려준다(격자마다 하루 한 번).
//   - 목록(grids.mjs)에 있는 격자만 바깥으로 나간다. 나가는 것은 5km 칸 가운데의 위도·경도뿐(사람 정보 없음).
//   - 사흘 예보를 검사해 표에 넣고(서버 키), 지난 날은 지운다.
// 자료: Open-Meteo(열쇠 없음, CC BY 4.0, 무료는 비상업만). 기상청으로 바꿀 때는 source 'kma'로 같은 표에 넣는다.
// 새 비밀값 없음. 로그·오류에는 코드만 싣는다(격자·지역·사람 없음).
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { GRIDS, placeOf } from "./grids.mjs";

export type WeatherRow = {
  grid: string; day: string; tmin: number; tmax: number; feel_min: number | null; pop: number | null; rain_mm: number | null;
  wind_max: number | null; sky: string; ptype: string; source: string; fetched_at: string;
};
export type WeatherDeps = {
  env: (name: string) => string | undefined;
  ownerWorkspace: (userId: string) => Promise<string | null>;
  save: (rows: WeatherRow[], today: string) => Promise<void>;
  fetch?: typeof fetch;
  now?: () => number;
  log?: (code: string) => void;
};
const FORECAST = "https://api.open-meteo.com/v1/forecast", TIMEOUT = 8000, MAX_BYTES = 64 * 1024, RETRY_MS = 60_000;
const DAILY = ["weather_code", "temperature_2m_max", "temperature_2m_min", "apparent_temperature_min", "precipitation_sum", "precipitation_probability_max", "wind_speed_10m_max"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, DAY = /^\d{4}-\d{2}-\d{2}$/;
const cors = { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
class Fail extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}
export const seoulDay = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

// 날씨 코드(WMO 4677) → 하늘·내리는 것.
export function wordsOf(code: number): { sky: string; ptype: string } {
  const snow = [71, 73, 75, 77, 85, 86].includes(code), both = [56, 57, 66, 67].includes(code), rain = (code >= 51 && code <= 65) || (code >= 80 && code <= 82) || code >= 95;
  return { sky: code <= 1 ? "맑음" : code === 2 ? "구름" : "흐림", ptype: both ? "비눈" : snow ? "눈" : rain ? "비" : "" };
}
// 바깥 답 → 표 줄. 모양·범위가 어긋난 날은 버리고, 오늘이 없으면 실패.
// deno-lint-ignore no-explicit-any
export function rowsOf(body: any, grid: string, now: number): WeatherRow[] {
  const d = body?.daily, days: unknown[] = Array.isArray(d?.time) ? d.time.slice(0, 3) : [], today = seoulDay(now);
  const num = (key: string, i: number, min: number, max: number) => { const v = d?.[key]?.[i]; return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 10) / 10 : null; };
  const rows = days.flatMap((day, i): WeatherRow[] => {
    const tmin = num("temperature_2m_min", i, -60, 60), tmax = num("temperature_2m_max", i, -60, 60), code = num("weather_code", i, 0, 99), pop = num("precipitation_probability_max", i, 0, 100);
    if (typeof day !== "string" || !DAY.test(day) || day < today || tmin === null || tmax === null || tmin > tmax || code === null) return [];
    return [{ grid, day, tmin, tmax, feel_min: num("apparent_temperature_min", i, -90, 70), pop: pop === null ? null : Math.round(pop), rain_mm: num("precipitation_sum", i, 0, 2000), wind_max: num("wind_speed_10m_max", i, 0, 200), ...wordsOf(code), source: "open_meteo", fetched_at: new Date(now).toISOString() }];
  });
  if (!rows.some((r) => r.day === today)) throw new Fail(502, "WEATHER_SHAPE");
  return rows;
}

export function createWeatherFeedHandler(deps: WeatherDeps) {
  const doFetch = deps.fetch ?? fetch, now = deps.now ?? (() => Date.now()), log = deps.log ?? ((code: string) => console.error(JSON.stringify({ fn: "weather-feed", code })));
  const SB = deps.env("SUPABASE_URL") || "", ANON = deps.env("SUPABASE_ANON_KEY") || "";
  const tried = new Map<string, number>(); // 격자 → 마지막으로 바깥을 부른 때. 실패가 이어져도 1분에 한 번만 나간다.

  async function call(url: string, init: RequestInit, code: string): Promise<Response> {
    try { return await doFetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT) }); }
    catch { throw new Fail(502, code); }
  }
  async function who(req: Request): Promise<string> {
    const auth = req.headers.get("Authorization") || "";
    if (!/^Bearer\s+\S+$/i.test(auth)) throw new Fail(401, "UNAUTHORIZED");
    if (!SB || !ANON) throw new Fail(500, "SERVER_CONFIG_MISSING");
    const res = await call(`${SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } }, "AUTH_UNAVAILABLE");
    if (res.status >= 500) throw new Fail(502, "AUTH_UNAVAILABLE");
    if (!res.ok) throw new Fail(401, "UNAUTHORIZED");
    const user = await res.json().catch(() => null), userId = typeof user?.id === "string" && UUID.test(user.id) ? user.id : null;
    if (!userId || isDelegatedToken(auth)) throw new Fail(401, "UNAUTHORIZED");
    const workspaceId = await deps.ownerWorkspace(userId).catch(() => null);
    if (!workspaceId || !UUID.test(workspaceId)) throw new Fail(403, "FORBIDDEN");
    return auth;
  }
  // 부른 사람의 로그인으로 읽는다(서버 키 아님) — 지역은 그 사람 것만.
  async function today(auth: string) {
    const res = await call(`${SB}/rest/v1/rpc/app_weather_today`, { method: "POST", headers: { apikey: ANON, Authorization: auth, "Content-Type": "application/json" }, body: "{}" }, "READ_FAILED");
    if (!res.ok) throw new Fail(502, "READ_FAILED");
    const got = await res.json().catch(() => null);
    if (!got || typeof got !== "object") throw new Fail(502, "READ_FAILED");
    return got as { region: string | null; fresh: boolean; days: unknown[] };
  }
  async function forecast(grid: string): Promise<WeatherRow[]> {
    const at = placeOf(grid)!, q = new URLSearchParams({ latitude: String(at.lat), longitude: String(at.lon), daily: DAILY.join(","), wind_speed_unit: "ms", timezone: "Asia/Seoul", forecast_days: "3" });
    const res = await call(`${FORECAST}?${q}`, { headers: { Accept: "application/json" } }, "WEATHER_UNAVAILABLE");
    if (!res.ok) { await res.body?.cancel(); throw new Fail(502, "WEATHER_UNAVAILABLE"); }
    const text = await res.text().catch(() => ""); if (!text || text.length > MAX_BYTES) throw new Fail(502, "WEATHER_SHAPE");
    let body; try { body = JSON.parse(text); } catch { throw new Fail(502, "WEATHER_SHAPE"); }
    return rowsOf(body, grid, now());
  }

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const auth = await who(req);
      if (req.method !== "POST") throw new Fail(405, "METHOD_NOT_ALLOWED");
      const got = await today(auth), grid = typeof got.region === "string" ? got.region.split(" ")[0] : "";
      if (got.fresh === true || !GRIDS.has(grid)) return json(got);
      if (now() - (tried.get(grid) ?? -RETRY_MS) < RETRY_MS) return json(got);
      tried.set(grid, now());
      const rows = await forecast(grid);
      try { await deps.save(rows, seoulDay(now())); } catch { throw new Fail(502, "SAVE_FAILED"); }
      return json(await today(auth));
    } catch (e) {
      const fail = e instanceof Fail ? e : new Fail(500, "SERVER_ERROR");
      if (fail.status >= 500) log(fail.code);
      return json({ ok: false, error: fail.code }, fail.status);
    }
  };
}
