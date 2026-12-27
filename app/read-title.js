// RTB2(2026-12-10 사용자 결정, 요청 3992): [읽기] 화면의 머리 제목 한 칸을 만드는 부품. 그리는 주인은 topbar-actions.js 하나(폰 앱 머리 줄 이름 칸,
// PC 맨 위 위치 줄 마지막 칸)이고, 이 파일은 그 칸에 넣을 마디만 만든다(뜻은 read-bar-model.mjs titleOf 한 곳).
// - RLB1(2026-12-10 사용자 결정, 요청 4014): 글자는 네 화면 모두 '읽기'. 읽을 거리 칸(전체·추천·아스날·돌아보기)에서만 옆에 작은 단추 '추천 ▾'(고른 것 이름) —
//   누르면 read-bar.js가 바로 아래에 [전체 · 추천 · 아스날 · 돌아보기] 고르기 창을 연다. 저장한 글은 '읽기' 글자만(지금 칸은 아래 막대가 보인다).
// ▾는 CSS(.read-title-pick::after)라 글자(textContent — 화면 이름을 읽는 곳들)는 이름 그대로다.
import {titleOf, isReadView} from './read-bar-model.mjs';

/** 읽기 화면이면 제목 {text, pick}, 아니면 null. */
export const readTitle = view => (isReadView(view) ? titleOf(view) : null);

/** 제목 마디: 글자 '읽기'(.read-title-name) + 읽을 거리 칸이면 옆 작은 고르기 단추 '전체 ▾'(.read-title-pick). page: PC 위치 줄의 '지금 화면' 표시(aria-current). */
export function readTitleNode(title, {page = false} = {}) {
  const box = document.createElement('span');
  box.className = 'read-title';
  if (page) box.setAttribute('aria-current', 'page');
  const name = document.createElement('span');
  name.className = 'read-title-name';
  name.textContent = title?.text || '';
  box.append(name);
  if (!title?.pick) return box;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'read-title-pick';
  b.dataset.readPick = '';
  b.setAttribute('aria-haspopup', 'true');
  b.setAttribute('aria-expanded', 'false');
  b.setAttribute('aria-controls', 'readPickMenu');
  b.setAttribute('aria-label', `읽을 거리 선택: ${title.pick}`);
  b.textContent = title.pick;
  box.append(b);
  return box;
}
