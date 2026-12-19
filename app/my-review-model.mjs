// MY-주간월간정리 1단계(요청 #4182, 설계 docs/design/my-week-month.md, 사용자 결정 2026-12-12 "8절 추천대로"):
// 나의 한 주 '돌아보기' — 노트 자동 폴더 '돌아보기' › 연 › 월 아래 주 노트 하나. 규칙만(AI 없음), 열 때 만든다(서버 예약 없음).
// 2단계(요청 #4182 이어서, 설계 docs/design/my-week-month.md 9절): 아직 안 끝난 주('지금까지') · 줄기(같은 사업·조직·회의 이름이 두 번 이상 나온 것을 한 줄로).
// 달 돌아보기는 2026-12-19부터 노트 나열이 아니라 보고서 화면이다(review-report.js). 이 파일의 달 계산(reviewMonth)은 그 화면이 쓴다.
// 이 파일은 순수 함수만 둔다(화면·서버 없음, Node 시험이 돈다).
//   주 계산(일요일 시작, 이름 '12월 2주'), 재료 → 날짜별 타임라인, 타임라인 → 노트 본문(ed1), 다시 만들기 때 사람이 쓴 글 지키기,
//   더 쓸 거리 제안(주 5개까지), 노트 metadata.review 모양(새 표·새 칸·DB 변경 없음 — 노트의 기존 metadata jsonb 한 칸).
// 통화·텔레그램·가족 기록은 재료에 넣지 않는다(설계 8절 결정 7). 원장도 읽지 않는다(결정 6).
import {seoulDateKey, seoulParts, addSeoulDays, weekStartKey, VIEW_WEEK_START, seoulClock} from './meeting-time.js';
import {noteSig} from './summary-note-model.mjs';
import {word} from './brand/brand.mjs'; // 화면 글자는 사람별 이름(기록+ 얼굴·내 이름 고침)을 따른다

export const REVIEW_ROOT = '돌아보기';
export const REVIEW_MINE = '내가 덧붙인 것';
export const REVIEW_EMPTY_DAY = '기록 없음';
export const SUGGEST_MAX = 5;
export const SUGGEST_BACK_DAYS = 14; // 오늘에서 지난 2주 안의 날만 권한다(설계 4절)
export const PHOTO_SUGGEST_MIN = 6; // 사진 5장 넘게 찍은 날(설계 4절 규칙 2)
export const DIARY_LINE_MAX = 40;
export const LINE_MAX = 80;
export const TOP_MAX = 5;
export const FLOW_MAX_WEEK = 5; // 줄기: 주 5줄기까지(규칙만, 억지로 묶지 않음 — 서로 다른 두 날 이상 나온 것만)
export const FLOW_HEAD = '흐름';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const oneLine = (v, max) => { const s = String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim(); const a = [...s]; return a.length > max ? a.slice(0, max).join('') + '…' : s; };
const isDay = v => typeof v === 'string' && DAY_RE.test(v) && seoulDateKey(v) === v;
const addDays = (day, n) => seoulDateKey(addSeoulDays(day, n));

// ---- 주 ----
// 한 주 = 일요일~토요일(홈 [하루]·달력과 같은 주, weekStartKey 한 곳). 이름은 그 주 토요일이 든 달의 몇째 주: ceil(토요일 날짜 / 7).
// 예: 11/29(일)~12/5(토) = '12월 1주', 12/6~12/12 = '12월 2주'. 폴더(연·월)도 토요일을 따른다.
export function reviewWeek(day) {
  if (!isDay(day)) throw new RangeError('day');
  const from = weekStartKey(day, VIEW_WEEK_START), to = addDays(from, 6);
  const sat = seoulParts(to), year = sat.year, month = sat.month + 1, nth = Math.ceil(sat.day / 7);
  const md = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const name = `${month}월 ${nth}주`, range = `${md(from)}–${md(to)}`;
  return {kind:'week', from, to, year, month, nth, name, range, title:`${name} (${range})`, yearFolder:`${year}년`, monthFolder:`${month}월`};
}
export const weekDaysOf = from => Array.from({length:7}, (_, i) => addDays(from, i));
export const shiftReviewWeek = (from, step) => reviewWeek(addDays(from, step * 7));
// ---- 달 ----
// 한 달 = 달력 그대로 1일~말일('12월 한 달' = 12/1~12/31). 본문의 주 묶음은 일요일 시작 주를 달 경계에서 잘라 그 달 날짜만 담는다(weeks: [{from, to, week}] —
// week는 그 날짜가 든 실제 주 노트의 시작 일요일). 잘린 주는 주 노트 이름(토요일 달 기준)과 헷갈리지 않게 이름 없이 날짜만 적는다.
export function reviewMonth(day) {
  if (!isDay(day)) throw new RangeError('day');
  const p = seoulParts(day), year = p.year, month = p.month + 1;
  const from = `${year}-${String(month).padStart(2, '0')}-01`;
  let to = from; while (addDays(to, 1).slice(0, 7) === from.slice(0, 7)) to = addDays(to, 1);
  const weeks = [];
  for (let d = from; d <= to; d = addDays(weekStartKey(d, VIEW_WEEK_START), 7)) {
    const w = reviewWeek(d);
    weeks.push({from:d, to:w.to < to ? w.to : to, week:w.from});
  }
  const md = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`, range = `${md(from)}–${md(to)}`;
  const name = `${month}월 한 달`;
  return {kind:'month', from, to, year, month, name, range, title:name, yearFolder:`${year}년`, monthFolder:`${month}월`, weeks:weeks.map(w => ({...w, range:w.from === w.to ? md(w.from) : `${md(w.from)}–${md(w.to)}`})), days:Number(to.slice(8, 10))};
}
export const shiftReviewMonth = (from, step) => reviewMonth(addDays(step < 0 ? from : reviewMonth(from).to, step < 0 ? -1 : 1));
export const lastMonthOf = today => shiftReviewMonth(reviewMonth(today).from, -1);
export const reviewPeriod = (kind, day) => (kind === 'month' ? reviewMonth(day) : reviewWeek(day));
export const shiftReviewPeriod = (kind, from, step) => (kind === 'month' ? shiftReviewMonth(from, step) : shiftReviewWeek(from, step));
export const periodOver = (period, today) => isDay(today) && today > period.to;
// 달 첫 사흘(그 달 1~3일)만 홈 [하루]에 '지난달 돌아보기' 한 줄.
export const homeMonthLineDay = today => isDay(today) && seoulParts(today).day <= 3;
// 달에서 주로: 오늘이 든 주(달 안일 때) · 지난 달이면 마지막 날이 든 주 · 앞날이면 첫 날이 든 주.
export function weekForMonth(month, today) {
  if (isDay(today) && today >= month.from && today <= month.to) return reviewWeek(today);
  return reviewWeek(isDay(today) && today < month.from ? month.from : month.to);
}

// 지난주(오늘이 든 주의 바로 앞 주)와 '주가 끝났나'.
export const lastWeekOf = today => shiftReviewWeek(reviewWeek(today).from, -1);
export const weekOver = (week, today) => isDay(today) && today > week.to;
// 홈 [하루] 한 줄은 일요일·월요일만(설계 5절 B).
export const homeLineDay = today => isDay(today) && [0, 1].includes(seoulParts(today).weekday);
export const dayLabel = day => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))} ${WEEKDAYS[seoulParts(day).weekday]}`;

// ---- 재료 → 타임라인 ----
// materials(화면 읽기 my-review-data.js가 고른 짧은 칸만):
//   events  [{id, calendarId, title, start, end, allDay, location}]       구글 캘린더(취소 일정 뺌)
//   meetings[{id, name, at}]                                               사업 보고(meeting_at)
//   orgs    [{id, org, at, text}]                                          조직 기록
//   projects[{id, project, day, text}]                                     프로젝트 업데이트
//   work    [{day, lines:[]}]                                              업무일지 한 줄
//   diary   [{day, text}]  text가 null이면 글 없이 '하루 기록'만(하루 기록 잠금을 켠 사람 — 잠근 글을 노트로 옮기지 않음)
//   photos  {day: 장수}
//   forget  열린 잊지 말기 수(그 주에 생긴 것)
const norm = s => String(s ?? '').replace(/\s+/g, '').toLowerCase();
const clockOf = iso => { const c = seoulClock(iso); return c && c !== '00:00' ? c : ''; };
const inDay = (iso, day) => !!iso && Number.isFinite(Date.parse(iso)) && seoulDateKey(iso) === day;
function eventOn(e, day) {
  if (!e?.start) return false;
  if (e.allDay) { const s = String(e.start).slice(0, 10), end = String(e.end || '').slice(0, 10) || s; return s <= day && (end > day || (end === s && s === day)); }
  return inDay(e.start, day);
}
export function buildTimeline(materials, from) {
  const span = 7;
  const m = plain(materials) ? materials : {};
  const list = k => (Array.isArray(m[k]) ? m[k] : []);
  const photos = plain(m.photos) ? m.photos : {};
  const days = Array.from({length:span}, (_, i) => addDays(from, i)).map(day => {
    const items = [];
    const meetings = list('meetings').filter(x => inDay(x?.at, day));
    const used = new Set();
    for (const e of list('events').filter(e => eventOn(e, day)).sort((a, b) => (a.allDay === b.allDay ? String(a.start).localeCompare(String(b.start)) : a.allDay ? -1 : 1))) {
      const title = oneLine(e.title, LINE_MAX) || '(제목 없음)';
      // 같은 날 같은 제목의 사업 보고는 일정 줄 아래 '↳ 사업 보고 있음' 한 줄로 묶는다(설계 2.1).
      const twin = meetings.find(x => !used.has(x.id) && norm(x.name) && (norm(x.name) === norm(title) || norm(title).includes(norm(x.name)) || norm(x.name).includes(norm(title))));
      if (twin) used.add(twin.id);
      const minutes = e.allDay ? 0 : (Date.parse(e.end || e.start) - Date.parse(e.start)) / 60000;
      items.push({k:'event', at:e.allDay ? '' : e.start, time:e.allDay ? '종일' : clockOf(e.start), text:title, body:'', ev:{id:String(e.id || ''), cal:String(e.calendarId || 'primary')}, long:minutes > 60, place:oneLine(e.location, 40), report:!!twin});
    }
    for (const x of meetings) if (!used.has(x.id)) items.push({k:'meeting', at:x.at, time:clockOf(x.at), text:oneLine(x.name, LINE_MAX) || word('사업 보고'), body:'', sub:word('사업 보고')});
    for (const x of list('orgs').filter(x => inDay(x?.at, day))) items.push({k:'org', at:x.at, time:'', text:oneLine(`${x.org ? x.org + ' · ' : ''}${x.text || ''}`, LINE_MAX), sub:word('조직 기록'), org:oneLine(x.org, 40), body:oneLine(x.text, LINE_MAX)});
    for (const x of list('projects').filter(x => x?.day === day)) items.push({k:'project', at:'', time:'', text:oneLine(`${x.project ? x.project + ' · ' : ''}${x.text || ''}`, LINE_MAX), project:oneLine(x.project, 40), body:oneLine(x.text, LINE_MAX)});
    for (const w of list('work').filter(x => x?.day === day)) for (const line of (Array.isArray(w.lines) ? w.lines : [])) { const t = oneLine(line, LINE_MAX); if (t) items.push({k:'work', at:'', time:'', text:t}); }
    const diary = list('diary').find(x => x?.day === day);
    if (diary) items.push({k:'diary', at:'', time:'', text:diary.text == null ? '하루 기록' : (oneLine(diary.text, DIARY_LINE_MAX) || '하루 기록')});
    // 시각 있는 것은 시각순, 없는 것은 뒤(넣은 차례 그대로).
    const timed = items.filter(i => i.time && i.time !== '종일' && i.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const allDay = items.filter(i => i.time === '종일'), rest = items.filter(i => !timed.includes(i) && !allDay.includes(i));
    const n = Number(photos[day]);
    return {day, label:dayLabel(day), items:[...allDay, ...timed, ...rest], photos:Number.isInteger(n) && n > 0 ? n : 0};
  });
  const count = k => days.reduce((s, d) => s + d.items.filter(i => i.k === k).length, 0);
  const counts = {
    events:count('event'),
    records:count('meeting') + count('org') + count('project') + count('work') + days.reduce((s, d) => s + d.items.filter(i => i.report).length, 0),
    diaryDays:days.filter(d => d.items.some(i => i.k === 'diary')).length,
    photos:days.reduce((s, d) => s + d.photos, 0),
  };
  // 많이 나온 것: 사업(프로젝트)·조직·일정 장소를 세어 2번 이상 나온 것 위에서 5개까지.
  const tally = new Map();
  const add = name => { const k = oneLine(name, 40); if (k) tally.set(k, (tally.get(k) || 0) + 1); };
  for (const d of days) for (const i of d.items) { if (i.project) add(i.project); if (i.org) add(i.org); if (i.place) add(i.place); }
  const top = [...tally].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, TOP_MAX);
  return {from, to:addDays(from, span - 1), days, counts, top, flows:buildFlows(days)};
}
// ---- 줄기(사용자 2026-12-12 보충 "같은 사업·조직·회의가 이어진 흐름") ----
// 같은 사업(프로젝트)·같은 담당조직·같은 일정/사업 보고 이름이 서로 다른 두 날 이상 나오면 한 줄기: '처음 → … → 마지막'을 날짜와 함께 한 줄로.
// 규칙만(AI 없음). 이름이 같을 때만 묶고, 비슷한 이름을 짐작해 묶지 않는다. 많이 나온 것·먼저 나온 것 차례로 max개까지.
const md = day => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
export function buildFlows(days, max = FLOW_MAX_WEEK) {
  const by = new Map();
  for (const d of days || []) for (const i of d.items) {
    const [kind, name] = i.project ? ['p', i.project] : i.org ? ['o', i.org] : i.k === 'event' || i.k === 'meeting' ? ['m', i.text] : [null, ''];
    const key = kind && norm(name) ? `${kind}:${norm(name)}` : '';
    if (!key) continue;
    if (!by.has(key)) by.set(key, {key, name, hits:[]});
    by.get(key).hits.push({day:d.day, body:i.body && norm(i.body) !== norm(name) ? i.body : ''});
  }
  return [...by.values()].filter(f => new Set(f.hits.map(h => h.day)).size >= 2)
    .sort((a, b) => b.hits.length - a.hits.length || a.hits[0].day.localeCompare(b.hits[0].day) || a.name.localeCompare(b.name, 'ko')).slice(0, max)
    .map(f => ({key:f.key, name:oneLine(f.name, 40), n:f.hits.length, first:f.hits[0], last:f.hits.at(-1), text:flowText(f)}));
}
function flowText(f) {
  const at = h => `${md(h.day)}${h.body ? ' ' + oneLine(h.body, 30) : ''}`;
  return [at(f.hits[0]), ...(f.hits.length > 2 ? ['…'] : []), at(f.hits.at(-1))].join(' → ');
}
export const countsLine = c => `일정 ${c?.events || 0} · 기록 ${c?.records || 0} · 하루 기록 ${c?.diaryDays || 0}일 · 사진 ${c?.photos || 0}`;

// ---- 더 쓸 거리 제안(설계 4절, 규칙만) ----
const RESULT_WORDS = /(회의|협의|면담|간담|미팅|교섭|방문|설명회|토론|워크숍)/;
const WEEKEND = day => [0, 6].includes(seoulParts(day).weekday);
// 오늘은 뺀다(홈 기록 제안과 겹침), 오늘에서 지난 14일 안의 지난 날만. dismissed(키 목록)는 이번 주 그만 보기.
export function reviewSuggests(tl, {today, forget = 0, dismissed = [], back = SUGGEST_BACK_DAYS} = {}) {
  const off = new Set(Array.isArray(dismissed) ? dismissed : []);
  const oldest = isDay(today) ? addDays(today, -back) : '';
  const okDay = day => isDay(today) && day < today && day >= oldest;
  const out = [];
  const push = s => { if (!off.has(s.key) && !out.some(o => o.key === s.key)) out.push(s); };
  for (const d of tl?.days || []) {
    if (!okDay(d.day)) continue;
    const said = d.items.filter(i => i.k !== 'event' && i.k !== 'diary').map(i => norm(i.text)).join('|');
    for (const i of d.items.filter(i => i.k === 'event' && i.time !== '종일' && !i.report && (RESULT_WORDS.test(i.text) || i.long)))
      if (!(norm(i.text) && said.includes(norm(i.text)))) push({key:`ev:${i.ev.id || d.day + i.text}`, kind:'event', day:d.day, text:`${d.label} ${i.text} — 결과를 남길까요?`, act:`${word('사업 보고')} 쓰기`, ev:i.ev});
  }
  for (const d of tl?.days || []) {
    if (!okDay(d.day)) continue;
    const records = d.items.some(i => i.k !== 'event');
    if (d.photos >= PHOTO_SUGGEST_MIN && !records) push({key:`ph:${d.day}`, kind:'photos', day:d.day, text:`${d.label} 사진 ${d.photos}장 — 하루 기록을 쓸까요?`, act:'하루 기록 쓰기'});
  }
  for (const d of tl?.days || []) {
    if (!okDay(d.day) || WEEKEND(d.day)) continue;
    if (!d.items.length) push({key:`em:${d.day}`, kind:'empty', day:d.day, text:`${d.label} 기록이 없어요`, act:'하루 기록 쓰기'});
  }
  const n = Number(forget);
  if (Number.isInteger(n) && n > 0) push({key:'fg', kind:'forget', day:'', text:`잊지 말기 ${n}개 남음`, act:'잊지 말기 보기'});
  return out.slice(0, SUGGEST_MAX);
}

// ---- 타임라인 → 노트 본문(ed1) ----
// 만든 쪽 블록은 [구역 키, 노드] 목록. 구역 = 'd:YYYY-MM-DD'(날마다) · 'mine'(내가 덧붙인 것). 표시 글자는 설계 2.1(◷ ▣ ◆ · ✎).
// 날 머리는 굵은 한 줄 '12/8 화', 아무것도 없는 날은 그 한 줄에 '12/10 목 · 기록 없음'.
const MARK = {event:'◷', meeting:'▣', org:'◆', project:'·', work:'·', diary:'✎'};
const text = (t, gray = false) => ({type:'text', text:t, ...(gray ? {marks:[{type:'color', attrs:{color:'gray'}}]} : {})});
const para = parts => ({type:'paragraph', attrs:{style:'body2'}, content:parts.filter(p => p.text)});
// 날짜 머리는 제목이 아니라 굵은 한 줄(촘촘하게 — 사용자 화면 취향 '콤팩트'). 빈 날은 머리 한 줄에 '기록 없음'까지.
const strong = t => ({type:'text', text:t, marks:[{type:'strong'}]});
const dayHead = (t, empty = false) => para([strong(t), ...(empty ? [text(` · ${REVIEW_EMPTY_DAY}`, true)] : [])]);
export function itemNode(i) {
  const lead = `${MARK[i.k] || '·'} ${i.time ? i.time + ' ' : ''}`;
  return para([text(lead, true), text(i.text), ...(i.sub ? [text(` · ${i.sub}`, true)] : [])]);
}
export function timelineBlocks(tl) {
  const out = [];
  if (tl?.flows?.length) {
    out.push(['flow', dayHead(FLOW_HEAD)]);
    for (const f of tl.flows) out.push(['flow', para([text('⇢ ', true), text(f.name), text(` ${f.n}번 · `, true), text(f.text)])]);
  }
  const day = d => {
    const key = `d:${d.day}`;
    out.push([key, dayHead(d.label, !d.items.length)]);
    for (const i of d.items) {
      out.push([key, itemNode(i)]);
      if (i.report) out.push([key, para([text('▣ ↳ ', true), text(`${word('사업 보고')} 있음`)])]);
    }
  };
  for (const d of tl?.days || []) day(d);
  out.push(['mine', dayHead(REVIEW_MINE)]);
  out.push(['mine', {type:'paragraph', attrs:{style:'body2'}}]);
  return out;
}
// 노드 지문: 종류 + 제목 단계 + 글자만(색·굵기·문단 모양은 보지 않는다 — 편집기가 저장하며 칸을 채워도 같은 값).
export function nodeText(n) {
  if (!plain(n)) return '';
  if (n.type === 'text') return String(n.text ?? '');
  return Array.isArray(n.content) ? n.content.map(nodeText).join('') : '';
}
export const nodeSig = n => noteSig(`${n?.type || ''}:${n?.type === 'heading' ? n?.attrs?.level || '' : ''}:${nodeText(n)}`);

// 다시 만들기(설계 3.1): current = 지금 노트 본문의 맨 위 노드 목록(없으면 null = 새 노트), oldBlocks = 지난번 만든 [키, 지문] 목록,
// fresh = 새로 만든 [키, 노드] 목록. → {content, blocks}.
//   · 지문이 지난번 만든 것과 같은 노드(사람이 안 고친 것)만 새 내용으로 바뀐다.
//   · 사람이 고친 만든 노드·사람이 새로 넣은 노드는 그대로 두고, 바로 위 만든 노드의 구역을 따라간다(날짜 사이 글은 그 날 아래에 남음).
//   · 사람이 지운 만든 노드는 같은 내용으로 다시 넣지 않는다(지운 것을 되살리지 않음). 내용이 바뀌었으면 새 줄로 들어간다.
//   · 맨 앞(첫 만든 노드 위)에 사람이 쓴 글은 맨 앞에 남는다.
export function mergeReview(current, oldBlocks, fresh, oldGone = []) {
  const gen = (Array.isArray(fresh) ? fresh : []).filter(b => Array.isArray(b) && typeof b[0] === 'string' && plain(b[1]));
  if (!Array.isArray(current)) return {content:gen.map(b => b[1]), blocks:gen.map(([k, n]) => [k, nodeSig(n)]), gone:[]};
  const queue = new Map(); // 지문 → 그 지문의 구역 키들(만든 차례)
  for (const b of Array.isArray(oldBlocks) ? oldBlocks : []) if (Array.isArray(b) && typeof b[0] === 'string' && typeof b[1] === 'string') { if (!queue.has(b[1])) queue.set(b[1], []); queue.get(b[1]).push(b[0]); }
  const seen = new Map(); // 'key|sig' → 남은 개수
  const human = new Map([['^', []]]);
  let anchor = '^';
  for (const n of current) {
    if (!plain(n)) continue;
    const s = nodeSig(n), q = queue.get(s);
    if (q?.length) { anchor = q.shift(); const id = `${anchor}|${s}`; seen.set(id, (seen.get(id) || 0) + 1); continue; }
    if (!human.has(anchor)) human.set(anchor, []);
    human.get(anchor).push(n);
  }
  const gone = new Map(); // 지난번 만들었는데 지금 본문에 없는 것(사람이 지우거나 고침) → 개수
  const want = new Map();
  // 지난번에 이미 '사람이 지운 것'으로 남겨 둔 것(oldGone)도 계속 지운 것으로 본다 — 몇 번을 다시 만들어도 되살아나지 않게.
  for (const b of [...(Array.isArray(oldBlocks) ? oldBlocks : []), ...(Array.isArray(oldGone) ? oldGone : [])]) if (Array.isArray(b)) { const id = `${b[0]}|${b[1]}`; want.set(id, (want.get(id) || 0) + 1); }
  for (const [id, n] of want) { const left = n - (seen.get(id) || 0); if (left > 0) gone.set(id, left); }
  const content = [...human.get('^')], blocks = [], held = [], keys = [];
  for (const [k] of gen) if (!keys.includes(k)) keys.push(k);
  for (const k of keys) {
    for (const [key, node] of gen.filter(b => b[0] === k)) {
      const s = nodeSig(node), id = `${key}|${s}`;
      if (gone.get(id) > 0) { gone.set(id, gone.get(id) - 1); held.push([key, s]); continue; }
      content.push(node); blocks.push([key, s]);
    }
    content.push(...(human.get(k) || []));
  }
  for (const [k, list] of human) if (k !== '^' && !keys.includes(k)) content.push(...list);
  if (!content.length) content.push({type:'paragraph', attrs:{style:'body2'}});
  return {content, blocks, gone:held};
}

// ---- 노트 metadata.review ----
// {v:1, kind:'week'|'month', from, to, made_at, final, blocks:[[키, 지문]], gone:[[키, 지문]], counts, top:[[이름, 수]], photos:{날:수}, suggest:[…], dismissed:[키]}
// final = 주가 끝난 뒤 한 번 굳힌 노트(그 뒤로는 사람이 [다시 만들기]를 누를 때만 다시 만든다).
const SIG_RE = /^[0-9a-f]{14}$/;
const KEY_RE = /^(rep|d:\d{4}-\d{2}-\d{2}|w:\d{4}-\d{2}-\d{2}|flow|mine)$/;
const SUG_KEY = /^(ev:.{1,240}|ph:\d{4}-\d{2}-\d{2}|em:\d{4}-\d{2}-\d{2}|fg)$/;
const int = v => (Number.isInteger(v) && v >= 0 && v < 1e6 ? v : 0);
export function buildReviewMeta(input) {
  if (!plain(input) || !['week', 'month'].includes(input.kind) || !isDay(input.from) || !isDay(input.to)) return null;
  const period = reviewPeriod(input.kind, input.from);
  if (period.from !== input.from || period.to !== input.to) return null;
  const out = {v:1, kind:input.kind, from:input.from, to:input.to};
  if (typeof input.made_at === 'string' && Number.isFinite(Date.parse(input.made_at))) out.made_at = new Date(input.made_at).toISOString();
  out.final = input.final === true;
  const pairs = (list, max) => (Array.isArray(list) ? list : []).filter(b => Array.isArray(b) && KEY_RE.test(b[0]) && SIG_RE.test(b[1])).slice(0, max).map(b => [b[0], b[1]]);
  out.blocks = pairs(input.blocks, 2000);
  out.gone = pairs(input.gone, 500); // 사람이 지운 만든 줄(다시 만들어도 넣지 않음)
  const c = plain(input.counts) ? input.counts : {};
  out.counts = {events:int(c.events), records:int(c.records), diaryDays:int(c.diaryDays), photos:int(c.photos)};
  out.top = (Array.isArray(input.top) ? input.top : []).filter(t => Array.isArray(t) && typeof t[0] === 'string' && t[0].trim() && int(t[1])).slice(0, TOP_MAX).map(t => [oneLine(t[0], 40), int(t[1])]);
  const p = plain(input.photos) ? input.photos : {};
  out.photos = Object.fromEntries(Object.entries(p).filter(([d, n]) => isDay(d) && d >= out.from && d <= out.to && int(n) > 0).map(([d, n]) => [d, int(n)]));
  out.suggest = (Array.isArray(input.suggest) ? input.suggest : []).filter(s => plain(s) && SUG_KEY.test(String(s.key)) && typeof s.text === 'string').slice(0, SUGGEST_MAX).map(s => ({
    key:String(s.key), kind:['event', 'photos', 'empty', 'forget'].includes(s.kind) ? s.kind : 'empty', day:isDay(s.day) ? s.day : '', text:oneLine(s.text, 120), act:oneLine(s.act, 20),
    ...(s.kind === 'event' && plain(s.ev) && typeof s.ev.id === 'string' && s.ev.id ? {ev:{id:s.ev.id.slice(0, 1024), cal:String(s.ev.cal || 'primary').slice(0, 1024)}} : {})}));
  out.dismissed = [...new Set((Array.isArray(input.dismissed) ? input.dismissed : []).filter(k => typeof k === 'string' && SUG_KEY.test(k)))].slice(0, 50);
  return out;
}
export function reviewOf(note) {
  const raw = plain(note?.metadata) ? note.metadata.review : null;
  return plain(raw) ? buildReviewMeta(raw) : null;
}
export const isReviewNote = note => !!reviewOf(note);
// 노트 하나가 보고서 화면(review-report.js)으로 열릴 것인가: 달 노트. 한 주 노트는 아직 노트 화면.
export const isReportNote = note => reviewOf(note)?.kind === 'month';
// 화면이 보일 제안(그만 보기 뺌).
export const shownSuggests = meta => (meta?.suggest || []).filter(s => !(meta.dismissed || []).includes(s.key));

// 한 주를 다시 만든 결과 하나: 본문 노드·metadata.review·글자(raw_text는 부르는 쪽이 ed-text toPlain으로).
// old = 지금 노트(없으면 null). today = 오늘(한국 날짜).
export function rebuildReview({period, materials, old = null, today, final = null, now = new Date()}) {
  const tl = buildTimeline(materials, period.from);
  const prev = old ? reviewOf(old) : null;
  const currentContent = old ? docContent(old.doc) : null;
  const merged = mergeReview(currentContent ?? (old ? textContent(old.raw_text) : null), prev?.blocks || [], timelineBlocks(tl), prev?.gone || []);
  const dismissed = prev?.dismissed || [];
  const suggest = reviewSuggests(tl, {today, forget:materials?.forget, dismissed:[]}); // 그만 보기는 화면이 거른다(나중에 되살릴 수 있게 저장은 그대로)
  const meta = buildReviewMeta({kind:period.kind, from:period.from, to:period.to, made_at:now.toISOString(), final:final ?? periodOver(period, today),
    blocks:merged.blocks, gone:merged.gone, counts:tl.counts, top:tl.top, photos:Object.fromEntries(tl.days.filter(d => d.photos).map(d => [d.day, d.photos])), suggest, dismissed});
  return {doc:{v:'ed1', doc:{type:'doc', content:merged.content}}, meta, timeline:tl};
}
export const rebuildWeek = ({week, ...rest}) => rebuildReview({period:week, ...rest});
// 저장된 본문(ed1)의 맨 위 노드 목록. 본문 서식이 없는 옛 글이면 null.
export function docContent(value) {
  const root = plain(value) && value.v === 'ed1' ? value.doc : (plain(value) && value.type === 'doc' ? value : null);
  return plain(root) && Array.isArray(root.content) ? root.content : null;
}
// 서식 없이 글자만 있는 노트(다른 길로 고쳐진 노트): 줄마다 문단 — 만든 지문과 맞지 않으면 모두 사람 글로 지켜진다.
export function textContent(raw) {
  const s = String(raw ?? '');
  if (!s.trim()) return [];
  return s.split(/\r?\n/).map(line => (line ? para([text(line)]) : {type:'paragraph', attrs:{style:'body2'}}));
}
