// CAL-반복일정수정(요청 #5206): Google 캘린더 반복 규칙(RRULE)과 회차 계산만 맡는다(네트워크·DB 없음).
// - 시각은 '벽시계 값(naive)'으로 다룬다: 그 시간대의 연·월·일·시·분·초를 UTC인 것처럼 적은 ms. 날짜·시각을 옮길 때는
//   벽시계 차이만 더해, 서머타임이 있는 시간대에서도 "매주 10시"가 10시로 남는다. 종일 일정은 그날 0시의 naive.
// - 앱이 그대로 나타낼 수 있는 규칙(simple): RRULE 한 줄, 매일·매주(요일)·매월(시작일과 같은 날)·매년(시작일과 같은 달·날),
//   간격, 끝나는 날(UNTIL) 또는 횟수(COUNT). 그 밖(둘째 화요일·말일·RDATE 등)은 complex: 글로만 보이고 규칙은 손대지 않는다.
export const DAY = 86400000, MIN = 60000;
const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const FREQS = {DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly'};
const FREQ_CODE = {daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY'};
const pad = (n, w = 2) => String(n).padStart(w, '0');
const fmts = new Map();
function fmt(tz) {
  let f = fmts.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', {timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'}); fmts.set(tz, f); }
  return f;
}
export function validZone(tz) { try { fmt(String(tz)); return typeof tz === 'string' && tz.length > 0 && tz.length <= 64; } catch { return false; } }
// 실제 시각(ms) → 그 시간대의 벽시계 값.
export function toNaive(ms, tz) {
  const p = {};
  for (const x of fmt(tz).formatToParts(new Date(ms))) p[x.type] = Number(x.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
// 벽시계 값 → 실제 시각(ms). 서머타임으로 없는 시각은 그 뒤 시각으로 간다.
export function fromNaive(naive, tz) {
  let ms = naive - (toNaive(naive, tz) - naive);
  ms = naive - (toNaive(ms, tz) - ms);
  return ms;
}
export const dayOf = naive => Math.floor(naive / DAY) * DAY;
export const dateKey = naive => { const d = new Date(naive); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const parseDateKey = key => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
export const compactDate = naive => dateKey(naive).replace(/-/g, '');
export const compactLocal = naive => { const d = new Date(naive); return `${compactDate(naive)}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`; };
export const compactUtc = ms => compactLocal(ms) + 'Z';
export const localString = naive => { const d = new Date(naive); return `${dateKey(naive)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
function parseCompact(v) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(String(v || '').trim());
  if (!m) return null;
  return {date: !m[4], utc: !!m[7], value: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0))};
}

// Google 일정의 start·end·originalStartTime 한 칸 → {allDay, naive, ms}. 종일은 ms 없음.
export function edge(e, tz) {
  if (e?.date) return {allDay: true, naive: parseDateKey(e.date)};
  // Google 답은 늘 시차가 붙은 시각이지만, 시차 없는 꼴('2027-01-06T10:00:00' + timeZone)도 그 시간대의 벽시계 값으로 읽는다(실행 기기 시간대에 기대지 않는다).
  const text = String(e?.dateTime || '');
  if (!/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(text)) { const naive = Date.parse(text + 'Z'); return {allDay: false, ms: fromNaive(naive, tz), naive}; }
  const ms = Date.parse(text);
  return {allDay: false, ms, naive: toNaive(ms, tz)};
}
// 벽시계 값 → Google start·end 칸(PATCH는 칸을 합치므로 다른 꼴은 null로 지운다).
export function edgeOut(naive, allDay, tz) {
  return allDay ? {date: dateKey(naive), dateTime: null, timeZone: null} : {dateTime: localString(naive), timeZone: tz, date: null};
}

// ── 회차 id: Google은 회차를 `<본 일정 id>_<원래 시작>`으로 부른다(종일 YYYYMMDD, 시간 YYYYMMDDTHHMMSSZ). ──
export function instanceKey(naive, allDay, tz) { return allDay ? compactDate(naive) : compactUtc(fromNaive(naive, tz)); }
export function instanceId(master, naive, allDay, tz) { return `${master}_${instanceKey(naive, allDay, tz)}`; }
export function parseInstanceId(id, tz) {
  const m = /^(.+)_(\d{8}(?:T\d{6}Z)?)$/.exec(String(id || ''));
  if (!m) return null;
  const c = parseCompact(m[2]);
  if (!c) return null;
  return {master: m[1], key: m[2], allDay: c.date, naive: c.date ? c.value : toNaive(c.value, tz)};
}

// ── 규칙 읽기 ──
function ruleParts(line) {
  const out = new Map();
  for (const part of String(line).replace(/^RRULE:/i, '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out.set(part.slice(0, i).toUpperCase(), part.slice(i + 1));
  }
  return out;
}
export function splitLines(recurrence) {
  const lines = (Array.isArray(recurrence) ? recurrence : []).map(String);
  return {
    rrules: lines.filter(l => /^RRULE:/i.test(l)),
    exdates: lines.filter(l => /^EXDATE[;:]/i.test(l)),
    rdates: lines.filter(l => /^RDATE[;:]/i.test(l)),
    others: lines.filter(l => !/^(RRULE:|EXDATE[;:]|RDATE[;:])/i.test(l)),
  };
}
// start = 본 일정 시작 {allDay, naive}. 반환: {rule|null, complex, text}. 반복이 아니면 null.
export function readRule(recurrence, start, tz) {
  const {rrules, rdates, others} = splitLines(recurrence);
  if (!rrules.length && !rdates.length && !others.length) return null;
  const complex = text => ({rule: null, complex: true, text});
  const describeComplex = (line, at) => describeOther(line, at, tz);
  if (rrules.length !== 1 || rdates.length || others.length) return complex(describeComplex(rrules[0], start));
  const p = ruleParts(rrules[0]), freq = FREQS[String(p.get('FREQ') || '').toUpperCase()];
  const known = ['FREQ', 'INTERVAL', 'BYDAY', 'UNTIL', 'COUNT', 'WKST', 'BYMONTHDAY', 'BYMONTH'];
  if (!freq || [...p.keys()].some(k => !known.includes(k))) return complex(describeComplex(rrules[0], start));
  const interval = p.has('INTERVAL') ? Number(p.get('INTERVAL')) : 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > 99) return complex(describeComplex(rrules[0], start));
  const s = new Date(start.naive), rule = {freq, interval, days: [], until: null, count: null, wkst: null};
  if (p.has('WKST')) { const w = p.get('WKST').toUpperCase(); if (!CODES.includes(w)) return complex(describeComplex(rrules[0], start)); if (w !== 'MO') rule.wkst = w; }
  if (p.has('BYDAY')) {
    if (freq !== 'weekly') return complex(describeComplex(rrules[0], start));
    const days = p.get('BYDAY').split(',').map(d => CODES.indexOf(d.toUpperCase()));
    if (!days.length || days.some(d => d < 0)) return complex(describeComplex(rrules[0], start));
    rule.days = [...new Set(days)].sort((a, b) => a - b);
  } else if (freq === 'weekly') rule.days = [s.getUTCDay()];
  if (p.has('BYMONTHDAY') && !((freq === 'monthly' || (freq === 'yearly' && p.has('BYMONTH'))) && p.get('BYMONTHDAY') === String(s.getUTCDate()))) return complex(describeComplex(rrules[0], start));
  if (p.has('BYMONTH') && !(freq === 'yearly' && p.get('BYMONTH') === String(s.getUTCMonth() + 1))) return complex(describeComplex(rrules[0], start));
  if (p.has('COUNT')) {
    const n = Number(p.get('COUNT'));
    if (!Number.isInteger(n) || n < 1) return complex(describeComplex(rrules[0], start));
    rule.count = n;
  }
  if (p.has('UNTIL')) {
    const u = parseCompact(p.get('UNTIL'));
    if (!u || p.has('COUNT')) return complex(describeComplex(rrules[0], start));
    rule.until = dateKey(lastDay(u, start, tz));
  }
  return {rule, complex: false, text: describeRule(rule, start)};
}
// UNTIL이 가리키는 '마지막으로 일정이 있을 수 있는 날'. 시각이 그날 시작 시각보다 이르면(앞에서 나눈 묶음: 다음 회차 1초 전) 그 전날이다.
function lastDay(u, start, tz) {
  if (u.date) return u.value;
  const naive = u.utc ? toNaive(u.value, tz) : u.value, day = dayOf(naive);
  return naive - day < start.naive - dayOf(start.naive) ? day - DAY : day;
}
const dayNames = days => days.map(d => NAMES[d]).join('·');
const tail = rule => rule.until ? ` · ${rule.until}까지` : rule.count ? ` · ${rule.count}회` : '';
export function describeRule(rule, start) {
  const s = new Date(start.naive), n = rule.interval || 1;
  const head = rule.freq === 'daily' ? (n === 1 ? '매일' : `${n}일마다`)
    : rule.freq === 'weekly' ? `${n === 1 ? '매주' : `${n}주마다`} ${dayNames(rule.days?.length ? rule.days : [s.getUTCDay()])}`
    : rule.freq === 'monthly' ? `${n === 1 ? '매월' : `${n}개월마다`} ${s.getUTCDate()}일`
    : `${n === 1 ? '매년' : `${n}년마다`} ${s.getUTCMonth() + 1}월 ${s.getUTCDate()}일`;
  return head + tail(rule);
}
const ORDINAL = {1: '첫째', 2: '둘째', 3: '셋째', 4: '넷째', 5: '다섯째', '-1': '마지막'};
function describeOther(line, start, tz) {
  const fallback = '복잡한 반복';
  if (!line) return fallback;
  const p = ruleParts(line), freq = FREQS[String(p.get('FREQ') || '').toUpperCase()], n = Number(p.get('INTERVAL') || 1);
  if (!freq || !Number.isInteger(n) || n < 1) return fallback;
  const every = {daily: n === 1 ? '매일' : `${n}일마다`, weekly: n === 1 ? '매주' : `${n}주마다`, monthly: n === 1 ? '매월' : `${n}개월마다`, yearly: n === 1 ? '매년' : `${n}년마다`}[freq];
  const bits = [];
  if (p.has('BYMONTH') && freq === 'yearly') bits.push(p.get('BYMONTH').split(',').map(m => `${Number(m)}월`).join('·'));
  if (p.has('BYDAY')) {
    const days = p.get('BYDAY').split(',').map(d => /^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(d));
    if (days.some(d => !d)) return fallback;
    bits.push(days.map(d => (d[1] ? (ORDINAL[String(Number(d[1]))] || `${Number(d[1])}번째`) + ' ' : '') + NAMES[CODES.indexOf(d[2].toUpperCase())] + (d[1] ? '요일' : '')).join('·'));
  }
  if (p.has('BYMONTHDAY')) bits.push(p.get('BYMONTHDAY').split(',').map(d => Number(d) === -1 ? '말일' : Number(d) < 0 ? `끝에서 ${-Number(d)}번째 날` : `${Number(d)}일`).join('·'));
  if ([...p.keys()].some(k => ['BYSETPOS', 'BYWEEKNO', 'BYYEARDAY', 'BYHOUR', 'BYMINUTE', 'BYSECOND'].includes(k))) return fallback;
  let end = '';
  if (p.has('COUNT')) end = ` · ${Number(p.get('COUNT'))}회`;
  else if (p.has('UNTIL')) { const u = parseCompact(p.get('UNTIL')); if (u) end = ` · ${dateKey(lastDay(u, start, tz))}까지`; }
  return [every, ...bits].join(' ') + end;
}

// ── 화면이 보낸 규칙 검사: {freq, interval, days, until, count} 또는 null(반복 안 함). 틀리면 undefined. ──
export function cleanRule(raw) {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object' || !FREQ_CODE[raw.freq]) return undefined;
  const interval = raw.interval === undefined ? 1 : Number(raw.interval);
  if (!Number.isInteger(interval) || interval < 1 || interval > 99) return undefined;
  const rule = {freq: raw.freq, interval, days: [], until: null, count: null, wkst: null};
  if (raw.freq === 'weekly' && raw.days !== undefined) {
    if (!Array.isArray(raw.days) || raw.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) return undefined;
    rule.days = [...new Set(raw.days)].sort((a, b) => a - b);
  }
  if (raw.until != null && raw.until !== '') { if (!Number.isFinite(parseDateKey(raw.until))) return undefined; rule.until = String(raw.until); }
  if (raw.count != null && raw.count !== '') { const n = Number(raw.count); if (!Number.isInteger(n) || n < 1 || n > 730 || rule.until) return undefined; rule.count = n; }
  return rule;
}
// UNTIL 값: 종일은 날짜, 시간 일정은 UTC 시각(Google 규칙 — 시작 칸과 같은 꼴이어야 한다).
const untilOfDay = (dayNaive, allDay, tz) => allDay ? compactDate(dayNaive) : compactUtc(fromNaive(dayNaive + DAY - 1000, tz));
// 그 회차 바로 앞에서 끝내는 UNTIL: 종일은 전날, 시간 일정은 그 회차 시작 1초 전.
export const untilBefore = (occurrenceNaive, allDay, tz) => allDay ? compactDate(occurrenceNaive - DAY) : compactUtc(fromNaive(occurrenceNaive, tz) - 1000);
// 규칙 → RRULE 한 줄. start = 그 묶음의 시작 {naive}.
export function ruleLine(rule, start, allDay, tz) {
  const parts = [`FREQ=${FREQ_CODE[rule.freq]}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.freq === 'weekly') {
    const days = rule.days?.length ? rule.days : [new Date(start.naive).getUTCDay()];
    parts.push(`BYDAY=${days.map(d => CODES[d]).join(',')}`);
  }
  if (rule.until) parts.push(`UNTIL=${untilOfDay(parseDateKey(rule.until), allDay, tz)}`);
  else if (rule.count) parts.push(`COUNT=${rule.count}`);
  if (rule.wkst) parts.push(`WKST=${rule.wkst}`);
  return 'RRULE:' + parts.join(';');
}
// 있는 RRULE 줄의 끝만 바꾼다(다른 칸은 글자 그대로). until=null이면 끝을 지운다. count는 숫자로 바꾼다.
export function withEnd(line, {until, count} = {}) {
  const parts = String(line).replace(/^RRULE:/i, '').split(';').filter(p => p && !/^(UNTIL|COUNT)=/i.test(p));
  if (until) parts.push(`UNTIL=${until}`);
  else if (count) parts.push(`COUNT=${count}`);
  return 'RRULE:' + parts.join(';');
}
export const countOf = line => { const m = /(?:^|;|:)COUNT=(\d+)/i.exec(String(line || '')); return m ? Number(m[1]) : null; };
// 묶음을 그 회차 바로 앞에서 끝낸 규칙 줄들(EXDATE·다른 줄은 그대로 둔다 — 끝난 뒤 날짜의 EXDATE는 아무 일도 하지 않는다).
export function endBefore(recurrence, occurrenceNaive, allDay, tz) {
  const until = untilBefore(occurrenceNaive, allDay, tz);
  return (Array.isArray(recurrence) ? recurrence : []).map(l => /^RRULE:/i.test(l) ? withEnd(l, {until}) : String(l));
}
// 매주 규칙의 요일을 날 수만큼 민다(끌어서 다른 요일로 옮길 때).
export function shiftDays(rule, dayDelta) {
  if (rule.freq !== 'weekly' || !dayDelta) return rule;
  return {...rule, days: [...new Set((rule.days || []).map(d => (((d + dayDelta) % 7) + 7) % 7))].sort((a, b) => a - b)};
}
// 묶음을 날 수만큼 옮길 때: 요일과 끝나는 날을 같이 민다(끝나는 날을 두면 마지막 회차가 잘린다).
export function shiftRule(rule, dayDelta) {
  if (!dayDelta) return rule;
  const next = shiftDays(rule, dayDelta);
  return next.until ? {...next, until: dateKey(parseDateKey(next.until) + dayDelta * DAY)} : next;
}

// ── EXDATE(지운 회차) ──
// 줄들 → 벽시계 값 목록. 읽지 못한 값이 있으면 null(그 줄을 건드리지 않게).
export function readExdates(lines, tz) {
  const out = [];
  for (const line of lines) {
    const m = /^(?:EXDATE|RDATE)((?:;[^:]*)?):(.*)$/i.exec(String(line));
    if (!m) return null;
    const zone = /;TZID=([^;:]+)/i.exec(m[1])?.[1];
    if (zone && !validZone(zone)) return null;
    for (const v of m[2].split(',')) {
      const c = parseCompact(v);
      if (!c) return null;
      out.push(c.date ? c.value : c.utc ? toNaive(c.value, tz) : zone && zone !== tz ? toNaive(fromNaive(c.value, zone), tz) : c.value);
    }
  }
  return out;
}
export function dateLine(name, naives, allDay, tz) {
  const list = [...new Set(naives)].sort((a, b) => a - b);
  if (!list.length) return null;
  return allDay ? `${name};VALUE=DATE:${list.map(n => compactDate(dayOf(n))).join(',')}` : `${name};TZID=${tz}:${list.map(compactLocal).join(',')}`;
}
export const exdateLine = (naives, allDay, tz) => dateLine('EXDATE', naives, allDay, tz);
// RDATE(따로 더한 날)도 같은 꼴로 읽는다. 기간 꼴(PERIOD) 등 읽지 못하면 null.
export const readDates = readExdates;
