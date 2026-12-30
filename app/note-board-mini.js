// 노트 보드 미니맵(note-board.js에서 떼어 낸 덩어리, S71-52 ②): 오른쪽 아래 작은 지도 = 전체 네모(모든 칸 + 지금 보이는 자리) 안에 지금 보이는 네모.
// 화면을 축소하면 전체가 넓어져 칸이 작게 보인다(계산 note-board-view-model.mjs miniWhole·miniLayout). 누르거나 끌면 그 자리가 화면 가운데로.
// 접기·펴기는 이번 접속 기억(openNow·onOpen — 기본은 PC 펼침·폰 접힘). 보드의 보기·칸은 note-board.js가 주인이고 여기는 읽어서 그리기만 한다.
//   items() = [{r, root?, card?, id}](판 좌표) · seen() = 지금 보이는 판 사각형(크기를 모르면 null) · dim(id) = 흐리게 · goTo(p) = 그 자리를 화면 가운데로
import { miniLayout, miniWhole, fromMini, toMini } from './note-board-view-model.mjs';

const VIEW_MIN = 6; // 많이 확대해도 지금 보이는 네모는 이만큼은 보인다(px)

export function createBoardMini({mini, body, canvas, box, toggle, openNow, onOpen, items, dim, seen, goTo}) {
  let map = null, list = [], frame = 0, drag = null;
  const isOpen = () => { const v = openNow(); return v === null || v === undefined ? !window.matchMedia?.('(max-width:760px)')?.matches : !!v; };
  // 끄는 동안에는 전체 범위를 그대로 둔다(손가락 아래에서 지도가 늘어나 자리가 미끄러지지 않게). 놓으면 다시 맞춘다.
  const layoutNow = () => (drag !== null && map ? map : miniLayout(miniWhole(list.map(i => i.r), seen()), canvas.width, canvas.height));
  const same = (a, b) => a === b || (!!a && !!b && ['x', 'y', 's', 'ox', 'oy'].every(k => a[k] === b[k])); // 축척이 같아도 놓는 자리(ox·oy)가 바뀌면 다시 그린다
  function draw() {
    const W = canvas.width, H = canvas.height, ctx = canvas.getContext?.('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    if (!map) return;
    const css = getComputedStyle(mini), ink = css.getPropertyValue('--nb-mini-ink').trim() || 'currentcolor', soft = css.getPropertyValue('--nb-mini-dim').trim() || 'currentcolor';
    for (const it of list) {
      const m = toMini(map, it.r);
      ctx.fillStyle = it.root || it.card ? ink : soft; ctx.globalAlpha = dim(it.id) ? 0.3 : 1;
      ctx.fillRect(m.x, m.y, Math.max(1.5, m.w), Math.max(1.5, m.h));
    }
    ctx.globalAlpha = 1;
  }
  function paintBox() {
    const at = map && seen();
    if (!at) { box.hidden = true; return; }
    const m = toMini(map, at), W = canvas.width, H = canvas.height, w = Math.max(VIEW_MIN, m.w), h = Math.max(VIEW_MIN, m.h);
    const cut = (v, max) => Math.min(max, Math.max(0, v));
    const x0 = cut(m.x + (m.w - w) / 2, W - VIEW_MIN), y0 = cut(m.y + (m.h - h) / 2, H - VIEW_MIN), x1 = cut(m.x + (m.w + w) / 2, W), y1 = cut(m.y + (m.h + h) / 2, H);
    box.hidden = false;
    box.style.left = `${Math.round(x0)}px`; box.style.top = `${Math.round(y0)}px`;
    box.style.width = `${Math.round(Math.max(VIEW_MIN, x1 - x0))}px`; box.style.height = `${Math.round(Math.max(VIEW_MIN, y1 - y0))}px`;
  }
  function paint() {
    if (body.hidden) return;
    list = items(); mini.dataset.nbMiniCount = String(list.length);
    map = layoutNow(); draw(); paintBox();
  }
  // 보기(옮기기·확대)만 바뀐 때: 전체 범위가 그대로면 네모만 옮기고, 넓어지거나 좁아졌으면 칸도 다시 그린다.
  function paintView() {
    if (body.hidden) return;
    const next = layoutNow();
    if (!same(map, next)) { map = next; draw(); }
    paintBox();
  }
  const queue = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(); }); };
  function paintOpen() {
    const open = isOpen();
    body.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); toggle.title = open ? '미니맵 접기' : '미니맵'; mini.toggleAttribute('data-open', open);
    if (open) queue();
  }
  function go(e) {
    if (!map) return;
    const r = canvas.getBoundingClientRect();
    goTo(fromMini(map, (e.clientX - r.left) * canvas.width / (r.width || 1), (e.clientY - r.top) * canvas.height / (r.height || 1)));
  }
  toggle.addEventListener('click', e => { e.stopPropagation(); onOpen(!isOpen()); paintOpen(); });
  mini.addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (!e.target.closest('[data-nb-mini-body]')) return;
    e.preventDefault(); drag = e.pointerId; try { body.setPointerCapture(e.pointerId); } catch { /* 잡기 실패해도 누른 자리로는 간다 */ }
    go(e);
  });
  body.addEventListener('pointermove', e => { if (drag === e.pointerId) { e.preventDefault(); go(e); } });
  const up = e => { if (drag === e.pointerId) { drag = null; paintView(); } };
  body.addEventListener('pointerup', up); body.addEventListener('pointercancel', up); body.addEventListener('lostpointercapture', up);
  for (const t of ['click', 'dblclick', 'contextmenu', 'wheel']) mini.addEventListener(t, e => e.stopPropagation());
  return {queue, paintView, paintOpen};
}
