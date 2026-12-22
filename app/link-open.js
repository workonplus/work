// LINK-서로연결 1단계 화면(요청 4325): 연결 줄을 누르면 그 기록을 연다. 뒤로 한 번이면 누르던 자리.
//  - 창(사업 보고·기록 창)은 누르던 화면·창 위에 겹쳐 연다(겹침·뒤로 규칙은 아래 '창 위에 창'). 다른 화면(노트·자료)으로 가면 라우터 openFrom(기록 한 칸)이고, 창에서 눌렀으면 back으로 그 창을 다시 연다.
//  - 노트 화면에서 노트 → 노트는 화면이 겹 하나를 쌓는다(basket-notes.js KPTUNoteLinks).
import {openReport} from './report-open.js';
import {openRecordSheet, closeRecordSheet} from './record-sheet.js';
import {requestNoteDocOpen, requestNoteMarkOpen} from './basket-note-tasks.js';
import {requestLibraryDocument} from './basket-library-send.js';
import {openMemoSource, requestMemoReveal} from './memo-open.js';
import {notify} from './small-notice.js';
import {formatSeoulTime} from './meeting-time.js';

const rt = () => window.KPTURuntime;
const router = () => window.KPTURouter;
const MEETING_MODAL = 'meetingRoundDetailModal';
const RECORD_SHEET = 'kptuRecordSheet';
const failed = () => notify('기록을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false});

// ── 창 위에 창 ──
// 공용 규칙: 창(.modal)은 z-index가 같고 문서에서 뒤에 있는 것이 위다(여는 쪽이 끝으로 옮긴다, 뒤로가기도 맨 뒤부터 닫는다).
// 연결 줄로 겹치는 창은 기록 창·사업 보고 창 두 개이고 요소가 하나씩이라:
//  - 열려 있지 않으면 끝으로 옮겨 연다.
//  - 아래에 같은 기록이 열려 있으면 그 위 창을 닫는다(= 뒤로).
//  - 열려 있는 창에 다른 기록을 담을 때는 라우터 겹 하나를 쌓아, 뒤로·닫기 한 번이면 누르던 기록으로 돌아온다.
const win = id => document.getElementById(id);
const popup = m => !!m && !m.classList.contains('hidden') && m.getAttribute('role') !== 'region';
const linkWindows = () => [...document.querySelectorAll(`#${RECORD_SHEET},#${MEETING_MODAL}`)].filter(popup); // 문서 차례 = 아래→위
let steps = [], stepNo = 0;
window.addEventListener('kptu:view-changed', () => { steps = []; });
const dropSteps = modalId => {
  const gone = steps.filter(s => !modalId || s.modalId === modalId);
  steps = steps.filter(s => !gone.includes(s));
  return Promise.all(gone.reverse().map(s => s.handle.close()));
};
const unsavedOk = modal => new Promise(done => {
  if (modal.id !== MEETING_MODAL || !window.KPTUMeetingRoundDetail?.guardLeave) done();
  else window.KPTUMeetingRoundDetail.guardLeave(done);
});
async function closeWindow(modal) {
  await unsavedOk(modal);
  await dropSteps(modal.id);
  await new Promise(done => {
    if (modal.id === RECORD_SHEET) { closeRecordSheet({focus: false, then: done}); return; }
    const waits = modal.dataset.kptuHistoryOpen === '1' && history.state?.kptuOverlay === modal.id;
    if (waits) window.addEventListener('popstate', () => queueMicrotask(done), {once: true});
    modal.querySelector('#mrdClose').click();
    if (!waits) done();
  });
}
const closeWindows = async windows => { for (const m of [...windows].reverse()) await closeWindow(m); };

async function openWindow(modalId, ref, load, from) {
  const modal = win(modalId);
  if (!popup(modal)) return load();
  const all = linkWindows(), above = all.slice(all.indexOf(modal) + 1);
  const shown = modalId === MEETING_MODAL ? modal.dataset.meetingId : modal.dataset.tieRef;
  const reopen = modalId === MEETING_MODAL ? () => window.KPTUMeetingRoundDetail.open(shown) : modal.kptuReopen;
  await closeWindows(above);
  if (shown === ref) return true;
  if (!above.length) await unsavedOk(modal);
  // 누른 곳이 위에 있던 창이면 뒤로: 아래 창을 되돌리고 그 창을 다시 위에 연다.
  const restore = above.length ? async () => { await reopen?.(); from.back?.(); } : (from.back || reopen);
  // 이 창의 기록 칸이 아직 없으면(PC에서 다른 길로 연 창) 먼저 쌓는다.
  modal.dataset.kptuHistoryAll = '1'; modal.setAttribute('aria-hidden', 'false');
  if (await load() === false) return false;
  const step = {modalId, handle: null};
  step.handle = router()?.layer?.open(`link-step-${++stepNo}`, {
    close: () => {
      const at = steps.indexOf(step);
      if (at < 0) return true;
      steps.splice(at, 1);
      // [×]로 닫아 온 것이면 지금 선 칸이 이 창의 칸이다: 다시 띄울 때 칸을 또 쌓지 않는다.
      if (modal.classList.contains('hidden') && history.state?.kptuOverlay === modalId) modal.dataset.kptuHistoryOpen = '1';
      void Promise.resolve(restore?.()).catch(failed);
      return true;
    },
    reopen: () => { void load(); },
  });
  if (step.handle) steps.push(step);
  return true;
}

function openMeeting(id, from = {}) {
  // 누른 창 위에 뜨도록 문서 끝으로 옮긴다. PC에서도 뒤로 한 번 = 창 닫기.
  const lift = () => { const modal = win(MEETING_MODAL); if (!modal) return; if (modal.getAttribute('role') !== 'region') { modal.dataset.kptuHistoryAll = '1'; if (modal.classList.contains('hidden') && modal !== document.body.lastElementChild) document.body.append(modal); } };
  return openWindow(MEETING_MODAL, id, async () => {
    lift();
    await window.KPTUViewLoader?.prepare?.('meetings');
    await import('./meeting-round-detail.js');
    await window.__KPTU_MEETING_ROUND_DETAIL_READY__;
    lift();
    await openReport(id);
  }, from);
}

export async function openOrgRecord(id, {trigger = null} = {}) {
  const rows = await rt().api(`/rest/v1/app_suborganization_updates?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=id,raw_text,occurred_at,organization:app_suborganizations(name)`, {singleFlight: false});
  const row = Array.isArray(rows) && rows[0]?.id === id ? rows[0] : null;
  if (!row) { notify('원래 기록이 없어요', {record: false}); return false; }
  const name = row.organization?.name || '';
  const day = Number.isFinite(Date.parse(row.occurred_at)) ? formatSeoulTime(row.occurred_at, {year: 'numeric', month: 'numeric', day: 'numeric'}) : '';
  const line = String(row.raw_text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return openRecordSheet({row: {raw_text: String(row.raw_text || ''), summary: null}, title: '기록', meta: [name, day].filter(Boolean).join(' · '), trigger, history: true,
    memo: {type: 'org_record', id: row.id, title: [name, line].filter(Boolean).join(' · ')}});
}

// from: {kind:'note'|'meeting'|'sheet', id, back(), trigger}. 돌려줌 없음(실패는 알림).
export async function openLinkTarget(row, from = {}) {
  const {type, ref, homeType, homeRef} = row;
  // 창에서 다른 화면으로 나갈 때: 겹친 창을 위부터 모두 닫고(기록 칸 정리 뒤) 옮긴다.
  const inWindow = from.kind === 'sheet' || from.kind === 'meeting';
  const leave = async next => { await closeWindows(linkWindows()); await dropSteps(); next(); };
  const toNote = id => leave(() => {
    const here = window.KPTUNoteLinks;
    if (from.kind === 'note' && here?.open(id)) return;
    if (inWindow && here?.open(id, from.back)) return; // 노트 화면 위 창: 뒤로 한 번 = 그 노트 + 그 창
    requestNoteDocOpen(id);
    void router()?.openFrom?.('basket', null, {back: from.back || null}).catch(failed);
  });
  const record = id => openWindow(RECORD_SHEET, id, () => openOrgRecord(id, {trigger: from.trigger}), from);
  try {
    if (type === 'note') return toNote(ref);
    if (type === 'meeting') return await openMeeting(ref, from);
    if (type === 'org_record') return await record(ref);
    if (type === 'document') {
      return leave(() => {
        requestLibraryDocument(ref);
        void router()?.openFrom?.('library', async () => (await import('./library-memo.js')).openDocumentMemo(ref), {back: from.back || null}).catch(failed);
      });
    }
    if (type === 'highlight' && homeType === 'note') { requestNoteMarkOpen(homeRef, ref); return toNote(homeRef); }
    if ((type === 'highlight' || type === 'memo') && homeType === 'meeting' && homeRef) {
      if (type === 'memo') requestMemoReveal(homeType, homeRef, ref);
      return await openMeeting(homeRef, from);
    }
    if ((type === 'highlight' || type === 'memo') && homeType && homeRef) {
      return leave(() => { if (!openMemoSource({target_type: homeType, target_id: homeRef, ...(type === 'memo' ? {id: ref} : {})})) notify('원래 기록이 없어요', {record: false}); });
    }
    notify('이 기록은 아직 여기서 열 수 없어요', {record: false});
  } catch { failed(); }
}
