// DATE-글속날짜(2026-12-20 사용자 결정, 요청 4814): 글을 일정·할 일로 보낼 때 글에 적힌 날짜·시각을 읽는 규칙 한 곳.
// 화면·네트워크·저장 없음. 창을 여는 쪽은 whenInText 결과를 그대로 넘기고(일정 = when, 할 일 = when.startDate), 저장은 사람이 누른다.
// - 기준 날(base) = 그 말이 나온 날(없으면 한국 오늘). 연도가 없으면 기준 날부터 가장 가까운 날. 오늘(today)보다 앞선 날은 쓰지 않는다.
// - 헷갈리면 고르지 않는다(null): 비율·금액·번호·이름('3.8 대회'), '쯤'·'매주'·'지난', 지난 일을 말하는 글('2월 13일에 갔었다').
// - 적힌 요일과 날짜가 안 맞으면 고르지 않는다('12월 25일(월)'인데 금요일).
// - 날짜가 여럿이면 앞에 준 글 먼저, 같은 글에서는 먼저 나온 것 하나.
import {seoulDateKey} from './meeting-time.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const pad = n => String(n).padStart(2, '0');
const key = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const split = k => k.split('-').map(Number);
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const real = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
export const addDays = (k, n) => { const [y, m, d] = split(k); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const dowOf = k => { const [y, m, d] = split(k); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; }; // 월=0 … 일=6
const WEEK = '월화수목금토일';
const monthAfter = (k, n) => { const [y, m] = split(k), i = y * 12 + m - 1 + n; return [Math.floor(i / 12), i % 12 + 1]; };

// 'M월 D일' → 기준 날부터 가장 가까운 그날(2월 29일은 다음 윤년). 바로 앞 60일 안에 지난 날은 지난 일을 말하는 글로 보고 고르지 않는다
// (해가 바뀐 직후 '12/30'을 1년 뒤로 잡지 않게 — 텔레그램 봇 commands.mjs JUST_PAST_DAYS와 같은 수).
const JUST_PAST = 60;
function nearest(m, d, base) {
  const [y] = split(base);
  for (const py of [y - 1, y]) if (real(py, m, d)) { const k = key(py, m, d); if (k < base && k >= addDays(base, -JUST_PAST)) return ''; }
  for (let i = y; i <= y + 8; i++) if (real(i, m, d) && key(i, m, d) >= base) return key(i, m, d);
  return '';
}
function nearestDayOfMonth(d, base) {
  for (let i = 0; i < 12; i++) { const [y, m] = monthAfter(base, i); if (real(y, m, d) && key(y, m, d) >= base) return key(y, m, d); }
  return '';
}

// ── 날짜 한 덩어리 ── 돌려주는 값: {day('' = 날짜 모양이지만 못 고름), end, sure(앞날이 분명한 말), month}
const MONTHS_OFF = {이번: 0, 이: 0, 다음: 1, 내: 1, 담: 1, 다다음: 2};
const WORDS = {오늘: 0, 내일모레: 2, '내일 모레': 2, 내일: 1, 모레: 2, 글피: 3};
const LIKE_RATIO = /^\s*(?:비율|이상|이하|찬성|동의|정도|가량|수준|지점|분량|만큼|배|%|퍼|씩|로\s*(?:줄|늘|나)|[가-힣]*\s*(?:찬성|동의))/u;
const FRACTIONS = new Set(['1/2', '1/3', '2/3', '1/4', '3/4', '1/5', '2/5', '3/5', '4/5', '1/10']);
const DATE_PARTICLE = /^\s*(?:까지|부터|에(?![가-힣])|에는|날|일\b|오전|오후|저녁|아침|밤|[~～∼〜]|\(\s*[월화수목금토일]|[월화수목금토일]요일|\d{1,2}\s*(?:시|:))/u;
const VAGUE = /^\s*(?:쯤|경(?![가-힣])|께(?![가-힣])|무렵|즈음|정도|전후|마다|이후|뒤|후(?![가-힣])|후에|지나)/u;
const COUNT = /^\s*(?:간(?![가-힣])|간의|동안|째|치|전(?!까지)|이내|안에|만에|연속|차(?![가-힣])|씩|이상|이하|이면|의|걸|소요)/u;
const REPEAT = /(?:매년|매월|매달|매주|격주|해마다|지난|저번|작년|지난해|총|약|최대|최소)\s*$/u;
const PAST_WEEK = /(?:지난|저번|전)\s*주\s*$/u, PAST_MONTH = /(?:지난|저번|전)\s*달\s*$/u;
const WEEKDAY_TAIL = /^\s*(?:[(（]\s*[월화수목금토일](?:요일)?\s*[)）]|[월화수목금토일]요일)/u;
const BARE_YEAR = {내년: 1, 올해: 0, 금년: 0};

function dateAt(s, i, base) {
  const t = s.slice(i), before = s.slice(0, i);
  let x;
  const out = (day, len, more = {}) => {
    let end = i + len;
    const bad = REPEAT.test(before) || VAGUE.test(s.slice(end));
    const w = more.week ? null : WEEKDAY_TAIL.exec(s.slice(end));
    if (w) {
      end += w[0].length;
      // 적힌 요일과 맞지 않는 날은 고르지 않는다. 달 없이 'D일(요일)'이면 석 달 안에서 요일이 맞는 달의 그날.
      const want = WEEK.indexOf(/[월화수목금토일]/u.exec(w[0])[0]);
      if (day && dowOf(day) !== want) day = more.dayOnly ? [1, 2].map(n => { const [y, m] = monthAfter(day.slice(0, 8) + '01', n); return real(y, m, more.dayOnly) ? key(y, m, more.dayOnly) : ''; }).find(k => k && dowOf(k) === want) || '' : '';
    }
    return {day: bad || VAGUE.test(s.slice(end)) ? '' : day || '', end, sure: !!more.sure, loose: !!more.loose};
  };
  if (/^\d/.test(t)) {
    if (/(?:\d|\d[.,/:\-]|[A-Za-z]|[A-Za-z][.\-]|제\s*|버전\s*|판\s*|번호\s*)$/u.test(before)) { x = /^[\d.,/:\-]+/.exec(t); return {day: '', end: i + x[0].length, plain: true}; }
    if ((x = /^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/u.exec(t) || /^(\d{4})\s*([.\-/])\s*(\d{1,2})\s*\2\s*(\d{1,2})(?!\d)(?:\s*\.(?!\d))?/u.exec(t))) {
      const [y, m, d] = x.length === 5 ? [+x[1], +x[3], +x[4]] : [+x[1], +x[2], +x[3]];
      return out(y >= 2000 && y < 2100 && real(y, m, d) ? key(y, m, d) : '', x[0].length, {sure: true});
    }
    if ((x = /^(\d{1,2})\s*월\s*(\d{1,2})(?:\s*일|(?=\s*[~～∼〜\-–]\s*\d{1,2}\s*일))/u.exec(t))) {
      const back = /(내년|올해|금년)\s*$/u.exec(before), m = +x[1], d = +x[2];
      if (COUNT.test(t.slice(x[0].length)) && !/^\s*(?:전|의)/u.test(t.slice(x[0].length))) return {day: '', end: i + x[0].length};
      if (back) { const y = split(base)[0] + BARE_YEAR[back[1]]; return out(real(y, m, d) ? key(y, m, d) : '', x[0].length, {sure: true}); }
      return out(nearest(m, d, base), x[0].length);
    }
    if ((x = /^(\d{1,2})\s*월\s*말(?:일)?(?![가-힣])/u.exec(t) || /^(\d{1,2})\s*월\s*말(?:일)?(?=까지|부터|에)/u.exec(t))) {
      const m = +x[1]; let [y] = split(base);
      if (m < 1 || m > 12) return {day: '', end: i + x[0].length};
      if (key(y, m, daysIn(y, m)) < base) { if (key(y, m, daysIn(y, m)) >= addDays(base, -JUST_PAST)) return {day: '', end: i + x[0].length}; y++; }
      else if (key(y - 1, m, daysIn(y - 1, m)) >= addDays(base, -JUST_PAST)) return {day: '', end: i + x[0].length}; // 1월 초의 '12월 말' = 방금 지난 달
      return out(key(y, m, daysIn(y, m)), x[0].length);
    }
    if ((x = /^\d{1,2}\s*월/u.exec(t))) return {day: '', end: i + x[0].length};
    if ((x = /^(\d{1,2})\/(\d{1,2})(?![\d/%.,:])/.exec(t))) {
      const rest = t.slice(x[0].length), m = +x[1], d = +x[2];
      if (LIKE_RATIO.test(rest) || COUNT.test(rest) || (FRACTIONS.has(`${m}/${d}`) && !DATE_PARTICLE.test(rest) && rest.trim())) return {day: '', end: i + x[0].length};
      return out(nearest(m, d, base), x[0].length, {loose: true});
    }
    if ((x = /^(\d{1,2})\.\s*(\d{1,2})(\s*\.(?!\d))?(?![\d.%,:])/.exec(t))) {
      // '3.8 대회'·'2.5배'처럼 이름·소수와 헷갈려, 요일·끝점·시각·기간이 함께 있을 때만 날짜로 본다.
      const rest = t.slice(x[0].length), m = +x[1], d = +x[2];
      const clear = WEEKDAY_TAIL.test(rest) || (x[3] && /^\s*\S/.test(rest) && (d >= 10 || /\.\s/.test(x[0])))
        || /^\s*(?:(?:오전|오후|저녁|아침)\s*)?\d{1,2}(?:\s*시(?!간)|:\d{2})/u.test(rest) || /^\s*[~～∼〜]\s*\d{1,2}\.\s*\d{1,2}(?![\d%배만])/u.test(rest);
      return clear ? out(nearest(m, d, base), x[0].length, {loose: true}) : {day: '', end: i + x[0].length};
    }
    if ((x = /^(\d{1,2})\s*일(?!\s*[가-힣]*\s*(?:걸|소요))/u.exec(t))) {
      const rest = t.slice(x[0].length), d = +x[1];
      if (COUNT.test(rest) || PAST_MONTH.test(before) || d < 1 || d > 31 || /^[가-힣]/u.test(rest) && !/^(?:에|까지|부터|은|는|이|날|자|로|오전|오후|저녁|[월화수목금토일]요일)/u.test(rest)) return {day: '', end: i + x[0].length};
      return out(nearestDayOfMonth(d, base), x[0].length, {dayOnly: d});
    }
    x = /^[\d.,/:\-]+/.exec(t);
    return {day: '', end: i + x[0].length, plain: true};
  }
  if (/[가-힣]$/u.test(before)) return null;
  if ((x = /^(이번|이|다음|내|담|다다음)\s*달\s*(?:(\d{1,2})\s*일|(말)(?:일)?(?![가-힣]|\s*[가-힣]*쯤)|(말)(?=까지|부터|에))/u.exec(t))) {
    const [y, m] = monthAfter(base, MONTHS_OFF[x[1]]), d = x[2] ? +x[2] : daysIn(y, m);
    return out(real(y, m, d) && !COUNT.test(t.slice(x[0].length)) ? key(y, m, d) : '', x[0].length, {sure: x[1] !== '이번' && x[1] !== '이'});
  }
  if ((x = /^월말(?!\s*(?:마다)|정산|결산|고사|평가)/u.exec(t))) { const [y, m] = monthAfter(base, 0); return out(key(y, m, daysIn(y, m)), x[0].length); }
  if ((x = /^(이번|금|다음|담|차|다다음)\s*주\s*(?:의\s*)?([월화수목금토일])(?:요일|욜|(?![가-힣]))/u.exec(t))) {
    const off = {이번: 0, 금: 0, 다음: 7, 담: 7, 차: 7, 다다음: 14}[x[1]], day = addDays(base, off - dowOf(base) + WEEK.indexOf(x[2]));
    return out(day >= base ? day : '', x[0].length, {sure: off > 0, week: true});
  }
  if ((x = /^([월화수목금토일])(?:요일|욜)/u.exec(t))) {
    if (PAST_WEEK.test(before) || /다음\s*$/u.test(before)) return {day: '', end: i + x[0].length};
    const gap = (WEEK.indexOf(x[1]) - dowOf(base) + 7) % 7 || 7; // 그 요일에 한 말이면 다음 주 그 요일
    return out(addDays(base, gap), x[0].length, {week: true});
  }
  if ((x = /^(내일\s?모레|오늘|내일|모레|글피)(?!날|배움|내일|의(?![가-힣]))/u.exec(t))) return out(addDays(base, WORDS[x[1]] ?? 2), x[0].length, {sure: x[1] !== '오늘'});
  return null;
}

// ── 지난 일인가 ── 날짜 뒤 같은 문장에 지난 일 말끝('갔다'·'했음')이 있으면 지난 일. '하기로 했다'·'잡았다'처럼 앞날을 정한 말은 뺀다.
const PLAN_VERB = /(?:잡|정했|정해|결정|확정|예약|예정|약속|신청|부탁|요청|변경|바뀌|바뀐|바꿨|미뤄|미뤘|연기|옮|공지|안내|통보|제안|초대|알려|알렸|말했|말씀|얘기|이야기|들었|전달|물었|물어)/u;
function pastAfter(s, at) {
  const clause = /^[^.!?\n]*/u.exec(s.slice(at))[0];
  if (/다녀(?:옴|온)/u.test(clause)) return true;
  for (let k = 0; k < clause.length; k++) {
    const c = clause.charCodeAt(k) - 0xac00;
    if (c < 0 || c > 11171 || c % 28 !== 20 || clause[k] === '있' || clause[k] === '겠' || /^으면/u.test(clause.slice(k + 1))) continue;
    const head = clause.slice(0, k + 1), word = /(\S+\s+)?\S*$/u.exec(head)[0];
    if (PLAN_VERB.test(word) || /(?:기로|다고|라고|자고|냐고|달라고|게|도록)\s*\S$/u.test(head)) continue;
    return true;
  }
  return false;
}

// ── 시각 ── 분 단위(0~1440). 오전·오후가 없으면 1~7시는 오후, 8~12시는 그대로로 본다(두 자리 '03:30'은 적힌 그대로).
const MER = '(오전|오후|아침|점심|저녁|밤|새벽|낮)';
const TIME = new RegExp(`^(?:${MER}\\s*(?:에\\s*)?)?(?:(\\d{1,2})\\s*시(?!간|[가-힣]*\\s*방향)(?:\\s*(\\d{1,2})\\s*분|\\s*(반)(?![가-힣]))?|(\\d{1,2}):(\\d{2})(?![\\d:]))`, 'u');
function clock(mer, h, mi, literal) {
  if (h > 24 || mi > 59 || (h === 24 && mi)) return null;
  if (h <= 12) {
    if (mer === '오전' || mer === '아침' || mer === '새벽') h %= 12;
    else if (mer === '오후' || mer === '저녁') h = h % 12 + 12;
    else if (mer === '밤') { if (h >= 6 && h < 12) h += 12; else if (h === 12) h = 24; else return null; }
    else if (mer === '낮' || mer === '점심') h = h < 7 ? h + 12 : h;
    else if (!literal && h >= 1 && h <= 7) h += 12;
  }
  return h * 60 + mi;
}
function timeAt(s, i, mer = '') {
  const before = s.slice(0, i), t = s.slice(i);
  if (/[\d:]$|\d[.,/\-]$/.test(before)) return null;
  if (/^정오(?![가-힣])|^정오(?=에|부터|까지)/u.test(t)) return {at: 720, end: i + 2, mer: '낮'};
  let x = TIME.exec(t);
  if (x && x[1] && /[가-힣]$/u.test(before)) x = null;
  if (x) {
    const h = +(x[2] ?? x[5]), mi = x[4] ? 30 : +(x[3] ?? x[6] ?? 0), rest = t.slice(x[0].length), m = x[1] || mer;
    if (/^\s*(?:쯤|경(?![가-힣])|께(?![가-힣])|무렵|즈음|정도|비율|마다)/u.test(rest)) return null;
    const at = clock(m, h, mi, !x[1] && /^0\d/.test(x[5] || ''));
    return at == null ? null : {at, end: i + x[0].length, mer: x[1] || '', raw: h * 60 + mi, own: !!x[1], h};
  }
  // '2~4시'·'오후 2~4시'
  x = new RegExp(`^(?:${MER}\\s*)?(\\d{1,2})(?=\\s*[~～∼〜\\-–]\\s*\\d{1,2}\\s*시(?!간))`, 'u').exec(t);
  if (!x || (x[1] && /[가-힣]$/u.test(before))) return null;
  const at = clock(x[1] || mer, +x[2], 0, false);
  return at == null ? null : {at, end: i + x[0].length, mer: x[1] || '', h: +x[2]};
}
const JOIN = /^\s*(?:[~～∼〜–\-]|부터|에서)\s*/u;
function timesIn(s, from = 0, to = s.length) {
  const out = [];
  for (let i = from; i < to; i++) {
    const a = timeAt(s, i);
    if (!a) continue;
    let end = a.end, until = null;
    const j = JOIN.exec(s.slice(end));
    if (j) {
      const b = timeAt(s, end + j[0].length);
      if (b && b.end <= to) {
        until = b.at; end = b.end;
        if (!b.own && b.h <= 12) { until = b.h % 12 * 60 + (b.at % 60); while (until <= a.at && until < a.at + 720) until += 720; if (until - a.at > 720) until = b.at; }
        if (until <= a.at) until += 1440;
      }
    }
    out.push({start: a.at, until, from: i, end});
    i = end - 1;
  }
  return out;
}

// ── 글 하나의 날짜들 ──
const RANGE = /^\s*(?:[~～∼〜–\-]|부터)\s*/u;
function datesIn(s, base) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    if (!/[\d이다내담월화수목금토일차오모글]/u.test(s[i])) continue;
    const a = dateAt(s, i, base);
    if (!a) continue;
    if (a.plain) { i = a.end - 1; continue; } // 날짜 모양이 아닌 숫자(시각·금액·번호)
    const hit = {day: a.day, last: a.day, from: i, end: a.end, sure: a.sure, time: null};
    if (a.day) {
      // 기간: '13일~15일'·'2/13~15'·'2월 13일 22시 ~ 14일 2시'
      let at = a.end;
      const t = timeAt(s, at + /^\s*/.exec(s.slice(at))[0].length), tried = t ? [at, t.end] : [at];
      for (const p of tried) {
        const j = RANGE.exec(s.slice(p));
        if (!j) continue;
        const q = p + j[0].length, b = s[q] && dateAt(s, q, a.day), bare = /^(\d{1,2})(?:\s*일)?(?!\s*[\d:시분./월개명%,]|\s*일|[가-힣])/u.exec(s.slice(q));
        let last = '', end = q;
        const dot = !b?.day && /^\d{1,2}\./.test(s.slice(i)) && /[~～∼〜]/u.test(j[0]) && /^(\d{1,2})\.\s*(\d{1,2})(?!\d|\.\d|[%,:배만])(?:\s*\.(?!\d))?/u.exec(s.slice(q)); // '12.24~12.26'
        if (dot) { last = nearest(+dot[1], +dot[2], a.day); end = q + dot[0].length; const w = WEEKDAY_TAIL.exec(s.slice(end)); if (w) end += w[0].length; }
        else if (b?.day) { last = b.day; end = b.end; }
        else if (bare && /[~～∼〜–]/u.test(j[0])) { last = nearestDayOfMonth(+bare[1], a.day); end = q + bare[0].length; }
        if (!last || last < a.day || last > addDays(a.day, 92)) continue;
        hit.last = last;
        if (p !== at) { const u = timeAt(s, end + /^\s*/.exec(s.slice(end))[0].length); if (u) { const early = t.at >= 1080 && !u.own && u.h >= 1 && u.h <= 7 && u.at >= 720; hit.time = {start: t.at, until: early ? u.at - 720 : u.at, from: at, end: u.end}; end = u.end; } }
        hit.end = end;
        break;
      }
      // '13일에서 15일로 바뀜': 뒤의 날
      const moved = /^\s*(?:에서|→|->)\s*/u.exec(s.slice(a.end));
      if (moved) { const q = a.end + moved[0].length, b = dateAt(s, q, a.day), only = /^(\d{1,2})\s*일/u.exec(s.slice(q)), [y, m] = split(a.day);
        if (b?.day && only && real(y, m, +only[1])) b.day = key(y, m, +only[1]);
        if (b?.day && /^\s*(?:으로|로)/u.test(s.slice(b.end))) { out.push({...hit, day: b.day, last: b.day, end: b.end, sure: true}); i = b.end - 1; continue; } }
      if (!a.sure && pastAfter(s, hit.end)) hit.day = '';
    }
    out.push(hit);
    i = Math.max(hit.end - 1, i);
  }
  return out;
}
// 그 날짜에 붙은 시각: 다음 날짜가 나오기 전의 첫 시각, 없으면 같은 줄에서 바로 앞(앞 날짜 뒤)의 시각.
function timeOf(s, list, n) {
  const hit = list[n];
  if (hit.time) return hit.time;
  const after = timesIn(s, hit.end, list[n + 1]?.from ?? s.length)[0];
  if (after) return after;
  const line = Math.max(s.lastIndexOf('\n', hit.from) + 1, list[n - 1]?.end ?? 0);
  return timesIn(s, line, hit.from).at(-1) || null;
}

const clean = v => String(v ?? '').replace(/https?:\/\/\S+/giu, m => ' '.repeat(m.length)).replace(/[\u00a0\t]/g, ' ');
const hhmm = min => `${pad(Math.floor(min % 1440 / 60))}:${pad(min % 60)}`;

/**
 * 글들(앞에 준 것 먼저: '말한 때' → 제목 → 본문)에서 날짜 하나와 그 시각. 없으면 null.
 * {startDate, endDate, allDay, startTime, endTime, source(몇 번째 글), rest(그 글에서 날짜·시각을 뺀 나머지, 말끝 토씨·문장부호도 뺌)}
 */
export function whenInText(texts, {base = '', today = seoulDateKey(new Date())} = {}) {
  const from = DAY.test(String(base || '')) ? String(base) : today, list = (Array.isArray(texts) ? texts : [texts]).map(clean);
  const found = list.map(s => datesIn(s, from));
  const usable = h => h.day && h.day >= today;
  const source = found.findIndex(hits => hits.some(usable));
  if (source < 0) return null;
  const at = found[source].findIndex(usable), hit = found[source][at];
  let time = null, own = false;
  if (hit.last === hit.day || hit.time) {
    time = timeOf(list[source], found[source], at); own = !!time;
    // 고른 글에 시각이 없으면 같은 날을 말하는 다른 글의 시각, 그것도 없으면 날짜가 하나뿐인 글들의 하나뿐인 시각.
    for (let i = 0; !time && i < list.length; i++) found[i].forEach((h, n) => { if (!time && i !== source && h.day === hit.day && h.last === hit.last) time = timeOf(list[i], found[i], n); });
    if (!time && found.every((hits, i) => i === source || !hits.length) && found[source].length === 1) { const all = list.flatMap((s, i) => (i === source ? [] : timesIn(s))); if (all.length === 1) time = all[0]; }
  }
  const spans = [[hit.from, hit.end], ...(own ? [[time.from, time.end]] : [])];
  const rest = [...list[source]].length ? list[source].split('').filter((_, i) => !spans.some(([a, b]) => i >= a && i < b)).join('')
    .replace(/(?:^|(?<=\s))(?:에|까지|부터|날)(?=\s|$)|^(?:에|까지|부터)(?=\s|$)/gu, ' ').replace(/[\s.,·~()（）\-:]+/gu, ' ').trim() : '';
  if (!time) return {startDate: hit.day, endDate: hit.last, allDay: true, startTime: '', endTime: '', source, rest};
  const until = time.until ?? time.start + 60;
  const startDate = addDays(hit.day, Math.floor(time.start / 1440));
  const endDate = hit.time ? addDays(hit.last, Math.floor(until / 1440)) : addDays(hit.day, Math.floor(until / 1440));
  return {startDate, endDate, allDay: false, startTime: hhmm(time.start), endTime: hhmm(until), source, rest};
}
/** 할 일 기한 칸에 미리 넣을 날('' = 글에 날짜 없음 → 부르는 쪽의 지금 규칙). */
export const dueInText = (texts, options) => whenInText(texts, options)?.startDate || '';
