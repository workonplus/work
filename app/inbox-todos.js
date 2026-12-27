import {waitHtml, waitInlineHtml, emptyHtml} from './wait-state.js';
// BASKET-정리함이름: the 정리함's [챙길 것] side (basket.js owns the screen, this module owns what is inside the side).
// One list of the "챙길 것" candidates the server found in the Web2 records (todo-radar-data.js, table app_todo_candidates, the
// owner's own rows only). Chips narrow it: 처리 전 / 할 일로 보냄 / 무시함. Each open row has the source on the left (a small button that
// opens the record) and two small buttons on the right: [할 일로] (one Google task through the existing create path, then the row is
// marked) and [무시]. The counts the screen shows count the open rows only (decision 5: what is already a task by title is left out).
// INBOX-상대약속: under the open rows, the counterpart promises the radar's last finding returned (todo-radar.js radarPromises, the same data
// as the PC home card). Each has [원장으로] (copies the same 쓰기요청 text as the card's [원장으로 복사]). They are never stored and never counted.
// The home card and the work journal box (todo-radar.js) stay as they are; both sides tell each other through the same change
// event ('kptu:todo-radar-changed'). Nothing is kept in browser storage.
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {plainText} from './notice-box.mjs'; // S59-20: 줄 글·할 일 제목에서 마크다운 기호(`**`)를 뺀 글자(잊지 말기 줄과 같은 함수 하나)
import {readInboxCandidates as readAllInbox, dismissCandidate, reopenCandidate, markNotMine, undoNotMine, markTasked, candidateToTask, validateTaskDraft, notPlanned,
  quickDue, dotDay, radarScope, ledgerRequestText, sourceText, RADAR_SOURCE_LABEL, markDone, logFeedback, dropFeedback, readFeedbackSince, TASK_TITLE_MAX,
  linkCandidateToTask, unlinkCandidate, dropCandidateOnly} from './todo-radar-data.js';
import {similarTasks} from './todo-link-model.mjs'; // TODO-이미할일있음
import {weekBounds, weeklySummary, recentByOutcome} from './todo-feedback-model.mjs';
import {seoulDateKey} from './meeting-time.js';
import {dueLabel} from './task-due.mjs';
import {offerUndoNotice} from './basket-record-delete.js';
import {copyText} from './copy-text.js';
import {flashDone} from './press-feedback.js';
import {bindRowSwipe, PICK, MORE} from './row-swipe.js';
import {fitAll} from './auto-grow.js'; // UI-줄입력늘어나기

const CHANGED = 'kptu:todo-radar-changed';
export const INBOX_CHIPS = Object.freeze([['open', '처리 전'], ['tasked', '할 일로 보냄'], ['done', '이미 함'], ['dismissed', '무시함']]);
const taskTitles = () => (window.KPTUGoogleTasks?.peekTasks?.()?.tasks || []).filter(t => t?.status !== 'completed').map(t => t.title);

// MTG-후속할일후보: the same list can sit inside one 사업 보고 window. `read` swaps in the reader for that meeting's rows, `quietEmpty` draws nothing
// when there is nothing to handle, `hideSource` leaves out the source button (the window already is the source), and `withPromises:false` keeps the
// counterpart promises out (they belong to the home/정리함 lists).
// openSource / radarPromises come from todo-radar.js and are handed in by the 정리함 screen (basket.js): this module must not import todo-radar.js,
// whose source button opens the 사업 보고 window, because that window (meeting-round-detail.js) now uses this list (import cycle).
// TODO-내일만 6번: one ⋯ menu (shared anchored menu) for every mounted list; the list that holds the trigger handles the action.
// A list inside an open dialog (사업 보고 상세) keeps the menu inside that dialog.
const menuLists = new Map();
let rowMenu = null;
const listOf = trigger => [...menuLists.keys()].find(h => h.isConnected && h.contains(trigger));
function inboxRowMenu() {
  rowMenu ||= createAnchoredMenu({id:'inboxTodoRowMenu', className:'radar-row-menu', label:'잊지 말기 줄 메뉴', historyKey:'kptuInboxTodoRowMenu',
    parent:trigger => trigger.closest('dialog,.modal') || document.body,
    key:trigger => trigger.dataset.inboxTodoMore, canOpen:trigger => !trigger.disabled && !!listOf(trigger),
    render:() => '<button type="button" data-inbox-todo-menu="edit">수정해서 할 일로</button><button type="button" data-inbox-todo-menu="already">이미 할 일에 있음</button><button type="button" data-inbox-todo-menu="not-mine">내 일 아님</button>',
    onAction:(button, active) => { const list = listOf(active.trigger); if (list) menuLists.get(list)?.(active.id, button.dataset.inboxTodoMenu); }});
  return rowMenu;
}
// S52-20 HOME-잊지말기한목록: 정리함 화면의 한 목록은 forget-list.js가 그린다(텔레그램 요청·챙길 것·가족·업데이트를 같은 줄로).
// 이 목록 부품은 사업 보고 창(meeting-todo-candidates.js) 안의 그 회의 후보 목록에 쓴다.
export function mountInboxTodos(host, {rt, esc, chips, onCount = () => {}, read, quietEmpty = false, hideSource = false, withPromises = true, openSource = () => {}, radarPromises = () => []}) {
  const readInboxCandidates = read || readAllInbox;
  let rows = [], state = 'loading', chip = 'open', run = 0, scope = radarScope(rt), status = '';
  const copied = new Set(), busy = new Set(), unknown = new Map(), unmarked = new Map(), dues = new Map(), rowStatus = new Map(), editing = new Map(), linking = new Map();
  // TODO-이미함·환류 5절: 정리함 본 목록(남의 read 없음)의 처리 전 칩 위에 '지난주 챙길 것 …' 한 줄. 결과 기록이 없거나 못 읽으면 안 그린다.
  let week = null;
  host.hidden = true;

  const openRows = () => notPlanned(rows.filter(r => r.status === 'open'), taskTitles());
  // TODO-이미할일있음: 이어 둘 할 일이 없어 그냥 뺀 '이미 할 일에 있음'(무시 상태)도 [할 일로 보냄] 칩에 함께 보인다.
  const alreadyDropped = r => r.status === 'dismissed' && r.outcome === 'already_tasked';
  const handledRows = which => rows.filter(r => which === 'tasked' ? (r.status === 'tasked' || alreadyDropped(r)) : which === 'dismissed' ? r.status === 'dismissed' && !alreadyDropped(r) : r.status === which).sort((a, b) => String(b.decided_at || '').localeCompare(String(a.decided_at || '')));
  const shownRows = () => chip === 'open' ? openRows() : handledRows(chip);
  const count = () => state === 'ok' ? openRows().length : null;
  let told;
  const tell = () => { const next = count(); if (next !== told) { told = next; onCount(next); } };

  function paintChips() {
    if (!chips) return;
    for (const button of chips.querySelectorAll('[data-inbox-chip]')) button.setAttribute('aria-pressed', String(button.dataset.inboxChip === chip));
    const number = chips.querySelector('[data-inbox-chip-count]');
    if (number) number.textContent = count() === null ? '' : ' ' + count();
  }
  function doneLabel(c) {
    if (c.outcome === 'already_tasked' && (c.status === 'tasked' || c.status === 'dismissed')) { const day = c.decided_at && Number.isFinite(Date.parse(c.decided_at)) ? dotDay(seoulDateKey(new Date(c.decided_at))) : ''; return day ? `이미 할 일에 있음 · ${day}` : '이미 할 일에 있음'; }
    if (c.status === 'dismissed') return c.outcome === 'not_mine' ? '내 일 아님' : c.outcome === 'noted' ? '참고함' : '무시함';
    if (c.status === 'done') { const day = c.decided_at && Number.isFinite(Date.parse(c.decided_at)) ? dotDay(seoulDateKey(new Date(c.decided_at))) : ''; return day ? `이미 함 · ${day}` : '이미 함'; }
    const task = (window.KPTUGoogleTasks?.peekTasks?.()?.tasks || []).find(t => t?.id === c.task_id);
    const due = c.task_due ? dotDay(c.task_due) : task ? dotDay(task.due || '') : '';
    return due ? `할 일로 보냄 · ${due}` : '할 일로 보냄';
  }
  function rowHtml(c) {
    const id = esc(c.id), isBusy = busy.has(c.id), open = c.status === 'open', source = sourceText(c);
    // HOME-업무일지홈 C: 제안 기한은 할 일 줄 공용 기한 글자(task-due.mjs dueLabel, 작은 진회색 .task-due-text). 기한 없으면 안 씀.
    const meta = esc(dotDay(c.source_day) + ' 기록') + (open && dueLabel(c.due) ? ` · <span class="task-due-text" data-inbox-todo-due>${esc(dueLabel(c.due))}</span>` : '');
    // DESIGN-단추정리 ①(조사표 #13): 후보 줄마다 붙는 단추는 테두리 없는 ③ 글자 버튼(row-act), 줄 끝 자리는 공용 .row-acts — 화면 전용 테두리 모양(inbox-todo-btn)은 없앴다.
    let right = '', below = '';
    if (!open) right = `<span class="inbox-todo-done">${esc(doneLabel(c))}</span>`;
    else if (unknown.has(c.id)) below = `<button type="button" class="row-act inbox-todo-btn" data-inbox-todo-tasks>할 일 화면에서 확인</button>`;
    else if (unmarked.has(c.id)) below = `<button type="button" class="row-act inbox-todo-btn" data-inbox-todo-mark="${id}"${isBusy ? ' disabled' : ''}>옮긴 것으로 표시</button>`;
    else if (linking.has(c.id)) {
      // ⋯ [이미 할 일에 있음]: 제목이 비슷한 열린 할 일 몇 개를 보여 주고 하나를 고르면 그 할 일과 이어 두고 챙길 것에서 뺀다. 새 할 일은 만들지 않는다.
      const l = linking.get(c.id), dis = isBusy ? ' disabled' : '';
      const picks = l.tasks === null ? waitInlineHtml()
        : l.tasks.length ? `<ul class="inbox-todo-link-list" aria-label="비슷한 할 일">${l.tasks.map(t => `<li><button type="button" class="row-act inbox-todo-btn inbox-todo-link-pick" data-inbox-todo-link-task="${esc(t.id)}" data-inbox-todo-link-for="${id}"${dis}>${esc(t.title)}</button></li>`).join('')}</ul>`
        : `<span class="inbox-todo-status">${l.failed ? '할 일을 못 읽었어요.' : '비슷한 할 일을 못 찾았어요.'}</span>${l.failed ? `<button type="button" class="row-act inbox-todo-btn" data-inbox-todo-link-retry="${id}"${dis}>다시</button>` : ''}`;
      below = `<div class="inbox-todo-link" data-inbox-todo-link="${id}"><p class="inbox-todo-link-head">이미 있는 할 일 선택</p>${picks}<span class="inbox-todo-actions"><button type="button" class="row-act inbox-todo-btn" data-inbox-todo-link-none="${id}"${dis}>그냥 빼기</button><button type="button" class="row-act inbox-todo-btn" data-inbox-todo-link-cancel="${id}"${dis}>취소</button></span></div>`;
    } else if (editing.has(c.id)) {
      // ⋯ [고쳐서 할 일로]: 제목·기한을 고쳐 넣는다. 고친 제목은 결과 기록에 남아 다음 찾기의 말투 예시가 된다.
      const e = editing.get(c.id), dis = isBusy ? ' disabled' : '';
      below = `<form class="inbox-todo-edit" data-inbox-todo-edit="${id}" data-enter-save><textarea rows="1" class="inbox-todo-edit-title" data-inbox-todo-edit-title data-autogrow data-enter-field="single" maxlength="${TASK_TITLE_MAX}" aria-label="할 일 제목"${dis}>${esc(e.title)}</textarea><input type="date" class="inbox-todo-edit-due" data-inbox-todo-edit-due value="${esc(e.due)}" aria-label="기한"${dis}><button type="submit" class="row-act inbox-todo-btn"${dis}>넣기</button><button type="button" class="row-act inbox-todo-btn" data-inbox-todo-edit-cancel="${id}"${dis}>취소</button></form>`;
    } else {
      const dis = isBusy ? ' disabled' : '';
      right = `<span class="inbox-todo-actions row-acts"><button type="button" class="row-act is-now inbox-todo-btn" data-inbox-todo-task="${id}"${dis}>할 일로</button><button type="button" class="row-act inbox-todo-btn" data-inbox-todo-done="${id}"${dis}>이미 함</button><button type="button" class="row-act inbox-todo-btn" data-inbox-todo-dismiss="${id}"${dis}>무시</button><button type="button" class="row-act inbox-todo-more" data-inbox-todo-more="${id}" aria-label="더 보기" title="더 보기" aria-haspopup="true" aria-expanded="false"${dis}><span class="more-dots" aria-hidden="true">⋯</span></button></span>`;
    }
    const note = rowStatus.get(c.id) ? `<p class="inbox-todo-status" role="status">${esc(rowStatus.get(c.id))}</p>` : '';
    return `<li class="inbox-todo-row" data-inbox-todo-row="${id}" data-inbox-todo-status="${esc(c.status)}"><div class="inbox-todo-line">${hideSource ? '' : `<button type="button" class="inbox-todo-source" data-inbox-todo-source="${id}" aria-label="출처 열기: ${esc(source)}">${esc(source)}</button>`}<div class="inbox-todo-text"><span class="inbox-todo-summary">${esc(plainText(c.summary))}</span><span class="inbox-todo-meta">${meta}</span></div>${right}</div>${note}${below ? `<div class="inbox-todo-below">${below}</div>` : ''}</li>`;
  }
  const promises = () => withPromises && state === 'ok' && chip === 'open' ? radarPromises() : [];
  function promiseHtml(p, i) {
    const meta = esc(RADAR_SOURCE_LABEL[p.source_kind] || '') + (dueLabel(p.due) ? `${RADAR_SOURCE_LABEL[p.source_kind] ? ' · ' : ''}<span class="task-due-text">${esc(dueLabel(p.due))}</span>` : '');
    const label = copied.has(ledgerRequestText(p)) ? '복사함' : '원장으로';
    return `<li class="inbox-todo-row inbox-todo-promise" data-inbox-promise="${i}"><div class="inbox-todo-line"><span class="inbox-todo-source inbox-todo-tag">상대 약속</span><div class="inbox-todo-text"><span class="inbox-todo-summary">${esc(plainText(p.summary))}</span><span class="inbox-todo-meta">${meta}</span></div><span class="inbox-todo-actions"><button type="button" class="row-act inbox-todo-btn" data-inbox-promise-ledger="${i}">${label}</button></span></div></li>`;
  }
  // FILES-다시그리기메뉴자리: 메뉴가 열린 채 다시 그려도(재조회·다른 화면 알림) 열린 ⋯ 메뉴는 이 목록 안 같은 줄의 새 칸에 붙는다(공용 keepMenus).
  function paint() { return keepMenus(rowMenu ? [rowMenu] : [], {attrs:['data-inbox-todo-more'], root:host}, paintNow); }
  function paintNow() {
    tell(); paintChips();
    if (host.hidden) return;
    const focusAttr = host.contains(document.activeElement) ? [...document.activeElement.attributes].find(a => a.name.startsWith('data-inbox-todo-')) : null;
    const list = shownRows();
    let body;
    if (quietEmpty && state !== 'ok') body = '';
    else if (state === 'missing') body = `<p class="inbox-todo-empty">잊지 말기 기능이 아직 준비 중이에요.</p>`;
    else if (state === 'failed') body = `<p class="inbox-todo-empty">잊지 말기를 불러오지 못했어요. <button type="button" class="inbox-todo-link" data-inbox-todo-retry>다시 시도</button></p>`;
    else if (state === 'loading') body = waitHtml({rows:2});
    else if (!list.length && !promises().length) body = quietEmpty ? '' : emptyHtml('없음', {attrs: 'data-inbox-todo-empty'});
    else body = `<ul class="inbox-todo-list" aria-label="잊지 말기">${list.map(rowHtml).join('')}${promises().map(promiseHtml).join('')}</ul>`;
    host.innerHTML = `${weekHtml()}${body}<p class="inbox-todo-status" role="status" aria-live="polite" data-inbox-todo-line>${esc(status)}</p>`;
    fitAll(host); // UI-줄입력늘어나기: 할 일 제목 고치기 칸은 글 전체가 보이게
    if (focusAttr) host.querySelector(`[${focusAttr.name}="${CSS.escape(focusAttr.value)}"]`)?.focus({preventScroll: true});
  }

  function weekHtml() {
    if (read || chip !== 'open' || state !== 'ok' || !week) return '';
    const groups = recentByOutcome(week.rows);
    const inner = groups.map(g => `<p class="inbox-todo-week-head">${esc(g.label)}</p><ul class="inbox-todo-week-list">${g.lines.map(l => `<li>${esc(plainText(l))}</li>`).join('')}</ul>`).join('');
    return `<details class="inbox-todo-week" data-inbox-todo-week><summary>${esc(week.summary.text)}</summary>${inner}</details>`;
  }
  async function loadWeek() {
    if (read) return;
    const r = await readFeedbackSince(weekBounds().prev, rt);
    const summary = r.ok ? weeklySummary(r.rows) : null;
    week = summary ? {summary, rows:r.rows} : null;
  }
  async function load() {
    scope = radarScope(rt);
    const mine = ++run;
    const [result] = await Promise.all([readInboxCandidates(rt), loadWeek().catch(() => { week = null; })]);
    if (mine !== run || scope !== radarScope(rt)) return;
    if (result.missing) state = 'missing';
    else if (result.ok) { state = 'ok'; rows = result.rows; }
    else state = 'failed';
    paint();
  }
  const byId = id => rows.find(r => r.id === id);
  const changed = (reload = true) => window.dispatchEvent(new CustomEvent(CHANGED, {detail: {reload}}));

  async function dismiss(c) {
    busy.add(c.id); paint();
    let ok = false;
    try { ok = await dismissCandidate(c.id, rt); } catch { ok = false; }
    busy.delete(c.id);
    if (!ok) { rowStatus.set(c.id, '무시하지 못했어요. 다시 눌러 주세요.'); paint(); return; }
    rowStatus.delete(c.id); c.status = 'dismissed'; c.outcome = 'dismissed'; c.decided_at = new Date().toISOString(); paint(); changed();
    const feedbackId = await logFeedback(c, 'dismissed', {rt});
    offerUndoNotice({text: '무시했어요.', onUndo: async () => {
      let back = false;
      try { back = await reopenCandidate(c.id, rt); } catch { back = false; }
      if (back) { if (feedbackId) await dropFeedback(feedbackId, rt); c.status = 'open'; c.decided_at = null; delete c.outcome; paint(); changed(); return {status: 'done', message: '다시 보이게 했어요.'}; }
      return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'};
    }});
  }
  // [내 일 아님]: out like [무시], plus a "not mine" example the server uses next time; [되돌리기] undoes both.
  async function notMine(c) {
    busy.add(c.id); paint();
    let r = {ok: false};
    try { r = await markNotMine(c, rt); } catch { r = {ok: false}; }
    busy.delete(c.id);
    if (!r.ok) { rowStatus.set(c.id, '빼지 못했어요. 다시 눌러 주세요.'); paint(); return; }
    rowStatus.delete(c.id); c.status = 'dismissed'; c.outcome = 'not_mine'; c.decided_at = new Date().toISOString(); paint(); changed();
    offerUndoNotice({text: r.saved ? '내 일 아님으로 뺐어요. 다음 찾기부터 비슷한 것을 걸러요.' : '잊지 말기에서 뺐어요.', onUndo: async () => {
      let back = false;
      try { back = await undoNotMine(c.id, r.exampleId, rt, r.feedbackId); } catch { back = false; }
      if (back) { c.status = 'open'; c.decided_at = null; delete c.outcome; paint(); changed(); return {status: 'done', message: '다시 보이게 했어요.'}; }
      return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'};
    }});
  }
  // TODO-이미함: [이미 함] — 할 일을 만들지 않고 빼고, 결과를 남긴다(다음 찾기에서 같은 일을 다시 올리지 않게). [되돌리기]로 둘 다 되돌린다.
  async function done(c) {
    busy.add(c.id); paint();
    let ok = false;
    try { ok = await markDone(c.id, rt); } catch { ok = false; }
    busy.delete(c.id);
    if (!ok) { rowStatus.set(c.id, '빼지 못했어요. 다시 눌러 주세요.'); paint(); return; }
    rowStatus.delete(c.id); c.status = 'done'; c.decided_at = new Date().toISOString(); paint(); changed();
    const feedbackId = await logFeedback(c, 'done', {rt});
    offerUndoNotice({text: '이미 한 일로 뺐어요.', onUndo: async () => {
      let back = false;
      try { back = await reopenCandidate(c.id, rt, 'done'); } catch { back = false; }
      if (back) { if (feedbackId) await dropFeedback(feedbackId, rt); c.status = 'open'; c.decided_at = null; paint(); changed(); return {status: 'done', message: '다시 보이게 했어요.'}; }
      return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'};
    }});
  }
  // TODO-이미할일있음: 열린 할 일(이미 이 기기에 읽어 둔 목록, 없으면 한 번 읽음) 중 제목이 비슷한 것을 먼저 보여 준다.
  async function openTasks() {
    try {
      // 할 일 모듈(google-tasks.js)은 첫 화면 뒤에 불러오므로, 앱을 막 열었을 때는 아직 없을 수 있다. 없으면 그 자리에서 불러온다(기존 읽기 길 그대로).
      if (!window.KPTUGoogleTasks) await import('./google-tasks.js');
      const gt = window.KPTUGoogleTasks;
      const copy = gt?.peekTasks?.();
      if (copy && Array.isArray(copy.tasks)) return {ok: true, tasks: copy.tasks};
      const r = await gt?.listTasks?.();
      return r?.status === 'ok' ? {ok: true, tasks: r.tasks} : {ok: false, tasks: []};
    } catch { return {ok: false, tasks: []}; }
  }
  async function startLinking(c) {
    linking.set(c.id, {tasks: null}); rowStatus.delete(c.id); editing.delete(c.id); paint();
    const mine = radarScope(rt), got = await openTasks();
    if (mine !== radarScope(rt) || !linking.has(c.id)) return;
    linking.set(c.id, {tasks: similarTasks(c.summary, got.tasks), failed: !got.ok}); paint();
  }
  async function linkTask(c, task) {
    busy.add(c.id); paint();
    const due = /^\d{4}-\d{2}-\d{2}/.test(String(task.due || '')) ? String(task.due).slice(0, 10) : null;
    let ok = false;
    try { ok = await linkCandidateToTask(c.id, task.id, due, rt); } catch { ok = false; }
    busy.delete(c.id);
    if (!ok) { rowStatus.set(c.id, '이어 두지 못했어요. 다시 눌러 주세요.'); paint(); return; }
    linking.delete(c.id); rowStatus.delete(c.id);
    c.status = 'tasked'; c.task_id = task.id; c.task_due = due; c.outcome = 'already_tasked'; c.decided_at = new Date().toISOString(); paint(); changed();
    const feedbackId = await logFeedback(c, 'already_tasked', {rt});
    offerUndoNotice({text: '이미 있는 할 일로 묶었어요.', onUndo: async () => {
      let back = false;
      try { back = await unlinkCandidate(c.id, rt); } catch { back = false; }
      if (back) { if (feedbackId) await dropFeedback(feedbackId, rt); c.status = 'open'; c.task_id = null; c.task_due = null; c.decided_at = null; delete c.outcome; paint(); changed(); return {status: 'done', message: '다시 보이게 했어요.'}; }
      return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'};
    }});
  }
  // 이어 둘 할 일이 없을 때: 새 할 일 없이 챙길 것에서만 뺀다(결과 기록은 같은 'already_tasked').
  async function dropAlready(c) {
    busy.add(c.id); paint();
    let ok = false;
    try { ok = await dropCandidateOnly(c.id, rt); } catch { ok = false; }
    busy.delete(c.id);
    if (!ok) { rowStatus.set(c.id, '빼지 못했어요. 다시 눌러 주세요.'); paint(); return; }
    linking.delete(c.id); rowStatus.delete(c.id); c.status = 'dismissed'; c.outcome = 'already_tasked'; c.decided_at = new Date().toISOString(); paint(); changed();
    const feedbackId = await logFeedback(c, 'already_tasked', {rt});
    offerUndoNotice({text: '이미 할 일에 있는 것으로 뺐어요.', onUndo: async () => {
      let back = false;
      try { back = await reopenCandidate(c.id, rt); } catch { back = false; }
      if (back) { if (feedbackId) await dropFeedback(feedbackId, rt); c.status = 'open'; c.decided_at = null; delete c.outcome; paint(); changed(); return {status: 'done', message: '다시 보이게 했어요.'}; }
      return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'};
    }});
  }
  menuLists.set(host, (id, action) => {
    const c = byId(id); if (!c || c.status !== 'open' || busy.has(c.id)) return;
    status = '';
    if (action === 'not-mine') void notMine(c);
    else if (action === 'already') void startLinking(c);
    else if (action === 'edit') {
      editing.set(c.id, {title: plainText(c.summary), due: quickDue(c, seoulDateKey())}); rowStatus.delete(c.id); paint();
      host.querySelector(`[data-inbox-todo-edit="${CSS.escape(c.id)}"] [data-inbox-todo-edit-title]`)?.focus();
    }
  });
  // [할 일로]: the suggested due when there is one, else today (the same as the home card's ✓). ⋯ [고쳐서 할 일로]는 draft를 넘긴다.
  async function toTask(c, edited = null) {
    const draft = edited || {title: plainText(c.summary), due: quickDue(c, seoulDateKey())};
    const problem = validateTaskDraft(draft);
    if (problem) { rowStatus.set(c.id, problem); paint(); return; }
    const mine = radarScope(rt);
    busy.add(c.id); rowStatus.set(c.id, '넣는 중…'); paint();
    const result = await candidateToTask(c, draft);
    busy.delete(c.id);
    if (mine !== radarScope(rt)) return;
    if (result.status === 'unknown') { unknown.set(c.id, true); rowStatus.set(c.id, '결과를 확인하지 못했어요. 새로 만들지 않았어요. 할 일 화면에서 확인해 주세요.'); paint(); return; }
    if (result.status === 'failed') { rowStatus.set(c.id, result.code === 'session_required' ? '로그인이 필요해요. 다시 로그인한 뒤 눌러 주세요.' : '할 일로 넣지 못했어요. 다시 눌러 주세요.'); paint(); return; }
    window.KPTUGoogleTasks?.invalidateAfterCreate?.(); window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'));
    if (result.status === 'marked_failed') { dues.set(c.id, draft.due || null); unmarked.set(c.id, result.task.id); rowStatus.set(c.id, '할 일은 만들었어요. 잊지 말기에서 빼지 못했어요.'); paint(); return; }
    editing.delete(c.id);
    rowStatus.delete(c.id); c.status = 'tasked'; c.task_id = result.task.id; c.decided_at = new Date().toISOString(); c.task_due = draft.due || null;
    status = '할 일로 보냈어요.'; paint(); changed();
  }

  host.addEventListener('click', async event => {
    const b = event.target.closest('button'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.inboxPromiseLedger) {
      const p = radarPromises()[Number(d.inboxPromiseLedger)]; if (!p) return;
      const text = ledgerRequestText(p), ok = await copyText(text);
      if (ok) copied.add(text);
      status = ok ? '원장에 넣을 약속 문구를 복사했어요.' : '복사하지 못했어요.'; paint();
      if (ok) flashDone(() => host.querySelector(`[data-inbox-promise-ledger="${CSS.escape(d.inboxPromiseLedger)}"]`)); // UI-눌림느낌: after the repaint, the new button says '✓ 복사됨'
      return;
    }
    if ('inboxTodoRetry' in d) { state = 'loading'; paint(); await load(); return; }
    if ('inboxTodoTasks' in d) { window.KPTURouter?.go?.('tasks', {source: 'delegated'}); return; }
    if (d.inboxTodoSource) { const c = byId(d.inboxTodoSource); if (c) openSource(c); return; }
    if (d.inboxTodoDismiss) { const c = byId(d.inboxTodoDismiss); if (c && !busy.has(c.id)) { status = ''; await dismiss(c); } return; }
    if (d.inboxTodoDone) { const c = byId(d.inboxTodoDone); if (c && c.status === 'open' && !busy.has(c.id)) { status = ''; await done(c); } return; }
    if (d.inboxTodoLinkTask) { const c = byId(d.inboxTodoLinkFor), t = c && linking.get(c.id)?.tasks?.find(x => x.id === d.inboxTodoLinkTask); if (c && t && c.status === 'open' && !busy.has(c.id)) { status = ''; await linkTask(c, t); } return; }
    if (d.inboxTodoLinkNone) { const c = byId(d.inboxTodoLinkNone); if (c && c.status === 'open' && !busy.has(c.id)) { status = ''; await dropAlready(c); } return; }
    if (d.inboxTodoLinkRetry) { const c = byId(d.inboxTodoLinkRetry); if (c && c.status === 'open' && !busy.has(c.id) && linking.has(c.id)) await startLinking(c); return; }
    if (d.inboxTodoLinkCancel) { linking.delete(d.inboxTodoLinkCancel); rowStatus.delete(d.inboxTodoLinkCancel); paint(); return; }
    if (d.inboxTodoEditCancel) { editing.delete(d.inboxTodoEditCancel); rowStatus.delete(d.inboxTodoEditCancel); paint(); return; }
    if (d.inboxTodoMore) { if (!busy.has(d.inboxTodoMore)) inboxRowMenu().open(b); return; }
    if (d.inboxTodoTask) { const c = byId(d.inboxTodoTask); if (c && !busy.has(c.id)) { status = ''; rowStatus.delete(c.id); await toTask(c); } return; }
    if (d.inboxTodoMark) {
      const c = byId(d.inboxTodoMark), taskId = unmarked.get(d.inboxTodoMark); if (!c || !taskId) return;
      busy.add(c.id); paint();
      let ok = false; try { ok = await markTasked(c.id, taskId, rt, new Date(), dues.get(c.id) || null); } catch { ok = false; }
      busy.delete(c.id);
      if (ok) { void logFeedback(c, 'tasked', {rt}); unmarked.delete(c.id); rowStatus.delete(c.id); c.status = 'tasked'; c.task_id = taskId; c.task_due = dues.get(c.id) || null; paint(); changed(); } else { rowStatus.set(c.id, '표시하지 못했어요. 다시 눌러 주세요.'); paint(); }
    }
  });
  host.addEventListener('input', event => {
    const form = event.target.closest('[data-inbox-todo-edit]'); const e = form && editing.get(form.dataset.inboxTodoEdit); if (!e) return;
    if (event.target.matches('[data-inbox-todo-edit-title]')) e.title = event.target.value;
    if (event.target.matches('[data-inbox-todo-edit-due]')) e.due = event.target.value;
  });
  host.addEventListener('submit', async event => {
    const form = event.target.closest('[data-inbox-todo-edit]'); if (!form) return;
    event.preventDefault();
    const c = byId(form.dataset.inboxTodoEdit), e = c && editing.get(c.id); if (!c || !e || busy.has(c.id)) return;
    const draft = {title: String(e.title).trim(), due: e.due || ''};
    const problem = validateTaskDraft(draft);
    if (problem) { rowStatus.set(c.id, problem); paint(); return; }
    status = ''; await toTask(c, draft);
  });
  // UI-목록밀기 → UI-줄밀기 Raindrop식(S68-26): 폰 챙길 것 줄 — 왼쪽으로 밀기 [무시](위쪽 '무시했어요 [되돌리기]', 기존 [무시] 길, 끝까지 밀어도 칸만 — S70-60).
  // S70-65 UI-밀기메뉴통일(사용자 11/26 08:16 가안 표 그대로): [할 일로][⋯][무시]. [할 일로] = ⋯ '수정해서 할 일로'와 같은 고쳐 쓰기 칸(고친 뒤 할 일로),
  // [⋯] = 그 줄 ⋯ 메뉴를 그 자리에서 연다.
  // 챙길 것은 지우는 길이 없어 [삭제] 칸은 없다. 오른쪽으로 밀기 [선택] → 'n개 선택됨 · [무시]'(하나씩 차례로 같은 길).
  bindRowSwipe(host, {row:'[data-inbox-todo-row]', enabled:() => state === 'ok',
    actions:el => { const c = byId(el.dataset.inboxTodoRow); return c && c.status === 'open' && !busy.has(c.id) ? {start:PICK, end:[{key:'to-task', label:'할 일로', tone:'info', icon:'task'}, MORE, {key:'dismiss', label:'무시', tone:'muted'}]} : null; },
    run:(key, el) => {
      const c = byId(el.dataset.inboxTodoRow); if (!c || c.status !== 'open' || busy.has(c.id)) return;
      if (key === 'dismiss') { status = ''; void dismiss(c); }
      else if (key === 'to-task') menuLists.get(host)?.(c.id, 'edit');
      else if (key === 'more') { const b = el.querySelector('[data-inbox-todo-more]'); if (b && !b.disabled) inboxRowMenu().open(b); }
    },
    select:{attr:'data-inbox-todo-row', label:'선택한 잊지 말기', acts:() => [{key:'dismiss', label:'무시'}],
      run:async (key, ids) => { if (key !== 'dismiss') return; status = ''; for (const id of ids) { const c = byId(id); if (c && c.status === 'open' && !busy.has(c.id)) await dismiss(c); } }}});
  chips?.addEventListener('click', event => {
    const b = event.target.closest('[data-inbox-chip]'); if (!b) return;
    chip = b.dataset.inboxChip; status = ''; paint();
  });
  window.addEventListener(CHANGED, event => {
    if (!host.isConnected || scope !== radarScope(rt)) return;
    if (event.detail?.reload && !busy.size) void load(); else paint();
  });
  // Decision 5 reads the task list the task module already has; the count follows it.
  for (const name of ['kptu:google-tasks-changed']) window.addEventListener(name, () => { if (state === 'ok') paint(); });
  window.addEventListener('kptu:session-changed', () => {
    if (scope === radarScope(rt)) return;
    run++; rows = []; state = 'loading'; chip = 'open'; status = ''; week = null; copied.clear(); busy.clear(); unknown.clear(); unmarked.clear(); rowStatus.clear(); editing.clear(); linking.clear(); told = undefined; scope = radarScope(rt);
    host.replaceChildren(); paint();
  });

  return {
    // The side is shown or hidden by the screen; showing it reads again.
    show(value) { host.hidden = !value; if (value) { chip = 'open'; status = ''; paint(); void load(); } else paint(); },
    // The count is also needed while the other side is shown, so the screen asks for a read without showing.
    refresh: () => load(),
    count,
  };
}
