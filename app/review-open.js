// 돌아보기 보고서(?view=review)로 들어가고 나오는 길 한 곳(요청 #4182). 부르는 화면은 기간만 남기고, 화면이 읽어 연다.
// 뒤로가기 한 번 = 부른 화면 그 자리(source-open.js openOnScreen). 기기 저장 없음 — 이 탭 메모리에 한 번 쓰고 지운다.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const scope = rt => { const c = rt?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
let request = null, plain = null;
export const placeOf = (kind, from) => `${kind}.${from}`;
export function reviewPlace(value) {
  const m = /^(month|week)\.(\d{4}-\d{2}-\d{2})$/.exec(String(value || ''));
  return m && Number.isFinite(Date.parse(m[2])) ? {kind:m[1], from:m[2]} : null;
}
export function requestReview(kind, from, rt = window.KPTURuntime) { request = DAY.test(from) ? {kind, from, scope:scope(rt)} : null; }
export function takeReviewRequest(rt = window.KPTURuntime) { const r = request; request = null; return r && r.scope === scope(rt) ? {kind:r.kind, from:r.from} : null; }
export async function openReview(kind, from, rt = window.KPTURuntime) {
  requestReview(kind, from, rt);
  const {openOnScreen} = await import('./source-open.js');
  return openOnScreen('review');
}
// [노트로 보기]: 달 노트를 누르면 보고서가 열리므로, 이번 한 번은 노트 그대로 열라고 남긴다(덧붙인 글을 쓰고 고치는 곳).
export async function showReviewNote(id, rt = window.KPTURuntime) {
  plain = {id, scope:scope(rt)};
  const [tasks, {openOnScreen}] = await Promise.all([import('./basket-note-tasks.js'), import('./source-open.js')]);
  tasks.requestNoteDocFrom(id, null, rt);
  return openOnScreen('basket');
}
export const keepsPlain = (id, rt = window.KPTURuntime) => !!plain && plain.id === id && plain.scope === scope(rt);
export const dropPlain = () => { plain = null; };
