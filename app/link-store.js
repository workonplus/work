// LINK-서로연결 1단계 화면(요청 4325): 연결을 읽고·잇고·끊는 한 곳. 화면마다 저장 길을 고르지 않는다(설계 4-0).
//  - 노트 ↔ 사업 보고·업무 자료 = app_record_links(기존 표), 그 밖 = app_tie_add·app_ties_read·app_tie_remove(app_record_ties).
//  - 저장은 서버만. 기기에 아무것도 두지 않고, 읽은 줄은 이 화면 메모리에만 잠깐 둔다(다시 열 때 먼저 그리기).
import {recordLinkPair, rowsFromNoteLinks, rowsFromTies, mergeRows, linkKey} from './link-model.mjs';
import {seoulDateKey} from './meeting-time.js';

const rtOf = () => window.KPTURuntime;
const ws = () => rtOf()?.context?.read?.()?.workspace?.id || '';
const enc = encodeURIComponent;
const api = (path, options) => rtOf().api(path, options);
const rpc = (name, body) => api(`/rest/v1/rpc/${name}`, {method: 'POST', body, singleFlight: false});
const list = async path => { const rows = await api(path, {singleFlight: false}); if (!Array.isArray(rows)) throw new Error('unexpected'); return rows; };
const byIds = (table, ids, select, extra = '') => ids.length ? list(`/rest/v1/${table}?workspace_id=eq.${enc(ws())}&id=in.(${[...new Set(ids)].map(enc).join(',')})${extra}&select=${select}`) : Promise.resolve([]);

export const readTieRows = async refs => { const got = await rpc('app_ties_read', {p_refs: refs}); return Array.isArray(got?.rows) ? got.rows : []; };
const announce = () => window.dispatchEvent(new Event('kptu:links-changed'));
// 밑줄·메모를 [되돌리기]해 새 id가 되면 연결을 옮긴다(설계 4-4). 옮길 것이 없으면 서버가 0.
export async function moveTies(type, from, to) {
  if (!from || !to || from === to) return 0;
  const got = await rpc('app_tie_move', {p_type: type, p_from: from, p_to: to});
  if (got?.moved || got?.merged) announce();
  return got?.moved || 0;
}
export const cache = new Map(); // 끝점 열쇠 → 마지막으로 읽은 줄
window.addEventListener('kptu:session-changed', () => cache.clear());

// 사업 보고·업무 자료의 app_record_links(노트 → 이 기록). 노트 이름·잠금 판정 칸을 함께.
async function linkRowsOfTarget(column, id) {
  const links = await list(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws())}&${column}=eq.${enc(id)}&note_id=not.is.null&status=eq.confirmed&select=id,note_id&order=id.asc`);
  const notes = await byIds('app_notes', links.map(l => l.note_id), 'id,title,raw_text,kind,record_kind,metadata', '&deleted_at=is.null');
  const byId = new Map(notes.map(n => [n.id, n]));
  return links.flatMap(l => {
    const n = byId.get(l.note_id);
    if (!n || (n.kind && n.kind !== 'note') || n.record_kind === 'report') return [];
    return [{table: 'links', id: l.id, noteId: n.id, column, type: 'note', ref: n.id, state: 'live', title: n.title || n.raw_text || '', note: n}];
  });
}

// 잠근 폴더 노트(와 그 노트의 밑줄·메모)는 제목을 가린다(서버는 가리지 않음, 11-4). 판정에 필요한 metadata를 붙인다.
async function withNoteFolders(rows) {
  const need = rows.filter(r => !r.note && (r.type === 'note' || r.homeType === 'note'));
  const ids = need.map(r => r.type === 'note' ? r.ref : r.homeRef).filter(Boolean);
  if (!ids.length) return rows;
  const byId = new Map((await byIds('app_notes', ids, 'id,metadata')).map(n => [n.id, n]));
  return rows.map(r => need.includes(r) ? {...r, note: byId.get(r.type === 'note' ? r.ref : r.homeRef) || null} : r);
}
// 일정 줄의 제목·날짜는 저장하지 않고 그때 내 Google에서 읽는다(설계 9-3). 못 읽으면 '열 수 없음' 줄.
const gcal = query => api(`/functions/v1/google-calendar?${query}`, {singleFlight: false});
export const eventLine = e => {
  const at = String(e?.start || ''), day = /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : Number.isFinite(Date.parse(at)) ? seoulDateKey(new Date(at)) : '';
  return [day && `${Number(day.slice(5, 7))}.${Number(day.slice(8, 10))}`, String(e?.title || '').trim() || '제목 없음'].filter(Boolean).join(' ');
};
async function withEvents(rows) {
  return Promise.all(rows.map(async r => {
    if (r.type !== 'event') return r;
    try {
      const got = await gcal(`action=event&eventId=${enc(r.ref)}&calendarId=${enc(r.calendar || 'primary')}`);
      if (got?.event?.id && got.event.status !== 'cancelled') return {...r, title: eventLine(got.event)};
    } catch { /* 아래 '열 수 없음' */ }
    return {...r, state: 'closed', title: ''};
  }));
}
// 고르기 창 '일정': 내 Google 캘린더 앞뒤 두 달(저장하지 않는다). 늦으면 그 칸만 못 읽음.
const EVENT_WAIT = 4000, DAY = 86400000;
async function eventCandidates() {
  const now = Date.now();
  const got = await Promise.race([
    gcal(`action=events&timeMin=${enc(new Date(now - 62 * DAY).toISOString())}&timeMax=${enc(new Date(now + 62 * DAY).toISOString())}`),
    new Promise((_, no) => setTimeout(() => no(new Error('slow')), EVENT_WAIT)),
  ]);
  if (!Array.isArray(got?.events) || (got.warning && !got.events.length)) throw new Error('unexpected');
  return got.events.filter(e => e?.id).map(e => ({ref: e.id, calendar: e.calendarId || 'primary', title: eventLine(e)}));
}
export const rowLocked = row => (row.type === 'note' || row.homeType === 'note') && !!row.note && !!window.KPTUFeatureLock?.noteHidden?.(row.note);

// me의 연결 줄. noteLinks = 노트 화면이 이미 읽은 app_record_links 줄(있으면 다시 읽지 않는다). 실패하면 던진다(부른 쪽이 한 줄로 알림).
export async function readConnections(me, {noteLinks = null} = {}) {
  const [ties, links] = await Promise.all([
    rpc('app_ties_read', {p_refs: [{type: me.type, ref: me.ref}]}),
    me.type === 'meeting' ? linkRowsOfTarget('meeting_id', me.ref)
      : me.type === 'document' ? linkRowsOfTarget('document_id', me.ref)
      : me.type === 'note' && !noteLinks ? list(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws())}&note_id=eq.${enc(me.ref)}&status=eq.confirmed&select=id,note_id,status,meeting_id,document_id,meeting:app_meetings!app_record_links_meeting_id_fkey(title,series_name),document:app_documents(title)`).then(rows => rowsFromNoteLinks(me.ref, rows))
      : Promise.resolve([]),
  ]);
  const rows = await withEvents(await withNoteFolders(rowsFromTies(Array.isArray(ties?.rows) ? ties.rows : [])));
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
    announce();
    return {table: 'links'};
  }
  const answer = await rpc('app_tie_add', {p_a: {type: me.type, ref: me.ref, ...(me.calendar ? {calendar: me.calendar} : {})}, p_b: {type: other.type, ref: other.ref, ...(other.calendar ? {calendar: other.calendar} : {})}, p_origin: origin, p_dismiss: false});
  announce();
  return {table: 'ties', id: answer?.id};
}

// 끊기(한 상대의 줄과 겹친 줄 모두). 되돌리기는 restoreConnection.
export async function removeConnection(row) {
  for (const one of [row, ...(row.twins || [])]) {
    if (one.table === 'links') await api(`/rest/v1/app_record_links?id=eq.${enc(one.id)}&workspace_id=eq.${enc(ws())}`, {method: 'DELETE'});
    else await rpc('app_tie_remove', {p_id: one.id});
  }
  announce();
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
export const PICK_KINDS = Object.freeze(['note', 'org_record', 'meeting', 'document', 'highlight', 'memo', 'event']);
export async function readCandidates() {
  const w = enc(ws()), tail = `&limit=${PICK_LIMIT}`;
  const hidden = n => !!window.KPTUFeatureLock?.noteHidden?.(n);
  const notes = list(`/rest/v1/app_notes?workspace_id=eq.${w}&kind=eq.note&deleted_at=is.null&select=id,title,record_kind,metadata&order=updated_at.desc,id.desc${tail}`);
  // 밑줄·메모 중 잠긴 노트에 단 것은 후보에 두지 않는다(글이 드러남).
  const shownHomes = async (rows, typeKey, idKey) => {
    const ids = rows.filter(r => r[typeKey] === 'note').map(r => r[idKey]);
    const homes = await byIds('app_notes', ids, 'id,metadata');
    const bad = new Set(homes.filter(hidden).map(n => n.id));
    return rows.filter(r => r[typeKey] !== 'note' || !bad.has(r[idKey]));
  };
  const jobs = {
    note: notes.then(rows => rows.filter(n => n.record_kind !== 'report' && !hidden(n)).map(n => ({ref: n.id, title: n.title || '제목 없음'}))),
    org_record: list(`/rest/v1/app_suborganization_updates?deleted_at=is.null&select=id,raw_text,occurred_at,organization:app_suborganizations!inner(name,workspace_id)&organization.workspace_id=eq.${w}&order=occurred_at.desc,id.desc${tail}`)
      .then(rows => rows.map(r => ({ref: r.id, title: [r.organization?.name, r.raw_text].filter(Boolean).join(' · ')}))),
    meeting: list(`/rest/v1/app_meetings?workspace_id=eq.${w}&deleted_at=is.null&select=id,title&order=meeting_at.desc.nullslast,id.desc${tail}`).then(rows => rows.map(r => ({ref: r.id, title: r.title}))),
    document: list(`/rest/v1/app_documents?workspace_id=eq.${w}&deleted_at=is.null&select=id,title,file_name&order=created_at.desc,id.desc${tail}`).then(rows => rows.map(r => ({ref: r.id, title: r.title || r.file_name}))),
    highlight: list(`/rest/v1/app_news_highlights?workspace_id=eq.${w}&select=id,quote,source_type,source_id&order=created_at.desc,id.desc${tail}`)
      .then(rows => shownHomes(rows, 'source_type', 'source_id')).then(rows => rows.map(r => ({ref: r.id, title: r.quote}))),
    memo: list(`/rest/v1/app_memos?workspace_id=eq.${w}&select=id,body,target_type,target_id&order=created_at.desc,id.desc${tail}`)
      .then(rows => shownHomes(rows, 'target_type', 'target_id')).then(rows => rows.map(r => ({ref: r.id, title: r.body}))),
    event: eventCandidates(),
  };
  const out = {failed: []};
  await Promise.all(PICK_KINDS.map(async type => {
    try { out[type] = (await jobs[type]).map(r => ({type, ref: r.ref, ...(r.calendar ? {calendar: r.calendar} : {}), title: String(r.title || '제목 없음').replace(/\s+/g, ' ').trim().slice(0, 120)})); }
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
