// 사진 받기 공용 규칙(옷장·식물·일기·노트 사진이 모두 diary-data.js를 거쳐 쓴다).
// 원인: 목록의 사진을 화면에 보이든 말든 한꺼번에 서버에 달라고 해, 옷장을 여는 동안 다른 읽기까지 밀렸다.
// - whenNear: 칸이 화면 가까이 올 때 한 번만 시작한다(IntersectionObserver 하나를 같이 씀, 없는 환경은 바로 시작).
// - nearOptions: 사진 '곧 보일 곳' 관찰기의 여유 폭 규칙 한 곳(사진을 미리 받는 관찰기는 모두 이것을 쓴다). 아래 설명 참고.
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

// 여유 폭은 어디서 스크롤되든 한 번만 붙는다.
// - scrollMargin을 아는 브라우저: scrollMargin 하나만 준다. 이 값은 칸을 감싼 스크롤 상자마다(두 칸 상세 .lw-detail 같은 따로 스크롤되는 상자,
//   그리고 문서 전체 스크롤=화면) 둘레를 같은 폭으로 넓힌다. rootMargin만 쓰면 따로 스크롤되는 상자 밖으로 조금 밀려난 칸이 상자 경계에서 잘려
//   상자를 스크롤할 때까지 받지 않았다.
// - rootMargin을 같이 주지 않는다: 문서가 스크롤되는 화면(사진 목록 등)에서는 화면 둘레에 rootMargin과 scrollMargin이 겹쳐 붙어
//   여유가 두 배가 되고, '곧 보일 곳' 밖의 사진까지 받았다(사진 목록 폰 첫 화면에서 58장 더, photos-speed 시험).
// - scrollMargin을 모르는 브라우저: rootMargin 하나만(예전과 같이 화면 둘레만 넓힘).
export const SCROLL_MARGIN_OK = typeof IntersectionObserver === 'function' && 'scrollMargin' in IntersectionObserver.prototype;
export function nearOptions(margin, ok = SCROLL_MARGIN_OK) {
  return ok ? {scrollMargin: margin} : {rootMargin: margin};
}

// margin: 글을 읽어 오는 아래쪽 칸(조직 상세 [주요 인물] 등)은 사진보다 일찍 시작하게 더 넓게 준다. 같은 폭끼리 관찰기 하나를 같이 쓴다.
const observers = new Map();
const starts = new WeakMap();
export function whenNear(box, start, margin = NEAR_MARGIN) {
  if (typeof IntersectionObserver !== 'function') { start(); return; }
  let observer = observers.get(margin);
  if (!observer) {
    const made = observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        made.unobserve(e.target);
        const go = starts.get(e.target); starts.delete(e.target); go?.();
      }
    }, nearOptions(margin));
    observers.set(margin, observer);
  }
  // 이미 보고 있는 칸에 새 일을 주면 처음부터 다시 본다(칸이 벌써 가까우면 관찰기는 다시 알려 주지 않는다).
  if (starts.has(box)) observer.unobserve(box);
  starts.set(box, start); observer.observe(box);
}
