// V91-RD1 읽기-머리다시보기(사용자 2026-12-08 12:48, 시안 docs/design/approved/read-head-reveal.html): 글 읽기 화면(읽을 거리·추천·저장한 글)에서
// 아래로 밀면 글 머리(매체·날짜 줄·제목·원문 막대)가 지금처럼 위로 사라지고, 위로 조금 밀면 그 머리가 화면 맨 위에 붙어 다시 보인다.
// 이 파일은 '보일까 숨길까'만 정한다(DOM·시간·서버 없음). 그리는 쪽은 read-head-reveal.js 하나.
//
// 머리는 CSS sticky라 자리를 그대로 차지한다(글이 밀리지 않음). '붙은 때'(stuck = 제자리를 벗어나 맨 위에 붙은 때)에만 보임/숨김이 뜻이 있다.
// 아직 붙기 전(맨 위 근처)에는 머리가 제자리에서 글과 함께 올라가는 중이라 늘 보이게 둔다.
// 작게 흔드는 스크롤에 반응하지 않는 문턱: 같은 방향으로 이만큼 모여야 바뀌고, 방향이 바뀌면 모은 거리를 새로 센다.
export const REVEAL_UP_PX = 28;   // 위로 이만큼 밀면 머리가 보인다(손가락·휠 한 번 가볍게 건드린 정도는 안 됨)
export const HIDE_DOWN_PX = 14;   // 아래로 이만큼 밀면 머리가 숨는다(읽으러 내려가는 중에는 빨리 비켜 준다)

export const JUMP_PX = 800;       // 한 번에 이만큼 이상 옮겨 가면 손·휠로 민 게 아니라 '그 자리로 가기'(밑줄 위치로·찾기 등) — 머리는 비켜 준다(고른 자리를 가리지 않게)

export const idleReveal = () => ({lastY: null, run: 0, shown: true});

/** 스크롤 위치 y(아래로 갈수록 커짐)와 '붙은 때인가'로 다음 상태. 같은 입력 흐름이면 같은 결과(순수). */
export function nextReveal(prev, {y, stuck}) {
  const s = prev || idleReveal();
  if (!Number.isFinite(y)) return s;
  if (!stuck) return {lastY: y, run: 0, shown: true};
  if (s.lastY == null) return {lastY: y, run: 0, shown: s.shown};
  const dy = y - s.lastY;
  if (!dy) return s;
  if (Math.abs(dy) >= JUMP_PX) return {lastY: y, run: 0, shown: false};
  const run = (dy > 0) === (s.run > 0) && s.run !== 0 ? s.run + dy : dy; // 방향이 바뀌면 새로 센다
  let shown = s.shown;
  if (run <= -REVEAL_UP_PX) shown = true;
  else if (run >= HIDE_DOWN_PX) shown = false;
  return {lastY: y, run, shown};
}

/** 글을 고르는 중이거나(고른 글 줄이 떠 있음) 키보드·메뉴가 머리 안에 있으면 머리를 새로 보이게 하지 않는다/숨기지 않는다는 판정은 쓰는 쪽(CSS·모듈)이 한다. */
export function revealVisible({shown, stuck, picking = false}) {
  if (!stuck) return true;
  if (picking) return false;
  return !!shown;
}
