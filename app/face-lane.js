// 얼굴 그림을 받는 차례(이슈 5620번). 폰 앱은 얼굴 하나에도 사진 한 장을 통째로 열어 줄이므로(한 장에 1초 안팎) 수백 칸을 한꺼번에 청하면
// 보이는 칸까지 줄 끝에서 기다려 회색 칸만 남았다. 그래서 화면 가까이 온 칸만, LANES장씩, 지금 보이는 칸부터 받는다.
// - 답이 없는 그림은 SLOW_MS 뒤 자리만 내놓는다(받기는 이어 간다 — 늦게 와도 보인다). 몇 장이 막혀도 다른 칸은 계속 찬다.
// - 화면에서 멀어진 칸의 받기는 거두고, 다시 가까이 오면 처음부터 받는다.
// - 다시 받기(late)는 처음 받는 칸들 다음이다.
// 기억은 이 화면의 줄뿐이다(기기 저장 없음).
import {PHOTO_LANES as LANES, NEAR_MARGIN, nearOptions} from './photo-queue.mjs';

export const SLOW_MS = 1500;

export function createFaceLane() {
  const jobs = new WeakMap(), near = new Set(); // 칸 → {start, late, stop(받는 중이면)}, 가까이 있고 아직 시작하지 않은 칸
  let busy = 0, io = null, asked = false;
  // 보이는 칸 먼저(위에서부터), 그다음 가까운 칸, 다시 받기는 맨 뒤.
  function next() {
    const h = window.innerHeight; let best = null, score = Infinity;
    for (const box of near) {
      const r = box.getBoundingClientRect(), far = r.bottom <= 0 ? -r.bottom : r.top >= h ? r.top - h : 0, s = (far ? 1e6 + far : r.top) + (jobs.get(box).late ? 1e9 : 0);
      if (s < score) { best = box; score = s; }
    }
    return best;
  }
  function run(box) {
    const job = jobs.get(box); near.delete(box); busy++;
    let held = true; const leave = () => { if (held) { held = false; clearTimeout(slow); busy--; ask(); } }, slow = setTimeout(leave, SLOW_MS);
    const undo = job.start(() => { leave(); if (jobs.get(box) === job) { jobs.delete(box); io.unobserve(box); } });
    job.stop = () => { job.stop = null; undo?.(); leave(); };
  }
  function pump() { asked = false; while (busy < LANES) { const box = next(); if (!box) return; run(box); } }
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(pump); } }; // 한 번에 들어온 칸을 모아 차례를 정한다
  /** box가 화면 가까이 오고 차례가 되면 start(done)을 부른다. done은 다 받았거나 못 받았을 때 한 번. start는 받기를 거두는 함수를 돌려준다. 같은 칸을 다시 넣으면 새 일로 바뀐다. */
  return function add(box, start, {late = false} = {}) {
    if (typeof IntersectionObserver !== 'function') { start(() => {}); return; }
    io ||= new IntersectionObserver(es => {
      for (const e of es) { const job = jobs.get(e.target); if (!job) continue; if (!e.isIntersecting) { near.delete(e.target); job.stop?.(); } else if (!job.stop) near.add(e.target); }
      ask();
    }, nearOptions(NEAR_MARGIN));
    near.delete(box); io.unobserve(box); jobs.get(box)?.stop?.(); jobs.set(box, {start, late, stop: null}); io.observe(box);
  };
}
