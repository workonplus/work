// AI 켬/끔 판정 한 곳(이용자 기능 줄이기, 이슈 5071 · docs/design/slim-users.md 2-3절). 서버 기능 답(app_my_features) 하나로 본다 — 새 요청 없음.
// - 화면은 AI 단추·칸을 그릴 때 aiOn()이 아니면 그리지 않는다(가리기 아님). 저절로 부르는 것도 부르지 않는다.
// - 안전망: 공용 요청 길(runtime api)과 callAiAssist가 보내기 전에 aiAllowed()를 묻는다. 빠뜨린 화면이 있어도 AI 주소로 요청이 나가지 않는다.
// 막는 것은 서버다(private.app_ai_month_usage). 화면 판정은 보안이 아니다.
import {knownFeatures, settledFeatures} from './my-features.js';
import {isAiOn} from './full-app.mjs';

export const AI_OFF_CODE = 'ai_off';
export const AI_OFF_TEXT = '이 계정에서는 AI 기능을 쓰지 않아요.';
/** 지금 AI 단추·칸을 그릴지(기능 답을 아직 모르면 켬). */
export const aiOn = rt => isAiOn(knownFeatures(rt));
/** 보내기 직전 판정: 기능 답을 받는 중이면 그 답을 기다린다(새로 묻지는 않는다). */
export const aiAllowed = async rt => isAiOn(await settledFeatures(rt));

const AI_FUNCTIONS = new Set(['ai-assist', 'plant-info', 'meeting-ai-draft', 'meeting-ai-ingest', 'document-ai-index', 'page-ai-draft']);
/** 이 요청이 AI를 부르는 주소인가. 자료 요약은 document-actions 안 두 동작, 녹음 이어 붙이기는 meeting-transcribe 안 시작 동작만이다(읽기·되돌리기는 그대로). */
export function isAiRequest(path, body = null) {
  const m = /\/functions\/v1\/([a-z0-9-]+)(?:\?([^#]*))?/.exec(String(path || ''));
  if (!m) return false;
  if (AI_FUNCTIONS.has(m[1])) return true;
  const action = new URLSearchParams(m[2] || '').get('action') || (body && typeof body === 'object' ? body.action : '') || '';
  if (m[1] === 'document-actions') return action === 'brief-start' || action === 'brief-step';
  return m[1] === 'meeting-transcribe' && (action === 'join_start' || action === 'join_retry');
}
/** 공용 요청 길의 문지기: AI 주소가 아니면 null(기다리지 않음), AI 주소면 판정을 기다려 꺼진 계정이면 보내지 않고 AI_OFF_CODE로 끝낸다. */
export function aiGate(path, body, rt = globalThis.window?.KPTURuntime) {
  if (!isAiRequest(path, body)) return null;
  return aiAllowed(rt).then(on => {
    if (!on) throw new rt.RuntimeError(AI_OFF_TEXT, {status: 403, code: AI_OFF_CODE, serverCode: AI_OFF_CODE});
  });
}
if (typeof window !== 'undefined') window.KPTURuntime?.setAiGate?.(aiGate);
