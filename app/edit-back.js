// 수정 화면 뒤로가기 한 겹 (요청 4861번) — 노트 수정 화면(basket-notes.js 요청 4855번)과 같은 길(KPTURouter.layer)을 읽던 글 화면들이 함께 쓴다.
// 읽던 글 위에서 수정 화면을 열면 겹을 하나 더 쌓는다: 뒤로가기·‹·Esc·[취소]·[저장] = 읽던 그 글의 읽던 자리, 한 번 더 = 들어왔던 곳.
// 수정이 끝나는 길(off)이 겹을 돌려주고, 새로고침 뒤 기록에 남은 수정 칸은 adopt가 이어받아 닫는다(뒤로가기가 헛돌지 않게).
export function createEditBack({name, close: end, reopen = () => {}}) {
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
      let mine = null;
      const close = opts => { const done = end(opts) !== false; if (done && layer === mine) { layer = null; own(false); } return done; };
      mine = layer = router().layer.open(name, {close, reopen}) || null;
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
