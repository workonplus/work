// DAY-합치기 ②(요청 4273, 2026-12-12 사용자 지시 "앞으로는 홈 화면에서 오늘 한 일에 뭘 입력하면 하루 기록으로 가"): '오늘 한 일' 줄의
// 원본은 이제 그날 하루 기록(app_notes kind='diary', 하루 1행)이다. 줄 = 하루 기록 글의 빈 줄이 아닌 줄(day-lines-model.mjs). 홈은 줄 하나를
// 더하고·고치고·지우고, 하루 기록 화면은 같은 글을 편집기로 고친다. 옛 kind=work 행은 migration 20261213020000이 하루 기록으로 옮기고
// 지우지 않고 남긴다(이 파일은 더 읽지도 쓰지도 않는다). 아래 옛 설명의 'kind=work 행'은 이제 '하루 기록 행'으로 읽는다.
// JOURNAL-일지 2단계(업무일지): the only stored part is the day's "오늘 한 줄" list — an app_notes row with kind=work, one per
// day (journal_day, app_notes_journal_day_unique), no attachments. JOURNAL-오늘한줄목록: raw_text holds the day's lines in
// saving order, joined by one "\n" (1~50 lines, each 1~300 characters, no empty line — app_notes_work_line_check after
// 20261020051027_journal_work_lines; before it the database takes one line only). A day that had one line keeps it as line 1.
// It goes through the existing owner-RLS REST path like the diary rows (diary-data.js); every edit of a known row is guarded
// by its updated_at, so two devices never overwrite each other's lines silently.
// The day's materials are never stored: the screen gathers them from the existing owner-RLS reads and only shows them.
// JOURNAL-일지카드정리: the four groups under the lines are 일정 (Google Calendar), 끝낸 할 일 (Google Tasks), 조직 소식 (that
// day's updates by organization) and 회의·행사 결과 (that day's meetings). An "update" is saved in one of three places
// (update-places.js): a basket row (app_notes kind=basket), an organization record (app_suborganization_updates) or a project
// progress record (app_project_progress_updates). No browser storage, no new save path.
// JOURNAL-주간보고허브 1단계 (docs/design/weekly-report-hub.md 4절): four more groups after those — 프로젝트 소식 (project
// records and basket updates sent to a project, by project name; they left 조직 소식's '미분류' so the day card follows the
// weekly report's 사업 요약 ② / 산하 조직 현황 ④ split), 할 일 예정 (pending Google tasks by due date, in the server's
// default range: overdue and up to 6 days ahead), 자료실 새 자료 (documents added that day, with their category) and
// 공유 페이지 (share pages changed that day). Every read is limited to the week, a few columns and a row cap; no long body
// (meeting text, document text, share page blocks) is read.
import { attachmentName } from './attachment-name.mjs';
import { plainLines } from './note-preview.mjs';
import {seoulParts, seoulDateKey, addSeoulDays, seoulClock, formatSeoulTime, weekStartKey, VIEW_WEEK_START, REPORT_WEEK_START} from './meeting-time.js';
import {eventColor, milestoneChips, ranges} from './home-read-model.js';
import {resolveLiveMilestones, patchMilestoneCopies} from './event-milestone-sync.js';
import {readBasket, filedOrganizations, filedProjects} from './basket-data.js';
import {categoryOf} from './document-categories.js';
import {myOrganizationIds, OTHERS} from './my-organizations.js';
import {noteRequests} from './update-requests.js';
import {noteJournalAt} from './update-journal.js';
import {dueDay, shortDay, tomorrowKey, moveTaskToDay} from './task-due.mjs';
import {reportsMeeting, meetingKindKey, meetingKindName} from './journal-meeting-kinds.js';
import {reportKindOf, reportKindLabel, DEFAULT_KIND, isOnelineReport} from './report-kinds.mjs';
import {callAiAssist} from './basket-ai-summary.js';
import {word} from './brand/brand.mjs';
import {dayLines, applyDayLines} from './day-lines-model.mjs';
import {eventsPath, CALENDAR_STATUS_PATH, tasksPath, HOME_TASK_DAYS} from './home-first-reads.mjs';
import {readMark, withNew} from './task-new.mjs';
import {readPages} from './page-reads.mjs';
import {shareCalendarWeek} from './calendar-week-share.mjs';
import {readCalendarCopy, copiedEvents} from './calendar-copy.mjs';

export const WORK_LINE_MAX = 300;
export const WORK_LINES_PER_DAY = 50;
// 하루 기록 글 상한(app_notes_raw_text_check, diary-data.js DIARY_TEXT_MAX와 같음).
export const DAY_TEXT_MAX = 20000;
const FIELDS = 'id,journal_day,raw_text,doc,attachments,metadata,updated_at';
const encode = encodeURIComponent;
const dayKey = /^\d{4}-\d{2}-\d{2}$/;

function workspace(rt) {
  const id = rt.context.read()?.workspace?.id;
  if (!id) throw new Error('업무 공간을 확인할 수 없어요.');
  return id;
}
export const ownerScope = (rt = window.KPTURuntime) => { const c = rt.context.read(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
export const todayKey = () => seoulDateKey(new Date());
export function checkDay(day) {
  if (typeof day !== 'string' || !dayKey.test(day) || seoulDateKey(day) !== day) throw new Error('날짜를 확인해 주세요.');
  return day;
}
// 주간보고의 주: 월요일~일요일(한국 시각). 홈 [하루] 날짜 줄은 일요일~토요일(viewWeekStart). 계산은 meeting-time.js weekStartKey 한 곳.
export const weekStart = day => weekStartKey(checkDay(day), REPORT_WEEK_START);
export const viewWeekStart = day => weekStartKey(checkDay(day), VIEW_WEEK_START);
export const weekDays = start => Array.from({length:7}, (_, i) => seoulDateKey(addSeoulDays(checkDay(start), i)));
export const shiftWeek = (start, step) => seoulDateKey(addSeoulDays(checkDay(start), step * 7));
const dayStartIso = day => new Date(`${day}T00:00:00+09:00`).toISOString();

// The database checks the same rule per line (app_notes_work_line_check); this gives the plain message first.
export function validateWorkLine(text) {
  if (typeof text !== 'string') throw new Error('한 줄을 확인해 주세요.');
  if (/[\r\n]/.test(text)) throw Object.assign(new Error('한 줄로 써 주세요. 줄바꿈은 넣을 수 없어요.'), {code:'line_break'});
  const line = text.trim();
  if (!line) throw Object.assign(new Error('한 줄을 입력해 주세요.'), {code:'empty'});
  // PostgreSQL counts Unicode characters, not UTF-16 code units.
  if ([...line].length > WORK_LINE_MAX) throw Object.assign(new Error(`한 줄은 ${WORK_LINE_MAX}자까지 쓸 수 있어요.`), {code:'too_long'});
  return line;
}
// The day's lines in saving order: the day's diary text, one line per non-empty line (a photo-only day has none).
export const workLines = dayLines;
export function joinWorkLines(lines) {
  if (lines.length > WORK_LINES_PER_DAY) throw Object.assign(new Error(`하루에 ${WORK_LINES_PER_DAY}줄까지 쓸 수 있어요.`), {code:'too_many'});
  return lines.map(validateWorkLine).join('\n');
}
const one = rows => {
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('저장 결과를 확인할 수 없어요. 접근 권한을 확인해 주세요.');
  return rows[0];
};
const base = rt => `/rest/v1/app_notes?workspace_id=eq.${encode(workspace(rt))}&kind=eq.diary`;

export async function readWorkWeek(start, rt = window.KPTURuntime) {
  const days = weekDays(start);
  const rows = await rt.api(`${base(rt)}&journal_day=gte.${days[0]}&journal_day=lte.${days[6]}&select=${FIELDS}&order=journal_day.asc&limit=7`);
  return Array.isArray(rows) ? rows : [];
}
export async function readWorkDay(day, rt = window.KPTURuntime) {
  const rows = await rt.api(`${base(rt)}&journal_day=eq.${checkDay(day)}&select=${FIELDS}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}
// Line changes. Each takes the day's current lines and returns the new ones; a line is found again by its text when
// another device moved it, and a line that is gone is reported instead of guessed.
function locate(lines, index, before) {
  if (lines[index] === before) return index;
  const found = lines.indexOf(before);
  if (found < 0) throw Object.assign(new Error('이 줄이 그사이 바뀌거나 삭제됐어요. 다시 불러온 목록에서 확인해 주세요.'), {code:'line_missing'});
  return found;
}
export const addLine = text => lines => [...lines, validateWorkLine(text)];
export const editLine = (index, before, text) => lines => { const next = [...lines]; next[locate(lines, index, before)] = validateWorkLine(text); return next; };
export const removeLine = (index, before) => lines => { const next = [...lines]; next.splice(locate(lines, index, before), 1); return next; };
export const restoreLine = (index, text) => lines => { const next = [...lines]; next.splice(Math.min(index, next.length), 0, validateWorkLine(text)); return next; };

// One change of one day. Returns {row} — the saved row, or null when the day has nothing left (no line, no photo: its row is deleted).
// DAY-합치기: the change is applied to the day's diary text (day-lines-model.mjs applyDayLines keeps the text's other lines, blank lines and,
// for a text written in the new editor, its other paragraphs as they are). A new day that another device wrote meanwhile (409), or a known row
// that changed (no row back from the guarded write), is read again and the same change is applied once more on its current lines.
// A new day's row is AI material like any record (2026-12-12 사용자 결정, migration 20261213010000 — before it the database refuses it).
const tooLong = () => Object.assign(new Error(`하루 기록 글은 ${DAY_TEXT_MAX.toLocaleString('ko-KR')}자까지 쓸 수 있어요.`), {code:'too_long'});
export async function changeWorkDay({day, row = null, change}, rt = window.KPTURuntime) {
  checkDay(day);
  let current = row;
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = workLines(current), next = change(before);
    try {
      if (!current) {
        // 줄 하나 300자는 홈 입력칸 규칙(addLine·editLine·restoreLine이 본다). 여기서는 하루 기록 글 전체 상한만 — 말로 남기기 긴 줄도 같은 길.
        const raw_text = next.map(line => String(line ?? '').trim()).filter(Boolean).join('\n');
        if (!raw_text) return {row:null};
        if ([...raw_text].length > DAY_TEXT_MAX) throw tooLong();
        return {row:one(await rt.api('/rest/v1/app_notes', {method:'POST', prefer:'return=representation', body:{workspace_id:workspace(rt), kind:'diary', journal_day:day, raw_text, ai_export_allowed:true}}))};
      }
      const out = applyDayLines(current, before, next);
      if (!out.changed) return {row:current};
      if ([...out.raw_text].length > DAY_TEXT_MAX) throw tooLong();
      const path = `${base(rt)}&id=eq.${encode(current.id)}&updated_at=eq.${encode(current.updated_at)}`;
      const keep = Array.isArray(current.attachments) && current.attachments.length;
      const body = {raw_text:out.raw_text, updated_at:new Date().toISOString()};
      if (current.doc || out.doc) body.doc = out.doc;
      const rows = out.raw_text || keep
        ? await rt.api(path, {method:'PATCH', prefer:'return=representation', body})
        : await rt.api(path, {method:'DELETE', prefer:'return=representation'});
      if (Array.isArray(rows) && rows.length) return {row:out.raw_text || keep ? one(rows) : null};
    } catch (error) {
      if (current || error?.status !== 409) throw error;
    }
    current = await readWorkDay(day, rt);
  }
  throw Object.assign(new Error('다른 기기에서 이 날 기록이 계속 바뀌고 있어요. 다시 불러온 목록에서 확인해 주세요.'), {code:'day_changed', row:current});
}

// JOURNAL-오늘한줄초안: the week's AI drafts of '오늘 한 줄' (app_journal_drafts, owner RLS, one row a day, read only here — the server
// ai-assist kind=journal_draft writes them). A draft is not a work line: the weekly report never reads this table. Before the DB step the
// table is missing ({missing:true}) and the screen works as before.
export async function readWeekDrafts(start, rt = window.KPTURuntime) {
  const days = weekDays(start);
  try {
    const rows = await rt.api(`/rest/v1/app_journal_drafts?workspace_id=eq.${encode(workspace(rt))}&journal_day=gte.${days[0]}&journal_day=lte.${days[6]}&select=journal_day,draft_text&order=journal_day.asc&limit=7`);
    return {missing:false, map:new Map((Array.isArray(rows) ? rows : []).filter(r => dayKey.test(r?.journal_day || '') && typeof r.draft_text === 'string' && r.draft_text.trim()).map(r => [r.journal_day, r.draft_text.trim()]))};
  } catch (error) {
    if (error?.status === 404) return {missing:true, map:new Map()};
    throw error;
  }
}
// Ask the server for today's draft once (it refuses before 18:00 KST, when a line or a draft is already there, and never overwrites).
// Returns the draft text or '' (skipped or failed — the screen then simply shows no draft).
export async function requestDayDraft(day, lines, rt = window.KPTURuntime) {
  if (!lines.length) return '';
  const result = await callAiAssist({kind:'journal_draft', day:checkDay(day), lines}, {rt});
  return result?.ok && typeof result.data?.draft === 'string' ? result.data.draft.trim() : '';
}
// JOURNAL-오늘한줄초안 ②: the week's work calls (업무 통화함 app_feed_items source=call — the same owner-RLS read as the 통화 screen; the
// personal call box table is never read here). Only short fields; no raw text.
export async function readWeekCalls(start, rt = window.KPTURuntime) {
  const days = weekDays(start);
  const rows = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(workspace(rt))}&source=eq.call&hidden_at=is.null&day=gte.${days[0]}&day=lte.${days[6]}&select=id,day,occurred_at,title,summary,counterpart&order=occurred_at.asc,id.asc&limit=${WEEK_READ_CAP}`);
  if (!Array.isArray(rows)) throw new Error('calls');
  return Object.assign(rows.filter(r => r?.id && dayKey.test(r.day || '')), rows.length >= WEEK_READ_CAP ? {capped:true} : {});
}

// Materials of one week. Each reader fails on its own; the screen shows the rest and names the group that failed.
// Google Calendar events from the first day (Korea time) up to, not including, the end day — the same google-calendar read
// as the calendar screen (owner's selected calendars). One read per range.
async function readEventsBetween(first, end, rt) {
  // SPEED117: 주소는 home-first-reads.mjs 한 곳(앱 시작이 미리 보낸 읽기와 같은 주소여야 받아 쓴다).
  const data = await rt.api(eventsPath(checkDay(first), checkDay(end)));
  const events = Array.isArray(data?.events) ? data.events : null;
  if (!events || data?.connected === false || data?.needs_reconnect || data?.authorized === false || (data?.warning && !events.length)) throw new Error('calendar');
  // 일부 캘린더만 못 읽은 답(failedCalendars): 읽은 것은 보이고, 그날 일정이 하나도 없을 때 '없음'이라고 하지 않게 표시해 둔다(요청 4823).
  return data.failedCalendars?.length ? Object.assign(events, {partial:true}) : events;
}
export const readWeekEvents = (start, rt = window.KPTURuntime, {days = 7} = {}) => readEventsBetween(weekDays(start)[0], endOf(start, days), rt);
// WEEKLY-주요일정 (2026-10-21 사용자 결정): the weekly report's "5. 주요 일정" is the two weeks (Monday to Sunday, twice) from the
// Monday after the shown week — the report is written at the end of the week (Friday), gathered on Sunday and reported on
// Monday, so it is "the reported week and the week after". The shown week, not today, sets it, so a past week stays the same.
export const SCHEDULE_WEEKS = 2;
// The report day (상집 보고일, "■ 일시"): the Monday after the shown week (2026-10-21 사용자 결정, WEEKLY-보고일).
export const reportDay = start => shiftWeek(start, 1);
export const scheduleDays = start => Array.from({length:SCHEDULE_WEEKS * 7}, (_, i) => seoulDateKey(addSeoulDays(reportDay(start), i)));
// The events carry only a calendar id (an account value), never its name, so the report's calendar rule (journal-weekly.js
// REPORT_CALENDAR '공공운수노조', by name) needs the id -> name list of the same Edge (action=status calendars[].summary). Each event gets
// calendarName, and the list keeps every calendar name (calendarNames) so the screen can tell "no such calendar" from "no event".
// The list is read with the events; when it cannot be read the whole read fails, so another calendar never slips in.
const readCalendarStatus = async rt => {
  const data = await rt.api(CALENDAR_STATUS_PATH);
  if (!Array.isArray(data?.calendars) || data?.connected === false || data?.warning) throw new Error('calendar');
  return data;
};
export async function readCalendarNames(rt) {
  return new Map((await readCalendarStatus(rt)).calendars.map(c => [c?.id, String(c?.summary ?? '')]));
}
// JOURNAL-하루일정다시: the [하루] card's 그날 일정 line. The same events read as the calendar screen (owner's selected calendars; a
// cancelled one is left out like the calendar does), each with the color the calendar paints it in (eventColor, home-read-model.js:
// own color → my calendar color → the calendar's color). The color needs the calendar list; when only that read fails the lines still
// come, in the page's own accent (displayColor '').
export async function readWeekScheduleEvents(start, rt = window.KPTURuntime) {
  const reading = readWeekEvents(start, rt), statusReading = readCalendarStatus(rt).catch(() => null), days = weekDays(start);
  shareCalendarWeek({rt, from:Date.parse(dayStartIso(days[0])), to:Date.parse(dayStartIso(endOf(start, 7))), events:reading, status:statusReading}); // 잊지 말기 '다가오는 것'이 같은 답을 쓴다(요청 4823)
  const [events, status] = await Promise.all([reading, statusReading]);
  return Object.assign(shownEvents(events, status), events.partial ? {partial:true} : {});
}
const shownEvents = (events, status) => events.filter(event => event?.status !== 'cancelled').map(event => ({...event, displayColor:eventColor(event, status)}));
// 요청 4823: 일정 화면이 이 기기에 남긴 저장본(calendar-copy.mjs, 주인별·로그아웃 때 지움)에서 그 주 일정. 홈이 새로 읽는 동안·못 읽었을 때 먼저 보인다.
// 오늘(다른 주를 볼 때는 그 주 전체)을 담은 저장본이 없으면 null. 읽기만 한다.
const shiftDay = day => seoulDateKey(addSeoulDays(day, 1));
export function savedWeekScheduleEvents(start, rt = window.KPTURuntime) {
  const copy = readCalendarCopy(rt.context?.read?.()?.user?.id || '', rt), days = weekDays(start);
  const ms = day => Date.parse(dayStartIso(day)), from = ms(days[0]), to = ms(endOf(start, 7)), today = todayKey();
  const got = copiedEvents(copy, from, to, days.includes(today) ? [ms(today), ms(shiftDay(today))] : undefined);
  return got && {at:got.at, items:shownEvents(got.events, copy.status)};
}
export async function readScheduleEvents(start, rt = window.KPTURuntime) {
  const [events, names] = await Promise.all([readEventsBetween(shiftWeek(start, 1), shiftWeek(start, 1 + SCHEDULE_WEEKS), rt), readCalendarNames(rt)]);
  return Object.assign(events.map(event => ({...event, calendarName:names.get(event.calendarId) ?? ''})), {calendarNames:[...names.values()]});
}
// JOURNAL-끝낸할일범위: the google-tasks Edge returns the tasks completed in the last `completed_days` days (whole number
// 1..8, capped by the server). An older Edge ignores the field and answers the last 3 days without echoing it, so the days
// actually covered are the echoed number or, without an echo, DONE_TASK_DAYS (3).
export const DONE_TASK_DAYS = 3;
export const DONE_TASK_DAYS_MAX = HOME_TASK_DAYS;
// The same answer also holds the pending tasks in the server's default range (overdue, and due up to 6 days ahead in Korea
// time — google-tasks pendingDueWindow; undated ones are not sent): 할 일 예정 uses them, so one read feeds both groups.
// fresh: 할 일이 바뀐 뒤의 읽기 — 바뀌기 전에 떠난 같은 읽기에 붙지 않는다. 방금 넣은 할 일이 답에 아직 없으면 얹는다(task-new.mjs).
export async function readDoneTasksWindow(rt = window.KPTURuntime, ask = DONE_TASK_DAYS_MAX, {fresh = false} = {}) {
  const since = readMark(), data = await (fresh ? rt.api(tasksPath(ask), {singleFlight:false}) : rt.api(tasksPath(ask)));
  if (!Array.isArray(data?.tasks) || data?.needs_reconnect || data?.error) throw new Error('tasks');
  const echoed = Number(data.completed_days);
  const days = Number.isInteger(echoed) && echoed >= 1 && echoed <= DONE_TASK_DAYS_MAX ? echoed : DONE_TASK_DAYS;
  const all = withNew(data.tasks, {owner:rt.session?.read?.()?.user?.id || '', since});
  return {days, tasks:all.filter(isDone), pending:all.filter(task => task?.status !== 'completed' && !!dueDay(task))};
}
const isDone = task => task?.status === 'completed' && Number.isFinite(Date.parse(task.completed || ''));
// Google keeps a due date as midnight UTC of that date, so its day is the date part as written.
// dueDay / shortDay / tomorrowKey / moveTaskToDay live in task-due.mjs (TASK-바로처리통일: every task line shares them).
export {dueDay, shortDay, tomorrowKey, moveTaskToDay};
// The last day whose pending tasks the server sends (today + 6, Korea time).
export const PENDING_DAYS = 7;
export const pendingCoverTo = (today = todayKey()) => seoulDateKey(addSeoulDays(today, PENDING_DAYS - 1));
export const readDoneTasks = async (rt = window.KPTURuntime) => (await readDoneTasksWindow(rt)).tasks;
// The first day (Korea time) that the covered days reach completely; earlier days may be missing tasks.
export const doneCoverFrom = (days = DONE_TASK_DAYS, today = todayKey()) => seoulDateKey(addSeoulDays(today, -((days || DONE_TASK_DAYS) - 1)));
// Basket updates with what shows where they went: confirmed record links (organization/project names) and [자료로 넣기]
// documents (basket-data.js readBasket, the same read as the basket screen; all rows of kind=basket, any state, paged).
export async function readBasketUpdates(rt = window.KPTURuntime) {
  const {notes, links, docs} = await readBasket(rt);
  return {notes, links, docs};
}
const PAGE = 100;
async function pages(path, rt, size = PAGE) {
  return readPages(offset => rt.api(`${path}&limit=${size}&offset=${offset}`), {size});
}
// 돌아보기(달) 읽기: 주 읽기와 같은 읽기를 start부터 days일(기본 7일)로 넓힌다. 큰 쪽(size)으로 읽어 요청 수를 줄인다(주는 그대로 100).
const endOf = (start, days) => seoulDateKey(addSeoulDays(checkDay(start), days));
const inList = ids => `in.(${ids.map(encode).join(',')})`;
const chunks = list => Array.from({length:Math.ceil(list.length / PAGE)}, (_, i) => list.slice(i * PAGE, (i + 1) * PAGE));
// Organization records of the week (Korea time), only for this workspace's organizations, each with its organization's name.
// ORG-담당13기준: the list also carries `mine`, the ids of my organizations (my-organizations.js: my assignment rows crossed
// with active organizations; none or a failed assignment read → every active one). 조직 소식 keeps the others under "그 외".
export async function readOrgUpdates(start, rt = window.KPTURuntime, {days = 7, size = PAGE} = {}) {
  const from = dayStartIso(weekDays(start)[0]), to = dayStartIso(endOf(start, days)), user = rt.context.read()?.user?.id;
  const [orgs, assignees] = await Promise.all([
    pages(`/rest/v1/app_suborganizations?workspace_id=eq.${encode(workspace(rt))}&select=id,name,active&order=id.asc`, rt),
    user ? pages(`/rest/v1/app_suborganization_assignees?user_id=eq.${encode(user)}&select=organization_id&order=organization_id.asc`, rt).catch(() => []) : [],
  ]);
  const names = new Map(orgs.map(org => [org.id, org.name || '']));
  const rows = [];
  for (const ids of chunks([...names.keys()]))
    rows.push(...await pages(`/rest/v1/app_suborganization_updates?organization_id=${inList(ids)}&occurred_at=gte.${encode(from)}&occurred_at=lt.${encode(to)}&select=id,organization_id,occurred_at,raw_text,detail_text&order=occurred_at.asc,id.asc`, rt, size));
  // `orgs` (id·name of this workspace's organizations): [주간 정리] 4. 산하 조직 현황 finds an organization section's id by its name
  // (JOURNAL-조직현황AI요약: the summary is kept per organization id).
  return Object.assign(rows.filter(row => names.has(row.organization_id)).map(row => ({...row, organization:{name:names.get(row.organization_id)}})),
    {mine:myOrganizationIds(orgs, assignees), orgs:[...names].map(([id, name]) => ({id, name}))});
}
// Project progress records of the week by their day (effective_on), only for this workspace's projects, with the project's name.
export async function readProjectUpdates(start, rt = window.KPTURuntime, {days:span = 7, size = PAGE} = {}) {
  const first = checkDay(start), last = seoulDateKey(addSeoulDays(first, span - 1));
  const rows = await pages(`/rest/v1/app_project_progress_updates?effective_on=gte.${first}&effective_on=lte.${last}&select=id,project_id,summary,effective_on,created_at&order=effective_on.asc,created_at.asc,id.asc`, rt, size);
  const names = new Map();
  for (const ids of chunks([...new Set(rows.map(row => row.project_id).filter(Boolean))]))
    for (const project of await pages(`/rest/v1/app_spaces?workspace_id=eq.${encode(workspace(rt))}&id=${inList(ids)}&select=id,name&order=id.asc`, rt)) names.set(project.id, project.name || '');
  return rows.filter(row => names.has(row.project_id)).map(row => ({...row, project:{name:names.get(row.project_id)}}));
}
// Meetings of the week by their date (meeting_at, the date the meeting list shows) in this workspace.
// JOURNAL-하루개편: the day card shows one line of each meeting's result under its title, so the result text (transcript_text,
// else the older decisions — the meeting screen's own order, meeting-columns.js resultText) comes with the week's meetings.
// A week has a handful of meetings; the text stays in this screen's memory only and is never stored.
// UPD-요약부품통일 ①: the summaries written on its 프로젝트·담당조직 links (app_record_links, 출처 회의) come along as link_summaries,
// so the weekly line uses a written summary before the result's first line. If that embed cannot be read, the plain read is used.
const MEETING_FIELDS = 'id,title,series_name,round_no,meeting_at,transcript_text,decisions,activity_kind,project_id';
const AREA_FIELDS = 'business_area_id,next_plan';
const MEETING_LINKS = 'links:app_record_links!app_record_links_source_meeting_id_fkey(summary,status,project_id,organization_id)';
export async function readWeekMeetings(start, rt = window.KPTURuntime, {days = 7, size = PAGE} = {}) {
  const from = dayStartIso(weekDays(start)[0]), to = dayStartIso(endOf(start, days));
  const path = fields => `/rest/v1/app_meetings?workspace_id=eq.${encode(workspace(rt))}&meeting_at=gte.${encode(from)}&meeting_at=lt.${encode(to)}&select=${fields}&order=meeting_at.asc,id.asc`;
  // MTG-프로젝트합치기 2단계: 사업영역 꼬리표·다음 할 일(주간보고 ② 재료). 칸이 아직 없는 서버(400)는 그 둘 없이 지금처럼 읽는다.
  const read = async base => {
    try { return {rows:await pages(path(`${base},${MEETING_LINKS}`), rt, size), linked:true}; }
    catch (error) { if (Number(error?.status) !== 400) throw error; return {rows:await pages(path(base), rt, size), linked:false}; }
  };
  let got;
  try { got = await read(`${MEETING_FIELDS},${AREA_FIELDS}`); }
  catch (error) { if (Number(error?.status) !== 400) throw error; got = await read(MEETING_FIELDS); }
  if (!got.linked) return got.rows;
  const rows = got.rows;
  // MTG-기록겹침거르기 4단계: link_targets = 이 사업 보고에 이어진 프로젝트·조직(주간 정리가 겹침 후보를 줄 세울 때만 쓴다, 화면에 보이지 않음).
  const targets = (meeting, links) => [...new Set([meeting.project_id && `project:${meeting.project_id}`,
    ...links.filter(l => l?.status === 'confirmed').flatMap(l => [l.project_id && `project:${l.project_id}`, l.organization_id && `organization:${l.organization_id}`])].filter(Boolean))]
    .map(key => ({kind:key.slice(0, key.indexOf(':')), id:key.slice(key.indexOf(':') + 1)}));
  return rows.map(({links, ...meeting}) => { const list = Array.isArray(links) ? links : [];
    return {...meeting, link_targets:targets(meeting, list), link_summaries:list
      .filter(l => l?.status === 'confirmed' && typeof l.summary === 'string' && l.summary.trim()).map(l => l.summary)}; });
}

// 자료실 새 자료: documents of this workspace added (created_at) in the week — the day they were put in the library — and, since
// WEEKLY-자료날짜, documents whose own date (document_date) is in the week even when put in the library later. 'Reference › 자료실 새 자료'
// still lists by the day put in the library (created_at); the weekly candidates (조직 칸·사업영역 줄) go by docDay (the document's own date,
// the day put in the library only when the date is empty), so last year's statement put in this week is not this week's news.
// Title, file name, category, the document's date and links only; capped.
export const WEEK_READ_CAP = 300;
const DOC_DATE = /^\d{4}-\d{2}-\d{2}$/;
// 자료 날짜(YYYY-MM-DD) 또는 ''(비었거나 모양이 다름).
export const docDate = doc => { const d = String(doc?.document_date ?? '').slice(0, 10); return DOC_DATE.test(d) && seoulDateKey(d) === d ? d : ''; };
// WEEKLY-자료날짜: 자료가 '그 날의 소식'인 날 = 자료 날짜, 비어 있을 때만 올린 날(한국 날짜).
export const docDay = doc => docDate(doc) || (doc?.created_at && Number.isFinite(Date.parse(doc.created_at)) ? seoulDateKey(doc.created_at) : '');
const capped = rows => { if (!Array.isArray(rows)) throw new Error('read'); return Object.assign(rows, {capped:rows.length >= WEEK_READ_CAP}); };
// WEEKLY-자료요약 화면 ① (docs/design/weekly-file-summary.md 3.1·4.3·5.1절): 담당조직·프로젝트 연결과 Drive 파일 id도 읽고, 그 주 자료의
// 한두 줄 요약(자료별 AI 요약 표 app_document_ai_index의 'b1:' 행만)을 자료 id 목록으로 한 번 더 읽어 doc.brief = {summary, hash}로 붙인다.
// 같은 글자 지문이 이 주보다 앞에 올린 다른 자료에 있으면 doc.repeat = true(다시 올림 — 화면이 접는다). 요약 읽기가 실패하면
// 요약 없이 자료만 돌려준다(제목만 보임, 깨지지 않는 조건). 글자(extracted_text)·옛 요약 행('b1:' 아님)은 읽지 않는다.
export const BRIEF_HASH_RE = /^b1:[0-9a-f]{32}$/;
export async function readWeekDocuments(start, rt = window.KPTURuntime) {
  const days = weekDays(start), from = dayStartIso(days[0]), to = dayStartIso(shiftWeek(start, 1)), ws = encode(workspace(rt));
  const span = `(and(created_at.gte.${from},created_at.lt.${to}),and(document_date.gte.${days[0]},document_date.lte.${days[6]}))`;
  const docs = capped(await rt.api(`/rest/v1/app_documents?workspace_id=eq.${ws}&or=${encode(span)}&select=id,title,file_name,mime_type,category,meeting_id,created_at,document_date,organization_id,project_id,file_id&order=created_at.asc,id.asc&limit=${WEEK_READ_CAP}`));
  try { await attachBriefs(docs, {ws, from, rt}); } catch { for (const doc of docs) { delete doc.brief; delete doc.repeat; } }
  return docs;
}
async function attachBriefs(docs, {ws, from, rt}) {
  const ids = docs.map(doc => doc?.id).filter(id => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return;
  const byDoc = new Map();
  for (const part of chunks(ids)) {
    const rows = await rt.api(`/rest/v1/app_document_ai_index?workspace_id=eq.${ws}&document_id=${inList(part)}&content_hash=like.${encode('b1:*')}&select=document_id,content_hash,summary&limit=${part.length + 1}`);
    if (!Array.isArray(rows)) throw new Error('read');
    for (const row of rows) if (BRIEF_HASH_RE.test(String(row?.content_hash || '')) && typeof row.summary === 'string') byDoc.set(String(row.document_id).toLowerCase(), {summary:row.summary, hash:row.content_hash});
  }
  for (const doc of docs) { const brief = byDoc.get(String(doc?.id || '').toLowerCase()); if (brief) doc.brief = brief; }
  // 다시 올림: 이 주 지문과 같은 지문의 다른 자료 중 이 주보다 앞에 올린 것이 있는지(자료 id만 읽음).
  const hashes = [...new Set([...byDoc.values()].map(b => b.hash))];
  if (!hashes.length) return;
  const mine = new Set(ids.map(id => id.toLowerCase())), others = new Map();
  for (const part of chunks(hashes)) {
    const rows = await rt.api(`/rest/v1/app_document_ai_index?workspace_id=eq.${ws}&content_hash=${inList(part)}&select=document_id,content_hash&limit=${WEEK_READ_CAP}`);
    if (!Array.isArray(rows)) throw new Error('read');
    for (const row of rows) { const id = String(row?.document_id || '').toLowerCase(); if (id && !mine.has(id)) others.set(id, row.content_hash); }
  }
  if (!others.size) return;
  const earlier = new Set();
  for (const part of chunks([...others.keys()])) {
    const rows = await rt.api(`/rest/v1/app_documents?workspace_id=eq.${ws}&id=${inList(part)}&created_at=lt.${encode(from)}&select=id&limit=${part.length + 1}`);
    if (!Array.isArray(rows)) throw new Error('read');
    for (const row of rows) earlier.add(others.get(String(row?.id || '').toLowerCase()));
  }
  for (const doc of docs) if (doc.brief && earlier.has(doc.brief.hash)) doc.repeat = true;
}
// 공유 페이지: share pages of this workspace changed (updated_at) in the week. Title and state only, never the blocks.
// SHARE-페이지삭제: a deleted (archived) page is left out.
export async function readWeekSharePages(start, rt = window.KPTURuntime) {
  const from = dayStartIso(weekDays(start)[0]), to = dayStartIso(shiftWeek(start, 1));
  return capped(await rt.api(`/rest/v1/app_share_pages?workspace_id=eq.${encode(workspace(rt))}&updated_at=gte.${encode(from)}&updated_at=lt.${encode(to)}&status=neq.archived&select=id,title,status,updated_at&order=updated_at.asc,id.asc&limit=${WEEK_READ_CAP}`));
}

// One day's share of each material, already in display order.
const allDayKey = value => String(value || '').slice(0, 10);
export function eventsOn(events, day) {
  const from = new Date(dayStartIso(day)).getTime(), to = new Date(dayStartIso(seoulDateKey(addSeoulDays(day, 1)))).getTime();
  return (events || []).filter(event => {
    if (!event?.start) return false;
    if (event.allDay) { const s = allDayKey(event.start), e = allDayKey(event.end) || s; return s <= day && (e > day || (e === s && s === day)); }
    const s = Date.parse(event.start), e = Date.parse(event.end || event.start);
    return Number.isFinite(s) && (s >= from && s < to || s < from && e > from);
  }).sort((a, b) => (a.allDay === b.allDay ? String(a.start).localeCompare(String(b.start)) : a.allDay ? -1 : 1));
}
export const eventTime = event => event.allDay ? '종일' : seoulClock(event.start);
export const tasksOn = (tasks, day) => (tasks || []).filter(task => isDone(task) && seoulDateKey(task.completed) === day).sort((a, b) => String(a.completed).localeCompare(String(b.completed)));
const onDay = (value, day) => !!value && Number.isFinite(Date.parse(value)) && seoulDateKey(value) === day;
const byTime = (a, b) => Date.parse(a) - Date.parse(b);
export const memosOn = (memos, day) => (memos || []).filter(memo => onDay(memo?.occurred_at, day)).sort((a, b) => byTime(a.occurred_at, b.occurred_at));
// One update is one item: its first non-empty line (cut at 80 characters), never one item per line.
const SHORT = 80;
export function firstLine(text) {
  // BUG-미리보기기호: the line is shown as plain letters (shared note-preview rules: no #·|·** marks, entities decoded).
  const first = plainLines(String(text ?? '').replace(/\u2028|\u2029/g, '\n'))[0];
  if (!first) return '';
  return [...first].length > SHORT ? [...first].slice(0, SHORT).join('') + '…' : first;
}
// WEEKLY-재료전체 ① (S67-07, 명진 11/19 "조직별 기록의 내용… 다 읽어서 주간보고에 제안"): 화면 줄은 첫 줄(firstLine) 그대로 두고,
// 주간보고 AI 초안 재료에만 기록 전체 글(body)을 함께 보낸다. body = 여러 글의 모든 줄(같은 줄은 한 번, 기호 뺀 평문)을 '\n'으로 이은 것.
// 첫 줄이 화면 줄과 같으면 그 줄은 빼고(머리 줄과 같은 말 두 번 없음), 남는 줄이 없으면 ''. 길이는 BODY_KEEP 자까지(보낼 때 다시 줄임 — weekly-draft-request.mjs).
export const BODY_KEEP = 4000;
export function fullText(shown, ...texts) {
  const seen = new Set(), lines = [];
  for (const text of texts) for (const line of plainLines(String(text ?? '').replace(/\u2028|\u2029/g, '\n'))) if (!seen.has(line)) { seen.add(line); lines.push(line); }
  if (lines[0] === shown) lines.shift(); // 첫 줄이 화면 줄과 같으면 머리 줄이 이미 말함
  if (!lines.length) return '';
  const body = lines.join('\n');
  return [...body].length > BODY_KEEP ? [...body].slice(0, BODY_KEEP).join('') + '…' : body;
}
export function memoLine(memo) {
  const first = firstLine(memo?.raw_text);
  if (first) return first;
  const files = Array.isArray(memo?.attachments) ? memo.attachments : [];
  if (!files.length) return '(빈 글)';
  const name = attachmentName(files[0], '');
  return name ? (files.length > 1 ? `첨부: ${name} 외 ${files.length - 1}개` : `첨부: ${name}`) : `첨부 ${files.length}개`;
}
export const UNSORTED = '미분류';
export {OTHERS};
// '그 외' (records of organizations that are not mine) comes after the named sections, '미분류' last.
const tail = name => name === UNSORTED ? 2 : name === OTHERS ? 1 : 0;
// JOURNAL-요청표시: a section whose items include a marked update also has `tags`, one list of request keys per item
// (update-requests.js), so the card can put the same small tags before those items. Without a mark there is no `tags`.
// ORG-묶음순서: 조직 소식 sections follow the app's one organization order (organization-order.js, window.KPTUOrganizationOrder:
// 철도 → 지하철 → 민자철도 → 민간도시철도 → 그 외 조직, the order of the picker and the lists). Names it does not know, and the
// whole list when that module is not loaded, stay 가나다순. Project sections follow the project order (projectNewsOn).
const orgCompare = (a, b) => {
  const order = globalThis.window?.KPTUOrganizationOrder;
  return typeof order?.compare === 'function' ? order.compare({name:a}, {name:b}) : a.localeCompare(b, 'ko');
};
const byName = (a, b) => a.localeCompare(b, 'ko');
// The order of 조직 소식 sections (named organizations in the app's order, then '그 외', then '미분류'); [주간 정리] uses it too.
export const compareOrgSections = (a, b) => tail(a.name) - tail(b.name) || orgCompare(a.name, b.name);
// JOURNAL-하루개편: with {open:true} each section also has `opens`, one place per item where its original is shown (see OPEN below).
// WEEKLY-재료전체 ①: with {body:true} each section also has `bodies`, one full text per item ('' when the item line says it all).
const sectionsOf = (entries, compare = byName, {open = false, body = false} = {}) => {
  const sections = new Map();
  for (const entry of entries.sort((a, b) => byTime(a.at, b.at) || 0)) {
    if (!sections.has(entry.name)) sections.set(entry.name, {items:[], tags:[], opens:[], bodies:[]});
    sections.get(entry.name).items.push(entry.text);
    sections.get(entry.name).tags.push(entry.requests || []);
    sections.get(entry.name).opens.push(entry.open || null);
    sections.get(entry.name).bodies.push(entry.body || '');
  }
  return [...sections].map(([name, {items, tags, opens, bodies}]) => ({name, items, ...(tags.some(list => list.length) ? {tags} : {}), ...(open ? {opens} : {}), ...(body ? {bodies} : {})}))
    .sort((a, b) => tail(a.name) - tail(b.name) || compare(a.name, b.name));
};
// JOURNAL-하루개편 ⑥: where a day-card line opens. Every line of an update points at the place it was filed and the record there:
//   {type:'org', org, record:'up:<id>' | 'link:<id>' | null, note}  — an organization record, or a basket update linked to it
//   {type:'project', project, record:'progress:<id>' | 'link:<id>' | null, note}
//   {type:'note', note} a basket update itself · {type:'notedoc', note} a note · {type:'meeting', id} · {type:'task', id}
// `note` (a basket update's id) is what ⋯ [원래 업데이트 보기] opens. A record reached only through filed documents has no record.
const orgOpen = (org, record, note = null) => ({type:'org', org, record, note});
const projectOpen = (project, record, note = null) => ({type:'project', project, record, note});
// Where each basket update of the day went: {orgs:[{name, text}], projects:[name], refs:[{id, name}], line, at}.
// REF-참고묶음 (docs/design/ref-bundle.md 4절): a confirmed link to a reference bundle (bundle_id) goes to `refs` only, never to
// orgs or projects. Rule: a reference link counts in "where it went", never in a report group (조직 소식·사업 소식·미분류·기타 메모).
function basketPlaces(basket, day) {
  const links = basket?.links || [], docs = basket?.docs || [];
  return memosOn(basket?.notes, day).map(memo => {
    const confirmed = links.filter(link => link.note_id === memo.id && link.status === 'confirmed');
    const orgs = new Map(), projects = [], refs = [];
    for (const link of confirmed) {
      if (link.organization_id && !orgs.has(link.organization_id)) orgs.set(link.organization_id, {id:link.organization_id, name:link.organization?.name || word('조직'), summary:firstLine(link.summary), link:link.id || null});
      else if (link.project_id && !link.organization_id && link.project?.name) projects.push({id:link.project_id, name:link.project.name, summary:firstLine(link.summary), link:link.id || null});
      else if (link.bundle_id && !link.organization_id && !link.project_id && !refs.some(ref => ref.id === link.bundle_id))
        refs.push({id:link.bundle_id, name:String(link.bundle?.name || '').trim() || '참고 묶음', summary:firstLine(link.summary), link:link.id || null});
    }
    for (const org of filedOrganizations(memo, docs)) if (!orgs.has(org.organization_id)) orgs.set(org.organization_id, {id:org.organization_id, name:org.name, summary:'', link:null});
    for (const project of filedProjects(memo, docs)) if (!projects.some(p => p.name === project.name)) projects.push({id:project.project_id, name:project.name, summary:'', link:null});
    return {memo, orgs:[...orgs.values()], projects, refs, line:memoLine(memo), raw:memo.raw_text, requests:noteRequests(memo), journal:!!noteJournalAt(memo)};
  });
}
// 조직 소식 of one day: [{name, items:[text]}] — one section per organization (by name), '미분류' last.
// A basket update goes under each organization it was sent to (a confirmed link, or its files filed as that organization's
// documents); the link's summary is shown when there is one. One sent to no organization and no project is '미분류'
// unless it is kept as a work-journal memo (기타 메모, journalMemosOn).
// An organization record goes under its organization. Project records and updates sent only to a project are 프로젝트 소식.
// ORG-담당13기준: when the organization read gave my organizations (orgUpdates.mine), only those get their own section; an
// update of any other organization goes under one '그 외' section as "조직 이름 · 내용", so it is still there. Without that
// read (it failed) every organization keeps its own section as before.
// JOURNAL-하루개편: the day card passes {open:true, unsorted:false} — its sections carry `opens`, and an update sent nowhere is
// not a section here (JOURNAL-그밖의기록삭제: the day card no longer lists it; it stays in the basket). [주간 정리] keeps '미분류'.
// WEEKLY-재료전체 ①: with {body:true} sections also carry `bodies` (fullText — the record's whole text for the AI draft only).
export function orgNewsOn({basket, orgUpdates} = {}, day, {open = false, unsorted = true, body = false} = {}) {
  const entries = [], mine = orgUpdates?.mine instanceof Set ? orgUpdates.mine : null;
  const add = (id, name, at, text, requests, place = null, full = '') => {
    const label = String(name || '').trim();
    if (id && mine && !mine.has(id)) entries.push({name:OTHERS, at, text:`${label || word('조직')} · ${text}`, requests, open:place, body:full});
    else entries.push({name: label || UNSORTED, at, text, requests, open:place, body:full});
  };
  for (const {memo, orgs, projects, refs, line, raw, requests, journal} of basketPlaces(basket, day)) {
    if (orgs.length) for (const org of orgs) { const text = org.summary || line; add(org.id, org.name, memo.occurred_at, text, requests, orgOpen(org.id, org.link ? `link:${org.link}` : null, memo.id), body ? fullText(text, raw) : ''); }
    // REF-참고묶음: an update put only in a reference bundle is not '미분류' (so not in [주간 정리]·[복사]·한글 파일 후보).
    else if (unsorted && !projects.length && !refs.length && !journal) add(null, UNSORTED, memo.occurred_at, line, requests, {type:'note', note:memo.id}, body ? fullText(line, raw) : '');
  }
  for (const row of orgUpdates || []) if (onDay(row?.occurred_at, day)) {
    const text = firstLine(row.raw_text) || firstLine(row.detail_text) || '(빈 글)';
    add(row.organization_id, row.organization?.name, row.occurred_at, text, undefined, orgOpen(row.organization_id, `up:${row.id}`), body ? fullText(text, row.raw_text, row.detail_text) : '');
  }
  return sectionsOf(entries, orgCompare, {open, body});
}
// 프로젝트 소식 of one day: [{name, items:[text]}] — one section per project (by name). A project progress record goes under
// its project on its day (effective_on); a basket update sent to a project and to no organization goes under each such
// project (an update sent to an organization stays in 조직 소식 only, so nothing shows twice).
// The same records one by one with their project id: [{id, name, at, text, requests}] ([주간 정리] places them in the project tree).
// WEEKLY-재료전체 ①: an entry whose text is not the whole record also has `body` (fullText, for the AI draft only).
export function projectRecordsOn({basket, projectUpdates} = {}, day) {
  const entries = [];
  const add = (id, name, at, text, requests, open, full = '') => entries.push({id: id || null, name: String(name || '').trim() || UNSORTED, at, text, requests, open, ...(full ? {body:full} : {})});
  for (const {memo, orgs, projects, line, raw, requests} of basketPlaces(basket, day))
    if (!orgs.length) for (const project of projects) { const text = project.summary || line; add(project.id, project.name, memo.occurred_at, text, requests, projectOpen(project.id, project.link ? `link:${project.link}` : null, memo.id), fullText(text, raw)); }
  for (const row of projectUpdates || []) if (row?.effective_on === day) {
    const text = firstLine(row.summary) || '(빈 글)';
    add(row.project_id, row.project?.name, row.created_at || `${day}T23:59:59+09:00`, text, undefined, projectOpen(row.project_id, `progress:${row.id}`), fullText(text, row.summary));
  }
  return entries;
}
// PRJ-순서바꾸기: with the project tree (project-catalog tree, [{project, depth}]) the sections follow the app's one project order
// (the project screen's order, the same as [주간 정리]); a project the tree does not have, and every section without the tree
// (its read failed or is still out), stays 가나다순 after them. '미분류' stays last.
export const projectNewsOn = (read = {}, day, tree = null, {open = false} = {}) => {
  const entries = projectRecordsOn(read, day);
  if (!Array.isArray(tree)) return sectionsOf(entries, byName, {open});
  const at = new Map(tree.map(({project}, i) => [project?.id, i])), place = new Map();
  for (const entry of entries) place.set(entry.name, Math.min(place.get(entry.name) ?? Infinity, at.get(entry.id) ?? Infinity));
  const rank = name => place.get(name) ?? Infinity;
  return sectionsOf(entries, (a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1) || byName(a, b), {open});
};
// BASKET-일지로남기기: 기타 메모 of one day — the day's updates kept as work-journal memos ([업무일지에 남기기], metadata.journal_at)
// that went to no organization and no project, oldest first, one item each (its first line, as the other update groups).
// They leave 조직 소식's '미분류'; an update linked to an organization or a project later shows there instead, never twice.
// REF-참고묶음: one put in a reference bundle is not a 기타 메모 either (it stays in its bundle).
// JOURNAL-그밖의기록삭제: the day card no longer draws 기타 메모; the items feed 오늘 한 줄 AI 초안 (card.memos) and [주간 정리] 참고.
export const journalMemoItemsOn = (basket, day) => basketPlaces(basket, day)
  .filter(({orgs, projects, refs, journal}) => journal && !orgs.length && !projects.length && !refs.length).map(({memo, line}) => ({text:line, open:{type:'note', note:memo.id}}));
export const journalMemosOn = (basket, day) => journalMemoItemsOn(basket, day).map(item => item.text);
// 회의·행사 결과 of one day: every meeting row of this workspace whose meeting_at falls on that day (Korea time). Press
// conferences and forums are meeting rows too (their series name says so), so no kind is filtered out.
export const meetingsOn = (meetings, day) => (meetings || []).filter(meeting => onDay(meeting?.meeting_at, day)).sort((a, b) => byTime(a.meeting_at, b.meeting_at));
// MTG-사업보고 8단계 (설계 결정 3-가): 회의가 아닌 칸(정책·교섭·언론·국회·투쟁·교육·기타)은 줄 맨 앞에 [칸 이름]을 붙인다. 칸 없는 옛 행·회의 칸은 그대로.
export const activityTag = meeting => { const kind = reportKindOf(meeting); return kind === DEFAULT_KIND ? '' : `[${reportKindLabel(kind)}] `; };
// 회의 이름(칸 꼬리표·차수 포함, 시각 없음). 일기 '그날 맥락'(diary-context.js)도 같은 이름을 쓴다.
export function meetingName(meeting) {
  const name = String(meeting?.series_name || meeting?.title || '').trim() || '회의';
  const round = Number(meeting?.round_no);
  return `${activityTag(meeting)}${name}${meeting?.round_no != null && meeting.round_no !== '' && Number.isFinite(round) ? ` ${round}차` : ''}`;
}
export function meetingLine(meeting) {
  const clock = seoulClock(meeting.meeting_at), tag = activityTag(meeting);
  return `${tag}${clock && clock !== '00:00' ? clock + ' ' : ''}${meetingName(meeting).slice(tag.length)}`;
}
export const pendingOn = (tasks, day) => (tasks || []).filter(task => task?.status !== 'completed' && dueDay(task) === day)
  .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ko'));
// WEEKLY-자료날짜: 올린 날 목록('자료실 새 자료')에서 자료 날짜가 올린 날과 다르면 끝에 자료 날짜를 붙인다(예: 작년 성명을 이번 주에 올림).
const dotDay = day => day.replace(/-/g, '.');
export const documentLine = doc => {
  const date = docDate(doc), put = doc?.created_at && Number.isFinite(Date.parse(doc.created_at)) ? seoulDateKey(doc.created_at) : '';
  return `[${categoryOf(doc?.category)}] ${String(doc?.title || doc?.file_name || '').trim() || '(제목 없음)'}${doc?.meeting_id ? ' · 회의자료' : ''}${date && date !== put ? ` · 자료 날짜 ${dotDay(date)}` : ''}`;
};
export const sharePageLine = page => `${String(page?.title || '').trim() || '제목 없음'} · ${page?.status === 'published' ? '게시' : '초안'}`;

// JOURNAL-하루개편 (2026-10-22 요청함 14:26·12:55): the [하루] card from top to bottom —
//   ① 오늘 한 줄 (journal.js) → ② 할 일 / 한 일 → ③ 그날 나온 챙길 것 (todo-radar.js, its own renderer) → ④ 주간보고 재료 in the
//   report's order: 회의·활동 결과 → 사업 소식 → 조직 소식. '할 일 예정' and 조직 소식's '미분류' are gone from the day card ([주간 정리] keeps its own).
//   JOURNAL-그밖의기록삭제(11/08): ⑤ 그 밖의 기록(자료실 새 자료·공유 페이지·기타 메모·참고·어디에도 안 보낸 업데이트)은 화면에서 없앴다 —
//   모두 원래 자리(자료실·공유 페이지·정리함·참고 묶음·잊지 말기)가 있다. 기타 메모 묶음(memos)만 오늘 한 줄 AI 초안 재료로 남는다(화면엔 안 그림).
// Every item can carry `open` (where its original is shown, see OPEN above); the screen only draws what this returns.

// ② 할 일 / 한 일. todo = pending tasks due that day; overdue = pending tasks due before it (one folded line on screen);
// done = tasks finished that day. A task item is {id, text, task} (task: the Google task as read, for [내일로]).
const taskItem = task => ({id:task.id, text:task.title || '(제목 없음)', task, open:{type:'task', id:task.id}});
export function tasksPart(tasks, day) {
  const pending = (tasks || []).filter(task => task?.id && task.status !== 'completed' && dueDay(task));
  return {
    todo: pending.filter(task => dueDay(task) === day).sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ko')).map(taskItem),
    overdue: pending.filter(task => dueDay(task) < day).sort((a, b) => dueDay(a).localeCompare(dueDay(b)) || String(a.title || '').localeCompare(String(b.title || ''), 'ko')).map(taskItem),
    done: tasksOn(tasks, day).map(taskItem),
  };
}
export const moveTaskToTomorrow = (task, rt = window.KPTURuntime, today = todayKey()) => moveTaskToDay(task, tomorrowKey(today), rt);

// ④ 회의·활동 결과 — ONE source function. Today it is the day's meetings; when '사업 보고' (요청 13:04, not started) arrives this is
// the only place to change. An item: {text, summary, hidden, open}. summary = the first line of the meeting's result ('' when none —
// the screen shows "결과 아직 없음"); hidden = a kind left out of the weekly report (app_profiles.weekly_hidden_meeting_kinds,
// journal-meeting-kinds.js; the screen dims it and says '보고 안 함'). hidden list null/unknown → nothing is dimmed.
export const ACTIVITY_SOURCES = Object.freeze(['meetings']);
const meetingResult = meeting => firstLine(meeting?.link_summaries?.[0]) || firstLine(meeting?.transcript_text) || firstLine(meeting?.decisions);
export function activityResultsOn(materials, day, hiddenKinds = null) {
  const meetings = shownItems(materials, 'meetings') || [];
  return meetingsOn(meetings, day).map(meeting => ({text:meetingLine(meeting), summary:meetingResult(meeting),
    hidden:!reportsMeeting(meeting, hiddenKinds), open:{type:'meeting', id:meeting.id, kind:meetingKindKey(meetingKindName(meeting))}}));
}

// HOME-오늘한장 TODAY-2(요청 4215, 설계 docs/design/today-sheet.md 8절 '2단계', 사용자 결정 5 '행사 전부'): 그날 열린 사업 보고 가운데
// 결과를 아직 안 쓴 것. 종류를 거르지 않는다(회의·투쟁·교육·국회 등 모두). '결과'는 하루 카드 '회의·활동 결과' 줄과 같은 규칙(meetingResult:
// 이어진 기록 요약 → 전사 글 → 예전 회의결과) — 그 카드가 '결과 아직 없음'이라고 쓰는 줄과 같은 줄이다. 줄 자체가 기록인 '한 줄' 보고는 뺀다.
// 줄 모양은 그 카드 줄과 같다({text, summary:'', open}) — 화면이 '결과 아직 없음'을 붙이고, 누르면 그 사업 보고가 열린다.
export function unwrittenReportsOn(meetings, day) {
  return meetingsOn(meetings, day).filter(meeting => meeting?.id && !isOnelineReport(meeting) && !meetingResult(meeting))
    .map(meeting => ({id:String(meeting.id), text:meetingName(meeting), summary:'', open:{type:'meeting', id:meeting.id, kind:meetingKindKey(meetingKindName(meeting))}}));
}
// 어제 하루만 읽는다(같은 읽기 함수 readWeekMeetings를 하루 폭으로 — 새 읽기 길 없음).
export const dayBefore = day => seoulDateKey(addSeoulDays(checkDay(day), -1));
export async function readUnwrittenReports(day, rt = window.KPTURuntime) {
  return unwrittenReportsOn(await readWeekMeetings(day, rt, {days:1}), day);
}

const stateOf = (materials, sources) => {
  const states = sources.map(source => materials?.[source]);
  if (states.some(state => !state || state.status === 'loading')) return {loading:true, failed:[]};
  return {loading:false, failed:sources.filter((_, i) => states[i].status !== 'ok'), capped:states.some(s => s.status === 'ok' && s.items?.capped)};
};
const okItems = (materials, source) => materials?.[source]?.status === 'ok' ? materials[source].items : null;
// 요청 4823: 새로 읽는 중이거나 못 읽었을 때 먼저 보일 값(saved: {items, at} — 이 화면이 앞서 읽은 값 또는 이 기기의 일정 저장본, journal.js loadGroupNow).
export const shownItems = (materials, source) => okItems(materials, source) ?? materials?.[source]?.saved?.items ?? null;
// 저장본을 뺀 재료(AI 초안처럼 방금 읽은 것만 써야 하는 곳).
export const freshOnly = materials => Object.fromEntries(Object.entries(materials || {}).map(([key, read]) => [key, read?.saved ? {...read, saved:null} : read]));
// The parts of the day card and their reads (journal.js [다시 시도] uses these keys).
export const DAY_SOURCES = Object.freeze({
  tasks:['tasks'], activities:ACTIVITY_SOURCES, business:['basket', 'projectUpdates'], orgs:['basket', 'orgUpdates'],
  events:['events'], memos:['basket'], calls:['calls'],
});
export const REPORT_PARTS = Object.freeze([['activities', '회의·활동 결과'], ['business', '사업 소식'], ['orgs', word('조직 소식')]]);
// S49-12·JOURNAL-그밖의기록삭제: 하루 카드에 '그 밖의 기록' 묶음은 없다. 'calls' 읽기(DAY_SOURCES)는 오늘 한 줄 초안 재료로 그대로 쓴다.
// The whole day card: {tasks:{todo, overdue, done, ...state}, events:part, report:[part], memos:part}; a part is {key, label, loading, failed,
// capped, items:[{text, open, ...}], sections:[{name, items, opens, tags?}]}. kinds: journal-meeting-kinds readKinds() result.
export function dayCard(materials, day, {kinds = null, tree = null} = {}) {
  const part = (key, label, build) => {
    const s = stateOf(materials, DAY_SOURCES[key]), waiting = {key, label, loading:true, items:[], sections:[]};
    // 읽는 중이어도 먼저 보일 값(saved)이 있으면 그것으로 그린다(아래 refreshing). 그날 보일 줄이 없으면 '없음'이라고 하지 않고 기다린다.
    const reads = DAY_SOURCES[key].map(source => materials?.[source]), early = s.loading && reads.every(read => read?.status === 'ok' || read?.saved);
    if (s.loading && !early) return waiting;
    const built = build();
    if (early && !built.items?.length && !built.todo?.length && !built.overdue?.length && !built.done?.length) return waiting;
    const savedAt = Math.min(...reads.filter(read => read.status !== 'ok' && read.saved).map(read => read.saved.at || 0)); // 없으면 Infinity
    // A failed read gives nothing (shownItems → null), so build() shows what the other reads gave.
    // MULTI-처음쓰는사람 ①: 실패한 읽기가 모두 같은 '구글 연결 없음(link)'이면 그 값을 칸에 넘긴다(journal.js가 연결 안내 한 줄을 그림).
    const links = new Set(s.failed.map(source => materials[source]?.link || ''));
    const link = links.size === 1 ? [...links][0] : '';
    return {key, label, items:[], sections:[], ...built, ...(Number.isFinite(savedAt) ? {savedAt} : {}), ...(early ? {refreshing:true} : {}), ...(s.failed.length ? {failed:s.failed} : {}), ...(link ? {link} : {}), ...(s.capped ? {capped:true} : {})};
  };
  // 이 카드는 못 읽은 묶음도 앞서 본 값(saved)으로 그린다(요청 4823)
  const basket = shownItems(materials, 'basket');
  // JOURNAL-하루일정다시: 그날 일정 sits above 오늘 한 줄 (it was a group of the day card before JOURNAL-하루개편, then only a count in
  // 그 밖의 기록, which no longer lists it). One line per event: {time, title, color, text, open:{type:'event', id, calendarId}}.
  const events = part('events', '일정', () => ({items:eventsOn(shownItems(materials, 'events'), day).map(event => {
    const title = event.title || '(제목 없음)', calendarId = event.calendarId || 'primary';
    return {id:event.id, time:eventTime(event), title, color:event.displayColor || '', text:`${eventTime(event)} ${title}`, open:{type:'event', id:event.id, calendarId}};
  })}));
  // 일부 캘린더를 못 읽은 답: 그날 일정이 하나도 없으면 '없음'이 아니라 '일부를 못 읽음'이다.
  if (!events.loading && !events.items.length && materials?.events?.items?.partial) Object.assign(events, {failed:['events'], partial:true});
  const tasks = part('tasks', '할 일', () => tasksPart(shownItems(materials, 'tasks'), day));
  const hidden = kinds?.status === 'ok' ? kinds.list : null;
  const sectioned = sections => ({sections, items:sections.flatMap(section => section.items)});
  const report = [
    part('activities', '회의·활동 결과', () => ({items:activityResultsOn(materials, day, hidden)})),
    part('business', '사업 소식', () => (basket || shownItems(materials, 'projectUpdates')) ? sectioned(projectNewsOn({basket, projectUpdates:shownItems(materials, 'projectUpdates')}, day, tree, {open:true})) : {}),
    part('orgs', word('조직 소식'), () => (basket || shownItems(materials, 'orgUpdates')) ? sectioned(orgNewsOn({basket, orgUpdates:shownItems(materials, 'orgUpdates')}, day, {open:true, unsorted:false})) : {}),
  ];
  // 기타 메모: 화면에는 그리지 않고 오늘 한 줄 AI 초안 재료(journal-draft-model.mjs draftMaterial)로만 쓴다.
  const memos = part('memos', '기타 메모', () => ({items:journalMemoItemsOn(basket, day)}));
  return {tasks, events, report, memos};
}
// 할 일 / 한 일 with nothing: the line under the empty column says when the reason is the reads' range, not the day.
export function dayRangeNote(key, day, {doneDays = DONE_TASK_DAYS, today = todayKey()} = {}) {
  if (key === 'done' && day < doneCoverFrom(doneDays, today)) return `Google 할 일은 최근 ${doneDays}일 안에 끝낸 것만 모여요.`;
  if (key === 'todo' && day > pendingCoverTo(today)) return `할 일은 오늘부터 ${PENDING_DAYS}일 안 마감만 모여요.`;
  return '';
}

// HOME-업무일지홈 B: 할 일 줄 끝에 붙는 연결된 사업 보고 이름(옛 홈 '사업 보고 후속' 칸·파란 꼬리표 대신). 확인된 연결(app_record_links,
// meeting_id)과 그 사업 보고 제목만 읽는다(소유자 RLS REST 읽기 둘, 새 표·함수 없음). 못 읽으면 빈 지도(이름 없이 줄은 그대로).
export async function readTaskMeetingNames(taskIds, rt = window.KPTURuntime) {
  const ids = [...new Set((taskIds || []).filter(Boolean))], links = [];
  for (let i = 0; i < ids.length; i += 50) {
    const query = ids.slice(i, i + 50).map(encodeURIComponent).join(',');
    links.push(...await rt.api(`/rest/v1/app_record_links?google_task_id=in.(${query})&status=eq.confirmed&meeting_id=not.is.null&select=google_task_id,meeting_id`));
  }
  const meetingIds = [...new Set(links.map(l => l.meeting_id).filter(Boolean))], meetings = new Map();
  for (let i = 0; i < meetingIds.length; i += 50) {
    const query = meetingIds.slice(i, i + 50).map(encodeURIComponent).join(',');
    for (const m of await rt.api(`/rest/v1/app_meetings?id=in.(${query})&select=id,title,series_name`)) meetings.set(m.id, String(m.series_name || m.title || '').trim() || word('사업 보고'));
  }
  const out = new Map();
  for (const l of links) { const name = meetings.get(l.meeting_id); if (!name) continue; const list = out.get(l.google_task_id) || []; if (!list.includes(name)) list.push(name); out.set(l.google_task_id, list); }
  return out;
}
// HOME-업무일지홈: 옛 홈 '주요 일정'(D-day) 칩 — 오늘부터 다가오는 사업영역 주요 일정 3개(옛 홈과 같은 조건·같은 읽기, home-read-model.js milestoneChips).
// 홈 '그날 일정' 칸 안에 오늘을 볼 때만 그린다. 프로젝트 목록은 공용 project-catalog.js.
export async function readUpcomingMilestones(rt = window.KPTURuntime) {
  const ctx = rt.context.read(), catalog = window.KPTUProjectCatalog;
  if (!catalog?.load || !ctx?.workspace?.id) return [];
  const projects = (await catalog.load({workspaceId:ctx.workspace.id, userId:ctx.user?.id}))?.projects || [];
  const ids = projects.filter(p => p.status === 'active').map(p => p.id);
  if (!ids.length) return [];
  const rows = await rt.api(`/rest/v1/app_project_milestones?project_id=in.(${ids.map(encodeURIComponent).join(',')})&start_at=gte.${encodeURIComponent(new Date(ranges().start).toISOString())}&or=(status.is.null,status.not.in.(done,completed,cancelled,canceled))&select=id,project_id,title,status,start_at,google_calendar_id,google_event_id&order=start_at.asc&limit=12`); // S67-46: 같은 일정 겹침을 뺀 뒤 3개(milestoneChips)
  // CAL-일정사본맞추기(S86-06): 이 행들은 구글 일정의 사본이다 — 살아 있는 일정의 제목·날짜로 맞춘 뒤 센다(옛 날짜·옛 제목·지운 일정이 칩에 남지 않게).
  const {rows: live, patches} = await resolveLiveMilestones(Array.isArray(rows) ? rows : [], {from: ranges().start, rt});
  void patchMilestoneCopies(patches, rt);
  return milestoneChips(projects, live);
}
