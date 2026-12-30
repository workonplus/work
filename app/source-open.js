// FORGET-원문열기·뒤로가기(S56-10): 다른 화면의 원문(통화 한 건·텔레그램 방의 그날)을 여는 한 곳.
// - 화면 이동은 라우터 openFrom(화면을 다 불러온 뒤 기록 1칸, 그 화면 상세가 같은 칸을 씀) → 뒤로가기 한 번이면 누른 화면 그 자리.
// - 연 통화·글은 잠깐 밝힌다(record-flash.js). 읽기·쓰기는 각 화면의 기존 여는 함수(KPTUCallFeed.show·KPTUTelegramFeed.show) 그대로.
import {flashRecord} from './record-flash.js';

const router = () => window.KPTURouter;
// S71-76 NAV-뒤로가기직전화면: 다른 화면의 항목(노트·저장한 글·읽을 거리 글·브리핑 자료)을 여는 줄의 한 길.
// 부르는 쪽이 그 화면에 "이 항목을 열어 줘"(request…)를 남긴 뒤 부른다. 라우터 openFrom이 화면 이동 기록 한 칸을 만들고,
// 그 화면이 처음 여는 상세(폰 겹·창)가 같은 칸을 쓴다 → 뒤로가기 한 번 = 누른 화면 그 자리(스크롤 포함).
// router.go로 옮기면 화면 칸 + 상세 칸 두 칸이 생겨 뒤로가기 한 번이 도착 화면 목록에 멈췄다(노트 › 저장한 글 → 읽을 거리 목록).
// sub: 도착 화면의 쪽(잊지 말기·노트처럼 한 화면을 나눠 쓰는 곳). 같은 화면의 다른 쪽에서 눌러도 새 기록 칸이 생기게 한다.
export function openOnScreen(view, open = null, {back = null, sub = null} = {}) {
  const r = router();
  if (r?.openFrom) return Promise.resolve(r.openFrom(view, open, {back, sub})).catch(() => false);
  return Promise.resolve(!!r?.go?.(view, {source: 'delegated', sub}));
}
// 노트 하나를 여는 한 곳. 생활이 관리하는 노트(옷·식물)는 노트 화면을 거치지 않고 처음부터 그 화면의 그 상세를 연다 —
// 노트 화면에 먼저 가면 이동 기록이 한 칸 더 남아 뒤로가기가 노트 폴더 목록에 멈춘다. 어느 쪽인지는 누를 때 읽는다(못 읽으면 노트 화면).
// mark: 그 노트의 밑줄 자리로. gone: 지워진 노트면 옮기지 않고 이것을 부른다(없으면 노트 화면으로).
async function noteHome(id, rt) {
  const ws = rt?.context?.read?.()?.workspace?.id; if (!ws) return {};
  const [{readNoteFolders}, {splitLife, lifeViewOf}] = await Promise.all([import('./note-folders-data.js'), import('./life-folders.mjs')]);
  const [rows, got] = await Promise.all([
    rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(ws)}&select=id,kind,metadata&limit=1`, {singleFlight: false}),
    readNoteFolders(rt).catch(() => null), // 폴더를 못 읽어도 습관의 그날 내용은 노트 표시만으로 가린다
  ]);
  if (!Array.isArray(rows)) return {};
  const note = rows.find(n => n.id === id);
  if (!note) return {gone: true};
  return {kind: note.kind, view: lifeViewOf(splitLife([note], got?.ready ? got.folders : []).life[0]?.kind)};
}
// back: 창 안의 줄에서 열 때 뒤로가기 한 번으로 그 창을 다시 여는 함수(openFrom의 back). 노트가 아닌 글(업데이트)이면 정리함의 그 글을 연다.
/** 생활이 관리하는 노트면 그 화면 이름, 아니면 null(못 읽어도 null). 자기 창을 닫는 순서가 따로 있어 openNote를 못 쓰는 곳이 쓴다. */
export const lifeViewOfNote = (id, rt = window.KPTURuntime) => noteHome(id, rt).then(h => h.view || null, () => null);
export async function openNote(id, {mark = '', gone = null, back = null, rt = window.KPTURuntime} = {}) {
  const r = router(), token = r?.askGo?.();
  const [tasks, home] = await Promise.all([import('./basket-note-tasks.js'), noteHome(id, rt).catch(() => ({}))]);
  if (token !== undefined && !r.stillLatest(token)) return false; // 읽는 사이 다른 곳으로 갔다
  if (home.gone && gone) return gone();
  if (home.view) { tasks.requestLifeOpen(id, rt); return openOnScreen(home.view, null, {back}); }
  if (home.kind === 'basket') { tasks.requestBasketNote(id, rt); return openOnScreen('basket', null, {back}); }
  if (mark) tasks.requestNoteMarkOpen(id, mark, rt); else tasks.requestNoteDocOpen(id, rt);
  // 쪽을 적지 않으면 잊지 말기에서 처음 누를 때 주소가 같아 칸이 늘지 않고, 누른 자리의 칸이 노트로 바뀌어 뒤로가기가 노트 목록에 멈춘다.
  return openOnScreen('basket', null, {sub: 'note', back});
}
// 할 일 하나·업무 자료 하나·일기의 그날: 그 화면에 부탁을 남기고 한 칸으로 옮긴다(NAV-정확히열고한번에뒤로, 2026-12-27).
export async function openTask(id, {rt = window.KPTURuntime} = {}) { (await import('./basket-note-tasks.js')).requestTaskOpen(id, rt); return openOnScreen('tasks'); }
export async function openLibraryDocument(id, {rt = window.KPTURuntime} = {}) { (await import('./basket-library-send.js')).requestLibraryDocument(id, rt); return openOnScreen('library'); }
export async function openHabitDay(id, day) { const [{requestHabitDay}, {ownerScope}] = await Promise.all([import('./habit-day-request.mjs'), import('./diary-data.js')]); requestHabitDay(id, day, ownerScope()); return openOnScreen('habits'); }
export async function openDiaryDay(day) { (await import('./diary-data.js')).requestDiaryDay(day); return openOnScreen('diary'); }
// back: 창(조직 상세 같은 .modal) 안의 줄에서 열 때, 뒤로가기 한 번으로 그 창을 그 자리로 다시 여는 함수(라우터 openFrom의 back, S61-53).
// 통화 한 건(업무·개인 통화함 어느 쪽이든). workOnly: 업무 통화만 여는 기존 길(KPTUCallFeed.open — 원장 근거·전체 검색). 열었으면 true.
export async function openCallSource(id, {workOnly = false, back = null} = {}) {
  if (!id || !router()?.openFrom) return false;
  return router().openFrom('calls', async () => {
    const feed = window.KPTUCallFeed;
    if (workOnly) await feed?.open?.(id);
    else if ((await feed?.show?.(id)) === false) return false;
    void flashRecord(`#cfDetail [data-cf-detail="${CSS.escape(id)}"]`);
    return true;
  }, {back});
}
// 텔레그램 방의 그날(item이 있으면 그 소식 원문을 펼치고 밝힘). highlight: 그 원문의 밑줄 id — 줄 대신 그 밑줄 자리로 옮기고 잠깐 밝힌다
// (S61-51a, 텔레그램 화면이 원문을 다 그린 뒤 text-highlights.js revealMark — 뉴스·사회운동 원문과 같은 부품). back은 위와 같다. 열었으면 true.
// message: 그날 원문의 메시지 번호 — 그 메시지가 바로 보이게 연다(없으면 그날 처음).
export async function openTelegramSource(room, day, item = '', {highlight = '', message = '', back = null} = {}) {
  if (!room || !day || !router()?.openFrom) return false;
  return router().openFrom('telegram', async () => {
    if ((await window.KPTUTelegramFeed?.show?.(room, day, item, {highlight, message})) === false) return false;
    if (item && !highlight) void flashRecord(`#tgDetail [data-tg-di="${CSS.escape(item)}"]`);
    return true;
  }, {back});
}
// 텔레그램 소식 하나(id만 아는 곳: 잊지 말기 소식 줄·News [밑줄] 탭). 방·날은 눌렀을 때 읽는다(내 작업공간 것만, 소유자 RLS 그대로). 없으면 false.
export async function openTelegramItem(id, {highlight = '', back = null, rt = window.KPTURuntime} = {}) {
  const ws = rt?.context?.read?.()?.workspace?.id;
  if (!id || !ws) return false;
  const found = await rt.api(`/rest/v1/app_feed_items?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(ws)}&source=eq.telegram&select=id,room_key,day&limit=1`);
  const item = Array.isArray(found) ? found[0] : null;
  if (item?.id !== id || !item.room_key || !item.day) return false;
  // 쓰던 글 확인에서 [머물기](null)는 '못 찾음'이 아니다 — 부르는 곳의 실패 안내를 띄우지 않는다.
  return (await openTelegramSource(item.room_key, item.day, id, {highlight, back})) !== false;
}
