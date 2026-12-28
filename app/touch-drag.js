// FILES-폰보기끌기 ③(S51-20, 요청함 11/06 01:12, 시안 docs/design/mockups/files-phone-grid-two-drag.html ③): 꾹 눌러 끌기 — 손가락 하나 터치 공용 부품.
// - 꾹 누르면(HOLD_MS, 그동안 SLOP 넘게 움직이면 보통 굴리기) 집어 든다. 그대로 떼면 hold(item)(지금처럼 고르기·메뉴), 움직이면 끌기:
//   손가락을 따라 작은 조각(.td-ghost)이 움직이고, 화면(또는 굴러가는 칸) 위·아래 끝 EDGE px 안이면 저절로 굴린다.
//   손가락 아래 요소를 over(item, el)로 알려 받는 화면이 점선 표시를 하고, 떼면 drop(item, el, x, y). 무엇을 집고 어디에 놓을지는 화면(상태 주인)이 정한다.
// - 브라우저의 길게 누르기 메뉴(contextmenu)는 화면이 holding()으로 물어 막는다(누르고 있는 동안은 이 부품이 맡음, armNow()로 바로 집어 듦).
// - 마우스·펜은 건드리지 않는다(PC는 HTML 끌어 놓기 그대로). 기기 저장 없음.
import {createEdgeScroll, edgeSpeed, EDGE, EDGE_MAX, followTouch} from './drag-edge-scroll.js';
// 저절로 굴리기 계산은 모든 끌기 공용(drag-edge-scroll.js — 손가락 아래 가장 안쪽 굴러가는 칸, 끝까지 구르면 바깥 칸). 예전 이름 그대로 내보낸다.
export {edgeSpeed, EDGE, EDGE_MAX};
export const HOLD_MS = 380, SLOP = 10;
export const moved = (x0, y0, x, y, slop = SLOP) => Math.hypot(x - x0, y - y0) > slop;

// el: 손짓을 받을 칸. pick(target) → 집을 것({label, ...}) 또는 null. hold(item): 움직이지 않고 뗌. over(item, el|null): 끄는 동안 손가락 아래.
// drop(item, el|null, x, y): 놓음. cancel(item): 끄다가 취소. scroller(el) → 저절로 굴릴 칸(없으면 화면). enabled(): 지금 받을지.
export function bindTouchDrag(el, {pick = () => null, hold = () => {}, over = () => {}, drop = () => {}, cancel = () => {}, scroller = () => null, enabled = () => true, holdMs = HOLD_MS} = {}) {
  if (!el) return {holding: () => false, armNow: () => {}, off: () => {}};
  let s = null;
  const doc = el.ownerDocument || document, win = doc.defaultView || window;
  const under = () => { const g = s?.ghost; if (g) g.hidden = true; const t = doc.elementFromPoint(s.x, s.y); if (g) g.hidden = false; return t; };
  const arm = () => {
    if (!s || s.armed) return;
    clearTimeout(s.timer);
    // S70-33: 누르고 있는 동안 목록이 다시 그려져 누른 칸이 빠졌으면(떼어진 칸) 손가락 아래 지금 칸을 집는다.
    // 손짓 소식(touchmove·touchend)은 브라우저가 계속 처음 칸으로 보내므로 따라가기(followTouch)는 처음 칸 그대로.
    const item = pick(s.target.isConnected ? s.target : doc.elementFromPoint(s.x, s.y));
    if (!item) { s = null; return; }
    s.item = item; s.armed = true;
    s.unfollow = followTouch(s.target, {move, end, cancel: stop}); // S70-10: 끄는 중 목록이 다시 그려져 누른 칸이 빠져도 이어진다
    try { win.navigator?.vibrate?.(12); } catch { /* 떨림 없음 */ }
  };
  const place = () => { if (s?.ghost) s.ghost.style.transform = `translate(${Math.round(s.x + 12)}px, ${Math.round(s.y - 28)}px)`; };
  // scroller(el): 먼저 굴릴 칸(화면이 정함, 없으면 손가락 아래 가장 안쪽 굴러가는 칸). 굴린 뒤 손가락 아래를 다시 알린다.
  const edge = createEdgeScroll({win, prefer: t => scroller(t), onScroll: () => { if (s?.drag) over(s.item, under()); }});
  const clear = () => { if (!s) return; clearTimeout(s.timer); edge.stop(); s.ghost?.remove(); s.unfollow?.(); };
  const start = e => {
    if (s) { const was = s; clear(); s = null; if (was.drag) cancel(was.item); }
    if (e.touches.length !== 1 || !enabled()) return;
    const t = e.touches[0];
    s = {x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, target: e.target, at: e.timeStamp, armed: false, drag: false};
    s.timer = setTimeout(arm, holdMs);
  };
  const move = e => {
    if (!s) return;
    if (e.touches.length !== 1) { const was = s; clear(); s = null; if (was.drag) cancel(was.item); return; }
    const t = e.touches[0]; s.x = t.clientX; s.y = t.clientY;
    if (!s.armed) { if (moved(s.x0, s.y0, s.x, s.y)) { clearTimeout(s.timer); s = null; } return; }
    if (e.cancelable) e.preventDefault();
    if (!s.drag) {
      if (!moved(s.x0, s.y0, s.x, s.y, SLOP / 2)) return;
      s.drag = true;
      const g = doc.createElement('div');
      g.className = 'td-ghost'; g.setAttribute('aria-hidden', 'true'); g.textContent = s.item.label || '';
      doc.body.append(g); s.ghost = g;
    }
    place();
    const el = under();
    over(s.item, el);
    edge.update(s.x, s.y, el);
  };
  const end = e => {
    // 화면이 바쁘면 손 떼기가 밀린 예약(arm)보다 먼저 처리된다: 누른 시간이 넘었으면 꾹 누르기다(event-open.js·feed-hold.js와 같은 규칙).
    if (s && !s.armed && e.timeStamp - s.at >= holdMs) arm();
    if (!s) return;
    const was = s;
    if (was.drag) { const t = under(); clear(); s = null; if (e.cancelable) e.preventDefault(); drop(was.item, t, was.x, was.y); return; }
    clear(); s = null;
    if (was.armed) { if (e.cancelable) e.preventDefault(); hold(was.item); }
  };
  const stop = () => { if (!s) return; const was = s; clear(); s = null; if (was.drag) cancel(was.item); };
  el.addEventListener('touchstart', start, {passive: true});
  el.addEventListener('touchmove', move, {passive: false});
  el.addEventListener('touchend', end, {passive: false});
  el.addEventListener('touchcancel', stop, {passive: true});
  return {
    holding: () => !!s,
    armNow: arm,
    off: () => { stop(); el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', stop); },
  };
}
