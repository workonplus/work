// 사진 화면(photos.js)과 장소별 보기(photo-places.js, 이슈 5455번)를 잇는 한 곳: [지도] 화면 불러오기, 그 장소 사진 격자([모두 보기]), 뒤로가기 겹.
// 큰 파일 규칙(docs/rules/big-files.md)대로 photos.js에는 부르는 줄만 둔다. 보기(tab)·고르기·격자 칸의 주인은 photos.js이고 여기서는 cx로 받는다.
// 운영자 작업공간만(서버 허용 full_app — 서버 함수가 다시 막는다). 지도 스크립트·장소 화면은 [지도]를 볼 때만 부른다.
import {PLACES_FEATURE} from './photo-places-model.mjs';
import {byMonth} from './photo-people-model.mjs';
import {waitHtml, failHtml, waitInlineHtml} from './wait-state.js';
import {PHOTO_ACT_TEXT} from './photo-menu-items.mjs';
import {sbCloseHtml, sbAllHtml} from './select-bar-model.mjs';
import {paintSelectAll} from './select-bar.js';

export const MAP_TAB = 'map'; // 보기 상자의 [지도](photos-model.mjs TABS)
export const PLACE_TAB = 'place'; // 한 장소의 사진 격자. 보기 상자에는 [지도]로 보이고 주소에는 남기지 않는다.
// [위치 없는 사진](이슈 5619번): 지도 끝 줄에서 여는 격자. 보기 상자에는 [지도]로 보이고 주소에는 남기지 않는다.
export const NOLOC_TAB = 'noloc';
export const inPlaces = t => t === PLACE_TAB || t === NOLOC_TAB; // [지도]에서 연 격자 보기인가
const STEP = 240, SPOT_WAIT_MS = 1500;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/**
 * cx: {allowed()(서버 허용 목록), body, tab(), setTab(v)(보기 값만 바꿈), render(), paintTools(), gone(item), drop(ids)·keep(ids)(지운 사진 기억), stopSelect(),
 *  copies(item) → 같은 사진의 숨은 사본들, root(고르기 막대를 붙일 곳), select(고르기 상태), picked()(고른 사진들), cols()(한 줄 칸 수), photo(item), infoChanged()(크게 보기 정보 칸 다시), paintSelect(), notify,
 *  newGrid(), cell(item, i), painted()(격자를 그린 뒤), near(margin) → IntersectionObserver 설정, addCopies(Map), create(모듈, {shown, showAll}) → 장소 화면}
 */
export function createPlacesLink(cx) {
  let now = null, load = null, failed = false, items = [], here = null, gridLayer = null, copies = null, io = null, noloc = null, nolocLoad = null, nolocLayer = null, pickWin = null;
  const layer = (name, options) => window.KPTURouter?.layer?.open(name, options) || null;
  // 허용이 없다는 답을 받았을 때만 true(아직 모르면 빼지 않는다 — 메뉴와 같은 규칙, 막는 것은 서버다).
  const denied = () => { const got = cx.allowed(); return Array.isArray(got) && !got.includes(PLACES_FEATURE); };
  const shown = () => cx.tab() === MAP_TAB && window.KPTURouter?.current === 'photos';
  // 같은 사진이 폰에도 있으면(한 장으로 센 것) 크게 보기·정보·지우기 안내가 그 사본을 알게 한다.
  const useCopies = () => { if (copies?.size) cx.addCopies(copies); };

  function render() {
    if (now) { now.render(); return; }
    cx.body.innerHTML = failed ? failHtml({retry: 'data-photos-places-retry'}) : waitHtml({rows: 4, h: 72});
    if (failed) return;
    void need().then(() => { if (shown()) render(); });
  }
  const need = () => (now ? Promise.resolve() : load ||= import('./photo-places.js').then(m => { now = cx.create(m, {shown, showAll: openGrid, noloc: openNoloc, changed}); }, () => { failed = true; }).then(() => { load = null; }));

  // ---- [위치 없는 사진]: 그리는 곳은 photo-noloc.js, 자료의 주인은 photo-places.js ----
  function openNoloc() {
    cx.stopSelect(); cx.setTab(NOLOC_TAB);
    nolocLayer = layer('photos-noloc', {reopen: () => {}, close: () => { nolocLayer = null; if (cx.tab() === NOLOC_TAB) leaveNoloc(); return true; }});
    cx.render(); window.scrollTo?.(0, 0);
  }
  function leaveNoloc() { pickWin?.close(); cx.stopSelect(); cx.setTab(MAP_TAB); noloc?.close(); cx.render(); }
  // 격자 위 한 줄 '‹ 지도 · 제목'. 기다릴 때도 못 읽었을 때도 늘 있다(돌아갈 길).
  const head = title => { const p = document.createElement('p'); p.className = 'photos-fx-here photos-pp-here'; p.innerHTML = `<button type="button" class="secondary" data-photos-place-back aria-label="지도로 돌아가기">‹ 지도</button><b>${esc(title)}</b>`; return p; };
  const bare = html => { cx.body.innerHTML = html; cx.body.prepend(head('위치 없는 사진')); };
  function renderNoloc() {
    if (noloc && now.full) { noloc.render(); return; }
    bare(waitHtml({rows: 4, h: 72}));
    void (nolocLoad ||= Promise.all([import('./photo-noloc.js'), now.ready({full: true})]).then(([m]) => { noloc ||= m.createNoloc({...cx, places: now, pick: openPick, head, bare, give: (list, at, name) => { mineSpots.unshift(at); put(list, at, name); }, giveSets: sets => { mineSpots.unshift(...sets.map(s => s.at)); cx.stopSelect(); void now.putSets(sets); }}); }, () => null).then(() => { nolocLoad = null; }))
      .then(() => { if (cx.tab() !== NOLOC_TAB) return; if (noloc) noloc.render(); else bare(failHtml({retry: 'data-photos-noloc-retry'})); });
  }
  // 고르기 막대 한 줄(아래, 하단바 위): ✕ · n개 · 전체 선택 · [위치 넣기].
  const bar = document.createElement('div');
  bar.className = 'photos-act photos-nl-bar kptu-selbar'; bar.dataset.photosNolocAct = ''; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', '선택한 사진');
  bar.innerHTML = `${sbCloseHtml('data-photos-sel-off', '선택 끝내기')}<span class="kptu-sb-count" data-nl-count></span>${sbAllHtml({attrs: 'data-photos-sel-all'})}<div class="head-btns"><button type="button" class="primary" data-photos-loc-put>${PHOTO_ACT_TEXT.locPut}</button></div>`;
  function paintSelect(on) {
    const mine = on && cx.tab() === NOLOC_TAB; if (!mine) bar.remove(); else if (!bar.isConnected) cx.root.append(bar);
    if (mine) { bar.querySelector('[data-nl-count]').textContent = `${cx.select.size.toLocaleString('ko-KR')}개 선택됨`; bar.querySelector('[data-photos-loc-put]').disabled = !cx.select.size; const o = noloc?.order || []; paintSelectAll(bar.querySelector('[data-photos-sel-all]'), o.length > 0 && o.every(x => cx.select.has(x.id))); }
    if (cx.tab() === NOLOC_TAB) noloc?.paintPicks(on);
  }

  // ---- 위치 창 · 넣기 · 지우기 ----
  const placeable = list => list.filter(x => x.kind === 'od' && !x.video);
  const ownOf = list => placeable(list).filter(x => (now?.spot(x.id) || x).mine);
  async function openPick(scopes, trigger) {
    const title = scopes[0].items.every(x => (now?.spot(x.id) || x).mine) ? PHOTO_ACT_TEXT.locSet : PHOTO_ACT_TEXT.locPut;
    if (!scopes[0].items.length) return;
    const [pick, server] = await Promise.all([import('./photo-place-pick.js'), import('./photo-user-places.js'), need().then(() => now?.ready())]).catch(() => []);
    if (!pick || !now?.canPut) { cx.notify('지금은 위치를 넣을 수 없어요. 잠시 뒤 다시 해 주세요.', {error: true}); return; }
    const recent = await (recents ||= server.readRecent(rt())), model = await import('./photo-noloc-model.mjs'), often = now.often(6);
    pickWin = pick.openPlacePick({title, scopes, trigger, photo: cx.photo, known: now.knownName, ask: now.nameOfSpot, map: now.lendMap,
      recent: model.recentSpots([...mineSpots, ...recent]), often: often.map(p => ({lat: p.lat, lon: p.lon, n: p.n, rep: p.items[0]})),
      pick: (list, at, name) => { mineSpots.unshift(at); put(list, at, name); }});
  }
  let recents = null; const mineSpots = []; // 최근 = 이번에 고른 것 먼저, 그다음 서버에 남은 것(창을 처음 열 때 한 번 읽는다)
  const rt = () => window.KPTURuntime;
  function put(list, at, name = '') { cx.stopSelect(); void now.put(list, at, name); }
  const clear = list => need().then(() => now?.ready()).then(ok => { if (ok && now.canPut) put(ownOf(list), null); else cx.notify('지금은 위치를 지울 수 없어요. 잠시 뒤 다시 해 주세요.', {error: true}); }); // ui-words-ok 사진을 삭제하는 것이 아니라 넣은 위치만 지운다(고른 시안의 말)
  // 자료가 바뀌었다(넣음·지움·되돌림·이름): 떠 있는 격자와 정보 칸을 맞춘다. progress = 저장한 수만.
  function changed({progress = false} = {}) {
    const t = cx.tab(); for (const id of ones.keys()) if (now?.spot(id)) ones.delete(id);
    if (progress) { if (t === NOLOC_TAB) noloc?.progress(); return; }
    if (t === NOLOC_TAB && noloc) { noloc.render(); cx.paintSelect(); }
    if (t === PLACE_TAB && here?.cells) { const p = now.find(here.cells); items = p ? p.items.filter(x => !cx.gone(x)) : []; if (items.length) { renderGrid(); } else { const l = gridLayer; gridLayer = null; leave(); l?.close(); } }
    cx.infoChanged();
  }

  // ---- 크게 보기 [정보] '찍은 곳' 줄: 지도가 받아 둔 줄이 있으면 그것으로, 없으면 [정보]를 열 때 그 한 장만 묻는다. 어느 쪽이든 정하는 곳은 photo-places.js 하나라 지나온 길과 상관없이 같은 답이다. ----
  const ones = new Map(), spotNames = new Map(); // ones: 번호 → 'wait' | 'late'(늦음 — 줄 자리를 잡고 기다린다) | {item, can} | null(줄 없음)
  function spotOf(item) {
    const got = now?.spot(item.id); if (got) return {item: got, can: now.canPut};
    if ((item.kind !== 'od' && item.kind !== 'phone') || item.video || !cx.allowed()?.includes(PLACES_FEATURE)) return null;
    if (!ones.has(item.id)) {
      const put = v => { if (['wait', 'late'].includes(ones.get(item.id))) ones.set(item.id, v); cx.infoChanged(); }; // 그사이 비웠으면(새로 읽기) 다시 그리며 새로 묻는다
      ones.set(item.id, 'wait'); setTimeout(() => { if (ones.get(item.id) === 'wait') put('late'); }, SPOT_WAIT_MS);
      void need().then(() => now.one(item, cx.copies(item))).then(put, () => put(null));
    }
    return ones.get(item.id);
  }
  function spotRow(item) {
    const own = spotOf(item); if (!own || own === 'wait') return own;
    const p = own === 'late' ? {} : own.item, has = typeof p.lat === 'number', can = own !== 'late' && p.kind === 'od' && !p.video && own.can;
    if (!has && !can && own !== 'late') return null;
    const dd = document.createElement('dd'), nm = document.createElement('span'); dd.className = 'photos-spot'; dd.dataset.photosSpot = ''; nm.className = 'photos-spot-name'; dd.append(nm);
    if (own === 'late') { nm.innerHTML = waitInlineHtml(); return dd; }
    if (!has) nm.textContent = '없음';
    else {
      const k = `${p.lat},${p.lon}`, known = now?.knownName(p) ?? spotNames.get(k) ?? null;
      if (known === null) { nm.innerHTML = waitInlineHtml(); if (!spotNames.has(k)) { spotNames.set(k, null); void need().then(() => now?.nameOfSpot(p)).then(n => { spotNames.set(k, n || '이름 없는 장소'); cx.infoChanged(); }); } } else nm.textContent = known || '이름 없는 장소';
    }
    const b = (act, text, label, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'photos-spot-act'; x.dataset.photosSpotAct = act; x.textContent = text; x.setAttribute('aria-label', label); x.addEventListener('click', e => { e.stopPropagation(); fn(x); }); return x; };
    if (p.mine) { const tag = document.createElement('span'); tag.className = 'photos-spot-mine'; tag.textContent = '내가 넣음'; dd.append(tag); }
    // 원본에 적었는지(적는 중·적음·못 적음)는 적는 프로그램이 나오는 3단계에서 이 줄 아래에 온다. 지금은 아무 말도 하지 않는다.
    if (can && (p.mine || !has)) dd.append(b(p.mine ? 'set' : 'put', p.mine ? '바꾸기' : '넣기', p.mine ? PHOTO_ACT_TEXT.locSet : PHOTO_ACT_TEXT.locPut, x => void openPick([{id: 'one', text: '', items: [p]}], x)));
    if (can && p.mine) dd.append(b('del', '지우기', PHOTO_ACT_TEXT.locDel, () => void clear([p]))); // ui-words-ok 사진을 삭제하는 것이 아니라 넣은 위치만 지운다(고른 시안의 말)
    return dd;
  }

  // ---- 그 장소 사진 격자: 사진 화면의 지금 격자·고르기·크게 보기 그대로 ----
  function openGrid(place) {
    here = {title: place.title, shown: STEP, cells: place.cells}; items = place.items.filter(x => !cx.gone(x)); copies = place.copies || null; useCopies();
    cx.stopSelect(); cx.setTab(PLACE_TAB);
    gridLayer = layer('photos-place-all', {reopen: () => {}, close: () => { gridLayer = null; if (cx.tab() === PLACE_TAB) leave(); return true; }});
    cx.render(); window.scrollTo?.(0, 0);
  }
  function leave() { cx.stopSelect(); cx.setTab(MAP_TAB); here = null; items = []; cx.render(); }
  function renderGrid() {
    io?.disconnect(); if (!here) return;
    const top = head(here.title); top.append(` · ${items.length.toLocaleString('ko-KR')}장`);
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
    denied, render, useCopies, paintSelect, spotRow,
    renderGrid() { if (cx.tab() === NOLOC_TAB) renderNoloc(); else renderGrid(); },
    resized() { if (cx.tab() === NOLOC_TAB) noloc?.resized(); },
    // 고르기 줄·사진 메뉴의 위치 항목: 넣기 = 위치 없는 원드라이브 사진, 바꾸기·지우기 = 내가 넣은 것(원래 위치가 있는 사진은 [정보 수정]에서만).
    avail(id, group) { return {hidden: !inPlaces(cx.tab()) || !now?.canPut || !(id === 'locPut' ? cx.tab() === NOLOC_TAB && placeable(group).length : ownOf(group).length)}; },
    act(id, group, trigger) { if (id === 'locDel') return void clear(group); return void openPick([{id: 'pick', text: '', items: id === 'locSet' ? ownOf(group) : placeable(group)}], trigger); },
    get items() { return cx.tab() === NOLOC_TAB ? noloc?.order || [] : items; },
    // 지우기·되돌리기 뒤 남은 칸.
    setItems(list) { const keep = new Set(list.map(x => x.id)); cx.drop(this.items.filter(x => !keep.has(x.id)).map(x => x.id)); cx.keep([...keep]); if (cx.tab() === NOLOC_TAB) { now?.regroup(); return; } items = list; now?.refresh(); },
    // [지도] 위 크게 보기에서 지우기·되돌리기: 지도에 있는 사진 전부가 그 목록이다(다시 받지 않고 그 칸만 빼거나 넣는다).
    get mapItems() { return now?.items() || []; },
    setMapItems(list) { const keep = new Set(list.map(x => x.id)); cx.drop((now?.items() || []).filter(x => !keep.has(x.id)).map(x => x.id)); cx.keep([...keep]); now?.setItems(list); },
    alive(list) { const have = new Set((now?.items() || []).map(x => x.id)); return list.filter(x => have.has(x.id)); },
    click(b) {
      if (b.matches('[data-photos-places-retry]')) { failed = false; render(); return true; }
      if (b.matches('[data-photos-noloc-retry]')) { renderNoloc(); return true; }
      if (b.matches('[data-photos-loc-put]')) { void openPick([{id: 'pick', text: '', items: cx.picked()}], b); return true; }
      if (cx.tab() === NOLOC_TAB) { if (b.matches('[data-photos-place-back]')) { const l = nolocLayer; nolocLayer = null; leaveNoloc(); l?.close(); return true; } return !!noloc?.click(b); }
      if (b.matches('[data-photos-place-back]')) { const l = gridLayer; gridLayer = null; leave(); l?.close(); return true; }
      return false;
    },
    refresh() { ones.clear(); now?.refresh(); },
    // 겹들(격자 · 장소 판)을 안쪽부터 닫는다. 다른 보기로 가거나 화면을 떠날 때.
    close({fromBack = false} = {}) {
      const l = gridLayer, n = nolocLayer; gridLayer = nolocLayer = null; here = null; items = []; io?.disconnect(); noloc?.close(); pickWin?.close();
      if (!fromBack) { l?.close(); n?.close(); } now?.drop({fromBack});
    },
    reset() { pickWin?.close(); pickWin = null; noloc?.reset(); nolocLayer = null; recents = null; mineSpots.length = 0; ones.clear(); spotNames.clear(); gridLayer = null; here = null; items = []; copies = null; failed = false; now?.reset(); },
  };
}
