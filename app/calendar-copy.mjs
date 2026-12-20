// 일정 저장본(이 기기의 주인별 사본 — KPTURuntime.ownerCache, 로그아웃·계정 변경 때 runtime이 지움)의 이름·모양·읽기는 여기 한 곳(요청 4823).
// 쓰는 곳은 일정 화면(calendar-persistence.js) 하나다. 홈 '오늘 일정'(journal-data.js)은 읽기만 한다 — 새 기기 저장 없음.
// 모양: {version, owner, status, ranges:{'<owner>|<고른 캘린더>|<시작>|<끝>':{at, s, e, events, eventColors}}}
export const COPY_NAME = 'calendar-events-v1';
export function readCalendarCopy(owner, rt = window.KPTURuntime) {
  const v = owner ? rt?.ownerCache?.read?.(COPY_NAME) : null;
  return v && v.version === 1 && v.owner === owner && v.status?.connected && v.ranges && typeof v.ranges === 'object' ? v : null;
}
const time = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? Date.parse(`${v}T00:00:00+09:00`) : Date.parse(v);
// [s, e) 기간 일정을 저장본에서 고른다: must([시작, 끝) — 꼭 담겨야 하는 날, 기본은 기간 전체)를 담은 것 가운데 가장 새것의 일정과 확인 시각.
// 일정 화면 목록 보기는 오늘부터만 담으므로 그 주 앞쪽 날은 빠질 수 있다 — 쓰는 쪽은 저장본에 줄이 없는 날을 '없음'이라고 하지 않는다.
// 지금 고른 캘린더로 읽은 것만 쓴다. 없으면 null.
export function copiedEvents(copy, s, e, must = [s, e]) {
  if (!copy) return null;
  const mine = `${copy.owner}|${(copy.status?.selected || []).join(',')}|`;
  let best = null;
  for (const [key, r] of Object.entries(copy.ranges)) {
    if (!key.startsWith(mine) || !Array.isArray(r?.events) || !(r.s <= must[0] && r.e >= must[1])) continue;
    if (!best || r.at > best.at) best = r;
  }
  return best ? {at: Number(best.at) || 0, events: best.events.filter(ev => time(ev?.start) < e && time(ev?.end) > s)} : null;
}
