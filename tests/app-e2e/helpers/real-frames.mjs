// 시계를 고정하면(home-entry.mjs page.clock) requestAnimationFrame도 가짜 시계의 타이머로 바뀐다. 그 '프레임'은 화면이 실제로 그려지는 때와 어긋나 몰리거나
// 100~180ms 늦어서, 굴린 뒤 다시 재는 일(follow-pane.js 등)이 시험이 잰 뒤에야 돌았다. 굴리는 동안의 자리를 보는 시험은 화면을 연 뒤 브라우저의 진짜 프레임으로 바꾼다
// (날짜·시각은 고정 그대로, 여는 동안은 다른 시험과 같은 가짜 프레임).
/** 화면을 열기 전에 부른다. */
export const installRealFrames = page => page.addInitScript(() => {
  const real = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window), waiting = new Map(), carried = new Map();
  let live = false, fake = null, fakeCancel = null;
  const raf = run => {
    if (live || !fake) return real(run);
    const id = fake(t => { waiting.delete(id); run(t); }); waiting.set(id, run); return id;
  };
  const caf = id => {
    if (carried.has(id)) { cancel(carried.get(id)); carried.delete(id); } else if (waiting.delete(id)) fakeCancel?.(id); else cancel(id);
  };
  Object.defineProperty(window, 'requestAnimationFrame', {get: () => raf, set: f => { fake = f; }, configurable: false});
  Object.defineProperty(window, 'cancelAnimationFrame', {get: () => caf, set: f => { fakeCancel = f; }, configurable: false});
  // 가짜 프레임에 걸려 있던 일도 진짜 프레임으로 옮긴다.
  window.__realFrames = () => { live = true; for (const [id, run] of waiting) { fakeCancel?.(id); carried.set(id, real(run)); } waiting.clear(); };
});
/** 화면이 열린 뒤 부른다. */
export const useRealFrames = page => page.evaluate(() => window.__realFrames());
