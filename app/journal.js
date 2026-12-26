import {waitHtml, waitInlineHtml, emptyHtml, failHtml, barHtml} from './wait-state.js';
import {HEAD_MARK_HTML} from './head-mark.mjs'; // S67-64 UI-윗줄한줄: 폰 윗줄 맨 앞 WORK ON 아이콘(공용 글자)
// JOURNAL-일지 2단계(업무일지): the [일지] side of the schedule tab (?view=journal). This module is the only renderer of
// #journalRoot: the week's day-number row (Monday to Sunday, ‹ › moves a week)
// → the chosen day: "오늘 한 줄" on top, then that day's materials (일정·끝낸 할 일·조직 소식·회의·행사 결과 — JOURNAL-일지카드정리,
// then 프로젝트 소식·할 일 예정·자료실 새 자료·공유 페이지 — JOURNAL-주간보고허브),
// gathered on screen and never stored. [주간 정리]'s [복사] (beside [주간보고 한글 파일 만들기], journal-hwpx.js) copies the week as
// text in the weekly report form's order (journal-weekly.js weeklyReportText; 2026-10-21 사용자 승인). JOURNAL-주간정리다듬기
// (2026-10-22 사용자 결정): the top row has no copy button on either side any more.
// JOURNAL-오늘한줄목록: [저장] adds the typed line under the input (saving order, oldest first) and empties the input.
// Pressing a line turns it into an edit box in place with [저장][취소][삭제]; a removed line can be put back for 5 seconds
// ([되돌리기], the app's existing undo notice). Each line also ends in one small ⋯ (shared row-more: 수정·삭제), the same on the
// phone and the PC and always shown (WEEKLY-화면정돈 ⑤, 2026-11-28).
// Only the lines are saved (journal-data.js, kind=work). A material group that cannot be read shows its own notice and
// [다시 시도]; the lines still work. A typed, unsaved line stays in memory per day until the owner changes.
// JOURNAL-주간보고허브 1단계: four more groups (프로젝트 소식·할 일 예정·자료실 새 자료·공유 페이지). A group with nothing on
// the day is not drawn as a box and is not named (JOURNAL-다듬기 removed the "기록 없는 묶음: …" line).
// JOURNAL-주간보고허브 2단계: [하루 | 주간 정리] above the week. [주간 정리] hides the day row and the day card and shows the same
// week's materials (the same reads, read once) in the weekly report's order (journal-weekly.js builds and draws it into
// [data-journal-weekly], a box this module owns). The chosen side is kept in memory only (not in browser storage).
// JOURNAL-하루개편 (2026-10-22 요청함 14:26·12:55): the [하루] card from top to bottom is ① 오늘 한 줄 → ② 할 일 / 한 일 (PC side by
// side from 761px, phone one above the other; 기한 지난 것 one folded line; JOURNAL-할일바로처리: each 할 일 line starts with a circle —
// pressing it completes the task (the task screen's own toggleTask) and the line moves to 한 일 with a 5-second [되돌리기]; each line's
// ⋯ holds [내일로 · 기한 바꾸기 · 고치기 · 지우기] (한 일: [다시 할 일로 · 고치기]) — on a PC (≥761) the ⋯ shows only on the line the
// pointer is over or focus is in, on the phone it is always shown; results are a short toast, not a line under the list) → ③ 그날 나온 챙길 것 (todo-radar.js draws it; this module only gives it its place) →
// ④ 주간보고 재료 in the report's order (회의·활동 결과 → 사업 소식 → 조직 소식) (JOURNAL-그밖의기록삭제: ⑤ 그 밖의 기록은 없앰).
// journal-data.js dayCard() builds the model; renderDay() below is the one renderer of ② and ④⑤ (the parts above are unchanged).
// ⑥ Every line opens its original (openOriginal): an organization or project record opens that screen at that record and
// highlights it for a moment; an update's ⋯ has [원래 업데이트 보기]. On a PC (≥761) the organization/project opens on its own
// screen (one history entry, so one back or the top line's ← returns here); on the phone it opens over this screen as the app's
// usual window (its own history entry), so one back also returns. Coming back by back/← keeps this card as it was (no re-read)
// and the same scroll and focus.
import {rowMore} from './row-more.js';
import {inputLineHtml, inputLineSaveHtml, cameraButtonHtml, syncInputLine} from './input-line.mjs'; // CAMPOS: 공용 입력 줄(칸 안 카메라·칸 아래 글자 단추)
import {fitAll, fitHeight} from './auto-grow.js'; // UI-줄입력늘어나기: 글만큼 늘어나는 공용 칸
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import {weekStart, viewWeekStart, weekDays, shiftWeek, todayKey, ownerScope, readWorkWeek, changeWorkDay, validateWorkLine, WORK_LINE_MAX,
  workLines, addLine, readWeekScheduleEvents, readDoneTasksWindow, readBasketUpdates, readOrgUpdates, readProjectUpdates,
  readWeekMeetings, readWeekDocuments, readWeekSharePages, readScheduleEvents, DONE_TASK_DAYS, WEEK_READ_CAP,
  dayCard, shownItems, freshOnly, savedWeekScheduleEvents, DAY_SOURCES, dueDay, dayRangeNote, readWeekDrafts, requestDayDraft, readWeekCalls, readTaskMeetingNames, readUpcomingMilestones, readUnwrittenReports, dayBefore} from './journal-data.js';
import {dueLabel, shortDay} from './task-due.mjs';
import {openGoogleEvent, openGoogleEventMenu, eventAttrs, bindLineHold} from './event-open.js';
import {planMarkOf, planMarkEl, planMarkSuffix, REPORT_MARKS_CHANGED} from './report-plan-mark.js'; // BIZ-보고할일정 PR B: 그날 일정 줄 제목 앞 ✓(보고 씀)·□(보고할 일정)
import {shouldAskDraft, draftFor, draftMaterial} from './journal-draft-model.mjs';
import {createTaskInline, objectParticle} from './task-inline.js';
import {applyCheckPop} from './check-motion.js';
import {currentTaskId, isNewId} from './task-new.mjs';
import {liveTasks} from './home-tasks-live.js';
import {loadDocumentCategories} from './document-categories.js';
import {formatSeoulTime, seoulParts, seoulDateKey, seoulClock} from './meeting-time.js';
import {offerUndoNotice} from './basket-record-delete.js';
import {requestTagsHtml, normalizeRequests, noteRequests} from './update-requests.js';
import {requestBasketNoteFrom, requestNoteDocFrom, requestTaskOpen, takeBasketReturn} from './basket-note-tasks.js';
import {flashRecord, orgRecordSelector} from './record-flash.js';
import {scopeKey, hasLines, keepLines} from './work-scope-model.mjs';
import {readKinds, changeKind, changeRule} from './journal-meeting-kinds.js';
import {mountHomeSummary} from './home-summary.js';
import {homeAsks, homeAsksKnown, HOME_ASKS_EVENT} from './home-asks.js'; // HOME-잊지말기한줄: 할 일 칸 맨 아래 '잊지 말기 n ›'(숫자 주인 하나)
import {forgetLine} from './home-forget-line.js';
import {mountHomeRepeat} from './home-repeat.js'; // HAB-홈(요청 4184): [하루] 맨 위 '습관' 한 줄 + 시트(home-repeat.js가 유일한 renderer)
import {mountHomeResurface} from './home-resurface.js'; // READ-밑줄다시보기(요청 4214): [하루] 맨 아래 '다시 볼 밑줄' 한 줄(home-resurface.js가 유일한 renderer)
import {applyHomeCells} from './home-cells.mjs'; // HOME-줄마다두칸(요청 3949): 폴드 펼침 [하루] 칸을 줄마다 두 칸씩 짝짓는 자리 계산 한 곳
import {createTodaySheet} from './home-today-sheet.js'; // HOME-오늘한장 TODAY-1: 일정 칸 아래 습관·기억할 것·못 한 것·요일 줄·잊지 말기 입구(줄 틀만, 그리는 때는 renderSchedule)
import {mountDayFill} from './home-day-fill.js'; // HOME-하루채우기: 오늘 사진·읽을 만한 글·이런 기록은 어때요?(세 칸의 renderer)
import {readDayPicks, askDayPicks, markSuggestDone, setSuggestDone} from './home-day-picks-data.js'; // HOME-하루채우기 ②·③ 서버 결과(ai-assist·owner 표)
import {createDayPlan} from './day-plan.js'; // DAY-열고닫기: 맨 위 줄 끝 입구에서 펼치는 시작 전 준비(운영자 작업공간만 — 서버 답이 참일 때만 입구가 생긴다)
import {dayLines} from './day-lines-model.mjs';
import {readWorkDay} from './journal-data.js';
import {urgentLine} from './home-urgent-model.mjs'; // HOME-급한것(요청 4510): 홈 맨 위 '급한 것' 한 줄 계산은 이 모델 하나
import {aiOn} from './ai-on.mjs'; // 이용자 기능 줄이기(이슈 5071)
import {homeCardOff, hideHomeCard, HOME_OFF_EVENT} from './home-off.js'; // S67-52 HOME-칸끄기: 끈 칸은 그리지도 AI에 묻지도 않는다(서버 화면 기억 view_prefs.home_off)
import {myFeaturesOrNull, featuresNow} from './my-features.js';
import {notify} from './small-notice.js';
import {lastWeekOf, lastMonthOf, homeLineDay as reviewLineDay, homeMonthLineDay as reviewMonthLineDay} from './my-review-model.mjs'; // MY-주간월간정리 1단계: [하루] '지난주 돌아보기' 한 줄(일·월요일만)
import {sendEvents, sendDone} from './home-day-picks-model.mjs';
import {RECORD_ONE_FROM} from './record-window-model.mjs'; // ORG/BIZ-기록하나로: 전환 주부터 보고 표 = 창 부품(옛 주는 옛 화면 그대로)
import {keepMenus} from './anchored-menu.js';
import {googleLinkState, startGoogleLink, linkText} from './google-link.js'; // MULTI-처음쓰는사람 ①: 구글 연결 없음 안내
import {photoBriefTargets} from './weekly-photo-material.mjs'; // WEEKLY-재료전체 ②: 설명이 없는 기록 사진
import {word} from './brand/brand.mjs';
import {voiceButtonHtml} from './voice-model.mjs'; // REC-말로남기기: 홈 머리 줄 [말](받아쓰기가 되는 곳만, 처음부터 그 모양)
import {WEEK_HEAD_ONE_LINE_QUERY, weekRangeShort, weekNumberShort} from './org-biz-tabs.mjs'; // WEEKLY-머리한줄: 폰·폴드 주간 보고 머리 한 줄(폭 기준 한 곳)

// ORG-묶음순서: the shared organization order (window.KPTUOrganizationOrder) orders the 조직 소식 sections.
await import('./organization-order.js').catch(() => {});
// [주간 정리] places project records in the project tree and its order (PRJ-3단): the shared project catalog.
await import('./project-catalog.js').catch(() => {});
// PERF-첫로딩 P2(docs/design/first-load.md 6절): [주간 정리]·한글 파일 상자 모듈(journal-weekly-kit.js)은 하루 화면에 쓰지 않아
// 맨 위 정적 import에서 뺐다. 하루 화면이면 앱 첫 화면이 보인 뒤에, [주간 정리]로 열거나 바꾸면 바로 부른다(한 번만, 실패하면 다음에 다시).
// 다 오기 전 [주간 정리]는 기다림 표시만 그리고, 오면 그 자리를 다시 그린다(이 화면이 유일한 renderer — 그리는 곳은 그대로).
let W = null, kitFlight = null;
const appShown = () => new Promise(resolve => {
  const next = () => requestAnimationFrame(() => setTimeout(resolve, 0));
  if (document.querySelector('#appView')?.classList.contains('kptu-ui-ready')) return next();
  window.addEventListener('kptu:app-ui-ready', next, {once:true});
});

(() => {
if (window.KPTUJournal) return;
const root = document.querySelector('#journalRoot');
if (!root) return;
const rt = window.KPTURuntime;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const monthDay = day => formatSeoulTime(day, {month:'long', day:'numeric'});
const longDay = day => formatSeoulTime(day, {month:'long', day:'numeric', weekday:'long'});
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']; // seoulParts().weekday 순서(일=0)
const length = text => [...String(text ?? '')].length;

// HOME-업무일지홈(2026-10-30 명진 시안 v2 확정): 이 화면이 홈이다(#homeView, 라우터 이름 home). 위에서부터
//   날짜 제목·이번 주 날짜 줄(‹ 26 … 1 › 이번 주, 오늘은 갈색 테두리) → (QUICK-입력정리 2026-11-28: 아래 고정 입력 막대는 지움)
//   → [그날 일정 | 할 일] 두 칸(PC 좌우, 폰 위아래) → 오늘 한 일(오늘 한 줄 + 끝낸 할 일) → 주간보고 재료.
//   그날 나온 챙길 것 상자는 없앴다(요약 줄의 '챙길 것 n'이 정리함으로 간다). [하루 | 주간 정리]는 머리줄 오른쪽 끝.
// S71-41 HOME-머리한줄(사용자 요청 11/26): 폰 틀(~760px)은 따로 있던 '전체 검색' 칸 줄이 없고,
//   이 머리줄 맨 오른쪽 돋보기(… · 찾기)를 누르면 전체 검색 화면의 머리 줄 칸(global-search.js openHere — 이 줄과 같은 첫 줄 자리)에 바로 입력.
//   PC 틀(761px~)은 맨 위 줄 '전체 검색' 칸이 그대로라 돋보기는 폰 틀에서만 보인다(journal.css).
// NAV-조직사업합침(2026-11-28 사용자 09:23 "주간보고 페이지를 홈화면에서 빼고", 10:55 "조직 사업 관리에 세 번째 탭으로"):
//   머리줄의 [하루 | 주간 보고] 전환은 없앴다. 홈(라우터 home)은 [하루]뿐이고, 주간 쪽은 [조직·사업] › [주간 보고](라우터 weekly)다.
//   두 화면은 이 칸(#homeView · #journalRoot)과 이 모듈(그리는 주인·상태 하나)을 같이 쓰고, 어느 쪽인지(mode)는 들어온 화면이 정한다(enter).
//   주간 쪽 내용·확정 막대·동작은 그대로이고, 그 위 큰 탭 줄은 org-biz-tabs.js가 그린다(머리 아이콘·찾기는 폰 머리줄과 겹쳐 주간 쪽에서 뺀다, journal.css).
root.innerHTML = `<div class="journal-head">${HEAD_MARK_HTML}<b class="journal-day-title" data-journal-title aria-live="polite"></b><div class="journal-week-nav"><button type="button" class="icon-btn" data-journal-prev aria-label="이전 주">‹</button><div class="journal-days" data-journal-days role="group" aria-label="이번 주 날짜"></div><button type="button" class="icon-btn" data-journal-next aria-label="다음 주">›</button><button type="button" class="secondary" data-journal-today>이번 주</button></div><button type="button" class="journal-find" data-journal-find aria-label="전체 검색"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4"/></svg></button></div>
<p class="journal-status" data-journal-status role="status" aria-live="polite"></p>
<div class="journal-repeat" data-journal-repeat hidden></div>
<div class="journal-urgent" data-journal-urgent hidden></div>
<section class="journal-day" data-journal-day>
<div class="journal-top-cols" data-journal-top-cols><section class="journal-group journal-schedule" data-journal-schedule aria-label="그날 일정"></section><section class="journal-tasks" data-journal-tasks aria-label="할 일"></section></div>
<div class="journal-day-right" data-journal-day-right>
<section class="journal-done-day" data-journal-done-day aria-labelledby="journalDoneTitle"><div class="journal-schedule-head"><span class="journal-head-name"><h4 class="journal-heading" id="journalDoneTitle" data-journal-done-title>오늘 한 일</h4></span><button type="button" class="journal-schedule-cal" data-journal-diary-open>오늘 하루 기록 ›</button></div>
<form class="journal-line" data-journal-line data-enter-save novalidate><label class="a11y-only" for="journalLineInput">오늘 한 줄</label>${inputLineHtml({
  input: '<textarea id="journalLineInput" rows="2" data-journal-input data-autogrow data-keep-breaks data-enter-field="single" placeholder="한 줄로 남겨 보세요" aria-describedby="journalLineCount journalLineStatus"></textarea>',
  tools: cameraButtonHtml({attrs: 'data-journal-add-photo'}) + '<input type="file" accept="image/*" multiple hidden data-journal-add-photo-file>',
  left: '<small id="journalLineCount" data-journal-count></small><small class="journal-ai-note" data-journal-ai-note hidden>AI 초안 · 수정해서 [저장]하면 확정</small>',
  save: inputLineSaveHtml({attrs: 'data-journal-save', type: 'submit'}),
  below: '<p id="journalLineStatus" class="journal-line-status" data-journal-line-status role="status" aria-live="polite"></p>'})}</form>
<div class="journal-done-tasks" data-journal-done-tasks></div>
</section>
<div class="journal-fill" data-journal-fill hidden></div>
<div class="journal-materials" data-journal-materials></div>
</div>
<div class="journal-resurface" data-journal-resurface hidden></div>
</section>
<section class="journal-weekly" data-journal-weekly-root aria-labelledby="journalWeeklyTitle" hidden><h3 id="journalWeeklyTitle" class="a11y-only" tabindex="-1" data-journal-weekly-title></h3><div class="journal-weekly-body" data-journal-weekly></div></section>`;
const $ = selector => root.querySelector(selector);
// HOME-업무일지홈: 잊지 말기 숫자(메뉴 '홈' 표시)·그날 첫 찾기(home-summary.js). 화면에 그리는 것은 없다.
const homeTop = mountHomeSummary({root:document.querySelector('#homeView') || root, rt});
// HAB-홈(요청 4184, 설계 docs/design/repeat-tracks.md 6절 가안): 고른 날의 '습관' 한 줄. 칸 끄기('repeat')면 그리지도 읽지도 않는다.
// 요청 4890번(2026-12-21 사용자 결정 "습관은 오히려 맨위 한줄로 독립"): 습관 줄은 '오늘 한 장' 칸 안이 아니라 홈 맨 위(급한 것 줄 위) 독립 한 줄이다. 줄의 자리(요소)는 위 틀이 한 번 만들고 여기서 잡는다.
const repeatHost = $('[data-journal-repeat]');
const reviewSlot = document.createElement('div'); reviewSlot.className = 'journal-review-slot'; reviewSlot.dataset.journalReview = ''; reviewSlot.hidden = true;
const forgetSlot = document.createElement('div'); forgetSlot.className = 'journal-forget-end-slot'; forgetSlot.dataset.journalForgetEnd = '';
// 기억할 것 값이 온 때: 칸이 그 값을 기다리던 중이면 그때 한 번 그린다(이미 그린 뒤면 부품이 그 줄의 값만 채운다).
let sheetOn = false, remindLate = false, remindTimer = 0;
// TODAY-2: 어제 결과를 안 쓴 사업 보고(아래 refreshUnwritten). null = 읽지 않음, {status:'loading'|'ok', scope, day, items}
let unwritten = null, unwrittenRun = 0;
const sheet = createTodaySheet({rt, isOff:id => homeCardOff(id), onHide:id => hideHomeCard(id), reviewSlot, forgetSlot,
  onRemind:() => { if (sheetOn && $('[data-journal-schedule] [data-journal-sheet-wait]')) renderSchedule(currentCard()); }});
const repeatLine = mountHomeRepeat({host:repeatHost, rt, today:() => todayKey(), scope:() => ownerScope(rt), isOff:() => homeCardOff('repeat'), onHide:() => hideHomeCard('repeat')});
window.addEventListener(HOME_OFF_EVENT, () => repeatLine.render(selected, {hidden:mode === 'week'}));
// READ-밑줄다시보기(요청 4214, 설계 docs/design/highlight-resurface.md): 오늘이면 매일 '다시 볼 밑줄' 한 줄. 칸 끄기('resurface')면 그리지도 읽지도 않는다.
const resurfaceLine = mountHomeResurface({host:$('[data-journal-resurface]'), rt, today:() => todayKey(), scope:() => ownerScope(rt), isOff:() => homeCardOff('resurface')});
window.addEventListener(HOME_OFF_EVENT, () => resurfaceLine.render(selected, {hidden:mode === 'week'}));
const days = $('[data-journal-days]'), input = $('[data-journal-input]'), lineStatus = $('[data-journal-line-status]'), status = $('[data-journal-status]');
// HOME-하루채우기: [하루] 오늘 한 일 아래 세 칸(home-day-fill.js가 유일한 renderer). 사진·일기 쓰기는 그날 일기 화면으로 간다(일기 저장은 일기 화면 몫).
// HOME-오늘사진은사진으로(S73-07): '오늘 사진' 칸의 썸네일·+n·[사진 보기 ›]는 일기가 아니라 [사진] 화면의 그날로 간다(썸네일은 그 사진 크게 보기).
const openPhotoDay = (day, key = '') => import('./photo-day-request.mjs').then(req => { req.requestPhotoDay(day, {key, scope:ownerScope(rt)}); window.KPTURouter?.go?.('photos', {source:'delegated'}); }).catch(() => {});
// HOMEFOLD2 [오늘 하루 기록 ›]: 그날 하루 기록 화면. 다른 '원문 열기'와 같은 공용 이동(openFrom)이라 하루 기록이 연 그날 상세가 그 기록 칸을 이어받아 뒤로가기 한 번에 홈으로 돌아온다.
const openDiaryDay = day => import('./diary-data.js').then(diary => { diary.requestDiaryDay(day); goView('diary'); }).catch(() => {});
// ③ [일기 쓰기]: 그날 일기 쓰기 창을 제안 한 줄이 채워진 채로 연다. 저장하면 그 제안을 서버 표에서 '썼음'으로(다른 기기에서도 사라짐).
const writeDiary = (day, text, id) => import('./diary-data.js').then(diary => {
  diary.requestDiaryWrite(day, text, () => {
    const picks = dayPicks.key === `${ownerScope(rt)}:${day}` ? dayPicks.state : null;
    if (picks && !picks.suggests.done.includes(id)) picks.suggests.done = [...picks.suggests.done, id];
    void markSuggestDone(day, id, rt);
  });
  window.KPTURouter?.go?.('diary', {source:'delegated'});
}).catch(() => {});
// REC-말로남기기(요청 4213): 머리 줄 찾기 돋보기 앞 [말] — 화면을 처음 그리는 이 자리에서 한 번만 넣는다(받아쓰기가 없는 곳은 단추 자체가 없음).
$('[data-journal-find]')?.insertAdjacentHTML('beforebegin', voiceButtonHtml());
// S67-52 [빼기]: 그 제안을 서버 표의 suggests_done에 더해(일기를 쓴 제안과 같은 칸 — 다른 기기·새로고침에도 안 보임) 바로 빼고, 위쪽 작은 알림 [되돌리기]로 되살린다.
const doneOf = day => (dayPicks.key === `${ownerScope(rt)}:${day}` ? dayPicks.state?.suggests : null);
function dropSuggest(day, id) {
  const sug = doneOf(day);
  if (!sug || sug.done.includes(id)) return;
  sug.done = [...sug.done, id]; renderFill();
  void setSuggestDone(day, id, true, rt);
  notify('기록 제안을 뺐어요.', {label:'기록 제안 빼기', undo: async () => {
    const now = doneOf(day);
    if (now) { now.done = now.done.filter(x => x !== id); renderFill(); }
    return setSuggestDone(day, id, false, rt);
  }});
}
// HOME-읽을만한글넓힘(사용자 2026-11-28): ② 글 줄을 누르면 그 글의 글 보기(News 글 상세 — 요약·시사점·원문)로. 뒤로가기 한 번 = 홈(openOnScreen).
const openRead = id => Promise.all([import('./news-request.mjs'), import('./source-open.js')])
  .then(([req, src]) => { if (req.requestNewsOpen({type:'news', id})) return src.openOnScreen('outside'); }).catch(() => {});
// ② 칸 ⋯ [관심 주제]: News '관심 주제'와 같은 서버 표(app_now_interests)를 고치는 작은 창 + 기본 주제(home-read-topics.mjs). 다음 고르기부터 쓴다.
const openReadTopics = trigger => Promise.all([import('./small-form-modal.js'), import('./now-interests.js'), import('./home-read-topics.mjs')])
  .then(([modal, ni, topics]) => modal.openFormModal({id:'homeReadTopics', title:'관심 주제', ok:false, className:'hrt-modal', trigger,
    foot:'읽을 만한 글은 이 주제에 맞춰 선택해요. 바꾼 주제는 다음 선택부터 써요.',
    fill: body => { body.innerHTML = '<div class="now-interests hrt-box" data-home-read-topics></div>'; ni.createNowInterests({box:body.firstElementChild, defaults:topics.DEFAULT_READ_TOPIC_NAMES}).load(); return null; },
    onSubmit: async () => true})).catch(() => {});
const dayFill = mountDayFill($('[data-journal-fill]'), {rt, owner:() => ownerScope(rt), onOpenDay:openPhotoDay, onWrite:writeDiary, onDrop:dropSuggest, onOpenRead:openRead, onReadTopics:openReadTopics, onLayout:layoutCells});
// 칸을 끄거나 다시 켜면 그 자리를 다시 그린다(켰으면 서버에 다시 묻는다 — 끈 동안은 기록 제안을 고르지 않았으므로).
window.addEventListener(HOME_OFF_EVENT, () => { if (!fillReady) return; if (dayPicks.askedSlot && !homeCardOff('suggests')) dayPicks.askedSlot = ''; renderFill(); });

let owner = ownerScope(rt), epoch = 0, sharedEpoch = 0;
// start = 지금 보는 주의 첫날. [하루] 날짜 줄은 일요일~토요일(viewWeekStart), [주간 정리]는 보고 주 월요일~일요일(weekStart) — WEEK-일요일시작.
// 주를 정하는 곳은 weekOf 하나(홈 ↔ 주간 보고로 들어올 때 enter가 고른 날의 그 쪽 주로 옮긴다).
let start = viewWeekStart(todayKey()), selected = todayKey();
let lines = new Map(), linesState = 'loading';
// JOURNAL-오늘한일업무개인: [주간 정리](화면·초안 복사·한글 파일 상자)에 넣는 '한 줄'은 업무 줄만. 서버 AI(ai-assist work_scope)가 그 주 줄을
// 가르고 업무라고 답한 줄만 남긴다(애매하면 빼기). 판단은 저장하지 않고 이 메모리에만 둔다 — 줄이 바뀌면(열쇠가 바뀜) 다시 묻는다.
// 하루 화면·달력·일기는 줄을 그대로 보인다(lines). 묻는 동안은 '불러오는 중', 묻지 못하면 '불러오지 못함'([다시 시도]).
let lineScope = {key:'', status:'idle', drop:null};
function reportLines() {
  if (linesState !== 'ok' || !hasLines(lines)) return {lines, linesState};
  const key = scopeKey(owner, start, lines);
  if (lineScope.key !== key || lineScope.status === 'loading' || lineScope.status === 'idle') return {lines:new Map(), linesState:'loading'};
  if (lineScope.status === 'failed') return {lines:new Map(), linesState:'failed'};
  return {lines:keepLines(lines, lineScope.drop), linesState:'ok'};
}
function askScope() {
  if (mode !== 'week' || linesState !== 'ok' || !hasLines(lines)) return;
  const key = scopeKey(owner, start, lines);
  if (lineScope.key === key && lineScope.status !== 'idle') return;
  const asked = W.requestWorkScope(start, rt).then(r => r, () => ({ok:false})).then(r => {
    if (lineScope.key !== key) return;
    lineScope = r.ok ? {key, status:'ok', drop:r.drop} : {key, status:'failed', drop:null};
    renderWeekly_();
  });
  lineScope = {key, status:'loading', drop:null, asked};
}
let materials = {};
// JOURNAL-회의종류표시: my list of meeting kinds left out of the weekly report ({status:'loading'|'ok'|'unknown', list}); read once per visit.
let kinds = {status:'loading'}, kindsBusy = false;
// WEEKLY-환류: 주간보고 기억(내 프로필 칸 weekly_schedule_memory, weekly-schedule-memory.js) — read with the kinds; memoryUi = the folded list's state.
let memory = {status:'loading'}, memoryUi = {open:false, busy:false, status:'', error:false, undo:null};
// S46-22: [주간 정리] 제안 [×]·다시 넣기·[풀기] 상태(undo = 방금 뺀 제안 하나).
let pickUi = {busy:false, undo:null, status:'', error:false};
// WEEKLY-자료요약 화면 ②: 자료 줄 [고치기]·[빼기]·[넣기] (그 주 임시저장 draft.docs, weekly-draft-store.js). fileUi = memory only.
const freshFileUi = () => ({editing:null, value:'', saving:false, status:'', error:false, open:new Set()});
let fileUi = freshFileUi();
// MTG-기록겹침거르기 4단계: overlapFor = 겹침 확인을 이미 한 주 읽기(epoch). 겹쳐서 뺀 줄 접힘·[되살리기]는 S48-49 A·S61-27에서 코드째 없앴다(판정은 서버 표 그대로).
let overlapFor = -1;
let doneDays = DONE_TASK_DAYS; // days of finished tasks the Edge really covered (3 on an older Edge)
let drafts = new Map(), saving = false;
// JOURNAL-오늘한줄초안: days this visit already asked the server for an AI draft (owner:day; memory only, the server keeps one a day).
const draftAsked = new Set();
// HOME-업무일지홈 B: 할 일 id → 연결된 사업 보고 이름들(loadTaskMeetings).
let taskMeetings = new Map();
// 'day' (the day card) or 'week' ([주간 정리]); memory only.
let mode = 'day';
const weekOf = (day, m = mode) => (m === 'week' ? weekStart(day) : viewWeekStart(day));
// [주간 정리] 4. 산하 조직 현황 화면 상태(WEEKLY-메뉴짝짓기 P6: AI 요약 버튼·고치기는 없앰 — 줄은 주별 조직보고 표).
let orgUi = {busy:false, status:'', error:false, editing:null, open:new Set()};
// WEEKLY-임원요청정리: the request table's edit row (memory only; the rows themselves are saved on the server).
// where: 고치기를 연 자리('weekly' = [주간 정리], 'box' = 한글 파일 상자 1. 요청사항, S46-27). 고치는 줄은 그 자리에만 그린다.
const freshExec = () => ({editing:null, draft:{}, status:'', error:false, invalid:'', saving:false, where:'weekly', untilFor:''});
let execUi = freshExec();
const current = (run, scope) => run === epoch && scope === ownerScope(rt);
// PERF-첫로딩 '연 화면 유지'(요청함 11/02 00:13 2)): 같은 주를 다시 열면(다른 탭에 갔다 옴) 보던 화면을 그대로 두고 뒤에서 새 자료만 읽어 바꾼다.
// refreshing = 그렇게 조용히 다시 읽는 중인 칸(자료 열쇠·'lines'·'kinds'). 기다림 표시는 내지 않지만, 자동으로 하는 일(초안 묻기·겹침 확인)은
// 새 자료가 다 온 뒤에만 한다. 탭 메모리뿐(기기 저장 없음).
let refreshing = new Set();
const waiting = key => !materials[key] || materials[key].status === 'loading' || refreshing.has(key);
// 조용히 다시 읽는 칸이 남아 있는 동안 #journalRoot[data-journal-refreshing](글자·모양 없음). 다시 읽은 칸을 다 그린 뒤 사라진다 — 시험·수치 잴 때의 '다 왔다' 신호.
const markRefreshing = () => root?.toggleAttribute('data-journal-refreshing', refreshing.size > 0 || !!weeklyFrame);
// V93-PF1(요청 3880): 읽기가 하나 올 때마다 [주간 보고] 전체(주 기록 모델 계산 + 칸 다시 그리기)를 바로 다시 그리면, 첫 열기 때 읽기 20여 개가
// 따로따로 도착해 같은 계산·그리기를 20여 번 하느라 다음 읽기 시작까지 막혔다(폰은 4배). 읽기 도착은 다음 화면 그림 때 한 번으로 모아 그린다
// (그리는 주인은 그대로 renderWeekly_ 하나). 사람이 누른 동작(고치기·저장)은 지금처럼 바로 그린다. 모아 둔 그림이 남은 동안도 '다 왔다' 신호는 켜 둔다.
let weeklyFrame = 0, weeklyBox = false;
function queueWeekly({refreshBox = true} = {}) {
  if (mode !== 'week') return;
  weeklyBox ||= refreshBox;
  if (weeklyFrame) return;
  weeklyFrame = requestAnimationFrame(() => { const box = weeklyBox; weeklyFrame = 0; weeklyBox = false; renderWeekly_({refreshBox:box}); markRefreshing(); });
  markRefreshing();
}
// 하루 카드는 [하루]를 볼 때만 그린다 — [주간 보고]에서 읽기가 도착할 때는 숨은 하루 카드를 그리지 않고, [하루]로 바뀔 때(render·쪽 바꾸기) 그린다.
const renderDayShown = () => { if (mode !== 'week') renderDay(); };

// S71-41 HOME-머리한줄: 폰 첫 줄(날짜 · [하루|주간 보고] · 찾기)에 날짜가 다 안 들어가면 짧은 꼴('11월 26일 (목)', 주는 '11.23 ~ 11.29')로 쓴다.
// 실제 폭을 재어 고른다(그래도 넘치면 끝 말줄임 — journal.css). 화면 폭이 바뀌면 다시 잰다. 글자의 주인은 이 함수 하나.
let titleText = {full: '', short: ''};
function fitTitle() {
  const title = $('[data-journal-title]'); if (!title) return;
  if (titleText.oneLine) { fitWeekHead(title); return; }
  title.textContent = titleText.full;
  if (title.clientWidth && title.scrollWidth > title.clientWidth) title.textContent = titleText.short;
}
// 화면 폭이 바뀌거나 홈이 다시 보일 때(숨어 있던 동안은 폭 0) 다시 잰다. 폰 틀은 날짜 칸 폭이 글자와 상관없어(journal.css 바탕 폭 0) 되풀이되지 않는다.
// 머리줄 자체도 본다: 한 줄 모양에서 날짜가 줄어든 꼴로 멈춘 뒤 폭이 넓어지면(날짜 칸 크기는 그대로) 넓은 꼴로 되돌린다.
if (window.ResizeObserver) { const watch = new ResizeObserver(() => { if (titleText.full) fitTitle(); }); watch.observe($('[data-journal-title]')); watch.observe($('.journal-head')); }
// WEEKLY-머리한줄(2026-11-29 사용자 결정 A안, docs/design/approved/org-tab-view-menu.md 'D'): 폰·폴드(앱 폭 884px까지)의 [주간 보고]는
// 큰 탭 줄 한 줄 오른쪽 끝에 ‹ 11.23–29 › — 날짜는 늘 짧은 꼴(같은 달 '11.23–29', 달이 바뀌면 '11.30–12.6'), [이번 주]는 다른 주를 볼 때만 있다
// (이번 주면 자리도 없음). 자리·글자 크기는 journal.css, 폭 기준은 org-biz-tabs.mjs 한 곳. PC(885px~)는 지금 모양(긴 날짜 · [이번 주] 늘 있음).
const oneLineQuery = typeof matchMedia === 'function' ? matchMedia(WEEK_HEAD_ONE_LINE_QUERY) : null;
const weekOneLine = () => mode === 'week' && !!oneLineQuery?.matches;
// WEEKLY-머리한줄 ②(검증 '남은 문제' — 폴드 접힘 344 + 큰 글자 + 달이 바뀌는 주 + [이번 주]에서 날짜가 '9…'로 잘림): 한 줄에 다 안 들어가면
// 이 한 곳에서 차례로 줄인다. 큰 탭 짧은 이름(org-biz-tabs.js, 폭 기준)은 이미 앞 단계이고, 그래도 날짜가 잘리면
//   ① [이번 주]를 글자 대신 작은 그림 단추(읽는 이름 '이번 주')로 → ② 그래도 잘리면 날짜를 주차 꼴 '40주차'(읽는 글은 날짜 범위 그대로).
// 주차 꼴은 사업 관리 기간 고르기 '46주차 (11.09~11.15)'와 같은 말이다(날짜를 '9.28–'처럼 자르거나 두 줄로 꺾지 않는다).
// 매번 넓은 꼴부터 그려 재고 들어가는 첫 꼴에 멈춘다(같은 일 안 — 화면에는 최종 꼴만 보임). 말줄임(…)으로 끝나는 일이 없다.
const TODAY_ICON = '<svg class="journal-today-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 6h14v13H5zM5 10h14M9 4v4M15 4v4"/><circle cx="12" cy="14.5" r="1.8"/></svg>';
function setTodayIcon(button, icon) {
  if (button.hasAttribute('data-journal-today-icon') === icon) return;
  button.toggleAttribute('data-journal-today-icon', icon);
  if (icon) { button.innerHTML = TODAY_ICON; button.setAttribute('aria-label', '이번 주'); button.title = '이번 주'; }
  else { button.textContent = '이번 주'; button.removeAttribute('aria-label'); button.removeAttribute('title'); }
}
function fitWeekHead(title) {
  const button = $('[data-journal-today]'), head = title.closest('.journal-head');
  const fits = () => title.scrollWidth <= title.clientWidth
    && (!button || button.hidden || button.getBoundingClientRect().right <= head.getBoundingClientRect().right + 0.5);
  if (button) setTodayIcon(button, false);
  title.textContent = titleText.full;
  if (fits()) return;
  if (button && !button.hidden) { setTodayIcon(button, true); if (fits()) return; }
  title.innerHTML = `<span aria-hidden="true">${esc(titleText.week)}</span><span class="a11y-only">${esc(titleText.full)}</span>`;
}
oneLineQuery?.addEventListener?.('change', () => { if (mode === 'week') renderWeek(); });
function renderWeek() {
  const list = weekDays(start), today = todayKey(), last = list[6];
  // HOME-업무일지홈: 머리줄 제목은 [하루]면 고른 날('10월 30일 금요일'), [주간 정리]면 그 주 범위.
  const first = seoulParts(list[0]), end = seoulParts(last), oneLine = weekOneLine();
  titleText = oneLine ? {full: weekRangeShort(first, end), short: weekRangeShort(first, end), week: weekNumberShort(list[0]), oneLine: true}
    : mode === 'week'
    ? {full: `${monthDay(list[0])} ~ ${first.month === end.month ? `${end.day}일` : monthDay(last)}`, short: `${first.month + 1}.${first.day} ~ ${end.month + 1}.${end.day}`}
    : {full: longDay(selected), short: `${monthDay(selected)} (${formatSeoulTime(selected, {weekday:'short'})})`};
  const thisWeekBtn = $('[data-journal-today]');
  if (thisWeekBtn) { thisWeekBtn.hidden = oneLine && start === weekStart(today); if (!oneLine) setTodayIcon(thisWeekBtn, false); }
  fitTitle();
  days.replaceChildren(...list.map((day, i) => {
    const button = document.createElement('button'), line = workLines(lines.get(day)).length > 0;
    button.type = 'button'; button.className = 'journal-date'; button.dataset.journalDate = day;
    const weekday = seoulParts(day).weekday;
    if (weekday === 0 || weekday === 6) button.classList.add(weekday === 0 ? 'sunday' : 'saturday');
    if (day === today) { button.setAttribute('aria-current', 'date'); button.classList.add('ds-today'); }
    button.setAttribute('aria-pressed', String(day === selected)); button.classList.toggle('ds-day-sel', day === selected);
    button.setAttribute('aria-label', `${longDay(day)}${line ? ', 한 줄 있음' : ''}`);
    button.innerHTML = `<span class="journal-weekday" aria-hidden="true">${WEEKDAYS[weekday]}</span><span class="journal-num ds-day-num${day === today ? ' ds-today-num' : ''}" aria-hidden="true">${seoulParts(day).day}</span>`;
    return button;
  }));
}
// HOME-업무일지홈: the chosen day is the head's title ([data-journal-title]) at every width, so the day card has no title line of its own
// (it is named by aria-label) and the PC top line stays "홈" (no kptu:where-item name).
function syncDayTitle() {
  const box = $('[data-journal-day]'); if (!box) return;
  box.querySelector('[data-journal-day-title]')?.remove(); box.removeAttribute('aria-labelledby'); box.setAttribute('aria-label', longDay(selected));
}
function renderLine({keepStatus = false} = {}) {
  syncDayTitle();
  // JOURNAL-오늘한줄초안: a day with no line shows its AI draft (not saved as a line yet) in dim text until it is edited or saved.
  const typed = drafts.get(selected), ai = typed === undefined && linesState === 'ok' ? aiDraft(selected) : '';
  input.value = typed ?? ai;
  input.classList.toggle('is-ai-draft', !!ai);
  $('[data-journal-ai-note]').hidden = !ai;
  // HOMEFOLD(명진 "입력칸은 안 잠궈"): 하루 기록 잠금은 '보기'만 막는다. 입력칸·[📷]·[저장]은 잠겨 있어도 켜 둔다(줄 목록만 아래에서 숨김).
  const shut = saving || linesState === 'loading';
  input.disabled = shut;
  $('[data-journal-save]').disabled = shut; $('[data-journal-add-photo]').disabled = shut;
  if (!keepStatus) lineStatus.textContent = linesState === 'failed' ? '저장된 한 줄을 불러오지 못했어요. 지금 쓰면 그날 목록에 더해 저장해요.' : '';
  count();
  renderList();
}
// HOMEFOLD2(명진 "홈화면에서 보여주지 말고 그냥 오늘 일기로 가는 링크만"): 홈에는 줄 목록을 그리지 않는다. 입력칸 아래 줄 대신 머리 오른쪽 링크 하나 —
// 그날 하루 기록 화면(그 날짜)으로 간다. 줄 수는 읽어 온 뒤에만 붙이고, 잠겨 있으면 글자만(누르면 하루 기록 화면의 기존 잠금 풀기).
function renderList() {
  const link = $('[data-journal-diary-open]');
  const n = linesState === 'ok' ? workLines(lines.get(selected)).length : 0;
  const today = selected === todayKey();
  link.textContent = `${today ? '오늘' : '그날'} 하루 기록${n ? ` ${n}줄` : ''} ›`;
  link.setAttribute('aria-label', `${today ? '오늘' : '그날'} 하루 기록 열기${n ? ` (${n}줄)` : ''}`);
}
function count() {
  fitHeight(input); // UI-입력칸자동높이: 글만큼 아래로(처음 두 줄, 화면 절반에서 칸 안 스크롤) — 공용 auto-grow.js
  const n = length(input.value.trim());
  const counter = $('[data-journal-count]');
  counter.textContent = `${n}/${WORK_LINE_MAX}자`;
  counter.classList.toggle('over', n > WORK_LINE_MAX || /[\r\n]/.test(input.value));
  syncInputLine(input); // CAMPOS: 글이 비면 [저장] 흐림(글이 바뀌는 모든 길이 count()를 부른다)
}
// ── JOURNAL-하루개편: ② 할 일 / 한 일 and ④ 주간보고 재료 (one renderer: renderDay) ──
// Each drawn line that opens something gets a key into `opens` (rebuilt on every draw).
let opens = new Map(), openSeq = 0;
// JOURNAL-할일바로처리: the Google task data stays where it is read (materials.tasks, one read for the whole week). The line's
// circle and ⋯ are the shared task-inline.js (TASK-바로처리통일), which changes a task only through the task screen's own functions
// (window.KPTUGoogleTasks toggleTask / deleteTask / openEditor) or the editor's update action (task-due.mjs moveTaskToDay) and asks
// this screen to draw the change (apply / saved / removed below). selfBusy > 0 while this screen itself changes a task, so the change
// event it causes does not trigger a second read.
let selfBusy = 0;
const keyFor = target => { if (!target) return ''; const key = `j${++openSeq}`; opens.set(key, target); return key; };
const WIDE = window.matchMedia?.('(min-width:761px)');
// One line: the text is a button that opens the original. Update lines keep the request tags (JOURNAL-요청표시) in front.
function itemRow(item) {
  const li = document.createElement('li');
  li.className = 'journal-item';
  const key = keyFor(item.open);
  const main = document.createElement(key ? 'button' : 'span');
  main.className = 'journal-item-open';
  if (key) { main.type = 'button'; main.dataset.journalOpen = key; main.setAttribute('aria-label', `${item.text} (원본 열기)`); }
  main.innerHTML = requestTagsHtml(item.requests, esc);
  main.append(item.text);
  if (normalizeRequests(item.requests).length) li.dataset.journalRequests = normalizeRequests(item.requests).join(' ');
  const body = document.createElement('div'); body.className = 'journal-item-body'; body.append(main);
  // 회의·활동 결과: '보고 안 함' kinds are dimmed; the result's first line (or "결과 아직 없음") sits under the title.
  if (item.hidden) { li.dataset.journalReportOff = ''; main.insertAdjacentHTML('beforeend', ' <small class="journal-report-off">보고 안 함</small>'); }
  if ('summary' in item) body.insertAdjacentHTML('beforeend', item.summary ? `<p class="journal-item-summary">${esc(item.summary)}</p>` : '<p class="journal-item-summary journal-no-result" data-journal-no-result>결과 아직 없음</p>');
  li.append(body);
  // MNU2(요청 3791번, RC1-08): 조직·사업에 보낸 업데이트 줄의 ⋯ [원래 글 보기](항목 1개짜리)는 없앴다 — 줄 글을 누르면 그 조직·사업의 기록이 열린다(data-journal-open).
  return li;
}
const listOf = items => { const ul = document.createElement('ul'); ul.className = 'journal-items'; ul.append(...items.map(itemRow)); return ul; };
// A task line: circle (complete; a filled circle on a finished one) + the text (opens the task) + ⋯ (journal.css shows it only on the
// hovered / focused line on a PC, always on the phone — ui-standard.css [data-task-inline-row]). [기한 바꾸기] is task-inline.js's date box.
function taskRow(item, {pending}) {
  const li = itemRow(item);
  li.dataset.journalTask = item.id; li.classList.add('journal-task-item');
  const name = item.text;
  // HOME-업무일지홈 B·C: 할 일 줄 끝에 기한(작은 진회색, task-due.mjs dueLabel — 없으면 안 씀)과 연결된 사업 보고 이름(흐린 글씨).
  // 할 일 화면처럼 제목 바로 아래 작은 줄(제목 버튼 글자에는 섞지 않는다).
  const open = li.querySelector('.journal-item-open');
  if (open && pending) {
    const due = dueLabel(dueDay(item.task)), meetings = taskMeetings.get(item.id);
    const parts = [due ? `<small class="task-due-text" data-journal-task-due>${esc(due)}</small>` : '', meetings?.length ? `<small class="task-meeting-text" data-journal-task-meeting>${esc(meetings.join(' · '))}</small>` : ''].filter(Boolean);
    if (parts.length) open.insertAdjacentHTML('afterend', `<span class="journal-task-meta">${parts.join('<span aria-hidden="true"> · </span>')}</span>`);
  }
  if (pending) {
    const check = document.createElement('button');
    check.type = 'button'; check.className = 'journal-check'; check.dataset.journalComplete = item.id;
    check.setAttribute('aria-label', `${name} 완료`); check.disabled = taskLine.isBusy(item.id);
    li.prepend(check);
  } else {
    const mark = document.createElement('span');
    mark.className = 'journal-check is-done'; mark.setAttribute('aria-hidden', 'true');
    li.prepend(mark);
    applyCheckPop(li, item.id); // UI-누름움직임: 방금 끝내 '한 일'로 옮겨 온 줄만 체크 움직임을 이어서 보인다
  }
  li.dataset.taskInlineRow = '';
  const more = document.createElement('button');
  more.type = 'button'; more.className = 'journal-more-btn task-inline-more'; more.dataset.journalTaskMenu = item.id;
  more.setAttribute('aria-label', `${name} 더 보기`); more.setAttribute('aria-haspopup', 'true'); more.setAttribute('aria-expanded', 'false');
  more.setAttribute('aria-controls', 'journalTaskMenu'); more.disabled = taskLine.isBusy(item.id);
  more.innerHTML = '<span class="more-dots" aria-hidden="true">⋯</span>';
  li.append(more);
  return li;
}
// 마지막 확인: 오늘이면 시각만, 다른 날이면 날짜까지.
const checkedText = at => { const day = seoulDateKey(new Date(at)); return `${day === todayKey() ? '' : `${shortDay(day)} `}${seoulClock(new Date(at))}`; };
function partNotes(box, part) {
  if (part.capped) box.insertAdjacentHTML('beforeend', `<p class="journal-muted" data-journal-capped>이 주에 ${WEEK_READ_CAP}개가 넘어 앞의 ${WEEK_READ_CAP}개만 모였어요.</p>`);
  // MULTI-처음쓰는사람 ①: 구글 연결이 아직 없으면 고장 글 대신 "무엇을 하면 되는지 한 줄 + 버튼 하나"(일정 화면과 같은 연결 흐름).
  const link = part.link && linkText(part.key, part.link);
  if (part.failed && link) {
    box.insertAdjacentHTML('beforeend', `<p class="journal-muted journal-link-note" data-journal-link="${esc(part.key)}">${esc(link.line)} <button type="button" class="secondary journal-link-btn" data-journal-connect="${esc(part.key)}">${esc(link.button)}</button></p>`);
    return;
  }
  if (part.failed) {
    box.dataset.failed = '';
    // UI-전수디자인점검 F24: 공용 실패 한 줄(wait-state.js .wait-fail 모양 — 작은 빨간 글자 + 작은 [다시]), 조사는 이름 끝 받침으로.
    // 요청 4823: 앞서 본 값(저장본)으로 그린 칸은 '새로 불러오지 못했어요 · 마지막 확인 …'. 빈 줄이어도 '없음'이라고 쓰지 않는다.
    const name = esc(part.label), what = part.savedAt !== undefined ? `${name}${objectParticle(part.label)} 새로 불러오지 못했어요${part.savedAt ? ` · 마지막 확인 ${checkedText(part.savedAt)}` : ''}`
      : `${name}${part.items.length || part.partial ? ' 일부를' : objectParticle(part.label)} 불러오지 못했어요. 한 줄은 그대로 쓸 수 있어요.`;
    box.insertAdjacentHTML('beforeend', `<p class="wait-fail journal-failed" data-journal-failed role="alert">${what} <button type="button" class="wait-retry" data-journal-retry="${part.key}">다시</button></p>`);
  }
}
function partBox(part, {heading = 'h4'} = {}) {
  const box = document.createElement('section');
  box.className = 'journal-group'; box.dataset.journalGroup = part.key;
  const head = document.createElement(heading); head.className = 'journal-heading'; head.textContent = part.label; box.append(head);
  if (part.loading) { box.insertAdjacentHTML('beforeend', waitHtml({rows:2})); return box; }
  if (part.sections.length) for (const section of part.sections) {
    const wrap = document.createElement('div');
    wrap.className = 'journal-org'; wrap.dataset.journalOrg = section.name;
    const name = document.createElement('p'); name.className = 'journal-org-name'; name.textContent = section.name;
    wrap.append(name, listOf(section.items.map((text, i) => ({text, requests:section.tags?.[i], open:section.opens?.[i]}))));
    box.append(wrap);
  } else if (part.items.length) box.append(listOf(part.items));
  partNotes(box, part);
  return box;
}
// HOME-업무일지홈: 할 일 칸(그날 일정 칸 오른쪽, 폰은 아래)은 그날 기한인 할 일 + 기한 지난 것(HOME-기한지남펼침: 늘 펼친 목록)이고, 끝낸 할 일(한 일)은
// 아래 '오늘 한 일' 칸에 오늘 한 줄 목록 다음으로 그린다. 둘 다 이 함수가 유일한 renderer다.
// MENU-자리나머지: 할 일 ⋯ 메뉴를 연 채 할 일 칸이 다시 그려져도(다시 읽기·다른 화면 알림) 열린 메뉴는 같은 할 일의 새 ⋯에 붙고, 없어지면 닫힌다(공용 keepMenus).
function renderTasks(card) { const out = keepMenus([taskLine.menuFollower], {attrs: ['data-journal-task-menu']}, () => renderTasksNow(card)); layoutCells(); return out; }
function renderTasksNow(card) {
  const host = $('[data-journal-tasks]'), part = card.tasks, range = {doneDays};
  // DAY-열고닫기 E(닫은 뒤 조용히): 오늘 하루를 닫은 동안 오늘의 할 일 칸은 그리지 않는다(끝낸 할 일은 아래 '오늘 한 일'에 그대로). [다시 열기] 한 번이면 평소대로.
  const quiet = selected === todayKey() && dayPlan.quiet();
  const box = document.createElement('section');
  box.className = 'journal-group journal-task-col'; box.dataset.journalGroup = 'todo';
  const head = document.createElement('div'); head.className = 'journal-schedule-head';
  // DAY-열고닫기: 오늘 칸은 허용 답까지 받은 뒤 한 번에 그린다(고른 것이 맨 위로 오는 차례가 나중에 바뀌지 않게). 답은 앱을 열 때 받는 기능 목록에서 바로 정해지고, 허용된 작업공간만 한 번 더 묻는다.
  const waiting = part.loading || (selected === todayKey() && dayPlan.pending());
  // HOME-기한지남펼침: 머리 숫자는 그날 할 일만 센다(기한 지난 것 수는 그 목록 자기 머리 줄에).
  const count = waiting || (part.failed && !part.todo?.length) ? '' : String((part.todo || []).length); // 못 읽었으면 '0'이라고 하지 않는다(요청 4823)
  head.innerHTML = `<span class="journal-head-name"><h4 class="journal-heading">${selected === todayKey() ? '오늘 할 일' : '할 일'}</h4><small class="journal-head-count" data-journal-todo-count>${count}</small></span><button type="button" class="journal-schedule-cal" data-journal-tasks-open aria-label="할 일 화면 열기">할 일 ›</button>`;
  box.append(head);
  if (waiting) box.insertAdjacentHTML('beforeend', waitHtml({rows:2}));
  else {
    // DAY-열고닫기: 오늘 [시작]에서 고른 꼭 할 것이 맨 위(고른 차례). 고른 것이 없거나 허용이 아니면 원래 차례 그대로.
    const items = selected === todayKey() ? dayPlan.pickedFirst(part.todo || []) : part.todo || [];
    if (items.length) { const ul = document.createElement('ul'); ul.className = 'journal-items'; ul.append(...items.map(item => { const li = taskRow(item, {pending:true}); if (selected === todayKey() && dayPlan.isPicked(item.id)) li.dataset.dayPlanPicked = ''; return li; })); box.append(ul); }
    else if (!part.failed) { const note = dayRangeNote('todo', selected, range); box.insertAdjacentHTML('beforeend', emptyHtml(note || '없음')); }
    // HOME-오늘한장 TODAY-1(사용자 결정 2·4): 기한 지난 할 일은 이 칸이 아니라 '오늘 한 장'의 '못 한 것' 줄(오늘을 볼 때)로 옮겼다(같은 것을 두 군데 그리지 않음).
    // '잊지 말기 n' 줄도 '오늘 한 장' 끝 입구 하나뿐이다(폰 하단바 위 띠 없음 — 사용자 결정 7).
  }
  const after = document.createElement('div');
  partNotes(after, {...part, key:'tasks', label:'할 일', items:[...(part.todo || []), ...(part.done || [])]});
  if (quiet) host.replaceChildren(); else host.replaceChildren(box, ...after.childNodes);
  // 오늘 한 일: 끝낸 할 일 줄(한 줄 목록 아래).
  const doneHost = $('[data-journal-done-tasks]'), done = document.createElement('section');
  done.className = 'journal-group journal-task-col journal-done-col'; done.dataset.journalGroup = 'done'; done.setAttribute('aria-label', '끝낸 할 일');
  if (part.loading) done.insertAdjacentHTML('beforeend', waitHtml({rows:1}));
  else if (part.done?.length) { const ul = document.createElement('ul'); ul.className = 'journal-items'; ul.append(...part.done.map(item => taskRow(item, {pending:false}))); done.append(ul); }
  else if (!part.failed) { const note = dayRangeNote('done', selected, range); if (note) done.insertAdjacentHTML('beforeend', emptyHtml(note)); }
  doneHost.replaceChildren(done);
  $('[data-journal-done-title]').textContent = selected === todayKey() ? '오늘 한 일' : '그날 한 일';
}
// JOURNAL-하루일정다시: 그날 일정 above 오늘 한 줄 — one line per event (time + the calendar's color bar + title; same look as the calendar's
// list rows), [달력 ›] at the right of the heading line. A line opens the calendar's own edit window (openOriginal 'event').
function eventRow(item) {
  const li = document.createElement('li');
  li.className = 'journal-event';
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'journal-item-open journal-event-open'; button.dataset.journalOpen = keyFor(item.open);
  // BIZ-보고할일정 PR B: 규칙(report-plan-model.mjs)이 일정 원본의 제목·시작을 보므로 그 주에 읽어 둔 Google 일정에서 찾는다. 없으면 표시 없음.
  const plan = planMarkOf((shownItems(materials, 'events') || []).find(e => e.id === item.id && (e.calendarId || 'primary') === item.open?.calendarId));
  button.setAttribute('aria-label', `${item.text}${planMarkSuffix(plan)} (일정 열기)`);
  const time = document.createElement('span'); time.className = 'journal-event-time'; time.textContent = item.time;
  const bar = document.createElement('span'); bar.className = 'journal-event-bar'; bar.setAttribute('aria-hidden', 'true');
  if (item.color) bar.style.setProperty('--journal-event-color', item.color);
  const title = document.createElement('span'); title.className = 'journal-event-title'; title.textContent = item.title;
  if (plan) title.prepend(planMarkEl(plan));
  button.append(time, ' ', bar, ' ', title);
  // 요청 3791 MU2-9(사용자 확정 12/08 '모두 ㅇ'): 홈 일정 줄도 달력과 같은 일정 메뉴(PC 우클릭·폰 꾹 누르기, bindScheduleMenu).
  if (item.open?.type === 'event' && item.open.id) { button.dataset.googleEvent = item.open.id; button.dataset.googleCalendar = item.open.calendarId || 'primary'; }
  li.append(button);
  return li;
}
// 요청 3791 MU2-9: 그날 일정 칸(일정 줄·달력에 이어진 D-day 칩)에서 PC 우클릭·폰 꾹 누르기 = 달력과 같은 일정 메뉴(수정·보고할 일정·담당조직 연결·결과 남기기·삭제,
// calendar-context-menu.js). 새 메뉴를 만들지 않고 event-open.js의 공용 길만 부른다. 칸 하나에 한 번만 붙인다(칸은 다시 그려도 그대로 남는다).
function bindScheduleMenu(host) {
  if (!host || host.dataset.journalEventMenu) return;
  host.dataset.journalEventMenu = '';
  bindLineHold(host, {selector:'[data-google-event]', onHold:(line, x, y) => { void openGoogleEventMenu(line, x, y).catch(() => { status.textContent = '메뉴를 열지 못했어요. 다시 시도해 주세요.'; }); }});
}
function renderSchedule(card) { renderScheduleBody(card); layoutCells(); }
function renderScheduleBody(card) {
  const host = $('[data-journal-schedule]'), part = card.events;
  // FOLD-넓은화면 ④(S57-16): 폴드 두 단에서 [머리·목록·알림]만 왼쪽 칸에 두고 '다가오는 일' 줄은 두 칸 폭 전체로 올리려고 묶음(.journal-schedule-body)을 둔다.
  // 폰·PC에서는 display:contents라 묶음이 없는 것과 같은 모양(journal.css).
  const body = document.createElement('div'); body.className = 'journal-schedule-body';
  const head = document.createElement('div'); head.className = 'journal-schedule-head';
  head.innerHTML = `<span class="journal-head-name"><h4 class="journal-heading">${selected === todayKey() ? '오늘 일정' : '그날 일정'}</h4><small class="journal-head-count" data-journal-events-count>${part.loading || (part.failed && !part.items.length) ? '' : part.items.length}</small></span><button type="button" class="journal-schedule-cal" data-journal-calendar aria-label="이 날 달력 보기">달력 ›</button>`;
  body.append(head);
  // HOME-오늘한장: '오늘 한 장'(sheet.el, 습관 줄이 들어 있다)은 떼었다 붙이지 않는다 — 떼면 넘친 습관 칩 줄의 옆 밀림이 0으로 돌아가
  // 열린 습관 입력 칸이 누른 이름에서 떨어진다(1280 끝 칩). 그 앞 내용만 새로 그린다.
  for (const kid of [...host.children]) if (kid !== sheet.el) kid.remove();
  host.prepend(body);
  bindScheduleMenu(host);
  // HOME-오늘한장 TODAY-1(설계 3-4): 오늘을 볼 때 이 칸은 일정·할 일·기억할 것 값이 다 온 뒤 한 번 그린다(줄 수가 그 뒤에 바뀌지 않게).
  // 기억할 것만 1.5초 넘게 늦으면 그 줄을 '…'로 그리고 값만 나중에 채운다(home-today-sheet.js). 그 전까지는 칸 전체가 기다림 모양 하나.
  // 요청 4823: 할 일이 늦어도(멈춰도) 같은 규칙이다 — 전에는 할 일 답이 올 때까지 다 받은 일정까지 가려져 칸이 비어 보였다.
  // 저장본으로 먼저 그릴 때는 일정 줄은 바로 보이고, '오늘 한 장' 줄들 자리만 기다린다.
  const today = selected === todayKey();
  const sheetWait = today && !remindLate && (card.tasks.loading || dayPlan.pending() || !sheet.remindReady() || unwritten?.status === 'loading');
  if (!part.loading && sheetWait && !remindTimer) remindTimer = setTimeout(() => { remindTimer = 0; remindLate = true; if ($('[data-journal-schedule] [data-journal-sheet-wait]')) renderSchedule(currentCard()); }, 1500);
  const waitSheet = () => { sheet.el.remove(); body.insertAdjacentHTML('beforeend', waitHtml({rows:2})); body.lastElementChild?.setAttribute('data-journal-sheet-wait', ''); };
  if (part.loading || (sheetWait && part.savedAt === undefined)) { waitSheet(); return; }
  // 저장본을 보이며 새로 읽는 동안은 글자 없이 맨 위 가는 줄만.
  if (part.refreshing) body.insertAdjacentHTML('beforeend', barHtml());
  if (part.items.length) { const ul = document.createElement('ul'); ul.className = 'journal-events'; ul.append(...part.items.map(eventRow)); body.append(ul); }
  else if (!part.failed) body.insertAdjacentHTML('beforeend', emptyHtml('없음', {attrs: 'data-journal-events-empty'}));
  partNotes(body, part);
  // S49-12: 앞으로 다가오는 큰 일(D-n)은 그날 일정이 아니므로 일정 목록·'없음' 아래에 '다가오는 일' 작은 이름표와 따로 둔다.
  const dday = ddayLine();
  if (dday) host.insertBefore(dday, sheet.el.parentNode === host ? sheet.el : null);
  if (sheetWait) { waitSheet(); return; }
  // 못 한 것: 읽는 중이면 모름(null → '…'), 못 읽었고 앞서 본 값도 없으면 'failed'(없음이라고 쓰지 않는다), 구글 연결 전이면 false(줄 없음).
  const missed = !today || card.tasks.loading ? null : card.tasks.link ? false : card.tasks.failed && card.tasks.savedAt === undefined ? 'failed' : card.tasks.overdue || [];
  const sheetEl = sheet.paint({today, missed:today && dayPlan.pending() ? null : today && dayPlan.quiet() ? false : missed, taskRow, unwritten: unwritten?.status === 'ok' && unwritten.scope === ownerScope(rt) ? unwritten.items : [], reportRow: itemRow}); // 닫은 동안에는 '못 한 것' 줄도 없다(업무 숫자 조용히). 허용 답 전에는 값 자리만('…')
  if (host.lastElementChild !== sheetEl) host.append(sheetEl);
}
// HOME-업무일지홈: 옛 홈 '주요 일정' D-day 칩(사업영역 주요 일정, 오늘부터 3개)은 오늘을 볼 때 그날 일정 칸 맨 위 한 줄. 3일 안은 진한 테두리.
// 달력에 이어진 것은 그 일정 수정 창(event-open.js), 아니면 그 사업영역 창. 못 읽거나 없으면 줄 없음.
function ddayLine() {
  const read = materials.milestones;
  if (selected !== todayKey() || read?.status !== 'ok' || !read.items?.length) return null;
  const line = document.createElement('div'); line.className = 'journal-dday'; line.dataset.journalDday = ''; line.setAttribute('aria-label', '다가오는 일');
  line.innerHTML = '<small class="journal-dday-label">다가오는 일</small>' + read.items.map(m => `<button type="button" class="journal-dday-chip${m.days <= 3 ? ' is-soon' : ''}" data-journal-dday-project="${esc(m.project_id)}" ${m.google_event_id ? eventAttrs(m.google_event_id, m.google_calendar_id) : ''}>${m.days === 0 ? 'D-day' : 'D-' + m.days} ${esc(m.title)}</button>`).join('');
  return line;
}
// FORGET-소식합치기(11/08): 옛 '기억할 통화·텔레그램' 묶음은 잊지 말기 '소식' 줄로 옮겼다(forget-list.js·forget-news-data.js). 서버 표는 그대로.
const currentCard = () => dayCard(materials, selected, {kinds, tree:materials.catalog?.status === 'ok' ? materials.catalog.items : null});
// BIZ-보고할일정 PR B: 표시(✓·□)가 바뀌면 그날 일정 칸만 그 칸의 주인(renderSchedule)이 다시 그린다(그릴 표시가 없으면 알림이 오지 않는다).
window.addEventListener(REPORT_MARKS_CHANGED, () => { if (materials.events?.status === 'ok' && $('[data-journal-schedule]')) renderSchedule(currentCard()); });
// CAL-일정사본맞추기(S86-06): 일정을 어디서 고치든(홈에서 연 일정 창·달력 끌기·사업영역 창) 지우든, 홈의 그날 일정·'다가오는 일'·주간 일정이
// 같은 신호(kptu:calendar-changed) 하나로 다시 읽는다 — 화면마다 따로 들고 있는 사본을 두지 않는다. 읽는 동안 옛 줄은 그대로(quiet).
window.addEventListener('kptu:calendar-changed', () => {
  if (!$('[data-journal-schedule]')) return;
  for (const key of ['events', 'upcoming', 'milestones']) if (materials[key]?.status === 'ok') void loadGroup(key, undefined, undefined, true);
});
// HOME-급한것(요청 4510·4696·4890, 고른 안 docs/design/approved/home-urgent.md): 홈(오늘) 맨 위 한 줄 `지남 n · 오늘 마감 n ▾`. 급한 것이 없으면 줄 자체를 그리지 않는다. 일정은 아래 '오늘 일정' 카드에만.
// 누르면 그 자리에서 항목이 펼쳐지고, 항목 줄은 아래 할 일 칸과 같은 줄(○ 끝냄·글 = 열기·⋯ 메뉴, taskRow)이다. 새 카드 없음.
// 처음 그리기: 할 일을 다 받을 때까지는 같은 높이의 빈 줄만 두고, 다 받은 뒤 한 번에 그린다(숫자가 0→2로 바뀌는 깜박임 없음).
// 할 일을 못 받았으면 '급한 것 없음'이라고 말하지 않고 확인 못 함 한 줄. 원장 '약속 지남'은 요청 4890번으로 이 줄에서 빠지고 잊지 말기 안 '지난 약속' 묶음이 됐다(forget-list.js).
// 펼침 여부는 이 화면 메모리(urgentOpen) — 항목을 열었다 뒤로 오면 그대로. (서버 저장은 view_prefs 칸 추가 = DB 변경이라 이 PR 범위 밖.)
let urgentOpen = false;
// DAY-열고닫기(고른 안 docs/design/approved/day-open-close.md): 이 줄 오른쪽 끝에 입구(`시작 전 준비 ›`)가 붙고 그 자리에서 한 장이 펼쳐진다. 새 줄·새 화면·새 메뉴 없음.
// 입구는 서버가 허용한 작업공간에서만 생긴다(day-plan.js). 허용이 아니면 아래 그리기는 전과 글자 하나 다르지 않다.
// 처음 그리기: 허용 답까지 받은 뒤 줄을 한 번에 그린다(입구가 나중에 붙어 줄이 바뀌지 않게). 펼친 동안에는 아래 일정·할 일·오늘 한 일 칸을 두지 않는다(같은 것을 두 번 보이지 않기).
// 퇴근 전 정리는 홈의 기존 길만 쓴다: 날짜 옮기기 = 할 일 줄 [내일로]·[기한 바꾸기]와 같은 함수(taskLine.moveDue), 한 줄 = '오늘 한 일'과 같은 저장 길(apply → changeWorkDay).
const dayPlan = createDayPlan({rt, today:() => todayKey(), redraw:() => { if ($('[data-journal-urgent]')) { renderDay(); paintForgetEnd(); } }, taskRow:(item, opt) => taskRow(item, opt), openKey:target => keyFor(target),
  moveDue:(id, day) => taskLine.moveDue(id, day), taskOf:id => taskById(id), allTasks:() => (shownTasks() || []).filter(t => !isNewId(t.id)), // 저장 중인 새 할 일은 번호가 바뀌므로 고를 거리에 넣지 않는다
 
  dayLines:() => (linesState === 'ok' ? dayLines(lines.get(todayKey())) : []),
  changeLines:async change => { if (linesState !== 'ok') return {ok:false, message:'하루 기록을 불러오지 못해 한 줄을 저장하지 못했어요.'}; const out = await apply(todayKey(), change); return {ok:out?.ok === true, message:out?.message}; }});
// 어제 남긴 한 줄을 찾을 하루 기록 줄: 그 주에 읽어 둔 것에서 고르고, 주가 바뀐 날(어제가 지난주)만 그 하루를 한 번 읽는다. undefined = 아직 모름.
let dayPlanLast = {key:'', lines:undefined};
function dayPlanLastLines() {
  const day = dayPlan.lastDay();
  if (!day || linesState === 'locked' || linesState === 'failed') return [];
  if (linesState === 'loading') return undefined;
  if (weekDays(start).includes(day)) return dayLines(lines.get(day));
  const key = `${owner}:${day}`;
  if (dayPlanLast.key !== key) {
    const mine = dayPlanLast = {key, lines:undefined};
    void readWorkDay(day, rt).then(row => { mine.lines = dayLines(row); }, () => { mine.lines = []; }).then(() => { if (dayPlanLast === mine && $('[data-journal-urgent]')) renderDay(); });
  }
  return dayPlanLast.lines;
}
const syncDayHidden = () => { const box = $('[data-journal-day]'); if (box) box.hidden = mode === 'week' || (!!dayPlan.sheet && selected === todayKey()); };
function renderUrgent(card) {
  const host = $('[data-journal-urgent]'); if (!host) return;
  const show = mode === 'day' && selected === todayKey();
  host.hidden = !show;
  if (!show) { syncDayHidden(); return; }
  const line = urgentLine({tasks:card.tasks, today:todayKey()});
  const plan = dayPlan.line(card), lastLines = plan.ready && plan.entry ? dayPlanLastLines() : [];
  if (!line.ready || !plan.ready || lastLines === undefined) { host.setAttribute('aria-busy', 'true'); host.innerHTML = '<div class="journal-urgent-line is-wait" data-journal-urgent-wait aria-hidden="true"></div>'; syncDayHidden(); return; }
  host.removeAttribute('aria-busy');
  const tasksFailed = !!card.tasks.failed;
  if (line.empty && !tasksFailed && !plan.entry && !plan.part) { host.hidden = true; host.replaceChildren(); syncDayHidden(); return; } // 급한 것 없음: 줄 자체를 그리지 않는다
  if (plan.shut) {
    // 닫은 뒤(E 조용히): 숫자 칸 없이 '오늘은 닫았어요 · 내일 첫 일 ○○' + [다시 열기]. 줄 높이는 같다. 숨김이 아니라 이 상태의 줄을 한 번에 그린다.
    const box = document.createElement('div'); box.className = 'journal-urgent-box';
    const row = document.createElement('div'); row.className = 'journal-urgent-row'; row.dataset.dayPlanShut = '';
    const text = document.createElement('span'); text.className = 'journal-day-plan-shut'; text.textContent = plan.shut;
    row.append(text, dayPlan.entryButton(plan.entry));
    box.append(row); host.replaceChildren(box); syncDayHidden(); return;
  }
  const wrap = document.createElement('div'); wrap.className = 'journal-urgent-box';
  const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'journal-urgent-line'; toggle.dataset.journalUrgentToggle = '';
  toggle.setAttribute('aria-controls', 'journalUrgentList');
  const bits = [];
  if (tasksFailed) bits.push('<span class="journal-urgent-part">급한 것을 확인하지 못했어요</span>');
  else for (const part of [...line.parts, ...(plan.part ? [plan.part] : [])]) bits.push(`<span class="journal-urgent-part${part.late ? ' is-late' : ''}" data-journal-urgent-part="${part.key}">${esc(part.label)} ${esc(part.text)}</span>`);
  toggle.innerHTML = `<span class="journal-urgent-parts">${bits.join('<span class="journal-urgent-dot" aria-hidden="true"> · </span>')}</span><span class="journal-urgent-caret" aria-hidden="true"></span>`;
  const list = document.createElement('div'); list.id = 'journalUrgentList'; list.className = 'journal-urgent-list'; list.dataset.journalUrgentList = '';
  const ul = document.createElement('ul'); ul.className = 'journal-items';
  const sheetOpen = !!plan.sheet;
  if (!sheetOpen) for (const item of dayPlan.pickedFirst(line.items)) {
    const li = taskRow({id:item.id, text:item.text, task:item.task, open:item.open}, {pending:true}); li.dataset.journalUrgentItem = item.key;
    if (item.dayText && item.key === 'over') li.querySelector('.journal-item-body')?.insertAdjacentHTML('beforeend', `<small class="journal-urgent-late" data-journal-urgent-late>${esc(item.dayText)}</small>`);
    ul.append(li);
  }
  list.append(ul);
  setUrgentOpen(toggle, list, !sheetOpen && urgentOpen && line.items.length > 0);
  toggle.disabled = sheetOpen || line.items.length === 0;
  if (plan.entry) {
    // 입구가 있을 때만 줄을 [숫자 칸 | 입구] 두 조각으로 나눈다(입구가 없으면 전과 같은 한 조각).
    const row = document.createElement('div'); row.className = 'journal-urgent-row';
    row.append(toggle, dayPlan.entryButton(plan.entry));
    wrap.append(row, list);
    if (plan.sheet === 'open') wrap.append(dayPlan.openPanel(card, {events:shownItems(materials, 'events') || [], lastLines}));
    else if (plan.sheet === 'close') {
      // 끝낸 것의 보고 줄: 하루 카드가 이미 모은 회의·활동 결과, 사업·조직 기록(있는 사실만). 따로 읽지 않는다.
      const reports = card.report.flatMap(part => (part.loading ? [] : part.items.map(item => (typeof item === 'string' ? item : item?.text))));
      const panel = dayPlan.closePanel(card, {reports});
      wrap.append(panel); fitAll(panel);
    }
  } else wrap.append(toggle, list);
  host.replaceChildren(wrap);
  syncDayHidden();
}
function setUrgentOpen(toggle, list, open) { toggle.setAttribute('aria-expanded', open ? 'true' : 'false'); list.hidden = !open; toggle.classList.toggle('is-open', open); }
function renderDay() {
  opens = new Map(); openSeq = 0;
  const card = currentCard();
  repeatLine.render(selected, {hidden:mode === 'week'});
  resurfaceLine.render(selected, {hidden:mode === 'week'});
  renderSchedule(card);
  renderTasks(card);
  renderUrgent(card); // 항목 줄이 opens 열쇠를 받아야 하므로 위 칸들이 그려진 같은 차례 안에서
  const host = $('[data-journal-materials]');
  // ORG/BIZ-기록하나로 O-4 ②(JOURNAL-이번주보고표 결정 11/09): 전환 주(RECORD_ONE_FROM)부터는 [하루]에 ④ 주간보고 재료를 그리지 않는다
  // (보고는 [주간 정리]·담당조직 전체 표·사업 보고에서). 그 앞 주(옛 보고)는 예전 주간보고 재료 그대로.
  const report = isRecordWeek(weekStart(selected)) ? null : dayReportBlock(card);
  // JOURNAL-그밖의기록삭제(11/08): ⑤ 그 밖의 기록(자료실 새 자료·공유 페이지·기타 메모·참고·어디에도 안 보낸 업데이트)은 없앴다 — 모두 원래 자리가 있다.
  // LEDGER-화면에서빼기(2026-11-25 명진 결정): 원장은 AI가 쓰는 뒤쪽 자료라 하루 카드에 '새로 기록된 약속' 줄을 두지 않는다.
  const blocks = report ? [report] : [];
  host.replaceChildren(...blocks);
  fitAll(host); // UI-줄입력늘어나기: 고쳐서 넣을 한 줄 칸은 글 전체가 보이게
  renderFill();
  renderReviewLine();
}
// MY-주간월간정리 1단계(설계 docs/design/my-week-month.md 5절 B): 오늘이 일요일·월요일이고 오늘을 보고 있을 때만 [하루] 카드 맨 아래(잊지 말기 입구 바로 위) 가는 한 줄
// '지난주 돌아보기 · 12월 1주 ›'. 날짜만으로 정하므로 서버를 기다리지 않고 처음부터 최종 모양(자리 밀림 없음). 끄기는 홈 칸 끄기(home_off 'review').
// 누르면 지난주 노트를 맞추고(없으면 만들고, 주가 끝난 뒤 첫 열기에 굳힘) 노트 화면에서 연다.
let reviewBusy = false;
function renderReviewLine() {
  const slot = reviewSlot; // HOME-오늘한장: '오늘 한 장' 칸 안 요일 줄 자리(칸이 붙인다)
  const today = todayKey(), show = selected === today && !homeCardOff('review');
  // 일·월요일: 지난주 한 줄. 달 첫 사흘(1~3일): 지난달 한 줄(2단계). 둘이 겹치는 날은 두 줄.
  const wants = show ? [reviewLineDay(today) && {kind:'week', label:'지난주', period:lastWeekOf(today)}, reviewMonthLineDay(today) && {kind:'month', label:'지난달', period:lastMonthOf(today)}].filter(Boolean) : [];
  const key = wants.map(w => `${w.kind}:${w.period.from}`).join('|');
  if (slot.dataset.week === key && slot.childElementCount === wants.length) return;
  slot.dataset.week = key;
  slot.hidden = !wants.length; // 빈 자리는 칸 사이 틈도 만들지 않게 아예 숨김(카드 맨 위 빈 띠 없음)
  if (!wants.length) { slot.replaceChildren(); return; }
  slot.replaceChildren(...wants.map(({kind, label, period}) => {
    const row = document.createElement('div'); row.className = 'journal-review-line'; row.dataset.homeReview = period.from; if (kind === 'month') row.dataset.homeReviewKind = 'month';
    row.innerHTML = `<button type="button" class="row-act journal-review-go" data-home-review-open aria-label="${label} 돌아보기 열기 — ${period.name}"><span class="journal-review-name">${label} 돌아보기</span><span class="journal-review-week">${period.name}</span><span class="journal-forget-go" aria-hidden="true">›</span></button><button type="button" class="icon-btn journal-review-off" data-home-off-hide="review" aria-label="'${label} 돌아보기' 줄 끄기">×</button>`;
    row.querySelector('[data-home-review-open]').addEventListener('click', async event => {
      const button = event.currentTarget; if (reviewBusy) return;
      reviewBusy = true; button.disabled = true; button.setAttribute('aria-busy', 'true');
      try {
        // 보고서 화면으로(뒤로가기 한 번 = 홈).
        const {openReview} = await import('./review-open.js'); await openReview(kind, period.from, rt);
      } catch (error) { notify(error?.message || '돌아보기를 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.'); }
      finally { reviewBusy = false; button.disabled = false; button.removeAttribute('aria-busy'); }
    });
    row.querySelector('[data-home-off-hide]').addEventListener('click', () => hideHomeCard('review'));
    return row;
  }));
}
window.addEventListener(HOME_OFF_EVENT, () => renderReviewLine());
// HOME-하루채우기: 고른 날·그 주 일정(사진 정렬의 일정 시간)·②·③ 서버 결과를 세 칸에 넘긴다.
// HOME-오늘사진빨리(2026-11-10): '오늘 사진' 자리·사진 읽기는 [하루]를 그릴 때 함께 시작한다(앱이 보이기를 기다리지 않음).
// ②·③ 서버 부탁(syncDayPicks)만 첫 화면 받기와 겹치지 않게 앱이 보인 뒤에 시작한다.
let fillReady = false;
void appShown().then(() => { fillReady = true; renderFill(); });
function renderFill() {
  const today = todayKey(), picks = selected === today && dayPicks.key === `${ownerScope(rt)}:${today}` ? dayPicks : null;
  dayFill.render({day:selected, today, hour:seoulParts(new Date()).hour, events:materials.events?.status === 'ok' ? materials.events.items : [],
    reads:picks?.state?.reads || null, suggests:homeCardOff('suggests') ? null : picks?.state?.suggests || null, suggestsOff:homeCardOff('suggests'), limit:picks?.limit || '', hidden:mode === 'week'});
  layoutCells();
  if (fillReady) void syncDayPicks();
}
// 보이는 칸을 줄마다 두 칸으로 짝짓는다(home-cells.mjs). 칸이 나타나거나 사라지는 모든 그리기 끝에서 부른다 — 속성만 고치므로 다시 그리기·깜박임이 없다.
function layoutCells() { applyHomeCells($('[data-journal-day]')); }
// ②·③ (오늘만): 서버 표를 읽어 그리고, 그 주 일정·할 일 읽기가 끝난 뒤 서버에 고르기를 부탁한다(서버가 아침·저녁 한 번만 AI를 부름).
// 앱을 켠 직후 첫 부탁은 홈에 2초 머문 뒤·그때도 홈일 때만(AI 부탁이라 서두르지 않음 — 사진 줄은 HOME-오늘사진빨리부터 바로 읽음). 결과는 탭 메모리(dayPicks)에만 둔다.
let dayPicks = {key:'', state:null, limit:'', read:'', asking:false};
let picksSettled = null;
const picksSettle = () => (picksSettled ||= new Promise(resolve => setTimeout(resolve, 2000)));
const onHomeView = () => { const view = window.KPTURouter?.current; return !view || view === 'home'; };
async function syncDayPicks() {
  const today = todayKey(), key = `${ownerScope(rt)}:${today}`;
  if (!aiOn(rt) || selected !== today || mode === 'week' || !onHomeView()) return; // AI가 꺼진 계정(이슈 5071)은 읽지도 묻지도 않는다
  if (dayPicks.key !== key) dayPicks = {key, state:null, limit:'', read:'', asking:false};
  const slot = seoulParts(new Date()).hour < 18 ? 'am' : 'pm';
  if (!dayPicks.read) {
    dayPicks.read = 'loading';
    const got = await readDayPicks(today, rt);
    if (dayPicks.key !== key) return;
    dayPicks.read = got.ok ? (got.missing ? 'missing' : 'ok') : '';
    if (got.ok && !got.missing) { dayPicks.state = got.state; renderFill(); }
  }
  if (dayPicks.read !== 'ok' || dayPicks.asking || dayPicks.askedSlot === slot) return;
  if (materials.events?.status === 'loading' || materials.tasks?.status === 'loading' || !materials.events || !materials.tasks) return;
  dayPicks.asking = true;
  try {
    await picksSettle();
    if (dayPicks.key !== key || !onHomeView()) return;
    // S67-52: '이런 기록은 어때요?'를 껐으면 기록 제안을 묻지 않는다(suggests:false — 서버가 AI를 부르지 않음).
    // 읽을 만한 글도 없는 계정(서버 기능 'outside' 없음)은 물을 것이 없으므로 요청 자체를 보내지 않는다. 기능 목록을 못 읽으면(null) 묻는다(서버가 다시 거름).
    const suggests = !homeCardOff('suggests');
    if (!suggests) {
      const features = await myFeaturesOrNull(rt);
      if (dayPicks.key !== key) return;
      if (Array.isArray(features) && !features.includes('outside')) { dayPicks.askedSlot = slot; return; }
    }
    dayPicks.askedSlot = slot;
    const out = await askDayPicks({day:today, slot, suggests,
      events:sendEvents(materials.events?.status === 'ok' ? materials.events.items : [], today),
      done:sendDone(materials.tasks?.status === 'ok' ? materials.tasks.items : [], today)}, rt);
    if (dayPicks.key !== key) return;
    if (out?.state) { dayPicks.state = out.state; dayPicks.limit = ''; renderFill(); }
    else if (out?.limit) { dayPicks.limit = out.limit; renderFill(); }
  } finally { if (dayPicks.key === key) dayPicks.asking = false; }
}
const isRecordWeek = week => !!week && week >= RECORD_ONE_FROM;
// 사업요약표의 사업 나무 = 이 화면이 이미 읽은 사업 목록(활성만). 같은 읽기 결과면 같은 배열(다시 그릴 때 다시 읽지 않게).
let treeMemo = {src:null, out:null};
function activeTree() {
  const src = materials.catalog?.status === 'ok' ? materials.catalog.items : null;
  if (!src) return materials.catalog?.status === 'error' ? false : null; // null = 아직 안 옴(표는 구조를 그리지 않고 자리만 둠), false = 못 읽음(표가 안내 한 줄)
  if (treeMemo.src !== src) treeMemo = {src, out:src.filter(x => x?.project?.status === 'active')};
  return treeMemo.out;
}
const NO_MEETINGS = Object.freeze([]);
// ④ 주간보고 재료(옛 주): the three parts in the report's order; a part with nothing that day is not drawn.
function dayReportBlock(card) {
  const report = document.createElement('section');
  report.className = 'journal-report'; report.dataset.journalReport = '';
  report.innerHTML = `<h4 class="journal-heading journal-report-title">${word('주간 보고')} 재료</h4>`;
  const parts = card.report.filter(part => part.loading || part.failed || part.items.length);
  if (parts.length) { const grid = document.createElement('div'); grid.className = 'journal-report-parts'; grid.append(...parts.map(part => partBox(part, {heading:'h5'}))); report.append(grid); }
  else report.insertAdjacentHTML('beforeend', emptyHtml('없음', {attrs: 'data-journal-report-empty'}));
  return report;
}
// [주간 정리]: the week in report order. Drawn only while that side is shown; every read that lands redraws it.
function renderWeekly_({refreshBox = true, only = ''} = {}) {
  if (!only && (refreshBox || !weeklyBox) && weeklyFrame) { cancelAnimationFrame(weeklyFrame); weeklyFrame = 0; weeklyBox = false; markRefreshing(); } // 모아 둔 그림을 지금 그린다
  if (mode !== 'week') return;
  const list = weekDays(start);
  $('[data-journal-weekly-title]').textContent = `${word('주간 보고')} · ${longDay(list[0])} ~ ${longDay(list[6])}`;
  if (!W) {
    const host = $('[data-journal-weekly]');
    if (host && !host.querySelector('[data-journal-kit-wait]')) host.innerHTML = `<div data-journal-kit-wait>${waitHtml({rows:3})}</div>`;
    void weeklyKit().catch(kitFailed);
    return;
  }
  askScope();
  const host = $('[data-journal-weekly]');
  // WEEKLY-내양식자유변형 핫픽스 ①(11/15 ★급★): 바탕(자료실 확정본)이 없고 그 주 초안도 없으면 다른 팀 양식 대신 백지 + 올리기 한 줄.
  hwpx?.checkBase?.(start);
  // ④-2: 내 양식이 있으면 그 아래 그 주 초안(weekly-own-draft.js) — 재료는 아래 바탕 있는 길과 같은 주 기록 모델에서.
  if (hwpx?.baseState?.(start) === 'none' && !weekRow()?.draft) { paintBlank(host, W.weeklySummary({start, ...reportLines(), materials, doneDays, kinds, memory})); return; }
  // 다시 그려도 초점이 있던 칸(id 가 있는 입력칸)은 그 칸으로 돌아간다 — 바탕을 여는 동안·저장 뒤 다시 그릴 때 2)·3) 표 입력 초점이 빠지지 않게.
  // 칸을 떠나며 다른 칸으로 옮겨 가는 중이면(공용 칸 부품 carry) 그 칸으로 — 저장 때문에 표를 다시 그려도 한 번 누른 칸이 바로 열린다.
  const going = W.carriedCellKey?.(), was = document.activeElement;
  const keep = going ? {id:W.cellIdOf(going), at:[null, null]} : was && was.id && host.contains(was) && /^(INPUT|TEXTAREA|SELECT)$/.test(was.tagName) ? {id:was.id, at:[was.selectionStart, was.selectionEnd]} : null;
  const restoreKeep = () => { if (keep && (document.activeElement === document.body || !document.activeElement)) { const back = document.getElementById(keep.id); if (back && !back.disabled) { back.focus({preventScroll:true}); try { if (keep.at[0] != null) back.setSelectionRange(keep.at[0], keep.at[1]); } catch { /* 글 칸이 아님 */ } } } };
  // STAB-흔들림 3654: 주간 정리를 다시 그리는 동안 쓰던 표 칸(공용 칸 부품)이 떼어져도 '칸을 떠남'으로 저장하지 않고, 쓰던 글·초점·커서를
  // 새로 그린 같은 칸으로 옮긴다(전에는 떼어질 때 저장돼 새 줄이 저절로 닫히고 커서가 빠졌다). 표 자리(slot)들도 잠깐 떼었다 다시 붙이므로 주간 정리 전체를 잡는다.
  const held = W.holdCell?.(host) ?? (() => {});
  // Keep which 원문 folds are open and the text being typed across redraws (a read landing must not lose them).
  // (a fold not drawn right now — its summary is being read again — keeps its last state.)
  // The request edit row keeps what is being typed and which field has the focus across redraws too.
  const memoryFold = host.querySelector('[data-journal-weekly-memory]'); if (memoryFold) memoryUi.open = memoryFold.open;
  // 고치던 자료 줄 글과 초점은 다시 그려도 그대로(자료 접힘은 S48-49 A·S61-27에서 없앴다).
  const fileInput = host.querySelector('[data-journal-file-edit-input]'), fileFocus = fileInput && fileInput === document.activeElement;
  if (fileInput && fileUi.editing === fileInput.dataset.journalFileEditInput) fileUi.value = fileInput.value;
  const weekModel = W.weeklySummary({start, ...reportLines(), materials, doneDays, kinds, memory});
  weekModel.picks = picksModel(start);
  weekModel.orgLines = weekOrgLines();
  weekModel.detailTables = isRecordWeek(start); // WEEKLY-세부내용표: 2. 2)는 회의 결과 표(회의를 못 읽어도 표는 그린다 — 제안만 빠짐)
  weekModel.titles = hwpx?.formTitles?.() ?? null; // ⑤-3b: 절 제목 = '내 양식' 글(아직 모르면 null — 읽히면 onBase 로 다시 그림)
  lastWeekModel = weekModel;
  weekModel.scheduleView = hwpx?.scheduleView?.(start) ?? null; // S52-31: 5. 주요 일정 줄 제자리 고치기(열린 줄·표 아래 한 줄)
  weekModel.handEdit = W.handEditing?.('calendar', start) ?? ''; // 요청 4729: 직접 쓴 줄 [수정] 상자도 그 줄 자리에
  // S67-30: 5. 주요 일정 줄 [수정] 칸 열기·닫기·저장됨은 그 칸만 다시 그린다(위쪽 칸을 새로 끼우면 브라우저가 화면 자리를 다시 잡아 위로 튐).
  // S67-31: 1. 1) 임원 배정 요청 줄 [수정]·[+ 추가] 칸 열기·닫기·저장도 같은 방식으로 그 칸만(only 'ask').
  if (W.renderWeekly(host, weekModel, esc, orgUi, execUi, memoryUi, fileUi, {only}) === true) {
    const table = host.querySelector(`[data-journal-weekly="${only === 'ask' ? 'ask' : 'calendar'}"] table[data-wk-cols]`); if (table) W.mountWeeklyCols(table, table.dataset.wkCols);
    if (only === 'ask') { placeRequestNote(host); held(); restoreKeep(); if (refreshBox) hwpx?.refresh(); return; }
    paintCalendarHand(host, weekModel);
    hwpx?.afterRender?.();
    held();
    return;
  }
  // WEEKLY-주요일정칸 B: 1. 2) 주요 일정 수기 표(weekly-hq-schedule.js가 그 자리만 그림). 쓰면 그 주 임시저장 행을 바꾸고 열린 한글 파일 상자도 맞춘다.
  const hqWeek = start;
  // S67-30: 칸 안 고치기 칸 열기·닫기·안내 줄(redraw)은 그 칸만 다시 그린다 — 주간 정리 전체를 새로 끼우면 화면이 위로 튄다. 저장(onSaved)은 지금처럼 전체.
  slotPaint(W.paintHqSchedule, host.querySelector('[data-journal-weekly-hq-slot]'), {model:weekModel, start, rt, onSaved:draftSaved(hqWeek)});
  // S46-27 3) 상집 논의 요청(weekly-discuss-table.js가 그 자리만 그림) — 2) 주요 일정과 같은 저장·같은 맞춤.
  slotPaint(W.paintDiscuss, host.querySelector('[data-journal-weekly-discuss-slot]'), {model:weekModel, start, rt, onSaved:draftSaved(hqWeek)});
  // WEEKLY-조직이름한줄 덧붙임: 표 칸 폭 끌기(1) 임원 배정·2) 주요 일정·3) 상집 논의·5. 주요 일정) — 공용 col-resize.js, 서버 저장(화면 종류별).
  for (const table of host.querySelectorAll('table[data-wk-cols]')) W.mountWeeklyCols(table, table.dataset.wkCols);
  // WEEKLY-한흐름확정 ⑤ 남은 부분: 5. 주요 일정·참고 [+ 추가](손으로 더한 줄, weekly-hand-lines.js가 그 자리만 그림) — 같은 저장·같은 맞춤.
  // WEEKLY-세부내용표(2026-11-29 사용자 결정, weekly-tidy.md ⑦): 전환 주부터 2. 2) 세부 내용 = 손으로 하나씩 넣는 회의 결과 표 + 제목만 제안(weekly-detail-tables.js).
  //   예전 사업별 자동 줄(주요 사업 창 biz-detail-window.js)은 이 칸에서 뺐다(사업 기록·표시 자료는 그대로, 사업 보고 화면의 같은 부품도 그대로). 옛 주는 옛 줄(draft.hand) 그대로.
  if (isRecordWeek(start)) paintDetailSlot(host, weekModel);
  else slotPaint(W.paintDetailLines, host.querySelector('[data-journal-weekly-detail-slot]'), {model:weekModel, start, rt, onSaved:draftSaved(hqWeek)});
  // S52-31: 5. 주요 일정 제목 줄 [AI로 다듬기](달력 일정이 있을 때, + 추가 옆 작은 글자 버튼) — 아래로 따로 빠진 칸 고치기 덩어리에서 옮김.
  for (const part of ['calendar', 'notes']) paintCalendarHand(host, weekModel, part);
  hwpx?.afterRender?.(); // 열린 일정 고치기 칸의 초점을 되돌린다
  // WEEKLY-한흐름확정 ②: 보고서 칸 줄(2. 1) 요약·3. 투쟁 사업장·4. 산하 조직)은 그 주 draft 한 벌에서(weekly-flow-cells.js),
  // 맨 위 한 줄과 5. 주요 일정 맨 아래 [확정하고 한글 파일 받기] 줄은 journal-hwpx.js 가 그리는 그대로의 마디를 그 자리로 옮겨 붙인다.
  paintFlow(host, weekModel);
  W.paintWeeklyLearn(host.querySelector('[data-journal-weekly-learn-slot]'), start, {names:weekModel.titles?.groups}); // WEEKLY-환류학습: 규칙·환류 보고(weekly-learn-panel.js), ⑤-3d 묶음 이름 = '내 양식' 제목
  if (fileFocus || (fileUi.editing && fileUi.focus)) { const f = host.querySelector('[data-journal-file-edit-input]'); if (f) { f.focus(); if (fileUi.focus) { f.select(); fileUi.focus = false; } } }
  // 상자가 임시저장한 뒤 다시 그릴 때(onDraft)는 상자를 건드리지 않는다(칸 옆 재료 버튼이 고치는 중에 바뀌지 않게).
  if (refreshBox) hwpx?.refresh();
  held();
  restoreKeep();
}
function paintCalendarHand(host, weekModel, part = 'calendar') {
  const aiLead = part === 'calendar' && weekModel.calendar?.rows?.length ? [{text:'제목 다듬기', data:'journalScheduleAi', aria:`${weekModel.titles?.calendar ?? ''} 제목 다듬기`.trim(), disabled:!!weekModel.scheduleView?.aiBusy}] : [];
  const slot = host.querySelector(`[data-journal-hand-slot="${part}"]`), args = {part, model:weekModel, start, rt, onSaved:draftSaved(start), lead:aiLead};
  // 5. 주요 일정은 [수정] 상자가 표의 그 줄 자리에 열리므로 표까지 한 번에 다시 그린다(달력 일정 줄 [수정]과 같은 길). 참고 메모는 그 자리만.
  if (part === 'calendar') W.paintHandLines(slot, {...args, redraw:() => renderWeekly_({refreshBox:false, only:'calendar'})});
  else slotPaint(W.paintHandLines, slot, args);
}
// 칸 하나를 그리는 모듈에 '그 칸만 다시 그리기'를 redraw로 넘긴다(같은 자리·같은 재료로 다시 부름).
function slotPaint(paint, slot, args) { const go = () => paint(slot, {...args, redraw:go}); go(); }
// 바탕 없는 주의 [주간 보고]. 고른 한글 파일에서 '내 양식'을 읽어 서버에 저장한다(아래 open).
// WEEKLY-처음시작고르기(시안 weekly-start-choice.html ★A안, 명진 11/17): '내 양식'도 없으면 첫 화면은 [파일 올리기] 한 줄 + 번호 4개 고르기
// (weekly-start-choice.js). 번호를 고르면 [양식 수정] 화면을 그 모양으로 열고 [저장]해야 '내 양식'이 된다. 저장한 뒤에는 '내 양식' 줄 ⋯ [다른 모양 선택]으로 다시 연다.
// weekModel: 그 주 기록 모델(weeklySummary). 백지 상자가 이미 있으면 그 주 초안 자리만 맞춘다(blankDraft — 바뀐 항목만 다시 그림).
let blankDraft = null;
function paintBlank(host, weekModel) {
  if (host.querySelector('[data-weekly-blank]')) { blankDraft?.(weekModel); return; }
  const box = document.createElement('section'); box.className = 'journal-weekly-blank'; box.dataset.weeklyBlank = '';
  box.innerHTML = '<div data-weekly-own-form-slot></div><p class="journal-muted" data-weekly-blank-note role="status" aria-live="polite"></p><div data-weekly-own-draft-slot></div><input type="file" accept=".hwp,.hwpx" hidden data-weekly-blank-file>';
  const input = box.querySelector('[data-weekly-blank-file]'), note = box.querySelector('[data-weekly-blank-note]');
  const slot = box.querySelector('[data-weekly-own-form-slot]');
  // WEEKLY-내양식자유변형 ②·③: 올린 파일은 바탕으로 열지 않고(다른 팀 양식 규칙을 쓰지 않음) 항목·표 머리 칸만 규칙으로 읽어(hwpx-form-read.mjs)
  // 확인·짝짓기 화면(weekly-own-form-edit.js, 시안 ②)을 연다. [저장]하면 '내 양식'으로 서버에 둔다(weekly-own-form-store.js, app_weekly_forms).
  // 저장된 양식이 있으면 한 줄 + [양식 수정] + ⋯, 그 아래 내 양식 그대로 그 주 초안(④-2, weekly-own-draft.js — 양식을 고치는 동안은 비움).
  // slot 한 자리의 renderer는 paintSaved 하나: 고르기 화면(내 양식 없음·다시 고르는 중) | '내 양식' 줄 | (editing 이면 편집 화면이 차지).
  const ownForm = () => Promise.all([import('./hwpx-form-read.mjs'), import('./weekly-own-form-store.js'), import('./weekly-own-form-model.mjs'), import('./weekly-own-form-edit.js'), import('./weekly-start-choice.js')]);
  // known: undefined(아직 읽는 중·못 읽음) | null(내 양식 없음) | row. choosing: 저장한 뒤 ⋯ [다른 모양 선택]으로 고르기 화면을 다시 연 동안.
  let known, loaded = false, editing = false, choosing = false, busy = false, chosen, draftModel = weekModel, draft = null, pendingFile = null, uploadedId;
  const draftSlot = box.querySelector('[data-weekly-own-draft-slot]');
  const paintDraft = () => {
    const form = !editing && known?.form?.sections?.length ? known.form : null;
    if (!form && !draft) return;
    if (draft) { draft.update({start, form, model:draftModel}); return; }
    void import('./weekly-own-draft.js').then(({mountOwnDraft}) => { draft ??= mountOwnDraft(draftSlot, {rt}); paintDraft(); }).catch(error => console.warn('own draft load', error?.message || error));
  };
  blankDraft = next => { draftModel = next; paintDraft(); };
  let mods = null;
  function paintSaved() {
    paintDraft();
    if (editing || !mods || !loaded) return;
    const [, , , , start_] = mods;
    if (!known || choosing) {
      slot.replaceChildren(start_.startChoiceEl(document, {selected:chosen, busy, onPick:() => { if (!busy) input.click(); }, onStart:startWith,
        onCancel:known ? () => { choosing = false; paintSaved(); } : null}));
      return;
    }
    const wrap = document.createElement('div'); wrap.className = 'journal-weekly-blank-saved';
    const line = document.createElement('p'); line.className = 'journal-weekly-blank-line'; line.dataset.weeklyOwnFormSaved = '';
    line.textContent = `내 양식 · ${known.name} · 항목 ${known.form.sections.length}개 `;
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'secondary'; edit.textContent = '양식 수정';
    edit.addEventListener('click', () => { pendingFile = null; uploadedId = undefined; void openEditor(known.form, known.name, false); });
    line.append(edit);
    const more = rowMore(document, {label:'내 양식 다른 모양 선택', data:{weeklyOwnFormMore:''}, solo:true, items:[{text:'다른 모양 선택', data:{weeklyStartAgain:''}, onClick:() => { choosing = true; note.textContent = ''; paintSaved(); }}]});
    wrap.append(line, more); slot.replaceChildren(wrap);
  }
  // 번호 고르기 → [양식 수정] 화면을 그 모양으로(아직 저장 안 함). 직접 만들기는 빈 양식(예전 [빈 양식에서 만들기]와 같은 길).
  // 여러 개 고르면 항목을 번호 순서대로 이어 붙인 모양(startFormMany, 같은 이름 항목은 한 번).
  function startWith(keys) {
    if (busy || !mods || !keys?.length) return;
    chosen = keys;
    const [, , model] = mods, {form, name} = model.startFormMany(keys);
    // 파일에서 만든 '내 양식'을 번호 모양으로 바꾸면 원본 파일 연결(source_file_id)을 비운다. 처음 만드는 양식이면 보내지 않음(DB 기본 null).
    pendingFile = null; uploadedId = known?.id ? null : undefined;
    void openEditor(form, name, true, null);
  }
  async function openEditor(form, name, isNew, sourceName = known?.source_name ?? null, read = false) {
    const [, store, , edit] = mods ?? await ownForm();
    editing = true; choosing = false; note.textContent = ''; paintDraft();
    edit.mountOwnFormEditor(slot, {form, name, fresh:isNew, read, onCancel:() => { editing = false; pendingFile = null; uploadedId = undefined; paintSaved(); },
      onSave:async next => {
        if (known === undefined) known = (await store.readOwnForm()).row;
        // HWP-노조서식분류: 파일에서 읽은 양식이면 그 원본 한글 파일을 자료실 '노조 서식'에 한 번 올리고(hwp-drive.js saveUnionForm, 기존 library-files),
        // 그 자료 번호를 '내 양식'의 source_file_id로 둔다. 올리기가 안 돼도 양식 저장은 막지 않는다(한 번만 보내고 다시 보내지 않음).
        let sourceFileId = uploadedId, upNote = '', upCategory = '';
        if (pendingFile) {
          const file = pendingFile; pendingFile = null;
          try {
            const up = await (await import('./hwp-drive.js')).saveUnionForm(file, {}, {rt});
            if (up.kind === 'created') { sourceFileId = uploadedId = up.document.id; upCategory = up.document.category; } else { sourceFileId = null; upNote = ` 원본 파일은 업무 자료에 올리지 못했어요. ${up.message}`; }
          } catch { sourceFileId = null; upNote = ' 원본 파일은 업무 자료에 올리지 못했어요.'; }
        }
        let saved;
        try { saved = await store.saveOwnForm({known, name, sourceName, sourceFileId, form:next}); }
        catch (error) { return {ok:false, text:error?.code === 'too_big' ? store.OWN_FORM_TEXT.tooBig : store.OWN_FORM_TEXT.failed}; }
        if (saved.missing) return {ok:false, text:store.OWN_FORM_TEXT.notReady};
        if (saved.conflict) { known = saved.row; return {ok:false, text:store.OWN_FORM_TEXT.conflict}; }
        known = saved.row; loaded = true; editing = false; uploadedId = undefined; paintSaved();
        // S68-21: 원본이 들어간 실제 분류 이름(hwp-drive.js saveUnionForm 답 — WORK ON+ 기본 '서식', 명진 화면 '노조 서식', 전에 만든 분류면 그 이름).
        note.textContent = store.OWN_FORM_TEXT.saved + (sourceFileId ? (upCategory ? ` 원본 파일은 업무 자료 '${upCategory}'에 두었어요.` : ' 원본 파일은 업무 자료에 두었어요.') : upNote);
        return {ok:true, text:''};
      }});
  }
  // 내 양식을 읽은 뒤(못 읽어도) 첫 화면을 그린다 — 읽는 동안은 비워 둬서 '내 양식'이 있는 사람에게 고르기 화면이 잠깐 비치지 않게.
  void ownForm().then(async loadedMods => {
    mods = loadedMods;
    try { const r = await mods[1].readOwnForm(); if (known === undefined) known = r.row; } catch { /* 못 읽으면 고르기 화면(저장 때 다시 읽음) */ }
    loaded = true; paintSaved();
  }).catch(() => {});
  const setBusy = on => { busy = on; for (const b of slot.querySelectorAll('[data-weekly-blank-pick],[data-weekly-start-go]')) b.disabled = on; };
  const open = async file => {
    if (!file || busy) return;
    setBusy(true); note.innerHTML = waitInlineHtml();
    try {
      const [{readHwpxForm}, store, model] = mods ?? await ownForm();
      const r = await hwpx.hwpxPackage(file);
      if (r.error) { note.textContent = r.error; return; }
      let read;
      try { read = readHwpxForm(r.pkg); } catch { note.textContent = store.OWN_FORM_TEXT.unreadable; return; }
      if (!read.form.sections.length) { note.textContent = store.OWN_FORM_TEXT.none; return; }
      pendingFile = file; uploadedId = undefined;
      await openEditor(read.form, model.formName(read.title || file.name), true, file.name, true);
    } catch { note.textContent = '파일을 열지 못했어요. 다시 선택해 주세요.'; }
    finally { setBusy(false); }
  };
  input.addEventListener('change', () => { const f = input.files?.[0]; input.value = ''; void open(f); });
  box.addEventListener('dragover', e => { if (!e.dataTransfer?.types?.includes?.('Files')) return; e.preventDefault(); box.classList.add('is-over'); });
  box.addEventListener('dragleave', () => box.classList.remove('is-over'));
  box.addEventListener('drop', e => { box.classList.remove('is-over'); const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); void open(f); });
  host.replaceChildren(box);
}
// [주간 정리]·상자 어느 쪽이 그 주 임시저장(2)·3) 줄)을 쓴 뒤: 재료를 바꾸고 두 자리를 다시 그리고, 열린 상자도 서버 판과 맞춘다.
// 그 주 처음(칸 줄 없음): 바탕을 한 번 열어 처음 초안을 만든다(상자 ensure). 못 열면 그 주에는 다시 묻지 않고 까닭 한 줄.
const flowBase = {start:'', status:'', note:''};
// 칸 줄 자리만 다시(고치는 줄 열기·줄 제안 도착·제안 재료 도착 등 화면 상태만 바뀐 때). [주간 정리] 전체를 다시 그리면 다른 묶음의 입력 초점이 빠진다.
let lastWeekModel = null;
// only = 늦게 온 칸 재료(제안 재료·지난주 사업영역 줄)를 쓰는 묶음만 다시(STAB-주간정리4장다시그림: 3장·4장 창은 그 재료를 쓰지 않으니 다시 그리지 않는다).
function redrawFlow({only = null} = {}) {
  const host = $('[data-journal-weekly]'); if (mode !== 'week' || !lastWeekModel || !host) return;
  if (!Array.isArray(only)) { paintFlow(host, lastWeekModel); return; }
  const {row, status} = flowState(), team = hwpx.team(start);
  for (const section of only) {
    if (section === 'sites' || (section === 'orgs' && orgsByWindow) || (section === 'summary' && isRecordWeek(start))) continue;
    paintFlowSection(host, lastWeekModel, section, {row, status, team});
  }
}
let orgsByWindow = false; // 4. 자리를 조직보고 창이 그리는지(paintFlow가 정함)
function flowState() {
  const w = materials.weekDraft, status = !w || w.status === 'loading' ? 'loading' : w.status === 'failed' ? 'failed' : w.items?.missing ? 'missing' : 'ok';
  return {status, row:status === 'ok' ? w.items.row : null};
}
function prepareFlow() {
  if (flowBase.start === start) return;
  const week = start;
  Object.assign(flowBase, {start:week, status:'opening', note:''});
  // 그사이 다른 주로 갔으면(상자가 그 열기를 멈춤) 결과를 적지 않고 잊는다 — 그 주에 다시 오면 다시 연다.
  void hwpx.prepare().then(s => { if (flowBase.start !== week) return; if (start !== week) { flowBase.start = ''; return; } flowBase.status = s ? 'open' : 'failed'; flowBase.note = s ? '' : '바탕을 열지 못해 칸을 만들지 못했어요. 아래 상태 줄을 보고, 아래 파일 칸에서 지난 수정본을 [바꾸기]로 올려 주세요.'; queueWeekly({refreshBox:false}); },
    () => { if (flowBase.start === week) { flowBase.status = 'failed'; flowBase.note = '바탕을 열지 못했어요.'; queueWeekly({refreshBox:false}); } });
}
function paintFlowSection(host, model, section, {row, status, team}) {
  const slot = host.querySelector(`[data-weekly-flow-cells="${section}"]`);
  const siteBody = section === 'sites' && isRecordWeek(start) && siteWin && RW ? siteWinBody : null;
  W.paintFlowCells(slot, {section, start, row, status, model, rt, team:team?.diff ?? null, teamTitle:team?.title ?? '', onSaved:draftSaved(start), redraw:redrawFlow,
    reload:() => void loadGroup('weekDraft'), prepare:() => {}, baseNote:flowBase.start === start ? flowBase.note : '', siteBody});
  if (siteBody && slot) { siteWin.bind(slot); siteWin.afterPaint(); }
}
function paintFlow(host, model) {
  const {status, row} = flowState();
  if (status === 'ok' && !row?.draft?.proposed && flowBase.start !== start) prepareFlow();
  const team = hwpx.team(start);
  // ORG/BIZ-기록하나로 O-4 ②·B-3 ②: 전환 주부터 4. = 조직보고 창, 3. 2) 사업장 칸 안쪽 = 같은 창(section site), 2. 1) = 사업요약 창(paintWindow).
  // O-6: 전환 주 앞(옛 주)도 4.는 같은 창 — 옛 주별 조직보고 표를 읽기 전용으로 보여 준다(설계 3-1). 옛 주 3. 2)·2. 1)은 그 주 임시저장 칸 그대로.
  const fresh = isRecordWeek(start);
  const weekTable = orgsByWindow = paintWindow(host, model);
  for (const section of W.FLOW_SECTIONS) {
    if (section === 'orgs' && weekTable) continue;
    if (section === 'summary' && fresh) { paintBizWeekly(host); continue; }
    paintFlowSection(host, model, section, {row, status, team});
  }
  host.querySelector('[data-weekly-flow-top]')?.replaceWith(hwpx.topLine);
  placeRequestNote(host);
  host.querySelector('[data-weekly-flow-confirm]')?.append(hwpxHost);
  hwpx.paint();
}
// 1) 임원 배정 요청 제목 아래 '지난주 확정본에서 n줄을 가져왔어요' 한 줄(journal-hwpx.js 가 그리는 마디)을 그 칸에 붙인다 — 전체·그 칸만 다시 그릴 때 모두.
function placeRequestNote(host) { if (hwpx?.requestNote) host.querySelector('[data-journal-weekly="ask"] > .journal-weekly-sub')?.after(hwpx.requestNote); }
// 4. 조직보고 줄(조직 id → '- 11.2. 글' 줄들) — 복사 글이 읽는다. 창을 아직 못 읽었으면 null(예전처럼 기록).
// ORG-기록하나로 O-6: 옛 주도 같은 창(옛 표 읽기 전용)이라 주와 상관없이 창 하나.
function weekOrgLines() {
  if (oldMissing()) return null; // 옛 표가 없는 옛 주: 예전처럼 그 주 기록으로
  return weekWin && weekWin.status === 'ready' && weekWin.week === start ? new Map(winOrgs.map(o => [o.id, weekWin.lineTexts(o.id)])) : null;
}
// ── ORG/BIZ-기록하나로 O-4 ②·B-3 ②(설계 docs/design/record-one.md 4절): 전환 주(RECORD_ONE_FROM)부터 [주간 정리]의 세 칸 ──
// 4. 조직보고 = 담당조직 [전체 표]와 같은 조직보고 창(record-window-view.js), 3. 2) 투쟁 사업장 칸 안쪽 = 같은 창의 section 'site'(쟁의 단계 줄 +
// 같은 조직 기록 3~7줄, 사업장 빼기·순서·추가는 draft.site_layout 그대로), 2. 1) 사업요약 = 사업 보고 '이번 주 주간보고'와 같은 사업요약 창
// (weekly-summary-table.js createBizSummaryBox, app_business_now 이어 쓰기). 세 칸 모두 담당조직 전체 표·사업 보고와 같은 자료라 어디서 고쳐도 같은 글.
// 한글 파일(journal-hwpx.js)은 O-6까지 지금 길(주별 조직보고 표·임시저장 칸) 그대로다.
let RW = null, rwFlight = null, weekWin = null, siteWin = null, winMsg = {text:'', error:false}, siteMsg = {text:'', error:false}, winOrgs = [], bizWeekly = null;
const winSlot = () => $('[data-journal-weekly] [data-weekly-flow-cells="orgs"]');
const sitesSlot = () => $('[data-journal-weekly] [data-weekly-flow-cells="sites"]');
function winKit() {
  if (RW) return true;
  rwFlight ||= Promise.all([import('./record-window-view.js'), import('./weekly-summary-table.js'), import('./org-name-match.mjs'), import('./org-dispute-stage.js'), import('./org-dispute-stage-model.mjs'), import('./weekly-cell-names.mjs')])
    .then(([view, biz, names, stage, stageModel, cells]) => {
      RW = {view, biz, names, stage, stageModel, cells};
      // 3. 2) 칸 맨 위 쟁의 단계 줄을 고르려고 단계 목록을 한 번 읽는다(못 읽으면 단계 줄 없이 기록 줄만).
      void stage.loadDisputeState({rt, workspaceId:rt.context.read()?.workspace?.id}).then(() => paintSites(), () => {});
      if (mode === 'week') redrawFlow();
    }, error => { rwFlight = null; console.warn('record window load', error?.message || error); });
  return false;
}
const winSay = (box, slot) => (text, error = false) => { Object.assign(box, {text, error}); const el = slot()?.querySelector('[data-wl-status]'); if (el) { el.textContent = text; el.classList.toggle('is-error', error); } };
function syncWin(c) {
  const same = winOrgs.length === c.orgs.length && winOrgs.every((o, i) => o.id === c.orgs[i]?.id);
  if (c.week !== start) { c.orgs = winOrgs; c.setWeek(start); }
  else if (!same || c.status === 'idle') void c.load(winOrgs, {quiet:c.status === 'ready'});
}
// 반환 true = 4. 자리를 창이 그림.
function paintWindow(host, model) {
  const slot = host.querySelector('[data-weekly-flow-cells="orgs"]'); if (!slot) return false;
  winOrgs = model?.orgs?.mine ?? [];
  if (!winKit()) { slot.innerHTML = waitHtml({rows:2}); return true; }
  const workspaceId = rt.context.read()?.workspace?.id;
  if (!weekWin || weekWin.workspaceId !== workspaceId) {
    const openSource = ({org, record}, trigger) => void openOriginal({type:'org', org, record:record || null}, trigger);
    weekWin = RW.view.createRecordWindow({rt, workspaceId, week:start, openSource, onDraft:orgTextSaved, repaint:() => { if (oldMissing()) { redrawFlow(); return; } drawWindow(); redrawOrgText(); }, say:winSay(winMsg, winSlot)});
    siteWin = RW.view.createRecordWindow({rt, workspaceId, week:start, section:'site', openSource, onDraft:orgTextSaved, repaint:() => paintSites(), say:text => { siteMsg = {text, error:false}; status.textContent = text; }}); // 3. 2) 칸은 표가 아니라 상태 한 줄을 화면 맨 위 상태 줄로
  }
  syncWin(weekWin); syncWin(siteWin);
  if (oldMissing()) return false; // 옛 주인데 옛 표가 없으면(404) 예전처럼 그 주 임시저장 칸 줄
  drawWindow();
  return true;
}
const oldMissing = () => !isRecordWeek(start) && !!weekWin && weekWin.week === start && weekWin.status === 'ready' && !!weekWin.legacyMissing;
function drawWindow() {
  const slot = winSlot(); if (!slot || !weekWin || !RW) return;
  // STAB-주간정리4장다시그림: 3장 구성(참고 줄을 고르는 기준)이 정해지기 전에는 자리만 — 정해지면 한 번에 그린다(첫 그림 → 통째 다시 그림 없음).
  // MF2(요청 3943): 그 주 초안을 읽는 중·바탕을 여는 중도 '정해지기 전'(3장과 같은 기준). 초안 칸이 없거나 못 읽었으면(3장도 안내 한 줄) 바로 그린다.
  const flow = flowState();
  const settled = flow.status === 'missing' || flow.status === 'failed' || (flow.status === 'ok' && W.siteLayoutSettled(slot, flow.row, start, {baseNote:flowBase.start === start ? flowBase.note : ''}));
  if (!settled) { if (!slot.querySelector(':scope > [data-wait]')) slot.innerHTML = waitHtml({rows:2}); return; }
  weekWin.bind(slot);
  // S52-25 WEEKLY-투쟁사업장참고: 3장에 들어간 조직은 4장 칸을 '참고' 한 줄로(기록은 3장 칸에 보임).
  const sites = W.shownSiteNames(slot, weekRow()), refIds = new Set(winOrgs.filter(o => W.inSites(sites, o.name)).map(o => o.id));
  const refCell = o => `<div class="wl-cell" data-wl-cell="${esc(o.id)}"><div class="wl-line rw-line" data-wl-site-ref><span class="wl-text">${esc(RW.cells.SITE_REF_LINE)}</span></div></div>`;
  slot.innerHTML = RW.view.windowTableHtml(weekWin, winOrgs, {msg:winMsg.text, error:winMsg.error, tableClass:'wl-weekly', headOrg:word`조직${W.colGripHtml('org', 1)}`, cellHtml:o => (refIds.has(o.id) ? refCell(o) : null)});
  weekWin.afterPaint();
  const table = slot.querySelector('table.wl-weekly');
  if (table) { W.mountWeeklyCols(table, 'org'); W.fitOrgColumn(table); fitAll(slot); }
}
// 3. 2) 사업장 칸 안쪽: 그 조직의 창 줄(쟁의 단계 줄은 넣지 않음 — 명진 11/13 17:14). 내 담당조직과 이름이 안 맞는 칸·창을 못 읽은 때는 칸 줄 그대로.
function siteWinBody(c) {
  const org = RW.names.matchOrg(c.key, winOrgs);
  if (!org || siteWin.status === 'error') return null;
  const box = document.createElement('div'); box.className = 'weekly-flow-window'; box.dataset.flowSiteWindow = org.id;
  box.innerHTML = siteWin.status === 'ready' ? siteWin.cellHtml(org.id) : waitHtml({rows:1});
  return box;
}
function paintSites() {
  const host = $('[data-journal-weekly]');
  if (mode !== 'week' || !lastWeekModel || !host || !isRecordWeek(start)) return;
  const {status, row} = flowState();
  paintFlowSection(host, lastWeekModel, 'sites', {row, status, team:hwpx?.team(start)});
}
// 2. 1) 사업요약: 부품 상자 하나를 그 자리에 옮겨 붙인다(다시 읽지 않고 쓰던 칸 그대로). 이 화면이 읽은 그 주 사업 보고를 넘긴다.
function paintBizWeekly(host) {
  const slot = host.querySelector('[data-weekly-flow-cells="summary"]'); if (!slot) return;
  if (!winKit()) { slot.innerHTML = waitHtml({rows:4, h:51}); return; } // 표 모양 자리(BIZ-주간칸밀림: 사업요약표가 그려질 때 아래가 밀리지 않게 같은 높이)
  bizWeekly ||= RW.biz.createBizSummaryBox();
  if (bizWeekly.el.parentNode !== slot) slot.replaceChildren(bizWeekly.el);
  const meetings = materials.meetings?.status === 'ok' && Array.isArray(materials.meetings.items) ? materials.meetings.items : NO_MEETINGS;
  // WEEKLY-사업영역묶음 ②: 첫 칸 = 양식(지난주 확정본)의 자리 — 한글 상자가 바탕을 연 뒤에만(그 전·양식 없는 사람은 지금 모양).
  // S67-30: 사업영역 줄 ⋯ [이 칸 빼기]·[다른 칸 안으로] — 모양은 상자의 그 주 draft.places, 바꾸면 상자가 저장하고 화면을 다시 그린다.
  const week = start;
  bizWeekly.update({meetings:() => meetings, week:start, tree:activeTree, groups:() => hwpx?.areaGroups?.(start) ?? null, groupsPending:() => (hwpx ? !!hwpx.groupsPending?.(start) : !!kitFlight), groupsFailed:() => !!hwpx?.groupsFailed?.(start), layout:() => hwpx?.areaLayout?.(start, weekRow()) ?? null,
    onLayout:async (name, change) => { const ok = await hwpx?.setAreaLayout?.(week, name, change); if (week === start) renderWeekly_({refreshBox:false}); return !!ok; }});
}
// ORG-기록하나로 O-6(설계 2-8): 한글 파일 4. 1)·3. 2)와 [확정] 사진 = 이 화면 두 창(4. 조직보고·3. 2) 사업장)의 보이는 줄 그대로.
// 둘 다 그 주를 다 읽었을 때만(일정 포함) 준다 — 아니면 null(한글 상자가 '읽는 중' 안내 후 만들지 않음).
function fileWindow() {
  if (!isRecordWeek(start) || !RW || !weekWin || !siteWin || weekWin.week !== start || siteWin.week !== start || !weekWin.fileReady() || !siteWin.fileReady()) return null;
  const lines = (c, id) => c.fileLines(id).flatMap(RW.view.lineTexts);
  return {orgs:new Map(winOrgs.map(o => [o.id, lines(weekWin, o.id)])), sites:new Map(winOrgs.map(o => [o.id, lines(siteWin, o.id)])), snapshot:() => [...weekWin.snapshotRows(), ...siteWin.snapshotRows()]};
}
// BIZ-기록하나로 B-4 ①: 한글 파일 2. 1) = 이 화면 2. 1) 사업요약 창(지금 상황 + 담당)이 그 주에 그린 그대로. 상자가 아직 없으면 '읽는 중'.
const bizFile = () => (bizWeekly ? bizWeekly.fileRows(start) : {status:'loading'});
// WEEKLY-세부내용표: 한글 파일 2. 2)·사진 = 이 화면 2. 2) 회의 결과 표(그 주 임시저장 draft.hand.tables) 그대로. 읽는 중이면 '읽는 중'.
const bizDetailFile = () => (W ? W.detailFile(materials.weekDraft) : {status:'loading'});
// 표 줄이 바뀌면 캘린더 추천 거르기·복사 글만 맞춘다(주간 정리 전체를 다시 그리지 않음 — 표 안 입력 초점이 빠지지 않게).
function redrawOrgText() { if (lastWeekModel) lastWeekModel.orgLines = weekOrgLines(); }
function draftSaved(week) { return row => { if (week !== start) return; materials.weekDraft = {status:'ok', items:{missing:false, row}}; renderWeekly_(); hwpx?.sync(week, row); }; }
// S73-148(사용자 12/2 '주간보고 내용 수정중 자꾸 맨 위로 올라감'): 2) 세부 내용 표는 칸을 떠날 때마다 그 칸만 저장한다. 그 글은 이미 화면에 있으니
// 주간 정리 전체를 새로 끼우지 않고(끼우면 쓰던 칸이 문서에서 잠깐 빠져 초점·커서·한글 조합이 끊기고 화면이 튐) 그 자리만 새 판으로 맞춘다(바뀐 칸만).
// 표 줄이 쓰이는 곳(한글 파일·사진)은 materials.weekDraft 를 그때 읽고(bizDetailFile), 한글 파일 상자는 같은 판으로 맞춘다(sync).
function detailSaved(week) { return row => { if (week !== start) return; materials.weekDraft = {status:'ok', items:{missing:false, row}}; paintDetailSlot(); hwpx?.sync(week, row); }; }
// 조직 보고 [요약|원문]을 고른 뒤(요청 4728): 글은 창이 이미 다시 그렸으니 이 화면이 들고 있는 그 주 판과 한글 파일 상자만 맞춘다.
function orgTextSaved(week, row) { if (week !== start) return; materials.weekDraft = {status:'ok', items:{missing:false, row}}; hwpx?.sync(week, row); }
function paintDetailSlot(host = $('[data-journal-weekly]'), weekModel = null) {
  const slot = host?.querySelector('[data-journal-weekly-detail-slot]');
  if (mode !== 'week' || !W || !slot || !isRecordWeek(start)) return; // 그 자리가 지금 없으면 그릴 것도 없다(다음 그리기가 새 판으로)
  const model = weekModel ?? W.weeklySummary({start, ...reportLines(), materials, doneDays, kinds, memory});
  slotPaint(W.paintDetailTables, slot, {model, meetings:materials.meetings?.status === 'ok' && Array.isArray(materials.meetings.items) ? materials.meetings.items : [], start, rt, onSaved:detailSaved(start), rules:kinds.status === 'ok' ? kinds.list : null, setRule:setMeetingRule});
}
// 한글 파일 상자가 임시저장을 쓴 뒤 돌려준 판: 글(draft)이 화면이 이미 그린 판과 같으면(방금 화면에서 저장한 것을 상자가 맞춰 다시 쓴 것 등) 전체를 다시 그리지 않는다.
// 상자 쪽 상태(일정 고침·기억)로 그리는 5. 주요 일정 칸만 그 칸 자리에서 다시(S67-30 길 — 위쪽 칸은 그대로라 화면이 움직이지 않음), 2. 2) 표는 바뀐 칸만.
const draftKey = v => (Array.isArray(v) ? `[${v.map(draftKey).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${draftKey(v[k])}`).join(',')}}` : JSON.stringify(v ?? null));
const sameDraftShown = (a, b) => !!a && !!b && draftKey(a.draft) === draftKey(b.draft);
// WEEKLY-한글초안 2단계: [주간보고 한글 파일 만들기] — journal-hwpx.js owns that box; it reads the shown week's grouping.
// WEEKLY-임원요청정리: it also gets the active project names (carry-over matching) and hands back last week's filtered request rows.
const projectNames = () => (materials.catalog?.status === 'ok' ? materials.catalog.items.map(entry => entry?.project?.name).filter(Boolean) : []);
// My '임원 요청' records (the update mark exec_schedule, or the words written in an update / organization / project record): the
// carry-over keeps last week's rows they point at. Only what this screen already read (the basket once a visit, the week's records).
const ok_ = key => (materials[key]?.status === 'ok' ? materials[key].items : null);
function execRecordTexts() {
  const out = [];
  for (const note of ok_('basket')?.notes ?? []) if (W.isExecRecord({text:note?.raw_text, requests:noteRequests(note)})) out.push(String(note.raw_text ?? ''));
  for (const row of ok_('orgUpdates') ?? []) if (W.isExecRecord({text:row?.raw_text})) out.push(String(row.raw_text));
  for (const row of ok_('projectUpdates') ?? []) if (W.isExecRecord({text:row?.summary})) out.push(String(row.summary));
  return out;
}
// 한글 파일 마디(확정 버튼 줄·바탕 연 뒤 보이는 것)는 이 화면이 한 번 만들고, [주간 정리]를 다시 그릴 때마다 5. 주요 일정 맨 아래 자리로 옮겨 붙인다.
const hwpxHost = document.createElement('div'); hwpxHost.className = 'journal-hwpx'; hwpxHost.dataset.journalHwpx = '';
const weekRow = () => (materials.weekDraft?.status === 'ok' && !materials.weekDraft.items?.missing ? materials.weekDraft.items.row : null);
let hwpx = null;
const mountHwpx = () => W.mountWeeklyHwpx(hwpxHost, {rt, onCarry: (week, items) => carryRequests(week, items),
  // WEEKLY-아래칸파일만: 이번 주 판이 정해진 뒤 일정 기억을 저절로 썼다(묻지 않음): the screen follows the saved list.
  onMemory: list => { memory = {status:'ok', list}; renderWeekly_(); },
  // S52-31: 5. 주요 일정 줄 제자리 고치기가 열리거나 닫혔다(저장됨·AI 한 줄 포함): 화면만 다시.
  onSchedule: () => renderWeekly_({refreshBox:false, only:'calendar'}),
  // 그 주 바탕이 있는지 알게 됐다(없으면 백지, 있으면 지금 화면): 다시 그린다.
  onBase: week => { if (week === start) queueWeekly({refreshBox:false}); },
  // WEEKLY-주요일정칸: 상자가 임시저장을 쓴 뒤(일정 칸별 고침 등) [주간 정리] 2) 주요 일정·5. 주요 일정 화면도 같은 판으로.
  onDraft: (week, row) => { if (week !== start || !row) return; const same = sameDraftShown(weekRow(), row); materials.weekDraft = {status:'ok', items:{missing:false, row}}; if (same) { renderWeekly_({refreshBox:false, only:'calendar'}); paintDetailSlot(); return; } renderWeekly_({refreshBox:false}); },
  // 바탕을 연 뒤 팀 확정본과 견준 결과('확정본에서 바뀜')가 왔다: 칸 줄만 다시.
  // [처음부터]: 그 주 임시저장을 지웠으니 그 주 행을 다시 읽고, 칸이 비면 바탕을 다시 연다(prepareFlow 를 그 주에 한 번 더).
  onFlow: () => redrawFlow(),
  // V93-PF1(요청 3880): 상자는 getWeek()를 그릴 때마다 여러 번 부르고 대부분 주(start)·그 주 행만 쓴다 — 주 기록 모델(weeklySummary, 그 주 자료
  // 전체를 날마다 가르는 계산)은 model을 읽을 때만 만든다(값은 전과 같음).
  getWeek: () => { let model; return {start, row:weekRow(), projects:projectNames(), requested:execRecordTexts(), win:fileWindow, winReady:async () => { await Promise.all([weekWin?.whenRead?.(), siteWin?.whenRead?.()]); return fileWindow(); }, biz:bizFile, detail:bizDetailFile,
    get model() { return model ??= W.weeklySummary({start, ...reportLines(), materials, doneDays, kinds, memory}); }}; }});
// 묶음을 한 번 부른다. 하루 화면(첫 화면)에서는 앱이 보인 뒤까지 기다려 첫 화면 받기와 겹치지 않게 한다.
function weeklyKit() {
  if (W) return Promise.resolve(W);
  if (!kitFlight) {
    // PERF-첫로딩 P5-c(docs/design/first-load.md 11절): 묶음(정적 사슬 약 75개)을 단계마다 줄 서서 받지 않게, 부르기 직전에 사슬 전체를
    // 한꺼번에 받기 시작한다(view-loader 받기 도구, 빌드가 사슬을 채움). 그래야 홈 뒤 쉬는 틈 미리 받기·다른 메뉴 첫 전환과 겹치지 않는다.
    kitFlight = (mode === 'week' ? Promise.resolve() : appShown()).then(() => { window.KPTUViewLoader?.preload?.(/*static-chain*/['./journal-weekly-kit.js']); return import('./journal-weekly-kit.js'); }).then(kit => {
      W = kit; hwpx = mountHwpx();
      if (mode === 'week') { queueWeekly(); void checkOverlaps(); }
      return kit;
    }, error => { kitFlight = null; throw error; });
  }
  return kitFlight;
}
const kitFailed = () => { const host = $('[data-journal-weekly]'); if (mode === 'week' && !W && host) host.innerHTML = failHtml({retry:'data-journal-kit-retry'}); };
let renderedMode = null; // 이 칸이 마지막으로 그린 쪽(돌아오기 길에서 쪽이 바뀌었으면 다시 그린다)
function renderMode() {
  renderedMode = mode;
  root.dataset.journalMode = mode;
  days.hidden = mode === 'week';
  syncDayHidden();
  if (mode === 'week') { const u = $('[data-journal-urgent]'); if (u) u.hidden = true; }
  if (mode === 'week') { repeatLine.render(selected, {hidden:true}); resurfaceLine.render(selected, {hidden:true}); }
  $('[data-journal-weekly-root]').hidden = mode !== 'week';
}
// NAV-새로고침제자리: the day shown (?day=, left out for today) is written to the address of the screen shown (no history entry of
// its own) — 홈(?day=) or [주간 보고](?view=weekly&day=, left out for this week) — so a reload opens the same day or week; enter() reads it back.
const viewOfMode = () => (mode === 'week' ? 'weekly' : 'home');
function writePlace() {
  const day = mode === 'week' ? (start === weekStart(todayKey()) ? null : selected) : (selected === todayKey() ? null : selected);
  window.KPTURouter?.setPlace?.(viewOfMode(), {day});
}
function render() { writePlace(); renderMode(); renderWeek(); renderLine({keepStatus:true}); renderDay(); renderWeekly_(); }

// JOURNAL-오늘한줄초안: the AI draft of a day (only when the day has no line; '' otherwise or before the table exists).
// DAY-합치기: '줄 있음' = 그날 하루 기록 글에 줄이 있음(사진만 있는 하루 기록은 줄 없음 — 초안을 보인다).
const hasDayLine = day => workLines(lines.get(day)).length > 0;
const aiDraft = day => draftFor(materials.journalDrafts?.status === 'ok' ? materials.journalDrafts.items : null, day, hasDayLine(day));
// After 18:00 KST, on today with no line and no draft, ask the server once with the day's materials (일정·한 일·회의·소식·업무 통화).
// Waits until those reads have landed (a failed one is just left out). The server checks the same rules again and never overwrites.
const DRAFT_SOURCES = ['events', 'tasks', 'meetings', 'basket', 'orgUpdates', 'projectUpdates', 'calls', 'journalDrafts'];
async function maybeDraft() {
  const day = todayKey(), key = `${ownerScope(rt)}:${day}`, read = materials.journalDrafts;
  if (!aiOn(rt) || mode !== 'day' || selected !== day || linesState !== 'ok' || read?.status !== 'ok') return;
  if (refreshing.has('lines') || DRAFT_SOURCES.some(waiting)) return;
  if (!shouldAskDraft({day, today:day, hour:seoulParts(new Date()).hour, hasLine:hasDayLine(day), drafts:read.items, asked:draftAsked.has(key)})) return;
  draftAsked.add(key);
  const card = dayCard(freshOnly(materials), day, {kinds, tree:materials.catalog?.status === 'ok' ? materials.catalog.items : null}); // 방금 읽은 것만 재료로 쓴다
  let text = '';
  try { text = await requestDayDraft(day, draftMaterial(card), rt); } catch { text = ''; }
  if (!text || ownerScope(rt) !== key.slice(0, key.lastIndexOf(':')) || materials.journalDrafts !== read) return;
  read.items.map.set(day, text);
  if (selected === day && !saving) renderLine({keepStatus:true});
}

const readers = {
  events: () => readWeekScheduleEvents(start, rt),
  // JOURNAL-오늘한줄초안: 업무 통화(업무 통화함만)와 그 주 AI 초안(표가 없으면 {missing:true}).
  calls: () => readWeekCalls(start, rt),
  journalDrafts: () => readWeekDrafts(start, rt),
  // 5. 주요 일정 of [주간 정리] and the draft: the two weeks from the Monday after the shown week (one more calendar read a week).
  upcoming: () => readScheduleEvents(start, rt),
  // One Google Tasks read: finished tasks (끝낸 할 일) and pending tasks in the server's range (할 일 예정).
  tasks: async opt => { const read = await readDoneTasksWindow(rt, undefined, opt); doneDays = read.days; return [...read.tasks, ...read.pending]; },
  // HOME-업무일지홈: 그날 일정 칸 안 D-day 주요 일정(오늘을 볼 때만 그린다).
  milestones: () => readUpcomingMilestones(rt),
  basket: () => readBasketUpdates(rt),
  orgUpdates: () => readOrgUpdates(start, rt),
  projectUpdates: () => readProjectUpdates(start, rt),
  meetings: () => readWeekMeetings(start, rt),
  documents: () => { void loadDocumentCategories({rt}).catch(() => {}); return readWeekDocuments(start, rt); },
  sharePages: () => readWeekSharePages(start, rt),
  // WEEKLY-임원요청정리: the week's request rows ({missing:true} before the table exists).
  execRequests: async () => { const week = start; return (await weeklyKit()).readExecRequests(week, rt); },
  // WEEKLY-자료요약 화면 ②: 그 주 임시저장 행(자료 줄 고침 docs). 칸이 없으면 {missing:true} — 고침 버튼 없이 지금처럼.
  weekDraft: async () => { const week = start; return (await weeklyKit()).readWeekDraft(week, rt); },
  // CAL-조직참고캘린더: 내 프로필에서 고른 조직 참고 캘린더의 그 주·앞으로 2주 주요 일정(고르지 않았으면 달력을 읽지 않음). 저장하지 않고,
  // [주간 정리] 4. 산하 조직 현황의 그 조직 칸·한글 파일 상자의 그 조직 칸 추천 줄로만 쓴다(5. 주요 일정·하루 카드·원장에는 넣지 않음).
  // The project tree for [주간 정리] (read once per visit, like the basket). Without it records go under their project names.
  catalog: async () => {
    const c = rt.context.read(), catalog = window.KPTUProjectCatalog;
    if (!catalog || !c?.workspace?.id || !c?.user?.id) throw new Error('catalog');
    // force: the tree as it is now (a project reordered elsewhere since the last read shows in this visit).
    const snap = await catalog.load({workspaceId:c.workspace.id, userId:c.user.id, force:true});
    if (!snap?.loaded) throw new Error('catalog');
    return snap.tree;
  },
};
// 방문당 한 번 읽는 재료(할 일·기록함 업데이트·옮긴 노트·프로젝트 트리)는 주를 넘겨도 다시 읽지 않으므로, 주 넘기기(epoch)가 아니라
// 방문(sharedEpoch)에 묶는다. 주를 먼저 넘기면 오는 중이던 읽기가 버려져 "불러오는 중"으로 남던 문제를 막는다.
// HOME-업무일지홈 B: 할 일을 읽을 때마다 연결된 사업 보고 이름을 한 번 다시 읽는다(taskMeetings, 탭 메모리만).
async function loadTaskMeetings(run, scope) {
  const pending = (materials.tasks?.items || []).filter(t => t?.id && t.status !== 'completed').map(t => t.id);
  // 할 일을 읽은 뒤 따라오는 읽기라 하루 카드를 한 번 더 그린다. 그 동안도 '다 왔다' 신호(data-journal-refreshing)를 켜 둔다 —
  // 신호가 꺼진 뒤 카드가 다시 그려지면 시험·수치가 사라진 줄을 잡는다(STAB-main화면시험흔들림).
  const live = () => run === sharedEpoch && scope === ownerScope(rt);
  refreshing.add('taskMeetings'); markRefreshing();
  try {
    const names = await readTaskMeetingNames(pending, rt);
    if (!live()) return;
    taskMeetings = names; renderDayShown();
  } catch { /* 이름 없이 그대로 */ } finally { if (live()) { refreshing.delete('taskMeetings'); markRefreshing(); } }
}
const SHARED_KEYS = new Set(['tasks', 'basket', 'catalog', 'milestones']);
const liveRun = (key, run, scope) => SHARED_KEYS.has(key) ? run === sharedEpoch && scope === ownerScope(rt) : current(run, scope);
// PERF-첫로딩 P2: [주간 정리]에만 쓰는 읽기(묶음을 받은 뒤에 끝남)는 하루 카드를 다시 그리지 않는다 — 늦게 끝나도 열어 둔 ⋯·고치던 줄이 닫히지 않게.
const WEEK_ONLY_KEYS = new Set(['weekDraft', 'execRequests']);
const renderDayFor = key => { if (!WEEK_ONLY_KEYS.has(key)) renderDayShown(); };
// 지금 오는 중인 묶음·줄 읽기(연 화면 유지로 옛 자료를 그린 채 새로 읽는 것 포함). [주간보고 초안 복사]가 이것까지 기다려
// 방금 바꾼 기록(예: 업무일지에 남긴 업데이트)이 다시 읽히기 전의 옛 자료로 초안을 만들지 않는다(S67-01).
const readFlights = new Set();
const trackRead = promise => { readFlights.add(promise); promise.finally(() => readFlights.delete(promise)).catch(() => {}); return promise; };
function loadGroup(key, run = SHARED_KEYS.has(key) ? sharedEpoch : epoch, scope = owner, quiet = false) {
  return trackRead(loadGroupNow(key, run, scope, quiet));
}
async function loadGroupNow(key, run, scope, quiet) {
  // 요청 4823: 먼저 보일 값(saved) — 앞서 못 읽어 남겨 둔 값, 없으면 일정만 이 기기의 일정 저장본(일정 화면이 쓰는 것, 주인별).
  if (!quiet) { const saved = materials[key]?.saved || (key === 'events' ? savedWeekScheduleEvents(start, rt) : null); materials[key] = {status:'loading', ...(saved ? {saved} : {})}; renderDayFor(key); queueWeekly(); }
  let read;
  try { read = {status:'ok', items:await readers[key](), at:Date.now()}; } catch (error) {
    // MULTI-처음쓰는사람 ①: 그날 일정·할 일 읽기가 실패하면 구글 연결이 없는 것인지 서버에 한 번 묻는다(google-link.js).
    const link = key === 'events' || key === 'tasks' ? await googleLinkState(key, rt, error) : '';
    read = link ? {status:'failed', link} : {status:'failed'};
  }
  if (!liveRun(key, run, scope)) return;
  // 다시 읽기가 실패해도 보던 값은 지우지 않는다(실패 줄 + 마지막 확인 시각). 구글 연결이 없어진 것이면 옛 값을 보이지 않는다.
  if (read.status === 'failed' && !read.link) { const shown = materials[key], saved = shown?.status === 'ok' ? {items:shown.items, at:shown.at || 0} : shown?.saved; if (saved) read.saved = saved; }
  materials[key] = read; refreshing.delete(key);
  renderDayFor(key); queueWeekly(); markRefreshing();
  if (key === 'tasks' && materials.tasks?.status === 'ok') { void loadTaskMeetings(run, scope); live.loaded(); }
  void checkOverlaps();
  void maybeDraft();
  void maybePhotoBriefs();
}
// WEEKLY-재료전체 ②: [주간 정리]를 열고 그 주 업데이트·자료를 다 읽으면, 기록에 붙은 사진 중 설명 없는 것을 서버에 한 번 읽힌다
// (주마다 방문당 한 번, PHOTO_BRIEF_BATCH장). 하나라도 채워지면 자료만 조용히 다시 읽어(같은 주인 loadGroup) AI 재료에 '사진: … — 설명'이 붙는다.
const photoAsked = new Set();
async function maybePhotoBriefs() {
  if (mode !== 'week' || ['basket', 'documents'].some(waiting)) return;
  const key = `${ownerScope(rt)}:${start}`;
  if (photoAsked.has(key)) return;
  const days = new Set(weekDays(start)), memos = (ok_('basket')?.notes || []).filter(memo => memo?.occurred_at && days.has(seoulDateKey(memo.occurred_at)));
  photoAsked.add(key);
  const documents = ok_('documents'), run = epoch, scope = owner;
  const {requestPhotoBriefs, PHOTO_BRIEF_BATCH} = await import('./photo-brief-request.js').catch(() => ({}));
  if (!requestPhotoBriefs || !current(run, scope)) return;
  const ids = photoBriefTargets(memos, documents, PHOTO_BRIEF_BATCH);
  if (!ids.length) return;
  const {done} = await requestPhotoBriefs(ids, rt);
  if (done && current(run, scope)) loadGroup('documents', run, scope, true);
}
function loadLines(run, scope, quiet = false) { return trackRead(loadLinesNow(run, scope, quiet)); }
// DAY-합치기(요청 4273): '오늘 한 일' 줄은 하루 기록 글이라 하루 기록 잠금(SEC-기능PIN잠금)을 따른다. 잠금 설정을 받기 전에는 읽지 않고,
// 잠겨 있으면 읽지도 쓰지도 않고 '잠김 [풀기]' 한 줄(풀리면 kptu:feature-lock-changed로 다시 읽음). 잠금 기능이 없는 화면(시험 등)은 그대로 읽는다.
async function diaryLockGate() {
  const fl = window.KPTUFeatureLock;
  if (!fl) return 'open';
  if (!fl.settings()) { try { await fl.ready(); } catch { /* 아래에서 모름으로 */ } }
  if (!fl.settings()) return 'locked';
  return fl.hides('diary') ? 'locked' : 'open';
}
async function loadLinesNow(run, scope, quiet) {
  if (!quiet) { linesState = 'loading'; renderLine(); }
  try {
    if (await diaryLockGate() === 'locked') {
      if (!current(run, scope)) return;
      lines = new Map(); linesState = 'locked';
      refreshing.delete('lines');
      renderWeek(); renderLine(); queueWeekly(); markRefreshing();
      return;
    }
    if (!current(run, scope)) return;
    const rows = await readWorkWeek(start, rt);
    if (!current(run, scope)) return;
    lines = new Map(rows.map(row => [row.journal_day, row])); linesState = 'ok';
  } catch {
    if (!current(run, scope)) return;
    lines = new Map(); linesState = 'failed';
  }
  refreshing.delete('lines');
  renderWeek(); renderLine(); queueWeekly(); markRefreshing();
  void maybeDraft();
}
// A new week reads its lines and that week's events (and the two weeks after it, 5. 주요 일정), organization/project records,
// meetings, new documents and changed share pages; Google tasks (done and pending) and basket updates are read once per visit (not per week).
async function loadKinds(run, scope, quiet = false) {
  if (!quiet) kinds = {status:'loading'};
  const read = await readKinds(rt);
  if (run !== sharedEpoch || scope !== ownerScope(rt)) return;
  kinds = read; refreshing.delete('kinds'); renderDayShown(); queueWeekly(); markRefreshing();
  void checkOverlaps();
}
async function loadMemory(run, scope, quiet = false) {
  if (!quiet) memory = {status:'loading'};
  const read = await weeklyKit().then(kit => kit.readMemory(rt), () => ({status:'unknown'}));
  if (run !== sharedEpoch || scope !== ownerScope(rt)) return;
  memory = read; queueWeekly(); hwpx?.refresh();
}
// PERF-첫로딩 요청 합치기(S48-59, docs/design/first-load.md 14절): [주간 정리]에만 쓰는 읽기(다음 주 장·5. 주요 일정 두 주·조직 요약·
// 임원 요청·임시저장·조직 참고 캘린더·주간보고 기억)는 하루 화면에서는 보내지 않고, 그 주 [주간 정리]를 처음 열 때 보낸다.
// 묶음 프로그램은 전처럼 앱이 보인 뒤 미리 받아 두므로(맨 아래 weeklyKit), 열 때는 읽기만 기다린다(칸마다 기다림 표시 → 채움).
// 요청 4823 ②: 자료실 새 자료·공유 페이지도 하루 카드에는 없고(JOURNAL-그밖의기록삭제) 주간 보고만 쓰므로 함께 미룬다.
const WEEK_READS = ['upcoming', 'execRequests', 'weekDraft', 'documents', 'sharePages'];
let weekReads = null; // 미룬 읽기 {run, sharedRun, scope, quiet, memory}; 탭 메모리만
function startWeekReads() {
  const wait = weekReads;
  if (!wait || mode !== 'week') return;
  weekReads = null;
  if (wait.run !== epoch || wait.scope !== ownerScope(rt)) return;
  const reads = wait.memory ? [loadMemory(wait.sharedRun, wait.scope, wait.quiet)] : [];
  if (wait.quiet) { for (const key of WEEK_READS) refreshing.add(key); markRefreshing(); }
  for (const key of WEEK_READS) reads.push(loadGroup(key, SHARED_KEYS.has(key) ? wait.sharedRun : wait.run, wait.scope, wait.quiet));
  void Promise.allSettled(reads);
}
// quiet = 연 화면 유지(같은 주인·같은 주를 다 그린 뒤 다시 열 때만): 보던 자료·펼침 상태를 그대로 그리고, 칸마다 새 자료가 오면 그 칸만 다시 그린다.
function loadWeek({shared = false, quiet = false} = {}) {
  const changedOwner = owner !== ownerScope(rt);
  quiet = quiet && !changedOwner && linesState === 'ok';
  const run = ++epoch, scope = owner = ownerScope(rt);
  const sharedRun = shared || changedOwner ? ++sharedEpoch : sharedEpoch;
  if (!quiet) {
    lines = new Map(); status.textContent = ''; orgUi = {busy:false, status:'', error:false, editing:null, open:new Set()}; execUi = freshExec(); fileUi = freshFileUi();
  }
  if (changedOwner) hwpx?.close(); else if (mode === 'week') hwpx?.setWeek(start);
  const allKeys = shared ? Object.keys(readers) : ['events', 'calls', 'journalDrafts', 'upcoming', 'orgUpdates', 'projectUpdates', 'meetings', 'documents', 'sharePages', 'execRequests', 'weekDraft'];
  // 하루 화면: [주간 정리] 전용 읽기는 미뤄 둔다(startWeekReads). 주를 넘겨도 기억 읽기는 방문(sharedEpoch)에 묶여 있으므로 함께 넘긴다.
  const pendingMemory = !!weekReads?.memory && weekReads.sharedRun === sharedRun;
  const defer = mode !== 'week', memoryRead = shared || changedOwner || pendingMemory;
  const keys = defer ? allKeys.filter(key => !WEEK_READS.includes(key)) : allKeys;
  weekReads = defer ? {run, sharedRun, scope, quiet, memory:memoryRead} : null;
  refreshing = quiet ? new Set([...keys, 'lines', ...(shared ? ['kinds'] : [])]) : new Set(); markRefreshing();
  if (!quiet) {
    for (const key of allKeys) materials[key] = {status:'loading'};
    delete materials.overlaps;
  }
  if (shared || changedOwner) {
    loadKinds(sharedRun, scope, quiet);
    if (!defer) loadMemory(sharedRun, scope, quiet); else if (!quiet) memory = {status:'loading'};
    if (!quiet) memoryUi = {open:false, busy:false, status:'', error:false, undo:null, shown:memoryUi.shown};
  } else if (!defer && pendingMemory) loadMemory(sharedRun, scope, quiet); // [하루]에서 미뤄 둔 기억 읽기: [주간 보고]로 와서 주가 바뀌어도(일요일 → 월요일 시작) 읽는다
  render();
  loadLines(run, scope, quiet);
  for (const key of keys) loadGroup(key, SHARED_KEYS.has(key) ? sharedRun : run, scope, quiet);
}
function moveWeek(step) {
  const index = weekDays(start).indexOf(selected);
  start = shiftWeek(start, step); selected = weekDays(start)[Math.max(0, index)];
  loadWeek();
}
function goThisWeek() {
  const today = todayKey(), week = weekOf(today);
  if (week === start) { selectDay(today); return; }
  start = week; selected = today; loadWeek();
}
function selectDay(day) {
  if (day === selected) return;
  selected = day; writePlace(); renderWeek(); renderLine(); renderDay();
}

const saveMessage = error => error?.status === 401 ? '로그인이 필요해요. 다시 로그인한 뒤 저장해 주세요.'
  : error?.status === 400 ? '한 줄 규칙에 맞지 않아 저장하지 못했어요. 줄바꿈 없이 300자 안으로 써 주세요.'
  : error?.message && !error.status ? error.message : '저장하지 못했어요. 다시 시도해 주세요.';
// One change of the chosen day through journal-data.js. Returns true when it was saved for the same owner.
async function apply(day, change, {onStale} = {}) {
  const run = epoch, scope = owner, row = lines.get(day) || null;
  saving = true; renderLine({keepStatus:true});
  try {
    const result = await changeWorkDay({day, row, change}, rt);
    if (scope !== ownerScope(rt)) return {stale:true};
    saving = false;
    // 잠긴 동안은 방금 쓴 줄을 화면 상태에 두지 않는다(줄 목록은 잠긴 채 — 풀면 서버에서 다시 읽는다).
    if (linesState !== 'locked' && (run === epoch || weekDays(start).includes(day))) { if (result.row) lines.set(day, result.row); else lines.delete(day); }
    renderWeekly_();
    renderWeek(); renderLine({keepStatus:true});
    return {ok:true};
  } catch (error) {
    if (scope !== ownerScope(rt)) return {stale:true};
    saving = false;
    // A day another device changed is shown as it is now, so the owner sees what is there before trying again.
    if (error?.code === 'line_missing' || error?.code === 'day_changed') {
      try { const rows = await readWorkWeek(start, rt); if (scope === ownerScope(rt) && run === epoch) lines = new Map(rows.map(r => [r.journal_day, r])); } catch { /* keep what is shown */ }
      onStale?.();
    }
    renderWeek(); renderLine({keepStatus:true});
    return {error, message:saveMessage(error)};
  }
}
async function save() {
  if (saving || linesState === 'loading') return;
  const day = selected;
  let line;
  try { line = validateWorkLine(input.value); } catch (error) { lineStatus.textContent = error.message; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
  input.removeAttribute('aria-invalid');
  lineStatus.textContent = '저장하는 중…';
  const result = await apply(day, addLine(line));
  if (result.stale) return;
  if (result.ok) {
    drafts.delete(day);
    if (selected === day) { input.value = ''; count(); }
    lineStatus.textContent = linesState === 'locked' ? '하루 기록에 더했어요.' : '한 줄을 저장했어요.';
    if (selected === day) input.focus();
  } else lineStatus.textContent = result.message;
}
// DAY-합치기 ④(요청 4273 "홈화면에서도 사진도 넣을 수 있어 하루기록에"): 홈 '오늘 한 일' [사진] = 그날 하루 기록에 사진 넣기.
// 하루 기록 화면과 같은 길(diary-data.js createDiary·uploadDiaryPhotos — basket-files 한 장씩, 주인만)을 그대로 쓴다. 하루 기록이 없는 날은
// 사진 자리 글(' ')로 만들고, 사진이 하나도 못 올라가면 그 빈 행을 다시 지운다. 올린 뒤 '오늘 사진' 칸을 다시 읽는다.
let photoBusy = false;
async function addPhotos(files) {
  if (photoBusy || !files.length) return;
  const day = selected, run = epoch, scope = owner;
  photoBusy = true; lineStatus.textContent = '사진을 올리는 중…';
  try {
    const diary = await import('./diary-data.js');
    let row = await diary.readDiaryDay(day, rt), created = false;
    if (!row) {
      try { row = await diary.createDiary({day}, rt); created = true; }
      catch (error) { if (error?.code !== 'diary_exists') throw error; row = await diary.readDiaryDay(day, rt); }
    }
    if (scope !== ownerScope(rt)) return;
    const result = await diary.uploadDiaryPhotos(row, [...files], {rt, isCurrent:() => scope === ownerScope(rt)});
    let fresh = await diary.readDiaryDay(day, rt);
    if (fresh && created && !fresh.attachments?.length) { await diary.dropEmptyDiary(fresh, rt).catch(() => {}); fresh = null; }
    else if (fresh && fresh.raw_text === diary.HOLD_TEXT && fresh.attachments?.length && !fresh.doc) fresh = await diary.saveDiaryText(fresh, '', rt, {strict:true}).catch(() => fresh);
    if (scope !== ownerScope(rt)) return;
    if (linesState !== 'locked' && (run === epoch || weekDays(start).includes(day))) { if (fresh) lines.set(day, fresh); else lines.delete(day); }
    dayFill.refreshPhotos?.(day);
    renderLine({keepStatus:true});
    lineStatus.textContent = result.failed ? `${result.done ? `사진 ${result.done}장 넣었어요 · ` : ''}${result.message}` : `하루 기록에 사진 ${result.done}장 넣었어요.`;
  } catch (error) {
    if (scope === ownerScope(rt)) lineStatus.textContent = error?.message && !error.status ? error.message : '사진을 넣지 못했어요. 다시 시도해 주세요.';
  } finally { photoBusy = false; }
}
// ── JOURNAL-하루개편 ⑥: open a line's original ──
// The org/project/meeting screens open through their own modules' open functions (the same ones the top line's ← → and
// todo-radar.js use); this module only asks and then marks the record. On a PC (≥761) they open on their own screen — a
// history entry, so back or ← returns here. On the phone they open over this screen as the app's usual window, whose own
// history entry back closes. A basket update, a note and a task open on their screens as from the other screens.
let pendingReturn = null;
function rememberReturn(trigger) {
  pendingReturn = {owner:ownerScope(rt), mode, start, day:selected, scroll:window.scrollY, focus:trigger};
}
// NAV-원문열기나머지(S56-14): the step goes through the router's openFrom, the one way from a line to another screen — the first detail
// that screen opens (a task, a ledger promise, a calendar day) shares the step's history entry, so one back returns here.
// Answers whether the step was taken (a screen not loaded yet is loaded by openFrom first, as go() did).
const goView = view => {
  const router = window.KPTURouter;
  if (!router?.openFrom) return !!router?.go?.(view, {source:'delegated'});
  const loaded = window.KPTUViewLoader?.isLoaded?.(view) !== false;
  void router.openFrom(view);
  return !loaded || router.current === view;
};
// The record on the opened screen: scrolled to the middle and lit for a moment — record-flash.js (shared with the 담당조직 table).
// Phone: the organization/project/meeting opens as a window over this screen; when back (or its ×) closes it, the focus returns to
// the pressed line.
function refocusAfter(modalSelector, trigger, onClosed = null) {
  const modal = document.querySelector(modalSelector);
  if (!modal || !trigger) return;
  const watch = new MutationObserver(() => {
    if (!modal.classList.contains('hidden')) return;
    watch.disconnect();
    onClosed?.();
    requestAnimationFrame(() => {
      if (window.KPTURouter?.current !== viewOfMode()) return;
      // The project window writes ?project= into this screen's entry while it is open; once it is closed the journal's entry
      // must not keep it, or a later back to this entry would open the project again over the journal.
      const url = new URL(location.href);
      if (url.searchParams.has('project')) {
        url.searchParams.delete('project');
        const state = {...(history.state || {})}; delete state.project; delete state.kptuOverlay;
        history.replaceState(state, '', url.pathname + url.search + url.hash);
      }
      if (trigger.isConnected) trigger.focus({preventScroll:true});
    });
  });
  watch.observe(modal, {attributes:true, attributeFilter:['class']});
  window.addEventListener('kptu:view-changed', () => watch.disconnect(), {once:true});
}
const RECORD = {
  org:orgRecordSelector,
  // MTG-프로젝트합치기 결정 ⑥: 사업영역 화면은 옛 진행 기록 줄을 그리지 않는다 → 그 기록은 사업영역 화면만 열고 강조할 줄은 없다.
  project:record => { const [kind, id] = String(record || '').split(/:(.*)/s); return !id || kind === 'progress' ? '' : `#ps3Body [data-basket-link="${CSS.escape(id)}"]`; },
};
async function openOriginal(target, trigger) {
  const wide = !!WIDE?.matches, loader = window.KPTUViewLoader;
  status.textContent = '';
  try {
    // An update or a note opens in the basket as "opened from 업무일지" (basket-note-tasks.js): no history entry of its own, a
    // "← 업무일지로 돌아가기" line, and one back returns here.
    const from = mode === 'week' ? {view:'weekly', id:selected, name:word('주간 보고', 'tab')} : {view:'home', id:selected, name:'홈'};
    if (target.type === 'note') { rememberReturn(trigger); requestBasketNoteFrom(target.note, from, rt); goView('basket'); return; }
    if (target.type === 'notedoc') { rememberReturn(trigger); requestNoteDocFrom(target.note, from, rt); goView('basket'); return; }
    if (target.type === 'task') { rememberReturn(trigger); requestTaskOpen(target.id, rt); goView('tasks'); return; }
    if (['calendar', 'library', 'pages'].includes(target.type)) { rememberReturn(trigger); goView(target.type); return; }
    // JOURNAL-하루일정다시: a 그날 일정 line opens the calendar's own edit window over this screen (the same window as a click on it in the
    // calendar, KPTUCalendarEvents.open); when it closes the day's events are read again (it may have been changed or deleted).
    if (target.type === 'event') {
      await loader.load('calendar');
      for (let i = 0; i < 300 && !window.__KPTU_CALENDAR_PERSISTENCE_READY__; i++) await new Promise(resolve => requestAnimationFrame(resolve));
      await window.__KPTU_CALENDAR_PERSISTENCE_READY__;
      if (!window.KPTUCalendarEvents?.open) throw new Error('calendar');
      window.KPTUCalendarEvents.open(target.id, target.calendarId, {history: true}); // 넓은 화면에서도 뒤로가기 한 번 = 이 창 닫기(event-open.js와 같은 규칙)
      refocusAfter('#ciGoogleModal', trigger, () => { if (materials.events?.status === 'ok') void loadGroup('events'); if (materials.upcoming?.status === 'ok') void loadGroup('upcoming'); });
      return;
    }
    // [달력 ›]: that day in the calendar (the calendar view shows the week/month/list that holds it).
    if (target.type === 'calendar-day') {
      await loader.load('calendar'); rememberReturn(trigger);
      if (!goView('calendar')) { pendingReturn = null; return; }
      window.KPTUCalendarView?.showDay?.(target.day);
      return;
    }
    if (target.type === 'meeting') {
      if (wide) {
        await loader.load('meetings'); rememberReturn(trigger);
        if (!goView('meetings')) { pendingReturn = null; return; }
        // The meeting screen reads its list after it shows; choose the round once its row is drawn (the screen's own select).
        for (let i = 0; i < 300 && window.KPTURouter?.current === 'meetings'; i++) {
          if (document.querySelector(`#meetingList [data-meeting-round="${CSS.escape(String(target.id))}"], #meetingList [data-meeting-kind="${CSS.escape(target.kind || '')}"]`)) {
            window.KPTUMeetingColumns?.select?.({id:String(target.id), kind:target.kind});
            await flashRecord('#meetingList #mcolResult');
            break;
          }
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
        return;
      }
      await loader?.prepare?.('meetings'); await import('./meeting-round-detail.js');
      if (!(await window.__KPTU_MEETING_ROUND_DETAIL_READY__)) throw new Error('meeting');
      await window.KPTUMeetingRoundDetail.open(target.id);
      refocusAfter('#meetingRoundDetailModal', trigger);
      return;
    }
    if (target.type === 'org' || target.type === 'project') {
      const org = target.type === 'org';
      await loader.load(org ? 'team' : 'projects');
      // MTG-프로젝트합치기 ①: 사업영역은 화면이 아니라 창(area-window.js)이라 업무일지 위에 연다(닫으면 이 날 그대로).
      if (org && wide) { rememberReturn(trigger); if (!goView('team')) { pendingReturn = null; return; } }
      await (org ? window.KPTUWorkplace.open(target.org) : window.KPTUAreaWindow.open({ id: target.project, trigger }));
      if (!wide) refocusAfter(org ? '#wdModal' : '#ps3DetailModal', trigger);
      const selector = RECORD[target.type](target.record);
      if (selector) await flashRecord(selector);
    }
  } catch {
    status.textContent = '원본을 열지 못했어요. 다시 시도해 주세요.';
  }
}
// ── JOURNAL-할일바로처리: change one task from its line (task-inline.js does the change; this screen draws it) ──
const shownTasks = () => shownItems(materials, 'tasks');
// 보이는 할 일 값을 바꾼다. 다시 읽기에 실패해 앞서 본 값(saved)을 보이는 중이면 그 값을(실패 줄은 그대로) — 요청 4823.
const putTasks = items => { const read = materials.tasks; materials.tasks = read?.status !== 'ok' && read?.saved ? {...read, saved:{...read.saved, items}} : {status:'ok', items, at:read?.at || Date.now()}; };
// 방금 넣은 할 일은 저장되면 번호가 바뀐다 — 줄이 들고 있던 번호는 늘 지금 번호로 찾는다(currentTaskId).
const taskById = raw => { const id = currentTaskId(raw); return shownTasks()?.find(t => t.id === id) || null; };
const patchTask = (raw, patch) => { const id = currentTaskId(raw), items = shownTasks(); if (items) putTasks(items.map(t => t.id === id ? (typeof patch === 'function' ? patch(t) : {...t, ...patch}) : t)); };
const redraw = () => { renderDay(); renderWeekly_(); };
const groupOf = id => taskById(id)?.status === 'completed' ? 'done' : 'todo';
// After a line was changed or removed the focus would be lost with the redrawn row: it goes to the row's new place, else the heading.
function focusAfter(raw, group) {
  const id = currentTaskId(raw);
  // 할 일 줄은 '오늘 할 일' 칸 또는 '오늘 한 장'의 '못 한 것'(data-journal-group="missed")에 있다.
  const groups = group === 'todo' ? '[data-journal-group="todo"], [data-journal-group="missed"]' : `[data-journal-group="${group}"]`;
  const target = root.querySelector(`:is(${groups}) [data-journal-task="${CSS.escape(id)}"] .journal-item-open`) || root.querySelector(`[data-journal-group="${group}"] > h4`);
  if (!target) return;
  if (target.tagName === 'H4') target.tabIndex = -1;
  target.focus({preventScroll:true});
}
const focusLost = () => !document.activeElement || document.activeElement === document.body;
const taskLine = createTaskInline({menuId:'journalTaskMenu', historyKey:'kptuJournalTaskMenu', menuAttr:'journalTaskMenu', find:id => taskById(id),
  begin:() => { selfBusy++; redraw(); },
  end:id => { selfBusy--; if (!current(epoch, owner)) return; redraw(); if (focusLost()) focusAfter(id, groupOf(id)); },
  // The circle: the line moves to 한 일 at once (and back when the save fails).
  apply:(id, done, original) => {
    patchTask(id, done === null ? t => ({...t, status:original.status, completed:original.completed ?? null})
      : done ? {status:'completed', completed:new Date().toISOString()} : {status:'needsAction', completed:null});
    redraw(); if (done !== null) focusAfter(id, done ? 'done' : 'todo');
  },
  saved:(id, task) => { patchTask(id, {...task}); redraw(); focusAfter(id, 'todo'); },
  removed:(raw, task) => { const id = currentTaskId(raw); putTasks((shownTasks() || []).filter(t => t.id !== id)); redraw(); focusAfter('', task.status === 'completed' ? 'done' : 'todo'); },
  // 요청 3885: 기한 바꾸기·지우기는 줄이 먼저 바뀐다 — 서버가 거절하면 줄을 원래 모양으로 돌려놓는다.
  restored:(raw, was) => {
    const id = currentTaskId(raw), task = {...was, id}, items = shownTasks() || [];
    putTasks(items.some(t => t.id === id) ? items.map(t => t.id === id ? {...t, ...task} : t) : [...items, task]);
    redraw(); focusAfter(id, groupOf(id));
  },
  reopenedText:task => dueDay(task) ? '다시 할 일로 돌려놨어요.' : '다시 할 일로 돌려놨어요. 기한이 없어 이 화면에는 안 보여요.'});
// A task changed somewhere else while this screen is shown (the editor window opened by [고치기]): read the tasks again, quietly.
// A task just added anywhere is put in at once (home-tasks-live.js).
const live = liveTasks({rt, value:shownTasks, ready:() => materials.tasks?.status === 'ok', put:putTasks, redraw, read:opt => readers.tasks(opt),
  shown:() => window.KPTURouter?.current === 'home', busy:() => selfBusy > 0, mark:() => `${epoch}:${owner}`});
// NAV-잊지말기홈맨아래: 홈 내용 맨 아래 늘 있는 입구 '잊지 말기 n ›'(0이면 '잊지 말기 ›'). 자리(칸 높이)는 처음부터 잡혀 있고(journal.css),
// 숫자를 받은 뒤 한 번에 채운다. 숫자가 바뀌면 같은 부품으로 바꾼다. 그리는 곳은 여기 하나, 숫자 주인은 home-asks.js 하나.
function paintForgetEnd() {
  const slot = forgetSlot; // HOME-오늘한장: '오늘 한 장' 칸 맨 끝(칸이 붙인다)
  // DAY-열고닫기 E: 하루를 닫은 동안에는 숫자 없이 '잊지 말기 ›'.
  const line = homeAsksKnown() && !dayPlan.pending() ? forgetLine(dayPlan.quiet() ? 0 : homeAsks()) : null, old = slot.firstElementChild;
  if (old && line && old.dataset.homeForgetEnd === line.dataset.homeForgetEnd) return;
  slot.replaceChildren(...(line ? [line] : []));
}
paintForgetEnd();
window.addEventListener(HOME_ASKS_EVENT, paintForgetEnd);
// HOME-오늘한장 TODAY-2(요청 4215, 설계 today-sheet.md 8절 '2단계'): 어제 열린 사업 보고 가운데 결과를 안 쓴 것을 '못 한 것'에 더한다.
// - 운영자 작업공간 전용(이슈 5071번): 서버 기능 답(app_my_features)에 'full_app'이 있을 때만 읽는다. 없으면 읽기도 줄도 없다(홈은 지금 그대로).
//   읽는 표는 주인 RLS 그대로(새 서버 길 없음) — 화면이 그릴지만 정한다.
// - 홈에 들어올 때 한 번(기억할 것과 같은 때), 사업 보고가 바뀌면(kptu:meetings-changed) 조용히 다시. 못 읽으면 줄을 더하지 않는다(할 일은 그대로).
// - '못 한 것' 줄을 끈 사람은 읽지 않는다. 기기 저장 없음. AI 없음.
// 다시 그리는 때: 이 읽기를 기다리느라 칸이 기다림 모양이거나, 보이는 줄이 실제로 바뀌었을 때만(값이 그대로면 일정 줄을 다시 만들지 않는다).
const unwrittenIds = () => (unwritten?.status === 'ok' ? unwritten.items.map(item => item.id).join(',') : '');
const paintUnwritten = before => {
  if (mode === 'week') return;
  if ($('[data-journal-schedule] [data-journal-sheet-wait]') || ($('[data-journal-schedule] .journal-schedule-head') && before !== unwrittenIds())) renderSchedule(currentCard());
};
function refreshUnwritten() {
  const run = ++unwrittenRun, scope = ownerScope(rt), day = dayBefore(todayKey());
  const had = unwritten, known = featuresNow(rt), before = unwrittenIds();
  if (homeCardOff('today_missed') || (Array.isArray(known) && !known.includes('full_app'))) { unwritten = null; if (had) paintUnwritten(before); return; }
  // 같은 사람·같은 날을 다시 읽는 동안은 보던 줄을 그대로 둔다(줄이 사라졌다 돌아오지 않게) — 다른 화면에 갔다 홈에 다시 들어올 때도 같다(연 화면 유지).
  if (!(had?.status === 'ok' && had.scope === scope && had.day === day)) unwritten = {status:'loading', scope, day, items:[]};
  void (async () => {
    const features = await myFeaturesOrNull(rt);
    let items = null;
    if (Array.isArray(features) && features.includes('full_app')) { try { items = await readUnwrittenReports(day, rt); } catch { items = null; } }
    if (run !== unwrittenRun || scope !== ownerScope(rt)) return;
    unwritten = items ? {status:'ok', scope, day, items} : null;
    paintUnwritten(before);
  })();
}
window.addEventListener('kptu:meetings-changed', () => { if (unwritten && window.KPTURouter?.current === 'home') refreshUnwritten(); });
// HOME-오늘한장 TODAY-1: 칸을 끄거나 켜면(이 줄 끄기·내 프로필 '홈 칸') 일정 칸을 다시 그린다. 기억할 것을 다시 켰으면 서버에서 다시 읽는다.
// 화면 기억이 처음 준비될 때도 이 알림이 오므로, 오늘 한 장 줄의 켜고 끔이 실제로 바뀐 때만 다시 그린다(그대로면 일정 줄을 다시 만들지 않음).
let sheetOffKey = '';
const sheetOff = () => ['today_remind', 'today_missed'].filter(id => homeCardOff(id)).join(',');
window.addEventListener(HOME_OFF_EVENT, () => {
  const now = sheetOff(), changed = now !== sheetOffKey; sheetOffKey = now;
  if (!changed || mode === 'week' || !$('[data-journal-schedule] .journal-schedule-head')) return;
  sheet.refreshRemind(); refreshUnwritten(); renderSchedule(currentCard());
});

// MTG-기록겹침거르기 4단계: [주간 정리]를 열 때 이 주에 보이는 줄의 겹침 표를 읽고, 판정이 없고 이어질 만한 짝만 서버 AI(overlap_check)에 물은 뒤
// (이번 주 포함 최근 WEEK_BACK_WEEKS주만, 한도·실패면 조용히 건너뜀) 표를 다시 읽어 모델에 넘긴다. 확인이 끝나기 전에는 아무것도 빼지 않는다(깜박임 방지).
// 표를 못 읽으면 빼는 것 없이 그대로 둔다.
async function checkOverlaps() {
  if (mode !== 'week' || !W || overlapFor === epoch) return;
  if (refreshing.has('lines') || ['basket', 'projectUpdates', 'orgUpdates', 'meetings'].some(waiting) || kinds?.status === 'loading' || refreshing.has('kinds')) return;
  const run = epoch, scope = owner;
  overlapFor = run;
  const source = W.weeklySummary({start, ...reportLines(), materials: {...materials, overlaps: undefined}, doneDays, kinds, memory}).overlapSource;
  // 연 화면 유지: 이미 그린 겹침 결과는 다시 확인하는 동안 그대로 둔다.
  if (materials.overlaps?.status !== 'ok') { materials.overlaps = {status:'loading'}; queueWeekly(); }
  try {
    let read = await W.readOverlapRows(source.refs, rt);
    if (!current(run, scope)) return;
    if (!read.missing && start >= shiftWeek(weekStart(todayKey()), 1 - W.WEEK_BACK_WEEKS)) {
      const pairs = W.weekCandidates(source.records, source.meetings, read.rows);
      if (pairs.length && await W.askPairs(pairs, {rt}).catch(() => 0) > 0 && current(run, scope)) read = await W.readOverlapRows(source.refs, rt).catch(() => read);
    }
    if (!current(run, scope)) return;
    materials.overlaps = {status:'ok', items:read};
  } catch {
    if (!current(run, scope)) return;
    materials.overlaps = {status:'failed'};
  }
  queueWeekly();
}

// 주간보고에 올림 표시 바꾸기: only my profile's list column is written (journal-meeting-kinds.js); the screen follows the saved list.
async function toggleKind(key, hide, name) {
  if (kindsBusy || kinds.status !== 'ok') return;
  const scope = ownerScope(rt); kindsBusy = true; status.textContent = '';
  try {
    const result = await changeKind(key, hide, rt);
    if (scope !== ownerScope(rt)) return;
    if (result.ok) { kinds = {status:'ok', list:result.list}; status.textContent = hide ? `'${name}' 종류는 앞으로 주간 보고에서 빼요.` : `'${name}' 종류를 주간 보고에 다시 올려요.`; }
    else status.textContent = '저장하지 못했어요. 다시 시도해 주세요.';
    renderDay(); renderWeekly_();
  } finally { kindsBusy = false; }
}
// 요청 4726: 2) 세부 내용의 '늘 빼기 목록'에서 낱말·이름 하나를 더하거나 지운다(같은 서버 칸). 반환 true = 저장됨.
async function setMeetingRule(entry, on, beforeDraw = () => {}) {
  if (kindsBusy || kinds.status !== 'ok') return false;
  const scope = ownerScope(rt); kindsBusy = true;
  try {
    const result = await changeRule(entry, on, rt);
    if (scope !== ownerScope(rt) || !result.ok) return false;
    kinds = {status:'ok', list:result.list}; beforeDraw(); renderDay(); renderWeekly_();
    return true;
  } finally { kindsBusy = false; }
}
// ---- S46-22 제안 [×]·학습: 이번 주 picks 는 그 주 행(materials.weekDraft), 지난 주들은 weekly-picks.js 가 읽어 둔다. ----
function weekPicks() {
  const w = materials.weekDraft;
  return w?.status === 'ok' && !w.items?.missing ? w.items?.row?.draft?.picks ?? null : null;
}
function picksModel(week) {
  const w = materials.weekDraft, ready = w?.status === 'ok' && !w.items?.missing, p = weekPicks();
  return {ready, dropped:W.droppedOf(p), kept:W.keptOf(p), learn:W.learnFor(week, p, {rt, redraw:() => { if (week === start) renderWeekly_({refreshBox:false}); }}).learn, ...pickUi, undo:pickUi.undo?.week === week ? pickUi.undo : null};
}
async function changePick(write, after) {
  if (pickUi.busy || materials.weekDraft?.status !== 'ok' || materials.weekDraft.items?.missing) return;
  const run = epoch, scope = owner, week = start;
  pickUi = {...pickUi, busy:true, status:'', error:false}; renderWeekly_({refreshBox:false});
  try {
    const r = await write(week, materials.weekDraft.items.row);
    if (!current(run, scope)) return;
    if (r.missing) { materials.weekDraft = {status:'ok', items:{missing:true, row:null}}; pickUi.status = '제안 빼기는 아직 준비 중이에요.'; return; }
    materials.weekDraft = {status:'ok', items:{missing:false, row:r.row}};
    after?.();
  } catch {
    if (!current(run, scope)) return;
    pickUi.status = '저장하지 못했어요. 다시 해 주세요.'; pickUi.error = true;
  } finally { if (current(run, scope)) { pickUi.busy = false; renderWeekly_({refreshBox:false}); hwpx?.sync(week); } }
}
const pickRelease = sig => changePick((week, known) => W.releaseSig({start:week, known, sig}, rt), () => { pickUi.undo = null; pickUi.status = '풀었어요. 다음 제안부터 다시 나와요.'; });

// WEEKLY-자료요약 화면 ②: 자료 줄 고침 하나 → 그 주 임시저장 docs(다시 읽고 docs만 바꿔 조건부 쓰기). 그 주 보고 글만 바뀌고 자료 요약은 그대로.
async function changeFileEdit(id, patch, message) {
  if (fileUi.saving || materials.weekDraft?.status !== 'ok' || materials.weekDraft.items?.missing) return false;
  const run = epoch, scope = owner, week = start;
  fileUi.saving = true; fileUi.status = '저장하는 중…'; fileUi.error = false; renderWeekly_();
  try {
    const r = await W.changeWeekDocs({start:week, known:materials.weekDraft.items.row, change:draft => W.withDocEdit(draft, id, patch)}, rt);
    if (!current(run, scope)) return false;
    if (r.missing) { materials.weekDraft = {status:'ok', items:{missing:true, row:null}}; fileUi.status = '자료 줄 수정은 아직 준비 중이에요.'; return false; }
    materials.weekDraft = {status:'ok', items:{missing:false, row:r.row}};
    fileUi.status = message; return true;
  } catch {
    if (!current(run, scope)) return false;
    fileUi.status = '저장하지 못했어요. 다시 시도해 주세요.'; fileUi.error = true; return false;
  } finally { if (current(run, scope)) { fileUi.saving = false; renderWeekly_(); hwpx?.refresh(); } }
}
const fileItemText = id => root.querySelector(`[data-journal-weekly-file="${CSS.escape(id)}"] [data-journal-weekly-file-open]`)?.textContent ?? '';
function openFileEdit(id) { fileUi.editing = id; fileUi.value = fileItemText(id); fileUi.status = ''; fileUi.error = false; fileUi.focus = true; renderWeekly_(); }
function closeFileEdit() { const id = fileUi.editing; fileUi.editing = null; fileUi.value = ''; renderWeekly_(); if (id) root.querySelector(`[data-journal-weekly-file="${CSS.escape(id)}"] [data-journal-weekly-file-open]`)?.focus(); }
async function saveFileEdit(reset = false) {
  const id = fileUi.editing; if (!id) return;
  const input = root.querySelector('[data-journal-file-edit-input]'), value = String(input?.value ?? fileUi.value).replace(/\s+/g, ' ').trim();
  if (!reset && !value) { fileUi.status = '빈 줄은 저장하지 않아요. 빼려면 [빼기]를 써 주세요.'; fileUi.error = true; renderWeekly_(); return; }
  if (await changeFileEdit(id, {text:reset ? null : value}, reset ? '원래 줄로 되돌렸어요.' : '이번 주 보고 글만 수정했어요(자료 요약은 그대로).')) closeFileEdit();
}
// WEEKLY-환류: '주간보고 기억'에서 [지우기] — 다시 읽고 그 항목만 빼서 내 프로필 칸에 쓴다. 바로 뒤 [되돌리기](몇 초)는 같은 항목을 다시 쓴다.
let undoTimer = 0;
async function changeMemoryFromList(change, done) {
  if (memoryUi.busy || memory.status !== 'ok') return;
  const scope = ownerScope(rt); memoryUi.busy = true; memoryUi.status = ''; memoryUi.error = false; renderWeekly_();
  try {
    const result = await W.changeMemory(change, rt);
    if (scope !== ownerScope(rt)) return;
    if (result.ok) { memory = {status:'ok', list:result.list}; done(); }
    else { memoryUi.status = '저장하지 못했어요. 다시 시도해 주세요.'; memoryUi.error = true; memoryUi.undo = null; }
  } finally { memoryUi.busy = false; renderWeekly_(); hwpx?.refresh(); }
}
function deleteMemory(key) {
  const entry = memory.status === 'ok' ? memory.list.find(e => e.key === key) : null;
  if (!entry) return;
  return changeMemoryFromList(list => W.withoutKey(list, key), () => {
    memoryUi.status = `‘${entry.origin}’ 기억을 삭제했어요.`; memoryUi.undo = {entry};
    clearTimeout(undoTimer); undoTimer = setTimeout(() => { if (memoryUi.undo?.entry === entry) { memoryUi.undo = null; memoryUi.status = ''; renderWeekly_(); } }, 8000);
  });
}
function undoMemory() {
  const entry = memoryUi.undo?.entry;
  if (!entry) return;
  clearTimeout(undoTimer);
  return changeMemoryFromList(list => W.withRestored(list, entry), () => { memoryUi.status = `‘${entry.origin}’ 기억을 되돌렸어요.`; memoryUi.undo = null; });
}
root.addEventListener('input', event => { dayPlan.onInput(event.target); });
root.addEventListener('keydown', event => {
  // DAY-열고닫기: Esc = 펼친 한 장 접기(입력 중인 칸·열린 메뉴의 Esc는 먼저 그쪽이 쓴다).
  if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && event.target.closest?.('[data-journal-urgent]') && dayPlan.onEscape()) { event.preventDefault(); return; }
  if (event.target.matches?.('[data-journal-file-edit-input]') && !event.isComposing && event.keyCode !== 229) {
    if (event.key === 'Escape') { event.preventDefault(); closeFileEdit(); }
    else if (event.key === 'Enter') { event.preventDefault(); void saveFileEdit(); }
  }
});
// WEEKLY-표칸직접고치기: 1) 임원 배정 요청 표 칸(날짜·시간/내용/장소·참석 요청)이 바뀌면(칸을 떠남·Enter) 그 칸만 저장한다. Enter·Esc 는 공용 칸 부품(weekly-cell-edit.js).
// 글 칸은 칸을 떠나는 순간(focusout) 공용 칸 부품이 'wce-commit' 으로 알린다(어느 칸으로 가는지 알고 다시 그리려고). 날짜 칸은 바뀌면(change) 바로.
root.addEventListener('change', event => {
  const t = event.target;
  if (!t.matches?.('[data-journal-exec-field]') || t.dataset.wceCell !== undefined) return;
  void commitExecCell(t.dataset.journalExecId, t.dataset.journalExecField, t.value, execWhere(t));
});
root.addEventListener('wce-commit', event => {
  const t = event.target;
  if (!t.matches?.('[data-journal-exec-field]')) return;
  void commitExecCell(t.dataset.journalExecId, t.dataset.journalExecField, event.detail.value, execWhere(t));
});

// WEEKLY-임원요청정리 ---- 1. 요청사항 › 1) 임원 배정 요청: rows saved with the week (weekly-exec-requests.js).
// S46-27: the same table also sits in the .hwpx box (where 'box'); a place's container finds its own buttons and fields.
const execPlace = (where = execUi.where) => (where === 'box' ? $('[data-journal-hwpx] [data-hwpx-requests-slot]') : null) || $('[data-journal-weekly]');
const execWhere = button => (button?.closest?.('[data-hwpx-requests-slot]') ? 'box' : 'weekly');
const execRead = () => (materials.execRequests?.status === 'ok' && !materials.execRequests.items?.missing ? materials.execRequests.items : null);
const execRows = () => execRead()?.row?.items ?? [];
// 1) 요청 줄 고치기 칸 열기·닫기·저장 중 안내는 그 칸만 다시 그린다(S67-31). 저장이 끝나 줄이 바뀐 때는 한글 파일 상자 재료도 맞춘다(refreshBox).
const EXEC_ONLY = {refreshBox:false, only:'ask'};
// [+ 추가]: 빈 새 줄을 표 끝에 그린다(날짜와 내용을 쓰면 저장). 고치기 창은 없다 — 칸을 눌러서 고친다.
function openExecEdit(id, where = 'weekly') {
  if (execUi.saving || !execRead() || id !== 'new') return;
  execUi = {...freshExec(), editing:'new', draft:{day:'', until:'', time:'', what:'', place:'', who:''}, where};
  renderWeekly_(EXEC_ONLY);
  execPlace().querySelector('[data-journal-exec-id="new"][data-journal-exec-field="what"]')?.focus();
}
// changed = 줄이 저장·삭제되어 바뀜(한글 파일 상자 재료도 맞춘다). focusMore = 지운 줄 자리의 ⋯ 로 초점을 옮김(없으면 [+ 추가]).
function closeExecEdit(message = '', changed = false) {
  const where = execUi.where; execUi = {...freshExec(), status:message, where};
  renderWeekly_(changed ? {only:'ask'} : EXEC_ONLY);
}
const execError = error => error?.status === 401 ? '로그인이 필요해요. 다시 로그인한 뒤 저장해 주세요.' : error?.code === 'changed' || error?.code === 'missing' || error?.code === 'too_many' ? error.message : '저장하지 못했어요. 다시 시도해 주세요.';
// One change of the week's rows; the screen then shows the saved row the server sent back.
async function writeExec(change, {carry = false} = {}) {
  const run = epoch, scope = owner, week = start, read = execRead();
  const result = await W.changeExecRequests({start:week, row:read?.row ?? null, change, carry}, rt);
  if (!current(run, scope)) return {stale:true};
  materials.execRequests = {status:'ok', items:{missing:false, row:result.row}};
  return result;
}
// 칸 저장은 한 번에 하나씩 차례로(앞 저장이 도는 동안 떠난 칸의 글도 버리지 않음).
let execRunner = null;
const execRun = fn => (execRunner ??= W.serial())(fn); // 키트(W)는 [주간 정리]를 열 때 불러오므로 처음 쓸 때 만든다
const EXEC_FIELD_NAMES = {day:'날짜', what:'내용', who:'참석 요청'};
// 칸 하나가 바뀜: 줄(없으면 새 줄 초안)에 그 칸의 값을 얹어 저장한다. 새 줄은 날짜와 내용이 갖춰지면 저장, 그 전에는 초안에만 둔다.
function commitExecCell(id, field, value, where) {
  return execRun(async () => {
    if (!execRead()) return;
    const isNew = id === 'new', before = isNew ? null : execRows().find(row => row.id === id) ?? null;
    if (!isNew && !before) return;
    const base = isNew ? {...execUi.draft} : {day:before.day, until:before.until || '', time:before.time, what:before.what, place:before.place, who:before.who};
    const draft = {...base};
    if (field === 'day') { draft.day = value; if (draft.until && draft.until <= draft.day) draft.until = ''; }
    else if (field === 'until') draft.until = value;
    else if (field === 'who') draft.who = value;
    else if (field === 'what') { const f = W.splitWhat(value); draft.time = f.time; draft.what = f.what; draft.place = f.place; }
    let item;
    try {
      // FORM-시간숫자: 시간 칸은 '' | HH:MM | 종일. 고치지 않은 옛 글(지난주에서 가져온 '10:00~12:00' 등)은 그대로 둔다.
      const raw = String(draft.time ?? '').trim(), time = W.cellTime(raw, {allDay:true});
      if (time === null && raw !== (before?.time ?? '')) throw Object.assign(new Error(W.TIME_HINT), {code:'invalid', field:'time'});
      if (isNew && (!draft.day || !String(draft.what ?? '').trim())) { execUi.draft = draft; execUi.status = field === 'day' || field === 'what' ? '날짜와 내용을 쓰면 저장돼요.' : ''; execUi.error = false; renderWeekly_(EXEC_ONLY); return; }
      item = W.cleanItem({...draft, time:time ?? raw}, {id:isNew ? undefined : id});
    } catch (error) { execUi.status = error.message; execUi.error = true; execUi.invalid = error.field || ''; if (isNew) execUi.draft = draft; renderWeekly_(EXEC_ONLY); return; }
    execUi.where = where || execUi.where; execUi.saving = true; execUi.status = '저장하는 중…'; execUi.error = false; renderWeekly_(EXEC_ONLY);
    try {
      // An edited row is the owner's own now: the '지난주에서' mark goes.
      const result = await writeExec(list => (isNew ? [...list, item] : list.some(row => row.id === id) ? list.map(row => (row.id === id ? item : row)) : [...list, item]));
      if (result.stale) return;
      const wasNew = isNew; execUi = {...freshExec(), status:wasNew ? '요청 줄을 더했어요.' : '', where:execUi.where}; renderWeekly_({only:'ask'});
      // 지난주에서 가져온 줄을 고치면 그 제안을 '고쳐서 넣음'(kind carried edit), 내 줄이면 줄 고침(fix), 새 줄은 손으로 더함(add).
      void recordExecPick(before?.carried ? {kind:'carried', act:'edit', text:execLine(item), before:execLine(before)} : before ? {act:'fix', text:execLine(item), before:execLine(before)} : {act:'add', text:execLine(item)});
      if (before) W.offerCellUndo('요청 줄 수정', async () => {
        const back = await writeExec(list => list.map(row => (row.id === id ? before : row)));
        if (!back.stale) renderWeekly_({only:'ask'});
      });
    } catch (error) {
      execUi.saving = false; execUi.status = execError(error); execUi.error = true; renderWeekly_(EXEC_ONLY);
    }
  });
}
// WEEKLY-한흐름확정 ⑤ 남은 부분: 1) 요청 줄 동작도 그 주 동작 기록(draft.picks, 칸 'requests:ask')에 남긴다 — 요청 줄은 따로 칸(items)이라
// 줄 저장이 끝난 뒤 같은 행의 임시저장에 한 번 더 쓴다(덤: 실패해도 요청 줄 저장은 그대로, 화면에 아무것도 띄우지 않음). 글은 로그에 쓰지 않는다.
const execLine = item => W.requestLine(item).replace(/^-\s*/, '');
async function recordExecPick(pick) {
  const run = epoch, scope = owner, week = start;
  try {
    // 요청 줄을 막 쓴 행이라 다시 읽고 쓴다(그 주 행이 방금 생겼을 수 있음 — 옛 '행 없음' 판으로 새로 만들지 않게).
    const r = await W.changeWeekDocs({start:week, known:null, change:draft => W.withLinePick(draft, {cell:'requests:ask', ...pick})}, rt);
    // 화면에 보이는 것은 바뀌지 않으므로 다시 그리지 않는다(방금 그린 표를 한 번 더 갈아 끼우지 않게) — 서버 판만 맞추고 열린 한글 파일 상자에 알린다.
    if (r.ok && current(run, scope) && week === start) { materials.weekDraft = {status:'ok', items:{missing:false, row:r.row}}; hwpx?.sync(week); }
  } catch { /* 동작 기록만 못 남김 */ }
}
// Removes the row right away and offers [되돌리기] for 5 seconds (the app's undo notice), like the journal lines.
async function deleteExecRow(id) {
  if (execUi.saving) return;
  const removed = execRows().find(row => row.id === id);
  if (!removed) return;
  execUi.saving = true; execUi.status = '삭제하는 중…'; renderWeekly_(EXEC_ONLY);
  try {
    const result = await writeExec(list => list.filter(row => row.id !== id));
    if (result.stale) return;
  } catch (error) { execUi.saving = false; execUi.status = execError(error); execUi.error = true; renderWeekly_(EXEC_ONLY); return; }
  closeExecEdit('', true);
  void recordExecPick(removed.carried ? {kind:'carried', act:'drop', text:execLine(removed)} : {act:'cut', text:execLine(removed)});
  const scope = owner, week = start;
  offerUndoNotice({deleted:true, text:'요청 줄을 삭제했어요.', onUndo:async () => {
    if (scope !== ownerScope(rt) || week !== start) return {status:'stale'};
    try {
      const back = await writeExec(list => (list.some(row => row.id === removed.id) ? null : [...list, removed]));
      if (back.stale) return {status:'stale'};
      void recordExecPick({kind:removed.carried ? 'carried' : 'line', act:'none', text:execLine(removed)});
      renderWeekly_({only:'ask'});
      return {status:'restored', message:'삭제한 요청 줄을 되돌렸어요.'};
    } catch (error) { return {status:'failed', message:execError(error)}; }
  }});
}
// From the .hwpx box: last week's request rows that are still to come and relate to my workplaces/projects, once a week.
// Returns {status:'saved'|'before'|'unsaved'|'failed'|'stale', added}.
async function carryRequests(week, items) {
  if (week !== start) return {status:'stale', added:0};
  // Not read yet (or the read failed): read the week's rows once more first, so a saved week is not carried twice.
  if (materials.execRequests?.status !== 'ok') { await loadGroup('execRequests', epoch, owner); if (week !== start) return {status:'stale', added:0}; }
  const read = materials.execRequests;
  if (read?.status !== 'ok' || read.items?.missing) return {status:'unsaved', added:0};
  if (read.items.row?.carried_at) return {status:'before', added:0};
  if (!items.length) return {status:'saved', added:0};
  try {
    let added = 0;
    const result = await writeExec((list, row) => { if (row?.carried_at) return null; const next = W.mergeCarried(list, items); added = next.length - list.length; return next; }, {carry:true});
    if (result.stale) return {status:'stale', added:0};
    renderWeekly_();
    return {status:result.skipped ? 'before' : 'saved', added:result.skipped ? 0 : added};
  } catch { return {status:'failed', added:0}; }
}
// S71-41: 머리줄 돋보기 = 전체 검색(global-search.js가 칸·결과의 주인). 검색 모듈을 아직 받지 않았으면 받은 뒤 연다.
function openFind() {
  const open = () => window.KPTUGlobalSearch?.openHere?.();
  if (window.KPTUGlobalSearch?.openHere) return open();
  void Promise.resolve(window.KPTUViewLoader?.load?.('search')).then(open).catch(() => {});
}
root.addEventListener('click', event => {
  // WEEKLY-줄눌러고치기(이슈 3818): 5. 주요 일정 줄의 빈 곳(시간·장소·여백)을 눌러도 그 줄을 그 자리에서 고친다 — 줄의 [수정]과 같은 단추를 누른 것으로 본다.
  // 단추·링크·입력 칸·글을 끌어 고른 때는 건드리지 않는다. 다른 줄을 고치는 중이면 그 줄 ⋯가 없어 아무 일 없다.
  {
    const what = event.target.closest?.('tr[data-journal-schedule-day] .journal-weekly-what');
    if (what && root.contains(what) && !event.target.closest('button, a, input, textarea, select, summary, details, label') && !String(root.ownerDocument.getSelection?.() ?? '')) {
      const fix = what.closest('tr').querySelector('button[data-journal-schedule-fix], button[data-journal-hand-fix]');
      if (fix && !fix.disabled) { event.preventDefault(); fix.click(); return; }
    }
  }
  const button = event.target.closest('button');
  if (!button || !root.contains(button) || button.disabled) return;
  if (button.matches('[data-day-plan-entry], [data-day-plan-pick], [data-day-plan-start], [data-day-plan-prep], [data-day-plan-move], [data-day-plan-first], [data-day-plan-shut]') && dayPlan.onClick(button)) return;
  if (button.matches('[data-journal-find]')) return openFind();
  if (button.matches('[data-journal-voice]')) return void import('./voice-write.js').then(m => m.startVoice({trigger:button})).catch(() => notify('말로 남기기 창을 열지 못했어요', {error:true}));
  if (button.matches('[data-journal-weekly-retry]')) {
    for (const key of button.dataset.journalWeeklyRetry.split(' ')) {
      if (key === 'lines') { if (linesState === 'failed') loadLines(epoch, owner); else if (lineScope.status === 'failed') { lineScope = {key:'', status:'idle', drop:null}; renderWeekly_(); } }
      else if (readers[key] && materials[key]?.status === 'failed') loadGroup(key);
    }
    return;
  }
  if (button.matches('[data-journal-pick-release]')) return pickRelease(button.dataset.journalPickRelease);
  if (button.matches('[data-journal-exec-add]')) return openExecEdit('new', execWhere(button));
  if (button.matches('[data-journal-exec-draft-cancel]')) return closeExecEdit();
  if (button.matches('[data-journal-exec-until]')) { execUi = {...freshExec(), untilFor:button.dataset.journalExecUntil, where:execWhere(button)}; renderWeekly_(EXEC_ONLY); execPlace(execUi.where).querySelector(`[data-journal-exec-id="${CSS.escape(execUi.untilFor)}"][data-journal-exec-field="until"]`)?.focus(); return; }
  if (button.matches('[data-journal-exec-delete]')) return void deleteExecRow(button.dataset.journalExecDelete);
  if (button.matches('[data-journal-file-edit]')) return openFileEdit(button.dataset.journalFileEdit);
  if (button.matches('[data-journal-file-edit-save]')) return void saveFileEdit();
  if (button.matches('[data-journal-file-edit-reset]')) return void saveFileEdit(true);
  if (button.matches('[data-journal-file-edit-cancel]')) return closeFileEdit();
  if (button.matches('[data-journal-file-drop]')) return void changeFileEdit(button.dataset.journalFileDrop, {drop:true}, '이번 주 보고에서 뺐어요.');
  if (button.matches('[data-journal-file-undrop]')) return void changeFileEdit(button.dataset.journalFileUndrop, {drop:null}, '다시 넣었어요.');
  if (button.matches('[data-journal-memory-delete]')) return void deleteMemory(button.dataset.journalMemoryDelete);
  if (button.matches('[data-journal-memory-undo]')) return void undoMemory();
  if (button.matches('[data-journal-kind-toggle]')) return toggleKind(button.dataset.journalKindToggle, button.dataset.journalKindHide === '1', button.dataset.journalKindName);
  if (button.matches('[data-journal-date]')) return selectDay(button.dataset.journalDate);
  if (button.matches('[data-journal-prev]')) return moveWeek(-1);
  if (button.matches('[data-journal-next]')) return moveWeek(1);
  // WEEKLY-머리한줄: 한 줄 머리에서는 이번 주로 오면 [이번 주]가 없어지므로 초점을 바로 옆 ‹로 옮긴다(초점이 사라지지 않게).
  if (button.matches('[data-journal-today]')) { goThisWeek(); if (button.hidden) $('[data-journal-prev]')?.focus({preventScroll:true}); return; }
  if (button.matches('[data-journal-connect]')) {
    button.disabled = true;
    void startGoogleLink(button.dataset.journalConnect, rt).catch(() => { button.disabled = false; button.textContent = '다시 눌러 주세요'; });
    return;
  }
  if (button.matches('[data-journal-retry]')) { for (const key of DAY_SOURCES[button.dataset.journalRetry] || []) if (materials[key]?.status === 'failed') loadGroup(key); return; }
  // WEEKLY-자료요약: [주간 정리]의 자료 줄 → 자료실에서 그 자료를 연다(바구니·검색과 같은 열기 요청, 돌아오기는 다른 원본 열기와 같음).
  if (button.matches('[data-journal-weekly-file-open]')) { const id = button.dataset.journalWeeklyFileOpen; rememberReturn(button); void import('./basket-library-send.js').then(m => { m.requestLibraryDocument(id, rt); goView('library'); }).catch(() => goView('library')); return; }
  if (button.matches('[data-journal-calendar]')) { void openOriginal({type:'calendar-day', day:selected}, button); return; }
  // HOME-업무일지홈: 할 일 칸 머리 [할 일 ›] → 할 일 화면. D-day 칩 → 이어진 일정 수정 창, 아니면 그 사업영역 창.
  if (button.matches('[data-journal-tasks-open]')) { rememberReturn(button); goView('tasks'); return; }
  if (button.matches('[data-journal-dday-project]')) {
    if (button.dataset.googleEvent) { void openGoogleEvent(button.dataset.googleEvent, button.dataset.googleCalendar).catch(() => { status.textContent = '원본을 열지 못했어요. 다시 시도해 주세요.'; }); return; }
    void openOriginal({type:'project', project:button.dataset.journalDdayProject}, button); return;
  }
  // HOME-줄누르기 ⑦: [주간 정리]의 5. 주요 일정 칸·끝낸 할 일·할 일 예정 줄 → 하루 화면의 일정·할 일 줄과 같은 열기.
  if (button.matches('[data-journal-weekly-event]')) { void openOriginal({type:'event', id:button.dataset.journalWeeklyEvent, calendarId:button.dataset.journalWeeklyCalendar || 'primary'}, button); return; }
  if (button.matches('[data-journal-weekly-task]')) { void openOriginal({type:'task', id:button.dataset.journalWeeklyTask}, button); return; }
  // WEEKLY-환류전칸 ⑤: 5. 주요 일정 줄 ⋯ [고치기]·[빼기]·[다시 넣기] — 값은 한글 파일 칸 고치기와 같은 임시저장(journal-hwpx.js 가 씀).
  if (button.matches('[data-journal-schedule-fix]')) { hwpx?.schedule(button.dataset.journalScheduleFix, 'fix'); return; }
  if (button.matches('[data-journal-schedule-drop]')) { hwpx?.schedule(button.dataset.journalScheduleDrop, 'drop'); return; }
  if (button.matches('[data-journal-schedule-put]')) { hwpx?.schedule(button.dataset.journalSchedulePut, 'put'); return; }
  // S52-31 WEEKLY-주요일정제자리고치기: 줄 ⋯ [이번 주만 원래대로]·열린 줄 [저장]·[취소]·제목 줄 [AI로 다듬기].
  // S53-1 WEEKLY-고침표시빼기: 고친 줄 ⋯ [원래 값 보기] → 표 아래 한 줄에 '원래: …'.
  if (button.matches('[data-journal-schedule-peek]')) { hwpx?.schedule(button.dataset.journalSchedulePeek, 'peek'); return; }
  if (button.matches('[data-journal-schedule-origin]')) { hwpx?.schedule(button.dataset.journalScheduleOrigin, 'origin'); return; }
  if (button.matches('[data-journal-sched-save]')) { hwpx?.schedule(button.dataset.journalSchedSave, 'save'); return; }
  if (button.matches('[data-journal-sched-cancel]')) { hwpx?.schedule(button.dataset.journalSchedCancel, 'cancel'); return; }
  if (button.matches('[data-journal-schedule-ai]')) { hwpx?.schedule('', 'ai'); return; }
  // 브라우저는 한 번 받기에 실패한 모듈을 같은 페이지에서 다시 받지 않는다 → 앱의 다른 화면 받기 실패와 같이 다시 연다(주소에 [주간 정리]가 남아 그 화면으로).
  if (button.matches('[data-journal-kit-retry]')) { location.reload(); return; }
  if (button.matches('[data-journal-open]')) { const target = opens.get(button.dataset.journalOpen); if (target) void openOriginal(target, button); return; }
  if (button.matches('[data-journal-urgent-toggle]')) { urgentOpen = button.getAttribute('aria-expanded') !== 'true'; setUrgentOpen(button, $('[data-journal-urgent-list]'), urgentOpen); return; }
  if (button.matches('[data-journal-complete]')) return void taskLine.complete(button.dataset.journalComplete, button);
  if (button.matches('[data-journal-task-menu]')) return taskLine.openMenu(button);
  if (button.matches('[data-journal-diary-open]')) { void openDiaryDay(selected); return; }
});
$('[data-journal-line]').addEventListener('submit', event => { event.preventDefault(); save(); });
{ const pick = $('[data-journal-add-photo-file]');
  $('[data-journal-add-photo]').addEventListener('click', () => { if (!photoBusy) pick.click(); });
  pick.addEventListener('change', () => { const files = [...(pick.files || [])]; pick.value = ''; void addPhotos(files); }); }
// DAYFIX3: 홈 밖 길(말로 남기기 등)이 같은 저장 길(journal-data.js changeWorkDay)로 하루 기록 줄을 바꾸면 그 행을 받아 '오늘 한 일'을 맞춘다(다시 읽지 않음).
window.addEventListener('kptu:day-lines-changed', event => {
  const {day, row} = event.detail || {};
  if (typeof day !== 'string' || linesState !== 'ok' || !weekDays(start).includes(day)) return;
  if (row) lines.set(day, row); else lines.delete(day);
  renderWeekly_(); renderWeek(); renderLine({keepStatus:true});
});
// DAY-합치기: 하루 기록 잠금이 풀리거나 걸리면 '오늘 한 일' 줄을 다시 정한다(풀리면 읽고, 걸리면 지우고 '잠김').
window.addEventListener('kptu:feature-lock-changed', () => {
  const hide = !!window.KPTUFeatureLock?.hides?.('diary');
  dayKept = null;
  if (linesState === 'locked' ? !hide : hide) void loadLines(epoch, owner);
});
// Enter saves (a line has no line break); Shift+Enter is refused the same way as a pasted line break.
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.shiftKey && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); lineStatus.textContent = '한 줄로 써 주세요. 줄바꿈은 넣을 수 없어요.'; }
});
input.addEventListener('input', () => {
  // JOURNAL-오늘한줄초안: once the AI draft is touched it is the owner's own unsaved text (an emptied draft stays empty).
  if (input.classList.contains('is-ai-draft')) { input.classList.remove('is-ai-draft'); $('[data-journal-ai-note]').hidden = true; }
  if (input.value === '' && !aiDraft(selected)) drafts.delete(selected); else drafts.set(selected, input.value);
  input.removeAttribute('aria-invalid');
  if (!saving) lineStatus.textContent = '';
  count();
});

window.addEventListener('kptu:session-changed', () => {
  if (owner === ownerScope(rt)) return;
  owner = ownerScope(rt); epoch++; sharedEpoch++;
  kinds = {status:'loading'}; memory = {status:'loading'}; memoryUi = {open:false, busy:false, status:'', error:false, undo:null}; pickUi = {busy:false, undo:null, status:'', error:false}; fileUi = freshFileUi(); overlapFor = -1; drafts = new Map(); lines = new Map(); lineScope = {key:'', status:'idle', drop:null}; materials = {}; orgUi = {busy:false, status:'', error:false, editing:null, open:new Set()}; execUi = freshExec(); doneDays = DONE_TASK_DAYS; saving = false; mode = 'day';
  dayKept = null; pendingReturn = null; taskLine.close(); selfBusy = 0; taskMeetings = new Map(); dayPlan.reset(); dayPlanLast = {key:'', lines:undefined};
  start = weekOf(todayKey()); selected = todayKey();
  enterShown();
});
// Each visit reads again from the week and day last seen in this sign-in (this week on the first visit) — except a return by
// back or the top line's ← from an original opened here (JOURNAL-하루개편 ⑥): then the card stays as it was, at the same scroll,
// with the focus back on the line that was pressed.
// NAV-조직사업합침: 홈(home)으로 들어오면 [하루], [조직·사업] › [주간 보고](weekly)로 들어오면 주간 쪽(want). 같은 칸·같은 상태를 쓴다.
// 홈 ↔ 주간 보고만 오간 것(다른 화면에 다녀오지 않음, away=false)이면 옛 [하루|주간 정리] 전환처럼 쪽만 바꿔 그린다 — 같은 주는 다시 읽지 않는다
// (주간 쪽 전용 읽기는 처음 열 때 한 번, startWeekReads). 다른 화면에서 들어오면 지금처럼 들어올 때마다 새로 읽는다.
let away = true;
// SPEEDNAV(요청 4488): 홈과 주간 보고는 이 프로그램 하나가 주(첫날이 다름 — 일요일·월요일)를 바꿔 그린다. 그래서 주간 보고를 보고 홈으로 오면 홈이 늘
// '처음 여는 주'가 되어 다 다시 읽을 때까지 비어 있었다. [하루]가 마지막으로 보인 주의 읽은 값을 메모리에 들고 있다가, 같은 주로 돌아오면
// 먼저 그대로 그리고 뒤에서 새로 읽는다(quiet). 잠금이 바뀌거나 사람이 바뀌면 버린다. 기기에 남기지 않는다.
let dayKept = null;
function keepDay() {
  if (mode === 'day' && linesState === 'ok' && owner === ownerScope(rt)) dayKept = {owner, start, lines, materials:{...materials}};
}
function bringDay() {
  if (!dayKept || dayKept.owner !== ownerScope(rt) || dayKept.start !== start || mode !== 'day') return false;
  lines = dayKept.lines; linesState = 'ok';
  // 방문당 한 번 읽는 재료(할 일·기록함·사업 나무·주요 일정)는 두 쪽이 함께 쓰고 쪽을 오갈 때 다시 읽지 않는다 — 떠날 때 들고 간 값이 아니라 지금 값을 둔다.
  // 전에는 다 읽기 전에 주간 보고로 갔다 오면 '읽는 중'이던 옛 값이 그사이 도착한 값을 덮어, 홈의 할 일·업데이트가 다시 열 때까지 빠졌다.
  const shared = Object.fromEntries([...SHARED_KEYS].filter(key => materials[key]).map(key => [key, materials[key]]));
  materials = {...dayKept.materials, ...shared};
  orgUi = {busy:false, status:'', error:false, editing:null, open:new Set()}; execUi = freshExec(); fileUi = freshFileUi(); status.textContent = '';
  return true;
}
window.addEventListener('kptu:view-changed', event => { const v = event.detail?.view; if (v !== 'home' && v !== 'weekly') away = true; });
function enter(detail, want = 'day') {
  const back = pendingReturn; pendingReturn = null;
  const view = want === 'week' ? 'weekly' : 'home';
  const switched = mode !== want, fromSide = switched && !away; away = false;
  if (switched) keepDay();
  if (switched) { mode = want; }
  if (want === 'day') homeTop?.enter();
  // HOME-오늘한장(사용자 결정 6): 홈에 새로 들어올 때마다 줄은 모두 접힌 채, 기억할 것은 다시 읽는다. 뒤로가기로 돌아올 때는 보던 그대로.
  if (want === 'day' && !(back && ['popstate', 'back'].includes(detail?.source))) { sheet.reset(); remindLate = false; sheetOn = true; sheet.refreshRemind(); refreshUnwritten(); }
  takeBasketReturn(view, rt); // an update/note opened from here has done its job once this screen shows again
  if (back && back.owner === ownerScope(rt) && back.mode === want && back.start === start && back.day === selected && ['popstate', 'back'].includes(detail?.source)) {
    if (renderedMode === mode) renderMode(); else render();
    renderFill(); // HOME-하루채우기: 홈을 떠나 있던 동안 건너뛴 사진 줄 읽기
    // NAV-원문열기나머지(S56-14): a return by back gets its scroll from the router (one scroll memory per history entry, app-router.js);
    // only the top line's ← that has no history step to go back (router back(), source 'back') is put back here.
    if (detail?.source === 'back') window.scrollTo({top:back.scroll, behavior:'instant'});
    if (back.focus?.isConnected) back.focus.focus({preventScroll:true});
    writePlace();
    return;
  }
  const place = window.KPTURouter?.place?.(view) || {}, shownStart = start;
  if (/^\d{4}-\d{2}-\d{2}$/.test(place.day || '')) selected = place.day;
  // HOME-업무일지홈: 홈 메뉴·로고·하단 탭으로 들어오면(주소에 날짜 없음) 오늘(주간 보고는 이번 주). 뒤로 가기로 돌아올 때는 보던 날 그대로.
  // NAV-조직사업합침: 홈 ↔ 주간 보고 사이 전환 단추가 없어졌으므로 주간 보고에서 [홈]으로 와도 오늘이다. 고른 주로 여는 길(사업 보고 [주간 보고에서 보기]·검색)은
  // showWeek·showDay가 들어온 뒤 그 주를 연다.
  else if (!['popstate', 'back'].includes(detail?.source)) selected = todayKey();
  // WEEK-일요일시작: 쪽마다 주 첫날이 달라([하루] 일요일·[주간 보고] 월요일) 고른 날로 그 쪽의 주를 다시 잡는다(뒤로 가기로 쪽만 바뀐 때도).
  start = weekOf(selected);
  // STAB-흔들림공통 1130: 그 주 한 줄 읽기가 아직 오는 중('loading')이어도 쪽만 바꾼다. 전에는 'ok'만 받아, 읽기가 끝나기 전에 쪽을 바꾸면
  // 처음 열기(shared)로 떨어져 방문 몫(기억 등)을 다시 읽었다(바쁠 때만 생기는 두 번 읽기). 읽기에 실패한 때만 처음부터 다시 읽는다.
  if (switched && fromSide && owner === ownerScope(rt) && linesState !== 'failed') {
    // 쪽만 바뀌고 주 첫날만 달라졌으면(일요일 ↔ 월요일) 그 주만 다시 읽는다 — 방문 몫(회의 종류·기억·할 일·기록함·사업 나무)은 다시 읽지 않는다(주 넘기기와 같음).
    if (start !== shownStart) { loadWeek({quiet:bringDay()}); return; }
    startWeekReads(); writePlace(); renderMode();
    if (mode === 'week') { renderWeek(); renderWeekly_(); void checkOverlaps(); } else { renderWeek(); renderLine({keepStatus:true}); renderDay(); }
    return;
  }
  // 연 화면 유지: 같은 주로 돌아오면 기다림 표시 없이 보던 화면을 바로 그리고 뒤에서 새로 읽는다(다른 주·다른 주인이면 처음처럼).
  loadWeek({shared:true, quiet:start === shownStart || bringDay()});
}
window.KPTURouter?.on?.('home', detail => enter(detail, 'day'));
window.KPTURouter?.on?.('weekly', detail => enter(detail, 'week'));
// 이 모듈이 늦게 온 뒤(첫 화면)나 로그인이 바뀐 뒤: 지금 보이는 쪽으로 한 번 들어온다.
function enterShown() {
  const now = window.KPTURouter?.current;
  if (now === 'home') enter(undefined, 'day'); else if (now === 'weekly') enter(undefined, 'week');
}
// A renamed category list (자료실 분류) shows on the next draw of 자료실 새 자료.
window.addEventListener('kptu:document-categories-changed', () => { if (materials.documents?.status === 'ok') { renderDay(); renderWeekly_(); } });
// SEARCH-전체검색: a search result line of 업무일지 opens that day (its week, then the day).
function showDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return;
  // 전체 검색은 홈(journal)을 연 뒤 부른다(그때 [하루]). 다른 화면이면 홈을 먼저 연다.
  if (mode !== 'day' && !window.KPTURouter?.go?.('home', {source:'delegated'})) return;
  const week = viewWeekStart(day); // [하루]의 주(일~토)
  if (week === start) { selectDay(day); return; }
  start = week; selected = day; loadWeek();
}
// MTG-프로젝트합치기 2단계: 사업 보고 [사업요약표 미리보기]의 [HWP로 내려받기] — 그 주의 [주간 정리]를 열고 기존 주간보고 한글 파일 상자를 연다
// (한글 양식·직전 주 확정본 담당 표기 규칙은 journal-hwpx.js 그대로, 결정 ③). NAV-조직사업합침: 주간 쪽은 [조직·사업] › [주간 보고](weekly).
function showWeek(day, {hwpx:openHwpx = false} = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return;
  if (mode !== 'week' && !window.KPTURouter?.go?.('weekly', {source:'delegated'})) return;
  const week = weekStart(day);
  if (week !== start) { start = week; selected = day; loadWeek(); }
  if (openHwpx) void weeklyKit().then(() => queueMicrotask(() => { const b = $('[data-journal-hwpx] [data-hwpx-draft-get]'); b?.scrollIntoView({block:'center'}); b?.focus({preventScroll:true}); }), () => {});
}
window.KPTUJournal = {refresh:() => loadWeek({shared:true}), show:showDay, showWeek};
enterShown();
// 하루 화면으로 시작해도 첫 화면이 보인 뒤 쉬는 틈에 묶음을 받아 두어 [주간 정리]를 처음 눌러도 거의 바로 뜨게 한다.
void weeklyKit().catch(() => {});
})();
