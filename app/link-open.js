// LINK-서로연결 1단계 화면(요청 4325): 연결 줄을 누르면 그 기록을 연다. 뒤로 한 번이면 누르던 자리.
//  - 창(사업 보고·기록 창)은 누르던 화면·창 위에 겹쳐 연다. 다른 화면(노트·자료)으로 가면 라우터 openFrom(기록 한 칸)이고, 창에서 눌렀으면 back으로 그 창을 다시 연다.
//  - 노트 화면에서 노트 → 노트는 화면이 겹 하나를 쌓는다(basket-notes.js KPTUNoteLinks).
import {openReport} from './report-open.js';
import {openRecordSheet} from './record-sheet.js';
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

// ── 창 위에 창 ── 새 규칙을 두지 않는다: 뒤에 연 .modal이 위(문서 차례), 뒤로 한 번 = 맨 위 하나(mobile-modal-history.js·라우터 겹).
// 다만 기록 창·사업 보고 창은 요소가 하나씩이라, 이미 떠 있는 창에 다른 기록을 담을 때만 라우터 겹 하나를 쌓는다:
// 그 창을 맨 위로 올려 담고, 그 겹이 닫히면(뒤로·×·Esc·바깥) 담겨 있던 기록과 창 차례를 되돌린다.
const WINDOWS = `#${RECORD_SHEET},#${MEETING_MODAL}`;
const popup = m => !!m && !m.classList.contains('hidden') && m.getAttribute('role') !== 'region';
const openWindows = () => [...document.querySelectorAll(WINDOWS)].filter(popup); // 문서 차례 = 아래→위
const report = () => window.KPTUMeetingRoundDetail;
const CLOSE = '#mrdClose,[data-record-sheet-close]';
let steps = [], stepNo = 0, rest = [], base = null, ground = null, opening = null, opened = false;
const here = () => window.navigation?.currentEntry?.key;
// 지금 이 자리(기록 칸·화면)를 떠나지 않았나 — 늦게 받은 창을 띄우기 전에 묻는다.
const stillHere = (stay = () => true) => { const at = here(), view = router()?.current; return () => here() === at && router()?.current === view && stay(); };

// 창에 지금 담긴 기록을 누르던 자리까지 다시 여는 함수.
function shown(modal) {
  const reopen = modal.kptuReopen, y = scroller(modal).scrollTop;
  return async (still = () => popup(modal)) => { await reopen?.({still}); if (popup(modal)) scrollBack(modal, y); };
}
const scroller = modal => modal.querySelector('[data-record-sheet-body]') || modal.querySelector('.modal-card');
// 아래 칸(연결·메모)이 차면서 길어지는 동안만 다시 맞추고, 닿거나 사람이 만지면 그만둔다.
function scrollBack(modal, y) {
  const box = scroller(modal), grow = new ResizeObserver(() => { if (popup(modal)) put(); else stop(); }), touch = ['pointerdown', 'wheel', 'keydown'];
  const stop = () => { grow.disconnect(); touch.forEach(t => window.removeEventListener(t, stop, true)); };
  const put = () => { box.scrollTop = y; if (box.scrollTop >= y - 1) stop(); };
  touch.forEach(t => window.addEventListener(t, stop, true));
  for (const el of box.querySelectorAll(':scope > *, .link-box, .memo-th')) grow.observe(el);
  put();
}
// 다른 노트·화면에 갔다 뒤로 오면 떠날 때 맨 위였던 창만 열고, 그 아래 있던 것(rest)은 뒤로 갈 때마다 하나씩 연다.
// stay() = 창이 설 노트·화면이 아직 그대로인가. 여는 사이 떠났으면 창을 띄우지 않고 남은 것도 버린다.
function showTrail(trail, stay = () => true) {
  base = here(); rest = trail.slice(0, -1); ground = stay;
  const still = stillHere(stay);
  opened = true;
  const mine = opening = trail.at(-1)(still).catch(failed).then(() => { if (!still() && opening === mine && !openWindows().length) rest = []; }).finally(() => { if (opening === mine) opening = null; });
}
window.addEventListener('popstate', () => requestAnimationFrame(() => { // 다른 popstate 일이 모두 끝난 뒤
  const top = openWindows().at(-1);
  const at = document.activeElement, lost = !at || at === document.body || !at.getClientRects().length; // 막 닫힌 창 안의 초점은 다음 그림 뒤에야 풀린다. 닫힌 창에 있던 초점은 아래 창으로, 창이 없으면 읽던 노트로(Esc가 계속 먹게)
  if (top) { opened = true; if (lost) top.querySelector(CLOSE).focus({preventScroll: true}); }
  else if (rest.length && !opening && here() === base) showTrail(rest, ground);
  else if (opened && !opening) { opened = false; if (lost) window.KPTUNoteLinks?.focus?.(); }
}));
function setSteps(next) {
  steps = next;
  document.querySelectorAll(WINDOWS).forEach(m => { m.kptuStep = steps.some(s => s.modal === m) ? () => history.back() : null; }); // 그 창의 닫기 = 뒤로 한 번
}
['kptu:view-changed', 'kptu:session-changed'].forEach(type => window.addEventListener(type, () => { rest = []; setSteps([]); }));
// 겹과 창을 모두 닫고 기록 칸이 정리된 뒤에 끝난다(다른 화면·노트로 나갈 때). 돌려줌: 지나온 기록들(먼저 간 것부터, showTrail에 넘김).
async function closeWindows() {
  const gone = steps.slice().reverse(), at = m => Number(m.dataset.kptuHistoryIndex ?? -1);
  const stops = openWindows().flatMap(m => {
    const own = steps.filter(s => s.modal === m), was = [...own.map(s => s.restore), shown(m)]; // 처음 담긴 것, 그다음 담은 것들
    return was.map((open, i) => ({open, at: i ? own[i - 1].at : at(m)}));
  });
  const trail = [...rest, ...stops.sort((a, b) => a.at - b.at).map(x => x.open)];
  rest = [];
  setSteps([]);
  await Promise.all(gone.map(s => s.handle?.close()));
  for (const m of openWindows().sort((a, b) => at(b) - at(a))) await new Promise(done => window.KPTUMobileModalHistory.closeThen(m, done));
  return trail;
}
// load() → 담았으면 true.
async function openWindow(id, load, trigger) {
  const modal = document.getElementById(id);
  opened = true;
  if (!popup(modal)) return load();
  const restore = shown(modal), name = `link-step-${++stepNo}`;
  const open = openWindows(), under = open.slice(open.indexOf(modal) + 1).at(-1); // 지금 맨 위 창(이 창이 맨 위면 없음)
  if (!await load()) return false;
  const step = {modal, restore};
  const raise = () => { if (openWindows().at(-1) !== modal) document.body.append(modal); modal.querySelector(CLOSE).focus({preventScroll: true}); };
  const stand = () => {
    step.handle = router().layer.open(name, {
      close: () => {
        let asked = false; // 고치던 보고면 그 자리에서 묻고, 고른 뒤에 같은 뒤로가기를 다시 한다
        if (id === MEETING_MODAL && !report().guardLeave(() => { if (asked) history.back(); })) { asked = true; return false; }
        setSteps(steps.filter(s => s !== step));
        void restore().catch(failed);
        if (popup(under)) { under.before(modal); if (trigger?.isConnected) trigger.focus({preventScroll: true}); }
        return true;
      },
      reopen: () => { if (popup(modal)) { stand(); void load().then(ok => { if (ok) raise(); }); } }, // 앞으로
    });
    step.at = window.navigation?.currentEntry?.index ?? stepNo;
    setSteps([...steps, step]);
  };
  stand(); raise();
  return true;
}

function openMeeting(id, trigger) {
  return openWindow(MEETING_MODAL, async () => {
    let still = stillHere();
    await window.KPTUViewLoader?.prepare?.('meetings');
    await import('./meeting-round-detail.js');
    await window.__KPTU_MEETING_ROUND_DETAIL_READY__;
    const modal = document.getElementById(MEETING_MODAL);
    // PC 사업 보고 화면은 창이 아니라 옆 칸에서 고른다 — 위에 뜬 기록 창이 가리지 않게 먼저 닫는다.
    if (modal?.getAttribute('role') === 'region') { await closeWindows(); still = null; }
    if (modal) modal.dataset.kptuHistoryAll = '1'; // PC에서도 뒤로 한 번 = 창 닫기
    if (still && !still()) return false;
    await openReport(id, {still});
    return document.getElementById(MEETING_MODAL)?.dataset.meetingId === id;
  }, trigger);
}

export async function openOrgRecord(id, {trigger = null} = {}) {
  const still = stillHere();
  const rows = await rt().api(`/rest/v1/app_suborganization_updates?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=id,raw_text,occurred_at,organization:app_suborganizations(name)`, {singleFlight: false});
  if (!still()) return false;
  const row = Array.isArray(rows) && rows[0]?.id === id ? rows[0] : null;
  if (!row) { notify('원래 기록이 없어요', {record: false}); return false; }
  const name = row.organization?.name || '';
  const day = Number.isFinite(Date.parse(row.occurred_at)) ? formatSeoulTime(row.occurred_at, {year: 'numeric', month: 'numeric', day: 'numeric'}) : '';
  const line = String(row.raw_text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return openRecordSheet({row: {raw_text: String(row.raw_text || ''), summary: null}, title: '기록', meta: [name, day].filter(Boolean).join(' · '), trigger, history: true,
    memo: {type: 'org_record', id: row.id, title: [name, line].filter(Boolean).join(' · ')}});
}

// from: {kind:'note'|'meeting'|'sheet', back(), trigger}. 돌려줌 없음(실패는 알림).
export async function openLinkTarget(row, from = {}) {
  const {type, ref, homeType, homeRef} = row, trigger = from.trigger;
  const inWindow = from.kind === 'sheet' || from.kind === 'meeting';
  let back = null; // 뒤로 오면 누르던 창부터
  const leave = async () => { if (!inWindow) return; const trail = await closeWindows(); back = trail.length ? stay => showTrail(trail, stay) : from.back ? () => from.back() : null; };
  const go = async (view, open) => { if (await router().openFrom(view, open, {back}) === null) back?.(); }; // null = 쓰던 글 확인에서 [머물기]
  const toNote = async id => {
    await leave();
    if (window.KPTUNoteLinks?.open(id, back)) return; // 노트 화면: 뒤로 한 번 = 누르던 노트(+ 그 창)
    requestNoteDocOpen(id);
    await go('basket', null);
  };
  try {
    if (from.kind === 'meeting') await report().leaveEdit(); // 고치던 보고면 먼저 묻는다
    // PC에서 다른 길로 연 창은 기록 칸이 없다: 그 위에 쌓기 전에 붙인다(mobile-modal-history.js가 이 표시를 본다).
    for (const m of openWindows()) { m.dataset.kptuHistoryAll = '1'; m.setAttribute('aria-hidden', 'false'); }
    await null;
    if (type === 'highlight' && homeType === 'note') requestNoteMarkOpen(homeRef, ref);
    if (type === 'note' || type === 'highlight' && homeType === 'note') return await toNote(type === 'note' ? ref : homeRef);
    if (type === 'org_record') return void await openWindow(RECORD_SHEET, () => openOrgRecord(ref, {trigger}), trigger);
    if (type === 'meeting') return void await openMeeting(ref, trigger);
    if (type === 'document') {
      await leave();
      requestLibraryDocument(ref);
      return await go('library', async () => (await import('./library-memo.js')).openDocumentMemo(ref));
    }
    if ((type === 'highlight' || type === 'memo') && homeRef) {
      if (homeType === 'meeting') {
        if (type === 'memo') requestMemoReveal(homeType, homeRef, ref);
        return void await openMeeting(homeRef, trigger);
      }
      await leave();
      if (!openMemoSource({target_type: homeType, target_id: homeRef, ...(type === 'memo' ? {id: ref} : {})})) notify('원래 기록이 없어요', {record: false});
      return;
    }
    notify('이 기록은 아직 여기서 열 수 없어요', {record: false});
  } catch { failed(); }
}
