// 화면을 연 채 한국 날짜가 바뀐 것을 아는 곳 하나. 화면마다 자정을 따로 세지 않는다(홈·일기·생활이 쓴다. 첫 화면에 안 쓰는 화면이 받지 않게 load-deadline.js와 따로 둔다).
import {seoulDateKey} from './meeting-time.js';

// 날 바뀜(한국 시각). 화면이 다시 보일 때(visibilitychange·focus·pageshow)와 계속 보고 있는 동안(자정 바로 뒤, 길어도 5분마다 — 노트북이 자다 깨면 시계가 밀린다) 본다.
// fn(오늘, 보던 날, {back}): back = 화면이 다시 보여서 본 것. '아직 못 옮김'(쓰던 글·저장 중)이면 false를 돌려준다 — 잠깐 뒤와 다음에 보일 때 같은 '보던 날'로 다시 부른다.
// 무엇을 옮길지는 부르는 화면이 정한다: '오늘'을 보던 화면만 새 오늘로, 일부러 고른 날은 그대로. 돌려줌: {check(), done() = 옮길 일이 없어짐, stop()}.
const HELD_MS = 5000, LOOK_MS = 300000, DAY_MS = 86400000, KST_MS = 32400000;
export function onNewDay(fn, {win = globalThis.window, doc = globalThis.document} = {}) {
  let seen = seoulDateKey(new Date()), timer = 0, busy = false;
  const arm = held => { clearTimeout(timer); timer = doc?.visibilityState === 'hidden' ? 0 : setTimeout(() => look(false), held ? HELD_MS : Math.min(LOOK_MS, DAY_MS - (Date.now() + KST_MS) % DAY_MS + 200)); };
  function look(back) {
    if (busy) return;
    const today = seoulDateKey(new Date());
    let held = false;
    if (today !== seen && doc?.visibilityState !== 'hidden') {
      busy = true;
      try { held = fn(today, seen, {back}) === false; } catch (error) { console.error('new day', error?.name || 'Error'); } finally { busy = false; }
      if (!held) seen = today;
    }
    arm(held);
  }
  const shown = () => look(true);
  doc?.addEventListener?.('visibilitychange', shown); win?.addEventListener?.('focus', shown); win?.addEventListener?.('pageshow', shown);
  arm(false);
  return {check: () => look(false), done: () => { seen = seoulDateKey(new Date()); },
    stop: () => { clearTimeout(timer); doc?.removeEventListener?.('visibilitychange', shown); win?.removeEventListener?.('focus', shown); win?.removeEventListener?.('pageshow', shown); }};
}
