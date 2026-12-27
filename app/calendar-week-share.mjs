// 요청 4823 ②: 홈이 읽은(또는 읽는 중인) 그 주 일정·캘린더 목록 답을 메모리에 잠깐 들고, 그 안에 드는 기간을 묻는 곳(잊지 말기 '다가오는 것',
// forget-upcoming.js)이 같은 답을 쓰게 한다 — 홈을 열 때 같은 google-calendar 요청이 겹쳐 나가지 않는다.
// 메모리만(기기 저장 없음). 1분이 지나거나, 일정이 바뀌거나(kptu:calendar-changed), 사람·작업공간이 다르면 쓰지 않는다.
const TTL_MS = 60 * 1000;
let week = null;
const scopeOf = rt => { const c = rt?.context?.read?.(); return c?.user?.id ? `${c.user.id}:${c.workspace?.id || ''}` : ''; };
const ms = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? Date.parse(`${v}T00:00:00+09:00`) : Date.parse(v);
// from·to: 읽은 기간(ms). events·status: 그 요청의 답을 기다리는 약속(status는 못 읽으면 null).
export function shareCalendarWeek({rt, from, to, events, status}) {
  events.catch(() => {}); // 실패는 물은 곳들이 저마다 받는다
  const mine = week = {scope: scopeOf(rt), from, to, events, status, at: Date.now(), now: {events: null, status: null}};
  events.then(list => { if (Array.isArray(list) && !list.partial) mine.now.events = list; }, () => {});
  Promise.resolve(status).then(got => { mine.now.status = got || null; }, () => {});
}
export function dropCalendarWeek() { week = null; }
const live = rt => week && week.scope && week.scope === scopeOf(rt) && Date.now() - week.at < TTL_MS ? week : null;
// 캘린더 목록 답만(기간과 상관없음). 없으면 null.
export const sharedCalendarStatus = rt => live(rt)?.status || null;
// 이미 와 있는 답만 곧바로(기다리지 않음): 일정 화면이 처음 열릴 때 새로 읽는 동안 먼저 그린다(calendar-persistence.js). 늘 곧바로 다시 읽으므로 1분 제한은 두지 않는다.
// 일정이 바뀌었거나 사람·작업공간이 다르면 없다. 캘린더 목록 답이 아직이면 null, 일정만 아직이면 events가 null.
export function arrivedCalendarWeek(rt) {
  const w = week && week.scope && week.scope === scopeOf(rt) ? week : null;
  return w?.now.status?.connected && !w.now.status.warning ? {from: w.from, to: w.to, at: w.at, ...w.now} : null;
}
// [from, to)를 통째로 담은 답이 있으면 {events, status}를 주는 약속, 없으면 null.
export function sharedCalendar({rt, from, to}) {
  const w = live(rt);
  if (!w || w.from > from || w.to < to) return null;
  return Promise.all([w.events, w.status]).then(([events, status]) => ({events: events.filter(e => ms(e?.start) < to && ms(e?.end) > from), status}));
}
globalThis.window?.addEventListener?.('kptu:calendar-changed', dropCalendarWeek);
// 일정 화면은 이 파일을 새로 받지 않고(첫 화면 무게) 홈이 이미 불러 둔 때만 쓴다.
if (globalThis.window) globalThis.window.KPTUCalendarWeek = {arrived: arrivedCalendarWeek};
