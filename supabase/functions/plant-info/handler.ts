// plant-info: 식물 이름 하나로 식물 정보 칸(학명·과·원산지·생활형·크기·서울 겨울나기·한 해·번식·이야기)을 AI가 찾아 돌려준다
// (요청 4910번, 설계 docs/design/plant-info.md, 확정 시안 docs/design/approved/plant-info.html).
//
// 하는 일은 하나다: 로그인한 사람이 준 식물 이름(+있으면 학명)으로 AI에 한 번 묻고, 검사한 칸 JSON을 돌려준다.
// 쓰지 않는다 — 식물 노트에 넣는 것은 화면이 기존 노트 저장 길(주인만 RLS)로 한다. 이 함수는 노트 표를 읽지도 쓰지도 않는다.
// ai-assist는 건드리지 않는다. AI 호출 길(_shared/openai-responses.ts)·열쇠 이름(WEB2_OPENAI_API_KEY)·모델(WEB2_AI_MODEL)·
// 가격 값(WEB2_AI_PRICE_*)은 ai-assist와 같은 것을 그대로 읽는다(새 비밀값 없음).
//
// 누가(verify_jwt=true + 함수 코드에서 다시 확인, ai-assist와 같은 방식):
// - Authorization: Bearer <사용자 로그인>을 Auth 서버(/auth/v1/user)로 확인한다. 위임 열쇠(AI 연결 열쇠)는 401.
// - 그 사람이 owner인 작업공간 행이 정확히 하나일 때만 받는다. 작업공간은 서버가 정한다(화면 값 받지 않음).
// - DB는 모두 그 사람의 로그인 토큰으로 닿는다(서버 키 없음): 작업공간 확인·사용량 읽기·사용량 더하기·이번 달 한도 함수.
// 몸통: {name, sci?} 둘뿐(다른 키가 있으면 400). 이름 1~60자, 학명 0~80자(라틴 글자·공백·점·×·작은따옴표·붙임표만).
// 비용(ai-assist와 같은 세 겹): 이번 달 추정액 상한·사람별 월 한도(app_my_ai_month)·하루 횟수(모든 AI 쓰임 합계 DAILY_TOTAL_LIMIT).
// 웹 검색: OpenAI Responses의 web_search 도구로 먼저 묻고, 그 도구를 못 쓰는 모델이면(요청 거절) 도구 없이 한 번 더 묻는다(모델 지식).
// AI 답은 그대로 믿지 않는다: 칸마다 모양·길이를 검사하고, 맞지 않는 칸은 비운다(지어낸 값보다 빈칸).
// 로그·응답: 코드와 숫자만. 식물 이름·AI 답·오류 원문은 로그에 싣지 않는다.
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { readBoundedJson } from "../_shared/bounded-json.mjs";
import { aiConfigFrom, callOpenAi, estimateKrw, outputText, tokenCount, type Env, type Log, type OpenAiResult } from "../_shared/openai-responses.ts";
import { AI_REASONING_TOKEN_HEADROOM, DEFAULT_AI_MODEL, DEFAULT_PRICE_IN_KRW_PER_MTOK, DEFAULT_PRICE_OUT_KRW_PER_MTOK } from "../_shared/ai-model.ts";
import { DAILY_TOTAL_LIMIT, seoulDay } from "../_shared/ai-daily-usage.mjs";
import { FUNCTION_FEATURES, recordAiUsageEvent } from "../_shared/ai-features.mjs";
import { checkAiUserCap } from "../_shared/ai-user-cap.mjs";
import { cleanPlantInfo, PLANT_INFO_SCHEMA, PLANT_PROMPT, plantInput } from "./model.mjs";

export const KEY_NAME = "WEB2_OPENAI_API_KEY";            // ai-assist와 같은 열쇠(새 비밀값 없음)
export const OPENAI_URL = "https://api.openai.com/v1/responses";
export const MONTHLY_LIMIT_KRW = 15000;                    // ai-assist와 같은 작업공간 월 추정액 상한
export const OPENAI_TIMEOUT_MS = 45000;                    // 웹 검색이 끼면 느리다
export const RETRY_DELAY_MS = 1000;
export const MAX_OUTPUT_TOKENS = 1200;
export const MAX_BODY_BYTES = 1024;
const OPENAI_RESPONSE_BYTES = 256 * 1024;
const AI_FEATURE = FUNCTION_FEATURES["plant-info"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PlantInfoDeps = { env: Env; fetch?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void>; log?: Log };

const cors = { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
class Fail extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message?: string) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}
type Ctx = { sb: string; anon: string; token: string; userId: string; workspaceId: string; doFetch: typeof fetch; log: Log };

// 로그인 토큰으로만 닿는다. 이 함수가 닿는 표·함수는 다섯뿐이다(다른 경로는 거절).
const PATHS = /^(?:app_workspace_members|app_ai_daily_usage|app_ai_usage_events|rpc\/app_my_ai_month|rpc\/app_my_features)(?:\?|$)/;
async function rest(ctx: Omit<Ctx, "workspaceId">, path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<unknown> {
  if (!PATHS.test(path)) throw new Fail(500, "internal_error");
  const headers: Record<string, string> = { apikey: ctx.anon, Authorization: `Bearer ${ctx.token}`, Accept: "application/json" };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.prefer) headers.Prefer = init.prefer;
  const r = await ctx.doFetch(`${ctx.sb}/rest/v1/${path}`, {
    method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) {
    try { await r.body?.cancel(); } catch { /* ignore */ }
    throw new Error(`rest_${r.status}`);
  }
  if (init.method === "PATCH" || r.status === 204 || (init.prefer ?? "").includes("return=minimal")) {
    try { await r.body?.cancel(); } catch { /* ignore */ }
    return null;
  }
  return await readBoundedJson(r, { maxBytes: 64 * 1024 });
}

async function authenticate(req: Request, sb: string, anon: string, doFetch: typeof fetch) {
  const match = (req.headers.get("Authorization") || "").match(/^Bearer\s+([A-Za-z0-9._-]{1,4096})$/);
  if (!match) throw new Fail(401, "session_required");
  let r: Response;
  try { r = await doFetch(`${sb}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${match[1]}` }, signal: AbortSignal.timeout(10000) }); }
  catch { throw new Fail(503, "auth_unavailable"); }
  if ([400, 401, 403, 404].includes(r.status)) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(401, "session_required"); }
  if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(503, "auth_unavailable"); }
  let user: unknown;
  try { user = await readBoundedJson(r, { maxBytes: 64 * 1024 }); } catch { throw new Fail(503, "auth_unavailable"); }
  const id = (user as { id?: unknown })?.id;
  if (typeof id !== "string" || !UUID.test(id)) throw new Fail(401, "session_required");
  if (isDelegatedToken(match[1])) throw new Fail(401, "session_required");
  return { token: match[1], userId: id.toLowerCase() };
}

// private.app_is_workspace_owner와 같은 기준: 본인 행이 role=owner인 작업공간 정확히 하나.
async function ownerWorkspace(ctx: Omit<Ctx, "workspaceId">): Promise<string> {
  let rows: unknown;
  try { rows = await rest(ctx, `app_workspace_members?user_id=eq.${encodeURIComponent(ctx.userId)}&role=eq.owner&select=workspace_id,user_id,role&limit=2`); }
  catch { throw new Fail(503, "auth_unavailable"); }
  if (!Array.isArray(rows) || rows.length !== 1) throw new Fail(403, "forbidden");
  const row = rows[0] as Record<string, unknown>;
  if (row?.role !== "owner" || String(row.user_id).toLowerCase() !== ctx.userId || typeof row.workspace_id !== "string" || !UUID.test(row.workspace_id)) throw new Fail(403, "forbidden");
  return row.workspace_id.toLowerCase();
}

// 식물 화면은 [생활](운영자 기능 키 life) 안에 있다(요청 4882번). 화면 길만 닫혀 있던 것을 서버도 같은 키로 닫는다(이슈 #5071).
// DB 함수 app_my_features()는 인자 없이 로그인 토큰으로만 답한다(화면이 보낸 작업공간·기능 값을 쓰지 않는다). 없음·읽기 실패는 닫힌 쪽.
async function lifeOn(ctx: Ctx): Promise<boolean> {
  let v: unknown;
  try { v = await rest(ctx, "rpc/app_my_features", { method: "POST", body: {} }); } catch { return false; }
  return Array.isArray(v) && v.every((x) => typeof x === "string") && v.includes("life");
}

// 비용 세 겹(ai-assist checkBudget과 같은 기준, 같은 표). 돌려줌: 오늘 내 행(더할 때 씀).
async function checkBudget(ctx: Ctx, nowMs: number, price: { input: number; output: number }) {
  const day = seoulDay(nowMs), monthStart = `${day.slice(0, 7)}-01`;
  const [y, m] = day.slice(0, 7).split("-").map(Number);
  const nextMonthStart = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  let rows: unknown;
  try { rows = await rest(ctx, `app_ai_daily_usage?workspace_id=eq.${encodeURIComponent(ctx.workspaceId)}&day=gte.${monthStart}&day=lt.${nextMonthStart}&select=day,user_id,requests,input_tokens,output_tokens&limit=1000`); }
  catch { throw new Fail(503, "usage_unavailable"); }
  if (!Array.isArray(rows) || rows.length >= 1000) throw new Fail(503, "usage_unavailable");
  let input = 0, output = 0, today: Record<string, unknown> | null = null;
  for (const raw of rows as Record<string, unknown>[]) {
    input += tokenCount(raw?.input_tokens); output += tokenCount(raw?.output_tokens);
    if (raw?.day === day && String(raw.user_id).toLowerCase() === ctx.userId) today = raw;
  }
  if (estimateKrw(input, output, price) >= MONTHLY_LIMIT_KRW) throw new Fail(429, "monthly_limit");
  // 사람별 월 한도·AI 끔(이슈 #5071): DB 함수가 없거나(404) 읽지 못하면 닫힌 쪽 — 건너뛰지 않는다(AI를 끈 작업공간이 열리지 않게).
  let month: unknown = null;
  try { month = await rest(ctx, "rpc/app_my_ai_month", { method: "POST", body: { p_workspace: ctx.workspaceId } }); }
  catch { throw new Fail(503, "usage_unavailable"); }
  const cap = await checkAiUserCap(() => Promise.resolve(month), { price });
  if (!cap.ok) throw new Fail(cap.status, cap.code, cap.message);
  const used = tokenCount(today?.requests);
  if (used >= DAILY_TOTAL_LIMIT) throw new Fail(429, "daily_limit");
  return { day, requests: used, input: tokenCount(today?.input_tokens), output: tokenCount(today?.output_tokens) };
}

// 부른 뒤 오늘 행에 더하고(ai-assist writeUsage와 같은 행), 기능별 표에도 1행(숫자·모델·기능 키만).
async function writeUsage(ctx: Ctx, budget: { day: string; requests: number; input: number; output: number }, used: { input: number; output: number; calls: number }, model: string, nowMs: number) {
  try {
    await rest(ctx, "app_ai_daily_usage?on_conflict=workspace_id,user_id,day", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { workspace_id: ctx.workspaceId, user_id: ctx.userId, day: budget.day, requests: budget.requests + 1, input_tokens: budget.input + used.input, output_tokens: budget.output + used.output, updated_at: new Date(nowMs).toISOString() },
    });
  } catch { ctx.log("usage_record_failed"); }
  await recordAiUsageEvent(
    (row) => rest(ctx, "app_ai_usage_events", { method: "POST", prefer: "return=minimal", body: row }),
    { workspaceId: ctx.workspaceId, day: budget.day, feature: AI_FEATURE, model, calls: used.calls, input: used.input, output: used.output },
    (code, detail) => ctx.log(code, detail),
  );
}

export function createPlantInfoHandler(deps: PlantInfoDeps) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? (() => Date.now());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log: Log = deps.log ?? ((code, detail) => console.warn(JSON.stringify({ fn: "plant-info", code, ...(detail ?? {}) })));
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      const sb = (deps.env("SUPABASE_URL") ?? "").replace(/\/+$/, ""), anon = deps.env("SUPABASE_ANON_KEY") ?? "";
      if (!sb || !anon) throw new Fail(503, "not_configured");
      // 로그인·owner 확인이 먼저다. 그 전에는 몸통을 읽지 않는다.
      const auth = await authenticate(req, sb, anon, doFetch);
      if (req.method !== "POST") throw new Fail(405, "method_not_allowed");
      const base = { sb, anon, token: auth.token, userId: auth.userId, doFetch, log };
      const ctx: Ctx = { ...base, workspaceId: await ownerWorkspace(base) };
      if (!await lifeOn(ctx)) throw new Fail(403, "feature_off");
      if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) throw new Fail(413, "body_too_large");
      let body: unknown;
      try { body = await readBoundedJson(req, { maxBytes: MAX_BODY_BYTES }); } catch { throw new Fail(400, "invalid_request"); }
      const input = plantInput(body);
      if (!input) throw new Fail(400, "invalid_request");
      const config = aiConfigFrom(deps.env, { keyName: KEY_NAME, model: DEFAULT_AI_MODEL, priceIn: DEFAULT_PRICE_IN_KRW_PER_MTOK, priceOut: DEFAULT_PRICE_OUT_KRW_PER_MTOK });
      if (!config) throw new Fail(503, "ai_not_configured");
      const nowMs = now(), budget = await checkBudget(ctx, nowMs, config.price);
      const ask = (search: boolean) => callOpenAi({ doFetch, sleep, log }, config.key, {
        model: config.model,
        ...(search ? { tools: [{ type: "web_search" }], tool_choice: "auto" } : {}),
        input: [{ role: "system", content: PLANT_PROMPT }, { role: "user", content: JSON.stringify(input) }],
        text: { format: { type: "json_schema", name: "plant_info", strict: true, schema: PLANT_INFO_SCHEMA } },
        max_output_tokens: MAX_OUTPUT_TOKENS + AI_REASONING_TOKEN_HEADROOM,
        store: false,
      }, { url: OPENAI_URL, timeoutMs: OPENAI_TIMEOUT_MS, retryDelayMs: RETRY_DELAY_MS, maxResponseBytes: OPENAI_RESPONSE_BYTES });
      const used = { input: 0, output: 0, calls: 0 };
      // 답을 못 받은 호출(시간 초과·답 읽기 실패)도 OpenAI가 썼을 수 있어 추정으로 센다(ai-assist와 같은 셈).
      const count = (r: OpenAiResult) => {
        if (r.ok) { used.input += r.usage.input; used.output += r.usage.output; used.calls += 1; }
        else if (r.charged) { used.input += (PLANT_PROMPT.length + JSON.stringify(input).length) * 2; used.output += MAX_OUTPUT_TOKENS + AI_REASONING_TOKEN_HEADROOM; used.calls += 1; }
      };
      let searched = true, result = await ask(true);
      count(result);
      // 웹 검색 도구를 못 쓰는 모델·계정이면(요청 거절, 토큰 안 씀) 도구 없이 한 번 더(모델 지식으로).
      if (!result.ok && result.code === "ai_invalid_response" && !result.charged) { log("plant_search_off"); searched = false; result = await ask(false); count(result); }
      if (used.calls) await writeUsage(ctx, budget, used, config.model, nowMs);
      if (!result.ok) throw new Fail(result.code === "ai_not_configured" ? 503 : 502, result.code);
      const text = outputText(result.raw);
      let parsed: unknown = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
      const info = cleanPlantInfo(parsed);
      if (!info) throw new Fail(502, "ai_invalid_response");
      return json({ ok: true, info, searched });
    } catch (e) {
      if (e instanceof Fail) {
        if (e.status >= 500) log(e.code);
        return json({ ok: false, error: e.code, ...(e.message !== e.code ? { message: e.message } : {}) }, e.status);
      }
      log("internal_error");
      return json({ ok: false, error: "internal_error" }, 500);
    }
  };
}
