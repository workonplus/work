// MENU-HOME-편집: 사용자가 정한 메뉴 순서(view_prefs.menu_layout)를 화면에 입히는 유일한 곳.
// 목록의 뜻은 menu-model.mjs 한 곳이고, 여기서는 폰 하단바 칸과 폰 [메뉴] 창 안 목록(위 메뉴 · 선 · 아래 붙는 메뉴)을 그 순서대로 다시 만든다.
// PC 왼쪽 메뉴(761px~)의 자리 바꾸기는 그 버튼들의 주인인 topbar-actions.js가 kptu:menu-layout-applied를 받아 한다.
// 기본 구성이고 한 번도 바꾼 적이 없으면 index.html의 처음 모양을 그대로 둔다(다시 그리지 않음).
// 저장은 view-prefs.js(서버)뿐이다. 서버가 새 칸을 아직 모르면(DB 적용 전) 거절 알림으로 원래 순서로 돌아가고 안내한다.
import {holdToast as kptuHoldToast} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import {viewPrefs} from './view-prefs.js';
import {ITEMS, MENU_ICON, itemOf, viewOf, normalizeLayout, layoutToPrefs, isDefaultLayout, defaultLayout, moveItem, stepItem, sameLayout, withFeatures, phoneSplit} from './menu-model.mjs';
import {myFeaturesOrNull, seedFeatures} from './my-features.js';
import {isFullApp} from './full-app.mjs';
import './ai-on.mjs'; // 공용 요청 길에 AI 문지기를 첫 화면 전에 붙인다(이슈 5071)

// base = 저장되는 전체 순서, layout = 화면에 그리는 순서(운영자 기능이 없는 메뉴를 뺀 것, off = 뺀 이름). MULTI-처음쓰는사람 ④.
// features는 서버 app_my_features 답(null = 아직 모름 → 빼지 않음). 옮기기·숨기기는 base에 하고 저장한 뒤 다시 뺀다.
// NAV-파일·읽기합침: 시작할 때 loader-v2.js가 첫 그리기 전에 받아 둔 서버 기능 목록(고친 이름 약속과 같은 답)을 먼저 쓴다 —
// [읽기] 칸이 여는 화면·하위 줄이 화면이 처음 보일 때 이미 최종 모양이게(나중에 바뀌는 깜박임 없음). 없으면 null = 빼지 않음(지금처럼 뒤에 묻는다).
const bootWords = globalThis.__KPTU_CUSTOM_WORDS__;
const bootGot = bootWords && typeof bootWords.then === 'function' ? await bootWords.catch(() => null) : null;
seedFeatures(bootGot?.features);
let base = defaultLayout(), features = Array.isArray(bootGot?.features) ? [...bootGot.features].filter(x => typeof x === 'string').sort() : null;
let layout = withFeatures(base, features), rendered = false;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

// 폰 하단바 칸 하나(그림 + 이름). 라우터·선택 표시가 data 표시로 읽는다.
export function itemButtonHtml(item, list = features) {
  const attrs = [];
  if (item.kind === 'note') attrs.push('data-basket-kind-nav="note"');
  else attrs.push(`data-view="${esc(viewOf(item.id, list))}"`);
  // 하위 줄이 있는 칸([파일]·[읽기]): 칸 이름은 data-menu-id로 찾는다.
  if (item.sub) attrs.push(`data-menu-id="${esc(item.id)}"`);
  if (item.id === 'calendar') attrs.push('data-mobile-schedule-tab');
  return `<button type="button" ${attrs.join(' ')}>${svg(item.icon)}<span>${esc(item.label)}</span></button>`;
}
const toNodes = html => { const tpl = document.createElement('template'); tpl.innerHTML = html; return [...tpl.content.children]; };

// MENU-폰막대(요청 4123번, 2026-12-11): 폰 하단바(접은 폰·펼친 폴드 모두)는 숨긴 메뉴를 뺀 모든 메뉴(menu-model.mjs phoneSplit)이고,
// [메뉴] 창에는 메뉴 줄이 없다(계정 줄만 — 처음 모양 index.html에도 없다). 폭에 따라 칸이 달라지지 않으므로 접고 펼칠 때 다시 그리지 않는다.
// 옛 FBB1(펼친 폴드 +2칸)·FBB2(빈 묶음 빼기)·[메뉴] 창 줄 그리기와 창 안 끌기는 이 규칙으로 없앴다.
const phoneNow = () => phoneSplit(layout);
function paintPhone() {
  const tabs = document.querySelector('#appView .mobile-tabs'), menuTab = document.getElementById('mobileMenuTab');
  if (!tabs || !menuTab) return;
  const bar = phoneNow().bar;
  [...tabs.children].filter(el => el !== menuTab).forEach(el => el.remove());
  for (const node of toNodes(bar.map(id => itemButtonHtml(itemOf(id))).join(''))) tabs.insertBefore(node, menuTab);
  tabs.style.setProperty('--kptu-tab-count', String(bar.length + 1));
}

// 이용자 기능 줄이기(이슈 5071): 처음 모양(index.html)에 글자로 들어 있는 전체 기능 단추 — [돌아보기] 줄·전환 단추, 업무 자료 [+]·⋯ —
// 를 이 계정에 없으면 문서에서 뺀다(가리기 아님, 첫 그리기 전). 답이 바뀌면(다시 열림·다른 사람) 같은 자리에 돌려놓는다.
const FULL_ONLY = '#appView [data-view="review"], #newDocumentBtn, #libraryTopMenuBtn';
const taken = new Map(); // 뺀 단추 → 그 자리에 둔 빈 표시
function trimShell() {
  if (typeof document.createComment !== 'function' || typeof document.querySelectorAll !== 'function') return;
  if (isFullApp(features)) { for (const [el, mark] of taken) mark.replaceWith(el); taken.clear(); return; }
  for (const el of document.querySelectorAll(FULL_ONLY)) { const mark = document.createComment(''); el.replaceWith(mark); taken.set(el, mark); }
}

export function apply(next, {announce = true} = {}) {
  base = normalizeLayout(next);
  layout = withFeatures(base, features);
  // 처음 모양(index.html)은 폰 기본 구성(하단바에 모든 메뉴, [메뉴] 창 메뉴 줄 없음)이다 — 어느 폭이든 같다.
  if (rendered || !isDefaultLayout(base) || layout.off.length || layout.trimmed) { paintPhone(); rendered = true; }
  window.KPTURouter?.syncNavigation?.();
  if (announce) window.dispatchEvent(new CustomEvent('kptu:menu-layout-applied', {detail: {layout: structuredClone(layout)}}));
}
export const current = () => structuredClone(layout);
/** 그려진 폰 하단바 목록(숨긴 메뉴 뺀 모든 메뉴). 선택 표시(mobile-tab-selection.mjs)가 읽는다. */
export const phone = () => structuredClone(phoneNow());
/** 서버 기능 목록(null = 아직 모름). [읽기] 머리 이름(topbar-actions.js)이 같은 답을 쓴다. */
export const currentFeatures = () => features ? [...features] : null;
// 운영자 기능 답을 받으면 한 번 다시 그린다(로그인·작업공간이 바뀌면 다시 묻는다). 못 읽으면 아무것도 빼지 않는다(지금 메뉴 그대로).
async function loadFeatures() {
  const rt = window.KPTURuntime;
  if (!rt?.api || !rt?.context?.read?.()?.workspace?.id) return;
  const got = await myFeaturesOrNull(rt);
  if (!got) return;
  if (features && got.length === features.length && got.every((f, i) => f === features[i])) return;
  features = [...got].sort();
  trimShell();
  // 기능 목록을 쓰는 다른 곳이 같은 답으로 다시 맞춘다(메뉴 칸은 그대로여도).
  window.dispatchEvent(new CustomEvent('kptu:menu-features', {detail: {features: [...features]}}));
  // 뺄 메뉴가 그대로면(운영자 계정은 언제나 빈 목록) 다시 그리지 않는다 — 운영자 화면은 한 번도 다시 그려지지 않는다.
  const next = withFeatures(base, features);
  if (next.off.join() === layout.off.join() && JSON.stringify(next.views) === JSON.stringify(layout.views) && JSON.stringify(next.subs) === JSON.stringify(layout.subs)) { layout = next; return; }
  apply(base);
}
const fromPrefs = () => normalizeLayout(viewPrefs.get('menu_layout'));

// 바꾸기: 화면에 바로 입히고 서버에 보낸다(0.4초 모아서 한 번). 기본과 같아지면 칸을 비운다(처음대로).
export function setLayout(next) {
  const value = normalizeLayout(next);
  apply(value);
  viewPrefs.set('menu_layout', layoutToPrefs(value), {rejectable: true});
  void viewPrefs.flush();
  return value;
}
export const resetLayout = () => setLayout(defaultLayout());
// 옮기기는 저장되는 전체 순서(base)에 한다. index는 화면 칸(뺀 메뉴 없음)에서 옮기는 메뉴를 뺀 자리라, 그 자리에 보이던 메뉴 바로 앞으로 맞춘다.
const baseIndex = (id, to, index) => {
  const view = (layout[to] || []).filter(x => x !== id), full = (base[to] || []).filter(x => x !== id);
  if (!Number.isFinite(index) || index >= view.length) return full.length;
  return Math.max(0, full.indexOf(view[Math.max(0, Math.trunc(index))]));
};
export function move(id, to, index) {
  const result = moveItem(base, id, to, baseIndex(id, to, index));
  if (result.ok && result.changed) setLayout(result.layout);
  return result;
}
export function step(id, dir) {
  const result = stepItem(base, id, dir);
  if (result.ok && result.changed !== false) setLayout(result.layout);
  return result;
}

window.KPTUMenuLayout = {current, phone, currentFeatures, apply, setLayout, resetLayout, move, step, items: ITEMS, menuIcon: MENU_ICON, sameLayout};

// 처음 구성이어도 시작 때 받은 기능 답으로 빠질 줄·바뀔 칸(운영자 기능 없는 [읽기] → 저장한 글)이 있으면 그 자리에서 한 번 그린다(첫 그리기 전).
const first = () => { trimShell(); const saved = fromPrefs(); if (!sameLayout(saved, base) || !isDefaultLayout(saved) || layout.trimmed || layout.off.length) apply(saved); void loadFeatures(); };
window.addEventListener('kptu:session-changed', () => { features = null; void Promise.resolve().then(loadFeatures); });
window.addEventListener('kptu:view-prefs-ready', first, {once: true});
if (viewPrefs.status() === 'ok') first();
// 서버가 menu_layout을 거절하면(DB가 아직 모를 때) 서버가 아는 순서로 돌아가고 알린다.
window.addEventListener('kptu:view-prefs-rejected', event => {
  if (!event.detail?.paths?.includes('menu_layout')) return;
  apply(fromPrefs());
  window.dispatchEvent(new CustomEvent('kptu:menu-layout-rejected'));
  const toast = document.querySelector('#toast');
  if (toast) { toast.textContent = '서버가 아직 이 순서를 받지 못해 원래 순서로 되돌렸어요.'; kptuHoldToast(toast); }
});
