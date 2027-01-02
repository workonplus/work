// 사진 [지도] 화면(장소별 보기, 이슈 5455번, 설계 docs/design/photo-more-features.md 4절, 눌러 보는 사이트 docs/design/prototypes/photo-more).
// - 폰: 세계 지도 + 아래 끝 한 줄('장소 12곳 · 위치 없는 사진 n장', 누르거나 위로 끌면 장소 목록). 넓은 화면(폴드 펼침·PC): 왼쪽 지도 | 오른쪽 목록(칸마다 자기 스크롤).
// - 원드라이브 사진과 폰 사진이 한 지도·한 목록. 묶음 계산은 photo-places-model.mjs 한 곳이라 지도 점과 목록 장수가 같다. 폰 위치를 못 받으면 원드라이브만.
// - 자료(위치·아는 이름·지도 열쇠)를 다 받은 뒤 한 번에 그린다. 모르는 이름은 '…' 자리를 잡아 두고 받은 이름으로 한 번만 바꾼다(줄 차례·높이는 그대로).
// - 장소가 아직 0곳인데 폰 사진 안내(허용·읽는 중·지금 읽기)가 남았으면 '보일 장소가 없다'고 하고 그 안내를 잇는다. 지도를 받는 중이면 기다림 모양 그대로 둔다('못 연다'고 하지 않는다).
// - 지도를 못 쓰면(아직 켜지 않음·사용량 끝) 지도 대신 한 줄 + 목록. 지도가 없는 목록에도 이름 출처('Google Maps')를 적는다(구글 정책).
// - 이 파일이 장소 칸(host 안 하나)의 유일한 그리는 곳이다. 장소 하나의 사진 격자([모두 보기])는 사진 화면의 지금 격자를 쓴다(cx.showAll).
import {joinSources, rowItem, rowsItems, groupPlaces, placeName, askCells, repOf, spanText, countText, sumText, phoneLine, cleanPlaceName, cellOf, NO_NAME} from './photo-places-model.mjs';
import {mergePlaces, SAME_M} from './photo-place-names.mjs';
import {readMapConfig, readPoints, readPoint, readNames, askNames, renamePlaces, readPhonePlaces, readCanPut} from './photo-places-data.js';
import {putPlaces} from './photo-user-places.js';
import {putText, recentSpots} from './photo-noloc-model.mjs';
import {PLACE_M, distanceM} from './time-photos-model.mjs';
import {openRowMenu, bindRowMenuInput} from './row-menu.js';
import {chevHtml} from './fold-chevron.mjs';
import {openFormModal} from './small-form-modal.js';
import {partStyles} from './part-styles.js';
import {claimGesture} from './gesture-claim.js';
import {visibleRoom} from './anchored-popup.js';
import {SPLIT_QUERY} from './screen-width.mjs';
import {waitHtml, waitInlineHtml, failHtml, emptyHtml} from './wait-state.js';
import {seoulDateKey} from './meeting-time.js';
await partStyles('photo-places');

const STRIP = 12, STEP = 60, ASKS = 10, MIN_H = 300;
const NOTICE_MS = 6000; // 수천 장을 한 번에 넣을 수 있어 [되돌리기]를 조금 더 둔다
const WIDE = globalThis.matchMedia?.(SPLIT_QUERY);
const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };
const button = (className, attrs = {}, text = null) => { const b = make('button', className, text); b.type = 'button'; for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v); return b; };

/**
 * cx: {rt, phone, host(그릴 칸), use() → {onedrive, gdrive, phone}(지금 켠 출처), hide() → 끈 폰 폴더 인자, photo(item) → 작은 그림 요소, isStarred(item), gone(item) → 지운 사진인가,
 *  shown() → 지금 이 보기인가, open(items, index)(크게 보기), showAll({title, items, cells})(그 장소 사진 격자),
 *  noloc()(위치 없는 사진 화면 열기), changed()(내가 넣은 위치·이름이 바뀜 — 떠 있는 격자·정보 칸을 다시), notify(text, opts), dark()}
 */
export function createPhotoPlaces(cx) {
  const {rt, phone, host} = cx;
  let run = 0, loading = null, data = null, failed = false, spots = [], places = [], names = new Map(), config = null, map = null, mapBad = '', mapping = null;
  let at = null, sheetLayer = null, listOpen = false, shownRows = STEP, asking = false, naming = false, sig = '', tail = null;
  const asked = new Set(); // 이번 접속에서 이미 물은 칸(이름을 못 받아도 되풀이해 묻지 않는다)

  // ---- 뼈대(한 번 만들어 다시 쓴다: 지도 칸을 떼었다 붙여도 지도는 그대로) ----
  const wrap = make('div', 'photos-places'); wrap.dataset.photosPlaces = '';
  const mapBox = make('div', 'photos-pl-map'), side = make('div', 'photos-pl-side');
  const bar = make('div', 'photos-pl-bar'), go = button('photos-pl-go', {'data-pl-noloc': ''}), line = button('photos-pl-line', {'data-pl-line': '', 'aria-expanded': 'false', 'aria-controls': 'photosPlList'}), list = make('div', 'photos-pl-list'), note = make('div', 'photos-pl-note');
  list.id = 'photosPlList'; list.setAttribute('role', 'list'); list.setAttribute('aria-label', '장소 목록');
  mapBox.setAttribute('role', 'region'); mapBox.setAttribute('aria-label', '사진 지도');
  bar.append(line, go); side.append(bar, note, list); wrap.append(mapBox, side);
  const today = () => seoulDateKey(new Date());
  // 이름: 아직 묻는 중이면 '…' 자리(공용 기다림), 더 물을 수 없는데 모르면 '이름 없는 장소'.
  const nameOf = p => { const n = placeName(p, names); return n.known ? n : {...n, wait: naming, text: naming ? '' : NO_NAME}; };
  const putName = (el, n) => { if (n.wait) el.innerHTML = waitInlineHtml(); else el.textContent = n.text; };
  const spoken = p => { const n = nameOf(p); return n.text || '장소'; };

  // ---- 읽기 ----
  // full = 위치 없는 원드라이브 줄까지([위치 없는 사진]을 열 때만 — 그 전에는 장수만 받는다).
  async function read(full) {
    const use = cx.use();
    const ph = use.phone ? await readPhonePlaces(phone, await cx.hide()) : null;
    const joined = !!ph?.rows.length; // 폰 줄이 있을 때만 위치 없는 원드라이브 줄까지 받아 같은 사진을 한 장으로 센다(나가는 양 줄이기)
    const [od, got, conf] = await Promise.all([use.onedrive ? readPoints(rt, {all: joined || full}) : {on: false, rows: [], none: 0}, readNames(rt), config?.on ? config : readMapConfig(rt)]);
    return {ph, od, full: joined || full, got, conf, put: await readCanPut(rt, od)};
  }
  const keyOf = () => { const u = cx.use(); return `${!!u.onedrive}|${!!u.phone}`; };
  function load({quiet = false, full = !!data?.full} = {}) {
    const mine = ++run;
    sig = keyOf(); if (!quiet) { data = null; failed = false; }
    loading = read(full).then(v => {
      if (mine !== run) return;
      config = v.conf; names = v.got.names; failed = false;
      data = {ph: v.ph, od: rowsItems(v.od.rows, 'onedrive'), phone: rowsItems(v.ph?.rows, 'phone'), full: v.full, odNone: v.full ? 0 : v.od.none, put: v.put};
      naming = v.conf.names === true; join();
    }, () => { if (mine === run && (!data || (full && !data.full))) failed = true; })
      .then(async () => { if (mine === run && data) await needMap(); })
      .finally(() => { if (mine !== run) return; loading = null; if (cx.shown()) paint(); cx.changed(); });
    return loading;
  }
  // 두 출처를 합치고(같은 사진 한 장) 장소로 묶는다. 사진 번호 → 가진 줄도 여기서 한 번.
  let held = new Map();
  function join() { data.joined = joinSources({od: data.od, phone: data.phone, odNone: data.odNone}); held = new Map([...data.joined.noloc, ...data.joined.items].map(it => [it.id, it])); group(); }
  const nolocItems = () => (data?.full ? data.joined.noloc.filter(it => !cx.gone(it)) : []);
  // 지도 끝 줄과 [위치 없는 사진] 화면의 장수는 이 한 곳에서 센다.
  const noneCount = () => (data.full ? nolocItems().length + data.joined.phoneNone : data.joined.none);
  const canOpen = () => data.put && (data.full ? nolocItems().length : data.odNone) > 0;
  function group() {
    const items = data.joined.items.filter(it => !cx.gone(it));
    spots = groupPlaces(items); merge();
  }
  // 같은 이름의 자리는 목록에서 한 줄로. 지도 점과 이름 묻기는 자리(300m)마다 그대로. 연 판(at)은 점이면 자리, 줄이면 합친 장소(spots가 있다).
  function merge() {
    places = mergePlaces(spots, names);
    at = again(at);
  }
  // 전에 본 장소(줄이면 합친 장소, 점이면 자리)의 지금 것: 사진이 가장 많던 자리가 없어졌으면 남은 다른 자리·칸으로 잇는다. 하나도 없으면 null.
  function again(p) {
    if (!p) return null;
    const from = p.spots ? places : spots;
    return from.find(x => x.key === p.key) || from.find(x => x.cells.includes(p.key)) || from.find(x => x.cells.some(c => p.cells.includes(c))) || null;
  }

  // ---- 지도(장소 화면을 열 때만, 장소가 하나라도 있을 때만 부른다) ----
  function needMap(even = false) {
    if (map || mapBad || (!places.length && !even)) return null;
    if (!config?.on) { mapBad = config?.off ? 'off' : 'fail'; return null; }
    return (mapping ||= import('./photo-places-map.js').then(m => m.createPlaceMap({key: config.key, mapId: config.mapId, dark: cx.dark, photo: cx.photo, isStarred: cx.isStarred, label: spoken, open: openPlace, tap: closeSheet, fail: () => mapFailed()}))
      .then(made => { if (mapBad) { made.stop(); return; } map = made; }, () => { mapBad ||= 'fail'; }).finally(() => { mapping = null; }));
  }
  function mapFailed() { mapBad = 'fail'; map?.stop(); map = null; if (cx.shown() && data) paint(); }

  // ---- 그리기 ----
  const wide = () => !!WIDE?.matches;
  function paint() {
    if (!data || (mapping && !mapBad)) { host.innerHTML = failed ? failHtml({text: '사진 위치를 읽지 못했어요.', retry: 'data-pl-retry'}) : waitHtml({rows: 4, h: 72}); return; }
    if (!at && sheetLayer) { const l = sheetLayer; sheetLayer = null; l.close(); } // 보던 장소의 사진이 모두 없어졌다: 판의 뒤로가기 칸도 거둔다
    if (!places.length && !phoneLine(data.ph) && !canOpen()) { host.innerHTML = emptyHtml(cx.use().onedrive || cx.use().phone ? '위치가 있는 사진이 없어요.' : '원드라이브나 폰 사진을 켜면 지도로 볼 수 있어요.'); return; }
    if (wrap.parentElement !== host || host.childElementCount !== 1) host.replaceChildren(wrap);
    wrap.classList.toggle('is-wide', wide()); wrap.classList.toggle('no-map', !map);
    paintMap(); paintLine(); paintList(); paintSheet(); size();
    void askMissing();
  }
  function paintMap() {
    if (map) { if (!lent && map.el.parentElement !== mapBox) mapBox.replaceChildren(map.el); map.set(spots); }
    else mapBox.replaceChildren(make('p', 'photos-pl-off', !places.length ? '아직 지도에 보일 장소가 없어요' : mapBad === 'off' ? '지도는 아직 켜지 않았어요 · 목록으로 보여요' : '지금은 지도를 열 수 없어요 · 목록으로 보여요'));
  }
  const opened = () => listOpen || wide() || !map;
  function paintLine() {
    line.innerHTML = wide() || !map ? '' : chevHtml(false); go.hidden = !canOpen(); go.textContent = go.hidden ? '' : `위치 없는 사진 ${countText(noneCount())}`; line.append(sumText(places.length, go.hidden ? noneCount() : 0));
    line.setAttribute('aria-expanded', String(opened())); line.disabled = wide() || !map;
    wrap.classList.toggle('is-open', opened());
    // 폰 사진 안내(권한·아직 안 읽음)와 구글 드라이브 안내는 목록 위 한 줄씩. 지도가 없을 때도 보인다.
    const out = [], say = phoneLine(data.ph);
    if (say) { const p = make('p', 'photos-muted', `${say} `); if (!data.ph.run) p.append(button('secondary', {'data-pl-read': ''}, data.ph.loc ? '지금 읽기' : '허용')); p.dataset.plPhone = ''; out.push(p); }
    if (cx.use().gdrive) out.push(Object.assign(make('p', 'photos-muted', '구글 드라이브 사진은 위치가 없어 여기 안 나와요')));
    note.replaceChildren(...out);
  }
  const isAt = p => !!at && p.cells.includes(at.key); // 점을 눌렀으면 그 자리가 든 줄
  function row(p) {
    const b = button('photos-pl-row', {'data-pl-place': p.key, 'aria-label': `${spoken(p)}, 사진 ${p.n}장, ${spanText(p.from, p.to, today())}`});
    const im = make('span', 'photos-pl-im'), rep = repOf(p.items, cx.isStarred); if (rep) im.append(cx.photo(rep));
    const nm = make('span', 'photos-pl-name'); putName(nm, nameOf(p)); b.append(im, nm, make('span', 'photos-pl-n', countText(p.n)), make('span', 'photos-pl-when', spanText(p.from, p.to, today())));
    if (isAt(p)) b.setAttribute('aria-current', 'true');
    const item = make('div', 'photos-pl-item'); item.setAttribute('role', 'listitem'); item.append(b); return item;
  }
  // 다시 그려도 보던 줄이 그 자리에 있게: 초점이 있는 줄, 없으면 굴려 둔 목록의 맨 위 줄. 합쳐졌으면 그 줄이 들어간 줄로 잇는다.
  function looking() {
    const box = list.getBoundingClientRect(), on = document.activeElement?.closest?.('[data-pl-place]'), focus = !!on && list.contains(on), seen = b => { const r = b.getBoundingClientRect(); return r.height > 0 && r.bottom > box.top + 1 && r.top < box.bottom; };
    const b = focus ? on : list.scrollTop > 0 ? [...list.querySelectorAll('[data-pl-place]')].find(seen) : null;
    return b ? {key: b.dataset.plPlace, top: seen(b) ? b.getBoundingClientRect().top : null, focus} : null;
  }
  let io = null;
  function paintList() {
    io?.disconnect();
    if (!opened()) { list.replaceChildren(); return; }
    const y = list.scrollTop, hold = looking(), to = hold ? places.findIndex(p => p.cells.includes(hold.key)) : -1; if (to >= shownRows) shownRows = Math.ceil((to + 1) / STEP) * STEP;
    const out = places.slice(0, shownRows).map(row);
    // 이름은 구글 지도가 준 것이라 출처를 적는다(고치거나 옮겨 쓰지 않는 글자).
    const from = make('p', 'photos-pl-from'), g = make('span', '', 'Google Maps'); g.setAttribute('translate', 'no'); from.append(g);
    tail = make('span', 'photos-pl-tail'); list.replaceChildren(...out, ...(places.length ? [from] : []), tail); list.scrollTop = y;
    if (to >= 0) { const b = out[to].firstElementChild; if (hold.top !== null) list.scrollTop += b.getBoundingClientRect().top - hold.top; if (hold.focus) b.focus({preventScroll: true}); }
    if (places.length > shownRows && typeof IntersectionObserver === 'function') {
      io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { shownRows += STEP; paintList(); } }, {root: list, rootMargin: '300px'}); io.observe(tail);
    }
  }

  // ---- 장소 판(지도 아래쪽, 하단바 위): 이름 · 장수 · 기간 + 작은 그림 한 줄 + [모두 보기] ----
  function paintSheet() {
    wrap.querySelector('[data-pl-sheet]')?.remove();
    if (!at) return;
    const p = at, n = nameOf(p), box = make('section', 'photos-pl-sheet'), top = make('div', 'photos-pl-sheet-top'), strip = make('div', 'photos-pl-strip');
    box.dataset.plSheet = p.key; box.setAttribute('aria-label', spoken(p));
    const nm = make('b'); putName(nm, n); top.append(nm, make('span', 'photos-pl-when', `${countText(p.n)} · ${spanText(p.from, p.to, today())}`), button('secondary', {'data-pl-all': ''}, '모두 보기'), button('icon-btn photos-pl-x', {'data-pl-close': '', 'aria-label': '닫기'}, '×'));
    p.items.slice(0, STRIP).forEach((it, i) => { const b = button('photos-pl-cell', {'data-pl-photo': String(i), 'aria-label': `사진 ${i + 1}`}); b.append(cx.photo(it)); strip.append(b); });
    box.append(top, strip); mapBox.append(box);
    const own = places.find(isAt)?.key; for (const r of list.querySelectorAll('[data-pl-place]')) r.toggleAttribute('aria-current', r.dataset.plPlace === own);
  }
  function openPlace(p) {
    if (!p) return;
    if (!map) { at = p; showAll(); at = null; return; } // 지도가 없으면 판 자리도 없으니 바로 그 장소 사진 격자
    at = p; if (!wide()) listOpen = false;
    if (!sheetLayer) sheetLayer = window.KPTURouter?.layer?.open('photos-place', {reopen: () => { if (cx.shown()) openPlace(again(p)); }, close: () => { sheetLayer = null; at = null; if (cx.shown()) { paintSheet(); mark(); } return true; }}) || null;
    paintLine(); paintList(); paintSheet();
  }
  const mark = () => { for (const r of list.querySelectorAll('[aria-current]')) r.removeAttribute('aria-current'); };
  function closeSheet() { if (!at) return; at = null; const l = sheetLayer; sheetLayer = null; paintSheet(); mark(); l?.close(); }
  function showAll() { const p = at; if (p) cx.showAll({title: spoken(p), items: p.items, cells: p.cells, one: !p.spots, copies: data.joined.copies}); }

  // ---- 이름 ----
  async function askMissing() {
    if (asking) return;
    asking = true;
    try {
      for (let i = 0; naming && i < ASKS; i++) {
        const [cells] = askCells(spots, names, asked), mine = run;
        if (!cells || !cx.shown()) break;
        cells.forEach(c => asked.add(c));
        let got; try { got = await askNames(rt, cells); } catch { break; }
        if (mine !== run) break;
        for (const [c, auto] of got.names) names.set(c, {auto, custom: names.get(c)?.custom || null});
        if (got.names.length) paintNames();
        if (!got.more) break;
      }
    } finally { asking = false; if (naming) { naming = false; if (data) named(); } }
  }
  // 이름이 정해진 뒤: 합쳐지거나 갈라지는 줄이 있을 때만 한 번 다시 그리고, 아니면 글자만 바꾼다.
  function named() {
    const sign = () => places.map(p => `${p.key}|${p.n}`).join(), was = sign(); merge();
    if (sign() !== was && cx.shown()) paint(); else paintNames();
  }
  // 받은 이름만 그 자리 글자로 바꾼다(줄을 다시 만들지 않는다).
  function paintNames() {
    if (!cx.shown()) return;
    const by = new Map(places.map(p => [p.key, p]));
    for (const r of list.querySelectorAll('[data-pl-place]')) { const p = by.get(r.dataset.plPlace); if (!p) continue; putName(r.querySelector('.photos-pl-name'), nameOf(p)); r.setAttribute('aria-label', `${spoken(p)}, 사진 ${p.n}장, ${spanText(p.from, p.to, today())}`); }
    const b = at && wrap.querySelector('[data-pl-sheet] b'); if (b) putName(b, nameOf(at));
    map?.names();
  }
  // 좌표 하나의 이름: 가까운 장소가 있으면 그 이름, 없으면 그 칸 이름. 모르면 null.
  function knownName(at) {
    const p = spots.find(x => distanceM(x, at) <= PLACE_M), n = p && placeName(p, names); if (n?.known) return n.text;
    const c = names.get(cellOf(at.lat, at.lon)); return c?.custom || (c && c.auto !== null ? c.auto || NO_NAME : null);
  }
  // 같은 동네의 두 점인가(이름이 같고 가깝다) — 위치 창 '최근'에 한 번만.
  const alike = (a, b) => { const n = knownName(a); return !!n && n !== NO_NAME && distanceM(a, b) <= SAME_M && n === knownName(b); };
  // 모르면 서버에 그 칸 하나를 묻는다(하루 몫 안에서). 끝내 모르면 ''.
  async function nameOfSpot(at) {
    if (!data && !names.size) { try { names = (await readNames(rt)).names; } catch { /* 아래에서 묻는다 */ } }
    const got = knownName(at); if (got !== null) return got;
    const cell = cellOf(at.lat, at.lon); asked.add(cell);
    try { for (const [c, auto] of (await askNames(rt, [cell])).names) names.set(c, {auto, custom: names.get(c)?.custom || null}); } catch { /* 이름 없이 */ }
    return knownName(at) ?? '';
  }
  const rowEl = p => { const now = again(p); return now && list.querySelector(`[data-pl-place="${now.key}"]`); };
  function rename(p, trigger) {
    if (!p) return;
    // 합친 장소면 그 안 자리 모두에 같은 이름을 붙인다(하나만 바꾸면 그 줄이 갈라진다). 창을 연 사이 줄이 합쳐질 수 있어 자리는 처음 저장할 때 센다.
    const now = nameOf(p); let input, was = null;
    const put = list => { for (const [cell, custom] of list) names.set(cell, {auto: names.get(cell)?.auto ?? null, custom: custom || null}); named(); };
    const send = async (list, old) => { put(list); const bad = new Set(await renamePlaces(rt, list)); if (bad.size) put(old.filter(([c]) => bad.has(c))); return !bad.size; };
    openFormModal({id: 'photosPlaceName', className: 'photos-name-modal', title: '이름 바꾸기', okLabel: '저장', trigger, foot: '비우고 저장하면 원래 이름으로 돌아가요',
      onClose: () => { if (document.activeElement === document.body) rowEl(p)?.focus({preventScroll: true}); }, // 그사이 줄을 다시 그려 누른 줄이 없어졌을 때
      fill: body => {
        input = make('input'); input.type = 'text'; input.maxLength = 60; input.autocomplete = 'off'; input.dataset.plName = ''; input.setAttribute('aria-label', '장소 이름'); input.value = now.known ? now.text : '';
        body.append(input); requestAnimationFrame(() => input.select()); return '[data-pl-name]';
      },
      onSubmit: async () => {
        const name = cleanPlaceName(input.value);
        if (name === now.text || (!name && !now.custom)) return true;
        was ||= (again(p) || p).spots.map(s => { const {cell} = placeName(s, names); return [cell, names.get(cell)?.custom || null]; });
        const next = was.map(([c]) => [c, name || null]);
        if (!await send(next, was)) return '저장하지 못했어요. 다시 눌러 주세요.';
        cx.notify(name ? '이름을 바꿨어요' : '원래 이름으로 돌렸어요', {label: '이름 바꾸기', undo: async () => { if (!await send(was, next)) throw new Error('photo_places'); return true; }});
        return true;
      }});
  }

  // ---- 크기: 위 줄 아래부터 하단바·전환 줄 바로 위까지(하단바에 가리지 않고, 화면 전체는 스크롤되지 않게) ----
  function size() {
    if (!wrap.isConnected) return;
    const top = wrap.getBoundingClientRect().top + (window.scrollY || 0);
    wrap.style.height = `${Math.max(MIN_H, Math.floor(visibleRoom(8).bottom - top))}px`;
    // 화면 칸 아래 여백까지 더해 몇 px 넘치면 그만큼 줄인다(지도를 끌 때 화면 전체가 흔들리지 않게).
    const over = document.documentElement.scrollHeight - innerHeight;
    if (over > 0 && over < 48) wrap.style.height = `${Math.max(MIN_H, wrap.offsetHeight - over)}px`;
  }
  window.addEventListener('resize', () => { if (cx.shown() && wrap.isConnected) size(); });
  WIDE?.addEventListener?.('change', () => { if (cx.shown() && data) paint(); });

  // ---- 누르기 ----
  host.addEventListener('click', e => {
    const b = e.target.closest?.('button'); if (!b || !cx.shown()) return;
    if (b.matches('[data-pl-retry]')) { void load(); paint(); return; }
    if (!wrap.contains(b)) return;
    if (b.matches('[data-pl-line]')) { if (dragged) { dragged = false; return; } toggleList(!listOpen); return; }
    if (b.matches('[data-pl-noloc]')) { closeSheet(); cx.noloc(); return; }
    if (b.matches('[data-pl-close]')) { closeSheet(); return; }
    if (b.matches('[data-pl-all]')) { showAll(); return; }
    if (b.dataset.plPhoto) { cx.open(at.items, Number(b.dataset.plPhoto)); return; }
    if (b.matches('[data-pl-read]')) { readNow(b); return; }
    if (b.dataset.plPlace) { const p = places.find(x => x.key === b.dataset.plPlace); if (!p) return; openPlace(p); map?.focus(p, wrap.querySelector('[data-pl-sheet]')?.offsetHeight || 0); }
  });
  // 줄 메뉴: 우클릭·Shift+F10·메뉴 키, 폰은 꾹 누르기 — 공용 길(row-menu.js PCM2). 지도 위 점·작은 그림에서는 브라우저 그림 메뉴를 막는다.
  bindRowMenuInput(list, {item: '[data-pl-place]', open: (el, spot) => { const p = places.find(x => x.key === el.dataset.plPlace); if (p) openRowMenu(el, {key: p.key, label: spoken(p), at: spot, row: el, items: [{id: 'rename', label: '이름 바꾸기'}], run: () => rename(again(p), rowEl(p) || el)}); }});
  mapBox.addEventListener('contextmenu', e => e.preventDefault());
  function toggleList(on) { if (listOpen === on || wide() || !map) return; listOpen = on; if (on && at) closeSheet(); paintLine(); paintList(); }
  // 끝 줄을 위로 끌면 목록이 열리고 아래로 끌면 닫힌다.
  let from = null, dragged = false;
  line.addEventListener('pointerdown', e => { from = e.clientY; dragged = false; });
  line.addEventListener('pointermove', e => { if (from === null || Math.abs(e.clientY - from) < 24) return; claimGesture(); dragged = true; toggleList(e.clientY < from); from = null; });
  for (const t of ['pointerup', 'pointercancel']) line.addEventListener(t, () => { from = null; setTimeout(() => { dragged = false; }, 0); });
  // 지도 위 손짓은 지도 것이다(좌우 밀기로 다른 보기로 넘어가지 않게).
  mapBox.addEventListener('touchmove', () => claimGesture(), {passive: true});

  // ---- 폰 위치 지금 읽기: 앱이 읽는 동안 알려 주는 수만 바꾸고, 끝나면 한 번 다시 받는다 ----
  function readNow(b) { b.disabled = true; if (!phone.readPlaces?.()) { b.disabled = false; cx.notify('폰 앱이 답하지 않아요. 앱을 다시 열어 주세요.', {error: true}); } }
  phone.onPlaces?.(s => {
    if (!data?.ph) return;
    const was = data.ph.run;
    data.ph = {...data.ph, loc: s.loc, run: s.run, left: s.left};
    if (!s.run && (was || s.done)) { if (cx.shown()) void load({quiet: true}); else sig = ''; return; }
    if (cx.shown() && wrap.isConnected) paintLine();
  });

  // ---- 내가 넣은 위치: 바로 화면에 반영하고 뒤에서 차례로 저장한다. 안 들어간 것은 제자리로, 들어간 장수는 사실대로. ----
  let chain = Promise.resolve(), busy = null, lent = false, turnNo = 0; // turnNo: 서버에서 다시 읽은 자료로 바꿀 때마다(그 전에 미리 반영한 것은 다시 얹는다)
  const stamp = () => `${run}|${turnNo}`;
  const mineOf = id => { const it = held.get(id); return it?.mine ? {lat: it.lat, lon: it.lon} : null; };
  // rows = [[번호, 위도|null, 경도|null]…], have = 번호 → 사진(아직 안 받은 사진에 넣을 때 그 칸을 더한다: 정보 칸에서 바로 넣기)
  function apply(rows, have = null) {
    if (!data || !rows.length) return;
    const by = new Map(rows.map(r => [r[0], r]));
    data.od = data.od.map(it => {
      const r = by.get(it.id); if (!r) return it;
      by.delete(it.id); const {lat, lon, mine, ...bare} = it;
      return r[1] === null ? bare : {...bare, lat: r[1], lon: r[2], mine: true};
    });
    for (const r of by.values()) {
      const it = have?.get(r[0]); if (!it || r[1] === null) { sig = ''; continue; } // 모르는 사진: 다음에 지도를 열 때 새로 읽는다
      const {lat, lon, mine, ...bare} = it; data.od = [...data.od, {...bare, lat: r[1], lon: r[2], mine: true}]; data.odNone = Math.max(0, data.odNone - 1);
    }
    join();
  }
  const repaint = () => { if (cx.shown() && data) paint(); cx.changed(); };
  async function save(rows, before, was, have) {
    let fresh = null;
    const back = ids => ids.map(id => { const w = before.get(id); return [id, w?.lat ?? null, w?.lon ?? null]; });
    const got = await putPlaces(rt, rows, {was: id => before.get(id), step: n => { busy.done = n; cx.changed({progress: true}); },
      reread: async () => { const r = await readPoints(rt, {all: true}); fresh = r.rows; return new Map(r.rows.map(x => [x[0], {lat: x[4], lon: x[5], mine: x[10] === true}])); }});
    const want = new Map(rows.map(r => [r[0], r])), ok = got.doneIds.map(id => want.get(id));
    if (fresh && data) { data.od = rowsItems(fresh, 'onedrive'); data.full = true; data.odNone = 0; turnNo++; join(); apply(ok, have); }
    else if (got.leftIds.length || got.unsureIds.length || got.badIds.length) apply(back([...got.leftIds, ...got.unsureIds, ...got.badIds]));
    else if (was !== stamp()) apply(ok, have);
    if (got.unsureIds.length) sig = '';
    return got;
  }
  let jobs = 0; // 아직 서버에 다 적지 못한 일(차례를 기다리는 것도)
  function turn(rows, before, have) {
    apply(rows, have); repaint(); const was = stamp(); jobs++;
    const go = chain.then(async () => { busy = {done: 0, n: rows.length}; cx.changed({progress: true}); try { return await save(rows, before, was, have); } finally { jobs--; busy = null; repaint(); } });
    chain = go.catch(() => {}); return go;
  }
  // 다 적기 전에 떠나면 남은 사진은 저장되지 않는다: 앱은 저절로 새로 열지 않고, 새로고침·창 닫기에는 브라우저가 한 번 묻는다(habit-note.js와 같은 방식).
  window.addEventListener('kptu:before-reload', e => { if (jobs) e.preventDefault(); });
  window.addEventListener('beforeunload', e => { if (jobs) { e.preventDefault(); e.returnValue = ''; } });
  /** items에 at({lat, lon})을 넣거나(null이면 지우기) 알림 한 줄과 [되돌리기]를 띄운다. name은 알림에 쓸 이름. */
  const put = (items, at, name = '') => putSets([{items, at}], name || '선택한 곳');
  /** 여러 곳에 한꺼번에([한꺼번에 넣기]): sets = [{items, at}]. 저장도 알림도 [되돌리기]도 한 번이다. name = null이면 곳 이름 없이 장수만. */
  async function putSets(sets, name = null) {
    const list = new Map(), to = new Map(), at = sets[0]?.at || null; // at 없음 = 지우기
    for (const s of sets) for (const x of s.items) if (x.kind === 'od' && !x.video) { list.set(x.id, x); to.set(x.id, s.at); }
    const ids = [...list.keys()]; if (!ids.length) return;
    const before = new Map(ids.map(id => [id, mineOf(id) || (list.get(id).mine ? list.get(id) : null)]));
    const got = await turn(ids.map(id => [id, to.get(id)?.lat ?? null, to.get(id)?.lon ?? null]), before, list), some = got.doneIds.length;
    const sum = {done: some, bad: got.badIds.length, left: got.leftIds.length, unsure: got.unsureIds.length}, text = putText(sum, name, !at);
    cx.notify(text, {error: some < ids.length, ms: NOTICE_MS, ...(some ? {label: at ? `${countText(some)} 위치 넣기` : `${countText(some)} 위치 지우기`, undo: async () => { // ui-words-ok 사진을 삭제하는 것이 아니라 넣은 위치만 지운다(고른 시안의 말)
      const r = await turn(got.undo, new Map(got.undo.map(([id]) => [id, to.get(id)])), list), n = r.doneIds.length;
      return n === got.undo.length ? true : {status: 'failed', message: `${countText(n)}만 되돌렸어요 · ${countText(got.undo.length - n)}은 되돌리지 못했어요`};
    }} : {})});
  }

  // ---- 사진 한 장의 위치([정보] '찍은 곳'): 지도를 안 열었어도 지도와 같은 답. 서버 함수(넣은 위치와 원본 가르기)와 joinSources(폰 사본)가 정하고 여기서는 정하지 않는다. ----
  let phoneMap = null;
  const phoneItem = async id => (await (phoneMap ||= Promise.resolve(data?.ph ? data.phone : Promise.resolve(cx.hide()).then(h => readPhonePlaces(phone, h)).then(v => rowsItems(v?.rows, 'phone'))).then(l => new Map(l.map(x => [x.id, x]))))).get(id) || null;
  /** 답: {item(위치가 있으면 lat·lon·mine), can(넣을 수 있는 서버인가)} | null(색인에 없음). copies = 그 사진의 숨은 사본들. */
  async function one(item, copies = []) {
    if (item.kind === 'phone') { const p = await phoneItem(item.id); return typeof p?.lat === 'number' ? {item: p, can: false} : null; }
    const row = await readPoint(rt, item.id), od = row && rowItem(row, 'onedrive'); if (!od) return null;
    const twin = typeof od.lat !== 'number' || od.mine ? copies.find(c => c.kind === 'phone') : null, p = twin && await phoneItem(twin.id), j = joinSources({od: [od], phone: p ? [p] : []});
    return {item: [...j.items, ...j.noloc].find(x => x.id === od.id) || od, can: row.length >= 11};
  }

  return {
    put, putSets, nameOfSpot, knownName, one,
    /** 자료가 있게(지도를 안 열었어도). full = 위치 없는 사진까지. 못 읽으면 거짓. */
    async ready({full = false} = {}) { if (loading) await loading; if (!data || sig !== keyOf() || (full && !data.full)) await load({quiet: !!data, full}); return !!data && (!full || data.full); },
    get canPut() { return !!data?.put; }, get full() { return !!data?.full; }, get failed() { return failed; }, get busy() { return busy; },
    get noloc() { return nolocItems(); }, get phoneNone() { return data?.joined.phoneNone || 0; }, total: () => (data ? noneCount() : 0),
    /** 원래 위치가 없는 원드라이브 사진 전부(내가 넣은 것도) — 카메라 묶음을 나누는 재료. */
    bare: () => (data ? data.od.filter(x => x.mine || typeof x.lat !== 'number') : []),
    spot: id => (sig && held.get(id)) || null, // 새로 읽어야 할 자료(sig 없음)로는 답하지 않는다
    often: n => places.slice(0, n), recent: rows => recentSpots(rows, undefined, alike), alike, find: (cells, one) => { const from = one ? spots : places; return from.find(p => p.key === cells[0]) || from.find(p => cells.includes(p.key)) || null; }, dateOf: p => spanText(p.from, p.to, today()),
    /** 위치 고르기 창이 지도를 잠깐 빌린다(into = 놓을 칸). 못 쓰면 null. end()면 지도 화면의 보던 자리 그대로. */
    async lendMap(into, hooks) {
      await needMap(true); if (!map || !into.isConnected) return null;
      lent = true; into.replaceChildren(map.el); map.set(spots);
      const p = map.pick(hooks);
      return {...p, end: () => { lent = false; p.end(); if (cx.shown() && data) paintMap(); }};
    },
    render() { if (!data || sig !== keyOf()) { if (!loading || sig !== keyOf()) void load(); } else group(); paint(); },
    refresh() { sig = ''; phoneMap = null; },
    items: () => data?.joined.items || [],
    setItems(list) { if (data) data.joined = {...data.joined, items: list}; },
    regroup() { if (data) group(); },
    drop({fromBack = false} = {}) { const l = sheetLayer; sheetLayer = null; at = null; if (!fromBack) l?.close(); },
    get place() { return at; },
    reset() { run++; loading = null; data = null; failed = false; spots = []; places = []; names = new Map(); naming = false; config = null; at = null; sheetLayer = null; listOpen = false; shownRows = STEP; asked.clear(); sig = ''; held = new Map(); phoneMap = null; map?.stop(); map = null; mapBad = ''; },
    view: () => map?.view() || null,
  };
}
