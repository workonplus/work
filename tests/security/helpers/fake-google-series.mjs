// CAL-반복일정수정(요청 #5206) 시험용 가짜 Google 캘린더: 반복 일정의 알려진 규칙만 흉내 낸다(실제 Google을 부르지 않는다).
// - 본 일정(recurrence 있음) · 회차(`<본 일정 id>_<원래 시작>`) · 따로 고친 회차·지운 회차(예외 객체)
// - PATCH는 칸을 합치고 null이면 지운다 · If-Match가 다르면 412 · 지운 일정의 id로 다시 만들면 409
// - 답 잃음: failNext(…, {after:true})는 쓰기를 적용한 뒤 실패 답(또는 끊김)을 준다 — "쓰였는데 답만 못 받음"
// - 예외만 읽기: events 목록(singleEvents=false, showDeleted=true)은 본 일정과 예외 일정을 펼치지 않고 쪽을 나눠 준다(pageLimit)
// - touchMaster: 회차를 고치면 본 일정의 판(etag)도 바뀐다
// - strictCancelled: 지운 일정은 PATCH·PUT으로 되살릴 수 없다(410) — 되살리기가 안 되는 Google을 가정한 시험용
// - Google이 거절하는 꼴: 시작에 date와 dateTime이 함께 있음, 반복인 시간 일정에 시간대 없음, UNTIL 꼴이 시작과 다름
import { toNaive, fromNaive, dateKey, compactUtc, compactDate, parseDateKey, DAY } from '../../../supabase/functions/_shared/calendar-recurrence.mjs';

const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const json = (v, status = 200) => new Response(JSON.stringify(v), { status });
const tzOf = e => e.start?.timeZone || 'Asia/Seoul';
const edgeNaive = (edge, tz) => edge.date ? parseDateKey(edge.date) : /[zZ]|[+-]\d\d:\d\d$/.test(edge.dateTime) ? toNaive(Date.parse(edge.dateTime), tz) : Date.parse(edge.dateTime + 'Z');
const edgeMs = (edge, tz) => edge.date ? parseDateKey(edge.date) : fromNaive(edgeNaive(edge, tz), tz);
const edgeOf = (naive, allDay, tz) => allDay ? { date: dateKey(naive) } : { dateTime: new Date(fromNaive(naive, tz)).toISOString(), timeZone: tz };
const compact = v => { const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(v); return m ? { date: !m[4], utc: !!m[7], value: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) } : null; };
function merge(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else if (v && typeof v === 'object' && !Array.isArray(v) && base?.[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = merge(base[k], v);
    else if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = merge({}, v);
    else out[k] = v;
  }
  return out;
}
// 규칙을 펼친 원래 시작(벽시계 값) 목록.
export function occurrences(master, limit = 800) {
  const tz = tzOf(master), allDay = !!master.start.date, start = edgeNaive(master.start, tz);
  const lines = master.recurrence || [], rr = lines.find(l => l.startsWith('RRULE:'));
  if (!rr) return [start];
  const p = new Map(rr.slice(6).split(';').map(x => x.split('=')));
  const freq = p.get('FREQ'), interval = Number(p.get('INTERVAL') || 1), count = p.has('COUNT') ? Number(p.get('COUNT')) : Infinity;
  const until = p.has('UNTIL') ? compact(p.get('UNTIL')) : null;
  const untilNaive = until ? (until.utc ? toNaive(until.value, tz) : until.value) : Infinity;
  const ex = new Set();
  for (const l of lines.filter(l => l.startsWith('EXDATE'))) for (const v of l.slice(l.indexOf(':') + 1).split(',')) { const c = compact(v); ex.add(c.date ? c.value : c.utc ? toNaive(c.value, tz) : c.value); }
  const s = new Date(start), tod = start - Math.floor(start / DAY) * DAY, out = [];
  const push = n => { if (n < start || out.length >= count) return out.length < count; if (n > untilNaive + (allDay ? DAY - 1 : 0)) return false; out.push(n); return true; };
  let alive = true;
  for (let k = 0; alive && k < limit * 8 && out.length < Math.min(count, limit); k++) {
    if (freq === 'DAILY') alive = push(start + k * interval * DAY);
    else if (freq === 'WEEKLY') {
      const days = p.has('BYDAY') ? p.get('BYDAY').split(',').map(d => CODES.indexOf(d)) : [s.getUTCDay()];
      const monday = Math.floor(start / DAY) * DAY - ((s.getUTCDay() + 6) % 7) * DAY + k * interval * 7 * DAY;
      for (const d of days.map(d => (d + 6) % 7).sort((a, b) => a - b)) { alive = push(monday + d * DAY + tod); if (!alive) break; }
    } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
      const y = s.getUTCFullYear() + (freq === 'YEARLY' ? k * interval : 0), mo = s.getUTCMonth() + (freq === 'MONTHLY' ? k * interval : 0);
      const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), by = p.get('BYMONTHDAY');
      const day = by === '-1' ? last : by ? Number(by) : s.getUTCDate();
      if (day <= last) alive = push(Date.UTC(y, mo, day) + tod);
    } else alive = false;
  }
  return out.filter(n => !ex.has(n));
}
export function createFakeGoogle(seed = [], { strictCancelled = false, pageLimit = 2500, rejectConference = false, touchMaster = false } = {}) {
  const store = new Map(), calls = [], fail = [];
  let tick = 0;
  // touchMaster: 회차(예외)를 쓰면 본 일정의 판(etag)도 바뀐다 — 실제 Google이 그럴 수 있다고 보고 시험한다.
  const put = e => { const next = { status: 'confirmed', ...e, etag: `"v${++tick}"` }; store.set(next.id, next); const m = touchMaster && next.recurringEventId && store.get(next.recurringEventId); if (m) store.set(m.id, { ...m, etag: `"v${++tick}"` }); return next; };
  for (const e of seed) put(structuredClone(e));
  const keyOf = (naive, allDay, tz) => allDay ? compactDate(naive) : compactUtc(fromNaive(naive, tz));
  // 펼친 결과는 본 일정의 판(etag)마다 한 번만 계산한다.
  const cache = new Map();
  const spread = master => { const k = master.id + master.etag; if (!cache.has(k)) { const tz = tzOf(master), allDay = !!master.start.date, list = occurrences(master, 320); cache.set(k, { list, keys: new Map(list.map(n => [keyOf(n, allDay, tz), n])) }); } return cache.get(k); };
  const keysOf = master => spread(master).keys;
  function synth(id) {
    const m = /^(.+)_(\d{8}(?:T\d{6}Z)?)$/.exec(id);
    const master = m && store.get(m[1]);
    if (!master?.recurrence?.length || master.status === 'cancelled') return null;
    const tz = tzOf(master), allDay = !!master.start.date, dur = edgeNaive(master.end, tz) - edgeNaive(master.start, tz);
    const hit = keysOf(master).get(m[2]);
    if (hit === undefined) return null;
    const { recurrence, id: _id, etag, ...rest } = master;
    return { ...structuredClone(rest), id, etag: `"i${master.etag}"`, recurringEventId: master.id, originalStartTime: edgeOf(hit, allDay, tz), start: edgeOf(hit, allDay, tz), end: edgeOf(hit + dur, allDay, tz) };
  }
  const read = id => store.get(id) || synth(id);
  function check(e) {
    for (const side of ['start', 'end']) if (!e[side] || (e[side].date !== undefined && e[side].dateTime !== undefined) || (e[side].date === undefined && e[side].dateTime === undefined)) return `Invalid ${side} time.`;
    const rr = (e.recurrence || []).find(l => l.startsWith('RRULE:'));
    if (rr) {
      if (e.start.dateTime && !e.start.timeZone) return 'Missing time zone definition for start time.';
      const u = /UNTIL=([^;]+)/.exec(rr);
      if (u && (/^\d{8}$/.test(u[1]) !== !!e.start.date || (!e.start.date && !/^\d{8}T\d{6}Z$/.test(u[1])))) return 'Invalid recurrence rule.';
    }
    return '';
  }
  async function fetchMock(raw, init = {}) {
    const url = new URL(raw), method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null, ifMatch = init.headers?.['If-Match'] || null;
    const call = { path: decodeURIComponent(url.pathname), method, body, query: Object.fromEntries(url.searchParams), ifMatch };
    calls.push(call);
    const planned = fail.findIndex(f => (f.method === '*' || f.method === method) && f.match(call));
    if (planned >= 0) {
      const f = fail[planned];
      if (--f.times <= 0) fail.splice(planned, 1);
      // after = 쓰기는 적용하고 답만 잃는다.
      if (f.after) await answer(url, method, body, ifMatch, raw).catch(() => {});
      if (f.status === 0) throw new Error('network');
      return json({ error: { code: f.status, message: 'Backend Error' } }, f.status);
    }
    return answer(url, method, body, ifMatch, raw);
  }
  async function answer(url, method, body, ifMatch, raw) {
    if (url.pathname.endsWith('/colors')) return json({ event: {} });
    if (url.pathname.includes('/calendarList')) return json({ items: [{ id: 'cal', accessRole: 'owner', primary: true }, { id: 'other', accessRole: 'writer' }] });
    const m = /\/calendars\/([^/]+)\/events(?:\/([^/]+))?(?:\/(instances|move))?$/.exec(url.pathname);
    if (!m) throw new Error('Unexpected request ' + raw);
    const id = m[2] ? decodeURIComponent(m[2]) : null;
    if (!id && method === 'POST') {
      if (body.id && store.has(body.id)) return json({ error: { code: 409, message: 'The requested identifier already exists.' } }, 409);
      const bad = check(body) || (body.conferenceData && (rejectConference || url.searchParams.get('conferenceDataVersion') !== '1') ? 'Invalid conference data.' : '');
      if (bad) return json({ error: { code: 400, message: bad } }, 400);
      return json(put({ ...body, id: body.id || `made${tick}`, organizer: { self: true } }));
    }
    if (!id && method === 'GET') {
      // 펼치지 않은 목록: 본 일정·한 번 일정·예외 일정. 지운 것은 showDeleted일 때만.
      const all = [...store.values()].filter(e => url.searchParams.get('showDeleted') === 'true' || e.status !== 'cancelled');
      const size = Math.min(pageLimit, Number(url.searchParams.get('maxResults') || 250)), from = Number(url.searchParams.get('pageToken') || 0);
      return json({ items: all.slice(from, from + size), ...(from + size < all.length ? { nextPageToken: String(from + size) } : {}) });
    }
    if (m[3] === 'instances') {
      const master = store.get(id);
      if (!master) return json({ error: { code: 404 } }, 404);
      const tz = tzOf(master), allDay = !!master.start.date, min = url.searchParams.get('timeMin'), max = url.searchParams.get('timeMax');
      const items = [];
      for (const n of spread(master).list) {
        const e = read(`${id}_${keyOf(n, allDay, tz)}`);
        if (!e || (e.status === 'cancelled' && url.searchParams.get('showDeleted') !== 'true')) continue;
        const at = e.start ? edgeMs(e.start, e.start.timeZone || tz) : allDay ? n : fromNaive(n, tz);
        if ((min && at < Date.parse(min) - DAY) || (max && at > Date.parse(max))) continue;
        items.push(e);
      }
      return json({ items });
    }
    const cur = read(id);
    if (!cur) return json({ error: { code: 404, message: 'Not Found' } }, 404);
    if (m[3] === 'move') { store.delete(id); return json(put({ ...cur, movedTo: url.searchParams.get('destination') })); }
    if (method === 'GET') return json(cur);
    if (ifMatch && ifMatch !== cur.etag) return json({ error: { code: 412, message: 'Precondition Failed' } }, 412);
    if (method === 'DELETE') {
      if (cur.status === 'cancelled') return json({ error: { code: 410, message: 'Resource has been deleted' } }, 410);
      put({ ...cur, status: 'cancelled' });
      return new Response(null, { status: 204 });
    }
    if (strictCancelled && cur.status === 'cancelled') return json({ error: { code: 410, message: 'Resource has been deleted' } }, 410);
    const next = method === 'PUT' ? { ...body, id, organizer: cur.organizer } : merge(cur, body);
    if (Array.isArray(next.recurrence) && !next.recurrence.length) delete next.recurrence;
    const bad = check(next);
    if (bad) return json({ error: { code: 400, message: bad } }, 400);
    return json(put(next));
  }
  // 달력에 실제로 보이는 일정: 본 일정을 펼치고 예외를 얹는다(지운 것은 빼고). [{id, start, title}] 시작 순.
  function visible() {
    const out = [];
    for (const e of store.values()) {
      if (e.status === 'cancelled' || e.recurringEventId) continue;
      if (!e.recurrence?.length) { out.push(e); continue; }
      const tz = tzOf(e), allDay = !!e.start.date;
      for (const n of spread(e).list.slice(0, 60)) { const inst = read(`${e.id}_${keyOf(n, allDay, tz)}`); if (inst && inst.status !== 'cancelled') out.push(inst); }
    }
    // 본 일정의 규칙에서 벗어난 예외(고아)도 Google 화면에 남아 보일 수 있다고 보고 함께 센다(가장 나쁜 경우로 시험).
    const seen = new Set(out.map(e => e.id));
    for (const e of store.values()) if (e.recurringEventId && e.status !== 'cancelled' && !seen.has(e.id) && store.get(e.recurringEventId)?.status !== 'cancelled') out.push(e);
    return out.map(e => ({ id: e.id, start: e.start.date || new Date(edgeMs(e.start, e.start.timeZone || 'Asia/Seoul')).toISOString(), title: e.summary || '', location: e.location || '' })).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  }
  return { fetch: fetchMock, calls, store, read, visible, failNext: (method, match, status, times = 1, { after = false } = {}) => fail.push({ method, match, status, times, after }), clearFails: () => { fail.length = 0; }, touch: (id, change = {}) => put({ ...store.get(id), ...change }) };
}
// 부른 사람 권한의 표 흉내(주인 RLS는 시험하지 않는다 — 어떤 줄을 어떻게 옮기는지만 본다).
export function createFakeDb(tables = {}, { failInsert = null } = {}) {
  const data = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, structuredClone(v)]));
  let made = 0;
  const from = table => {
    const rows = () => (data[table] ||= []);
    const b = { filters: [], op: 'select', payload: null };
    const api = {
      select: () => api, update: p => { b.op = 'update'; b.payload = p; return api; }, delete: () => { b.op = 'delete'; return api; },
      insert: p => { if (failInsert === table) return Promise.resolve({ error: { code: 'synthetic' } }); for (const r of [].concat(p)) rows().push({ id: `n${++made}`, ...r }); return Promise.resolve({ error: null }); },
      eq: (c, v) => { b.filters.push(r => r[c] === v); return api; }, in: (c, v) => { b.filters.push(r => v.includes(r[c])); return api; },
      like: (c, pattern) => { const prefix = pattern.replace(/\\_%$/, '_').replace(/\\(.)/g, '$1'); b.filters.push(r => String(r[c] || '').startsWith(prefix)); return api; },
      then: resolve => {
        const hit = rows().filter(r => b.filters.every(f => f(r)));
        if (b.op === 'update') for (const r of hit) Object.assign(r, b.payload);
        if (b.op === 'delete') data[table] = rows().filter(r => !hit.includes(r));
        resolve({ data: structuredClone(hit), error: null });
      },
    };
    return api;
  };
  return { from, data };
}
