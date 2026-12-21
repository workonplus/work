// 생활 두 칸(식물·옷장 공통 틀 .lw)의 목록 | 상세 경계 끌기. 칸 폭 공용 부품(split-resize.js)을 그대로 쓰고, 폭은 화면 이름(plants·wardrobe)별로 서버 설정(view_prefs.split_ratio)에 기억한다.
// 서버가 아직 그 이름을 받지 않는 동안은 저장이 거절되어 기본 폭(목록 1 : 상세 2)이 그대로다. 틀 모양은 life.css 끝의 두 칸 절.
import { mountSplitResize } from './split-resize.js';
import { SPLIT_QUERY } from './screen-width.mjs';

const pc = matchMedia(SPLIT_QUERY);
export function mountLifeSplit(frame, name) {
  if (!frame) return;
  mountSplitResize({
    container: frame, name, label: '목록과 한 개 보기 칸 폭 조절', query: SPLIT_QUERY,
    list: () => frame.querySelector(':scope > [data-lw-list]'), pane: () => frame.querySelector(':scope > [data-lw-detail]'),
    active: () => pc.matches && frame.isConnected && frame.classList.contains('has-detail'),
  });
}
