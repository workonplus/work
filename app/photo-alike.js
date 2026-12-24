// PHOTO-더하기 P4b 비슷한 사진 정리(요청 4180번 ②, 고른 모양 docs/design/approved/photo-more.md A①): 사진 거르기 '비슷한 사진'의 화면.
// - 묶음마다 남길 한 장을 크게, 나머지를 작게(지울 것 ✓). 작은 칸을 누르면 그 사진이 남길 사진이 되고 두 칸만 자리를 바꾼다(다른 칸은 제자리).
// - 남김 칸 아래 이유 한 줄(높이 고정). ★·앨범 사진은 '지킴'으로 두고 지울 것에 넣지 않는다. 묶음마다 [나머지 n장 삭제] — 한 번에 모두 지우기는 없다.
// - 지우기는 사진 화면의 지금 지우기 길(ctx.trash: 폰 확인 창·두 갈래·폰 휴지통) 그대로. 영구 삭제 없음.
// - 읽기: 서버 닮은 사진 줄(app_photo_alikes, 주인만) → 폰에 그 사진들을 물어(phone.byIds) 묶는다. 다 받은 뒤 한 번에 그린다. 계산은 photo-alike-groups-model.mjs.
// 폰 앱에서만 된다(닮음은 폰 앱이 폰 사진으로 계산한다). 운영자 작업공간만(부르는 쪽 photos.js가 서버 허용을 본다).
import {ALIKE_MIN, alikeEdges, edgeKeys, alikeGroups, groupView, groupHead, alikeSummary, dropLabel} from './photo-alike-groups-model.mjs';
import {phoneIdOfKey} from './photo-sources-model.mjs';
import {slotImg} from './img-slot.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';

const ROWS_PAGE = 1000, ROWS_PAGES = 4;
const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };
const enc = encodeURIComponent;

/** ctx: {rt, phone, host(그릴 칸), held() → Promise<(item → 'star'|'album'|'') | null>(★·앨범을 서버에서 다시 읽기, 못 읽으면 null), hide() → 끈 폰 폴더 인자, trash(anchor, items) → Promise, say(text), shown()(지금 이 보기인지)} */
export function createPhotoAlike(ctx) {
  const {rt, phone, host} = ctx;
  let groups = null, failed = false, loading = null, run = 0;
  let heldNow = () => ''; // 마지막에 읽은 지킴(★·앨범). 못 읽으면 묶음을 그리지 않는다(지킬 사진을 모르는 채 '삭제할 ✓'를 내지 않는다).
  const picks = new Map(); // 묶음 id → {hand, slots}

  async function readRows() {
    const ws = rt.context.read()?.workspace?.id || '', out = [];
    for (let page = 0; page < ROWS_PAGES; page++) {
      const rows = await rt.api(`/rest/v1/app_photo_alikes?workspace_id=eq.${enc(ws)}&kind=eq.look&source=eq.phone&other_source=eq.phone&score=gte.${ALIKE_MIN}`
        + `&select=item_key,other_key,score&order=score.desc,item_key.asc,other_key.asc&limit=${ROWS_PAGE}&offset=${page * ROWS_PAGE}`);
      if (!Array.isArray(rows)) throw new Error('alikes');
      out.push(...rows);
      if (rows.length < ROWS_PAGE) break;
    }
    return out;
  }
  async function read() {
    const [rows, held, hide] = await Promise.all([readRows(), ctx.held(), Promise.resolve(ctx.hide?.()).catch(() => ({}))]);
    if (typeof held !== 'function') throw new Error('held');
    heldNow = held;
    const edges = alikeEdges(rows), keys = edgeKeys(edges);
    const items = keys.length ? await phone.byIds(keys.map(phoneIdOfKey).filter(Boolean), hide || {}) : []; // 끈 폰 폴더 사진은 묶지 않는다
    return alikeGroups(edges, new Map(items.map(it => [it.key, it])));
  }
  function load({quiet = false} = {}) {
    if (loading) return loading;
    const mine = ++run;
    if (!quiet) { groups = null; failed = false; }
    loading = read().then(list => { if (mine !== run) return; groups = list; failed = false; for (const id of picks.keys()) if (!list.some(g => g.id === id)) picks.delete(id); },
      () => { if (mine !== run) return; if (!quiet) failed = true; })
      .finally(() => { if (mine === run) { loading = null; if (ctx.shown()) paint(); } });
    return loading;
  }
  const viewOf = g => { const p = picks.get(g.id) || {}; const v = groupView(g, {held: heldNow, hand: p.hand || null, slots: p.slots || null}); picks.set(g.id, {hand: p.hand || null, slots: v.slots}); return v; };

  function cellEl(item, v) {
    const keep = item.id === v.keepId, safe = v.safe.includes(item.id);
    const b = make('button', `photos-alike-cell${keep ? ' is-keep' : safe ? ' is-safe' : ' is-drop'}`); b.type = 'button'; b.dataset.alikeCell = item.id;
    b.setAttribute('aria-pressed', String(keep));
    b.setAttribute('aria-label', keep ? '남길 사진' : `${safe ? '지킨 사진' : '삭제할 사진'} · 누르면 남길 사진으로`);
    const img = make('img'); img.alt = ''; img.decoding = 'async'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.draggable = false; b.append(img);
    const pull = () => slotImg(b, img, phone.thumbUrl(item, keep ? 'large' : 'small'), {retry: pull});
    pull();
    b.append(make('span', 'photos-alike-mark', keep ? '남김' : safe ? '지킴' : '✓'));
    return b;
  }
  function groupEl(g) {
    const v = viewOf(g), h = groupHead(g), sec = make('section', 'photos-alike'); sec.dataset.alikeGroup = g.id;
    const head = make('div', 'photos-alike-head'), title = make('h2', 'photos-pp-head', h.count); if (h.day) title.append(make('small', '', h.day));
    const del = make('button', 'row-act photos-alike-del', dropLabel(v.drop.length)); del.type = 'button'; del.dataset.alikeDel = g.id; del.hidden = !v.drop.length;
    head.append(title, del);
    const byId = new Map(g.items.map(it => [it.id, it])), body = make('div', 'photos-alike-body'), big = make('div', 'photos-alike-keep'), rest = make('div', 'photos-alike-rest');
    big.append(cellEl(byId.get(v.slots[0]), v), make('p', 'photos-alike-why', v.why));
    for (const id of v.slots.slice(1)) rest.append(cellEl(byId.get(id), v));
    body.append(big, rest); sec.append(head, body);
    return {sec, view: v};
  }
  function paintSum() {
    const el = host.querySelector('[data-alike-sum]'); if (!el || !groups) return;
    el.textContent = alikeSummary(groups.map(g => groupView(g, {held: heldNow, hand: picks.get(g.id)?.hand || null, slots: picks.get(g.id)?.slots || null})));
  }
  function paint() {
    if (!phone.available()) { host.innerHTML = emptyHtml('비슷한 사진 정리는 폰 앱에서 돼요'); return; }
    if (failed) { host.innerHTML = failHtml({retry: 'data-alike-retry'}); return; }
    if (!groups) { host.innerHTML = waitHtml({rows: 4, h: 72}); if (!loading) void load(); return; }
    if (!groups.length) { host.innerHTML = emptyHtml('비슷한 사진이 없어요'); return; }
    const sum = make('p', 'photos-muted photos-top'); sum.dataset.alikeSum = ''; sum.setAttribute('role', 'status');
    const list = make('div', 'photos-alike-list'); list.dataset.alikeList = '';
    for (const g of groups) list.append(groupEl(g).sec);
    host.replaceChildren(sum, list); paintSum();
  }
  // 남길 사진 바꾸기: 그 묶음만 다시 그린다(다른 묶음·스크롤 그대로).
  function choose(groupId, itemId) {
    const g = groups?.find(x => x.id === groupId), old = host.querySelector(`[data-alike-group="${CSS.escape(groupId)}"]`); if (!g || !old) return;
    const p = picks.get(groupId) || {};
    picks.set(groupId, {hand: itemId, slots: p.slots || null});
    const next = groupEl(g).sec; old.replaceWith(next); paintSum();
    next.querySelector('.photos-alike-cell.is-keep')?.focus({preventScroll: true});
  }
  let busy = false;
  async function drop(groupId, anchor) {
    const g = groups?.find(x => x.id === groupId); if (!g || busy) return;
    busy = true;
    try {
      // 누른 지금 ★·앨범을 다시 읽는다. 못 읽으면 지우지 않고, 그사이 지킴이 된 사진은 지울 것에서 뺀다(그 묶음을 다시 그린다).
      const before = viewOf(g).drop.join(), held = await ctx.held();
      if (typeof held !== 'function') { ctx.say?.('별표·앨범을 확인하지 못해 삭제하지 않았어요. 잠시 뒤 다시 해 주세요.'); return; }
      if (groups?.find(x => x.id === groupId) !== g || !ctx.shown()) return;
      heldNow = held;
      const v = viewOf(g), items = g.items.filter(it => v.drop.includes(it.id));
      if (v.drop.join() !== before) { host.querySelector(`[data-alike-group="${CSS.escape(groupId)}"]`)?.replaceWith(groupEl(g).sec); paintSum(); ctx.say?.('별표·앨범에 든 사진이 있어 다시 확인해 주세요.'); return; }
      if (!items.length) return;
      await ctx.trash(anchor, items);
    } catch { /* 지우기 길이 이유를 이미 알린다 */ } finally { busy = false; }
    if (ctx.shown()) void load({quiet: true}); // 지운 사진은 폰이 더 주지 않는다 — 다시 묶어 그 묶음이 줄거나 빠진다
  }
  host.addEventListener('click', event => {
    if (!ctx.shown()) return;
    const t = event.target.closest?.('button'); if (!t || !host.contains(t)) return;
    if (t.matches('[data-alike-retry]')) { failed = false; groups = null; paint(); return; }
    if (t.matches('[data-alike-del]')) { void drop(t.dataset.alikeDel, t); return; }
    if (t.matches('[data-alike-cell]')) { const sec = t.closest('[data-alike-group]'); if (sec && !t.classList.contains('is-keep')) choose(sec.dataset.alikeGroup, t.dataset.alikeCell); }
  });
  return {
    render: paint,
    reset() { run++; groups = null; failed = false; loading = null; picks.clear(); },
  };
}
