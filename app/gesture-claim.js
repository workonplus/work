// 손가락 손짓 하나를 누가 가졌는지 적는 한 곳(S73-119 SPLIT-폴드손가락).
// 좌우 밀기로 탭·보기를 넘기는 곳(tab-swipe.js, 노트 보기)은 손을 뗄 때 claimedSince(시작 시각)를 묻고,
// 그 손짓 동안 다른 부품이 손짓을 가졌으면 넘기지 않는다. 가지는 쪽: 줄 밀기(row-swipe.js), 칸 폭 경계(split-resize.js),
// 칸 너비 손잡이(col-resize.js), 높이 손잡이(height-resize.js), 꾹 눌러 집어 든 줄(reorder-drag.js·touch-drag.js — 요청 5553번).
// 원인(사실): 칸 폭 경계를 손가락으로 옆으로 끌면 같은 손짓이 탭 밀기로도 읽혀, [업무 자료]에서 경계를 끌면 [파일] 탭으로 넘어갔다.
// 화면 메모리의 시각 하나뿐이다(기기 저장 없음). 다른 모듈을 부르지 않는다 — 어느 부품이 먼저 불러도 첫 화면 사슬이 늘지 않게.
let claimed = 0, count = 0;
/** 지금 손짓을 이 부품이 가졌다(끄는 동안 움직일 때마다 불러도 된다). */
export function claimGesture() { claimed = Date.now(); count++; }
if (typeof window !== 'undefined') window.addEventListener('kptu:row-grabbed', claimGesture); // 꾹 눌러 집어 든 줄(reorder-drag.js)
/** 지금까지 가진 횟수. 손가락을 댈 때 적어 둔 값과 달라졌으면 그 손짓은 이미 다른 부품 것이다(줄 밀기가 시작 전에 묻는다). */
export const claimCount = () => count;
/** t(손짓을 시작한 때, ms) 뒤로 다른 부품이 손짓을 가졌는가. */
export const claimedSince = t => claimed >= (Number(t) || 0);

