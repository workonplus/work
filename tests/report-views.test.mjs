// ACT-사진 6단계: 사업 보고 [목록|달력|사진] 보기의 규칙·글 시험. 이름·번호는 모두 합성 값.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REPORT_VIEWS, validValue, parsePrefs, KEYS} from '../app/view-prefs.js';
import {REPORT_VIEW_OPTIONS, reportViewOf, shiftMonth, monthWeeks, monthTitle, reportsByDay, cellPlan, CELL_LINES, pickDay, photosByMeeting, photoGroups, dayHeading, dayKeyOf, moveReportAt, REPORT_DAY_MENU_ITEMS, dayWindowTitle} from '../app/report-views-model.mjs';
import {calendarHtml, photoViewHtml, dayWindowHtml} from '../app/report-views.js';
import {planItems, itemsByDay, dayEntries, entryMark, cellDots, CELL_DOTS, itemTime, itemMeta, itemEvent, itemWhen, matchesName, overdueItems, overdueSummary, shortDay, monthRange, planRowMenuItems} from '../app/report-calendar-plan.mjs';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const M1 = id(101), M2 = id(102), M3 = id(103), M4 = id(104);
const meeting = (mid, title, at) => ({id: mid, title, series_name: title, meeting_at: at, activity_kind: 'struggle'});
const photo = (n, mid, extra = {}) => ({id: id(n), meeting_id: mid, file_id: 'f' + n, file_name: `p${n}.jpg`, mime_type: 'image/jpeg', created_at: `2026-10-2${n % 10}T00:00:00Z`, ...extra});
const rows = [meeting(M1, '○○ 결의대회', '2026-10-24T05:00:00Z'), meeting(M2, '□□ 교육', '2026-10-24T01:00:00Z'), meeting(M3, '△△ 회의', '2026-10-10T05:00:00Z'), meeting(M4, '날짜 없음', 'x')];

test('보기 값은 view-prefs(DB 검사)와 같고 모르는 값은 목록', () => {
  assert.deepEqual(REPORT_VIEW_OPTIONS.map(o => o.value), [...REPORT_VIEWS]);
  assert.ok(KEYS.includes('report_view'));
  assert.ok(validValue('report_view', 'photo') && !validValue('report_view', 'week') && !validValue('report_view', null));
  assert.deepEqual(parsePrefs({report_view: 'calendar', calendar_view: 'week'}), {report_view: 'calendar', calendar_view: 'week'});
  assert.deepEqual(parsePrefs({report_view: 'x'}), {});
  assert.equal(reportViewOf('x'), 'list'); assert.equal(reportViewOf('photo'), 'photo');
});

test('달력 계산: 일요일 시작, 달 넘기기, 날짜는 서울 기준', () => {
  const weeks = monthWeeks({year: 2026, month: 9});
  assert.equal(weeks.length, 5); assert.ok(weeks.every(w => w.length === 7));
  assert.equal(weeks[0][4].key, '2026-10-01'); assert.equal(weeks[0][4].inMonth, true); assert.equal(weeks[0][0].inMonth, false);
  assert.deepEqual(shiftMonth({year: 2026, month: 11}, 1), {year: 2027, month: 0});
  assert.deepEqual(shiftMonth({year: 2026, month: 0}, -1), {year: 2025, month: 11});
  assert.equal(monthTitle({year: 2026, month: 9}), '2026년 10월');
  assert.equal(dayKeyOf(meeting('a', 't', '2026-10-23T16:00:00Z')), '2026-10-24');
  assert.equal(dayKeyOf(rows[3]), '');
  const by = reportsByDay(rows);
  assert.deepEqual(by.get('2026-10-24').map(m => m.id), [M2, M1]);
  assert.equal(by.size, 2);
  // BIZ-달력그날창: 칸에 4줄까지. 4건까지는 '+n' 없이 전부, 넘는 날만 마지막 줄 자리에 '+n'(앞 3건 + 나머지 수).
  assert.equal(CELL_LINES, 4);
  assert.deepEqual(cellPlan([]), {shown: [], more: 0, total: 0});
  assert.deepEqual(cellPlan([1, 2]), {shown: [1, 2], more: 0, total: 2});
  assert.deepEqual(cellPlan([1, 2, 3, 4]), {shown: [1, 2, 3, 4], more: 0, total: 4});
  assert.deepEqual(cellPlan([1, 2, 3, 4, 5]), {shown: [1, 2, 3], more: 2, total: 5});
  assert.deepEqual(cellPlan([1, 2, 3, 4, 5, 6]), {shown: [1, 2, 3], more: 3, total: 6});
  // 보이는 줄 수(이름 + '+n')는 어느 날도 줄 수를 넘지 않고, 보이는 것 + 나머지 = 전체.
  for (let n = 0; n <= 12; n++) for (const lines of [1, 2, 3, 4]) {
    const plan = cellPlan(Array.from({length: n}, (_, i) => i), lines);
    assert.ok(plan.shown.length + (plan.more ? 1 : 0) <= lines, `${n}건 ${lines}줄`);
    assert.equal(plan.shown.length + plan.more, n);
    assert.equal(plan.more === 0, n <= lines);
  }
  assert.deepEqual(cellPlan([1, 2, 3], 2), {shown: [1], more: 2, total: 3});
  assert.deepEqual(cellPlan([1, 2, 3], 0), {shown: [], more: 3, total: 3});
  assert.deepEqual(cellPlan(null), {shown: [], more: 0, total: 0});
  assert.equal(pickDay(by, {year: 2026, month: 9}, '', '2026-10-27'), '2026-10-27');
  assert.equal(pickDay(by, {year: 2026, month: 9}, '2026-10-10', '2026-10-27'), '2026-10-10');
  assert.equal(pickDay(by, {year: 2026, month: 9}, '', '2026-11-02'), '2026-10-24');
  assert.equal(pickDay(by, {year: 2026, month: 7}, '', '2026-11-02'), '');
});

test('사진 묶음: 사진 있는 사업 보고만, 날짜는 최근 위', () => {
  const docs = [photo(1, M1), photo(2, M1), photo(3, M3), photo(4, M2, {file_id: null}), photo(5, M2, {file_name: 'a.pdf', mime_type: 'application/pdf'}), {id: id(9), file_id: 'z', file_name: 'x.jpg', mime_type: 'image/jpeg'}];
  const photos = photosByMeeting(docs);
  assert.deepEqual([...photos.keys()].sort(), [M1, M3].sort());
  assert.equal(photos.get(M1).length, 2);
  const groups = photoGroups(rows, photos);
  assert.deepEqual(groups.map(g => g.day), ['2026-10-24', '2026-10-10']);
  assert.deepEqual(groups[0].items.map(i => i.meeting.id), [M1]);
  assert.equal(dayHeading('2026-10-24'), '10월 24일 (토)');
  assert.equal(dayHeading(''), '날짜 없음');
});

const ctx = (extra = {}) => ({rows, month: {year: 2026, month: 9}, selectedDay: '', todayKey: '2026-10-24', photos: new Map(), colorOf: () => '#808080', nameOf: m => m.title, metaOf: () => '투쟁', kindOf: () => '투쟁', ...extra});
test('달력 글: 날짜 칸에 제목, 누르면 사업 보고, 고른 날 목록에 3장 + 외 n장', () => {
  const docs = Array.from({length: 5}, (_, i) => photo(i + 1, M1));
  const html = calendarHtml(ctx({photos: photosByMeeting(docs)}));
  assert.match(html, /data-rv-month="2026-10"/); assert.match(html, /2026년 10월/);
  assert.equal((html.match(/data-rv-day="/g) || []).length, 31);
  assert.match(html, new RegExp(`data-mrd-meeting="${M1}"`));
  assert.equal((html.match(/class="report-photo-thumb"/g) || []).length, 3);
  assert.match(html, /외 2장/);
  assert.match(html, /data-rv-nav="prev"/); assert.match(html, /data-rv-nav="next"/);
  assert.match(calendarHtml(ctx({rows: []})), /data-wait-empty>맞는 사업 보고 없음</);
  assert.match(calendarHtml(ctx({rows: [meeting('a', '<b>x</b>', '2026-10-24T01:00:00Z')]})), /&lt;b&gt;x&lt;\/b&gt;/);
});
// S57-8 BIZ-달력우클릭끌기 ④(사용자 폰 제보 "숫자를 눌러야 클릭이 됨, 터치 범위 넓혀요"): 칸 전체가 '그날 고르기'.
test('달력 글: 이번 달 칸마다 칸 전체 누르기 표시(data-rv-cell), 이번 달 밖 칸은 없음, 숫자 단추는 그대로', () => {
  const html = calendarHtml(ctx());
  assert.equal((html.match(/<td [^>]*data-rv-cell="/g) || []).length, 31);
  assert.match(html, /<td class="rv-cell[^"]*" data-rv-cell="2026-10-01">/);
  assert.equal((html.match(/<td class="rv-cell rv-out"[^>]*>/g) || []).length, 4);
  assert.doesNotMatch(html, /<td class="rv-cell rv-out"[^>]*data-rv-cell/);
  assert.equal((html.match(/<button type="button" class="rv-num[^"]*" data-rv-day="/g) || []).length, 31);
  // 칸 속 제목(사업 보고 열기)·'+n'은 칸 안에 있어 칸 누름이 받는다(제목은 열기가 먼저 받음: team.js 시험 아래).
  const cell = html.match(/<td class="rv-cell[^"]*" data-rv-cell="2026-10-24">.*?<\/td>/)[0];
  assert.match(cell, /class="rv-dots"/); assert.match(cell, new RegExp(`data-mrd-meeting="${M1}"`));
  // BIZ-달력그날창: 4건인 날은 '+n' 없이 넷 다, 6건인 날은 앞 셋 + '+3' 단추(그날 창을 여는 단추, 날짜·전체 건수를 읽어 준다).
  const cellOf = (n, day = '2026-10-12') => calendarHtml(ctx({rows: Array.from({length: n}, (_, i) => meeting(id(201 + i), `보고${i + 1}`, `${day}T0${i}:00:00Z`))})).match(new RegExp(`<td class="rv-cell[^"]*" data-rv-cell="${day}">.*?</td>`))[0];
  const four = cellOf(4);
  assert.equal((four.match(/class="rv-title"/g) || []).length, 4); assert.doesNotMatch(four, /rv-more/);
  const six = cellOf(6);
  assert.equal((six.match(/class="rv-title"/g) || []).length, 3);
  assert.deepEqual([...six.matchAll(/<span>(보고\d)<\/span>/g)].map(x => x[1]), ['보고1', '보고2', '보고3']);
  assert.match(six, /<li><button type="button" class="row-act rv-more" data-rv-more="2026-10-12" aria-haspopup="dialog" aria-label="10월 12일 \(월\) 사업 보고 6건 모두 보기">\+3<\/button><\/li><\/ul><\/td>$/);
  assert.match(cellOf(5), /class="row-act rv-more"[^>]*>\+2<\/button>/);
  // 점(폰 폭)은 그대로 3개까지.
  assert.equal((six.match(/<span class="rv-dots" aria-hidden="true">(.*?)<\/span><ul/)[1].match(/class="rv-dot"/g) || []).length, 3);
});
test('화면 연결: 칸 누름은 칸 전체가 그날 고르기, 제목·목록 줄은 보고 열기가 먼저 받음, +n은 그날 고르기 + 그날 창', () => {
  const team = readFileSync(new URL('../app/team.js', import.meta.url), 'utf8');
  const fn = team.match(/function reportViewClick\(e\)\{[^\n]*\}\n/)[0];
  assert.match(fn, /closest\('\[data-rv-cell\]'\)/);
  assert.match(fn, /pickReportDay\(cell\.dataset\.rvCell,false\)/);
  assert.match(team, /function pickReportDay\(day,scroll\)\{reportDay=day;renderMeetings\(\);if\(scroll\)[^\n]*rv-day-list[^\n]*scrollIntoView/);
  assert.ok(fn.indexOf("closest('[data-mrd-meeting]')") > -1 && fn.indexOf("closest('[data-mrd-meeting]')") < fn.indexOf("closest('[data-rv-cell]')"));
  // BIZ-달력그날창: '+n'은 칸 누름보다 먼저 받아 그날을 고르고(달력 아래로 내리지 않음) 그 칸 자리에 그날 창을 연다.
  assert.match(fn, /const more=e\.target\.closest\('\[data-rv-more\]'\);if\(more\)\{const day=more\.dataset\.rvMore;pickReportDay\(day,false\);showReportDay\(day\);return true\}/);
  assert.ok(fn.indexOf("closest('[data-rv-more]')") < fn.indexOf("closest('[data-rv-cell]')"));
  // NOTE-달력보기(S67-42): 달 칸 공용 모양은 month-cal.css(노트 [달력]과 같이 씀)로 옮겼다.
  const css = readFileSync(new URL('../app/month-cal.css', import.meta.url), 'utf8');
  assert.match(css, /:is\(#meetingList \.rv-cell\[data-rv-cell\],#noteRows \.rv-cell\[data-nt-cal-cell\]\)\{cursor:pointer\}/);
  assert.match(css, /:is\(#meetingList \.rv-cell\[data-rv-cell\],#noteRows \.rv-cell\[data-nt-cal-cell\]\):not\(\.ds-day-sel\):hover/);
});
// S57-8 BIZ-달력우클릭끌기 PR-2: 우클릭 메뉴·끌어 옮기기의 규칙과 연결.
test('끌어 옮기기 규칙: 날짜만 바뀌고 시각은 그대로, 같은 날·읽을 수 없는 값은 옮기지 않음', () => {
  assert.equal(moveReportAt('2026-10-24T05:00:00.000Z', '2026-10-27'), '2026-10-27T05:00:00.000Z');
  assert.equal(moveReportAt('2026-10-24T05:00:00+00:00', '2026-10-20'), '2026-10-20T05:00:00.000Z');
  // 서울 자정 넘어가는 시각(UTC로는 전날)도 서울 날짜 기준으로 하루씩 센다.
  assert.equal(dayKeyOf({meeting_at: moveReportAt('2026-10-31T16:30:00Z', '2026-11-03')}), '2026-11-03');
  assert.equal(moveReportAt('2026-10-31T16:30:00Z', '2026-11-03'), '2026-11-02T16:30:00.000Z');
  assert.equal(moveReportAt('2026-10-24T05:00:00Z', '2026-10-24'), '');
  assert.equal(moveReportAt('2026-10-24T01:00:00Z', '2026-10-24'), '');
  assert.equal(moveReportAt('x', '2026-10-24'), ''); assert.equal(moveReportAt('2026-10-24T05:00:00Z', '10/27'), ''); assert.equal(moveReportAt(null, ''), '');
  assert.deepEqual(REPORT_DAY_MENU_ITEMS.map(i => i.label), ['이날 사업 보고 추가', '이날 보기']);
});
test('끌어 옮기기 저장: 보고 수정과 같은 meeting_at PATCH 한 길, 지금 일시 그대로인 내 보고 한 줄만, 회차 번호는 보내지 않음', async () => {
  const {createReportDayMover} = await import('../app/report-calendar-actions.js');
  const base = {id: M1, workspace_id: 'ws-1', meeting_at: '2026-10-24T05:00:00+00:00', round_no: 3};
  const make = ({rows, fail = false} = {}) => {
    const log = {calls: [], toasts: [], days: [], reloads: 0};
    const move = createReportDayMover({
      api: async (path, opts) => { log.calls.push({path, opts}); if (fail) throw new Error('boom'); return rows === undefined ? [{id: M1, meeting_at: JSON.parse(JSON.stringify(opts.body)).meeting_at}] : rows; },
      workspaceId: () => 'ws-1', meetingOf: x => (x === M1 ? base : null),
      reload: async () => { log.reloads++; }, setDay: d => log.days.push(d), toast: x => log.toasts.push(x)});
    return {move, log};
  };
  // 놓은 날로 저장: 시각 그대로, 내 작업공간·지금 일시 그대로인 한 줄만, 날짜 칸(meeting_at)·updated_at 말고는 보내지 않는다(회차·Google 일정·사진 칸 없음).
  let {move, log} = make();
  assert.deepEqual(await move(M1, '2026-10-27'), {status: 'saved'});
  assert.equal(log.calls.length, 1);
  const call = log.calls[0];
  assert.equal(call.opts.method, 'PATCH'); assert.equal(call.opts.prefer, 'return=representation');
  assert.match(call.path, new RegExp(`^/rest/v1/app_meetings\\?id=eq\\.${M1}&workspace_id=eq\\.ws-1&meeting_at=eq\\.2026-10-24T05%3A00%3A00\\.000Z&select=id,meeting_at$`));
  assert.deepEqual(Object.keys(call.opts.body).sort(), ['meeting_at', 'updated_at']);
  assert.equal(call.opts.body.meeting_at, '2026-10-27T05:00:00.000Z');
  assert.deepEqual(log.days, ['2026-10-27']); assert.equal(log.reloads, 1); assert.deepEqual(log.toasts, []);
  // 같은 날·없는 보고는 요청 없음.
  ({move, log} = make()); assert.deepEqual(await move(M1, '2026-10-24'), {status: 'same'}); assert.deepEqual(await move(M2, '2026-10-27'), {status: 'skip'}); assert.equal(log.calls.length, 0);
  // 그 사이 다른 곳에서 바뀐 보고(0줄): 고른 날을 바꾸지 않고 새로 불러온다.
  ({move, log} = make({rows: []})); assert.deepEqual(await move(M1, '2026-10-27'), {status: 'changed'});
  assert.deepEqual(log.days, []); assert.equal(log.reloads, 1); assert.equal(log.toasts.length, 1);
  // 서버 실패: 알림만, 화면 상태는 그대로.
  ({move, log} = make({fail: true})); assert.deepEqual(await move(M1, '2026-10-27'), {status: 'failed'});
  assert.deepEqual(log.days, []); assert.equal(log.reloads, 0); assert.match(log.toasts[0], /옮기지 못했어요/);
});
test('끌어 옮기기 연결: 달력 그릴 때 한 번 설치, 우클릭은 보고 메뉴·빈 칸 메뉴, 새 보고 창에 날짜 미리 채움', () => {
  const team = readFileSync(new URL('../app/team.js', import.meta.url), 'utf8');
  const act = readFileSync(new URL('../app/report-calendar-actions.js', import.meta.url), 'utf8');
  assert.match(team, /mountStrips\(box,\(\)=>box\.isConnected\);mountReportDrag\(\)/);
  assert.match(team, /import\('\.\/report-calendar-actions\.js'\)/);
  assert.match(team, /async function meetingListMenu\(e\)\{if\(reportView!=='list'&&reportViewMenu\(e\)\)return;/);
  const menu = team.match(/function reportViewMenu\(e,\{before=null\}=\{\}\)\{[\s\S]*?\n\/\/ 끌어 옮기기/)[0];
  // S58-16 BIZ-달력우클릭창뜸: 보고 우클릭은 메뉴만 — 보고 창을 열지 않고(open 없음) 같은 메뉴를 창 밖에서 여는 한 길(menuAt).
  assert.match(menu, /\[data-mrd-meeting\]/); assert.match(menu, /KPTUMeetingRoundDetail\?\.menuAt\?\.\(String\(rep\.dataset\.mrdMeeting\),rep,at,\{before\}\)/);
  assert.doesNotMatch(menu, /KPTUMeetingRoundDetail\?\.open/); assert.doesNotMatch(menu, /openReportMenuAt/);
  assert.match(menu, /reportView==='calendar'\?t\.closest\('\[data-rv-cell\]'\)/); assert.match(menu, /appMenuPoint\(e,cell\)/);
  assert.match(menu, /newReport\(from\.querySelector\('\.rv-num'\)\|\|from,day\)/);
  assert.match(team, /function newReport\(trigger,date=''\)/); assert.match(team, /openMeetingModal\(\{name:kind===chip\?newMeetingName\(\):'',kind,trigger,date\}\)/);
  // 저장: 보고 수정 창과 같은 app_meetings PATCH(내 작업공간·지금 일시 그대로인 줄만), 회차 번호·Google 일정·사진 칸은 보내지 않는다.
  assert.match(act, /app_meetings\?id=eq\.[^`]*workspace_id=eq\.[^`]*meeting_at=eq\./);
  assert.match(act, /body: \{meeting_at: iso\(toAt\), updated_at: new Date\(\)\.toISOString\(\)\}/);
  assert.doesNotMatch(act, /round_no|app_documents|google_event/);
  // 빈 칸 우클릭 메뉴(공용 줄 메뉴 row-menu.js)의 모양은 od-link.css에 있어 사업 보고 화면도 그 스타일을 불러와야 모양이 선다.
  const loader = readFileSync(new URL('../app/view-loader.js', import.meta.url), 'utf8');
  assert.match(loader.match(/\n  meetings:\[[^\n]*\]/)[0], /'\.\/od-link\.css'/);
  assert.match(act, /offerUndoNotice\(\{text: `옮겼어요 · /); assert.match(act, /!pc\.matches/); assert.match(act, /e\.pointerType !== 'mouse'/);
  // 끌기 뒤·취소 뒤 클릭 막기(일정 달력 끌기와 같음): 보고 열기(#meetingList 줄 누름)보다 먼저 window capture로, Esc·창 밖 취소는 다음 손 뗌의 클릭까지.
  assert.match(act, /window\.addEventListener\('click', e => \{ if \(swallow\)/);
  assert.match(act, /if \(!g && swallowUp\) \{ swallowUp = false; swallowNext\(\); return; \}/);
  assert.match(act, /e\.key === 'Escape' && g\?\.started\) \{[^}]*swallowUp = true/);
  assert.match(act, /addEventListener\('mouseleave'/);
});
// BIZ-달력그날창: '+n' 그날 창의 글과 연결.
test('그날 창 글: 머리 날짜, 줄마다 색 점·이름·시각(이른 순), 맨 아래 추가 단추, 줄은 칸 안 제목과 같은 열기 표시', () => {
  assert.equal(dayWindowTitle('2026-11-13'), '11.13.(금)'); assert.equal(dayWindowTitle('2026-10-04'), '10.4.(일)'); assert.equal(dayWindowTitle(''), ''); assert.equal(dayWindowTitle('11/13'), '');
  const list = reportsByDay([meeting(id(302), '늦은 <보고>', '2026-11-13T10:00:00Z'), meeting(id(301), '이른 보고', '2026-11-13T01:00:00Z'), meeting(id(303), '다른 날', '2026-11-14T01:00:00Z')]).get('2026-11-13');
  const html = dayWindowHtml({day: '2026-11-13', list, colorOf: () => '#808080', nameOf: m => m.title});
  assert.match(html, /^<div class="rv-pop" data-rv-pop="2026-11-13"><ul class="rv-pop-list">/);
  assert.deepEqual([...html.matchAll(/data-mrd-meeting="([^"]+)"/g)].map(x => x[1]), [id(301), id(302)]);
  assert.deepEqual([...html.matchAll(/<time class="rv-pop-time">([^<]+)<\/time>/g)].map(x => x[1]), ['10:00', '19:00']);
  assert.equal((html.match(/<div class="rv-pop-row" role="button" tabindex="0" data-mrd-meeting="[^"]+" data-rv-from="2026-11-13"/g) || []).length, 2);
  assert.equal((html.match(/class="rv-dot" aria-hidden="true" style="--meeting-color:#808080"/g) || []).length, 2);
  assert.match(html, /<span class="rv-pop-name">늦은 &lt;보고&gt;<\/span>/); assert.match(html, /aria-label="19:00 늦은 &lt;보고&gt;"/);
  // '+n'과 추가 단추는 공용 글자 버튼(row-act) — 화면에서 새 버튼 모양을 만들지 않는다(UI-버튼6가지).
  assert.match(html, /<div class="rv-pop-foot"><button type="button" class="row-act rv-pop-add" data-rv-pop-add="2026-11-13">\+ 이날 사업 보고 추가<\/button><\/div><\/div>$/);
  assert.doesNotMatch(dayWindowHtml({day: '2026-11-13', list: [{id: 'x', meeting_at: null}], colorOf: () => '', nameOf: () => '이름'}), /<time/);
});
test('그날 창 연결: 일정 달력과 같은 창 부품, 줄 누름·우클릭·끌기는 칸 안 제목과 같은 길, 다시 그릴 때도 한 길로 채움', () => {
  const team = readFileSync(new URL('../app/team.js', import.meta.url), 'utf8');
  const act = readFileSync(new URL('../app/report-calendar-actions.js', import.meta.url), 'utf8');
  const shell = readFileSync(new URL('../app/calendar-day-overflow.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/meeting-ui.css', import.meta.url), 'utf8');
  // 같은 창 부품: 일정 달력 그날 창(#calendarDayModal)의 show. 새 창을 만들지 않는다.
  assert.match(act, /await import\('\.\/calendar-day-overflow\.js'\)/); assert.match(act, /window\.KPTUCalendarDayOverflow/); assert.match(act, /win\.show\(\{title: dayWindowTitle\(day\), note, kind: 'report', anchor, trigger: from,/);
  // 머리 옆 글자: 보고만 있으면 전과 같이 '사업 보고 n'. S58-10: 그날 보고할 일정·보고할까요?가 있으면 뒤에 '일정 n'.
  assert.match(act, /const note = \[list\.length \? (?:word)?`사업 보고 \$\{list\.length\}` : '', items\.length \? `일정 \$\{items\.length\}` : ''\]\.filter\(Boolean\)\.join\(' · '\);/);
  assert.doesNotMatch(act, /insertAdjacentHTML|class="modal/);
  assert.match(shell, /window\.KPTUCalendarDayOverflow=\{apply,open,refresh,renew\};\n  window\.KPTUCalendarDayOverflow\.show=show;/);
  // 일정 달력 쪽은 같은 여닫기(reveal)를 기본값으로 탄다: 가운데 창, 연 곳으로 초점, 첫 일정에 초점, Esc = ✕.
  assert.match(shell, /function reveal\(\{anchor=null,trigger=document\.activeElement,initialFocus='#calendarDayList \.cal-event',kind=''\}=\{\}\)/);
  assert.match(shell, /\n    reveal\(\);\n  \}\n  function apply/);
  assert.match(shell, /onRequestClose:\(\)=>modal\.querySelector\('\[data-close="calendarDayModal"\]'\)\?\.click\(\)/);
  assert.match(shell, /if\(kind\)modal\.dataset\.dayKind=kind;else delete modal\.dataset\.dayKind/);
  assert.match(shell, /modal\.classList\.toggle\('kptu-day-at',at\)/); assert.match(shell, /const el=wide\.matches\?/);
  // 닫기는 ✕와 같은 길 하나, 열려 있는지는 창 자신이 안다(따로 상태 없음).
  assert.match(act, /export function closeReportDayWindow\(\) \{\n  const button = document\.querySelector\(`\$\{DAY_MODAL\} \[data-close="calendarDayModal"\]`\);\n  if \(!button\) return false;\n  button\.click\(\);/);
  assert.match(act, /const DAY_MODAL = '#calendarDayModal\[data-day-kind="report"\]:not\(\.hidden\)'/);
  // 줄 누름: 창을 닫고 보고 열기. 추가 단추: 창을 닫고 그 날짜로 새 보고. 우클릭: 부르는 쪽 보고 메뉴가 열렸으면 창 닫기.
  assert.match(act, /if \(row\) \{ const id = String\(row\.dataset\.mrdMeeting\); closeReportDayWindow\(\); dayDeps\?\.open\(id\); \}/);
  assert.match(act, /if \(add\) \{ const day = add\.dataset\.rvPopAdd; closeReportDayWindow\(\); dayDeps\?\.add\(day\); return; \}/);
  // S58-16: 그날 창 줄 우클릭은 메뉴만 — 그날 창은 닫지 않고, [수정]으로 창을 열 때만 먼저 닫는다(before).
  assert.match(act, /addEventListener\('contextmenu', e => \{ if \(mine\(e\) && e\.target\.closest\('\[data-mrd-meeting\]'\)\) dayDeps\?\.menu\(e, \{before: closeReportDayWindow\}\); \}\)/);
  // 끌기: 창 안 줄도 같은 끌기 입력이 받고, 끌기가 시작되면 창을 닫아 놓을 칸이 보이게 한다. 원래 날은 줄의 data-rv-from.
  assert.match(act, /const ROWS = '#meetingList \.rv-cal \[data-mrd-meeting\], #calendarDayList \[data-rv-from\]\[data-mrd-meeting\]'/);
  assert.match(act, /const el = e\.target\.closest\?\.\(ROWS\)/); assert.match(act, /\|\| el\.dataset\.rvFrom \|\|/);
  assert.match(act, /ghostStart\(e\);\n      if \(g\.el\.closest\('#calendarDayList'\)\) closeReportDayWindow\(\);/);
  // team.js: 창을 채우는 길은 showReportDay 하나. 달력을 다시 그린 뒤에도 같은 길(again)로 다시 채우고, 우클릭은 칸 안 제목과 같은 reportViewMenu.
  assert.match(team, /function showReportDay\(day,again=false\)\{void reportActions\(\)\.then\(a=>\{if\(again&&!\(day=a\.reportDayWindowDay\(\)\)\)return;/);
  assert.match(team, /a\.showReportDayWindow\(\{day,again,rows:on\?viewRows\(\):\[\],colorOf:viewColor,nameOf:viewName,/);
  assert.match(team, /open:id=>void window\.KPTUMeetingRoundDetail\?\.open\?\.\(id\),add:d=>newReport\([^\n]*,d\),menu:reportViewMenu\}\)/);
  assert.match(team, /function renderReportCalendar\(box\)\{[^\n]*active\.dataset\.rvMore\?\['data-rv-more',active\.dataset\.rvMore\][^\n]*;showReportDay\('',true\)\}\n/);
  // 모양: 칸 자리에 작게, 어두운 바탕 없이. PC 칸 높이는 4줄이 들어가는 96px 한 곳.
  assert.match(css, /#calendarDayModal\.kptu-day-at\{display:block;padding:0;background:transparent\}/);
  assert.match(css, /#calendarDayModal\.kptu-day-at \.kptu-day-card\{position:absolute;/);
  assert.match(css, /@media\(min-width:761px\)\{\n  #meetingList \.rv-cell\{height:96px;padding:3px\}/);
});
test('사진 글: 날짜 묶음 아래 사업 보고별 격자 자리, 사진 없으면 안내', () => {
  const photos = photosByMeeting([photo(1, M1), photo(2, M1), photo(3, M3)]);
  const html = photoViewHtml(ctx({photos}));
  assert.match(html, /data-rv-photo-day="2026-10-24"/);
  assert.match(html, new RegExp(`data-rv-grid="${M1}"`)); assert.match(html, /사진 2/);
  assert.doesNotMatch(html, new RegExp(`data-rv-grid="${M2}"`));
  assert.match(photoViewHtml(ctx({photos: new Map()})), /<div class="rv-photos"><p class="wait-empty" data-wait-empty>없음<\/p><\/div>/);
});
test('화면 연결: 보기 선택은 서버 칸에만, 자료실 묶음 줄은 사진 보기로', () => {
  const team = readFileSync(new URL('../app/team.js', import.meta.url), 'utf8');
  assert.match(team, /viewPrefs\.set\('report_view'/);
  const lib = readFileSync(new URL('../app/library-upload.js', import.meta.url), 'utf8');
  assert.match(lib, /async function luOpenPhotoSet[^\n]*showPhotos/);
});

// ── S58-10 BIZ-보고할일정 PR C: 사업 보고 달력의 '보고할 일정' 규칙(app/report-calendar-plan.mjs). 이름·id는 모두 합성 값. ──
const PLAN_NOW = '2026-11-11';
const planRow = (eid, title, state, extra = {}) => ({id: 'row-' + eid, google_event_id: eid, google_calendar_id: 'cal-a', state, decided_by: 'user', decided_at: '2026-11-01T00:00:00.000Z', title, event_day: '2026-11-11', starts_at: '2026-11-11T01:00:00.000Z', ...extra});
const gEvent = (eid, title, extra = {}) => ({id: eid, calendarId: 'cal-a', title, start: '2026-11-11T01:00:00.000Z', end: '2026-11-11T02:00:00.000Z', allDay: false, organizationIds: [], ...extra});
const linked = (rid, eid, name, extra = {}) => ({id: rid, google_event_id: eid, google_calendar_id: 'cal-a', series_name: name, title: name, meeting_at: '2026-11-04T01:00:00.000Z', created_at: '2026-11-04T03:00:00.000Z', ...extra});

test('보고할 일정 항목: 켠 줄은 □, 보고를 쓴 일정·끈 줄·뺀 줄은 나오지 않는다(Google 없이 줄 사본만으로)', () => {
  const data = {plans: [planRow('e1', '시험 회의 가', 'on'), planRow('e2', '시험 회의 나', 'off'), planRow('e3', '시험 회의 다', 'skip'), planRow('e4', '시험 회의 라', 'on')], reports: [linked('r4', 'e4', '시험 회의 라')]};
  const items = planItems(data);
  assert.deepEqual(items.map(i => [i.eventId, i.status, i.day, i.title, i.rowId, i.auto]), [['e1', 'todo', '2026-11-11', '시험 회의 가', 'row-e1', false]]);
  assert.equal(items[0].startsAt, '2026-11-11T01:00:00.000Z');
  assert.equal(items[0].calendarId, 'cal-a');
  // 줄이 없거나 날짜를 읽을 수 없는 줄은 놓지 않는다. 표가 없는 서버(data=null)면 빈 목록.
  assert.deepEqual(planItems({plans: [planRow('e9', '시험', 'on', {event_day: ''})], reports: []}), []);
  assert.deepEqual(planItems(null), []);
  assert.deepEqual(planItems({plans: null, reports: null}, null), []);
});

test('보고할 일정 항목: 읽어 둔 일정이 있으면 같은 이름 기억은 □(auto), 담당조직 연결 일정은 점선 □, 그냥 일정은 없음', () => {
  const data = {plans: [planRow('old', '시험 정례 회의', 'on', {event_day: '2026-11-04', starts_at: '2026-11-04T01:00:00.000Z'})], reports: []};
  const events = [
    gEvent('new', '시험 정례회의', {start: '2026-11-12T01:00:00.000Z'}),                  // 같은 이름(띄어쓰기만 다름) → 저절로 □
    gEvent('org', '시험 기자회견', {organizationIds: ['o1'], start: '2026-11-12T05:00:00.000Z'}), // 담당조직 연결 → 보고할까요?
    gEvent('plain', '시험 점심', {start: '2026-11-12T03:00:00.000Z'}),                       // 그냥 일정
    gEvent('한글id', '시험 정례 회의')                                                       // 표에 넣을 수 없는 id → 표시 없음
  ];
  const items = planItems(data, events);
  assert.deepEqual(items.map(i => [i.eventId, i.status, i.day, i.auto]), [['old', 'todo', '2026-11-04', false], ['new', 'todo', '2026-11-12', true], ['org', 'ask', '2026-11-12', false]]);
  // [빼기](skip)를 더 나중에 정하면 같은 이름 일정은 □도 점선 □도 아니다(다시 묻지 않음).
  const skipped = {plans: [planRow('s', '시험 기자회견', 'skip', {decided_at: '2026-11-05T00:00:00.000Z'})], reports: []};
  assert.deepEqual(planItems(skipped, [gEvent('org', '시험 기자회견', {organizationIds: ['o1']})]), []);
  // 그 이름으로 일정에 이어 쓴 보고가 있으면 기억이 없어도 □(전에 보고를 쓴 일정과 같은 이름).
  const wrote = {plans: [], reports: [linked('r1', 'past', '시험 운영위')]};
  assert.deepEqual(planItems(wrote, [gEvent('next', '시험 운영위')]).map(i => [i.eventId, i.status, i.auto]), [['next', 'todo', true]]);
  // 그 일정에 이어진 보고가 있으면(보고 씀) 항목이 아니다 — 보고 줄이 ●로 이미 있다.
  assert.deepEqual(planItems(wrote, [gEvent('past', '시험 운영위')]), []);
});

test('보고할 일정 항목: 읽어 둔 일정의 제목·날짜가 줄 사본보다 먼저다(종일 일정은 시각 없음)', () => {
  const data = {plans: [planRow('e1', '옛 제목', 'on')], reports: []};
  const items = planItems(data, [gEvent('e1', '새 제목', {start: '2026-11-13', end: '2026-11-14', allDay: true})]);
  assert.deepEqual(items.map(i => [i.eventId, i.title, i.day, i.startsAt, i.rowId, i.auto]), [['e1', '새 제목', '2026-11-13', null, 'row-e1', false]]);
  assert.equal(itemTime(items[0]), '종일');
  assert.deepEqual(itemWhen(items[0]), {date: '2026-11-13'});
  assert.deepEqual(itemEvent(items[0]), {id: 'e1', calendarId: 'cal-a', title: '새 제목', start: '2026-11-13', allDay: true});
});

test('보고할 일정 항목: 하루 안에서는 종일 → 이른 시각 순, 시각·글자는 서울 기준', () => {
  const data = {plans: [
    planRow('late', '시험 다', 'on', {starts_at: '2026-11-11T08:00:00.000Z'}),
    planRow('all', '시험 나', 'on', {starts_at: null}),
    planRow('early', '시험 가', 'on', {starts_at: '2026-11-10T23:30:00.000Z'}) // 서울 11일 08:30
  ], reports: []};
  const items = planItems(data);
  assert.deepEqual(items.map(i => i.eventId), ['all', 'early', 'late']);
  assert.equal(itemTime(items[1]), '08:30');
  assert.deepEqual(itemWhen(items[1]), {at: '2026-11-11T08:30'});
  assert.equal(itemMeta(items[1]), '일정 · 08:30');
  assert.equal(itemMeta({...items[1], status: 'ask'}), '일정 · 08:30 · 담당조직 연결됨');
  assert.equal(itemMeta({...items[1], status: 'ask', reason: 'org'}), '일정 · 08:30 · 담당조직 연결됨');
  assert.equal(itemMeta({...items[1], status: 'ask', reason: 'major'}), '일정 · 08:30 · 주요 일정');
  assert.deepEqual([...itemsByDay(items).keys()], ['2026-11-11']);
});

test('회의명 거르기: 같은 이름 열쇠만, 이름 없음 거르기면 일정은 나오지 않는다', () => {
  const item = {title: '시험 정례 회의'};
  assert.equal(matchesName(item, 'all'), true);
  assert.equal(matchesName(item, ''), true);
  assert.equal(matchesName(item, '시험정례회의'), true);
  assert.equal(matchesName(item, '다른 회의'), false);
  assert.equal(matchesName(item, '__none__'), false);
});

test('그날 목록: 보고와 보고할 일정을 시각 순으로 섞는다(같은 시각이면 보고 먼저, 종일 일정은 맨 위)', () => {
  const reports = [meeting(M1, '시험 보고 가', '2026-11-11T00:00:00Z'), meeting(M2, '시험 보고 나', '2026-11-11T01:00:00Z')];
  const items = planItems({plans: [
    planRow('p1', '시험 일정 종일', 'on', {starts_at: null}),
    planRow('p2', '시험 일정 열시', 'on', {starts_at: '2026-11-11T01:00:00.000Z'}),
    planRow('p3', '시험 일정 아홉시반', 'on', {starts_at: '2026-11-11T00:30:00.000Z'})
  ], reports: []});
  const entries = dayEntries(reports, items);
  assert.deepEqual(entries.map(e => (e.type === 'report' ? e.report.id : e.item.eventId)), ['p1', M1, 'p3', M2, 'p2']);
  assert.deepEqual(entries.map(entryMark), ['todo', 'done', 'todo', 'done', 'todo']);
  assert.deepEqual(dayEntries(null, null), []);
});

test('칸의 점: 3개까지, 넘치면 종류마다 하나씩은 꼭 보이고 순서는 그날 목록 그대로', () => {
  const r = n => ({type: 'report', report: {id: 'r' + n}}), p = (n, status) => ({type: 'plan', item: {eventId: 'p' + n, status}});
  assert.equal(CELL_DOTS, 3);
  assert.deepEqual(cellDots([r(1), p(1, 'todo')]).map(entryMark), ['done', 'todo']);
  // 보고 4건 뒤에 □ 하나: 앞 3개만 찍으면 □가 사라지므로 □를 꼭 넣는다.
  assert.deepEqual(cellDots([r(1), r(2), r(3), r(4), p(1, 'todo')]).map(entryMark), ['done', 'done', 'todo']);
  // 세 종류가 다 있으면 하나씩.
  assert.deepEqual(cellDots([r(1), r(2), r(3), p(1, 'todo'), p(2, 'todo'), p(3, 'ask')]).map(entryMark), ['done', 'todo', 'ask']);
  assert.deepEqual(cellDots([p(1, 'ask'), p(2, 'ask'), p(3, 'ask'), p(4, 'ask')]).map(e => e.item.eventId), ['p1', 'p2', 'p3']);
  assert.deepEqual(cellDots(null), []);
});

test('안 쓴 보고: 켠 줄 가운데 날짜가 어제보다 앞이고 이어진 보고가 없는 것(최근 것이 위), Google 없이 계산', () => {
  const data = {plans: [
    planRow('today', '시험 오늘', 'on', {event_day: '2026-11-11'}),
    planRow('yesterday', '시험 어제', 'on', {event_day: '2026-11-10'}),          // 지나고 하루가 안 지남
    planRow('d9', '시험 구일', 'on', {event_day: '2026-11-09', starts_at: null}),
    planRow('d2', '시험 이일', 'on', {event_day: '2026-11-02'}),
    planRow('wrote', '시험 쓴 것', 'on', {event_day: '2026-11-03'}),
    planRow('off', '시험 끈 것', 'off', {event_day: '2026-11-03'}),
    planRow('skip', '시험 뺀 것', 'skip', {event_day: '2026-11-03'}),
    planRow('rule', '시험 저절로', 'on', {event_day: '2026-10-28', decided_by: 'rule'})
  ], reports: [linked('r1', 'wrote', '시험 쓴 것')]};
  const due = overdueItems(data, PLAN_NOW);
  assert.deepEqual(due.map(i => i.eventId), ['d9', 'd2', 'rule']);
  assert.deepEqual(overdueSummary(due), {count: 3, lead: '안 쓴 보고 3', detail: '11. 9. 시험 구일 외 2'});
  assert.deepEqual(overdueSummary(due.slice(0, 1)), {count: 1, lead: '안 쓴 보고 1', detail: '11. 9. 시험 구일'});
  assert.equal(overdueSummary([]), null);
  assert.deepEqual(overdueItems(data, ''), []);
  assert.deepEqual(overdueItems(null, PLAN_NOW), []);
  // 달이 바뀌는 날의 '어제'도 맞게 센다(11월 1일의 어제 = 10월 31일).
  assert.deepEqual(overdueItems({plans: [planRow('a', '시험', 'on', {event_day: '2026-10-31'}), planRow('b', '시험 둘', 'on', {event_day: '2026-10-30'})], reports: []}, '2026-11-01').map(i => i.eventId), ['b']);
  assert.equal(shortDay('2026-11-09'), '11. 9.');
  assert.equal(shortDay('x'), '');
});

test('이 달 일정 읽을 범위는 서울 달 첫날 0시부터 다음 달 첫날 0시까지', () => {
  assert.deepEqual(monthRange({year: 2026, month: 10}), {timeMin: '2026-10-31T15:00:00.000Z', timeMax: '2026-11-30T15:00:00.000Z'});
  assert.deepEqual(monthRange({year: 2026, month: 11}), {timeMin: '2026-11-30T15:00:00.000Z', timeMax: '2026-12-31T15:00:00.000Z'});
});

test('그날 목록 줄 ⋯ 메뉴: 보고할 일정은 [보고할 일정 ✓]·[빼기], 보고할까요?는 [빼기]', () => {
  assert.deepEqual(planRowMenuItems({status: 'todo'}).map(i => [i.id, i.label]), [['off', '보고할 일정 ✓'], ['skip', '빼기']]);
  assert.deepEqual(planRowMenuItems({status: 'ask'}).map(i => [i.id, i.label]), [['skip', '빼기']]);
  // 일정 메뉴(calendar-row-menu.mjs)의 켜진 글자와 같아야 한다.
  assert.match(readFileSync(new URL('../app/calendar-row-menu.mjs', import.meta.url), 'utf8'), /'보고할 일정 ✓'/);
});

test('달력 글: 보고할 일정이 없으면(plan 없음·빈 plan) 예전 글 그대로 — 표시·범례·안 쓴 보고 줄이 없다', () => {
  const base = calendarHtml(ctx());
  assert.equal(calendarHtml(ctx({plan: null})), base);
  assert.equal(calendarHtml(ctx({plan: {byDay: new Map(), overdue: []}, planColorOf: () => '#111111', dueOpen: true})), base);
  assert.doesNotMatch(base, /rv-plan|rv-due|rv-legend|rv-dot-todo|rv-dot-ask/);
});

test('달력 글: □ 보고할 일정·점선 □ 보고할까요?가 칸의 점·칸 안 줄·그날 목록에 같은 표시로, 단추는 공용 글자·아이콘 버튼', () => {
  const day = '2026-10-24';
  const items = planItems({plans: [planRow('p-todo', '시험 <b>간담회</b>', 'on', {event_day: day, starts_at: '2026-10-24T03:00:00.000Z'})], reports: []},
    [gEvent('p-ask', '시험 기자회견', {start: '2026-10-24T07:00:00.000Z', organizationIds: ['o1']})]);
  const html = calendarHtml(ctx({selectedDay: day, plan: {byDay: itemsByDay(items), overdue: []}, planColorOf: () => '#123456'}));
  const cell = html.match(new RegExp(`<td class="rv-cell[^"]*" data-rv-cell="${day}">.*?</td>`))[0];
  // 숫자 단추 이름: 보고·보고할 일정·보고할까요? 건수.
  assert.match(cell, /aria-label="10월 24일 \(토\) 사업 보고 2건 · 보고할 일정 1건 · 보고할까요\? 1건"/);
  // 점(폰): 3개까지 — 종류마다 하나씩(● □ 점선 □).
  const dots = cell.match(/<span class="rv-dots" aria-hidden="true">(.*?)<\/span><ul/)[1];
  assert.deepEqual([...dots.matchAll(/class="(rv-dot[^"]*)"/g)].map(m => m[1]), ['rv-dot', 'rv-dot rv-dot-todo', 'rv-dot rv-dot-ask']);
  // 칸 안 줄(PC): 시각 순(10:00 보고, 12:00 □, 14:00 보고, 16:00 점선 □). □ 줄은 글자 단추(보고 쓰기), 점선 □ 줄은 단추가 아니다.
  const lines = [...cell.matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1]);
  assert.equal(lines.length, 4);
  assert.match(lines[1], /^<span class="rv-title rv-plan" role="button" tabindex="0" data-rv-plan="p-todo" data-rv-plan-write="p-todo" title="시험 &lt;b&gt;간담회&lt;\/b&gt; · 보고할 일정" aria-label="보고 쓰기: 시험 &lt;b&gt;간담회&lt;\/b&gt;"><span class="rv-dot rv-dot-todo" aria-hidden="true" style="--meeting-color:#123456"><\/span>/);
  assert.match(lines[3], /^<span class="rv-title rv-plan rv-plan-wait" data-rv-plan="p-ask" title="시험 기자회견 · 보고할까요\?"><span class="rv-dot rv-dot-ask" aria-hidden="true"><\/span>/);
  assert.doesNotMatch(lines[3], /role="button"|tabindex/);
  assert.doesNotMatch(lines[1] + lines[3], /data-mrd-meeting/, '보고가 아니므로 보고 열기·끌어 옮기기 길에 걸리지 않는다');
  // 그날 목록: 보고 줄은 그대로, 보고할 일정 줄은 [보고 쓰기] ⋯ / [보고할까요?] ⋯.
  const list = html.slice(html.indexOf('<section class="rv-day-list"'));
  const rowsHtml = [...list.matchAll(/<article class="rv-row[^>]*>.*?<\/article>/g)].map(m => m[0]);
  assert.equal(rowsHtml.length, 4);
  assert.match(rowsHtml[1], /^<article class="rv-row rv-plan-row" data-rv-plan="p-todo" data-rv-plan-status="todo">/);
  assert.match(rowsHtml[1], /<h3>시험 &lt;b&gt;간담회&lt;\/b&gt;<\/h3><p>일정 · 12:00<\/p>/);
  assert.match(rowsHtml[1], /<button type="button" class="row-act rv-plan-write" data-rv-plan-write="p-todo" aria-label="보고 쓰기: [^"]*">보고 쓰기<\/button><button type="button" class="icon-btn rv-plan-more" data-rv-plan-more="p-todo" aria-label="[^"]* 메뉴" aria-haspopup="true"><span class="more-dots" aria-hidden="true">⋯<\/span><\/button>/);
  assert.match(rowsHtml[3], /data-rv-plan-status="ask">.*<p>일정 · 16:00 · 담당조직 연결됨<\/p>.*<button type="button" class="row-act rv-plan-ask" data-rv-plan-ask="p-ask"[^>]*>보고할까요\?<\/button>/);
  // 이 달에 보고할 일정이 있을 때만 범례 한 줄.
  assert.match(html, /<p class="rv-legend" aria-hidden="true">.*쓴 보고<\/span><span>.*보고할 일정<\/span><span>.*보고할까요\?<\/span><\/p>/);
  // 보고는 없고 보고할 일정만 있는 달: '맞는 사업 보고 없음' 대신 그 날이 목록에 나온다.
  const only = calendarHtml(ctx({rows: [], plan: {byDay: itemsByDay(items), overdue: []}}));
  assert.doesNotMatch(only, /맞는 사업 보고 없음/);
  assert.match(only, /<h3 class="rv-day-title">10월 24일 \(토\)<\/h3><article class="rv-row rv-plan-row"/);
});

test('달력 글: 칸 4줄 규칙은 보고할 일정을 합쳐 센다 — 넘치면 +n, 이름은 종류별 건수', () => {
  const day = '2026-10-12';
  const many = Array.from({length: 4}, (_, i) => meeting(id(301 + i), `보고${i + 1}`, `${day}T0${i}:00:00Z`));
  const items = planItems({plans: [planRow('late', '시험 저녁 일정', 'on', {event_day: day, starts_at: '2026-10-12T10:00:00.000Z'})], reports: []});
  const html = calendarHtml(ctx({rows: many, plan: {byDay: itemsByDay(items), overdue: []}}));
  const cell = html.match(new RegExp(`<td class="rv-cell[^"]*" data-rv-cell="${day}">.*?</td>`))[0];
  assert.equal((cell.match(/<span class="rv-title/g) || []).length, 3);
  assert.match(cell, /data-rv-more="2026-10-12" aria-haspopup="dialog" aria-label="10월 12일 \(월\) 사업 보고 4건 · 보고할 일정 1건 모두 보기">\+2</);
  // 점은 3개: 보고 넷이 앞서도 □ 하나는 꼭 보인다.
  assert.deepEqual([...cell.match(/<span class="rv-dots" aria-hidden="true">(.*?)<\/span><ul/)[1].matchAll(/class="(rv-dot[^"]*)"/g)].map(m => m[1]), ['rv-dot', 'rv-dot', 'rv-dot rv-dot-todo']);
});

test("달력 글: '안 쓴 보고 n' 한 줄은 접는 줄(details)이고 목록 줄마다 날짜·이름·[보고 쓰기]·⋯", () => {
  const due = overdueItems({plans: [planRow('d9', '시험 운영위', 'on', {event_day: '2026-11-09'}), planRow('d5', '시험 대표자 회의', 'on', {event_day: '2026-11-05'})], reports: []}, PLAN_NOW);
  const html = calendarHtml(ctx({plan: {byDay: new Map(), overdue: due}}));
  assert.match(html, /^<div class="rv-cal" data-rv-month="2026-10"><details class="rv-due" data-rv-due><summary><span class="rv-due-text"><b>안 쓴 보고 2<\/b> · 11\. 9\. 시험 운영위 외 1<\/span><i class="kptu-chev" aria-hidden="true"><\/i><\/summary><ul class="rv-due-list">/);
  assert.equal((html.match(/<li class="rv-due-row"/g) || []).length, 2);
  assert.match(html, /<li class="rv-due-row" data-rv-plan="d9"><span class="rv-dot rv-dot-todo" aria-hidden="true"[^>]*><\/span><span class="rv-due-day">11\. 9\.<\/span><span class="rv-due-name" title="시험 운영위">시험 운영위<\/span><span class="rv-plan-acts"><button type="button" class="row-act rv-plan-write" data-rv-plan-write="d9"/);
  // 펼쳐 둔 채 다시 그리면 펼친 채로(open), 다른 달의 안 쓴 보고뿐이면 범례는 없다.
  assert.match(calendarHtml(ctx({plan: {byDay: new Map(), overdue: due}, dueOpen: true})), /<details class="rv-due" data-rv-due open>/);
  assert.doesNotMatch(html, /rv-legend/);
});

test('그날 창 글: 보고할 일정 줄도 같은 표시, 오른쪽 글자 단추 — 보고 줄처럼 열리거나 끌리지 않는다', () => {
  const day = '2026-11-13';
  const list = [meeting(id(401), '시험 보고', '2026-11-13T00:00:00Z')];
  const items = planItems({plans: [planRow('w1', '시험 오후 일정', 'on', {event_day: day, starts_at: '2026-11-13T05:00:00.000Z'})], reports: []},
    [gEvent('w2', '시험 저녁 방문', {start: '2026-11-13T09:00:00.000Z', organizationIds: ['o1']})]);
  const html = dayWindowHtml({day, list, colorOf: () => '#808080', nameOf: m => m.title, plans: items, planColorOf: () => '#654321'});
  const rowsHtml = [...html.matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1]);
  assert.equal(rowsHtml.length, 3);
  assert.match(rowsHtml[0], /^<div class="rv-pop-row" role="button" tabindex="0" data-mrd-meeting="/);
  assert.match(rowsHtml[1], /^<div class="rv-pop-row rv-pop-plan" data-rv-plan="w1" title="시험 오후 일정"><span class="rv-dot rv-dot-todo" aria-hidden="true" style="--meeting-color:#654321"><\/span><span class="rv-pop-name">시험 오후 일정<\/span><span class="rv-pop-time">14:00<\/span><button type="button" class="row-act rv-plan-write" data-rv-plan-write="w1"/);
  assert.match(rowsHtml[2], /<span class="rv-dot rv-dot-ask" aria-hidden="true"><\/span><span class="rv-pop-name">시험 저녁 방문<\/span><span class="rv-pop-time">18:00<\/span><button type="button" class="row-act rv-plan-ask" data-rv-plan-ask="w2"/);
  assert.doesNotMatch(rowsHtml[1] + rowsHtml[2], /data-mrd-meeting|data-rv-from|role="button"/);
  // 보고할 일정이 없으면 예전 글 그대로.
  assert.equal(dayWindowHtml({day, list, colorOf: () => '#808080', nameOf: m => m.title, plans: []}), dayWindowHtml({day, list, colorOf: () => '#808080', nameOf: m => m.title}));
});

test('화면 연결(S58-10): 그리는 곳은 renderReportCalendar 하나, 저장은 서버 길만, 그림이 같으면 다시 그리지 않는다', () => {
  const team = readFileSync(new URL('../app/team.js', import.meta.url), 'utf8');
  const plans = readFileSync(new URL('../app/report-calendar-plans.js', import.meta.url), 'utf8');
  const rules = readFileSync(new URL('../app/report-calendar-plan.mjs', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/meeting-ui.css', import.meta.url), 'utf8');
  // 달력 글은 한 곳에서만 만든다(다른 곳이 표시를 덧그리지 않는다).
  assert.equal((team.match(/calendarHtml\(/g) || []).length, 1);
  assert.match(team, /planNow=reportPlans\?\.planView\(\{month:reportMonth,todayKey:seoulDateKey\(\),nameFilter:typeFilter\(\),reports:meetings\}\)\|\|null;box\.innerHTML=calendarHtml\(/);
  assert.match(team, /if\(planSig\(next\)===planSig\(planNow\)\)\{wantReportPlans\(\);return\}/);
  assert.match(team, /function reportViewClick\(e\)\{if\(planClick\(e\)\)return true;/);
  // 읽기·저장 모듈은 달력을 처음 그릴 때만 부른다(사업 보고 밖 화면의 첫 로딩에 싣지 않음).
  assert.match(team, /reportPlansFlight\|\|=import\('\.\/report-calendar-plans\.js'\)/);
  assert.doesNotMatch(team, /^import [^\n]*report-calendar-plans/m);
  // 기기 저장 없음, 작업공간 값을 스스로 정하지 않음(저장 길 report-plan-data.js에 맡김), 사라진 일정의 줄을 저절로 지우지 않음.
  // 기기 저장 API 이름은 저장소 검사(browser-storage-audit)가 글자로 막으므로 조각으로 만든다(app/ 전체는 그 검사가 본다).
  const deviceStore = new RegExp(['local', 'session'].map(x => x + 'Storage').concat('indexed' + 'DB', 'document\\.cookie').join('|'));
  for (const src of [plans, rules]) assert.doesNotMatch(src, deviceStore);
  assert.doesNotMatch(plans, /workspace_id|method: 'DELETE'|dropEventPlan/);
  assert.match(plans, /\/functions\/v1\/google-calendar\?action=events&timeMin=/);
  assert.doesNotMatch(rules, /document\.|window\.|fetch\(/);
  // 표시 모양은 CSS 한 곳: 빈 네모(이름 색)·점선 네모(회색). 그날 창에도 같은 모양.
  assert.match(css, /#meetingList \.rv-dot-todo\{border:1\.5px solid var\(--meeting-color,var\(--kptu-muted\)\)\}/);
  assert.match(css, /#meetingList \.rv-dot-ask\{border:1\.5px dashed var\(--kptu-faint\)\}/);
  assert.match(css, /\.rv-pop-row \.rv-dot-todo\{border:1\.5px solid var\(--meeting-color,var\(--kptu-muted\)\)\}/);
  assert.match(css, /\.rv-pop-row \.rv-dot-ask\{border:1\.5px dashed var\(--kptu-faint\)\}/);
});
// S58-16 BIZ-달력우클릭창뜸: 보고 메뉴는 한 벌 — 창 밖(달력·사진 보기 우클릭)에서 여는 길(menuAt)도 창 ⋯와 같은 부품·항목·동작이고 창을 열지 않는다.
// [수정]만 그때 창을 열고, [종류 바꾸기]는 보던 화면에 그대로 둔다(목록 보기로 옮겨 고르지 않음 — reveal:false).
test('보고 메뉴 한 벌: 창 밖 메뉴(menuAt)는 창 ⋯와 같은 부품, 창을 열지 않고 [수정]만 그때 창', () => {
  const mrd = readFileSync(new URL('../app/meeting-round-detail.js', import.meta.url), 'utf8');
  const kindSheet = readFileSync(new URL('../app/report-kind-sheet.js', import.meta.url), 'utf8');
  assert.equal((mrd.match(/createAnchoredMenu\(\{id:'mrdMoreMenu'/g) || []).length, 1);
  assert.match(mrd, /window\.KPTUMeetingRoundDetail=\{open:mrdOpenMeeting,menuAt:mrdMenuAt,/);
  const at = mrd.match(/async function mrdMenuAt\([\s\S]*?\n\}/)[0];
  assert.match(at, /mrdEnsureMoreMenu\(\)\.open\(trigger,\{at\}\)/);
  // STAB113b: 그 보고를 읽는 사이 다시 그려지면 열 메뉴도 열린 메뉴와 같은 길(keepMenus → outsideMenu.follow)로 같은 보고의 새 줄을 따른다.
  assert.match(at, /const pending=\{id,trigger\};mrdOutsidePending=pending;/);
  assert.match(at, /trigger=pending\.trigger;mrdOutside=\{meeting:m,trigger,/);
  assert.match(mrd, /get active\(\)\{const a=mrdMoreMenu\?\.active;return a&&mrdMenuOut\(a\.trigger\)\?a:mrdOutsidePending\}/);
  assert.doesNotMatch(at, /mrdOpenMeeting|mrdOpen\(|mrdLoadMeeting/);
  assert.match(mrd, /onAction:\(button,active\)=>\{const act=button\.dataset\.mrdMore,out=mrdMenuOut\(active\.trigger\);if\(act==='edit'\)\{if\(out\)void mrdOutsideEdit\(out\);else mrdStartEdit\(\)\}else if\(act==='kind'\)mrdChangeKind\(active\.trigger,out\);else if\(act==='area'\)void mrdChangeArea\(active\.trigger,out\);else if\(act==='delete'\)void mrdDeleteMeeting\(out\);else if\(act==='merge'\|\|act==='unmerge'\)\{const m=out\?out\.meeting:mrdCurrent,/); // REC-한회의로잇기 PR-4: [다른 보고에 합치기]·[두 보고로 되돌리기]도 같은 메뉴의 보고(창 안이면 mrdCurrent, 창 밖이면 그 줄의 보고)
  assert.match(mrd, /parent:trigger=>trigger\.closest\('#meetingRoundDetailModal,\[role="dialog"\]'\)\|\|document\.body/);
  assert.match(mrd, /async function mrdOutsideEdit\(\{meeting,trigger,before\}\)\{\n  before\?\.\(\);[^\n]*\n  const id=String\(meeting\.id\);await mrdOpenMeeting\(id\);/);
  assert.match(mrd, /saveReportKind\(m\.id,kind,\{reveal:!out\}\)/);
  assert.match(kindSheet, /export async function saveReportKind\(id,kind,\{reveal=true\}=\{\}\)/);
  assert.match(kindSheet, /if\(reveal\)window\.KPTUMeetingColumns\?\.select\?\.\(\{id:String\(id\)\}\)/);
});

test("S67-16 planItems: 주요 일정·제목의 조직 이름도 점선 □ '보고할까요?'(이유 함께), 힌트가 없으면 예전 판정", () => {
  const data = {plans: [], reports: [], orgs: [{id: 'o1', name: '가짜지부', aliases: [], active: true}], areaEventIds: new Set(['area1'])};
  const events = [gEvent('press', '예시 기자회견'), gEvent('title', '가짜지부 간담회'), gEvent('area1', '점심 약속'), gEvent('plain', '그냥 약속'), gEvent('meet', '시험 회의')];
  const items = planItems(data, events);
  assert.deepEqual(items.map(i => [i.eventId, i.status, i.reason]).sort(), [['area1', 'ask', 'major'], ['press', 'ask', 'major'], ['title', 'ask', 'org']]);
  assert.equal(itemMeta(items.find(i => i.eventId === 'press')), '일정 · 10:00 · 주요 일정');
  assert.equal(itemMeta(items.find(i => i.eventId === 'title')), '일정 · 10:00 · 담당조직 연결됨');
  // 힌트(조직 목록·사업영역 행)를 못 읽었으면 붙인 조직·주요 일정 이름 기준만 남는다.
  assert.deepEqual(planItems({plans: [], reports: []}, events).map(i => i.eventId), ['press']);
});
