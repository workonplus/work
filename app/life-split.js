// 생활 두 칸(식물·옷장 공통 틀 .lw)의 목록 | 상세 경계 끌기. 칸 폭 공용 부품(split-resize.js)을 그대로 쓰고, 폭은 화면 이름(plants·wardrobe)별로 서버 설정(view_prefs.split_ratio)에 기억한다.
// 서버가 아직 그 이름을 받지 않는 동안은 저장이 거절되어 기본 폭(목록 1 : 상세 2)이 그대로다. 틀 모양은 life.css 끝의 두 칸 절.
import { mountSplitResize } from './split-resize.js';
import { refreshScreenFind } from './screen-find.js';

// 생활 화면이 목록 | 한 개 두 칸으로 서는 폭(life.css 두 칸 절과 같은 761px). 펼친 폴드(600~760px, 폰 틀)는 한 개를 열면 목록이 없는 한 칸이다.
export const LIFE_PANES_QUERY = '(min-width:761px)';
const pc = matchMedia(LIFE_PANES_QUERY);
/** 지금 목록이 보이는가 = 맨 위 찾기 칸이 거를 것이 있는가(요청 5553번: 펼친 폴드에서 한 개를 열면 가려진 목록만 거르던 찾기 칸이 남았다). */
export const lifeListShown = open => !open || pc.matches;
pc.addEventListener('change', () => refreshScreenFind());
/**
 * 상세를 열고 닫을 때 부른다. 목록만일 때는 페이지가, 두 칸일 때는 목록 칸이 굴러가므로(life.css) 두 칸이 되는 순간 고른 카드가 목록 칸 안에 보이게 맞춘다.
 * 닫을 때 페이지 자리는 부르는 화면(shut)이 되돌린다.
 */
export function syncLifePanes(frame, name, on) {
  const was = frame.classList.contains('has-detail');
  frame.classList.toggle('has-detail', on); frame.querySelector(':scope > [data-lw-detail]').hidden = !on;
  mountLifeSplit(frame, name);
  if (!on || was) return;
  const list = frame.querySelector(':scope > [data-lw-list]'), card = list.querySelector('[data-lw-card].is-on'); if (!card || !list.clientHeight) return;
  const box = list.getBoundingClientRect(), at = card.getBoundingClientRect();
  if (at.top < box.top || at.bottom > box.bottom) list.scrollTop += at.top - box.top - Math.max(0, (box.height - at.height) / 2);
}
function mountLifeSplit(frame, name) {
  if (!frame) return;
  mountSplitResize({
    container: frame, name, label: '목록과 한 개 보기 칸 폭 조절', query: LIFE_PANES_QUERY,
    list: () => frame.querySelector(':scope > [data-lw-list]'), pane: () => frame.querySelector(':scope > [data-lw-detail]'),
    active: () => pc.matches && frame.isConnected && frame.classList.contains('has-detail'),
  });
}
