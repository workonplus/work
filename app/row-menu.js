// S51-22 공용 줄 메뉴(요청함 11/06 19:51): 나무·목록 줄 오른쪽 ⋯를 누르면 화면은 그대로 두고 그 자리에서 작은 메뉴를 연다.
// S51-31 UI-⋯작은메뉴(요청함 11/06 23:28, 시안 docs/design/mockups/more-menu-and-fold-chevron.html ②): 폰·폴드·PC 모두 같은 작은 상자.
// 누른 ⋯ 바로 아래(모자라면 위), 그 줄은 가리지 않고 연보라(선택 색)로 표시, 아래 바 위. 폭 약 180px·줄 34px·작은 선 아이콘 + 글자 13px.
// 뒤로가기 한 번 = 닫힘, Esc, 바깥 누름(공용 anchored-menu). 항목 목록·순서는 부르는 화면이 정한다(그 화면의 기존 기능 그대로).
// 항목: sep:true = 그 위에 가는 선(묶음 나눔), last:true = 맨 아래 한 줄(휴지통·삭제 — 빨강, 묻기는 부르는 쪽). icon은 id로 고르고(ROW_MENU_ICON), 따로 주면 그것.
// off(S53-10 메뉴 모양 통일): 지금은 할 수 없는 항목 — 빼지 않고 흐리게(aria-disabled), 누르면 run이 불려 부르는 쪽이 이유·할 일 한 줄을 보인다.
// S51-27 UI-PC우클릭(시안 docs/design/mockups/pc-rightclick-menu.html): PC 우클릭·Shift+F10·메뉴 키도 이 부품을 누른 자리에 연다(at).
import {createAnchoredMenu, liveTrigger} from './anchored-menu.js';
import {mouseOnly} from './input-kind.mjs';
// MN4(V91-MU1): 하위 창을 여는 항목(popup)의 글자는 늘 '…'로 끝난다 — 화면마다 '›'·'…'·없음이 섞이던 것을 그리는 곳 하나에서 맞춘다.
import {subLabel} from './menu-words.mjs';
// S67-41: 모양(od-link.css)은 공용 부품 표(part-styles.js). 이 모듈은 첫 화면 준비 사슬(topbar-actions.js)에 있어 맨 위에서 기다리지 않고,
// 여는 함수가 아직 없을 때만 붙을 때까지 기다린 뒤 연다(홈처럼 화면 목록에 없는 곳에서도 꾸밈 있는 메뉴).
import {partStyles, partStylesReady} from './part-styles.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let ctx = null, menu = null, owner = null;
// 16px 선 아이콘(글자 색을 따름 — 휴지통은 빨강). 경로만 두고 그리는 곳은 rowMenuHtml 하나.
const PEN = 'M3 13l1-3 7-7 2 2-7 7z', BIN = 'M3 4h10M6 4V2.5h4V4M4.5 4l.7 9h5.6l.7-9', CAL = 'M3 4h10v9H3zM3 7h10M6 2.5v3M10 2.5v3';
const STAR = 'M8 2.5l1.7 3.5 3.8.5-2.8 2.6.7 3.8L8 11l-3.4 1.9.7-3.8L2.5 6.5l3.8-.5z';
const SHELF = 'M3 3h3v10H3zM7 3h3v10H7zM11 4.5l2-.5 1.5 8.5-2 .5z'; // 자료실(책꽂이)
export const ROW_MENU_ICON = Object.freeze({
  open: 'M6.5 3H3v10h10V9.5M9 3h4v4M13 3L7.5 8.5', only: 'M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3', mkdir: 'M8 3.5v9M3.5 8h9',
  upload: 'M8 11V3M5 6l3-3 3 3M3 13h10', copy: 'M5 5h8v8H5zM3 10V3h7', move: 'M2 8h10M9 5l3 3-3 3',
  tocloud: 'M4.5 12.5h7a2.5 2.5 0 0 0 .4-5A3.6 3.6 0 0 0 5 6.6a3 3 0 0 0-.5 5.9z', rename: PEN, edit: PEN,
  star: STAR, unstar: STAR, color: 'M8 3a5 5 0 1 0 0 10 5 5 0 1 0 0-10zM8 6.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3z',
  up: 'M8 13V3M4 7l4-4 4 4', down: 'M8 3v10M4 9l4 4 4-4', trash: BIN, delete: BIN,
  orgs: 'M7 9l2-2M5.5 7.5l-1.3 1.3a2 2 0 0 0 2.9 2.9l1.3-1.3M10.5 8.5l1.3-1.3a2 2 0 0 0-2.9-2.9L7.6 5.6', report: 'M4 2.5h8v11H4zM6 6h4M6 8.5h4M6 11h2',
  tolib: SHELF, libview: SHELF, event: CAL, day: CAL, task: 'M3 3h10v10H3zM5.5 8l2 2 3-4',
  zip: 'M8 2.5v7M5 6.5l3 3 3-3M3 11.5v2h10v-2', // 여러 개 받기(S52-44 ⑤, 받기 화살표)
  hide: 'M2 8s2.3-4 6-4 6 4 6 4-2.3 4-6 4-6-4-6-4zM8 6.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3zM3 13l10-10', // 숨기기(S59-20: 왼쪽 메뉴 우클릭 [숨기기]가 그림 없는 빈 자리였다 — 눈 + 사선)
  path: 'M7 9l2-2M5.5 7.5l-1.3 1.3a2 2 0 0 0 2.9 2.9l1.3-1.3M10.5 8.5l1.3-1.3a2 2 0 0 0-2.9-2.9L7.6 5.6' // 경로 복사(S52-43 ③, 사슬)
});
const icoHtml = d => `<svg class="row-menu-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${d ? `<path d="${esc(d)}"/>` : ''}</svg>`;
// 어느 줄의 메뉴인지: 우클릭(at)은 누른 칸·줄 자체, ⋯는 그 ⋯가 든 줄(.ft-row 등, 화면이 data-row-menu-row로 정할 수도 있음).
const ROW = '[data-row-menu-row],.ft-row,[role="row"],tr';
const rowOf = trigger => trigger?.closest?.(ROW) || trigger || null;
function mark(el) {
  if (owner === el) return;
  owner?.classList.remove('row-menu-owner');
  owner = el || null;
  owner?.classList.add('row-menu-owner');
}

// info(S73-121): 머리 아래 작은 회색 한 줄(파일 줄의 위치 · 크기 · 바뀐 날). 머리 글자와 같은 모양.
export function rowMenuHtml({title = '', info = '', items = [], note = ''} = {}) {
  const list = (items || []).filter(Boolean), icons = list.some(it => it.icon || ROW_MENU_ICON[it.id]);
  return (title ? `<p class="row-menu-title">${esc(title)}</p>` : '')
    + (info ? `<p class="row-menu-title row-menu-info">${esc(info)}</p>` : '')
    + list.map((it, i) => {
      const cls = [it.last ? 'row-menu-last' : '', it.sep && i && !it.last ? 'row-menu-sep' : '', it.off ? 'row-menu-off' : ''].filter(Boolean).join(' ');
      return `<button type="button" data-row-item="${esc(it.id)}"${cls ? ` class="${cls}"` : ''}${it.disabled ? ' disabled' : ''}${it.off ? ' aria-disabled="true"' : ''}${it.popup ? ' aria-haspopup="true"' : ''}>`
        + `${icons ? icoHtml(it.icon || ROW_MENU_ICON[it.id]) : ''}<span>${esc(it.popup ? subLabel(it.label) : it.label)}</span></button>`;
    }).join('')
    + (note ? `<p class="od-link-status">${esc(note)}</p>` : '');
}
function ensure() {
  menu ||= createAnchoredMenu({id: 'rowMenu', className: 'od-link-menu row-menu', label: '줄 메뉴', historyKey: 'kptuRowMenu',
    parent: trigger => trigger.closest('[role="dialog"]') || document.body,
    key: () => ctx?.key || 'row',
    row: trigger => ctx?.row || rowOf(trigger), boxWidth: 180, actDetached: true,
    render: () => rowMenuHtml(ctx || {}),
    onOpen: (trigger, panel) => {
      mark(ctx?.row || rowOf(trigger));
      const name = ctx?.label || ctx?.title;
      panel.setAttribute('aria-label', name ? `${name} 메뉴` : '줄 메뉴');
    },
    onClose: () => { if (!menu?.active) mark(null); },
    onAction: (button, previous) => { const c = ctx; if (c && button.dataset.rowItem) c.run(button.dataset.rowItem, previous?.trigger); }});
  return menu;
}
// trigger: 누른 ⋯(우클릭이면 그 줄·칸), key: 그 줄 이름(같은 ⋯를 다시 누르면 닫힘), items: [{id, label, icon?, sep?, last?, disabled?, off?, popup?}], run(id, trigger),
// at: {x, y} = 누른 자리(appMenuPoint 결과). 없으면 ⋯ 바로 아래. row: 연보라로 표시할 줄(없으면 ⋯가 든 줄, 우클릭이면 누른 칸).
// title: 메뉴 머리 글자(달력 날짜 칸처럼 누른 자리만으로 무엇인지 모를 때만). 줄이 표시되면 이름을 되풀이하지 않는다. 읽기 프로그램용 이름은 늘 붙는다.
export function openRowMenu(trigger, {key = '', title = '', info = '', label = '', items = [], note = '', run, at = null, row = null} = {}) {
  const list = (items || []).filter(Boolean);
  if (!trigger || !list.length || typeof run !== 'function') return false;
  const next = {key: key || 'row', title, info, label, items: list, note, run, row: row || (at ? trigger : null)};
  if (!partStylesReady('row-menu')) {
    // 모양 파일을 받는 동안 줄이 다시 그려졌으면 같은 표시의 새 ⋯에 연다(anchored-menu liveTrigger, STAB-파일나무메뉴). 누른 자리 메뉴는 그대로일 때만.
    void partStyles('row-menu').then(() => { const t = liveTrigger(trigger); if (t && (t === trigger || !at)) { ctx = t === trigger ? next : {...next, row: null}; ensure().open(t, {at}); } });
    return true;
  }
  ctx = next;
  ensure().open(trigger, {at});
  return true;
}
export const rowMenuOpen = () => !!menu?.active;
// FILES-다시그리기메뉴자리: 부르는 화면이 줄을 다시 그린 뒤 열린 줄 메뉴를 새 칸에 붙인다(anchored-menu keepMenus에 넘김).
// 우클릭으로 연 메뉴는 누른 줄 자체가 표시 줄이라 새 칸으로 함께 옮기고, 연보라 표시도 새 줄에 단다.
export const rowMenuFollower = {
  get active() { return menu?.active || null; },
  follow(find) {
    const a = menu?.active; if (!a || a.trigger.isConnected) return;
    const old = a.trigger, wasRow = ctx?.row === old;
    if (ctx?.row && !ctx.row.isConnected) ctx.row = null;
    menu.follow(find);
    const now = menu.active; if (!now || now.trigger === old) return;
    if (wasRow && ctx) ctx.row = now.trigger;
    mark(ctx?.row || rowOf(now.trigger));
  }
};

// S51-27 PC 우클릭 공용 규칙: 앱 메뉴를 열 자리 {x, y}를 돌려주고, 브라우저 기본 메뉴를 그대로 둘 때는 null.
// 기본 메뉴 그대로: 폰 폭(761px 미만, ⋯ 없는 줄의 마우스 우클릭 빼고)·손가락 꾹 누르기, 글자 칸(입력·메모·본문) 안, 글을 골라 둔 때, 마우스 우클릭에 Shift·Ctrl·Alt·Meta.
// 키보드(Shift+F10·메뉴 키)는 마우스 단추가 아니므로(button≠2) 받아서, 포커스 받은 줄(el) 왼쪽 아래에 연다.
// 자료실 고르기 네모 칸(.lu-pick)은 줄 위에 보이지 않게 덮인 줄의 일부라 글 칸이 아니다(공용 context-menu.js와 같은 규칙).
const EDITABLE = 'input:not(.lu-pick),textarea,select,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]';
// rowOnly(S73-137): ⋯를 그리지 않은 줄(마우스 기기)의 메뉴 — 그 줄은 우클릭이 유일한 길이라 좁은 창에서도 연다.
export function appMenuPoint(e, el = e?.target, {rowOnly = false} = {}) {
  if (!e || e.defaultPrevented || e.pointerType === 'touch') return null;
  // UI-PC줄⋯없앰(S73-137): ⋯를 그리지 않은 줄(rowOnly)은 마우스 기기면 좁은 창에서도 앱 메뉴 — 우클릭이 그 줄 메뉴의 길이다.
  // PCM3: 고르기 막대 [메뉴](select-bar.js)가 보낸 우클릭은 폭·입력 방식과 상관없이 그 줄 메뉴 — 사람이 앱 단추로 연 메뉴다.
  if (!e.kptuBarMenu && !window.matchMedia('(min-width:761px)').matches && !(rowOnly && mouseOnly())) return null;
  const target = e.target instanceof Element ? e.target : null;
  if (!target || target.closest(EDITABLE)) return null;
  const keyboard = e.button !== 2;
  if (!keyboard && (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)) return null;
  const selection = window.getSelection?.();
  if (selection && !selection.isCollapsed && selection.toString().trim() !== '') return null;
  if (keyboard || (!e.clientX && !e.clientY)) {
    const r = (el instanceof Element ? el : target).getBoundingClientRect();
    return {x: Math.round(r.left + Math.min(r.width / 2, 24)), y: Math.round(r.top + Math.min(r.height, 28))};
  }
  return {x: e.clientX, y: e.clientY};
}

// PCM2(2026-12-09 사용자 결정 "2번 대신 꾹누르면 우클릭으로 작동 (선택이랑 겹치는 경우 있으면 대안제시)"): 줄 메뉴로 가는 손가락 길 한 곳.
// 손가락으로 줄을 꾹(HOLD_MENU_MS, HOLD_MENU_PX 안에서 움직이지 않고) 누른 뒤 손을 떼면 우클릭과 같은 메뉴를 누른 자리에 연다(짧은 진동,
// 뗄 때 따라오는 누름은 삼킴, 그 줄 위 기기 기본 꾹 누르기 메뉴는 막음). 꾹 누른 뒤 움직이면 메뉴 없음(밀기·굴리기가 맡는다).
// 선례(feed-hold.js 통화·텔레그램 줄, cell-menu.js 표 칸)와 같은 값. 꾹 누르기가 이미 고르기·끌기(P4·C6)인 줄에는 붙이지 않는다 —
// 그런 줄은 고른 뒤 고르기 막대 [메뉴](select-bar.js bindSelectBarMenu, PCM3)가 같은 메뉴를 연다.
// 같이 마우스 우클릭·Shift+F10·메뉴 키(appMenuPoint rowOnly)도 받는다 — ⋯를 그리지 않은 줄(넓은 화면)의 메뉴 길이라 공용 context-menu.js
// (줄 안 ⋯를 눌러 여는 방식)에 기대지 않는다.
// root: 줄들을 담은 칸, item: 줄 선택자, open(row, at): 그 줄 메뉴를 at={x,y}에 연다(⋯를 누른 것과 같은 메뉴), skip: 꾹 누르기를 받지 않을 곳.
export const HOLD_MENU_MS = 500, HOLD_MENU_PX = 10;
// rightClick:false = 우클릭은 그 화면이 이미 받는다(꾹 누르기만 더함 — 기기 기본 꾹 누르기 메뉴 막기는 그대로).
export function bindRowMenuInput(root, {item, open, skip = '', enabled = () => true, rightClick = true} = {}) {
  if (!root || !item || typeof open !== 'function') return () => {};
  const rowAt = t => { const el = t instanceof Element ? t.closest(item) : null; return el && root.contains(el) && enabled(el) && !(skip && t.closest(skip)) ? el : null; };
  let hold = null, swallow = false;
  // 누르는 사이 화면이 그 줄을 다시 그렸으면(늦게 온 자료) 누른 자리의 새 줄로 연다.
  const fire = h => { const el = h.el.isConnected ? h.el : rowAt(document.elementFromPoint(h.x, h.y)); if (el) open(el, {x: h.x, y: h.y + 4}); };
  const down = e => {
    swallow = false;
    if (e.pointerType !== 'touch' || !e.isPrimary) { clearTimeout(hold?.timer); hold = null; return; }
    const target = e.target instanceof Element ? e.target : null, el = target && !target.closest(EDITABLE) ? rowAt(target) : null;
    clearTimeout(hold?.timer); hold = null;
    if (!el) return;
    const h = {id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, el, held: false};
    h.timer = setTimeout(() => { if (hold !== h) return; h.held = true; swallow = true; try { navigator.vibrate?.(10); } catch { /* 진동 없음 */ } }, HOLD_MENU_MS);
    hold = h;
  };
  const end = e => {
    const h = hold; if (!h || e.pointerId !== h.id) return;
    if (e.type === 'pointermove' && Math.hypot(e.clientX - h.x, e.clientY - h.y) < HOLD_MENU_PX) return;
    clearTimeout(h.timer); hold = null;
    if (e.type === 'pointermove') { swallow = false; return; } // 꾹 누른 뒤 움직임 = 메뉴 없음
    // 누른 시간은 누른 시각과 뗀 시각으로 정한다(feed-hold.js·event-open.js·photos.js와 같은 규칙): 화면이 바쁘면 밀린 0.5초 예약보다 손 뗌이 먼저
    // 처리돼, 0.5초 넘게 눌러도 메뉴가 안 열리고 뒤따르는 누름이 줄의 다른 일(옷 고르기 등)을 했다(옷장 코디에서 뒤로 간 직후의 화면 시험 흔들림).
    if (e.type === 'pointerup' && !h.held && e.timeStamp - h.t >= HOLD_MENU_MS) h.held = swallow = true;
    // 손을 뗄 때만 연다(feed-hold.js와 같다 — 그 줄의 기기 기본 꾹 누르기 메뉴는 아래 contextmenu에서 막아 손가락을 거두지 않는다).
    if (e.type === 'pointerup' && h.held) fire(h); else if (e.type === 'pointercancel') swallow = false;
  };
  const context = e => {
    const target = e.target instanceof Element ? e.target : null, el = target && rowAt(target);
    if (!el) return;
    if (e.pointerType === 'touch') { e.preventDefault(); return; } // 꾹 누르기는 위 손가락 길이 맡는다(기기 기본 메뉴 막음)
    if (!rightClick) return;
    const at = appMenuPoint(e, el, {rowOnly: true});
    if (!at) return;
    e.preventDefault();
    open(el, at);
  };
  // 손을 뗀 뒤 따라오는 누름 하나를 삼킨다. 손을 떼며 연 것이 화면을 덮는 창(고르기 창)이면 그 누름은 줄이 아니라 창에 떨어져 창을 바로 닫거나 그 자리 항목을 골랐다
  // (잊지 말기 가족 줄 [보낼 곳] 창) — 그래서 떨어진 곳을 가리지 않는다. 다음에 새로 누르면(pointerdown, 화면 어디든) 풀리고, 키보드로 누른 것(detail 0)은 삼키지 않는다.
  const click = e => { if (swallow && e.detail > 0) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } };
  const fresh = () => { swallow = false; };
  root.addEventListener('pointerdown', down);
  for (const t of ['pointermove', 'pointerup', 'pointercancel']) root.addEventListener(t, end);
  root.addEventListener('contextmenu', context);
  window.addEventListener('click', click, true);
  window.addEventListener('pointerdown', fresh, true);
  return () => {
    root.removeEventListener('pointerdown', down);
    for (const t of ['pointermove', 'pointerup', 'pointercancel']) root.removeEventListener(t, end);
    root.removeEventListener('contextmenu', context);
    window.removeEventListener('click', click, true);
    window.removeEventListener('pointerdown', fresh, true);
  };
}
