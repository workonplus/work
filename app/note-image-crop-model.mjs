// NOTE-사진자르기(사용자 12/5 "사진 자르기 가능하게. 넣은 후 잘라서 본문에 쓰기"): 자르기 틀의 순수 계산.
// DOM·네트워크 없음(node --test). 화면은 note-image-crop.js, 잘린 사진은 노트의 기존 [사진] 길(비공개 노트 첨부)로 올라간다.
// 틀은 {x, y, w, h}(읽어 온 사진 픽셀). 손잡이 이름: nw n ne e se s sw w.
import {isShot} from './home-day-photos-model.mjs';

export const MIN_SIDE = 24;      // 틀 한 변 최소(px)
export const OUT_MAX = 2000;     // 잘린 사진의 긴 변 상한(px)
export const JPEG_QUALITY = 0.9;
export const RATIOS = Object.freeze([
  {key: 'free', text: '자유'}, {key: '1:1', text: '1:1', value: 1}, {key: '4:3', text: '4:3', value: 4 / 3},
  {key: '16:9', text: '16:9', value: 16 / 9}, {key: 'orig', text: '원본 비율'},
]);
export const HANDLES = Object.freeze(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = v => typeof v === 'number' && Number.isFinite(v);

/** 고른 비율 key → 숫자(가로/세로) 또는 null(자유). */
export function ratioValue(key, width, height) {
  if (key === 'orig') return width > 0 && height > 0 ? width / height : null;
  const r = RATIOS.find(x => x.key === key);
  return r && r.value ? r.value : null;
}
export const fullRect = (W, H) => ({x: 0, y: 0, w: W, h: H});
export const isFull = (r, W, H) => !!r && r.x === 0 && r.y === 0 && r.w === W && r.h === H;

/** 틀을 사진 안·최소 크기로. */
export function clampRect(r, W, H, min = MIN_SIDE) {
  const m = Math.min(min, W, H);
  const w = clamp(Math.round(r.w), m, W), h = clamp(Math.round(r.h), m, H);
  return {x: clamp(Math.round(r.x), 0, W - w), y: clamp(Math.round(r.y), 0, H - h), w, h};
}
/** 비율을 정하면 그 비율로 가장 큰 틀(가운데 기준, 지금 틀 안에서). 자유(null)면 그대로. */
export function applyRatio(r, ratio, W, H, min = MIN_SIDE) {
  if (!ratio) return clampRect(r, W, H, min);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  let w = r.w, h = r.w / ratio;
  if (h > r.h) { h = r.h; w = h * ratio; }
  return fit({x: cx - w / 2, y: cy - h / 2, w, h}, ratio, W, H, min);
}
// 비율을 지키며 사진 안에 들어가게(넘치면 줄이고, 최소보다 작으면 키운다).
function fit(r, ratio, W, H, min) {
  let {w, h} = r;
  if (w > W) { w = W; h = w / ratio; }
  if (h > H) { h = H; w = h * ratio; }
  const m = Math.min(min, W, H);
  if (w < m) { w = m; h = w / ratio; }
  if (h < m) { h = m; w = h * ratio; }
  w = Math.min(w, W); h = Math.min(h, H);
  return {x: clamp(Math.round(r.x), 0, W - Math.round(w)), y: clamp(Math.round(r.y), 0, H - Math.round(h)), w: Math.round(w), h: Math.round(h)};
}
/** 안쪽을 끌어 옮기기. */
export function moveRect(r, dx, dy, W, H) {
  return {...r, x: clamp(Math.round(r.x + dx), 0, W - r.w), y: clamp(Math.round(r.y + dy), 0, H - r.h)};
}
/** 손잡이를 (dx, dy)만큼 끌기. ratio가 있으면 그 비율을 지킨다(반대쪽 모서리·변 가운데가 고정). */
export function resizeRect(r, handle, dx, dy, W, H, ratio = null, min = MIN_SIDE) {
  const m = Math.min(min, W, H);
  let L = r.x, T = r.y, R = r.x + r.w, B = r.y + r.h;
  if (handle.includes('w')) L = clamp(L + dx, 0, R - m);
  if (handle.includes('e')) R = clamp(R + dx, L + m, W);
  if (handle.includes('n')) T = clamp(T + dy, 0, B - m);
  if (handle.includes('s')) B = clamp(B + dy, T + m, H);
  if (!ratio) return {x: Math.round(L), y: Math.round(T), w: Math.round(R - L), h: Math.round(B - T)};
  const side = handle.length === 1; // 변 손잡이: 그 변만 움직이고 다른 쪽은 비율로 따라온다(가운데 기준)
  let w = R - L, h = B - T;
  if (side && (handle === 'n' || handle === 's')) w = h * ratio;
  else if (side) h = w / ratio;
  else if (w / h > ratio) w = h * ratio; else h = w / ratio;
  // 고정점: 끄는 모서리의 반대쪽(변이면 가운데)
  let x = handle.includes('w') ? r.x + r.w - w : handle.includes('e') ? r.x : r.x + (r.w - w) / 2;
  let y = handle.includes('n') ? r.y + r.h - h : handle.includes('s') ? r.y : r.y + (r.h - h) / 2;
  // 사진 밖으로 나가면 비율을 지키며 줄인다
  const maxW = handle.includes('w') ? r.x + r.w : handle.includes('e') ? W - r.x : 2 * Math.min(r.x + r.w / 2, W - r.x - r.w / 2);
  const maxH = handle.includes('n') ? r.y + r.h : handle.includes('s') ? H - r.y : 2 * Math.min(r.y + r.h / 2, H - r.y - r.h / 2);
  const k = Math.min(1, maxW / w, maxH / h);
  if (k < 1) { const ow = w, oh = h; w *= k; h *= k; x += handle.includes('w') ? ow - w : handle.includes('e') ? 0 : (ow - w) / 2; y += handle.includes('n') ? oh - h : handle.includes('s') ? 0 : (oh - h) / 2; }
  return fit({x, y, w, h}, ratio, W, H, m);
}
/** 방향키: 틀 위치 이동(mode 'move') 또는 크기(mode 'size', 오른쪽 아래 모서리 기준). 1%, Shift 5%. */
export function keyRect(r, key, shift, W, H, ratio = null, mode = 'move') {
  const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[key];
  if (!d) return r;
  const step = Math.max(1, Math.round(Math.max(W, H) * (shift ? 0.05 : 0.01)));
  return mode === 'size' ? resizeRect(r, 'se', d[0] * step, d[1] * step, W, H, ratio) : moveRect(r, d[0] * step, d[1] * step, W, H);
}
/** 잘린 사진 크기: 긴 변은 OUT_MAX까지(작은 사진은 그대로). */
export function outputSize(r, max = OUT_MAX) {
  const k = Math.min(1, max / Math.max(r.w, r.h, 1));
  return {width: Math.max(1, Math.round(r.w * k)), height: Math.max(1, Math.round(r.h * k))};
}
/** 읽어 온 그림을 화면 칸(maxW×maxH)에 맞추는 배율(키우지 않는다). */
export function fitScale(W, H, maxW, maxH) {
  return W > 0 && H > 0 ? Math.min(1, maxW / W, maxH / H) : 1;
}
export const isRect = r => !!r && [r.x, r.y, r.w, r.h].every(finite) && r.w > 0 && r.h > 0;
// from = 원본 파일 이름: 화면 갈무리를 자른 사진은 이름에 그 표시를 이어받는다(요청 4844번 — 이름으로 갈무리를 알아보는 곳이 자른 뒤에도 알아보게).
export const cropName = (when = new Date(), from = '') => {
  const p = n => String(n).padStart(2, '0');
  return `${isShot({name:from}) ? '화면 캡처 자름' : '사진 자름'} ${when.getFullYear()}${p(when.getMonth() + 1)}${p(when.getDate())}-${p(when.getHours())}${p(when.getMinutes())}${p(when.getSeconds())}.jpg`;
};

// ── 칸에 맞춰 자르기(NOTE-사진칸자르기, 이슈 3663): 사진 묶음 칸(4:3)에 사진을 꽉 채우고 확대·옮겨 자른 자리만 정한다(원본 파일은 그대로).
// 상태 {z, px, py}: z = 칸에 꽉 찬 크기의 몇 배(1~4), px·py = 보이는 부분(0~1, CSS object-position과 같은 뜻 — 칸 밖으로 넘친 길이 중 왼쪽·위로 밀린 몫).
// 저장 값은 사진 마디의 zoom(%, 100은 저장 안 함)·posx·posy(0~100, 50은 저장 안 함) — ed-schema.mjs photoLook, 그리기는 ed-doc.css .ed-zoom.
// 창(note-image-crop.js openFrameCrop)과 칸(ed-doc.css)이 같은 식이라 창에서 본 모양 그대로 칸에 보인다:
//   그린 배율 s = 꽉 참 배율 c × z, 사진 왼쪽 끝 = −(사진 폭×s − 칸 폭) × px.
export const FRAME_RATIO = 4 / 3;
export const ZOOM_MIN = 1, ZOOM_MAX = 4;
export const ZOOM_STEP = 0.25;   // [+]·[−] 한 번
const clamp01 = v => Math.min(1, Math.max(0, v));
const zoomIn = z => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, finite(z) ? z : ZOOM_MIN));
/** 저장된 사진 마디 값 → 창의 처음 상태. 값이 없거나 이상하면 꽉 참·가운데. */
export function frameStart(attrs = {}) {
  const pct = (v, lo, hi, d) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  return {z: pct(attrs.zoom, 100, 400, 100) / 100, px: pct(attrs.posx, 0, 100, 50) / 100, py: pct(attrs.posy, 0, 100, 50) / 100};
}
/** 창 상태 → 사진 마디에 저장할 값(정수 %, 기본값은 null = 저장 안 함). */
export function frameSaved(st) {
  const zoom = Math.round(zoomIn(st.z) * 100), posx = Math.round(clamp01(st.px) * 100), posy = Math.round(clamp01(st.py) * 100);
  return {zoom: zoom === 100 ? null : zoom, posx: posx === 50 ? null : posx, posy: posy === 50 ? null : posy};
}
/** 사진(W×H)을 칸(Fw×Fh)에 그릴 자리: 배율 s, 그린 크기 w·h, 칸 기준 왼쪽 위 left·top(0 이하), 넘친 길이 ox·oy. */
export function frameFit(W, H, Fw, Fh, st) {
  const c = W > 0 && H > 0 ? Math.max(Fw / W, Fh / H) : 1, s = c * zoomIn(st.z);
  const w = W * s, h = H * s, ox = Math.max(0, w - Fw), oy = Math.max(0, h - Fh);
  return {c, s, w, h, ox, oy, left: -ox * clamp01(st.px), top: -oy * clamp01(st.py)};
}
// 넘친 길이가 거의 없는 쪽(사진이 칸과 딱 맞는 쪽)은 보이는 부분 값을 그대로 둔다(움직일 곳이 없다).
const posOf = (edge, over, keep) => (over > 0.5 ? clamp01(-edge / over) : keep);
/** 끌어 옮기기: 사진을 화면에서 (dx, dy)px 옮긴 상태. 칸 밖으로 빈 곳이 보이지 않게 멈춘다. */
export function framePan(W, H, Fw, Fh, st, dx, dy) {
  const g = frameFit(W, H, Fw, Fh, st);
  return {z: zoomIn(st.z), px: posOf(g.left + dx, g.ox, st.px), py: posOf(g.top + dy, g.oy, st.py)};
}
/** 확대·축소: 칸 안의 한 점(fx, fy — 손가락 사이 가운데·휠 자리·칸 가운데)이 가리키던 사진 자리를 그대로 두고 배율을 z로. */
export function frameZoom(W, H, Fw, Fh, st, z, fx = Fw / 2, fy = Fh / 2) {
  const g = frameFit(W, H, Fw, Fh, st), nz = zoomIn(z);
  const u = (fx - g.left) / g.s, v = (fy - g.top) / g.s; // 그 점이 가리키는 사진 자리(사진 픽셀)
  const n = frameFit(W, H, Fw, Fh, {z: nz, px: 0, py: 0});
  return {z: nz, px: posOf(fx - u * n.s, n.ox, st.px), py: posOf(fy - v * n.s, n.oy, st.py)};
}
/** 같은 모양인가(저장 값 기준). */
export const sameFrame = (a, b) => { const x = frameSaved(a), y = frameSaved(b); return x.zoom === y.zoom && x.posx === y.posx && x.posy === y.posy; };
/** 칸 크기: 창 안 자리(roomW×roomH)에 4:3 칸이 들어가는 가장 큰 크기(정수 px). */
export function frameBox(roomW, roomH, ratio = FRAME_RATIO) {
  let w = Math.max(80, roomW), h = w / ratio;
  if (h > roomH) { h = Math.max(60, roomH); w = h * ratio; }
  return {w: Math.round(w), h: Math.round(h)};
}

// ── 보드 사진 자르기(BOARD-사진붙이기 ③, 이슈 3673 사용자 결정 '원본 그대로, 자른 자리만 저장'): 자른 자리를 사진 크기에 대한 비율 네 개(0~1, 소수 4자리)로.
// 보드 카드 자리 값(노트 metadata.boards[보드].crop)에 저장하고, 보드는 원본 사진에서 그 부분만 보인다. 같은 사진의 노트 본문·다른 보드는 그대로.
export const CROP_MIN = 0.01;
const q4 = v => Math.round(v * 10000) / 10000;
/** 저장된 자른 자리 모양 검사: {x, y, w, h} 모두 0~1, 폭·높이 CROP_MIN 이상, 사진 안. */
export function cropOk(c) {
  if (!c || typeof c !== 'object' || ![c.x, c.y, c.w, c.h].every(finite)) return false;
  return c.x >= 0 && c.y >= 0 && c.w >= CROP_MIN && c.h >= CROP_MIN && c.w <= 1 && c.h <= 1 && c.x + c.w <= 1.0001 && c.y + c.h <= 1.0001;
}
/** 틀(사진 픽셀) → 저장할 비율. 꽉 찬 틀(자르지 않음)은 null. */
export function rectToCrop(r, W, H) {
  if (!isRect(r) || !(W > 0) || !(H > 0) || isFull(r, W, H)) return null;
  const c = {x: q4(r.x / W), y: q4(r.y / H), w: q4(r.w / W), h: q4(r.h / H)};
  return cropOk(c) ? c : null;
}
/** 저장된 비율 → 틀(사진 픽셀). 없거나 이상하면 꽉 찬 틀. */
export function cropToRect(c, W, H) {
  return cropOk(c) ? clampRect({x: c.x * W, y: c.y * H, w: c.w * W, h: c.h * H}, W, H) : fullRect(W, H);
}
/** 같은 자른 자리인가(null = 자르지 않음). */
export const sameCrop = (a, b) => (!cropOk(a) && !cropOk(b)) || (cropOk(a) && cropOk(b) && ['x', 'y', 'w', 'h'].every(k => q4(a[k]) === q4(b[k])));
