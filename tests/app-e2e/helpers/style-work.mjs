// 앱 점검 05(이슈 #4488, docs/design/app-audit/05-화면전환-모양계산.md 가): 누름부터 다음 그림까지 브라우저가 한 '모양 계산'을 잰다.
// 속도 시험의 '보임'(speed-measure.mjs screenShown)은 화면 칸이 보인 순간의 시계라, 그 틀을 그리기까지의 모양 계산·배치는 들어가지 않는다.
// 여기서는 브라우저 개발 도구 규약(CDP Performance.getMetrics)의 RecalcStyleCount·RecalcStyleDuration·LayoutCount·LayoutDuration을
// 동작 앞뒤로 읽어 뺀다. 횟수는 기계 빠르기와 거의 상관없어 시험이 판정에 쓰고, 시간(ms)은 기록만 한다.
export const PHONE = {width: 412, height: 915, cpu: 4};
export async function styleMeter(page, {cpu = 1} = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  // 느리게 하기는 잴 때만 건다(데우기까지 느리면 시험이 몇 분씩 걸린다). 횟수는 빠르기와 상관없다.
  const slow = on => (cpu > 1 ? cdp.send('Emulation.setCPUThrottlingRate', {rate: on ? cpu : 1}) : null);
  const read = async () => {
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
    return {recalc: m.RecalcStyleCount, recalcMs: m.RecalcStyleDuration * 1000, layout: m.LayoutCount, layoutMs: m.LayoutDuration * 1000, scriptMs: m.ScriptDuration * 1000, nodes: m.Nodes};
  };
  // 그림 틀 n번이 지날 때까지(화면 안에서 센다).
  const frames = (n = 2) => page.evaluate(n => new Promise(done => { const tick = () => (n-- > 0 ? requestAnimationFrame(tick) : done()); tick(); }), n);
  // 조용해질 때까지: 모양 계산·배치 횟수가 틀 6번 동안 그대로일 때(늦게 온 답이 그리는 것을 앞 동작에 섞지 않는다). 최대 4초.
  const quiet = async () => {
    let last = await read();
    for (let i = 0, same = 0; i < 20 && same < 2; i++) { await frames(3); const now = await read(); same = now.recalc === last.recalc && now.layout === last.layout ? same + 1 : 0; last = now; }
  };
  // act(): 누르기, shown(): 그 화면이 보일 때까지. 그 뒤 틀 2번(그 화면을 실제로 그린 틀)까지 센다.
  const measure = async (act, shown) => {
    await quiet(); await slow(true);
    const a = await read(), t0 = Date.now();
    await act(); await shown(); await frames(2);
    const b = await read(); await slow(false);
    return {recalc: b.recalc - a.recalc, layout: b.layout - a.layout, recalcMs: +(b.recalcMs - a.recalcMs).toFixed(1), layoutMs: +(b.layoutMs - a.layoutMs).toFixed(1), scriptMs: +(b.scriptMs - a.scriptMs).toFixed(1), wallMs: Date.now() - t0};
  };
  // 같은 동작을 여러 번 재서 횟수는 가장 작은 값(늦게 온 답·다른 일이 끼어든 판을 버린다), 시간은 가운데값.
  const best = runs => {
    const mid = k => [...runs].map(r => r[k]).sort((x, y) => x - y)[Math.floor(runs.length / 2)];
    return {recalc: Math.min(...runs.map(r => r.recalc)), layout: Math.min(...runs.map(r => r.layout)), recalcMs: mid('recalcMs'), layoutMs: mid('layoutMs'), scriptMs: mid('scriptMs'), wallMs: mid('wallMs')};
  };
  return {read, frames, quiet, measure, best};
}
// 화면 칸 안 요소 수(숨은 화면 포함 — 문서에 남아 있는 것).
export const nodesIn = (page, selector) => page.evaluate(selector => { const el = document.querySelector(selector); return el ? el.querySelectorAll('*').length : 0; }, selector);
