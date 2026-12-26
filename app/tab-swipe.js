// 화면 칸 맨 위 탭 줄의 좌우 밀기(결정 장부 P1 '한 화면 안의 보기 전환은 좌우로 밀어 옮긴다').
// [조직·사업] 큰 탭 줄(org-biz-tabs.js)과 폰 하위 탭 줄(menu-sub-tabs.js)이 같이 쓴다.
// 칸 안 어디서든 옆으로 밀면 옆 탭. 손가락 판정(방향 잠금·세로 굴리기와 구분·받지 않는 곳)은 공용 side-swipe.js 한 곳(V93-SW1).
// 줄 위에서 시작한 밀기는 줄 밀기가 먼저, 칸 폭 경계·손잡이를 끈 손짓도 넘기지 않는다(gesture-claim.js claimedSince, 손을 뗄 때 물음).
import {bindSideSwipe} from './side-swipe.js';

/**
 * panel: 화면 칸(한 번만 붙는다). viewNow(): 이 칸이 지금 화면이면 그 화면 이름, 아니면 null.
 * step(view, dir): 옆 탭 화면 이름(끝이면 null). enabled(): 밀기를 받을 때인가(없으면 늘).
 */
export function bindTabSwipe(panel, viewNow, step, enabled = () => true) {
  bindSideSwipe(panel, {
    key: 'tabSwipe',
    enabled: () => enabled() && !!viewNow(),
    skip: target => {
      const rows = target.closest('[data-row-swipe]'); // 줄 밀기(row-swipe.js)가 붙은 목록의 줄 위에서 시작한 밀기는 줄 밀기가 먼저다(숨기기·보관·수정·삭제)
      return !!(rows?.dataset.rowSwipeRow && target.closest(rows.dataset.rowSwipeRow));
    },
    onSwipe: (dir, _e, t0) => {
      // 고르는 중(공용 고르기 막대가 떠 있음)의 옆 끌기는 '끌어 고르기'다 — 화면을 넘기면 고른 것이 사라진다(2026-12-27 사용자 요청). 어느 화면이든 여기 한 곳.
      if (panel.querySelector('.kptu-selbar:not([hidden])')) return;
      const view = viewNow(), next = view ? step(view, dir) : null;
      if (!next) return;
      // 손짓 주인 표(줄 밀기·칸 폭 경계·손잡이가 적는 곳, gesture-claim.js). 첫 화면 사슬을 늘리지 않게 여기서 부른다.
      void import('./gesture-claim.js').then(({claimedSince}) => {
        if (claimedSince(t0) || window.KPTURouter?.current !== view) return;
        const open = window.KPTUDeferredFeatures?.openView;
        if (open) void open(next); else window.KPTURouter?.go?.(next, {source: 'delegated'});
      }).catch(err => console.error('tab swipe', err));
    }
  });
}
