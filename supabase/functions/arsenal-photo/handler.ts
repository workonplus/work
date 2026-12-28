// arsenal-photo: 아스날 화면이 보도·커뮤니티 등 제각각의 바깥 사진 주소를 대신 받아 오는 서버 입구(사용자 요청 2026-12-04).
// 왜 서버가: 화면이 사진 주소를 <img>로 바로 부르면 운영 CSP(img-src)에 막히고, CSP를 넓히면 앱 전체의 바깥 이미지 차단이 약해진다.
//   그래서 서버가 받아 이미지 바이트만 돌려주고 화면은 받은 바이트를 메모리에서 blob: 주소로 그린다. 사이트의 핫링크 차단(Referer 검사)도 서버에서 받으면 피한다.
// 하는 일은 하나: POST {url} → 사진 한 장의 바이트. 저장하지 않는다(DB·스토리지·로그에 사진 주소 전체·내용 없음 — 로그는 호스트와 결과 코드만).
//
// 누가(모두 서버에서, gdrive-photos·note-import와 같은 방식):
// ① Authorization: Bearer <사용자 로그인>을 Auth 서버(/auth/v1/user)로 확인(401, 위임 열쇠도 401).
// ② 그 사람이 owner인 작업공간 행이 정확히 하나(403).
// ③ 운영자 기능 키 'arsenal'(서버 허용 표, service role 함수 app_operator_feature_workspace)이 가리키는 작업공간이 ②와 같을 때만(403 feature_off).
//    화면이 보낸 사용자·작업공간 값은 쓰지 않는다(몸통은 {url} 하나뿐, 다른 키는 400). 일반 사용자에게 열린 프록시가 아니다.
// 바깥 요청 안전(주소 모양·이름 풀이·리다이렉트 재검사는 _shared/address-guard.ts, 읽기는 _shared/feed-fetch.ts — 새로 만들지 않고 그대로 쓴다):
// - https만 · 포트 443만 · 아이디/비밀번호 없음 · IP 숫자(10진·16진·IPv6)·localhost·내부 이름·Supabase 호스트 거절.
// - 요청 직전마다 이름을 풀어 하나라도 사설·루프백·링크로컬·메타데이터·예약 주소면 보내지 않는다. 리다이렉트는 3번, 매번 같은 검사.
// - 쿠키·Authorization·Referer 없음(공용 읽기 머리글은 User-Agent·Accept·Accept-Language뿐). User-Agent는 저장소 규칙(reader-headers.ts)대로
//   '브라우저 호환 꼴 + 우리 이름' — 특정 브라우저를 흉내 내지 않는다. Accept는 이미지 계열.
// - 전체 TOTAL_TIMEOUT_MS(8초), 크기 IMAGE_MAX_BYTES(8MB, 넘으면 중간에 끊고 413).
// - 응답 Content-Type이 jpeg·png·webp·gif·avif일 때만 통과(그 밖·SVG·HTML 415), 앞 바이트(매직 바이트)로 한 번 더 확인하고 둘이 같아야 한다.
// - 사용자별 분당 RATE_PER_MIN번, 사용자별 동시 MAX_PER_USER·함수 전체 동시 MAX_TOTAL(이 인스턴스 메모리 안, 저장 없음).
// robots.txt는 읽지 않는다: 로그인한 운영자가 자기 화면 한 장을 보려고 누를 때만 불리는 사람 요청이다(note-import의 skipRobots와 같은 근거, 예약·대량 호출 없음).
// 남는 위험: 이름 확인과 실제 연결 사이에 이름이 바뀌는 DNS 재바인딩은 이 확인으로 못 막는다(Edge fetch는 연결 주소를 고정할 수 없음, guard.ts와 같음).
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { makeFeedReader, type FeedLog } from "../_shared/feed-fetch.ts";
import { readBoundedJson } from "../_shared/bounded-json.mjs";
import { makeGuardedFetch, newGuardState, noteImportUrl, type GuardState, type Resolve } from "../_shared/address-guard.ts";

export type Env = (name: string) => string | undefined;
export type ArsenalPhotoDeps = {
  env: Env;
  resolve: Resolve;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: FeedLog;
  totalTimeoutMs?: number;
};

export const FEATURE = "arsenal";
export const USER_AGENT = "Mozilla/5.0 (compatible; WorkOnPlusReader/1.0; +https://github.com/workonplus/work/blob/main/docs/design/note-import-by-url.md)";
export const ROBOTS_AGENT = "WorkOnPlusReader";
export const ACCEPT_PHOTO = "image/jpeg,image/png,image/webp,image/avif,image/gif;q=0.9,*/*;q=0.1";
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const TOTAL_TIMEOUT_MS = 8000;
export const MAX_BODY_BYTES = 4096;
export const RATE_PER_MIN = 60;
export const MAX_PER_USER = 4;
export const MAX_TOTAL = 12;

export type PhotoMime = "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/avif";
const MIMES: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

// 앞 바이트로 사진 형식을 판정한다. 모르면 null(SVG 포함).
export function sniffPhoto(b: Uint8Array): PhotoMime | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  const text = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  if (b.length < 12) return null;
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (text(0, 4) === "GIF8") return "image/gif";
  if (text(0, 4) === "RIFF" && text(8, 4) === "WEBP") return "image/webp";
  if (text(4, 4) === "ftyp" && (text(8, 4) === "avif" || text(8, 4) === "avis")) return "image/avif";
  return null;
}
// 응답 Content-Type의 형식 부분만("image/jpeg; charset=…" → "image/jpeg"). 사진 5종이 아니면 null.
export function headerMime(v: string | null): PhotoMime | null {
  const m = (v ?? "").split(";")[0].trim().toLowerCase();
  return MIMES.has(m) ? m as PhotoMime : null;
}

const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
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
type Row = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---- DB(service role) — 이 함수가 닿는 곳 둘만: owner 행 읽기, 운영자 기능 작업공간 묻기 ---------------------------------------------
const PATHS = /^(?:app_workspace_members\?|rpc\/app_operator_feature_workspace$)/;
function makeDb(sb: string, key: string, doFetch: typeof fetch) {
  return async (method: string, path: string, body?: unknown): Promise<unknown> => {
    if (!PATHS.test(path)) throw new Fail(500, "internal_error");
    let r: Response;
    try {
      r = await doFetch(`${sb}/rest/v1/${path}`, {
        method, signal: AbortSignal.timeout(10000), body: body === undefined ? undefined : JSON.stringify(body),
        headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" },
      });
    } catch { throw new Fail(503, "store_unavailable"); }
    if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(503, "store_unavailable"); }
    try { return await readBoundedJson(r, { maxBytes: 256 * 1024 }); } catch { throw new Fail(503, "store_unavailable"); }
  };
}

async function authorize(sb: string, key: string, jwt: string, doFetch: typeof fetch, db: ReturnType<typeof makeDb>): Promise<{ userId: string }> {
  let r: Response;
  try { r = await doFetch(`${sb}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(10000) }); }
  catch { throw new Fail(503, "auth_unavailable"); }
  if (r.status >= 500) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(503, "auth_unavailable"); }
  let user: Row | null = null;
  try { user = await readBoundedJson(r, { maxBytes: 256 * 1024 }) as Row; } catch { user = null; }
  if (!r.ok || typeof user?.id !== "string" || !UUID.test(user.id)) throw new Fail(401, "unauthorized");
  if (isDelegatedToken(jwt)) throw new Fail(401, "unauthorized");
  const members = await db("GET", `app_workspace_members?user_id=eq.${user.id}&role=eq.owner&select=workspace_id`);
  const ws = Array.isArray(members) && members.length === 1 ? (members[0] as Row).workspace_id : null;
  if (typeof ws !== "string" || !UUID.test(ws)) throw new Fail(403, "forbidden");
  // 운영자 기능 키: 허용된 작업공간이 정확히 하나이고 그것이 부른 사람의 작업공간일 때만. 못 읽으면 닫힌 쪽(503).
  const feat = await db("POST", "rpc/app_operator_feature_workspace", { p_feature: FEATURE });
  if (typeof feat !== "string" || feat.toLowerCase() !== ws.toLowerCase()) throw new Fail(403, "feature_off");
  return { userId: user.id };
}

// 가져오기 실패 코드(공용 읽기) → 응답 상태·코드. 이름 풀이 결과(안쪽 주소로 풀림/못 풂)는 가르지 않는다.
export function failure(code: string, guard: GuardState, expired: boolean): { status: number; error: string } {
  if (guard.shape) return { status: 400, error: "url_blocked" };
  if (guard.private || guard.unresolved) return { status: 502, error: "unreachable" };
  if (guard.unavailable) return { status: 503, error: "lookup_unavailable" };
  if (expired || code === "timeout") return { status: 504, error: "timeout" };
  if (code === "too_large") return { status: 413, error: "too_large" };
  if (code === "url_outside" || code === "redirect_outside") return { status: 400, error: "url_blocked" };
  return { status: 502, error: "upstream_failed" };
}

export function createArsenalPhotoHandler(deps: ArsenalPhotoDeps) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log: FeedLog = deps.log ?? ((code, detail) => console.error(JSON.stringify({ fn: "arsenal-photo", code, ...(detail ?? {}) })));
  const totalMs = deps.totalTimeoutMs ?? TOTAL_TIMEOUT_MS;
  // 사용자별 분당 횟수(최근 60초 시각 목록)·동시 요청. 이 인스턴스 메모리뿐 — 저장하지 않는다.
  const recent = new Map<string, number[]>();
  const running = new Map<string, number>();
  let runningTotal = 0;
  function takeSlot(userId: string, nowMs: number) {
    const list = (recent.get(userId) ?? []).filter((t) => nowMs - t < 60000);
    if (list.length >= RATE_PER_MIN) { recent.set(userId, list); throw new Fail(429, "rate_limited"); }
    if ((running.get(userId) ?? 0) >= MAX_PER_USER || runningTotal >= MAX_TOTAL) throw new Fail(429, "busy");
    list.push(nowMs);
    recent.set(userId, list);
    running.set(userId, (running.get(userId) ?? 0) + 1);
    runningTotal++;
    if (recent.size > 500) for (const [k, v] of recent) if (!v.some((t) => nowMs - t < 60000)) recent.delete(k);
  }
  function freeSlot(userId: string) {
    const n = (running.get(userId) ?? 1) - 1;
    if (n <= 0) running.delete(userId); else running.set(userId, n);
    runningTotal = Math.max(0, runningTotal - 1);
  }
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const bearer = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(req.headers.get("authorization") ?? "");
      if (!bearer) throw new Fail(401, "unauthorized");
      if (req.method !== "POST") throw new Fail(405, "method_not_allowed");
      const sb = deps.env("SUPABASE_URL") ?? "", key = deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      if (!/^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(sb) || !key) throw new Fail(500, "server_config_missing");
      const db = makeDb(sb, key, doFetch);
      // 로그인·owner·기능 키 확인이 먼저다. 그 전에는 몸통을 읽지 않는다.
      const who = await authorize(sb, key, bearer[1], doFetch, db);

      if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) throw new Fail(413, "body_too_large");
      let body: unknown;
      try { body = await readBoundedJson(req, { maxBytes: MAX_BODY_BYTES }); } catch { throw new Fail(400, "invalid_body"); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Fail(400, "invalid_body");
      const keys = Object.keys(body as Row), raw = (body as Row).url;
      if (keys.length !== 1 || keys[0] !== "url" || typeof raw !== "string" || !raw.trim()) throw new Fail(400, "invalid_body");
      // 주소 모양이 규칙 밖이면 아무 데도 묻지 않고 끝낸다(이름 풀이·요청·횟수 없음).
      const start = noteImportUrl(raw);
      if (!start) { log("photo", { status: 400, error: "url_blocked" }); throw new Fail(400, "url_blocked"); }

      takeSlot(who.userId, now());
      const guard = newGuardState();
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), totalMs);
      const host = start.hostname;
      try {
        const reader = makeFeedReader({
          doFetch: makeGuardedFetch(doFetch, deps.resolve, guard, { stop: stop.signal }),
          sleep, log, now, userAgent: USER_AGENT, robotsAgent: ROBOTS_AGENT, gapMs: 0,
          allow: (next: string) => { const u = noteImportUrl(next); if (!u) guard.shape = true; return u; },
          skipRobots: true,
        });
        const got = reader.getBytes ? await reader.getBytes(start.href, ACCEPT_PHOTO, IMAGE_MAX_BYTES) : { ok: false as const, code: "network" };
        const stopped = guard.shape || guard.private || guard.unresolved || guard.unavailable;
        if (!got.ok || stopped) {
          const f = failure(got.ok ? "" : got.code, guard, stop.signal.aborted);
          log("photo", { host, status: f.status, error: f.error });
          throw new Fail(f.status, f.error);
        }
        const declared = headerMime(got.contentType), sniffed = sniffPhoto(got.bytes);
        // 응답 머리글이 사진 5종이고 바이트도 같은 사진일 때만(SVG·HTML을 사진인 척한 것은 415).
        if (!declared || !sniffed || declared !== sniffed) { log("photo", { host, status: 415, error: "unsupported_type" }); throw new Fail(415, "unsupported_type"); }
        log("photo", { host, status: 200 });
        return new Response(got.bytes, {
          status: 200,
          headers: {
            ...cors, "Content-Type": sniffed, "Content-Length": String(got.bytes.length), "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=86400", "Content-Security-Policy": "default-src 'none'; sandbox", "X-Robots-Tag": "noindex",
          },
        });
      } finally {
        clearTimeout(timer);
        freeSlot(who.userId);
      }
    } catch (e) {
      if (e instanceof Fail) {
        if (e.status >= 500) log("failed", { stage: e.code, status: e.status });
        return json({ error: e.code }, e.status);
      }
      log("internal_error");
      return json({ error: "internal_error" }, 500);
    }
  };
}
