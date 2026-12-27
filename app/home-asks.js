// UI-앱안알림 3단계(docs/design/in-app-notices.md 5절, 사용자 결정 A4) → S52-20: 다른 화면에서도 '잊지 말기'(처리 안 한 것)가 있음을 알리는 메뉴 '홈' 표시의 상태 주인 하나.
// 폰(760px 이하) 하단바 '홈' 그림 오른쪽 위 작은 점(숫자 없음), 폴드 펼침·PC 왼쪽 메뉴 '홈' 옆 옅은 숫자(배지 아님). 1건 이상일 때만.
// HOME-잊지말기한줄(2026-11-29 사용자 결정 시안 B, docs/design/approved/home-forget-line.md): 홈 '오늘 한 장' 칸 끝 '잊지 말기 n ›' 입구도
//   이 값 하나를 읽는다(그리는 곳은 칸 주인 journal.js + 모양 home-forget-line.js). 값이 바뀌면 HOME_ASKS_EVENT를 알린다.
// 숫자는 새로 읽지 않는다: 홈(home-summary.js)과 잊지 말기 목록(forget-list.js)이 같은 셈 함수로 센 값을 알려 준다.
// 화면에는 #appView의 data-home-asks·--kptu-home-asks 두 값만 둔다. 메뉴 버튼은 그 주인(index.html·menu-layout.js)이 그리고, 모양은 CSS(notice-bar.css)가 이 값을 읽어 그린다.
// 기기 저장 없음(이 탭 메모리). 로그인한 사람이 바뀌면 지운다.
// 홈 메뉴 숫자 = 처리 전 '잊지 말기' 건수. 메뉴·읽어 주는 이름에 쓰는 말 하나.
export const homeAsksWord = n => `잊지 말기 ${Number.isInteger(n) && n > 0 ? n : 0}건`;
export const HOME_ASKS_EVENT = 'kptu:home-asks-changed';
let count = 0;
let known = false; // 이 사람의 숫자를 한 번이라도 받았는지(홈 줄은 받은 뒤에 한 번에 그린다 — 깜박임 없음)
function paint() {
  const app = document.getElementById('appView');
  if (!app) return;
  if (count > 0) {
    app.dataset.homeAsks = String(count);
    app.style.setProperty('--kptu-home-asks', `"${count > 99 ? '99+' : count}"`);
    // UI-색범례(요청 4514): 숫자·점이 무엇을 세는지 — PC 메뉴는 '잊지 말기 n' 글자로 옆에, 폰 점·좁은 칸은 읽어 주는 이름과 길게 누르기 말풍선(title)으로.
    app.style.setProperty('--kptu-home-asks-text', `"잊지 말기 ${count > 99 ? '99+' : count}"`);
  } else {
    delete app.dataset.homeAsks;
    app.style.removeProperty('--kptu-home-asks');
    app.style.removeProperty('--kptu-home-asks-text');
  }
  for (const el of document.querySelectorAll('#appView > .app-nav .sidebar-brand, #appView > .mobile-tabs > button[data-view="home"]')) {
    const base = el.dataset.homeName || (el.dataset.homeName = el.getAttribute('aria-label') || '홈');
    el.setAttribute('aria-label', count > 0 ? `${base}, ${homeAsksWord(count)}` : base);
    if (count > 0) el.setAttribute('title', homeAsksWord(count) + ' 처리 전'); else el.removeAttribute('title');
  }
}
// n: 0 이상 정수 = 지금 센 값(받음), 그 밖 = 아직 모름(표시를 내리고, 홈 줄은 숫자를 받을 때까지 기다린다).
// 셈이 실패한 때는 부르는 쪽이 0을 넘긴다(틀린 점을 남기지 않고, 홈 칸이 끝없이 기다리지 않게).
export function setHomeAsks(n) {
  const nextKnown = Number.isInteger(n) && n >= 0;
  const next = nextKnown ? n : 0;
  if (next === count && nextKnown === known) return;
  count = next; known = nextKnown; owner = ownerNow(); paint();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HOME_ASKS_EVENT, {detail: {count, known}}));
}
export const homeAsks = () => count;
export const homeAsksKnown = () => known;
// HOME-잊지말기숫자(S61-44): 같은 사람의 로그인 이어 가기(토큰 새로 받기)에도 이 알림이 오므로, 표시는 사람이 바뀐 때만 내린다.
const ownerNow = () => { try { return window.KPTURuntime?.context?.read?.()?.user?.id || ''; } catch { return ''; } };
let owner = ''; // 지금 표시한 숫자를 센 사람(setHomeAsks 때)
if (typeof window !== 'undefined') window.addEventListener('kptu:session-changed', () => { const next = ownerNow(); if (next && next === owner) return; owner = next; setHomeAsks(null); });
