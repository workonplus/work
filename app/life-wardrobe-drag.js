// 생활 › 옷장 [코디]의 옷 줄에서 옷을 위아래 줄로 끌어 옮기기(요청 5277번, 설계 docs/design/wardrobe-layers.md 1-1절). 코디 줄이 그려진 뒤에 받는다(첫 화면 용량에 들지 않음).
// - 손가락: 꾹(메뉴와 같은 HOLD_MENU_MS) 눌러 든 뒤 움직이면 끌기, 안 움직이고 떼면 지금 메뉴 그대로(row-menu.js), 바로 밀면 줄 밀기·화면 넘기기 그대로. 공용 touch-drag.js.
// - 마우스·펜: 눌러서 움직이면 바로 끌기. 조각은 drag-ghost.js, 가장자리 굴리기는 drag-edge-scroll.js(손가락과 같은 부품).
// - 놓을 수 있는 줄은 옅게, 손가락 아래 줄은 진하게. 옷이 없어 안 보이는 줄은 제 차례 자리에 이름 띠가 뜬다(다른 줄을 밀지 않음).
// - Esc·바깥에 놓기·pointercancel·화면이 바뀜 = 아무 일도 없음. 무엇을 끌 수 있고 놓으면 무엇을 하는지는 부르는 쪽(life-wardrobe-outfit.js)이 정한다. 저장 없음.
import {bindTouchDrag} from './touch-drag.js';
import {createDragGhost} from './drag-ghost.js';
import {createEdgeScroll} from './drag-edge-scroll.js';
import {HOLD_MENU_MS} from './row-menu.js';

const MOVED = 5, TILE = '[data-lo-pick]:not([data-lo-pick=""],[data-lo-tone])';
// boxes = 줄들을 담는 칸들, item(칸 요소) → {id, row, label} 또는 null(끌 수 없음), rows = [[줄 열쇠, 이름]](위 → 아래), start() = 끌기 시작, drop(칸 요소가 있던 줄 묶음, id, 새 줄).
export function bindRowDrag({boxes, item, rows, start = () => {}, drop}) {
  const keys = rows.map(([k]) => k); let now = null; // {id, row, label, slots(줄 묶음 요소)}
  const pick = target => { const b = target instanceof Element ? target.closest(TILE) : null, slots = b?.closest('[data-lo-slots]'), got = slots && item(b); return got && {...got, slots}; };
  const rowOf = el => { const row = el instanceof Element && now?.slots.contains(el) ? el.closest('[data-lo-slot],[data-lo-spot]') : null, key = row?.dataset.loSlot || row?.dataset.loSpot; return keys.includes(key) && key !== now.row ? key : null; };
  // 안 보이는 빈 줄의 자리: 바로 아래에 있는 줄의 윗선. 빈 줄이 잇달으면 그 선을 가운데로 차례로 쌓는다.
  function spots(slots) {
    if (slots.querySelector(':scope > .lo-spots')) return;
    const line = key => slots.querySelector(`:scope > [data-lo-slot="${key}"]`), groups = new Map();
    keys.forEach((key, i) => { if (line(key)) return; const below = keys.slice(i + 1).map(line).find(Boolean) || line('bottom') || null; groups.set(below, [...(groups.get(below) || []), key]); });
    for (const [below, list] of groups) {
      const box = document.createElement('div'); box.className = 'lo-spots'; box.style.top = `${below ? below.offsetTop : slots.scrollHeight}px`; if (below && !below.previousElementSibling?.matches('[data-lo-slot]')) box.classList.add('is-first');
      for (const key of list) { const s = document.createElement('div'); s.className = 'lo-spot'; s.dataset.loSpot = key; s.textContent = rows.find(([k]) => k === key)[1]; box.append(s); }
      slots.append(box);
    }
  }
  // 그 줄 묶음이 늦게 온 자료로 다시 그려졌어도 표시가 이어지게 움직일 때마다 맞춘다.
  function mark(over) {
    const {slots} = now; slots.classList.add('is-moving'); spots(slots);
    for (const el of slots.querySelectorAll('[data-lo-slot],[data-lo-spot]')) { const key = el.dataset.loSlot || el.dataset.loSpot; el.classList.toggle('is-spot', keys.includes(key) && key !== now.row); el.classList.toggle('is-over', key === over); }
    for (const b of slots.querySelectorAll('[data-lo-pick]')) b.classList.toggle('is-lifted', b.dataset.loPick === now.id);
  }
  function clear() { if (!now) return; const {slots} = now; now = null; slots.classList.remove('is-moving'); for (const el of slots.querySelectorAll('.lo-spots')) el.remove(); for (const el of slots.querySelectorAll('.is-spot,.is-over,.is-lifted')) el.classList.remove('is-spot', 'is-over', 'is-lifted'); }
  const hover = (got, el) => { if (!now) { now = got; start(); } mark(rowOf(el)); };
  const land = el => { if (!now) return; const {id, slots} = now, to = slots.isConnected ? rowOf(el) : null; clear(); if (to) drop(slots, id, to); };

  // ---------- 손가락 ----------
  const touch = boxes.map(box => bindTouchDrag(box, {pick, holdMs: HOLD_MENU_MS, over: hover, drop: (_, el) => land(el), cancel: clear}));
  // ---------- 마우스·펜 ----------
  let m = null, eat = false; const ghost = createDragGhost(), under = () => document.elementFromPoint(m.x, m.y), edge = createEdgeScroll({onScroll: () => { if (m?.on) hover(m.got, under()); }});
  const stop = () => { if (!m) return false; const {on} = m; m = null; edge.stop(); ghost.hide(); return on; };
  for (const box of boxes) {
    box.addEventListener('pointerdown', e => { eat = false; if (e.pointerType === 'touch' || !e.isPrimary || e.button !== 0) return; const got = pick(e.target); if (got) m = {id: e.pointerId, got, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, on: false}; });
    box.addEventListener('dragstart', e => { if (e.target.closest?.(TILE)) e.preventDefault(); }); // 옷 그림을 브라우저가 따로 끌어가지 않게
  }
  window.addEventListener('pointermove', e => {
    if (!m || e.pointerId !== m.id) return; if (!e.buttons) { if (stop()) clear(); return; } // 창 밖에서 뗌
    m.x = e.clientX; m.y = e.clientY; if (!m.on && Math.hypot(m.x - m.sx, m.y - m.sy) < MOVED) return;
    if (!m.on) { m.on = true; ghost.show(m.got.label, m.x, m.y); } ghost.move(m.x, m.y); const el = under(); hover(m.got, el); edge.update(m.x, m.y, el);
  });
  window.addEventListener('pointerup', e => { if (!m || e.pointerId !== m.id) return; m.x = e.clientX; m.y = e.clientY; const el = m.on && under(); if (!stop()) return; eat = true; setTimeout(() => { eat = false; }); land(el); });
  window.addEventListener('pointercancel', e => { if (m && e.pointerId === m.id && stop()) clear(); });
  window.addEventListener('click', e => { if (eat) { eat = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true); // 끈 뒤 따라오는 누름
  window.addEventListener('keydown', e => { if (e.key !== 'Escape' || !m?.on) return; e.preventDefault(); e.stopImmediatePropagation(); stop(); clear(); }, true);
  window.addEventListener('kptu:view-changed', () => { stop(); clear(); });
  return {moving: () => !!now, off: () => { stop(); clear(); for (const t of touch) t.off(); }};
}
