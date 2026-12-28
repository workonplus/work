// SPEED-깨우기(12/28 속도 요청): 앱을 20초 넘게 가만히 두면 서버 안쪽(DB 연결)이 쉬어, 다음 첫 읽기들이 0.3~1초 더 걸렸다(운영에서 잼: 쉰 뒤 첫 읽기 0.5초, 그 뒤 0.1초).
// 사람이 마우스를 움직이거나 화면을 만지거나 앱으로 돌아온 순간 가벼운 읽기 하나를 먼저 보내, 누를 때는 이미 깨어 있게 한다.
// - 마지막으로 서버에 다녀온 지 IDLE_MS가 지났을 때만 하나. 움직이지 않으면 보내지 않는다(시계로 되풀이하지 않음).
// - 답은 쓰지 않는다. 못 받아도 화면에 아무 일도 없다(로그인을 새로 고치지도 않는다 — 그 일은 누른 화면의 읽기가 전처럼 한다).
export const IDLE_MS = 20000;
export const WAKE_PATH = '/rest/v1/app_workspace_members?select=workspace_id&limit=1';
export function startWake(win, turns, {idle = IDLE_MS, now = () => Date.now()} = {}) {
  const rt = win.KPTURuntime;
  let sent = now();
  const wake = () => {
    if (win.document.visibilityState !== 'visible' || win.navigator.onLine === false) return;
    if (now() - Math.max(sent, turns.lastAt()) < idle) return;
    sent = now();
    void rt.api(WAKE_PATH, {turn: false, singleFlight: false, refreshSession: false}).catch(() => {});
  };
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'focus']) win.addEventListener(type, wake, {capture: true, passive: true});
  win.document.addEventListener('visibilitychange', wake);
  return wake;
}
