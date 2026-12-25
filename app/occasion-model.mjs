// OCCASIONS(설계 docs/design/occasions.md, 결정 docs/design/approved/occasions.md): 생활 › 경조사 칸의 순수 계산.
// 화면·서버·기기 저장을 쓰지 않는다(오늘 날짜는 받는다). 합계·'지난번 받은 돈'은 저장하지 않고 여기서 그때 셈한다.
// 기능 키: 전체 기능 작업공간 전용(menu-model.mjs OCCASION_FEATURE·view-loader.js VIEW_FEATURES·서버 정책과 같은 글자).
import {cleanField} from './occasion-paste.mjs';
import {compareName} from './name-order.mjs';
import {compileFind, rankFound} from './find-match-model.mjs';

export const OCCASION_FEATURE = 'full_app';
// [열쇠, 화면 글자, 꼬리표 톤(경사 joy · 조사 sad)]
export const KINDS = Object.freeze([['wedding', '결혼', 'joy'], ['funeral', '부고', 'sad'], ['birthday', '생일', 'joy'], ['first_birthday', '돌', 'joy'], ['opening', '개업', 'joy'], ['other', '기타', '']]);
export const kindLabel = k => KINDS.find(x => x[0] === k)?.[1] || '기타';
export const kindTone = k => KINDS.find(x => x[0] === k)?.[2] || '';
export const MAX = Object.freeze({name: 40, relation: 40, place: 120, memo: 500, amount: 1000000000, paste: 4000});
export const QUICK = Object.freeze([50000, 100000, 200000]);
export const VIEWS = Object.freeze([['up', '다가오는 것'], ['people', '사람'], ['sum', '합계']]);
// 인사말·화환 글 기본 예문(복사만 — 보내기 없음). 내 글로 고쳐 두기는 뒤 단계.
export const PHRASES = Object.freeze({
  wedding: ['두 분의 결혼을 진심으로 축하합니다. 늘 행복하세요.', '祝 結婚 (화환 리본)', '결혼 축하해! 직접 가서 축하할게.'],
  funeral: ['삼가 고인의 명복을 빕니다. 큰 위로의 말씀을 전합니다.', '謹弔 (화환 리본)', '갑작스러운 소식에 마음이 무겁습니다. 조문 가겠습니다.'],
  birthday: ['생일 축하해요. 올해도 건강하세요.'],
  first_birthday: ['첫돌을 축하합니다. 건강하게 자라길 바랍니다.'],
  opening: ['개업을 축하합니다. 번창하세요.', '祝 開業 (화환 리본)'],
  other: ['축하합니다.'],
});

const pad = n => String(n).padStart(2, '0');
const WD = '일월화수목금토';
const utc = s => { const [y, m, d] = String(s).split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(utc(s)) && new Date(utc(s)).toISOString().slice(0, 10) === s;
/** 서울 기준 오늘 'YYYY-MM-DD'. */
export function dayKey(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(now).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export const dday = (date, today) => Math.round((utc(date) - utc(today)) / 864e5);
export const weekday = date => WD[new Date(utc(date)).getUTCDay()];
export const md = date => `${+date.slice(5, 7)}/${+date.slice(8)}`;
export const ym = date => date.slice(0, 7);
export const timeText = t => String(t || '').slice(0, 5);
/** 금액 글자: 만 단위면 '10만 원', 아니면 '12,500원', 0은 '0원', 없으면 ''. */
export function won(n) {
  if (n == null || n === '') return '';
  const v = Number(n);
  if (!Number.isFinite(v)) return '';
  if (!v) return '0원';
  return v % 10000 === 0 ? `${(v / 10000).toLocaleString('ko-KR')}만 원` : `${v.toLocaleString('ko-KR')}원`;
}
/** 금액 칸 값 → 정수 또는 null(비움). 쉼표·'원'은 떼고, 범위를 벗어나면 null. */
export function amountOf(value) {
  const s = String(value ?? '').replace(/[,\s원]/g, '');
  if (!/^\d{1,10}$/.test(s)) return null;
  const v = Number(s);
  return v <= MAX.amount ? v : null;
}
/** 'n일 뒤' 글자. */
export function ddayText(date, today) {
  const n = dday(date, today);
  if (n === 0) return '오늘';
  if (n > 0) return `${n}일 뒤`;
  return date.slice(0, 4) !== today.slice(0, 4) ? `${date.slice(0, 4)}년` : '';
}

// ── 음력 → 양력: 실행 환경의 한국 음력 달력(Intl dangi)으로 그 해 날짜를 훑는다. 바깥 서비스·서버를 부르지 않는다. ──
// 윤달은 건너뛴다(평달 기준). 그 달에 30일이 없으면 말일. 달력이 없는 환경이면 ''(지어내지 않는다).
let dangi;
function dangiFormat() {
  if (dangi !== undefined) return dangi;
  dangi = null;
  try {
    const f = new Intl.DateTimeFormat('ko-KR-u-ca-dangi', {month: 'numeric', day: 'numeric', timeZone: 'UTC'});
    if (f.resolvedOptions().calendar === 'dangi') dangi = f;
  } catch { dangi = null; }
  return dangi;
}
const lunarCache = new Map();
/** 음력 m월 d일이 from('YYYY-MM-DD') 이후 처음 오는 양력 날짜. 없으면 ''. 날짜를 하루씩 훑는다(400일 안). */
export function lunarNext(from, m, d) {
  const f = dangiFormat();
  if (!f || !isDay(from) || !(m >= 1 && m <= 12 && d >= 1 && d <= 30)) return '';
  const key = `${from}|${m}|${d}`;
  if (lunarCache.has(key)) return lunarCache.get(key);
  const read = t => { const ps = f.formatToParts(new Date(t)); return [ps.find(p => p.type === 'month')?.value, +ps.find(p => p.type === 'day')?.value]; };
  let out = '';
  for (let t = utc(from), i = 0; i < 400; i++, t += 864e5) {
    const [mm, dd] = read(t);
    if (mm !== String(m)) continue;                       // 윤달('윤6')은 건너뜀 → 평달 기준
    if (dd === d || (d === 30 && dd === 29 && read(t + 864e5)[0] !== String(m))) { out = new Date(t).toISOString().slice(0, 10); break; }
  }
  if (lunarCache.size > 500) lunarCache.clear();
  lunarCache.set(key, out);
  return out;
}
export const lunarReady = () => !!dangiFormat();
/** 양력 날짜의 음력 월·일(윤달은 평달 번호). 달력이 없는 환경이면 null. */
export function lunarOf(date) {
  const f = dangiFormat();
  if (!f || !isDay(date)) return null;
  const ps = f.formatToParts(new Date(utc(date)));
  const m = +String(ps.find(p => p.type === 'month')?.value).replace(/\D/g, ''), d = +ps.find(p => p.type === 'day')?.value;
  return m >= 1 && m <= 12 && d >= 1 && d <= 30 ? {m, d} : null;
}
/** 다음에 오는 날짜: 해마다 음력 생일은 오늘 이후 처음 오는 날, 해마다(양력)는 올해 또는 내년, 그 밖(한 번만)은 적은 날짜. */
export function nextDate(o, today) {
  const y = +today.slice(0, 4);
  if (o.lunar_month && (o.yearly || !o.on_date)) return lunarNext(today, o.lunar_month, o.lunar_day);
  if (o.yearly && o.on_date) {
    const tail = o.on_date.slice(4);
    for (const yy of [y, y + 1]) { let s = yy + tail; if (!isDay(s)) s = `${yy}-02-28`; if (s >= today) return s; }
  }
  return o.on_date || '';
}

// ── 묶기·셈 ──
const live = rows => (rows || []).filter(r => !r.deleted_at);
/** 서버에서 읽은 모두({people, occasions, money}, 휴지통 줄 포함) → 화면에 보일 것. 사람이 휴지통이면 그 사람의 경조사·돈도 함께 빠진다(지우지 않았으므로 꺼내면 함께 돌아온다). */
export function visible(all) {
  const people = live(all.people), who = new Set(people.map(p => p.id));
  const occasions = live(all.occasions).filter(o => o.whose === 'mine' || who.has(o.person_id)), at = new Set(occasions.map(o => o.id));
  return {people, occasions, money: (all.money || []).filter(m => at.has(m.occasion_id) && who.has(m.person_id))};
}
/** 휴지통 줄(최근에 지운 것이 위). 돌려줌 [{name:'people'|'occasions', row, title, stuck}] — stuck = 그 사람이 휴지통이라 먼저 꺼내야 하는 경조사. */
export function trashRows(all) {
  const gone = rows => (rows || []).filter(r => r.deleted_at);
  return [
    ...gone(all.people).map(row => { const n = tiedTo(row.id, all); return {name: 'people', row, title: [row.name, n].filter(Boolean).join(' · '), stuck: false}; }),
    ...gone(all.occasions).map(row => ({name: 'occasions', row, title: `${whoName(row, all.people)} ${kindLabel(row.kind)}`, stuck: !!personOf(all.people, row.person_id)?.deleted_at})),
  ].sort((a, b) => String(b.row.deleted_at).localeCompare(String(a.row.deleted_at)));
}
/** 그 사람에게 이어진 것 '경조사 2건·받은 돈 1건'(없으면 ''). */
export function tiedTo(personId, all) {
  const mine = new Set(live(all.occasions).filter(o => o.whose === 'mine').map(o => o.id));
  const n = live(all.occasions).filter(o => o.person_id === personId).length, g = (all.money || []).filter(m => m.person_id === personId && m.dir === 'in' && mine.has(m.occasion_id)).length;
  return [n ? `경조사 ${n}건` : '', g ? `${DIR.in} ${g}건` : ''].filter(Boolean).join('·');
}
export const personOf = (people, id) => (people || []).find(p => p.id === id) || null;
export const whoName = (o, people) => o.whose === 'mine' ? '나' : personOf(people, o.person_id)?.name || '';
export const outOf = (o, money) => (money || []).find(m => m.occasion_id === o.id && m.dir === 'out') || null;
export const giftsOf = (o, money) => (money || []).filter(m => m.occasion_id === o.id && m.dir === 'in');
export const inSum = (o, money) => giftsOf(o, money).reduce((a, m) => a + m.amount, 0);
// 돈을 주고받은 날: 해마다 오는 것(생일)은 적어 둔 날짜가 태어난 해이거나 비어 있어, 돈을 적은 날로 센다.
const moneyDate = (o, m) => o.yearly && m.created_at ? dayKey(new Date(m.created_at)) : o.on_date || '';
/** 다가오는 것·지난 것. 돌려줌 {next:[{o,date}], past:[{o,date}]}. */
export function upcoming(occs, today) {
  const rows = live(occs).map(o => ({o, date: nextDate(o, today)})).filter(x => x.date);
  return {
    next: rows.filter(x => x.date >= today).sort((a, b) => a.date.localeCompare(b.date) || String(a.o.at_time || '').localeCompare(String(b.o.at_time || ''))),
    past: rows.filter(x => x.date < today).sort((a, b) => b.date.localeCompare(a.date)),
  };
}
/** '7일 안' · '한 달 안' · '그 뒤' 묶음(빈 묶음은 뺀다). */
export function groups(next, today) {
  const g = [['7일 안', []], ['한 달 안', []], ['그 뒤', []]];
  for (const x of next) { const n = dday(x.date, today); g[n <= 7 ? 0 : n <= 31 ? 1 : 2][1].push(x); }
  return g.filter(([, list]) => list.length);
}
/** 그 사람과의 지난 기록(새 것이 위): 낸 돈(남의 경조사)·받은 돈(내 경조사). */
export function history(personId, occs, money, exceptId = null) {
  const out = [], byId = new Map(live(occs).map(o => [o.id, o]));
  for (const m of money || []) {
    const o = byId.get(m.occasion_id);
    if (!o || o.id === exceptId || m.person_id !== personId) continue;
    const date = moneyDate(o, m);
    if (m.dir === 'out' && o.whose === 'theirs') out.push({date, text: kindLabel(o.kind), dir: 'out', amount: m.amount, occasion: o.id, money: m.id});
    if (m.dir === 'in' && o.whose === 'mine') out.push({date, text: o.memo || `내 ${kindLabel(o.kind)}`, dir: 'in', amount: m.amount, occasion: o.id, money: m.id});
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
export const DIR = Object.freeze({out: '낸 돈', in: '받은 돈'});
/** '지난번 받은 돈 10만 원 · 2025-05 내 결혼식' 줄들(없으면 []). */
export function pastLines(personId, occs, money, exceptId = null) {
  const h = history(personId, occs, money, exceptId);
  return ['in', 'out'].map(dir => h.find(x => x.dir === dir)).filter(Boolean).map(x => ({label: `지난번 ${DIR[x.dir]}`, amount: won(x.amount), tail: [x.date && ym(x.date), x.text].filter(Boolean).join(' ')}));
}
export function personSums(personId, occs, money) {
  const h = history(personId, occs, money);
  return {out: h.filter(x => x.dir === 'out').reduce((a, x) => a + x.amount, 0), in: h.filter(x => x.dir === 'in').reduce((a, x) => a + x.amount, 0), count: h.length};
}
// ── 정렬 ── 받은 돈 목록·사람 목록의 순서를 정하는 유일한 함수(값 모양·누르기 규칙은 공용 head-sort.mjs {key, dir}).
export const SORT_NAMES = Object.freeze([['name', '이름'], ['amount', '금액']]);
export const SORT_DOWN_FIRST = Object.freeze(['amount']); // 처음 누를 때 큰 것부터
export const SORT_START = Object.freeze({key: 'name', dir: 'asc'});
/**
 * 줄들을 정렬해 새 배열로. read(줄) → {id, name, amounts}. amounts는 견줄 금액(없으면 null)이고, 앞의 금액이 둘 다 없을 때만 다음 금액을 견준다.
 * 금액 없는 줄은 어느 방향이든 맨 아래. 금액이 같으면 방향과 상관없이 이름 가나다순, 이름도 같으면 번호순(늘 같은 순서).
 */
export function sortRows(rows, {key, dir} = SORT_START, read = x => x) {
  const sign = dir === 'desc' ? -1 : 1;
  const byAmount = (a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i] ?? null, y = b[i] ?? null;
      if (x === null && y === null) continue;
      if (x === null || y === null) return x === null ? 1 : -1;
      return sign * (x - y);
    }
    return 0;
  };
  return (rows || []).map(row => ({row, v: read(row)}))
    .sort(({v: a}, {v: b}) => (key === 'amount' ? byAmount(a.amounts, b.amounts) || compareName(a.name, b.name) : sign * compareName(a.name, b.name)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(x => x.row);
}
/** 친 글자에 맞는 사람(맞은 정도 순, 같으면 이름순). 똑같은 이름 하나만 맞으면 이미 고른 셈이라 비운다(지난번 줄이 따로 보인다). */
export function matchPeople(people, text) {
  const q = String(text ?? '').trim();
  const hits = q ? rankFound(sortRows(people, SORT_START, p => ({id: p.id, name: p.name, amounts: []})), compileFind(q), p => p.name) : [];
  return hits.some(p => p.name !== q) ? hits : [];
}
/** 연도 합계: 낸 돈·받은 돈·건수 + 종류별 줄(막대 폭 %). */
export function yearSum(occs, money, year) {
  const y = String(year), of = o => (money || []).filter(m => m.occasion_id === o.id);
  const paid = (o, dir) => of(o).filter(m => m.dir === dir && moneyDate(o, m).startsWith(y)).reduce((a, m) => a + m.amount, 0);
  const list = live(occs).filter(o => { const ms = o.yearly ? of(o) : []; return ms.length ? ms.some(m => moneyDate(o, m).startsWith(y)) : (o.on_date || '').startsWith(y); });
  const rows = KINDS.map(([k, label]) => { const l = list.filter(o => o.kind === k), sum = dir => l.reduce((a, o) => a + paid(o, dir), 0); return {kind: k, label, count: l.length, out: sum('out'), in: sum('in')}; }).filter(r => r.count);
  const max = Math.max(1, ...rows.map(r => Math.max(r.out, r.in)));
  return {out: rows.reduce((a, r) => a + r.out, 0), in: rows.reduce((a, r) => a + r.in, 0), count: list.length, rows: rows.map(r => ({...r, outPct: Math.round(r.out / max * 100), inPct: Math.round(r.in / max * 100)}))};
}

// ── 새 경조사 칸 ──
export const newForm = (name = '') => ({raw: '', note: '', miss: [], kind: 'wedding', name, names: [], cal: 'solar', yearly: true, date: '', time: '', lm: '', ld: '', place: '', memo: '', out: '', toCal: true});
export function formOk(f) {
  if (!f || !KINDS.some(k => k[0] === f.kind) || !cleanField(f.name).text) return false;
  if (f.kind === 'birthday' && f.cal === 'lunar') return (f.yearly !== false || lunarReady()) && +f.lm >= 1 && +f.lm <= 12 && +f.ld >= 1 && +f.ld <= 30 && Number.isInteger(+f.lm) && Number.isInteger(+f.ld);
  return isDay(f.date);
}
/** 읽은 결과를 칸에 채운다(읽기 = 칸 채우기까지. 저장은 사람이 누른다). */
export function applyFill(f, r, note) {
  return {...f, kind: r.kind || f.kind, names: r.names, name: r.names[0] || '', date: r.date, time: r.time, place: r.place, memo: r.memo || f.memo, miss: r.miss, note, cal: 'solar'};
}
/**
 * 칸 → 저장할 줄. 글자 칸은 숫자 묶음을 지운다(서버도 같은 규칙으로 한 번 더).
 * 돌려줌 {person:{name}, occasion:{…}, out(정수|null), cut(지운 묶음 수)} 또는 null.
 */
export function formRows(f, today = '') {
  if (!formOk(f)) return null;
  const name = cleanField(f.name), place = cleanField(f.place), memo = cleanField(f.memo);
  const lunar = f.kind === 'birthday' && f.cal === 'lunar', yearly = f.kind === 'birthday' && f.yearly !== false;
  return {
    person: {name: name.text.slice(0, MAX.name)},
    occasion: {
      whose: 'theirs', kind: f.kind,
      on_date: !lunar ? f.date : yearly ? null : lunarNext(today, +f.lm, +f.ld) || null, at_time: lunar || !/^\d{2}:\d{2}/.test(f.time || '') ? null : f.time.slice(0, 5),
      yearly, lunar_month: lunar ? +f.lm : null, lunar_day: lunar ? +f.ld : null,
      place: place.text.slice(0, MAX.place), memo: memo.text.slice(0, MAX.memo), alerts: [],
    },
    out: amountOf(f.out),
    cut: name.cut + place.cut + memo.cut,
  };
}

// ── 구글 일정(원본은 Google — 이미 있는 연결의 create-event·update-event 요청 본문만 만든다) ──
// 일정에는 제목·날짜·시간·장소만 간다. 돈·메모는 넣지 않는다(일정은 캘린더 공유로 남에게 보일 수 있다).
export function eventBody(o, people, today) {
  const date = o.lunar_month || o.yearly ? nextDate(o, today) : o.on_date;
  if (!isDay(date)) return null;
  const who = whoName(o, people), lunar = o.lunar_month ? `(음 ${o.lunar_month}.${o.lunar_day})` : '';
  const title = `${o.whose === 'mine' ? '내' : who} ${kindLabel(o.kind)}${lunar}`.trim();
  const t = timeText(o.at_time), body = {title, memo: '', location: o.place || ''};
  if (!t) return {...body, all_day: true, start_date: date, end_date: date};
  const start = new Date(`${date}T${t}:00+09:00`);
  return {...body, all_day: false, start_iso: start.toISOString(), end_iso: new Date(start.getTime() + 36e5).toISOString()};
}
/** 구글 일정(서버가 돌려준 모양 {start, allDay, location})에서 날짜·시간·장소를 읽는다 — 어긋나면 일정이 이긴다. 해마다·음력은 맞추지 않는다. */
export function eventDiff(o, ev) {
  if (!ev || o.yearly || o.lunar_month || !ev.start) return null;
  let date, time = null;
  if (ev.allDay) date = String(ev.start).slice(0, 10);
  else {
    const at = new Date(ev.start);
    if (Number.isNaN(at.getTime())) return null;
    date = dayKey(at);
    time = new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(at);
  }
  if (!isDay(date)) return null;
  const place = cleanField(ev.location || '').text.slice(0, MAX.place), patch = {};
  if (date !== o.on_date) patch.on_date = date;
  if ((time || '') !== timeText(o.at_time)) patch.at_time = time;
  if (place !== (o.place || '')) patch.place = place;
  return Object.keys(patch).length ? patch : null;
}
/** 한 건 화면 날짜 한 줄: '2026. 12. 27. (일) 12:30 · 3일 뒤' / 음력이면 '… · 음력 12월 5일 · 해마다'. */
export function whenLine(o, today) {
  const date = nextDate(o, today);
  if (!date) return o.lunar_month ? `음력 ${o.lunar_month}월 ${o.lunar_day}일 · 해마다` : '';
  const head = `${+date.slice(0, 4)}. ${+date.slice(5, 7)}. ${+date.slice(8)}. (${weekday(date)})${o.at_time ? ' ' + timeText(o.at_time) : ''}`;
  const n = dday(date, today);
  return [head, o.lunar_month ? `음력 ${o.lunar_month}월 ${o.lunar_day}일` : '', o.yearly ? '해마다' : '', n >= 0 ? ddayText(date, today) : ''].filter(Boolean).join(' · ');
}
