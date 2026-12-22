// LINK-서로연결 1단계 화면(요청 4325): 연결을 읽고·잇고·끊는 한 곳. 화면마다 저장 길을 고르지 않는다(설계 4-0).
//  - 노트 ↔ 사업 보고·업무 자료 = app_record_links(기존 표), 그 밖 = app_tie_add·app_ties_read·app_tie_remove(app_record_ties).
//  - 저장은 서버만. 기기에 아무것도 두지 않고, 읽은 줄은 이 화면 메모리에만 잠깐 둔다(다시 열 때 먼저 그리기).
import {memosNow, memoState} from './memo-store.js';
import {recordLinkPair, rowsFromNoteLinks, rowsFromTies, mergeRows, linkKey} from './link-model.mjs';

const rtOf = () => window.KPTURuntime;
const ws = () => rtOf()?.context?.read?.()?.workspace?.id || '';
const enc = encodeURIComponent;
const api = (path, options) => rtOf().api(path, options);
const rpc = (name, body) => api(`/rest/v1/rpc/${name}`, {method: 'POST', body, singleFlight: false});
const list = async path => { const rows = await api(path, {singleFlight: false}); if (!Array.isArray(rows)) throw new Error('unexpected'); return rows; };
const byIds = (table, ids, select, extra = '') => ids.length ? list(`/rest/v1/${table}?workspace_id=eq.${enc(ws())}&id=in.(${[...new Set(ids)].map(enc).join(',')})${extra}&select=${select}`) : Promise.resolve([]);

export const cache = new Map(); // 끝점 열쇠 → 마지막으로 읽은 줄
window.addEventListener('kptu:session-changed', () => cache.clear());

// 노트에서 받는 것은 이름과 잠금 판정에 쓰는 폴더 두 칸뿐(글·metadata 전체를 받지 않는다). 노트 화면이 이미 들고 있으면 그것을 쓴다.
const NOTE_FOLDER = 'folder_id:metadata->folder_id,folder:metadata->folder';
const withMeta = n => n && ({...n, metadata: {folder_id: n.folder_id, folder: n.folder}});
const heldNotes = () => window.KPTUNoteLinks?.notes?.() || null; // 노트 화면이 읽어 둔 목록(없으면 null)
const heldNote = id => heldNotes()?.find(n => n.id === id) || null;
async function noteFolders(ids) {
  const need = [...new Set(ids)], held = need.map(heldNote).filter(Boolean), missing = need.filter(id => !held.some(n => n.id === id));
  const read = await byIds('app_notes', missing, `id,${NOTE_FOLDER}`);
  return new Map([...held, ...read.map(withMeta)].map(n => [n.id, n]));
}

// 사업 보고의 app_record_links(노트 → 이 보고). 보고를 읽을 때 MEETING_LINKS로 함께 받으면(given) 따로 읽지 않는다.
const LINKED_NOTE = `note:app_notes(id,title,kind,record_kind,deleted_at,${NOTE_FOLDER})`;
export const MEETING_LINKS = `note_links:app_record_links!app_record_links_meeting_id_fkey(id,note_id,status,${LINKED_NOTE})`;
async function linkRowsOfMeeting(id, given = null) {
  const links = given || await list(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws())}&meeting_id=eq.${enc(id)}&note_id=not.is.null&status=eq.confirmed&select=id,note_id,status,${LINKED_NOTE}&order=id.asc`);
  const rows = links.filter(l => l.status === 'confirmed' && l.note && !l.note.deleted_at && (!l.note.kind || l.note.kind === 'note') && l.note.record_kind !== 'report')
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  // 제목이 없는 노트만 글 첫머리로 이름을 삼는다(그 노트 글만 받는다).
  const bare = rows.filter(l => !l.note.title && !heldNote(l.note.id)?.raw_text).map(l => l.note.id);
  const texts = new Map((await byIds('app_notes', bare, 'id,raw_text')).map(n => [n.id, n.raw_text]));
  return rows.map(l => {
    const n = withMeta(l.note);
    return {table: 'links', id: l.id, noteId: n.id, column: 'meeting_id', type: 'note', ref: n.id, state: 'live', title: n.title || heldNote(n.id)?.raw_text || texts.get(n.id) || '', note: n};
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
export const rowLocked = row => (row.type === 'note' || row.homeType === 'note') && !!row.note && !!window.KPTUFeatureLock?.noteHidden?.(row.note);

// me의 연결 줄. noteLinks = 노트 화면이 이미 읽은 app_record_links 줄(있으면 다시 읽지 않는다). 실패하면 던진다(부른 쪽이 한 줄로 알림).
export async function readConnections(me, {noteLinks = null, links: given = null} = {}) {
  const [ties, links] = await Promise.all([
    rpc('app_ties_read', {p_refs: [{type: me.type, ref: me.ref}]}),
    me.type === 'meeting' ? linkRowsOfMeeting(me.ref, given)
      : me.type === 'note' && !noteLinks ? list(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws())}&note_id=eq.${enc(me.ref)}&status=eq.confirmed&select=id,note_id,status,meeting_id,document_id,meeting:app_meetings!app_record_links_meeting_id_fkey(title,series_name),document:app_documents(title)`).then(rows => rowsFromNoteLinks(me.ref, rows))
      : Promise.resolve([]),
  ]);
  const rows = await withNoteFolders(rowsFromTies(Array.isArray(ties?.rows) ? ties.rows : []));
  return {ties: rows, links};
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
  const answer = await rpc('app_tie_add', {p_a: {type: me.type, ref: me.ref}, p_b: {type: other.type, ref: other.ref, ...(other.calendar ? {calendar: other.calendar} : {})}, p_origin: origin, p_dismiss: false});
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

// 고르기 창 후보. 종류마다 최근 것부터 LIMIT개(제목만). 한 종류를 못 읽어도 나머지는 보인다.
export const PICK_LIMIT = 300;
export const PICK_KINDS = Object.freeze(['note', 'org_record', 'meeting', 'document', 'highlight', 'memo']);
// 서버에서 받은 후보는 잠깐(KEEP) 다시 쓴다: 이어서 여러 번 이을 때 같은 목록을 또 받지 않게. 새 기록을 저장하거나 로그인·잠금이 바뀌면 버린다.
const KEEP = 60000, kept = new Map();
for (const type of ['kptu:session-changed', 'kptu:record-saved', 'kptu:feature-lock-changed', 'kptu:basket-links-changed']) window.addEventListener(type, () => kept.clear());
function keep(kind, read) {
  const key = `${ws()}|${kind}`, had = kept.get(key);
  if (had && Date.now() - had.at < KEEP) return had.rows;
  const rows = read(); kept.set(key, {at: Date.now(), rows}); rows.catch(() => { if (kept.get(key)?.rows === rows) kept.delete(key); });
  return rows;
}
const newest = (rows, key) => [...rows].sort((a, b) => String(b[key] || '').localeCompare(String(a[key] || '')) || String(b.id).localeCompare(String(a.id))).slice(0, PICK_LIMIT);
export async function readCandidates() {
  const w = enc(ws()), tail = `&limit=${PICK_LIMIT}`;
  const hidden = n => !!window.KPTUFeatureLock?.noteHidden?.(n);
  const held = heldNotes(), memos = memoState();
  const notes = held ? Promise.resolve(newest(held, 'updated_at'))
    : keep('note', () => list(`/rest/v1/app_notes?workspace_id=eq.${w}&kind=eq.note&deleted_at=is.null&select=id,title,record_kind,${NOTE_FOLDER}&order=updated_at.desc,id.desc${tail}`).then(rows => rows.map(withMeta)));
  // 조직 기록: 저장된 한 줄(one_line)이 있으면 그 줄만, 없는 기록만 글을 받는다(한 줄이 없는 것은 대개 짧은 기록).
  const records = extra => list(`/rest/v1/app_suborganization_updates?deleted_at=is.null${extra}&organization.workspace_id=eq.${w}&order=occurred_at.desc,id.desc${tail}`);
  const orgs = () => Promise.all([records('&select=id,one_line,occurred_at,organization:app_suborganizations!inner(name,workspace_id)'), records('&one_line=is.null&select=id,raw_text,organization:app_suborganizations!inner(workspace_id)')])
    .then(([rows, texts]) => { const text = new Map(texts.map(r => [r.id, r.raw_text])); return rows.map(r => ({...r, line: r.one_line || text.get(r.id) || ''})); });
  const marks = keep('highlight', () => list(`/rest/v1/app_news_highlights?workspace_id=eq.${w}&select=id,quote,source_type,source_id&order=created_at.desc,id.desc${tail}`));
  // 메모는 메모 칸(memo-store.js)이 이미 다 들고 있으면 그것으로.
  const said = memos.loaded && memos.ready && !memos.legacy ? Promise.resolve(newest(memosNow(), 'created_at'))
    : keep('memo', () => list(`/rest/v1/app_memos?workspace_id=eq.${w}&select=id,body,target_type,target_id&order=created_at.desc,id.desc${tail}`));
  // 밑줄·메모 중 잠긴 노트에 단 것은 후보에 두지 않는다(글이 드러남). 그 노트들의 폴더는 한 번에 묻는다.
  const homes = Promise.all([marks.catch(() => []), said.catch(() => [])]).then(([m, s]) => noteFolders([...m.filter(r => r.source_type === 'note').map(r => r.source_id), ...s.filter(r => r.target_type === 'note').map(r => r.target_id)]));
  homes.catch(() => {});
  const shownHomes = async (rows, typeKey, idKey) => { const home = await homes; return rows.filter(r => r[typeKey] !== 'note' || !hidden(home.get(r[idKey]))); };
  const jobs = {
    note: notes.then(rows => rows.filter(n => n.record_kind !== 'report' && !hidden(n)).map(n => ({ref: n.id, title: n.title || '제목 없음'}))),
    org_record: keep('org_record', orgs).then(rows => rows.map(r => ({ref: r.id, title: [r.organization?.name, r.line].filter(Boolean).join(' · ')}))),
    meeting: keep('meeting', () => list(`/rest/v1/app_meetings?workspace_id=eq.${w}&deleted_at=is.null&select=id,title&order=meeting_at.desc.nullslast,id.desc${tail}`)).then(rows => rows.map(r => ({ref: r.id, title: r.title}))),
    document: keep('document', () => list(`/rest/v1/app_documents?workspace_id=eq.${w}&deleted_at=is.null&select=id,title,file_name&order=created_at.desc,id.desc${tail}`)).then(rows => rows.map(r => ({ref: r.id, title: r.title || r.file_name}))),
    highlight: marks.then(rows => shownHomes(rows, 'source_type', 'source_id')).then(rows => rows.map(r => ({ref: r.id, title: r.quote}))),
    memo: said.then(rows => shownHomes(rows, 'target_type', 'target_id')).then(rows => rows.map(r => ({ref: r.id, title: r.body}))),
  };
  const out = {failed: []};
  await Promise.all(PICK_KINDS.map(async type => {
    try { out[type] = (await jobs[type]).map(r => ({type, ref: r.ref, title: String(r.title || '제목 없음').replace(/\s+/g, ' ').trim().slice(0, 120)})); }
    catch { out[type] = []; out.failed.push(type); }
  }));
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
