// NRS1 글 속 사진 자리(이슈 4824): 한 번 본 사진의 크기를 기억해, 다시 그릴 때 처음부터 그 크기로 자리를 잡는다.
// 원인: 읽기 ↔ 수정은 글을 새로 그리는데, 사진은 작은 빈 칸으로 그렸다가 그림이 뜨는 순간 제 높이로 커졌다. 이미 받아 둔 사진 한 장은
// 자리를 맞춘 바로 그 화면에서 떠서, 브라우저가 스크롤을 맞춰 줄 기준을 잡기 전에 글이 사진 높이만큼 밀렸다(여러 장은 늦게 떠서 가려졌다).
// 그림 주소가 아니라 가로·세로 숫자만, 이 화면의 메모리에만 둔다.
const sizes = new Map();
export function rememberPhoto(src, img) {
  if (src && img?.naturalWidth > 0 && img.naturalHeight > 0) sizes.set(src, {w: img.naturalWidth, h: img.naturalHeight});
}
// 그림과 같은 모양 규칙(.ed-photo-img)을 받는 빈 칸. 크기를 모르면 null(처음 보는 사진은 예전처럼 작은 칸).
// guess: 처음 보는 사진도 흔한 사진 크기(가로 4:3, 글 폭까지)로 자리를 잡아 둔다 — 사진이 뜰 때 아래 글이 덜 밀리게(저장한 글, 요청 5504번).
const GUESS = {w: 1600, h: 1200};
// ratio: 본문에 저장된 가로÷세로가 있으면 4:3 대신 그 비율로.
export function photoRoom(src, {guess = false, ratio = 0} = {}) {
  const size = sizes.get(src) || (guess ? (ratio > 0 ? {w: GUESS.w, h: Math.round(GUESS.w / ratio)} : GUESS) : null); if (!size) return null;
  const room = document.createElement('span');
  room.className = 'ed-photo-img ed-photo-room'; room.setAttribute('aria-hidden', 'true');
  room.style.setProperty('--ed-room-w', `${size.w}px`); room.style.setProperty('--ed-room-ar', `${size.w} / ${size.h}`);
  return room;
}
