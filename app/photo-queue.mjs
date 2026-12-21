// 사진 받기 공용 규칙(옷장·식물·하루 기록·노트 사진이 모두 diary-data.js를 거쳐 쓴다).
// 원인: 목록의 사진을 화면에 보이든 말든 한꺼번에 서버에 달라고 해, 옷장을 여는 동안 다른 읽기까지 밀렸다.
// - whenNear: 칸이 화면 가까이 올 때 한 번만 시작한다(IntersectionObserver 하나를 같이 씀, 없는 환경은 바로 시작).
// - inPhotoLane: 서버 사진 요청은 동시에 PHOTO_LANES장까지. 크게 보기(front)는 기다리는 작은 그림보다 먼저.
// 기기 저장 없음(메모리뿐).
export const PHOTO_LANES = 4;
export const NEAR_MARGIN = '300px 0px';

let running = 0;
const waiting = [];
function next() {
  while (running < PHOTO_LANES && waiting.length) {
    const {job, resolve, reject} = waiting.shift();
    running++;
    Promise.resolve().then(job).then(resolve, reject).finally(() => { running--; next(); });
  }
}
export function inPhotoLane(job, {front = false} = {}) {
  return new Promise((resolve, reject) => {
    waiting[front ? 'unshift' : 'push']({job, resolve, reject});
    next();
  });
}

// 칸이 속한 가장 가까운 안쪽 스크롤 칸(PC 식물·옷장 상세 칸처럼 자기 스크롤이 있는 곳)을 찾는다 — 화면 전체를 기준으로 보면
// 그 칸 아래로 잘려 나간 사진은 가까이 와도 "보이지 않음"으로 남아, 스크롤하기 전까지 받지 않았다.
function scrollHost(box) {
  if (typeof getComputedStyle !== 'function') return null;
  for (let el = box.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
  }
  return null;
}
const observers = new Map(); // 스크롤 칸(없으면 null=화면) → 관찰기 하나씩
const starts = new WeakMap();
function observerFor(root) {
  let o = observers.get(root);
  if (!o) {
    o = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        o.unobserve(e.target);
        const go = starts.get(e.target); starts.delete(e.target); go?.();
      }
    }, {root, rootMargin: NEAR_MARGIN});
    observers.set(root, o);
  }
  return o;
}
export function whenNear(box, start) {
  if (typeof IntersectionObserver !== 'function') { start(); return; }
  starts.set(box, start);
  const watch = () => { if (starts.has(box)) observerFor(box.isConnected ? scrollHost(box) : null).observe(box); };
  // 칸은 만들어진 직후엔 아직 화면에 붙기 전이라, 붙은 뒤(다음 그리기 전)에 어느 스크롤 칸 안인지 본다.
  if (box.isConnected !== false || typeof requestAnimationFrame !== 'function') watch(); else requestAnimationFrame(watch);
}
