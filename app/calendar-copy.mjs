// 일정 저장본(이 기기의 주인별 사본 — KPTURuntime.ownerCache, 로그아웃·계정 변경 때 runtime이 지움)의 이름·모양·읽기는 여기 한 곳(요청 4823).
// 쓰는 곳은 일정 화면(calendar-persistence.js) 하나다. 홈 '오늘 일정'(journal-data.js)은 읽기만 한다 — 새 기기 저장 없음.
// 모양: {version, owner, status, ranges:{'<owner>|<고른 캘린더>|<시작>|<끝>':{at, s, e, events, eventColors}}}
export const COPY_NAME = 'calendar-events-v1';
export const copyKey = (owner, rt = window.KPTURuntime) => { const prefix = rt?.ownerCache?.prefix; return prefix && owner ? `${prefix}${COPY_NAME}:${owner}` : ''; };
export function readCalendarCopy(owner, rt = window.KPTURuntime) {
  const key = copyKey(owner, rt);
  if (!key) return null;
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v && v.version === 1 && v.owner === owner && v.status?.connected && v.ranges && typeof v.ranges === 'object' ? v : null;
  } catch { return null; }
}
const time = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? Date.parse(`${v}T00:00:00+09:00`) : Date.parse(v);
// [s, e) 기간을 통째로 담은 저장본 가운데 가장 새것의 일정과 확인 시각. 지금 고른 캘린더로 읽은 것만 쓴다. 없으면 null.
export function copiedEvents(copy, s, e) {
  if (!copy) return null;
  const mine = `${copy.owner}|${(copy.status?.selected || []).join(',')}|`;
  let best = null;
  for (const [key, r] of Object.entries(copy.ranges)) {
    if (!key.startsWith(mine) || !Array.isArray(r?.events) || !(r.s <= s && r.e >= e)) continue;
    if (!best || r.at > best.at) best = r;
  }
  return best ? {at: Number(best.at) || 0, events: best.events.filter(ev => time(ev?.start) < e && time(ev?.end) > s)} : null;
}
