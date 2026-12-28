// 앱이 '물은' 때를 적는다(KPTURuntime.api를 부른 때 ~ 답을 받은 때). 망으로 나간 때가 아니다.
// 읽기 차례표(app/read-turns.mjs)가 읽기를 여섯 개씩 줄 세워 보내므로, 망 요청의 시작 시각으로는 '앞 답을 기다렸다 다음을 묻는 줄 서기'(직렬 단계)를 잴 수 없다 —
// 함께 물은 읽기도 차례를 기다리느라 뒤에 나가기 때문이다. 화면 코드가 한 쪽씩 받아 가며 다음 쪽을 묻는지는 이 기록으로 본다(speed-measure.mjs serialDepth에 그대로 넣는다).
// trackAsks(page)는 페이지를 열기 전에 부른다. asksSince(page, t0): t0(화면 안 performance.now) 뒤에 물은 것들 [{url, kind, body, start, end}].
export const trackAsks = page => page.addInitScript(() => {
  window.__ASKS__ = [];
  let rt;
  Object.defineProperty(window, 'KPTURuntime', {configurable: true, get: () => rt, set(value) {
    rt = value;
    const api = value.api;
    value.api = (path, options) => {
      const row = {path: String(path), body: options?.body ? JSON.stringify(options.body) : '', start: performance.now(), end: null};
      window.__ASKS__.push(row);
      const flight = api(path, options), done = () => { row.end = performance.now(); };
      flight.then(done, done);
      return flight;
    };
  }});
});
export const askClock = page => page.evaluate(() => performance.now());
export const asksSince = async (page, t0 = 0) => (await page.evaluate(t0 => window.__ASKS__.filter(r => r.start >= t0), t0))
  .map(r => ({url: 'https://app.invalid' + r.path, kind: r.path.startsWith('/rest/v1/') ? 'rest' : 'edge', body: r.body, start: r.start, end: r.end ?? Infinity}));
