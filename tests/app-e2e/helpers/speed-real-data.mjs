// SPEEDNAV(요청 #4488, 12/20): '운영과 비슷한' 지연과 자료 양. 모두 지어낸 값이다(실제 이름·기록 없음).
// 지연은 12/20에 실제 앱을 PC 크롬으로 잰 값에 맞춘다: 구글 일정 1.3초, 사진 주소 5.8초, 사진 맞추기 2.6초, 드라이브 목록 3.6초, 표 읽기 0.35초.
// 자료 양은 쪽을 나눠 읽는 길(노트 100줄씩, 자료·폴더 연결 1000줄씩)이 실제로 여러 쪽이 되게 잡는다.
export const REAL_DELAYS = {calendarEvents: 1300, calendarStatus: 800, tasks: 1000, edge: 500, rest: 350, auth: 100,
  photoUrls: 5800, photoSync: 2600, photoLibrary: 1500, photoMonths: 2000, cloudList: 3600};
import { createHash } from 'node:crypto';
const DAY = 86400000;
const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const when = n => new Date(Date.now() - n * 3600000).toISOString();
const range = (n, make) => Array.from({length: n}, (_, i) => make(i));
export const REAL_COUNTS = {notes: 1250, basket: 140, documents: 2300, folderItems: 3400, orgs: 90, updates: 1200, photos: 600};

export function realTables(ws, user) {
  const w = {workspace_id: ws}, C = REAL_COUNTS;
  const folders = range(12, i => ({...w, id: id('f', i), parent_id: null, name: `가상 폴더 ${i + 1}`, sort_order: i, created_at: when(9000), record_role: null, record_ref: null, color: null, note_sort: null, props_def: null, table_view: null}));
  const note = (kind, n, i) => ({...w, id: id(n, i), kind, title: kind === 'note' ? `가상 노트 ${i + 1}` : null, raw_text: `지어낸 글 ${i + 1}`, doc: null, occurred_at: when(i), created_at: when(i), updated_at: when(i), archived_at: null,
    ai_export_allowed: true, attachments: [], metadata: kind === 'note' ? {folder_id: folders[i % 12].id, folder: folders[i % 12].name} : {}, tags: [], props: {}, parent_note_id: null, record_kind: null, record_ref: null});
  const orgs = range(C.orgs, i => ({...w, id: id('a', i), name: `가상지부 ${i + 1}`, active: true, sort_order: i, created_at: when(9000)}));
  const documents = range(C.documents, i => ({...w, id: id('d', i), title: `가상 자료 ${i + 1}`, file_name: `가상 자료 ${i + 1}.pdf`, category: null, source: 'upload', document_date: null, description: '', tags: [], drive_url: null, file_id: `fake${i}`, file_size: 1000, mime_type: 'application/pdf',
    project_id: null, meeting_id: null, organization_id: null, created_at: when(i), updated_at: when(i)}));
  return {
    app_note_folders: folders,
    app_notes: [...range(C.notes, i => note('note', 'b', i)), ...range(C.basket, i => note('basket', 'c', i))],
    app_documents: documents,
    app_library_folders: range(40, i => ({...w, id: id('e', i), project_id: null, parent_id: null, name: `가상 자료 폴더 ${i + 1}`, sort_order: i, created_at: when(9000), color: null, item_sort: null})),
    app_library_folder_items: range(C.folderItems, i => ({...w, document_id: id('d', i), folder_id: id('e', i % 40), sort_order: null})),
    app_suborganizations: orgs,
    app_suborganization_assignees: orgs.map(o => ({organization_id: o.id, user_id: user, assigned_by: user, created_at: when(9000)})),
    app_suborganization_updates: range(C.updates, i => ({...w, id: id('9', i), organization_id: orgs[i % 60].id, occurred_at: when(i), created_at: when(i), created_by: user, title: `가상 기록 ${i + 1}`, body: ''})),
    app_spaces: range(14, i => ({...w, id: id('8', i), name: `가상 영역 ${i + 1}`, status: 'active', parent_id: null, owner_id: user, sort_order: i, created_at: when(9000)})),
    app_folder_prefs: [],
  };
}
// 바이트 예산(요청 #4954, docs/design/egress-budget.md): 줄 크기와 수를 실제에 가깝게 키운 묶음. 속도 시험이 쓰는 realTables·REAL_COUNTS는 그대로 둔다.
// 자료 줄 약 0.9KB(목록 24칸), 노트 줄 약 0.8KB + 글 약 700자, 업데이트 1,200개, 노트 폴더 400개. 모두 지어낸 글이다.
export const BUDGET_COUNTS = {folders: 400, notes: 1250, basket: 1200, documents: 2300, meetings: 300, links: 900};
const words = (n, seed) => { const w = ['가상', '묶음', '시험', '자료', '정리', '확인', '모음', '예시']; let out = ''; for (let i = 0; out.length < n; i++) out += w[(seed * 7 + i * 3 + (i >> 2)) % w.length] + ' '; return out.slice(0, n); };
export function budgetTables(ws, user) {
  const base = realTables(ws, user), w = {workspace_id: ws}, C = BUDGET_COUNTS;
  const folders = range(C.folders, i => ({...base.app_note_folders[0], id: id('f', i), parent_id: i < 40 ? null : id('f', i % 40), name: `가상 폴더 ${i + 1}`, sort_order: i, color: i % 9 || null, note_sort: i % 5 ? null : 'manual',
    props_def: i % 4 ? null : [{id: `p${i}a`, name: '가상 상태', type: 'select', options: ['하나', '둘', '셋']}, {id: `p${i}b`, name: '가상 날짜', type: 'date'}], table_view: i % 4 ? null : {cols: [`p${i}a`, `p${i}b`], sort: {by: 'title', dir: 'asc'}}}));
  const file = i => ({drive_file_id: `fakefile${i}`, name: `가상 첨부 ${i + 1}.pdf`, mime_type: 'application/pdf', size: 120000 + i, drive_url: `https://drive.example.test/file/d/fakefile${i}/view`});
  const note = (kind, n, i) => ({...w, id: id(n, i), kind, title: kind === 'note' ? `가상 노트 ${i + 1}` : null, raw_text: words(kind === 'note' ? 700 : 240, i), doc: null, occurred_at: when(i), created_at: when(i), updated_at: when(i), archived_at: null,
    ai_export_allowed: true, attachments: i % 3 ? [] : [file(i), file(i + 1)], metadata: kind === 'note' ? {folder_id: folders[i % 400].id, folder: folders[i % 400].name, order: i * 1024, summary: words(90, i)} : {source: 'quick', memo: words(30, i)},
    tags: ['가상', '시험'], props: kind === 'note' ? {[`p${i % 400}a`]: '하나', [`p${i % 400}b`]: '2026-12-01'} : {}, parent_note_id: null, record_kind: null, record_ref: null});
  return {...base,
    app_note_folders: folders,
    app_notes: [...range(C.notes, i => note('note', 'b', i)), ...range(C.basket, i => note('basket', 'c', i))],
    app_documents: range(C.documents, i => ({...base.app_documents[i % base.app_documents.length], id: id('d', i), title: `가상 자료 ${i + 1}`, category: '회의자료', document_date: '2026-12-01', description: words(110, i), tags: ['가상', '시험', '모음'],
      drive_url: `https://drive.example.test/file/d/fake${i}/view`, auto_classified: false, classification_note: words(40, i), field_origin: {category: 'ai', tags: 'ai'}, previous_files: i % 5 ? [] : [file(i)], reclassify_needed: false, extraction_status: 'ready'})),
    app_meetings: range(C.meetings, i => ({...w, id: id('7', i), title: `가상 회의 ${i + 1}`, series_name: '가상 정기회의', round_no: i + 1, meeting_at: new Date(Date.parse('2026-12-01T01:30:00Z') - i * DAY).toISOString(), activity_kind: 'meeting', project_id: null, business_area_id: null,
      business_area_none: true, location: '가상 회의실', attendees: '가나다, 라마바', next_plan: words(80, i), result_status: null, finalized_at: null, created_by: user, created_at: when(i), updated_at: when(i)})),
    app_record_links: range(C.links, i => ({...w, id: id('6', i), note_id: id(i % 3 ? 'c' : 'b', i), task_id: null, status: 'confirmed', summary: null, origin: null, project_id: id('8', i % 14), organization_id: null, meeting_id: null, document_id: null, bundle_id: null})),
  };
}
// PostgREST 읽기 흉내: 같음(eq)·목록(in)·글 속 찾기(ilike)·범위 쪽(limit·offset)만. 모르는 조건은 거르지 않는다(속도 재기에는 줄 수만 맞으면 된다).
// marks: 목록 판을 아는 서버(요청 #4954, supabase/migrations/20261224200000_list_marks.sql 흉내) — '<표>_mark' 칸과 열쇠 범위(gte·lt)도 답한다. 끄면 그 칸이 없는 옛 서버처럼 답한다.
export const LIST_KINDS = {note_folders: ['app_note_folders', 'id'], library_folders: ['app_library_folders', 'id'], library_items: ['app_library_folder_items', 'document_id'], documents: ['app_documents', 'id'], meetings: ['app_meetings', 'id'],
  notes: ['app_notes', 'id', r => r.kind === 'note'], updates: ['app_notes', 'id', r => r.kind === 'basket'], note_links: ['app_record_links', 'id', r => r.note_id != null], spaces: ['app_spaces', 'id'], suborgs: ['app_suborganizations', 'id']};
// 서버처럼 큰 글 칸은 내용 대신 크기만 넣는다(업데이트의 글만 내용 그대로).
const BIG = new Set(['extracted_text', 'transcript_text', 'transcript_doc', 'notes_doc', 'doc', 'raw_text']);
export const markOf = row => createHash('md5').update(JSON.stringify(row, (k, v) => (BIG.has(k) && v != null && !(k === 'raw_text' && row.kind === 'basket') ? JSON.stringify(v).length : v))).digest('hex').slice(0, 16);
export function stampLists(tables, names) {
  const out = {};
  for (const name of names || []) {
    const [table, key, keep = () => true] = LIST_KINDS[name] || [];
    if (!table) continue;
    let n = 0, x = 0n; const b = {};
    for (const row of (tables[table] || []).filter(keep)) { const v = BigInt('0x' + markOf(row)), c = row[key][0]; n++; x ^= v; b[c] = (b[c] ?? 0n) ^ v; }
    out[name] = {n, x: BigInt.asIntN(64, x).toString(), b: Object.fromEntries(Object.entries(b).map(([c, v]) => [c, BigInt.asIntN(64, v).toString()]))};
  }
  return out;
}
export function selectRows(tables, table, params, {marks = false} = {}) {
  let rows = tables[table];
  if (!rows) return null;
  const mark = `m:${table}_mark`;
  for (const [key, raw] of params) {
    // 이슈 4876번: 제목이 글에서 나오는 노트만 묻는 조건 — 무시하면 엉뚱한 노트 글을 줘서 오가는 횟수가 실제보다 는다.
    if (key === 'or' && raw.includes('metadata->>ai_title')) { rows = rows.filter(r => !!r.title === !!r.metadata?.ai_title); continue; }
    if (['select', 'order', 'limit', 'offset', 'or', 'and'].includes(key)) continue;
    const json = /^metadata->>(\w+)$/.exec(key);
    const get = r => json ? r.metadata?.[json[1]] : r[key];
    if (raw.startsWith('eq.')) rows = rows.filter(r => String(get(r)) === raw.slice(3));
    else if (raw.startsWith('in.(')) { const set = new Set(raw.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, ''))); rows = rows.filter(r => set.has(String(get(r)))); }
    else if (marks && /^(gte|lt)\./.test(raw) && /^(id|document_id)$/.test(key)) { const edge = raw.slice(raw.indexOf('.') + 1); rows = rows.filter(r => (raw[0] === 'g' ? r[key] >= edge : r[key] < edge)); }
    // 회의·보고는 날짜 범위로 읽는다(한 주·어제 하루). 범위를 무시하면 하루 읽기에도 전부를 줘서 바이트가 실제와 달라진다.
    else if (key === 'meeting_at' && /^(gte|lt)\./.test(raw)) { const edge = Date.parse(raw.slice(raw.indexOf('.') + 1)); rows = rows.filter(r => (raw[0] === 'g' ? Date.parse(r[key]) >= edge : Date.parse(r[key]) < edge)); }
    else if (raw.startsWith('ilike.')) { const re = new RegExp('^' + raw.slice(6).replace(/\\(.)|[*%]|_|[.+?^${}()|[\]]/g, (c, lit) => (lit ? lit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : c === '*' || c === '%' ? '[^]*' : c === '_' ? '[^]' : '\\' + c)) + '$', 'i'); rows = rows.filter(r => re.test(String(get(r) ?? ''))); }
    else if (raw === 'is.null') rows = rows.filter(r => get(r) == null);
    else if (raw === 'not.is.null') rows = rows.filter(r => get(r) != null);
    else if (json || key.includes('->')) rows = [];
  }
  const from = Number(params.get('offset') || 0), limit = Math.min(1000, Number(params.get('limit') || 1000));
  // PostgREST처럼 고른 칸만 준다(NFT1: 노트 목록은 글 없는 가벼운 줄로 읽고 글은 따로 받는다 — 칸을 무시하면 글이 목록에 묻어 와 따로 받는 길을 못 잰다).
  // 묶어 읽기·별칭·전부(*)가 든 select는 그대로 둔다.
  // 지문 칸은 짧은 이름 m으로 고른다(m:<표>_mark). 지문을 모르는 서버(marks 끔)는 조용히 뺀다.
  const asked = (params.get('select') || '').split(','), stamped = marks && asked.includes(mark), select = asked.filter(c => c !== mark).join(',');
  const cols = select && !/[(*:]/.test(select) ? select.split(',') : null;
  return rows.slice(from, from + limit).map(r => { const out = cols ? Object.fromEntries(cols.filter(c => c in r).map(c => [c, r[c]])) : r; return stamped ? {...out, m: markOf(r)} : out; });
}
// 원드라이브 사진: 하루 30장씩 찍은 날 최근부터.
export const REAL_PHOTOS = range(REAL_COUNTS.photos, i => {
  const at = new Date(Date.now() - Math.floor(i / 30) * DAY - (i % 30) * 300000).toISOString();
  return {id: `P${String(i).padStart(4, '0')}`, name: 'p.jpg', day: new Date(Date.parse(at) + 9 * 3600000).toISOString().slice(0, 10), taken_at: at, approx: false, kind: 'photo', screenshot: false, duration_ms: null};
});
const PNG = 'https://od-thumb.example.test/';
// 원드라이브 사진 함수: [지연 ms, 답]. 모르는 동작은 null.
export function photoAnswer(body, delays) {
  const d = delays;
  switch (body?.action) {
    case 'status': return [d.edge, {configured: true, connected: true, folder: {name: '가상 카메라'}, whole: false, can_delete: true}];
    case 'sync': return [d.photoSync, {more: false, indexing: false, changed: 0}];
    case 'photo-urls': return [d.photoUrls, {urls: Object.fromEntries((body.ids || []).map(x => [x, `${PNG}${body.size || 'small'}/${x}.png`])), failed: {}}];
    case 'library': {
      const c = body.cursor, list = REAL_PHOTOS.filter(m => !c || m.taken_at < c.t || (m.taken_at === c.t && m.id < c.id)), items = list.slice(0, body.limit || 60);
      return [d.photoLibrary, {items, next_cursor: list.length > items.length ? {t: items.at(-1).taken_at, id: items.at(-1).id} : null, indexing: false}];
    }
    case 'months': { const months = {}; for (const p of REAL_PHOTOS) months[p.day.slice(0, 7)] = (months[p.day.slice(0, 7)] || 0) + 1; return [d.photoMonths, {months, total: REAL_PHOTOS.length, indexing: false}]; }
    case 'photos': { const days = {}; for (const p of REAL_PHOTOS) if (p.day.startsWith(body.month)) (days[p.day] ||= []).push(p); return [d.photoLibrary, {month: body.month, days, indexing: false}]; }
    case 'days': { const days = {}; for (const p of REAL_PHOTOS) if (p.day.startsWith(body.month)) { days[p.day] ||= {count: 0, cover: {id: p.id, kind: 'photo'}}; days[p.day].count++; } return [d.photoLibrary, {days}]; }
    case 'folders-tree': return [d.edge, {top: 'root', folders: [], indexing: false}];
    default: return null;
  }
}
export function cloudAnswer(body, delays) {
  if (body?.action === 'status') return [delays.edge, {ok: true, od: {connected: true, scanning: false, synced_at: when(1), index_done_at: when(900), error: null}, gd: {connected: true, scanning: false, synced_at: when(1), index_done_at: when(900), error: null}}];
  if (body?.action === 'sync') return [6000, {ok: true, od: {fresh: true}, gd: {fresh: true}, reload: false, changed: [], removed: []}];
  if (body?.action === 'folder') return [2500, {added: 0}];
  return null;
}
export const cloudRows = body => body?.p_parent_id ? [] : range(30, i => ({source: body?.p_source || 'od', item_id: `${body?.p_source || 'od'}${i}`, parent_id: null, name: `가상 ${i < 10 ? '폴더' : '파일'} ${i + 1}`, is_folder: i < 10, mime: i < 10 ? null : 'application/pdf', size_bytes: i < 10 ? null : 1000, modified_at: when(i), hash: null, trashed: false, starred: false, library_doc_id: null}));
