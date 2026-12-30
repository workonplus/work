// WORKNOTE PR-3(요청 4393, 설계 docs/design/work-notes-library.md 4절 (가)): 업무 자료 목록에 '업무 메모' 노트를 섞어 보이는 순수 부분
// (화면·네트워크 없음, node --test로 시험). 노트 폴더 표의 서버 표시 work_root(맨 위 '업무 메모')·work(record_ref = 업무 자료 폴더 id, 거울)로
// 노트가 업무 자료의 어느 폴더 자리에 있는지 정한다. work_root 바로 아래 노트 = 업무 자료 '폴더 밖'.
// 표시가 없거나(서버 표시 전·끈 작업공간) work 폴더가 없으면 노트를 하나도 그리지 않는다(지금 화면 그대로).
import {noteLineTitle} from './note-tree.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// 노트 폴더 줄(record_role in work_root·work) → {on, rootId, place: Map(노트 폴더 id → 업무 자료 폴더 id | null(폴더 밖)), mirrorOf: Map(업무 자료 폴더 id → 노트 폴더 id)}.
export function workMirror(rows) {
  const list = Array.isArray(rows) ? rows.filter(r => r && UUID.test(String(r.id || ''))) : [];
  const root = list.find(r => r.record_role === 'work_root');
  const works = list.filter(r => r.record_role === 'work' && UUID.test(String(r.record_ref || '')));
  if (!root || !works.length) return {on: false, rootId: null, place: new Map(), mirrorOf: new Map()};
  const place = new Map([[root.id, null]]), mirrorOf = new Map();
  for (const w of works) { place.set(w.id, w.record_ref); mirrorOf.set(w.record_ref, w.id); }
  return {on: true, rootId: root.id, place, mirrorOf};
}

// 노트 줄 하나가 든 업무 자료 폴더 id(null = 폴더 밖, undefined = 업무 메모 밖이라 보이지 않음).
export function noteLibraryFolder(note, mirror) {
  const meta = plain(note?.metadata) ? note.metadata : {};
  const fid = typeof meta.folder_id === 'string' ? meta.folder_id : '';
  return fid && mirror?.place?.has(fid) ? mirror.place.get(fid) : undefined;
}

// 목록에 섞을 줄: {docs: 노트 줄(파일 줄과 같은 나무에 들어가는 모양, note:true), items: [{document_id, folder_id}](폴더 자리)}.
// libFolders: 지금 보이는 업무 자료 폴더(휴지통·화면에서 막 뺀 폴더는 없음) — 그 폴더가 없으면 그 안 노트도 함께 숨는다(파일과 같은 규칙).
// hidden(note): 잠긴 노트 폴더 판정(feature-lock.js noteHidden 한 곳). match(note): 찾기 글자(없으면 모두). gone: 지금 막 삭제한 노트 id.
export function workNoteRows(notes, mirror, libFolders, {hidden = () => false, match = () => true, gone = new Set()} = {}) {
  if (!mirror?.on) return {docs: [], items: []};
  const live = new Set((libFolders || []).map(f => f.id));
  const docs = [], items = [];
  for (const n of Array.isArray(notes) ? notes : []) {
    if (!n?.id || gone.has(n.id) || n.parent_note_id || n.record_kind) continue;
    const lib = noteLibraryFolder(n, mirror);
    if (lib === undefined || (lib !== null && !live.has(lib))) continue;
    if (hidden(n) || !match(n)) continue;
    docs.push(noteRow(n, lib));
    if (lib) items.push({document_id: n.id, folder_id: lib});
  }
  return {docs, items};
}

export function noteRow(n, lib) {
  return {id: n.id, note: true, title: noteLineTitle(n), updated_at: n.updated_at || n.created_at || '', created_at: n.created_at || '',
    tags: Array.isArray(n.tags) ? n.tags : [], libFolderId: lib, noteFolderId: plain(n.metadata) ? n.metadata.folder_id : null,
    order: plain(n.metadata) && Number.isInteger(n.metadata.order) ? n.metadata.order : null}; // FOLDSORT2: 노트 순서 값(노트 화면 '내가 정한 순서'와 같은 칸)
}

// 날짜 칸(고친 날, 서울 시간 MM.DD). 없으면 빈 글자.
export function noteRowDate(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t + 9 * 3600000).toISOString();
  return d.slice(5, 7) + '.' + d.slice(8, 10);
}

// 노트 줄 메뉴 항목(차례 고정, 파일 전용 항목은 처음부터 없다 — 설계 4절 줄 메뉴 표). goFolder: [폴더로 가기]를 둘 때.
export const NOTE_MENU = Object.freeze(['open', 'rename', 'move', 'view', 'delete']);
// read: 읽는 노트 위의 메뉴 — 이미 열려 있으니 [열기] 자리에 [수정]이 맨 앞(이슈 5467).
export function noteMenuItems({goFolder = false, read = false} = {}) { return [...(read ? ['edit'] : []), ...(goFolder ? ['goto'] : []), ...NOTE_MENU.filter(k => !read || k !== 'open')]; }

// 업무 자료 폴더를 지우기 전에 물을지: 서버 숫자 답(app_library_folder_note_count) → {ask:false} 또는 {ask:true, notes:N}.
export function folderNoteAsk(reply) {
  const n = Number(reply?.notes);
  return reply?.ok === true && reply.on === true && Number.isInteger(n) && n > 0 ? {ask: true, notes: n} : {ask: false};
}
