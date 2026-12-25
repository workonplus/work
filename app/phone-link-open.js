// 요청 5180: 폰 앱이 밖에서 받은 기록 하나의 주소(텔레그램 봇 [열기] 등)를 떠 있는 화면 안에서 연다. phone-reopen.js가 누를 때만 받는다.
// 새 여는 길을 만들지 않는다: 노트·글·조직·사업 보고·업무 자료 폴더·일정 날짜 모두 전체 검색·연결 줄이 쓰는 라우터 openFrom 길이고,
// 열린 창 닫기·쓰던 글 물음([머물기]면 그대로)·뒤로가기 한 번 = 누르기 전 화면도 그 길의 것이다. 읽기는 소유자 RLS 그대로.
import {openNote, openOnScreen} from './source-open.js';
import {openPlace} from './place-open.js';
import {requestBasketNote} from './basket-note-tasks.js';
import {requestLibraryFolder} from './basket-library-send.js';
import {notify} from './small-notice.js';

export const LINK_TEXT = Object.freeze({
  missing: '글을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.',
  failed: '기록을 열지 못했어요. 다시 눌러 주세요.',
});
const SAID = Symbol('said'); // 까닭을 이미 알렸다
const say = (text, error = false) => { notify(text, {error, record: false}); return SAID; };

async function row(rt, table, id, select, extra = '') {
  const ws = rt?.context?.read?.()?.workspace?.id;
  if (!ws) throw new Error('workspace');
  const rows = await rt.api(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(ws)}${extra}&select=${select}&limit=1`, {singleFlight: false});
  if (!Array.isArray(rows)) throw new Error('rows');
  return rows.find(r => r?.id === id) || null;
}

// 떠 있는 창(조직 상세·사업 보고 등)은 옮기기 전에 뒤로가기로 닫는다 — 닫기 물음은 그 창의 것. 앞 주소로 연 창은 화면 이동과 기록 칸 하나를 같이 써서
// (라우터 adoptSourceWindow) 닫으면 앞 화면까지 돌아가고, openFrom은 그것을 '다른 곳으로 갔다'로 보고 멈춘다. 그래서 다 닫힌 자리에서 새로 시작한다.
// 돌려줌: 남은 창이 없으면 true, 창이 남기로 했으면(쓰던 글) false.
async function closeWindows(win) {
  const key = () => win.navigation?.currentEntry?.key, frame = () => new Promise(done => win.requestAnimationFrame(done));
  const top = () => {
    const id = win.history.state?.kptuOverlay, w = id && win.document.getElementById(id);
    return w && !w.classList.contains('hidden') && w.dataset.kptuHistoryOpen === '1' ? w : null;
  };
  for (let w = top(), n = 0; w; w = top(), n++) {
    const from = key();
    if (!from || n > 9) return false;
    win.history.back();
    for (let i = 0; i < 60 && key() === from; i++) await frame();
    await frame();
    if (key() === from || !w.classList.contains('hidden')) return false;
  }
  return true;
}

const OPENERS = {
  // 노트 주소는 노트와 잊지 말기 글이 함께 쓴다 — 어느 쪽인지 읽고 연다.
  async note(id, win) {
    const router = win.KPTURouter, turn = router.askGo?.();
    const found = await row(win.KPTURuntime, 'app_notes', id, 'id,kind');
    if (turn !== undefined && !router.stillLatest(turn)) return null; // 읽는 사이 다른 곳으로 갔다
    if (!found) return say(LINK_TEXT.missing);
    if (!await closeWindows(win)) return null;
    if (router.current === 'basket') {
      const noteSide = win.document.getElementById('basketView')?.dataset.kind === 'note', links = win.KPTUNoteLinks;
      // 이미 그 노트를 보고(고치고) 있으면 그대로 둔다.
      if (found.kind === 'note' && noteSide && router.place?.('basket')?.doc === id) return true;
      if (found.kind === 'note' && noteSide && links) {
        if (!await links.askLeave(null)) return null;
        const opened = links.open(id, {asked: true});
        if (opened) { await opened; return true; }
      } else if (win.KPTUReloadGuard?.clean?.() === false) {
        // 같은 화면 안에서 옮기면 라우터가 쓰던 글을 묻지 않고, 화면은 쓰던 글을 지키느라 새 글을 열지 않는다. 홈으로 한 걸음 나가며 묻는다.
        const left = await openOnScreen('home');
        if (left === null || router.current === 'basket') return null;
      }
    }
    if (found.kind === 'note') return openNote(id, {gone: () => say(LINK_TEXT.missing), rt: win.KPTURuntime});
    requestBasketNote(id, win.KPTURuntime);
    return openOnScreen('basket');
  },
  org: async (id, win) => await closeWindows(win) ? openPlace('organization', id) : null,
  async meeting(id, win) {
    const router = win.KPTURouter, turn = router.askGo?.();
    if (!await row(win.KPTURuntime, 'app_meetings', id, 'id', '&deleted_at=is.null')) return say(LINK_TEXT.missing);
    if (turn !== undefined && !router.stillLatest(turn)) return null;
    if (!await closeWindows(win)) return null;
    return openOnScreen('meetings', async () => { const {openReport} = await import('./report-open.js'); await openReport(id); });
  },
  async folder(id, win) {
    if (!await closeWindows(win)) return null;
    requestLibraryFolder(id, win.KPTURuntime);
    return openOnScreen('library');
  },
  async date(day, win) {
    if (!await closeWindows(win)) return null;
    return openOnScreen('calendar', async () => { await win.__KPTU_CALENDAR_INTERACTIONS_READY__; return win.KPTUCalendarView?.showDay?.(day); });
  },
};
OPENERS.doc = OPENERS.note;
OPENERS.report = OPENERS.meeting;

/** 돌려줌: true 열었음 · null [머물기]이거나 그 사이 다른 곳으로 감 · false 못 열었음(말로 알렸다). */
export async function openAppLink({kind, id}, win = window) {
  const run = Object.hasOwn(OPENERS, kind) ? OPENERS[kind] : null;
  if (!run) return false;
  let ok = false;
  try { ok = await run(kind === 'date' ? id : id.toLowerCase(), win); } catch (err) { console.warn('app link', err?.name || 'Error'); }
  if (ok === false) say(LINK_TEXT.failed, true);
  return ok === false || ok === SAID ? false : ok === null ? null : true;
}
