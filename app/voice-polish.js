// REC-말로남기기 [다듬기](요청 5457, 설계 docs/design/voice-day-record.md 12절): 받아 쓴 글을 서버 AI에 한 번 보내 다듬은 글을 받는다.
// 글 하나만 보낸다(ai-assist kind=voice_polish). 오타·군소리·문단 규칙과 답 검사는 서버(voice-polish.ts)가 하고, 이 파일은 받은 글을 돌려줄 뿐 저장하지 않는다.
import {callAiAssist} from './basket-ai-summary.js';
import {aiOn, AI_OFF_CODE} from './ai-on.mjs';
import {FULL_APP} from './full-app.mjs';
import {cleanVoice} from './voice-model.mjs';

/** [다듬기]를 그릴 계정인가: 운영자 기능(full_app)이고 AI를 쓰는 계정. 답을 못 읽었으면 그리지 않는다. 막는 것은 서버다. */
export const canPolish = (features, on = aiOn()) => Array.isArray(features) && features.includes(FULL_APP) && on;

export const POLISH_LABEL = '다듬기';
export const POLISHING_TEXT = '다듬는 중…';
export const POLISHED_TEXT = '다듬었어요';
export const POLISH_SAME_TEXT = '다듬을 곳이 없어요';
export const POLISH_DROP_TEXT = '글이 바뀌어 다듬기를 멈췄어요';
export const UNDO_LABEL = '되돌리기';
export const POLISH_FAIL = '다듬지 못했어요 · 글은 그대로예요';
const CAP = '이번 달 AI 한도를 다 써서 다듬을 수 없어요';
const OFF = '이 계정에서는 다듬기를 쓸 수 없어요';
const NOT_READY = '다듬기가 아직 준비되지 않았어요';
const TEXT = Object.freeze({
  offline: '인터넷이 끊겨 다듬지 못했어요', daily_limit: '오늘 AI를 쓸 수 있는 횟수를 다 썼어요',
  monthly_limit: CAP, ai_monthly_cap: CAP, [AI_OFF_CODE]: OFF, feature_off: OFF, forbidden: OFF,
  not_ready: NOT_READY, unsupported_kind: NOT_READY, ai_not_configured: '지금은 AI를 쓸 수 없어요',
  session_required: '다시 로그인한 뒤 눌러 주세요', ai_busy: 'AI가 바빠요 · 잠시 뒤 다시 눌러 주세요', ai_timeout: 'AI 답이 늦어 멈췄어요 · 다시 눌러 주세요',
});
/** 반환 {ok:true, text} | {ok:false, message}. 던지지 않는다. */
export async function askPolish(text, {call = callAiAssist, rt = globalThis.window?.KPTURuntime} = {}) {
  const got = await call({kind: 'voice_polish', text}, {rt}).catch(() => null);
  if (!got?.ok) return {ok: false, message: TEXT[got?.code] || POLISH_FAIL};
  const clean = typeof got.data?.text === 'string' ? cleanVoice(got.data.text) : '';
  return clean ? {ok: true, text: clean} : {ok: false, message: POLISH_FAIL};
}
