// UI-상세칸고정(2026-11-03 사용자 요청, S49-8): PC(761px~) '목록 | 상세' 화면에서 왼쪽 목록을 아래로 내려도 오른쪽 상세 칸은 제자리에 있다.
// 이 부품이 붙인 칸(.kptu-follow-pane)은 화면 위쪽(기본 12px)에 붙고(sticky), 내용이 화면보다 길면 그 칸만 따로 스크롤한다
// (최대 높이 = 화면 높이 - 위 자리 - 12px). 왼쪽 목록·그 밖의 칸은 화면 스크롤 하나 그대로다(UI-칸안스크롤하나로, 2026-10-30).
// 앞 규칙(긴 칸이 칸 끝까지 같이 내려가는 따라오기)은 이 요청으로 바뀌었다. 두 규칙은 docs/design-decisions.md 'UI-상세칸고정'에 한 줄씩.
// 모양(position:sticky·top·max-height·overflow)은 desktop-ui.css의 .kptu-follow-pane 한 곳이 정하고, 이 모듈은 칸에 이름을 붙이고
// 칸마다 --follow-top(위 자리)과 --follow-max(칸 최대 높이 = 화면 높이 - 칸이 지금 있는 자리 - 12px) 두 값만 정한다.
// 칸이 아직 제자리 위(자연 위치)로 오르기 전에는 칸 아래쪽 줄([저장] 등)이 화면 밖으로 나가지 않게 최대 높이를 그 자리에 맞춘다.
// 새 항목을 그려 다시 부르면(reset) 칸 안 스크롤을 맨 위로 되돌린다. 서버·기기 저장 없음.
// BIZ-결과칸작음(11/10 사용자 요청): 칸 자리는 화면 스크롤·창 크기 말고도 바뀐다(위쪽 '이번 주 주간보고'를 접고 펴기, 목록을 새로 그림, 글 길이 바뀜).
// 그래서 칸이 든 화면 묶음(.view-panel, 없으면 칸 바로 위 틀) 하나의 크기 변화를 ResizeObserver 한 곳에서 본다(S56-17 고침).
// 크기 변화로 깨어나면 '화면에 그려져 있고 위쪽 위치가 지난번과 달라진 칸'만 최대 높이를 다시 쓴다(같은 값이면 안 씀, 한 프레임에 한 번,
// 스크롤·초점은 건드리지 않음). 칸이 화면에서 빠지면 그 칸 몫의 보기를 멈춘다. body 전체는 보지 않는다(앞 판은 body를 봐서
// 앱 어디서든 크기가 바뀔 때마다 모든 칸을 다시 재며 숨은 화면 칸까지 건드렸다).
import {safeBottom} from './anchored-popup.js';
const GAP = 12;
// S51-13 TODO-폴드목록상세: 폴드 펼침(600~760px, 폰 틀)에서도 붙일 칸은 narrow로 부른다. 그 폭은 아래에 입력칸·전환 줄·하단바가
// 떠 있으므로 그 높이(bottom, px를 돌려주는 함수)만큼 칸 최대 높이를 줄인다. 모양은 desktop-ui.css .kptu-follow-narrow 한 곳.
// FOLD-넓은화면 2차(S59-19): bottom을 주지 않으면 아래에 떠 있는 줄(하단바·전환 줄·빠른 입력칸)의 높이 합(dockBottom)을 쓴다.
/** 폰 틀에서 화면 아래에 떠 있는 줄(하단바 + 전환 줄 + 빠른 입력칸)의 높이 합(px). 공용 CSS 변수를 읽는다.
 *  빠른 입력칸 높이(--kptu-quick-dock)는 입력칸이 지금 화면에 그려져 있을 때만 더한다(변수는 다른 화면으로 가도 남아 있다). */
export function dockBottom() {
  const cs = getComputedStyle(document.documentElement), v = n => parseFloat(cs.getPropertyValue(n)) || 0;
  const quick = [...document.querySelectorAll('#appView .home-quick[data-home-quick]')].some(el => el.getClientRects().length > 0);
  return v('--kptu-mobile-tab-height') + v('--kptu-switch-dock') + (quick ? v('--kptu-quick-dock') : 0);
}
// 폴드펼침 칸스크롤(2026-12-31 사용자 요청, 이슈 5553번): 지금 앱 틀이 폰 틀(~760px)인지는 이 부품이 스스로 안다. 원인(사실): 부르는 화면이 narrow를
// 주지 않으면(노트·사진 폴더 나무) 펼친 폴드(673~707px)에서는 desktop-ui.css의 어느 규칙도 맞지 않아 칸이 붙지도 따로 스크롤하지도 않았다.
const phoneFrame = () => window.innerWidth <= 760;
const panes = new Map(); // el -> {top(부른 쪽이 준 위 자리), bottom, node(보는 틀), lastTop(지난번 잰 위쪽 위치)}
// UI-PC스크롤묶음 ①(2026-11-10): PC 맨 위 줄(.app-topline)은 화면 맨 위에 붙어 있다. 부른 쪽이 주는 top은 '그 줄 아래에서' 몇 px인지이고,
// 칸이 실제로 붙는 자리는 그 줄이 차지하는 높이(맨 위 띠 + 줄 + 아래 간격)를 더한 값이다. 폰·폴드 접힘(~760px)은 줄이 없어 0.
/** 맨 위에 붙은 줄이 화면 위에서 차지하는 높이(px). 줄이 없거나 붙어 있지 않으면 0. */
export function stickTop() {
  const line = document.querySelector('#appView>.app-topline');
  if (!line) return 0;
  const s = getComputedStyle(line);
  if (s.display === 'none' || s.position !== 'sticky') return 0;
  return (parseFloat(s.top) || 0) + line.offsetHeight + (parseFloat(s.marginBottom) || 0);
}

/** 순수 계산(tests/follow-pane-math.test.mjs): 칸이 화면 위에서 rectTop에 있을 때 화면 안에 다 들어오는 최대 높이. 칸이 붙으면(rectTop<=top) top 기준. */
export function followMax({ view, top = GAP, rectTop }) {
  return Math.max(160, Math.floor(view - Math.max(top, rectTop) - GAP));
}
// UI-두칸높이(2026-11-26 사용자 결정, S71-60): PC 칸 높이는 고정 숫자로 묶지 않고 창 남은 높이를 다 쓴다 — 최대 높이(--follow-max)를
// 최소 높이로도 써서(desktop-ui.css) 칸 아래 끝이 늘 창 아래 끝(틈 12px)에 온다. 내용이 짧아도 칸 아래 빈 화면이 남지 않고, 길면 그 칸 안에서만 스크롤.
// 칸 아래를 가리는 높이: 떠 있는 줄 + 그 줄이 비켜 선 폰 손짓 줄(안전 영역).
const covered = at => typeof at?.bottom === 'function' ? Math.max(0, Number(at.bottom()) || 0) + safeBottom() : 0;
function paint(el, at) {
  const below = covered(at);
  const top = Math.round(at.top + stickTop());
  const t = `${top}px`;
  if (el.style.getPropertyValue('--follow-top') !== t) el.style.setProperty('--follow-top', t);
  // 윗선 맞춤(under): 칸 위끝을 왼쪽 칸 머리 줄 아래(그 줄의 아래 끝)에 둔다. 두 요소가 같은 틀 안에서 함께 내려가므로 틀 위끝과의 차이만 잰다(붙은 상태와 상관없음).
  // 띄움(margin)이 칸 위치를 옮기므로 칸 높이보다 먼저 정한다(FOLLOW-높이재는때 S71-79: 뒤에 정하면 칸을 띄움만큼 짧게 재고 다음 틀에 다시 쟀다 — 통화·텔레그램 32px).
  if (at.under) {
    const u = at.under(), box = el.parentElement;
    let off = 0;
    if (u && box && u.getClientRects().length) {
      const b = box.getBoundingClientRect(), cs = getComputedStyle(box);
      off = underOffset({ underBottom: u.getBoundingClientRect().bottom, boxTop: b.top + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0) });
    }
    const o = `${off}px`;
    if (el.style.getPropertyValue('--follow-offset') !== o) el.style.setProperty('--follow-offset', o);
  }
  const rectTop = el.getBoundingClientRect().top;
  at.lastTop = rectTop;
  const v = `${followMax({ view: window.innerHeight - below, top, rectTop })}px`;
  if (el.style.getPropertyValue('--follow-max') !== v) el.style.setProperty('--follow-max', v);
  // SPL1: 칸 아래 여유(--follow-room = 칸이 붙는 자리까지 남은 거리). 두 칸이 모두 붙은 칸이면 문서 길이를 늘려 주던 긴 목록이 없어,
  // 두 칸 위 내용이 길 때 문서가 칸을 붙는 자리까지 올릴 만큼 내려가지 못했다. 최소 높이가 없는 칸(폴드)은 내용 높이(own)까지만.
  const own = at.bottom ? el.scrollHeight + el.offsetHeight - el.clientHeight : Infinity;
  const view = window.innerHeight - below;
  // 요청 5553번 A-9: 폰 틀에서는 칸이 처음 자리에서 이미 충분히 높으면(roomy) 이 여유를 두지 않는다 — 두면 화면이 머리 줄 높이만큼 두 칸째 더 굴러갔다.
  const r = `${at.bottom && roomy({ view, top, rectTop: rectTop + window.scrollY }) ? 0 : roomBelow({ view, top, rectTop, own })}px`;
  if (el.style.getPropertyValue('--follow-room') !== r) el.style.setProperty('--follow-room', r);
  return top;
}
/** 순수 계산(tests/follow-pane-math.test.mjs): 칸이 붙는 자리(top)보다 아래(rectTop)에 있을 때 칸 아래에 둘 여유(px). 칸 높이 + 여유는 늘 같다
 *  (최소 높이 160에 걸려도). own = 늘 꽉 차지는 않는 칸의 내용 높이 — 그보다 여유를 더 주면 내릴수록 문서가 짧아져 화면이 끝없이 떨린다. */
export function roomBelow({ view, top, rectTop, own = Infinity }) {
  return Math.max(0, Math.min(own, followMax({ view, top, rectTop: top })) - Math.min(own, followMax({ view, top, rectTop })));
}
/** 순수 계산(tests/follow-pane-math.test.mjs): 화면을 굴리지 않은 처음 자리(rectTop)에서도 칸이 넉넉히 높은가 — 붙었을 때 높이의 60% 이상. */
export function roomy({ view, top, rectTop }) {
  return followMax({ view, top, rectTop }) >= followMax({ view, top, rectTop: top }) * .6;
}
// 두 칸이 모두 붙은 화면의 끝 여백 맞춤(follow-tail.js). 폰 틀에서 칸을 처음 붙일 때만 받는다(첫 화면에는 쓰지 않음).
let tails = null, tailsAsked = false;
function fitTails() {
  if (tails) { tails.fitTails(panes, covered, cells, besideRect); return; }
  if (tailsAsked || !phoneFrame()) return;
  tailsAsked = true;
  import('./follow-tail.js').then(m => { tails = m; fitTails(); }, () => { tailsAsked = false; }); // 못 받으면 앞의 여백 그대로, 다음에 다시
}
/** 순수 계산(tests/follow-pane-math.test.mjs): 윗선 맞춤 — 칸을 틀 위끝(boxTop)에서 왼쪽 머리 줄 아래 끝(underBottom)까지 내릴 거리(px, 0 이상). */
export function underOffset({ underBottom, boxTop }) {
  return Math.max(0, Math.round(underBottom - boxTop));
}
/** 순수 계산(tests/follow-pane-math.test.mjs): 크기 변화로 깨어났을 때 이 칸을 다시 잴지. 그려져 있고 위쪽 위치가 1px 넘게 바뀐 때만. */
export function moved({ shown, lastTop, rectTop }) {
  if (!shown) return false;
  return typeof lastTop !== 'number' || Math.abs(rectTop - lastTop) > 0.5;
}
let queued = false, all = false;
function refresh() {
  queued = false;
  const every = all; all = false;
  for (const [el, at] of panes) {
    if (!el.isConnected) { forget(el); continue; }
    if (at.owner && mateGone(el, at)) { release(el); continue; }
    // 옆 칸이 늦게 그려지거나 두 칸 ↔ 한 칸이 바뀐 때: 붙인 칸이 보이면 옆 칸을 다시 찾는다(같으면 그대로).
    if (!at.owner && el.classList.contains('kptu-follow-pane') && el.getClientRects().length) pairUp(el, at);
    if (at.auto && !!at.bottom !== phoneFrame()) { frame(el, at); pairUp(el, at); } // 접었다 펴기·돌리기로 앱 틀이 바뀐 때
    if (every) { paint(el, at); continue; }
    // 크기 변화만으로 깨어난 때: 숨은 화면의 칸·자리가 그대로인 칸은 건드리지 않는다.
    const shown = el.getClientRects().length > 0;
    if (shown && moved({ shown, lastTop: at.lastTop, rectTop: el.getBoundingClientRect().top })) paint(el, at);
  }
  fitTails();
}
function queue() { all = true; schedule(); }
function schedule() { if (!queued) { queued = true; requestAnimationFrame(refresh); } }
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue, { passive: true });
}
// 칸 위치를 옮길 수 있는 틀(칸이 든 화면 묶음)의 크기 변화를 본다. 같은 틀은 한 번만 보고, 그 틀을 쓰는 칸이 모두 빠지면 보기를 멈춘다.
let sizes = null;
const watched = new Map(); // 틀 -> 그 틀로 보는 칸 Set
/** 순수 계산(tests/follow-pane-math.test.mjs): 칸 el의 크기 변화를 볼 틀 — 화면 묶음(.view-panel), 없으면 칸 바로 위 틀. */
export function watchTarget(el) {
  return el?.closest?.('.view-panel') || el?.parentElement || null;
}
function watch(el, at) {
  if (typeof ResizeObserver !== 'function') return;
  const node = watchTarget(el);
  if (at.node === node) return;
  unwatch(el, at);
  if (!node) return;
  sizes ||= new ResizeObserver(schedule);
  let users = watched.get(node);
  if (!users) { users = new Set(); watched.set(node, users); sizes.observe(node); }
  users.add(el); at.node = node;
}
function unwatch(el, at) {
  const node = at?.node; if (!node) return;
  at.node = null;
  const users = watched.get(node); users?.delete(el);
  if (!users?.size) { watched.delete(node); sizes?.unobserve(node); }
}
function forget(el) { unwatch(el, panes.get(el)); panes.delete(el); }

// NSP1 두칸스크롤따로(2026-12-11 사용자 요청 4117번 "왼쪽에서 스크롤 해도 우측에서 스크롤이 먹힘"): 붙은 칸 위에서 미는 손가락·굴린 휠은 그 칸만 움직인다.
// 칸 끝에 닿은 뒤 넘어가는 것은 CSS(desktop-ui.css overscroll-behavior:contain)가 막는다. 그러나 칸에 굴릴 것이 없을 때(짧은 칸)는
// 크롬 판에 따라 칸이 스크롤 사슬에 끼지 않아 contain이 듣지 않고 화면(문서)이 움직였다(사실: CI 크롬에서 짧은 나무를 밀면 문서 470px 내려감,
// 새 크롬에서는 막힘). 그래서 이 칸(과 그 안 요소)이 그 방향으로 더 굴러갈 수 없는 세로 손짓·휠만 기본 동작을 막는다 — 칸이 굴러갈 수 있으면
// 그대로 두고(칸 끝은 CSS가 막음), 옆으로 미는 손짓(탭 넘기기·줄 밀기)·Ctrl+휠(확대)은 건드리지 않는다. 화면 메모리만 쓴다(기기 저장 없음).
/** 순수 계산(tests/follow-pane-math.test.mjs): 스크롤 틀 하나가 dy 방향(양수 = 아래 내용)으로 더 굴러갈 수 있는가. */
export function canRoll({ scrollTop, scrollHeight, clientHeight, dy }) {
  if (!dy) return false;
  return dy > 0 ? scrollTop + clientHeight < scrollHeight - 1 : scrollTop > 0;
}
function rollable(el, dy) {
  const s = getComputedStyle(el);
  return /(auto|scroll|overlay)/.test(s.overflowY) && canRoll({ scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, dy });
}
// 손짓이 시작된 요소부터 칸까지 위로 올라가며, 그 방향으로 굴러갈 틀이 하나라도 있으면 막지 않는다.
function stuck(pane, target, dy) {
  for (let el = target instanceof Element ? target : pane; el; el = el.parentElement) {
    if (rollable(el, dy)) return false;
    if (el === pane) break;
  }
  return true;
}
const guarded = new WeakSet();
function guard(el) {
  if (guarded.has(el)) return;
  guarded.add(el);
  const live = () => el.classList.contains('kptu-follow-pane') && getComputedStyle(el).position === 'sticky';
  el.addEventListener('wheel', e => {
    if (e.ctrlKey || e.defaultPrevented || !e.cancelable || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || !live()) return;
    if (stuck(el, e.target, e.deltaY)) e.preventDefault();
  }, { passive: false });
  let at = null; // 손가락 하나의 직전 자리
  el.addEventListener('touchstart', e => { at = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (!at || e.touches.length !== 1) { at = null; return; }
    const t = e.touches[0], dx = t.clientX - at.x, dy = t.clientY - at.y;
    if (Math.abs(dy) <= Math.abs(dx)) return; // 옆으로 미는 손짓(탭 넘기기)·움직임 없음은 그대로
    at = { x: t.clientX, y: t.clientY };
    if (e.cancelable && live() && stuck(el, e.target, -dy)) e.preventDefault(); // 손가락이 위로(dy<0) = 아래 내용
  }, { passive: false });
  el.addEventListener('touchend', () => { at = null; }, { passive: true });
  el.addEventListener('touchcancel', () => { at = null; }, { passive: true });
}

// SPL1 두칸따로(2026-12-12 사용자 요청 4264번): 두 칸 보기에서 붙인 칸 옆에 나란히 선 칸
// (왼쪽 목록·오른쪽 목록 — 지금까지 문서 스크롤로 움직이던 칸)도 같은 틀의 붙은 칸으로 만든다. 앞에서는 한쪽 칸만 붙어 있어, 옆 칸을 밀면
// 문서가 움직였고 붙은 칸도 붙는 자리에 닿을 때까지·틀 끝에서 같이 움직였다(사실: 폴드 884 사업 관리 왼쪽 목록을 밀면 오른쪽 결과 칸이 약 120px 올라감).
// 이제 두 칸 모두 자기 높이(창 남은 높이) 안에서만 스크롤하고, 칸 끝에 닿아도 문서·옆 칸으로 넘어가지 않는다(위 guard·CSS contain 그대로).
// 옆 칸은 화면마다 따로 적지 않고 여기서 자리로 찾는다: 붙인 칸(또는 그 칸을 품은 위 틀, 3단계까지)과 같은 틀 안에서 가로로 겹치지 않고
// 세로로 겹치는(나란히 선) 보이는 형제(display:contents 묶음은 그 안 자식까지). 경계 손잡이(.split-resize-handle·role=separator)·떠 있는 요소·아주 좁은 요소는 뺀다.
// 한 칸 보기(폰 412)는 위아래로 쌓여 가로로 겹치므로 옆 칸이 없다 — 지금처럼 화면 스크롤 하나.
// 붙인 칸의 **왼쪽** 칸만 함께 붙인다(오른쪽 상세 칸을 붙인 '목록 | 상세' 화면의 목록). 노트·파일·사진처럼 왼쪽 나무를 붙인 화면의 오른쪽 본문은
// 글쓰기 창·끌기·위로 붙는 서식 줄이 문서 스크롤을 기준으로 움직여 칸 안 스크롤로 바꾸면 깨진다(사실: CI 화면 시험 노트 편집기 등 다수 실패) —
// 그 화면은 NSP1(나무 위 손짓은 나무만)으로 두고, 오른쪽 본문을 칸으로 바꾸는 일은 화면마다 따로 정한다.
/** 순수 계산(tests/follow-pane-math.test.mjs): 두 사각형이 '나란히 선 두 칸'인가(가로로 겹치지 않고 세로로 겹침). */
export function besideRect(a, b) {
  const apart = a.right <= b.left + 1 || b.right <= a.left + 1;
  const level = a.top < b.bottom - 1 && b.top < a.bottom - 1;
  return apart && level && a.width >= 40 && b.width >= 40;
}
// 틀의 칸 후보: 자식, 단 상자 없이 자식만 그리는 묶음(display:contents — 예: 할 일 목록 묶음)은 그 안 자식.
function cells(box) {
  const out = [];
  for (const c of box.children) {
    if (getComputedStyle(c).display === 'contents') out.push(...cells(c)); else out.push(c);
  }
  return out;
}
function besideOf(el) {
  for (let node = el, i = 0; node && i < 3; node = node.parentElement, i++) {
    const box = node.parentElement;
    if (!box || box === document.body || node.classList?.contains('view-panel')) break;
    if (!node.getClientRects().length) break;
    const r = node.getBoundingClientRect();
    const out = cells(box).filter(sib => {
      if (sib === node || !sib.getClientRects().length) return false;
      if (sib.matches('.split-resize-handle,[role="separator"],script,style,template')) return false;
      if (/(absolute|fixed)/.test(getComputedStyle(sib).position)) return false;
      const b = sib.getBoundingClientRect();
      return b.right <= r.left + 1 && besideRect(r, b); // 왼쪽 목록만(아래 설명)
    });
    // 한쪽에 여러 요소가 위아래로 쌓여 있으면(칸 하나가 아니라 줄 여러 개) 칸으로 보지 않는다 — 쌓인 줄마다 칸 높이를 주면 모양이 깨진다.
    const rects = out.map(c => c.getBoundingClientRect());
    if (rects.some((a, i) => rects.some((b, j) => j > i && !(a.right <= b.left + 1 || b.right <= a.left + 1)))) return [];
    if (out.length) return out;
  }
  return [];
}
// 옆 칸(mate)은 붙인 칸(owner)을 따라간다: owner가 붙은 동안만 붙고, owner가 풀리거나(이름이 빠짐·화면에서 빠짐) 더 이상 나란히 서지 않으면 푼다.
function release(el) {
  el.classList.remove('kptu-follow-pane', 'kptu-follow-narrow');
  el.removeAttribute('data-follow-mate');
  for (const v of ['--follow-top', '--follow-max', '--follow-offset', '--follow-room']) el.style.removeProperty(v);
  forget(el);
}
function mateGone(el, at) {
  const o = at.owner;
  if (!o?.isConnected || !el.isConnected || !o.classList.contains('kptu-follow-pane') || !panes.has(o)) return true;
  if (!o.getClientRects().length || !el.getClientRects().length) return false; // 화면이 잠깐 숨은 것은 그대로 둔다(돌아오면 다시 잼)
  return !besideOf(o).includes(el);
}
function pairUp(el, at) {
  const now = new Set(besideOf(el).filter(sib => !panes.has(sib) || panes.get(sib).owner === el));
  for (const old of at.mates || []) if (!now.has(old) && panes.get(old)?.owner === el) release(old);
  at.mates = now;
  for (const sib of now) {
    sib.classList.add('kptu-follow-pane');
    sib.classList.toggle('kptu-follow-narrow', !!at.bottom);
    sib.setAttribute('data-follow-mate', '');
    const m = panes.get(sib) || { node: null, lastTop: null };
    Object.assign(m, { top: at.top, bottom: at.bottom, under: null, owner: el });
    guard(sib); panes.set(sib, m); watch(sib, m); paint(sib, m);
  }
}

/** 붙인 칸을 놓는다(두 칸 → 한 칸: 연 것을 닫음·접음). 옆 칸도 함께 풀리고 화면 끝 여백도 바로 앞 모양으로 돌아간다. */
export function unfollowPane(el) {
  const at = panes.get(el); if (!at) return;
  release(el);
  for (const m of at.mates || []) if (panes.get(m)?.owner === el) release(m);
  fitTails();
}
// 폰 틀이면 narrow 모양(아래에 떠 있는 줄만큼 짧은 칸), PC 틀이면 그대로.
function frame(el, at) {
  const narrow = at.auto ? phoneFrame() : at.narrow;
  el.classList.toggle('kptu-follow-narrow', narrow);
  at.bottom = narrow ? (at.below || dockBottom) : null;
  at.under = narrow ? null : at.wantUnder;
  el.toggleAttribute('data-follow-under', !!at.under);
  if (!at.under) el.style.removeProperty('--follow-offset');
}
/** 칸 하나를 화면(위에서 top px)에 붙인다. narrow를 주지 않으면 지금 앱 틀(폰 틀 ~760px)을 보고 스스로 정한다. 같은 칸을 다시 부르면 reset일 때 칸 안 스크롤을 맨 위로.
 *  under(요소를 돌려주는 함수, 선택): 칸 위끝을 그 요소(왼쪽 목록 머리 줄)의 아래 끝에 맞춘다(UI-두칸높이 윗선 맞춤, PC만). */
export function followPane(el, { top = GAP, reset = true, narrow = null, bottom = null, under = null } = {}) {
  if (!el) return;
  el.classList.add('kptu-follow-pane');
  const at = panes.get(el) || { node: null, lastTop: null };
  at.top = top; at.auto = narrow === null; at.narrow = !!narrow; at.below = bottom; at.wantUnder = under;
  frame(el, at);
  guard(el);
  panes.set(el, at); listen(); watch(el, at); paint(el, at);
  pairUp(el, at); fitTails();
  const stuck = Math.round(top + stickTop());
  if (reset) {
    el.scrollTop = 0;
    // 칸 머리가 자기 자리(맨 위 줄 아래 top) 위로 지나가 있으면(칸을 품은 줄 끝 가까이에서 새 항목을 연 때) 그만큼만 화면을 올려 머리를 보인다.
    // 보이지 않는 칸(숨은 화면 — 미리 열어 둔 화면·뒤에서 다시 그린 화면)은 자리가 없으므로 화면을 움직이지 않는다(보이는 다른 화면이 올라가던 문제).
    const over = el.getClientRects().length ? el.getBoundingClientRect().top - stuck : 0;
    if (over < -1) window.scrollBy({ top: over, behavior: 'instant' });
  }
}
