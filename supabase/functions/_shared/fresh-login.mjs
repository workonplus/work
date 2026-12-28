// 방금 갱신한 로그인인지(되돌릴 수 없는 일에만 쓴다). 화면은 부르기 직전에 로그인을 한 번 갱신한다.
// Auth가 이미 확인한 열쇠에만 부른다: 여기서는 같은 열쇠의 발급 시각(iat)만 본다. 읽을 수 없으면 '아니다'(닫힌 쪽).
// 기준은 auth-handoff의 위젯 발급과 같다(120초 안, 시계 차이 60초).
import { tokenClaims } from "./delegated-token-guard.mjs";

export const FRESH_SECONDS = 120;
export const AHEAD_SECONDS = 60;

export function isFreshLogin(token, nowMs = Date.now()) {
  const issued = tokenClaims(token)?.iat;
  if (!Number.isSafeInteger(issued)) return false;
  const age = Math.floor(nowMs / 1000) - issued;
  return age <= FRESH_SECONDS && age >= -AHEAD_SECONDS;
}
