// LINK-서로연결 1단계 화면(요청 4325): 연결을 읽고·잇고·끊는 한 곳. 화면마다 저장 길을 고르지 않는다(설계 4-0).
//  - 노트 ↔ 사업 보고·업무 자료 = app_record_links(기존 표), 그 밖 = app_tie_add·app_ties_read·app_tie_remove(app_record_ties).
//  - 저장은 서버만. 기기에 아무것도 두지 않고, 읽은 줄은 이 화면 메모리에만 잠깐 둔다(다시 열 때 먼저 그리기).
import {memosNow, memoState} from './memo-store.js';
import {sourceLocked} from './source-lock.js';
import {visibleMarks, marksNewsOn} from './note-news-marks-model.mjs';
import {myFeaturesOrNull, featuresNow} from './my-features.js';
import {readNoteFolders} from './note-folders-data.js';
import {splitLife} from './life-folders.mjs';
import {readTieRows, tiesChanged} from './link-ties.js';
import {seoulDateKey} from './meeting-time.js';
import {goneEventError, goneEvent} from './calendar-gone.mjs';
import {askMirrors, mirrorHidden} from './mirror-lock.js';
import {recordLinkPair, rowsFromNoteLinks, rowsFromTies, mergeRows, linkKey, goneCopyHidden, secondRows, secondAsk} from './link-model.mjs';

const rtOf = () => window.KPTURuntime;
const ws = () => rtOf()?.context?.read?.()?.workspace?.id || '';
const enc = encodeURIComponent;
const api = (path, options) => rtOf().api(path, options);
const rpc = (name, body) => api(`/rest/v1/rpc/${name}`, {method: 'POST', body, singleFlight: false});
const list = async path => { const rows = await api(path, {singleFlight: false}); if (!Array.isArray(rows)) throw new Error('unexpected'); return rows; };
const byIds = (table, ids, select, extra = '') => ids.length ? list(`/rest/v1/${table}?workspace_id=eq.${enc(ws())}&id=in.(${[...new Set(ids)].map(enc).join(',')})${extra}&select=${select}`) : Promise.resolve([]);

export const cache = new Map(); // 끝점 열쇠 → 마지막으로 읽은 줄
window.addEventListener('kptu:session-changed', () => { cache.clear(); eventScope(); });
window.addEventListener('kptu:ties-changed', e => { const keep = e.detail?.from?.id; for (const key of [...cache.keys()]) if (key !== keep) cache.delete(key); }); // 방금 스스로 다시 읽은 줄만 남긴다

// 노트에서 받는 것은 이름과 잠금 판정에 쓰는 폴더 두 칸뿐(글·metadata 전체를 받지 않는다). 노트 화면이 이미 들고 있으면 그것을 쓴다.
const NOTE_FOLDER = 'folder_id:metadata->folder_id,folder:metadata->folder';
const withMeta = n => n && ({...n, metadata: {folder_id: n.folder_id, folder: n.folder}});
const heldNote = id => [...(window.KPTUNoteLinks?.notes() || []), ...(window.KPTUNoteLinks?.life() || [])].find(n => n.id === id) || null; // 노트 화면이 읽어 둔 노트
async function noteFolders(ids) {
  const need = [...new Set(ids)], held = need.map(heldNote).filter(Boolean), missing = need.filter(id => !held.some(n => n.id === id));
  const read = await byIds('app_notes', missing, `id,${NOTE_FOLDER}`);
  return new Map([...held, ...read.map(withMeta)].map(n => [n.id, n]));
}

// 사업 보고·업무 자료의 app_record_links(노트 → 이 기록). 보고를 읽을 때 MEETING_LINKS로 함께 받으면(given) 따로 읽지 않는다.
const LINKED_NOTE = `note:app_notes(id,title,kind,record_kind,deleted_at,${NOTE_FOLDER})`;
export const MEETING_LINKS = `note_links:app_record_links!app_record_links_meeting_id_fkey(id,note_id,status,${LINKED_NOTE})`;
async function linkRowsOfTarget(column, id, given = null) {
  const links = given || await list(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws())}&${column}=eq.${enc(id)}&note_id=not.is.null&status=eq.confirmed&select=id,note_id,status,${LINKED_NOTE}&order=id.asc`);
  const rows = links.filter(l => l.status === 'confirmed' && l.note && !l.note.deleted_at && (!l.note.kind || l.note.kind === 'note') && l.note.record_kind !== 'report')
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  // 제목이 없는 노트만 글 첫머리로 이름을 삼는다(그 노트 글만 받는다).
  const bare = rows.filter(l => !l.note.title && !heldNote(l.note.id)?.raw_text).map(l => l.note.id);
  const texts = new Map((await byIds('app_notes', bare, 'id,raw_text')).map(n => [n.id, n.raw_text]));
  return rows.map(l => {
    const n = withMeta(l.note);
    return {table: 'links', id: l.id, noteId: n.id, column, type: 'note', ref: n.id, state: 'live', title: n.title || heldNote(n.id)?.raw_text || texts.get(n.id) || '', note: n};
  });
}

// 잠근 폴더 노트(와 그 노트의 밑줄·메모)는 제목을 가린다(서버는 가리지 않음, 11-4). 판정에 필요한 폴더를 붙인다.
async function withNoteFolders(rows) {
  const need = rows.filter(r => !r.note && (r.type === 'note' || r.homeType === 'note'));
  const ids = need.map(r => r.type === 'note' ? r.ref : r.homeRef).filter(Boolean);
  if (!ids.length) return rows;
  const byId = await noteFolders(ids);
  return rows.map(r => need.includes(r) ? {...r, note: byId.get(r.type === 'note' ? r.ref : r.homeRef) || null} : r);
}
// 일정 줄의 제목·날짜는 저장하지 않고 그때 내 Google에서 읽는다(설계 9-3). 줄은 먼저 서고 제목만 뒤에 온다 — Google이 늦거나 잠깐 안 돼도 다른 줄은 그대로.
// 지워졌거나 없는 일정(calendar-gone.mjs 판정)만 '열 수 없음'. 늦음·로그인 풀림·잠깐의 오류는 '일정'으로 두고 누르면 열어 본다.
const gcal = query => api(`/functions/v1/google-calendar?${query}`, {singleFlight: false});
const EVENT_WAIT = 4000, DAY = 86400000;
const inTime = work => { let timer; return Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), EVENT_WAIT); })]).finally(() => clearTimeout(timer)); };
// 읽은 일정 줄(메모리만). 5분 안에는 다시 묻지 않고, '없음'은 30초만 믿는다. at 0 = 이 앱에서 그 일정이 바뀜(다음에 다시 묻는다).
const EVENT_KEEP = 5 * 60000, GONE_KEEP = 30000;
const eventLines = new Map(); // 일정 열쇠 → {ref, state, title, at}
const eventAsks = new Map(); // 일정 열쇠 → 지금 묻는 중인 약속(같은 일정은 하나로)
let eventOwner = '';
// 사람·작업공간이 바뀌었으면 비운다(같은 사람의 로그인 갱신에는 그대로).
function eventScope() {
  const now = rtOf()?.context?.read?.(), owner = now?.user?.id ? `${now.user.id}|${now.workspace?.id || ''}` : '';
  if (owner !== eventOwner) { eventOwner = owner; eventLines.clear(); eventAsks.clear(); }
}
const eventFresh = line => !!line && Date.now() - line.at < (line.state === 'closed' ? GONE_KEEP : EVENT_KEEP);
// 이 앱에서 일정을 저장·삭제했다(kptu:calendar-changed). id가 있으면 그 일정만, 없으면 어느 것인지 몰라 모두. 묻는 중이던 옛 답은 버린다.
export function staleEvents(id = '') {
  for (const line of eventLines.values()) if (!id || line.ref === id) line.at = 0;
  for (const [key, ask] of eventAsks) if (!id || ask.ref === id) eventAsks.delete(key);
}
const eventKey = r => `${r.calendar || 'primary'}/${r.ref}`;
export const eventLine = e => {
  const at = String(e?.start || ''), day = /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : Number.isFinite(Date.parse(at)) ? seoulDateKey(new Date(at)) : '';
  return [day && `${Number(day.slice(5, 7))}.${Number(day.slice(8, 10))}`, String(e?.title || '').trim() || '제목 없음'].filter(Boolean).join(' ');
};
// 읽어 둔 일정 제목을 줄에 입힌다. 이미 지워진 줄(gone)은 그대로.
export const dressEvents = rows => {
  eventScope();
  return rows.map(r => {
    if (r.type !== 'event' || r.state === 'gone') return r;
    const line = eventLines.get(eventKey(r));
    return {...r, title: line?.title || '', ...(line ? {state: line.state} : {})};
  });
};
function askEvent(key, r) {
  const had = eventAsks.get(key);
  if (had) return had.work;
  const ask = {ref: r.ref};
  ask.work = (async () => {
    let line = null;
    try {
      const got = await gcal(`action=event&eventId=${enc(r.ref)}&calendarId=${enc(r.calendar || 'primary')}`);
      if (goneEvent(got?.event)) line = {state: 'closed', title: ''};
      else if (got?.event?.id) line = {state: 'event', title: eventLine(got.event)};
    } catch (e) { if (goneEventError(e)) line = {state: 'closed', title: ''}; }
    eventScope();
    if (eventAsks.get(key) !== ask) return; // 그사이 일정이나 사람이 바뀌었다
    eventAsks.delete(key);
    if (line) eventLines.set(key, {...line, ref: r.ref, at: Date.now()});
    else if (eventLines.get(key)?.state === 'closed') eventLines.delete(key); // 다시 확인하지 못한 '없음'은 붙들지 않는다
  })();
  eventAsks.set(key, ask);
  return ask.work;
}
// 줄에 있는 일정 가운데 새로 물어야 하는 것만 읽는다. 물은 것이 있으면 true(부른 쪽이 다시 그린다).
export async function readEventLines(rows) {
  eventScope();
  const need = new Map(rows.filter(r => r.type === 'event' && r.state !== 'gone' && !eventFresh(eventLines.get(eventKey(r)))).map(r => [eventKey(r), r]));
  await Promise.all([...need].map(([key, r]) => inTime(askEvent(key, r)).catch(() => {}))); // 늦은 답은 메모리에 남아 다음 그리기에 쓰인다
  return need.size > 0;
}
// 고르기 창 '일정': 내 Google 캘린더 앞뒤 두 달(저장하지 않는다). 늦으면 그 칸만 못 읽음.
async function eventCandidates() {
  const now = Date.now();
  const got = await inTime(gcal(`action=events&timeMin=${enc(new Date(now - 62 * DAY).toISOString())}&timeMax=${enc(new Date(now + 62 * DAY).toISOString())}`));
  if (!Array.isArray(got?.events) || (got.warning && !got.events.length)) throw new Error('unexpected');
  return got.events.filter(e => e?.id).map(e => ({ref: e.id, calendar: e.calendarId || 'primary', title: eventLine(e)}));
}
// 잠긴 원문(노트 폴더·텔레그램 등)의 줄인가. 연결 줄과 고르기 창 후보가 같은 판정(source-lock.js)을 쓴다.
export const lockType = row => row.type === 'highlight' || row.type === 'memo' ? row.homeType : row.type;
// 지워진 밑줄·메모의 글 사본(요청 4977): 달려 있던 노트를 화면이 모르거나 달려 있던 곳 기록이 없으면, 노트 잠금을 쓰는 중일 때 가린다(link-model.mjs goneCopyHidden).
// 사업 보고·조직 기록(과 거기 달린 밑줄·메모)은 거울 노트가 잠근 폴더에 있으면 잠긴 것이다(mirror-lock.js). 줄을 읽는 곳이 withMirrors로 먼저 알아 둔다.
const mirrorOf = row => row.type === 'highlight' || row.type === 'memo' ? {type: row.homeType, ref: row.homeRef} : {type: row.type, ref: row.ref};
export const withMirrors = async rows => { await askMirrors((rows || []).map(mirrorOf)); return rows; };
const mirrorLocked = row => { const at = mirrorOf(row); return mirrorHidden(at.type, at.ref); };
export const rowLocked = row => sourceLocked(lockType(row), row.note) || mirrorLocked(row) || goneCopyHidden(row, {noteKnown: !!row.note, lockInUse: !!window.KPTUFeatureLock?.notesHidden?.()});

// me의 연결 줄. noteLinks = 노트 화면이 이미 읽은 app_record_links 줄(있으면 다시 읽지 않는다). 실패하면 던진다(부른 쪽이 한 줄로 알림).
export async function readConnections(me, {noteLinks = null, links: given = null} = {}) {
  const [ties, links] = await Promise.all([
    readTieRows([{type: me.type, ref: me.ref}]).catch(e => { throw unsupported(me, e) || e; }),
    me.type === 'meeting' ? linkRowsOfTarget('meeting_id', me.ref, given)
      : me.type === 'document' ? linkRowsOfTarget('document_id', me.ref, given)
      : me.type === 'note' && !noteLinks ? list(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws())}&note_id=eq.${enc(me.ref)}&status=eq.confirmed&select=id,note_id,status,meeting_id,document_id,meeting:app_meetings!app_record_links_meeting_id_fkey(title,series_name),document:app_documents(title)`).then(rows => rowsFromNoteLinks(me.ref, rows))
      : Promise.resolve([]),
  ]);
  const rows = await withNoteFolders(rowsFromTies(ties));
  await withMirrors([...rows, ...links, ...(noteLinks ? rowsFromNoteLinks(me.ref, noteLinks) : [])]);
  return {ties: rows, links};
}

// 운영자 작업공간에만 여는 것(이슈 5071 — 이 서비스의 새 기능은 운영자만): 저장한 글 끝점과 연결 모아 보기. 통화 작업공간 = 전체 기능(full_app 줄이 생기기 전에도).
// 화면 숨김일 뿐이다(보안 아님). 읽고 잇는 서버 함수는 전부터 있던 것 그대로이고 주인 것만 읽는다.
const isFull = list => Array.isArray(list) && (list.includes('full_app') || list.includes('calls'));
export const fullNow = () => isFull(featuresNow()); // 아직 모르면 false(묻기는 시작해 둔다)
export const fullKnown = async () => isFull(await myFeaturesOrNull().catch(() => null));
// 서버가 아직 이 종류를 끝점으로 받지 않으면(끝점 보강 DB 20261223183000 적용 전) 그 칸은 '읽기 실패'가 아니라 없는 칸이다.
export const LATE_KINDS = Object.freeze(['reading']);
export const pickKinds = () => PICK_KINDS.filter(t => !LATE_KINDS.includes(t) || fullNow());
function unsupported(me, e) {
  if (!LATE_KINDS.includes(me.type) || !`${e?.code || ''} ${e?.message || ''}`.includes('TIE_BAD_INPUT')) return null;
  return Object.assign(new Error('TIE_UNSUPPORTED'), {code: 'TIE_UNSUPPORTED'});
}

// 연결 모아 보기의 '한 다리 건너': 바로 이어진 줄들의 연결을 한 번에 읽는다(끝점 200개씩, link-ties.js). 실패하면 던진다.
export async function readSecond(me, first) {
  const ask = secondAsk((first || []).filter(r => !rowLocked(r))); // 잠긴 줄의 연결은 묻지 않는다(잠긴 노트가 무엇과 이어졌는지 드러나지 않게)
  if (!ask.length) return [];
  return withMirrors(await withNoteFolders(secondRows(me, first, await readTieRows(ask))));
}

export const merged = (me, data, noteLinks) => mergeRows(me, noteLinks ? rowsFromNoteLinks(me.ref, noteLinks) : data?.links || [], data?.ties || []);

// 잇기. 돌려줌 {table, id}. origin은 app_record_ties에만.
export async function addConnection(me, other, {origin = 'manual'} = {}) {
  const pair = recordLinkPair(me, other);
  if (pair) {
    const where = `workspace_id=eq.${enc(ws())}&note_id=eq.${enc(pair.noteId)}&${pair.column}=eq.${enc(pair.targetId)}`;
    const had = await list(`/rest/v1/app_record_links?${where}&select=id,status`);
    if (had.length) {
      if (had[0].status !== 'confirmed') await api(`/rest/v1/app_record_links?${where}`, {method: 'PATCH', body: {status: 'confirmed'}});
    } else await api('/rest/v1/app_record_links', {method: 'POST', body: {workspace_id: ws(), note_id: pair.noteId, [pair.column]: pair.targetId, status: 'confirmed'}});
    return {table: 'links'};
  }
  const answer = await rpc('app_tie_add', {p_a: {type: me.type, ref: me.ref, ...(me.calendar ? {calendar: me.calendar} : {})}, p_b: {type: other.type, ref: other.ref, ...(other.calendar ? {calendar: other.calendar} : {})}, p_origin: origin, p_dismiss: false});
  return {table: 'ties', id: answer?.id};
}

// 끊기(한 상대의 줄과 겹친 줄 모두). 되돌리기는 restoreConnection.
export async function removeConnection(row) {
  for (const one of [row, ...(row.twins || [])]) {
    if (one.table === 'links') await api(`/rest/v1/app_record_links?id=eq.${enc(one.id)}&workspace_id=eq.${enc(ws())}`, {method: 'DELETE'});
    else await rpc('app_tie_remove', {p_id: one.id});
  }
}
export async function restoreConnection(me, row) {
  const other = {type: row.type, ref: row.ref, calendar: row.calendar};
  // 이은 쪽(a)이 상대였으면 그 차례 그대로.
  if (row.table === 'ties' && !row.started) await addConnection(other, me, {origin: row.origin});
  else await addConnection(me, other, {origin: row.origin});
}
export const forget = me => cache.delete(linkKey(me));

// 기록 넣기 08(docs/design/note-record-embed.md 5-5): 노트에 새로 넣은 기록들을 그 노트와 잇는다(지금 [+ 연결하기]와 같은 길 — origin 'manual').
// 차례로 하나씩(서버가 작업공간 잠금을 쓴다). 실패는 알리지 않고 못 이은 것만 돌려준다(부른 쪽이 다음 저장에서 한 번 더).
// 하나라도 이었으면 읽어 둔 연결 줄을 버리고, 떠 있는 연결 줄이 다시 읽게 알린다.
export async function connectNew(me, list) {
  const failed = [];
  let links = false, done = 0;
  for (const other of list || []) {
    try { const got = await addConnection(me, other, {origin: 'manual'}); done++; links ||= got?.table === 'links'; }
    catch { failed.push(other); }
  }
  if (done) { cache.clear(); if (links) window.dispatchEvent(new Event('kptu:basket-links-changed')); tiesChanged(); }
  return failed;
}

// 고르기 창 후보. 종류마다 최근 것부터 LIMIT개(제목만). 한 종류를 못 읽어도 나머지는 보인다.
export const PICK_LIMIT = 300;
export const PICK_KINDS = Object.freeze(['note', 'org_record', 'meeting', 'reading', 'document', 'highlight', 'memo', 'event']);
// 글이 딸린 후보(조직 기록·밑줄·메모)는 잠깐(KEEP) 다시 쓴다: 이어서 여러 번 이을 때 같은 글을 또 받지 않게. 새 기록을 저장하거나 로그인이 바뀌면 버린다.
// 제목뿐인 것(노트·보고·파일)은 가벼우니 창을 열 때마다 읽는다 — 방금 만들거나 지운 것이 바로 맞게.
const KEEP = 60000, kept = new Map();
for (const type of ['kptu:session-changed', 'kptu:record-saved', 'kptu:basket-links-changed']) window.addEventListener(type, () => kept.clear());
function keep(kind, read) {
  const key = `${ws()}|${kind}`, had = kept.get(key);
  if (had && Date.now() - had.at < KEEP) return had.rows;
  const rows = read(); kept.set(key, {at: Date.now(), rows}); rows.catch(() => { if (kept.get(key)?.rows === rows) kept.delete(key); });
  return rows;
}
const newest = (rows, key) => [...rows].sort((a, b) => String(b[key] || '').localeCompare(String(a[key] || '')) || String(b.id).localeCompare(String(a.id))).slice(0, PICK_LIMIT);
// 후보마다 {type, ref, title, homeType, note}. 잠긴 것은 그릴 때 rowLocked로 뺀다(창이 떠 있는 사이 잠겨도 글이 남지 않게).
// find가 있으면 types 종류만 서버에서 그 글로 찾는다(최근 PICK_LIMIT개 밖의 옛 기록). capped = 꽉 채워 받은 종류. 일정은 앞뒤 두 달만.
export async function readCandidates({find = '', types = PICK_KINDS} = {}) {
  const w = enc(ws()), tail = `&limit=${PICK_LIMIT}`, capped = new Set();
  const words = String(find || '').replace(/[*%_\\"\u0000-\u001f\u007f]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 8), finding = words.length > 0;
  const ilikeAny = finding ? (await import('./news-find-model.mjs')).ilikeAny : null;
  const hit = (...cols) => finding ? `&or=${enc(ilikeAny(cols, words))}` : '';
  const want = type => types.includes(type), ask = (type, read) => (want(type) ? read() : Promise.resolve([])).then(rows => { if (rows.length >= PICK_LIMIT) capped.add(type); return rows; });
  await window.KPTUFeatureLock?.ready?.();
  const held = !finding && window.KPTURouter?.current === 'basket' ? window.KPTUNoteLinks?.notes() : null, memos = memoState(); // 노트 화면이 떠 있을 때만 그 목록이 최신이다
  // 생활(옷장·식물) 노트는 노트 목록과 같이 후보에 없다.
  const notes = held ? ask('note', async () => newest(held, 'updated_at'))
    : Promise.all([ask('note', () => list(`/rest/v1/app_notes?workspace_id=eq.${w}&kind=eq.note&deleted_at=is.null${hit('title')}&select=id,title,record_kind,${NOTE_FOLDER}&order=updated_at.desc,id.desc${tail}`)), readNoteFolders(rtOf()).catch(() => null)])
      .then(([rows, fold]) => splitLife(rows.map(withMeta), fold?.folders || []).notes);
  // 조직 기록: 저장된 한 줄(one_line)이 있으면 그 줄만, 없는 기록만 글을 받는다(한 줄이 없는 것은 대개 짧은 기록).
  const records = extra => list(`/rest/v1/app_suborganization_updates?deleted_at=is.null${extra}&organization.workspace_id=eq.${w}&order=occurred_at.desc,id.desc${tail}`);
  const orgs = (some = '', bare = some) => Promise.all([records(`${some}&select=id,one_line,occurred_at,organization:app_suborganizations!inner(name,workspace_id)`), records(`${bare}&one_line=is.null&select=id,raw_text,organization:app_suborganizations!inner(name,workspace_id)`)])
    .then(([rows, texts]) => { const text = new Map(texts.map(r => [r.id, r.raw_text])); return rows.map(r => ({...r, line: r.one_line || text.get(r.id) || ''})); });
  const text = finding ? ilikeAny(['raw_text'], words).slice(1, -1) : '', line = finding ? ilikeAny(['one_line'], words).slice(1, -1) : '', mostly = (kind, read) => finding ? read() : keep(kind, read);
  const orgRows = ask('org_record', () => finding ? Promise.all([orgs(`&or=${enc(`(${line},and(one_line.is.null,${text}))`)}`, `&or=${enc(`(${text})`)}`), orgs(`&organization.name=ilike.${enc(`*${words.join('*')}*`)}`)])
    .then(([a, b]) => [...a, ...b.filter(r => !a.some(x => x.id === r.id))]) : keep('org_record', () => orgs()));
  const marks = ask('highlight', () => mostly('highlight', () => list(`/rest/v1/app_news_highlights?workspace_id=eq.${w}${hit('quote')}&select=id,quote,source_type,source_id&order=created_at.desc,id.desc${tail}`)));
  // 메모는 메모 칸(memo-store.js)이 이미 다 들고 있으면 그것으로.
  const said = ask('memo', () => !finding && memos.loaded && memos.ready && !memos.legacy ? Promise.resolve(newest(memosNow(), 'created_at'))
    : mostly('memo', () => list(`/rest/v1/app_memos?workspace_id=eq.${w}${hit('body')}&select=id,body,target_type,target_id&order=created_at.desc,id.desc${tail}`)));
  // 밑줄·메모가 달린 노트의 폴더(잠금 판정용)는 한 번에 묻는다.
  const homes = Promise.all([marks.catch(() => []), said.catch(() => [])]).then(([m, s]) => noteFolders([...m.filter(r => r.source_type === 'note').map(r => r.source_id), ...s.filter(r => r.target_type === 'note').map(r => r.target_id)]));
  homes.catch(() => {});
  const withHome = async (rows, typeKey, idKey, titleKey) => { const home = await homes; return rows.map(r => ({ref: r.id, title: r[titleKey], homeType: r[typeKey], homeRef: r[idKey], note: r[typeKey] === 'note' ? home.get(r[idKey]) || null : null})); };
  const full = await fullKnown();
  const features = myFeaturesOrNull().catch(() => null); // 밑줄은 모아 보기와 같은 것만(News 기능이 없으면 News·텔레그램 밑줄 없음)
  const jobs = {
    note: notes.then(rows => rows.filter(n => n.record_kind !== 'report').map(n => ({ref: n.id, title: n.title || '제목 없음', note: n}))),
    org_record: orgRows.then(rows => rows.map(r => ({ref: r.id, title: [r.organization?.name, r.line].filter(Boolean).join(' · ')}))),
    meeting: ask('meeting', () => list(`/rest/v1/app_meetings?workspace_id=eq.${w}&deleted_at=is.null${hit('title')}&select=id,title&order=meeting_at.desc.nullslast,id.desc${tail}`)).then(rows => rows.map(r => ({ref: r.id, title: r.title}))),
    document: ask('document', () => list(`/rest/v1/app_documents?workspace_id=eq.${w}&deleted_at=is.null${hit('title', 'file_name')}&select=id,title,file_name&order=created_at.desc,id.desc${tail}`)).then(rows => rows.map(r => ({ref: r.id, title: r.title || r.file_name}))),
    // 저장한 글: 제목(없으면 출처·주소)만. 직접 쓴 글은 노트 칩에 이미 있어 여기서는 뺀다(같은 기록이 두 번 나오지 않게).
    reading: !full ? Promise.resolve([]) : ask('reading', () => list(`/rest/v1/app_reading_items?workspace_id=eq.${w}&deleted_at=is.null&note_id=is.null${hit('title', 'site', 'url')}&select=id,title,site,url&order=saved_at.desc,id.desc${tail}`)).then(rows => rows.map(r => ({ref: r.id, title: r.title || r.site || r.url}))),
    highlight: Promise.all([marks, features]).then(([rows, mine]) => withHome(visibleMarks(rows, {newsOn: marksNewsOn(mine)}), 'source_type', 'source_id', 'quote')),
    event: want('event') && !finding ? eventCandidates() : Promise.resolve([]),
    memo: said.then(rows => withHome(rows, 'target_type', 'target_id', 'body')),
  };
  const out = {failed: [], capped};
  await Promise.all(PICK_KINDS.map(async type => {
    if (LATE_KINDS.includes(type) && !full) { out[type] = []; return; }
    try { out[type] = (await jobs[type]).map(r => ({type, ref: r.ref, ...(r.calendar ? {calendar: r.calendar} : {}), homeType: r.homeType || '', homeRef: r.homeRef || '', note: r.note || null, title: String(r.title || '제목 없음').replace(/\s+/g, ' ').trim().slice(0, 120)})); }
    catch { out[type] = []; out.failed.push(type); }
  }));
  await withMirrors(PICK_KINDS.flatMap(type => out[type] || []));
  return out;
}

// 거울 노트(사업 보고·조직 노트)의 '놓인 곳' = 그 기록이 이미 아는 조직·사업. 새 저장 없음.
export const isMirrorNote = note => !!note?.record_ref && (note.record_kind === 'report' || note.record_kind === 'org');
export async function readMirrorPlaces(note) {
  let targets;
  if (note.record_kind === 'org') targets = [{kind: 'organization', id: note.record_ref}];
  else {
    const {readReportTargets} = await import('./report-links.js');
    targets = await readReportTargets(note.record_ref, rtOf());
  }
  const ids = kind => targets.filter(t => t.kind === kind).map(t => t.id);
  const [orgs, spaces] = await Promise.all([byIds('app_suborganizations', ids('organization'), 'id,name'), byIds('app_spaces', ids('project'), 'id,name,status')]);
  return [...orgs.map(o => ({kind: 'organization', id: o.id, name: o.name, open: true})), ...spaces.map(s => ({kind: 'project', id: s.id, name: s.name, open: s.status !== 'archived'}))];
}
