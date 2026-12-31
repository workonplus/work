// Source of truth: app/note-calendar-text.mjs.
// Deployment-local copy; the regression compares everything below this banner byte for byte.
// CALBLK ③ 노트 달력 블록의 날 셈과 글자 한 줄(요청 4349, docs/design/note-calendar-block.md 4·9절). 다른 파일을 부르지 않는다 —
// 글자 변환(ed-text.mjs)이 쓰고, 그 파일은 화면 시험 도구도 그대로 읽는다. 날은 모두 서울 날짜 글자 'YYYY-MM-DD'.
export const VIEW_WORDS = {month: '한 달', week: '한 주', day: '하루'};
const DAYS = '일월화수목금토', DAY_MS = 86400000;
const time = day => Date.parse(`${day}T00:00:00Z`), keyOf = ms => new Date(ms).toISOString().slice(0, 10);
export const partsOf = day => { const d = new Date(time(day)); return {year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), weekday: d.getUTCDay()}; };
export const todayKey = (now = new Date()) => keyOf(+now + 9 * 3600000);
export const shiftDay = (day, n) => keyOf(time(day) + n * DAY_MS);
export const weekStart = day => shiftDay(day, -partsOf(day).weekday);
export const anchorDay = (attrs, today = todayKey()) => (attrs.anchor === 'today' ? today : attrs.anchor);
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
  return keyOf(Date.UTC(p.year, p.month + n, 1));
}
// 글자 사본(raw_text)·복사·내보내기의 한 줄. 일정 내용은 넣지 않는다(원본은 구글). 공개 글 거르기(ed-schema.mjs publicLetters)가 이 모양을 알아본다 — 모양을 바꾸면 함께 바꾼다.
export function calendarText(attrs, today = todayKey()) {
  return `[달력: ${VIEW_WORDS[attrs.view]} · ${titleOf(attrs.view, anchorDay(attrs, today))}${attrs.anchor === 'today' ? '(오늘 따라감)' : ''}]`;
}
