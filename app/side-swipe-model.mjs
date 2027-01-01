// 좌우 밀기로 탭·칩·보기를 넘기는 판정 한 곳(V93-SW1, 요청 3882번 — 2026-12-09 사용자 "글 읽으면서 상하 스크롤 의도로 스크롤 했는데
// 좌우로 받아들이고 원치 않은 탭변경"). DOM 없는 계산만 둔다. 손가락을 붙이는 곳은 side-swipe.js 하나.
// 쓰는 곳은 side-swipe.js 머리말에 적는다(노트 보기 등). 숫자를 화면마다 따로 두지 않는다.
//
// 원인(사실): 옛 판정은 손가락을 댄 곳과 뗀 곳 두 점만 봤다(가로 60~70px 이상·세로의 2배 이상). 그래서
//  ① 위아래로 굴리다 되돌아와 뗀 손가락(세로로 많이 움직였지만 뗀 곳은 처음 높이 근처)이 옆으로 조금 흘렀으면 탭이 바뀌었고,
//  ② 엄지로 굴릴 때 생기는 비스듬한 호(가로가 세로의 2배쯤)도 탭 넘기기로 읽혔고,
//  ③ 화면이 이미 위아래로 굴러간 뒤에도 탭이 바뀌었다.
// 새 판정:
//  1. 방향 잠금: 손가락이 처음 LOCK_PX 움직인 방향으로 그 밀기 전체를 잠근다. 그때 가로가 세로의 LOCK_RATIO배 이상일 때만 '가로',
//     아니면 '세로'. 세로로 잠긴 밀기는 그 뒤 어떻게 움직여도 넘기지 않는다.
//  2. 가로로 잠겼어도 뗄 때 가로 이동이 밀기 동안 가장 크게 벗어난 세로 거리의 RATIO배 이상이어야 한다(되돌아온 세로도 센다).
//  3. 거리: 화면 폭의 MIN_FRAC 이상(그리고 MIN_PX 이상) — 또는 빠른 튕기기(FLICK_MS 안에 FLICK_PX 이상).
//  4. 오래 끈 손가락(MAX_MS 넘음)·두 손가락·밀기 동안 화면이 위아래로 굴러간 손짓은 넘기지 않는다.
//  5. 화면 왼쪽·오른쪽 끝 EDGE_SKIP 안에서 시작하면 폰 뒤로가기 몸짓(안드로이드는 양쪽 끝) 몫이라 넘기지 않는다.
//  6. 움직임 알림 하나가 앞 점에서 JUMP_PX 넘게 튄 점은 손가락 길로 치지 않는다(늦게 온 앞 손짓의 점 등 — 사실: 시험 브라우저에서
//     앞 손짓의 마지막 움직임이 다음 손짓 중간에 늦게 도착했다). 손가락은 알림 한 번(약 8~16ms) 사이에 200px를 못 간다.
// 숫자 근거는 tests/side-swipe-model.test.mjs와 PR 본문.
export const LOCK_PX = 12;
export const LOCK_RATIO = 2;
export const RATIO = 2.5;
export const MIN_PX = 60;
export const MIN_FRAC = 0.2;
export const FLICK_PX = 45;
export const FLICK_MS = 250;
export const MAX_MS = 1000;
export const EDGE_SKIP = 24;
export const JUMP_PX = 200;

const num = v => Number.isFinite(Number(v));

/** 손가락을 댄 때. width = 화면 폭(모르면 0 → 폭 비율 없이 MIN_PX만, 오른쪽 끝 검사 없음). */
export function startSwipe({x, y, t = 0, width = 0}) {
  if (![x, y].every(num)) return null;
  const w = Number(width) || 0;
  const edge = Number(x) <= EDGE_SKIP || (w > 0 && Number(x) >= w - EDGE_SKIP);
  return {x0: Number(x), y0: Number(y), t0: Number(t) || 0, width: w, axis: edge ? 'none' : '', drift: 0, lx: Number(x), ly: Number(y)};
}

/** 손가락이 움직일 때(움직임마다). 방향이 아직 안 정해졌으면 처음 LOCK_PX에서 정한다. */
export function moveSwipe(track, {x, y}) {
  if (!track || ![x, y].every(num)) return track;
  if (Math.hypot(Number(x) - track.lx, Number(y) - track.ly) > JUMP_PX) return track;
  track.lx = Number(x); track.ly = Number(y);
  const dx = Number(x) - track.x0, dy = Number(y) - track.y0;
  track.drift = Math.max(track.drift, Math.abs(dy));
  if (!track.axis && Math.hypot(dx, dy) >= LOCK_PX) track.axis = Math.abs(dx) >= Math.abs(dy) * LOCK_RATIO ? 'x' : 'y';
  return track;
}

/** 손가락을 뗄 때 → -1(앞) | 1(다음) | 0(넘기지 않음). 왼쪽으로 밀면 다음. scrolled = 밀기 동안 화면이 위아래로 굴러갔는가. */
export function endSwipe(track, {x, y, t = 0, scrolled = false}) {
  if (!track || ![x, y].every(num)) return 0;
  // 움직임 알림 없이 뗀 손가락도(합성 손짓) 같은 잠금 규칙으로. 뗀 점은 손가락이 실제로 뗀 곳이라 튐 검사 없이 센다.
  track.lx = Number(x); track.ly = Number(y);
  moveSwipe(track, {x, y});
  if (track.axis !== 'x' || scrolled) return 0;
  const dx = Number(x) - track.x0, ax = Math.abs(dx);
  const ms = Number(t) > 0 && track.t0 > 0 ? Number(t) - track.t0 : null;
  if (ms !== null && ms > MAX_MS) return 0;
  if (ax < track.drift * RATIO) return 0;
  const far = ax >= Math.max(MIN_PX, track.width * MIN_FRAC);
  const flick = ms !== null && ms <= FLICK_MS && ax >= FLICK_PX;
  if (!far && !flick) return 0;
  return dx < 0 ? 1 : -1;
}

/** 두 점만으로 한 번에 판정(움직임 기록이 없는 곳·시험용). */
export function swipeStep({x0, y0, x1, y1, t0 = 0, t1 = 0, width = 0, scrolled = false}) {
  return endSwipe(startSwipe({x: x0, y: y0, t: t0, width}), {x: x1, y: y1, t: t1, scrolled});
}
