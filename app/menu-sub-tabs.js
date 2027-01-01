// NAV-파일·읽기합침: 폰(760px 이하)에서 한 메뉴 칸 안 하위 화면을 오가는 줄의 유일한 renderer. PC(761px~)는 왼쪽 메뉴 하위 줄(.nav-sub, topbar-actions.js)이 맡는다.
// 뜻(하위 줄 목록·운영자 기능 줄 빼기)은 menu-model.mjs subsOf 한 곳. 단추는 공용 .ds-seg이고 data-view라 누르기·주소·뒤로가기는 라우터 길 그대로다.
// 자리: 화면 칸 맨 위 첫 줄. 화면 머리 줄에 data-sub-tabs-slot이 있으면(FILES-머리한줄, docs/design/approved/files-head-one-line.md) 그 줄 맨 앞에 들어가고,
//   같은 줄에 설 단추([data-sub-tabs-line])가 밀리면 짧은 이름(menu-model.mjs short)으로, 그래도 안 되면 단추가 다음 줄로(글자를 자르지 않음).
// V93-FT1: subDock이 'bottom'인 묶음은 하단바 바로 위 전환 줄(.menu-sub-tabs-dock)이고, 그 화면의 [data-sub-tabs-line] 단추는 앱 머리 줄([data-screen-seg="head"])로 옮긴다.
//   같은 요소를 옮길 뿐이라 상태 주인은 그 화면 모듈 그대로다. 다른 화면·PC 틀이면 원래 자리로, 비게 된 머리 줄은 접힌다([data-sub-tabs-lifted]).
// 라우터가 칸을 보이는 그 일 안(kptu:view-changed)에서 맞추므로 처음부터 최종 모양이다. 서버 기능 목록은 첫 그리기 전에 받아 둔 답(없으면 빼지 않음).
import {ITEMS, subsOf} from './menu-model.mjs';
import {bindTabSwipe} from './tab-swipe.js';

const boot = globalThis.__KPTU_CUSTOM_WORDS__;
const got = boot && typeof boot.then === 'function' ? await boot.catch(() => null) : null;
const features = Array.isArray(got?.features) ? got.features : null;

const PHONE = window.matchMedia('(max-width:760px)');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// 화면 이름 → 그 화면이 속한 메뉴 칸(하위 줄이 둘 이상인 칸만 — 하위 줄 하나뿐인 [파일]은 칸 화면 + 그 하위 화면을 함께 오간다).
// NAV-조직사업하위줄: [조직·사업](ownTabs)의 폰 큰 탭 줄은 org-biz-tabs.js가 그린다(같은 하위 줄 목록 — 짧은 이름·보기 메뉴·주간 보고 한 줄 머리까지 그 줄이 맡음).
// RTB2: bottomBar 칸([읽기])은 맨 위 탭 줄이 없다 — 아래 막대(read-bar.js)가 그 자리다.
// LIFE-일기: 일기가 서는 칸은 기능·숨긴 메뉴에 따라 달라져, 묶음은 지금 메뉴 구성(menu-layout.js)이 바뀔 때마다 다시 읽는다.
const readGroups = () => ITEMS.filter(item => item.sub && !item.ownTabs && !item.bottomBar).map(item => {
  const tabs = subsOf(item.id, window.KPTUMenuLayout?.currentFeatures?.() ?? features, window.KPTUMenuLayout?.current?.().hidden);
  return {id: item.id, label: item.label, tabs, dock: item.subDock === 'bottom', swipe: item.tabSwipe !== false};
}).filter(group => group.tabs.length > 1);
let GROUPS = readGroups();
const groupOf = view => GROUPS.find(group => group.tabs.some(tab => tab.view === view)) || null;
const PANEL = {calendar: 'calendarView', tasks: 'tasksView', diary: 'diaryView', files: 'filesView', library: 'libraryView', photos: 'photosView', outside: 'outsideView', recs: 'recsView', reading: 'readingView', arsenal: 'arsenalView', habits: 'habitsView', wardrobe: 'wardrobeView', plants: 'plantsView', mind: 'mindView', occasions: 'occasionsView', goals: 'goalsView', study: 'studyView'};
// 좌우 밀기로 옆 하위 탭(NAV-파일안브리핑 "좌우 스와이프로 탭 이동", V89-SW1): 하위 탭이 둘 이상인 묶음(GROUPS)은 같은 규칙으로 받는다(묶음 이름 목록을 두지 않음).
// 받지 않는 묶음은 메뉴 표(menu-model.mjs)의 tabSwipe: false 한 곳이 정한다 — RSW1(2026-12-10 사용자 결정, 요청 3976번): [읽기]는 눌러서만 옮긴다.
// 2027-01-01 사용자 결정까지 [일정]·[생활]·[파일] 모두 끈 상태라 지금은 이 길로 밀기가 붙는 묶음이 없다.
const stepIn = (view, dir) => { const tabs = groupOf(view)?.tabs || [], at = tabs.findIndex(tab => tab.view === view); return at < 0 ? null : tabs[at + dir]?.view || null; };

/** 줄 안쪽 단추들(시험이 같은 글자를 본다). short = 짧은 이름(있는 탭만, 읽기 이름은 긴 이름).
 *  RTB1(2026-12-10 사용자 요청 "저장한 글 탭만 흰색 — 통일"): 탭 줄 안 탭은 모두 같은 모양이다. 운영자 표시(ops-mark.mjs)는 세로 목록 줄에만 붙이고 이 줄에는 붙이지 않는다. */
export const tabsHtml = (group, current, short = false) => group.tabs.map(tab => {
  const text = short && tab.short ? tab.short : tab.label;
  return `<button type="button" class="ds-seg-btn" data-view="${esc(tab.view)}" aria-pressed="${tab.view === current}"${text !== tab.label ? ` aria-label="${esc(tab.label)}"` : ''}>${esc(text)}</button>`;
}).join('');
// 화면 머리 줄(자리)에 같이 서야 하는 단추가 모두 탭 줄과 같은 줄에 있고 줄 오른쪽 끝 안에 있는가. 보이지 않는 단추는 따지지 않는다.
// (줄의 scrollWidth는 단추마다 붙은 44px 누르는 범위(::after)까지 세어 쓰지 않는다 — 보이는 단추 자리로만 본다.)
function fits(slot, strip) {
  const s = strip.getBoundingClientRect(), end = slot.getBoundingClientRect().right + 1;
  return [...slot.querySelectorAll('[data-sub-tabs-line]')].every(el => {
    if (!el.getClientRects().length) return true;
    const r = el.getBoundingClientRect();
    return r.top < s.bottom - 1 && r.bottom > s.top + 1 && r.right <= end;
  });
}
// 단추를 갈아 끼울 때 초점이 이 줄의 탭에 있었으면 같은 탭에 돌려준다(폭이 바뀌어 짧은/긴 이름으로 다시 그려도 초점이 빠지지 않게).
function paint(strip, html, short = false) {
  // 짧은 이름 표시(좁은 칸 여백, ui-standard.css)는 글자와 같이 바꾼다 — 긴 이름을 좁은 여백으로 재면 들어간다고 잘못 잰다.
  strip.toggleAttribute('data-sub-tabs-short', short);
  if (strip.innerHTML === html) return;
  const had = strip.contains(document.activeElement) ? document.activeElement.closest('[data-view]')?.dataset.view : null;
  strip.innerHTML = html;
  if (had) strip.querySelector(`[data-view="${CSS.escape(had)}"]`)?.focus({preventScroll: true});
}

// V93-FT1: 앱 머리 줄로 올린 단추(요소 → 원래 자리). 원래 자리로 돌려놓을 때는 원래 바로 뒤 이웃 앞(이웃도 옮겨졌으면 줄 끝 — 차례대로 돌려놓아 같은 순서).
const lifted = new Map();
const headSlot = () => document.querySelector('#appView [data-screen-seg="head"]');
function lower(keep = null) {
  if (!keep) headSlot()?.removeAttribute('data-sub-tabs-tight');
  for (const [el, home] of lifted) {
    if (keep && keep.contains(home.slot)) continue;
    lifted.delete(el);
    if (!home.slot.isConnected) { el.remove(); continue; }
    if (home.next && home.next.parentElement === home.slot) home.slot.insertBefore(el, home.next); else home.slot.append(el);
    if (![...lifted.values()].some(h => h.slot === home.slot)) { home.slot.removeAttribute('data-sub-tabs-lifted'); home.slot.removeAttribute('data-sub-tabs-empty'); }
  }
}
function lift(panel) {
  const slot = panel.querySelector('[data-sub-tabs-slot]'), host = headSlot();
  if (!slot || !host) return;
  for (const el of slot.querySelectorAll(':scope > [data-sub-tabs-line]')) {
    lifted.set(el, {slot, next: el.nextElementSibling});
    host.append(el);
  }
  if (![...lifted.values()].some(h => h.slot === slot)) return;
  slot.setAttribute('data-sub-tabs-lifted', '');
  slot.removeAttribute('data-sub-tabs-tight'); slot.removeAttribute('data-sub-tabs-wrap');
  // 남은 부품이 하나도 보이지 않으면(폰 [파일] 맨 처음 — 위치 길·정렬은 폴더 안에서만) 그 줄은 자리째 접는다(CSS [data-sub-tabs-empty]). 부품 자신의 보임으로 재므로(줄이 접혀 있어도 같은 답)
  // 폴더에 들어가 위치 길이 생기면 화면이 알리는 kptu:sub-tabs-line-changed로 다시 재어 같은 일 안에서 펼친다.
  const shown = [...slot.children].some(el => !el.hidden && getComputedStyle(el).display !== 'none');
  slot.toggleAttribute('data-sub-tabs-empty', !shown);
}

// STAB112: 화면 머리 줄 단추를 앱 머리 줄로 올리면 들어가는가 — 진짜 단추는 그대로 두고 사본을 앱 머리 줄에 잠깐 붙여 잰다(같은 일 안에서 떼므로 그려지지 않는다).
// 'plain' = 그대로 들어감, 'tight' = 좁힌 여백(data-sub-tabs-tight)이면 들어감, null = 안 들어감(올릴 단추가 없어도 null).
function liftFit(panel) {
  const slot = panel.querySelector('[data-sub-tabs-slot]'), host = headSlot();
  const els = slot ? [...slot.querySelectorAll(':scope > [data-sub-tabs-line]')] : [];
  if (!host || !els.length) return null;
  const copies = els.map(el => {
    const copy = el.cloneNode(true); copy.inert = true; copy.setAttribute('aria-hidden', 'true');
    // 고른 값은 복사되지 않으므로 옮겨 준다(고르기 상자 폭이 고른 글자를 따라간다 — field-sizing).
    const from = [el, ...el.querySelectorAll('select,input')].filter(x => x.matches('select,input')), to = [copy, ...copy.querySelectorAll('select,input')].filter(x => x.matches('select,input'));
    from.forEach((x, i) => { if (to[i]) to[i].value = x.value; });
    host.append(copy); return copy;
  });
  const tight = host.hasAttribute('data-sub-tabs-tight');
  host.removeAttribute('data-sub-tabs-tight');
  let fit = headFits() ? 'plain' : null;
  if (!fit) { host.setAttribute('data-sub-tabs-tight', ''); fit = headFits() ? 'tight' : null; }
  copies.forEach(copy => copy.remove());
  host.toggleAttribute('data-sub-tabs-tight', tight);
  return fit;
}

// 앱 머리 줄의 보이는 부품이 모두 제 폭 그대로 들어가는가: 이름 글자가 눌리지 않았고, 줄의 칸마다 안의 보이는 단추가 그 칸 안에 있고(찾기·⋯ 칸이 눌리면 단추가 칸 밖으로 나간다),
// 줄 끝을 넘지 않는다. 보이는 상자로만 잰다(단추마다 붙은 44px 누르는 범위 ::after는 세지 않는다 — fits와 같은 까닭). 머리 줄이 안 보이면(그리기 전) 따지지 않는다.
const SF_BUTTON = 36, HEAD_SLACK = 6;
function headFits() {
  const head = headSlot()?.closest('.mobile-shell-header');
  if (!head || !head.getClientRects().length) return true;
  const name = head.querySelector(':scope > [data-mobile-view-name]');
  if (name?.getClientRects().length && name.scrollWidth > name.clientWidth) return false;
  // 남는 폭은 찾기 칸(.mobile-shell-find, 늘어나는 칸)에 모인다. 그 칸에 돋보기 폭 + 여유(HEAD_SLACK)가 남아야 들어간 것으로 본다 —
  // 딱 맞는 폭에서는 글꼴·반올림 차이로 들어감/안 들어감이 오가며 단추가 오르내리지 않게. 돋보기(global-search.js)가 아직 안 붙었으면 그 폭(topbar-actions.css .sf-open 36px)을
  // 미리 센다(붙는 순간 단추가 화면 줄로 내려가는 흔들림을 막는다 — AGENTS 4절 '늦는 값의 자리를 미리 잡는다'). 찾기 칸을 펼쳐 둔 폴드 펼침은 칸 글이 줄어들 수 있어 따지지 않는다.
  const find = head.querySelector(':scope > .mobile-shell-find');
  if (find?.getClientRects().length && document.documentElement.dataset.screenFind) {
    const kids = [...find.children].filter(el => el.getClientRects().length), field = kids.some(el => el.matches('.gs-field'));
    const need = kids.length ? kids.reduce((w, el) => w + el.getBoundingClientRect().width, 0) : SF_BUTTON;
    if (!field && find.getBoundingClientRect().width < need + HEAD_SLACK) return false;
  }
  const end = head.getBoundingClientRect().right + 0.5;
  return [...head.children].every(box => {
    if (!box.getClientRects().length) return true;
    const b = box.getBoundingClientRect();
    if (b.right > end) return false;
    return [...box.children].every(el => { if (!el.getClientRects().length) return true; const r = el.getBoundingClientRect(); return r.left >= b.left - 0.5 && r.right <= b.right + 0.5; });
  });
}

// LIFE-일기: 칸이 많아 옆으로 밀리는 줄([생활] 일곱 칸)은 화면을 열 때 고른 칸을 가운데로 — 같은 일 안이라 처음 그림부터 그 자리다. 다시 재기(크기 알림)만으로는 사람이 밀어 둔 자리를 바꾸지 않는다.
// [노트] 아래 막대(read-bar.js)도 같은 함수를 쓴다.
export function showPicked(strip) {
  const on = strip.querySelector('[aria-pressed="true"]');
  if (!on || strip.scrollWidth <= strip.clientWidth) return;
  const s = strip.getBoundingClientRect(), b = on.getBoundingClientRect();
  strip.scrollLeft += b.left + b.width / 2 - (s.left + s.width / 2);
}

function place(view = window.KPTURouter?.current, show = false) {
  // 폰이 아니면 줄을 두지 않는다(화면 칸의 첫 줄을 바꾸지 않게 — PC는 왼쪽 메뉴 하위 줄). 올렸던 단추는 화면 머리 줄로 돌아간다.
  if (!PHONE.matches) { lower(); document.querySelectorAll('#appView [data-menu-sub-tabs]').forEach(el => el.remove()); return; }
  const group = groupOf(view), panel = document.getElementById(PANEL[view] || '');
  // V93-FT1: 숨은 칸(다른 화면으로 간 뒤 늦게 온 크기 알림 등)의 하단 묶음은 건드리지 않는다 — 지금 보이는 화면의 머리 줄 단추를 내려놓거나 숨은 칸 단추를 올리지 않게.
  if (group?.dock && panel?.classList.contains('hidden')) return;
  // 다른 화면(하위 줄이 없는 화면 포함)이 되면 앞 화면에서 올렸던 단추는 그 화면 머리 줄로 돌아간다.
  lower(group?.dock && panel ? panel : null);
  if (!group || !panel) return;
  if (group.swipe) bindTabSwipe(panel, () => (window.KPTURouter?.current === view && PHONE.matches && groupOf(view)?.swipe ? view : null), stepIn);
  let strip = panel.querySelector('[data-menu-sub-tabs]'); // 칸 맨 위 또는 머리 줄 자리 안(FILES-머리한줄)
  if (!strip) {
    strip = document.createElement('div');
    strip.className = 'menu-sub-tabs ds-seg';
    strip.setAttribute('role', 'group');
  }
  strip.dataset.menuSubTabs = group.id;
  strip.setAttribute('aria-label', group.label);
  // V93-FT1: 하단바 위 전환 줄(subDock 'bottom'). 줄은 칸의 첫 자식(자리는 CSS가 화면 아래에 고정), 이름은 늘 긴 이름(줄 폭이 넉넉하다), 머리 줄 단추는 앱 머리 줄로.
  strip.classList.toggle('menu-sub-tabs-dock', group.dock);
  if (group.dock) {
    if (panel.firstElementChild !== strip) panel.prepend(strip);
    paint(strip, tabsHtml(group, view));
    if (show) showPicked(strip);
    // 앱 머리 줄 찾기 칸을 펼친 동안(.sf-open — 제목·이 자리가 찾기 칸에 비켜 준다)은 단추를 화면 머리 줄에 둔다(찾는 동안에도 [분류 ▾] 등을 쓸 수 있게).
    // 찾기 칸이 열리고 닫힐 때 제목이 숨었다 나타나므로 아래 머리 줄 칸 크기 알림(headSize)이 다시 부른다.
    if (headSlot()?.closest('.mobile-shell-header')?.classList.contains('sf-open')) { lower(); return; }
    // 앱 머리 줄에 다 들어가지 않으면(좁은 폭 — 이름이 눌리거나 찾기·⋯가 밀림) 올리지 않고 화면 머리 줄에 그대로 둔다(글자를 자르지 않음, FILES-머리한줄과 같은 '다음 줄로').
    // 같은 일 안의 계산이라 깜박임이 없다. 단추 크기가 바뀌면(분류 글자 등) 아래 lineSize가 다시 잰다.
    // 단계: ① 그대로 ② 앱 머리 줄 자리에 data-sub-tabs-tight(단추 사이·안쪽 여백만 좁게, 글자·단추 높이 그대로 — CSS) ③ 그래도 안 되면 내려놓는다.
    // STAB112: 진짜 단추는 자리가 바뀔 때만 옮기고(들어가는지는 사본으로 잰다, liftFit), 누르고 있는 단추는 손을 뗀 뒤에 옮긴다 — 누르는 사이 문서에서 빠졌다 붙으면 브라우저가 click을 보내지 않는다(첫 누름 헛돎).
    if (!show && document.querySelector('#appView [data-sub-tabs-line]:active')) { window.addEventListener('pointerup', () => setTimeout(place), {once: true}); return; }
    const host = headSlot();
    if ([...lifted.values()].some(home => home.slot.closest('.view-panel') === panel)) {
      lift(panel); // 이미 올라가 있으면 옮기지 않고 화면 머리 줄 표시(빈 줄 접기)만 다시 맞춘다. 새로 생긴 단추만 올린다.
      host?.removeAttribute('data-sub-tabs-tight');
      if (!headFits()) { host?.setAttribute('data-sub-tabs-tight', ''); if (!headFits()) lower(); }
    } else {
      const fit = liftFit(panel);
      if (fit) lift(panel);
      host?.toggleAttribute('data-sub-tabs-tight', fit === 'tight');
    }
    panel.querySelector('[data-sub-tabs-slot]')?.querySelectorAll(':scope > [data-sub-tabs-line]').forEach(el => lineSize?.observe(el));
    for (const el of lifted.keys()) lineSize?.observe(el);
    return;
  }
  // FILES-머리한줄: 화면 머리 줄 자리가 있으면 그 줄 맨 앞, 없으면 칸 맨 위.
  const slot = panel.querySelector('[data-sub-tabs-slot]');
  if (slot) { if (slot.firstElementChild !== strip) slot.prepend(strip); }
  else if (panel.firstElementChild !== strip) panel.prepend(strip);
  // 셋째 단계(짧은 이름으로도 안 들어갈 때): 자리에 data-sub-tabs-tight — 화면 CSS가 같은 줄 단추의 안쪽 여백을 좁힌다(글자·단추는 그대로).
  // 넷째 단계(FILES-폴드한줄 S73-120): 그래도 안 들어가고 화면이 두 줄 모양을 갖고 있으면(자리에 data-sub-tabs-can-wrap) 자리에 data-sub-tabs-wrap —
  //   화면 CSS가 정한 두 줄(첫 줄 = 탭 · 같은 줄 단추, 둘째 줄 = 나머지)로 놓고 첫 줄을 처음부터(긴 이름부터) 다시 잰다. 모두 같은 일 안의 계산이라 깜박임이 없다.
  const short = group.tabs.some(tab => tab.short);
  const settle = () => {
    paint(strip, tabsHtml(group, view));
    slot?.removeAttribute('data-sub-tabs-tight');
    if (!slot || !short || !strip.getClientRects().length || fits(slot, strip)) return true;
    paint(strip, tabsHtml(group, view, true), true);
    if (fits(slot, strip)) return true;
    slot.setAttribute('data-sub-tabs-tight', '');
    return fits(slot, strip);
  };
  slot?.removeAttribute('data-sub-tabs-wrap');
  if (!settle() && slot?.hasAttribute('data-sub-tabs-can-wrap')) { slot.setAttribute('data-sub-tabs-wrap', ''); settle(); }
  if (slot) slot.querySelectorAll('[data-sub-tabs-line]').forEach(el => lineSize?.observe(el));
}

// V93-FT1: 하단 묶음 화면은 같은 화면 바꿈의 다른 받는 곳(앱 머리 줄 이름 글자 — topbar-actions.js)이 끝난 뒤 한 번 더 잰다(같은 일 안, 그리기 전 — 이름이 바뀐 그림에서 크기 알림을 기다리면 한 그림 늦을 수 있다).
window.addEventListener('kptu:view-changed', event => {
  const view = event.detail?.view;
  place(view, true);
  if (groupOf(view)?.dock) queueMicrotask(() => { if (PHONE.matches && !document.getElementById(PANEL[view])?.classList.contains('hidden')) place(view); });
});
// FILES-폴드한줄: 화면이 머리 줄 부품을 바꿔 그렸을 때(위치 길 글자, 단추 보이기·숨기기 — 크기 알림이 오지 않는 바뀜) 그 화면 줄을 다시 잰다. 같은 일 안.
window.addEventListener('kptu:sub-tabs-line-changed', event => { if (PHONE.matches) place(event.detail?.view); });
PHONE.addEventListener?.('change', () => place(undefined, true));
window.addEventListener('kptu:menu-layout-applied', () => {
  GROUPS = readGroups();
  // 자리가 바뀐 화면(일기)의 줄은 다음에 열 때 새 묶음으로 그린다. 지금 화면은 바로.
  place(undefined, true);
});
// 같은 줄 단추의 크기가 바뀌면(화면이 처음 그려 출처 단추가 생김·분류 단추 글자가 바뀜) 다시 잰다. 크기 알림은 그림을 그리기 바로 전에 오므로
// 화면이 처음 보이는 그림부터 최종 모양이다. 단추들은 줄어들지 않는 칸(flex:none)이라 탭 글자를 바꿔도 그 크기는 그대로 — 알림이 되풀이되지 않는다.
// 다시 잴 화면은 크기가 바뀐 단추가 있는 칸의 화면이다(라우터의 '지금 화면'이 아직 앞 화면일 수 있는 열기 도중에도 그 칸을 맞춘다).
const VIEW_OF = Object.fromEntries(Object.entries(PANEL).map(([view, id]) => [id, view]));
const lineSize = typeof ResizeObserver === 'function' ? new ResizeObserver(entries => {
  if (!PHONE.matches) return;
  // V93-FT1: 앱 머리 줄로 올린 단추는 원래 자리(화면 머리 줄)의 칸으로 센다.
  new Set(entries.map(e => VIEW_OF[(e.target.closest('.view-panel') || lifted.get(e.target)?.slot.closest('.view-panel'))?.id]).filter(Boolean)).forEach(view => place(view));
}) : null;
// V93-FT1: 앱 머리 줄의 다른 칸(이름 글자 — 라우터가 같은 화면 바꿈 안에서 이 모듈보다 늦게 쓸 수 있다, 찾기 단추·화면 단추 묶음 — 화면 모듈이 늦게 붙일 수 있다)의
// 크기가 바뀌면 머리 줄에 들어가는지 다시 잰다. 크기 알림은 그 그림을 그리기 바로 전에 오므로 그 칸이 바뀐 그림부터 단추 자리도 최종 모양이다.
const shownDock = () => Object.keys(PANEL).find(v => groupOf(v)?.dock && document.getElementById(PANEL[v]) && !document.getElementById(PANEL[v]).classList.contains('hidden')) || null;
// 화면 단추 상자(＋·⋯ 등)가 앱 머리 줄에서 보이거나 숨으면(screen-find.js — 화면 모듈이 처음 열 때 늦게 등록할 수 있다) 같은 일 안에서 다시 잰다.
window.addEventListener('kptu:head-tools-changed', () => { if (!PHONE.matches) return; const v = shownDock(); if (v) place(v); });
// 글꼴이 늦게 오면 이름·단추 글자 폭이 바뀌어도 칸 크기는 그대로일 수 있다(눌린 이름 칸 — 크기 알림이 오지 않음). 글꼴을 받은 뒤 한 번 더 잰다.
document.fonts?.addEventListener?.('loadingdone', () => { if (!PHONE.matches) return; const v = shownDock(); if (v) place(v); });
const headBoxes = [...document.querySelectorAll('#appView > .mobile-shell-header > :is([data-mobile-view-name], .mobile-shell-find, [data-screen-tools="head"])')];
if (headBoxes.length && typeof ResizeObserver === 'function') {
  // 다시 잴 화면은 지금 보이는 하단 묶음 칸의 화면이다(라우터의 '지금 화면'이 아직 앞 화면일 수 있는 화면 바꿈 도중에도 맞춘다 — 위 lineSize와 같은 까닭).
  const headSize = new ResizeObserver(() => { if (!PHONE.matches) return; const v = shownDock(); if (v) place(v); });
  headBoxes.forEach(el => headSize.observe(el));
}
// 폭이 바뀌면(폴드 접기·펴기, 창 크기) 짧은/긴 이름을 다시 잰다. 지금 화면의 줄만, 같은 일 안에서.
window.addEventListener('resize', () => { if (PHONE.matches) place(undefined, true); });
place(undefined, true);
