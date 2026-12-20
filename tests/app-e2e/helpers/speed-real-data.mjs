// SPEEDNAV(요청 #4488, 12/20): '운영과 비슷한' 지연과 자료 양. 모두 지어낸 값이다(실제 이름·기록 없음).
// 지연은 12/20에 실제 앱을 PC 크롬으로 잰 값에 맞춘다: 구글 일정 1.3초, 사진 주소 5.8초, 사진 맞추기 2.6초, 드라이브 목록 3.6초, 표 읽기 0.35초.
// 자료 양은 쪽을 나눠 읽는 길(노트 100줄씩, 자료·폴더 연결 1000줄씩)이 실제로 여러 쪽이 되게 잡는다.
export const REAL_DELAYS = {calendarEvents: 1300, calendarStatus: 800, tasks: 1000, edge: 500, rest: 350, auth: 100,
  photoUrls: 5800, photoSync: 2600, photoLibrary: 1500, photoMonths: 2000, cloudList: 3600};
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
// PostgREST 읽기 흉내: 같음(eq)·목록(in)·범위 쪽(limit·offset)만. 모르는 조건은 거르지 않는다(속도 재기에는 줄 수만 맞으면 된다).
export function selectRows(tables, table, params) {
  let rows = tables[table];
  if (!rows) return null;
  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'or', 'and'].includes(key)) continue;
    const json = /^metadata->>(\w+)$/.exec(key);
    const get = r => json ? r.metadata?.[json[1]] : r[key];
    if (raw.startsWith('eq.')) rows = rows.filter(r => String(get(r)) === raw.slice(3));
    else if (raw.startsWith('in.(')) { const set = new Set(raw.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, ''))); rows = rows.filter(r => set.has(String(get(r)))); }
    else if (raw === 'is.null') rows = rows.filter(r => get(r) == null);
    else if (raw === 'not.is.null') rows = rows.filter(r => get(r) != null);
    else if (json || key.includes('->')) rows = [];
  }
  const from = Number(params.get('offset') || 0), limit = Math.min(1000, Number(params.get('limit') || 1000));
  // PostgREST처럼 고른 칸만 준다(NFT1: 노트 목록은 글 없는 가벼운 줄로 읽고 글은 따로 받는다 — 칸을 무시하면 글이 목록에 묻어 와 따로 받는 길을 못 잰다).
  // 묶어 읽기·별칭·전부(*)가 든 select는 그대로 둔다.
  const select = params.get('select') || '';
  const cols = select && !/[(*:]/.test(select) ? select.split(',') : null;
  return rows.slice(from, from + limit).map(r => (cols ? Object.fromEntries(cols.filter(c => c in r).map(c => [c, r[c]])) : r));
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
