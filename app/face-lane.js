// 얼굴 그림을 받는 차례(이슈 5620번). 폰 앱은 얼굴 하나에도 사진 한 장을 통째로 열어 줄이므로(한 장에 1초 안팎) 수백 칸을 한꺼번에 청하면
// 보이는 칸까지 줄 끝에서 기다려 회색 칸만 남았다. 그래서 화면 가까이 온 칸만, 동시에 LANES장까지, 지금 보이는 칸부터 받는다. 지나간 칸은 줄에서 빠진다.
// 기억은 이 화면의 줄뿐이다(기기 저장 없음).
import {PHOTO_LANES as LANES, NEAR_MARGIN, nearOptions} from './photo-queue.mjs';

export function createFaceLane() {
  const jobs = new WeakMap(), near = new Set(); let running = 0, io = null, asked = false;
  const drop = box => { jobs.delete(box); near.delete(box); io?.unobserve(box); };
  // 보이는 칸 먼저(위에서부터), 그다음 가까운 칸.
  function next() {
    const h = window.innerHeight; let best = null, score = Infinity;
    for (const box of near) {
      if (!box.isConnected) continue;
      const r = box.getBoundingClientRect(), far = r.bottom <= 0 ? -r.bottom : r.top >= h ? r.top - h : 0, s = far ? 1e6 + far : r.top;
      if (s < score) { best = box; score = s; }
    }
    return best;
  }
  function pump() {
    asked = false;
    while (running < LANES) {
      const box = next(); if (!box) return;
      const job = jobs.get(box); drop(box); running++;
      job(() => { running--; ask(); });
    }
  }
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(pump); } }; // 한 번에 들어온 칸을 모아 차례를 정한다
  /** box가 화면 가까이 오고 차례가 되면 job(done)을 부른다. done은 다 받았거나 못 받았을 때 한 번. 같은 칸을 다시 넣으면 새 일로 바뀐다. */
  return function add(box, job) {
    if (typeof IntersectionObserver !== 'function') { job(() => {}); return; }
    io ||= new IntersectionObserver(es => { for (const e of es) { if (!jobs.has(e.target)) continue; if (e.isIntersecting) near.add(e.target); else near.delete(e.target); } ask(); }, nearOptions(NEAR_MARGIN));
    drop(box); jobs.set(box, job); io.observe(box);
  };
}
