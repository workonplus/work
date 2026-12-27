// 돌아보기 사진의 보이는 자리(위치 맞추기) 계산 한 곳(화면 없음).
// 저장 값 pos = {x, y, s}: 칸 '가운데에 올 점'(사진 안 비율 0~1)과 배율(1~4). 픽셀이 아니라서 칸 비율이 다른 PC·폰에서도 맞춘 부분이 가운데 온다.
// 사진은 늘 칸을 꽉 채운다(가장자리에서 멈춤). box = {W, H, nw, nh}: 칸 크기와 그림 원래 크기.
export const POS_ZOOM_MAX = 4;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round = (v, n) => Math.round(v * n) / n;
const within = (v, min, max) => typeof v === 'number' && v >= min && v <= max; // NaN·무한대·글자는 아니다
export function cleanPos(p) {
  if (!p || typeof p !== 'object' || !within(p.x, 0, 1) || !within(p.y, 0, 1) || !within(p.s, 1, POS_ZOOM_MAX)) return null;
  return {x:round(p.x, 10000), y:round(p.y, 10000), s:round(p.s, 1000)};
}
function sizeOf(s, {W, H, nw, nh}) { const k = Math.max(W / nw, H / nh) * s; return {w:nw * k, h:nh * k}; }
export function placePos(pos, box) {
  const {w, h} = sizeOf(pos.s, box);
  return {w, h, left:clamp(box.W / 2 - pos.x * w, box.W - w, 0), top:clamp(box.H / 2 - pos.y * h, box.H - h, 0)};
}
// 맞춘 적 없는 사진이 지금 보이는 자리(CSS object-position 50% 42%) — 맞추기를 열 때 그림이 튀지 않게.
export function startPos(box) {
  const {w, h} = sizeOf(1, box);
  return {x:(box.W / 2 - (box.W - w) * 0.5) / w, y:(box.H / 2 - (box.H - h) * 0.42) / h, s:1};
}
// 새 자리(left·top) → 저장 값. 이 칸에서 움직일 여지가 없는 축은 전 값을 지킨다(다른 폭에서 맞춘 것을 잃지 않게).
function posAt(prev, s, left, top, box) {
  const {w, h} = sizeOf(s, box);
  return {x:w - box.W > 0.5 ? clamp((box.W / 2 - clamp(left, box.W - w, 0)) / w, 0, 1) : prev.x,
    y:h - box.H > 0.5 ? clamp((box.H / 2 - clamp(top, box.H - h, 0)) / h, 0, 1) : prev.y, s};
}
export function movePos(pos, dx, dy, box) {
  const at = placePos(pos, box), next = posAt(pos, pos.s, at.left + dx, at.top + dy, box);
  return {x:dx ? next.x : pos.x, y:dy ? next.y : pos.y, s:pos.s};
}
// (fx, fy) = 칸 왼쪽 위에서 잰 점. 그 점 아래의 그림이 그대로 있게 확대·축소한다.
export function zoomPos(pos, s, fx, fy, box) {
  const next = clamp(s, 1, POS_ZOOM_MAX); if (next === pos.s) return pos;
  const at = placePos(pos, box), size = sizeOf(next, box);
  return posAt(pos, next, fx - (fx - at.left) / at.w * size.w, fy - (fy - at.top) / at.h * size.h, box);
}
