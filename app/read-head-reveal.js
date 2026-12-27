// V91-RD1 읽기-머리다시보기: 글 읽기 화면 세 곳(읽을 거리·추천 = now-detail.js, 저장한 글 = reading.js)이 같이 쓰는 공용 부품 한 곳.
// 판정은 read-head-reveal-model.mjs, 모양(sticky·보임/숨김)은 ui-standard.css [data-rh-*] 한 곳. 서버·기기 저장 없음.
// - 글 머리 묶음([data-rh-head]: 매체·날짜 줄 + 제목)과 원문 막대([data-rh-bar], 있을 때만)는 CSS sticky라 자리를 그대로 차지한다 →
//   머리가 나타나고 사라질 때 글이 움직이지 않는다(겹쳐 붙음). 새로 만드는 복사본 없음 — 화면에 그려진 그 요소가 붙는다.
// - 붙은 때(제자리를 벗어나 맨 위에 붙은 때)만 보임/숨김을 정한다. 맨 위까지 올라오면 제자리라 늘 보인다.
// - 스크롤 위치는 머리를 품은 칸(머리가 그 칸의 첫 자식)의 화면 위치로 잰다 → 화면 전체 스크롤(폰)이든 오른쪽 칸 안 스크롤(PC)이든 같은 값.
//   머리가 제자리에 있으면 칸 위 끝 + 칸 위 안쪽 여백에 서 있고, 그보다 아래로 내려와 있으면(sticky가 밀어 내림) 붙은 때다.
// - 다시 나온 머리는 짧다(RH5, 2026-12-20 사용자 요청): 제목 한 줄, 원제([data-rh-full]) 없음. 줄어든 만큼은 머리 아래 여백(--rh-save)으로
//   자리를 지켜 글이 움직이지 않는다. 제자리에서 줄어든 만큼도 안 내려왔으면 온전한 머리 그대로(줄이면 머리와 글 사이가 비어 보인다).
// - 키보드·보조기술: 키보드로 머리 안 단추에 초점이 있거나 메뉴(aria-expanded)가 열려 있으면 숨기지 않는다(CSS). 글을 고르는 중에는 새로 보이지 않는다(고른 글 줄과 겹침 방지).
import {nextReveal, idleReveal, revealVisible} from './read-head-reveal-model.mjs';

const SLACK = 0.5;

// 요청 4203번(화면 머리 줄 다시 보기): 글 화면이 아닌 화면 머리 줄(사진 단추 줄 등)도 같은 부품을 쓴다 — screen-head-reveal.js가
// 머리 요소를 직접 넘긴다(opts.head, 그 칸의 첫 자식). 그때는 이 부품이 [data-rh-head]를 붙였다가 destroy에서 뗀다.
// opts.picking: 그 화면의 '고르는 중'(고르기 막대가 떠 있음) — 글 고르기와 같이 머리를 새로 보이지 않는다(막대와 겹침 방지).

/** scope: 글 한 편을 그린 칸(머리·원문 막대를 품음). 그 안의 [data-rh-head](머리를 품은 칸의 첫 자식)를 찾는다. 글을 다시 그리면 destroy 뒤 다시 부른다. */
export function bindReadHeadReveal(scope, opts = {}) {
  const head = opts.head || scope?.querySelector?.('[data-rh-head]');
  const root = head?.parentElement;
  if (!head || !root || typeof document === 'undefined') return {destroy() {}, refresh() {}, rebase() {}};
  const marked = !head.hasAttribute('data-rh-head');
  if (marked) head.setAttribute('data-rh-head', '');
  let st = idleReveal(), raf = 0, gone = false, lastOff = null, save = 0;
  const picking = () => {
    if (opts.picking?.()) return true;
    const sel = document.getSelection?.();
    return !!sel && !sel.isCollapsed && !!sel.anchorNode && root.contains(sel.anchorNode);
  };
  const measure = () => {
    const r = root.getBoundingClientRect().top, cs = getComputedStyle(root), hs = getComputedStyle(head);
    const natural = r + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(hs.marginTop) || 0);
    const down = head.getBoundingClientRect().top - natural;
    return {y: -r, down, stuck: down > SLACK};
  };
  function sync(rebase = false) {
    raf = 0;
    if (gone) return;
    const {y, down, stuck} = measure();
    // rebase: 화면 코드가 보던 자리를 지키려고 스크롤을 옮긴 직후 — 손으로 민 것이 아니니 보임/숨김은 그대로, 기준 위치만 새로.
    st = rebase && stuck ? {...st, lastY: y, run: 0} : nextReveal(st, {y, stuck});
    const off = !revealVisible({shown: st.shown, stuck, picking: picking()});
    if (off !== lastOff) {
      lastOff = off;
      if (off) root.setAttribute('data-rh-off', ''); else root.removeAttribute('data-rh-off');
    }
    if (stuck) root.setAttribute('data-rh-stuck', ''); else root.removeAttribute('data-rh-stuck');
    const small = stuck && save > 0 && down >= save;
    if (small !== root.hasAttribute('data-rh-small')) { root.toggleAttribute('data-rh-small', small); barTop(); }
  }
  const queue = () => { if (!raf && !gone) raf = requestAnimationFrame(() => sync()); };
  // 원문 막대는 머리 바로 아래에 붙는다: 지금 머리 높이를 칸 변수로 알린다.
  function barTop() { root.style.setProperty('--rh-head-h', head.offsetHeight + 'px'); }
  // 온전한 머리와 짧은 머리의 높이 차이를 한 번에 잰다(그리기 전이라 깜박이지 않음). 머리 글·폭이 바뀌면 다시.
  const paintHeadHeight = () => {
    if (head.classList.contains('rh-head')) {
      const was = root.hasAttribute('data-rh-small');
      root.removeAttribute('data-rh-small'); const full = head.getBoundingClientRect().height;
      root.setAttribute('data-rh-small', ''); save = Math.max(0, full - head.getBoundingClientRect().height);
      root.toggleAttribute('data-rh-small', was && save > 0);
      root.style.setProperty('--rh-save', save + 'px');
    }
    barTop();
  };
  paintHeadHeight();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { paintHeadHeight(); queue(); }) : null;
  ro?.observe(head);
  // 스크롤은 안 번지므로 잡아서(capture) 본다: 화면 전체(document)와 이 글을 품은 칸 안 스크롤만.
  const onScroll = e => { const t = e.target; if (t === document || t === document.documentElement || (t?.contains && t.contains(root))) queue(); };
  document.addEventListener('scroll', onScroll, {capture: true, passive: true});
  window.addEventListener('resize', queue, {passive: true});
  document.addEventListener('selectionchange', queue);
  queue();
  return {
    refresh: queue,
    rebase() { if (raf) { cancelAnimationFrame(raf); raf = 0; } sync(true); },
    destroy() {
      gone = true;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      document.removeEventListener('scroll', onScroll, {capture: true});
      window.removeEventListener('resize', queue);
      document.removeEventListener('selectionchange', queue);
      root.removeAttribute('data-rh-off');
      root.removeAttribute('data-rh-stuck');
      root.removeAttribute('data-rh-small');
      root.style.removeProperty('--rh-head-h');
      root.style.removeProperty('--rh-save');
      if (marked) head.removeAttribute('data-rh-head');
    },
  };
}
