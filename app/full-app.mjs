// 이용자 기능 줄이기(이슈 5071, docs/design/slim-users.md 1절): 서버 기능 답(app_my_features 목록)을 읽는 규칙 한 곳. DOM·네트워크 없음.
// - full_app = 줄이지 않은 전체 기능(드라이브·사진·돌아보기 화면, 업무 자료 쓰기, 한글 편집). 통화(calls) 작업공간은 full_app 줄이 아직 없어도
//   전체 기능으로 본다 — 화면이 DB보다 먼저 나가도 운영자 화면이 잠기지 않게(안전장치).
// - AI = ai_no_cap(운영자, 한도 없음) 또는 ai_on(월 한도 안에서 켬).
// - 목록이 아니면(아직 모름·못 읽음) 모두 켬으로 본다: 운영자 화면이 답을 기다리는 동안 줄이 빠졌다 생기지 않게. 막는 것은 서버다(화면 판정은 보안이 아님).
export const FULL_APP = 'full_app';
const AI_KEYS = Object.freeze(['ai_no_cap', 'ai_on']);
/** 기능 목록에 그 키가 있나(모르면 있음). */
export const hasKey = (features, key) => !Array.isArray(features) || features.includes(key) || (key === FULL_APP && features.includes('calls'));
export const isFullApp = features => hasKey(features, FULL_APP);
export const isAiOn = features => !Array.isArray(features) || AI_KEYS.some(key => features.includes(key));
