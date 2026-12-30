// RTB2(2026-12-10 사용자 결정, 요청 이슈 3992) → MENU125b(2026-12-17 03:27 사용자 결정, 안 A): [노트] 칸 안 6칸 [노트 · 보드 · 달력 · 밑줄·메모 · 읽을 거리 · 저장한 글]의
// 아래 떠 있는 막대와 머리 제목 고르기 창 [전체 · 추천 · 아스날 · 돌아보기]의 유일한 그리는 주인. 막대는 노트 화면(basket, 노트 쪽)과 읽기 화면(읽을 거리·추천·아스날·돌아보기·저장한 글) 모두에 선다.
// - 뜻(칸 목록·눌린 칸·갈 곳·기능 키로 빼기)은 read-bar-model.mjs 한 곳. 제목 단추는 topbar-actions.js가 read-title.js 마디로 그린다(누르면 여기서 창을 연다).
// - 막대는 공용 ⑤ 보기 바꾸기(.ds-seg)이고, 자리는 공용 전환 줄 규칙(ui-standard.css — 폰·펼친 폴드 하단바 바로 위 가운데).
//   막대 요소 하나를 지금 보이는 화면 칸 안으로 옮겨 둔다(칸이 숨으면 같이 숨는다 — 따로 보이기 판정 없음).
// - RBP1(2026-12-10 사용자 "pc에서 하단 탭을 보여주면 어떡해"): 막대는 폰 틀(760px 이하 — 하단바가 있는 폭, 펼친 폴드 포함)에만 둔다.
//   PC 틀(761px~)은 왼쪽 메뉴 [노트] 아래 줄 여섯이 같은 일을 하므로 막대를 화면에 넣지 않는다(숨김이 아니라 문서에서 뺀다 — menu-sub-tabs.js와 같은 기준·같은 방식).
// - 누르기: 노트 화면 칸(노트·보드·달력·밑줄·메모)은 노트 화면의 보기를 바꾸고(노트 화면이 아니면 한 걸음 가서 그 보기로 연다 — 뒤로가기 = 앞 화면),
//   [읽을 거리]는 추천(READ-추천기본, 2026-12-26 사용자 결정 — 이미 읽을 거리 안이면 보던 칸 그대로), [저장한 글]은 저장한 글 화면. 좌우 밀기로 옮기지 않는다(RSW1).
// - 옛 주소(?view=recs·arsenal, ?view=reading&tab=marks·memos)는 새 자리(그 칸이 눌린 막대·그 이름 제목)로 열린다(라우터가 옛 reading&tab을 노트 화면 보기 주소로 바꾼다).
// 서버 기능 목록은 loader-v2.js가 첫 그리기 전에 받아 둔 답을 쓴다(menu-sub-tabs.js와 같은 규칙, 없으면 null = 빼지 않음). 기기 저장 없음.
import {barItems, barOf, targetOf, feedPicks, isBarView, isFeedView, keepNoteView, NOTE_PLAIN, MARK_KINDS} from './read-bar-model.mjs';
import {createAnchoredMenu} from './anchored-menu.js';
import {showPicked} from './menu-sub-tabs.js';

const boot = globalThis.__KPTU_CUSTOM_WORDS__;
const got = boot && typeof boot.then === 'function' ? await boot.catch(() => null) : null;
const features = Array.isArray(got?.features) ? got.features : null;

// 폰 틀 판정: 앱 틀(하단바 ↔ 왼쪽 메뉴)의 경계 — menu-sub-tabs.js·org-overview.js와 같은 값.
const PHONE = window.matchMedia('(max-width:760px)');
const PANEL = Object.freeze({basket: 'basketView', outside: 'outsideView', recs: 'recsView', reading: 'readingView', arsenal: 'arsenalView', review: 'reviewView'});
// 막대를 둘 칸: 화면 칸 안. 읽을 거리는 글 칸 상태(data-detail)를 가진 #outsideRoot 안 — 좁은 폰에서 글을 열면 CSS가 같은 칸 상태로 막대를 둔다/뺀다(now.css).
const hostOf = (view, panel) => (view === 'outside' ? panel.querySelector('#outsideRoot') || panel : panel);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let lastNote = '', lastMark = ''; // 마지막으로 본 노트 보기·밑줄·메모 보기(화면 메모리만)
/** 노트 화면의 지금 보기(basket-notes.js가 목록 칸에 적는다). 노트 쪽이 아니면 null — 막대를 두지 않는다. */
const noteViewNow = () => {
  const panel = document.getElementById('basketView');
  if (!panel || panel.dataset.kind !== 'note') return null;
  return keepNoteView(panel.querySelector('[data-note-list]')?.dataset.notesView || '') || 'folder';
};

const bar = document.createElement('nav');
bar.className = 'rd-bar ds-seg';
bar.dataset.readBar = '';
bar.setAttribute('aria-label', '읽기');

/** 막대 안쪽(시험이 같은 글자를 본다). */
export const barHtml = (current, feats = features) => barItems(feats).map(item =>
  `<button type="button" class="ds-seg-btn" data-read-bar-item="${esc(item.id)}" aria-pressed="${item.id === current}">${esc(item.label)}</button>`).join('');

// show = 화면을 열거나 폭이 바뀐 때: 줄이 폭보다 길면 고른 칸을 가운데로(사람이 밀어 둔 자리는 다른 때 바꾸지 않는다).
function place(view = window.KPTURouter?.current, show = false) {
  // PC 틀이면 막대를 두지 않는다(왼쪽 메뉴 하위 줄이 맡는다). 폰 틀에서 넣어 둔 막대가 있으면 뺀다.
  // 마지막으로 본 노트 보기는 폭과 관계없이 기억한다(왼쪽 메뉴 줄도 같은 길 go()로 그 보기를 연다).
  const noteView = view === 'basket' ? noteViewNow() : '';
  if (NOTE_PLAIN.includes(noteView)) lastNote = noteView;
  if (MARK_KINDS.includes(noteView)) lastMark = noteView;
  if (!PHONE.matches) { bar.remove(); return; }
  if (!isBarView(view) || noteView === null) { if (view === 'basket') bar.remove(); return; }
  const panel = document.getElementById(PANEL[view]);
  if (!panel) return;
  const host = hostOf(view, panel);
  const html = barHtml(barOf(view, noteView));
  if (bar.innerHTML !== html) {
    show = true;
    const had = bar.contains(document.activeElement) ? document.activeElement.dataset.readBarItem : '';
    bar.innerHTML = html;
    if (had) bar.querySelector(`[data-read-bar-item="${CSS.escape(had)}"]`)?.focus({preventScroll: true});
  }
  if (bar.parentElement !== host) { host.append(bar); show = true; }
  if (show) showPicked(bar);
}

function go(id) {
  const router = window.KPTURouter, cur = router?.current, to = targetOf(id, {lastNote, lastMark, features});
  if (!router || !to || (id === 'feed' && isFeedView(cur))) return; // 이미 읽을 거리 안이면 보던 칸 그대로
  if (to.view === 'basket') {
    // 노트 화면의 보기: 이미 노트 쪽이면 그 화면이 바꾼다(노트 화면 칸 안 한 곳 — basket-notes.js), 아니면 한 걸음 가서 그 보기로 연다.
    if (cur === 'basket' && noteViewNow() !== null) { window.dispatchEvent(new CustomEvent('kptu:note-view', {detail: {view: to.noteView}})); return; }
    window.KPTUNoteViewAsk = to.noteView || 'folder';
    router.go('basket', {source: 'delegated', sub: 'note'});
    return;
  }
  if (to.view !== cur) router.go(to.view, {source: 'delegated'});
  else if (to.view === 'reading') window.dispatchEvent(new CustomEvent('kptu:reading-all')); // 저장한 글에서 다시 누르면 [전체](메뉴로 들어온 것과 같은 보기)
}
// 누르기는 아래 막대와 PC 왼쪽 메뉴 [노트] 하위 줄(topbar-actions.js가 같은 줄 목록으로 그리는 링크)이 같은 길 하나.
// 링크는 새 탭·가운데 누르기면 브라우저에 맡기고(라우터 같은 규칙), 아니면 주소 이동 없이 이 길로.
document.addEventListener('click', event => {
  const b = event.target.closest?.('[data-read-bar-item]');
  if (!b || (b.matches('a[href]') && window.KPTURouter?.leaveToBrowser?.(event, b))) return;
  if (b.matches('a[href]')) event.preventDefault();
  go(b.dataset.readBarItem);
});

// 머리 제목 '읽을 거리 ▾' → 바로 [전체 · 추천 · 아스날 · 돌아보기] 고르기 창(누른 단추 아래 — 공용 작은 메뉴 부품, 바깥 누름·Esc·뒤로가기로 닫힘).
const menu = createAnchoredMenu({id: 'readPickMenu', className: 'topline-add-menu read-pick-menu', label: '읽을 거리 선택', historyKey: 'kptuReadPick', key: () => 'pick', boxWidth: 160,
  render: () => {
    const cur = window.KPTURouter?.current;
    return feedPicks(features).map(p => `<button type="button" class="row-act" data-read-pick-view="${esc(p.view)}" aria-pressed="${p.view === cur}">${esc(p.label)}</button>`).join('');
  },
  onAction: button => {
    const view = button.dataset.readPickView;
    // 돌아보기는 보던 중에 또 골라도 이번 주로 연다(메뉴로 열면 늘 이번 주 — 전 메뉴 줄과 같은 규칙).
    if (view && (view !== window.KPTURouter?.current || view === 'review')) window.KPTURouter?.go(view, {source: 'delegated'});
  }});
document.addEventListener('click', event => {
  const b = event.target.closest?.('[data-read-pick]');
  if (!b) return;
  event.preventDefault();
  menu.open(b);
});

window.addEventListener('kptu:view-changed', event => place(event.detail?.view, true));
window.addEventListener('kptu:read-place', () => place());
window.addEventListener('kptu:note-view-changed', () => place());
window.addEventListener('kptu:basket-kind', () => place()); // [정리함] ↔ [노트] 쪽이 바뀌면(노트 쪽일 때만 막대가 선다)
PHONE.addEventListener?.('change', () => place());
window.addEventListener('resize', () => { if (PHONE.matches) place(undefined, true); });
place();
