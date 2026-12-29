// 요청 4488(CC130): 시작 화면이 맨 처음 묻는 우리 서버 읽기 주소. 앱 시작(loader-v2.js)이 소속·잠금 확인 직후 미리 보내 두고(KPTURuntime.prefetch — 메모리만),
// 화면이 같은 주소를 처음 물을 때 그 결과를 받아 쓴다. 구글 읽기(홈 오늘)는 home-first-reads.mjs.
// 전에는 화면 프로그램을 다 받고 실행한 뒤에야 폴더를 물어, 폴더 → 노트 → 기록으로 이어지는 기다림이 그 뒤에 그대로 더해졌다(식물 실측: 0.9초에 물을 수 있는 것을 1.6초에 물음).
// 여기에는 잠금 대상이 아닌 화면의, 작업공간만 알면 주소가 정해지는 첫 읽기만 둔다. 앱 전체 잠금이면 부르는 쪽(loader)이 보내지 않는다.
export const FIELDS_BASE = 'id,parent_id,name,sort_order,created_at';
export const FIELDS_FULL = FIELDS_BASE + ',record_role,record_ref,color,note_sort,props_def,table_view';
// 칸을 안 주면 목록 한 벌(list-sync.mjs)의 첫 읽기 주소(모든 칸 + 줄 지문)다: 미리 보내는 주소와 readNoteFolders의 첫 물음이 이것 하나라 늘 같다
// (다르면 미리 보낸 결과를 못 받는다). 지문을 모르는 서버에서 예전처럼 읽을 때만 칸을 준다.
// 서버는 한 번에 1,000줄까지만 주므로 쪽으로 잇는다(읽는 쪽이 readPages). 순서는 번호(id)로 끝나 쪽 사이에서 겹치거나 빠지지 않는다.
export const NOTE_FOLDERS_PAGE = 1000;
export const noteFoldersPath = (workspaceId, offset = 0, fields = FIELDS_FULL + ',m:app_note_folders_mark') => `/rest/v1/app_note_folders?workspace_id=eq.${workspaceId}&select=${fields}&order=sort_order.asc,created_at.asc,id.asc&limit=${NOTE_FOLDERS_PAGE}&offset=${offset}`;

// NFT1(요청 4855번): 노트 목록 첫 읽기 — 글(raw_text·doc)을 뺀 칸만, 한 쪽 1,000개씩. 첫 물음부터 두 쪽을 함께 묻는다(2,000개까지 기다림 한 번).
// 칸을 안 주면 목록 한 벌(list-sync.mjs 'notes')의 첫 읽기 주소(+ 줄 지문)이고, 지문을 모르는 서버에서 예전처럼 읽을 때만 칸을 준다(basket-data.js readNoteList).
// 주소가 다르면 미리 보낸 결과를 못 받는다.
export const NOTE_LIST_PAGE = 1000, NOTE_LIST_LANES = 2;
export const NOTE_LIST_BASE = 'id,title,occurred_at,created_at,updated_at,archived_at,ai_export_allowed,attachments,metadata,tags,props';
export const NOTE_LIST_FIELDS = NOTE_LIST_BASE + ',parent_note_id,record_kind,record_ref';
export const noteListPath = (workspaceId, offset = 0, fields = NOTE_LIST_FIELDS + ',m:app_notes_mark') => `/rest/v1/app_notes?workspace_id=eq.${workspaceId}&kind=eq.note&select=${fields}&order=updated_at.desc,id.desc&limit=${NOTE_LIST_PAGE}&offset=${offset}`;

const FOLDER_VIEWS = new Set(['plants', 'wardrobe']);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// 요청 5177: 글 하나의 주소(?view=basket&note=<id>)는 그 번호가 노트인지 잊지 말기 글인지 먼저 읽는다(note-address.js가 같은 주소로 묻는다). 종류만 — 글은 읽지 않는다.
export const noteKindPath = (workspaceId, noteId) => `/rest/v1/app_notes?id=eq.${noteId}&workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id,kind&limit=1`;
export function noteAddressId(search) {
  const place = new URLSearchParams(search || ''), id = place.get('note') || '';
  return place.get('view') === 'basket' && !place.has('doc') && UUID.test(id) ? id.toLowerCase() : '';
}
export function viewFirstReadPaths(search, workspaceId) {
  const place = new URLSearchParams(search || ''), view = place.get('view'), id = UUID.test(String(workspaceId || '')) ? workspaceId : '';
  if (id && noteAddressId(search)) return [noteKindPath(id, noteAddressId(search))];
  if (id && view === 'basket' && place.get('pane') === 'note') return [noteFoldersPath(id), ...Array.from({length: NOTE_LIST_LANES}, (_, i) => noteListPath(id, i * NOTE_LIST_PAGE))];
  return id && FOLDER_VIEWS.has(view) ? [noteFoldersPath(id)] : [];
}
