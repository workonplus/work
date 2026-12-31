// LINK-서로연결 1단계 화면(요청 4325): 연결 줄을 누르면 그 기록을 연다. 뒤로 한 번이면 누르던 자리.
//  - 창(사업 보고·기록 창·일정 창)은 누르던 화면·창 위에 겹쳐 연다. 다른 화면(노트·자료)으로 가면 라우터 openFrom(기록 한 칸)이고, 창에서 눌렀으면 back으로 그 창을 다시 연다.
//  - 노트 화면에서 노트 → 노트는 화면이 겹 하나를 쌓는다(basket-notes.js KPTUNoteLinks).
import {openReport} from './report-open.js';
import {openRecordSheet} from './record-sheet.js';
import {requestLifeOpen, requestNoteDocOpen, requestNoteMarkOpen, takeNoteDocRequest} from './basket-note-tasks.js';
import {lifeViewOfNote} from './source-open.js';
import {requestLibraryDocument} from './basket-library-send.js';
import {openMemoSource, requestMemoReveal} from './memo-open.js';
import {existingTargets} from './memo-data.js';
import {articleIdOf} from './feed-shared.js';
import {notify} from './small-notice.js';
import {orgOpener, projectOpener} from './place-open.js';
import {formatSeoulTime} from './meeting-time.js';

const rt = () => window.KPTURuntime;
const router = () => window.KPTURouter;
const MEETING_MODAL = 'meetingRoundDetailModal';
const RECORD_SHEET = 'kptuRecordSheet';
const EVENT_MODAL = 'ciGoogleModal';
const ELSEWHERE = ['reading', 'news', 'outside', 'telegram']; // 원문 있음을 먼저 확인하는 종류
const failed = () => notify('기록을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false});

// ── 창 위에 창 ── 새 규칙을 두지 않는다: 뒤에 연 .modal이 위(문서 차례), 뒤로 한 번 = 맨 위 하나(mobile-modal-history.js·라우터 겹).
// 다만 기록 창·사업 보고 창·일정 창은 요소가 하나씩이라, 이미 떠 있는 창에 다른 기록을 담을 때만 라우터 겹 하나를 쌓는다:
// 그 창을 맨 위로 올려 담고, 그 겹이 닫히면(뒤로·×·Esc·바깥) 담겨 있던 기록과 창 차례를 되돌린다.
const WINDOWS = `#${RECORD_SHEET},#${MEETING_MODAL},#${EVENT_MODAL}`;
const popup = m => !!m && !m.classList.contains('hidden') && m.getAttribute('role') !== 'region';
const openWindows = () => [...document.querySelectorAll(WINDOWS)].filter(popup); // 문서 차례 = 아래→위
// 그 아래 깔린 상세 창(조직 상세·사업영역 창…): 지금 모습으로 다시 여는 길(kptuHold)을 가진 창이면 무엇이든. 새 상세 창은 kptuHold 한 줄만 달면 된다.
const groundWindows = () => [...document.querySelectorAll('.modal')].filter(m => popup(m) && !m.matches(WINDOWS) && typeof m.kptuHold === 'function');
const report = () => window.KPTUMeetingRoundDetail;
const CLOSE = '#mrdClose,[data-record-sheet-close],#ciGoogleClose';
// PC에서도 뒤로 한 번 = 닫기 표시(mobile-modal-history.js)는 연결로 여는 동안만 빌려 준다. 창이 닫히면 거둬, 다음에 다른 길로 연 창이 뒤로가기 칸을 쌓지 않는다.
const lent = new WeakSet();
function lend(modal) {
  modal.dataset.kptuHistoryAll = '1';
  if (lent.has(modal)) return;
  lent.add(modal);
  const watch = new MutationObserver(() => { if (popup(modal) || modal.dataset.kptuHistoryOpen === '1') return; watch.disconnect(); lent.delete(modal); delete modal.dataset.kptuHistoryAll; });
  watch.observe(modal, {attributes: true, attributeFilter: ['class', 'aria-hidden']});
}
let steps = [], stepNo = 0, rest = [], base = null, keep = () => true, opening = null, opened = false;
const here = () => window.navigation?.currentEntry?.key;
// 지금 이 자리(기록 칸·화면)를 떠나지 않았나 — 늦게 받은 창을 띄우기 전에 묻는다.
const stillHere = (stay = () => true) => { const at = here(), view = router()?.current; return () => here() === at && router()?.current === view && stay(); };

// 창에 지금 담긴 기록을 누르던 자리까지 다시 여는 함수.
function shown(modal) {
  const reopen = modal.kptuHold ? modal.kptuHold() : modal.kptuReopen, y = scroller(modal).scrollTop;
  return async (still = () => popup(modal)) => { if (modal.matches(WINDOWS)) lend(modal); await reopen?.({still}); if (popup(modal)) scrollBack(modal, y); };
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
// 다른 노트·화면에 갔다 뒤로 오면 떠날 때의 겹으로: 깔려 있던 상세 창(ground)을 아래부터 다시 깔고 그 위에 맨 위였던 창을 연다.
// 기록 창·보고 창끼리 겹쳐 있던 것(stops의 나머지 = rest)은 뒤로 갈 때마다 하나씩 연다.
// stay() = 창이 설 노트·화면이 아직 그대로인가. 여는 사이 떠났으면 창을 띄우지 않고 남은 것도 버린다.
function showTrail({ground = [], stops}, stay = () => true) {
  opened = true; rest = []; keep = stay;
  const mine = opening = (async () => {
    for (const g of ground) {
      const at = here(), view = router()?.current;
      await g.open(() => router()?.current === view && stay());
      if (!popup(g.modal) || router()?.current !== view || !stay()) return;
      if (here() === at) await null; // 창의 기록 칸은 바로 뒤(mobile-modal-history.js 감시)에 붙는다
    }
    base = here(); rest = stops.slice(0, -1);
    const still = stillHere(stay);
    await stops.at(-1)(still);
    if (!still() && opening === mine && !openWindows().length) rest = [];
  })().catch(failed).finally(() => { if (opening === mine) opening = null; });
}
// 막 닫힌 창 안의 초점은 다음 그림 뒤에야 풀린다. 그때까지 초점은 아무 데도 없는 것과 같다(그 사이 누른 키는 아무도 받지 않는다).
const stray = () => { const at = document.activeElement; return !at || at === document.body || !at.getClientRects().length; };
// 길 잃은 초점은 맨 위 창으로, 창이 없으면 읽던 노트로(Esc가 계속 먹게).
function settle() {
  const top = openWindows().at(-1), lost = stray();
  if (top) { opened = true; if (lost) top.querySelector(CLOSE).focus({preventScroll: true}); }
  else if (opened && !opening) { opened = false; if (lost) window.KPTUNoteLinks?.focus?.(); }
}
window.addEventListener('popstate', () => requestAnimationFrame(() => { // 다른 popstate 일이 모두 끝난 뒤
  if (!openWindows().length && rest.length && !opening && here() === base) showTrail({stops: rest}, keep);
  else settle();
}));
// 기계가 바쁘면 위의 다음 그림이 늦는다. 그 사이에 누른 Esc도 버리지 않는다: 초점을 먼저 제자리로 옮기고 거기서 같은 Esc를 다시 낸다(한 번에 한 겹).
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229 || !opened || opening || rest.length && !openWindows().length || !stray()) return;
  if ([...document.querySelectorAll('.modal')].filter(popup).at(-1) !== openWindows().at(-1)) return; // 맨 위가 다른 창이면 그 창 주인이 받는다
  settle();
  if (stray()) return;
  e.preventDefault(); e.stopImmediatePropagation();
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', code: 'Escape', bubbles: true, cancelable: true}));
}, true);
function setSteps(next) {
  steps = next;
  document.querySelectorAll(WINDOWS).forEach(m => { m.kptuStep = steps.some(s => s.modal === m) ? () => history.back() : null; }); // 그 창의 닫기 = 뒤로 한 번
}
['kptu:view-changed', 'kptu:session-changed'].forEach(type => window.addEventListener(type, () => { rest = []; setSteps([]); }));
const placeOf = m => Number(m.dataset.kptuHistoryIndex ?? -1);
const close = m => new Promise(done => window.KPTUMobileModalHistory.closeThen(m, done));
// 상세 창은 제 주인이 닫게 뒤로 한 칸 간다(쓰던 글 물음·정리도 그 주인 것). 그대로 두기로 했으면 false.
async function stepOut(m) {
  if (m.dataset.kptuHistoryOpen !== '1') { await close(m); return true; }
  await new Promise(done => { window.addEventListener('popstate', () => requestAnimationFrame(done), {once: true, capture: true}); history.back(); });
  return !popup(m);
}
// 겹과 창을 모두 닫고 기록 칸이 정리된 뒤에 끝난다(다른 화면·노트로 나갈 때). 돌려줌: 떠날 때의 겹 {ground, stops}(showTrail에 넘김), 상세 창을 그대로 두기로 했으면 null.
async function closeWindows() {
  const gone = steps.slice().reverse();
  const stops = openWindows().flatMap(m => {
    const own = steps.filter(s => s.modal === m), was = [...own.map(s => s.restore), shown(m)]; // 처음 담긴 것, 그다음 담은 것들
    return was.map((open, i) => ({open, at: i ? own[i - 1].at : placeOf(m)}));
  });
  const grounds = groundWindows().sort((a, b) => placeOf(a) - placeOf(b));
  const trail = {ground: grounds.map(modal => ({modal, open: shown(modal)})), stops: [...rest, ...stops.sort((a, b) => a.at - b.at).map(x => x.open)]};
  rest = [];
  setSteps([]);
  await Promise.all(gone.map(s => s.handle?.close()));
  for (const m of openWindows().sort((a, b) => placeOf(b) - placeOf(a))) await close(m);
  for (const m of grounds) if (m.dataset.areaDirect) m.dataset.areaDirect = ''; // 사업영역 창이 상세를 따라 스스로 한 칸 더 닫지 않게(여기서 차례로 닫는다)
  for (const m of grounds.reverse()) if (popup(m) && !await stepOut(m)) { if (trail.stops.length) showTrail({stops: trail.stops}); return null; }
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
    if (modal?.getAttribute('role') === 'region') { for (const m of openWindows()) await close(m); setSteps([]); rest = []; still = null; }
    if (modal) lend(modal); // PC에서도 뒤로 한 번 = 창 닫기
    if (still && !still()) return false;
    await openReport(id, {still});
    return document.getElementById(MEETING_MODAL)?.dataset.meetingId === id;
  }, trigger);
}

export async function openOrgRecord(id, {trigger = null} = {}) {
  const still = stillHere();
  const rows = await rt().api(`/rest/v1/app_suborganization_updates?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=id,raw_text,doc,occurred_at,organization:app_suborganizations(name)`, {singleFlight: false});
  if (!still()) return false;
  const row = Array.isArray(rows) && rows[0]?.id === id ? rows[0] : null;
  if (!row) { notify('원래 기록이 없어요', {record: false}); return false; }
  const name = row.organization?.name || '';
  const day = Number.isFinite(Date.parse(row.occurred_at)) ? formatSeoulTime(row.occurred_at, {year: 'numeric', month: 'numeric', day: 'numeric'}) : '';
  const line = String(row.raw_text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return openRecordSheet({row: {raw_text: String(row.raw_text || ''), summary: null}, title: '기록', meta: [name, day].filter(Boolean).join(' · '), trigger, history: true, source: {doc: row.doc},
    memo: {type: 'org_record', id: row.id, title: [name, line].filter(Boolean).join(' · ')}});
}

// 일정: 앱의 기존 일정 상세(수정 창). 일정 화면이거나 이미 일정 창이 떠 있으면 그 자리에, 아니면 일정 화면으로 옮겨 연다(openLinkTarget).
async function openEvent(id, calendar) {
  await window.KPTUViewLoader?.load?.('calendar');
  await window.__KPTU_CALENDAR_INTERACTIONS_READY__;
  if (!window.KPTUCalendarEvents) return false;
  await window.KPTUCalendarEvents.open(id, calendar, {history: true});
  return popup(document.getElementById(EVENT_MODAL));
}
// 저장하지 않은 수정이 있는 창(kptuUnsaved를 가진 창 — 일정 창)이 떠 있으면 그 창을 닫거나 다른 기록으로 바꾸지 않는다.
function unsaved(only = null) {
  const open = openWindows(), m = open.find(x => (!only || x.id === only) && x.kptuUnsaved?.());
  if (m && m !== open.at(-1)) notify('일정에서 수정한 내용을 먼저 저장해 주세요.', {error: true, record: false}); // 가려진 창이면 위에서 알린다(맨 위면 그 창 안에 적는다)
  return !!m;
}

// from: {kind:'note'|'meeting'|'sheet'|'event', back(), trigger}. 돌려줌 없음(실패는 알림).
// 길마다 따로 하지 않고 여기서 차례대로: ① 쓰던 것 묻기 ② 창이면 그 위에 겹쳐 열기 ③ 다른 노트·화면이면 떠날 때의 겹을 기억하고 옮기기.
// 밑줄·메모 메뉴: act 'link' = 고르기 창, 'ties' = 그 글과 '연결' 줄만 있는 기록 창.
async function openTies({act, me, title, name, text, place, newNote = null}, trigger) {
  if (act === 'link') return void await (await import('./link-line.js')).openLinkPickerFor(trigger, {me, title, newNote});
  // 연결 모아 보기(설계 5-1): 같은 기록 창에 종류별 묶음. 이미 기록 창이 떠 있으면 그 위에 한 겹(뒤로 한 번 = 그 기록).
  // 연결 지도(17절)도 같은 창·같은 겹(view만 다르다).
  if (act === 'gather' || act === 'map') return void await openWindow(RECORD_SHEET, async () => openRecordSheet({row: {raw_text: '', summary: null}, title: act === 'map' ? '연결 지도' : '연결 모아 보기', meta: String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80), trigger, history: true, gather: {...me, title, view: act}}), trigger);
  openRecordSheet({row: {raw_text: String(text || ''), summary: null}, title: name, meta: place || '', trigger, history: true, tie: {...me, title}});
}
export async function openLinkTarget(row, from = {}) {
  if (row.type === 'ties') return openTies(row, from.trigger || null);
  const {type, ref} = row, trigger = from.trigger, inWindow = from.kind === 'sheet' || from.kind === 'meeting' || from.kind === 'event';
  // 밑줄·메모는 원문(home)을 열고 그 자리로. 나머지는 그 기록.
  const part = type === 'highlight' || type === 'memo', home = part ? row.homeType : type;
  let id = part ? row.homeRef : ref;
  const mark = type === 'highlight' ? ref : null, memo = type === 'memo' ? ref : null;
  let back = null; // 뒤로 오면 떠날 때의 겹
  const leave = async () => {
    if (inWindow && unsaved()) return false;
    if (router()?.current === 'basket' && await window.KPTUNoteLinks?.askLeave?.(trigger) === false) return false;
    if (!inWindow) return true;
    const trail = await closeWindows();
    if (!trail) return false;
    back = trail.stops.length ? stay => showTrail(trail, stay) : from.back ? () => from.back() : null;
    return true;
  };
  // 못 열었으면(null = 쓰던 글 확인에서 [머물기], false = 실패) 닫아 둔 창을 그 자리에 다시 연다. 판단은 여는 길의 답으로만 한다:
  // 화면 이름이 그대로인 것은 '못 갔음'이 아니다(같은 화면 안에서 연 것도 성공 — 뒤로 오면 그 창).
  const go = async (view, open) => {
    const at = router().current, cancel = at === view && back ? router().keepBack(back) : null;
    const ok = await router().openFrom(view, open, {back});
    if (ok === false) failed();
    if (ok !== false && ok !== null) return true;
    cancel?.();
    if (router().current === at) back?.();
    return false;
  };
  try {
    if (from.kind === 'meeting') await report().leaveEdit(); // 고치던 보고면 먼저 묻는다
    // PC에서 다른 길로 연 창은 기록 칸이 없다: 그 위에 쌓기 전에 붙인다(mobile-modal-history.js가 이 표시를 본다).
    for (const m of openWindows()) { lend(m); m.setAttribute('aria-hidden', 'false'); }
    await null;
    if (part && !id) { notify('이 기록은 아직 여기서 열 수 없어요', {record: false}); return; }
    // 저장한 글·News·텔레그램: 원문이 없으면 화면을 옮기기 전에 말한다(옮긴 뒤엔 목록만 보인다). 옛 글 id로 그은 밑줄은 공용 글 id로.
    if ((part || type === 'reading') && ELSEWHERE.includes(home)) {
      if (home !== 'reading' && home !== 'telegram') id = await articleIdOf(home, id).catch(() => id) || id;
      const there = await existingTargets(home, [id]);
      if (there && !there.has(id)) { notify('원래 기록이 없어요', {record: false}); return; }
    }
    if (memo) requestMemoReveal(home, id, memo); // 그 원문의 메모 칸이 붙을 때 그 줄로
    if (home === 'org_record') return void await openWindow(RECORD_SHEET, () => openOrgRecord(id, {trigger}), trigger);
    if (home === 'meeting') return void await openMeeting(id, trigger);
    if (home === 'event') {
      const shown = popup(document.getElementById(EVENT_MODAL));
      if (shown && unsaved(EVENT_MODAL)) return;
      if (shown || router()?.current === 'calendar') return void await openWindow(EVENT_MODAL, () => openEvent(id, row.calendar), trigger);
      if (!await leave()) return;
      return void await go('calendar', () => openEvent(id, row.calendar));
    }
    if (home === 'note') {
      if (!await leave()) return;
      const opened = window.KPTUNoteLinks?.open(id, {after: back, mark, asked: true});
      if (opened) return void await opened; // 노트 화면: 뒤로 한 번 = 누르던 노트(+ 떠날 때의 겹)
      const life = await lifeViewOfNote(id); // 옷·식물·운동 노트는 처음부터 그 화면으로(노트 화면을 거치면 뒤로가기가 한 칸 는다)
      if (life) { requestLifeOpen(id); return void await go(life, null); }
      if (mark) requestNoteMarkOpen(id, mark); else requestNoteDocOpen(id);
      if (!await go('basket', null)) takeNoteDocRequest(); // 못 갔으면 열기 부탁을 남기지 않는다(나중에 저절로 열리지 않게)
      return;
    }
    if (home === 'document') {
      if (router()?.current === 'library') { // 자료실 안에서는 다른 기록 창과 같이 그 위에 겹친다
        const open = async () => (await import('./library-memo.js')).openDocumentMemo(id, {trigger, history: true});
        if (!await openWindow(RECORD_SHEET, open, trigger)) notify('원래 기록이 없어요', {record: false});
        return;
      }
      if (!await leave()) return;
      requestLibraryDocument(id);
      return void await go('library', async () => (await import('./library-memo.js')).openDocumentMemo(id));
    }
    // 연결 지도의 조직·사업 상자(17절): 그 화면, 뒤로 한 번 = 지도.
    if (type === 'organization' || type === 'project') {
      if (!await leave()) return;
      if (type === 'project') return void await go('projects', projectOpener(id));
      return void await go('team', orgOpener(id)); // 늦게 뜨는 상세는 그 화면에 그대로 있을 때만(place-open.js)
    }
    // 저장한 글·연결 기록(요청 4977): 메모 원문 여는 길(memo-open.js) 그대로 — 저장한 글 화면의 그 글, 그 기록이 놓인 조직·사업의 기록 창.
    if (part || home === 'reading' || home === 'record_link') {
      if (!await leave()) return;
      if (openMemoSource({target_type: home, target_id: id, ...(memo ? {id: memo} : {})}, {back, mark})) return;
      notify('원래 기록이 없어요', {record: false}); back?.();
      return;
    }
    notify('이 기록은 아직 여기서 열 수 없어요', {record: false});
  } catch { failed(); }
}
