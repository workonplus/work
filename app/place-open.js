// 노트 '놓인 곳' 칩에서 조직·사업 화면을 연다. 뒤로가기 한 번이면 열던 노트로(PC·폰).
// 조직: 화면 이동 길(라우터 openFrom) — PC에서 노트 위에 창만 띄우면 뒤로가기 기록이 없다. 사업: 사업영역 관리 창(area-window.js).
export async function openPlace(kind, id) {
  if (kind === 'project') return window.KPTUAreaWindow.open({id});
  return window.KPTURouter.openFrom('team', async () => { if (!window.KPTUWorkplace?.open) await window.KPTUWorkplace?.load?.(); return window.KPTUWorkplace?.open?.(id); });
}
