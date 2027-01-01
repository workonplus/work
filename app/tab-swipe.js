// 화면 칸 맨 위 탭 줄의 좌우 밀기. 붙일지는 메뉴 표(menu-model.mjs)의 tabSwipe가 정한다.
// 2027-01-01 사용자 결정으로 지금은 켠 메뉴가 없어 붙는 곳이 없다(결정 장부 P1).
// [조직·사업] 큰 탭 줄(org-biz-tabs.js)과 폰 하위 탭 줄(menu-sub-tabs.js)이 같이 쓴다.
// 칸 안 어디서든 옆으로 밀면 옆 탭. 손가락 판정(방향 잠금·세로 굴리기와 구분·받지 않는 곳)은 공용 side-swipe.js 한 곳(V93-SW1).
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
      // 고르는 중의 옆 끌기는 '끌어 고르기'다(2026-12-27).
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
