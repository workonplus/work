// S48-15(빠짐31): AI를 부르는 서버 함수가 쓴 토큰을 홈 'AI 사용량' 줄이 세는 기존 표(app_ai_daily_usage)에 더한다.
// - 표·칸·행 단위(작업공간·사용자·날짜 1행)는 ai-assist(writeUsage)·page-ai-draft·meeting-ai-draft와 같다. 새 표·새 권한 없음.
// - 날짜는 ai-assist와 같은 서울 날짜(seoulDays)라 같은 날 같은 행에 더해진다. advanced_requests는 그대로 둔다.
// - 횟수(requests)는 더하지 않고 토큰만 더한다(CC 11/02): ai-assist는 requests를 하루 80회 한도(DAILY_TOTAL_LIMIT)·자료 요약 채우기 상한으로 쓰므로,
//   자료를 많이 올린 날 다른 AI 기능이 막히지 않게 한다. 월 비용 한도·홈 사용량 표시는 토큰으로 센다.
// - 숫자만 넣는다(재료 글·AI 답·파일 이름은 넣지 않음). 기록 실패는 본 작업을 막지 않는다: 던지지 않고 오류 코드만 남긴다.
// - Node 시험·Deno 배포 양쪽에서 읽으므로 .mjs로 둔다(ai-prices.mjs와 같은 방식).
// - S70-55 I-3: 토큰을 더하는 두 길(recordAiDailyUsage·addAiRequest usage)은 기능 키(feature)를 받아 기능별 표(app_ai_usage_events)에도
//   1행을 넣는다(_shared/ai-features.mjs). 하루 행 기록과 따로 시도하고, 어느 쪽 실패도 본 작업을 막지 않는다.
import { billedUsage, guessChargedUsage } from './ai-prices.mjs';
import { insertWithClient, recordAiUsageEvent } from './ai-features.mjs';

/** @param {unknown} v */
const tok = v => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);

/** @param {number} nowMs */
export function seoulDay(nowMs) {
  const d = new Date(nowMs + 9 * 3600 * 1000);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// 하루 요청 수 한도(모든 AI 쓰임 합계, 10/25 사용자 결정 80). ai-assist(checkBudget)·meeting-transcribe·meeting-ai-draft·page-ai-draft가
// 이 숫자 하나와 서울 날짜 하나로 같은 행(requests)을 센다(REC-멈춤띠계속뜸, S60-26b). 작업공간 설정 daily_request_limit은 하루 한도에 쓰지 않는다.
export const DAILY_TOTAL_LIMIT = 80;

/** @param {unknown} requests */
export const overDailyLimit = requests => tok(requests) >= DAILY_TOTAL_LIMIT;

// 오늘(서울 날짜) 행을 읽는다. 읽지 못하면 row=null(지금까지와 같이 본 작업을 막지 않음). 작업공간·사용자는 서버가 확인한 값만 넘긴다.
/**
 * @param {any} admin
 * @param {{ workspaceId: string, userId: string, nowMs?: number }} opts
 * @returns {Promise<{ day: string, row: any, over: boolean }>}
 */
export async function readTodayAiUsage(admin, { workspaceId, userId, nowMs = Date.now() }) {
  const day = seoulDay(nowMs);
  let row = null;
  try {
    const { data, error } = await admin.from('app_ai_daily_usage')
      .select('requests,advanced_requests,input_tokens,output_tokens')
      .eq('workspace_id', workspaceId).eq('user_id', userId).eq('day', day).maybeSingle();
    if (!error && data) row = data;
  } catch { row = null; }
  return { day, row, over: overDailyLimit(row?.requests) };
}

// AI 한 번 부른 뒤 같은 행에 요청 1·토큰을 더한다(readTodayAiUsage가 준 day·row 그대로). 실패는 던지지 않고 'failed'.
// usage를 넘기면(부른 뒤) feature·model로 기능별 표에도 1행(호출 1). usage 없이 부르기 전 횟수만 셀 때는 기능별 행을 넣지 않는다.
/**
 * @param {any} admin
 * @param {{ workspaceId: string, userId: string, day: string, row: any, usage?: any, feature?: string, model?: string, nowMs?: number, log?: (code: string, detail?: Record<string, unknown>) => void }} opts
 * @returns {Promise<'recorded'|'failed'>}
 */
export async function addAiRequest(admin, { workspaceId, userId, day, row, usage, feature, model, nowMs = Date.now(), log = console.warn }) {
  const u = billedUsage({ usage }, model);
  if (usage && typeof usage === 'object') {
    await recordAiUsageEvent(insertWithClient(admin), {
      workspaceId, day, feature, model, calls: 1, input: u.input, output: u.output,
    }, log);
  }
  try {
    const { error } = await admin.from('app_ai_daily_usage').upsert({
      workspace_id: workspaceId, user_id: userId, day,
      requests: tok(row?.requests) + 1,
      advanced_requests: tok(row?.advanced_requests),
      input_tokens: tok(row?.input_tokens) + u.input,
      output_tokens: tok(row?.output_tokens) + u.output,
      updated_at: new Date(nowMs).toISOString(),
    }, { onConflict: 'workspace_id,user_id,day' });
    return error ? 'failed' : 'recorded';
  } catch { return 'failed'; }
}

// 요청 하나 동안 부른 AI 횟수·토큰을 모은다. raw는 OpenAI Responses 응답(usage.input_tokens·output_tokens).
// 모델 이름은 응답의 model(실제로 쓴 모델) — 마지막 호출 값. 숫자·이름만 모은다.
// addCharged: 답을 받지 못한 호출(시간 초과·답 읽기 실패)의 추정 토큰. body는 보낸 요청 몸통(글은 길이만 센다).
/** @returns {{ add: (raw: unknown) => void, addCharged: (body: any) => void, readonly calls: number, readonly input: number, readonly output: number, readonly model: string }} */
export function createAiUsageMeter() {
  const m = { calls: 0, input: 0, output: 0, model: '' };
  return {
    add(raw) {
      const u = billedUsage(raw);
      m.calls += 1;
      m.input += u.input;
      m.output += u.output;
      if (raw && typeof raw === 'object' && typeof raw.model === 'string') m.model = raw.model;
    },
    addCharged(body) { this.add({ usage: guessChargedUsage(body), model: body?.model }); },
    get calls() { return m.calls; },
    get input() { return m.input; },
    get output() { return m.output; },
    get model() { return m.model; },
  };
}

// admin: service role supabase-js 클라이언트. 작업공간·사용자는 서버가 DB·로그인에서 확인한 값만 넘긴다(화면 값 불신).
// 돌려주는 값: 'skipped'(부른 AI 없음) | 'recorded' | 'failed'. 어떤 경우에도 던지지 않는다.
// feature: 기능 키(_shared/ai-features.mjs). 기능별 표 1행(호출 수·토큰·모델)은 하루 행과 따로 넣는다(그쪽 실패도 던지지 않음).
/**
 * @param {any} admin
 * @param {{ workspaceId?: string, userId?: string, feature?: string, meter?: { calls: number, input: number, output: number, model?: string }, nowMs?: number, log?: (msg: string, detail?: Record<string, unknown>) => void }} [opts]
 * @returns {Promise<'skipped'|'recorded'|'failed'>}
 */
export async function recordAiDailyUsage(admin, { workspaceId, userId, feature, meter, nowMs = Date.now(), log = console.warn } = {}) {
  if (meter && meter.calls >= 1) {
    await recordAiUsageEvent(insertWithClient(admin), {
      workspaceId, nowMs, feature, model: meter.model, calls: meter.calls, input: meter.input, output: meter.output,
    }, log);
  }
  try {
    if (!meter || meter.calls < 1) return 'skipped';
    if (!workspaceId || !userId) throw Object.assign(new Error('missing_owner'), { code: 'missing_owner' });
    const day = seoulDay(nowMs);
    const { data: old, error: readError } = await admin.from('app_ai_daily_usage')
      .select('requests,advanced_requests,input_tokens,output_tokens')
      .eq('workspace_id', workspaceId).eq('user_id', userId).eq('day', day).maybeSingle();
    if (readError) throw readError;
    const { error } = await admin.from('app_ai_daily_usage').upsert({
      workspace_id: workspaceId,
      user_id: userId,
      day,
      requests: tok(old?.requests),
      advanced_requests: tok(old?.advanced_requests),
      input_tokens: tok(old?.input_tokens) + meter.input,
      output_tokens: tok(old?.output_tokens) + meter.output,
      updated_at: new Date(nowMs).toISOString(),
    }, { onConflict: 'workspace_id,user_id,day' });
    if (error) throw error;
    return 'recorded';
  } catch (e) {
    try { log('ai usage not recorded', { code: String(e?.code || 'unknown').slice(0, 40) }); } catch { /* 기록 실패 알림도 본 작업을 막지 않는다 */ }
    return 'failed';
  }
}
