// OD-속도(2026-10-28): 원드라이브 사진 받기 대기열. 화면에 보이는 칸부터, 정해진 개수만 동시에, 같은 사진은 한 번만 받는다.
// - 기억은 이 화면을 보는 동안의 메모리(Map)뿐이다. 기기에 남기지 않는다(브라우저 일반 HTTP 캐시는 주소 단위로 저절로 쓰인다).
// - 받는 길은 두 가지다. ① 'urls': 서버가 여러 장의 짧게 사는 썸네일 주소를 한 번에 준다(photo-urls). ② 'bytes': 서버가 한 장씩 그림을 넘긴다(photo).
//   서버가 photo-urls를 아직 모르면(배포 전) 그 뒤로는 ②만 쓴다. 주소로 그림을 못 띄운 사진은 그 사진만 ②로 다시 받는다.
// - 순서: 0 보이는 칸 → 1 곧 보일 칸(아래 몇 줄 앞) → 2 미리 받기(달 달력 등). 낮은 숫자가 먼저.
// - 요청이 많다(429)는 답을 받으면 retry_after초 동안 대기열 전체를 쉰다.

export const VISIBLE = 0, NEAR = 1, IDLE = 2;
export const LOADER_DEFAULTS = Object.freeze({limit: 4, idleLimit: 2, batchMax: 20, memMax: 300, ttlMs: 20 * 60 * 1000});
const MISSING = new Set(['missing', 'outside']);
// 묶음 요청이 이 오류로 실패하면 그 사진들도 실패로 끝낸다(다시 받아도 안 되는 로그인·연결 문제).
const STOP = /^(session|onedrive_(auth_expired|not_connected|not_configured|folder_not_set|reconnect_needed)|forbidden|session_required)$/;
export const BATCH_REST_S = 2;
// PHOTO-속도(2026-10-30): 묶음 길에서 첫 요청을 보내기 전 잠깐(밀리초) 모은다. 칸마다 폰 보관본(Cache Storage)을 먼저 찾아보고 없을 때 대기열에 오는데,
// 그 답이 칸마다 따로 와서 모으지 않으면 첫 화면의 첫 4묶음이 1~2장짜리가 되고 나머지 칸은 한 번 더 기다렸다(첫 화면 왕복 2번).
// 화면(diary-onedrive.js)은 이 값을 쓰고, 시험은 0(바로 보냄)으로 둔다.
export const GATHER_MS = 16;
// FIX-main시험(이슈 3270): 16ms는 '보통 빠르기'를 가정한 값이라, 기기가 바쁘면 보관본 찾기 답이 그보다 늦어 첫 묶음이 다시 1~4장짜리로 쪼개졌다.
// 그래서 칸이 보관본을 찾는 동안(hold) 대기열에 알리고, 모으기는 그 칸들이 다 답할 때까지 한다. 답이 늦어도 이 시간(밀리초)을 넘겨 기다리지 않는다.
export const HOLD_MAX_MS = 250;
export const LEAVE_MS = 3000;

export class ThumbError extends Error {
  constructor(code, {retryAfter = 0} = {}) { super(code); this.code = code; this.retryAfter = retryAfter; }
}

// quiet() → 화면 요청이 조용해질 때까지의 약속(KPTURuntime.quiet). 주면 미리 받기(IDLE) 묶음은 그 뒤에만, idleLimit개까지만 보낸다(보이는 칸이 늘 먼저).
// fetchUrls(ids, size, {signal}) → {urls:Map|object, failed:Map|object, retryAfter} (요청 실패는 throw, 서버가 이 동작을 모르면 ThumbError('unsupported'))
// fetchBytes(id, size) → object URL(문자열) (실패는 throw, 429는 ThumbError('throttled', {retryAfter}))
// revoke(url): bytes로 만든 object URL을 놓을 때 부른다.
export function createThumbLoader({fetchUrls, fetchBytes, revoke = () => {}, now = Date.now, setTimer = setTimeout, gatherMs = 0, quiet = null, ...options} = {}) {
  const {limit, idleLimit, batchMax, memMax, ttlMs} = {...LOADER_DEFAULTS, ...options};
  const memo = new Map();      // key → {url, kind:'remote'|'blob', at}  (넣은 순서 = 오래된 순)
  const flights = new Map();   // key → {promise, resolve, reject, id, size, prio, queued, wants: 기다리는 수, eyes: 그중 화면 칸(미리 받기 빼고)}
  const bytesOnly = new Set(); // 주소로는 그림이 안 떠서 ②로만 받을 사진 key
  let mode = fetchUrls ? 'urls' : 'bytes', active = 0, pausedUntil = 0, wake = null, generation = 0;
  const stats = {requests: 0, maxActive: 0};
  const batches = new Set();   // 보낸 묶음 {take, stop}
  let idleActive = 0, idleOpen = false, idleAsked = false;
  // 미리 받기를 지금 보내도 되는지. 화면이 바쁘면 조용해진 뒤 대기열을 다시 돌린다. 한 번 풀리면 그 차례의 묶음만 보내고 다시 묻는다.
  function idleTurn() {
    if (idleActive >= idleLimit) return false;
    if (!quiet || idleOpen) { idleOpen = false; return true; }
    if (!idleAsked) { idleAsked = true; const gen = generation; Promise.resolve(quiet()).then(() => { idleAsked = false; if (gen !== generation) return; idleOpen = true; pump(); }); }
    return false;
  }
  const keyOf = (id, size) => `${id}:${size}`;

  function remember(key, url, kind) {
    memo.delete(key);
    memo.set(key, {url, kind, at: now()});
    while (memo.size > memMax) {
      const [oldKey, old] = memo.entries().next().value;
      memo.delete(oldKey);
      if (old.kind === 'blob') revoke(old.url);
    }
  }
  function cachedUrl(key) {
    const hit = memo.get(key);
    if (!hit) return null;
    if (hit.kind === 'remote' && now() - hit.at > ttlMs) { memo.delete(key); return null; }
    memo.delete(key); memo.set(key, hit); // 최근에 쓴 것을 뒤로(상한을 넘으면 오래 안 쓴 것부터 버린다)
    return hit.url;
  }

  function settle(key, error, url, kind) {
    const f = flights.get(key);
    if (!f) return;
    flights.delete(key);
    if (error) f.reject(error); else { remember(key, url, kind); f.resolve(url); }
  }
  function pause(seconds) {
    const s = Math.min(120, Math.max(1, Number.isFinite(Number(seconds)) ? Number(seconds) : 10));
    pausedUntil = Math.max(pausedUntil, now() + s * 1000);
  }
  function pending() {
    return [...flights.entries()].filter(([, f]) => f.queued).sort((a, b) => a[1].prio - b[1].prio || a[1].seq - b[1].seq);
  }
  function pump() {
    if (wake) return;
    const wait = pausedUntil - now();
    if (wait > 0) { wake = setTimer(() => { wake = null; pump(); }, wait); return; }
    while (active < limit) {
      const queue = pending();
      if (!queue.length) return;
      const [firstKey, first] = queue[0];
      const useUrls = mode === 'urls' && !bytesOnly.has(firstKey), idleOnly = first.prio >= IDLE;
      // 한 장씩 받는 길에서는 미리 받기(IDLE)를 하지 않는다(요청 수를 늘리지 않게). 칸이 실제로 보이면 그때 받는다.
      if (!useUrls && first.prio >= IDLE) { settle(firstKey, new ThumbError('dropped')); continue; }
      if (idleOnly && !idleTurn()) return;
      const take = useUrls
        ? queue.filter(([k, f]) => f.size === first.size && !bytesOnly.has(k)).slice(0, batchMax)
        : [queue[0]];
      for (const [, f] of take) f.queued = false;
      active++; if (idleOnly) idleActive++;
      stats.requests++; stats.maxActive = Math.max(stats.maxActive, active);
      const gen = generation;
      const job = useUrls ? runUrls(take, first.size, gen) : runBytes(firstKey, first, gen);
      job.finally(() => { if (gen === generation) { active--; if (idleOnly) idleActive--; pump(); } });
    }
  }
  async function runUrls(take, size, gen) {
    let out;
    const stop = typeof AbortController === 'function' ? new AbortController() : null, batch = {take, stop};
    batches.add(batch);
    try { out = await fetchUrls(take.map(([, f]) => f.id), size, {signal: stop?.signal}); }
    catch (error) {
      batches.delete(batch);
      if (gen !== generation) return;
      // 화면을 옮겨 거둔 묶음(yieldTurn): 기다리는 칸이 없으면 놓고, 미리 받기는 다시 줄 세운다(다음 조용한 때).
      if (stop?.signal.aborted) { for (const [key, f] of take) { if (f.wants > 0) f.queued = true; else settle(key, new ThumbError('dropped')); } return; }
      if (error?.code === 'unsupported') { mode = 'bytes'; for (const [, f] of take) f.queued = true; return; }
      if (error?.code === 'throttled') { pause(error.retryAfter); for (const [, f] of take) f.queued = true; return; }
      // PHOTO-못받은사진: 로그인·연결 문제는 묶음 전체가 실패다. 그 밖(서버 시간 초과·잠깐 끊김 등 묶음 요청 자체의 실패)은
      // 묶음의 사진을 한꺼번에 실패시키지 않고 잠깐 쉰 뒤 그 사진만 한 장씩 받는 길로 다시 줄 세운다(20장이 함께 4번 실패해 모두 ↻가 되지 않게).
      if (STOP.test(String(error?.message || '')) || error?.status === 401) { for (const [key] of take) settle(key, error); return; }
      pause(BATCH_REST_S);
      for (const [key, f] of take) { bytesOnly.add(key); f.queued = true; }
      return;
    }
    batches.delete(batch);
    if (gen !== generation) return;
    const urls = out?.urls instanceof Map ? out.urls : new Map(Object.entries(out?.urls || {}));
    const failed = out?.failed instanceof Map ? out.failed : new Map(Object.entries(out?.failed || {}));
    let throttled = false;
    for (const [key, f] of take) {
      const url = urls.get(f.id), why = failed.get(f.id);
      if (typeof url === 'string' && url) settle(key, null, url, 'remote');
      else if (why === 'throttled') { throttled = true; f.queued = true; }
      else if (MISSING.has(why)) settle(key, new ThumbError(why));
      else { bytesOnly.add(key); f.queued = true; } // 주소를 못 받은 사진은 그 사진만 한 장씩 받기로
    }
    if (throttled) pause(out?.retryAfter);
  }
  async function runBytes(key, f, gen) {
    try {
      const url = await fetchBytes(f.id, f.size);
      if (gen !== generation) { revoke(url); return; }
      settle(key, null, url, 'blob');
    } catch (error) {
      if (gen !== generation) return;
      if (error?.code === 'throttled') { pause(error.retryAfter); f.queued = true; return; }
      settle(key, error);
    }
  }

  // 같은 순간에 들어온 요청을 한 묶음으로 보내려고, 대기열 돌리기는 지금 하던 일이 끝난 직후(microtask)로 미룬다.
  // 묶음 길에서 빈 자리가 있으면 gatherMs만큼 더 모은다(따로따로 온 칸들을 한 묶음으로). 자리가 없으면 어차피 끝난 요청이 대기열을 돌린다.
  // 보관본을 찾는 칸이 남아 있으면(holds) 그 답을 기다려 함께 보낸다(처음 미룬 때부터 HOLD_MAX_MS까지만).
  let scheduled = false, holds = 0, waitSince = 0, waitTimer = false;
  const gathering = () => gatherMs > 0 && mode === 'urls' && active < limit;
  const go = () => {
    scheduled = false;
    if (holds > 0 && gathering()) {
      if (!waitSince) waitSince = now();
      const left = HOLD_MAX_MS - (now() - waitSince);
      if (left > 0) {
        if (!waitTimer) { waitTimer = true; setTimer(() => { waitTimer = false; go(); }, left); }
        return;
      }
    }
    waitSince = 0;
    pump();
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    if (gathering()) setTimer(go, gatherMs); else queueMicrotask(go);
  };
  // 칸 하나가 곧 get()을 부를지 모르는 일(보관본 찾기)을 시작한다. 돌려받은 함수를 그 일이 끝난 뒤(get을 불렀으면 그 뒤) 부른다.
  // 모으지 않는 길(gatherMs 0·한 장씩 받기)에서는 아무 일도 하지 않는다. 답이 오지 않아도 HOLD_MAX_MS 뒤 저절로 풀린다.
  function hold() {
    if (!(gatherMs > 0) || mode !== 'urls') return () => {};
    const gen = generation;
    let done = false;
    holds++;
    const release = () => {
      if (done) return;
      done = true;
      if (gen !== generation) return;
      holds = Math.max(0, holds - 1);
      if (!holds && waitSince) schedule();
    };
    setTimer(release, HOLD_MAX_MS);
    return release;
  }
  let seq = 0;
  // 사진 하나의 그림 주소. 이미 받았으면 바로, 받는 중이면 같은 약속을 돌려준다(중복 요청 합치기). prio가 더 급하면 앞으로 당긴다.
  function get(id, size = 'small', prio = VISIBLE) {
    const key = keyOf(id, size), hit = cachedUrl(key);
    if (hit) return Promise.resolve(hit);
    const f = flights.get(key);
    if (f) { f.wants++; if (prio < IDLE) f.eyes++; if (prio < f.prio) f.prio = prio; schedule(); return f.promise; }
    let resolve, reject;
    const promise = new Promise((a, b) => { resolve = a; reject = b; });
    promise.catch(() => {});
    flights.set(key, {promise, resolve, reject, id, size, prio, queued: true, seq: seq++, wants: 1, eyes: prio < IDLE ? 1 : 0});
    schedule();
    return promise;
  }
  // 받는 중인 요청을 더 급하게(prio가 작을수록 먼저). 기다리는 칸 수는 늘리지 않는다.
  function bump(id, size = 'small', prio = VISIBLE) {
    const f = flights.get(keyOf(id, size));
    if (f && prio < f.prio) { f.prio = prio; schedule(); }
  }
  // 칸 하나가 더는 기다리지 않는다(화면에서 멀어짐). 기다리는 칸이 하나도 없고 아직 차례가 안 왔으면 요청을 거둔다. 이미 보낸 요청은 그대로 둔다.
  function drop(id, size = 'small') {
    const key = keyOf(id, size), f = flights.get(key);
    if (!f) return;
    f.wants--; f.eyes = Math.max(0, f.eyes - 1);
    if (!f.eyes && f.wants > 0) f.prio = IDLE; // 남은 것이 미리 받기뿐이면 다시 맨 뒤로
    if (f.wants <= 0 && f.queued) { flights.delete(key); f.reject(new ThumbError('dropped')); }
    else if (!f.eyes && now() < leavingUntil) takeBack();
  }
  // 화면을 옮겼다: 보이는 칸이 하나도 기다리지 않는 묶음(미리 받기·떠난 화면 칸)은 거둬 자리를 새 화면에 준다.
  // 떠난 칸이 '안 보임'으로 바뀌는 답(drop)은 화면이 바쁘면 늦게 오므로 LEAVE_MS 동안은 칸이 놓일 때마다 다시 본다(평소 굴릴 때는 거두지 않는다).
  let leavingUntil = 0;
  function yieldTurn() { leavingUntil = now() + LEAVE_MS; return takeBack(); }
  function takeBack() {
    let n = 0;
    for (const b of batches) if (b.stop && !b.stop.signal.aborted && b.take.every(([, f]) => !f.eyes)) { n++; b.stop.abort(); }
    return n;
  }
  // 그림이 안 뜬 주소: 기억에서 지우고, 주소로 받은 것이었으면 다음에는 그 사진만 한 장씩 받는다.
  function bad(id, size, url) {
    const key = keyOf(id, size), hit = memo.get(key);
    if (hit && (!url || hit.url === url)) { memo.delete(key); if (hit.kind === 'blob') revoke(hit.url); else bytesOnly.add(key); }
  }
  function forget(id) {
    for (const key of [...memo.keys()]) if (key.startsWith(id + ':')) { const hit = memo.get(key); memo.delete(key); if (hit.kind === 'blob') revoke(hit.url); }
    for (const key of [...bytesOnly]) if (key.startsWith(id + ':')) bytesOnly.delete(key);
  }
  function clear() {
    generation++;
    for (const [, f] of flights) f.reject(new ThumbError('dropped'));
    flights.clear();
    for (const hit of memo.values()) if (hit.kind === 'blob') revoke(hit.url);
    memo.clear(); bytesOnly.clear(); for (const b of batches) b.stop?.abort(); batches.clear(); active = 0; idleActive = 0; idleOpen = false; idleAsked = false; pausedUntil = 0; holds = 0; waitSince = 0;
  }
  return {get, bump, drop, yieldTurn, bad, forget, clear, hold, stats, get mode() { return mode; }, get size() { return memo.size; }, has: (id, size = 'small') => !!cachedUrl(keyOf(id, size)),
    // PHOTO-크게보기빨리: 이미 받아 둔 주소만(요청 없음). 크게 보기가 큰 그림을 받는 동안 작은 그림을 먼저 띄울 때 쓴다.
    peek: (id, size = 'small') => cachedUrl(keyOf(id, size))};
}

// 실패한 칸을 다시 받기까지 기다릴 밀리초: 3초에서 두 배씩, 60초까지. 4번 넘게 연달아 실패하면 null(그 칸이 화면에 다시 들어올 때까지 멈춤).
export function retryDelay(failures) {
  if (failures > 4) return null;
  return Math.min(60000, 3000 * 2 ** Math.max(0, failures - 1));
}
