// 업무일지(journal.js)에서 떼어 낸 '원본 열기' 덩어리(docs/rules/big-files.md): 줄을 누르면 그 원본을 열고, 이 화면 위에 띄운 창이 닫히면
// 눌렀던 줄로 초점을 돌려준다. 누를 때만 받는다(첫 화면에 없음). 그리는 주인·상태 주인은 journal.js 그대로이고 여기는 받은 것(ctx)만 쓴다.
import {requestBasketNoteFrom, requestLifeOpen, requestNoteDocFrom, requestTaskOpen} from './basket-note-tasks.js';
import {flashRecord, orgRecordSelector} from './record-flash.js';
import {currentTaskId} from './task-new.mjs';
import {word} from './brand/brand.mjs';

const RECORD = {
  org:orgRecordSelector,
  // MTG-프로젝트합치기 결정 ⑥: 사업영역 화면은 옛 진행 기록 줄을 그리지 않는다 → 그 기록은 사업영역 화면만 열고 강조할 줄은 없다.
  project:record => { const [kind, id] = String(record || '').split(/:(.*)/s); return !id || kind === 'progress' ? '' : `#ps3Body [data-basket-link="${CSS.escape(id)}"]`; },
};
const shown = el => !!el?.isConnected && el.getClientRects().length > 0;
const focusLost = () => !document.activeElement || document.activeElement === document.body;

// ctx: rt · root · wide() · now() → {mode, selected, materials} · taskOf(id) · loadGroup(key) · rememberReturn(줄) · forgetReturn() · goView(화면) · viewOfMode() ·
//      onDraw(fn) = 하루를 다시 그린 뒤마다 부를 것 하나(null이면 뺌)
export function createJournalOpen(ctx) {
const {rt, root, loadGroup, rememberReturn, forgetReturn, goView, viewOfMode} = ctx;
// HOME-창닫기초점: 닫은 뒤 그 줄은 다시 읽어 새로 그려지므로(요소가 바뀜) 같은 일정·할 일 id의 줄을 찾는다. 같은 것이 여러 자리에 있으면 눌렀던 그 자리.
function lineOf(trigger) {
  const event = trigger?.dataset?.googleEvent, weekEvent = trigger?.dataset?.journalWeeklyEvent, weekTask = trigger?.dataset?.journalWeeklyTask;
  const task = trigger?.closest?.('[data-journal-task]')?.dataset.journalTask;
  const css = () => event ? `[data-google-event="${CSS.escape(event)}"]` : weekEvent ? `[data-journal-weekly-event="${CSS.escape(weekEvent)}"]`
    : weekTask ? `[data-journal-weekly-task="${CSS.escape(weekTask)}"]` : task ? `[data-journal-task="${CSS.escape(currentTaskId(task))}"] .journal-item-open` : '';
  const all = () => (css() ? [...root.querySelectorAll(css())] : []);
  const at = all().findIndex(el => el === trigger || (task && el.closest('[data-journal-task]')?.contains(trigger)));
  const box = trigger?.closest?.('[data-journal-schedule]') ? '[data-journal-schedule] h4' : task ? '[data-journal-tasks] h4' : '';
  return {
    line() { const list = all(); return shown(list[at]) ? list[at] : list.find(shown) || null; },
    // 그 줄이 없어졌으면(창에서 삭제) 그 칸 제목. 아직 읽는 중이면 기다린다(null).
    head() { const h = box && !root.querySelector('[data-journal-day] [data-wait]') ? root.querySelector(box) : null; if (h) h.tabIndex = -1; return h; },
  };
}
// The organization / project / meeting / event / task opens as a window over this screen; when back (or its ×) closes it, the focus returns to
// the pressed line — also after the line is drawn again (the day is read again when the window closes), until the person moves the focus.
let leave = null;
function refocusAfter(modalSelector, trigger, at = null, onClosed = null) {
  leave?.();
  const modal = document.querySelector(modalSelector);
  if (!modal || !trigger) return;
  const off = new AbortController();
  let own = false;
  const put = (first = false) => {
    if (!first && !focusLost()) return;
    own = true;
    try {
      const line = shown(trigger) ? trigger : at?.line() || (first ? null : at?.head());
      line?.focus({preventScroll:true});
    } finally { own = false; }
  };
  const watch = new MutationObserver(() => {
    if (!modal.classList.contains('hidden')) return;
    watch.disconnect();
    onClosed?.();
    requestAnimationFrame(() => {
      if (off.signal.aborted || window.KPTURouter?.current !== viewOfMode()) return;
      // The project window writes ?project= into this screen's entry while it is open; once it is closed the journal's entry
      // must not keep it, or a later back to this entry would open the project again over the journal.
      const url = new URL(location.href);
      if (url.searchParams.has('project')) {
        url.searchParams.delete('project');
        const state = {...(history.state || {})}; delete state.project; delete state.kptuOverlay;
        history.replaceState(state, '', url.pathname + url.search + url.hash);
      }
      put(true);
      if (!at) return;
      ctx.onDraw(() => put());
      const moved = e => { if (!own && e.isTrusted) leave?.(); };
      for (const type of ['focusin', 'pointerdown', 'keydown']) document.addEventListener(type, moved, {capture:true, signal:off.signal});
    });
  });
  leave = () => { leave = null; watch.disconnect(); off.abort(); ctx.onDraw(null); };
  watch.observe(modal, {attributes:true, attributeFilter:['class']});
  window.addEventListener('kptu:view-changed', () => leave?.(), {once:true, signal:off.signal});
}
return async function open(target, trigger) {
  const wide = ctx.wide(), loader = window.KPTUViewLoader;
  // An update or a note opens in the basket as "opened from 업무일지" (basket-note-tasks.js): no history entry of its own, a
  // "← 업무일지로 돌아가기" line, and one back returns here.
  const {mode, selected} = ctx.now();
  const from = mode === 'week' ? {view:'weekly', id:selected, name:word('주간 보고', 'tab')} : {view:'home', id:selected, name:'홈'};
  if (target.type === 'note') { rememberReturn(trigger); requestBasketNoteFrom(target.note, from, rt); goView('basket'); return; }
  const life = target.type === 'notedoc' ? await (await import('./source-open.js')).lifeViewOfNote(target.note, rt) : null;
  if (life) { rememberReturn(trigger); requestLifeOpen(target.note, rt); goView(life); return; }
  if (target.type === 'notedoc') { rememberReturn(trigger); requestNoteDocFrom(target.note, from, rt); goView('basket'); return; }
  // HOME-할일창제자리: 할 일도 일정처럼 이 화면 위에 수정 창만 띄운다(닫으면 이 화면 그대로). 이 화면이 그 할 일을 모르면 할 일 화면에서 찾는다.
  if (target.type === 'task') {
    const task = ctx.taskOf(target.id);
    if (!task) { rememberReturn(trigger); requestTaskOpen(target.id, rt); goView('tasks'); return; }
    if (!window.KPTUGoogleTasks?.openEditor) await loader.load('tasks');
    if (!window.KPTUGoogleTasks?.openEditor) throw new Error('tasks');
    const at = lineOf(trigger);
    const opened = window.KPTUGoogleTasks.openEditor(window.KPTUGoogleTasks.taskState?.(task.id)?.task || task, {history:true});
    refocusAfter('#gtTaskModal', trigger, at);
    await opened;
    return;
  }
  if (['calendar', 'library', 'pages'].includes(target.type)) { rememberReturn(trigger); goView(target.type); return; }
  // JOURNAL-하루일정다시: a 그날 일정 line opens the calendar's own edit window over this screen (the same window as a click on it in the
  // calendar, KPTUCalendarEvents.open); when it closes the day's events are read again (it may have been changed or deleted).
  if (target.type === 'event') {
    await loader.load('calendar');
    for (let i = 0; i < 300 && !window.__KPTU_CALENDAR_PERSISTENCE_READY__; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    await window.__KPTU_CALENDAR_PERSISTENCE_READY__;
    if (!window.KPTUCalendarEvents?.open) throw new Error('calendar');
    window.KPTUCalendarEvents.open(target.id, target.calendarId, {history: true}); // 넓은 화면에서도 뒤로가기 한 번 = 이 창 닫기(event-open.js와 같은 규칙)
    refocusAfter('#ciGoogleModal', trigger, lineOf(trigger), () => { const m = ctx.now().materials; if (m.events?.status === 'ok') void loadGroup('events'); if (m.upcoming?.status === 'ok') void loadGroup('upcoming'); });
    return;
  }
  // [달력 ›]: that day in the calendar (the calendar view shows the week/month/list that holds it).
  if (target.type === 'calendar-day') {
    await loader.load('calendar'); rememberReturn(trigger);
    if (!goView('calendar')) { forgetReturn(); return; }
    window.KPTUCalendarView?.showDay?.(target.day);
    return;
  }
  if (target.type === 'meeting') {
    if (wide) {
      await loader.load('meetings'); rememberReturn(trigger);
      if (!goView('meetings')) { forgetReturn(); return; }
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
    const at = window.KPTURouter?.current;
    await loader.load(org ? 'team' : 'projects');
    if (window.KPTURouter?.current !== at) return; // 받는 사이 다른 화면으로 갔다
    // MTG-프로젝트합치기 ①: 사업영역은 화면이 아니라 창(area-window.js)이라 업무일지 위에 연다(닫으면 이 날 그대로).
    if (org && wide) { rememberReturn(trigger); if (!goView('team')) { forgetReturn(); return; } }
    await (org ? window.KPTUWorkplace.open(target.org) : window.KPTUAreaWindow.open({ id: target.project, trigger }));
    if (!wide) refocusAfter(org ? '#wdModal' : '#ps3DetailModal', trigger);
    const selector = RECORD[target.type](target.record);
    if (selector) await flashRecord(selector);
  }
};
}
