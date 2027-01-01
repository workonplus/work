// 생활 두 칸(식물·옷장 공통 틀 .lw)과 아스날의 목록 | 연 것: 두 칸 판정·칸 붙이기·경계 끌기를 이 파일 한 곳이 맡는다.
// 경계는 칸 폭 공용 부품(split-resize.js) 그대로이고, 폭은 화면 이름(plants·wardrobe·arsenal)별로 서버 설정(view_prefs.split_ratio)에 기억한다. 모양은 life.css 끝의 두 칸 절과 arsenal.css.
import { mountSplitResize } from './split-resize.js';
import { refreshScreenFind } from './screen-find.js';
import { followPane, unfollowPane } from './follow-pane.js';
import { foldSpot } from './fold-spot.js';
import { SPLIT_QUERY, WIDE_BAR_QUERY } from './screen-width.mjs';

// 하나를 열었을 때 목록 | 연 것 두 칸으로 서는 폭 = 공용 칸 나누기 폭(600px~, 2027-01-01 사용자 결정 docs/design/approved/fold-690-life-two.md).
// 펼친 폴드(600~760px, 폰 틀)는 아무것도 열지 않으면 목록이 화면을 다 쓰고, PC 틀(761px~)은 화면마다 지금 그대로다.
const split = matchMedia(SPLIT_QUERY), fold = matchMedia(WIDE_BAR_QUERY);
/** 지금 폭이 펼친 폴드(폰 틀 두 칸)인가. */
export const foldPanes = () => fold.matches;
/** 지금 목록이 보이는가 = 맨 위 찾기 칸이 거를 것이 있는가(요청 5553번: 가려진 목록만 거르던 찾기 칸이 남았다). */
export const lifeListShown = open => !open || split.matches;
/** 두 칸 ↔ 한 칸, 폰 틀 ↔ PC 틀이 바뀔 때마다 한 번. */
export function onPanesChange(run) { split.addEventListener('change', run); fold.addEventListener('change', run); }
/** 목록 칸 처음 폭: 3분의 1, 좁은 화면에서도 그림 칸 두 줄과 머리 단추 한 줄이 서는 256px은 준다(240px은 글꼴이 조금만 넓어도 ⋯가 아랫줄로 내려갔다). */
export const listShare = width => Math.max(1 / 3, 256 / width);
/** 목록 칸 안에서 고른 줄이 보이지 않으면 가운데로 굴린다. */
export function revealIn(list, row) {
  if (!row || !list.clientHeight) return;
  const box = list.getBoundingClientRect(), at = row.getBoundingClientRect();
  if (at.top < box.top || at.bottom > box.bottom) list.scrollTop += at.top - box.top - Math.max(0, (box.height - at.height) / 2);
}

const frames = new Map(); // 틀(.lw) -> 읽던 자리(fold-spot.js)
const listOf = frame => frame.querySelector(':scope > [data-lw-list]'), detailOf = frame => frame.querySelector(':scope > [data-lw-detail]');
// 떠 있는 [+]는 목록 칸 오른쪽 아래에 선다: 목록 칸 오른쪽 끝이 화면 오른쪽에서 얼마나 떨어졌는지를 틀에 적는다(경계를 끌면 따라간다).
const edges = new ResizeObserver(list => { for (const { target } of list) if (target.clientWidth) target.parentElement.style.setProperty('--lw-list-end', `${Math.round(document.documentElement.clientWidth - target.getBoundingClientRect().right)}px`); });
// 칸 붙이기: 펼친 폴드의 두 칸은 공용 follow-pane.js의 폰 틀 길(하단바·전환 줄 위에서 끝나고 따로 굴러감), PC 틀은 life.css가 높이를 정한다.
function seat(frame) {
  const list = listOf(frame), detail = detailOf(frame), on = frame.classList.contains('has-detail');
  if (on && fold.matches) {
    if (detail.classList.contains('kptu-follow-pane')) return;
    window.scrollTo({ top: 0, behavior: 'instant' }); // 목록을 내려 보다 열었으면 화면은 맨 위로 — 이제 두 칸이 굴러간다
    followPane(detail, { reset: false }); edges.observe(list);
  } else { unfollowPane(detail); edges.unobserve(list); }
}
onPanesChange(() => {
  refreshScreenFind();
  for (const [frame, spot] of frames) {
    if (!frame.isConnected) { frames.delete(frame); continue; }
    seat(frame);
    if (!frame.getClientRects().length || !frame.classList.contains('has-detail')) continue;
    spot.restore(); reveal(frame); // 접고 펴도 읽던 줄 그대로(NRS2)
  }
});
const reveal = frame => revealIn(listOf(frame), split.matches && listOf(frame).querySelector('[data-lw-card].is-on'));
/**
 * 상세를 열고 닫을 때 부른다. 목록만일 때는 페이지가, 두 칸일 때는 목록 칸이 굴러가므로 두 칸이 되는 순간 고른 카드가 목록 칸 안에 보이게 맞춘다.
 * 닫을 때 페이지 자리는 부르는 화면(shut)이 되돌린다.
 */
export function syncLifePanes(frame, name, on) {
  const was = frame.classList.contains('has-detail'), detail = detailOf(frame);
  if (!frames.has(frame)) frames.set(frame, foldSpot({ query: split, box: () => detail, text: () => (detail.hidden ? null : detail), key: () => detail.dataset.lwId || '' }));
  frame.classList.toggle('has-detail', on); detail.hidden = !on;
  if (on !== was) seat(frame);
  mountSplitResize({
    container: frame, name, label: '목록과 한 개 보기 칸 폭 조절', defaultShare: listShare,
    list: () => listOf(frame), pane: () => detail,
    active: () => split.matches && frame.isConnected && frame.classList.contains('has-detail'),
  });
  if (on && !was) reveal(frame);
}
