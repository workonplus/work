// LINK-서로연결 1단계 화면(요청 4325, 설계 3-2·3-3·3-5): 공용 '연결' 줄 — 기록 맨 아래 접는 줄 `연결 N  + 연결하기`와 고르기 창.
// 이 칸의 그리기 주인은 이 모듈 하나. 노트·사업 보고 창·담당조직 기록 창이 같은 부품을 쓴다.
//  - 머리 줄은 붙는 즉시 최종 모양(늦게 끼어들지 않음), 줄은 읽은 뒤 한 번에. 읽기 실패는 이 칸 한 줄로만(본문은 그대로).
//  - 줄 누르기 = 그 기록(link-open.js). ✕ = 끊기 + 5초 [되돌리기]. 원문이 영구 삭제된 회색 줄은 되돌리기 시간이 지난 뒤에 실제로 지운다(11-4).
import {LINK_KINDS, kindTagHtml} from './link-kinds.mjs';
import {linkKey, rowTitle, linkErrorText} from './link-model.mjs';
import {cache, readConnections, merged, addConnection, removeConnection, restoreConnection, readCandidates, rowLocked, PICK_KINDS, forget} from './link-store.js';
import {createChoiceSheet, orgRow} from './choice-sheet.js';
import {notify, NOTICE_DELETE_MS} from './small-notice.js';
import {chevHtml} from './fold-chevron.mjs';
import {emptyHtml} from './wait-state.js';
import {partStyles} from './part-styles.js';
await partStyles('link-line');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const mounted = new WeakMap();
let folded = false; // 접힘 기억(이 화면 메모리만)
window.addEventListener('kptu:session-changed', () => { folded = false; });

/**
 * opts: {me:{type,ref}, title, noteLinks()=>app_record_links 줄|null, from:{kind,id,back}, onState(keys, settled),
 *        newNote:{create(title)=>저장한 노트, open(saved)} — 고르기 창 [＋ 새 노트 만들어 잇기](없으면 그 단추 없음)}
 * 같은 끝점으로 다시 부르면 줄만 다시 맞춘다(읽지 않음).
 */
export function mountLinkLine(host, opts) {
  if (!host) return null;
  const was = mounted.get(host);
  if (was && was.id === linkKey(opts.me) && host.firstElementChild) { was.update(opts); return was; }
  was?.detach();
  const inst = createLine(host, opts);
  mounted.set(host, inst);
  return inst;
}
// 창을 띄우기 전에 줄을 미리 읽어 둔다(보고 창처럼 아래에 붙은 창은 뒤늦게 줄이 늘면 내용이 통째로 밀린다). 늦거나 실패해도 창은 연다.
export const preloadLinks = me => Promise.race([
  readConnections(me).then(got => { cache.set(linkKey(me), got); }, () => {}),
  new Promise(done => setTimeout(done, 2000)),
]);
export function detachLinkLine(host) { const was = mounted.get(host); was?.detach(); mounted.delete(host); if (host) { host.replaceChildren(); host.hidden = true; } }

function createLine(host, first) {
  let opts = first, alive = true, run = 0, settled = false, failed = false, drawn = '';
  const me = first.me, id = linkKey(me);
  let data = cache.get(id) || null;
  const hidden = new Set();
  host.hidden = false;
  host.classList.add('link-box');
  host.innerHTML = `<div class="link-head"><button type="button" class="row-act link-toggle" data-link-toggle aria-expanded="${!folded}"><span>연결</span><span class="link-count" data-link-count></span>${chevHtml(false)}</button><button type="button" class="row-act link-add" data-link-add aria-haspopup="dialog" aria-expanded="false">+ 연결하기</button><span class="link-fail" data-link-fail role="status" hidden>연결을 못 읽었어요 <button type="button" class="row-act link-retry" data-link-retry>다시</button></span></div><ul class="link-list" data-link-list></ul>`;
  const list = host.querySelector('[data-link-list]'), toggle = host.querySelector('[data-link-toggle]');
  const rows = () => merged(me, data, opts.noteLinks?.() || null).filter(r => !hidden.has(r.key));
  function paint() {
    if (!alive) return;
    const all = rows(), known = settled || !!data;
    const count = host.querySelector('[data-link-count]');
    count.textContent = all.length && known ? String(all.length) : '';
    host.classList.toggle('link-none', !all.length);
    toggle.setAttribute('aria-expanded', String(!folded));
    host.querySelector('[data-link-fail]').hidden = !failed;
    list.hidden = folded || !all.length;
    const html = all.map(r => {
      const locked = rowLocked(r), title = rowTitle(r, {locked}), gone = r.state === 'gone' || r.state === 'closed'; // closed = 못 읽는 일정(✕는 그대로)
      // 밑줄에서 이어 쓴 노트의 그 밑줄 줄(설계 3-3).
      const sub = me.type === 'note' && r.origin === 'continue' && (r.type === 'highlight' || r.type === 'memo') ? '이어 쓴 계기' : LINK_KINDS[r.type]?.sub || '';
      const inner = `${kindTagHtml(r.type)}<span class="link-title">${esc(title)}</span>${sub ? `<small class="link-sub">${esc(sub)}</small>` : ''}`;
      return `<li class="link-row" data-link-key="${esc(r.key)}" data-link-state="${esc(r.state)}">${gone ? `<span class="link-open link-gone">${inner}</span>` : `<button type="button" class="row-act link-open" data-link-go>${inner}</button>`}<button type="button" class="icon-btn link-x" data-link-x aria-label="${esc(`연결 끊기: ${title}`)}" title="연결 끊기">✕</button></li>`;
    }).join('');
    if (html !== drawn) { drawn = html; list.innerHTML = html; } // 같으면 다시 그리지 않는다(초점 유지)
    opts.onState?.(new Set(all.map(r => r.key)), settled);
  }
  async function load() {
    const mine = ++run;
    try {
      const got = await readConnections(me, {noteLinks: opts.noteLinks?.() || null});
      if (!alive || mine !== run) return;
      data = got; failed = false; cache.set(id, got);
    } catch {
      if (!alive || mine !== run) return;
      failed = true;
    }
    settled = true; paint();
  }
  // 저장 뒤: 노트 화면 등 app_record_links를 들고 있는 곳이 다시 읽게 알리고, 이 칸도 다시 읽는다.
  async function changed(touchedLinks) {
    forget(me);
    if (touchedLinks) { window.dispatchEvent(new Event('kptu:basket-links-changed')); await opts.reloadLinks?.().catch(() => {}); }
    if (alive) await load();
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
    host.querySelector('[data-link-add]').focus({preventScroll: true});
    const failCut = () => { restoreView(); notify('연결을 끊지 못했어요. 다시 눌러 주세요.', {error: true}); };
    if (row.state === 'gone') {
      // 원문이 없는 줄은 끊으면 다시 이을 수 없다 → 되돌리기 시간이 지난 뒤에 보낸다(그 전에 화면을 떠나면 줄은 남는다).
      let sent = false;
      const timer = setTimeout(() => { sent = true; removeConnection(row).then(() => forget(me), failCut); }, NOTICE_DELETE_MS + 500);
      notify('연결을 끊었어요', {label: '연결 끊기', deleted: true, record: false, undo: async () => { if (sent) return false; clearTimeout(timer); restoreView(); return true; }});
      return;
    }
    const sending = removeConnection(row).then(async () => { await changed(links); return true; }, () => { failCut(); return false; });
    notify('연결을 끊었어요', {label: '연결 끊기', deleted: true, undo: async () => {
      if (!(await sending)) return false;
      await restoreConnection(me, row);
      hidden.delete(row.key); await changed(links); return true;
    }, redo: async () => { hidden.add(row.key); paint(); await removeConnection(rowNow(row.key) || row); await changed(links); return true; }});
  }
  const rowNow = key => merged(me, data, opts.noteLinks?.() || null).find(r => r.key === key);
  const onClick = e => {
    const t = e.target.closest?.('[data-link-toggle],[data-link-add],[data-link-retry],[data-link-go],[data-link-x]');
    if (!t || !host.contains(t)) return;
    e.stopPropagation();
    if (t.hasAttribute('data-link-toggle')) { folded = !folded; paint(); return; }
    if (t.hasAttribute('data-link-retry')) { failed = false; paint(); void load(); return; }
    if (t.hasAttribute('data-link-add')) { void openPicker(t, {me, title: opts.title, connected: new Set(rows().map(r => r.key)), add, newNote: opts.newNote}); return; }
    const row = rowNow(t.closest('[data-link-key]')?.dataset.linkKey);
    if (!row) return;
    if (t.hasAttribute('data-link-x')) { cut(row); return; }
    if (rowLocked(row)) { window.KPTUFeatureLock?.askHere?.({title: '노트 잠김', from: t}); return; }
    const from = {...(opts.from || {}), trigger: t};
    // 여는 길은 loader-v2.js가 둔 KPTULinkOpen(누를 때 link-open.js를 부름). 여기서 직접 부르면 여는 화면들과 순환 참조가 된다.
    void Promise.resolve().then(() => window.KPTULinkOpen(row, from)).catch(() => notify('기록을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}));
  };
  host.addEventListener('click', onClick);
  const onLock = () => { drawn = ''; paint(); };
  window.addEventListener('kptu:feature-lock-changed', onLock);
  paint();
  void load();
  return {
    id,
    update(next) { opts = next; paint(); },
    detach() { alive = false; host.removeEventListener('click', onClick); window.removeEventListener('kptu:feature-lock-changed', onLock); },
  };
}

// 여러 개 잇기 + 알림 한 줄(연결 줄·밑줄 메뉴가 함께 쓴다).
async function addMany(me, others, each) {
  let done = 0, links = false, problem = null;
  for (const other of others) {
    try { const r = await addConnection(me, other); done++; links ||= r.table === 'links'; each?.(other); }
    catch (e) { problem = e; }
  }
  if (problem) notify(linkErrorText(problem), {error: true});
  else if (done) notify(done > 1 ? `${done}개 연결했어요` : '연결했어요', {record: false});
  return {done, links};
}
// 연결 줄이 없는 곳(밑줄·메모 메뉴)의 [연결하기]: 이미 이은 것을 읽은 뒤 같은 고르기 창.
export async function openLinkPickerFor(trigger, {me, title = '', newNote = null}) {
  let connected = new Set();
  try { connected = new Set(merged(me, await readConnections(me)).map(r => r.key)); }
  catch { /* 못 읽어도 고를 수 있다(이미 이은 짝은 서버가 그대로 둔다) */ }
  await openPicker(trigger, {me, title, connected, add: async others => (await addMany(me, others)).done, newNote});
}

// ── 고르기 창(choice-sheet.js 모양): 찾기 칸 + 종류 칩 + 여러 개 고르기 → [연결하기] ──
let sheet = null, pick = null;
const ALL = '';
function ensureSheet() {
  if (sheet) return sheet;
  sheet = createChoiceSheet({id: 'linkPickSheet', titleId: 'linkPickTitle', historyKey: 'kptuLinkPick', saveLabel: '연결하기',
    canOpen: () => !!window.KPTURuntime?.context?.read?.()?.user?.id,
    choices: async () => { pick.found = await readCandidates(); },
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
async function createAndLink(p) {
  try {
    const saved = await p.newNote.create(p.title);
    if (saved?.id && await p.add([{type: 'note', ref: saved.id}])) p.newNote.open(saved);
  } catch { notify('새 노트를 만들지 못했어요. 다시 눌러 주세요.', {error: true}); }
}
function view() {
  const chips = [[ALL, '전체'], ...(pick.me.type === 'event' ? PICK_KINDS.filter(t => t !== 'event') : PICK_KINDS).map(t => [t, LINK_KINDS[t].name])];
  const kinds = pick.me.type === 'event' ? PICK_KINDS.filter(t => t !== 'event') : PICK_KINDS; // 일정끼리는 잇지 않는다(서버)
  const types = pick.chip ? [pick.chip] : kinds;
  const self = linkKey(pick.me);
  const items = types.flatMap(t => pick.found?.[t] || []).filter(x => linkKey(x) !== self).map(x => {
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
