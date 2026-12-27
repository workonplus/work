// 노트 '놓인 곳' 칩에서 조직·사업 화면을 연다. 뒤로가기 한 번이면 열던 노트로(PC·폰).
// 조직: 화면 이동 길(라우터 openFrom) — PC에서 노트 위에 창만 띄우면 뒤로가기 기록이 없다. 사업: 사업영역 관리 창(area-window.js).
export async function openPlace(kind, id) {
  if (kind === 'project') return window.KPTUAreaWindow.open({id});
  return window.KPTURouter.openFrom('team', orgOpener(id));
}
// 다른 화면에서 조직·사업 화면으로 옮겨 그 상세를 여는 길(라우터 openFrom의 open 자리)은 여기 하나다.
// 상세는 늦게 받는 파일·자료를 기다린 뒤에 뜬다. 그 사이 뒤로 가서 다른 화면·다른 칸에 있으면 띄우지 않는다
// (늦게 뜬 조직 창이 돌아온 화면을 덮고, 돌아올 때 다시 떠야 할 창을 막던 고장).
const stillAt = view => { const key = window.navigation?.currentEntry?.key; return () => window.KPTURouter?.current === view && window.navigation?.currentEntry?.key === key; };
export const orgOpener = id => async () => {
  const still = stillAt('team');
  if (!window.KPTUWorkplace?.open) await window.KPTUWorkplace?.load?.();
  if (!still()) return undefined;
  return window.KPTUWorkplace?.open?.(id, {still});
};
export const projectOpener = id => async () => window.KPTUProjects?.open?.(id, true, false, stillAt('projects'));
