// 사진 격자의 끌어 고르기 한 곳(standard-interactions.md S14, 이슈 5620번). photos.js에 있던 손짓을 떼어, 그림 칸을 눌러 여럿 고르는 다른 격자도 같이 쓴다.
// - 꾹 누르면(HOLD_MS) 그 칸부터, 떼지 않고 끌면 지나간 칸까지 함께 바뀐다(첫 칸이 바뀐 쪽으로). 되돌아오면 지나간 칸은 끌기 전 그대로.
// - 꾹 누르기 전에 위아래로 밀면 보통 굴리기. 마우스는 바로 끈다. 가장자리 저절로 굴리기는 모든 끌기 공용(drag-edge-scroll.js).
// - 고른 상태의 주인은 부르는 화면이다. 여기는 손짓만 읽고 새 Set을 apply로 건넨다. 기기 저장 없음.
import {createEdgeScroll} from './drag-edge-scroll.js';
import {claimGesture} from './gesture-claim.js';
import {rangeIds} from './library-select.js';

export const HOLD_MS = 500, HOLD_MOVE = 10, DRAG_START = 12;

// host: 격자(또는 격자들을 담은 칸). keyOf(target) → 누른 칸의 열쇠(없으면 null). span(a, b) → 두 칸 사이 열쇠들.
// items() → 지금 고른 Set, apply(next) → 새 Set으로 바꾸고 그리기. active() → 고르는 중인가(아니면 꾹 누르기만 받는다).
// hold(key) → 꾹 눌렀을 때 할 일, 돌려주는 값 = 이어 끌면 더하는가(true)·빼는가(false).
// swipe: 고르는 중이면 손가락으로 꾹 누르지 않고 옆으로 끌어도 고르기. skip(key, event): 이 누름은 받지 않는다. barred(): 지금은 아무것도 걸지 않는다(두 손가락).
// eat(): 이 손짓 뒤에 오는 누르기(click)는 먹어야 한다.
export function bindGridDrag(host, {keyOf, span, items, apply, hold, active = () => true, swipe = true, skip = () => false, barred = () => false, eat = () => {}}) {
  let press = null, drag = null;
  const dropPress = () => { if (press) { clearTimeout(press.timer); press = null; } };
  const end = () => { drag = null; edge.stop(); dropPress(); };
  const cancel = () => { const was = drag; end(); if (was && (was.on || was.undo)) apply(new Set(was.undo || was.base)); };
  function dragTo(x, y) {
    const el = document.elementFromPoint(x, y), key = el && host.contains(el) ? keyOf(el) : null;
    if (key == null || key === drag.at) return;
    drag.at = key;
    const next = new Set(drag.base);
    for (const k of span(drag.anchor, key)) { if (drag.add) next.add(k); else next.delete(k); }
    apply(next);
  }
  const edge = createEdgeScroll({onScroll: (x, y) => { if (drag?.on) dragTo(x, y); }});
  // 꾹 누르기는 누른 시각·뗀 시각(event.timeStamp)으로 정한다. 타이머는 떼기 전에 고르기를 시작하는 빠른 길일 뿐이다
  // (화면이 바쁘면 브라우저가 손 떼기를 타이머보다 먼저 처리한다 — 요청 4247번). 그래서 뗄 때 HOLD_MS를 넘겼으면 그 자리에서 부른다.
  function startPress(key, e) {
    const me = {x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, timer: 0};
    me.fire = () => {
      if (press !== me) return;
      dropPress(); if (drag?.on) return;
      eat(); navigator.vibrate?.(15); claimGesture();
      const undo = active() ? new Set(items()) : null, add = hold(key) !== false;
      drag = barred() ? null : {anchor: key, x: me.x, y: me.y, base: new Set(items() || []), undo, add, on: false, id: me.id, held: true};
    };
    me.timer = setTimeout(me.fire, HOLD_MS);
    press = me;
  }
  host.addEventListener('pointerdown', e => {
    if (barred()) { cancel(); return; }
    if (e.button > 0) return;
    if (e.isPrimary === false) { cancel(); return; } // 둘째 손가락 = 그만(끌기 전으로)
    end();
    const key = keyOf(e.target); if (key == null || skip(key, e)) return;
    const on = active(), mouse = e.pointerType === 'mouse';
    if (on) drag = {anchor: key, x: e.clientX, y: e.clientY, base: new Set(items()), undo: null, add: !items().has(key), on: false, id: e.pointerId, held: false};
    if (!on || !mouse) startPress(key, e);
  });
  host.addEventListener('pointermove', e => {
    if (drag && e.pointerId !== drag.id) return; // 처음 손가락만 따라간다
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > HOLD_MOVE) dropPress();
    if (!drag) return;
    if (drag.held || e.pointerType === 'mouse') e.stopPropagation(); // 이 끌기는 격자 것 — 아래에서 올라온 판이 같이 끌려 내려가지 않게
    if (!drag.on) {
      const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
      if (Math.max(dx, dy) < DRAG_START) return;
      if (!drag.held && e.pointerType !== 'mouse' && (!swipe || dy > dx)) { drag = null; return; } // 굴리기(꾹 누른 뒤 이어 끌기는 빼고)
      drag.on = true;
      try { host.setPointerCapture?.(e.pointerId); } catch { /* 이미 떨어진 손가락(또는 합성 포인터)은 붙잡을 수 없다 — 끌기는 그대로 */ }
    }
    e.preventDefault(); eat();
    dragTo(e.clientX, e.clientY);
    edge.update(e.clientX, e.clientY, document.elementFromPoint(e.clientX, e.clientY));
  });
  // 꾹 누른 손가락의 touchmove만 막는다(브라우저 굴리기·아래에서 올라온 판 당기기가 가져가지 않게).
  host.addEventListener('touchmove', e => { if (drag?.held && e.touches.length === 1 && e.cancelable) { e.preventDefault(); e.stopPropagation(); } }, {passive: false});
  host.addEventListener('pointerup', e => { if (press && e.timeStamp - press.t >= HOLD_MS) press.fire(); end(); });
  host.addEventListener('pointercancel', end);
  host.addEventListener('pointerleave', dropPress);
  return {cancel, end, pressing: () => !!press};
}

// 누르면 늘 고르기·풀기인 격자(고르기 모드가 따로 없음): 위 끌기 + 마우스 Shift+누르기(앞에 누른 칸부터 그 칸까지, 앞 칸과 같은 쪽으로).
// 한 칸 누르기는 화면의 click 처리 그대로다. order() → 칸 차례의 열쇠들. enabled() → 지금 바꿀 수 있는가.
export function bindToggleGrid(host, {keyOf, order, items, apply, enabled = () => true}) {
  let last = null, ate = false;
  const span = (a, b) => rangeIds(order(), a, b);
  const change = (keys, on) => { const next = new Set(items()); for (const k of keys) { if (on) next.add(k); else next.delete(k); } apply(next); };
  host.addEventListener('pointerdown', () => { ate = false; }, true);
  const grid = bindGridDrag(host, {keyOf, span, items, apply, swipe: false, eat: () => { ate = true; }, skip: (key, e) => !enabled() || e.shiftKey,
    hold: key => { const on = !items().has(key); last = key; change([key], on); return on; }});
  host.addEventListener('click', e => {
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (ate && e.detail !== 0) { ate = false; stop(); return; } // detail 0 = 키보드 누르기
    const key = keyOf(e.target); if (key == null) return;
    if (e.shiftKey && last !== null && last !== key && enabled() && order().includes(last)) { stop(); change(span(last, key), items().has(last)); }
    last = key;
  }, true);
  // 그림을 잡고 끌면 브라우저 그림 끌기가 먼저 시작된다. 손가락 꾹 누르기의 그림 메뉴도 막는다(PC 우클릭은 그대로).
  host.addEventListener('dragstart', e => e.preventDefault());
  host.addEventListener('contextmenu', e => { if (e.pointerType === 'touch' && keyOf(e.target) != null) e.preventDefault(); });
  return grid;
}
