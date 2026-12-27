// SPEEDNAV(요청 #4488): 처음 여는 화면도 메뉴를 누르면 곧바로 반응한다. 화면 프로그램·자료를 받는 동안(view-loader.js load) 앞 화면이 그대로 있으면
// 누른 것이 안 먹은 것처럼 보였다. 그동안 본문 자리에 글·목록 모양의 회색 빈 줄(공용 기다림, wait-state.js)을 덮어 두고, 다 받아 라우터가 화면을 바꾸면 걷는다.
// - 화면 자신의 기본 모양을 먼저 그렸다가 바꾸지 않는다(한 번에 그리기 그대로 — 이 덮개는 어느 화면의 모양도 아니다).
// - OPEN_AFTER_MS 안에 열리면 아무것도 보이지 않는다(번쩍임 없음). 라우터·주소·기록·떠나기 물음은 건드리지 않는다.
// - 쓰던 글이 있는 칸에 커서가 있으면 덮지 않는다(떠나기 물음이 먼저일 수 있음).
import {waitEl} from './wait-state.js';
export const OPEN_AFTER_MS = 60;
const EDITING = 'input,textarea,select,[contenteditable]:not([contenteditable="false"])';
let cover = null, timer = 0;
const shownPanel = () => [...document.querySelectorAll('#appView .view-panel')].find(p => !p.classList.contains('hidden') && p.getClientRects().length) || null;
function closeCover() { clearTimeout(timer); timer = 0; cover?.remove(); cover = null; }
function openCover() {
  const panel = shownPanel();
  if (cover || !panel || panel.contains(document.activeElement) && document.activeElement.matches(EDITING)) return;
  const box = panel.getBoundingClientRect(), line = document.querySelector('#appView>.app-topline')?.getBoundingClientRect();
  cover = document.createElement('div');
  cover.className = 'opening-view'; cover.dataset.openingView = '';
  cover.style.left = `${Math.max(0, box.left)}px`; cover.style.width = `${Math.min(innerWidth, box.width)}px`;
  cover.style.top = `${Math.max(box.top, line?.height ? line.bottom : 0, 0)}px`;
  cover.append(waitEl({rows: 8, h: 28}));
  document.querySelector('#appView').append(cover);
}
// 화면 하나를 열기 시작함. 돌려준 함수는 그 열기가 끝나거나 실패했을 때 부른다(그 사이 다른 화면을 눌렀으면 아무 일도 하지 않음).
// now: 기다리지 않고 바로 덮는다(폰 공유로 뒤에 있던 앱이 앞으로 나오는 순간 — 앞 화면이 번쩍이지 않게, share-land.js).
let asked = 0;
export function openingView({now = false} = {}) {
  const mine = ++asked;
  if (now) { clearTimeout(timer); timer = 0; openCover(); }
  else if (!cover) { clearTimeout(timer); timer = setTimeout(() => { timer = 0; openCover(); }, OPEN_AFTER_MS); }
  return () => { if (mine === asked) closeCover(); };
}
if (typeof window !== 'undefined') {
  window.addEventListener('kptu:view-changed', () => { asked++; closeCover(); });
  window.KPTUOpeningView = openingView; // 라우터(app-router.js — 모듈이 아닌 파일)의 늦은 불러오기가 같은 부품을 쓴다
}
