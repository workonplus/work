// UI-앱안알림 2단계: 바깥 연결(Google·원드라이브)이 끊겼는지의 한 곳. 새 서버 호출은 없다 — 이미 하던 읽기가 결과를 알려 준다.
// - google: 구글이 토큰 갱신을 거절함(만료·취소 — 서버 답 '재인증'). 잠깐의 통신 오류·시간 초과·사용량 제한은 아니다(그 답은 아무것도 바꾸지 않는다).
// - google_tasks·google_calendar: 연결은 됐지만 동의 화면에서 그 권한 칸을 빠뜨림(할 일 읽기 needs_reconnect · 캘린더 답 scope_missing).
//   알리는 곳: google-tasks.js의 할 일 읽기(overview), home-first-reads.mjs tellCalendarLink(홈·일정 화면의 캘린더 읽기).
// - onedrive: diary-onedrive.js의 원드라이브 호출이 onedrive_auth_expired면 끊김, 다른 호출이 성공하면 풀림.
// 값은 이 탭 메모리에만 있다(기기 저장 없음). 맨 위 알림 줄(notice-lines.js)이 구독해 '연결 끊김' 줄을 그린다.
export const LINK_SOURCES = Object.freeze(['google', 'google_tasks', 'google_calendar', 'onedrive']);
const state = new Map(), listeners = new Set();
export function reportLink(source, broken) {
  if (!LINK_SOURCES.includes(source)) return;
  const next = broken === true;
  if ((state.get(source) === true) === next) return;
  state.set(source, next);
  for (const fn of listeners) { try { fn(source, next); } catch {} }
}
// 구글 읽기 하나의 결과. kind 'tasks'|'calendar', state 'expired'(갱신 거절) | 'scope'(그 권한 칸 빠짐) | 'ok' | 'none'(연결한 적 없음), 그 밖은 모름(그대로 둔다).
// part: 캘린더는 읽기가 둘(목록·일정)이고 권한 칸도 따로라, 하나가 되어도 다른 하나가 막혀 있으면 줄을 끄지 않는다.
const missing = {tasks:new Set(), calendar:new Set()};
export function reportGoogle(kind, state, part = '') {
  const parts = missing[kind];
  if (!parts || !['expired', 'scope', 'ok', 'none'].includes(state)) return;
  if (state === 'scope') parts.add(part); else if (state === 'ok') parts.delete(part); else for (const set of Object.values(missing)) set.clear();
  reportLink('google', state === 'expired');
  for (const [name, set] of Object.entries(missing)) reportLink(`google_${name}`, set.size > 0);
}
export const brokenLinks = () => LINK_SOURCES.filter(source => state.get(source) === true);
export function onLinkState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
// 로그인한 사람이 바뀌면 앞사람의 연결 상태를 버린다.
export function resetLinks() { const was = brokenLinks(); state.clear(); for (const set of Object.values(missing)) set.clear(); for (const source of was) for (const fn of listeners) { try { fn(source, false); } catch {} } }
