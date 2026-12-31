// outside-feed: 바깥 성명 수집기(OUTSIDE-바깥성명 ③, 설계 docs/design/outside-statements.md 3.2~3.4·6절, DB migration 20261031230000).
//
// 입구 두 개(verify_jwt=false, 함수 코드가 막음 — collector-feed·drive-summary 예약과 같은 방식):
// - 예약 입구(`run_plan`·`run`·`probe`): `x-outside-feed-cron-secret` 헤더를 비밀값 OUTSIDE_FEED_CRON_SECRET(32자 이상)과 SHA-256 고정 길이 비교.
//   또는(NEWS-전면개편 P1c) 그 헤더 값의 SHA-256을 service role로 읽은 app_cron_keys('web2_feed_cron') 지문과 고정 길이 비교(_shared/cron-key.ts).
//   둘 중 하나 맞으면 통과. 지문 행이 없거나 표를 못 읽으면 지문 길만 실패한다.
//   비밀값이 없거나 짧거나 틀리면 401. 어느 작업공간에 넣을지는 서버가 app_outside_sources.enabled로 정한다(요청 값 안 받음).
//   `probe`(NEWS-전면개편 P2b, 설계 news-overhaul 4.4절): 단체 키 하나 → 목록 1쪽 + 최신 글 1개를 읽어 본문 추출 결과를 숫자·코드로만 돌려준다
//   (제목·주소·본문 없음, 저장 없음). 몸통 {}이면 카탈로그 키 목록만.
// - 화면 입구(`catalog`·`expand`·`read_now`·`translate`·`reread`): 사용자 로그인(Authorization)을 Auth 서버로 확인 + 그 사람이 작업공간 owner인지 서버에서 확인.
//   `read_now`(OUTSIDE-이름·바로읽기): 화면에서 단체를 켜면 그 단체 하나를 그 사람 작업공간에만 바로 한 번 읽는다. 단체 키 하나만 받고
//   (주소 없음), 그 작업공간에서 켜져 있어야 하며, 마지막으로 읽은 지 READ_NOW_COOLDOWN_MS 안이면 다시 읽지 않고, 사람마다 하루
//   READ_NOW_DAILY_PER_USER번까지. 읽는 일은 예약 입구와 같은 runSource(허용 호스트·robots·크기 상한 그대로)다.
//   `translate`(S52-36 NEWS-바깥소식번역): 그 사람 작업공간의 영어 소식 하나(글 id만)의 저장 본문 블록(app_outside_article_bodies)을 한국어로 옮겨
//   app_outside_articles.body_ko에 저장한다(줄 수를 맞춘 글자, 한 번 번역하면 저장본). 엔진·규칙은 news-feed translate와 공용(_shared/feed-translate.ts:
//   Google 번역 → 실패하면 AI). 하루 한도·AI 월 한도는 뉴스 [번역]과 같은 app_news_days(translate_n·토큰, _shared/news-days.ts)로 함께 센다.
//   `reread`(S68-43): 글 하나(글 id만)의 본문이 실패·없음이면 글 쪽을 한 번 다시 읽어 본문 줄만 고친다(robots.txt 없이, 하루 fetch_n REREAD_DAILY번).
//   두 입구의 열쇠가 함께 오거나, 다른 기능의 비밀 헤더가 붙으면 401. 열쇠가 하나도 없으면 401.
// 읽는 주소: _shared/outside-catalog.ts 고정 목록의 허용 호스트만(요청 몸통·화면은 단체 키만 보냄 — SSRF 차단).
//   리다이렉트도 같은 단체 허용 호스트만, 응답 2MB·10초 상한, GET만. robots.txt를 먼저 읽고 막힌 경로는 건너뛴다(last_error='robots').
// 저장(2절 경계): 국내 글 = 제목·종류·시각·원문 주소·AI 한 문장 요약·본문 문장(2년 지난 글은 문장 없이). 외국 글 = 제목·한국어 제목·
//   한국어 요약·핵심 문장 3개까지(원문+번역). 수집 때는 전문 번역을 하지 않는다 — 사람이 [번역]을 누른 글만 body_ko(작업공간 소유자 비공개)에 저장.
//   본문 블록(NEWS-전면개편 P2b, D1): 국내·외국 글 모두 본문 문단·사진 주소·캡션을 app_outside_article_bodies에(카탈로그 extract=false 단체는 빼고).
// DB는 service role로 migration 20261031230000의 grant(네 표 select·insert·update·delete) 안에서만 쓴다. 다른 표는 owner 확인용
//   app_workspace_members 읽기, [번역] 하루 사용량 app_news_days(읽기·넣기·고치기)뿐이다.
//   NEWS-모두에게열기 E1b(설계 news-for-all.md 14절, D1b 20261115150000): 공용 글 app_outside_articles·공용 문장 app_outside_article_sentences·
//   공용 본문 app_outside_article_bodies(넣기·고치기). 글마다 한 번 모은다. 로그·응답에는 단계 코드·건수·단체 키만(제목·본문·주소 없음).
import { blocksWall, headerWall, pageWall, WALL_MAX_CHARS } from "../_shared/bot-wall.mjs";
import { looksLikeLoginPage } from "../_shared/login-page.ts";
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { allowedUrl, OUTSIDE_CATALOG, publicCatalog, sourceByKey, type OutsideSource } from "../_shared/outside-catalog.ts";
import { aiConfigFrom, callOpenAi, outputText, tokenCount, type Env, type Log } from "../_shared/openai-responses.ts";
import { FUNCTION_FEATURES, recordAiUsageEvent } from "../_shared/ai-features.mjs";
import { AI_REASONING_TOKEN_HEADROOM, AI_TONE_RULE, aiSaysNoMaterial, DEFAULT_AI_MODEL, DEFAULT_PRICE_IN_KRW_PER_MTOK, DEFAULT_PRICE_OUT_KRW_PER_MTOK } from "../_shared/ai-model.ts";
import { readBoundedJson } from "../_shared/bounded-json.mjs";
import { BROWSER_ACCEPT_FEED, BROWSER_ACCEPT_HTML, readerHeaders, readerUserAgent } from "../_shared/reader-headers.ts";
import { newsAllowed, newsWorkspace } from "../_shared/news-access.ts";
import { cronKeyMatches } from "../_shared/cron-key.ts";
import { bodyNumbers, bodyRow, extractBlocks, failedBody, readFailReason, ruleId, textBlocks, withPageJson, type Extracted, type ExtractRule } from "../_shared/feed-extract.ts";
import { makeUserReads, readSharedArticle } from "../_shared/shared-article.ts";
import { blocksText, googleKeyFrom, googleTitles, translateText, TRANSLATE_DAILY, TRANSLATE_INSTRUCTIONS, TRANSLATE_SCHEMA } from "../_shared/feed-translate.ts";
import { addDay, aiMonthStop, kstDay, takeDaily } from "../_shared/news-days.ts";
import { betterTitle, pageTitleFrom, tidySummary, tidyTitle } from "../_shared/outside-tidy.ts";
import { BODY_MAX_CHARS, cut, decodeBody, isUrlTitle, looksLikeBotCheck, NO_TITLE, oneLine, pageDate, parseFeed, parseListHtml, parseTelegram, robotsAllows, splitSentences, usableTitle, type ListItem, type ListStats } from "./parse.ts";

export type OutsideFeedDeps = { env: Env; fetch?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void>; log?: Log };

export const CRON_HEADER = "x-outside-feed-cron-secret";
export const SECRET_NAME = "OUTSIDE_FEED_CRON_SECRET";
export const SECRET_MIN_CHARS = 32;
const FOREIGN_SECRET_HEADERS = ["x-drive-summary-cron-secret", "x-collector-feed-secret", "x-collector-heartbeat-secret"];
// S68-49: 브라우저 호환 꼴(위장 없음 — _shared/reader-headers.ts). 이름(Web2OutsideFeed)은 robots 이름과 같다.
export const USER_AGENT = readerUserAgent("Web2OutsideFeed", "1.0", "https://github.com/workonplus/work/blob/main/docs/design/outside-statements.md");
export const ROBOTS_AGENT = "Web2OutsideFeed";
export const FETCH_MAX_BYTES = 2 * 1024 * 1024;
export const FETCH_TIMEOUT_MS = 10000;
export const MAX_REDIRECTS = 3;
export const LIST_LIMIT = 20;          // 목록에서 보는 글 수(첫 쪽)
export const MAX_NEW_PER_RUN = 8;      // 한 번 실행에 단체마다 새로 읽는 글 수(나머지는 다음 실행)
export const GAP_MS = 2000;            // 같은 사이트 요청 사이
export const RUN_BUDGET_MS = 100000;   // 한 번 실행 시간 예산(Edge 제한 안쪽)
export const OLD_DAYS = 730;           // 2년 지난 글은 문장 없이(Q7)
export const REDATE_PER_RUN = 5;       // 한 번 실행에 날짜 모르는 옛 글을 글 쪽에서 다시 읽는 수(목록에서 날짜를 찾은 것은 요청 없이 고침)
export const PRUNE_BATCH = 200;
export const HAVE_CHUNK = 30;          // 이미 있는 글 묻기: 한 번에 묻는 주소 수
export const OLDER_PER_RUN = 2;        // 예약 실행마다 더 읽는 지난 쪽 목록 수(카탈로그 older, S52-37)
export const OLDER_SLOT_MS = 8 * 3600000; // 지난 쪽 차례를 돌리는 칸(8시간): 예약 시각 08:07·13:07·18:07 KST(UTC 23·4·9시)는 서로 다른 칸이라 실행마다 다음 차례
// 이번 실행에 읽을 지난 쪽 목록(상태 저장 없이 시각으로 차례를 정함 — 한 바퀴 돌면 처음부터 다시: 그 사이 빠진 글도 다시 줍는다).
export function olderPick(source: OutsideSource, nowMs: number): string[] {
  const all = source.older ?? [];
  if (!all.length) return [];
  const slot = Math.floor(nowMs / OLDER_SLOT_MS);
  const n = Math.min(OLDER_PER_RUN, all.length);
  return Array.from({ length: n }, (_, k) => all[(((slot * n + k) % all.length) + all.length) % all.length]);
}
export const EXPAND_DAILY_PER_USER = 100;
export const READ_NOW_DAILY_PER_USER = 30;         // 바로 읽기: 사람마다 하루 횟수
export const READ_NOW_COOLDOWN_MS = 10 * 60000;    // 바로 읽기: 마지막으로 읽은 지 10분 안이면 다시 읽지 않음
export const READ_NOW_BUDGET_MS = 60000;           // 바로 읽기: 화면이 기다리는 요청이라 예약보다 짧게
export const READ_NOW_MAX_NEW = 5;                 // 바로 읽기: 새 글 상한(나머지는 다음 예약 실행)
export const MAX_BODY_BYTES = 4096;
export { TRANSLATE_DAILY }; // [번역] 하루 횟수(뉴스와 합계, _shared/feed-translate.ts)
export const MIN_BODY_CHARS = 60;                  // 이보다 짧은 본문은 본문이 없는 것으로 본다(글쓴이·등록일 줄만 뽑힌 경우 등) — AI에 보내지 않음
// robots.txt 예외(사용자 결정 11/01 16:49): 이 목록에 있고 카탈로그에도 robotsException이 적힌 단체만 robots.txt를 읽지 않는다.
// 지금은 공공운수노조(kptu, 사용자 결정 11/01 16:49)와 노동당(laborparty, 사용자 결정 11/01 21:08) 두 곳뿐이다.
// 늘리려면 사용자 결정 + 이 줄·카탈로그·시험을 함께 고치는 PR이 필요하다(시험이 ['kptu','laborparty']로 고정).
// 예외 단체는 예약 실행 때만 읽고(바로 읽기 없음) 목록 한 쪽 + 새 글만 읽는다(다른 단체와 같은 LIST_LIMIT·MAX_NEW_PER_RUN·GAP_MS).
export const ROBOTS_EXEMPT_KEYS: readonly string[] = Object.freeze(["kptu", "laborparty"]);
export const robotsExempt = (source: OutsideSource) => ROBOTS_EXEMPT_KEYS.includes(source.key) && typeof source.robotsException === "string" && source.robotsException.length > 0;
const OPENAI_URL = "https://api.openai.com/v1/responses";
const KEY_NAME = "WEB2_OPENAI_API_KEY";
const AI_TIMEOUT_MS = 45000;
const AI_RESPONSE_BYTES = 256 * 1024;
const AI_MATERIAL_CHARS = 12000;
const KEY_SENTENCE_MAX = 300;

const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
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

// SHA-256으로 같은 길이로 만든 뒤 끝까지 비교(collector-feed secretMatches와 같음).
export async function secretMatches(given: string | null, expected: string | undefined) {
  if (!expected || expected.length < SECRET_MIN_CHARS || !given || given.length > 4096) return false;
  const digest = (v: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  const aa = new Uint8Array(a), bb = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

const exactKeys = (o: Record<string, unknown>, required: string[], optional: string[] = []) => {
  const keys = Object.keys(o);
  return required.every((k) => keys.includes(k)) && keys.every((k) => required.includes(k) || optional.includes(k));
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const quoteIn = (values: string[]) => `(${values.map((v) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")})`;
const chars = (s: string) => [...s].length;

// ---- DB(service role, PostgREST) ------------------------------------------------------------------------------------

type Db = {
  get: (path: string) => Promise<Record<string, unknown>[]>;
  send: (method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown, prefer?: string) => Promise<Record<string, unknown>[]>;
};
function makeDb(sb: string, key: string, doFetch: typeof fetch): Db {
  const headers = (prefer?: string) => ({
    apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}),
  });
  async function call(method: string, path: string, body?: unknown, prefer?: string) {
    let r: Response;
    try {
      r = await doFetch(`${sb}/rest/v1/${path}`, { method, headers: headers(prefer), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    } catch {
      throw new Fail(503, "STORE_UNAVAILABLE");
    }
    if (!r.ok) {
      try { await r.body?.cancel(); } catch { /* ignore */ }
      throw new Fail(503, "STORE_UNAVAILABLE");
    }
    // 돌려받지 않는 쓰기(return=minimal·204)는 몸통이 비어 있다.
    if (r.status === 204 || (prefer ?? "").includes("return=minimal") || r.headers.get("content-length") === "0") {
      try { await r.body?.cancel(); } catch { /* ignore */ }
      return [];
    }
    let v: unknown;
    try { v = await readBoundedJson(r, { maxBytes: 4 * 1024 * 1024 }); } catch { throw new Fail(503, "STORE_UNAVAILABLE"); }
    // 읽기 전용 서버 함수(rpc/…)가 객체 하나를 돌려주면 한 줄로 감싼다(AI-사람별한도 app_workspace_ai_month). 그 밖의 답은 예전과 같다.
    return Array.isArray(v) ? v as Record<string, unknown>[] : (path.startsWith("rpc/") && v && typeof v === "object" ? [v as Record<string, unknown>] : []);
  }
  return { get: (p) => call("GET", p), send: (m, p, b, pr) => call(m, p, b, pr) };
}

// ---- 바깥 사이트 읽기(GET만, 카탈로그 호스트만) ------------------------------------------------------------------

export type Got = { ok: true; text: string; url: string } | { ok: false; code: string };
// opts.skipRobots(S68-43): 이미 받아 둔 글 한 쪽을 다시 읽을 때만(예약 robots 다시 읽기·화면 [원문 다시 가져오기]) robots.txt를 보지 않는다.
//   S68-25(사용자 결정 2026-11-22 '기사 원문 한 쪽은 robots.txt를 보지 않는다')와 같은 선택. 목록·피드·새 글 읽기는 지금처럼 robots를 지킨다(예외 단체 목록 그대로).
export type ReadOpts = { skipRobots?: boolean };
export type Reader = { get: (source: OutsideSource, url: string, wantFeed: boolean, opts?: ReadOpts) => Promise<Got> };

export function makeReader(doFetch: typeof fetch, sleep: (ms: number) => Promise<void>, log: Log): Reader {
  // origin → robots 글자(없으면 빈 글자). 못 읽으면 text=null + 까닭 code:
  //   robots_denied(401·403: 사이트가 우리 읽기를 거절 — 막힌 것으로 보고 읽지 않음),
  //   robots_unreachable(5xx·429·연결 실패·시간 초과: 일시 오류로 보고 이번 실행은 건너뜀. 기억은 실행 하나 안에서만이라 다음 예약 실행에 다시 읽는다).
  const robots = new Map<string, { text: string | null; code: string }>();
  let lastAt = 0;
  async function raw(url: URL, accept: string): Promise<{ res: Response | null; code?: string }> {
    // 같은 사이트 요청 사이 간격(GAP_MS). 한 실행은 단체 하나만 읽으므로 전체 간격으로 충분하다.
    const wait = lastAt + GAP_MS - Date.now();
    if (lastAt && wait > 0) await sleep(wait);
    lastAt = Date.now();
    try {
      const res = await doFetch(url.href, {
        method: "GET", redirect: "manual",
        headers: readerHeaders(USER_AGENT, accept),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      return { res };
    } catch (e) {
      const name = (e as { name?: string })?.name;
      return { res: null, code: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
    }
  }
  async function readCapped(res: Response): Promise<Uint8Array | null> {
    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > FETCH_MAX_BYTES) { try { await res.body?.cancel(); } catch { /* ignore */ } return null; }
    if (!res.body) return new Uint8Array();
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let n = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        n += value.byteLength;
        if (n > FETCH_MAX_BYTES) { try { await reader.cancel(); } catch { /* ignore */ } return null; }
        parts.push(value);
      }
    } catch {
      return null;
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.byteLength; }
    return out;
  }
  // 리다이렉트를 직접 따라가며 단계마다 허용 호스트를 다시 확인한다.
  async function follow(source: OutsideSource, start: URL, accept: string): Promise<{ ok: true; res: Response; url: URL } | { ok: false; code: string }> {
    let url = start;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const { res, code } = await raw(url, accept);
      if (!res) return { ok: false, code: code ?? "network" };
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        try { await res.body?.cancel(); } catch { /* ignore */ }
        let next: URL | null = null;
        try { next = loc ? allowedUrl(source, new URL(loc, url).href) : null; } catch { next = null; }
        if (!next) return { ok: false, code: "redirect_outside" };
        url = next;
        continue;
      }
      return { ok: true, res, url };
    }
    return { ok: false, code: "redirect_loop" };
  }
  async function robotsFor(source: OutsideSource, u: URL): Promise<{ text: string | null; code: string }> {
    const origin = `${u.protocol}//${u.host}`;
    if (robots.has(origin)) return robots.get(origin)!;
    let text: string | null = null, code = "robots_unreachable";
    const got = await follow(source, new URL("/robots.txt", origin), "text/plain");
    if (!got.ok) text = null;
    else if (got.res.status === 404 || got.res.status === 410) { try { await got.res.body?.cancel(); } catch { /* ignore */ } text = ""; }
    else if (!got.res.ok) {
      try { await got.res.body?.cancel(); } catch { /* ignore */ }
      if (got.res.status === 401 || got.res.status === 403) code = "robots_denied";
      log("robots_http", { source: source.key, status: got.res.status });
    } else {
      const b = await readCapped(got.res);
      text = b ? new TextDecoder("utf-8").decode(b) : null;
    }
    const out = { text, code };
    robots.set(origin, out);
    return out;
  }
  return {
    async get(source, rawUrl, wantFeed, opts) {
      const u = allowedUrl(source, rawUrl);
      if (!u) return { ok: false, code: "url_outside" };
      const exempt = robotsExempt(source) || (!wantFeed && opts?.skipRobots === true);
      const rb = exempt ? { text: "", code: "" } : await robotsFor(source, u);
      if (rb.text === null) return { ok: false, code: rb.code };
      if (!robotsAllows(rb.text, ROBOTS_AGENT, u.pathname + u.search)) return { ok: false, code: "robots" };
      const got = await follow(source, u, wantFeed ? BROWSER_ACCEPT_FEED : BROWSER_ACCEPT_HTML);
      if (!got.ok) return got;
      if (!exempt && got.url.href !== u.href && !robotsAllows((await robotsFor(source, got.url)).text ?? "User-agent: *\nDisallow: /", ROBOTS_AGENT, got.url.pathname + got.url.search)) {
        try { await got.res.body?.cancel(); } catch { /* ignore */ }
        return { ok: false, code: "robots" };
      }
      // 사이트가 머리말로 '확인 화면'이라고 밝힌 답(200이든 403·503이든)은 글로 읽지 않는다(풀지 않음, _shared/bot-wall.mjs).
      if (headerWall(got.res.headers)) {
        try { await got.res.body?.cancel(); } catch { /* ignore */ }
        return { ok: false, code: "bot_check" };
      }
      if (!got.res.ok) {
        try { await got.res.body?.cancel(); } catch { /* ignore */ }
        log("site_http", { source: source.key, status: got.res.status });
        return { ok: false, code: `http_${got.res.status}` };
      }
      const bytes = await readCapped(got.res);
      if (!bytes) return { ok: false, code: "too_large" };
      return { ok: true, text: decodeBody(bytes, got.res.headers.get("content-type")), url: got.url.href };
    },
  };
}

// ---- AI ------------------------------------------------------------------------------------------------------------

const KO_SUMMARY_INSTRUCTIONS = [
  "노동·진보 단체가 낸 성명·논평·보도자료 한 건을 받는다. 무엇에 대해 어떤 입장·요구인지 한국어 한 문장(120자 안쪽)으로 요약한다.",
  "본문에 없는 내용을 지어내지 않는다. 단체 이름·날짜는 본문에 있는 그대로 쓴다.",
  "본문이 비었거나 글쓴이·날짜뿐이라 요약할 재료가 없으면 summary를 빈 글자(\"\")로 둔다. '요약할 수 없음'·'본문이 없음' 같은 안내 문장을 쓰지 않는다.",
  AI_TONE_RULE,
].join("\n");
const KO_SUMMARY_SCHEMA = { type: "object", additionalProperties: false, required: ["summary"], properties: { summary: { type: "string" } } };
const EN_INSTRUCTIONS = [
  "영어권 노동·진보 매체 글 한 건을 받는다. 한국 노동조합 활동가가 읽을 소개를 만든다.",
  "title_ko: 제목의 한국어 번역(100자 안쪽). summary_ko: 글의 주장·근거를 한국어 3~5문장(600자 안쪽)으로 요약.",
  "key_sentences: 글에서 가장 중요한 문장 3개까지. orig는 본문에서 글자 그대로 따온 영어 문장(300자 안쪽, 고치거나 줄이지 않음), ko는 그 문장의 한국어 번역(300자 안쪽).",
  "글 전체를 번역하지 않는다. 본문에 없는 내용을 지어내지 않는다.",
  "재료가 제목·한두 줄 소개뿐이면 그 안에 있는 내용만 짧게 요약한다. 요약할 재료가 없으면 summary_ko를 빈 글자(\"\")로, key_sentences를 빈 목록으로 둔다. '요약할 수 없음'·'본문이 제공되지 않음' 같은 안내 문장을 쓰지 않는다.",
  AI_TONE_RULE,
].join("\n");
const EN_SCHEMA = {
  type: "object", additionalProperties: false, required: ["title_ko", "summary_ko", "key_sentences"],
  properties: {
    title_ko: { type: "string" }, summary_ko: { type: "string" },
    key_sentences: { type: "array", items: { type: "object", additionalProperties: false, required: ["orig", "ko"], properties: { orig: { type: "string" }, ko: { type: "string" } } } },
  },
};
const EXPAND_INSTRUCTIONS = [
  "노동조합 성명을 찾는 사람이 찾는 말 하나를 보낸다. 같은 뜻이거나 성명에서 같은 일을 가리킬 때 흔히 쓰는 한국어 표현 3~6개를 돌려준다.",
  "예: '구조조정' → '인력 감축', '정원 축소', '감원'. 원래 말은 넣지 않는다. 표현마다 1~30자, 설명·따옴표 없이 낱말만.",
].join("\n");
const EXPAND_SCHEMA = { type: "object", additionalProperties: false, required: ["terms"], properties: { terms: { type: "array", items: { type: "string" } } } };

type AiDeps = { doFetch: typeof fetch; sleep: (ms: number) => Promise<void>; log: Log; env: Env };
// opts(S52-36 [번역]만 씀): 시간·응답 크기 상한을 늘리고, 쓴 토큰 수를 onUsage로 알려 준다(월 한도 계산용, 숫자만).
type AskOpts = { timeoutMs?: number; maxBytes?: number; onUsage?: (u: { input: number; output: number; model: string }) => void };
async function askAi(deps: AiDeps, name: string, instructions: string, material: string, schema: unknown, maxOut: number, opts: AskOpts = {}): Promise<unknown | null> {
  const config = aiConfigFrom(deps.env, { keyName: KEY_NAME, model: DEFAULT_AI_MODEL, priceIn: DEFAULT_PRICE_IN_KRW_PER_MTOK, priceOut: DEFAULT_PRICE_OUT_KRW_PER_MTOK });
  if (!config) { deps.log("ai_not_configured"); return null; }
  const result = await callOpenAi({ doFetch: deps.doFetch, sleep: deps.sleep, log: deps.log }, config.key, {
    model: config.model, store: false, max_output_tokens: maxOut + AI_REASONING_TOKEN_HEADROOM,
    input: [{ role: "developer", content: instructions }, { role: "user", content: material }],
    text: { format: { type: "json_schema", name, strict: true, schema } },
  }, { url: OPENAI_URL, timeoutMs: opts.timeoutMs ?? AI_TIMEOUT_MS, retryDelayMs: 1000, maxResponseBytes: opts.maxBytes ?? AI_RESPONSE_BYTES });
  if (!result.ok) {
    deps.log("ai_failed", { stage: result.code });
    // 답을 받지 못했지만 OpenAI가 썼을 수 있는 호출(시간 초과·답 읽기 실패)은 추정으로 센다(ai-assist와 같은 셈).
    if (result.charged) opts.onUsage?.({ input: chars(instructions + material) * 2, output: maxOut + AI_REASONING_TOKEN_HEADROOM, model: config.model });
    return null;
  }
  opts.onUsage?.({ input: tokenCount(result.usage.input), output: tokenCount(result.usage.output), model: config.model });
  const text = opts.maxBytes ? outputText(result.raw, opts.maxBytes) : outputText(result.raw);
  if (!text) { deps.log("ai_failed", { stage: "ai_invalid_response" }); return null; }
  try { return JSON.parse(text); } catch { deps.log("ai_failed", { stage: "ai_invalid_json" }); return null; }
}

// S70-55 I-3: 사람이 누른 AI([번역]·찾는 말 넓히기)는 그 사람 작업공간 몫으로 기능별 표(app_ai_usage_events, 'news')에 1행.
// 숫자·모델 이름만, 실패는 로그만(응답을 막지 않음). 예약 수집의 요약·소개 AI는 News를 켠 단 하나의 작업공간
// (운영자, 서버 허용 표의 'outside' — newsWs) 몫으로 1행(runSource의 ask). 하루 숫자(app_news_days)에는 더하지 않아 [번역]·뉴스 월 상한은 그대로다.
const AI_FEATURE = FUNCTION_FEATURES["outside-feed"];
type DbSend = { send: (m: "POST" | "PATCH", p: string, b: unknown, prefer?: string) => Promise<unknown> };
async function recordAiEvent(db: DbSend, ws: string, nowMs: number, used: { input: number; output: number; model?: string }, log: Log) {
  if (!used.input && !used.output) return;
  await recordAiUsageEvent((row) => db.send("POST", "app_ai_usage_events", row, "return=minimal"),
    { workspaceId: ws, day: kstDay(nowMs), feature: AI_FEATURE, model: used.model, calls: 1, input: used.input, output: used.output },
    (code, detail) => log(code, detail));
}
const okText = (v: unknown, max: number) => typeof v === "string" && oneLine(v) !== "" && chars(oneLine(v)) <= max ? oneLine(v) : null;
// 요약 칸에는 요약만: '요약할 수 없음' 같은 안내 문장(aiSaysNoMaterial)은 요약이 아니므로 비운다(제목만 보임).
const summaryText = (v: unknown) => { const s = okText(v, 2000); return s && !aiSaysNoMaterial(s) ? s : null; };
export function readKoSummary(v: unknown): string | null {
  return v && typeof v === "object" ? summaryText((v as Record<string, unknown>).summary) : null;
}
// 외국 글 AI 답 확인: 핵심 문장 orig는 재료에 글자 그대로 있어야 한다(빈칸 차이만 허용). 300자 넘거나 없는 문장은 버린다.
// 답 모양이 틀리면 null(AI 실패 — 넣지 않고 다음 실행에 다시). 요약이 비었거나 안내 문장이면 summary_ko=null(제목만 넣음).
export function readEnIntro(v: unknown, material: string): { title_ko: string | null; summary_ko: string | null; key_sentences: { orig: string; ko: string }[] } | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.summary_ko !== "string") return null;
  const summary = summaryText(o.summary_ko);
  const flat = oneLine(material);
  const keys: { orig: string; ko: string }[] = [];
  for (const k of Array.isArray(o.key_sentences) ? o.key_sentences : []) {
    if (keys.length >= 3 || !k || typeof k !== "object") continue;
    const orig = okText((k as Record<string, unknown>).orig, KEY_SENTENCE_MAX), ko = okText((k as Record<string, unknown>).ko, KEY_SENTENCE_MAX);
    if (orig && ko && flat.includes(orig)) keys.push({ orig, ko });
  }
  return { title_ko: okText(o.title_ko, 500), summary_ko: summary, key_sentences: summary ? keys : [] };
}
export function readTerms(v: unknown, query: string): string[] | null {
  if (!v || typeof v !== "object" || !Array.isArray((v as Record<string, unknown>).terms)) return null;
  const seen = new Set([query.toLowerCase()]);
  const out: string[] = [];
  for (const t of (v as { terms: unknown[] }).terms) {
    const s = okText(t, 30);
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length >= 6) break;
  }
  return out;
}

// ---- 공용 글 한 벌(NEWS-모두에게열기 E1b, 설계 news-for-all.md 14절) ---------------------------------------------------
// 글 내용(제목·요약·핵심 문장·문장·본문 블록·본문 번역)은 공용 표 app_outside_articles(작업공간 칸 없음, url 전체 유일)에 한 번만 모은다(service role만 씀).
// C1(요청 #3646): 작업공간별 옛 표(app_outside_posts·app_outside_sentences·app_feed_bodies)와 옛 id 지도에는 더 읽지도 쓰지도 않는다.
//   공용 표를 읽거나 쓰지 못하면 그 단체는 실패(503)로 끝나고 다음 예약이 다시 한다(같은 글을 두 번 AI에 보내지 않게 — 있는 글 확인이 먼저).
type Row = Record<string, unknown>;
export const SHARED_SELECT = "id,url,source_key,kind,lang,title,title_ko,author,published_at,summary_ko,key_sentences,has_body,body_ko";
const SHARED_POST_KEYS = ["source_key", "kind", "lang", "title", "title_ko", "author", "url", "published_at", "summary_ko", "key_sentences", "has_body", "body_ko"] as const;
export async function sharedByUrl(db: Db, urls: string[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  const uniq = [...new Set(urls)];
  for (let i = 0; i < uniq.length; i += HAVE_CHUNK) {
    for (const r of await db.get(`app_outside_articles?url=in.${encodeURIComponent(quoteIn(uniq.slice(i, i + HAVE_CHUNK)))}&select=id,url,title,summary_ko`)) {
      if (typeof r.url === "string" && typeof r.id === "string" && UUID.test(r.id)) out.set(r.url, r);
    }
  }
  return out;
}
// 공용 글 한 줄 넣기(없을 때만). 돌려줌: 새로 넣은 글 id, 그새 다른 실행이 넣었으면 null.
async function insertShared(db: Db, post: Row): Promise<string | null> {
  const row: Row = { id: crypto.randomUUID() };
  for (const k of SHARED_POST_KEYS) if (post[k] !== undefined) row[k] = post[k];
  const got = await db.send("POST", "app_outside_articles?on_conflict=url&select=id", row, "return=representation,resolution=ignore-duplicates");
  return typeof got[0]?.id === "string" && UUID.test(got[0].id) ? got[0].id : null;
}
async function saveSharedSentences(db: Db, log: Log, articleId: string, sentences: string[]) {
  if (!sentences.length) return;
  try {
    await db.send("POST", "app_outside_article_sentences?on_conflict=article_id,idx", sentences.map((text, idx) => ({ article_id: articleId, idx, text })),
      "return=minimal,resolution=ignore-duplicates");
  } catch {
    log("shared_sentences_failed");
    try { await db.send("PATCH", `app_outside_articles?id=eq.${articleId}`, { has_body: false }, "return=minimal"); } catch { /* 다음 실행 */ }
  }
}
// 공용 본문 블록(글마다 하나). merge: 새 결과로 고침(다시 뽑기의 ok 결과), 아니면 없을 때만.
async function saveSharedBody(db: Db, log: Log, source: OutsideSource, articleId: string, ex: Extracted, nowIso: string, merge = false) {
  if (source.extract === false) return;
  const { workspace_id: _w, outside_post_id: _o, news_item_id: _n, ...body } = bodyRow(ex, { workspace_id: "" }, nowIso);
  try {
    // S68-49: 손으로 넣은 본문(manual@1)은 읽은 결과로 덮지 않는다(손 본문 고치기는 hand_body만).
    if (merge && isHandRow((await db.get(`app_outside_article_bodies?article_id=eq.${articleId}&select=rule&limit=1`))[0])) { log("hand_body_kept"); return; }
    await db.send("POST", "app_outside_article_bodies?on_conflict=article_id", { article_id: articleId, ...body, updated_at: nowIso },
      `return=minimal,resolution=${merge ? "merge-duplicates" : "ignore-duplicates"}`);
  } catch { log("shared_body_failed", { source: source.key }); }
}
// ---- 예약 실행 ------------------------------------------------------------------------------------------------------


// 2년 지난 국내 글의 문장 행을 지우고 has_body=false(제목·요약은 남김, Q7). 한 번에 PRUNE_BATCH건.
async function pruneOld(db: Db, nowMs: number): Promise<number> {
  const cutoff = new Date(nowMs - OLD_DAYS * 86400000).toISOString();
  const old = await db.get(`app_outside_articles?has_body=is.true&lang=eq.ko&or=(published_at.lt.${encodeURIComponent(cutoff)},and(published_at.is.null,fetched_at.lt.${encodeURIComponent(cutoff)}))&select=id&limit=${PRUNE_BATCH}`);
  const ids = old.map((r) => r.id).filter((id): id is string => typeof id === "string" && UUID.test(id));
  if (!ids.length) return 0;
  await db.send("DELETE", `app_outside_article_sentences?article_id=in.(${ids.join(",")})`);
  await db.send("PATCH", `app_outside_articles?id=in.(${ids.join(",")})`, { has_body: false });
  return ids.length;
}

async function runPlan(db: Db, nowMs: number, log: Log, newsWs: string | null) {
  let pruned = 0;
  try { pruned = await pruneOld(db, nowMs); } catch { log("prune_failed"); }
  // NEWS-운영자만(S63-03, _shared/news-access.ts): 'outside' 키 작업공간이 켠 단체만 읽는다(키가 없는 곳의 켬 줄은 지우지 않고 건너뜀).
  const rows = newsWs ? await db.get(`app_outside_sources?enabled=is.true&workspace_id=eq.${newsWs}&select=source_key`) : [];
  const on = new Set(rows.map((r) => r.source_key));
  return { ok: true, sources: OUTSIDE_CATALOG.filter((s) => on.has(s.key)).map((s) => s.key), pruned };
}

type RunOut = { ok: true; source: string; status: string; workspaces: number; listed: number; fresh: number; inserted: number; skipped: number; deferred: number; refilled: number; redated?: number; titled?: number };

async function markSources(db: Db, key: string, workspaces: string[], error: string | null, nowIso: string) {
  const body = error ? { last_error: error, updated_at: nowIso } : { last_ok_at: nowIso, last_error: null, updated_at: nowIso };
  await db.send("PATCH", `app_outside_sources?source_key=eq.${key}&workspace_id=in.(${workspaces.join(",")})`, body);
}

// newsWs: 'outside' 키 작업공간(NEWS-운영자만, 없으면 null = 아무 곳에도 넣지 않음).
type RunLimits = { newsWs: string | null; onlyWorkspace?: string; budgetMs?: number; maxNew?: number };

// onlyWorkspace: 바로 읽기는 요청한 사람 작업공간(서버가 owner로 확인한 값)에만 넣는다. 예약 실행은 켠 작업공간 모두.
// 이미 들어온 '날짜 모름' 글(published_at 비어 있음) 날짜 채우기(S50-1). 목록에서 날짜가 읽힌 글은 요청 없이, 나머지는 글 쪽을 REDATE_PER_RUN건까지 다시 읽는다.
// 날짜를 끝내 못 찾는 글이 같은 자리를 막지 않게 한 시간마다 읽을 묶음을 돌린다. 다른 칸(제목·요약·본문)은 건드리지 않고 published_at만, 아직 비어 있는 행에만 쓴다.
async function redateUndated(db: Db, reader: Reader, source: OutsideSource, items: ListItem[], tried: Map<string, string | null>, nowMs: number, startMs: number, budget: number, clock: () => number): Promise<number> {
  if (source.mode === "telegram") return 0;
  const rows = await db.get(`app_outside_articles?source_key=eq.${source.key}&published_at=is.null&select=url,title&order=fetched_at.desc&limit=120`);
  const byUrl = new Map<string, string>();
  for (const r of rows) if (typeof r.url === "string" && !byUrl.has(r.url)) byUrl.set(r.url, typeof r.title === "string" ? r.title : "");
  if (!byUrl.size) return 0;
  const listed = new Map<string, string | null>(items.map((i) => [i.url, i.published_at ?? tried.get(i.url) ?? null] as const)); // 목록 날짜, 없으면 이번 실행에서 글 쪽을 읽다 찾은 날짜
  const urls = [...byUrl.keys()];
  const fromList = urls.filter((u) => listed.get(u));
  const rest = urls.filter((u) => !listed.get(u) && !tried.has(u)); // 이번 실행에서 이미 글 쪽을 읽은 글은 다시 읽지 않는다
  const chunks = Math.max(1, Math.ceil(rest.length / REDATE_PER_RUN));
  const pick = rest.slice((Math.floor(nowMs / 3600000) % chunks) * REDATE_PER_RUN).slice(0, REDATE_PER_RUN);
  let n = 0;
  const patch = async (url: string, at: string) => {
    await db.send("PATCH", `app_outside_articles?source_key=eq.${source.key}&url=eq.${encodeURIComponent(url)}&published_at=is.null`, { published_at: at }, "return=minimal");
    n++;
  };
  for (const u of fromList) await patch(u, listed.get(u)!);
  for (const u of pick) {
    if (clock() - startMs > budget) break;
    const page = await reader.get(source, u, false);
    if (!page.ok) continue;
    const at = pageDate(page.text, byUrl.get(u) ?? "", nowMs, source.bodyClass);
    if (at) await patch(u, at);
  }
  return n;
}

// ---- 본문 블록(NEWS-전면개편 P2b): 한 번 뽑아 화면 블록·문장 표·AI 재료에 함께 ------------------------------------------

export const ruleOf = (source: OutsideSource): ExtractRule => source.extract || { version: 1 };
// 글 하나의 본문 추출. page: 글 쪽을 읽었으면 그 글자·최종 주소, 못 읽었으면 실패 코드. 글 쪽을 읽지 않았으면(텔레그램·피드 본문) null.
export function postBody(source: OutsideSource, it: ListItem, page: { ok: true; text: string; url: string } | { ok: false; code: string } | null): Extracted {
  const rule = ruleOf(source);
  if (source.mode === "telegram") return textBlocks(it.content ?? "", { key: source.key, rule, minChars: MIN_BODY_CHARS, photos: it.photos });
  if (!page) {
    if (it.content && chars(it.content) >= 200) {
      if (it.contentHtml) {
        const ex = extractBlocks({ html: it.contentHtml, base: it.url, title: it.title, key: source.key, rule, minChars: MIN_BODY_CHARS, fragment: true });
        if (ex.state !== "failed") return ex;
      }
      return textBlocks(it.content, { key: source.key, rule, minChars: MIN_BODY_CHARS });
    }
    return failedBody("no_body", null);
  }
  if (!page.ok) return failedBody(readFailReason(page.code), null);
  const wall = pageWall(page.text, page.url);
  if (wall === "bot") return failedBody("bot_check", null);
  if (wall === "consent") return failedBody("no_body", null);
  const title = betterTitle(it.title, pageTitleFrom(page.text), source.name) ?? it.title;
  // S69-06: 본문 태그에서 못 뽑거나 짧으면 페이지 안 공개 구조화 본문(뉴스와 같은 공용 판정 withPageJson).
  // 자바스크립트를 켜라는 안내뿐인 껍데기에서 뽑힌 글·로그인 화면의 글은 본문이 아니다.
  const tagEx = wall === "js" ? failedBody("no_body", null)
    : extractBlocks({ html: page.text, base: page.url, title, key: source.key, rule, body: source.bodyClass, minChars: MIN_BODY_CHARS });
  if (looksLikeLoginPage(page.text, page.url, tagEx.state === "ok")) return failedBody("no_body", null);
  return withPageJson(tagEx, page.text, { key: source.key, rule, minChars: MIN_BODY_CHARS });
}

// 다시 뽑기(NEWS-전면개편 P2c, S51-15 — 예약 입구 action=refill, 몸통 {source}): 최근 REFILL_DAYS일 글 가운데 블록 줄이 없거나,
// 까닭이 timeout(사이트가 잠깐 안 닿음·robots를 못 읽음)이거나, state≠ok이고 규칙 판이 지금 카탈로그 판과 다른 것을 새 것부터 주소 REFILL_PER_SOURCE개까지
// 글 쪽을 다시 읽어 블록 줄만 고친다(merge, 지우지 않음). 2년 지난 글·텔레그램(목록 글이 본문)·extract=false 단체는 하지 않는다.
// 문장 표·요약은 건드리지 않는다(화면 '원문 전체'는 블록 줄을 읽음). 제목은 줄임표로 잘린 것만 글 쪽 제목으로 고친다(S67-19, refillTitle). 못 읽은 줄에도 규칙 이름을 적어 같은 판의 영구 실패를 매번 고르지 않는다.
// S61-44(NEWS-원문표기깨짐2 옛 글): state=ok여도 적힌 판(키@판)이 지금 판과 다르면 다시 뽑는다 — 추출·글자 규칙을 고치고 카탈로그 판을 올리면 옛 글도 고쳐진다.
//   판이 비어 있는(null) ok 줄은 고르지 않는다(판 칸 이전 줄을 한꺼번에 다시 읽지 않게). 옛 ok 줄은 새로 뽑은 것도 ok일 때만 덮는다(못 읽으면 그대로 둠).
// robots 예외 단체(공공운수노조·노동당): 하루 3번 새 글만 읽는다는 결정(11/01, 부하 최소)은 그대로 두고, 사용자 결정 11/13 17:59(A안)에 따라
//   '판이 오른 글'만 한 번 다시 읽는다 — 블록 없음·timeout 줄은 고르지 않고, 한 번 부를 때 ROBOTS_EXEMPT_REFILL_MAX개까지, 요청 사이 ROBOTS_EXEMPT_REFILL_GAP_MS.
//   다시 뽑힌 줄에는 지금 판이 적히므로 같은 글을 두 번 읽지 않는다(못 읽어 그대로 둔 줄만 다음 부르기에 다시 고름).
export const REFILL_DAYS = 30;
export const REFILL_PER_SOURCE = 20;
export const REFILL_SCAN = 1000;
export const ROBOTS_EXEMPT_REFILL_MAX = 10;
export const ROBOTS_EXEMPT_REFILL_GAP_MS = 5000;
export function needsRefill(body: Record<string, unknown> | null | undefined, current: string | null): boolean {
  if (!body) return true;
  if (body.reason === "timeout") return true;
  if (body.state === "ok") return ruleBumped(body, current);
  return body.rule !== current;
}
// 적힌 판이 있고 지금 판과 다른가(판이 오른 글).
export function ruleBumped(body: Record<string, unknown> | null | undefined, current: string | null): boolean {
  return !!body && typeof body.rule === "string" && body.rule !== "" && current !== null && body.rule !== current;
}
// 다시 뽑기의 제목 고치기(S67-19): 줄임표로 잘린 저장 제목 + 글 쪽 HTML → 고칠 제목(새로 넣을 때와 같은 정돈) 또는 null(고칠 것 없음).
export function refillTitle(source: OutsideSource, stored: string, pageHtml: string): string | null {
  if (!/(…|\.{3})\s*$/.test(stored)) return null;
  const better = betterTitle(stored, pageTitleFrom(pageHtml), source.name);
  if (!better) return null;
  const t = tidyTitle(better, source.name, { split: source.lang === "ko" }).title;
  return t && usableTitle(t) && t !== stored ? t : null;
}
const embedOne = (v: unknown): Record<string, unknown> | null =>
  Array.isArray(v) ? (v[0] as Record<string, unknown> | undefined) ?? null : v && typeof v === "object" ? v as Record<string, unknown> : null;
// 그 단체의 최근 글 + 본문 블록 줄(다시 뽑기·robots 다시 읽기).
async function articleRows(db: Db, source: OutsideSource, since: string): Promise<Row[]> {
  const rows = await db.get(`app_outside_articles?source_key=eq.${source.key}&fetched_at=gte.${encodeURIComponent(since)}` +
    `&select=id,url,title,published_at,app_outside_article_bodies(state,reason,rule)&order=fetched_at.desc&limit=${REFILL_SCAN}`);
  return rows.filter((r) => typeof r.url === "string" && typeof r.id === "string" && UUID.test(r.id));
}
async function refillSource(db: Db, reader: Reader, log: Log, source: OutsideSource, nowMs: number, startMs: number, clock: () => number, sleep: (ms: number) => Promise<void>) {
  const out = { ok: true as const, source: source.key, status: "ok", done: 0, deferred: 0, remaining: 0 };
  if (source.extract === false) return { ...out, status: "off" };
  if (source.mode === "telegram") return { ...out, status: "not_page" };
  const exempt = robotsExempt(source);
  const cap = exempt ? ROBOTS_EXEMPT_REFILL_MAX : REFILL_PER_SOURCE;
  const rule = ruleOf(source);
  const current = ruleId(source.key, rule);
  const since = new Date(nowMs - REFILL_DAYS * 86400000).toISOString();
  const cutoff = nowMs - OLD_DAYS * 86400000;
  const todo = (await articleRows(db, source, since)).filter((r) => {
    if (typeof r.published_at === "string" && Date.parse(r.published_at) < cutoff) return false;
    const body = embedOne(r.app_outside_article_bodies);
    if (isHandRow(body)) return false; // 손으로 넣은 본문은 사람 것 — 다시 뽑지 않는다
    // robots 예외 단체는 판이 오른 글만(블록 없음·timeout은 새 글 읽기 몫 — 다시 뽑기로 더 읽지 않음).
    return exempt ? ruleBumped(body, current) : needsRefill(body, current);
  });
  const over = Math.max(0, todo.length - cap);
  const nowIso = new Date(nowMs).toISOString();
  let read = 0;
  for (const art of todo.slice(0, cap)) {
    const url = String(art.url), id = String(art.id), stored = typeof art.title === "string" ? art.title : "";
    if (clock() - startMs > RUN_BUDGET_MS) { out.deferred++; continue; }
    if (!allowedUrl(source, url)) continue; // 카탈로그 허용 주소만 읽는다(저장된 주소라도 다시 확인)
    if (exempt && read > 0) await sleep(ROBOTS_EXEMPT_REFILL_GAP_MS); // 부하 최소: 예외 단체는 요청 사이를 더 띄움
    read++;
    const page = await reader.get(source, url, false);
    const it: ListItem = { url, title: stored, kind: "statement", published_at: null, author: null, summary: null, content: null };
    let ex = postBody(source, it, page);
    if (!ex.rule) ex = { ...ex, rule: current };
    // 잘린 제목(S67-19): 저장된 제목이 줄임표로 끝나고 글 쪽 제목이 그 앞부분으로 시작하는 더 긴 제목이면 그것으로 고친다(제목만 — 요약·문장은 그대로).
    const fixTitle = page.ok ? refillTitle(source, stored, page.text) : null;
    if (fixTitle) {
      try { await db.send("PATCH", `app_outside_articles?id=eq.${id}`, { title: fixTitle }, "return=minimal"); log("refill_title", { source: source.key }); }
      catch { log("title_failed", { source: source.key }); }
    }
    // 읽힌 본문은 실패로 덮지 않는다. 또 못 읽은 글에는 새 까닭과 지금 판을 적어(전문 ok 줄은 그대로) 같은 판의 실패를 매번 다시 고르지 않게.
    const wasOk = embedOne(art.app_outside_article_bodies)?.state === "ok";
    if (wasOk && ex.state !== "ok") log("refill_kept", { source: source.key });
    else {
      await replaceFailedSharedBody(db, log, source, id, ex, nowIso);
      if (ex.state === "failed") try { await db.send("PATCH", `app_outside_article_bodies?article_id=eq.${id}&state=in.(lead,image_only)&or=(rule.is.null,rule.neq.${HAND_RULE})`, { rule: ex.rule }, "return=minimal"); } catch { log("shared_body_failed", { source: source.key }); }
    }
    out.done++;
  }
  out.remaining = over + out.deferred;
  log("refill_done", { source: source.key, done: out.done, deferred: out.deferred, remaining: out.remaining });
  return out;
}

// ---- robots 때문에 원문이 빈 지난 글 다시 읽기(S68-43) ---------------------------------------------------------------------
// 사용자 요청 11/23 "옛 보관 글 원문 다시 불러오기". S68-25(2026-11-22)로 기사 원문 한 쪽은 robots.txt를 보지 않게 됐지만, 그 전에 robots로 막혀
// 본문 줄이 '실패 · robots'로 남은 사회운동 글은 다시 읽는 길이 없었다(다시 뽑기는 같은 판의 영구 실패를 고르지 않음).
// - 예약 수집(run, 단체 하나) 끝에 그 단체의 robots 실패 글을 새 것부터 주소 ROBOTS_RETRY_PER_RUN개까지(받은 지 ROBOTS_RETRY_DAYS일 안, 2년 지난 글 빼고)
//   글 쪽을 robots.txt 없이 한 번 읽는다. 같은 reader라 요청 사이 GAP_MS·시간 예산·크기 상한·허용 호스트 그대로.
// - 재시도 상한 = 글마다 1번: 다시 읽은 결과(ok·실패 모두)로 줄을 고치므로 까닭이 robots에서 다른 값이 되어 다시 고르지 않는다(robots를 안 보니 robots로 돌아갈 수 없음).
// - 읽힌 본문(ok·lead…)은 덮지 않는다: 못 읽은 결과는 '실패' 줄만 고친다. 문장 표·요약은 건드리지 않는다(요약은 상세를 열 때 본문으로 다시 — ai-assist now_detail).
// - 예외 단체(robots를 원래 안 봄)·텔레그램·extract=false 단체는 하지 않는다.
export const ROBOTS_RETRY_PER_RUN = 5;
export const ROBOTS_RETRY_DAYS = 30;
export const REREAD_DAILY = 60; // 화면 [원문 다시 가져오기]: 하루 횟수(뉴스 '기사 먼저 읽기'와 같은 fetch_n 칸·같은 상한)
// S68-49: 같은 글을 너무 자주 다시 읽지 않게 — 공용 본문 '실패' 줄이 이 시간 안에 고쳐졌으면(방금 누군가 다시 읽음·예약 다시 읽기) 사이트를 읽지 않고
// status 'recent'(하루 횟수도 쓰지 않음). 봇 확인(bot_check)·robots·늦은 답 등 실패 까닭 모두 같다.
export const REREAD_COOLDOWN_MS = 10 * 60 * 1000;
export const rereadTooSoon = (have: Record<string, unknown> | null | undefined, nowMs: number) =>
  !!have && have.state === "failed" && typeof have.updated_at === "string" && Number.isFinite(Date.parse(have.updated_at)) &&
  nowMs - Date.parse(have.updated_at) >= 0 && nowMs - Date.parse(have.updated_at) < REREAD_COOLDOWN_MS;
// ---- 손으로 넣은 본문(hand_body, S68-49) ------------------------------------------------------------------------------------
// 끝내 못 읽는 사회운동 글(봇 확인·막힘 등): 사람이 원래 사이트에서 본문을 복사해 [본문 붙여 넣기]로 넣는다. 뉴스 직접 넣기(news-feed hand_fill)와 같은 규칙:
// - 몸통 {id, body}. 글자로만 저장(HTML 해석 없음), 빈 줄로 문단(빈 줄이 없으면 줄마다), 제어 글자 빼기, 본문 HAND_BODY_MAX자·블록 400개까지.
// - 운영자 기능 키(outside) 작업공간만(아래 newsAllowed 문). 글은 누른 사람 로그인(RLS)으로 읽히는 공용 글만(못 읽으면 404).
// - 공용 본문이 읽힌 본문(ok·lead·image_only, 손 본문 아님)이면 409 ALREADY_READ(읽힌 것을 손으로 덮지 않음). 실패·없음·손 본문이면 넣거나 고친다.
// - 손으로 넣은 본문(규칙 manual@1)은 이후 다시 읽기·다시 뽑기가 덮지 않는다(saveSharedBody·replaceFailedSharedBody, #2897과 같은 규칙).
// - 바깥 사이트를 읽지 않고 AI도 부르지 않는다. 요약은 다음 상세 열기 때 새 본문으로 다시 만든다(ai-assist가 본문보다 오래된 저장본을 버림).
export const HAND_RULE = "manual@1";
export const HAND_BODY_MAX = 50000;
export const HAND_MAX_BYTES = 256 * 1024;
// deno-lint-ignore no-control-regex
const HAND_CTRL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\u200b\ufeff]/g;
export function handBodyOf(raw: unknown): Extracted | null {
  if (typeof raw !== "string" || [...raw].length > HAND_BODY_MAX) return null;
  const text = raw.replace(/\r\n?/g, "\n").replace(HAND_CTRL, " ");
  const parts = (/\n\s*\n/.test(text) ? text.split(/\n\s*\n/) : text.split("\n")).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!parts.length) return null;
  const paras: string[] = [];
  const per = Math.ceil(parts.length / 400);
  for (let i = 0; i < parts.length; i += per) paras.push(parts.slice(i, i + per).join(" "));
  const blocks = paras.map((t) => ({ t: "p" as const, text: t }));
  return { state: "ok", reason: null, rule: HAND_RULE, blocks, chars: [...paras.join("")].length, images: 0, captions: 0, text: paras.join("\n") } as Extracted;
}
const isHandRow = (row: Record<string, unknown> | null | undefined) => !!row && row.rule === HAND_RULE;
export const isRobotsBody = (body: Record<string, unknown> | null | undefined) => !!body && body.state === "failed" && body.reason === "robots";
const bodyCells = (ex: Extracted, nowIso: string) => {
  const { workspace_id: _w, outside_post_id: _o, news_item_id: _n, ...cells } = bodyRow(ex, { workspace_id: "" }, nowIso);
  return cells;
};
// 공용 본문: 새로 읽힌 결과(실패 아님)는 그것으로 고치고, 못 읽은 결과는 없을 때 넣거나 '실패' 줄만 새 까닭으로(읽힌 본문을 덮지 않음).
async function replaceFailedSharedBody(db: Db, log: Log, source: OutsideSource, articleId: string, ex: Extracted, nowIso: string) {
  if (source.extract === false || !UUID.test(articleId)) return;
  await saveSharedBody(db, log, source, articleId, ex, nowIso, ex.state !== "failed");
  if (ex.state !== "failed") return;
  // 손 본문은 덮지 않는다(비운 손 본문도 state failed·rule manual@1 — 규칙이 손이 아닌 줄만).
  try { await db.send("PATCH", `app_outside_article_bodies?article_id=eq.${articleId}&state=eq.failed&or=(rule.is.null,rule.neq.${HAND_RULE})`, { ...bodyCells(ex, nowIso), updated_at: nowIso }, "return=minimal"); }
  catch { log("shared_body_failed", { source: source.key }); }
}
// 글 쪽 한 번(robots.txt 없이) → 본문 결과.
async function rereadPage(reader: Reader, source: OutsideSource, url: string, title: string): Promise<Extracted> {
  const page = await reader.get(source, url, false, { skipRobots: true });
  const it: ListItem = { url, title, kind: "statement", published_at: null, author: null, summary: null, content: null };
  const ex = postBody(source, it, page);
  return ex.rule ? ex : { ...ex, rule: ruleId(source.key, ruleOf(source)) };
}
export async function retryRobotsBodies(db: Db, reader: Reader, log: Log, source: OutsideSource, nowMs: number, startMs: number, clock: () => number, budget: number) {
  const out = { done: 0, deferred: 0 };
  if (source.extract === false || source.mode === "telegram" || robotsExempt(source)) return out;
  const since = new Date(nowMs - ROBOTS_RETRY_DAYS * 86400000).toISOString();
  const cutoff = nowMs - OLD_DAYS * 86400000;
  const todo = (await articleRows(db, source, since)).filter((r) =>
    !(typeof r.published_at === "string" && Date.parse(r.published_at) < cutoff) && isRobotsBody(embedOne(r.app_outside_article_bodies))).slice(0, ROBOTS_RETRY_PER_RUN);
  if (!todo.length) return out;
  const nowIso = new Date(nowMs).toISOString();
  for (const art of todo) {
    const url = String(art.url);
    if (clock() - startMs > budget) { out.deferred++; continue; }
    if (!allowedUrl(source, url)) continue; // 저장된 주소라도 카탈로그 허용 주소만
    const ex = await rereadPage(reader, source, url, typeof art.title === "string" ? art.title : "");
    await replaceFailedSharedBody(db, log, source, String(art.id), ex, nowIso);
    out.done++;
  }
  log("robots_retry", { source: source.key, done: out.done, deferred: out.deferred });
  return out;
}

// probe: 목록 1쪽 + 최신 글 1개 → 숫자·코드만(저장 없음). 글 쪽을 읽는 조건은 run과 같다(텔레그램·피드 본문 200자 이상이면 읽지 않음).
async function probeSource(reader: Reader, source: OutsideSource, nowMs: number) {
  const base = { ok: true, source: source.key, mode: source.mode, extract: source.extract !== false };
  const got = await reader.get(source, source.lists[0], source.mode === "rss");
  if (!got.ok) return { ...base, list: got.code, listed: 0, page: null, from: null, ...bodyNumbers(failedBody(readFailReason(got.code))) };
  const stats: ListStats = { candidates: 0 };
  const items = source.mode === "rss" ? parseFeed(source, got.text, nowMs, 5, stats)
    : source.mode === "telegram" ? parseTelegram(source, got.text, nowMs, 5, stats)
    : parseListHtml(source, got.text, got.url, 5, stats, nowMs);
  const it = items[0];
  if (!it) {
    const reason = stats.candidates === 0 && looksLikeBotCheck(got.text) ? "bot_check" : "no_body";
    return { ...base, list: "ok", listed: 0, candidates: stats.candidates, page: null, from: null, ...bodyNumbers(failedBody(reason)) };
  }
  const feedBody = source.mode === "telegram" || (it.content !== null && chars(it.content) >= 200);
  const page = feedBody ? null : await reader.get(source, it.url, false);
  const ex = postBody(source, it, page);
  return { ...base, list: "ok", listed: items.length, candidates: stats.candidates, page: page ? (page.ok ? "ok" : page.code) : null,
    from: source.mode === "telegram" ? "telegram" : feedBody ? "feed" : "page", ...bodyNumbers(ex) };
}

// V91-TT1(사용자 12/08 "제목 부터 한국어로 번역해서 보여줘야 호기심이 감"): 외국 단체 글의 한국어 제목이 빈 글(AI 소개가 제목을 못 줬거나 옛 글)을
// 예약 수집 때마다 Google 번역 한 요청으로 채운다(그 단체 글 최근 TITLE_FILL_DAYS일, 한 번에 TITLE_FILL_MAX개 — 이미 들어온 글도 조금씩).
// 열쇠가 없거나 Google이 실패하면 아무것도 안 쓰고 다음 수집 때 다시. 이미 있는 한국어 제목은 덮지 않는다(title_ko=is.null). 사람 [번역] 하루 한도와 따로(수집 비용).
export const TITLE_FILL_DAYS = 30;
export const TITLE_FILL_MAX = 100;
async function fillTitles(db: Db, ai: AiDeps, source: OutsideSource, nowMs: number): Promise<number> {
  const key = googleKeyFrom(ai.env);
  if (!key) return 0;
  const since = new Date(nowMs - TITLE_FILL_DAYS * 86400000).toISOString();
  const rows = (await db.get(`app_outside_articles?source_key=eq.${source.key}&lang=eq.en&title_ko=is.null&fetched_at=gte.${encodeURIComponent(since)}` +
    `&select=id,title&order=fetched_at.desc&limit=${TITLE_FILL_MAX}`))
    .filter((r) => typeof r.id === "string" && UUID.test(r.id) && typeof r.title === "string" && r.title.trim() && r.title !== NO_TITLE);
  if (!rows.length) return 0;
  const ko = await googleTitles(ai.doFetch, key, rows.map((r) => String(r.title)), ai.log);
  if (!ko) return 0;
  let n = 0;
  for (const [i, r] of rows.entries()) {
    const t = ko[i];
    if (!t) continue;
    await db.send("PATCH", `app_outside_articles?id=eq.${r.id}&title_ko=is.null`, { title_ko: t }, "return=minimal");
    n++;
  }
  ai.log("titles_filled", { source: source.key, n });
  return n;
}

async function runSource(db: Db, reader: Reader, ai: AiDeps, source: OutsideSource, nowMs: number, startMs: number, clock: () => number, limits: RunLimits): Promise<RunOut> {
  const out: RunOut = { ok: true, source: source.key, status: "ok", workspaces: 0, listed: 0, fresh: 0, inserted: 0, skipped: 0, deferred: 0, refilled: 0 };
  const budget = limits.budgetMs ?? RUN_BUDGET_MS, maxNew = limits.maxNew ?? MAX_NEW_PER_RUN;
  const only = limits.onlyWorkspace && UUID.test(limits.onlyWorkspace) ? `&workspace_id=eq.${limits.onlyWorkspace}` : "";
  const wsRows = await db.get(`app_outside_sources?source_key=eq.${source.key}&enabled=is.true${only}&select=workspace_id`);
  const workspaces = [...new Set(wsRows.map((r) => r.workspace_id).filter((w): w is string => typeof w === "string" && UUID.test(w) && newsAllowed(w, limits.newsWs)))];
  out.workspaces = workspaces.length;
  if (!workspaces.length) return { ...out, status: "no_workspace" };
  const nowIso = new Date(nowMs).toISOString();
  const ask = async (name: string, instructions: string, material: string, schema: unknown, maxOut: number) => {
    let used: { input: number; output: number; model?: string } = { input: 0, output: 0 };
    const v = await askAi(ai, name, instructions, material, schema, maxOut, { onUsage: (u) => { used = u; } });
    if (limits.newsWs) await recordAiEvent(db, limits.newsWs, nowMs, used, ai.log);
    return v;
  };

  // 1) 목록(단체마다 목록 주소 1~2개를 한 번씩).
  const items: ListItem[] = [];
  const seen = new Set<string>();
  let listError: string | null = null;
  const stats: ListStats = { candidates: 0 };
  for (const list of source.lists) {
    const got = await reader.get(source, list, source.mode === "rss");
    if (!got.ok) { listError = got.code; continue; }
    const before = stats.candidates;
    const found = source.mode === "rss" ? parseFeed(source, got.text, nowMs, LIST_LIMIT, stats)
      : source.mode === "telegram" ? parseTelegram(source, got.text, nowMs, LIST_LIMIT, stats)
      : parseListHtml(source, got.text, got.url, LIST_LIMIT, stats, nowMs);
    if (stats.candidates === before && looksLikeBotCheck(got.text)) listError = "bot_check";
    for (const it of found) if (!seen.has(it.url)) { seen.add(it.url); items.push(it); }
  }
  // 1-2) 지난 쪽 목록(S52-37): 예약 실행이고 첫 쪽을 모두 읽었을 때만. 첫 쪽 글 뒤에 붙인다(새 글 상한은 첫 쪽 글이 먼저 씀).
  //      지난 쪽을 못 읽거나 비어도 고장으로 적지 않는다(범위를 넘은 쪽은 빈 목록) — 첫 쪽 상태(last_error)만 단체 상태다.
  let olderRead = 0;
  if (!limits.onlyWorkspace && !listError && source.mode === "html") {
    for (const list of olderPick(source, nowMs)) {
      if (clock() - startMs > budget) break;
      const got = await reader.get(source, list, false);
      if (!got.ok) continue;
      olderRead++;
      for (const it of parseListHtml(source, got.text, got.url, LIST_LIMIT, undefined, nowMs)) if (!seen.has(it.url)) { seen.add(it.url); items.push(it); }
    }
  }
  out.listed = items.length;
  // 목록은 잘 읽었는데 이번 첫 쪽에 넣을 종류의 글이 없을 때(예: 첫 쪽이 공지·취재요청 글뿐일 때)는
  // 고장이 아니다: 읽기 성공으로 적고(last_error 비움) 새 글 0건으로 끝낸다.
  if (!items.length && stats.candidates > 0 && !listError) {
    await markSources(db, source.key, workspaces, null, nowIso);
    return { ...out, status: "no_match" };
  }
  if (!items.length) {
    const code = (listError ?? "parse_empty").slice(0, 40);
    ai.log("source_failed", { source: source.key, stage: code });
    await markSources(db, source.key, workspaces, code, nowIso);
    return { ...out, status: code };
  }

  // 2) 이미 있는 글 빼기(켠 작업공간이 몇이든 글은 한 벌). 단, 이미 들어간 글 가운데 제목이 주소·뜻 없는 한 낱말인 글은 이번에 제목·요약을 다시 채운다
  //    (OUTSIDE-텔레그램미리보기제목 ③, 11/02). '제목 없음 · 원문 링크'로 남은 글은 텔레그램만 다시 본다(목록 글자만 쓰므로 새 요청 없음).
  //    주소 목록은 HAVE_CHUNK개씩 나눠 묻는다(게시판이 많은 단체 — 요청 주소 길이 상한 안쪽, S52-37).
  const have = await sharedByUrl(db, items.map((x) => x.url));
  //    정돈 전에 들어간 글(꼬리표·단체명·날짜 꼬리가 남은 제목, 100자 넘는 한 덩어리 제목)도 같은 정돈 함수로 다시 맞춘다
  //    (OUTSIDE-노동묶음·정돈 '옛 글 다시 정돈', S50-26): 지금 제목을 정돈 함수에 넣어 달라지면 고칠 글이다. 고친 제목은 정돈 함수의 결과라 다음 실행에는 다시 걸리지 않는다.
  const untidy = (t: string) => t !== NO_TITLE && tidyTitle(t, source.name, { split: source.lang === "ko" }).title !== t;
  const badOld = (t: unknown) => typeof t === "string" && (t === NO_TITLE ? source.mode === "telegram" : !usableTitle(t) || untidy(t));
  const todo = items.map((it) => ({ it, again: have.get(it.url) ?? null })).filter((x) => !x.again || badOld(x.again.title));
  out.fresh = todo.filter((x) => !x.again).length;

  const pageTried = new Map<string, string | null>(); // 이번 실행에서 글 쪽을 읽은 글 → 찾은 게시 날짜
  // 3) 새 글마다 글 페이지 1번 + AI 1번.
  const cutoff = nowMs - OLD_DAYS * 86400000;
  for (const [n, { it, again }] of todo.entries()) {
    if (n >= maxNew || clock() - startMs > budget) { out.deferred = todo.length - n; break; }
    // 본문: 피드 본문(200자 이상)이 있으면 그것, 없으면 글 페이지 1번 읽어 본문 칸을 뽑는다(국내·외국 같음 — 외국 글은 본문을 AI 재료로만 쓰고 버림).
    // 본문(NEWS-전면개편 P2b): 공용 추출기 한 번 → 화면 블록·문장 표·AI 재료가 같은 결과를 쓴다.
    // 피드 본문(200자 이상)·텔레그램 글은 글 쪽을 읽지 않고 그것으로, 아니면 글 쪽 1번(국내·외국 같음).
    let ex: Extracted;
    let pageText = "";
    let pageRead = false;
    if (source.mode === "telegram") {
      // 텔레그램 채널 글: 목록에 실린 글 자체가 본문이다. 글 쪽(채널 글·단체 사이트)은 따로 요청하지 않는다(사이트 로봇 확인 화면을 건드리지 않음).
      ex = postBody(source, it, null);
      pageRead = true; // 본문이 짧으면 제목만 넣는다(요약 줄 비움).
    } else if (it.content && chars(it.content) >= 200) {
      ex = postBody(source, it, null);
    } else {
      const page = await reader.get(source, it.url, false);
      if (page.ok) {
        pageRead = true;
        pageText = looksLikeBotCheck(page.text, page.url) ? "" : page.text; // 확인 안내 쪽의 제목·날짜를 글의 것으로 쓰지 않는다
      } else if (!it.summary && !it.content) { out.skipped++; continue; } // 글 쪽을 못 읽음(일시 오류·robots) — 다음 실행에 다시
      // 글 쪽 제목이 목록 제목보다 정확하면(목록 칸에 부제·본문 앞부분이 붙은 단체) 그 제목 줄 뒤부터 본문을 읽는다(postBody 안).
      ex = postBody(source, it, page);
    }
    const body = ex.state === "ok" ? cut(ex.text, BODY_MAX_CHARS) : "";
    // 게시 날짜: 목록 → 글 쪽(메타·제목 뒤 날짜). 못 읽으면 null('날짜 모름') — 읽은 시각을 게시 시각으로 쓰지 않는다(11/02 00:17).
    const published = it.published_at ?? (pageText ? pageDate(pageText, it.title, nowMs, source.bodyClass) : null);
    if (pageRead) pageTried.set(it.url, published);
    // 정돈 한 번(11/02 00:19, 공용 _shared/outside-tidy.ts): 제목 한 줄(종류 꼬리표·단체명·날짜 꼬리 떼기, 길면 부제 떼기).
    // 글 쪽 제목(og:title·<title>)이 목록 제목 안에 든 더 짧은 제목이면 그것을 쓴다(목록 칸에 부제·본문 앞부분이 붙은 단체).
    // 종류(kind)는 목록에서 떼기 전 제목으로 이미 정했다.
    const tidy = tidyTitle(betterTitle(it.title, pageText ? pageTitleFrom(pageText) : null, source.name) ?? it.title, source.name, { split: source.lang === "ko" });
    let title = tidy.title || it.title;
    const subtitle = tidy.subtitle ?? it.subtitle ?? null;
    // 제목이 주소·'공지'처럼 뜻 없는 한 낱말이면 글 쪽 제목(og:title·<title>, 단체 이름만인 것은 뺌) → 주소면 '제목 없음 · 원문 링크'(11/02).
    if (!usableTitle(title)) {
      const pt = pageText ? pageTitleFrom(pageText) : null;
      const alt = pt ? tidyTitle(pt, source.name, { split: source.lang === "ko" }).title : "";
      title = alt && usableTitle(alt) && alt.replace(/\s+/g, "") !== source.name.replace(/\s+/g, "") ? alt : isUrlTitle(title) ? NO_TITLE : title;
    }
    // 이미 들어간 글 다시 채우기: 더 나은 제목이 나왔을 때만 제목(+ 비어 있던 요약)만 고친다. 본문 문장·다른 칸은 건드리지 않는다.
    if (again) {
      if (!usableTitle(title)) continue;
      const fresh = again.summary_ko == null && body && source.lang === "ko" ? tidySummary(readKoSummary(await ask("outside_ko_summary", KO_SUMMARY_INSTRUCTIONS,
        `단체: ${source.name}\n제목: ${title}${subtitle ? `\n부제: ${subtitle}` : ""}\n\n본문:\n${cut(body, AI_MATERIAL_CHARS)}`, KO_SUMMARY_SCHEMA, 300))) : null;
      const patch = fresh ? { title, summary_ko: fresh } : again.title !== title ? { title } : null;
      if (!patch) continue; // 다시 맞춰도 같은 제목이면 고치지 않는다(헛 쓰기·헛 건수 없음)
      await db.send("PATCH", `app_outside_articles?id=eq.${again.id}`, patch, "return=minimal");
      out.refilled++;
      continue;
    }
    let post: Row, sentences: string[] = [];
    const old = published !== null && Date.parse(published) < cutoff;
    if (source.lang === "ko") {
      // 글 쪽은 읽었는데 본문 칸이 없으면 제목만 넣는다(요약 줄 비움 — AI에 빈 본문을 보내 '요약할 수 없음'을 받지 않는다).
      if (!body && !pageRead) { out.skipped++; continue; }
      sentences = old || !body ? [] : splitSentences(body);
      const summary = body ? tidySummary(readKoSummary(await ask("outside_ko_summary", KO_SUMMARY_INSTRUCTIONS,
        `단체: ${source.name}\n제목: ${title}${subtitle ? `\n부제: ${subtitle}` : ""}\n\n본문:\n${cut(body, AI_MATERIAL_CHARS)}`, KO_SUMMARY_SCHEMA, 300))) : null;
      post = { source_key: source.key, kind: it.kind, lang: "ko", title, author: it.author, url: it.url, published_at: published, summary_ko: summary, has_body: sentences.length > 0 };
    } else {
      // 재료: 본문(피드 또는 글 쪽 앞부분) → 없으면 피드 본문·소개 글. 하나도 없으면 제목만 넣는다(요약 줄 비움).
      const material = cut(body || it.content || it.summary || "", AI_MATERIAL_CHARS);
      const intro = material
        ? readEnIntro(await ask("outside_en_intro", EN_INSTRUCTIONS, `Title: ${title}\n\n${material}`, EN_SCHEMA, 1200), material)
        : { title_ko: null, summary_ko: null, key_sentences: [] };
      if (!intro) { out.skipped++; continue; } // AI가 없거나 답 모양이 틀림 — 넣지 않고 다음 실행에 다시 본다.
      post = { source_key: source.key, kind: "article", lang: "en", title, title_ko: intro.title_ko, author: it.author, url: it.url, published_at: published, summary_ko: intro.summary_ko, key_sentences: intro.key_sentences, has_body: false };
    }
    // 공용 글 한 줄 → 문장·본문 블록.
    const artId = await insertShared(db, post);
    if (!artId) continue; // 그 사이 다른 실행이 넣음
    out.inserted++;
    await saveSharedSentences(db, ai.log, artId, sentences);
    if (!old) await saveSharedBody(db, ai.log, source, artId, ex, nowIso);
  }
  try { out.redated = await redateUndated(db, reader, source, items, pageTried, nowMs, startMs, budget, clock); } catch { ai.log("redate_failed", { source: source.key }); }
  // S68-43: 예약 실행이면 robots 때문에 원문이 빈 지난 글을 몇 개 다시 읽는다(화면 바로 읽기에서는 하지 않음).
  if (!limits.onlyWorkspace) {
    try { await retryRobotsBodies(db, reader, ai.log, source, nowMs, startMs, clock, budget); } catch { ai.log("robots_retry_failed", { source: source.key }); }
    if (source.lang !== "ko") {
      try { const n = await fillTitles(db, ai, source, nowMs); if (n) out.titled = n; } catch { ai.log("titles_failed", { source: source.key }); }
    }
  }
  await markSources(db, source.key, workspaces, null, nowIso);
  ai.log("source_done", { source: source.key, older: olderRead, listed: out.listed, fresh: out.fresh, inserted: out.inserted, skipped: out.skipped, deferred: out.deferred, refilled: out.refilled });
  return out;
}

// ---- 화면 입구(로그인 + owner) --------------------------------------------------------------------------------------

async function authorizeUser(sb: string, key: string, jwt: string, doFetch: typeof fetch, db: Db): Promise<{ userId: string; workspaceId: string }> {
  let r: Response;
  try { r = await doFetch(`${sb}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(10000) }); }
  catch { throw new Fail(503, "AUTH_UNAVAILABLE"); }
  if (r.status >= 500) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(503, "AUTH_UNAVAILABLE"); }
  let user: Record<string, unknown> | null = null;
  try { user = await readBoundedJson(r, { maxBytes: 256 * 1024 }) as Record<string, unknown>; } catch { user = null; }
  if (!r.ok || typeof user?.id !== "string" || !UUID.test(user.id)) throw new Fail(401, "UNAUTHORIZED");
  if (isDelegatedToken(jwt)) throw new Fail(401, "UNAUTHORIZED");
  // private.app_is_workspace_owner와 같은 기준: 본인 app_workspace_members 행이 owner인 작업공간 하나(화면이 보낸 값은 받지 않음).
  const members = await db.get(`app_workspace_members?user_id=eq.${user.id}&role=eq.owner&select=workspace_id`);
  if (members.length !== 1 || typeof members[0].workspace_id !== "string") throw new Fail(403, "FORBIDDEN");
  return { userId: user.id, workspaceId: members[0].workspace_id };
}

// ---- 입구 ----------------------------------------------------------------------------------------------------------

export function createOutsideFeedHandler(deps: OutsideFeedDeps) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log: Log = deps.log ?? ((code, detail) => console.error(JSON.stringify({ fn: "outside-feed", code, ...(detail ?? {}) })));
  const expandUse = new Map<string, number>(); // `${day} ${user}` → 횟수(인스턴스 메모리)
  const readNowUse = new Map<string, number>(); // 바로 읽기 `${day} ${user}` → 횟수(인스턴스 메모리, expand와 같은 방식)
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      // 열쇠 확인이 맨 앞이다(몸통·action보다 먼저). 열쇠가 없거나 섞이면 401.
      const cronGiven = req.headers.get(CRON_HEADER);
      const auth = req.headers.get("authorization");
      if (FOREIGN_SECRET_HEADERS.some((h) => req.headers.get(h) !== null)) throw new Fail(401, "UNAUTHORIZED");
      if ((cronGiven === null) === (auth === null)) throw new Fail(401, "UNAUTHORIZED");
      if (req.method !== "POST") throw new Fail(405, "METHOD_NOT_ALLOWED");
      const sb = deps.env("SUPABASE_URL") ?? "", key = deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      let action: string | null = null;
      try { action = new URL(req.url).searchParams.get("action"); } catch { /* ignore */ }
      const cron = cronGiven !== null;
      if (cron) {
        // 지금 비밀값 또는 DB 예약 열쇠 지문(app_cron_keys) 둘 중 하나. 지문은 비밀값이 틀릴 때만 읽는다.
        if (!await secretMatches(cronGiven, deps.env(SECRET_NAME)) && !await cronKeyMatches(cronGiven, { sb, serviceKey: key, doFetch, log })) {
          throw new Fail(401, "UNAUTHORIZED");
        }
      } else {
        const m = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(auth ?? "");
        if (!m) throw new Fail(401, "UNAUTHORIZED");
      }
      if (!/^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(sb) || !key) throw new Fail(500, "SERVER_CONFIG_MISSING");
      if (cron ? action !== "run_plan" && action !== "run" && action !== "probe" && action !== "refill" : action !== "catalog" && action !== "expand" && action !== "read_now" && action !== "translate" && action !== "reread" && action !== "hand_body") throw new Fail(400, "UNKNOWN_ACTION");
      const maxBytes = action === "hand_body" ? HAND_MAX_BYTES : MAX_BODY_BYTES;
      if (Number(req.headers.get("content-length") || 0) > maxBytes) throw new Fail(413, "BODY_TOO_LARGE");
      let body: unknown = {};
      try { body = await readBoundedJson(req, { maxBytes }); } catch { throw new Fail(400, "INVALID_BODY"); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Fail(400, "INVALID_BODY");
      const b = body as Record<string, unknown>;
      const db = makeDb(sb, key, doFetch);
      const nowMs = now();

      if (action === "run_plan") {
        if (!exactKeys(b, [])) throw new Fail(400, "INVALID_BODY");
        return json(await runPlan(db, nowMs, log, await newsWorkspace(sb, key, doFetch)));
      }
      if (action === "run") {
        // 몸통은 단체 키 하나뿐(주소를 받지 않음). 카탈로그 밖 키는 400.
        if (!exactKeys(b, ["source"])) throw new Fail(400, "INVALID_BODY");
        const source = sourceByKey(b.source);
        if (!source) throw new Fail(400, "UNKNOWN_SOURCE");
        const reader = makeReader(doFetch, sleep, log);
        return json(await runSource(db, reader, { doFetch, sleep, log, env: deps.env }, source, nowMs, now(), now, { newsWs: await newsWorkspace(sb, key, doFetch) }));
      }

      if (action === "refill") {
        // 다시 뽑기(P2c): 몸통은 단체 키 하나뿐(주소를 받지 않음). 카탈로그 밖 키는 400.
        if (!exactKeys(b, ["source"])) throw new Fail(400, "INVALID_BODY");
        const source = sourceByKey(b.source);
        if (!source) throw new Fail(400, "UNKNOWN_SOURCE");
        return json(await refillSource(db, makeReader(doFetch, sleep, log), log, source, nowMs, now(), now, sleep));
      }
      if (action === "probe") {
        // 몸통 {}: 카탈로그 키 목록. {source}: 그 단체 하나(카탈로그 밖 키는 400). 켬 여부와 상관없이 읽고, 아무것도 저장하지 않는다.
        if (exactKeys(b, [])) return json({ ok: true, sources: OUTSIDE_CATALOG.map((s) => s.key) });
        if (!exactKeys(b, ["source"])) throw new Fail(400, "INVALID_BODY");
        const source = sourceByKey(b.source);
        if (!source) throw new Fail(400, "UNKNOWN_SOURCE");
        return json(await probeSource(makeReader(doFetch, sleep, log), source, nowMs));
      }

      const jwt = auth!.slice("Bearer ".length);
      const who = await authorizeUser(sb, key, jwt, doFetch, db);
      // NEWS-운영자만(S63-03): 화면 입구(목록·비슷한 말·바로 읽기·번역)는 'outside' 키 작업공간만. 그 밖은 읽기·AI·저장 없이 403.
      const newsWs = await newsWorkspace(sb, key, doFetch);
      if (!newsAllowed(who.workspaceId, newsWs)) throw new Fail(403, "FEATURE_OFF");
      if (action === "catalog") {
        if (!exactKeys(b, [])) throw new Fail(400, "INVALID_BODY");
        return json({ ok: true, sources: publicCatalog() });
      }
      if (action === "read_now") {
        // 단체 키 하나만(주소·작업공간 값 안 받음). 그 사람 작업공간에서 켜진 단체만.
        if (!exactKeys(b, ["source"])) throw new Fail(400, "INVALID_BODY");
        const source = sourceByKey(b.source);
        if (!source) throw new Fail(400, "UNKNOWN_SOURCE");
        const mine = await db.get(`app_outside_sources?workspace_id=eq.${who.workspaceId}&source_key=eq.${source.key}&select=enabled,last_ok_at&limit=1`);
        if (mine[0]?.enabled !== true) throw new Fail(409, "NOT_ENABLED");
        // robots 예외 단체(공공운수노조·노동당)는 하루 3번 예약 때만 읽는다(사용자 결정 11/01 16:49·21:08: 부하 최소).
        if (robotsExempt(source)) return json({ ok: true, source: source.key, status: "scheduled_only", inserted: 0 });
        const lastOk = Date.parse(String(mine[0]?.last_ok_at ?? ""));
        if (Number.isFinite(lastOk) && nowMs - lastOk < READ_NOW_COOLDOWN_MS) return json({ ok: true, source: source.key, status: "recent", inserted: 0 });
        const use = `${kstDay(nowMs)} ${who.userId}`;
        for (const k of readNowUse.keys()) if (!k.startsWith(kstDay(nowMs))) readNowUse.delete(k);
        const n = readNowUse.get(use) ?? 0;
        if (n >= READ_NOW_DAILY_PER_USER) throw new Fail(429, "DAILY_LIMIT");
        readNowUse.set(use, n + 1);
        const reader = makeReader(doFetch, sleep, log);
        const out = await runSource(db, reader, { doFetch, sleep, log, env: deps.env }, source, nowMs, now(), now,
          { newsWs, onlyWorkspace: who.workspaceId, budgetMs: READ_NOW_BUDGET_MS, maxNew: READ_NOW_MAX_NEW });
        return json({ ok: true, source: out.source, status: out.status, inserted: out.inserted, deferred: out.deferred });
      }
      if (action === "reread") {
        // [원문 다시 가져오기](S68-43): 글 하나(공용 글 id만 받음 — 주소·작업공간 값 없음). 공용 글은 그 사람 로그인(RLS)으로 읽고,
        // 그 글의 공용 본문이 '실패'이거나 없을 때만 글 쪽을 한 번 읽는다(robots.txt 없이 — 위 retryRobotsBodies와 같은 선택, 허용 호스트·크기 상한 그대로).
        // 하루 횟수는 누른 사람 작업공간 fetch_n(REREAD_DAILY). 예외 단체(공공운수노조·노동당)는 예약 때만 읽는다는 결정 그대로.
        // S69-02: again(true만) — 글 보기 ⋯ [원문 다시 가져오기]. 이미 읽힌 본문(ok·lead·image_only)도 한 번 더 읽어, 새 결과가 전문(ok)이고
        // 지금 본문보다 길 때만 바꾼다(아니면 'same', 아무것도 고치지 않음). 간격(REREAD_COOLDOWN_MS)·하루 횟수는 실패 줄 다시 읽기와 같다.
        const again = exactKeys(b, ["id", "again"]) && b.again === true;
        if ((!exactKeys(b, ["id"]) && !again) || typeof b.id !== "string" || !UUID.test(b.id)) throw new Fail(400, "INVALID_BODY");
        const ws = who.workspaceId;
        const reads = makeUserReads(sb, deps.env("SUPABASE_ANON_KEY") ?? "", jwt, doFetch);
        let art: Record<string, unknown> | null;
        try { art = await readSharedArticle("outside", reads, b.id, SHARED_SELECT); } catch { throw new Fail(503, "STORE_UNAVAILABLE"); }
        if (!art || typeof art.url !== "string" || typeof art.id !== "string") throw new Fail(404, "NOT_FOUND");
        const source = sourceByKey(art.source_key);
        if (!source || source.extract === false || source.mode === "telegram" || !allowedUrl(source, art.url)) return json({ ok: true, status: "original_only" });
        if (robotsExempt(source)) return json({ ok: true, status: "scheduled_only" });
        const artId = String(art.id);
        const have = (await db.get(`app_outside_article_bodies?article_id=eq.${artId}&select=state,reason,rule,updated_at,chars&limit=1`))[0];
        if (isHandRow(have)) return json({ ok: true, status: "stored" }); // 손으로 넣은·비운 본문은 사람 것 — 다시 읽지 않는다
        // 예전에 확인 안내 쪽을 본문으로 저장한 줄은 '못 읽은 글'과 같다(지우지 않고, 다시 읽어 진짜 글이 나오면 그것으로 바뀐다). 짧은 본문만 글자를 읽어 본다.
        const wall = !!have && have.state !== "failed" && (Number(have.chars) || 0) <= WALL_MAX_CHARS &&
          !!blocksWall((await db.get(`app_outside_article_bodies?article_id=eq.${artId}&select=blocks&limit=1`))[0]?.blocks);
        const readBefore = !!have && have.state !== "failed" && !wall;
        if (readBefore && !again) return json({ ok: true, status: "stored" });
        if (rereadTooSoon(have, nowMs) || ((readBefore || wall) && rereadTooSoon({ ...have, state: "failed" }, nowMs))) {
          return json({ ok: true, status: "recent", reason: typeof have?.reason === "string" ? have.reason : "" });
        }
        if (!await takeDaily(db, ws, "fetch_n", REREAD_DAILY, nowMs)) throw new Fail(429, "DAILY_LIMIT");
        const nowIso = new Date(nowMs).toISOString();
        const ex = await rereadPage(makeReader(doFetch, sleep, log), source, art.url, typeof art.title === "string" ? art.title : "");
        if (readBefore || wall) { // 안내 글이 저장된 줄도 전문(ok)을 받았을 때만 바꾼다 — 못 받으면 저장된 줄에 아무것도 쓰지 않는다
          const longer = ex.state === "ok" && ex.chars > (have?.state === "ok" && !wall ? Number(have.chars) || 0 : 0);
          if (!longer) { log("reread_done", { source: source.key, state: ex.state, reason: "same" }); return json({ ok: true, status: "same" }); }
          await saveSharedBody(db, log, source, artId, ex, nowIso, true);
          // 이미 읽힌 글을 바꿀 때는 공용 본문의 updated_at도 지금으로 — 다음 간격 판단에 쓴다(saveSharedBody가 함께 적음).
          log("reread_done", { source: source.key, state: ex.state, reason: "longer" });
          return json({ ok: true, status: "ok" });
        }
        await replaceFailedSharedBody(db, log, source, artId, ex, nowIso);
        log("reread_done", { source: source.key, state: ex.state, reason: ex.reason ?? "" });
        return json({ ok: true, status: ex.state === "failed" ? (ex.reason ?? "failed") : "ok" });
      }
      if (action === "hand_body") {
        // [본문 붙여 넣기](S68-49): 위 hand_body 설명. 글 id + 본문 글자만 받는다(주소·작업공간 값 없음).
        if (!exactKeys(b, ["id", "body"]) || typeof b.id !== "string" || !UUID.test(b.id)) throw new Fail(400, "INVALID_BODY");
        const ex = handBodyOf(b.body);
        if (!ex) throw new Fail(400, "INVALID_BODY");
        const reads = makeUserReads(sb, deps.env("SUPABASE_ANON_KEY") ?? "", jwt, doFetch);
        let art: Record<string, unknown> | null;
        try { art = await readSharedArticle("outside", reads, b.id, SHARED_SELECT); } catch { throw new Fail(503, "STORE_UNAVAILABLE"); }
        if (!art || typeof art.id !== "string" || !UUID.test(art.id)) throw new Fail(404, "NOT_FOUND");
        const artId = String(art.id);
        const have = (await db.get(`app_outside_article_bodies?article_id=eq.${artId}&select=state,rule&limit=1`))[0];
        if (have && have.state !== "failed" && !isHandRow(have)) throw new Fail(409, "ALREADY_READ");
        const nowIso = new Date(nowMs).toISOString();
        const { workspace_id: _w, outside_post_id: _o, news_item_id: _n, ...cells } = bodyRow(ex, { workspace_id: "" }, nowIso);
        try {
          await db.send("POST", "app_outside_article_bodies?on_conflict=article_id", { article_id: artId, ...cells, updated_at: nowIso }, "return=minimal,resolution=merge-duplicates");
        } catch { throw new Fail(503, "STORE_UNAVAILABLE"); }
        const paras = ex.blocks.length; // 문단 수만(글자·제목·주소는 로그에 남기지 않음)
        log("hand_body_saved", { paras });
        return json({ ok: true, status: "filled" });
      }
      if (action === "translate") {
        // [번역](S52-36): 영어 소식 하나(글 id만 받음, 주소·작업공간 값 없음). 본문 번역이 이미 있으면 저장본(다시 부르지 않음).
        // NEWS-모두에게열기 E3: id는 공용 글 id(노트·밑줄에 남은 자기 옛 id도 — 지도 함수가 바꿈). 공용 글은 그 사람 로그인(RLS)으로 읽고(_shared/shared-article.ts —
        // 가입자·차단 명단 아님), 번역은 공용 글에 한 번 저장한다(글마다 1번). 하루 한도·AI 사용량은 누른 사람 작업공간.
        if (!exactKeys(b, ["id"]) || typeof b.id !== "string" || !UUID.test(b.id)) throw new Fail(400, "INVALID_BODY");
        const ws = who.workspaceId;
        const reads = makeUserReads(sb, deps.env("SUPABASE_ANON_KEY") ?? "", jwt, doFetch);
        let art: Record<string, unknown> | null;
        try { art = await readSharedArticle("outside", reads, b.id, SHARED_SELECT); } catch { throw new Fail(503, "STORE_UNAVAILABLE"); }
        if (!art || typeof art.url !== "string") throw new Fail(404, "NOT_FOUND");
        const artId = String(art.id);
        if (typeof art.body_ko === "string" && art.body_ko) return json({ ok: true, status: "stored" });
        if (art.lang !== "en") throw new Fail(409, "NOT_FOREIGN");
        // 재료: 공용 본문 블록.
        const blocks: unknown = (await db.get(`app_outside_article_bodies?article_id=eq.${artId}&select=blocks&limit=1`))[0]?.blocks;
        const text = blocksText(blocks);
        if (!text) throw new Fail(409, "NOTHING_TO_TRANSLATE");
        const google = googleKeyFrom(deps.env);
        const stop = google ? null : await aiMonthStop(db, ws, nowMs);
        if (stop) throw new Fail(stop === "USAGE_UNAVAILABLE" ? 503 : 429, stop);
        if (!await takeDaily(db, ws, "translate_n", TRANSLATE_DAILY, nowMs)) throw new Fail(429, "DAILY_LIMIT");
        const hadTitle = typeof art.title_ko === "string" && !!art.title_ko;
        const got = await translateText({
          doFetch, log, google, title: String(art.title ?? ""), text, lang: art.lang, needTitle: !hadTitle,
          monthCapped: async () => !!(await aiMonthStop(db, ws, nowMs)),
          askAi: async (material, maxOut, timeoutMs) => {
            let used: { input: number; output: number; model?: string } = { input: 0, output: 0 };
            const v = await askAi({ doFetch, sleep, log, env: deps.env }, "outside_translate", TRANSLATE_INSTRUCTIONS, material, TRANSLATE_SCHEMA, maxOut,
              { timeoutMs, maxBytes: 1024 * 1024, onUsage: (u) => { used = u; } });
            if (used.input || used.output) {
              try { await addDay(db, ws, kstDay(nowMs), { ai_requests: 1, ai_input_tokens: used.input, ai_output_tokens: used.output }, nowMs); }
              catch { log("usage_record_failed"); }
              await recordAiEvent(db, ws, nowMs, used, log);
            }
            return v;
          },
        });
        if (!got.ok) throw new Fail(got.code === "MONTHLY_LIMIT" ? 429 : 503, got.code);
        if (!got.tr.body_ko) throw new Fail(503, "AI_UNAVAILABLE");
        // 공용 글에 저장(본문 번역이 비어 있을 때만). 제목 번역은 소개(title_ko)가 비어 있을 때만 채운다.
        const patch: Record<string, unknown> = { body_ko: got.tr.body_ko };
        if (!hadTitle && got.tr.title_ko) patch.title_ko = got.tr.title_ko;
        await db.send("PATCH", `app_outside_articles?id=eq.${artId}&lang=eq.en&body_ko=is.null`, patch, "return=minimal");
        return json({ ok: true, status: "translated", engine: got.engine });
      }
      // expand: 찾는 말 하나 → 비슷한 말 3~6개(설계 3.3). 1~100자, 사람마다 하루 EXPAND_DAILY_PER_USER번.
      if (!exactKeys(b, ["query"]) || typeof b.query !== "string") throw new Fail(400, "INVALID_BODY");
      const query = oneLine(b.query);
      if (chars(query) < 1 || chars(query) > 100) throw new Fail(400, "INVALID_BODY");
      const use = `${kstDay(nowMs)} ${who.userId}`;
      for (const k of expandUse.keys()) if (!k.startsWith(kstDay(nowMs))) expandUse.delete(k);
      const n = expandUse.get(use) ?? 0;
      if (n >= EXPAND_DAILY_PER_USER) throw new Fail(429, "DAILY_LIMIT");
      expandUse.set(use, n + 1);
      let expandUsed: { input: number; output: number; model?: string } = { input: 0, output: 0 };
      const terms = readTerms(await askAi({ doFetch, sleep, log, env: deps.env }, "outside_expand", EXPAND_INSTRUCTIONS, query, EXPAND_SCHEMA, 200,
        { onUsage: (u) => { expandUsed = u; } }), query);
      await recordAiEvent(db, who.workspaceId, nowMs, expandUsed, log);
      if (!terms) throw new Fail(503, "AI_UNAVAILABLE");
      return json({ ok: true, terms });
    } catch (e) {
      if (e instanceof Fail) {
        if (e.status >= 500) log("failed", { stage: e.code, status: e.status });
        return json({ ok: false, error: e.code }, e.status);
      }
      log("internal_error");
      return json({ ok: false, error: "INTERNAL_ERROR" }, 500);
    }
  };
}
