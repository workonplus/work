// SUMMARY-자료요약노트 ①: 자료 ⋯ [요약 ›] › [직접 쓰기]·[요약 보기] — 요약 노트를 만들거나 있는 것을 연다.
// 저장은 기존 길만 쓴다: 폴더 = app_note_folders(note-folders-data.js), 노트 = createNoteDoc(app_notes, 소유자 RLS). 서버 키·새 표 없음.
// 자료 id·이름은 부르는 쪽(자료실이 읽은 자료 줄)이 주고, 모양은 summary-note-model.mjs가 고정 모양으로만 만든다.
import { createNoteDoc } from './basket-data.js';
import { readNoteFolders, createNoteFolder } from './note-folders-data.js';
import { requestNoteDocOpen } from './basket-note-tasks.js';
import { openOnScreen } from './source-open.js';
import { findSummaryFolder, summaryFolderOrder, summaryTitle, summaryOf, SUMMARY_FOLDER } from './summary-note-model.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const wsOf = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return encodeURIComponent(id); };

// 이 자료를 원문으로 가진 요약 노트(휴지통에 간 것은 서버가 숨김). 가장 최근에 고친 것 하나, 없으면 null.
export async function findSummaryNoteId(docId, rt = window.KPTURuntime) {
  if (typeof docId !== 'string' || !UUID.test(docId)) return null;
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${wsOf(rt)}&kind=eq.note&metadata->summary->>doc=eq.${encodeURIComponent(docId.toLowerCase())}&select=id,updated_at&order=updated_at.desc&limit=1`, {singleFlight: false});
  return Array.isArray(rows) && typeof rows[0]?.id === 'string' ? rows[0].id : null;
}

// '자료 요약' 폴더(맨 위, 이름 같은 것)를 돌려준다. 없으면 만든다. 폴더 표를 못 읽으면(표 없음·일시 실패) 폴더 없이 null — 노트는 그래도 만든다.
export async function ensureSummaryFolder(rt = window.KPTURuntime) {
  const read = await readNoteFolders(rt);
  if (!read.ready) return null;
  const have = findSummaryFolder(read.folders);
  if (have) return {id: have.id, name: SUMMARY_FOLDER};
  const row = await createNoteFolder({name: SUMMARY_FOLDER, parent_id: null, sort_order: summaryFolderOrder(read.folders)}, rt);
  return {id: row.id, name: SUMMARY_FOLDER};
}

// 자료 한 건의 직접 쓰는 요약: 이미 있으면 그 노트 id, 없으면 원문 연결이 있는 빈 노트를 '자료 요약' 폴더에 만든다.
// doc = {id, name}. by는 늘 'user'(AI 길은 ④). 돌려주는 값 = {id, created}.
export async function startSummaryNote(doc, rt = window.KPTURuntime) {
  const docId = typeof doc?.id === 'string' && UUID.test(doc.id) ? doc.id.toLowerCase() : null;
  if (!docId) throw new Error('자료를 확인하지 못했어요.');
  const have = await findSummaryNoteId(docId, rt);
  if (have) return {id: have, created: false};
  const folder = await ensureSummaryFolder(rt);
  const row = await createNoteDoc({title: summaryTitle(doc.name), raw_text: '', markdown: true, ...(folder ? {folder} : {}), summary: {doc: docId, by: 'user', name: doc.name}}, rt);
  if (!row?.id || !summaryOf(row)) throw new Error('요약 노트를 만들지 못했어요.');
  return {id: row.id, created: true};
}

// 만든·있는 요약 노트를 노트 화면에서 연다.
export function openSummaryNote(id, rt = window.KPTURuntime) {
  requestNoteDocOpen(id, rt);
  void openOnScreen('basket');
}

// 자료 id를 가리키는 요약 노트가 있으면 노트 화면에서 열고 true, 없으면 false(알림은 부르는 쪽 몫). 옛 브리핑 밑줄의 [원문에서 보기]가 쓴다.
export async function openSummaryOfDoc(docId, rt = window.KPTURuntime) {
  const id = await findSummaryNoteId(docId, rt);
  if (!id) return false;
  openSummaryNote(id, rt);
  return true;
}
