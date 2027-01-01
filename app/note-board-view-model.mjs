// S71-52 ② NOTE-큰생각지도 보기 기능 계산(화면 없음, 시험 가능): 멀리 보기 단계·미니맵 자리·이 가지만 보기·찾은 주제로 가기.
// 사용자 2026-11-26 19:58 "굉장히 광범위한 생각지도를 만드는데 쓸거야 / 무한정 뻗어나가는." 화면은 note-board.js, 결정 docs/design/note-board-mindmap.md 11절.
import { descendants } from './note-board-mindmap-model.mjs';

// 멀리 보기: 배율이 FAR_Z보다 작으면 큰 가지(깊이 FAR_DEPTH 미만 — 뿌리·첫 가지)만 글자, 그 아래는 흐린 막대.
// 큰 가지 글자는 화면에서 약 FAR_PX(px) 높이로 보이게 키운다(--ds-text-row 13px 글자 기준 scale). step = 배율 계단(15%) — 계단이 바뀔 때만 화면 값을 고친다.
export const FAR_Z = 0.45, FAR_DEPTH = 2, FAR_PX = 13, FAR_SCALE_MAX = 26, FAR_BASE_PX = 13;
export function farOf(z) {
  if (!(z > 0) || z >= FAR_Z) return {on:false, step:null, scale:1};
  const step = Math.round(Math.log(z) / Math.log(1.15));
  const zq = 1.15 ** step;
  return {on:true, step, scale:Math.round(Math.min(FAR_SCALE_MAX, Math.max(1, FAR_PX / (FAR_BASE_PX * zq))) * 100) / 100};
}

// 멀리 볼 때 큰 가지 이름표끼리 겹치지 않게(S71-52 ② 검증 판정 3): 이름표를 중요한 순서(rank 작은 것 먼저 — 윗단계, 같으면 큰 칸)로 놓아 보고,
// 이미 놓인 이름표와 화면에서 겹치면 그 이름표를 숨긴다(칸은 그대로 있고 이름표 글자만 뺀다 — 가까이 가면 다시 보인다).
// items = [{id, cx, cy, text, rank, f?}](판 좌표 가운데, f = 글자 단계 배수 farFontFactor), z = 지금 배율. 이름표 크기는 화면 글자 크기(FAR_PX) 기준 — 판 좌표로는 /z.
export const FAR_LABEL_H = 20;
// BOARD-글자8단계: 큰 글자(5~8단계) 상자의 이름표는 멀리서도 그만큼 크게(basket.css --nb-far-f와 같은 값) — 겹침 계산도 그 크기로.
export const farFontFactor = font => ({5:1.4, 6:1.8, 7:2.4, 8:3.2})[font] || 1;
// 이름표 글자: FAR_LABEL_MAX자를 넘으면 잘린 자리에 '…'을 붙인다(끝난 글처럼 보이지 않게). 화면 이름표와 겹침 계산이 이 함수 하나를 쓴다.
export const FAR_LABEL_MAX = 40;
export const farLabelText = text => { const all = [...String(text ?? '')]; return all.length > FAR_LABEL_MAX ? `${all.slice(0, FAR_LABEL_MAX - 1).join('').trimEnd()}…` : all.join(''); };
export const farLabelWidth = text => [...farLabelText(text)].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e7f ? FAR_PX : Math.round(FAR_PX * 0.55)), 14);
export function farLabelHides(items, z) {
  const hide = new Set(), kept = [];
  if (!(z > 0)) return hide;
  for (const it of [...items].sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1))) {
    const f = it.f || 1, hw = farLabelWidth(it.text) * f / 2 / z, hh = FAR_LABEL_H * f / 2 / z;
    if (kept.some(k => Math.abs(k.cx - it.cx) < k.hw + hw && Math.abs(k.cy - it.cy) < k.hh + hh)) hide.add(it.id);
    else kept.push({cx:it.cx, cy:it.cy, hw, hh});
  }
  return hide;
}

// 미니맵에 담을 전체 범위(2026-12-30 사용자 요청 — 전체 네모 안에 지금 보이는 네모): 모든 칸과 지금 보이는 자리(seen)를 함께 감싼다.
// 화면을 축소하거나 칸 밖으로 옮기면 전체가 넓어져 칸이 작아지고, 확대하면 칸을 감싼 범위로 돌아와 보이는 네모만 작아진다. 칸이 없으면 빈 목록(지도 없음).
export const miniWhole = (rects, seen) => (rects.some(Boolean) && seen ? [...rects, seen] : rects);
// 미니맵: 모든 칸(rects, 판 좌표)을 감싼 범위를 w×h 칸에 맞춘다(가장자리 pad, 가로·세로 같은 비율, 가운데 맞춤).
// 돌려주는 것 {x, y, s, ox, oy} — 판 좌표 p → 미니맵 (ox + (p.x - x) * s, oy + (p.y - y) * s). 칸이 없으면 null.
export function miniLayout(rects, w, h, pad = 6) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) { if (!r) continue; x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + (r.w || 0)); y1 = Math.max(y1, r.y + (r.h || 0)); }
  if (!Number.isFinite(x0)) return null;
  const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0), s = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
  return {x:x0, y:y0, s, ox:(w - bw * s) / 2, oy:(h - bh * s) / 2};
}
// 미니맵 점(px) → 판 좌표, 판 사각형 → 미니맵 사각형.
export const fromMini = (m, px, py) => ({x:m.x + (px - m.ox) / m.s, y:m.y + (py - m.oy) / m.s});
export const toMini = (m, r) => ({x:m.ox + (r.x - m.x) * m.s, y:m.oy + (r.y - m.y) * m.s, w:r.w * m.s, h:r.h * m.s});

// 이 가지만 보기: 그 칸과 그 아래 전부.
export const focusIds = (tree, id) => new Set([id, ...descendants(tree, id)]);
// 찾은 주제로 갈 때 펴야 할 접힌 윗가지(가까운 것부터).
export function ancestorsOf(tree, id) {
  const out = []; let cur = id;
  while (tree.parentOf.has(cur)) { cur = tree.parentOf.get(cur); out.push(cur); }
  return out;
}
// 찾은 주제 목록에 보일 개수(나머지는 '외 N개').
export const FIND_SHOW = 30;
