// TRASH-조직기록 ②(이슈 3636번): 앱 서버 휴지통 칸 하나의 공용 부품 — 목록 읽기·줄 그리기·되살리기·영구 삭제·[휴지통 비우기]·고르기 막대·폰 밀기·
// PC 우클릭 [휴지통 비우기](C15 공용 길 'kptu:trash-empty'). 노트 휴지통(note-trash.js)에서 그대로 옮겨 왔고, 조직 기록 휴지통(org-record-trash.js)이 같은 부품을 쓴다.
// 줄 모양은 공용 trash-row.js(시안 '마'), 서버 길은 app_trash_list / app_trash_restore / app_trash_purge(종류 kind) 뿐이다(trash-rpc.js).
// 그리기 자리(나무 줄·머리·폰 상자 등)는 부르는 화면이 정하고, 이 부품은 목록 HTML과 동작만 맡는다. 상태는 화면 메모리만(기기 저장 없음).
import {readTrashKind, restoreFromTrashKind, purgeFromTrashKind, purgeDocuments, PURGE_CHUNK} from './trash-rpc.js';
import {DOCUMENT_TRASH_KIND, TRASH_STATE, TRASH_TEXT, purgeConfirmText} from './project-trash-model.mjs';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {formatSeoulTime} from './meeting-time.js';
import {askConfirm, notify} from './small-notice.js';
import {bindRowSwipe} from './row-swipe.js';
import {askNoteLock} from './source-lock.js';
import {trashRowHtml, trashListOpen, trashPickHeadHtml, trashPickBarHtml, bindTrashPick} from './trash-row.js';

export const TRASH_EMPTY_TEXT = '휴지통 비어 있음';
export const TRASH_EMPTY_LABEL = '휴지통 비우기';
export const trashAutoHtml = () => `<p class="tr-auto" data-tr-auto>${TRASH_TEXT.AUTO_PURGE}</p>`;
export const deletedDay = value => { const d = new Date(value || ''); return Number.isNaN(d.getTime()) ? '' : formatSeoulTime(d, {year:'numeric', month:'numeric', day:'numeric'}); };

// box: 줄이 들어 있는 상자(여러 번 다시 그려도 상자는 그대로). kind: 서버 휴지통 종류. pickRows(rows): 이 칸에 보일 줄만(가장 최근이 위).
// unit: 글 속 이름('노트'·'기록'). listLabel: 목록 읽기 이름. restoredMsg: 되살린 뒤 알림. emptyKey: C15 우클릭 이름(부르는 화면이 data-ctx-trash로 붙임).
// rowName(r)·rowWhen(r): 줄 이름·날짜 글. canRestore(r): 되살릴 수 있는 줄인가(아니면 그림 단추가 꺼지고 restoreHint).
// locked(r): 지금 잠겨 가려야 하는 줄인가(그릴 때마다 묻는다) — '잠김'만 보이고 고르기·되살리기·영구 삭제·비우기에서 빠진다.
// onChange(): 다시 그려 달라. onRestored(ids): 되살린 줄이 원래 화면에 돌아가게(그 화면 다시 읽기). scope(): 지금 작업공간(늦게 온 답이 다른 화면을 바꾸지 않게).
export function createTrashBox({box, kind, pickRows = rows => rows, unit, listLabel, restoredMsg, emptyKey, layer = 'trash-pick',
  rowName = r => r.name, rowWhen = r => deletedDay(r.deleted_at), restoreHint = () => '', locked = () => false,
  rt = globalThis.window?.KPTURuntime, onChange = () => {}, onRestored = () => {}, scope = () => ''} = {}) {
  let state = TRASH_STATE.UNKNOWN, rows = null, busy = false, seq = 0;
  const pick = box ? bindTrashPick(box, {order:() => open().map(r => r.id), onChange:() => onChange(), layer, enabled:() => !busy}) : null;
  const open = () => (rows || []).filter(r => !locked(r));
  const picking = () => !!pick?.select.active;
  async function load() {
    const run = ++seq, owner = scope();
    const r = await readTrashKind(kind, rt);
    if (run !== seq || owner !== scope()) return;
    state = r.state; rows = state === TRASH_STATE.READY ? pickRows(r.rows) : state === TRASH_STATE.MISSING ? [] : null;
  }
  const count = () => (state === TRASH_STATE.READY && rows ? rows.length : null);
  const rowHtml = r => { if (locked(r)) return trashRowHtml({id:r.id, whenText:rowWhen(r), whenIso:r.deleted_at || '', picking:picking(), locked:true}); const hint = restoreHint(r); return trashRowHtml({id:r.id, name:rowName(r), whenText:hint || rowWhen(r), whenIso:r.deleted_at || '', busy, picking:picking(), picked:!!pick?.select.has(r.id), restoreHint:hint}); };
  // '휴지통 비우기': 이 칸에 보이는 줄 전부를 영구 삭제(머리줄 오른쪽 작은 빨간 글자). 서버 길은 줄마다 쓰는 app_trash_purge 그대로.
  const emptyBtnHtml = (cls = '') => `<button type="button" class="row-act nxt-q nxt-empty ${cls}" data-nxt-empty-all${busy || picking() ? ' disabled' : ''}>${TRASH_EMPTY_LABEL}</button>`;
  // TRH1(이슈 4206번): [휴지통 비우기]는 늘 머리 줄('휴지통 N') 오른쪽 끝에 둔다 — 따로 한 줄을 쓰지 않는다. 모든 휴지통 칸(노트 PC·폰, 조직 기록 창)이
  // 이 한 곳으로 머리 단추를 받는다. 비울 줄이 없거나(못 읽음·0개) 고르는 중이면 없음(고르기 머리 [모두 고르기]·[취소]가 그 자리).
  const headActHtml = (cls = '') => (open().length && !picking() ? emptyBtnHtml(`tr-empty-head ${cls}`.trim()) : '');
  // 머리 아래 작은 회색 한 줄 '30일 지나면 저절로 삭제돼요'(trash-standard 3-2절) — 모든 앱 서버 휴지통 칸이 이 한 곳에서 그린다.
  // 기다리는 동안에도 같은 자리에 두어 목록이 온 뒤 자리가 밀리지 않게 한다. 서버에 휴지통이 없거나(준비 중) 못 읽었으면 없음.
  function listHtml() {
    if (state === TRASH_STATE.FAILED) return failHtml({retry:'data-nxt-retry', text:TRASH_TEXT.LOAD_FAILED});
    if (state === TRASH_STATE.MISSING) return emptyHtml(TRASH_TEXT.PREPARING);
    if (!rows) return `${trashAutoHtml()}${waitHtml({rows:3, h:36})}`;
    if (!rows.length) return `${trashAutoHtml()}${emptyHtml(TRASH_EMPTY_TEXT, {attrs:'data-nxt-empty'})}`;
    const on = picking(), n = pick.select.size;
    return `${trashAutoHtml()}${on ? trashPickHeadHtml({total:open().length, picked:n}) : ''}${trashListOpen(listLabel, on)}${rows.map(rowHtml).join('')}</div>${on ? trashPickBarHtml({picked:n, busy}) : ''}`;
  }
  // 다시 그리기 전에 고르기를 지금 줄에 맞춘다(사라진 줄은 빼고, 남은 게 없으면 고르기 끝).
  function prunePick() { if (pick?.select.active) { pick.select.prune(new Set(open().map(r => r.id))); if (!pick.select.size) pick.select.stop(); } }
  const rowOf = id => open().find(r => r.id === id) || null;
  const drop = id => { rows = (rows || []).filter(x => x.id !== id); };
  async function restore(id, anchor) {
    const row = rowOf(id); if (!row || busy || restoreHint(row)) return;
    busy = true; onChange();
    const owner = scope();
    let r;
    try { r = await restoreFromTrashKind(kind, id, rt); } finally { busy = false; }
    if (owner !== scope()) return;
    notify(r.ok ? restoredMsg : r.message, {error:!r.ok, record:false});
    if (r.ok) { drop(id); onRestored([id]); }
    onChange();
    void load().then(onChange);
    anchor?.isConnected && anchor.focus?.({preventScroll:true});
  }
  async function purge(id, anchor) {
    const row = rowOf(id); if (!row || busy) return;
    const [ask, ...rest] = purgeConfirmText(row).split('\n');
    if (!(await askConfirm(anchor, {text:ask, note:rest.join(' '), ok:'영구 삭제', danger:true})) || busy || !rowOf(id)) return;
    busy = true; onChange();
    const owner = scope();
    let r;
    try { r = await purgeFromTrashKind(kind, id, rt); } finally { busy = false; }
    if (owner !== scope()) return;
    notify(r.ok ? TRASH_TEXT.PURGED : r.message, {error:!r.ok, record:false});
    if (r.ok) drop(id);
    onChange();
    void load().then(onChange);
  }
  // 여럿을 차례로(줄마다 쓰는 서버 길 그대로, 서버가 줄마다 그 사람 휴지통의 것인지 다시 확인). 처음 실패에서 멈춘다.
  async function each(ids, call) {
    busy = true; onChange();
    const owner = scope();
    let done = 0, fail = '';
    try {
      for (const id of ids) {
        const r = await call(kind, id, rt);
        if (!r.ok) { fail = r.message; break; }
        done++;
        if (owner === scope()) drop(id);
      }
    } finally { busy = false; }
    return {done, fail, current:owner === scope()};
  }
  // 여럿 영구 삭제: 업무 자료는 서버가 여럿을 한 요청에 지우므로 묶어서, 나머지 종류는 줄마다.
  async function eachPurge(ids) {
    if (kind !== DOCUMENT_TRASH_KIND) return each(ids, purgeFromTrashKind);
    busy = true; onChange();
    const owner = scope();
    let done = 0, fail = '';
    try {
      for (let i = 0; i < ids.length && !fail; i += PURGE_CHUNK) {
        const r = await purgeDocuments(ids.slice(i, i + PURGE_CHUNK), rt);
        done += r.done.length; fail = r.message;
        if (owner === scope()) { r.done.forEach(drop); onChange(); }
      }
    } finally { busy = false; }
    return {done, fail, current:owner === scope()};
  }
  // 비우기: 되돌릴 수 없다는 확인을 거친 뒤에만, 지금 보이는 줄을 하나씩 영구 삭제한다.
  async function purgeAll(anchor) {
    const all = open(); if (busy || !all.length) return;
    const ids = all.map(r => r.id), n = ids.length;
    if (!(await askConfirm(anchor, {text:`휴지통의 ${unit} ${n}개를 영구 삭제할까요?`, note:'삭제하면 되돌릴 수 없어요.', ok:'영구 삭제', danger:true})) || busy) return;
    const {done, fail, current} = await eachPurge(ids);
    if (!current) return;
    notify(fail ? `${done}개를 영구 삭제했어요. ${fail}` : `${unit} ${done}개를 영구 삭제했어요.`, {error:!!fail, record:false});
    onChange();
    void load().then(onChange);
  }
  // 고르기 막대: 고른 줄을 한 개씩 되살리거나 영구 삭제한다. 끝나면 고르기를 끝낸다.
  async function bulkRestore() {
    const ids = pick.ids().filter(id => { const r = rowOf(id); return r && !restoreHint(r); }); if (busy || !ids.length) return;
    const {done, fail, current} = await each(ids, restoreFromTrashKind);
    if (!current) return;
    pick.select.stop();
    notify(fail ? `${done}개를 되살렸어요. ${fail}` : `${unit} ${done}개를 되살렸어요.`, {error:!!fail, record:false});
    if (done) onRestored(ids.slice(0, done));
    onChange();
    void load().then(onChange);
  }
  async function bulkPurge(anchor) {
    const ids = pick.ids(); if (busy || !ids.length) return;
    if (!(await askConfirm(anchor, {text:`선택한 ${unit} ${ids.length}개를 영구 삭제할까요?`, note:'삭제하면 되돌릴 수 없어요.', ok:'영구 삭제', danger:true})) || busy) return;
    const {done, fail, current} = await eachPurge(ids);
    if (!current) return;
    pick.select.stop();
    notify(fail ? `${done}개를 영구 삭제했어요. ${fail}` : `${unit} ${done}개를 영구 삭제했어요.`, {error:!!fail, record:false});
    onChange();
    void load().then(onChange);
  }
  // 폰 줄 밀기(왼쪽): [되살리기][영구 삭제]. 칸만 열고 누를 때만 한다(다른 휴지통 줄과 같은 공용 부품). 고르기 중에는 밀기를 끈다.
  if (box) bindRowSwipe(box, {row:'[data-tr-row]', enabled:() => !busy && !picking(),
    actions:el => { const r = rowOf(el.dataset.trRow); return {start:null, end:[r && restoreHint(r) ? null : {key:'restore', label:'되살리기', tone:'info', icon:'undo'}, {key:'purge', label:'영구 삭제', tone:'danger', icon:'trash'}].filter(Boolean)}; },
    run:(key, el) => { const id = el.dataset.trRow; if (key === 'restore') void restore(id, el); else if (key === 'purge') void purge(id, el); }});
  // C15 휴지통 우클릭 [휴지통 비우기]: 머리 [휴지통 비우기]와 같은 길(purgeAll — 되돌릴 수 없다는 확인 한 번).
  // 아직 목록을 못 읽었으면 한 번 읽은 뒤. 비어 있으면 한 줄 알림만.
  if (emptyKey) document.addEventListener('kptu:trash-empty', async e => {
    if (e.detail?.key !== emptyKey || !box?.isConnected || busy) return;
    const anchor = e.detail.anchor;
    if (!rows || state !== TRASH_STATE.READY) { await load(); onChange(); }
    if (state === TRASH_STATE.FAILED) { notify(TRASH_TEXT.LOAD_FAILED, {error:true, record:false}); return; }
    if (!rows || !rows.length) { notify(TRASH_EMPTY_TEXT, {record:false}); return; }
    if (!open().length) { askNoteLock(); return; }
    void purgeAll(anchor?.isConnected ? anchor : box);
  });
  box?.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !box.contains(b) || b.disabled) return;
    if (b.matches('[data-nxt-retry]')) { state = TRASH_STATE.UNKNOWN; rows = null; onChange(); void load().then(onChange); return; }
    if (b.matches('[data-nxt-empty-all]')) { void purgeAll(b); return; }
    if (b.matches('[data-tr-bulk-restore]')) { void bulkRestore(); return; }
    if (b.matches('[data-tr-bulk-purge]')) { void bulkPurge(b); return; }
    if (b.matches('[data-tr-restore]')) { void restore(b.dataset.trRestore, b); return; }
    if (b.matches('[data-tr-purge]')) { void purge(b.dataset.trPurge, b); }
  });
  return {load, count, listHtml, emptyBtnHtml, headActHtml, prunePick, picking, state:() => state, rows:() => rows, isBusy:() => busy,
    reset() { seq++; pick?.select.stop(); state = TRASH_STATE.UNKNOWN; rows = null; busy = false; }};
}
