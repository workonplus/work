// 요청 5180: 폰 앱이 밖에서 받은 기록 하나의 주소(텔레그램 봇 [열기] 등)를 떠 있는 화면 안에서 연다. phone-reopen.js가 누를 때만 받는다.
// 새 여는 길을 만들지 않는다: 노트·글·조직·사업 보고·업무 자료 폴더·일정 날짜 모두 전체 검색·연결 줄이 쓰는 라우터 openFrom 길이고,
// 열린 창 닫기·쓰던 글 물음([머물기]면 그대로)·뒤로가기 한 번 = 누르기 전 화면도 그 길의 것이다. 읽기는 소유자 RLS 그대로.
import {openNote, openOnScreen} from './source-open.js';
import {openPlace} from './place-open.js';
import {requestBasketNote, requestLifeOpen, requestTaskOpen} from './basket-note-tasks.js';
import {requestLibraryFolder} from './basket-library-send.js';
import {notify} from './small-notice.js';

export const LINK_TEXT = Object.freeze({
  missing: '글을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.',
  failed: '기록을 열지 못했어요. 다시 눌러 주세요.',
});
const SAID = Symbol('said'); // 까닭을 이미 알렸다
const say = (text, error = false) => { notify(text, {error, record: false}); return SAID; };

const ALIVE = '&deleted_at=is.null';
// scoped: false = 작업공간 칸이 없는 표(조직 기록) — 조직을 거친 RLS가 내 것만 준다.
async function row(rt, table, id, select, extra = '', {scoped = true} = {}) {
  const ws = rt?.context?.read?.()?.workspace?.id;
  if (!ws) throw new Error('workspace');
  const rows = await rt.api(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}${scoped ? `&workspace_id=eq.${encodeURIComponent(ws)}` : ''}${extra}&select=${select}&limit=1`, {singleFlight: false});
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

// 화면마다 '기록 하나'(rec): 먼저 그 줄을 읽어 있는지 보고, 그 화면의 있는 여는 길로 연다. found = 읽은 줄.
const RECORDS = {
  team: {
    read: (rt, id) => row(rt, 'app_suborganization_updates', id, 'id,organization_id', ALIVE, {scoped: false}),
    open: (id, win, found) => win.KPTURouter.openFrom('team', async () => {
      if (!win.KPTUWorkplace?.openRecord) await win.KPTUWorkplace?.load?.();
      return win.KPTUWorkplace?.openRecord?.(found.organization_id, {id});
    }),
  },
  // 사업 기록은 상세 창이 따로 없다: 사업 보고 화면의 줄 ⋯ [기록 열기]와 같은 기록 창으로 연다.
  reports: {
    read: (rt, id) => row(rt, 'app_business_records', id, 'id,day,end_day,body,space:app_spaces(name)', ALIVE),
    open: (id, win, found) => openOnScreen('meetings', async () => {
      const [{openRecordSheet}, {dayText}] = await Promise.all([import('./record-sheet.js'), import('./biz-detail-model.mjs')]);
      // history: PC에서도 뒤로 한 번 = 창 닫기(홈 위에 남지 않게).
      openRecordSheet({row: {raw_text: found.body, summary: null}, title: '원문', meta: [found.space?.name, dayText(found.day, found.end_day)].filter(Boolean).join(' · '), history: true});
    }),
  },
  reading: {
    read: (rt, id) => row(rt, 'app_reading_items', id, 'id', ALIVE),
    open: async (id, win) => {
      await win.KPTUViewLoader?.load?.('reading');
      if (win.KPTURouter.current === 'reading') { win.KPTUReading.open(id); return true; }
      win.KPTUReadingOpen = {id};
      return openOnScreen('reading');
    },
  },
  plants: {
    read: (rt, id) => row(rt, 'app_notes', id, 'id', ALIVE + '&kind=eq.note'),
    // 이미 식물 화면이면(이 주소로 새로 연 때 포함) 화면 이동이 없어 부탁을 꺼내 가지 않는다 — 그 화면의 들어오기를 직접 부른다.
    open: async (id, win) => {
      requestLifeOpen(id, win.KPTURuntime);
      if (win.KPTURouter.current !== 'plants') return openOnScreen('plants');
      (await import('./life-plants.js')).enterPlants(); return true;
    },
  },
  library: {
    read: (rt, id) => row(rt, 'app_documents', id, 'id', ALIVE),
    open: id => openOnScreen('library', async () => (await import('./library-memo.js')).openDocumentMemo(id, {history: true})),
  },
};
RECORDS.meetings = RECORDS.reports;

const OPENERS = {
  async rec(id, win, {view}) {
    const router = win.KPTURouter, turn = router.askGo?.(), kind = RECORDS[view];
    const found = await kind.read(win.KPTURuntime, id);
    if (turn !== undefined && !router.stillLatest(turn)) return null;
    if (!found) return say(LINK_TEXT.missing);
    return await closeWindows(win) ? kind.open(id, win, found) : null;
  },
  async task(id, win) {
    if (!await closeWindows(win)) return null;
    requestTaskOpen(id, win.KPTURuntime);
    if (win.KPTURouter.current !== 'tasks') return openOnScreen('tasks');
    await win.KPTUGoogleTasks?.connect?.(); return true; // 이미 할 일 화면이면 화면 이동이 없다 — 목록을 다시 읽고 부탁한 할 일을 연다
  },
  async day(day, win) {
    if (!await closeWindows(win)) return null;
    return openOnScreen('home', async () => { await win.KPTUViewLoader?.load?.('home'); return win.KPTUJournal?.show?.(day); });
  },
  // 일정 하나: 그날로 옮긴 뒤 그 일정 창. 어느 달력인지는 주소에 싣지 않으므로 화면이 읽은 일정에서 번호로 찾는다(못 찾으면 그날까지만).
  async event(id, win, {day}) {
    if (day && !await OPENERS.date(day, win)) return null;
    if (!day && (!await closeWindows(win) || !await openOnScreen('calendar'))) return null;
    const still = () => win.KPTURouter.current === 'calendar';
    for (let i = 0; i < 100 && still(); i++) {
      const hit = (win.__KPTU_GOOGLE_EVENTS__ || []).find(e => e?.id === id);
      if (hit) { await win.__KPTU_CALENDAR_INTERACTIONS_READY__; if (still()) win.KPTUCalendarEvents?.open?.(id, hit.calendarId, {history: true}); return true; }
      await new Promise(done => setTimeout(done, 100));
    }
    return true;
  },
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
export async function openAppLink({kind, id, ...at}, win = window) {
  const run = Object.hasOwn(OPENERS, kind) ? OPENERS[kind] : null;
  if (!run) return false;
  let ok = false;
  try { ok = await run(['date', 'day', 'task', 'event'].includes(kind) ? id : id.toLowerCase(), win, at); } catch (err) { console.warn('app link', err?.name || 'Error'); }
  if (ok === false) say(LINK_TEXT.failed, true);
  return ok === false || ok === SAID ? false : ok === null ? null : true;
}
