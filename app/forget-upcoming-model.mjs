// FW111-4a FORGETWORK ④-a(요청 4411, 설계 docs/design/forget-work-repurpose.md 4절): 잊지 말기 '다가오는 것' 묶음의 순수 계산(DOM·네트워크 없음).
// 사용자 결정(2026-12-14): 일정 준비 알림은 하루 전 아침 · 업무 달력만, 반복 회의·하루 종일 일정 빼기. AI를 부르지 않는다.
// 일정·할 일 원본은 Google(읽기만). 일정 제목·할 일 제목은 저장하지 않는다(표시 상태는 일정 id의 짧은 해시·날짜뿐, view-prefs.js upcoming_done).
import {seoulDateKey, addSeoulDays} from './meeting-time.js';
import {lineKey} from './family-remind-model.mjs';
import {calendarKey} from './report-calendar.mjs';
import {dueDay} from './task-due.mjs';

// 하루 전 '아침' = 한국 시간 오전 6시부터 그 일정 시작 전까지 보인다(그 전에는 아직 아님).
export const PREP_FROM_HOUR = 6;
// 곧 기한 할 일: 기한이 이 일수 이상 뒤로 잡혀 있던 것만(오늘·내일 기한으로 바로 만든 것은 홈 할 일 칸에 이미 있다).
export const DUE_SOON_MIN_LEAD = 3;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const keyDays = (key, n) => seoulDateKey(addSeoulDays(key, n));
const startMs = event => Date.parse(event?.start || '');
// 일정이 시작하는 한국 날짜('YYYY-MM-DD'). 시각이 있는 일정만(하루 종일은 start가 날짜만이라 따로 거른다).
const eventDay = event => Number.isFinite(startMs(event)) ? seoulDateKey(new Date(startMs(event))) : '';
const seoulHour = now => Number(new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Seoul', hour: '2-digit', hourCycle: 'h23'}).format(now));

// FW112(요청 4411 ④-a 뒤처리): [준비됨]·[알림 끄기] 표시는 서버 화면 기억 view_prefs.upcoming_done(내 프로필 행, owner RLS)에 둔다 — 새로 고쳐도·다른 기기에서도 그대로, 기기 저장 없음.
// 열쇠 = '<d|o>:<일정 id 해시 8자>:<일정 날짜>'(d = 준비됨, o = 알림 끄기). 일정 id 원문·제목은 남기지 않고 길이가 늘 21자다.
// 모양은 DB 검사(migration 20261214180000_profile_view_prefs_upcoming_done)와 같다: 1~UPCOMING_DONE_MAX개, 비면 칸을 지운다(null).
// 지난 날짜(오늘보다 앞) 열쇠는 새로 표시할 때 저절로 버리고, 넘치면 오래된 것부터 버린다(무한히 쌓이지 않음).
export const UPCOMING_DONE_MAX = 20;
export const DONE_KEY_RE = /^[do]:[0-9a-z]{8}:\d{4}-\d{2}-\d{2}$/;
export const idKey = id => lineKey(`e:${id}`).padEnd(8, '0').slice(0, 8);
export const doneKey = (kind, id, day) => `${kind}:${idKey(id)}:${day}`;
export const isMarked = (marks, id, day) => (marks || []).some(m => m === doneKey('d', id, day) || m === doneKey('o', id, day));
const markDay = key => key.slice(-10);
// 서버 값 → 믿을 수 있는 열쇠 목록(모양이 다른 것·today보다 앞 날짜는 뺀다, 겹침 없음).
export function readMarks(value, today = '') {
  const out = [];
  for (const k of Array.isArray(value) ? value : []) if (typeof k === 'string' && DONE_KEY_RE.test(k) && (!today || markDay(k) >= today) && !out.includes(k)) out.push(k);
  return out.slice(-UPCOMING_DONE_MAX);
}
// 열쇠 하나를 더한 저장 값(지난 날짜 정리·겹침 없음·상한). 비면 null(칸 지우기).
export function addMark(value, key, today = '') {
  if (!DONE_KEY_RE.test(key)) return readMarks(value, today).length ? readMarks(value, today) : null;
  const next = [...readMarks(value, today).filter(k => k !== key), key].slice(-UPCOMING_DONE_MAX);
  return next.length ? next : null;
}

// 일정 준비 줄 대상. events: google-calendar 읽기(calendarName 있음), calName: 업무 달력 이름('' = 모든 달력을 업무로 봄, journal-weekly.js 규칙과 같음).
export function prepEvents(events, {now = new Date(), calName = '', marks = []} = {}) {
  const today = seoulDateKey(now), tomorrow = keyDays(today, 1), key = calendarKey(calName);
  const afterMorning = seoulHour(now) >= PREP_FROM_HOUR;
  return (Array.isArray(events) ? events : []).filter(e => {
    if (!e?.id || e.status === 'cancelled' || e.allDay || e.recurring) return false;
    if (key && calendarKey(e.calendarName) !== key) return false;
    if (DAY.test(String(e.start || ''))) return false; // 날짜만 있는 일정 = 하루 종일
    const day = eventDay(e);
    if (!day || isMarked(marks, e.id, day)) return false;
    if (day === tomorrow) return afterMorning; // 하루 전 아침부터
    return day === today && startMs(e) > now.getTime(); // 당일은 시작 전까지 계속
  }).sort((a, b) => startMs(a) - startMs(b))
    .map(e => ({kind: 'event', id: e.id, day: eventDay(e), at: startMs(e), title: String(e.title || '(제목 없음)'), event: e}));
}

// 곧 기한 할 일: 기한이 내일이고(오늘 하루 전 알림), 기한 DUE_SOON_MIN_LEAD일 이상 전에 마지막으로 손댄 것(= 오늘·내일 기한으로 방금 만든 게 아님).
// Google 할 일에는 만든 날이 없어 마지막 고친 날(updated)로 본다 — 기한을 최근에 바꾼 할 일은 홈 할 일 칸이 맡는다.
export function dueSoonTasks(tasks, {now = new Date()} = {}) {
  const today = seoulDateKey(now), tomorrow = keyDays(today, 1);
  return (Array.isArray(tasks) ? tasks : []).filter(t => {
    if (!t?.id || t.status === 'completed') return false;
    if (dueDay(t) !== tomorrow) return false;
    const touched = Number.isFinite(Date.parse(t.updated || '')) ? seoulDateKey(new Date(Date.parse(t.updated))) : '';
    return !!touched && touched <= keyDays(tomorrow, -DUE_SOON_MIN_LEAD);
  }).map(t => ({kind: 'task', id: t.id, day: dueDay(t), at: Date.parse(`${dueDay(t)}T00:00:00+09:00`), title: String(t.title || '(제목 없음)'), task: t}));
}

// 한 묶음(시각 순). 홈 숫자·묶음 머리 숫자가 같은 이 목록 길이를 쓴다.
export function upcomingItems({events, tasks, now = new Date(), calName = '', marks = []} = {}) {
  return [...prepEvents(events, {now, calName, marks}), ...dueSoonTasks(tasks, {now})].sort((a, b) => a.at - b.at || (a.kind === 'event' ? -1 : 1));
}
export const upcomingCount = args => upcomingItems(args).length;

const clock = ms => new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hourCycle: 'h23'}).format(new Date(ms));
// 줄 글: 일정 = '내일 10:00 제목' / '오늘 10:00 제목', 할 일 = '할 일 · 제목'. 아래 작은 줄 = 일정은 장소, 할 일은 '기한 내일'.
export function upcomingLine(item, now = new Date()) {
  const today = seoulDateKey(now);
  if (item.kind === 'task') return {body: `할 일 · ${item.title}`, meta: '기한 내일'};
  return {body: `${item.day === today ? '오늘' : '내일'} ${clock(item.at)} ${item.title}`, meta: String(item.event?.location || '').trim()};
}
