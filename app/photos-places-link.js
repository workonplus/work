// 사진 화면(photos.js)과 장소별 보기(photo-places.js, 이슈 5455번)를 잇는 한 곳: [달력] '날짜 | 장소' 바꾸기 줄, 장소 화면 불러오기, 그 장소 사진 격자([모두 보기]), 뒤로가기 겹.
// 큰 파일 규칙(docs/rules/big-files.md)대로 photos.js에는 부르는 줄만 둔다. 보기(tab)·고르기·격자 칸의 주인은 photos.js이고 여기서는 cx로 받는다.
// 운영자 작업공간만(서버 허용 full_app — 서버 함수가 다시 막는다). 지도 스크립트·장소 화면은 '장소'를 볼 때만 부른다.
import {PLACES_FEATURE} from './photo-places-model.mjs';
import {byMonth} from './photo-people-model.mjs';
import {waitHtml, failHtml} from './wait-state.js';

export const PLACE_TAB = 'place'; // 한 장소의 사진 격자. 보기 상자에는 [달력]으로 보이고 주소에는 남기지 않는다.
const STEP = 240;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/**
 * cx: {allowed()(서버 허용 목록), body, tab(), setTab(v)(보기 값만 바꿈), mode(), saveMode(v), render(), paintTools(), gone(item), drop(ids)·keep(ids)(지운 사진 기억), stopSelect(),
 *  newGrid(), cell(item, i), painted()(격자를 그린 뒤), near(margin) → IntersectionObserver 설정, addCopies(Map), create(모듈, {shown, head, showAll}) → 장소 화면}
 */
export function createPlacesLink(cx) {
  let now = null, load = null, failed = false, items = [], here = null, gridLayer = null, modeLayer = null, copies = null, io = null;
  const layer = (name, options) => window.KPTURouter?.layer?.open(name, options) || null;
  const on = () => !!cx.allowed()?.includes(PLACES_FEATURE);
  const active = () => on() && cx.mode() === 'place';
  const shown = () => cx.tab() === 'calendar' && active() && window.KPTURouter?.current === 'photos';
  const headHtml = () => (on() ? `<div class="photos-cal-mode"><span class="ds-seg" role="group" aria-label="달력 보기">${[['day', '날짜'], ['place', '장소']].map(([v, t]) => `<button type="button" class="ds-seg-btn" data-photos-cal-mode="${v}" aria-pressed="${cx.mode() === v}">${t}</button>`).join('')}</span></div>` : '');
  const head = () => { const t = document.createElement('template'); t.innerHTML = headHtml(); return t.content.firstElementChild || document.createElement('span'); };
  // 같은 사진이 폰에도 있으면(한 장으로 센 것) 크게 보기·정보·지우기 안내가 그 사본을 알게 한다.
  const useCopies = () => { if (copies?.size) cx.addCopies(copies); };

  function render() {
    if (now) { now.render(); return; }
    cx.body.replaceChildren(head());
    cx.body.insertAdjacentHTML('beforeend', failed ? failHtml({retry: 'data-photos-places-retry'}) : waitHtml({rows: 4, h: 72}));
    if (failed) return;
    void (load ||= import('./photo-places.js').then(m => { now = cx.create(m, {shown, head, showAll: openGrid}); }, () => { failed = true; }).then(() => { load = null; })).then(() => { if (shown()) render(); });
  }
  // '장소'를 누르면 겹 하나: 뒤로가기 = '날짜'로. 고른 보기는 서버(photo_view.cal).
  function setMode(v, {fromBack = false} = {}) {
    if (v === cx.mode()) return;
    cx.saveMode(v); now?.drop();
    if (v === 'place') modeLayer = layer('photos-cal-place', {reopen: () => setMode('place'), close: () => { modeLayer = null; if (cx.tab() === 'calendar' && cx.mode() === 'place') setMode('day', {fromBack: true}); return true; }});
    else if (!fromBack) { const l = modeLayer; modeLayer = null; l?.close(); }
    cx.render();
  }

  // ---- 그 장소 사진 격자: 사진 화면의 지금 격자·고르기·크게 보기 그대로 ----
  function openGrid(place) {
    here = {title: place.title, shown: STEP}; items = place.items.filter(x => !cx.gone(x)); copies = place.copies || null; useCopies();
    cx.stopSelect(); cx.setTab(PLACE_TAB);
    gridLayer = layer('photos-place-all', {reopen: () => {}, close: () => { gridLayer = null; if (cx.tab() === PLACE_TAB) leave(); return true; }});
    cx.render(); window.scrollTo?.(0, 0);
  }
  function leave() { cx.stopSelect(); cx.setTab('calendar'); here = null; items = []; cx.render(); }
  function renderGrid() {
    io?.disconnect(); if (!here) return;
    const top = document.createElement('p'); top.className = 'photos-fx-here photos-pp-here';
    top.innerHTML = `<button type="button" class="secondary" data-photos-place-back aria-label="장소로 돌아가기">‹ 장소</button><b>${esc(here.title)}</b> · ${items.length.toLocaleString('ko-KR')}장`;
    const out = [top]; let i = 0;
    for (const m of byMonth(items.slice(0, here.shown))) {
      const grid = cx.newGrid(), h = document.createElement('h2'); h.className = 'photos-pp-head'; h.textContent = m.title;
      for (const it of m.items) grid.append(cx.cell(it, i++)); out.push(h, grid);
    }
    cx.body.replaceChildren(...out);
    if (items.length > here.shown && globalThis.IntersectionObserver) {
      const foot = document.createElement('span'); cx.body.append(foot);
      io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && here) { here.shown += STEP; renderGrid(); } }, cx.near('800px 0px')); io.observe(foot);
    }
    cx.painted();
  }
  return {
    on, active, headHtml, render, renderGrid, setMode, useCopies,
    get items() { return items; },
    // 지우기·되돌리기 뒤 남은 칸.
    setItems(list) { const keep = new Set(list.map(x => x.id)); cx.drop(items.filter(x => !keep.has(x.id)).map(x => x.id)); cx.keep([...keep]); items = list; now?.refresh(); },
    click(b) {
      if (b.dataset.photosCalMode) { setMode(b.dataset.photosCalMode); return true; }
      if (b.matches('[data-photos-places-retry]')) { failed = false; render(); return true; }
      if (b.matches('[data-photos-place-back]')) { const l = gridLayer; gridLayer = null; leave(); l?.close(); return true; }
      return false;
    },
    refresh() { now?.refresh(); },
    // 겹들(격자 · 장소 판 · '장소' 보기)을 안쪽부터 닫는다. 다른 보기로 가거나 화면을 떠날 때.
    close({fromBack = false} = {}) {
      const l = gridLayer, m = modeLayer; gridLayer = modeLayer = null; here = null; items = []; io?.disconnect();
      if (!fromBack) l?.close(); now?.drop({fromBack}); if (!fromBack) m?.close();
    },
    reset() { gridLayer = modeLayer = null; here = null; items = []; copies = null; failed = false; now?.reset(); },
  };
}
