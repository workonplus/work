import assert from 'node:assert/strict';
import test from 'node:test';
import {startWake, IDLE_MS, WAKE_PATH} from '../app/wake.mjs';
function app() {
  const win = new EventTarget(), calls = [];
  win.document = Object.assign(new EventTarget(), {visibilityState: 'visible'});
  win.navigator = {onLine: true};
  win.KPTURuntime = {api: async (path, options) => { calls.push([path, options]); throw Error('끊김'); }};
  const clock = {t: 1000}, turns = {at: 1000, lastAt: () => turns.at};
  startWake(win, turns, {now: () => clock.t});
  return {win, calls, clock, turns, move: () => win.dispatchEvent(new Event('pointermove'))};
}
test('쉰 뒤 처음 움직일 때 하나만 보내고, 계속 움직여도 더 보내지 않는다', () => {
  const a = app();
  a.move(); assert.equal(a.calls.length, 0); // 방금 서버에 다녀왔다
  a.clock.t += IDLE_MS; a.move(); a.move(); a.move();
  assert.equal(a.calls.length, 1); assert.equal(a.calls[0][0], WAKE_PATH);
  assert.equal(a.calls[0][1].refreshSession, false); // 움직인 것만으로 로그인 화면으로 보내지 않는다
});
test('화면이 서버에 다녀온 지 얼마 안 됐으면, 또 숨은 창·끊긴 망이면 보내지 않는다', () => {
  const a = app();
  a.clock.t += IDLE_MS * 3; a.turns.at = a.clock.t - 1000; a.move(); assert.equal(a.calls.length, 0);
  a.turns.at = 0; a.win.document.visibilityState = 'hidden'; a.move(); assert.equal(a.calls.length, 0);
  a.win.document.visibilityState = 'visible'; a.win.navigator.onLine = false; a.move(); assert.equal(a.calls.length, 0);
});
test('앱으로 돌아온 순간에도 깨운다', () => {
  const a = app(); a.clock.t += IDLE_MS; a.win.document.dispatchEvent(new Event('visibilitychange')); assert.equal(a.calls.length, 1);
});
