// AI-사용량줄: 홈 'AI 사용량' 줄이 금액을 셈하는 단가·상한. drive-summary(.mjs, Node 시험·Deno 배포 양쪽)가 읽으므로 .mjs로 둔다.
// - Gemini(회사 PC 전사·분석 스크립트) 모델별 단가의 유일한 출처. 바뀌면 여기만 고친다.
// - OpenAI 기본 단가·이번 달 상한은 _shared/ai-model.ts(DEFAULT_PRICE_*)·ai-assist·collector-feed(MONTHLY_LIMIT_KRW)가 원래 출처이고,
//   여기 값이 그것과 같은지 tests/security/drive-summary-ai-usage.test.mjs가 대조한다(다르면 CI 실패).
// 100만 토큰당 원, 1달러 = 1,400원.
export const KRW_PER_USD = 1400;
const usd = n => Math.round(n * KRW_PER_USD * 100) / 100;
export const OPENAI_DEFAULT_IN_KRW = 140;
export const OPENAI_DEFAULT_OUT_KRW = 700;
// OpenAI 모델별 단가(달러/100만 토큰, Standard·짧은 입력). 공식 가격표 https://developers.openai.com/api/docs/pricing 2026-12-29 확인.
// - 기본 단가(위 두 줄)는 gpt-6-luna 값이다. 설정(WEB2_AI_MODEL·app_ai_workspace_settings.default_model)이 다른 모델이면 여기 값으로 센다.
// - cached: 캐시에서 읽은 입력. 캐시에 쓴 입력은 모든 모델이 입력의 1.25배(30분)·2.5배(12시간).
export const OPENAI_PRICES = Object.freeze([
  { model: 'gpt-6-luna', input: 0.10, cached: 0.01, output: 0.50 },
  { model: 'gpt-6.1-terra', input: 1.00, cached: 0.05, output: 5.00 },
  { model: 'gpt-6.2-sol', input: 2.00, cached: 0.10, output: 10.00 },
  { model: 'gpt-6.3-astra', input: 8.00, cached: 0.40, output: 40.00 },
]);
export const OPENAI_WEB_SEARCH_USD = 0.01;       // 웹 검색 도구 1번(1,000번 10달러). 검색 글 토큰은 입력 토큰에 이미 들어 있다.
export const OPENAI_LONG_INPUT_TOKENS = 272000;  // 넘으면 그 요청 전체가 입력 2배·출력 1.5배
// 날짜 붙은 이름(gpt-6-luna-2026-…)은 같은 모델로 본다. 표에 없으면 null.
export function openAiPriceRow(model) {
  const m = String(model || '').trim().toLowerCase();
  return OPENAI_PRICES.find(p => m === p.model || m.startsWith(`${p.model}-20`)) ?? null;
}
// 100만 토큰당 원. 기본 모델·표에 없는 모델은 base(운영 비밀값 단가 또는 기본 단가).
export function openAiPriceFor(model, base) {
  const p = openAiPriceRow(model);
  return p && p.model !== 'gpt-6-luna' ? { input: usd(p.input), output: usd(p.output) } : base;
}
const tokens = v => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);
/**
 * OpenAI Responses 답의 사용량을 '청구 환산 토큰'으로 바꾼다. 사용 기록 표에는 토큰 칸 두 개뿐이라, 값이 다른 토큰(캐시 읽기·쓰기)과
 * 토큰이 아닌 요금(웹 검색)을 같은 값의 보통 입력 토큰 수로 바꿔 넣는다. 그래서 단가를 곱하면 청구 금액이 된다.
 * - 생각 토큰은 output_tokens에, 캐시·이미지·파일 토큰은 input_tokens에 이미 들어 있다(따로 더하지 않는다).
 * - 표에 없는 모델은 캐시 할인을 빼지 않는다(낮게 세지 않게).
 * @param {unknown} raw @param {unknown} [model]
 * @returns {{ input: number, output: number }}
 */
export function billedUsage(raw, model) {
  const r = raw && typeof raw === 'object' ? /** @type {Record<string, any>} */ (raw) : {};
  const u = r.usage && typeof r.usage === 'object' ? r.usage : {};
  const all = tokens(u.input_tokens), d = u.input_tokens_details && typeof u.input_tokens_details === 'object' ? u.input_tokens_details : {};
  const row = openAiPriceRow(model ?? r.model);
  const cached = Math.min(tokens(d.cached_tokens), all);
  const write = Math.min(tokens(d.cache_write_tokens), all - cached);
  const write12 = Math.min(tokens(d.cache_write_tokens_details?.ttl_12h_tokens), write);
  let input = all - (row ? cached * (1 - row.cached / row.input) : 0) + write * 0.25 + write12 * 1.25;
  let output = tokens(u.output_tokens);
  if (all > OPENAI_LONG_INPUT_TOKENS) { input *= 2; output *= 1.5; }
  // 검색(action.type 'search')만 요금이 붙는 것으로 센다. 종류가 없으면 검색으로 본다.
  const searches = (Array.isArray(r.output) ? r.output : []).filter(o => o?.type === 'web_search_call' && (o.action?.type ?? 'search') === 'search').length;
  input += searches * OPENAI_WEB_SEARCH_USD * 1_000_000 / (row ?? OPENAI_PRICES[0]).input;
  return { input: Math.round(input), output: Math.round(output) };
}
/**
 * 답을 받지 못했지만(시간 초과·답 읽기 실패) OpenAI가 이미 썼을 수 있는 호출의 추정 토큰. ai-assist·collector-feed와 같은 셈
 * (재료 글자 × 2 + 출력 상한). 그림·파일은 글자 수로 알 수 없어 하나에 2,000토큰으로 둔다.
 * @param {Record<string, any>} body Responses 요청 몸통
 */
export function guessChargedUsage(body) {
  let input = 0;
  const text = v => { if (typeof v === 'string') input += [...v].length * 2; };
  for (const m of Array.isArray(body?.input) ? body.input : []) {
    if (!Array.isArray(m?.content)) { text(m?.content); continue; }
    for (const c of m.content) { if (typeof c?.text === 'string') text(c.text); else input += 2000; }
  }
  return { input_tokens: input, output_tokens: tokens(body?.max_output_tokens) };
}
export const AI_MONTHLY_LIMIT_ASSIST_KRW = 15000; // ai-assist: Web2 AI 기능 전체
export const AI_MONTHLY_LIMIT_FEED_KRW = 6000;    // collector-feed: 텔레그램·통화 판정
export const AI_MONTHLY_LIMIT_NEWS_KRW = 5000;    // news-feed·outside-feed: 뉴스 요약·제목·[번역]·사회운동 [번역](_shared/news-days.ts)
// 2025년 Google 공식 가격표 기준(유료 등급, 20만 토큰 이하 요청). 음성 입력은 글 입력보다 비싸 따로 둔다.
// 모델 이름 앞부분으로 찾고(긴 것부터), 표에 없는 모델은 가장 비싼 줄(GEMINI_UNKNOWN_PRICE)로 세고 화면에 '단가 미확인'을 붙인다.
export const GEMINI_PRICES = Object.freeze([
  // Gemini 3.5 Flash-Lite(공식 가격표 2026-11-12: 입력 글·그림·영상·소리 0.30달러, 출력 2.50달러 — 생각 토큰 포함)
  { prefix: 'gemini-3.5-flash-lite', input: usd(0.30), audio: usd(0.30), output: usd(2.50) },
  { prefix: 'gemini-2.5-flash-lite', input: usd(0.10), audio: usd(0.30), output: usd(0.40) },
  { prefix: 'gemini-2.5-flash', input: usd(0.30), audio: usd(1.00), output: usd(2.50) },
  { prefix: 'gemini-2.5-pro', input: usd(1.25), audio: usd(1.25), output: usd(10.00) },
  { prefix: 'gemini-2.0-flash-lite', input: usd(0.075), audio: usd(0.075), output: usd(0.30) },
  { prefix: 'gemini-2.0-flash', input: usd(0.10), audio: usd(0.70), output: usd(0.40) },
  // 회의 녹음 전사 모델(Google Gemini API 가격표, 2026-11 확인): 녹음 파일용·실시간용
  { prefix: 'gemini-3.5-transcribe-live', input: usd(3.50), audio: usd(3.50), output: usd(21.00) },
  { prefix: 'gemini-3.5-transcribe', input: usd(2.00), audio: usd(2.00), output: usd(12.00) },
].sort((a, b) => b.prefix.length - a.prefix.length));
export const GEMINI_UNKNOWN_PRICE = Object.freeze({ prefix: '', input: usd(2.00), audio: usd(2.00), output: usd(12.00) });
export function geminiPrice(model) {
  const m = String(model || '').toLowerCase();
  return GEMINI_PRICES.find(p => m.startsWith(p.prefix)) ?? null;
}
// 음성 토큰은 입력 토큰의 일부다(Gemini usageMetadata.promptTokensDetails의 AUDIO). 출력에는 생각 토큰을 더해 보낸다.
export function geminiKrw(model, input, audio, output) {
  const p = geminiPrice(model) ?? GEMINI_UNKNOWN_PRICE;
  const i = Math.max(input, 0), a = Math.min(Math.max(audio, 0), i);
  return ((i - a) * p.input + a * p.audio + Math.max(output, 0) * p.output) / 1_000_000;
}
