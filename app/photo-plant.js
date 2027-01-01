// PLANTPICK(요청 4187, 사용자 2026-12-20 '사진을 보다가 특정 식물에 넣는 거 가능한가'): 사진 화면 [식물에 넣기] — 식물 고르는 판 하나와 넣기·되돌리기.
// 사진 크게 보기 [공유]·고르기 아래 줄 [공유]·사진 메뉴가 같은 openPlantPick을 부른다. 계산은 photo-plant-model.mjs, 서버 길은 photo-plant-data.js.
// 식물 목록·새 식물은 생활 › 식물이 쓰는 길(life-plants-data.js) 그대로. 한 번에 한 식물, 새 식물의 구분은 사람이 고른다(미리 골라 두지 않음).
// 판은 공용 bottom-sheet(뒤로가기·Esc·바깥 = 판만 닫힘). 넣기는 뒤에서 차례로 — 그동안 사진은 보던 자리 그대로 이어 본다.
import {partStyles} from './part-styles.js';
import {openBottomSheet, closeBottomSheet} from './bottom-sheet.js';
import {notify} from './small-notice.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {readPlants, createPlant} from './life-plants-data.js';
import {plantItems, plantProp, newPlantInput, MINE, SEEN, KIND, PAST, pastOf, pastLine} from './life-plants-model.mjs';
import {effectiveProps} from './note-props-model.mjs';
import {noteFolderId, noteLineTitle} from './note-tree.mjs';
import {plantCover, seoulDay} from './note-timeline-model.mjs';
import {markIconHtml} from './note-timeline-icons.mjs';
import {photoElement, ownerScope} from './diary-data.js';
import {requestLifeOpen} from './basket-note-tasks.js';
import {openOnScreen} from './source-open.js';
import {anyMouse} from './input-kind.mjs';
import * as lock from './feature-lock.js';
import {doneText, findPlants, inPlant, recentFirst} from './photo-plant-model.mjs';
import {putPhotos, readPhotoPuts, readPlantNotes, undoPut} from './photo-plant-data.js';
await partStyles('photo-plant');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const changed = new Set(); // 정보 칸처럼 '이 사진이 든 식물'을 보이는 쪽
export const onPlantPhotos = fn => { changed.add(fn); return () => changed.delete(fn); };

// ---------- 이 사진이 든 식물(정보 칸) ----------
// 사진을 넣은 식물 노트만 한 번 읽어 이 접속 동안 메모리에 둔다. 넣기·되돌리기 답으로 그때그때 맞춘다(다시 읽지 않음).
let index = null, reading = null, indexScope = '';
const own = rt => { const now = ownerScope(rt); if (indexScope !== now) { indexScope = now; index = null; reading = null; } return now; };
const keep = note => { if (index && note?.id) index.set(note.id, note); for (const fn of changed) fn(); window.dispatchEvent(new CustomEvent('kptu:plant-photos', {detail: {id: note?.id || null}})); };
export function plantsOfPhoto(item, {rt = window.KPTURuntime, copies = []} = {}) {
  const scope = own(rt);
  if (index) return [...index.values()].filter(n => !lock.noteHidden(n) && inPlant(n, item, copies)).map(n => ({id: n.id, name: noteLineTitle(n)}));
  reading ||= Promise.all([readPlantNotes(rt), lock.ready()]).then(([rows]) => { if (scope === own(rt)) index = new Map(rows.map(n => [n.id, n])); }).finally(() => { reading = null; });
  return reading;
}
export function openPlant(id, rt = window.KPTURuntime) { requestLifeOpen(id, rt); void openOnScreen('plants'); }

// ---------- 넣기(뒤에서 차례로) ----------
let line = Promise.resolve();
function put(job) { const run = line.then(() => send(job)); line = run.catch(() => {}); return run; }
// share(PLANTSHARE, 폰 공유로 받은 사진): {take() → {items, note}, ms, failMs}. take는 식물을 고른 뒤 한 번만 파일을 받는다.
// 끊겨서 못 넣었으면 [다시]를 오래 남기고, 다시 연결되면 저절로 이어 넣는다(이미 들어간 사진은 다시 올리지 않음).
async function send({id, name, seen, items, rt, fileOf, copiesOf, done, leave, share = null}) {
  const scope = ownerScope(rt), still = () => scope === ownerScope(rt);
  let made = false, note = id, got;
  const retry = list => { void put({id: note, name, seen, items: list, rt, fileOf, copiesOf, done, leave, share}); };
  const failed = (text, list, opts) => {
    let ran = false, box = null;
    const run = () => { window.removeEventListener('online', run); if (ran || !still()) return; ran = true; box?.close(); retry(list); };
    if (share && !navigator.onLine) window.addEventListener('online', run);
    box = notify(text, {...opts, error: true, ...(share ? {ms: share.failMs} : {}), actions: [{label: '다시', run}, ...(opts.actions || [])]});
  };
  notify(`${name}에 넣는 중…`, {ms: 60000, record: false});
  try {
    if (share?.take) { const took = await share.take(); items = took.items; share = {...share, take: null, note: took.note}; }
    if (!note) {
      const {folders} = await readPlants(rt);
      note = (await createPlant(folders, {title: name, place: '', day: '', seen}, rt)).note.id; made = true; // 들인 날은 모르므로 비워 둔다
    }
    got = await putPhotos(note, items, {rt, fileOf, copiesOf});
  } catch (error) {
    if (!still()) return;
    const text = `${name}에 넣지 못했어요`, why = {record: false, note: error?.code || error?.status ? '' : error?.message || ''};
    if (error?.lost) notify(text, {...why, error: true, ms: share?.failMs}); else failed(text, items, why);
    return;
  }
  if (!still()) return;
  const filed = [...got.added, ...got.joined], n = {added: filed.length, dup: got.dup.length, failed: got.failed.length}, look = {label: '식물 보기', run: ({close}) => { close(); leave(); openPlant(note, rt); }};
  if (!n.failed) done();
  if (n.added || made) keep(got.note);
  const blind = filed.filter(a => !a.item.day).length, say = {label: '식물에 넣기', actions: [look], note: [blind ? `${filed.length > 1 ? `${blind}장은 ` : ''}찍은 날 모름 · 오늘 기록에 넣었어요` : '', share?.note].filter(Boolean).join(' · '),
    undo: n.added ? async () => { const back = await undoPut(note, got, {rt, made}); if (back) keep(back); } : null};
  if (n.failed) failed(doneText(name, n), got.failed, say); else notify(doneText(name, n), {...say, ...(share ? {ms: share.ms} : {})});
}

// ---------- 식물 고르는 판 ----------
let openedAt = ''; // 판을 연 화면(아직 첫 화면이 안 정해졌으면 빈 글)
// opts: {items, rt, fileOf, copiesOf, done(다 들어감), leave(사진 화면을 떠나기 전 크게 보기 닫기)}
// share·onPick(폰 공유, share-target.js): 고르면 판이 닫힌 뒤 onPick으로 받는 창을 닫고 넣는다. 안 고르고 닫으면 받는 창이 그대로 남는다.
export function openPlantPick(trigger, {items, rt = window.KPTURuntime, fileOf, copiesOf = () => [], done = () => {}, leave = () => {}, over = false, share = null, onPick = null, onClose = () => {}} = {}) {
  openedAt = window.KPTURouter?.current || '';
  const scope = ownerScope(rt), P = {groups: null, open: false, props: [], locked: 0, seen: null};
  const groups = [MINE, SEEN].map((t, i) => `<button type="button" class="ds-seg-btn" data-pp-group="${i}" aria-pressed="false">${t}</button>`).join('');
  const html = `<div class="bottom-sheet-head lw-form-head"><b>식물에 넣기${items.length > 1 ? ` · 사진 ${items.length}장${over ? '까지' : ''}` : ''}</b><button type="button" class="icon-btn" data-pp-close aria-label="닫기">✕</button></div>`
    + '<input type="search" class="pp-find" data-pp-find placeholder="식물 찾기" aria-label="식물 찾기" autocomplete="off" enterkeyhint="search">'
    + '<div class="pp-new"><button type="button" class="row-act" data-pp-new aria-expanded="false">＋ 새 식물</button></div>'
    + `<form class="lw-form pp-form" data-pp-form hidden><label class="lw-field"><span class="lw-label">이름</span><input type="text" data-pp-name maxlength="200" placeholder="예: 몬스테라" autocomplete="off" enterkeyhint="done"></label>`
    + `<div class="pp-form-row"><span class="ds-seg" role="group" aria-label="구분">${groups}</span><button type="submit" class="primary" data-pp-make disabled>넣기</button></div></form>`
    + `<div class="pp-list" data-pp-list>${waitHtml({rows: 4, h: 56})}</div>`;
  const sheet = openBottomSheet({id: 'photoPlantSheet', className: 'lw-sheet', label: '식물에 넣기', html, trigger, dirty: () => !q('[data-pp-form]').hidden && !!name.value.trim() && name.value.trim() !== find.value.trim(), host: document.querySelector('#appView') || document.body, onClick: click, onClose});
  const q = s => sheet.panel.querySelector(s), list = q('[data-pp-list]'), find = q('[data-pp-find]'), name = q('[data-pp-name]'), make = q('[data-pp-make]');
  const go = job => {
    const shut = sheet.close(), run = () => void put({items, rt, fileOf, copiesOf, done, leave, share, ...job});
    if (onPick) void shut.then(() => { onPick(); run(); }); else run();
  };
  const ready = () => { make.disabled = P.seen === null || !name.value.trim(); };
  function click(b) {
    if (b.matches('[data-pp-close]')) void sheet.leave();
    else if (b.matches('[data-pp-retry]')) void load();
    else if (b.matches('[data-pp-new]')) {
      const on = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(on)); q('[data-pp-form]').hidden = !on;
      if (on) { if (!name.value) name.value = find.value.trim(); ready(); name.focus({preventScroll: true}); }
    } else if (b.dataset.ppGroup) {
      P.seen = b.dataset.ppGroup === '1'; for (const x of sheet.panel.querySelectorAll('[data-pp-group]')) x.setAttribute('aria-pressed', String(x === b)); ready();
    } else if (b.dataset.ppPick) { const n = P.groups.flatMap(g => g.notes).find(x => x.id === b.dataset.ppPick); if (n) go({id: n.id, name: noteLineTitle(n)}); }
  }
  q('[data-pp-form]').addEventListener('submit', e => {
    e.preventDefault(); if (make.disabled) return;
    go({id: null, name: newPlantInput({name: name.value, place: '', day: ''}, seoulDay()).title, seen: P.seen});
  });
  name.addEventListener('input', ready);
  find.addEventListener('input', draw);
  list.addEventListener('click', e => { const d = e.target.closest('summary')?.parentElement; if (d && !find.value.trim()) P.open = !d.open; });
  const kindOf = n => { const p = plantProp(P.props, KIND, 'text'), v = p && n.props?.[p.id]; return typeof v === 'string' ? v : ''; };
  const pics = new Map(); // 찾는 동안 사진을 다시 받지 않는다
  function draw() {
    if (!P.groups) return;
    const shown = P.groups.map(g => ({...g, notes: findPlants(g.notes, find.value, n => `${noteLineTitle(n)} ${kindOf(n)}`)})).filter(g => g.notes.length), any = P.groups.some(g => g.notes.length);
    // 지난 식물은 맨 아래 접힌 묶음(찾는 동안에는 맞은 것이 보이게 펼친다).
    const wrap = (g, body) => (g.past ? `<details class="pp-group" data-pp-past${P.open || find.value.trim() ? ' open' : ''}><summary class="lw-sec">${g.name} ${g.notes.length}</summary>${body}</details>` : `<section class="pp-group" aria-label="${g.name}"><h4 class="lw-sec">${g.name} ${g.notes.length}</h4>${body}</section>`);
    const subOf = (g, n) => (g.past ? pastLine(pastOf(n, P.props)) : kindOf(n));
    list.innerHTML = (shown.length ? shown.map(g => wrap(g, `<div class="lp-merge">${g.notes.map(n => {
      const has = items.every(x => inPlant(n, x, copiesOf(x)));
      return `<div class="pp-item"><button type="button" class="row-act lp-merge-row" data-pp-pick="${esc(n.id)}"><span class="lp-merge-pic pp-pic"></span><span class="lp-merge-text"><b>${esc(noteLineTitle(n))}</b>${has ? '<span>이미 있어요</span>' : subOf(g, n) ? `<span>${esc(subOf(g, n))}</span>` : ''}</span></button></div>`;
    }).join('')}</div>`)).join('') : emptyHtml(any ? '찾는 식물 없음' : '식물이 없어요')) + (P.locked ? `<p class="pp-locked">잠긴 식물 ${P.locked}그루는 빠졌어요</p>` : '');
    for (const g of shown) for (const n of g.notes) {
      const file = plantCover(n), slot = list.querySelector(`[data-pp-pick="${CSS.escape(n.id)}"] .pp-pic`);
      if (!file) { slot.innerHTML = markIconHtml('sprout', 'lw-ico'); continue; }
      if (!pics.has(n.id)) pics.set(n.id, photoElement({id: n.id}, file, 'small', {label: '', rt, link: false, retry: false, keep: true}));
      slot.append(pics.get(n.id));
    }
  }
  async function load() {
    list.innerHTML = waitHtml({rows: 4, h: 56});
    try {
      const [got, puts] = await Promise.all([readPlants(rt), readPhotoPuts(rt), lock.ready()]);
      if (!sheet.panel.isConnected || scope !== ownerScope(rt)) return;
      const at = {rootId: got.root?.id, folders: got.folders, notes: got.notes, folderOf: n => noteFolderId(n, got.folders)}, of = (seen, past = null) => (got.root ? plantItems({...at, seen, past}) : []);
      const open = rows => recentFirst(rows.filter(n => !lock.noteHidden(n)), puts);
      P.props = got.root ? effectiveProps(got.root.id, got.folders) : [];
      P.locked = of(null).filter(n => lock.noteHidden(n)).length;
      P.groups = [{name: MINE, notes: open(of(false, false))}, {name: SEEN, notes: open(of(true))}, {name: PAST, notes: open(of(false, true)), past: true}];
      draw();
    } catch { if (sheet.panel.isConnected) list.innerHTML = failHtml({retry: 'data-pp-retry'}); }
  }
  void load();
  if (anyMouse()) find.focus({preventScroll: true});
  return sheet;
}
// 다른 화면으로 옮겼을 때만 판을 닫는다. 앱이 켜지며 같은 화면을 다시 알리는 일(폰 공유로 막 열었을 때)에는 닫지 않는다 — 전에는 누르자마자 판이 사라지는 때가 있었다(요청 4187번).
window.addEventListener('kptu:view-changed', e => {
  const view = e.detail?.view;
  if (!document.querySelector('#photoPlantSheet')) return;
  if (!openedAt) openedAt = view; else if (view !== openedAt) void closeBottomSheet({focus: false});
});
// 식물 화면의 '이 식물 같은 사진'에서 넣거나 되돌리면 정보 칸 '식물' 줄도 다음에 다시 읽는다(PLANTFIND ②).
window.addEventListener('kptu:plant-photos', e => { if (e.detail?.reread) { index = null; reading = null; } });
