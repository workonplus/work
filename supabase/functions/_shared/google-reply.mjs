// 구글 답 가르기 한 곳(OPS-연결끊김알림 2). google-tasks·google-calendar·phone-push·텔레그램 봇이 같은 판정을 쓴다.
// 다시 연결해야만 풀리는 것 둘(① 갱신 거절 ② 권한 모자람)만 참으로 두고, 잠깐의 오류·사용량 제한·앱 값 문제는 섞지 않는다.
// 답 본문에서 정해진 칸(error·reason·status·message)만 본다. 본문은 남기지도 돌려주지도 않는다.

// ① 토큰 갱신 답: 사람이 연결을 끊었거나 만료돼 구글이 거절한 것. invalid_client(앱 값)·5xx·429는 아니다.
export const refreshRefused = body => body?.error === 'invalid_grant';

// ② 403 답: 'scope' = 동의 화면에서 권한 칸을 빠뜨림(다시 연결하면 풀림), 'rate' = 사용량 제한(기다리면 풀림), '' = 그 밖(그 달력·파일만 막힘, API 꺼짐 등).
const RATE = new Set(['ratelimitexceeded', 'userratelimitexceeded', 'quotaexceeded', 'dailylimitexceeded', 'rate_limit_exceeded', 'resource_exhausted']);
const SCOPE = new Set(['insufficientpermissions', 'access_token_scope_insufficient']);
export function forbiddenKind(status, body) {
  if (status !== 403) return '';
  const error = body && typeof body === 'object' && body.error && typeof body.error === 'object' ? body.error : {};
  const list = v => (Array.isArray(v) ? v : []).map(x => String(x?.reason || '').toLowerCase());
  const reasons = [...list(error.errors), ...list(error.details), String(error.status || '').toLowerCase()];
  const message = typeof error.message === 'string' ? error.message.slice(0, 500) : '';
  if (reasons.some(r => RATE.has(r)) || /rate limit|quota|usage limits/i.test(message)) return 'rate';
  if (reasons.some(r => SCOPE.has(r)) || /insufficient authentication scopes|^insufficient permission/i.test(message)) return 'scope';
  return '';
}
