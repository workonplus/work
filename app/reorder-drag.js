// MENU-HOME-편집: 줄 끌어 옮기기 공용 부품(메뉴 편집 창·홈 편집). 자료실 폴더 끌기(library-folders.js)와 같은 약속을 쓴다:
// 마우스는 ⠿ 손잡이를 잡고 끌고, 폰은 줄을 길게(LONG_MS) 눌러야 잡혀서 세로 스크롤과 헷갈리지 않는다. 잡기 전에 손가락이 SLOP 넘게 움직이면 그대로 스크롤이고,
// 잡은 뒤에는 스크롤을 막고 손가락을 따라 놓을 자리를 선으로 보인다. 키보드는 손잡이에서 위·아래 화살표(onStep).
// 칸(list)이 여럿이어도 된다(하단바 칸 ↔ [메뉴] 칸). 어디에 놓을지는 dropIndex(가운데 세로 위치 목록, y)로 정한다.
import {dropZone} from './folder-look-model.mjs';
import {createEdgeScroll, EDGE, followTouch} from './drag-edge-scroll.js';
import {createDragGhost} from './drag-ghost.js';
export const LONG_MS = 450, SLOP = 8, MOVED = 12;
export {EDGE};
export function dropIndex(centers, y) {
  let at = 0;
  for (const center of centers) { if (y > center) at++; else break; }
  return at;
}
// MENU-왼쪽메뉴바로끌기: 한 줄에 여러 칸이 앉는 격자(폰 [메뉴] 창)에서 놓을 자리. 먼저 포인터에 가장 가까운 줄(세로 거리), 그 줄에서 가장 가까운 칸(가로 거리)을 찾고,
// 격자이고 포인터가 그 줄 높이 안이면 그 칸의 가로 가운데로, 아니면 세로 가운데로 앞(그 칸 자리)·뒤(그 칸 다음)를 정한다(한 칸짜리 세로 목록은 dropIndex와 같은 결과).
// rects = 칸 상자 [{left, top, right, bottom}]를 읽는 순서대로. 0~칸 수를 돌려준다.
export function dropIndexGrid(rects, x, y) {
  if (!rects.length) return 0;
  const rows = [];
  rects.forEach((r, i) => { const row = rows.find(w => Math.abs(w.top - r.top) < 4); if (row) { row.cells.push(i); row.bottom = Math.max(row.bottom, r.bottom); } else rows.push({top: r.top, bottom: r.bottom, cells: [i]}); });
  const vgap = w => y < w.top ? w.top - y : y > w.bottom ? y - w.bottom : 0;
  const hgap = i => x < rects[i].left ? rects[i].left - x : x > rects[i].right ? x - rects[i].right : 0;
  const row = rows.reduce((a, b) => vgap(b) < vgap(a) ? b : a);
  const best = row.cells.reduce((a, b) => hgap(b) < hgap(a) ? b : a);
  const r = rects[best], grid = rows.some(w => w.cells.length > 1);
  const before = grid && !r.wide && vgap(row) === 0 ? x < (r.left + r.right) / 2 : y < (r.top + r.bottom) / 2;
  return best + (before ? 0 : 1);
}

// root 안의 listSelector 칸들, 칸 안의 itemSelector 줄들. handleSelector는 줄 안 손잡이.
// onDrop({id, list, index}) : list = 칸의 data-reorder-list 값, index = 끌고 있는 줄을 뺀 그 칸 안 자리.
// onStep(id, dir) : 키보드. canDrag(id) : false면 잡히지 않는다(고정 줄).
// axis: 'y'(기본, 위아래 줄) 또는 'x'(가로 칩 줄 — 자료실 묶기 칩 순서). 'x'면 놓을 자리를 가로 가운데 위치로 정한다.
// FOLDER-순서·색 ②(S49-38) 확장 — 다른 사용처는 기본값 그대로(동작 변화 없음):
//  whole: true  → 마우스도 줄 어디를 잡아도 끌린다(손잡이 없이). 줄 안 입력칸·링크·onlyHandleExcept 선택자(기본 ⋯ 단추)는 제외.
//  zones: {resolve(dragId, overId, zone) -> {ok, canInside}} → 줄 위에서 위 25%·가운데 50%·아래 25%(dropZone)를 재서 onHover({id, over, zone})로 알리고,
//         onDrop({id, list, index, over, zone})에 넘긴다. 자리 표시는 화면(onHover)이 그린다. 줄 사이 = 순서, 가운데 = 넣기.
//         zones.blank(hit, x, y) -> 줄 id | null (S71-45): 줄 밖 빈 곳이면 그 id의 줄 '안으로'(맨 위·뿌리 줄). 없으면 빈 곳은 놓을 곳 아님.
//  onHold(item): 폰에서 줄을 꾹 눌렀다 움직이지 않고 뗐을 때(끌기 아님) 알린다(S69 LONGPRESS-선택: 선택 모드 + 그 줄 선택).
//  canHold(id): 끌 수 없는 줄(canDrag false)도 꾹 누르기(onHold)는 받을지. 기본 없음(끌 수 있는 줄만).
// MENU-왼쪽메뉴바로끌기 확장 — 칸 상자가 따로 없이 한 줄로 이어진 목록(PC 왼쪽 메뉴·폰 [메뉴] 창, 칸 사이에 빈 공간·선만 있음). 다른 사용처는 기본값 그대로:
//  resolve(x, y, dragEl) -> {listId, index, before?, after?} | null : 놓을 자리를 부르는 쪽이 정한다(칸 상자·가운데 위치 계산 대신).
//         before = 놓을 자리 바로 뒤 요소(.re-drop-before), after = 바로 앞 요소(.re-drop-end, before가 없을 때). onDrop({id, list: listId, index})는 그대로.
//  links: true  → whole 모드에서 <a href> 줄도 잡힌다(PC 왼쪽 메뉴 줄은 링크). 링크의 기본 끌기(주소 끌어가기)는 막는다.
//  early: true  → 끌기 뒤 따라오는 클릭 한 번을 창(window) 단계에서 먼저 삼킨다. 마우스로 끌면 포인터를 잡아 둔 줄이 그 클릭을 받는데(자리가 안 바뀌어 줄이 그대로면 클릭이 생긴다),
//         문서 단계 위임 클릭(loader-v2의 [data-view] 화면 열기)이 root보다 먼저 받으면 끌었다 놓은 줄의 화면이 열려 버리기 때문이다. 부품이 다시 붙는 곳은 destroy로 그 창 쪽 귀를 뗀다.
// S69-27 끄는 모습 보이기 — 다른 사용처는 기본값 그대로(조각 없음):
//  ghost(el, id) -> 글자 | null : 잡은 동안 마우스·손가락을 따라오는 반투명 조각(공용 drag-ghost.js)에 쓸 글자. 놓거나 취소하면 사라진다.
// S70-04 UI-순서는끌기로(2026-11-25 사용자 "위로 아래로 버튼 불편함, 드래그로 다 통일"): 눈에 보이는 [위로][아래로] 단추 대신 키보드 길.
//  escape: true → 끄는 중 Esc = 취소(기준표 D4). 제자리로 가고 onDrop을 부르지 않는다. Esc는 여기서 멈춰 열린 창을 닫지 않는다.
//  격자와 온 줄이 섞인 목록(resolve가 dropIndexGrid를 부를 때): rects의 wide:true 칸은 줄 전체를 차지하므로 가로가 아니라 세로 가운데로 앞뒤를 정한다.
//  altStep: true → 줄 안(줄 자체나 줄 안 단추)에 초점이 있을 때 Alt+↑ / Alt+↓로 onStep(id, -1 | 1). 손잡이가 없는 whole 모드 목록용. 다른 사용처는 기본값 그대로.
export function mountReorder(root, {ghost = null, altStep = false, escape = false, listSelector = '[data-reorder-list]', itemSelector = '[data-reorder-id]', handleSelector = '[data-reorder-handle]', onDrop, onStep = () => {}, canDrag = () => true, scroller = () => null, axis = 'y', whole = false, zones = null, onHover = null, onHold = null, canHold = null, wholeExcept = '.basket-row-more,.nx-more', resolve = null, links = false, early = false} = {}) {
  let drag = null, touch = null, marker = null;
  const floater = ghost ? createDragGhost(root.ownerDocument || document) : null;
  const idOf = el => el?.dataset?.reorderId || '';
  const lists = () => [...root.querySelectorAll(listSelector)];
  const clearMarks = () => {
    root.querySelectorAll('.re-drop-before,.re-drop-end,.re-dragging,.re-grabbed').forEach(el => el.classList.remove('re-drop-before', 're-drop-end', 're-dragging', 're-grabbed'));
    marker = null;
  };
  // zones 모드: 포인터 아래 줄과 그 줄 안 자리(위 25% 앞 / 가운데 50% 안 / 아래 25% 뒤).
  function zoneTarget(x, y) {
    const hit = document.elementFromPoint(x, y);
    let over = hit?.closest?.(itemSelector);
    // S69-27: 줄 안 작은 단추(나무 펼침 아이콘 등)는 누르는 범위(44px)가 줄 밖으로 넓어 옆 줄 위에 걸친다. 포인터가 잡힌 줄 상자 밖이면
    // 포인터를 실제로 품은 줄로 바로잡는다(줄 경계 가까이에서 위·아래 줄이 바뀌어 잡히지 않게).
    if (over && root.contains(over)) {
      const box = over.getBoundingClientRect();
      if (y < box.top || y >= box.bottom) over = [...root.querySelectorAll(itemSelector)].find(el => { const b = el.getBoundingClientRect(); return b.height > 0 && y >= b.top && y < b.bottom && x >= b.left && x <= b.right; }) || over;
    }
    // STD-빈곳놓기(S71-45): 줄 밖 빈 곳이면 화면이 정한 맨 위 줄(zones.blank → 그 줄 id, 없으면 null)에 '안으로' 놓는다.
    if ((!over || !root.contains(over)) && zones.blank) {
      const blankId = zones.blank(hit, x, y);
      const rule = blankId ? zones.resolve(drag.id, blankId) || {} : {ok: false};
      return blankId && rule.ok !== false ? {list: null, listId: '', items: [], index: 0, over: blankId, zone: 'inside', blank: true} : null;
    }
    if (!over || !root.contains(over) || over === drag.el) return null;
    const overId = idOf(over), rule = zones.resolve(drag.id, overId) || {};
    if (rule.ok === false) return null;
    const r = over.getBoundingClientRect();
    return {list: over.closest(listSelector), listId: over.closest(listSelector)?.dataset?.reorderList || '', items: [], index: 0, over: overId, zone: dropZone({top: r.top, height: r.height}, y, {canInside: rule.canInside !== false})};
  }
  function target(x, y) {
    if (resolve) {
      const t = resolve(x, y, drag.el);
      return t ? {list: null, listId: t.listId || '', items: [], index: t.index, before: t.before || null, after: t.after || null} : null;
    }
    if (zones) return zoneTarget(x, y);
    const hit = document.elementFromPoint(x, y);
    let list = hit?.closest?.(listSelector);
    if (!list || !root.contains(list)) {
      // 칸 사이 틈: y가 가장 가까운 칸으로.
      let best = null, gap = Infinity;
      for (const candidate of lists()) {
        const r = candidate.getBoundingClientRect();
        const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        if (d < gap) { gap = d; best = candidate; }
      }
      list = best;
    }
    if (!list) return null;
    const items = [...list.querySelectorAll(itemSelector)].filter(el => el !== drag.el);
    const index = axis === 'x'
      ? dropIndex(items.map(el => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; }), x)
      : dropIndex(items.map(el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; }), y);
    return {list, listId: list.dataset.reorderList || '', items, index};
  }
  function showMark(t) {
    if (zones) return; // 자리 표시는 화면이 onHover로 그린다
    root.querySelectorAll('.re-drop-before,.re-drop-end').forEach(el => el.classList.remove('re-drop-before', 're-drop-end'));
    if (!t) return;
    if (resolve) { if (t.before) t.before.classList.add('re-drop-before'); else t.after?.classList.add('re-drop-end'); return; }
    const before = t.items[t.index];
    (before || t.list).classList.add(before ? 're-drop-before' : 're-drop-end');
  }
  // 끄는 동안 저절로 굴리기: 공용 부품(drag-edge-scroll.js). scroller()가 준 칸을 먼저, 없으면 포인터 아래 가장 안쪽 굴러가는 칸(끝은 화면). 굴린 뒤 놓을 자리를 다시 본다.
  const edge = createEdgeScroll({prefer: () => scroller(), onScroll: (x, y) => { if (!drag) return; drag.drop = target(x, y); showMark(drag.drop); if (zones) onHover?.(drag.drop ? {id: drag.id, over: drag.drop.over, zone: drag.drop.zone} : null); }});
  const stopScroll = () => edge.stop();
  function begin(el, x, y) {
    drag = {el, id: idOf(el), drop: null}; el.classList.add('re-dragging'); root.classList.add('re-active');
    if (floater) { let label = null; try { label = ghost(el, drag.id); } catch { label = null; } if (label) floater.show(label, x, y); }
  }
  function move(x, y) {
    if (!drag) return;
    floater?.move(x, y);
    drag.drop = target(x, y); showMark(drag.drop); edge.update(x, y);
    if (zones) onHover?.(drag.drop ? {id: drag.id, over: drag.drop.over, zone: drag.drop.zone} : null);
  }
  let letGo = null; // 지금 끄는 마우스 누름을 놓아 준다(Esc 취소 뒤 움직여도 다시 잡히지 않게)
  const onEscape = event => {
    if (event.key !== 'Escape' || !drag) return;
    event.preventDefault(); event.stopPropagation(); letGo?.(); cancelTouch(); finish(false);
  };
  if (escape) window.addEventListener('keydown', onEscape, true);
  function finish(commit) {
    const d = drag;
    drag = null; stopScroll(); clearMarks(); root.classList.remove('re-active'); floater?.hide();
    if (zones) onHover?.(null);
    if (commit && d?.drop) onDrop?.({id: d.id, list: d.drop.listId, index: d.drop.index, ...(zones ? {over: d.drop.over, zone: d.drop.zone} : {})});
  }

  // 마우스·펜: ⠿ 손잡이를 눌러 4px 넘게 끌면 시작. 포인터를 잡아 두므로 칸 밖으로 나가도 이어진다.
  root.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' || !event.isPrimary || event.button > 0) return;
    let handle = event.target.closest?.(handleSelector), item = handle?.closest(itemSelector);
    if (!item && whole) { item = event.target.closest?.(itemSelector); handle = item && !event.target.closest('input,textarea,select,' + (links ? '' : 'a[href],') + wholeExcept) ? item : null; }
    if (!handle || !item || !canDrag(idOf(item))) return;
    const start = {x: event.clientX, y: event.clientY, pointer: event.pointerId};
    letGo = () => { start.off = true; };
    const onMove = e => {
      if (e.pointerId !== start.pointer || start.off) return;
      if (!drag) { if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return; begin(item, e.clientX, e.clientY); try { handle.setPointerCapture(start.pointer); } catch { /* 잡지 못해도 문서 이벤트로 이어진다 */ } }
      e.preventDefault(); move(e.clientX, e.clientY);
    };
    const onEnd = e => {
      if (e.pointerId !== start.pointer) return;
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onEnd); window.removeEventListener('pointercancel', onEnd);
      if (drag || start.off) { swallow = true; setTimeout(() => { swallow = false; }, 0); if (drag) finish(e.type === 'pointerup'); }
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onEnd); window.addEventListener('pointercancel', onEnd);
  });
  let swallow = false;
  // whole 모드: 줄이 아닌 곳(메뉴·창)의 누르기는 막지 않는다. early면 창 단계에서 받아 문서 단계 위임 클릭보다 먼저 막는다.
  // whole 모드의 ⋯ 단추(wholeExcept)는 따로 누르는 것이라 삼키지 않는다(꾹 눌러 고른 바로 뒤에도 ⋯로 메뉴).
  const clickGuard = event => { if (swallow && (!early || root.contains(event.target)) && (!whole || (event.target.closest?.(itemSelector) && !event.target.closest(wholeExcept)))) { event.preventDefault(); event.stopPropagation(); } };
  (early ? window : root).addEventListener('click', clickGuard, true);

  // 폰: 줄을 LONG_MS 눌러 두면 잡힌다.
  const cancelTouch = () => { if (touch?.timer) clearTimeout(touch.timer); touch?.unfollow?.(); touch = null; };
  root.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    const item = event.target.closest?.(itemSelector);
    if (!item || event.target.closest(whole ? 'input,textarea,select,' + (links ? '' : 'a[href],') + wholeExcept : 'input,textarea,select,a[href],button:not([data-reorder-handle])')) return;
    const draggable = canDrag(idOf(item));
    if (!draggable && !(onHold && canHold?.(idOf(item)))) return;
    cancelTouch();
    const src = event.target;
    touch = {el: item, x: event.clientX, y: event.clientY, grabbed: false, moved: false, timer: setTimeout(() => {
      if (!touch || touch.el !== item) return;
      touch.grabbed = true; window.dispatchEvent(new Event('kptu:row-grabbed')); /* 이 손짓은 끌기 것(gesture-claim.js가 받는다 — 이 파일은 첫 화면 사슬이라 부르지 않는다) */ touch.unfollow = followTouch(src, {move: onTouchMove, end: onTouchEnd, cancel: onTouchCancel}); // S70-10: 누른 칸이 다시 그려져 빠져도 이어진다
      if (draggable) begin(item, touch.x, touch.y); item.classList.add('re-grabbed'); try { navigator.vibrate?.(12); } catch { /* 진동 없는 기기 */ }
    }, LONG_MS)};
  });
  root.addEventListener('pointermove', event => {
    if (!touch || touch.grabbed || event.pointerType !== 'touch') return;
    if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > SLOP) cancelTouch();
  });
  root.addEventListener('pointercancel', event => { if (event.pointerType === 'touch' && touch && !touch.grabbed) cancelTouch(); });
  // 잡은 뒤의 움직임은 touch 이벤트로 받는다(passive:false라야 스크롤을 막을 수 있다).
  const onTouchMove = event => {
    if (!touch?.grabbed) return;
    if (event.cancelable) event.preventDefault();
    const p = event.touches[0]; if (!p) return;
    if (Math.hypot(p.clientX - touch.x, p.clientY - touch.y) > MOVED) touch.moved = true;
    if (touch.moved) move(p.clientX, p.clientY);
  };
  root.addEventListener('touchmove', onTouchMove, {passive: false});
  const onTouchEnd = event => {
    if (!touch) return;
    if (!touch.grabbed) { cancelTouch(); return; }
    if (event.cancelable) event.preventDefault();
    const moved = touch.moved, held = touch.el; cancelTouch(); swallow = true; setTimeout(() => { swallow = false; }, 600);
    finish(moved);
    if (!moved) onHold?.(held);
  };
  root.addEventListener('touchend', onTouchEnd);
  const onTouchCancel = () => { if (touch?.grabbed) { cancelTouch(); finish(false); } else cancelTouch(); };
  root.addEventListener('touchcancel', onTouchCancel);
  // 잡은 직후 따라오는 기본 길게누르기 메뉴는 막는다. 줄 안 입력칸(메뉴 수정 창 이름 칸 등)은 끌기를 시작하지 않으므로 붙여넣기 메뉴를 그대로 둔다.
  root.addEventListener('contextmenu', event => { if (touch || drag || (!whole && event.target.closest?.(itemSelector) && !event.target.closest('input,textarea,select'))) event.preventDefault(); });
  // links 모드: 줄이 링크라서 브라우저가 주소 끌어가기(HTML5 끌기)를 시작하면 포인터 이벤트가 끊긴다. 줄 위에서는 그 기본 끌기를 막는다.
  if (links) root.addEventListener('dragstart', event => { if (event.target.closest?.(itemSelector)) event.preventDefault(); });

  root.addEventListener('keydown', event => {
    if (altStep && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const item = event.target.closest?.(itemSelector);
      if (!item || !root.contains(item) || drag || event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      const id = idOf(item);
      if (!id || !canDrag(id)) return;
      event.preventDefault(); event.stopPropagation(); onStep(id, event.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    const handle = event.target.closest?.(handleSelector);
    if (!handle || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || event.altKey || event.ctrlKey || event.metaKey) return;
    const id = idOf(handle.closest(itemSelector));
    if (!id || !canDrag(id)) return;
    event.preventDefault(); onStep(id, event.key === 'ArrowUp' ? -1 : 1);
  });
  return {destroy() { cancelTouch(); finish(false); if (escape) window.removeEventListener('keydown', onEscape, true); if (early) window.removeEventListener('click', clickGuard, true); }};
}
