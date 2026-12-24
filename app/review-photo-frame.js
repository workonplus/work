// 돌아보기 표지·기사 사진의 보이는 자리(계산은 review-photo-pos.mjs). ① watchFrame: 저장된 자리대로 그림을 놓는다(칸 크기가 바뀌면 다시).
// ② openAdjust: 그 자리에서 바로 맞춘다 — 끌기, 두 손가락·휠 확대·축소, 화살표·+/-, [처음으로][취소][저장]. Esc·뒤로가기 = 취소. 원본 사진은 그대로.
import {cleanPos, placePos, startPos, movePos, zoomPos} from './review-photo-pos.mjs';

export const posAttr = pos => (pos ? ` data-rr-pos="${pos.x},${pos.y},${pos.s}"` : '');
function posOf(slot) {
  const [x, y, s] = (slot.dataset.rrPos || '').split(',').map(Number);
  return slot.dataset.rrPos ? cleanPos({x, y, s}) : null;
}
const PROPS = ['position', 'left', 'top', 'width', 'height', 'max-width', 'max-height', 'object-fit'];
const images = slot => [...slot.querySelectorAll(':scope > .diary-photo img')];
const boxOf = (slot, img) => ({W:slot.clientWidth, H:slot.clientHeight, nw:img.naturalWidth, nh:img.naturalHeight});
export function placeFrame(slot) {
  const pos = posOf(slot);
  for (const img of images(slot)) {
    if (!pos) { if (img.dataset.rrPlaced) { for (const p of PROPS) img.style.removeProperty(p); delete img.dataset.rrPlaced; } continue; }
    if (!img.naturalWidth || !slot.clientWidth) continue; // 뜬 뒤(load)에 놓는다
    const at = placePos(pos, boxOf(slot, img));
    [['position', 'absolute'], ['left', `${at.left}px`], ['top', `${at.top}px`], ['width', `${at.w}px`], ['height', `${at.h}px`], ['max-width', 'none'], ['max-height', 'none'], ['object-fit', 'fill']]
      .forEach(([k, v]) => img.style.setProperty(k, v, 'important'));
    img.dataset.rrPlaced = '1';
  }
}
let sizes = null;
export function watchFrame(slot) {
  if (!slot.dataset.rrWatched) {
    slot.dataset.rrWatched = '1';
    slot.addEventListener('load', () => placeFrame(slot), true);
    sizes ||= new ResizeObserver(list => { for (const e of list) placeFrame(e.target); });
    sizes.observe(slot);
  }
  placeFrame(slot);
}

const KEY_STEP = 8, KEY_ZOOM = 1.15;
// slot = 사진 칸, save(pos|null) = 저장, done() = 닫힌 뒤. 돌려줌: {box, cancel()} — 그림이 아직 없으면 null.
export function openAdjust(slot, {save, done = () => {}}) {
  const img = images(slot).find(i => !i.classList.contains('img-slot-preview') && i.naturalWidth) || images(slot).find(i => i.naturalWidth);
  if (!img || !slot.clientWidth) return null;
  const host = slot.parentElement, was = slot.dataset.rrPos || '', first = posOf(slot);
  const size = () => boxOf(slot, img);
  let pos = first || startPos(size()), moved = false, reset = false, closed = false;
  const layer = document.createElement('div');
  layer.className = 'rr-adjust'; layer.tabIndex = 0;
  layer.setAttribute('role', 'group'); layer.setAttribute('data-no-tab-swipe', '');
  layer.setAttribute('aria-label', '사진 위치 맞추기 (끌기·화살표 키로 이동, 두 손가락·휠·+ − 키로 확대·축소)');
  layer.innerHTML = '<div class="rr-adjust-bar save-row"><button type="button" class="secondary" data-a="reset">처음으로</button><button type="button" class="secondary" data-a="cancel">취소</button><button type="button" class="primary" data-a="save">저장</button></div>';
  const fit = () => Object.assign(layer.style, {left:`${slot.offsetLeft}px`, top:`${slot.offsetTop}px`, width:`${slot.offsetWidth}px`, height:`${slot.offsetHeight}px`});
  const show = next => {
    pos = next; moved = true; reset = false;
    slot.dataset.rrPos = `${pos.x},${pos.y},${pos.s}`; placeFrame(slot);
  };
  const back = window.KPTURouter?.layer?.open('review-photo-adjust', {close:() => { end(false, true); return true; }}) || null;
  const watch = new ResizeObserver(() => fit());
  function end(keep, fromBack = false) {
    if (closed) return; closed = true;
    watch.disconnect(); window.removeEventListener('keydown', onKey, true); document.removeEventListener('click', outside, true);
    host.classList.remove('is-adjusting'); layer.remove();
    const value = reset ? null : cleanPos(pos), changed = keep && (reset ? !!first : moved && JSON.stringify(value) !== JSON.stringify(first));
    if (!changed) { if (was) slot.dataset.rrPos = was; else delete slot.dataset.rrPos; placeFrame(slot); }
    if (!fromBack) void back?.close();
    done();
    if (changed) save(value);
  }
  // 손가락·마우스: 하나 = 끌기, 둘 = 벌리기·오므리기(가운데 점 기준)
  const points = new Map();
  const local = e => { const r = layer.getBoundingClientRect(); return {x:e.clientX - r.left, y:e.clientY - r.top}; };
  const pair = () => { const [a, b] = [...points.values()]; return {d:Math.hypot(a.x - b.x, a.y - b.y), x:(a.x + b.x) / 2, y:(a.y + b.y) / 2}; };
  layer.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0) || points.size >= 2) return;
    e.preventDefault(); layer.focus({preventScroll:true});
    points.set(e.pointerId, local(e));
    try { layer.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ }
  });
  layer.addEventListener('pointermove', e => {
    const old = points.get(e.pointerId); if (!old) return;
    const now = local(e);
    if (points.size === 1) { points.set(e.pointerId, now); if (now.x !== old.x || now.y !== old.y) show(movePos(pos, now.x - old.x, now.y - old.y, size())); return; }
    const a = pair(); points.set(e.pointerId, now); const b = pair();
    if (a.d > 0) show(movePos(zoomPos(pos, pos.s * b.d / a.d, a.x, a.y, size()), b.x - a.x, b.y - a.y, size()));
  });
  const lift = e => points.delete(e.pointerId);
  layer.addEventListener('pointerup', lift); layer.addEventListener('pointercancel', lift);
  layer.addEventListener('wheel', e => {
    e.preventDefault();
    const p = local(e), px = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
    show(zoomPos(pos, pos.s * Math.exp(-Math.max(-300, Math.min(300, px)) * 0.002), p.x, p.y, size()));
  }, {passive:false});
  // 뒤의 것(차례 끌기·글 수정·사진 크게 보기)에 닿지 않게
  for (const type of ['pointerdown', 'touchstart', 'touchmove', 'touchend', 'dblclick', 'contextmenu']) layer.addEventListener(type, e => e.stopPropagation(), {passive:true});
  layer.addEventListener('contextmenu', e => e.preventDefault());
  layer.addEventListener('click', e => {
    e.stopPropagation();
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'cancel') end(false);
    else if (a === 'save') end(true);
    else if (a === 'reset') { reset = true; delete slot.dataset.rrPos; placeFrame(slot); pos = startPos(size()); layer.focus({preventScroll:true}); }
  });
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); return; }
    if (e.target !== layer || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? KEY_STEP * 4 : KEY_STEP, move = {ArrowLeft:[-step, 0], ArrowRight:[step, 0], ArrowUp:[0, -step], ArrowDown:[0, step]}[e.key];
    const zoom = e.key === '+' || e.key === '=' ? KEY_ZOOM : e.key === '-' || e.key === '_' ? 1 / KEY_ZOOM : 0;
    if (!move && !zoom && e.key !== 'Enter') return;
    e.preventDefault(); e.stopPropagation();
    if (move) show(movePos(pos, ...move, size()));
    else if (zoom) show(zoomPos(pos, pos.s * zoom, layer.clientWidth / 2, layer.clientHeight / 2, size()));
    else end(true);
  }
  // 다른 곳(아래 탭·위 메뉴)을 누르면 맞추기를 그만두고 그 누름은 그대로 간다.
  function outside(e) { if (!layer.contains(e.target) && !e.target.closest?.('[data-rr]')) end(false); } // 보고서 안의 누름은 화면이 삼킨다
  window.addEventListener('keydown', onKey, true);
  host.classList.add('is-adjusting'); host.append(layer); fit(); watch.observe(slot);
  setTimeout(() => { if (!closed) document.addEventListener('click', outside, true); }, 0);
  layer.scrollIntoView({block:'nearest'});
  layer.focus({preventScroll:true});
  return {box:layer, cancel:() => end(false)};
}
