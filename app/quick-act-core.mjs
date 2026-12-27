// UI-바로반영(요청 이슈 3885) 공용 부품의 바탕: 같은 대상(key)마다 '누른 뜻' 대기 줄 하나. 화면(DOM)·알림을 모른다.
// 화면 쪽 사용법·규칙은 quick-act.js 머리 설명을 본다. 데이터 쪽(목록을 서버에서 다시 읽는 함수)은 여기 writesSettled·freshRead만 부른다.
// 기기에 아무것도 저장하지 않는다(이 탭 메모리만, 서버가 원본).
export const FAIL_TEXT = '저장하지 못했어요', OFFLINE_TEXT = '인터넷이 끊겨 저장하지 못했어요', RETRY_LABEL = '다시 시도';
const lines = new Map(); // key → {first(처음 뜻), ok(서버에 들어간 마지막 뜻), latest(누른 마지막 뜻), active(보내는 중), next(기다리는 뜻)}
let waiters = [], epoch = 0; const touches = new Map(); // // epoch: 누른 뜻이 하나 올라올 때마다 +1(읽는 사이 누름이 있었는지 알아보는 값)

// 앱 점검 03: 글·숫자 칸(quickAct의 stay:true)은 저장에 실패해도 쓴 값을 되돌리지 않는다 — 그 뜻을 여기 적어 두고(이 탭 메모리만), 화면은 그 칸에 '저장 안 됨 [다시 시도]'를 남긴다.
const stays = new Map(), stayHooks = new Set(); // key → 저장 못 한 마지막 뜻
const stayChanged = () => { for (const fn of [...stayHooks]) { try { fn(); } catch { /* 듣는 화면 하나가 다른 화면을 막지 않는다 */ } } };
export function onStays(fn) { stayHooks.add(fn); return () => stayHooks.delete(fn); }
export const stayed = key => stays.has(String(key));
export function retryStay(key) { const job = stays.get(String(key)); return job ? quickAct({key: job.key, apply: job.apply, revert: job.revert, send: job.send, fail: job.fail, stay: true}) : null; }
// 다른 저장에 함께 실려 들어갔거나 대상이 없어졌다: 표시를 거둔다. match = 열쇠 하나 또는 (열쇠) => 참.
export function dropStays(match) { let n = 0; for (const key of [...stays.keys()]) if (typeof match === 'function' ? match(key) : key === match) { stays.delete(key); n++; } if (n) stayChanged(); }
// 목록을 서버에서 새로 읽은 뒤: 아직 저장 안 된 쓴 값을 화면에 다시 얹는다.
export function reapplyStays(match) { for (const [key, job] of [...stays]) if (match(key)) { try { job.apply(); } catch { /* 화면이 바뀌었으면 그대로 */ } } }

export const offline = () => globalThis.navigator?.onLine === false;
function checkIdle() {
  if (lines.size) return;
  const list = waiters; waiters = [];
  for (const done of list) done();
}
// 실패 알림은 화면 쪽(quick-act.js)이 건다 — 이 파일은 화면(DOM)·알림을 모른다(데이터 쪽·node 시험에서도 불러 쓸 수 있게).
let reporter = null;
export function setFailReport(fn) { reporter = typeof fn === 'function' ? fn : null; }
// 실패한 뜻을 같은 모양으로 다시 보낸다(알림 [다시 시도]). 화면은 다시 그 뜻으로, 또 실패하면 restore 모양으로.
export const retryOf = (job, restore) => () => quickAct({key: job.key, apply: job.apply, revert: restore, send: job.send, fail: job.fail});
function report(job, restore) {
  const text = offline() ? OFFLINE_TEXT : (typeof job.fail === 'function' ? job.fail(job.error) : job.fail) || FAIL_TEXT;
  try { reporter?.({text, retry: retryOf(job, restore), error: job.error}); } catch { /* 알림 실패는 무시 */ }
}
function start(line, job) {
  line.active.add(job); job.started = true;
  let out;
  Promise.resolve().then(() => job.send({keepalive: true, latest: () => line.latest === job && !line.next})).then(value => {
    line.ok = job; out = {ok: true, value};
  }, error => {
    if (job !== line.latest) { out = {ok: false, error, superseded: true}; return; } // 더 새 뜻이 있음 → 그것이 최종
    if (job.stay) { // 쓴 값은 그대로 두고 표시만
      job.error = error; out = {ok: false, error, stayed: true}; stays.set(job.key, job); stayChanged();
      try { reporter?.({text: offline() ? OFFLINE_TEXT : job.fail || FAIL_TEXT, retry: () => retryStay(job.key), error}); } catch { /* 알림 실패는 무시 */ }
      return;
    }
    // 마지막 뜻이 실패: 서버에 실제로 들어간 모양으로 되돌린다.
    const ok = line.ok, first = line.first;
    const restore = () => { if (ok) ok.apply(); else first.revert?.(); };
    try { restore(); } catch { /* 화면이 이미 바뀌었으면 그대로 */ }
    job.error = error; out = {ok: false, error};
    report(job, restore);
  }).finally(() => { line.active.delete(job); pump(line); job.finish(out); }); // 줄 정리 뒤에 알린다(기다린 쪽이 곧바로 isPending을 보아도 맞게)
}
function pump(line) {
  if (line.active.size) return;
  if (line.next) { const job = line.next; line.next = null; start(line, job); return; }
  if (lines.get(line.key) === line) lines.delete(line.key);
  checkIdle();
}

export function quickAct({key, apply, revert, send, fail = '', stay = false}) {
  const job = {key: String(key || ''), apply: typeof apply === 'function' ? apply : () => {}, revert, send, fail, stay, started: false};
  const done = new Promise(resolve => { job.finish = resolve; });
  if (typeof send !== 'function') { try { job.apply(); job.finish({ok: true}); } catch (error) { job.finish({ok: false, error}); } return done; }
  // 줄에 먼저 올리고 화면을 바꾼다 — 화면을 바꾸며 목록 다시 읽기를 부르는 쪽(writesSettled)이 이 뜻을 기다리게.
  let line = lines.get(job.key);
  const fresh = !line, dropped = line?.next || null, latest = line?.latest || null;
  if (stays.delete(job.key)) stayChanged(); // 다시 보내는 중에는 표시를 거둔다(또 실패하면 다시 뜬다)
  epoch++; touches.set(job.key, (touches.get(job.key) || 0) + 1);
  if (fresh) { line = {key: job.key, first: job, ok: null, latest: job, active: new Set(), next: null}; lines.set(job.key, line); }
  else { line.latest = job; line.next = job; }
  try { job.apply(); }
  catch (error) { // 화면을 못 바꿨으면 보내지도 않는다(줄은 그대로)
    if (fresh) { lines.delete(job.key); checkIdle(); } else { line.next = dropped; line.latest = latest; }
    job.finish({ok: false, error}); return done;
  }
  if (fresh) start(line, job);
  else dropped?.finish({ok: true, superseded: true}); // 보내지 않은 옛 뜻은 버린다(마지막 뜻만)
  return done;
}
// 아직 서버에 들어가지 않은 뜻이 있는지(그 key, 없으면 아무것이나).
export const isPending = key => (key == null ? lines.size > 0 : lines.has(String(key)));
// 모든 뜻이 서버에 들어갈(또는 실패해 되돌릴) 때까지. 목록을 서버에서 다시 읽는 화면이 읽기 전에 기다린다.
export function writesSettled() {
  if (!lines.size) return Promise.resolve();
  return new Promise(resolve => waiters.push(resolve));
}
// 그 대상(key)에 뜻이 몇 번 올라왔는지. 서버 줄 하나를 읽기 시작할 때 재 두고, 답을 합칠 때 달라졌으면(그 사이 누름) 그 칸은 화면 값을 지킨다.
// (본문처럼 기다리게 하고 싶지 않은 읽기용 — 목록 전체는 freshRead.)
export const touched = key => touches.get(String(key)) || 0;
// 목록·표시를 서버에서 읽는 함수를 감싼다: 누른 뜻이 다 들어간 뒤에 읽고, 읽는 사이 또 누름이 있었으면(그 답은 옛 값) 다시 읽는다.
// 늦게 온 옛 읽기가 방금 누른 화면을 덮지 않게 하는 한 가지 길(화면마다 따로 순번을 두지 않음). 세 번까지 다시 읽고 그래도 바쁘면 마지막 답을 쓴다.
// on(주소 맞춤, 예: /\/app_feed_/)을 주면 이 줄을 지나지 않는 쓰기까지 본다: 앱이 그 주소로 보낸 저장·삭제(runtime-client.js writes)가 가는 중이면 끝난 뒤에 읽고,
// 읽는 사이 하나라도 끝났으면 다시 읽는다. 쓰는 곳마다 표시할 필요가 없다. 읽기만 하는 POST는 부르는 쪽에서 readOnly:true로 뺀다.
export async function freshRead(read, {tries = 3, on = null} = {}) {
  const sent = () => (on && globalThis.KPTURuntime?.writes?.(on)) || {turn: 0, going: []};
  let out;
  for (let i = 0; i < tries; i++) {
    await writesSettled();
    const {going} = sent(); if (going.length) await Promise.allSettled(going);
    const at = epoch, {turn} = sent();
    out = await read();
    const now = sent();
    if (at === epoch && !lines.size && now.turn === turn && !now.going.length) return out;
  }
  return out;
}
// 화면을 닫을 때: 앞 요청이 끝나기를 기다리던 마지막 뜻을 지금 바로(keepalive로) 보낸다 — 닫힌 뒤에는 차례를 기다릴 수 없다.
function flushOnLeave() {
  for (const line of lines.values()) if (line.next) { const job = line.next; line.next = null; start(line, job); }
}
globalThis.addEventListener?.('pagehide', flushOnLeave);
globalThis.document?.addEventListener?.('visibilitychange', () => { if (globalThis.document.visibilityState === 'hidden') flushOnLeave(); });
// 시험용: 지금 기다리는 줄 수(화면 동작에는 쓰지 않음).
export const pendingCount = () => lines.size;
