// 사진 고르기 창 하나(이슈 5644번, 설계 docs/design/photo-picker.md, 모양 photo-pick.css). 사진을 더하는 곳이 모두 이 창을 쓴다(지금은 일기 사진 단추).
// openPhotoPick({trigger, day, max, maxText, have(사진), rt}) → Promise<{items, files} | null>
//   day: 처음에 그날 사진만 보이고 옆 단추로 [모든 사진](그날 0장이면 모든 사진). 없으면 모든 사진.
//   have(item): 이미 넣은 사진인가 → '넣음'(고를 수 없음). max: 더 고를 수 있는 장수, maxText: 넘쳤을 때 한 줄.
//   items = 고른 차례의 사진 칸, files = 카메라로 찍거나 이 기기 파일에서 고른 것(고른 사진 뒤에 붙는다). 닫으면 null.
// - 칸·끌어 고르기·크기·크게 보기·읽기는 사진 화면과 같은 부품이다. 이 파일은 창과 고른 상태의 주인이고, 저장·올리기는 부르는 곳이 한다.
// - 뒤로가기·Esc는 한 겹씩: 메뉴 → 크게 보기 → 고른 것 풀기(S11) → 창. 거르기·크기·가져올 곳을 여기서 바꿔도 사진 화면 설정은 그대로다(저장 없음).
import {partStyles} from './part-styles.js';
import {photoCell, photoDayHead, photoPicture} from './photo-cells.js';
import {createPhotoStreams, sourceGate} from './photo-streams.js';
import {PICK_FILTERS, arrangePicks, shownPhotos} from './photo-pick-model.mjs';
import {photosLocked} from './photo-pick-open.js';
import {groupByDay, dayHead, parsePhotoView, colsFor, stepPhotoCols, FILTER_TEXT} from './photos-model.mjs';
import {SOURCES, SOURCE_TEXT, copiesOf} from './photo-sources-model.mjs';
import {readDeviceSources} from './photo-sources-device.js';
import {phonePhotos} from './phone-photos.js';
import {readOdStars, readPhoneStars, starKey, takenLabel} from './diary-onedrive.js';
import {ownerScope} from './diary-data.js';
import {bindToggleGrid} from './photo-grid-drag.js';
import {SIZE_BUTTONS, createGridSizer, onMultiTouch} from './photo-grid-size.js';
import {openDocumentPhotoView, closePhotoView} from './photo-view.js';
import {createAnchoredMenu} from './anchored-menu.js';
import {createBackLayer} from './select-mode.js';
import {cameraButtonHtml} from './input-line.mjs';
import {mouseOnly} from './input-kind.mjs';
import {waitHtml, waitInlineHtml, failHtml, emptyHtml, emptyActionHtml} from './wait-state.js';
import {viewPrefs} from './view-prefs.js';
import './od-link.js'; // 작은 메뉴 모양(.od-link-menu)

await partStyles('photo-pick');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const shortDay = day => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;
const AHEAD = 1.5; // 아래로 이 화면 수만큼 남으면 다음 쪽
let P = null;      // 열린 창 하나

const sizer = createGridSizer({current: wide => colsFor(wide, P?.cols), step: stepPhotoCols, save: (wide, n) => { P.cols = n; }});
const paintSize = () => sizer.paintButtons(document.getElementById('photoPickMenu'));
const menuRow = (attrs, text, mark = null) => `<button type="button" ${attrs}>${mark === null ? '' : `<span class="ppk-ck" aria-hidden="true">${mark}</span>`}${esc(text)}</button>`;
const menu = createAnchoredMenu({id: 'photoPickMenu', className: 'od-link-menu ppk-menu', label: '사진 메뉴', historyKey: 'kptuPhotoPickMenu',
  parent: trigger => trigger.closest('dialog') || document.body, key: () => (P?.point ? 'cell' : 'more'),
  render: id => (id === 'cell' ? menuRow('data-ppk-see', '크게 보기')
    : `<div class="ppk-size"><span aria-hidden="true">크기</span>${SIZE_BUTTONS}</div>`
      + SOURCES.filter(name => P.can[name]).map(name => menuRow(`data-ppk-src="${name}" aria-pressed="${P.use[name]}"`, SOURCE_TEXT[name], P.use[name] ? '✓' : '')).join('')
      + menuRow('data-ppk-files', '이 기기의 파일…', '')),
  onOpen: paintSize,
  onAction: b => {
    const point = P?.point; if (!P) return;
    P.point = null;
    if (b.matches('[data-ppk-see]')) see(point, seen());
    else if (b.matches('[data-ppk-files]')) P.dlg.querySelector('[data-ppk-file="files"]').click();
    else if (b.dataset.ppkSrc) { P.use[b.dataset.ppkSrc] = !P.use[b.dataset.ppkSrc]; load(); }
  },
  onClose: () => { if (P) P.point = null; }});
// 크기 －/＋는 눌러도 메뉴가 닫히지 않는다(사진 화면 ⋯와 같음).
document.addEventListener('click', e => {
  const b = P && e.target.closest?.('#photoPickMenu [data-photo-size]'); if (!b) return;
  e.stopPropagation(); if (sizer.changeCols(Number(b.dataset.photoSize))) resized(); paintSize();
}, true);

const $ = s => P.dlg.querySelector(s);
const starred = item => P.stars.has(starKey(item.source, item.key));
const have = item => P.opts.have(item) || copiesOf(item, P.streams.copies).some(P.opts.have);
const seen = () => shownPhotos(P.streams.items, {filter: P.filter, day: P.day, starred});
const cells = () => [...P.grid.querySelectorAll('[data-photos-id]')];
const order = () => cells().filter(c => c.getAttribute('aria-disabled') !== 'true').map(c => c.dataset.photosId);

export async function openPhotoPick({trigger = null, day = '', max = Infinity, maxText = '', have: isIn = () => false, rt = window.KPTURuntime} = {}) {
  if (P) return null;
  const dlg = document.createElement('dialog');
  dlg.className = 'ppk'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-label', '사진 선택');
  dlg.innerHTML = `<div class="ppk-head"><select data-ppk-filter aria-label="거르기">${PICK_FILTERS.map(f => `<option value="${f}">${esc(FILTER_TEXT[f])}</option>`).join('')}</select><span class="ppk-sp"></span>`
    + (mouseOnly() ? '' : cameraButtonHtml({attrs: 'data-ppk-camera', label: '사진 찍기'}))
    + '<button type="button" class="icon-btn" data-ppk-more aria-haspopup="true" aria-expanded="false" aria-label="사진 메뉴" title="사진 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button><button type="button" class="icon-btn" data-ppk-close aria-label="닫기" title="닫기">✕</button></div>'
    + (day ? `<div class="ppk-days"><span class="ds-seg" role="group" aria-label="보이는 사진"><button type="button" class="ds-seg-btn" data-ppk-day="1">${esc(shortDay(day))} <span class="ppk-n" data-ppk-n></span></button><button type="button" class="ds-seg-btn" data-ppk-day="">모든 사진</button></span></div>` : '')
    + '<div class="ppk-body" data-ppk-body tabindex="-1" autofocus><div data-ppk-notes></div><div data-ppk-grid role="listbox" aria-multiselectable="true" aria-label="사진"></div><div data-ppk-foot></div></div>'
    + '<div class="ppk-bar" data-ppk-bar role="toolbar" aria-label="선택한 사진" hidden><button type="button" class="icon-btn" data-ppk-clear aria-label="선택 끝내기" title="선택 끝내기">✕</button><div class="ppk-strip" data-ppk-strip></div><button type="button" class="primary" data-ppk-ok>넣기</button></div>'
    + '<p class="ppk-say" data-ppk-say role="status"></p>'
    + '<input type="file" accept="image/*" capture="environment" hidden data-ppk-file="camera"><input type="file" accept="image/*" multiple hidden data-ppk-file="files">';
  document.body.append(dlg);
  let done; const result = new Promise(resolve => { done = resolve; });
  const phone = phonePhotos();
  P = {dlg, rt, phone, done, trigger, opts: {day, max, maxText, have: isIn}, owner: ownerScope(rt), grid: dlg.querySelector('[data-ppk-grid]'), body: dlg.querySelector('[data-ppk-body]'),
    day, filter: 'all', cols: parsePhotoView(viewPrefs.get('photo_view')).cols, use: {...readDeviceSources()}, can: {}, picks: new Map(), stars: new Set(), starsReady: null, streams: null, anchor: null, point: null, off: []};
  const me = P;
  P.layer = createBackLayer('photo-pick', {onBack: () => { if (P === me) close(null, {fromBack: true}); }});
  P.pickLayer = createBackLayer('photo-pick-select', {onBack: () => { if (P === me) setPicks([]); }});
  sizer.paintGrid(P.grid); P.off.push(sizer.attachPinch(P.body, resized));
  const drag = bindToggleGrid(P.grid, {keyOf: t => t.closest?.('[data-photos-id]:not([aria-disabled="true"])')?.dataset.photosId ?? null, order, items: () => new Set(P.picks.keys()), apply: next => choose(next)});
  P.off.push(onMultiTouch(() => drag.cancel()));
  P.grid.addEventListener('pointerdown', e => { if (!e.shiftKey) P.anchor = e.target.closest('[data-photos-id]')?.dataset.photosId ?? P.anchor; }, true);
  dlg.addEventListener('click', onClick);
  dlg.addEventListener('change', onChange);
  dlg.addEventListener('keydown', onKey);
  dlg.addEventListener('contextmenu', e => {
    const c = e.target.closest('[data-photos-id]'); if (!c || e.pointerType === 'touch') return;
    e.preventDefault(); P.point = c.dataset.photosId; menu.open(c, {at: {x: e.clientX, y: e.clientY}});
  });
  dlg.addEventListener('cancel', e => { if (e.target !== dlg) return; e.preventDefault(); if (P.picks.size) setPicks([]); else close(null); }); // Esc
  dlg.addEventListener('close', () => { if (P === me) close(null); }); // Esc를 거듭 눌러 브라우저가 바로 닫은 때
  P.body.addEventListener('scroll', fill, {passive: true});
  const listen = (type, fn) => { window.addEventListener(type, fn); me.off.push(() => window.removeEventListener(type, fn)); };
  listen('kptu:view-changed', () => close(null)); listen('kptu:session-changed', () => { if (ownerScope(rt) !== me.owner) close(null); });
  listen('kptu:feature-lock-changed', () => { if (photosLocked()) close(null); });
  listen('resize', fill);
  P.off.push(phone.onChange(() => { if (P === me && me.streams?.gate('phone') !== null && me.access !== accessOf()) load(); }));
  dlg.showModal(); P.layer.open();
  load();
  for (const name of SOURCES) sourceGate(name, {rt, phone}).then(why => { me.can[name] = why !== 'off'; if (P === me) menu.refresh(); }, () => {});
  return result;
}
const accessOf = () => `${P.phone.state().access}:${P.phone.state().key}`;

function close(result, {fromBack = false} = {}) {
  const me = P; if (!me) return;
  closePhotoView({restore: false});
  P = null;
  me.streams?.close(); for (const off of me.off) off?.();
  me.pickLayer.close(); me.layer.close({fromBack});
  me.dlg.close(); me.dlg.remove();
  me.trigger?.focus?.({preventScroll: true});
  me.done(result);
}
const give = files => close({items: [...P.picks.values()], files});

// ---- 읽기 ----
function load() {
  const me = P; me.streams?.close(); me.access = accessOf();
  me.starsReady ||= Promise.all([readOdStars(me.rt).catch(() => []), me.phone.usable ? readPhoneStars(me.rt).catch(() => []) : []]).then(([od, ph]) => {
    const rows = [...od.map(s => ({source: 'onedrive', item_key: s.item_key})), ...ph.map(s => ({source: 'phone', item_key: s.item_key}))];
    for (const s of rows) me.stars.add(starKey(s.source, s.item_key));
    if (P === me) { if (me.filter === 'star' && me.day) paint(); else for (const it of me.streams.items) { const c = me.cells.get(it.id); if (c) c.querySelector('.diary-star-mark').hidden = !starred(it); } }
    return rows;
  });
  me.cells = new Map(); me.grid.replaceChildren(); me.body.scrollTop = 0;
  // 그날 보기는 그날 것을 모두 읽고 거르기만 바꿔 본다. 모든 사진은 거르기마다 서버·폰에 그 거르기로 묻는다.
  const streams = me.streams = createPhotoStreams({rt: me.rt, phone: me.phone, use: SOURCES.filter(name => me.use[name]), filter: me.day ? 'all' : me.filter, day: me.day, stars: me.starsReady, onChange: () => { if (P === me && me.streams === streams) paint(); }});
  paint();
  void streams.more().then(() => {
    if (P !== me || me.streams !== streams) return;
    // 그날 사진이 없으면 모든 사진으로(사용자가 [그날]을 다시 누르면 그대로 보여 준다).
    if (me.day && !me.asked && !streams.errors.length && !shownPhotos(streams.items, {day: me.day}).length) { me.empty = true; me.day = ''; load(); return; }
    fill();
  });
}
function fill() {
  const s = P?.streams; if (!s || s.loading || s.ended) return;
  const b = P.body; if (b.scrollHeight - b.scrollTop - b.clientHeight > b.clientHeight * AHEAD) return;
  const me = P; void s.more().then(() => { if (P === me && me.streams === s) requestAnimationFrame(fill); });
}

// ---- 그리기 ----
function cellOf(item) {
  const c = photoCell(item, {picture: photoPicture(item, 'small', {rt: P.rt, owner: P.owner, label: ''}), starred: starred(item)});
  c.setAttribute('role', 'option');
  if (have(item)) { c.setAttribute('aria-disabled', 'true'); c.append(Object.assign(document.createElement('span'), {className: 'ppk-in', textContent: '넣음'})); }
  c.setAttribute('aria-label', `${dayHead(item.day)}${takenLabel(item) ? ' ' + takenLabel(item) : ''} 사진${starred(item) ? ', 별표' : ''}${have(item) ? ', 넣음' : ''}`);
  paintCell(c, item.id);
  return c;
}
function paintCell(c, id, at = [...P.picks.keys()].indexOf(id) + 1) {
  c.classList.toggle('photo-picked', at > 0); c.setAttribute('aria-selected', String(at > 0));
  c.querySelector('.photos-pick').dataset.n = at || '';
}
// 늦게 온 사진을 위에 끼워도 보던 줄이 움직이지 않게: 보이는 첫 칸의 자리를 붙잡는다.
function steady(change) {
  const top = P.body.getBoundingClientRect().top, below = c => c.getBoundingClientRect().bottom > top;
  const box = P.body.scrollTop > 0 ? [...P.grid.children].find(below) : null, mark = box ? [...box.querySelectorAll('[data-photos-id]')].find(below) : null, was = mark?.getBoundingClientRect().top;
  change();
  if (mark?.isConnected) P.body.scrollTop += mark.getBoundingClientRect().top - was;
}
function paint() {
  const s = P.streams, list = seen();
  steady(() => {
    const now = new Set(list.map(x => x.id));
    for (const [id, c] of P.cells) if (!now.has(id)) { c.remove(); P.cells.delete(id); }
    const days = new Map([...P.grid.children].map(el => [el.dataset.ppkSection, el]));
    let before = null;
    for (const {day, items} of groupByDay(list)) {
      let box = days.get(day); days.delete(day);
      if (!box) {
        box = document.createElement('section'); box.dataset.ppkSection = day;
        const grid = document.createElement('div'); grid.className = 'diary-grid';
        box.append(photoDayHead(day, 0), grid);
      }
      if (box.previousElementSibling !== before || !box.isConnected) { if (before) before.after(box); else P.grid.prepend(box); }
      before = box;
      const grid = box.lastElementChild;
      if (grid.childElementCount !== items.length || items.some((it, i) => grid.children[i].dataset.photosId !== it.id)) {
        let prev = null;
        for (const it of items) {
          let c = P.cells.get(it.id); if (!c) P.cells.set(it.id, c = cellOf(it));
          if (c.parentElement !== grid || c.previousElementSibling !== prev) { if (prev) prev.after(c); else grid.prepend(c); }
          prev = c;
        }
        box.querySelector('[data-photos-day-n]').textContent = `· ${items.length}장`;
      }
    }
    for (const gone of days.values()) gone.remove();
  });
  paintDays(); paintTools(); paintNotes();
  $('[data-ppk-foot]').innerHTML = list.length || s.errors.length ? (s.loading && !s.ended ? waitHtml({rows: 1, h: 72}) : '')
    : s.loading ? waitHtml({rows: 4, h: 72}) : sourceless() ? emptyActionHtml('사진을 가져올 곳을 켜 주세요', {label: '이 기기의 파일…', action: 'data-ppk-files-now'}) : s.gate('phone') === 'denied' ? '' : emptyHtml('사진 없음');
}
const sourceless = () => { const use = SOURCES.filter(name => P.use[name]); return use.every(name => P.streams.gate(name) === 'off'); };
function paintTools() {
  if (!P.opts.day) return;
  for (const b of P.dlg.querySelectorAll('[data-ppk-day]')) b.setAttribute('aria-pressed', String(!!b.dataset.ppkDay === !!P.day));
  // 장수는 그날 것을 다 읽은 뒤에 적는다(자리는 비워 둔다 — 숫자가 바뀌어 깜박이지 않게).
  const n = $('[data-ppk-n]');
  if (P.day && P.streams.ended) P.count = P.streams.errors.length ? '' : String(shownPhotos(P.streams.items, {day: P.day}).length); else if (P.empty && !P.day) P.count = '0';
  const text = P.count ?? null;
  if (text === null) { if (!n.firstElementChild) n.innerHTML = waitInlineHtml(); } else if (n.textContent !== text || n.firstElementChild) n.textContent = text;
}
function paintNotes() {
  const s = P.streams, ask = '<p class="ppk-note">', out = [];
  if (s.gate('phone') === 'denied') out.push(`${ask}폰 사진을 보려면 처음 한 번 허용이 필요해요 <button type="button" class="row-act" data-ppk-ask>사진 접근 허용</button></p>`);
  else if (s.gate('phone') === '' && P.phone.state().access === 'partial') out.push(`${ask}폰 사진은 선택한 것만 보여요 <button type="button" class="row-act" data-ppk-ask>더 선택</button></p>`);
  for (const [i, why] of s.errors.entries()) out.push(failHtml({text: why, retry: i === s.errors.length - 1 ? 'data-ppk-retry' : ''}));
  const html = out.join(''), box = $('[data-ppk-notes]');
  if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
}
// 날짜 전체 동그라미: 그날 고를 수 있는 칸이 모두 골라졌으면 켜짐. 고를 것이 없으면 없음.
function paintDays() {
  for (const b of P.grid.querySelectorAll('[data-photos-day-pick]')) {
    const free = freeOf(b); b.hidden = !free.length;
    b.setAttribute('aria-pressed', String(free.length > 0 && free.every(id => P.picks.has(id))));
  }
}
const freeOf = b => [...b.closest('section').querySelectorAll('[data-photos-id]:not([aria-disabled="true"])')].map(c => c.dataset.photosId);
function resized() { steady(() => sizer.paintGrid(P.grid)); requestAnimationFrame(fill); }

// ---- 고르기 ----
function choose(next, anchor = P.anchor) {
  const got = arrangePicks([...P.picks.keys()], next, order(), {anchor, max: P.opts.max});
  setPicks(got.keys, got.over ? P.opts.maxText || `${P.opts.max}장까지 넣을 수 있어요` : '');
}
function setPicks(keys, say = '') {
  const byId = new Map(P.streams.items.map(x => [x.id, x])), old = P.picks;
  P.picks = new Map(keys.map(id => [id, old.get(id) || byId.get(id)]).filter(([, item]) => item));
  const at = new Map([...P.picks.keys()].map((id, i) => [id, i + 1]));
  for (const id of new Set([...old.keys(), ...at.keys()])) { const c = P.cells.get(id); if (c) paintCell(c, id, at.get(id) || 0); }
  paintDays(); paintBar(P.picks.size > old.size);
  $('[data-ppk-say]').textContent = say;
  P.pickLayer.sync(P.picks.size > 0);
}
function paintBar(grew) {
  const bar = $('[data-ppk-bar]'), strip = $('[data-ppk-strip]'), had = new Map([...strip.children].map(b => [b.dataset.ppkThumb, b]));
  bar.hidden = !P.picks.size;
  strip.replaceChildren(...[...P.picks].map(([id, item]) => {
    if (had.has(id)) return had.get(id);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ppk-thumb'; b.dataset.ppkThumb = id; b.setAttribute('aria-label', '크게 보기');
    b.append(photoPicture(item, 'small', {rt: P.rt, owner: P.owner, label: ''})); return b;
  }));
  $('[data-ppk-ok]').textContent = P.picks.size ? `넣기 ${P.picks.size}` : '넣기';
  if (grew) strip.scrollLeft = strip.scrollWidth;
}
// 크게 보기(공용 photo-view.js): 거기서도 고르고 뺀다.
function see(id, list) {
  const index = list.findIndex(x => x.id === id); if (index < 0) return;
  const itemOf = i => { const item = list[i], shown = `${dayHead(item.day)}${takenLabel(item) ? ' ' + takenLabel(item) : ''}`; return {file: {name: shown}, source: item, make: () => ({shown, box: photoPicture(item, 'large', {rt: P.rt, owner: P.owner, label: shown})})}; };
  openDocumentPhotoView({...itemOf(index), trigger: P.cells.get(id), nav: {count: list.length, index, item: itemOf}, pick: {
    at: ({source}) => (have(source) ? null : [...P.picks.keys()].indexOf(source.id) + 1),
    toggle: ({source}) => { const next = new Set(P.picks.keys()); if (!next.delete(source.id)) next.add(source.id); choose(next, source.id); }}});
}

// ---- 누르기 ----
function onClick(e) {
  if (e.target === P.dlg) { const r = P.dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(null); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.closest('#photoPickMenu,.basket-photo-view')) return;
  if (b.dataset.photosId) { if (b.getAttribute('aria-disabled') === 'true') return; const next = new Set(P.picks.keys()); if (!next.delete(b.dataset.photosId)) next.add(b.dataset.photosId); choose(next); }
  else if (b.matches('[data-photos-day-pick]')) { const free = freeOf(b), all = free.every(id => P.picks.has(id)), next = new Set(P.picks.keys()); for (const id of free) { if (all) next.delete(id); else next.add(id); } choose(next, null); }
  else if (b.dataset.ppkThumb) see(b.dataset.ppkThumb, [...P.picks.values()]);
  else if (b.matches('[data-ppk-ok]')) give([]);
  else if (b.matches('[data-ppk-clear]')) setPicks([]);
  else if (b.matches('[data-ppk-close]')) close(null);
  else if (b.matches('[data-ppk-more]')) menu.open(b);
  else if (b.matches('[data-ppk-camera]')) $('[data-ppk-file="camera"]').click();
  else if (b.matches('[data-ppk-files-now]')) $('[data-ppk-file="files"]').click();
  else if (b.matches('[data-ppk-ask]')) P.phone.ask();
  else if (b.matches('[data-ppk-retry]')) void P.streams.retry();
  else if (b.matches('[data-ppk-day]')) { const day = b.dataset.ppkDay ? P.opts.day : ''; if (day === P.day) return; P.asked = true; P.day = day; load(); }
}
function onChange(e) {
  const t = e.target;
  if (t.matches('[data-ppk-file]')) { const files = [...t.files || []]; t.value = ''; if (files.length) give(files); }
  else if (t.matches('[data-ppk-filter]')) { P.filter = t.value; if (P.day) { P.body.scrollTop = 0; paint(); } else load(); }
}
// 방향키 = 옆·위아래 칸, Ctrl+A = 받은 사진 모두(상한까지). Space·Enter는 단추 그대로.
function onKey(e) {
  if (e.target.closest('.basket-photo-view,#photoPickMenu,select')) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a') { e.preventDefault(); choose(new Set([...P.picks.keys(), ...order()]), null); return; }
  if (!/^Arrow/.test(e.key)) return;
  const c = e.target.closest('[data-photos-id]'), all = cells(), at = all.indexOf(c);
  if (!c) { if (e.target === P.body && all.length) { e.preventDefault(); all[0].focus({preventScroll: true}); } return; }
  e.preventDefault();
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { all[at + (e.key === 'ArrowRight' ? 1 : -1)]?.focus(); return; }
  const r = c.getBoundingClientRect(), down = e.key === 'ArrowDown', line = (down ? all.slice(at + 1, at + 40) : all.slice(Math.max(0, at - 40), at).reverse()).map(el => ({el, r: el.getBoundingClientRect()})).filter(x => (down ? x.r.top > r.top + 1 : x.r.top < r.top - 1));
  const top = line[0]?.r.top; line.filter(x => Math.abs(x.r.top - top) < 2).sort((a, b) => Math.abs(a.r.left - r.left) - Math.abs(b.r.left - r.left))[0]?.el.focus();
}
