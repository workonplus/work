// 좌우 밀기로 탭·칩·보기를 넘기는 손가락 붙이기 한 곳(V93-SW1, 요청 3882번). 판정 숫자는 side-swipe-model.mjs 하나.
// 쓰는 곳: basket-notes.js(노트 보기), diary-day-lines.js(날짜), review-report.js·life-wardrobe-style-big.js(크게 보기 넘기기), tab-swipe.js(지금 붙는 메뉴 없음).
// 각 화면은 '어디서 시작하면 안 받는가'(skip)와 '넘길 때 할 일'(onSwipe)만 준다.
// 공통으로 받지 않는 곳: 입력 칸·글 쓰는 칸·창 안·data-no-tab-swipe(글 읽기 본문 등)·옆으로 굴러가는 칸(표·사진 줄) 안.
// 손가락 알림은 모두 passive — 위아래 굴리기를 막지 않는다(판정만 하고 브라우저 굴리기는 그대로).
// 다른 모듈을 부르지 않는다(판정 .mjs만) — 첫 화면 사슬을 늘리지 않게. 손짓 주인 표(gesture-claim.js)는 부르는 쪽이 onSwipe 안에서 묻는다.
import {startSwipe, moveSwipe, endSwipe} from './side-swipe-model.mjs';

export const SIDE_SWIPE_SKIP = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),.modal,[role="dialog"],[data-no-tab-swipe]';

/** el에서 stop(제외)까지 올라가며 옆으로 굴러가는 칸이 있는가(표·사진 줄·칩 줄). */
export function sideScrolls(el, stop) {
  for (let node = el; node && node !== stop; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}
// 손가락 아래에서 위아래로 굴러갈 수 있는 칸들과 지금 굴린 자리. 뗄 때 하나라도 움직였으면 '세로 굴리기가 이미 시작됨'.
// (튕겨 굴러가던 화면이 아직 멈추지 않았을 때 댄 손가락도 여기에 걸려 넘기지 않는다 — 굴러가는 중에는 탭을 바꾸지 않는다.)
function scrollers(el) {
  const out = [];
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight + 1) out.push([node, node.scrollTop]);
  }
  const page = document.scrollingElement;
  if (page && !out.some(([node]) => node === page)) out.push([page, page.scrollTop]);
  return out;
}
const scrolledSince = list => list.some(([node, top]) => Math.abs(node.scrollTop - top) >= 1);
// 앞 손짓을 뗀 점. 앞 손짓의 마지막 움직임 알림이 다음 손짓 도중에 늦게 오면(사실: 시험 브라우저에서 앞 손짓의 마지막 점이
// 다음 손짓의 둘째 움직임으로 도착했다 — 세로로 150px 넘게 튄 점으로 보여 확실한 좌우 밀기를 놓쳤다) 그 점은 이번 손가락 길이 아니다.
// 튐 상한(side-swipe-model.mjs JUMP_PX)보다 가까운 늦은 점도 있어 '앞 손짓을 뗀 점과 같은 점'을 따로 거른다(같은 점 하나를 빼도 판정은 그대로).
// 어느 칸에서 뗐든 적도록 문서에 한 번만 붙인다(첫 bindSideSwipe 때).
let lastEnd = null, endWatch = false;
const watchEnds = () => {
  if (endWatch) return;
  endWatch = true;
  document.addEventListener('touchend', e => { const p = e.changedTouches[0]; if (p) lastEnd = {x: p.clientX, y: p.clientY}; }, {capture: true, passive: true});
};
const staleAt = (x, y) => !!lastEnd && Math.abs(x - lastEnd.x) < 1 && Math.abs(y - lastEnd.y) < 1;

/**
 * box: 손짓을 받는 칸(같은 칸에 같은 key로 두 번 붙지 않는다).
 * skip(target, event): 이 자리에서 시작한 손짓은 받지 않는가(화면 몫 — 줄 밀기 줄·열린 글 등). enabled(): 지금 받는가.
 * onSwipe(dir, endEvent, startTime): dir 1 = 다음(왼쪽으로 밈), -1 = 앞.
 */
export function bindSideSwipe(box, {key = 'sideSwipe', enabled = () => true, skip = () => false, onSwipe}) {
  if (!box || box.dataset[key]) return;
  box.dataset[key] = '1';
  watchEnds();
  let track = null, under = [];
  const reset = () => { track = null; under = []; };
  box.addEventListener('touchstart', e => {
    reset();
    if (e.touches.length !== 1 || !enabled()) return;
    const target = e.target instanceof Element ? e.target : null;
    if (!target || target.closest(SIDE_SWIPE_SKIP) || skip(target, e) || sideScrolls(target, box)) return;
    const p = e.touches[0];
    // 걸린 시간은 단조 시계(performance.now)로 잰다. 손짓 주인 표(claimedSince)에 줄 시작 시각은 Date.now 그대로.
    track = startSwipe({x: p.clientX, y: p.clientY, t: performance.now(), width: window.innerWidth});
    track.at = Date.now();
    under = scrollers(target);
  }, {passive: true});
  box.addEventListener('touchmove', e => {
    if (!track) return;
    if (e.touches.length !== 1) { reset(); return; }
    const p = e.touches[0];
    if (staleAt(p.clientX, p.clientY)) return;
    moveSwipe(track, {x: p.clientX, y: p.clientY});
  }, {passive: true});
  box.addEventListener('touchcancel', reset, {passive: true});
  box.addEventListener('touchend', e => {
    const s = track, list = under; reset();
    if (!s || e.touches.length || !e.changedTouches.length || window.getSelection?.()?.toString()) return;
    const p = e.changedTouches[0];
    const dir = endSwipe(s, {x: p.clientX, y: p.clientY, t: performance.now(), scrolled: scrolledSince(list)});
    if (dir) onSwipe(dir, e, s.at);
  }, {passive: true});
}
