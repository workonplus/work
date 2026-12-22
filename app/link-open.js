// LINK-서로연결 1단계 화면(요청 4325): 연결 줄을 누르면 그 기록을 연다. 뒤로 한 번이면 누르던 자리.
//  - 창(사업 보고·기록 창)은 누르던 화면·창 위에 겹쳐 연다. 다른 화면(노트·자료)으로 가면 라우터 openFrom(기록 한 칸)이고, 창에서 눌렀으면 back으로 그 창을 다시 연다.
//  - 노트 화면에서 노트 → 노트는 화면이 겹 하나를 쌓는다(basket-notes.js KPTUNoteLinks).
import {openReport} from './report-open.js';
import {openRecordSheet, closeRecordSheet} from './record-sheet.js';
import {requestNoteDocOpen, requestNoteMarkOpen} from './basket-note-tasks.js';
import {requestLibraryDocument} from './basket-library-send.js';
import {openMemoSource} from './memo-open.js';
import {notify} from './small-notice.js';
import {formatSeoulTime} from './meeting-time.js';

const rt = () => window.KPTURuntime;
const router = () => window.KPTURouter;
const MEETING_MODAL = 'meetingRoundDetailModal';
const failed = () => notify('기록을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false});

async function openMeeting(id) {
  // 누른 창 위에 뜨도록 문서 끝으로 옮긴다(뒤로가기도 맨 뒤 창부터 닫는다). PC에서도 뒤로 한 번 = 창 닫기.
  const lift = () => { const modal = document.getElementById(MEETING_MODAL); if (!modal) return; if (modal.getAttribute('role') !== 'region') { modal.dataset.kptuHistoryAll = '1'; if (modal.classList.contains('hidden') && modal !== document.body.lastElementChild) document.body.append(modal); } };
  lift();
  await window.KPTUViewLoader?.prepare?.('meetings');
  await import('./meeting-round-detail.js');
  await window.__KPTU_MEETING_ROUND_DETAIL_READY__;
  lift();
  await openReport(id);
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

// 노트 밖 원문의 밑줄: 그 글을 열고 그 밑줄 자리로(각 화면의 있는 길 — 16절 J). 뒤로 한 번 = 연결을 누르던 자리.
async function openMarkSource(homeType, homeRef, ref, from) {
  const back = from.back || null;
  const gone = () => notify('원래 기록이 없어요', {record: false});
  if (homeType === 'reading') {
    if (router()?.current === 'reading' && window.KPTUReading?.open) return void window.KPTUReading.open(homeRef, {highlight: ref});
    window.KPTUReadingOpen = {id: homeRef, highlight: ref};
    return void await router()?.openFrom?.('reading', null, {back});
  }
  if (homeType === 'telegram') {
    const {openTelegramItem} = await import('./source-open.js');
    if (!(await openTelegramItem(homeRef, {highlight: ref, back}))) gone();
    return;
  }
  // 옮기기 전 글 id로 그은 밑줄은 공용 글 id로(text-highlights.js toArticleIds와 같은 지도).
  const [{articleOf}, {requestNewsOpen}] = await Promise.all([import('./feed-shared.js'), import('./news-request.mjs')]);
  const id = (await articleOf(homeType, [homeRef]).catch(() => null))?.get(homeRef) || homeRef;
  if (!requestNewsOpen({type: homeType, id, highlight: ref})) return gone();
  await router()?.openFrom?.('outside', null, {back});
}

// 일정: 일정 화면의 기존 상세(수정 창). 뒤로 한 번 = 연결을 누르던 자리.
async function openEvent(id, calendar, from) {
  const open = async () => { await window.__KPTU_CALENDAR_INTERACTIONS_READY__; window.KPTUCalendarEvents?.open(id, calendar, {history: true}); return true; };
  if (router()?.current === 'calendar') return open();
  return router()?.openFrom?.('calendar', open, {back: from.back || null});
}

// from: {kind:'note'|'meeting'|'sheet', id, back(), trigger}. 돌려줌 없음(실패는 알림).
export async function openLinkTarget(row, from = {}) {
  const {type, ref, homeType, homeRef} = row;
  // 창에서 다른 화면으로 나갈 때: 기록 창은 먼저 닫고(기록 칸 정리 뒤) 옮긴다. 사업 보고 창은 openFrom이 닫는다.
  // 일정 창에서 나갈 때도 창을 닫고 옮긴다.
  const leave = next => { if (from.kind === 'sheet') closeRecordSheet({focus: false, then: next}); else if (from.kind === 'event' && from.close) from.close(next); else next(); };
  const toNote = id => leave(() => {
    const here = window.KPTUNoteLinks;
    if (from.kind === 'note' && here?.open(id)) return;
    if (from.kind === 'sheet' && here?.open(id, from.back)) return; // 노트 화면 위 기록 창: 뒤로 한 번 = 그 노트 + 기록 창
    requestNoteDocOpen(id);
    void router()?.openFrom?.('basket', null, {back: from.back || null}).catch(failed);
  });
  try {
    if (from.blocked?.() && type !== 'org_record' && type !== 'meeting') return;
    if (type === 'note') return toNote(ref);
    if (type === 'meeting') return await openMeeting(ref);
    if (type === 'org_record') return await openOrgRecord(ref, {trigger: from.trigger});
    if (type === 'document') {
      return leave(() => {
        requestLibraryDocument(ref);
        void router()?.openFrom?.('library', async () => (await import('./library-memo.js')).openDocumentMemo(ref), {back: from.back || null}).catch(failed);
      });
    }
    if (type === 'event') return leave(() => void openEvent(ref, row.calendar, from).catch(failed));
    if (type === 'highlight' && homeType === 'note') { requestNoteMarkOpen(homeRef, ref); return toNote(homeRef); }
    if (type === 'highlight' && homeRef && ['reading', 'news', 'outside', 'telegram'].includes(homeType)) return leave(() => void openMarkSource(homeType, homeRef, ref, from).catch(failed));
    if ((type === 'highlight' || type === 'memo') && homeType && homeRef) {
      return leave(() => { if (!openMemoSource({target_type: homeType, target_id: homeRef, ...(type === 'memo' ? {id: ref} : {})})) notify('원래 기록이 없어요', {record: false}); });
    }
    notify('이 기록은 아직 여기서 열 수 없어요', {record: false});
  } catch { failed(); }
}
