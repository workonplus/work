// 요청 #4954 11: DB 읽기 함수 둘(app_library_auto_spots · app_library_auto_known)과 같은 답을 내는 가짜(시험용).
// 가짜 표로 도는 시험(tests/security/library-files-drive-auto.test.mjs)이 이것으로 '새 길 = 옛 길'을 보이고,
// 진짜 PostgreSQL 시험(tests/auth-handoff/library-auto-asks-db.test.mjs)이 '진짜 함수 = 이 가짜'를 보인다.
// tables: {app_documents, app_library_folder_items, app_notes} 행 배열. a: 함수 인자(p_workspace, p_spots·p_pairs 또는 p_file_ids).
const list = v => (Array.isArray(v) ? v : []);
const byId = (x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);

// 내 토큰 쪽: 휴지통 자료는 보이지 않는다(RLS 숨김). 자리가 이미 같은 것(폴더가 p_pairs에 있고·부모가 하나이고·짝이 그 부모)은 뺀다.
export function fakeSpots(tables, a) {
  const docs = list(tables.app_documents).filter(d => d.workspace_id === a.p_workspace && !d.deleted_at && d.file_id).slice().sort(byId);
  const items = list(tables.app_library_folder_items).filter(i => i.workspace_id === a.p_workspace);
  const rows = [], loose = [];
  for (const d of docs) {
    if (!Object.hasOwn(a.p_spots, d.file_id)) continue;
    const spot = typeof a.p_spots[d.file_id] === 'string' ? a.p_spots[d.file_id] : null;
    const it = items.find(i => i.document_id === d.id);
    if (!it?.folder_id) { loose.push(d.file_id); continue; }
    if (Object.hasOwn(a.p_pairs, it.folder_id) && spot !== null && a.p_pairs[it.folder_id] === spot) continue;
    rows.push({ d: d.id, f: d.file_id, folder: it.folder_id, moved_at: it.moved_at ?? null });
  }
  // 자료가 든 폴더 목록은 파일을 묻지 않은 첫 물음에만 준다(같은 목록을 두 번 보내지 않는다).
  const asked = Object.keys(a.p_spots).length;
  return { rows, loose, filled: asked ? [] : [...new Set(items.map(i => i.folder_id).filter(Boolean))], asked };
}
// 서비스 역할 쪽: 휴지통 자료·휴지통 노트까지 본다.
export function fakeKnown(tables, a) {
  const reg = new Set(), note = new Set();
  for (const d of list(tables.app_documents).filter(d => d.workspace_id === a.p_workspace)) {
    if (d.file_id) reg.add(d.file_id);
    for (const p of list(d.previous_files)) if (p && typeof p === 'object' && typeof p.file_id === 'string') reg.add(p.file_id);
  }
  for (const n of list(tables.app_notes).filter(n => n.workspace_id === a.p_workspace)) for (const x of list(n.attachments)) if (x && typeof x === 'object' && typeof x.drive_file_id === 'string') note.add(x.drive_file_id);
  const ids = [...new Set(a.p_file_ids)];
  return { fresh: ids.filter(x => !reg.has(x)), noted: ids.filter(x => note.has(x)), asked: a.p_file_ids.length };
}
