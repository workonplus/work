// CALBLK ③ 노트 달력 블록(요청 4349, docs/design/note-calendar-block.md 2·4·9절): 기간·제목·기준 셈만(DOM·네트워크 없음).
// 날은 모두 서울 날짜 글자 'YYYY-MM-DD'로 다룬다. 설정 값 거르기는 ed-schema.mjs calendarOf 한 곳이다.
import {seoulDateKey, seoulParts, seoulDate, addSeoulDays, seoulDayStart, seoulClock} from './meeting-time.js';
import {monthRange, segmentWeeks, eventSort} from './calendar-layout-model.mjs';

export const VIEW_WORDS = {month: '한 달', week: '한 주', day: '하루'};
// 접힌 모양에서 보일 줄 수(설계 5절). 펼치면 제한이 없다.
export const FOLD_LINES = {month: 2, week: 4, list: 3, day: 6};
const DAYS = '일월화수목금토';
const partsOf = day => seoulParts(seoulDayStart(day));
export const todayKey = (now = new Date()) => seoulDateKey(now);
export const shiftDay = (day, n) => seoulDateKey(addSeoulDays(day, n));
export const weekStart = day => shiftDay(day, -partsOf(day).weekday);
export const anchorDay = (attrs, today = todayKey()) => (attrs.anchor === 'today' ? today : attrs.anchor);

// 보일 기간 [first, end)와 주 수. 한 달은 일정 화면 월 보기와 같은 5~6주.
export function rangeOf(view, day) {
  if (view === 'month') { const p = partsOf(day), r = monthRange(p.year, p.month); return {first: seoulDateKey(r.start), end: seoulDateKey(r.end), weeks: r.weeks, month: p.month}; }
  if (view === 'week') { const first = weekStart(day); return {first, end: shiftDay(first, 7), weeks: 1, month: null}; }
  return {first: day, end: shiftDay(day, 1), weeks: 0, month: null};
}
export function titleOf(view, day) {
  const p = partsOf(day);
  if (view === 'month') return `${p.year}년 ${p.month + 1}월`;
  if (view === 'week') { const a = partsOf(weekStart(day)), b = partsOf(shiftDay(weekStart(day), 6)); return `${a.month + 1}월 ${a.day}일~${b.month !== a.month ? `${b.month + 1}월 ` : ''}${b.day}일`; }
  return `${p.month + 1}월 ${p.day}일 (${DAYS[p.weekday]})`;
}
// ‹ ›: 앞뒤 달(그 달 1일)·주·날.
export function moveDay(view, day, n) {
  if (view !== 'month') return shiftDay(day, view === 'week' ? 7 * n : n);
  const p = partsOf(day);
  return seoulDateKey(seoulDate(p.year, p.month + n));
}
export const samePlace = (view, a, b) => rangeOf(view, a).first === rangeOf(view, b).first && (view !== 'month' || partsOf(a).month === partsOf(b).month);
// [이 날로 기준 두기]가 저장할 날: 한 달 = 그 달 1일, 한 주 = 그 주 일요일, 하루 = 그날.
export function pinOf(view, day) { return view === 'month' ? moveDay('month', day, 0) : view === 'week' ? weekStart(day) : day; }

// 글자 사본(raw_text)·복사·내보내기의 한 줄. 일정 내용은 넣지 않는다(원본은 구글). 공개 글 거르기(ed-schema.mjs publicLetters)가 이 모양을 알아본다 — 모양을 바꾸면 함께 바꾼다.
export function calendarText(attrs, today = todayKey()) {
  return `[달력: ${VIEW_WORDS[attrs.view]} · ${titleOf(attrs.view, anchorDay(attrs, today))}${attrs.anchor === 'today' ? '(오늘 따라감)' : ''}]`;
}

// 고른 캘린더만. keys: 지금 연결의 캘린더 id → 짧은 키. 고른 키가 하나도 내 연결에 없으면 전부 보이고 missing으로 알린다.
export function pickCalendars(events, cals, keys) {
  if (cals === 'all') return {events, missing: false};
  const known = new Set(keys.values());
  if (!cals.some(k => known.has(k))) return {events, missing: true};
  return {events: events.filter(e => cals.includes(keys.get(e.calendarId))), missing: false};
}
export const weeksOf = (events, range) => segmentWeeks(events, {start: seoulDayStart(range.first), weeks: range.weeks});
export function eventsOn(events, day) {
  const s = seoulDayStart(day), e = new Date(addSeoulDays(day, 1).getTime() - 1);
  return events.filter(ev => ev.start <= e && ev.end >= s).sort(eventSort);
}
// 목록·하루 줄의 시각: 종일이면 빈 글, 전날부터 이어진 일정도 빈 글.
export const clockOn = (ev, day) => (ev.allDay || seoulDateKey(ev.start) !== day ? '' : seoulClock(ev.start));
// 일정을 받기 전에 미리 잡는 높이(CSS 길이 글자). 접힌 모양의 높이와 같다 — 펼친 모양·목록은 일정 수만큼 더 늘어난다. whole: 머리 줄·펼치기 줄까지(블록 부품을 부르기 전).
// --cmv-*·--ed-cal-* 값은 ed-doc.css .ed-cal 한 곳.
export const calendarRoom = (attrs, today = todayKey()) => bodyHeight(attrs.view, attrs.weekShape, rangeOf(attrs.view, anchorDay(attrs, today)), true);
export function bodyHeight(view, shape, range, whole = false) {
  const inner = view === 'month' || (view === 'week' && shape === 'row')
    ? `var(--cmv-head-height) + ${range.weeks} * (var(--cmv-date-header-height) + ${FOLD_LINES[view] + 1} * var(--cmv-lane-step))`
    : `${view === 'day' ? FOLD_LINES.day : 7} * var(--ed-cal-row)`;
  return `calc(${inner}${whole ? ' + var(--ed-cal-bars)' : ''})`;
}
