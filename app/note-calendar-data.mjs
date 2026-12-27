// CALBLK ③ 노트 달력 블록의 일정 읽기(요청 4349, 설계 6·12절). 원본은 구글이고, 읽은 답은 노트에도 이 기기에도 남기지 않는다(메모리만).
// 주소는 홈과 같은 한 곳(home-first-reads.mjs), 토큰은 부르는 사람 것(Edge google-calendar). 일정 화면의 읽기(calendar-persistence.js)는 불러오는 순간
// 일정 화면 상태·기기 저장본을 움직이는 화면 부품이라 여기서 부르지 않는다.
// 서버 부름 아끼기: 5분 안에 읽은 답이 있으면 다시 묻지 않는다(그 답 안에 드는 더 짧은 기간도). 이 앱에서 일정이 바뀌면 바로 비운다.
// 연결 확인을 먼저 하고, 연결이 없거나 풀렸으면 일정은 묻지 않는다.
import {eventsPath, CALENDAR_STATUS_PATH} from './home-first-reads.mjs';

const TTL_MS = 5 * 60 * 1000;
const kept = new Map(), flights = new Map(); // kept: 키 → {owner, first, end, at, out}
let gen = 0, link = null, linkFlight = null; // link: 연결 확인 답 {owner, at, value}
const fresh = entry => !!entry && Date.now() - entry.at < TTL_MS;
const ownerOf = rt => rt?.session?.read?.()?.user?.id || rt?.context?.read?.()?.user?.id || '';
const ms = v => Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? `${v}T00:00:00+09:00` : v);
export function dropCalendarEvents() { gen += 1; kept.clear(); flights.clear(); }
export function dropCalendarReads() { dropCalendarEvents(); link = null; linkFlight = null; }

// 캘린더 id → 노트에 적는 짧은 키(sha-256 앞 12자).
export async function calendarKey(id) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(id))));
  return [...bytes.slice(0, 6)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// 연결 확인: 못 읽은 답은 두지 않는다.
function readLink(rt, owner) {
  if (link?.owner === owner && fresh(link)) return Promise.resolve(link.value);
  if (linkFlight?.owner === owner) return linkFlight.run;
  const mine = linkFlight = {owner};
  return mine.run = Promise.resolve(rt.api(CALENDAR_STATUS_PATH)).then(value => { if (linkFlight === mine && value) link = {owner, at: Date.now(), value}; return value; })
    .finally(() => { if (linkFlight === mine) linkFlight = null; });
}
async function readNow(rt, owner, first, end) {
  const st = await readLink(rt, owner);
  if (st?.connected === false) return {state: 'off'};
  // 권한이 풀리면 서버가 캘린더 목록을 빈 채로 알림과 함께 준다.
  if (!st || (st.warning && !st.calendars?.length)) { if (link?.value === st) link = null; return {state: 'fail'}; }
  const ev = await rt.api(eventsPath(first, end));
  if (!Array.isArray(ev?.events) || (ev.warning && !ev.events.length)) return {state: 'fail'};
  const calendars = (Array.isArray(st.calendars) ? st.calendars : []).filter(c => c?.id);
  const keys = new Map(await Promise.all([...new Set([...calendars.map(c => c.id), ...ev.events.map(e => e.calendarId)])].filter(Boolean).map(async id => [id, await calendarKey(id)])));
  // 고를 수 있는 캘린더 = 일정 화면에서 보이게 고른 것(서버가 그것만 읽어 준다).
  const shown = new Set(st.selected || []);
  return {state: 'ok', events: ev.events, colors: {calendars, colors: st.colors || {}, eventColors: ev.eventColors || {}}, keys, partial: !!ev.warning,
    calendars: calendars.filter(c => !shown.size || shown.has(c.id)).map(c => ({id: c.id, key: keys.get(c.id), name: String(c.summary || '캘린더')}))};
}
// 묻지 않고 5분 안에 읽은 답만. 없으면 null.
export function keptCalendar(rt, first, end) {
  const owner = ownerOf(rt); if (!owner) return null;
  if (link?.owner === owner && fresh(link) && link.value.connected === false) return {state: 'off'};
  const same = kept.get(`${owner}|${first}|${end}`); if (fresh(same)) return same.out;
  for (const k of kept.values()) if (k.owner === owner && k.first <= first && k.end >= end && fresh(k)) {
    const from = ms(first), to = ms(end);
    return {...k.out, events: k.out.events.filter(e => ms(e.start) < to && ms(e.end) > from)};
  }
  return null;
}
// 지금 읽는 약속(실패해도 {state:'fail'}). 같은 기간을 묻는 블록이 여럿이어도 한 번만 읽는다. 일부만 읽은 답은 두지 않는다.
export function readCalendar(rt, first, end) {
  const owner = ownerOf(rt), key = `${owner}|${first}|${end}`;
  if (!rt?.api || !owner) return Promise.resolve({state: 'fail'});
  if (!flights.has(key)) {
    const mine = gen, flight = readNow(rt, owner, first, end).catch(() => ({state: 'fail'})).then(out => {
      if (flights.get(key) === flight) flights.delete(key);
      if (mine !== gen || ownerOf(rt) !== owner) return {state: 'stale'};
      for (const [k, v] of kept) if (!fresh(v)) kept.delete(k);
      if (out.state === 'ok' && !out.partial) kept.set(key, {owner, first, end, at: Date.now(), out});
      return out;
    });
    flights.set(key, flight);
  }
  return flights.get(key);
}
globalThis.window?.addEventListener?.('kptu:session-changed', dropCalendarReads);
