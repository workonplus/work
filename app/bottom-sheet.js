// TASK-기한창(2026-11-29 사용자 결정 "기한 창 C안"): 폰·폴드(1100px 미만)에서 화면 아래에서 올라오는 판 하나(공용). 폭은 --ds-sheet-width까지, 넓으면 가운데.
// 맨 위 작은 손잡이 + 부르는 쪽이 준 내용(html). 닫는 길 네 가지 — 바깥(어두운 바탕) 누르기 · 아래로 밀기 · 뒤로가기 · Esc — 는 모두
// 닫기만 한다(저장 없음). 판은 <dialog>를 showModal로 열어 맨 위 겹에 놓이고, 어두운 바탕이 하단바까지 덮어 그동안 하단바는 눌리지 않는다.
// 판 자체는 하단바(--kptu-mobile-tab-height)·전환 줄(--kptu-switch-dock) 바로 위에서 끝난다(choice-sheet.css와 같은 자리, BUG-내보내기탭이동:
// 판을 탭 위에 겹치면 고른 뒤 같은 자리 두 번째 누름이 탭으로 갔다). 모양은 ui-standard.css .bottom-sheet 절.
// 한 번에 판 하나. 기기에 아무것도 저장하지 않는다.
//   openBottomSheet({id, className, label, html, host, trigger, onClick(button, event), onClose()}) → {panel, close}
//   onClick: 판 안 단추를 누르면 부른다(닫을지는 부르는 쪽이 close로 정한다).
//   onClose({by}): 'back'(뒤로가기) · 'esc' · 'close'(그 밖).
//   dirty(판) → 쓰던 것이 있나: 있으면 닫는 길 모두와 leave()(판의 ✕)가 먼저 묻는다(sheet-written.js). close()는 안 묻는다.
import {SHEET_WIDE_QUERY} from './screen-width.mjs';
import {askConfirm} from './small-notice.js';
const HISTORY_KEY = 'kptuBottomSheet';
// 판을 쓸지 떠 있는 메뉴를 쓸지(06:23 사용자 결정 "ㅇ"): 1100px 미만(폰·폴드 접음·폴드 펼침) = 판, 이상(PC) = 메뉴.
// 기준 숫자는 공용 폭 판정 screen-width.mjs 한 곳. 앱 틀의 761px 기준(anchored-popup.js isWide)과 다르다 — 폴드 펼침에서도 판을 쓰라는 결정.
export const sheetWide = () => window.matchMedia(SHEET_WIDE_QUERY).matches;
const SWIPE_CLOSE = 56, SWIPE_START = 6;
let open = null, seq = 0;

// 큰 창이 하단바를 덮고 있나(BS7).
function barCovered() {
  const bar = document.querySelector('.mobile-tabs'), r = bar?.getBoundingClientRect();
  if (!r?.height) return false;
  return !bar.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
}
export const askDrop = anchor => askConfirm(anchor, {text: '쓰던 내용을 저장하지 않고 닫을까요?', ok: '닫기', cancel: '머물기', danger: true});
export const bottomSheetOpen = () => !!open;
export function closeBottomSheet(opts) { return open ? open.close(opts) : Promise.resolve(); }

export function openBottomSheet({id = 'bottomSheet', className = '', label = '', html = '', host = document.body, trigger = null, onClick = () => {}, onClose = () => {}, dirty = null} = {}) {
  // 이미 열린 판이 있으면 그 뒤로가기 칸을 이어 쓴다(닫으며 history.back()을 부르면 새 판의 칸이 지워진다).
  const reuse = !!open && history.state?.[HISTORY_KEY] === open.token;
  if (open) void open.close({focus:false, fromBack:true});
  const covered = barCovered(), panel = document.createElement('dialog');
  panel.id = id; panel.className = 'bottom-sheet' + (className ? ' ' + className : '') + (covered ? ' is-bar-covered' : '');
  if (label) panel.setAttribute('aria-label', label);
  panel.innerHTML = `<div class="bottom-sheet-handle" aria-hidden="true"></div><div class="bottom-sheet-body">${html}</div>`;
  host.append(panel);
  const token = `${id}-${++seq}`;
  let done = false;
  function close({focus = true, fromBack = false, by = 'close'} = {}) {
    if (done) return Promise.resolve();
    done = true; if (open?.panel === panel) open = null;
    watch?.disconnect();
    window.removeEventListener('popstate', onPop, true);
    try { panel.close(); } catch { /* already closed */ }
    panel.remove();
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    return new Promise(resolve => {
      const finish = () => queueMicrotask(() => { if (focus && trigger?.isConnected) trigger.focus({preventScroll:true}); onClose({by}); resolve(); });
      if (!fromBack && history.state?.[HISTORY_KEY] === token) { window.addEventListener('popstate', finish, {once:true}); history.back(); }
      else finish();
    });
  }
  let asking = false, skip = false;
  const need = () => !done && !!dirty?.(panel);
  queueMicrotask(need);
  async function leave(by = 'close') {
    if (done || asking) return;
    if (need()) {
      asking = true; let yes = false; const at = document.activeElement;
      try { yes = await askDrop(at !== panel && panel.contains(at) ? at : panel.querySelector('button') || panel); } finally { asking = false; }
      if (!yes) return;
    }
    await close({by});
  }
  function onPop(event) {
    if (event.state?.[HISTORY_KEY] === token) return;
    if (!need()) { void close({fromBack:true, focus:false, by:'back'}); return; }
    history.pushState({...event.state, [HISTORY_KEY]:token}, '', location.href); // 묻는 동안 판의 기록 칸
    queueMicrotask(() => void leave('back'));
  }
  // Esc(dialog의 cancel) — 다른 겹(열린 창)의 Esc 처리로 번지지 않게 여기서 멈춘다.
  panel.addEventListener('cancel', event => { event.preventDefault(); void leave('esc'); });
  // 브라우저가 바로 닫은 때(안드로이드 뒤로가기 거듭): 쓰던 것이 있으면 다시 펴고 묻는다.
  panel.addEventListener('close', () => { if (done) return; if (need()) panel.showModal(); void leave('esc'); });
  panel.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); event.stopPropagation(); void leave('esc'); } });
  // 아래로 밀기: 짧은 판(안 넘침)은 판 어디서든, 넘치는 판(is-scroll)은 손잡이에서 — 그리고 판 안 스크롤이 맨 위일 때 아래로 당기는 손가락(BS5).
  // 손가락(마우스)으로 아래로 끌면 판이 따라 내려오고, 56px 넘게 내리고 떼면 닫힌다. 덜 내리면 제자리.
  // 끌었으면 그 누름의 click은 단추로 가지 않는다(밀다가 줄이 눌리지 않게).
  // 판 자신이 받은 누름은 두 가지다: 어두운 바탕(판 상자 밖) 또는 판 안 여백·줄 사이(판 상자 안). 바탕은 밀기가 아니고(누르면 닫힘),
  // 판 안 여백은 밀기다 — 전에는 여백·줄 사이에서 민 것을 버려 판이 그대로 남았다(STAB-흔들림 3654: 판이 자리를 잡는 사이 잰 줄 자리가 여백에 떨어짐).
  const inBox = event => { const r = panel.getBoundingClientRect(); return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom; };
  let drag = null, swallow = false;
  // 판 끌기 모양 한 곳: 따라 내려가기·떼면 닫기 또는 제자리(손잡이·짧은 판의 포인터 길과 넘치는 판 안의 손가락 길이 같이 쓴다).
  const dragTo = dy => { panel.classList.add('is-dragging'); panel.style.transform = `translateY(${dy}px)`; };
  const dragEnd = (dy, release) => {
    panel.classList.remove('is-dragging'); panel.style.transform = '';
    swallow = true; setTimeout(() => { swallow = false; }, 0);
    if (release && dy >= SWIPE_CLOSE) void leave();
  };
  panel.addEventListener('pointerdown', event => {
    skip = asking; // 물음을 닫은 바깥 누름이 이어서 판까지 닫지 않게
    if (event.button !== 0 || (event.target === panel && !inBox(event))) return;
    if (panel.classList.contains('is-scroll') && !event.target.closest?.('.bottom-sheet-handle')) return;
    drag = {id:event.pointerId, y:event.clientY, dy:0, moved:false};
  });
  panel.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.dy = Math.max(0, event.clientY - drag.y);
    if (!drag.moved && drag.dy > SWIPE_START) { drag.moved = true; try { panel.setPointerCapture(event.pointerId); } catch { /* pointer gone */ } }
    if (drag.moved) dragTo(drag.dy);
  });
  const endDrag = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const {moved, dy} = drag; drag = null;
    if (moved) dragEnd(dy, event.type === 'pointerup'); else { panel.classList.remove('is-dragging'); panel.style.transform = ''; }
  };
  panel.addEventListener('pointerup', endDrag); panel.addEventListener('pointercancel', endDrag);
  // 넘치는 판 안의 손가락 당기기(BS5, 사용자 결정 2026-12-15): 브라우저가 세로 스크롤을 맡으면 포인터 이벤트는 끊기므로(pointercancel) 터치 이벤트로 본다.
  // ① 판 안 스크롤이 맨 위(scrollTop 0)에서 새로 손대 아래로 당기면 첫 움직임에서 스크롤을 막고 판을 끈다.
  // ② 위로 스크롤하던 손가락이 맨 위에 닿은 뒤 계속 아래로 가면 그 자리부터 판을 끈다(스크롤은 overscroll-behavior:contain이라 더 가지 않는다).
  // 맨 위가 아니면 스크롤만, 옆으로 먼저 움직인 손가락(가로 막대 줄·탭 넘기기)은 판을 움직이지 않는다. 판 안에 또 세로로 스크롤 중인 칸이 있으면 그 칸이 먼저다.
  let pull = null;
  const innerScrolled = target => {
    for (let el = target; el && el !== panel; el = el.parentElement) {
      if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return true;
    }
    return false;
  };
  panel.addEventListener('touchstart', event => {
    pull = null;
    if (event.touches.length !== 1 || !panel.classList.contains('is-scroll') || event.target.closest?.('.bottom-sheet-handle')) return;
    const t = event.touches[0];
    pull = {x:t.clientX, y:t.clientY, lastY:t.clientY, way:'', from:0, dy:0, target:event.target};
  }, {passive:true});
  panel.addEventListener('touchmove', event => {
    if (!pull) return;
    if (event.touches.length !== 1) { if (pull.way === 'sheet') dragEnd(0, false); pull = null; return; }
    const t = event.touches[0], down = t.clientY > pull.lastY;
    pull.lastY = t.clientY;
    if (!pull.way) {
      const ax = Math.abs(t.clientX - pull.x), ay = Math.abs(t.clientY - pull.y);
      if (ax < 2 && ay < 2) return;
      if (ax > ay) { pull = null; return; } // 옆으로 먼저 = 판 끌기 아님
      pull.way = 'scroll';
    }
    if (pull.way === 'scroll') {
      if (!down || panel.scrollTop > 0 || innerScrolled(pull.target)) return;
      pull.way = 'sheet'; pull.from = t.clientY; // 맨 위에서 아래로: 여기부터 판 끌기
    }
    if (event.cancelable) event.preventDefault();
    pull.dy = Math.max(0, t.clientY - pull.from);
    if (pull.dy > 0) dragTo(pull.dy); else { panel.classList.remove('is-dragging'); panel.style.transform = ''; }
  }, {passive:false});
  const endPull = event => {
    if (!pull) return;
    const {way, dy} = pull; pull = null;
    if (way === 'sheet') dragEnd(dy, event.type === 'touchend');
  };
  panel.addEventListener('touchend', endPull); panel.addEventListener('touchcancel', endPull);
  panel.addEventListener('click', event => {
    if (swallow) { event.preventDefault(); event.stopPropagation(); swallow = false; return; }
    // 바깥(어두운 바탕) 누르기: dialog 자기 자신이 눌렸고 판 상자 밖이면 닫는다.
    if (event.target === panel) { if (!inBox(event) && !skip) void leave(); return; }
    const button = event.target.closest('button');
    if (button && panel.contains(button)) onClick(button, event);
  });
  // 넘침 판정: 내용이 판보다 길면 is-scroll(손가락 스크롤 + 손잡이 밀기). 내용·판 높이가 바뀌면 다시 본다. 모양은 안 바뀌고 터치 동작만 바뀐다.
  const syncScroll = () => panel.classList.toggle('is-scroll', panel.scrollHeight > panel.clientHeight + 1);
  const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(syncScroll) : null;
  // 초점 받은 칸을 보이게. 늘 보이는 머리 줄 단추는 판을 움직이지 않는다.
  panel.addEventListener('focusin', event => {
    const t = event.target;
    if (t !== panel && !t.closest?.('.bottom-sheet-head')) requestAnimationFrame(() => { if (panel.isConnected && panel.contains(t)) t.scrollIntoView({block:'nearest'}); }); // 그 사이 판이 닫혀 칸이 제자리(노트 맨 아래)로 돌아갔으면 화면을 거기로 옮기지 않는다
  });
  if (reuse) history.replaceState({...history.state, [HISTORY_KEY]:token}, '', location.href);
  else history.pushState({...history.state, [HISTORY_KEY]:token}, '', location.href);
  window.addEventListener('popstate', onPop, true);
  panel.showModal();
  syncScroll(); watch?.observe(panel); watch?.observe(panel.querySelector('.bottom-sheet-body'));
  if (trigger) trigger.setAttribute('aria-expanded', 'true');
  open = {panel, close, leave, token};
  return open;
}
window.addEventListener('kptu:session-changed', () => { void closeBottomSheet({focus:false}); });
