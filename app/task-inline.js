// TASK-바로처리통일 (2026-10-23 사용자 결정 00:06): the one shared part behind every task line that can be handled in place —
// 업무일지 할 일 / 한 일 (journal.js), 홈 오늘 할 일·회의 후속 (home-read.js), 담당조직·프로젝트 상세의 연결된 할 일 (google-tasks.js
// mountLinked), 달력 날짜 목록 (calendar-tasks.js). It was JOURNAL-할일바로처리 (PR 1006) inside journal.js, lifted here unchanged in
// behavior so no screen keeps its own copy.
//   circle  → complete with the task screen's own KPTUGoogleTasks.toggleTask (one request); a 5-second '…을 끝냈어요 [되돌리기]'
//             (offerUndoNotice) undoes it with the same toggle; a failed save puts the line back and says so in the toast.
//             A finished line's circle reopens it.
//   ⋯       → the shared anchored menu (right-click opens the same menu, context-menu.js): pending [내일로 · 기한 바꾸기 · 고치기 ·
//             (the screen's own items) · 지우기], finished [다시 할 일로 · 고치기 · (the screen's own items)].
//   내일로·기한 바꾸기 → the editor's own google-tasks action=update with the task's title and notes (task-due.mjs moveTaskToDay);
//             기한 바꾸기 opens the shared due list (task-due-pick.js, TASK-기한창: phone bottom sheet, PC menu like ⋯) — one press saves.
//   고치기   → the task screen's editor window (KPTUGoogleTasks.openEditor), unless the screen gives its own way to open it.
//   지우기   → one confirmation, then KPTUGoogleTasks.deleteTask.
// State stays with each screen: the screen passes find(id, el) to read its own task and optional hooks to draw its own change
// (apply / saved / removed); this module keeps only which tasks are being saved now (in memory) and nothing in browser storage.
import {holdToast as kptuHoldToast,askConfirm} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import {noteChecked, noteUnchecked} from './check-motion.js';
import {createAnchoredMenu} from './anchored-menu.js';
import {offerUndoNotice} from './basket-record-delete.js';
import {quickAct} from './quick-act.js'; // UI-바로반영(요청 3885 묶음 6): 기한 바꾸기·지우기는 화면부터 바꾸고 서버는 뒤에서
import {moveTaskToDay, todayDueKey, tomorrowKey, dueDay, shortDay} from './task-due.mjs';
import {closeBottomSheet} from './bottom-sheet.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const tasksApi = () => window.KPTUGoogleTasks;
// A list inside an open dialog keeps its menu and date box inside that dialog (its focus loop and outside-press rules).
const dialogOf = el => el?.closest?.('.modal[aria-modal="true"]:not(.hidden)') || document.body;
const ownerNow = () => window.KPTURuntime?.session?.read?.()?.user?.id || '';
export function toast(text) {
  const box = document.querySelector('#toast');
  if (!box) return;
  box.textContent = text; kptuHoldToast(box);
}
// 을/를 by the last Hangul letter of the name (other endings: 을(를)).
export function objectParticle(name) {
  const last = [...String(name)].pop() || '', code = last.charCodeAt(0);
  if (code >= 0xAC00 && code <= 0xD7A3) return (code - 0xAC00) % 28 ? '을' : '를';
  return '을(를)';
}
export const shortName = name => { const chars = [...String(name || '(제목 없음)')]; return chars.length > 24 ? chars.slice(0, 24).join('') + '…' : chars.join(''); };
// The ⋯ of one line. attr is the screen's own data attribute (camelCase dataset name → data-… in HTML).
const dataName = attr => attr.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
export function moreButtonHtml({id, name, attr, menuId, className = ''}) {
  return `<button type="button" class="task-inline-more ds-task-more${className ? ' ' + className : ''}" data-${dataName(attr)}="${esc(id)}" aria-label="${esc(name || '(제목 없음)')} 더 보기" aria-haspopup="true" aria-expanded="false" aria-controls="${esc(menuId)}"><span class="more-dots" aria-hidden="true">⋯</span></button>`;
}

// ── 기한 바꾸기(TASK-기한창): 창 주인은 task-due-pick.js 하나이고 할 일 화면(google-tasks.js)도 이 길을 쓴다.
// 눌러야 쓰는 창이라 첫 화면과 함께 받지 않는다: ⋯ 메뉴가 열릴 때 받는다(readyTaskDue).
let duePick = null, dueFlight = null, dueAsk = 0;
const loadDue = () => dueFlight ||= import('./task-due-pick.js').then(m => duePick = m).catch(e => { dueFlight = null; throw e; });
export const readyTaskDue = () => { if (!duePick) loadDue().catch(() => {}); };
export function openTaskDue(anchor, opts) {
  if (duePick) return duePick.openTaskDue(anchor, opts);
  const ask = ++dueAsk;
  loadDue().then(m => { if (ask === dueAsk) m.openTaskDue(anchor, opts); }, () => toast('기한 창을 열지 못했어요. 다시 눌러 주세요.'));
}
export function closeTaskDue(opts = {}) {
  dueAsk++; // 창을 받기 전에 화면을 떠났으면 열지 않는다
  if (duePick) duePick.closeTaskDue(opts); else void closeBottomSheet(opts);
}

// 할 일 메뉴의 항목·차례는 여기 하나([할 일] 화면도 씀, RC1-01). files 'wait' = 답 전 흐린 자리, mine = 그 화면만의 항목 [key, 이름, 위험].
export const taskMenuItems = ({done = false, late = false, files = false, mine = []} = {}) => [
  ...(done ? [['reopen', '다시 할 일로']] : [...(late ? [['today', '오늘로']] : []), ['tomorrow', '내일로'], ['due', '기한 바꾸기']]),
  ['edit', '수정'], ...(files ? [['files', '파일 붙이기', false, files === 'wait']] : []), ...mine, ['delete', '삭제', true]];
export const taskIsLate = task => { const due = task ? dueDay(task) : ''; return !!due && due < todayDueKey(); };
// One screen's line handling. Options:
//   menuId, historyKey, parent  the anchored menu (one per screen; by default it sits in the open dialog the line is in, else the page)
//   menuAttr                    the screen's dataset name on its ⋯ (e.g. 'journalTaskMenu')
//   find(id, el)                the task as the screen holds it (el = the pressed circle or ⋯)
//   extras(task, el)            the screen's own menu items: [{key, label, danger, run}]
//   edit(id, task, el)          open the editor the screen's way (default: KPTUGoogleTasks.openEditor)
//   begin(id) / end(id)         around every save (the screen may redraw busy lines or ignore its own change event)
//   apply(id, done, original)   draw the new completion at once; done === null puts the original back after a failure; screens whose list is
//                               drawn by google-tasks.js itself (home, linked lists) leave it out
//   saved(id, task)             the due date was saved (called at once with the new due, and again with the server's task); removed(id) the task was deleted (at once)
//   restored(id, task)          the server refused 기한 바꾸기·지우기: put the task back as it was (요청 3885: 화면이 먼저 바뀌므로 되돌릴 길이 필요)
//   reopenedText(task)          the toast after ⋯ [다시 할 일로]
export function createTaskInline({menuId, historyKey, parent = dialogOf, menuAttr, find, extras = () => [], edit, begin, end, apply, saved, removed, restored,
  reopenedText = () => '다시 할 일로 돌려놨어요.'} = {}) {
  // Saves under way per task (a count: the circle may be pressed again while the first toggle is still saving — toggleTask keeps
  // only the last wish — but 내일로·기한 바꾸기·지우기 wait until nothing is being saved for that task).
  const busy = new Map();
  const look = (id, el) => find(id, el) || null;
  const base = (id, task) => tasksApi()?.taskState?.(id)?.task || task;
  const start = id => { busy.set(id, (busy.get(id) || 0) + 1); begin?.(id); };
  const stop = id => { const n = (busy.get(id) || 1) - 1; if (n) busy.set(id, n); else busy.delete(id); end?.(id); };
  // 앱을 켜자마자 눌러 할 일 프로그램이 아직 안 왔으면 받아서 이어 한다(전에는 '잠시 뒤 다시 눌러 주세요'로 첫 누름을 버렸다). 끝내 못 받으면 그때만 알린다.
  const ready = async () => { if (!tasksApi()?.toggleTask) await window.KPTUViewLoader?.load?.('tasks'); if (!tasksApi()?.toggleTask) throw new Error('tasks'); return tasksApi(); };
  const missing = '할 일 기능을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.';
  async function setDone(id, done, {el = null, undo = true, viaMenu = false} = {}) {
    const task = look(id, el);
    if (!task) return;
    const owner = ownerNow(), name = shortName(task.title);
    if (done) noteChecked(id); else noteUnchecked(id); // UI-누름움직임: 바로 다시 그려지는 줄(apply)도 체크 움직임을 받게 먼저 적는다
    start(id); apply?.(id, done, task);
    let result, api = null;
    try { api = await ready(); result = await api.toggleTask({...base(id, task), status:done ? 'needsAction' : 'completed'}); } catch { result = {ok:false, message:api ? '' : missing}; }
    finally { stop(id); }
    if (owner !== ownerNow()) return;
    if (result?.ok !== true) {
      apply?.(id, null, task);
      toast(result?.message || (done ? '완료를 저장하지 못해 되돌렸어요.' : '다시 할 일로 돌리지 못했어요.'));
      return;
    }
    // Pressed again meanwhile (the other way): no notice for a change that is no longer what the line shows.
    const now = look(id, el);
    if (now && (now.status === 'completed') !== done) return true;
    if (done && undo) {
      offerUndoNotice({text:`'${name}'${objectParticle(name)} 끝냈어요.`, onUndo:async () => {
        const again = look(id, el);
        if (owner !== ownerNow() || !again || again.status !== 'completed') return {status:'stale'};
        const ok = await setDone(id, false, {el, undo:false});
        return ok ? {status:'restored', message:'다시 할 일로 돌려놨어요.'} : {status:'failed', message:'되돌리지 못했어요.'};
      }});
    } else if (!done && viaMenu) toast(reopenedText(task));
    return true;
  }
  async function moveDue(id, day, el = null) {
    const task = look(id, el), api = tasksApi();
    if (!task || busy.has(id) || day === dueDay(task)) return;
    const owner = ownerNow(), name = shortName(task.title), original = {...task};
    const guess = {...base(id, task), due: day ? `${day}T00:00:00.000Z` : null};
    start(id);
    let next = null;
    try {
      // 누르면 줄이 곧바로 새 기한 자리로 가고, 서버 저장은 뒤에서 한다(거절하면 줄이 돌아오고 '저장하지 못했어요 [다시 시도]').
      const out = await quickAct({key:`task-due:${id}`, fail:'기한을 바꾸지 못했어요',
        apply:() => saved?.(id, guess), revert:() => (restored || saved)?.(id, original),
        send:async () => {
          const t = await moveTaskToDay(base(id, task), day, window.KPTURuntime);
          if (owner !== ownerNow()) return;
          next = t; saved?.(id, t);
          // The task screen's copy, the linked lists and every listening screen follow (google-tasks.js taskSaved).
          if (api?.taskSaved) api.taskSaved(t); else window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'));
        }});
      if (!out.ok || !next || owner !== ownerNow()) return;
      toast(!day ? `'${name}' 기한을 없앴어요.` : day === todayDueKey() ? `'${name}' 기한을 오늘로 옮겼어요.` : day === tomorrowKey() ? `'${name}' 기한을 내일로 옮겼어요.` : `'${name}' 기한을 ${shortDay(day)}로 바꿨어요.`);
    } finally { stop(id); }
  }
  async function remove(id, el = null) {
    const task = look(id, el);
    if (!task || busy.has(id)) return;
    const asker = ownerNow();
    if (!(await askConfirm(el?.isConnected ? el : document.activeElement, {text: '이 Google 할 일을 삭제할까요?', ok: '삭제', danger: true}))) return;
    if (busy.has(id) || asker !== ownerNow()) return;
    const owner = ownerNow(), original = {...task};
    start(id);
    let done = false;
    try {
      // 확인을 누르면 줄이 곧바로 빠지고, 서버 삭제는 뒤에서 한다(거절하면 줄이 돌아오고 '저장하지 못했어요 [다시 시도]').
      const out = await quickAct({key:`task-del:${id}`, fail:'할 일을 삭제하지 못했어요',
        apply:() => removed?.(id, original), revert:() => restored?.(id, original),
        send:async () => { const r = await (await ready()).deleteTask(base(id, task)); if (r?.ok !== true) throw new Error(r?.message || 'delete failed'); done = owner === ownerNow(); }});
      if (out.ok && done) toast('할 일을 삭제했어요.');
    } finally { stop(id); }
  }
  function openEditor(id, el = null) {
    const task = look(id, el);
    if (!task) return;
    if (edit) return void edit(id, task, el);
    void ready().then(api => api.openEditor(base(id, task)), () => toast(missing));
  }
  function chooseDue(id, anchor) {
    const task = look(id, anchor);
    if (!task || !anchor?.isConnected) return;
    openTaskDue(anchor, {name:shortName(task.title), value:dueDay(task), onPick:day => void moveDue(id, day, anchor)});
  }
  // S51-27: openMenu(줄, {id, at}) = ⋯가 없는 줄(달력 칸 안 할 일 막대)을 PC 우클릭한 자리에 같은 메뉴로 연다.
  let menu = null, menuExtras = new Map(), attachAsked = false;
  // 앱을 막 연 때는 할 일 모듈이 아직 없을 수 있다: 흐린 [파일 붙이기] 자리를 먼저 두고, 모듈이 오면 다시 그린다(없는 것으로 굳지 않게).
  const canAttach = id => {
    const api = tasksApi(), again = () => menu?.refresh();
    if (api?.canAttach) return api.canAttach(id, again);
    if (attachAsked) return false;
    attachAsked = true;
    void ready().then(again, again);
    return 'wait';
  };
  const menuIds = new WeakMap();
  function openMenu(trigger, {id = '', at = null} = {}) {
    if (id) menuIds.set(trigger, id);
    attachAsked = false;
    readyTaskDue();
    menu ||= createAnchoredMenu({id:menuId, className:'task-inline-menu', label:'할 일 관리', historyKey, parent, key:t => menuIds.get(t) || t.dataset[menuAttr],
      render:id => {
        const active = menu?.active?.trigger || document.querySelector(`[data-${dataName(menuAttr)}="${CSS.escape(id)}"]`);
        const task = look(id, active), done = task?.status === 'completed';
        const own = task ? extras(task, active) || [] : [];
        menuExtras = new Map(own.map(x => [x.key, x]));
        // HOME-기한지남펼침: 기한이 오늘보다 앞인 할 일에만 맨 위 [오늘로](기한 오늘이거나 없으면 없음).
        const files = task ? canAttach(task.id) : false;
        return taskMenuItems({done, late:taskIsLate(task), files, mine:own.map(x => ['x:' + x.key, x.label, x.danger])})
          .map(([action, text, danger, off]) => `<button type="button" data-task-inline-action="${esc(action)}"${danger ? ' class="task-inline-danger"' : ''}${off ? ' disabled' : ''}>${esc(text)}</button>`).join('');
      },
      onAction:(button, active) => {
        const id = active.id, action = button.dataset.taskInlineAction, el = active.trigger;
        if (action === 'today') return void moveDue(id, todayDueKey(), el);
        if (action === 'tomorrow') return void moveDue(id, tomorrowKey(), el);
        if (action === 'due') return chooseDue(id, el);
        if (action === 'edit') return openEditor(id, el);
        if (action === 'files') { const task = look(id, el); return void (task && tasksApi()?.attachFiles?.(base(id, task))); }
        if (action === 'delete') return void remove(id, el);
        if (action === 'reopen') return void setDone(id, false, {el, undo:false, viaMenu:true});
        if (action?.startsWith('x:')) return void menuExtras.get(action.slice(2))?.run?.();
      }});
    menu.open(trigger, {at});
  }
  // MENU-자리나머지: 줄을 그리는 화면(일지 할 일 칸·달력·연결 할 일)이 다시 그린 뒤 열린 메뉴를 같은 할 일의 새 칸에 붙인다(anchored-menu keepMenus에 넘김).
  // 메뉴 주인 id는 칸 기준(menuIds)이라 새 칸에도 같은 id를 적어 둔다(우클릭으로 연 ⋯ 없는 칸도 같은 할 일로 남게).
  const menuFollower = {
    get active() { return menu?.active || null; },
    follow(find) {
      const a = menu?.active; if (!a || a.trigger.isConnected) return;
      menu.follow((id, old) => { const next = find(id, old); if (next) menuIds.set(next, id); return next; });
    }
  };
  return {
    menuFollower,
    // The circle: a pending line completes (with [되돌리기]), a finished one reopens.
    toggle:(id, el = null) => { const task = look(id, el); if (task) return setDone(id, task.status !== 'completed', {el}); },
    complete:(id, el = null) => setDone(id, true, {el}),
    openMenu, moveDue, remove, edit:openEditor,
    isBusy:id => busy.has(id),
    close:() => { menu?.close(); closeTaskDue({focus:false}); },
  };
}
