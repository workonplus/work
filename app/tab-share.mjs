// 탭끼리 나눠 쓰기(요청 4954번): 같은 브라우저에 이미 열려 있는 앱 탭이 메모리에 든 목록·노트 글을 새 탭에 건넨다. 새 탭이 서버에서 처음부터 다시 받지 않게.
// - 기기에 남기지 않는다: BroadcastChannel로 탭에서 탭으로만 간다(같은 주소의 창끼리, 서버도 저장소도 거치지 않음). 다른 탭이 없으면 전처럼 서버에서 받는다.
// - 받은 것을 그대로 믿지 않는다: 목록은 받은 쪽(list-sync.mjs)이 서버의 판을 묻고 다르면 바뀐 줄을 받는다. 노트 글은 서버에서 받은 줄의 판(updated_at)과 같은 글만 쓴다.
// - 주인(사람:작업공간)이 같은 탭끼리만 주고받는다. 로그아웃한 탭은 묻지도 답하지도 않는다.
export const CHANNEL = 'kptu-tab-share-1';
export const HELLO_MS = 50;  // 다른 탭이 있을 때만: 켠 뒤 그 탭의 첫 인사를 기다리는 시간(한 번)
export const GIVE_MS = 700;  // 있다던 탭의 답을 기다리는 시간. 넘으면(잠든 탭) 그 탭에는 더 묻지 않는다
// others: 다른 앱 탭이 열려 있나(약속). 없으면 조금도 기다리지 않는다 — 폰·탭 하나만 쓰는 때의 첫 읽기를 늦추지 않게.
export function makeShare({channel, owner, others = Promise.resolve(true), hello = HELLO_MS, give = GIVE_MS, id = Math.random().toString(36).slice(2) + Date.now().toString(36)}) {
  const peers = new Set(), sources = new Map(), asks = new Map();
  let seq = 0;
  const post = message => { try { channel.postMessage({...message, from: id}); return true; } catch { return false; } }; // 옮길 수 없는 값(함수 등)이면 없는 것으로
  const settle = ask => { if (![...ask.wait].some(peer => peers.has(peer))) ask.done(null); };
  channel.onmessage = ({data: m}) => {
    if (!m || m.from === id || m.to && m.to !== id) return;
    if (m.t === 'bye') { peers.delete(m.from); for (const ask of asks.values()) settle(ask); return; }
    peers.add(m.from);
    if (m.t === 'hi') post({t: 'yo', to: m.from});
    else if (m.t === 'ask') {
      const me = owner();
      let value = null;
      if (me && m.owner === me) try { value = sources.get(m.name)?.(m.what) ?? null; } catch { value = null; }
      if (!post({t: 'give', to: m.from, ask: m.ask, value})) post({t: 'give', to: m.from, ask: m.ask, value: null});
    } else if (m.t === 'give') {
      const ask = asks.get(m.ask);
      if (!ask) return;
      if (m.value != null) ask.done(m.value); else { ask.wait.delete(m.from); settle(ask); }
    }
  };
  post({t: 'hi'});
  const ready = others.then(yes => yes && !peers.size ? new Promise(done => setTimeout(done, hello)) : null, () => null);
  return {
    /** 이 탭이 건넬 것: give(무엇) → 값 또는 null. 이름마다 하나(나중 것이 앞 것을 바꾼다). */
    serve(name, give) { sources.set(name, give); },
    /** 다른 탭에 묻는다. 없거나·주인이 다르거나·늦으면 null(부른 쪽이 서버에서 받는다). */
    async ask(name, what) {
      const me = owner();
      if (!me) return null;
      if (!peers.size) await ready;
      if (!peers.size || owner() !== me) return null;
      const key = ++seq, wait = new Set(peers);
      const value = await new Promise(resolve => {
        const late = setTimeout(() => { for (const peer of wait) peers.delete(peer); done(null); }, give);
        const done = got => { clearTimeout(late); asks.delete(key); resolve(got); };
        asks.set(key, {wait, done});
        if (!post({t: 'ask', ask: key, owner: me, name, what})) done(null);
      });
      return owner() === me ? value : null;
    },
    hi: () => post({t: 'hi'}),
    bye: () => post({t: 'bye'}),
    peers,
  };
}
// 열려 있는 앱 탭 세기: 탭마다 같은 이름의 나눠 쥐는 잠금(Web Locks)을 닫힐 때까지 쥔다. 먼저 묻고 나서 쥔다. 모르는 브라우저면 없는 것으로 본다(전처럼 서버에서 받음).
async function othersOpen(win) {
  const locks = win.navigator?.locks;
  if (!locks?.query) return false;
  try { return (await locks.query()).held.some(lock => lock.name === CHANNEL); }
  catch { return false; }
  finally { void locks.request(CHANNEL, {mode: 'shared'}, () => new Promise(() => {})).catch(() => {}); }
}
let one;
/** 이 탭의 나눠 쓰기(한 번 만든다). 브라우저가 모르거나 앱이 아직이면 null. */
export function tabShare(win = globalThis.window) {
  if (one !== undefined) return one;
  if (typeof win?.BroadcastChannel !== 'function') return one = null;
  const owner = () => { const c = win.KPTURuntime?.context?.read?.(); return c?.user?.id && c?.workspace?.id ? `${c.user.id}:${c.workspace.id}` : ''; };
  one = makeShare({channel: new win.BroadcastChannel(CHANNEL), owner, others: othersOpen(win)});
  win.addEventListener('pagehide', () => one.bye());
  win.addEventListener('pageshow', event => { if (event.persisted) one.hi(); });
  return one;
}
