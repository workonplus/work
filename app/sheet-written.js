// 새로 쓰는 아래 판의 '쓰던 것이 있나'(요청 5553번) — bottom-sheet.js의 dirty로 준다. 글 칸·고른 칩·고른 사진을 견주고 찾기 칸과 저절로 들어온 그림(data-auto)은 뺀다. 화면 메모리만.
// 닫는 길 네 가지(뒤로가기·바깥 누르기·밀기·Esc)와 판의 ✕(leave)가 먼저 [머물기]·[닫기]를 묻는다. 저장한 뒤·[취소]는 close(묻지 않음).
export const writtenKey = box => JSON.stringify([...box.querySelectorAll('input:not([type=search],[type=file]),textarea,select,[aria-pressed],img[src^="blob:"]:not([data-auto])')].map(el => el.getAttribute('aria-pressed') ?? (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value ?? el.src)));
/** 처음 부른 때(판이 첫 모양을 다 채운 바로 뒤)와 달라졌나. */
export function written() {
  let start = null;
  return panel => { const now = writtenKey(panel); start ??= now; return now !== start; };
}
