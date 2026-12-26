// HLTH-걷기 ③(요청 4321번): 폰 앱의 걷기 다리(KPTUAppShell 'health:' 글, 앱 쪽 HealthRules.kt·MainActivity.onHealthMessage) 한 곳.
// 허용 Origin 최상위 화면에만 보이는 다리다. 숫자는 받아서 부른 곳에 넘기기만 하고 이 기기에 저장하지 않는다. 상태는 화면 메모리만.
// 앱은 이 다리를 한 번 쓴 화면에 돌아올 때(onResume)마다 상태를 스스로 다시 알린다 — 그래서 여기서 되묻는 시계를 돌리지 않는다.
import {healthApp, parseHealth, samsungOnlyApp} from './repeat-steps-model.mjs';
import {runApp, parseRuns} from './repeat-runs-model.mjs'; // HLTH-달리기: 같은 다리의 'health:runs:' 글

const BRIDGE = 'KPTUAppShell', WAIT_MS = 20000;
const subs = new Set();
let state = '', fields = [], wait = null, waitRuns = null, bound = null;

const bridge = () => { const b = globalThis[BRIDGE]; return b && typeof b.postMessage === 'function' && typeof b.addEventListener === 'function' ? b : null; };
export const phoneHealthApp = () => { const kind = healthApp(globalThis.navigator?.userAgent); return kind === 'yes' && !bridge() ? 'old' : kind; };
export const phoneSamsungOnly = () => phoneHealthApp() === 'yes' && samsungOnlyApp(globalThis.navigator?.userAgent);
export const phoneHealthState = () => ({state, fields});
export function onPhoneHealth(fn) { subs.add(fn); return () => subs.delete(fn); }
const settle = value => { const w = wait; wait = null; if (w) { clearTimeout(w.timer); w.resolve(value); } };

const settleRuns = value => { const w = waitRuns; waitRuns = null; if (w) { clearTimeout(w.timer); w.resolve(value); } };
// 달리기 다리가 있는 앱인가('yes'·'old'·''). 다리 물건이 없으면 옛 앱으로 본다.
export const phoneRunsApp = () => { const kind = runApp(globalThis.navigator?.userAgent); return kind === 'yes' && !bridge() ? 'old' : kind; };

function onMessage(event) {
  const runs = parseRuns(event?.data);
  if (runs) { settleRuns(runs); return; } // 달리기 답은 앞머리가 따로라 걸음 답과 섞이지 않는다
  const got = parseHealth(event?.data);
  if (!got) return;
  if (got.type === 'days') { settle(got); return; }
  if (got.type === 'none' && wait) { settle({none: got.reason}); return; }
  state = got.type === 'state' ? got.state : 'failed'; fields = got.fields || [];
  for (const fn of subs) fn();
}
function send(text) {
  const b = phoneHealthApp() === 'yes' ? bridge() : null;
  if (!b) return false;
  if (bound !== b) { b.addEventListener('message', onMessage); bound = b; }
  try { b.postMessage(text); return true; } catch { return false; }
}
export const askHealthState = () => send('health:state');
export const askHealthPermission = () => send('health:ask');
export const openHealthSettings = () => send('health:settings');
export const openHealthInstall = () => send('health:install');
// 날짜 범위(YYYY-MM-DD, 양 끝 포함)의 하루 합계 → {days, app} 또는 {none: 이유}. 한 번에 하나만 묻는다.
export function readHealthDays(from, to) {
  if (wait) return Promise.resolve({none: 'busy'});
  return new Promise(resolve => {
    wait = {resolve, timer: setTimeout(() => settle({none: 'failed'}), WAIT_MS)};
    if (!send(`health:get:${from}:${to}`)) settle({none: 'failed'});
  });
}
// HLTH-달리기: 날짜 범위(YYYY-MM-DD, 양 끝 포함)의 달리기 운동 기록 → {runs} 또는 {none: 이유}. 한 번에 하나만 묻는다(걸음 묻기와는 따로).
export function readHealthRuns(from, to) {
  if (waitRuns) return Promise.resolve({none: 'busy'});
  if (phoneRunsApp() !== 'yes') return Promise.resolve({none: 'failed'});
  return new Promise(resolve => {
    waitRuns = {resolve, timer: setTimeout(() => settleRuns({none: 'failed'}), WAIT_MS)};
    if (!send(`health:runs:${from}:${to}`)) settleRuns({none: 'failed'});
  });
}
