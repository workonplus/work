// LINK-서로연결 1단계 화면(요청 4325, docs/design/highlight-note-link.md 4-0·11절): '연결' 줄의 순수 계산 — DOM·네트워크 없음.
// 짝마다 저장 자리 하나: 노트 ↔ 사업 보고·업무 자료 = app_record_links, 그 밖 = app_record_ties(app_tie_add).
import {previewText} from './note-preview.mjs';

export const linkKey = end => `${end?.type}:${String(end?.ref || '').toLowerCase()}`;

// 노트 줄 → 연결의 끝점. 사업 보고의 거울 노트는 그 사업 보고와 같은 기록이다(서버 app_tie_end와 같은 규칙).
export function endpointOfNote(note) {
  if (!note?.id) return null;
  if (note.record_kind === 'report' && note.record_ref) return {type: 'meeting', ref: note.record_ref};
  return {type: 'note', ref: note.id};
}

// 저장한 글 줄 → 연결의 끝점. 직접 쓴 글 줄(note_id 있음)은 그 노트와 같은 기록이다(서버 app_tie_end와 같은 규칙, 요청 4977).
export function endpointOfReading(item) {
  if (!item?.id) return null;
  return item.note_id ? {type: 'note', ref: item.note_id} : {type: 'reading', ref: item.id};
}

// 두 끝점이 app_record_links에 가야 하는 짝이면 {noteId, column, targetId}, 아니면 null(app_record_ties).
const LINK_COLUMNS = {meeting: 'meeting_id', document: 'document_id'};
export function recordLinkPair(a, b) {
  for (const [note, other] of [[a, b], [b, a]]) {
    if (note?.type === 'note' && Object.hasOwn(LINK_COLUMNS, other?.type)) return {noteId: note.ref, column: LINK_COLUMNS[other.type], targetId: other.ref};
  }
  return null;
}

// 노트 화면이 이미 읽어 둔 app_record_links 줄(basket-data.js linksOf) → 그 노트의 연결 줄. 휴지통·읽지 못하는 도착(임베드 없음)은 뺀다.
export function rowsFromNoteLinks(noteId, links) {
  const out = [];
  for (const link of links || []) {
    if (link.note_id !== noteId || link.status !== 'confirmed') continue;
    if (link.meeting_id && link.meeting) out.push({table: 'links', id: link.id, noteId, column: 'meeting_id', type: 'meeting', ref: link.meeting_id, state: 'live', title: link.meeting.title || link.meeting.series_name || ''});
    else if (link.document_id && link.document) out.push({table: 'links', id: link.id, noteId, column: 'document_id', type: 'document', ref: link.document_id, state: 'live', title: link.document.title || ''});
  }
  return out;
}

// app_ties_read 답 → 연결 줄.
export function rowsFromTies(rows) {
  return (rows || []).filter(r => r?.id && r.other?.type && r.other?.ref).map(r => ({
    table: 'ties', id: r.id, origin: r.origin, started: !!r.started, type: r.other.type, ref: r.other.ref, state: r.other.state || 'live',
    title: r.other.title || '', quote: r.other.quote || '', homeType: r.other.home_type || '', homeRef: r.other.home_ref || '', calendar: r.other.calendar || '', place: r.other.place || '',
  }));
}

// 두 표를 합쳐 한 목록: 같은 상대는 한 번(먼저 온 줄), 자기 자신은 뺀다. 같은 상대의 다른 줄은 twins에 둔다(끊을 때 함께).
export function mergeRows(me, ...lists) {
  const seen = new Map(), mine = linkKey(me);
  for (const row of lists.flat()) {
    const key = linkKey(row);
    if (key === mine) continue;
    const first = seen.get(key);
    if (!first) seen.set(key, {...row, key, twins: []});
    else if (first.id !== row.id) first.twins.push(row);
  }
  return [...seen.values()];
}

const GONE_NAMES = {highlight: '밑줄', memo: '메모', note: '노트', org_record: '기록', meeting: '보고', document: '파일', event: '일정', reading: '글', record_link: '기록'};
const EVENT_TITLE = '일정 (열 수 없음)';
// 줄 제목 한 줄. 밑줄·메모는 그 글, 잠긴 노트는 '잠긴 노트', 영구 삭제는 '지워진 …'(남은 사본).
export function rowTitle(row, {locked = false} = {}) {
  if (locked) return row.type === 'note' || goneCopyHidden(row, {lockInUse: true, noteKnown: true, noteLocked: true}) ? '잠긴 노트' : '잠김';
  const own = row.type === 'highlight' || row.type === 'memo' ? row.quote || row.title : row.title || row.quote;
  const line = own ? previewText(String(own), 120) || String(own) : '';
  if (row.state === 'gone') return `지워진 ${GONE_NAMES[row.type] || '기록'}${line ? ` · ${line}` : ''}`; // ui-words-ok 설계 3-2 회색 줄 낱말('지워진 밑줄')
  if (row.type === 'event') return row.title || (row.state === 'closed' ? EVENT_TITLE : GONE_NAMES.event); // 아직 못 읽은 일정은 '일정'(누르면 열린다)
  return line || '제목 없음';
}

// 지워진 밑줄·메모 줄(글 사본)을 가릴까(요청 4977 4-6). 달려 있던 노트를 화면이 알면 그 노트의 잠금(known)으로, 모르면(영구 삭제 등)
// 또는 달려 있던 곳 자체를 모르면(보강 전에 지워진 줄) 노트 잠금을 쓰는 중(lockInUse)일 때 가린다. 달려 있던 곳이 노트가 아니면 가리지 않는다.
export function goneCopyHidden(row, {noteKnown = false, noteLocked = false, lockInUse = false} = {}) {
  if (row?.state !== 'gone' || (row.type !== 'highlight' && row.type !== 'memo')) return false;
  if (row.homeType && row.homeType !== 'note') return false;
  if (row.homeType === 'note' && noteKnown) return !!noteLocked;
  return !!lockInUse;
}
// ── 연결 모아 보기(설계 5-1) ──
// 종류별 묶음(정한 차례, 빈 묶음 없음). 묶음 머리 이름은 link-kinds.mjs의 name(조직 기록·사업 보고는 전체 이름).
// 연결 기록(사진·파일을 넣어 저장한 기록)은 놓인 곳에 따라 조직 기록 묶음 또는 '사업 기록' 묶음(project_record)에 선다 — 연결 줄의 꼬리표와 같은 가르기(link-kinds.mjs kindOf).
export const GATHER_ORDER = Object.freeze(['highlight', 'memo', 'note', 'org_record', 'meeting', 'project_record', 'document', 'reading', 'event']);
export const gatherKey = row => row?.type === 'record_link' ? (row.place === 'project' ? 'project_record' : 'org_record') : row?.type;
export function gatherGroups(rows) {
  const by = new Map();
  for (const row of rows || []) { const k = gatherKey(row); if (!by.has(k)) by.set(k, []); by.get(k).push(row); }
  const order = [...GATHER_ORDER, ...[...by.keys()].filter(t => !GATHER_ORDER.includes(t))];
  return order.filter(t => by.has(t)).map(type => ({type, rows: by.get(type)}));
}
// 한 다리 건너: 바로 이어진 줄(first)의 연결(app_ties_read 답 ties) 가운데 나 자신·바로 이어진 것을 뺀 것. 같은 상대는 한 번.
export function secondRows(me, first, ties) {
  const skip = new Set([linkKey(me), ...(first || []).map(r => linkKey(r))]), seen = new Map();
  for (const row of rowsFromTies(ties)) {
    const key = linkKey(row);
    if (!skip.has(key) && !seen.has(key)) seen.set(key, {...row, key, twins: []});
  }
  return [...seen.values()];
}
// 한 다리 건너를 물을 끝점: 살아 있는 바로 이어진 줄(지워진 것·일정은 묻지 않는다 — 일정끼리는 잇지 못하고 일정 줄은 어차피 그 기록 쪽에서 보인다).
export const secondAsk = first => (first || []).filter(r => r.state !== 'gone' && r.state !== 'closed' && r.type !== 'event').map(r => ({type: r.type, ref: r.ref}));

// ── 비슷한 것 찾기(설계 5-2·16절) ── 묻고 답하는 종류는 서버 app_ties_similar와 같다. 한 번에 보이는 줄 셋(나머지는 줄이 빠지면 올라온다).
export const SIMILAR_KINDS = Object.freeze(['note', 'org_record', 'meeting', 'document', 'reading']), SIMILAR_SHOW = 3;
export function similarRows(answer) {
  return (Array.isArray(answer?.rows) ? answer.rows : []).filter(r => SIMILAR_KINDS.includes(r?.type) && r.ref)
    .map(r => ({type: r.type, ref: r.ref, key: linkKey(r), state: 'live', title: String(r.title || '제목 없음'), why: (Array.isArray(r.why) ? r.why : []).map(String).filter(Boolean).slice(0, 2)}));
}
// 까닭 한 줄: '도서관·야간이 겹쳐요'. 마지막 글자에 받침이 있으면 '이', 없으면 '가', 한글이 아니면 '이(가)'.
export function similarWhy(why) {
  const text = (why || []).join('·'), code = text.charCodeAt(text.length - 1) - 0xAC00;
  if (!text) return '';
  return `${text}${code >= 0 && code < 11172 ? (code % 28 ? '이' : '가') : '이(가)'} 겹쳐요`;
}
// [아니요]를 적을 자리: 노트 ↔ 사업 보고·업무 자료는 '관련' ✕와 같은 표(app_note_related_hidden), 그 밖은 연결 표의 거절 줄(설계 11-1).
export function dismissPlace(me, other) {
  const pair = recordLinkPair(me, other);
  return pair ? {table: 'hidden', noteId: pair.noteId, kind: pair.column === 'meeting_id' ? 'meeting' : 'document', targetId: pair.targetId} : {table: 'ties'};
}

const MESSAGES = {
  TIE_SAME_RECORD: '같은 기록이라 연결할 수 없어요.',
  TIE_NOT_FOUND: '그 기록을 찾지 못했어요. 삭제됐을 수 있어요.',
  TIE_LIMIT: '한 기록에 연결할 수 있는 수를 넘었어요.',
};
export function linkErrorText(error) {
  const text = `${error?.code || ''} ${error?.message || ''}`;
  const key = Object.keys(MESSAGES).find(k => text.includes(k));
  return key ? MESSAGES[key] : '연결하지 못했어요. 다시 눌러 주세요.';
}
