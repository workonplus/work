import { expect } from '@playwright/test';
// 누른 뒤 내용이 보일 때까지 '줄 서는 단계 수'를 센다(CC151-I). 시간이 아니라 차례로 잰다:
// 누른 뒤 앱이 물은 답을 모두 붙들어 두고(답이 와도 앱에 넘기지 않음), 화면이 더 할 일이 없으면 그때까지 물은 것의 답을 한꺼번에 놓는다 = 한 단계.
// 0 = 어떤 답도 없이 보임, 1 = 함께 물은 한 번의 답으로 보임, 2 = 앞 답을 받아야 다음을 묻는 읽기가 하나 끼어 있음.
// 읽기 차례표(6개씩)와 기계 빠르기는 단계 수에 들어가지 않는다.
// 화면 파일·그림을 받는 중이면 '더 할 일이 없음'이 아니다: 앱이 물은 답이 아니어서 위 셈에 안 잡히지만, 느린 기계에서 0.8초 넘게 걸리면 없는 단계가 하나 더 세어졌다.
const loading = new WeakMap(); // 화면 → 받는 중인 요청들
export const trackSteps = page => {
  const set = new Set(); loading.set(page, set);
  page.on('request', r => set.add(r)); for (const done of ['requestfinished', 'requestfailed']) page.on(done, r => set.delete(r));
  return page.addInitScript(() => {
  const newGate = () => { const g = {}; g.open = new Promise(go => { g.go = go; }); return g; };
  const s = window.__STEPS__ = {on: false, gate: newGate(), going: 0, last: 0, asks: 0,
    hold() { s.on = true; s.gate = newGate(); s.asks = 0; s.last = performance.now(); },
    release() { const g = s.gate; s.gate = newGate(); s.last = performance.now(); g.go(); },
    free() { s.on = false; s.release(); }};
  const QUIET = 800; // 물음·답·화면 바뀜이 이만큼 없으면 '더 할 일이 없음'(붙든 답을 기다리는 중)
  s.settled = () => s.going === 0 && performance.now() - s.last > QUIET;
  new MutationObserver(() => { s.last = performance.now(); }).observe(document, {childList: true, subtree: true, characterData: true});
  let rt;
  Object.defineProperty(window, 'KPTURuntime', {configurable: true, get: () => rt, set(value) {
    rt = value;
    const api = value.api;
    value.api = (path, options) => {
      const flight = api(path, options);
      if (!s.on) return flight;
      const gate = s.gate; s.going++; s.asks++; s.last = performance.now();
      const back = () => { s.going--; s.last = performance.now(); return gate.open; };
      return flight.then(got => back().then(() => got), error => back().then(() => { throw error; }));
    };
  }});
  });
};
// press(): 화면을 여는 일. shown(인자): 화면 안에서 도는 함수 — 내용이 보이면 true. 돌려주는 값 {steps, asks}. 끝나면 붙들기를 푼다.
export async function stepsUntil(page, press, shown, arg, {max = 6} = {}) {
  await page.evaluate(() => window.__STEPS__.hold());
  await press();
  for (let steps = 0; ; steps++) {
    const got = await page.waitForFunction(([source, arg]) => {
      if ((0, eval)(`(${source})`)(arg)) return 'shown';
      return window.__STEPS__.settled() ? 'settled' : false;
    }, [shown.toString(), arg], {polling: 50, timeout: 12000}).then(h => h.jsonValue());
    if (got === 'shown' || steps === max) {
      const asks = await page.evaluate(() => { const n = window.__STEPS__.asks; window.__STEPS__.free(); return n; });
      return {steps: got === 'shown' ? steps : Infinity, asks};
    }
    const busy = loading.get(page);
    if (busy?.size) { // 받던 것이 다 오고 화면이 다시 조용해진 뒤에 판정한다(단계로 세지 않음)
      await expect.poll(() => busy.size, {timeout: 12000}).toBe(0);
      await page.evaluate(() => { window.__STEPS__.last = performance.now(); });
      steps--; continue;
    }
    await page.evaluate(() => window.__STEPS__.release());
  }
}
