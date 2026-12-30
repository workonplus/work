// TASK-기한창(2026-11-29 사용자 결정 "기한 창 C안", 승인 글 docs/design/approved/due-picker-sheet.md): 할 일 ⋯ [기한 바꾸기] 창 하나.
// 쓰는 곳은 모두 이 파일을 거친다 — task-inline.js(홈·업무일지·연결 할 일·달력 날짜 목록·달력 칸 우클릭)와 google-tasks.js(할 일 화면).
//   1100px 미만(폰·폴드 접음·폴드 펼침): 공용 아래 판(bottom-sheet.js) — 손잡이, 바깥·아래로 밀기·뒤로가기·Esc로 닫힘.
//   1100px 이상(PC): ⋯ 메뉴와 같은 작은 떠 있는 메뉴(anchored-menu.js, .task-inline-menu) — 누른 ⋯ 옆, 화면 밖으로 안 나감.
// 내용(같은 목록): 머리 줄 '기한 · <이름>' / '지금 11.28'(없으면 '없음'), 오늘 · 내일 · 모레 · 다음 주 월요일(줄 오른쪽 실제 날짜),
// 가는 줄, [날짜 선택…](기기 날짜 달력) · [기한 없애기](기한이 있을 때만). 한 번 누르면 닫고 onPick(day)만 부른다
// ('' = 기한 없음). 저장·알림·되돌리기는 부른 쪽(task-inline.js moveDue, google-tasks.js pickTaskDue)이 지금 길 그대로 한다.
// 줄 글자·날짜는 task-due.mjs duePickRows 한 곳. 창을 열 때 줄 수는 처음부터 끝까지 같다(늦게 덧붙이는 줄 없음).
import {createAnchoredMenu, liveTrigger} from './anchored-menu.js';
import {openBottomSheet, closeBottomSheet, sheetWide} from './bottom-sheet.js';
import {duePickRows, monthDay} from './task-due.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const dialogOf = el => el?.closest?.('.modal[aria-modal="true"]:not(.hidden)') || document.body;
const CALENDAR_ICON = '<svg class="task-due-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';

// 목록 HTML(폰 판·PC 메뉴 공통).
export function duePickHtml({name = '', value = ''} = {}) {
  const rows = duePickRows(value);
  const row = r => `<button type="button" class="row-act task-due-row" data-task-due-pick="${r.key}" data-task-due-day="${esc(r.day)}"${r.current ? ' aria-current="date"' : ''} aria-label="${esc(`${r.label} ${r.date}${r.current ? ', 지금 기한' : ''}`)}"><span class="task-due-row-name">${esc(r.label)}</span><span class="task-due-row-date">${esc(r.date)}</span></button>`;
  return `<div class="task-due-head"><span class="task-due-head-name">기한 · ${esc(name)}</span><span class="task-due-head-now">${value ? `지금 ${esc(monthDay(value))}` : '없음'}</span></div>`
    + rows.map(row).join('')
    + '<div class="task-due-line" role="separator"></div>'
    + `<button type="button" class="row-act task-due-row task-due-calendar" data-task-due-pick="pick">${CALENDAR_ICON}<span class="task-due-row-name">날짜 선택…</span></button>`
    + (value ? '<button type="button" class="row-act task-due-row task-due-clear" data-task-due-pick="clear"><span class="task-due-row-name">기한 없애기</span></button>' : '');
}

let ctx = null, menu = null, sheet = null, native = null;
function dropNative() { native?.remove(); native = null; }
// [날짜 선택…]: 기기 날짜 달력. 보이지 않는 날짜 칸 하나를 누른 ⋯ 자리에 두고 showPicker로 연다(정리함 할 일 만들기와 같은 방식).
// 고르면(change) onPick, 달력을 그냥 닫으면(cancel) 아무것도 하지 않는다.
function pickNative(anchor, {name, value, onPick}) {
  dropNative();
  anchor = liveTrigger(anchor); // 창이 떠 있는 동안 다시 그려졌으면 같은 단추의 새 칸 옆에
  const input = document.createElement('input');
  input.type = 'date'; input.tabIndex = -1; input.className = 'task-due-native'; input.value = value || '';
  input.setAttribute('aria-label', `${name} 새 기한`); input.dataset.taskDueNative = '';
  const r = anchor?.isConnected ? anchor.getBoundingClientRect() : {left:16, bottom:innerHeight / 2};
  input.style.left = Math.max(0, Math.round(r.left)) + 'px'; input.style.top = Math.max(0, Math.round(r.bottom)) + 'px';
  dialogOf(anchor).append(input); native = input;
  input.addEventListener('change', () => { const day = input.value; if (native === input) dropNative(); if (day && day !== value) onPick(day); });
  input.addEventListener('cancel', () => { if (native === input) dropNative(); });
  try { input.showPicker(); } catch { input.focus({preventScroll:true}); input.click(); }
}
function act(button, open) {
  const key = button?.dataset.taskDuePick;
  if (!key || !open) return;
  if (key === 'pick') return pickNative(open.anchor, open);
  if (key === 'clear') return open.onPick('');
  const day = button.dataset.taskDueDay;
  if (day && day !== open.value) open.onPick(day);
}

export function openTaskDue(anchor, {name = '', value = '', onPick = () => {}} = {}) {
  // 이슈 5497: 이 창 파일을 받는 동안 화면이 다시 그려지면(앞서 누른 줄의 저장 답 등) 누른 단추가 문서에서 떨어진다. 전에는 그때 말없이 열지 않아
  // '눌렀는데 창이 안 뜸'이 되었다. ⋯ 메뉴와 같은 공용 liveTrigger로 같은 표시(data-*)의 새 단추를 찾아 연다. 줄이 사라졌으면 열지 않는다.
  anchor = liveTrigger(anchor);
  if (!anchor) return;
  closeTaskDue({focus:false});
  const open = ctx = {anchor, name, value, onPick};
  const html = duePickHtml({name, value});
  if (!sheetWide()) {
    let handle = null;
    handle = sheet = openBottomSheet({id:'taskDueSheet', className:'task-due-pick', label:`${name} 기한 바꾸기`, html, host:dialogOf(anchor), trigger:anchor,
      onClick:button => { if (sheet === handle) sheet = null; void handle.close().then(() => act(button, open)); },
      onClose:() => { if (sheet === handle) sheet = null; if (ctx === open) ctx = null; }});
    (handle.panel.querySelector('[aria-current="date"]') || handle.panel.querySelector('button'))?.focus({preventScroll:true});
    return;
  }
  menu ||= createAnchoredMenu({id:'taskDueMenu', className:'task-inline-menu task-due-pick task-due-menu', label:'기한 바꾸기', historyKey:'kptuTaskDueMenu',
    parent:dialogOf, key:() => 'due', boxWidth:240,
    actDetached:true, // 연 뒤 화면이 다시 그려져도 고른 날을 버리지 않는다(저장은 onPick이 할 일 번호로 한다 — 폰 판과 같음)
    render:() => duePickHtml(ctx || {}),
    onAction:button => { const was = ctx; act(button, was); },
    onClose:() => {}});
  anchor.setAttribute('aria-controls', 'taskDueMenu');
  menu.open(anchor);
}
export function closeTaskDue({focus = true} = {}) {
  ctx = null; dropNative();
  if (sheet) { const s = sheet; sheet = null; void s.close({focus}); }
  else void closeBottomSheet({focus});
  if (menu?.active) menu.close(focus ? null : () => {});
}
export const taskDueOpen = () => !!menu?.active || !!document.querySelector('#taskDueSheet[open]');
window.addEventListener('kptu:session-changed', () => closeTaskDue({focus:false}));
