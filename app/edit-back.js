// 수정 화면 뒤로가기 한 겹 (요청 4861번) — 노트 수정 화면(basket-notes.js 요청 4855번)과 같은 길(KPTURouter.layer)을 읽던 글 화면들이 함께 쓴다.
// 읽던 글 위에서 수정 화면을 열면 겹을 하나 더 쌓는다: 뒤로가기·‹·Esc·[취소]·[저장] = 읽던 그 글의 읽던 자리, 한 번 더 = 들어왔던 곳.
// 수정이 끝나는 길(off)이 겹을 돌려주고, 새로고침 뒤 기록에 남은 수정 칸은 adopt가 이어받아 닫는다(뒤로가기가 헛돌지 않게).
export function createEditBack({name, close, reopen = () => {}}) {
  let layer = null, top = 0, under = null;
  const own = on => { try { history.scrollRestoration = on ? 'manual' : 'auto'; } catch { /* 지원하지 않는 브라우저 */ } };
  const router = () => window.KPTURouter;
  // 큰 창처럼 자기 기록 칸(kptuOverlay)을 쓰는 창이 맨 위에 있으면 그 창의 뒤로가기가 먼저 도착한 뒤에 돌려준다(두 칸을 한꺼번에 되돌려 목록까지 가지 않게).
  function release(l) {
    // 수정 칸이 든 창(조직 창 등)의 이름은 이 겹의 칸에도 그대로 남아 있다(under): 위에 얹힌 창이 아니므로 기다리지 않는다.
    if (!history.state?.kptuOverlay || history.state.kptuOverlay === under) return Promise.resolve(l.close());
    return new Promise(resolve => window.addEventListener('popstate', () => queueMicrotask(() => resolve(l.close())), {once: true}));
  }
  // 다른 화면으로 가면 라우터가 겹을 모두 잊는다(forgetLayers): 여기도 놓아야 돌아와 다시 수정할 때 새 겹을 쌓는다.
  if (typeof window !== 'undefined') window.addEventListener('kptu:view-changed', () => { if (!layer) return; layer = null; own(false); });
  return {
    get active() { return !!layer; },
    // 수정 화면을 열 때. 읽던 자리(top)를 기억해 두고, 브라우저가 겹을 오가며 엉뚱한 자리로 되돌리지 않게 이 기록 칸은 직접 맡는다.
    on() {
      if (layer || !router()?.layer) return;
      top = window.scrollY; under = history.state?.kptuOverlay || null; own(true);
      // 뒤로가기로 닫혔으면(false가 아니면) 라우터가 이 겹을 이미 뺐다: 여기서도 놓는다(다시 수정하면 새 겹).
      const mine = layer = router().layer.open(name, {reopen, close: opts => { const done = close(opts) !== false; if (done && layer === mine) { layer = null; own(false); } return done; }}) || null;
      if (!layer) own(false);
    },
    // 수정이 끝났을 때(저장·취소·글 닫기·다른 글로 바뀜). scroll:false = 글 자체를 닫는 길(목록 자리는 닫는 쪽이 맡는다).
    off({scroll = true} = {}) {
      const l = layer; if (!l) return Promise.resolve();
      layer = null;
      if (scroll) window.scrollTo({top, behavior: 'instant'});
      return release(l).then(() => { if (!layer) own(false); if (scroll) window.scrollTo({top, behavior: 'instant'}); });
    },
    // 새로고침 뒤 읽기 화면으로 열릴 때: 기록에 남은 수정 칸이 있으면 이어받아 바로 돌려준다.
    adopt() {
      if (layer || !router()?.layer) return;
      // 기록에 이 수정 칸이 남아 있을 때만(다른 화면에서 열려 오는 첫 칸을 가로채지 않게 — 라우터는 adoptOnly여도 그 칸을 먼저 본다).
      const kept = history.state?.kptuLayers;
      if (!Array.isArray(kept) || !kept.includes(name)) return;
      void router().layer.open(name, {adoptOnly: true, close: () => true})?.close();
    },
  };
}

// 목록·창 안에서 그 자리에 열리는 수정 칸(담당조직 정보·'지금' 문단·기록 줄·조직보고 줄·사업 보고 줄, 이슈 4877번): 뒤로가기 한 번 = 수정 칸만 닫힘(창·화면은 그대로), 한 번 더 = 창.
// 쓰던 글이 바뀌었으면 라우터의 공용 물음([닫기]·[머물기])으로 먼저 묻고, 저장하는 중이면 닫지 않는다. 화면 자리는 움직이지 않는다.
// 수정 칸이 여럿 열려 있어도 기록 칸은 하나만 쌓고 나중에 연 것부터 닫는다(칸마다 쌓으면 아래 것이 먼저 닫힐 때 빈 칸이 남아 뒤로가기가 헛돈다).
// editing()·dirty()·busy() = 지금 상태, end() = 저장 없이 닫기(그 화면의 [취소]와 같은 길). 수정 칸을 열고 닫는 곳마다 sync()를 부른다(여러 번 불러도 된다).
const open = [];
const trim = () => { for (let i = open.length; i--;) if (!open[i].editing()) open.splice(i, 1); }; // 창이 바뀌며 사라진 칸
const shared = createEditBack({name: 'inline-edit', close: ({ask} = {}) => {
  trim();
  const top = open.at(-1);
  if (!top) return true;
  if (top.busy() || (top.dirty() && !ask?.(top.text()))) return false;
  top.end();
  if (open.length) queueMicrotask(() => { if (open.length) shared.on(); });
  return true;
}});
if (typeof window !== 'undefined') window.addEventListener('kptu:view-changed', () => { open.length = 0; });
export function createInlineEditBack({editing, dirty, busy = () => false, end, text = () => '수정하던 내용을 저장하지 않고 닫을까요?'}) {
  const me = {editing, dirty, busy, end, text};
  return {sync() {
    trim();
    if (editing() && !open.includes(me)) open.push(me);
    if (open.length) shared.on(); else void shared.off({scroll: false});
  }};
}
