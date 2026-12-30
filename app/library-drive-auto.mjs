// S70-73 LIB-드라이브자동등록(사용자 결정 11/26 "자동으로 들어오게해야지 메뉴 없애고"): 자료실에서 서버에 '드라이브 자료실 폴더에 새로 생긴
// 파일 등록'을 부탁한다(library-files action drive-auto — 판정·등록은 모두 서버). 버튼·창 없음.
// 새로 들어온 게 있을 때만 목록을 다시 읽고 한 줄을 보인다. 실패는 조용히 넘긴다(다음 부탁에서 다시).
// DRIVEIN126(요청 4719): 예전에는 자료실을 열 때 한 번뿐이라, 열어 둔 채 드라이브에 넣은 파일과 서버가 '막 만든 파일'로 건너뛴 파일이
//   폴더만 생긴 채 안 들어왔다. 이제 부르는 쪽이 열 때·다시 보일 때·폴더를 열 때 모두 start 하나를 부르고, 나머지는 여기 한 곳에서 정한다:
//   - 간격: 같은 로그인·작업공간에서는 앞 확인이 끝난 뒤 GAP_MS 안에 다시 부르지 않고, 그 사이 부탁은 간격이 끝날 때 한 번으로 미룬다.
//   - 이어서: 서버가 남겼으면(more) 끝날 때까지 이어 부른다(ROUNDS번까지, 나아간 것도 못 훑은 것도 없으면 멈춤).
//   - 기다림: 서버가 막 만든 파일을 건너뛰었으면(wait_ms) 그 파일이 들어올 수 있을 때 다시 부른다.
//   미룬 부름은 자료실이 보이는 동안에만 한다(isAwake — 안 보이면 버리고, 다시 보일 때 start가 온다).
// LIBTWO ②(이슈 5477): 서버가 드라이브 '바뀐 것 목록'만 묻게 되면(답 watch:true) 보고 있는 동안 WATCH_MS마다 묻고, 다시 들어오거나 돌아오면 바로 묻는다
//   (BACK_GAP_MS만 띄움). 손을 뗀 지 오래면(idle) IDLE_GAP_MS로 늦추고, 손이 닿으면(poke) 바로 묻는다. 안 보이면 멈춘다. 답이 watch가 아니면(서버가 앞 판) 전처럼 GAP_MS.
//   이름·내용·휴지통·되살리기만 바뀐 때도 목록을 다시 읽되 글은 띄우지 않는다. held = 드라이브에서 한꺼번에 많이 지워져 그대로 둔 수(onHeld — 드라이브 줄이 보임).
// 화면 메모리만(기기 저장 없음). 드라이브 권한·자료실 폴더가 없다는 답이면 이 로그인 동안 다시 부르지 않는다.
// 순수 규칙(DOM 없음, api 주입). 시험: tests/library-drive-auto.test.mjs.
export const PATH = '/functions/v1/library-files';
export const GAP_MS = 3 * 60 * 1000;
// 서버 한 번: 잠금 기다림(8초) + 훑기(22초) + 등록. 뒤에서 도는 부탁이라 화면은 기다리지 않는다.
export const WAIT_MS = 60000;
export const ROUNDS = 8;
export const WATCH_MS = 45 * 1000;
export const BACK_GAP_MS = 5 * 1000;
export const IDLE_GAP_MS = 5 * 60 * 1000;
const HALT = new Set(['scope_missing', 'library_missing']);

export const addedLine = n => `드라이브 자료실 폴더에서 새 자료 ${n}개가 들어왔어요`;
// S70-73c: 드라이브에서 다른 폴더로 옮긴 자료는 서버가 자료실 폴더도 따라 옮긴다(followed). 들어온 것·옮긴 것을 한 줄로.
export const movedLine = m => `드라이브에서 옮긴 자료 ${m}개를 업무 자료에서도 같은 폴더로 옮겼어요`;
export const changedLine = (n, m) => n && m ? `${addedLine(n)} · ${movedLine(m)}` : n ? addedLine(n) : m ? movedLine(m) : '';
const count = v => Number.isSafeInteger(v) && v > 0 ? v : 0;
const wait = (fn, ms) => { const t = setTimeout(fn, ms); t?.unref?.(); return t; };

// api(path,{method,body,timeoutMs,singleFlight}), onAdded(n, moved): 목록 다시 읽기·한 줄(새로 들어온 수, 드라이브 따라 옮긴 수 — 둘 다 0이면
// 폴더만 생김 등 목록만 다시 읽음), isCurrent(): 아직 같은 로그인·자료실 화면인가, isAwake(): 화면이 보이는가.
// 돌려주는 값은 새로 들어온 수(간격 안이면 null).
export function createDriveAuto({ api, onAdded, onHeld = () => {}, isCurrent = () => true, isAwake = () => true, idle = () => false, now = () => Date.now(), gapMs = GAP_MS, later = wait, cancel = clearTimeout }) {
  const last = new Map(), halted = new Set(), unsure = new Set(), watching = new Set();
  let running = null, timer = null, slow = null;
  // 미룬 부름은 하나뿐 — 나중 것이 앞 것을 갈음한다(간격 안이면 start가 다시 남은 만큼 미룬다).
  function defer(scopeKey, current, ms) {
    if (timer !== null) cancel(timer);
    timer = later(() => { timer = null; slow = null; if (current() && isAwake()) start(scopeKey, current); }, ms);
  }
  async function ask(scopeKey, current, trash) {
    let n = 0, m = 0, gone = 0, changed = false, waitMs = 0, left = false, held = null, failed = false;
    for (let i = 0; i < ROUNDS; i++) {
      let r = null;
      try { r = await api(PATH, { method: 'POST', body: trash && i === 0 ? { action: 'drive-auto', trash: true } : { action: 'drive-auto' }, timeoutMs: WAIT_MS, singleFlight: false }); }
      // 답을 못 받은 부탁은 서버에서 끝났을 수 있다 → 다음에 답을 받으면 목록을 한 번 다시 읽는다.
      catch { unsure.add(scopeKey); left = false; failed = true; break; }
      if (r && HALT.has(r.code)) halted.add(scopeKey);
      if (r?.ok !== true) { failed ||= trash; break; }
      const a = count(r.added), f = count(r.followed), made = count(r.folders_made) + count(r.folders_linked);
      n += a; m += f; gone += count(r.trashed); waitMs = count(r.wait_ms);
      if (r.watch === true) { watching.add(scopeKey); held = count(r.held); } else watching.delete(scopeKey);
      if (unsure.delete(scopeKey) || made || count(r.renamed) + count(r.updated) + count(r.trashed) + count(r.restored)) changed = true;
      left = r.more === true && (a + f + made > 0 || r.partial === true || r.busy === true);
      if (!left || !current() || !isAwake()) break;
    }
    last.set(scopeKey, now());
    if (held !== null && current()) onHeld(held);
    // 목록 다시 읽기에 실패했으면 다음 답 때 다시 읽는다(바뀐 것은 이미 서버에 있고, 다음 답에는 바뀐 것이 없다고 온다).
    if ((n || m || changed) && current()) { try { await onAdded(n, m); } catch { unsure.add(scopeKey); } }
    // 다음 물음은 다시 읽기까지 끝난 뒤에 정한다 — 도는 중에 때가 오면 start가 그냥 돌아가 물음이 끊긴다.
    if (!halted.has(scopeKey) && current()) {
      if (watching.has(scopeKey) && !failed) {
        const ms = left ? BACK_GAP_MS : waitMs ? Math.min(WATCH_MS, Math.max(BACK_GAP_MS, waitMs + 1000)) : idle() ? IDLE_GAP_MS : WATCH_MS;
        defer(scopeKey, current, ms);
        if (ms === IDLE_GAP_MS) slow = { scopeKey, current };
      } else if (left || waitMs || watching.has(scopeKey)) defer(scopeKey, current, left || !waitMs ? gapMs : Math.max(gapMs, waitMs + 1000));
    }
    return trash ? { ok: !failed, trashed: gone } : n;
  }
  // trash: 한꺼번에 많이 지워져 그대로 둔 것을 [삭제] 누름(답 {ok, trashed: 옮긴 수}) · soon: 방금 되살린 것의 드라이브 원본을 바로 꺼내기 — 둘 다 도는 중이면 끝난 뒤, 간격은 보지 않는다.
  function start(scopeKey, current = isCurrent, { trash = false, soon = false } = {}) {
    if ((trash || soon) && running) return running.then(() => start(scopeKey, current, { trash, soon }));
    if (!scopeKey || running || halted.has(scopeKey)) return running;
    const at = last.get(scopeKey), rest = trash || soon || at === undefined ? 0 : (watching.has(scopeKey) ? BACK_GAP_MS : gapMs) - (now() - at);
    if (rest > 0) { defer(scopeKey, current, rest); return null; }
    if (timer !== null) { cancel(timer); timer = null; }
    slow = null;
    last.set(scopeKey, now());
    running = ask(scopeKey, current, trash).finally(() => { running = null; });
    return running;
  }
  // 손이 다시 닿음: 늦춰 둔 물음이 있으면 바로.
  function poke() { if (slow) start(slow.scopeKey, slow.current); }
  return { start, poke };
}
