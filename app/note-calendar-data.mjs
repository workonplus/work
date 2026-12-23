// CALBLK ③ 노트 달력 블록의 일정 읽기(요청 4349, 설계 6절). 원본은 구글: 열 때마다 지금 일정을 읽고, 노트에도 이 기기에도 남기지 않는다.
// 주소는 홈과 같은 한 곳(home-first-reads.mjs), 토큰은 부르는 사람 것(Edge google-calendar). 일정 화면의 읽기(calendar-persistence.js)는 불러오는 순간
// 일정 화면 상태·기기 저장본을 움직이는 화면 부품이라 여기서 부르지 않는다. 같은 규칙만 따른다: 5분 안의 답은 먼저 보이고 늘 뒤에서 다시 읽는다(메모리만).
import {eventsPath, CALENDAR_STATUS_PATH} from './home-first-reads.mjs';

const TTL_MS = 5 * 60 * 1000;
const kept = new Map(), flights = new Map();
let gen = 0;
const ownerOf = rt => rt?.session?.read?.()?.user?.id || rt?.context?.read?.()?.user?.id || '';
export function dropCalendarReads() { gen += 1; kept.clear(); flights.clear(); }

// 캘린더 id → 노트에 적는 짧은 키(sha-256 앞 12자).
export async function calendarKey(id) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(id))));
  return [...bytes.slice(0, 6)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function readNow(rt, first, end) {
  const [status, events] = await Promise.allSettled([rt.api(CALENDAR_STATUS_PATH), rt.api(eventsPath(first, end))]);
  const st = status.status === 'fulfilled' ? status.value : null, ev = events.status === 'fulfilled' ? events.value : null;
  if (st?.connected === false) return {state: 'off'};
  if (!st || !Array.isArray(ev?.events) || (ev.warning && !ev.events.length)) return {state: 'fail'};
  const calendars = (Array.isArray(st.calendars) ? st.calendars : []).filter(c => c?.id);
  const keys = new Map(await Promise.all([...new Set([...calendars.map(c => c.id), ...ev.events.map(e => e.calendarId)])].filter(Boolean).map(async id => [id, await calendarKey(id)])));
  // 고를 수 있는 캘린더 = 일정 화면에서 보이게 고른 것(서버가 그것만 읽어 준다).
  const shown = new Set(st.selected || []);
  return {state: 'ok', events: ev.events, colors: {calendars, colors: st.colors || {}, eventColors: ev.eventColors || {}}, keys, partial: !!ev.warning,
    calendars: calendars.filter(c => !shown.size || shown.has(c.id)).map(c => ({id: c.id, key: keys.get(c.id), name: String(c.summary || '캘린더')}))};
}
// {cached: 5분 안에 읽은 답 또는 null, fresh: 지금 읽는 약속(실패해도 {state:'fail'})}. 같은 기간을 묻는 블록이 여럿이어도 한 번만 읽는다.
export function readCalendar(rt, first, end) {
  const owner = ownerOf(rt), key = `${owner}|${first}|${end}`, hit = kept.get(key);
  if (!rt?.api || !owner) return {cached: null, fresh: Promise.resolve({state: 'fail'})};
  if (!flights.has(key)) {
    const mine = gen, flight = readNow(rt, first, end).catch(() => ({state: 'fail'})).then(out => {
      if (flights.get(key) === flight) flights.delete(key);
      if (mine !== gen || ownerOf(rt) !== owner) return {state: 'stale'};
      if (out.state === 'ok') { for (const [k, v] of kept) if (Date.now() - v.at >= TTL_MS) kept.delete(k); kept.set(key, {at: Date.now(), out}); } else kept.delete(key);
      return out;
    });
    flights.set(key, flight);
  }
  return {cached: hit && Date.now() - hit.at < TTL_MS ? hit.out : null, fresh: flights.get(key)};
}
globalThis.window?.addEventListener?.('kptu:session-changed', dropCalendarReads);
