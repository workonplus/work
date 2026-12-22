// 노트 '놓인 곳' 칩에서 조직·사업 화면을 연다. 뒤로가기 한 번이면 열던 노트로(PC·폰).
// 조직: 화면 이동 길(라우터 openFrom) — PC에서 노트 위에 창만 띄우면 뒤로가기 기록이 없다. 사업: 사업영역 관리 창(area-window.js).
let drop = null; // 확인 창 답을 기다리는 조직 열기(하나만)
export async function openPlace(kind, id) {
  if (kind === 'project') return window.KPTUAreaWindow.open({id});
  const open = async () => { if (!window.KPTUWorkplace?.open) await window.KPTUWorkplace?.load?.(); return window.KPTUWorkplace?.open?.(id); };
  drop?.();
  const moved = await window.KPTURouter.openFrom('team', open);
  // 쓰던 글이 있어 라우터가 [나가기]를 묻느라 멈추면 openFrom은 open을 부르지 않는다. 라우터는 [나가기] 때 같은 이동을
  // confirmed로 다시 하므로 그 이동에서만 마저 연다. 그 앞에 다른 이동이 오면(남기로 한 것) 버린다.
  if (moved === false && window.KPTURouter.current !== 'team') {
    const arrived = () => { drop = null; void open(); };
    const again = e => { drop(); if (e.detail?.view === 'team' && e.detail.confirmed) window.addEventListener('kptu:view-changed', arrived, {once:true}); };
    drop = () => { window.removeEventListener('kptu:before-view-change', again); window.removeEventListener('kptu:view-changed', arrived); drop = null; };
    window.addEventListener('kptu:before-view-change', again);
  }
  return moved;
}
