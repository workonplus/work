// SPEED-SWITCH(12/28 속도 요청): 읽기 차례표. 읽기(GET·readOnly)는 여기서 한 줄로 서서 나간다 — 한 화면이 수십 개를 한꺼번에 보내면 서버 줄에서 서로 막아
// 가벼운 읽기도 몇 초 뒤에 끝났고, 메뉴를 빨리 옮기면 떠난 화면의 읽기가 새 화면 앞을 막았다. 쓰기는 줄을 서지 않고 늘 바로 보낸다.
// - 앞줄: 지금 보이는(또는 막 누른) 화면의 읽기. 한꺼번에 FRONT개까지, 보낸 차례대로.
// - 뒷줄: 떠난 화면이 아직 못 보낸 읽기, 미리 열기(open-ahead.mjs)의 읽기, back:true 요청. 앞줄에 가 있는 것이 BEHIND개보다 적을 때만 하나씩 나간다.
//   그 화면을 누르면(front) 그 화면의 뒷줄 읽기가 곧바로 앞줄이 된다. 뒷줄에 선 읽기를 지금 화면이 또 물으면(합치기에 붙으면) 그것도 앞줄로 올린다(lift).
// - 표 읽기(db)와 서버 함수(fn)는 서버가 달라 줄을 따로 센다. 시간 한도(timeoutMs)는 전처럼 보낸 때부터 센다.
// - 로그인한 사람이 바뀌면 아직 못 보낸 읽기는 보내지 않고 버린다. 메모리만 쓴다(기기 저장 없음).
// 앱 요청 길(runtime-client.js api)의 읽기 합치기·미리 보낸 읽기의 뜻은 그대로다 — 이 줄은 그 안쪽, 실제로 보내는 자리 하나만 잡는다.
// 첫 화면이 뜬 뒤에 붙는다(loader-v2.js → open-ahead.mjs startAhead). 그 전(앱 시작)의 읽기는 전처럼 바로 나간다.
// 운영 DB 서버는 메모리가 모자라 겹친 읽기가 많을수록 크게 느려진다(12/28 확인) — 앞줄도 작게 잡는다.
export const FRONT = 6, BEHIND = 2;
// 오래 걸리는 읽기가 앞줄 자리를 붙들지 않게: 보낸 지 SLOW_MS가 넘은 읽기는 자리 수에 세지 않는다(멈춘 읽기 여섯 개가 그 뒤 읽기를 모두 막는 일을 막는다).
export const SLOW_MS = 2500;
export const CALM_GAP = 350;
// 앞줄이 끊이지 않아도 뒷줄이 영영 밀리지 않게: AGE_MS를 기다린 뒷줄 읽기는 앞줄 자리와 상관없이 한 번에 하나씩 나간다.
// 떠난 화면이 먼저 물은 것을 새 화면도 함께 기다리는 일이 있어(부품이 물음 하나를 나눠 씀), 밀리기만 하면 새 화면까지 멈췄다.
export const AGE_MS = 1000;
// 화면이 '늦게 와도 되는 재료'를 읽을 때 쓰는 껍데기: rt와 똑같이 쓰되 읽기가 뒷줄(behind)로 간다 — 첫 그림에 필요한 읽기가 그 뒤에 서지 않는다.
export const laterRuntime = rt => { const shell = Object.create(rt); shell.api = (path, options) => rt.api(path, {...options, behind: true}); return shell; };
// 지금 미리 여는 중인 화면(없으면 null). 화면 모듈이 처음 읽을 때 '아직 보이지 않는다'를 알고 큰 목록을 덜 받는 데 쓴다(telegram-feed.js).
let opening = null;
export const openingAhead = () => opening;
// deps = runtime-client.js가 주는 것: send(실제 보내기), quiet(조용해질 때), keyOf(읽기 합치기 키), epoch(로그인 세대), RuntimeError.
export function makeTurns({send, quiet, keyOf, epoch, RuntimeError}, {front = null, slow = SLOW_MS, age = AGE_MS, now = () => Date.now()} = {}) {
  const lanes = {db: {queue: [], running: new Set()}, fn: {queue: [], running: new Set()}}, all = [lanes.db, lanes.fn];
  let frontView = front, aheadView = null, touched = false;
  const aheadNow = () => !!aheadView && !touched; // 미리 열기가 화면 하나를 열고 있다(사람이 건드리기 전)
  const laneOf = path => lanes[String(path).includes('/functions/v1/') ? 'fn' : 'db'];
  // 0 = 앞줄, 1 = 떠난 화면, 2 = 미리 열기·뒤에서 하는 일.
  const rank = e => e.owner === frontView ? 0 : (e.behind ? 2 : 1);
  function pump(lane) { pumpNow(lane); pumpOld(lane); }
  function pumpNow(lane) {
    for (;;) {
      let best = null, low = 3;
      for (const e of lane.queue) { const r = rank(e); if (r < low) { best = e; low = r; if (!r) break; } }
      if (!best) return;
      if (low) { if (lane.running.size >= BEHIND) return; }
      else {
        let n = 0, oldest = Infinity;
        for (const e of lane.running) if (!rank(e) && !e.old && now() - e.at < slow) { n++; oldest = Math.min(oldest, e.at); }
        if (n >= FRONT) { clearTimeout(lane.timer); lane.timer = setTimeout(() => pump(lane), Math.max(0, oldest + slow - now()) + 1); return; }
      }
      start(lane, best);
    }
  }
  const start = (lane, e) => { lane.queue.splice(lane.queue.indexOf(e), 1); e.at = now(); lane.running.add(e); e.go(); };
  // 오래 기다린 뒷줄 읽기 하나(떠난 화면 것 먼저). 아직 때가 안 됐으면 그때 다시 본다 — 끝나는 읽기가 없어도 나가게.
  function pumpOld(lane) {
    clearTimeout(lane.oldTimer);
    const held = Math.max(0, ...[...lane.running].filter(e => e.old).map(e => e.at + slow - now())); // 멈춘 읽기는 이 자리도 붙들지 못한다
    if (held > 0) { lane.oldTimer = setTimeout(() => pumpOld(lane), held + 1); return; }
    const back = lane.queue.filter(rank), left = Math.min(...back.map(e => e.since)) + age - now();
    if (!back.length) return;
    if (left > 0) { lane.oldTimer = setTimeout(() => pumpOld(lane), left + 1); return; }
    const best = back.filter(e => e.since + age <= now()).reduce((a, b) => rank(b) < rank(a) ? b : a);
    best.old = true; start(lane, best);
  }
  const pumpAll = () => all.forEach(pump);
  // 화면의 읽기가 남았는가 — 지금 보이는 화면·떠난 화면·미리 연 화면의 읽기가 줄에 있거나 가는 중(뒤에서 하는 일·늦는 재료는 세지 않는다). 미리 열기가 이것이 빌 때를 기다린다(calm).
  const mine = e => typeof e.owner !== 'symbol';
  const frontBusy = () => all.some(lane => lane.queue.some(mine) || [...lane.running].some(mine));
  // 읽기 사이의 짧은 틈(받은 뒤 이어 묻기·조금 뒤에 시작하는 읽기)에 풀리지 않게, CALM_GAP 동안 화면 읽기가 없어야 조용한 것으로 본다.
  let calmWaiters = [], calmTimer = 0;
  const settle = () => {
    if (frontBusy()) { clearTimeout(calmTimer); calmTimer = 0; return; }
    if (calmWaiters.length && !calmTimer) calmTimer = setTimeout(() => { calmTimer = 0; if (frontBusy()) return; const list = calmWaiters; calmWaiters = []; for (const done of list) done(); }, CALM_GAP);
  };
  const gone = () => new RuntimeError('화면을 떠나 요청을 거뒀어요.', {code: 'aborted', retryable: true});
  let lastAt = now(); // 마지막으로 서버에 보내거나 답을 받은 때(wake.mjs)
  async function request(path, options = {}) {
    lastAt = now();
    // 쓰기와, 줄을 서지 않겠다고 한 읽기(turn:false — 몇 초씩 걸려 자리를 붙드는 것)는 바로 보낸다.
    if ((String(options.method || 'GET').toUpperCase() !== 'GET' && !options.readOnly) || options.turn === false) return send(path, options);
    // behind: 조용해지기를 기다리지 않고 곧바로 뒷줄에 서는 읽기(화면의 늦는 재료 — laterRuntime).
    const back = !!options.back || !!options.behind;
    if (options.back) { await quiet(); if (options.signal?.aborted) throw gone(); }
    const lane = laneOf(path), ahead = !back && aheadNow();
    const entry = {owner: back ? Symbol('back') : (ahead ? aheadView : frontView), behind: back || ahead, key: back ? null : keyOf(path, options), epoch: epoch(), since: now()};
    await new Promise((go, fail) => {
      const leave = () => { const at = lane.queue.indexOf(entry); if (at >= 0) { lane.queue.splice(at, 1); fail(gone()); settle(); } };
      entry.go = () => { options.signal?.removeEventListener?.('abort', leave); go(); }; entry.fail = fail;
      if (options.signal?.aborted) { fail(gone()); return; }
      options.signal?.addEventListener?.('abort', leave, {once: true});
      lane.queue.push(entry); settle(); pump(lane);
    });
    try { return await send(path, back ? {...options, back: false, behind: false} : options); }
    finally { lastAt = now(); lane.running.delete(entry); pump(lane); settle(); }
  }
  return {
    request,
    // 지금 누른(보이는) 화면.
    front(view) { frontView = view || null; touched = true; pumpAll(); settle(); },
    frontNow: () => frontView, // 지금 누른(보이는) 화면 — 화면 프로그램이 사람이 누른 것인지 안다
    openingNow: openingAhead,
    // 미리 열기가 화면 하나를 여는 동안(view) 나간 읽기는 그 화면의 뒷줄이다. 그 사이 사람이 누르거나 치면(touch) 그 뒤 읽기는 다시 지금 화면 것으로 본다.
    ahead(view) { aheadView = opening = view || null; touched = false; },
    touch() { touched = true; },
    lift(path, options = {}) {
      if (options.back || options.singleFlight === false || aheadNow()) return; // 미리 열기가 또 물은 것은 올리지 않는다(뒷줄 그대로)
      const key = keyOf(path, options);
      if (!key) return;
      let moved = false;
      for (const lane of all) for (const e of lane.queue) if (e.key === key && rank(e)) { e.owner = frontView; e.behind = false; moved = true; }
      if (moved) pumpAll();
    },
    // 로그인한 사람이 바뀜: 옛 세대의 못 보낸 읽기를 버린다.
    drop() {
      for (const lane of all) {
        const stale = lane.queue.filter(e => e.epoch !== epoch());
        lane.queue = lane.queue.filter(e => e.epoch === epoch());
        for (const e of stale) e.fail(new RuntimeError('로그인 상태가 바뀌어 요청을 중단했습니다.', {code: 'session_changed', retryable: false}));
      }
    },
    lastAt: () => lastAt,
    waiting: () => lanes.db.queue.length + lanes.fn.queue.length,
    // 화면들의 읽기(보이는 화면·떠난 화면·미리 연 화면)가 모두 끝나고 CALM_GAP 동안 새 읽기가 없을 때 풀린다. 뒤에서 하는 일과 줄을 서지 않는 부름(사진 주소 받기)은 기다리지 않는다.
    calm: () => new Promise(done => { calmWaiters.push(done); settle(); }),
  };
}
// 앱에 붙이기(한 번). 지금 보이는 화면을 앞줄로 삼고, 화면 이동·로그인 바뀜·누름을 듣는다.
export function installTurns(win = window) {
  const rt = win.KPTURuntime;
  if (rt.turns) return rt.turns;
  const turns = rt.setTurns(deps => makeTurns(deps, {front: win.KPTURouter?.current || null}));
  win.addEventListener('kptu:view-changed', event => turns.front(event.detail?.view));
  win.addEventListener('kptu:session-changed', () => turns.drop());
  for (const type of ['pointerdown', 'keydown']) win.addEventListener(type, () => turns.touch(), {capture: true, passive: true});
  return turns;
}
