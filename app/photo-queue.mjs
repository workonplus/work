// 사진 받기 공용 규칙(옷장·식물·하루 기록·노트 사진이 모두 diary-data.js를 거쳐 쓴다).
// 원인: 목록의 사진을 화면에 보이든 말든 한꺼번에 서버에 달라고 해, 옷장을 여는 동안 다른 읽기까지 밀렸다.
// - whenNear: 칸이 화면 가까이 올 때 한 번만 시작한다(IntersectionObserver 하나를 같이 씀, 없는 환경은 바로 시작).
//   '가까이'는 화면 둘레(rootMargin)뿐 아니라 칸을 감싼 따로 스크롤되는 상자(두 칸 상세 .lw-detail 등)의 둘레(scrollMargin)도 같은 폭으로 넓힌다.
//   rootMargin만 쓰면 그런 상자 밖으로 조금 밀려난 칸은 상자 경계에서 잘려 '안 보임'으로 남아, 상자를 스크롤해 칸이 실제로 보일 때까지 받지 않았다.
//   scrollMargin을 모르는 브라우저는 이 값을 무시하고 예전처럼 보일 때 받는다.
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

let observer = null;
const starts = new WeakMap();
export function whenNear(box, start) {
  if (typeof IntersectionObserver !== 'function') { start(); return; }
  observer ||= new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      observer.unobserve(e.target);
      const go = starts.get(e.target); starts.delete(e.target); go?.();
    }
  }, {rootMargin: NEAR_MARGIN, scrollMargin: NEAR_MARGIN});
  starts.set(box, start); observer.observe(box);
}
