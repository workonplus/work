import {withoutNoteLines} from './day-plan-model.mjs';
import {waitHtml, emptyEl} from './wait-state.js';
import {autoLink} from './video-embed.mjs'; // 이슈 4956 ④: 표 속 주소도 누르면 열린다(칸·줄 누름은 링크를 비켜 간다)
// JOURNAL-주간보고허브 2단계: [주간 정리] — one week of the journal's materials grouped in the order of the weekly report form
// (docs/design/weekly-report-hub.md 4절 2단계, 7절 결정; the form is docs/design/weekly-hwpx-draft.md 1.2·1.3절):
//   1. 요청사항 — 1) 임원 배정 요청 (WEEKLY-임원요청정리, 2026-10-23; S46-27에서 이름만 바꿈): the week's own request rows (일 | 시간/내용/장소 |
//      참석 요청), added, changed and removed here and saved on the server (weekly-exec-requests.js, app_weekly_exec_requests). Rows
//      carried from last week's confirmed report (journal-hwpx.js, filtered) show a small '지난주에서' tag on this screen only.
//   2. 기본·영역·의제 사업 — 1) 요약: 사업영역(1단 project) → 세부 과제(2단) → 진행 상황 및 이후 계획. The screen has no 담당 팀원
//      column (JOURNAL-주간정리다듬기 ②, 2026-10-22); the .hwpx keeps the form's column and fills it (journal-hwpx.js). Records follow the project tree and its order (project-catalog tree, PRJ-3단); a 3단 (사안) record sits on its
//      2단 row as "세부과제 › 사안: 내용", a 2단 record as "세부과제: 내용", a 1단 record on the area's own row (project-3-levels.md
//      3절 D, 8절 ④). 2) 세부 내용: 회의·활동 결과 by the meeting's date.
//   1. 2) 주요 일정 — 본부 주요 일정 (the headquarters' press conferences, main meetings, forums, rallies, trainings; not one
//      workplace's own nor repeating ones). Its rule is not settled yet, so the box only says what goes there (2026-10-21).
//   4. 산하 조직 현황 — 조직 소식 in the app's organization order (13 조직 묶음, then 그 외, then 미분류; ORG-묶음순서 PR 864).
//   5. 주요 일정 — my own Google Calendar events of the two weeks from the Monday after the shown week (journal-data.js
//      scheduleDays: written on Friday, reported on Monday — "the reported week and the week after"), in the form's cells
//      (일 | 시간/내용/장소 | 참석자). A vacation (휴가·연차·반차 …) is not a row but one "※ 휴가: …" line under the table; an event
//      marked 일기·비공개 is left out (WEEKLY-주요일정, 2026-10-21); only the work calendar named in 내 프로필 › 보고 설정 (report-calendar.mjs) is taken.
//   참고 — the week's 한 줄, 끝낸 할 일, 할 일 예정, 자료실 새 자료, 공유 페이지, 기타 메모 (material the form has no box for).
//   [주간보고 초안 복사] copies this same grouping as text in the same order (weeklyReportText).
// Notes moved from the basket (노트로 옮긴 업데이트, PR 868) are not included. The tab only shows; it saves nothing and makes no file
// (WEEKLY-한글초안 2단계 builds the .hwpx from this grouping) — except the request rows, which journal.js saves through
// weekly-exec-requests.js. journal.js stays the only renderer of #journalRoot and calls
// renderWeekly() into the box it owns.
import {weeklyAreaRecords, isOneline, summaryOffIds} from './business-area-model.mjs';
import {weekDays, workLines, shortDay, reportDay, tasksOn, pendingOn, meetingsOn, meetingLine, orgNewsOn, projectRecordsOn, scheduleDays,
  compareOrgSections, journalMemosOn, documentLine, docDay, sharePageLine, UNSORTED, OTHERS, DONE_TASK_DAYS, doneCoverFrom, pendingCoverTo, PENDING_DAYS, todayKey, WEEK_READ_CAP} from './journal-data.js';
import {mirrorHidden} from './mirror-lock.js';
import {requestTagsHtml, requestPrefix} from './update-requests.js';
import {seoulDateKey, addSeoulDays, seoulClock} from './meeting-time.js';
import {daySpan} from './business-area-model.mjs';
import {meetingKindKey, meetingKindName, reportsMeeting, ruleOf, validKindKey} from './journal-meeting-kinds.js';
import {itemWhat} from './weekly-hwpx/schedule.mjs';
import {colGripHtml} from './weekly-cols.js'; // WEEKLY-조직이름한줄 덧붙임: 표 칸 폭 끌기 손잡이(공용 col-resize.js)
import {annotateCalendar, memoryTitle, idleWeeks, visibleCalendar} from './weekly-schedule-memory.js';
import {whoList, titleFields, hqFields, hqLines} from './weekly-schedule-rows.mjs';
import {splitScheduleFields} from './schedule-line-split.mjs';
import {cellField} from './weekly-cell-edit.js'; // WEEKLY-표칸직접고치기: 칸을 눌러 그 자리에서 고침(공용 칸 부품)
import {scheduleItems, isWeekendLabel} from './weekly-hwpx/schedule.mjs';
import {formDay, rangeDay, dayParts, dayLabel, whatCell, requestLine, sortItems, EXEC_HEAD, EXEC_LIMITS, EXEC_MAX_ROWS, CARRIED_TAG} from './weekly-exec-requests.js';
import {placeFiles, fileVerdict, fileItem, applyDocEdit, fileBucket} from './weekly-file-lines.mjs';
import {attachmentLines, docsByFile, withFiles} from './weekly-photo-material.mjs'; // WEEKLY-재료전체 ②
import {docEdits, draftHq, draftDiscuss, draftDrops, draftHand} from './weekly-draft-store.js';
import {discussLines} from './weekly-discuss.mjs';
import {myReportOrgs} from './weekly-org-order-model.mjs';
import {withHandCalendar, handRows, detailEdits, handTables} from './weekly-hand.mjs';
import {copyLines} from './weekly-detail-tables.mjs';
import {sortPicks, sigLabel} from './weekly-picks.mjs'; // S46-22 제안 [×]·학습
import {refOfOpen, meetingRef, planOverlaps, reasonOf} from './overlap-weekly.mjs';
import {reportCalendarName, calendarKey} from './report-calendar.mjs';
import {rowMore, partAdd} from './row-more.js'; // WEEKLY-화면디자인정리: 줄 끝 ⋯ · 제목 줄 오른쪽 [+ 추가]
import {lineField, fitAll} from './auto-grow.js'; // UI-줄입력늘어나기: 긴 글 한 줄 칸 = 글만큼 늘어나는 공용 칸
import {word} from './brand/brand.mjs';
// 화면·복사용 '시간 / 제목 / 장소'(WEEKLY-장소칸: 한 줄 모양 제목은 나눠 읽음 — '종일 / 10:30 / …'가 되지 않게).
const lineWhat = f => { const x = splitScheduleFields(f); return [x.time, x.title, x.place].filter(Boolean).join(' / '); };
// WEEKLY-일정정돈 A: 5. 주요 일정 줄 하나의 화면 칸 값 {time, title, place}. 고침·기억이 정한 값(item.shown)이 있으면 그것, 없으면 달력(손 줄) 칸을
// what 과 같은 규칙(lineWhat — 한 줄 모양 제목 나눠 읽기)으로. what('시간 / 내용 / 장소')은 복사·한글 파일 글 그대로 둔다.
export const schedParts = item => {
  if (item?.shown) return item.shown;
  const x = splitScheduleFields({time:item?.time, title:item?.title, place:item?.place}) ?? {};
  return {time:x.time || '', title:x.title || item?.what || '', place:x.place || ''};
};

// The reads behind each part (journal.js materials keys; 'lines' is the journal's own lines read).
// 'upcoming' is the two-week calendar read of 5. 주요 일정 (journal-data.js readScheduleEvents).
export const WEEKLY_SOURCES = Object.freeze({
  requests:['execRequests'], summary:['basket', 'projectUpdates', 'catalog'], meetings:['meetings'], orgs:['basket', 'orgUpdates'], calendar:['upcoming'],
  lines:['lines'], tasks:['tasks'], due:['tasks'], docs:['documents'], shares:['sharePages'], memos:['basket'],
});
const state = (materials, sources) => {
  const states = sources.map(source => materials?.[source]);
  if (states.some(s => !s || s.status === 'loading')) return {loading:true, failed:[]};
  return {loading:false, failed:sources.filter((_, i) => states[i].status !== 'ok'), capped:states.some(s => s.status === 'ok' && s.items?.capped)};
};
const ok = (materials, source) => materials?.[source]?.status === 'ok' ? materials[source].items : null;

// 사업영역 → 세부 과제 rows of the week. tree: the project catalog's [{project, depth}] (null when it could not be read).
// records: [{id, name, day, at, text, requests}]. Returns {areas:[{id, name, rows:[{task, items}]}], others:[{name, items}],
// quiet:[area names without a record]}; without the tree every record goes under its project name in `others`.
// V93-BR5(요청 이슈 3870): 요약표에서 뺀 사업영역(metadata.weekly_summary = false, business-area-model.mjs summaryOffIds)은 그 아래 줄과 함께
// 사업영역 줄(areas·quiet·names)에도, 그 사업영역에 달린 기록(사업영역 밖 others)에도 넣지 않는다 — 화면 표·한글 파일·AI 초안 재료가 모두 이 결과를 쓴다.
export function placeRecords(records, fullTree) {
  const nodes = new Map(), areas = [], byArea = new Map();
  const off = summaryOffIds(fullTree), tree = off.size ? fullTree.filter(({project}) => !off.has(String(project?.id))) : fullTree;
  if (off.size) records = (records || []).filter(record => !off.has(String(record?.id)));
  if (Array.isArray(tree)) {
    let area = null, task = null, order = 0;
    for (const {project, depth} of tree) {
      const name = String(project?.name || '').trim() || word('이름 없는 사업영역');
      if (depth === 0) { area = {id:project.id, name, rows:[]}; areas.push(area); byArea.set(project.id, area); task = null; }
      else if (depth === 1) task = {id:project.id, name};
      if (!area) continue;
      // Deeper than 3단 (the screen does not make it) is treated as a 사안 of the nearest 세부 과제.
      nodes.set(project.id, {area, task:depth === 0 ? null : task, issue:depth >= 2 ? name : null, order:order++});
    }
  }
  const others = new Map();
  const ordered = records.map((record, index) => ({record, index, node:nodes.get(record.id)}))
    .sort((a, b) => (a.node?.order ?? 0) - (b.node?.order ?? 0) || (b.record.first ? 1 : 0) - (a.record.first ? 1 : 0) || String(a.record.day).localeCompare(String(b.record.day)) || Date.parse(a.record.at) - Date.parse(b.record.at) || a.index - b.index);
  for (const {record, node} of ordered) {
    // V93-BR6: 사업 보고 줄은 그 보고 id(meeting)·한 줄 업데이트 표시를 함께 — 요약표 칸에 바탕 글로 한 번 덧붙일 때 열쇠(business-now-model.mjs autoItems).
    const item = {day:record.day, text:record.text, requests:record.requests || [], ...(record.file ? {file:record.file} : {}), ...(record.body ? {body:record.body} : {}), ...(record.meeting ? {meeting:String(record.meeting)} : {}), ...(record.oneline ? {oneline:true} : {})};
    if (!node) {
      const name = record.name || UNSORTED;
      if (!others.has(name)) others.set(name, {items:[], folded:[], dropped:[]});
      others.get(name)[item.file ? fileBucket(item) : 'items'].push(item);
      continue;
    }
    // The report line: "세부과제 › 사안: 내용" for a 3단 record, "세부과제: 내용" for a 2단 one (summaryLine). On screen the 세부 과제
    // column already names the 2단, so only a 사안 shows its label there (`issue`).
    item.label = node.task ? (node.issue ? `${node.task.name} › ${node.issue}` : node.task.name) : '';
    item.issue = !!node.issue;
    const key = node.task?.id || '';
    let row = node.area.rows.find(r => (r.task?.id || '') === key);
    if (!row) { row = {task:node.task, items:[], folded:[], dropped:[]}; node.area.rows.push(row); }
    // WEEKLY-자료요약: 기록과 같아 접힌 자료 줄은 그 줄의 folded에만(화면의 "기록과 같아 뺀 자료 N"; 복사·한글 파일 후보에는 없음).
    // 화면 ②: [빼기]한 자료 줄은 dropped("뺀 자료 N")에만.
    row[item.file ? fileBucket(item) : 'items'].push(item);
  }
  for (const area of areas) {
    const at = id => id ? [...nodes.values()].find(n => n.task?.id === id && !n.issue)?.order ?? Infinity : -1;
    area.rows.sort((a, b) => at(a.task?.id) - at(b.task?.id));
  }
  return {areas:areas.filter(area => area.rows.length), others:[...others].map(([name, {items, folded, dropped}]) => ({name, items, ...(folded.length ? {folded} : {}), ...(dropped.length ? {dropped} : {})})).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    quiet:areas.filter(area => !area.rows.length).map(area => area.name),
    // WEEKLY-한흐름확정 ③: 내 담당 사업영역 이름 전부(사업 목록 순서) — 보고서 요약 칸이 이 주 기록이 없어도 모두 들어가게(weekly-flow-cells.js·journal-hwpx.js).
    names:areas.map(area => area.name)};
}
// The text of one 요약 item as the report writes it: "세부과제: 내용", "세부과제 › 사안: 내용", or the bare text on the area row.
export const summaryLine = item => item.label ? `${item.label}: ${item.text}` : item.text;

// ---- 5. 주요 일정 ----
const parts_ = dayParts;
// "■ 일시" of the report: the report day (상집 보고일 — the Monday after the shown week) as "2026년 10월 12일(월)", the form's
// date line (weekly-hwpx draft.mjs reportDate writes the same).
export const reportDateText = start => { const day = reportDay(start), {m, d, w} = parts_(day); return `${day.slice(0, 4)}년 ${m}월 ${d}일(${w})`; };
// The form's day cell: "10.19.(월)" (weekly-exec-requests.js formDay, shared with the request table); the screen's vacation line: "10/19(월)".
export {formDay};
const slashDay = day => { const {m, d, w} = parts_(day); return `${m}/${d}(${w})`; };
const span = (first, last, one, joint) => first === last ? one(first) : `${one(first)}${joint}${one(last)}`;
// A vacation is told by its title (휴가·연차·반차·반반차·월차·병가·공가·휴무). An event whose title or memo says 일기 or 비공개 is
// not report material and is left out. (The calendar read carries no Google "private" visibility, so the mark is in the text.)
export const VACATION_WORDS = /휴가|연차|반차|월차|병가|공가|휴무/;
export const PRIVATE_WORDS = /일기|비공개/;
export const isVacation = event => VACATION_WORDS.test(String(event?.title ?? ''));
// 주요 일정 takes only the work calendar (WEEKLY-출력정리 ③, 2026-10-23 사용자 지적 12:25 — 업무 일정은 '공공운수노조' 달력에 있음). Before,
// two personal calendars were left out by name (RPT-개인일정빼기); every other calendar — and an event whose calendar name was unknown —
// still came in, so personal events and matches from any other calendar reached the table. Now: by calendar NAME (the id is an account
// value and this repository is public; the id → name list is read with the events every time, journal-data.js readScheduleEvents),
// compared without case and spacing differences. No calendar → the table is empty and the screen (only) says so. The calendar screen
// itself is unchanged. One rule for the screen table and the .hwpx draft (both read upcomingSchedule).
// MULTI ②-3(D5): the calendar name is each person's own setting (report-calendar.mjs, 내 프로필 › 보고 설정), no longer a name in this file.
// S71-34 PROFILE-주간캘린더칸삭제(사용자 11/26): the profile field that chose the name is gone. A name already saved stays the work calendar
// (only its events, as before); no name saved → every calendar's events are work events (all are read anyway, journal-data.js).
export {reportCalendarName};
const reportKey = (name = reportCalendarName()) => calendarKey(name);
export const isReportCalendar = (event, name) => { const key = reportKey(name); return !key || calendarKey(event?.calendarName) === key; };
// events.calendarNames (readScheduleEvents): every calendar name of the account; when it is known and holds no such calendar, noCalendar.
export const hasReportCalendar = (events, name) => { const key = reportKey(name); return key && Array.isArray(events?.calendarNames) ? events.calendarNames.some(n => calendarKey(n) === key) : null; };
export const isPrivateEvent = event => PRIVATE_WORDS.test(`${event?.title ?? ''}\n${event?.description ?? ''}`);
// The days an event covers (Korea time): an all-day event ends the day before its (exclusive) end date.
function eventDays(event) {
  if (event.allDay) {
    const first = String(event.start).slice(0, 10), end = String(event.end || '').slice(0, 10);
    return {first, last:end > first ? seoulDateKey(addSeoulDays(end, -1)) : first};
  }
  const s = Date.parse(event.start), e = Date.parse(event.end || event.start);
  if (!Number.isFinite(s)) return {first:'', last:''};
  const first = seoulDateKey(new Date(s));
  return {first, last:Number.isFinite(e) && e > s ? seoulDateKey(new Date(e - 1)) : first};
}
// The two weeks' events in the form's order: by day; on one day the one-day events (종일 first, then by time), then those that
// run over several days (their day cell is "첫날~끝날", weekly-exec-requests.js rangeDay). An event that began before the two
// weeks sits on the first day. Returns {days, rows:[{day, label, items:[{what, multi}]}], vacations:[{first, last, title}]}.
export function upcomingSchedule(events, start, calendar = reportCalendarName()) {
  const days = scheduleDays(start), from = days[0], to = days[days.length - 1];
  const seen = new Set(), list = [], vacations = [];
  for (const event of events || []) {
    if (!event?.start) continue;
    const key = event.id ? `${event.calendarId || ''}:${event.id}` : null;
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    if (!isReportCalendar(event, calendar) || isPrivateEvent(event)) continue;
    const {first, last} = eventDays(event);
    if (!first || last < from || first > to) continue;
    const title = String(event.title || '').trim() || '(제목 없음)';
    if (isVacation(event)) { vacations.push({first, last, title}); continue; }
    const time = event.allDay ? '종일' : seoulClock(event.start), place = String(event.location || '').trim();
    // key: the event's own id (WEEKLY-일정다듬기 — the .hwpx title check keeps what was confirmed per event); time/title/place: the parts
    // of the form cell (weekly-hwpx/schedule.mjs formWhat). `what` stays the screen and copy text as before.
    list.push({day:first < from ? from : first, first, last, multi:first !== last, allDay:!!event.allDay, at:event.allDay ? 0 : Date.parse(event.start), title, time, place,
      key:key || `${first}|${time}|${title}`, what:lineWhat({time, title, place}), ...(event.id ? {open:{id:String(event.id), calendarId:event.calendarId || 'primary'}} : {})});
  }
  list.sort((a, b) => a.day.localeCompare(b.day) || a.multi - b.multi || (a.multi && a.last.localeCompare(b.last)) || b.allDay - a.allDay || a.at - b.at || a.title.localeCompare(b.title, 'ko'));
  const rows = [];
  for (const item of list) {
    const label = rangeDay(item.first, item.last);
    const row = rows.at(-1)?.label === label ? rows.at(-1) : (rows.push({day:item.day, label, items:[]}), rows.at(-1));
    row.items.push({what:item.what, multi:item.multi, key:item.key, time:item.time, title:item.title, place:item.place, ...(item.open ? {open:item.open} : {})});
  }
  vacations.sort((a, b) => a.first.localeCompare(b.first) || a.last.localeCompare(b.last));
  return {days, rows, vacations, calendar, noCalendar:hasReportCalendar(events, calendar) === false};
}
// "※ 휴가: 10/23(금) 연차, 10/27(화)~10/28(수) 휴가" (screen and copy), or '' without one.
export const vacationLine = vacations => vacations?.length ? `※ 휴가: ${vacations.map(v => `${span(v.first, v.last, slashDay, '~')} ${v.title}`).join(', ')}` : '';
// The form's 5. 주요 일정 table (weekly-hwpx report.mjs calendar/calendarNotes): every one of the 14 days in a row of its own, as
// the personal reports write it (a day without an event keeps its date with empty cells), a several-day event on its own row
// after its first day, 참석자 = my name. Vacations become "※ 10.23.(금) 이름 연차" lines under the table.
// WEEKLY-일정다듬기 ③(2026-10-23 사용자 요청 12:43 ④): the cell is always "시간 / 내용 / 장소" (no place → '미정'); titles·places the owner
// confirmed on the .hwpx screen (overrides: Map(event key → {title, place})) replace the calendar's (weekly-hwpx/schedule.mjs itemWhat).
// WEEKLY-환류: an event without an override takes its remembered title (item.memo, weekly-schedule-memory.js annotateCalendar); events
// left out (remembered or this week only) are not in calendar.rows — a day left with none keeps its date and empty cells.
export function scheduleForm(calendar, me = '', overrides = null) {
  const what = i => { const own = overrides?.get?.(i.key), memo = own ? null : memoryTitle(i); return itemWhat(i, own || !memo ? overrides : new Map([[i.key, memo]])); };
  // WEEKLY-주요일정칸: 칸별 고침의 참석(who, 쉼표로 여럿)과 날짜(day — 14일 안의 날만, 그날 줄로 옮김). 고침이 없으면 지금처럼 내 이름·달력 날짜.
  const who = i => { const own = overrides?.get?.(i.key); return own?.who !== undefined ? whoList(own.who) : me ? [me] : []; };
  const out = [];
  const ready = calendar && !calendar.loading && !calendar.failed?.length;
  const days = calendar?.days || [], inRange = new Set(days);
  const moved = i => { const d = overrides?.get?.(i.key)?.day; return d && inRange.has(d) ? d : null; };
  const rowsAll = ready ? calendar.rows : [];
  for (const day of days) {
    const rows = rowsAll.filter(r => r.day === day);
    const single = rows.filter(r => !r.items[0]?.multi).flatMap(r => r.items).filter(i => !moved(i) || moved(i) === day);
    const comeIn = rowsAll.flatMap(r => r.items).filter(i => moved(i) === day && !single.includes(i));
    out.push({day:formDay(day), items:[...single, ...comeIn].map(i => ({what:what(i), who:who(i)}))});
    for (const r of rows.filter(r => r.items[0]?.multi)) { const items = r.items.filter(i => !moved(i)); if (items.length) out.push({day:r.label, items:items.map(i => ({what:what(i), who:who(i)}))}); }
  }
  const notes = ready ? calendar.vacations.map(v => `※ ${span(v.first, v.last, formDay, '~')} ${me && !v.title.includes(me) ? `${me} ` : ''}${v.title}`) : [];
  return {calendar:out, calendarNotes:notes};
}

// WEEKLY-주요일정칸: 칸별 고침(titles: Map(일정 키 → {title, place, day?, time?})) → 화면·복사용 what(시간·제목·장소)과 edited 표시.
// 날짜를 옮긴 일정은 그날 줄로 옮긴다(14일 안의 날만 — 한글 파일 scheduleForm과 같은 규칙). 줄 모양은 upcomingSchedule 그대로.
export function withTitleEdits(calendar, titles) {
  if (!calendar || calendar.loading || calendar.failed?.length || !titles?.size) return calendar;
  const days = new Set(calendar.days ?? []);
  const fix = rows => {
    const moved = [], out = rows.map(row => ({...row, items:row.items.flatMap(item => {
      const t = titles.get(item.key);
      if (!t || item.time === undefined) return [item];
      const what = [t.time || item.time, t.title || item.title, t.place].filter(Boolean).join(' / ');
      const move = t.day && t.day !== row.day && days.has(t.day);
      // 고친 값이 지금 보이는 값(기억 포함)과 같으면 그대로 둔다(기억 표시가 남게).
      if (what === item.what && !move) return [item];
      // changed: 달력 원래 값(시간·제목·장소·날짜)과 다르다 — 줄 ⋯ [원래 값 보기]·[이번 주만 원래대로]는 이때만(기억 대신 원래대로 한 줄은 아님).
      const next = {...item, edited:true, what, shown:{time:t.time || item.time || '', title:t.title || item.title || '', place:t.place || ''}, changed:move || what !== [item.time, item.title, item.place].filter(Boolean).join(' / ')};
      if (move) { moved.push(next); return []; }
      return [next];
    })}));
    for (const item of moved) {
      const day = titles.get(item.key).day;
      let row = out.find(r => r.day === day && !r.items[0]?.multi);
      if (!row) { row = {day, label:formDay(day), items:[]}; out.push(row); }
      row.items.push({...item, multi:false});
    }
    return out.filter(r => r.items.length).sort((a, b) => a.day.localeCompare(b.day) || (a.items[0]?.multi ? 1 : 0) - (b.items[0]?.multi ? 1 : 0));
  };
  return {...calendar, rows:fix(calendar.rows), ...(calendar.allRows ? {allRows:fix(calendar.allRows)} : {})};
}

// The whole week in report order. lines: Map(day → journal row) or null when they could not be read.
// kinds: JOURNAL-회의종류표시 — {status:'ok', list} = the kinds left out of 회의·활동 결과 (journal-meeting-kinds.js); {status:'loading'} keeps
// that part "loading" until the list is read; anything else (not given, unreadable) reports every meeting as before.
// memory: WEEKLY-환류 — {status:'ok', list} = 주간보고 기억(weekly-schedule-memory.js), applied to 5. 주요 일정 (renamed, left out);
// {status:'loading'} keeps that part loading; anything else = no memory (the calendar's titles as before).
export function weeklySummary({start, lines, linesState = 'ok', materials = {}, doneDays = DONE_TASK_DAYS, today = todayKey(), kinds = null, memory = null}) {
  const days = weekDays(start), m = {...materials, lines:{status:linesState === 'loading' ? 'loading' : linesState === 'ok' ? 'ok' : 'failed', items:lines}};
  const part = (key, build) => { const s = state(m, WEEKLY_SOURCES[key]); return {key, ...s, ...(s.loading ? {} : build(s))}; };
  const perDay = (source, pick) => { const read = ok(m, source); return read ? days.flatMap(day => pick(read, day).map(text => ({day, text}))) : []; };
  const perDayTasks = pick => { const read = ok(m, 'tasks'); return read ? days.flatMap(day => pick(read, day).map(task => ({day, text:task.title || '(제목 없음)', ...(task.id ? {taskId:String(task.id)} : {})}))) : []; };
  const files = weekFiles(m, days);
  // MTG-기록겹침거르기 4단계(docs/design/record-overlap.md 4.2절): 이 주에 보이는 줄에 겹침 참조를 달고, 저장된 same 판정(m.overlaps)으로
  // 겹친 줄을 한 곳에서 뺀다. 요약·조직 소식·화면·초안 복사·한글 파일이 모두 이 모델을 쓰므로 한 번에 같은 결과가 된다.
  // WEEKLY-재료전체 ②: 기록(업데이트)에 붙은 사진·파일 → AI 재료 본문 끝 '사진: 이름 — 설명'(weekly-photo-material.mjs). 화면 줄은 그대로.
  const memoById = new Map((ok(m, 'basket')?.notes || []).map(memo => [memo?.id, memo])), byFile = docsByFile(ok(m, 'documents'));
  const withPhotos = r => { const memo = r.open?.note ? memoById.get(r.open.note) : null, lines = memo ? attachmentLines(memo, byFile) : [];
    if (!lines.length) return r; const {body, ...rest} = r; return {...rest, body:withFiles(body, lines)}; };
  const rawRecords = (ok(m, 'basket') || ok(m, 'projectUpdates')) ? days.flatMap(day => projectRecordsOn({basket:ok(m, 'basket'), projectUpdates:ok(m, 'projectUpdates')}, day).map(r => withPhotos({...r, day, ref:refOfOpen(r.open)}))) : [];
  const rawOrg = days.flatMap(day => orgNewsOn({basket:ok(m, 'basket'), orgUpdates:ok(m, 'orgUpdates')}, day, {open:true, body:true}).flatMap(section =>
    section.items.map((text, i) => ({day, name:section.name, text, requests:section.tags?.[i] || [], ref:refOfOpen(section.opens?.[i]), open:section.opens?.[i] || null, ...(section.bodies?.[i] ? {body:section.bodies[i]} : {})})).map(withPhotos)));
  const rawMeetings = kinds?.status === 'loading' ? [] : (() => {
    const list = kinds?.status === 'ok' ? kinds.list : null, read = ok(m, 'meetings'), items = [], off = new Map(), all = [];
    for (const day of days) for (const meeting of read ? meetingsOn(read, day) : []) {
      // 요청 4726: 그 주 사업 보고 모두(한 줄 업데이트·늘 빼는 회의도) — 2) 세부 내용 [+ 표 추가]에서 고른다. rule = 이 회의를 빼는 '늘 빼기' 항목.
      const rule = ruleOf(meeting, list);
      all.push({day, text:meetingLine(meeting), kind:meetingKindKey(meetingKindName(meeting)), ref:meetingRef(meeting.id), ...(rule ? {rule} : {}), ...(isOneline(meeting) ? {oneline:true} : {})});
      // MTG-한줄업데이트: 한 줄 업데이트는 ② 사업 요약 표에만(③ 회의·활동 결과에는 넣지 않음 — 겹침 방지).
      if (isOneline(meeting)) continue;
      const name = meetingKindName(meeting), key = meetingKindKey(name);
      if (!reportsMeeting(meeting, list)) { const entry = off.get(key) || off.set(key, {key, name, count:0}).get(key); entry.count++; continue; }
      items.push({day, text:meetingLine(meeting), kind:key, kindName:name, ref:meetingRef(meeting.id), targets:meeting.link_targets || []});
    }
    return {items, off:[...off.values()], all};
  })();
  const ovRows = m.overlaps?.status === 'ok' && !m.overlaps.items?.missing ? m.overlaps.items.rows : null;
  const shownRefs = new Set([...rawRecords, ...rawOrg, ...(rawMeetings.items || [])].map(i => i.ref).filter(Boolean));
  const gone = ovRows ? planOverlaps(shownRefs, ovRows) : new Map();
  const meetingText = new Map((rawMeetings.items || []).map(i => [i.ref, i]));
  // 뺀 줄 → 화면 [보기] 한 줄: 남긴 사업 보고(들)와 AI 이유 한 줄. 되살리기는 ref로 journal.js가 처리한다.
  const goneItem = (item, part) => { const entry = gone.get(item.ref); const kept = entry.keep.map(ref => meetingText.get(ref)).filter(Boolean);
    return {ref:item.ref, part, day:item.day, text:item.text, label:item.label || item.name || '', kept:kept.map(k => ({day:k.day, text:k.text})), reason:reasonOf(entry)}; };
  const dropped = {summary:[], orgs:[]};
  const keep = (item, part) => { if (!item.ref || !gone.has(item.ref)) return true; if (!dropped[part].some(x => x.ref === item.ref)) dropped[part].push(goneItem(item, part)); return false; };
  // WEEKLY-자료요약 화면 ②: 그 주 임시저장의 자료 줄 고침(빼기·고치기·넣기). 칸이 없거나 읽지 못하면 고침 없음·버튼 없음.
  const draftRead = m.weekDraft?.status === 'ok' ? m.weekDraft.items : null;
  const edits = draftRead && !draftRead.missing ? docEdits(draftRead.row?.draft) : new Map();
  const fileEdits = {editable:!!draftRead && !draftRead.missing, loading:!m.weekDraft || m.weekDraft.status === 'loading', row:draftRead?.row ?? null};
  const editFile = item => applyDocEdit(item, edits.get(item.file.id));

  // ② 줄에는 시각을 붙이지 않는다(칸 이름·이름·차수만).
  const areaLine = meeting => meetingLine({...meeting, meeting_at:null});
  const summary = part('summary', s => {
    // MTG-프로젝트합치기 2단계: 사업영역 꼬리표를 직접 단 사업 보고도 ② 재료(진행 = 보고 한 줄, 이후 계획 = 다음 할 일).
    // 꼬리표가 빈 옛 보고는 넣지 않는다(지난 주 보고서가 달라지지 않게). 옛 진행 기록·바구니 프로젝트 연결은 그대로(결정 ⑦).
    // 사업 보고 읽기는 ③의 재료라 ② 출처 목록(WEEKLY_SOURCES.summary)에는 넣지 않는다: 읽히면 함께 놓이고, 못 읽으면 ③이 실패를 알린다.
    // WEEKLY-요약표수기(S49-39 · 사용자 11/04 16:45 "아예 지우자"): 사업영역 AI 한 줄(area_summaries)은 쓰지 않는다. 저장된 값은 두되 화면·요약에 쓰지 않는다.
    // WEEKLY-주요일정기준 ④ → WEEKLY-내부회의사람별: 내 목록의 '빼기' 단어·늘 빼기로 정한 회의 종류의 사업 보고는 요약 재료에도 넣지 않는다(reportsMeeting 한 곳 — 미리보기와 같음).
    const hiddenKinds = kinds?.status === 'ok' ? kinds.list : null;
    const areaMeetings = ok(m, 'meetings') ? ok(m, 'meetings').filter(x => reportsMeeting(x, hiddenKinds)) : null;
    const areaRecords = areaMeetings ? days.flatMap(day => weeklyAreaRecords(areaMeetings, day, areaLine).map(r => ({...r, day}))) : [];
    const all = [...rawRecords, ...areaRecords], records = all.filter(r => keep(r, 'summary'));
    const tree = ok(m, 'catalog');
    // WEEKLY-자료요약: 프로젝트에만 연결된 자료 → 그 프로젝트 줄(placeRecords가 자리를 찾음). 같은 프로젝트의 그 주 기록과 비교한다.
    // WEEKLY-자료날짜: 줄 날짜 = 자료 날짜(비었을 때만 올린 날). 그 주 밖 날짜 자료는 weekFiles가 이미 뺐다.
    const fileRecords = files.projects.map(({doc, id, name}) => {
      const day = docDay(doc);
      const item = editFile(fileItem(doc, day, fileVerdict(doc, {records:all.filter(r => r.id === id).map(r => r.text), attached:files.attachedProjects.get(id)})));
      return {id, name, day, at:doc.created_at, text:item.text, requests:[], file:item.file};
    });
    const shown = fileRecords.filter(r => fileBucket(r) === 'items').length;
    return {...placeRecords([...records, ...fileRecords], tree), ordered:!!tree, count:records.length + shown, failed:s.failed, overlapped:dropped.summary};
  });

  // 회의·활동 결과: a meeting whose kind (series name, else title, without spaces, lower-case) is in my "not reported" list is left out
  // here, in the draft copy and wherever else this grouping is used. Items carry their kind so the screen can offer the switch;
  // `hidden` = the kinds left out this week (name, count) so they can be put back; `editable` only when the list was read.
  // WEEKLY-사업영역세부줄: 그 주 임시저장 draft.hand 의 세부 줄 고침(details_edits: 고친 글·뺀 줄)과 손으로 더한 줄(details)을 여기서 한 번 입힌다 —
  // 화면·복사 글이 같은 모델을 쓴다. 원래 기록(회의·사업 보고)은 바꾸지 않는다. rows: 화면이 고치기·빼기에 쓰는 원래 줄(뺀 줄 제외).
  const detailHand = draftRead && !draftRead.missing ? draftHand(draftRead.row?.draft) : null;
  const meetings = part('meetings', () => {
    if (kinds?.status === 'loading') return {loading:true, items:[], hidden:[], editable:false};
    const edits = detailEdits(detailHand);
    const items = rawMeetings.items.map(({targets, ref, ...item}) => ref ? {...item, ref} : item)
      .filter(item => !(item.ref && edits.get(item.ref)?.drop))
      .map(item => { const e = item.ref ? edits.get(item.ref) : null; return e?.text ? {...item, text:e.text, edited:true, original:item.text} : item; });
    const added = handRows(detailHand, 'details').map(r => ({day:'', text:r.text, hand:r.id}));
    const all = (rawMeetings.all ?? []).map(item => (item.ref && edits.get(item.ref)?.drop ? {...item, dropped:true} : item));
    return {items:[...items, ...added], all, hidden:rawMeetings.off, editable:kinds?.status === 'ok' && !!kinds.list,
      detailEditable:fileEdits.editable, row:draftRead?.row ?? null};
  });

  // JOURNAL-조직현황AI요약: a named organization section (its id found by name in the organization read) carries the week's
  // (WEEKLY-메뉴짝짓기 P6·P7: 저장된 AI 요약은 읽지 않고 그 모듈은 지웠다 — 4. 1) 칸은 주별 조직보고 표.)
  const orgs = part('orgs', s => {
    const read = {basket:ok(m, 'basket'), orgUpdates:ok(m, 'orgUpdates')};
    const sections = new Map();
    if (s.failed.length < WEEKLY_SOURCES.orgs.length) for (const entry of rawOrg) {
      if (!keep(entry, 'orgs')) continue;
      if (!sections.has(entry.name)) sections.set(entry.name, {name:entry.name, items:[], folded:[], dropped:[]});
      // WEEKLY-재료전체 ①: body(기록 전체 글)는 AI 초안 재료에만 쓰인다 — 화면·복사·한글 파일은 text 그대로.
      sections.get(entry.name).items.push({day:entry.day, text:entry.text, requests:entry.requests, ...(entry.body ? {body:entry.body} : {})});
    }
    // 자료 읽기는 이 묶음의 재료가 아니다(읽는 중·실패면 자료 줄 없이 기록만, 자료는 '참고 › 자료실 새 자료'가 상태를 보여 줌).
    // WEEKLY-자료요약: 담당조직에 연결된 자료 → 그 조직 칸에만(프로젝트에도 연결돼 있어도, Q3 ①). 내 담당이 아니면 '그 외'에 "조직 이름 · …".
    // 비교는 그 칸의 그 주 기록(자료 줄을 넣기 전)과 한다. 같으면 접고, 날짜·올린 시각 순으로 기록 뒤에 둔다.
    const recordsOf = new Map([...sections].map(([name, sec]) => [name, sec.items.map(item => item.text)]));
    for (const {doc, id, name, others} of files.orgs) {
      const key = others ? OTHERS : name, day = docDay(doc);
      if (!sections.has(key)) sections.set(key, {name:key, items:[], folded:[], dropped:[]});
      const item = editFile(fileItem(doc, day, fileVerdict(doc, {records:recordsOf.get(key) || [], attached:files.attachedOrgs.get(id)})));
      if (others) { item.text = `${name} · ${item.text}`; if (item.file.original) item.file.original = `${name} · ${item.file.original}`; }
      const sec = sections.get(key);
      sec[fileBucket(item)].push(item);
    }
    for (const sec of sections.values()) sec.items.sort((a, b) => String(a.day).localeCompare(String(b.day)));
    // WEEKLY-메뉴짝짓기 P6: 조직별 AI 요약([요약 만들기]·[요약 고치기])은 없앴다 — 4. 1) 칸은 주별 조직보고 표(weekly-org-lines.js)가 그린다.
    // 저장된 요약(app_weekly_org_summaries)은 지우지 않고 읽지도 않는다. 이 주 기록은 제안 재료로 칸 아래 접힌 한 줄에 그대로.
    const ids = new Map();
    for (const org of read.orgUpdates?.orgs || []) if (org?.id && !ids.has(String(org.name || '').trim())) ids.set(String(org.name || '').trim(), String(org.id).toLowerCase());
    for (const section of sections.values()) {
      const id = section.name !== UNSORTED && section.name !== OTHERS ? ids.get(section.name) : null;
      if (!id) continue;
      section.id = id;
    }
    // 주별 조직보고 표에 늘 나오는 내 담당조직(앱 조직 순서, 내용 없어도 자리 유지).
    // S50-7: 순서 = 주간보고(개인본) 순서 — 담당조직 [전체 표]와 같은 한 곳(weekly-org-order-model.mjs). 바탕이 없으면 앱 조직 순서.
    const appSort = globalThis.window?.KPTUOrganizationOrder?.sort;
    const mine = myReportOrgs(read.orgUpdates, draftRead && !draftRead.missing ? draftRead.row?.draft : null, appSort ? l => appSort(l) : null);
    return {sections:[...sections.values()].sort(compareOrgSections), mine, overlapped:dropped.orgs};
  });

  // WEEKLY-주요일정칸: 그 주 임시저장의 칸별 고침(titles — 한글 파일 상자 5번과 [주간 정리] 2)이 같은 항목)을 화면·복사 글에도 넣는다(edit 표시).
  // WEEKLY-한흐름확정 ⑤ 남은 부분: 손으로 더한 줄(draft.hand — 5. 주요 일정 줄은 표·복사·한글 파일에 달력 일정과 같은 줄로, 참고 메모는 화면·복사에만).
  const hand = draftRead && !draftRead.missing ? draftHand(draftRead.row?.draft) : null;
  const titleEdits = new Map(draftRead && !draftRead.missing ? (draftRead.row?.draft?.titles ?? []).map(t => [t.event, titleFields(t)]) : []);
  const calendar = part('calendar', () => memory?.status === 'loading' ? {loading:true}
    : withHandCalendar(annotateCalendar(upcomingSchedule(ok(m, 'upcoming'), start), memory?.status === 'ok' ? memory.list : null), handRows(hand, 'calendar'), lineWhat));
  // 화면·복사용(calendarView)만 고침을 넣는다. calendar는 달력·기억 그대로(한글 파일 상자가 바탕으로 쓰고, 고침은 상자가 scheduleForm에서 넣음).
  // WEEKLY-환류전칸 ⑤: 이번 주에 뺀 일정(draft.dropped — 5. 주요 일정 줄 ⋯ [빼기], 한글 파일과 같은 값)은 화면·복사 글에서도 뺀다(allRows 는 그대로).
  const drops = draftRead && !draftRead.missing ? draftDrops(draftRead.row?.draft) : new Map();
  const calendarView = withTitleEdits(drops.size ? visibleCalendar(calendar, drops) : calendar, titleEdits);
  // 1. 2) 주요 일정(본부 주요 일정) 수기 줄: 그 주 임시저장 hq(weekly-schedule-rows.mjs). 달력에서 골라 넣은 줄은 그 일정의 칸별 고침 > 기억 > 달력.
  const events = new Map(calendar.loading || calendar.failed?.length ? [] : scheduleItems(calendar.allRows ? {...calendar, rows:calendar.allRows} : calendar).map(i => [i.key, i]));
  const hqRows = draftRead && !draftRead.missing ? draftHq(draftRead.row?.draft) : [];
  const hq = {loading:fileEdits.loading, editable:fileEdits.editable, missing:!!draftRead?.missing, failed:m.weekDraft?.status === 'failed', row:draftRead?.row ?? null,
    rows:hqRows.map(r => ({...r, ...hqFields(r, {events, titles:titleEdits})})), events, titles:titleEdits,
    lines:hqLines(hqRows, {events, titles:titleEdits})};
  // S46-27 1. 3) 상집 논의 요청 줄: 그 주 임시저장 discuss(weekly-discuss.mjs). 2) 주요 일정과 같은 읽기·같은 쓰기.
  const discussRows = draftRead && !draftRead.missing ? draftDiscuss(draftRead.row?.draft) : [];
  const discuss = {loading:fileEdits.loading, editable:fileEdits.editable, missing:!!draftRead?.missing, failed:m.weekDraft?.status === 'failed', row:draftRead?.row ?? null,
    rows:discussRows, lines:discussLines(discussRows)};
  // WEEKLY-한흐름확정 ⑤ 남은 부분: 손으로 더한 줄(5. 주요 일정·참고 [+ 추가] — weekly-hand-lines.js 가 그리고 씀).
  const handModel = {loading:fileEdits.loading, editable:fileEdits.editable, missing:!!draftRead?.missing, failed:m.weekDraft?.status === 'failed', row:draftRead?.row ?? null,
    calendar:handRows(hand, 'calendar'), notes:handRows(hand, 'notes'), tables:handTables(hand)}; // tables = 2) 세부 내용 회의 결과 표(WEEKLY-세부내용표)
  // 주간보고 기억 목록(맨 아래 접힘): 일정 이름·일정 빼기(내 프로필 칸) + 회의 종류 빼기 전체(지금은 그 주에 걸린 것만 보이던 것).
  const remembered = {ready:memory?.status === 'ok', entries:memory?.status === 'ok' ? memory.list : [], kinds:kinds?.status === 'ok' ? kinds.list : null, today};
  // 1. 요청사항 › 1) 임원 배정 요청: the week's saved rows (weekly-exec-requests.js readExecRequests → {missing, row}).
  const requests = part('requests', () => {
    const read = ok(m, 'execRequests');
    return {missing:!!read?.missing, row:read?.row ?? null, items:sortItems(read?.row?.items ?? [])};
  });

  const notes = {
    // DAY-열고닫기: '내일의 나에게:' 머리말 줄은 한 일이 아니라 주간 정리 재료에서 뺀다(줄 거르기 한 곳 — day-plan-model.mjs withoutNoteLines).
    lines:part('lines', () => ({items:perDay('lines', (read, day) => withoutNoteLines(workLines(read?.get?.(day))))})),
    // HOME-줄누르기 ⑦: 끝낸 할 일·할 일 예정 줄은 누르면 그 할 일 수정 창(업무일지 하루 할 일 줄과 같은 열기). 글은 그대로.
    tasks:part('tasks', () => ({items:perDayTasks((read, day) => tasksOn(read, day)),
      ...(days[0] < doneCoverFrom(doneDays, today) ? {note:`Google 할 일은 최근 ${doneDays}일 안에 끝낸 것만 모여요.`} : {})})),
    // 할 일 예정 by due day in this week (the server sends overdue and up to 6 days ahead only).
    due:part('due', () => ({items:perDayTasks((read, day) => pendingOn(read, day)),
      ...(days[6] > pendingCoverTo(today) ? {note:`할 일 예정은 오늘부터 ${PENDING_DAYS}일 안 마감만 모여요.`} : {})})),
    // 조직 칸·프로젝트 줄로 간 자료는 여기서 뺀다(두 번 안 보이게). 회의자료·연결 없는 자료는 그대로.
    // WEEKLY-자료날짜: 이 목록은 올린 날(created_at) 기준 그대로다(자료 날짜가 그 주 밖인 자료도 여기엔 남음 — 자료는 지우지 않는다).
    // 자료 날짜가 올린 날과 다르면 줄 끝에 자료 날짜(documentLine).
    docs:part('docs', () => ({items:perDay('documents', (read, day) => read.filter(doc => !files.placed.has(doc?.id) && seoulDay(doc?.created_at) === day).map(documentLine))})),
    shares:part('shares', () => ({items:perDay('sharePages', (read, day) => read.filter(page => seoulDay(page?.updated_at) === day).map(page => (mirrorHidden('share_page', page?.id) ? '잠김' : sharePageLine(page))))})),
    memos:part('memos', () => ({items:perDay('basket', (read, day) => journalMemosOn(read, day))})),
  };
  // overlap: checking = 겹침 확인 중(그동안은 아무것도 빼지 않는다), count = 이번 주에 뺀 줄 수.
  const overlap = {checking:m.overlaps?.status === 'loading', count:dropped.summary.length + dropped.orgs.length};
  // 겹침 확인 재료(journal.js가 AI에 물을 짝을 고를 때만 쓴다): 이 주에 보이는 줄의 참조와, 서로 이어질 만한지 보는 글·곳.
  const target = (kind, id) => id ? {kind, id} : null;
  const overlapSource = {refs:[...shownRefs], meetings:(rawMeetings.items || []).filter(i => i.ref).map(i => ({ref:i.ref, day:i.day, title:i.text, targets:i.targets})),
    records:[...rawRecords.map(r => ({ref:r.ref, day:r.day, text:r.text, title:'', target:target('project', r.id)})),
      ...rawOrg.map(r => ({ref:r.ref, day:r.day, text:r.text, title:'', target:target('organization', r.open?.org)}))].filter(r => r.ref)};
  // ORG-기록하나로 O-6: 조직 참고 캘린더 '캘린더 추천'(orgRefs)은 지웠다 — 그 캘린더 일정은 조직보고 창의 일정 줄로 보인다(record-window-view.js).
  return {start, days, requests, summary, meetings, orgs, calendar, calendarView, calendarDrops:drops, hq, discuss, hand:handModel, notes, remembered, fileEdits, overlap, overlapSource};
}
const seoulDay = value => value && Number.isFinite(Date.parse(value)) ? seoulDateKey(value) : '';

// WEEKLY-자료요약: 그 주 자료의 자리(weekly-file-lines.mjs placeFiles). 조직 이름은 조직 읽기(orgUpdates.orgs·mine), 프로젝트는 트리에서.
// 그 칸에 이미 보이는 바구니 업데이트의 첨부 파일 id(조직·프로젝트별)도 모은다('비슷한 기록 있음' 판단). 읽지 못한 재료가 있으면
// 그 자료는 지금처럼 '참고'에 남는다(어느 경우에도 빠지지 않음).
function weekFiles(m, days) {
  const docs = ok(m, 'documents') || [], updates = ok(m, 'orgUpdates'), tree = ok(m, 'catalog'), basket = ok(m, 'basket');
  const names = new Map((updates?.orgs || []).map(org => [String(org.id).toLowerCase(), String(org.name || '').trim() || word('조직')]));
  const projects = new Map((Array.isArray(tree) ? tree : []).map(({project}) => [String(project?.id), String(project?.name || '').trim() || word('이름 없는 사업영역')]));
  // WEEKLY-자료날짜(10/31 요청함): 그 주 후보 = 자료 날짜(document_date)가 그 주인 자료. 자료 날짜가 비었을 때만 올린 날로 본다.
  // 작년 성명을 이번 주에 올리면 자료 날짜가 작년이라 이번 주 조직 칸·사업영역 줄 후보에 들지 않는다('참고 › 자료실 새 자료'에는 남음).
  const week = docs.filter(doc => days.includes(docDay(doc)));
  const placed = placeFiles(week, {orgs:{names, mine:updates?.mine instanceof Set ? new Set([...updates.mine].map(id => String(id).toLowerCase())) : null}, projects});
  const attachedOrgs = new Map(), attachedProjects = new Map();
  const put = (map, id, file) => { if (!id || !file) return; const key = String(id); if (!map.has(key)) map.set(key, new Set()); map.get(key).add(String(file)); };
  const byFile = new Map((basket?.docs || []).map(doc => [doc.file_id, doc]));
  for (const memo of basket?.notes || []) {
    if (!days.includes(seoulDay(memo?.occurred_at))) continue;
    const files = (Array.isArray(memo.attachments) ? memo.attachments : []).map(f => String(f?.drive_file_id || '')).filter(Boolean);
    if (!files.length) continue;
    const links = (basket.links || []).filter(link => link.note_id === memo.id && link.status === 'confirmed');
    const orgIds = new Set([...links.map(l => l.organization_id), ...files.map(f => byFile.get(f)?.organization_id)].filter(Boolean).map(id => String(id).toLowerCase()));
    const projectIds = new Set([...links.filter(l => !l.organization_id).map(l => l.project_id), ...files.map(f => byFile.get(f)?.project_id)].filter(Boolean).map(String));
    for (const file of files) { for (const id of orgIds) put(attachedOrgs, id, file); for (const id of projectIds) put(attachedProjects, id, file); }
  }
  // 같은 지문으로 합쳐 줄이 안 된 자료도 '참고'에 다시 나오지 않게 지문으로 같이 뺀다.
  const placedHashes = new Set([...placed.orgs, ...placed.projects].map(p => p.doc.brief?.hash).filter(Boolean));
  const placedIds = new Set([...placed.orgs, ...placed.projects].map(p => p.doc.id));
  for (const doc of week) if (!doc.meeting_id && doc.brief?.hash && placedHashes.has(doc.brief.hash)) placedIds.add(doc.id);
  return {orgs:placed.orgs, projects:placed.projects, placed:placedIds, attachedOrgs, attachedProjects};
}


// ---- [주간보고 초안 복사] (2026-10-21 사용자 승인: 날짜순이 아니라 양식 순서) ----
// The same grouping as the tab, as text in the form's order: 1. 요청사항 → 2. 사업 → 4. 산하 조직 → 5. 주요 일정 → 참고. A part
// that is still loading or failed says so in its place, and the end names what could not be read.
const LABELS = Object.freeze({requests:word('임원 배정 요청'), summary:word('사업영역 기록'), meetings:'회의·활동 결과', orgs:word('조직 소식'), calendar:'달력 일정', lines:'한 줄'});
// model.titles = 화면 제목(weekly-screen-titles.mjs screenTitles — '내 양식' 글 그대로, ⑤-3b). 없으면 부르는 쪽이 복사하지 않는다.
export function weeklyReportText(model) {
  const T = model.titles;
  if (!T) throw new Error('양식 제목(titles)이 없음');
  const {days} = model, out = [`주간 보고 ${shortDay(days[0])} ~ ${shortDay(days[6])}`, `■ 일시 : ${reportDateText(model.start)}`, ''];
  const item = (i, text = i.text) => `- ${shortDay(i.day)} ${requestPrefix(i.requests)}${text}`;
  const gap = (part, key) => part.loading ? '(불러오는 중)' : !part.failed?.length ? '' : part.failed.length < WEEKLY_SOURCES[key].length ? '(일부를 불러오지 못함)' : '(불러오지 못함)';
  const missing = [];
  const note = (key, part, label = LABELS[key]) => { const g = gap(part, key); if (g) { out.push(g); if (!part.loading) missing.push(label); } return !!part.loading || (part.failed?.length || 0) >= WEEKLY_SOURCES[key].length; };
  out.push(T.requests, `${T.ask} (${EXEC_HEAD.join(' | ')})`);
  // The saved rows in the form's order and cells; the carried mark is not copied.
  const r = model.requests;
  if (!note('requests', r)) { for (const i of r.items) out.push(requestLine(i)); if (!r.items.length) out.push(r.missing ? '(요청 표 저장 칸 준비 전)' : '(요청 없음)'); }
  // WEEKLY-주요일정칸: 2) 주요 일정은 [주간 정리] 수기 표 줄('- 11.6.(금) 13:00 / 내용 / 장소', 한글 파일과 같은 줄).
  const hqLinesNow = model.hq?.lines ?? [];
  // WEEKLY-주요일정기준 ③: 옛 안내 문구는 없앴다(기준은 weekly-major-schedule.mjs 한 곳 — 제안이 그 기준으로 뜬다).
  if (hqLinesNow.length) out.push(T.hq, ...hqLinesNow, '');
  else out.push(`${T.hq}: (비워 둠)`, '');
  // S46-27: 3) 상집 논의 요청('- 안건 — 설명 (관련 조직)', 한글 파일과 같은 줄). 없으면 (비워 둠).
  const discussNow = model.discuss?.lines ?? [];
  if (discussNow.length) out.splice(out.length - 1, 1, T.discuss, ...discussNow, '');
  else out.splice(out.length - 1, 1, `${T.discuss}: (비워 둠)`, '');
  out.push(T.work, T.summary);
  const s = model.summary;
  if (!note('summary', s)) {
    for (const area of s.areas) { out.push(`◦ ${area.name}`); for (const row of area.rows) for (const i of row.items) out.push(item(i, summaryLine(i))); }
    for (const other of s.others) { out.push(`◦ ${s.ordered ? word('사업영역 밖 · ') : ''}${other.name}`); for (const i of other.items) out.push(item(i)); }
    if (!s.count && !s.failed.some(k => k !== 'catalog')) out.push(word('(이 주 사업영역 기록 없음)'));
  }
  out.push(T.details);
  if (model.detailTables) { const lines = copyLines(model.hand?.tables); out.push(...(lines.length ? lines : ['(비워 둠)'])); } // WEEKLY-세부내용표: 화면 표 그대로
  else if (!note('meetings', model.meetings)) { for (const i of model.meetings.items) out.push(i.day ? item(i) : `- ${i.text}`); if (!model.meetings.items.length) out.push('(이 주 회의·활동 없음)'); }
  out.push('', T.orgs, T.orgSummary);
  // WEEKLY-메뉴짝짓기 P6: 주별 조직보고 표를 읽었으면 내 담당조직마다 넣은 줄(model.orgLines: 조직 id → '- 11.2. 글' 줄들), 아니면 예전처럼 이 주 기록.
  if (model.orgLines) {
    const mineIds = new Set((model.orgs?.mine ?? []).map(o => o.id));
    for (const o of model.orgs?.mine ?? []) { out.push(`◦ ${o.name}`); out.push(...(model.orgLines.get(o.id) ?? [])); }
    // 내 담당조직 표 밖 묶음(미분류·그 외)은 예전처럼 그 주 기록.
    for (const section of model.orgs?.sections ?? []) {
      if (section.id && mineIds.has(section.id)) continue;
      if (!section.items?.length) continue;
      out.push(`◦ ${section.name}`);
      for (const i of section.items) out.push(item(i));
    }
    if (!(model.orgs?.mine ?? []).length && !(model.orgs?.sections ?? []).length) out.push(word('(담당조직 없음)'));
  } else if (!note('orgs', model.orgs)) {
    for (const section of model.orgs.sections) {
      out.push(`◦ ${section.name}`);
      for (const i of section.items) out.push(item(i));
    }
    if (!model.orgs.sections.length) out.push(word('(이 주 조직 소식 없음)'));
  }
  const c = model.calendarView ?? model.calendar;
  out.push('', `${T.calendar} (${c.days?.length ? `${shortDay(c.days[0])} ~ ${shortDay(c.days.at(-1))}` : '다음 주 월요일부터 2주'})`);
  if (!note('calendar', c)) {
    for (const row of c.rows) for (const i of row.items) out.push(`- ${row.label} ${i.what}`);
    if (!c.rows.length) out.push('(이 2주 달력 일정 없음)');
    const off = vacationLine(c.vacations); if (off) out.push(off);
  }
  out.push('', '참고');
  for (const [key, label] of NOTE_PARTS) {
    const part = model.notes[key];
    if (part.loading || part.failed?.length) { out.push(`◦ ${label}`); out.push(gap(part, key)); if (!part.loading) missing.push(label); continue; }
    if (!part.items.length && !part.note) continue;
    out.push(`◦ ${label}`);
    for (const i of part.items) out.push(item(i));
    if (part.note) out.push(`※ ${part.note}`);
  }
  if (model.hand?.notes?.length) { out.push(`◦ ${HAND_NOTES_LABEL}`); for (const r of model.hand.notes) out.push(`- ${r.text}`); }
  out.push('');
  if (missing.length) out.push(`※ ${[...new Set(missing)].join(', ')}은(는) 불러오지 못해 빠졌어요.`);
  const capped = [...[['summary', LABELS.summary], ['orgs', LABELS.orgs], ['meetings', LABELS.meetings]].map(([k, l]) => [model[k], l]), ...NOTE_PARTS.map(([k, l]) => [model.notes[k], l])]
    .filter(([part]) => part?.capped).map(([, l]) => l);
  if (capped.length) out.push(`※ ${capped.join(', ')}은(는) 이 주에 ${WEEK_READ_CAP}개가 넘어 앞의 ${WEEK_READ_CAP}개만 모였어요.`);
  return out.join('\n').replace(/\n+$/, '') + '\n';
}

// ---- screen (called by journal.js only) ----
export const FILE_TAG = '자료';
export const HAND_NOTES_LABEL = '내 메모';
export const NOTE_PARTS = Object.freeze([['lines', '한 줄'], ['tasks', '끝낸 할 일'], ['due', '할 일 예정'], ['docs', '업무 자료 새 자료'], ['shares', '공유 페이지'], ['memos', '잊지 말기']]);
// 1. 2) 주요 일정: 기준은 weekly-major-schedule.mjs 한 곳(WEEKLY-주요일정기준, 사용자 11/01 확정). 화면 안내 문구는 두지 않는다 — 적는 칸·기준 제안은
// 수기 표(weekly-hq-schedule.js)가 그린다.
// 머리 줄은 날짜 범위만(사용자 11/29 06:46 "· 다음 주 월요일부터 2주 문구는 불필요", weekly-tidy.md ⑤ A-3). 한글 파일 글은 따로(scheduleForm).
const rangeTitle = calendar => daySpan(calendar.days[0], calendar.days.at(-1));
// orgUi (journal.js keeps it): 4. 산하 조직 현황 화면 상태(P6부터 AI 요약 칸 없음).
// execUi (WEEKLY-임원요청정리, journal.js keeps it): {editing:null | 'new' | row id, draft:{day, until, time, what, place, who},
// status, error, invalid (field name), saving}.
export const EXEC_FIELDS = Object.freeze([['day', '일', 'date'], ['until', '끝 날(여러 날이면)', 'date'], ['time', '시간', 'text'], ['what', '내용', 'text'], ['place', '장소', 'text'], ['who', '참석 요청', 'text']]);
// fileUi (WEEKLY-자료요약 화면 ②, journal.js keeps it): {editing:자료 id | null, value, saving, status, error}.
export const FILE_EDIT_MAX = 200;
// 방금 [빼기]한 자료 줄 id(탭 메모리뿐) — 그 줄 자리에만 [되돌리기]를 보인다.
let lastFileDrop = '';
// only = 'calendar': 5. 주요 일정 칸만 새로 그려 그 자리에 바꿔 끼운다(줄 [수정] 칸 열기·닫기·저장됨 — 위쪽 칸은 건드리지 않아 화면이 움직이지 않음, S67-30).
// only = 'ask': 1. 1) 임원 배정 요청 칸만 같은 방식으로(S67-31).
// 그 칸이 아직 없으면 전체를 그린다. 돌려주는 값: 일부만 그렸으면 true.
export function renderWeekly(host, model, esc, orgUi = {}, execUi = {}, memoryUi = {}, fileUi = {}, {only = ''} = {}) {
  const doc = host.ownerDocument;
  const el = (tag, cls, text) => { const node = doc.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
  const muted = text => el('p', 'journal-muted', text);
  // 을/를: 이름 끝 받침으로(task-inline.js objectParticle과 같은 규칙. 이 파일은 node 시험에서도 읽혀 화면 모듈을 부르지 않는다).
  const objectParticle = name => { const code = String(name).charCodeAt(String(name).length - 1); return code >= 0xAC00 && code <= 0xD7A3 ? ((code - 0xAC00) % 28 ? '을' : '를') : '을(를)'; };
  const dayTag = day => el('span', 'journal-weekly-day', shortDay(day));
  const itemList = (items, inTable = false, line = item => item.text) => {
    const list = el('ul', 'journal-weekly-list');
    for (const item of items) {
      const li = el('li');
      li.append(dayTag(item.day));
      if (item.requests?.length) li.insertAdjacentHTML('beforeend', requestTagsHtml(item.requests, esc));
      if (item.label && (item.issue || !inTable)) li.append(el('span', 'journal-weekly-label', `${item.label}: `));
      if (item.file) fileLine(li, item, line(item));
      else if (item.taskId) { const b = el('button', 'journal-weekly-open', line(item)); b.type = 'button'; b.dataset.journalWeeklyTask = item.taskId; b.setAttribute('aria-label', `${line(item)} (할 일 열기)`); li.append(b); }
      else li.append(doc.createTextNode(line(item)));
      list.append(li);
    }
    return list;
  };
  // WEEKLY-자료요약: 자료 줄은 작은 '자료' 꼬리표(화면에만, Q5 ①) + 누르면 자료실의 그 자료가 열리는 글. 비슷한 기록이 있으면 작게 표시만.
  // 화면 ②: 줄 끝 작은 ⋯ 안에 [고치기]·[빼기](그 주 임시저장 칸이 있을 때만).
  // S53-1 WEEKLY-고침표시빼기: 고친 줄에 '고침' 꼬리표를 달지 않는다(줄 높이·자리가 들쭉날쭉). 원래 줄은 [고치기] 칸 위 '원래: …'와 [원래대로].
  const fe = model.fileEdits ?? {}, canEdit = !!fe.editable && !fileUi.saving;
  function fileLine(li, item, text) {
    li.dataset.journalWeeklyFile = item.file.id;
    const tag = el('span', 'journal-file-tag', FILE_TAG); tag.dataset.journalFileTag = ''; li.append(tag, ' ');
    if (fileUi.editing === item.file.id) { li.append(fileEditForm(item)); return; }
    const open = el('button', 'journal-file-open', text); open.type = 'button'; open.dataset.journalWeeklyFileOpen = item.file.id;
    open.setAttribute('aria-label', `${text} (업무 자료에서 열기)`); li.append(open);
    if (item.file.same > 1) { const n = el('span', 'journal-file-note', `같은 파일 ${item.file.same}번`); n.dataset.journalFileSame = ''; li.append(' ', n); }
    if (item.file.verdict === 'similar') { const n = el('span', 'journal-file-note', '비슷한 기록 있음'); n.dataset.journalFileSimilar = ''; li.append(' ', n); }
    if (item.file.kept) { const n = el('span', 'journal-file-note', '넣음'); n.dataset.journalFileKept = ''; li.append(' ', n); }
    if (!fe.editable || item.file.dropped || (item.file.verdict === 'same' && !item.file.kept)) return;
    const items = [{text:'수정', data:{journalFileEdit:item.file.id}, disabled:!canEdit},
      {text:'빼기', data:{journalFileDrop:item.file.id}, disabled:!canEdit, aria:`이번 주 보고에서 빼기: ${text}`, danger:true, onClick:() => { lastFileDrop = item.file.id; }}];
    // S48-49 A: '기록과 같아 뺀 자료' 접힘이 없어져 [다시 접기]도 두지 않는다(접으면 화면에서 되돌릴 자리가 없음).
    li.append(' ', rowMore(doc, {label:`${text} 자료 줄 수정·빼기`, data:{journalFileMore:item.file.id}, items}));
  }
  // [고치기]: 그 줄 자리의 한 줄 칸 + [저장][취소]([원래대로]는 고친 줄일 때). Enter 저장·Escape 취소는 journal.js.
  function fileEditForm(item) {
    const box = el('span', 'journal-file-edit'); box.dataset.journalFileEditRow = item.file.id;
    const input = lineField(doc, {value: fileUi.value ?? item.text, maxLength: FILE_EDIT_MAX}); input.dataset.journalFileEditInput = item.file.id;
    input.setAttribute('aria-label', '자료 줄 수정(이번 주 보고 글만)'); input.disabled = !!fileUi.saving;
    const save = el('button', 'mini primary', '저장'); save.type = 'button'; save.dataset.journalFileEditSave = item.file.id; save.disabled = !!fileUi.saving;
    const cancel = el('button', 'row-act', '취소'); cancel.type = 'button'; cancel.dataset.journalFileEditCancel = item.file.id; cancel.disabled = !!fileUi.saving;
    if (item.file.edited) { const origin = el('span', 'journal-muted journal-hwpx-origin', `원래: ${item.file.original}`); origin.dataset.journalFileOrigin = ''; box.append(origin, ' '); }
    box.append(input, ' ');
    if (item.file.edited) { const reset = el('button', 'mini', '되돌리기'); reset.type = 'button'; reset.dataset.journalFileEditReset = item.file.id; reset.disabled = !!fileUi.saving; box.append(reset); }
    box.append(cancel, save); // UI-저장자리: [취소] 왼쪽, [저장] 맨 오른쪽
    return box;
  }
  // S48-49 A(사용자 11/03 "자동 처리 안내 빼기"): '기록과 같아 뺀 자료 n [넣기]'·'겹쳐서 n건 뺐어요 [되살리기]' 접힘은 화면에서 없앴다.
  // 데이터(자료 줄 file.verdict·kept, 겹침 판정 표, draft.dropped)는 그대로 — 기록과 같은 자료·겹친 줄은 조용히 빠진다.
  // WEEKLY-뺀목록삭제(S48-3b): [빼기]한 자료 줄('뺀 자료' 접힘)은 두지 않는다 — 데이터(draft.docs)는 그대로. 방금 뺀 줄 하나만 그 자리에
  // '자료 줄을 뺐어요 [되돌리기]'(누르기 처리는 journal.js 의 기존 data-journal-file-undrop).
  const justDropped = items => {
    const item = (items ?? []).find(i => i.file?.id === lastFileDrop);
    if (!item) return null;
    const p = el('p', 'journal-line-status'); p.dataset.journalFileDropUndo = item.file.id; p.setAttribute('role', 'status');
    const b = el('button', 'mini', '되돌리기'); b.type = 'button'; b.dataset.journalFileUndrop = item.file.id; b.disabled = !canEdit;
    b.setAttribute('aria-label', `다시 넣기: ${item.text}`); b.addEventListener('click', () => { lastFileDrop = ''; });
    p.append('자료 줄을 뺐어요 ', b);
    return p;
  };
  const droppedFiles = justDropped;
  // A part's own loading / failure line ([다시 시도] reads only what failed); the other parts are unaffected.
  const status = (box, part, label) => {
    if (part.loading) { box.insertAdjacentHTML('beforeend', waitHtml({rows:2})); return true; }
    if (part.failed?.length) {
      // UI-전수디자인점검 F24: 하루 칸과 같은 공용 실패 한 줄(.wait-fail, 안에 작은 [다시]), 조사는 이름 끝 받침으로.
      const note = el('p', 'wait-fail journal-failed', `${label}${part.failed.length < WEEKLY_SOURCES[part.key].length ? ' 일부를' : objectParticle(label)} 불러오지 못했어요. `);
      note.dataset.journalFailed = ''; note.setAttribute('role', 'alert');
      const retry = el('button', 'wait-retry', '다시'); retry.type = 'button'; retry.dataset.journalWeeklyRetry = part.failed.join(' ');
      note.append(retry); box.dataset.failed = ''; box.append(note);
    }
    if (part.capped) box.append(muted(`이 주에 ${WEEK_READ_CAP}개가 넘어 앞의 ${WEEK_READ_CAP}개만 모였어요.`));
    return false;
  };
  // 절 제목 = '내 양식' 글(model.titles, ⑤-3b). 양식을 아직 못 읽었으면 제목은 비고(aria-busy) 읽히면 다시 그려진다.
  const T = model.titles ?? null, title = key => T?.[key] ?? '';
  const heading = (level, cls, text) => { const h = el(level, cls, text); if (!text) h.setAttribute('aria-busy', 'true'); return h; };
  // WEEKLY-일정머리줄(weekly-tidy.md ⑤ A3 '굵은 글자 없음'): 제목이 날짜 범위인 묶음(range)은 1) 제목 단계가 아니라 흐린 보통 굵기 작은 글자 — 모양은 journal.css .journal-weekly-range 한 곳.
  const block = (key, title, level = 'h5', add = false, range = false) => { const box = el('section', add ? 'journal-weekly-part journal-part-has-add' : 'journal-weekly-part'); box.dataset.journalWeekly = key; box.append(heading(level, range ? 'journal-weekly-sub journal-weekly-range' : 'journal-weekly-sub', title)); return box; };
  const chapter = (key, title) => { const box = el('section', 'journal-weekly-chapter'); box.dataset.journalWeeklyChapter = key; box.append(heading('h4', 'journal-heading', title)); return box; };
  const empty = (text = '없음') => emptyEl(text, {attrs: 'data-journal-weekly-empty'});

  // 묶음 안 원래 기록 마디를 접힌 한 줄로 옮긴다(실패 줄·제목 줄 오른쪽 버튼·그 결과 줄은 밖에 둔다).
  const foldRecords = (box, key, label, count) => {
    const keep = n => n.matches('h5, h4, .wait-fail, .journal-part-add, .journal-org-ai-status');
    const kids = [...box.children].filter(n => !keep(n));
    const slot = flowSlot(key);
    const after = [...box.children].filter(keep).at(-1);
    if (after) after.after(slot); else box.prepend(slot);
    if (kids.length) slot.after(recordsFold(key, label, count, kids));
  };
  // ■ 일시: the report day (상집 보고일), the same date the .hwpx and the draft write.
  // WEEKLY-한흐름확정 ②: 맨 위 한 줄(■ 일시 · 이름 · 바탕 · 임시저장 ⋯)은 journal-hwpx.js 가 그린 마디를 journal.js 가 이 자리에 붙인다.
  // S67-30: 다른 모듈이 채우는 자리(보고서 칸·표 자리·맨 위 줄·확정 줄)는 다시 그릴 때 그 마디를 그대로 다시 쓴다. 빈 자리로 바꿨다가
  // 다시 채우는 사이에 화면 높이가 줄면 브라우저가 스크롤을 끌어올려(5. 주요 일정 [수정] 뒤 화면이 위로 튐) 자리를 비우지 않는다. 채우기는 지금처럼 각 모듈 하나.
  //   새 자리를 만들어 두고, 새 판을 붙인 바로 그 자리에서 옛 마디로 바꿔 끼운다(그 사이에 화면을 다시 재는 일이 없게).
  const slots = [];
  const slotEl = (cls, attr, value = '') => { const d = el('div', cls); d.setAttribute(attr, value); slots.push([d, attr, value]); return d; };
  const keepSlots = (inside = null) => {
    const pairs = slots.filter(([d]) => !inside || inside.contains(d)).map(([d, attr, value]) => [d, host.querySelector?.(`[${attr}="${value}"]`)]).filter(([d, old]) => old && old.tagName === 'DIV' && old !== d);
    return () => { for (const [d, old] of pairs) d.replaceWith(old); };
  };
  const when = slotEl('weekly-flow-top', 'data-weekly-flow-top');
  // 보고서 칸 줄 자리(그리기는 weekly-flow-cells.js 하나, journal.js 가 부름). node 시험에서는 빈 자리.
  const flowSlot = section => slotEl('weekly-flow-cells', 'data-weekly-flow-cells', section);
  // 칸 밖 원래 기록(이번 주 기록·자료)은 칸 아래 접힌 한 줄 — 제안은 칸마다 보인다.
  const recordsFold = (key, label, count, nodes) => {
    const box = el('details', 'journal-org-raw weekly-flow-records'); box.dataset.journalWeeklyRecords = key;
    box.open = !!host.querySelector?.(`[data-journal-weekly-records="${key}"]`)?.open;
    box.append(el('summary', null, `${label} ${count}건`), ...nodes); return box;
  };
  // 1. 요청사항: 1) the week's request rows (일 | 시간/내용/장소 | 참석 요청), each with a small ⋯ at the line end ([고치기]·[지우기]);
  // a small [+ 추가] on the heading line opens the same edit row (WEEKLY-화면디자인정리 11/01). 2)·3) the same shape.
  const one = chapter('requests', title('requests'));
  const ask = block('ask', title('ask'), 'h5', true);
  if (!status(ask, model.requests, '요청 표') && !model.requests.failed.length) ask.append(...execRequestsPart(doc, model, execUi, 'weekly'));
  const hq = block('hq-schedule', title('hq'), 'h5', true);
  // 수기 표 자리: 그리기는 weekly-hq-schedule.js 하나가 맡는다(journal.js가 이 자리에 붙임). node 시험에서는 빈 자리.
  const hqSlot = slotEl('journal-hq-slot journal-part-slot', 'data-journal-weekly-hq-slot');
  hq.append(hqSlot);
  // S46-27 3) 상집 논의 요청: 그리기는 weekly-discuss-table.js 하나(journal.js가 이 자리에 붙임).
  const discuss = block('discuss', title('discuss'), 'h5', true);
  const discussSlot = slotEl('journal-discuss-slot journal-part-slot', 'data-journal-weekly-discuss-slot');
  discuss.append(discussSlot);
  one.append(ask, hq, discuss);

  // 2. 기본·영역·의제 사업
  const two = chapter('business', title('work'));
  const summary = block('summary', title('summary'));
  const s = model.summary;
  if (!status(summary, s, word('사업영역 기록'))) {
    // UI-기다림표시통일 2차: 겹친 기록을 확인하는 동안은 글자 없이 가는 줄(wait-state.js).
    if (model.overlap?.checking) { const p = el('div'); p.innerHTML = waitHtml({rows: 1}); p.dataset.journalOverlapChecking = ''; summary.append(p); }
    if (s.failed.includes('catalog')) summary.append(muted(word('사업영역 순서를 불러오지 못해 사업영역 이름별로 보여요.')));
    if (s.areas.length) {
      const table = el('table', 'journal-weekly-table');
      table.className += ' journal-weekly-summary';
      table.innerHTML = word('<thead><tr><th scope="col">사업영역</th><th scope="col">세부 과제</th><th scope="col">진행 상황 및 이후 계획</th></tr></thead>');
      const body = el('tbody');
      for (const area of s.areas) area.rows.forEach((row, index) => {
        const tr = el('tr'); tr.dataset.journalArea = area.name; tr.dataset.journalTask = row.task?.name || '';
        if (!index) { const th = el('th', 'journal-weekly-area', area.name); th.scope = 'rowgroup'; th.rowSpan = area.rows.length; tr.append(th); }
        tr.append(el('td', 'journal-weekly-task', row.task?.name || '—'));
        const cell = el('td', 'journal-weekly-progress'); cell.append(itemList(row.items, true));
        const gone = droppedFiles(row.dropped); if (gone) cell.append(gone);
        tr.append(cell);
        body.append(tr);
      });
      table.append(body); summary.append(table);
    }
    if (s.others.length) {
      const rest = el('div', 'journal-weekly-others'); rest.dataset.journalWeeklyOthers = '';
      if (s.ordered) rest.append(el('p', 'journal-org-name', word('사업영역 밖 기록(보관·삭제된 사업영역 등)')));
      for (const section of s.others) {
        const part = el('div', 'journal-org'); part.dataset.journalOrg = section.name;
        part.append(el('p', 'journal-org-name', section.name), itemList(section.items));
        const gone = droppedFiles(section.dropped); if (gone) part.append(gone);
        rest.append(part);
      }
      summary.append(rest);
    }
    if (!s.count && !s.failed.some(k => k !== 'catalog')) summary.append(empty());
    // WEEKLY-한흐름확정 ③: '이 주 기록 없는 사업영역: …' 한 줄은 없앴다 — 기록 없는 사업영역도 위 보고서 칸에 지난주 줄 그대로 칸이 있다.
  }
  foldRecords(summary, 'summary', '이번 주 기록', s.count ?? 0);
  // WEEKLY-사업영역세부줄(빠짐1, 사용자 11/02 결정 '넣는다'): 줄마다 ⋯ [고치기]·[빼기](+ 이 종류 늘 빼기), 묶음 제목 줄 오른쪽 [+ 추가].
  // 목록·고치기 칸 그리기는 weekly-detail-lines.js 하나(journal.js가 이 자리에 붙임) — 여기서는 자리와 불러오기·실패 줄만. node 시험에서는 빈 자리.
  // WEEKLY-뺀목록삭제(빠짐2): 이 주에 빠진 회의 종류 목록과 되살리기 버튼은 화면·코드에서 없앴다(뺀 종류는 조용히 빠짐, 서버 목록은 그대로).
  const meet = block('meetings', title('details'), 'h5', true);
  // WEEKLY-세부내용표: 전환 주부터는 회의 결과 표 자리(weekly-detail-tables.js) — 표는 그 주 임시저장이라 회의 읽기와 따로 늘 자리를 둔다(회의를 못 읽으면 실패 줄 + 표, 제안만 없음).
  if (model.detailTables) { if (model.meetings.failed?.length) status(meet, model.meetings, '회의·활동'); meet.append(slotEl('journal-detail-slot journal-part-slot', 'data-journal-weekly-detail-slot')); }
  else if (!status(meet, model.meetings, '회의·활동 결과') && !model.meetings.failed.length) {
    const detailSlot = slotEl('journal-detail-slot journal-part-slot', 'data-journal-weekly-detail-slot');
    meet.append(detailSlot);
  }
  two.append(summary, meet);

  // 4. 산하 조직 현황 (the form has no 3절 for one person's report — 투쟁 사업 is the team's)
  const four = chapter('orgs', title('orgs'));
  const orgs = block('orgs', title('orgSummary'), 'h5', true);
  if (!status(orgs, model.orgs, word('조직 소식'))) {
    const o = model.orgs, can = !o.failed.includes('orgUpdates');
    for (const section of o.sections || []) {
      const part = el('div', 'journal-org'); part.dataset.journalOrg = section.name;
      part.append(el('p', 'journal-org-name', section.name));
      part.append(itemList(section.items));
      const gone = droppedFiles(section.dropped); if (gone) part.append(gone);
      // ORG-기록하나로 O-6(설계 record-one.md 2-9 끝): 조직 참고 캘린더 '캘린더 추천' 줄·[넣기]는 지웠다 — 조직보고 창의 일정 줄이 대신한다.
      orgs.append(part);
    }
    if (!o.sections.length && !o.failed.length) orgs.append(empty());
  }
  foldRecords(orgs, 'orgs', word('조직 소식'), (model.orgs.sections ?? []).reduce((n, x) => n + (x.items?.length ?? 0), 0));
  four.append(orgs);
  // 3. 투쟁 사업장 현황(WEEKLY-한흐름확정 ②: 한글 파일 상자에서 옮김) — 칸 줄만, 구성은 칸 ⋯.
  const three = chapter('sites', title('sites'));
  three.append(flowSlot('sites'));

  // 5. 주요 일정: the two weeks from the next Monday in the form's cells; vacations as one line under the table.
  const five = chapter('calendar', title('calendar'));
  const c = model.calendarView ?? model.calendar;
  const cal = block('calendar', c.days?.length ? rangeTitle(c) : '다음 주 월요일부터 2주', 'h5', true, true);
  // 손으로 더한 줄 자리([+ 추가]·고치기 칸 — weekly-hand-lines.js, journal.js가 붙임). node 시험에서는 빈 자리.
  const handSlot = slotEl('journal-hand-slot journal-part-slot', 'data-journal-hand-slot', 'calendar');
  if (!status(cal, c, '달력 일정') && !c.failed.length) {
    if (c.rows.length) {
      // WEEKLY-일정정돈 A(사용자 11/29 07:02 "주요 일정 목록 시안 이대로", weekly-tidy.md ⑤): 머리줄 없는 날짜별 묶음 — 왼쪽 고정 폭 칸에 흐린 날짜 한 번,
      //   오른쪽에 그날 일정들(줄마다 [시간] [내용 + '기억'] [⋮], 장소는 내용 아래 둘째 줄). 한글 파일 칸('시간 / 내용 / 장소' 한 줄)은 그대로(scheduleForm).
      const table = el('table', 'journal-weekly-table journal-weekly-schedule');
      table.setAttribute('aria-label', '주요 일정 — 날짜 · 시간 · 내용 · 장소');
      const body = el('tbody');
      // S52-31 WEEKLY-주요일정제자리고치기: 줄 ⋯ [고치기]를 누르면 그 줄 자리(일 칸 옆)에 고치기 칸(journal-hwpx.js 가 만든 마디, 아래 [취소][저장]). 한 번에 한 줄.
      const sv = model.scheduleView ?? null, editKey = sv?.edit?.key ?? '';
      for (const row of c.rows) row.items.forEach((item, index) => {
        const tr = el('tr'); tr.dataset.journalScheduleDay = row.day;
        // WEEKLY-주말칸색: 토·일 줄 날짜 칸은 연회색(한글 파일 표와 같은 판정 — weekly-hwpx/schedule.mjs isWeekendLabel).
        if (!index) { const th = el('th', `journal-weekly-area${isWeekendLabel(row.label) ? ' journal-weekend-day' : ''}`); const [d1, d2] = row.label.split('~'); th.append(d2 ? `${d1}~` : d1); if (d2) th.append(el('wbr'), d2); th.scope = 'rowgroup'; th.rowSpan = row.items.length; tr.append(th); }
        if (editKey && item.key === editKey && sv.edit.form) {
          tr.classList.add('journal-exec-edit-row'); tr.dataset.journalScheduleEditRow = item.key;
          const td = el('td'); td.colSpan = 2; td.append(sv.edit.form); tr.append(td); body.append(tr); return;
        }
        // 요청 4729: 직접 쓴 줄 [수정] 상자도 그 줄 자리에(칸 마디는 weekly-hand-lines.js 가 이 자리에 그린다).
        if (item.hand && item.hand === model.handEdit) {
          tr.classList.add('journal-exec-edit-row');
          const td = el('td'), at = el('div'); td.colSpan = 2; at.dataset.journalHandEditSlot = item.hand; td.append(at); tr.append(td); body.append(tr); return;
        }
        // HOME-줄누르기 ⑦: 칸의 글을 누르면 달력의 그 일정 수정 창(업무일지 그날 일정 줄과 같은 열기).
        // WEEKLY-일정정돈 A: 칸 안은 [시간] [내용(+ '기억' 작은 표시, 같은 줄 끝) / 장소(둘째 줄, '/' 없이)]. 보이는 값은 item.shown(고침·기억) → 달력 칸 그대로.
        const p = schedParts(item);
        const what = el('td', 'journal-weekly-what');
        const when = el('span', 'journal-sched-time', p.time || ''); when.dataset.journalScheduleTime = '';
        const main = el('span', 'journal-sched-main'), line = el('span', 'journal-sched-title');
        // WEEKLY-줄눌러고치기(이슈 3818): 줄(내용)을 누르면 그 자리에서 바로 고친다 — 줄 ⋯ [수정]과 같은 칸·같은 저장(journal.js 가 줄 빈 곳 누름도 같은 길로 보냄).
        //   달력의 그 일정을 여는 길은 줄 ⋯ [일정 열기]로 옮겼다(누르기가 고치기가 되었으므로). 키보드는 이 내용 단추 하나.
        if (p.title && (item.hand || item.key)) { const b = el('button', 'journal-weekly-open', p.title); b.type = 'button'; if (item.hand) b.dataset.journalHandFix = `calendar:${item.hand}`; else b.dataset.journalScheduleFix = item.key; b.setAttribute('aria-label', `수정: ${item.what}`); line.append(b); }
        else if (item.open?.id && !item.hand) { const b = el('button', 'journal-weekly-open', p.title); b.type = 'button'; b.dataset.journalWeeklyEvent = item.open.id; b.dataset.journalWeeklyCalendar = item.open.calendarId || 'primary'; b.setAttribute('aria-label', `${item.what} (일정 열기)`); line.append(b); }
        else line.append(p.title);
        if (item.hand) line.dataset.journalScheduleHand = ''; // 직접 쓴 줄(표시 글자는 두지 않는다 — 요청 4729)
        // S53-1 WEEKLY-고침표시빼기: 고친 줄은 '고침' 꼬리표 없이 고친 값만(줄 높이 가지런히). 원래 값은 줄 ⋯ [원래 값 보기]·[이번 주만 원래대로].
        if (item.edited) tr.dataset.journalScheduleEdited = '';
        else if (item.memo?.title && !item.hand) { const tag = el('span', 'journal-exec-carried', MEMORY_TAG); tag.title = `원래 제목: ${item.title}`; tag.dataset.journalScheduleMemory = ''; line.append(' ', tag); }
        main.append(line);
        if (p.place) { const where = el('span', 'journal-sched-place', p.place); where.dataset.journalSchedulePlace = ''; main.append(where); }
        const grid = el('div', 'journal-sched-line'); grid.append(when, main); what.append(grid);
        // WEEKLY-환류전칸 ⑤(요청함 11/01 01:20): 줄 끝 작은 ⋯ → [고치기](날짜·시간·제목·장소·참석 칸)·[빼기](이번 주 파일에서). 값은 한글 파일 칸 고치기와 같은 임시저장.
        //   ⋯ 는 줄 끝(참석자 칸 — 화면에서는 비어 있고 한글 파일에서 내 이름으로 채움) 오른쪽에 둔다.
        const owner = el('td', 'journal-weekly-owner');
        if (item.hand) owner.append(rowMore(doc, {label:`수정·삭제: ${item.what}`, data:{journalHandMore:`calendar:${item.hand}`}, items:[
          {text:'수정', data:{journalHandFix:`calendar:${item.hand}`}, aria:`수정: ${item.what}`},
          {text:'삭제', data:{journalHandDelete:`calendar:${item.hand}`}, danger:true, aria:`삭제: ${item.what}`}]}));
        // 고치는 줄이 열려 있으면 다른 줄 ⋯ 는 그리지 않는다(한 번에 한 줄). 기억한 이름으로 바뀐 줄·고친 줄은 ⋯ 에 [이번 주만 원래대로],
        // 고친 줄은 그 앞에 [원래 값 보기](표 아래 한 줄에 '원래: …').
        else if (item.key && !editKey) owner.append(rowMore(doc, {label:`일정 수정·빼기: ${item.what}`, data:{journalScheduleMore:''}, items:[
          {text:'수정', data:{journalScheduleFix:item.key}, aria:`일정 수정: ${item.what}`},
          ...(item.open?.id ? [{text:'일정 열기', data:{journalWeeklyEvent:item.open.id, journalWeeklyCalendar:item.open.calendarId || 'primary'}, aria:`일정 열기: ${item.what}`}] : []),
          ...(item.changed ? [{text:'원래 값 보기', data:{journalSchedulePeek:item.key}, aria:`원래 값 보기: ${item.what}`}] : []),
          ...(item.changed || (item.memo?.title && !item.edited) ? [{text:'이번 주만 되돌리기', data:{journalScheduleOrigin:item.key}, aria:`이번 주만 원래 값으로: ${item.title}`}] : []),
          {text:'빼기', data:{journalScheduleDrop:item.key}, danger:true, aria:`이번 주 보고에서 빼기: ${item.what}`}]}));
        tr.append(what, owner);
        body.append(tr);
      });
      table.append(body); cal.append(table);
      // 고치기 [저장] 뒤 잠깐 '저장됨', AI로 다듬기 진행·결과, 저장 실패 — 표 바로 아래 한 줄.
      if (sv?.note?.text) { const p = el('p', 'journal-line-status', sv.note.text); p.dataset.journalScheduleStatus = ''; p.setAttribute('role', 'status'); if (sv.note.error) p.classList.add('journal-failed'); cal.append(p); }
    } else cal.append(empty());
    cal.append(handSlot);
    const off = vacationLine(c.vacations);
    if (off) { const p = el('p', 'journal-weekly-vacation', off); p.dataset.journalWeeklyVacation = ''; cal.append(p); }
    // WEEKLY-뺀목록삭제(S48-3b): '이번 주 뺀 일정 [다시 넣기]' 접힘·'기억으로 뺀 일정 n개' 줄은 두지 않는다(데이터 draft.dropped·기억 칸은 그대로).
    // WEEKLY-주간정리다듬기 ⑤: 방금 뺀 일정의 '일정을 뺐어요 [되돌리기]'는 표 아래 줄이 아니라 화면 아래 5초 알림 하나(journal-hwpx.js dropNotice).
    if (c.noCalendar) { const p = muted(`'${c.calendar}' 달력을 찾지 못해 표를 비워요. 달력 화면의 Google 달력 목록을 확인해 주세요.`); p.dataset.journalWeeklyNoCalendar = ''; cal.append(p); }
    // S48-33(WEEKLY-화면디자인정리 2): 늘 보이던 안내 한 줄('참석자 칸은 한글 파일에서…')은 없앴다 — 당연한 안내 문구 삭제.
  }
  // 확정 칸 자리(journal-hwpx.js 마디를 journal.js 가 붙임). WEEKLY-화면정돈 ④(사용자 11/28 시안 '나'): 5. 주요 일정 안이 아니라 본문 옆 칸 —
  //   PC(넓은 화면)는 오른쪽 칸, 폰은 본문 아래 한 칸(journal.css). 머리 '이번 주 확정 · 시각' → 탭 → 맨 아래 [확정하고 한글 파일 받기].
  const confirmSlot = slotEl('weekly-flow-confirm-slot', 'data-weekly-flow-confirm');
  five.append(cal);

  // WEEKLY-주간정리다듬기 ④(사용자 11/13 16:57 '밑에 있는 내용은 필요 없을 것 같아, 지저분하기만', 시안 docs/design/mockups/weekly-tidy.html ③):
  //   '참고 — 보고서 칸 밖 재료' 묶음은 없앴다(재료 자료는 그대로, 화면에서만 뺌). 주간보고 기억·규칙·환류는 확정 버튼 옆 ⋯ [배운 것 보기]를 누르면 열리는 한 칸.
  // WEEKLY-환류학습: '주간보고 규칙·환류' 자리 — 그림은 weekly-learn-panel.js 가 채운다(journal.js 가 그린 뒤 부름).
  const learn = slotEl('journal-weekly-learn', 'data-journal-weekly-learn-slot');
  // 배운 것 칸: ⋯ [배운 것 보기]로 연다(memoryUi.shown). 닫혀 있어도 규칙·환류 부품은 그려 둔다(열 때 다시 읽지 않고, 주마다 한 번 도는 정리가 그대로 돈다).
  const learned = el('section', 'journal-weekly-learned'); learned.dataset.journalWeeklyLearned = ''; learned.hidden = !memoryUi?.shown;
  const learnedHead = el('div', 'journal-weekly-learned-head');
  const shut = el('button', 'row-act', '닫기'); shut.type = 'button'; shut.dataset.journalLearnedClose = ''; shut.setAttribute('aria-label', '배운 것 닫기');
  shut.addEventListener('click', () => { if (memoryUi) memoryUi.shown = false; learned.hidden = true; });
  learnedHead.append(el('span', 'journal-heading', '배운 것'), shut);
  learned.append(learnedHead, ...memoryBox(doc, el, model.remembered, memoryUi, model.picks, model.titles?.groups), learn);
  const oldFive = only === 'calendar' ? host.querySelector?.('[data-journal-weekly-chapter="calendar"]') : null;
  const putBack = keepSlots(oldFive ? five : null);
  if (oldFive) { autoLink(five); oldFive.replaceWith(five); putBack(); fitAll(five); return true; }
  // S67-31: only = 'ask' — 1) 임원 배정 요청 칸만(줄 [수정]·[+ 추가] 칸 열기·닫기·저장 중·저장됨). 그 칸 안에는 다른 모듈이 채우는 자리가 없다.
  const oldAsk = only === 'ask' ? host.querySelector?.('[data-journal-weekly="ask"]') : null;
  if (oldAsk) { autoLink(ask); oldAsk.replaceWith(ask); fitAll(ask); return true; }
  for (const part of [one, two, three, four, five]) autoLink(part);
  host.replaceChildren(when, one, two, three, four, five, confirmSlot, learned);
  putBack();
  fitAll(host); // UI-줄입력늘어나기: 자료 줄·요청 표 고치기 칸은 열자마자 글 전체가 보이게
}

// WEEKLY-환류 (설계 3.7, Q6 ①): [주간 정리] 맨 아래 접힌 '주간보고 기억' — 일정 이름·일정 빼기(지우기)·거절해서 안 내는 제안.
// WEEKLY-뺀목록삭제: 회의 종류 빼기 목록·되살리기 버튼은 없앴다(사용자 11/01 01:16 "다시 올릴 일 없음, 다 보여주지마").
// memoryUi (journal.js keeps it): {open, busy, status, error, undo:{entry}}. 기억 칸을 읽지 못했으면 일정 기억 줄은 없다.
export const MEMORY_TAG = '기억';
const slash = day => { const [, m, d] = String(day ?? '').split('-'); return m ? `${Number(m)}/${Number(d)}` : ''; };
// groups: 묶음 이름(model.titles.groups — '내 양식' 제목, ⑤-3d). 안 내는 제안 이름은 그것으로 다시 붙인다(없으면 일반적인 말).
function memoryBox(doc, el, r_, ui = {}, picks = null, groups = undefined) {
  const blocked = (picks?.learn?.blocked ?? []).map(b => ({...b, label:sigLabel(b.sig, groups)}));
  if ((!r_ || !r_.ready) && !blocked.length) return [];
  const r = r_ && r_.ready ? r_ : {ready:false, entries:[]};
  const names = r.entries.filter(e => e.title), drops = r.entries.filter(e => e.drop);
  const box = el('details', 'journal-weekly-chapter journal-weekly-memory journal-weekly-fold'); box.dataset.journalWeeklyMemory = '';
  if (ui.open) box.open = true;
  const head = [r.ready ? `일정 이름 ${names.length}` : '', r.ready ? `일정 빼기 ${drops.length}` : '', picks?.ready ? `안 내는 제안 ${blocked.length}` : ''].filter(Boolean).join(' · ');
  const sum = el('summary'); sum.append(el('span', 'journal-heading', '주간 보고 기억'), ' ', el('small', 'journal-others-count', head)); box.append(sum);
  const used = e => `${e.used ? `마지막 적용 ${slash(e.used)}` : '아직 적용 안 됨'}${idleWeeks(e, r.today) >= 1 ? ` · ${idleWeeks(e, r.today)}주 안 쓰임` : ''}`;
  const list = (title, entries, line) => {
    const part = el('section', 'journal-weekly-part'); part.dataset.journalMemoryPart = title;
    part.append(el('h5', 'journal-weekly-sub', title));
    if (!entries.length) { part.append(emptyEl()); return part; }
    const ul = el('ul', 'journal-kinds-off-list');
    for (const e of entries) {
      const li = el('li'); li.dataset.journalMemoryEntry = e.key;
      li.append(el('span', null, line(e)), ' ', el('small', 'journal-muted', used(e)));
      li.append(rowMore(doc, {label:`${e.origin} 기억 메뉴`, solo:true, items:[{text:'삭제', data:{journalMemoryDelete:e.key}, disabled:!!ui.busy, aria:`기억 삭제: ${e.origin}`, danger:true}]}));
      ul.append(li);
    }
    part.append(ul); return part;
  };
  if (r.ready) {
    box.append(list('일정 이름', names, e => `${e.origin} → ${e.title}${e.place ? `(${e.place})` : ''}`), list('일정 빼기', drops, e => e.origin));
  } else if (r_) box.append(el('p', 'journal-muted', '일정 기억을 읽지 못했어요(준비 중이면 기억 없이 달력 제목 그대로 써요).'));
  // S46-22 ③: 여러 주에 걸쳐 계속 [×]로 거절한 제안 종류 — 다음 제안에서 빠진다. [풀기]로 다시 낸다(지난 셈을 지움).
  if (picks?.ready) {
    const part = el('section', 'journal-weekly-part'); part.dataset.journalMemoryPart = '거절해서 안 내는 것';
    part.append(el('h5', 'journal-weekly-sub', '거절해서 안 내는 것'));
    if (!blocked.length) part.append(emptyEl());
    else {
      const ul = el('ul', 'journal-kinds-off-list');
      for (const b of blocked) {
        const li = el('li'); li.dataset.journalPickBlocked = b.sig;
        li.append(el('span', null, b.label), ' ', el('small', 'journal-muted', `거절 ${b.drops}${b.takes ? ` · 받음 ${b.takes}` : ''}`));
        // S48-33: 줄 끝 작은 ⋯ 하나([풀기]) — 다른 기억 줄의 ⋯ [지우기]와 같은 모양(WEEKLY-화면디자인정리).
        li.append(rowMore(doc, {label:`${b.label} 메뉴`, solo:true, items:[{text:'풀기', data:{journalPickRelease:b.sig}, disabled:!!picks.busy, aria:`다시 내기: ${b.label}`}]})); ul.append(li);
      }
      part.append(ul);
    }
    box.append(part);
  }
  const say = el('p', 'journal-line-status'); say.dataset.journalMemoryStatus = ''; say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
  if (ui.error) say.classList.add('journal-failed');
  if (ui.status) say.append(ui.status);
  if (ui.undo) { const undo = el('button', 'mini', '되돌리기'); undo.type = 'button'; undo.dataset.journalMemoryUndo = ''; undo.disabled = !!ui.busy; say.append(' ', undo); }
  box.append(say);
  return [box];
}

// 1. 요청사항 › 1) the request rows and their edit row. Returns the nodes for the box (table, edit row for a new line, tools, status).
// 1) 임원 배정 요청 칸 속(표·안내). place = 'weekly' | 'box'. 고치는 줄(execUi.editing)은 고치기를 연 자리(execUi.where)에만 그린다
// (두 자리에 같은 입력칸이 생기지 않게). 다른 자리는 그동안 버튼을 잠근다. journal.js가 두 자리 모두 이 함수로 그린다.
export function execRequestsPart(doc, model, execUi, place = 'weekly') {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const r = model.requests;
  if (r.loading) { const w = el('div'); w.innerHTML = waitHtml({rows:2}); return [w]; }
  if (r.failed?.length) {
    const note = el('p', 'wait-fail journal-failed', '요청 표를 불러오지 못했어요. ');
    note.dataset.journalFailed = ''; note.setAttribute('role', 'alert');
    const retry = el('button', 'wait-retry', '다시'); retry.type = 'button'; retry.dataset.journalWeeklyRetry = r.failed.join(' ');
    note.append(retry); return [note];
  }
  if (r.missing) { const p = el('p', 'journal-muted', word('요청 표 저장 칸이 아직 준비되지 않았어요(서버 적용 전). 한글 파일에는 지난주 확정본에서 날짜가 안 지났고 내 사업장·사업과 관련된 줄만 들어가요.')); p.dataset.journalExecMissing = ''; return [p]; }
  const here = (execUi.where || 'weekly') === place;
  const ui = here ? execUi : {...execUi, editing:null, status:'', error:false, saving:execUi.saving || !!execUi.editing};
  return execTable(doc, el, r.items, ui, place);
}
function execTable(doc, el, items, ui, place = 'weekly') {
  const editing = ui.editing ?? null, busy = !!ui.saving;
  const table = el('table', 'journal-weekly-table journal-exec-table'); table.dataset.journalExecTable = ''; table.dataset.wkCols = 'exec';
  const head = el('thead'), hr = el('tr');
  EXEC_HEAD.forEach((name, i) => { const th = el('th', null, name); th.scope = 'col'; th.insertAdjacentHTML?.('beforeend', colGripHtml('exec', i + 1)); hr.append(th); });
  const tools = el('th', 'journal-exec-tools-head'); tools.scope = 'col'; tools.setAttribute('aria-label', '수정'); hr.append(tools);
  head.append(hr); table.append(head);
  const body = el('tbody');
  for (const item of items) body.append(execRow(doc, el, item, ui, place));
  if (editing === 'new') body.append(execRow(doc, el, null, ui, place));
  table.append(body);
  const out = [table];
  if (!items.length && editing !== 'new') { out.push(emptyEl('없음', {attrs: 'data-journal-weekly-empty data-journal-exec-empty'})); }
  if (!editing) {
    // 묶음 제목 줄 오른쪽 작은 [+ 추가](묶음 section 의 journal-part-has-add 가 제목 줄에 둔다).
    const add = el('button', 'journal-part-add-button', '+ 추가'); add.type = 'button'; add.dataset.journalExecAdd = '';
    add.setAttribute('aria-label', '요청 줄 추가');
    if (busy || items.length >= EXEC_MAX_ROWS) add.disabled = true;
    out.unshift(partAdd(doc, [add]));
  }
  const say = el('p', 'journal-line-status', ui.status || ''); say.dataset.journalExecStatus = ''; say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
  if (ui.error) say.classList.add('journal-failed');
  out.push(say);
  return out;
}
// WEEKLY-표칸직접고치기: 줄 = 날짜 칸(달력) · 시간/내용/장소 한 칸(글) · 참석 요청 칸(글). 눌러서 그 자리에서 고친다(저장·되돌리기는 journal.js 가 칸 change 로 받는다).
// 새 줄(item null)은 날짜와 내용을 쓰면 저장된다. 칸 모양·키(Enter 저장·Esc 취소)는 공용 cellField 하나.
function execRow(doc, el, item, ui, place) {
  // key = 줄 id(새 줄도 열 때 받은 id) — 새 줄이 저장돼 표의 줄이 되어도 같은 칸으로 이어져 쓰던 글·초점이 남는다. 저장을 기다리는 글(ui.pending)은 얹어 보인다.
  const id = item?.id ?? 'new', key = item?.id ?? ui.draft?.id ?? 'new', base = item ?? ui.draft ?? {}, cur = ui.pending?.over(key, base) ?? base;
  const tr = el('tr'); tr.dataset.journalExecRow = id; if (!item) tr.dataset.journalExecDraft = '';
  const th = el('th', 'journal-weekly-area'); th.scope = 'row';
  const mark = (node, field) => { node.dataset.journalExecField = field; node.dataset.journalExecId = id; node.dataset.journalExecKey = key; return node; };
  const day = mark(el('input', 'wce-date'), 'day'); day.type = 'date'; day.value = cur.day || ''; day.dataset.wceKey = `exec-${place}-${key}-day`; day.id = `wce-exec-${place}-${key}-day`; day.setAttribute('aria-label', '날짜');
  th.append(day);
  // 여러 날 줄: 끝 날짜 칸(달력)도 같은 자리에 — 줄 끝 ⋯ [끝 날짜 넣기]로 열고, 비우면 한 날 줄로 돌아간다.
  if ((cur.until && cur.until !== cur.day) || ui.untilFor === id) {
    const end = mark(el('input', 'wce-date wce-until'), 'until'); end.type = 'date'; end.value = cur.until || ''; end.min = cur.day || ''; end.dataset.wceKey = `exec-${place}-${key}-until`; end.id = `wce-exec-${place}-${key}-until`; end.setAttribute('aria-label', '끝 날짜(여러 날이면)');
    th.append(end);
  }
  const what = el('td', 'journal-weekly-what');
  what.append(mark(cellField(doc, {value:whatCell(cur), key:`exec-${place}-${key}-what`, label:'시간/내용/장소', placeholder:'시간 / 내용 / 장소', max:EXEC_LIMITS.time + EXEC_LIMITS.what + EXEC_LIMITS.place + 12, cls:'wce-what'}), 'what'));
  if (item?.carried) { const tag = el('span', 'journal-exec-carried', CARRIED_TAG); tag.title = '지난주 확정본에서 가져온 줄'; tag.dataset.journalExecCarried = ''; what.append(' ', tag); }
  const who = el('td', 'journal-exec-who');
  who.append(mark(cellField(doc, {value:cur.who ?? '', key:`exec-${place}-${key}-who`, label:'참석 요청', max:EXEC_LIMITS.who, cls:'wce-who'}), 'who'));
  const cell = el('td', 'journal-exec-tools');
  // 줄 끝 작은 ⋯ = [삭제]만(고치기는 칸을 눌러서). 새 줄은 [취소].
  if (!item) { const cancel = el('button', 'row-act', '취소'); cancel.type = 'button'; cancel.dataset.journalExecDraftCancel = ''; cell.append(cancel); }
  else if (!ui.saving && !ui.editing) cell.append(rowMore(doc, {label:`${dayLabel(item)} ${item.what} 끝 날짜·삭제`, data:{journalExecMore:item.id}, items:[
    ...(item.until && item.until !== item.day ? [] : [{text:'끝 날짜 넣기', data:{journalExecUntil:item.id}, aria:`${dayLabel(item)} ${item.what} 끝 날짜 넣기(여러 날)`}]),
    {text:'삭제', data:{journalExecDelete:item.id}, aria:`${dayLabel(item)} ${item.what} 삭제`, danger:true}]}));
  tr.append(th, what, who, cell);
  return tr;
}
