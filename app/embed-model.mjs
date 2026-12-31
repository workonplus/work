// 기록 넣기 06(요청 요청 4980, docs/design/note-record-embed.md 3·5절): 넣은 기록의 순수 계산 — DOM·네트워크 없음.
// 본문에서 넣은 기록 뽑기, 어디서 읽을지 정하기(자기 자신·잠김·화면이 가진 노트·서버), 휴지통 종류 맞춤, 고를 때 같은 기록 맞추기.
import {EMBED_KINDS, embedOf, recLinkRef} from './ed-schema.mjs';
import {LINK_KINDS} from './link-kinds.mjs';
import {docHrefs, noteLinkId} from './note-link-model.mjs';

export const embedKey = (kind, id) => `${kind}.${String(id || '').toLowerCase()}`;
export const LOOKS = Object.freeze(['line', '', 'full']); // 한 줄 · 앞 몇 줄(저장하지 않는 처음 모양) · 전체 글
export const lookOf = look => look === 'line' || look === 'full' ? look : '';
export const HEAD_MAX = 300; // 서버 app_embed_read의 앞 글자 수와 같다

// 본문(저장 모양)의 넣은 기록을 문서 차례로(접기 안 포함) [{kind, id, look}]. 모양이 맞는 것만.
export function embedsOf(doc) {
  const root = doc && typeof doc === 'object' ? (doc.doc && typeof doc.doc === 'object' ? doc.doc : doc) : null, out = [];
  const walk = (list, depth) => {
    if (!Array.isArray(list) || depth > 40) return;
    for (const node of list) {
      if (!node || typeof node !== 'object') continue;
      if (node.type === 'record_embed') { const em = embedOf(node); if (em) out.push({kind: em.attrs.kind, id: em.attrs.id, look: lookOf(em.attrs.look)}); continue; }
      walk(node.content, depth + 1);
    }
  };
  walk(root?.content, 0);
  return out;
}

// 칸마다 어디서 읽나: self(자기 자신) · lock(잠긴 노트 — 묻지 않는다) · local(화면이 글까지 가진 노트) · ask(서버) · unknown(모르는 종류 — 자리만).
// notes = 화면이 가진 노트 목록(없으면 null), hidden(note) = 잠금 판정(feature-lock.js noteHidden), hasBody(note) = 글까지 받았나.
export function embedPlan(list, {selfId = '', notes = null, hidden = () => false, hasBody = n => typeof n?.raw_text === 'string'} = {}) {
  const byId = new Map((notes || []).map(n => [n.id, n]));
  return (list || []).map(e => {
    if (!EMBED_KINDS.includes(e.kind)) return {...e, from: 'unknown'};
    if (e.kind !== 'note') return {...e, from: 'ask'};
    if (selfId && e.id === String(selfId).toLowerCase()) return {...e, from: 'self'};
    const note = byId.get(e.id);
    if (!note) return {...e, from: 'ask'};
    if (hidden(note)) return {...e, from: 'lock'};
    return hasBody(note) ? {...e, from: 'local', note} : {...e, from: 'ask'};
  });
}

// 전체 글의 사진(drive:<id>)은 담긴 노트의 첨부로만 그린다(note-body.js fillPhotos). 그 노트를 찾는 칸·값 — 노트·직접 쓴 글은 그 노트, 사업 보고는 그 보고의 노트. 사진이 없거나 담긴 노트를 모르면(조직 기록) null.
export function photoHome(kind, id, row) {
  if (row?.state !== 'live' || !row.doc || row.photos || !JSON.stringify(row.doc).includes('"type":"image"')) return null;
  if (kind === 'meeting') return {by: 'record_ref', id};
  const note = kind === 'note' ? id : kind === 'reading' ? row.note_id : '';
  return note ? {by: 'id', id: String(note).toLowerCase()} : null;
}

// 휴지통 되살리기 종류(app_trash_restore).
const TRASH = {note: 'note', meeting: 'report', org_record: 'org_record', reading: 'reading'};
export const trashKind = kind => TRASH[kind] || '';

// 고를 때 같은 기록 맞추기: 사업 보고의 거울 노트 → 그 사업 보고, 직접 쓴 글의 저장한 글 줄 → 그 노트. 한 기록이 두 낱말로 들어가지 않게.
export function pickTarget(row) {
  const kind = row?.kind || row?.type, id = String(row?.id || row?.ref || '').toLowerCase();
  if (!kind || !id) return null;
  if (kind === 'note' && row.record_kind === 'report' && row.record_ref) return {kind: 'meeting', id: String(row.record_ref).toLowerCase()};
  if (kind === 'reading' && row.note_id) return {kind: 'note', id: String(row.note_id).toLowerCase()};
  return EMBED_KINDS.includes(kind) ? {kind, id} : null;
}

export const kindName = kind => LINK_KINDS[kind]?.name || '기록';
export const goneText = kind => `지워진 ${kindName(kind)}`; // ui-words-ok 설계 5-6 상태 낱말
// 날짜 한 조각(서울, 12.24). 못 읽으면 ''.
export function dayText(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t + 9 * 3600000);
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()}`;
}
// 화면이 가진 노트 → 서버 답과 같은 모양의 줄. full이면 서식(doc)이나 글 전체.
export function localRow(note, {full = false, titleOf = n => n?.title || ''} = {}) {
  const text = String(note?.raw_text || '').trim();
  const row = {state: 'live', title: String(titleOf(note) || '').trim() || text.split('\n')[0].slice(0, 120), at: note?.occurred_at || note?.updated_at || '', rev: note?.updated_at || '',
    head: text.slice(0, HEAD_MAX), more: text.length > HEAD_MAX};
  if (full) { if (note?.doc) { row.doc = note.doc; row.photos = {id: note.id, attachments: note.attachments || []}; } else row.text = text; }
  return row;
}
// 서버 답 줄의 잠금 판정용 노트 모양(폴더 두 칸).
export const folderNote = row => ({metadata: {folder_id: row?.folder_id ?? null, folder: row?.folder ?? null}});
// 서버 답을 화면 상태로: 폴더 칸이 온 노트·직접 쓴 글이 잠근 폴더의 것이면 받은 글을 버리고 lock(휴지통 답도 — 제목을 보이지 않는다).
export function guardRow(row, hidden = () => false) {
  if (!row || (row.state !== 'live' && row.state !== 'trash')) return row || {state: 'gone'};
  const foldered = row.folder_id != null || row.folder != null;
  return foldered && hidden(folderNote(row)) ? {state: 'lock'} : row;
}
// 요청 나누기: 한 번에 max개, 그 가운데 전체 글은 fullMax개까지.
export function askChunks(refs, {max = 50, fullMax = 3} = {}) {
  const out = [];
  let cur = [], fulls = 0;
  for (const r of refs || []) {
    if (cur.length >= max || (r.full && fulls >= fullMax)) { out.push(cur); cur = []; fulls = 0; }
    cur.push(r); if (r.full) fulls++;
  }
  if (cur.length) out.push(cur);
  return out;
}

// ── 07 넣기 ──
// 넣는 자리 규칙(설계 5-1): 칸('block')은 맨 위 단과 접기 안에만 놓인다. 표 칸·목록·인용 안이면 이름만('name').
// via 'tool'(도구 줄·넣기 메뉴·'/') = 놓일 수 있으면 칸. via 'typing'('[[') = 그 줄이 '[[찾는말'뿐일 때만 칸, 글 중간이면 이름만.
// parents = 커서가 든 글 줄을 감싼 블록 이름들(바깥부터, doc 제외). textblock = 커서가 글 줄 안인가. lineOnly = 그 줄에 '[[찾는말' 말고 글이 없나.
export function embedPlace({via = 'tool', parents = [], textblock = true, code = false, lineOnly = false} = {}) {
  if (code) return 'name';
  if (!parents.every(name => name === 'toggle')) return 'name';
  if (via === 'typing') return lineOnly ? 'block' : 'name';
  return textblock || !parents.length ? 'block' : 'name';
}
// 고르기 목록의 종류 칩(차례대로). '' = 전체.
export const PICK_CHIPS = Object.freeze([['', '전체'], ['note', kindName('note')], ['org_record', kindName('org_record')], ['meeting', kindName('meeting')], ['reading', kindName('reading')]]);
// 칸 메뉴의 모양 항목(지금 모양에 고른 표시).
export const LOOK_ITEMS = Object.freeze([['line', '한 줄'], ['', '앞 몇 줄'], ['full', '전체 글']]);

// ── 08 저절로 잇기 ──
// 글 중간에 이름만 넣은 기록 링크의 주소(…/app/?view=basket&rec=<종류>.<id>). 우리 앱 주소(base와 같은 곳·/app/)일 때만 {kind, id}.
export function recLinkTarget(href, base) {
  const ref = recLinkRef(href);
  if (!ref || !EMBED_KINDS.includes(ref.kind)) return null;
  try {
    const url = new URL(String(href)), home = new URL('./', base);
    if (url.origin !== home.origin || url.pathname !== home.pathname || url.searchParams.get('view') !== 'basket') return null;
  } catch { return null; }
  return {kind: ref.kind, id: String(ref.id).toLowerCase()};
}
export function recLinkHref(kind, id, base) {
  if (!EMBED_KINDS.includes(kind) || kind === 'note' || !/^[0-9a-f-]{36}$/i.test(String(id || ''))) return '';
  let url;
  try { url = new URL('./', base); } catch { return ''; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  url.search = ''; url.hash = '';
  url.searchParams.set('view', 'basket'); url.searchParams.set('rec', `${kind}.${String(id).toLowerCase()}`);
  return url.href;
}
// 본문이 가리키는 기록: 칸과 이름 링크(note=·rec= 주소)를 합쳐 [{kind, id}] (겹침 없이, 문서 차례 — 칸 먼저).
export function mentionsOf(doc, base) {
  const seen = new Set(), out = [];
  const add = (kind, id) => { const key = embedKey(kind, id); if (!id || !EMBED_KINDS.includes(kind) || seen.has(key)) return; seen.add(key); out.push({kind, id: String(id).toLowerCase()}); };
  for (const e of embedsOf(doc)) add(e.kind, e.id);
  for (const href of docHrefs(doc)) {
    const note = noteLinkId(href);
    if (note) { add('note', note); continue; }
    const rec = recLinkTarget(href, base);
    if (rec) add(rec.kind, rec.id);
  }
  return out;
}
// 편집기를 열었을 때의 목록에 없던 것만.
export function newMentions(opened, now) {
  const had = new Set((opened || []).map(m => embedKey(m.kind, m.id)));
  return (now || []).filter(m => !had.has(embedKey(m.kind, m.id)));
}
// 저장이 성공한 뒤 그 노트와 이을 것(설계 5-5). put = 이번 편집에서 넣기 명령으로 넣은 것, retry = 지난 저장에서 못 이은 것, opened = 편집을 시작할 때(와 그 뒤 이미 이은 것) 본문이 가리키던 기록,
// now = 방금 저장한 본문이 가리키는 기록. 잇는 것 = put·retry 가운데 본문에 새로 생긴 것만(한 번씩) — 붙여넣기·복제·서식으로 따라온 칸, 넣었다가 뺀 것, ✕로 끊은 것은 잇지 않는다.
// 자기 자신과 잠긴 노트(locked(id))는 잇지 않는다. 돌려줌 {want, opened} — opened는 다음 저장의 기준(이을 것은 빼 두었다가 이은 뒤에 더한다).
export function tiePlan({opened = [], put = [], retry = [], now = [], selfId = '', locked = () => false} = {}) {
  const key = m => embedKey(m.kind, m.id), fresh = new Set(newMentions(opened, now).map(key)), seen = new Set(), self = String(selfId || '').toLowerCase();
  const want = [...retry, ...put].filter(m => { const k = key(m); if (!fresh.has(k) || seen.has(k)) return false; seen.add(k); return true; })
    .filter(m => !(m.kind === 'note' && (m.id === self || locked(m.id))));
  const wanted = new Set(want.map(key));
  return {want, opened: now.filter(m => !wanted.has(key(m)))};
}
