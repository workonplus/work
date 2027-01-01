// LINK-서로연결 1단계 화면(요청 4325, 설계 3-2·3-3·3-5): 공용 '연결' 줄 — 기록 맨 아래 접는 줄 `연결 N  + 연결하기`와 고르기 창.
// 이 칸의 그리기 주인은 이 모듈 하나. 노트·사업 보고 창·담당조직 기록 창이 같은 부품을 쓴다.
//  - 머리 줄은 붙는 즉시 최종 모양(늦게 끼어들지 않음), 줄은 읽은 뒤 한 번에. 읽기 실패는 이 칸 한 줄로만(본문은 그대로).
//  - [비슷한 것 찾기] 칸(data-link-similar)은 link-similar.js가 그린다.
//  - 줄 누르기 = 그 기록(link-open.js). ✕ = 끊기 + 5초 [되돌리기]. 원문이 영구 삭제된 회색 줄은 되돌리기 시간이 지난 뒤에 실제로 지운다(11-4).
import {LINK_KINDS, kindTagHtml, kindOf} from './link-kinds.mjs';
import {linkKey, rowTitle, linkErrorText, SIMILAR_KINDS} from './link-model.mjs';
import {cache, readConnections, merged, addConnection, removeConnection, restoreConnection, readCandidates, rowLocked, lockType, PICK_KINDS, pickKinds, fullNow, fullKnown, forget, dressEvents, readEventLines, staleEvents} from './link-store.js';
import {tiesChanged} from './link-ties.js';
import {lockedTitle} from './source-lock.js';
import {MIRROR_EVENT} from './mirror-lock.js';
import {createChoiceSheet, orgRow} from './choice-sheet.js';
import {notify, NOTICE_DELETE_MS} from './small-notice.js';
import {chevHtml} from './fold-chevron.mjs';
import {emptyHtml} from './wait-state.js';
import {partStyles} from './part-styles.js';
await partStyles('link-line');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const mounted = new Map(); // 칸 → 연결 줄. 화면이 다시 그려져 떨어져 나간 칸은 다음 붙이기·알림 때 뗀다(prune).
const live = () => { for (const [host, line] of mounted) if (!host.isConnected) { line.detach(); mounted.delete(host); } return [...mounted.values()]; };
// 듣는 귀는 이 모듈에 하나씩만(칸마다 붙이지 않는다).
for (const type of ['kptu:feature-lock-changed', MIRROR_EVENT]) window.addEventListener(type, () => { for (const line of live()) line.repaint(); if (pick) sheet?.render(); });
window.addEventListener('kptu:ties-changed', e => { for (const line of live()) if (line.self !== e.detail?.from) line.reload(); });
window.addEventListener('kptu:calendar-changed', e => { staleEvents(e.detail?.id); for (const line of live()) line.retitle(); }); // 이 앱에서 일정을 저장·삭제함
let similarModule = null; // link-similar.js — 처음 누를 때 부른다
const opening = new Set(); // 누른 뒤 아직 열리지 않은 줄
let folded = false; // 접힘 기억(이 화면 메모리만)
window.addEventListener('kptu:session-changed', () => { folded = false; });

/**
 * opts: {me:{type,ref}, title, noteLinks()=>app_record_links 줄|null, from:{kind,id,back}, onState(keys, settled),
 *        newNote:{create(title)=>저장한 노트, open(saved)} — 고르기 창 [＋ 새 노트 만들어 잇기](없으면 그 단추 없음)}
 * links = 그 기록을 읽을 때 함께 받은 app_record_links 줄(첫 읽기에만). reuse = 읽어 둔 줄이 있으면 다시 읽지 않는다(뒤로 온 것).
 * 같은 끝점으로 다시 부르면 줄만 다시 맞춘다(읽지 않음).
 */
export function mountLinkLine(host, opts) {
  if (!host) return null;
  live();
  const was = mounted.get(host);
  if (was && was.id === linkKey(opts.me) && host.firstElementChild) { was.update(opts); return was; }
  was?.detach();
  const inst = createLine(host, opts);
  mounted.set(host, inst);
  return inst;
}
export function detachLinkLine(host) { const was = mounted.get(host); was?.detach(); mounted.delete(host); if (host) { host.removeAttribute('data-link-wait'); host.replaceChildren(); host.hidden = true; } }

function createLine(host, first) {
  let opts = first, alive = true, run = 0, settled = false, failed = false, titled = false, drawn = '';
  const me = first.me, id = linkKey(me);
  let data = cache.get(id) || null;
  const self = {id};
  const hidden = new Set();
  host.hidden = false;
  host.classList.add('link-box');
  host.innerHTML = `<div class="link-head"><button type="button" class="row-act link-toggle" data-link-toggle aria-expanded="${!folded}"><span>연결</span><span class="link-count" data-link-count></span>${chevHtml(false)}</button><button type="button" class="row-act link-add" data-link-add aria-haspopup="dialog" aria-expanded="false">+ 연결하기</button><button type="button" class="row-act link-add link-find" data-link-similar-open aria-expanded="false" hidden>비슷한 것 찾기</button><button type="button" class="row-act link-add link-gather-open" data-link-gather hidden>모아 보기</button><button type="button" class="row-act link-add link-map-open" data-link-map hidden>지도</button><span class="link-fail" data-link-fail role="status" hidden>연결을 못 읽었어요 <button type="button" class="row-act link-retry" data-link-retry>다시</button></span></div><div class="link-sim" data-link-similar hidden></div><ul class="link-list" data-link-list></ul>`;
  const list = host.querySelector('[data-link-list]'), toggle = host.querySelector('[data-link-toggle]');
  const find = host.querySelector('[data-link-similar-open]');
  let finding = false, similar = null; // 펼친 비슷한 것 칸(link-similar.js)
  const rows = () => dressEvents(merged(me, data, opts.noteLinks?.() || null)).filter(r => !hidden.has(r.key));
  function paint() {
    if (!alive) return;
    const all = rows(), known = settled || !!data;
    host.toggleAttribute('data-link-wait', !known); // 아래 메모 칸은 줄이 선 뒤 제자리에 보인다(link-line.css)
    const count = host.querySelector('[data-link-count]');
    count.textContent = all.length && known ? String(all.length) : '';
    host.classList.toggle('link-none', !all.length);
    toggle.setAttribute('aria-expanded', String(!folded));
    host.querySelector('[data-link-fail]').hidden = !failed;
    for (const b of host.querySelectorAll('[data-link-gather],[data-link-map]')) b.hidden = !(all.length && known && fullNow()); // 모아 보기·지도: 이은 것이 있을 때, 운영자 작업공간에만(이슈 5071)
    find.hidden = !(SIMILAR_KINDS.includes(me.type) && fullNow()); // 비슷한 것 찾기도 운영자 작업공간에만(서버가 같은 확인을 한다)
    similar?.paint();
    list.hidden = folded || !all.length;
    const html = all.map(r => {
      const locked = rowLocked(r), title = rowTitle(r, {locked}), gone = r.state === 'gone' || r.state === 'closed'; // closed = 지워진 일정(✕는 그대로)
      // 밑줄에서 이어 쓴 노트의 그 밑줄 줄(설계 3-3).
      const sub = me.type === 'note' && r.origin === 'continue' && (r.type === 'highlight' || r.type === 'memo') ? '이어 쓴 계기' : kindOf(r.type, r.place)?.sub || '';
      const inner = `${kindTagHtml(r.type, r.place)}<span class="link-title">${esc(title)}</span>${sub ? `<small class="link-sub">${esc(sub)}</small>` : ''}`;
      return `<li class="link-row" data-link-key="${esc(r.key)}" data-link-state="${esc(r.state)}">${gone ? `<span class="link-open link-gone">${inner}</span>` : `<button type="button" class="row-act link-open" data-link-go>${inner}</button>`}<button type="button" class="icon-btn link-x" data-link-x aria-label="${esc(`연결 끊기: ${title}`)}" title="연결 끊기">✕</button></li>`;
    }).join('');
    if (html !== drawn) { drawn = html; list.innerHTML = html; } // 같으면 다시 그리지 않는다(초점 유지)
    opts.onState?.(new Set(all.map(r => r.key)), settled);
    if (settled && !failed && !folded && !titled) { titled = true; void readEventLines(all).then(asked => { if (asked) paint(); }); } // 줄 수·자리는 그대로, 일정 제목만 찬다. 접혀 있으면 펼 때 묻는다
  }
  async function load(given = null) {
    const mine = ++run;
    try {
      const got = await readConnections(me, {noteLinks: opts.noteLinks?.() || null, links: given});
      if (!alive || mine !== run) return;
      data = got; failed = false; cache.set(id, got);
    } catch (e) {
      if (!alive || mine !== run) return;
      if (e?.code === 'TIE_UNSUPPORTED') { host.hidden = true; return; } // 서버가 아직 이 종류를 잇지 못한다: 칸을 두지 않는다(실패 줄 아님)
      failed = true;
    }
    settled = true; titled = false; paint();
  }
  // 저장 뒤: 노트 화면 등 app_record_links를 들고 있는 곳이 다시 읽게 알리고, 이 칸도 다시 읽는다.
  async function changed(touchedLinks) {
    cache.clear(); // 상대 쪽에서 열 때도 옛 줄을 먼저 그리지 않게 모두 비운다
    if (touchedLinks) { window.dispatchEvent(new Event('kptu:basket-links-changed')); await opts.reloadLinks?.().catch(() => {}); }
    if (alive) await load();
    tiesChanged(self); // 아래에 열려 있는 다른 연결 줄도 다시 읽게
  }
  const openRow = (row, trigger) => {
    // 여는 길은 loader-v2.js가 둔 KPTULinkOpen(누를 때 link-open.js를 부름). 여기서 직접 부르면 여는 화면들과 순환 참조가 된다.
    if (opening.has(row.key)) return; // 빠르게 두 번 눌러도 한 번(같은 기록이 열릴 때까지)
    opening.add(row.key);
    void Promise.resolve().then(() => window.KPTULinkOpen(row, {...(opts.from || {}), trigger})).catch(() => notify('기록을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false})).finally(() => opening.delete(row.key));
  };
  const showSimilar = (m, reuse = false) => { similar = m.mountSimilar(host.querySelector('[data-link-similar]'), {me, reuse, connected: () => new Set(rows().map(r => r.key)), add, open: openRow, focusHome: () => find.focus({preventScroll: true})}); find.setAttribute('aria-expanded', 'true'); };
  async function toggleSimilar() {
    if (similar) { similar.close(); similar = null; find.setAttribute('aria-expanded', 'false'); return; }
    if (finding) return;
    finding = true;
    try { similarModule ||= await import('./link-similar.js'); if (alive && !similar) showSimilar(similarModule); }
    catch { notify('찾지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); }
    finally { finding = false; }
  }
  async function add(others) {
    const {done, links} = await addMany(me, others, other => hidden.delete(linkKey(other)));
    if (done) await changed(links);
    return done;
  }
  function cut(row) {
    const all = [row, ...(row.twins || [])], links = all.some(r => r.table === 'links');
    const restoreView = () => { hidden.delete(row.key); paint(); };
    hidden.add(row.key); paint();
    // 누른 ✕·알림 단추가 사라져도 초점은 이 칸에 남긴다(창 안이면 Esc가 계속 먹게).
    const refocus = () => { if (alive && host.isConnected) host.querySelector('[data-link-add]').focus({preventScroll: true}); };
    refocus();
    const failCut = () => { restoreView(); notify('연결을 끊지 못했어요. 다시 눌러 주세요.', {error: true}); };
    if (row.state === 'gone') {
      // 원문이 없는 줄은 끊으면 다시 이을 수 없다 → 되돌리기 시간이 지난 뒤에 보낸다(그 전에 화면을 떠나면 줄은 남는다).
      let sent = false;
      const timer = setTimeout(() => { sent = true; removeConnection(row).then(() => { forget(me); tiesChanged(self); }, failCut); }, NOTICE_DELETE_MS + 500);
      notify('연결을 끊었어요', {label: '연결 끊기', deleted: true, record: false, undo: async () => { if (sent) return false; clearTimeout(timer); restoreView(); refocus(); return true; }});
      return;
    }
    const sending = removeConnection(row).then(async () => { await changed(links); return true; }, () => { failCut(); return false; });
    notify('연결을 끊었어요', {label: '연결 끊기', deleted: true, undo: async () => {
      if (!(await sending)) return false;
      await restoreConnection(me, row);
      hidden.delete(row.key); await changed(links); refocus(); return true;
    }, redo: async () => { hidden.add(row.key); paint(); await removeConnection(rowNow(row.key) || row); await changed(links); return true; }});
  }
  const rowNow = key => dressEvents(merged(me, data, opts.noteLinks?.() || null)).find(r => r.key === key);
  const onClick = e => {
    const t = e.target.closest?.('[data-link-toggle],[data-link-add],[data-link-similar-open],[data-link-gather],[data-link-map],[data-link-retry],[data-link-go],[data-link-x]');
    if (!t || !host.contains(t)) return;
    e.stopPropagation();
    if (t.hasAttribute('data-link-toggle')) { folded = !folded; paint(); return; }
    if (t.hasAttribute('data-link-retry')) { failed = false; paint(); void load(); return; }
    if (t.hasAttribute('data-link-similar-open')) { void toggleSimilar(); return; }
    if (t.matches('[data-link-gather],[data-link-map]')) { const act = t.hasAttribute('data-link-map') ? 'map' : 'gather'; void window.KPTULinkOpen({type: 'ties', act, me, title: opts.title}, {...(opts.from || {}), trigger: t}).catch(() => notify(`${act === 'map' ? '지도' : '모아 보기'}를 열지 못했어요. 다시 눌러 주세요.`, {error: true, record: false})); return; }
    if (t.hasAttribute('data-link-add')) { void openPicker(t, {me, title: opts.title, connected: new Set(rows().map(r => r.key)), add, newNote: opts.newNote}); return; }
    const row = rowNow(t.closest('[data-link-key]')?.dataset.linkKey);
    if (!row) return;
    if (t.hasAttribute('data-link-x')) { cut(row); return; }
    if (rowLocked(row)) { window.KPTUFeatureLock?.askHere?.({title: lockedTitle(lockType(row)), from: t}); return; }
    openRow(row, t);
  };
  host.addEventListener('click', onClick);
  if (!fullNow()) void fullKnown().then(on => { if (on && alive) paint(); }); // 기능 목록을 늦게 받으면 [모아 보기]만 그때 보인다(줄 수·자리는 그대로)
  if (first.reuse && data) settled = true; // 뒤로 와서 다시 그리는 것: 잇기·끊기가 있었으면 읽어 둔 것이 비워져 있다(changed)
  if (first.reuse && similarModule?.keptSimilar(id)) showSimilar(similarModule, true); // 비슷한 기록을 열어 보고 뒤로 온 것: 칸이 펼쳐진 그대로
  paint();
  if (!settled) void load(first.links);
  return {
    id, self,
    update(next) { opts = next; paint(); },
    repaint() { drawn = ''; paint(); },
    reload() { void load(); },
    retitle() { titled = false; paint(); },
    detach() { alive = false; similar?.detach(); host.removeEventListener('click', onClick); },
  };
}

// 여러 개 잇기 + 알림 한 줄(연결 줄·밑줄 메뉴·메모 메뉴가 함께 쓴다).
async function addMany(me, others, each) {
  let done = 0, lost = 0, links = false, problem = null;
  for (const other of others) {
    try { const r = await addConnection(me, other); done++; links ||= r.table === 'links'; each?.(other); }
    catch (e) { problem = e; lost++; }
  }
  if (problem) notify(done ? `${done}개 연결했어요 · ${lost}개는 못 했어요` : linkErrorText(problem), {error: true});
  else if (done) notify(done > 1 ? `${done}개 연결했어요` : '연결했어요', {record: false});
  return {done, links};
}
// 연결 줄이 없는 곳(밑줄·메모 메뉴)의 [연결하기]: 이미 이은 것을 읽은 뒤 같은 고르기 창.
export async function openLinkPickerFor(trigger, {me, title = '', newNote = null}) {
  let connected = new Set();
  try { connected = new Set(merged(me, await readConnections(me)).map(r => r.key)); }
  catch { /* 못 읽어도 고를 수 있다(이미 이은 짝은 서버가 그대로 둔다) */ }
  await openPicker(trigger, {me, title, connected, newNote, add: async others => { const {done} = await addMany(me, others); if (done) tiesChanged(); return done; }});
}

// ── 고르기 창(choice-sheet.js 모양): 찾기 칸 + 종류 칩 + 여러 개 고르기 → [연결하기] ──
let sheet = null, pick = null;
const ALL = '';
function ensureSheet() {
  if (sheet) return sheet;
  sheet = createChoiceSheet({id: 'linkPickSheet', titleId: 'linkPickTitle', historyKey: 'kptuLinkPick', saveLabel: '연결하기',
    canOpen: () => !!window.KPTURuntime?.context?.read?.()?.user?.id,
    choices: async () => { pick.found = await readCandidates(); },
    // 꽉 채워 받은 종류는 서버에서 이어 찾아 더한다.
    more: (_kind, q) => {
      const p = pick, types = (p.chip ? [p.chip] : pickKinds()).filter(t => p.found?.capped.has(t));
      return types.length ? async () => {
        const got = await readCandidates({find: q, types});
        for (const t of types) { const had = new Set(p.found[t].map(linkKey)); p.found[t] = [...p.found[t], ...got[t].filter(x => !had.has(linkKey(x)))]; }
        if (types.some(t => got.failed.includes(t))) throw new Error('find');
      } : null;
    },
    onError: () => notify('선택할 목록을 읽지 못했어요. 다시 눌러 주세요.', {error: true, record: false}),
    render: () => view(),
    multi: () => ({pressed: v => pick.chosen.has(v), label: `${pick.chosen.size}개 선택`}),
    onSelect: (_kind, v) => { if (!pick.chosen.delete(v)) pick.chosen.add(v); },
    onCommit: () => {
      const items = PICK_KINDS.flatMap(t => pick.found?.[t] || []).filter(x => pick.chosen.has(linkKey(x)));
      if (items.length) void pick.add(items);
    }});
  document.getElementById('linkPickSheet').addEventListener('click', e => {
    const chip = e.target.closest?.('[data-link-chip]');
    if (chip) { pick.chip = chip.dataset.linkChip; sheet.render(); return; }
    if (e.target.closest?.('[data-link-new]')) { const p = pick; void sheet.close().then(() => createAndLink(p)); }
  });
  return sheet;
}
// 만들었는데 잇기가 실패한 노트는 다음에 그것으로 다시 잇는다(누를 때마다 빈 노트가 생기지 않게).
const unlinked = new Map(); // 끝점 열쇠 → 저장한 노트
window.addEventListener('kptu:session-changed', () => unlinked.clear());
async function createAndLink(p) {
  const at = linkKey(p.me);
  try {
    let saved = unlinked.get(at);
    if (saved && p.found?.note && !p.found.failed.includes('note') && !p.found.note.some(n => n.ref === saved.id)) saved = null; // 그사이 지운 노트
    saved ||= await p.newNote.create(p.me.type === 'note' ? '새 노트' : p.title);
    if (!saved?.id) return;
    unlinked.set(at, saved);
    if (await p.add([{type: 'note', ref: saved.id}])) { unlinked.delete(at); p.newNote.open(saved); }
  } catch { notify('새 노트를 만들지 못했어요. 다시 눌러 주세요.', {error: true}); }
}
function view() {
  const kinds = pickKinds().filter(t => t !== 'event' || pick.me.type !== 'event'); // 일정끼리는 잇지 않는다(서버)
  const chips = [[ALL, '전체'], ...kinds.map(t => [t, LINK_KINDS[t].name])];
  const types = pick.chip ? [pick.chip] : kinds;
  const self = linkKey(pick.me);
  const items = types.flatMap(t => pick.found?.[t] || []).filter(x => linkKey(x) !== self && !rowLocked(x)).map(x => {
    const key = linkKey(x), inner = `${kindTagHtml(x.type)}<span class="home-choice-name">${esc(x.title)}</span>`;
    return pick.connected.has(key)
      ? `<div class="home-choice-row link-pick-row link-pick-done" data-sheet-item data-link-done="${esc(key)}">${inner}<small>연결됨</small></div>`
      : orgRow({id: key, name: x.title}, pick.chosen.has(key), esc, {lead: kindTagHtml(x.type)});
  }).join('');
  const lost = types.some(t => pick.found?.failed.includes(t) && (t !== 'event' || pick.chip === 'event')); // Google을 안 이은 사람에게 '전체'에서 알리지 않는다
  return {title: '연결하기', search: '찾기', searchAlways: true,
    html: `<div class="link-chips" role="group" aria-label="종류">${chips.map(([v, label]) => `<button type="button" class="ds-chip link-chip" data-link-chip="${v}" aria-pressed="${pick.chip === v}">${esc(label)}</button>`).join('')}</div>${pick.chip === 'note' && pick.newNote ? '<button type="button" class="row-act link-new" data-link-new>＋ 새 노트 만들어 잇기</button>' : ''}${lost ? '<p class="link-pick-lost" role="status">일부 목록을 읽지 못했어요.</p>' : ''}<div class="link-pick-list">${items || (lost ? '' : emptyHtml('맞는 항목 없음'))}</div>`};
}
async function openPicker(trigger, {me, title, connected, add, newNote}) {
  ensureSheet();
  pick = {me, title, connected, add, newNote: newNote || null, chip: ALL, chosen: new Set(), found: null};
  await sheet.open('link', trigger);
}
