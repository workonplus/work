// The shared runtime supplies JWTs; the existing owner RLS decides access.
// No note content or drafts are persisted in browser storage.
import { noteTasks } from './basket-note-tasks.js';
import { buildSummaryMeta } from './summary-note-model.mjs'; // SUMMARY-자료요약노트 ①
import { orderedDocumentCategories, categoryLabel, categoryOf } from './document-categories.js';
import { requestsGuard } from './update-requests.js';
import { noteJournalAt, journalGuard, othersGuard, MOVED_KEY } from './update-journal.js';
import { bodyWithoutTitleLine } from './note-markdown.mjs';
import { attachmentName } from './attachment-name.mjs';
import {word} from './brand/brand.mjs';
import {attachEntry} from './same-file-model.mjs'; // DUP1: 붙일 노트 첨부 한 칸(서버에서 다시 읽은 줄로)
import {cleanWorn} from './worn-days.mjs'; // LIFE-L2 입은 날 목록 모양(옷장 계산 묶음을 끌고 오지 않게 가벼운 파일에서)
import {readPages, eachLane} from './page-reads.mjs';
import {addLists, listInfo, listRead, markField, readList, readStamps} from './list-sync.mjs';
import {NOTE_LIST_BASE, NOTE_LIST_FIELDS, NOTE_LIST_PAGE, NOTE_LIST_LANES, noteListPath} from './view-first-reads.mjs';
import {stampDoc} from './note-doc.mjs';
import {cleanDoc} from './ed-schema.mjs';
import {sameRecord} from './record-doc.mjs';
import {saveIfSame, saveColumns, sameValue, versionGuard} from './save-guard.mjs'; // 앱 점검 03: 고치려는 글이 그사이 바뀌었으면 저장하지 않는다
import {createOnce, outcomeUnknown} from './create-once.mjs'; // 앱 점검 04: 답이 끊긴 새로 만들기를 다시 눌러도 하나만
import {validateProps} from './note-props-model.mjs'; // NTP 노트 속성 값 검사(서버 표 검사와 같은 규칙)
const PAGE_SIZE = 100;
// 기록 넣기 01(docs/design/note-record-embed.md 2-4): 노트 본문을 보내는 세 곳(saveNoteDoc·saveImportedNote·createNoteDoc)이 블록 세대 표시 g를 찍는다.
// 서버는 이 표시로 '넣은 기록 블록을 아는 판이 저장했다'를 안다. 읽을 때는 cleanDoc이 떨어뜨린다.
export function validateNoteText(raw_text) {
  if (typeof raw_text !== 'string' || !raw_text.trim()) throw new Error('글을 입력해 주세요.');
  // PostgreSQL length(text) counts Unicode characters, not UTF-16 code units.
  if ([...raw_text].length > 20000) throw new Error('글은 20,000자까지 저장할 수 있습니다.');
  return raw_text;
}
function workspace(rt) {
  const id = rt.context.read()?.workspace?.id;
  if (!id) throw new Error('업무 공간을 확인할 수 없어요.');
  return encodeURIComponent(id);
}
function savedRow(rows) {
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('저장 결과를 확인할 수 없어요. 접근 권한을 확인해 주세요.');
  return rows[0];
}
// 앱 점검 04: app_notes 새 줄은 화면이 정한 id로 보낸다 — 답이 끊겨 실패로 보인 저장을 다시 눌러도 하나만 생긴다(create-once.mjs).
//   print = 같은 입력인지 견줄 내용, post(id) = 그 id로 넣기. '이미 있음'이면 그 id를 내 권한으로 다시 읽는다.
function createNoteRow(kind, workspace_id, print, post, rt) {
  return createOnce(`${kind}:${rt.context.read()?.user?.id || ''}:${workspace_id}`, print, {post,
    read: async id => { const rows = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(workspace_id)}`, {singleFlight:false}); return Array.isArray(rows) && rows.length === 1 ? rows[0] : null; }});
}
// ED③ 업데이트: doc (optional) is the new editor's saved form, written with the letters in the same insert (설계 3.1·11.3).
export async function createNote({raw_text, ai_export_allowed, occurred_at, doc}, rt = window.KPTURuntime) {
  validateNoteText(raw_text);
  const workspace_id = rt.context.read()?.workspace?.id;
  workspace(rt);
  return createNoteRow('note', workspace_id, {raw_text, doc, ai_export_allowed, occurred_at},
    async id => savedRow(await rt.api('/rest/v1/app_notes', {method:'POST', prefer:'return=representation', body:{id, workspace_id, raw_text, ...(doc ? {doc} : {}), ...(ai_export_allowed === undefined ? {} : {ai_export_allowed}), ...(occurred_at === undefined ? {} : {occurred_at})}})), rt);
}
// ED③ 업데이트: an update made with files is created by the basket-files upload (letters only); its saved form is put on afterwards.
// Only a basket row that has no saved form yet takes it (doc is null), so a form already there is never replaced. The letters are
// not touched. A refusal throws; the caller says the letters are saved and the formats are not.
export async function attachNoteDoc(id, doc, rt = window.KPTURuntime) {
  if (!doc || typeof doc !== 'object') return null;
  const saved = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.basket&doc=is.null&select=id,updated_at`, {method:'PATCH', prefer:'return=representation', body:{doc}});
  if (!Array.isArray(saved) || saved.length !== 1) throw new Error('서식을 저장하지 못했어요.');
  return saved[0];
}
// ED③ 업데이트: the update's big window (and its edit) saves the saved form with the letters in one PATCH that applies only while the
// row is still the version the editor opened (updated_at): an update changed in another tab or device is refused (code note_changed),
// nothing is overwritten. Same contract as saveNoteDoc for notes.
export async function saveUpdateDoc(id, {raw_text, doc, version}, rt = window.KPTURuntime) {
  validateNoteText(raw_text);
  if (!doc || typeof doc !== 'object') throw new Error('서식을 확인해 주세요.');
  if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw Object.assign(new Error('글을 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  const where = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.basket&updated_at=eq.${encodeURIComponent(version)}`;
  const saved = await rt.api(where, {method:'PATCH', prefer:'return=representation', body:{raw_text, doc, updated_at:new Date().toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('글이 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return saved[0];
}
export async function updateNote(id, changes, rt = window.KPTURuntime) {
  const body = {updated_at:new Date().toISOString()};
  // ED③ 노트 (설계 3.1·11.3): this is a letters-only edit (the update screen's text box). A row that carries a saved form (doc, e.g. a note
  // moved back to the basket) would then keep a form that no longer matches its letters, so the form is dropped with the same write.
  // 앱 점검 03: 글을 바꾸는 호출은 방금 읽은 판(version, updated_at)을 함께 준다 — 그 판일 때만 고친다(아니면 note_changed). 화면은 saveUpdateText를 부른다.
  let guard = '';
  if (Object.hasOwn(changes, 'raw_text')) {
    body.raw_text = validateNoteText(changes.raw_text); body.doc = null;
    if (changes.version === undefined) throw Object.assign(new Error('글을 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
    guard = versionGuard(changes.version);
  }
  if (Object.hasOwn(changes, 'ai_export_allowed')) body.ai_export_allowed = changes.ai_export_allowed;
  if (Object.hasOwn(changes, 'archived_at')) body.archived_at = changes.archived_at;
  const rows = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}${guard}`, {method:'PATCH', prefer:'return=representation', body});
  if (guard && Array.isArray(rows) && !rows.length) throw Object.assign(new Error('글이 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return savedRow(rows);
}
// 앱 점검 03: 잊지 말기 글 저장 한 곳(글 칸·큰 창). base = 고치기를 시작할 때의 글·서식. 저장 직전 다시 읽어 글·서식이 그대로면 그 판에 저장하고,
// 첨부·보류처럼 다른 칸만 바뀌었으면 막지 않는다. 글이 바뀌었으면 저장하지 않고 note_changed(error.fresh = 지금 글).
export async function saveUpdateText(id, {raw_text, doc = null, base}, rt = window.KPTURuntime) {
  validateNoteText(raw_text);
  return saveIfSame({
    read: () => readBasketNote(id, rt),
    same: fresh => sameRecord(fresh, base, 'raw_text') || sameRecord(fresh, {raw_text, doc}, 'raw_text'), // 뒤쪽: 답이 끊겼던 내 저장
    write: fresh => doc ? saveUpdateDoc(id, {raw_text, doc, version:fresh.updated_at}, rt) : updateNote(id, {raw_text, version:fresh.updated_at ?? null}, rt),
  });
}
// 요청 4488: 여러 쪽 읽기는 공용 page-reads.mjs 한 곳(첫 쪽이 꽉 찼을 때만 다음 쪽들을 함께, 하나라도 실패하면 전체 실패).
const pages = (path, rt, {key = '', onPage = null} = {}) => readPages(offset => rt.api(`${path}&limit=${PAGE_SIZE}&offset=${offset}`), {size: PAGE_SIZE, key, onPage});
// 이 글들의 연결(링크 줄)만 읽는다(할 일 연결은 아님).
const linksOf = (ids, rt) => pages(`/rest/v1/app_record_links?workspace_id=eq.${workspace(rt)}&note_id=in.(${ids.map(encodeURIComponent).join(',')})&select=id,note_id,status,summary,origin,project_id,organization_id,meeting_id,document_id,bundle_id,project:app_spaces(name,status),organization:app_suborganizations(name),meeting:app_meetings!app_record_links_meeting_id_fkey(title,series_name),document:app_documents(title,category),bundle:app_reference_bundles(name)&order=id.asc`, rt);
// app_notes also holds notes, work lines and diary rows (MEMO-노트·JOURNAL-일지); each list reads one kind only.
async function readKind(kind, fields, order, rt) {
  const scope = `workspace_id=eq.${workspace(rt)}`;
  // SPEEDNAV(요청 4488): 글 한 쪽(100개)이 오는 대로 그 글들의 연결을 곧바로 묻는다 — 전에는 글을 다 받은 뒤에야 연결을 물었다(순서는 쪽 차례 그대로).
  const groups = [];
  const notes = await pages(`/rest/v1/app_notes?${scope}&kind=eq.${kind}&select=${fields}&order=${order}`, rt, {key: `notes:${kind}`,
    onPage: (rows, page) => { groups[page] = linksOf(rows.map(n => n.id), rt); groups[page].catch(() => {}); }});
  const links = (await Promise.all(groups)).flat();
  return {notes, links};
}
// 나가는 데이터 06(요청 4954): 업데이트 줄은 앱에 한 벌(list-sync.mjs 'updates')이고, 다시 읽을 때는 바뀐 줄만 받는다(글은 줄 지문에 내용으로 들어 있다).
// 서식(doc)은 줄에 넣지 않고 줄 지문과 함께 따로 들어, 없거나 지문이 바뀐 줄 것만 받는다. 연결 줄·첨부가 들어간 자료는 이름이 다른 표에서 오므로,
// 그 표들의 판이 마지막으로 읽은 때와 모두 같을 때만 가진 것을 쓴다(하나라도 다르면 전처럼 다시 읽는다). 모두 탭 메모리이고 주인이 바뀌면 함께 버려진다.
// 참고 묶음 이름(app_reference_bundles)은 판에 없다: 화면에서 고칠 길이 없는 표라 이름이 바뀌지 않는다.
const UPDATE_FIELDS = 'id,raw_text,occurred_at,created_at,updated_at,archived_at,ai_export_allowed,attachments,metadata';
const UPDATE_ORDER = 'occurred_at.desc,id.desc', UPDATE_PAGE = 1000, DOC_ONLY = 'id,doc';
addLists({updates: {table: 'app_notes', key: 'id', where: '&kind=eq.basket', page: UPDATE_PAGE, lanes: 2, order: [['occurred_at', 'time', 'desc'], ['id', 'text', 'desc']],
  first: (ws, offset) => `/rest/v1/app_notes?workspace_id=eq.${encodeURIComponent(ws)}&kind=eq.basket&select=${UPDATE_FIELDS},${markField('app_notes')}&order=${UPDATE_ORDER}&limit=${UPDATE_PAGE}&offset=${offset}`}});
const LINK_LISTS = ['note_links', 'spaces', 'suborgs', 'meetings', 'documents'], FILED_LISTS = ['documents', 'spaces', 'suborgs'];
// 판이 그때와 같으면 가진 답(읽는 중이면 그 읽기)을 쓰고, 다르면 다시 읽는다. 실패한 읽기는 남기지 않는다. stamps가 없으면(판만 못 물은 때) 늘 읽는다.
const stampKey = (lists, stamps) => lists.map(list => stamps[list]).join('|');
function keep(memo, name, key, read) {
  const had = memo.get(name), entry = {key};
  entry.value = read(had?.key === key ? had.value.catch(() => null) : null);
  memo.set(name, entry);
  entry.value.catch(() => { if (memo.get(name) === entry) memo.delete(name); });
  return entry.value;
}
// 연결 줄: 딸린 판(연결·사업·조직·회의·자료)이 같으면 가진 줄을 쓰고, 그사이 새로 생긴 업데이트 것만 더 묻고 없어진 업데이트 것은 뺀다.
// 순서는 전과 같다(업데이트 100개 묶음 차례 → 연결 번호 순).
async function updateLinks(memo, stamps, notes, rt) {
  const ids = notes.map(note => note.id);
  if (!stamps) return readNoteLinks(ids, rt);
  const {links} = await keep(memo, 'links', stampKey(LINK_LISTS, stamps), async before => {
    const base = await before, now = new Set(ids), add = base ? ids.filter(id => !base.ids.has(id)) : ids;
    if (base && !add.length && base.ids.size === now.size) return base;
    return {ids: now, links: [...(base ? base.links.filter(link => now.has(link.note_id)) : []), ...(add.length ? await readNoteLinks(add, rt) : [])]};
  });
  const group = new Map(ids.map((id, at) => [id, Math.floor(at / PAGE_SIZE)]));
  return structuredClone(links).sort((a, b) => group.get(a.note_id) - group.get(b.note_id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
// 첨부가 들어간 자료: 자료·사업·조직 판과 업데이트에 붙은 파일 번호들이 같으면 가진 답을 쓴다. 읽기 실패는 전처럼 빈 목록(남기지 않음).
async function updateFiledDocs(memo, stamps, notes, rt) {
  if (!stamps) return readFiledDocs(notes, rt);
  const key = stampKey(FILED_LISTS, stamps) + '|' + driveIds(notes).sort().join(',');
  try { return structuredClone(await keep(memo, 'filed', key, async before => (await before) || readFiledDocsStrict(notes, rt))); } catch { return []; }
}
async function addUpdateDocs(notes, marks, memo, rt) {
  let held = memo.get('doc');
  if (!held) memo.set('doc', held = new Map());
  for (const id of [...held.keys()]) if (!marks.has(id)) held.delete(id);
  const need = notes.filter(note => !held.has(note.id) || held.get(note.id).mark !== marks.get(note.id));
  if (need.length) {
    const base = `/rest/v1/app_notes?workspace_id=eq.${workspace(rt)}&kind=eq.basket&doc=not.is.null`, groups = [];
    for (let at = 0; at < need.length; at += PAGE_SIZE) groups.push(need.slice(at, at + PAGE_SIZE).map(note => note.id));
    // 많이 모자라면(처음 열 때) 번호를 늘어놓지 않고 서식이 있는 줄을 1,000줄씩 받는다.
    const rows = groups.length > 2 ? await readPages(offset => rt.api(`${base}&select=${DOC_ONLY}&order=id.asc&limit=${UPDATE_PAGE}&offset=${offset}`), {size: UPDATE_PAGE, key: 'updates:doc'})
      : (await eachLane(groups, ids => rt.api(`${base}&id=${inIds(ids)}&select=${DOC_ONLY}`, {singleFlight: false}))).flat();
    const got = new Map(rows.map(row => [row.id, row.doc]));
    for (const note of need) held.set(note.id, {mark: marks.get(note.id), doc: got.get(note.id) ?? null});
  }
  for (const note of notes) { const kept = held.get(note.id).doc; note.doc = kept && structuredClone(kept); }
}
// doc: also read each update's saved form (the basket screen shows it; the journal and the hand-off read letters only).
export async function readBasket(rt = window.KPTURuntime, {doc = false} = {}) {
  workspace(rt);
  // 이미 읽은 적이 있으면 딸린 표의 판을 업데이트 판과 같은 때(한 요청으로) 묻는다. 처음에는 줄을 받아 판을 아는 서버인지 본 뒤에 묻는다.
  const early = listRead('updates', rt) ? readStamps(LINK_LISTS, {rt}) : null;
  early?.catch(() => {});
  const notes = await readList('updates', {rt}), info = listInfo(notes);
  if (!info) return readBasketWhole(rt, doc); // 판을 모르는 서버: 예전 그대로
  const stamps = await (early || readStamps(LINK_LISTS, {rt})), memo = info.notes;
  const [links, docs] = await Promise.all([updateLinks(memo, stamps, notes, rt), updateFiledDocs(memo, stamps, notes, rt), doc ? addUpdateDocs(notes, info.marks(), memo, rt) : null]);
  return {notes, links, docs};
}
async function readBasketWhole(rt, doc) {
  const result = await readKind('basket', 'id,raw_text,' + (doc ? 'doc,' : '') + 'occurred_at,created_at,updated_at,archived_at,ai_export_allowed,attachments,metadata', UPDATE_ORDER, rt);
  return {...result, docs: await readFiledDocs(result.notes, rt)};
}
// BUG-자료넣기미분류: [자료로 넣기] puts a memo's files into a project or an organization as library documents
// (app_documents.project_id / organization_id; UI-바구니첨부메모 PR 3) without a record link. Which project or
// organization holds each attachment is read from those documents (same Drive file id, first registered one,
// as basket-file-docs.js does); no new state is stored. A failed read only hides the
// "○○ · 자료" lines, it never blocks the basket.
const DRIVE_ID = /^[A-Za-z0-9_-]{1,255}$/;
const driveIds = notes => [...new Set(notes.flatMap(n => Array.isArray(n.attachments) ? n.attachments : []).map(f => String(f?.drive_file_id || '')).filter(id => DRIVE_ID.test(id)))];
const readFiledDocs = (notes, rt) => readFiledDocsStrict(notes, rt).catch(() => []);
async function readFiledDocsStrict(notes, rt) {
  const ids = driveIds(notes);
  if (!ids.length) return [];
  {
    const scope = `workspace_id=eq.${workspace(rt)}`, first = new Map();
    for (let start = 0; start < ids.length; start += PAGE_SIZE) {
      for (const row of await pages(`/rest/v1/app_documents?${scope}&file_id=in.(${ids.slice(start, start + PAGE_SIZE).join(',')})&select=id,file_id,project_id,organization_id,category&order=created_at.asc,id.asc`, rt))
        if (row?.file_id && !first.has(row.file_id)) first.set(row.file_id, row);
    }
    const docs = [...first.values()].filter(row => row.project_id || row.organization_id);
    const names = async (table, ids) => {
      const found = new Map(), unique = [...new Set(ids)];
      for (let start = 0; start < unique.length; start += PAGE_SIZE) {
        const list = unique.slice(start, start + PAGE_SIZE).map(encodeURIComponent).join(',');
        for (const row of await pages(`/rest/v1/${table}?${scope}&id=in.(${list})&select=id,name&order=id.asc`, rt)) found.set(row.id, row.name);
      }
      return found;
    };
    const projectNames = await names('app_spaces', docs.map(row => row.project_id).filter(Boolean));
    const organizationNames = await names('app_suborganizations', docs.map(row => row.organization_id).filter(Boolean));
    return docs.map(row => ({id: row.id, file_id: row.file_id, project_id: row.project_id || null, organization_id: row.organization_id || null, category: row.category ?? null, project: {name: projectNames.get(row.project_id) || ''}, organization: {name: organizationNames.get(row.organization_id) || ''}}));
  }
}
// The organizations that hold this memo's attachments as documents, once each, in attachment order.
export function filedOrganizations(note, docs = []) {
  const byFile = new Map(docs.map(doc => [doc.file_id, doc])), seen = new Map();
  for (const file of Array.isArray(note?.attachments) ? note.attachments : []) {
    const doc = byFile.get(String(file?.drive_file_id || ''));
    if (doc?.organization_id && !seen.has(doc.organization_id)) seen.set(doc.organization_id, {organization_id: doc.organization_id, name: doc.organization?.name || word('조직')});
  }
  return [...seen.values()];
}
// The projects that hold this memo's attachments as documents, once each, in attachment order.
export function filedProjects(note, docs = []) {
  const byFile = new Map(docs.map(doc => [doc.file_id, doc])), seen = new Map();
  for (const file of Array.isArray(note?.attachments) ? note.attachments : []) {
    const doc = byFile.get(String(file?.drive_file_id || ''));
    if (doc?.project_id && !seen.has(doc.project_id)) seen.set(doc.project_id, {project_id: doc.project_id, name: doc.project?.name || word('사업영역')});
  }
  return [...seen.values()];
}
// V90-TG1 노트 태그 칸: 태그만 바꾸는 저장(읽기 화면의 [+ 태그]·칩 ×). 본문·제목은 보내지 않는다(본문 #글자는 태그가 아니다).
// 다른 노트 저장과 같은 owner-RLS PATCH, 읽은 판(updated_at)이 그대로일 때만 바뀐다(다른 곳에서 바뀌었으면 note_changed).
export function validateNoteTags(tags) {
  if (!Array.isArray(tags) || tags.length > 50 || tags.some(t => typeof t !== 'string' || !t || [...t].length > 40)) throw new Error('태그를 확인해 주세요.');
  return tags;
}
export async function saveNoteTags(id, {tags, version}, rt = window.KPTURuntime, now = new Date()) {
  const checked = validateNoteTags(tags);
  if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw Object.assign(new Error('노트를 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  const where = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note&updated_at=eq.${encodeURIComponent(version)}&select=${noteFields()}`;
  const saved = await rt.api(where, {method:'PATCH', prefer:'return=representation', body:{tags:checked, updated_at:now.toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return saved[0];
}
// NRC1 노트 읽기 화면 체크(마크다운 노트): 글자만 바꾸는 저장 — 읽기 화면에서 체크 줄의 `[ ]`↔`[x]` 한 글자를 바꾼 글. 태그 저장과 같은 owner-RLS PATCH,
// 읽은 판(updated_at)이 그대로일 때만(다른 곳에서 바뀌었으면 note_changed, 덮지 않음). 제목·서식(doc)·metadata는 보내지 않는다(마크다운 노트 그대로).
// 이름: 옷장 메모의 saveNoteLetters(아래, 묻고 내 글로 저장하는 길)와 다른 길이라 이름을 따로 둔다 — 체크는 그사이 바뀌었으면 묻지 않고 최신 글을 다시 읽는다.
export async function saveNoteCheckLetters(id, {raw_text, version}, rt = window.KPTURuntime, now = new Date()) {
  const text = validateNoteBody(raw_text);
  if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw Object.assign(new Error('노트를 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  const where = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note&updated_at=eq.${encodeURIComponent(version)}&select=${noteFields()}`;
  const saved = await rt.api(where, {method:'PATCH', prefer:'return=representation', body:{raw_text:text, updated_at:now.toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return saved[0];
}
// NTP 노트 속성(요청 3640번): 값(app_notes.props, migration 20261211080000)만 바꾸는 저장. 태그와 같은 owner-RLS PATCH, 읽은 판(updated_at)이
// 그대로일 때만(다른 곳에서 바뀌었으면 note_changed), 속성도 내용이라 수정한 날을 지금으로 옮긴다(설계 결정 ⑦). 숨은 값(다른 폴더 칸 값)도 함께 보낸다.
export async function saveNoteProps(id, {props, version}, rt = window.KPTURuntime, now = new Date()) {
  const checked = validateProps(props);
  if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw Object.assign(new Error('노트를 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  const where = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note&updated_at=eq.${encodeURIComponent(version)}&select=${noteFields()}`;
  const saved = await rt.api(where, {method:'PATCH', prefer:'return=representation', body:{props:checked, updated_at:now.toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return saved[0];
}
// NOTE-날짜3가지(요청 3641): 노트 날짜 = app_notes.occurred_at(처음부터 있던 칸, not null 기본값 = 만든 때 — 빈 값이 없어 채울 것도 없다).
// 만든 날(created_at)·고친 날(updated_at)은 서버 값 그대로, 사용자는 노트 날짜만 고친다. 날짜(YYYY-MM-DD) 하나를 받아 서울 그날 정오로 둔다
// (어느 시간대에서 읽어도 같은 날). 읽은 판(updated_at)이 그대로일 때만 저장하고(다른 곳에서 바뀌었으면 거절), 고친 날도 지금으로 옮긴다.
// 기록 노트(본문에 날짜 줄이 있는 노트)의 날짜는 기록이 정하므로 화면이 이 함수를 부르지 않는다.
export const NOTE_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function noteDayValue(day) {
  const m = NOTE_DAY_RE.exec(String(day || ''));
  if (!m) return null;
  const at = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00+09:00`);
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== `${m[1]}-${m[2]}-${m[3]}` ? null : at.toISOString();
}
export async function saveNoteDay(id, {day, version}, rt = window.KPTURuntime, now = new Date()) {
  const at = noteDayValue(day);
  if (!at) throw Object.assign(new Error('날짜를 확인해 주세요.'), {code:'note_day_invalid'});
  if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw Object.assign(new Error('노트를 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  const where = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note&updated_at=eq.${encodeURIComponent(version)}&select=${noteFields()}`;
  const saved = await rt.api(where, {method:'PATCH', prefer:'return=representation', body:{occurred_at:at, updated_at:now.toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return saved[0];
}
// MEMO-노트: notes are listed by the day they were last changed.
// ED③ 노트: doc = the new editor's saved form ({v:'ed1', doc}; null = a note written before it, shown the old way).
// V90-TG1: tags = 노트 태그 칸(app_notes.tags, migration 20261208210000 — 이 화면은 그 칸이 운영에 적용된 뒤에만 배포한다).
// NTP: props = 노트 속성 값(app_notes.props, migration 20261211080000 — 이 화면은 그 칸이 운영에 적용된 뒤에만 배포한다).
const NOTE_FIELDS = NOTE_LIST_BASE + ',raw_text,doc'; // 목록 칸(view-first-reads.mjs 한 곳) + 글
// NOTE-하위노트: 상위 노트 칸(app_notes.parent_note_id, migration 20261203120000)이 서버에 아직 없으면 지금 칸들로만 읽고(parentColumn=false)
// 하위 노트 기능만 '준비 중'으로 둔다(메뉴 항목 없음). 칸이 있으면 모든 노트 읽기·저장 답에 같이 받아, 저장 뒤에도 하위 노트가 최상위로 튀지 않는다.
let parentColumn = null;
// NTK1: 서버가 만든 사업 보고 노트 표시(record_kind·record_ref, migration 20261210100000) — 영역 폴더 안 종류 묶음(report-group-model.mjs)이 읽는다.
// 칸이 아직 없으면(적용 전) 이 둘만 빼고 읽는다(recordColumn=false, 묶음 없이 지금처럼).
let recordColumn = null;
const RECORD_FIELDS = ',record_kind,record_ref';
export const noteParentReady = () => parentColumn === true;
// NRI2(요청 4088): 조직 노트(record_kind 'org')는 날짜 줄이 하나도 없어도 서버 함수로 저장하고 맨 위 [+ 기록]을 보인다 — 위 RECORD_FIELDS로 받는 record_kind를 읽는다. 읽기 전용(사람이 바꿀 수 없음 — 서버 지킴이).
const noteFields = () => (parentColumn ? NOTE_FIELDS + ',parent_note_id' + (recordColumn ? RECORD_FIELDS : '') : NOTE_FIELDS);
const missingParentColumn = error => /42703|PGRST204|parent_note_id|record_kind|record_ref|column .* does not exist/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`)
  && !/404|PGRST205|42P01/.test(`${error?.status || ''} ${error?.code || ''}`);
// NFT1(요청 4855번): 노트 목록은 글(raw_text)·서식(doc)을 뺀 가벼운 줄로 한 번에 읽는다(폴더 나무·개수·날짜·고정·태그·잠금 판정에 필요한 칸은 모두 있다).
// 글은 readNoteBodies가 id로 따로 받는다(화면 쪽 순서·합치기 규칙은 note-bodies.mjs 한 곳). 전에는 노트 전체 글을 100개씩 다 받은 뒤에야 폴더가 보였다.
// 칸이 아직 없는 서버면(위 parentColumn·recordColumn) 그 칸을 빼고 다시 읽는다.
// 나가는 데이터 05(요청 4954): 목록은 앱에 한 벌(list-sync.mjs 'notes')이고, 다시 읽을 때는 바뀐 줄만 받는다. 줄은 늘 새 사본이라 화면이 글을 붙여도 된다.
// onFresh: 가진 것이 있으면 기다리지 않고 주고, 뒤에서 맞춰 달라졌을 때만 새 줄로 부른다(readList). 판을 모르는 서버면 아래 예전 길로 통째로 읽는다.
export async function readNoteList(rt = window.KPTURuntime, {onFresh = null} = {}) {
  workspace(rt);
  const shared = await readList('notes', {rt, onFresh});
  if (shared) { parentColumn = true; recordColumn = true; return shared; }
  const read = fields => readPages(offset => rt.api(noteListPath(workspace(rt), offset, fields)), {size: NOTE_LIST_PAGE, key: 'notes:list', lanes: NOTE_LIST_LANES});
  if (parentColumn !== false && recordColumn !== false) {
    try { const got = await read(NOTE_LIST_FIELDS); parentColumn = true; recordColumn = true; return got; }
    catch (error) { if (!missingParentColumn(error)) throw error; recordColumn = false; }
  }
  if (parentColumn !== false) {
    try { const got = await read(NOTE_LIST_BASE + ',parent_note_id'); parentColumn = true; return got; }
    catch (error) { if (!missingParentColumn(error)) throw error; parentColumn = false; }
  }
  return read(NOTE_LIST_BASE);
}
const inIds = ids => `in.(${ids.map(encodeURIComponent).join(',')})`;
const rowsByIds = async (ids, fields, rt) => {
  if (!ids.length) return [];
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${workspace(rt)}&kind=eq.note&id=${inIds(ids)}&select=${fields}`, {singleFlight:false});
  if (!Array.isArray(rows)) throw new Error('노트를 확인하지 못했어요.');
  return rows;
};
// 노트 글 묶음(한 번에 100개까지 — 부르는 쪽이 나눔). 판(updated_at)을 함께 받아, 화면이 가진 줄과 같은 판일 때만 합친다.
export const readNoteBodies = (ids, rt = window.KPTURuntime) => rowsByIds(ids, 'id,updated_at,raw_text,doc', rt);
// 줄 제목·미리보기에 쓰는 글만(서식 없이) — 부르는 쪽이 100개씩 나눈다(note-title-text.js).
export const readNoteTexts = (ids, rt = window.KPTURuntime) => rowsByIds(ids, 'id,updated_at,raw_text', rt);
// 노트 판(updated_at)만 100개씩 — 화면이 든 줄이 서버와 같은 판인지 한 번에 견줄 때(옷장 시트, 요청 4954).
export async function readNoteVersions(ids, rt = window.KPTURuntime) {
  const out = new Map();
  for (let at = 0; at < ids.length; at += PAGE_SIZE) for (const row of await rowsByIds(ids.slice(at, at + PAGE_SIZE), 'id,updated_at', rt)) out.set(row.id, row.updated_at);
  return out;
}
// 그사이 다른 곳에서 바뀐 노트는 줄 전체를 다시 읽는다.
export const readNoteRows = (ids, rt = window.KPTURuntime) => rowsByIds(ids, noteFields(), rt);
// 노트들의 연결(사업·조직·회의·자료) — 100개씩.
export async function readNoteLinks(ids, rt = window.KPTURuntime) {
  const groups = []; for (let at = 0; at < ids.length; at += PAGE_SIZE) groups.push(ids.slice(at, at + PAGE_SIZE));
  return (await eachLane(groups, group => linksOf(group, rt))).flat();
}
// LIFE-L2(요청 4634): 폴더 나무 하나의 노트만(생활 › 옷장). 같은 owner-RLS 읽기. names = 폴더 id 없이 이름만 적힌 옛 노트를 위한 맨 위 폴더 이름
// (어느 폴더 것인지는 부르는 쪽이 note-tree.mjs noteFolderId로 다시 가른다).
export async function readFolderNotes(folderIds, {names = []} = {}, rt = window.KPTURuntime) {
  const fields = NOTE_FIELDS + ',parent_note_id';
  const ids = (folderIds || []).filter(id => /^[0-9a-f-]{36}$/i.test(String(id)));
  if (!ids.length) return [];
  const quoted = names.filter(Boolean).map(n => `and(metadata->>folder_id.is.null,metadata->>folder.eq."${String(n).replace(/[\\"]/g, '\\$&')}")`);
  const where = `or=${encodeURIComponent(`(${[`metadata->>folder_id.in.(${ids.join(',')})`, ...quoted].join(',')})`)}`;
  return pages(`/rest/v1/app_notes?workspace_id=eq.${workspace(rt)}&kind=eq.note&${where}&select=${fields}&order=created_at.desc,id.desc`, rt);
}
// One note again (after its files were saved): the same owner-RLS read as the list. null when it is gone.
export async function readNoteDoc(id, rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note&select=${noteFields()}`, {singleFlight:false});
  if (!Array.isArray(rows)) throw new Error('노트를 확인하지 못했어요.');
  return rows.find(row => row?.id === id) || null;
}
// BUG-업데이트첨부연결: one basket update again (after its files went up, for its version and saved files). null when it is gone.
export async function readBasketNote(id, rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.basket&select=id,raw_text,doc,occurred_at,created_at,updated_at,archived_at,ai_export_allowed,attachments,metadata`, {singleFlight:false});
  if (!Array.isArray(rows)) throw new Error('글을 확인하지 못했어요.');
  return rows.find(row => row?.id === id) || null;
}
// NOTE-파일붙이기 [빼기]: the file leaves this note only; the Drive file is never touched (no delete, no trash, no move).
// The same owner-RLS PATCH as the other note writes: the row is read again and the PATCH only applies while it is still the
// version read (updated_at — every attachment writer, basket-files included, moves it), so a file added meanwhile is never
// dropped. Only attachments and updated_at are written; the other columns (metadata: pin, folder, …) are left as they are.
// RECATT-B(요청 4422번): 기록 수정 칸의 첨부 [빼기]도 이 길 하나를 쓴다(새 저장 길 없음) — fileId는 하나 또는 여러 개, kind는 노트('note') 또는
// 업데이트('basket', 조직·사업 기록이 가리키는 원본). 소유자 RLS PATCH와 판 확인은 그대로이고 attachments·updated_at만 쓴다.
export async function detachNoteFile(id, fileId, rt = window.KPTURuntime, now = new Date(), {kind = 'note', first = null} = {}) {
  if (kind !== 'note' && kind !== 'basket') throw Object.assign(new Error('노트를 찾지 못했어요.'), {code:'note_missing'});
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.${kind}`;
  const rows = await rt.api(`${base}&select=id,updated_at,attachments`, {singleFlight:false});
  if (!Array.isArray(rows) || rows.length !== 1 || !rows[0]?.updated_at) throw Object.assign(new Error('노트를 찾지 못했어요.'), {code:'note_missing'});
  const fresh = rows[0], files = Array.isArray(fresh.attachments) ? fresh.attachments : [];
  const drop = new Set([].concat(fileId));
  const kept = files.filter(file => !drop.has(file?.drive_file_id));
  // first(LIFE-L2 사진 바꾸기): 이 파일을 맨 앞으로 — 옷 그림은 첫 사진이라, 새 사진을 올린 뒤 옛 사진을 빼면서 자리를 물려준다.
  if (first) kept.sort((a, b) => (b?.drive_file_id === first) - (a?.drive_file_id === first));
  if (kept.length === files.length) return {row:kind === 'note' ? await readNoteDoc(id, rt) : {id, attachments:files}, already:true};
  const saved = await rt.api(`${base}&updated_at=eq.${encodeURIComponent(fresh.updated_at)}&select=${noteFields()}`, {method:'PATCH', prefer:'return=representation', body:{attachments:kept, updated_at:now.toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 빼 주세요.'), {code:'note_changed'});
  return {row:saved[0], already:false};
}
// DUP1(요청 3969) [있는 자료 붙이기]: 이미 내 작업공간에 있는 자료(자료실·사업 보고·조직 기록 자료, 또는 다른 노트·잊지 말기 첨부)의 Drive 파일을
// 다시 올리지 않고 이 노트의 첨부 한 칸으로 붙인다. Drive 파일은 건드리지 않는다(복사·옮기기·지우기 없음).
// - 붙일 칸은 화면이 가진 찾기 결과가 아니라 서버에서 그 자료 줄을 다시 읽어(소유자 RLS — 내 작업공간 줄만 돌아옴) 만든다. 못 읽으면 붙이지 않는다.
// - 쓰기는 [빼기]와 같은 소유자 RLS PATCH(읽은 판 updated_at일 때만) — attachments와 updated_at만. 같은 Drive 파일이 이미 붙어 있으면 다시 붙이지 않는다.
// - 노트를 지울 때 이 파일은 휴지통으로 가지 않는다: 서버가 다른 노트·자료가 같은 Drive 파일을 쓰면 남긴다(basket-files note-delete referenced).
// hit: same-file.js가 찾은 곳 {kind:'document'|'note', ref:{id}, key}. 돌려줌 {attachments, already}.
export async function attachExistingNoteFile(id, hit, rt = window.KPTURuntime, now = new Date()) {
  const ws = workspace(rt), fail = (message, code) => Object.assign(new Error(message), {code});
  const ref = encodeURIComponent(String(hit?.ref?.id || ''));
  let source = null;
  if (hit?.kind === 'document') source = await rt.api(`/rest/v1/app_documents?id=eq.${ref}&workspace_id=eq.${ws}&select=id,title,file_id,file_name,file_size,mime_type`, {singleFlight:false});
  else if (hit?.kind === 'note') source = await rt.api(`/rest/v1/app_notes?id=eq.${ref}&workspace_id=eq.${ws}&select=id,attachments`, {singleFlight:false});
  const entry = Array.isArray(source) && source.length === 1 ? attachEntry(hit.kind, source[0], hit.key) : null;
  if (!entry) throw fail('붙일 자료를 찾지 못했어요. 삭제됐거나 바뀌었을 수 있어요. [그래도 업로드]로 다시 넣어 주세요.', 'existing_missing');
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${ws}&kind=eq.note`;
  const rows = await rt.api(`${base}&select=id,updated_at,attachments`, {singleFlight:false});
  if (!Array.isArray(rows) || rows.length !== 1 || !rows[0]?.updated_at) throw fail('노트를 찾지 못했어요.', 'note_missing');
  const fresh = rows[0], files = Array.isArray(fresh.attachments) ? fresh.attachments : [];
  if (files.some(file => file?.drive_file_id === entry.drive_file_id)) return {attachments:files, already:true};
  const saved = await rt.api(`${base}&updated_at=eq.${encodeURIComponent(fresh.updated_at)}&select=id,updated_at,attachments`, {method:'PATCH', prefer:'return=representation', body:{attachments:[...files, entry], updated_at:now.toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw fail('노트가 그사이 바뀌었어요. 노트를 다시 열어 첨부를 확인해 주세요.', 'note_changed');
  return {attachments:Array.isArray(saved[0].attachments) ? saved[0].attachments : [...files, entry], already:false};
}
// The database checks the same limits (app_notes_title_check, app_notes_raw_text_check); these give plain messages first.
export const NOTE_LIMITS = Object.freeze({title:200, text:100000});
export function validateNoteTitle(title) {
  if (typeof title !== 'string' || !title.trim()) throw new Error('노트 제목을 입력해 주세요.');
  if (/[\r\n]/.test(title)) throw new Error('노트 제목은 한 줄로 써 주세요.');
  if ([...title].length > NOTE_LIMITS.title) throw new Error('노트 제목은 200자까지 쓸 수 있어요.');
  return title;
}
export function validateNoteBody(text) {
  if (typeof text !== 'string') throw new Error('노트 본문을 확인해 주세요.');
  if ([...text].length > NOTE_LIMITS.text) throw new Error('노트 본문은 100,000자까지 저장할 수 있어요.');
  return text;
}
// [노트로 옮기기] suggests the memo's first line (or its first file) as the title.
export function suggestNoteTitle(note) {
  const line = String(note?.raw_text || '').split(/\r?\n/).map(value => value.trim()).find(Boolean) || (note?.attachments?.[0] ? attachmentName(note.attachments[0], '') : '');
  return [...line].slice(0, NOTE_LIMITS.title).join('');
}
// Same owner-RLS PATCH as updateNote. The kind filter keeps each write on the row kind the screen showed.
async function patchKind(id, kind, body, rt) {
  return savedRow(await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.${kind}`, {method:'PATCH', prefer:'return=representation', body:{...body, updated_at:new Date().toISOString()}}));
}
// 앱 점검 03: 서식 없는 노트의 글만 고친다(옷장 메모) — 제목은 보내지 않는다(다른 기기에서 바꾼 이름을 되돌리지 않게). base = 고치기 전 글·판, seen = 서버에 들어갔을 수 있는 내 앞 글.
export async function saveNoteLetters(id, {raw_text, base, seen}, rt = window.KPTURuntime) {
  return saveColumns({api:(p, o) => rt.api(p, o), at:`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note`, select:noteFields(),
    base, body:{raw_text:validateNoteBody(raw_text), updated_at:new Date().toISOString()}, guard:'&doc=is.null', seen});
}
// A note written without a title (the [+] draft's empty title, menu [쓰기]) takes its first line, minus a heading mark.
export function noteTitleFromText(text) {
  const line = String(text ?? '').split(/\r?\n/).map(value => value.trim()).find(Boolean) || '';
  return [...line.replace(/^#{1,6}\s+/, '')].slice(0, NOTE_LIMITS.title).join('').trim();
}
// [노트] [+] and menu [쓰기]: a new kind=note row through the same owner-RLS insert as createNote.
// NOTE-마크다운선택: markdown (true/false) is the window's [마크다운] box, kept in the row's existing metadata jsonb (metadata.markdown).
// ED③ 노트: doc (optional) is the new editor's saved form; raw_text is then the letters taken out of it (ed-text.mjs toPlain).
// FEAT-1029 ④: ai_export_allowed:false (optional) keeps an AI-written draft (성명·보도자료 초안) out of AI material; any other value is not sent.
// NEWS-클리핑 C2: news_item_id(optional, 기사 id uuid)는 뉴스 클리핑 기사 메모 = 노트(metadata.news_item_id). 다른 값은 보내지 않는다.
// OUTSIDE-글상세·관심환류 ③: 사회운동 Now 글 메모는 metadata.outside_post_id(뉴스 기사 메모의 news_item_id와 같은 방식, 노트 표는 그대로).
// S51-26 FAMILY-노트로: folder(optional, 폴더 표의 {id, name}) = 처음부터 그 폴더에(setNoteFolderRef와 같은 metadata.folder_id·folder),
// family_list:true(optional) = 홈 '잊지 말기'가 한 줄씩 더하는 노트 표시(metadata.family_list). 다른 값은 보내지 않는다.
// FAMILY-기억알림: family_past:true(optional) = 가족 '잊지 말기' 노트에서 [과거 기록으로] 옮긴 줄을 받는 '과거 기록' 노트 표시(metadata.family_past).
// FORGET-업무노트: work_list:true / work_past:true(optional) = 같은 일을 하는 업무 쪽 노트 표시(metadata.work_list·work_past, 일반 노트 — AI 설정은 보내는 값 그대로).
// SUMMARY-자료요약노트 ①: summary(optional, {doc, by, name, sig}) = 자료 요약 노트 표시(metadata.summary). 다른 값·모르는 칸은 보내지 않는다.
// NOTE-주소로 가져오기 2단계: source(optional, 원문 정보 객체 — note-import-model.mjs makeSource가 만든 모양) = 주소로 가져온 노트(metadata.source). 다른 값은 보내지 않는다.
// HAB-보기 [노트로](요청 4184): day(optional, 'YYYY-MM-DD') = 노트 날짜(occurred_at, saveNoteDay와 같은 서울 그날 정오). 날짜가 아니면 보내지 않는다(만든 때).
// LIFE-L2(요청 4634): props(optional, 노트 속성 값 객체) = 새 옷처럼 칸 값까지 한 번에 넣는 새 노트(saveNoteProps와 같은 모양 검사).
// 옷장 시트(요청 4756): id(optional, uuid)·wardrobe(optional, 객체 — metadata.wardrobe: 옷의 시트 이음 sheet, 코디의 outfit) = 시트에서 만든 새 옷·코디. 같은 id가 이미 있으면 서버가 409로 거절한다(두 벌 막기).
export async function createNoteDoc({title, raw_text, markdown, doc, ai_export_allowed, news_item_id, outside_post_id, folder, family_list, family_past, work_list, work_past, source, block_edit, parent_note_id, summary, day, props, id, wardrobe, habit}, rt = window.KPTURuntime) {
  const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;
  const newsId = uuid(news_item_id), postId = newsId ? null : uuid(outside_post_id);
  const folderId = uuid(folder?.id), folderName = folderId ? String(folder.name || '').trim() : '';
  const metadata = {...(typeof markdown === 'boolean' ? {markdown} : {}), ...(newsId ? {news_item_id:newsId} : {}), ...(postId ? {outside_post_id:postId} : {}),
    ...(folderId && folderName ? {folder_id:folderId, folder:folderName} : {}), ...(family_list === true ? {family_list:true} : {}), ...(family_past === true && family_list !== true ? {family_past:true} : {}),
    ...(family_list !== true && family_past !== true ? {...(work_list === true ? {work_list:true} : {}), ...(work_past === true && work_list !== true ? {work_past:true} : {})} : {}),
    // NOTE-파일로노트: 파일로 만든 노트의 상태(kind 'file' 맨 위 노트 / 'file-part' 그 일의 하위 노트, doc-note-import-model.mjs fileSource·partSource가 만든 모양).
    ...(plainObject(source) && (typeof source.url === 'string' || source.kind === 'file' || source.kind === 'file-part') ? {source} : {}),
    // NOTE-블록모드찾기: 새 노트 큰 창의 [블록 모드] 값을 그 노트에 기억(setNoteBlockEdit과 같은 metadata.block_edit, 새 칸·DB 변경 없음).
    ...(typeof block_edit === 'boolean' ? {block_edit} : {}),
    // SUMMARY-자료요약노트 ①: 자료 요약 표시(metadata.summary = {doc?, by, name?, sig?}). 고정 모양으로만 만들어 쓴다(summary-note-model.mjs), 새 칸·DB 변경 없음.
    ...(buildSummaryMeta(summary) ? {summary:buildSummaryMeta(summary)} : {}),
    // 습관 근력 운동의 그날 내용(habit-note.js): {track, day} — 노트 목록에서 빠지고 습관 화면이 연다(life-folders.mjs splitLife).
    ...(plainObject(habit) ? {habit} : {}),
    ...(plainObject(wardrobe) ? {wardrobe} : {})};
  const body = {...(uuid(id) ? {id:uuid(id)} : {}), kind:'note', title:validateNoteTitle(title), raw_text:validateNoteBody(raw_text), ...(Object.keys(metadata).length ? {metadata} : {}), ...(doc ? {doc:stampDoc(doc)} : {}), ...(ai_export_allowed === false ? {ai_export_allowed:false} : {}), ...(uuid(parent_note_id) && parentColumn ? {parent_note_id:uuid(parent_note_id).toLowerCase()} : {}), ...(noteDayValue(day) ? {occurred_at:noteDayValue(day)} : {}), ...(props ? {props:validateProps(props)} : {})};
  const workspace_id = rt.context.read()?.workspace?.id;
  workspace(rt);
  if (body.id) return savedRow(await rt.api('/rest/v1/app_notes', {method:'POST', prefer:'return=representation', body:{workspace_id, ...body}})); // id를 정해 온 쪽(옷장 시트)은 그쪽이 다시 시도를 가린다
  // 앱 점검 04 둘째(이슈 4988번의 2번): 새 노트도 화면이 정한 id로 보낸다 — 저장 답만 끊겨 다시 저장해도 노트가 둘 생기지 않는다(하위 노트도 같은 길).
  return createNoteRow('notedoc', workspace_id, body, async id => savedRow(await rt.api('/rest/v1/app_notes', {method:'POST', prefer:'return=representation', body:{id, workspace_id, ...body}})), rt);
}
// 이슈 4988번의 1번: 저장은 서버에 들어갔는데 답만 끊기면 부르는 화면은 옛 판을 들고 있어, 다시 저장할 때마다 '그사이 바뀌었어요'로 거절됐다. 노트 저장(고치기 화면·새 노트 창·
// 큰 창·업무 자료 노트 창…)이 모두 지나는 saveNoteDoc 한 곳에서 가린다: 답을 못 받은 내 저장(글·판)을 이 탭 메모리에 두었다가, 같은 판에서 다시 저장해 거절되면 서버의 지금 줄을 읽어
// 그 글이 내가 보낸 글과 같을 때만 내 저장이 들어간 것으로 보고 그 판 위에 이어 쓴다. 다르면(정말 다른 곳에서 고침) 지금처럼 거절한다. 서식은 cleanDoc 결과끼리 견준다.
const cutSaves = new Map(); // 노트 id → [{version, sent}] (저장이 확인되면 지운다)
const sameSaved = (row, sent) => Object.keys(sent).every(key => key === 'doc' ? sameValue(cleanDoc(row.doc), cleanDoc(sent.doc)) : key === 'tags' ? sameValue(row.tags ?? [], sent.tags ?? []) : sameValue(row[key], sent[key]));
async function keepAfterCut(id, version, sent, rt, write) {
  let at = version;
  for (let turn = 0; ; turn++) {
    try { const row = await write(at); cutSaves.delete(id); return row; }
    catch (error) {
      if (outcomeUnknown(error)) cutSaves.set(id, [...(cutSaves.get(id) || []), {version, sent}]);
      if (error?.code !== 'note_changed' || turn) throw error;
      const mine = (cutSaves.get(id) || []).filter(cut => cut.version === version);
      const row = mine.length ? await readNoteDoc(id, rt).catch(() => null) : null;
      if (!row || row.updated_at === at || !mine.some(cut => sameSaved(row, cut.sent))) throw error;
      at = row.updated_at;
    }
  }
}
// markdown (optional, NOTE-마크다운선택): true/false to keep as metadata.markdown with the text. Without it the save is the same
// PATCH as before. With it the row is read again and the other metadata keys are kept: the PATCH only applies while the row is
// still the version read (updated_at and the keys the other metadata writers guard), as the pin and folder writes do.
// ED③ 노트: with doc (the new editor's saved form) and version (the updated_at of the version the editor opened), title, letters and doc are
// written together in one PATCH that applies only while the row is still that version (a note changed in another tab or device is
// refused, code note_changed, nothing overwritten). metadata is not written, so pin, folder and the other keys stay as they are
// (a pin or folder write does not move updated_at, so it never blocks this save either).
// FORGET-노트고르기 aiExcluded: the PATCH applies only to a note kept out of AI material (ai_export_allowed=false, family notes); another
// note is refused the same way (code note_changed), so a family line never lands in a note the AI reads.
export async function saveNoteDoc(id, {title, raw_text, markdown, doc, version, tags, aiExcluded = false, record = false}, rt = window.KPTURuntime) {
  if (record) return saveRecordNoteDoc(id, {doc, version, tags}, rt);
  const body = {title:validateNoteTitle(title), raw_text:validateNoteBody(raw_text)};
  // V90-TG1: 고치기 화면의 [저장]은 태그 칸도 함께 보낸다(넘기지 않으면 태그 칸은 그대로).
  if (tags !== undefined) body.tags = validateNoteTags(tags);
  if (doc !== undefined) {
    if (!doc || typeof doc !== 'object') throw new Error('노트 서식을 확인해 주세요.');
    if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw Object.assign(new Error('노트를 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
    const where = at => `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note${aiExcluded ? '&ai_export_allowed=is.false' : ''}&updated_at=eq.${encodeURIComponent(at)}&select=${noteFields()}`;
    return keepAfterCut(id, version, {...body, doc}, rt, async at => {
      const saved = await rt.api(where(at), {method:'PATCH', prefer:'return=representation', body:{...body, doc:stampDoc(doc), updated_at:new Date().toISOString()}});
      if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
      return saved[0];
    });
  }
  if (typeof markdown !== 'boolean') return patchKind(id, 'note', body, rt);
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note`;
  const rows = await rt.api(`${base}&select=id,updated_at,metadata`, {singleFlight:false});
  if (!Array.isArray(rows) || rows.length !== 1 || !rows[0]?.updated_at) throw new Error('노트를 찾지 못했어요.');
  const fresh = rows[0], old = plainObject(fresh.metadata) ? fresh.metadata : {};
  const guard = `updated_at=eq.${encodeURIComponent(fresh.updated_at)}${metaGuardValue('pinned_at', old.pinned_at)}${metaGuardValue('folder', old.folder)}${requestsGuard(old)}${journalGuard(old)}${taskGuard(firstTaskId(old))}`;
  const saved = await rt.api(`${base}&${guard}`, {method:'PATCH', prefer:'return=representation', body:{...body, metadata:{...old, markdown}, updated_at:new Date().toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return saved[0];
}
// NTB3(요청 4475): 노트 제목만 고친다(본문·태그·판은 그대로 — 편집 중인 노트의 하위 노트 줄에서 그 자리에 고칠 때). 제목의 주인은 그 노트 한 곳.
export async function renameNoteTitle(id, title, rt = window.KPTURuntime) {
  return patchKind(id, 'note', {title:validateNoteTitle(String(title ?? '').trim())}, rt);
}
// NTR3 기록 노트(조직 노트 — 날짜 줄이 있는 노트): 본문은 서버 함수 하나(app_record_note_save)로 저장한다. 같은 거래에서 조직 기록도
// 고친다(날짜 줄 글·날짜 칩·상세, 새 줄, 칩을 지운 줄은 휴지통). 제목·자리는 기록을 따르므로 보내지 않는다. 읽은 판(updated_at)이 아니면 서버가 거절(STALE).
// 태그는 그 뒤 같은 판에서만 고친다(보통 노트와 같은 PATCH). 돌아오는 값은 노트 한 줄(읽기와 같은 칸).
export const RECORD_SAVE_MESSAGES = Object.freeze({
  RECORD_LINE_EMPTY:'날짜 줄 글이 비었어요. 글을 쓰거나 날짜 칩을 삭제해 주세요.',
  RECORD_LINE_TOO_LONG:'날짜 줄이나 상세 글이 너무 길어요.',
  RECORD_PARENT_IN_TRASH:'이 기록이 달린 곳이 휴지통에 있어요. 먼저 되살려 주세요.',
  BAD_INPUT:'날짜 줄 모양을 확인해 주세요(날짜 칩 날짜·상세 자리).',
});
export async function saveRecordNoteDoc(id, {doc, version, tags}, rt = window.KPTURuntime) {
  if (!doc || typeof doc !== 'object') throw new Error('노트 서식을 확인해 주세요.');
  const changed = () => Object.assign(new Error('노트가 그사이 바뀌었어요. 최신화한 뒤 저장해 주세요.'), {code:'note_changed'});
  if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw changed();
  let res;
  try {
    res = await keepAfterCut(id, version, {doc}, rt, async at => {
      try { return await rt.api('/rest/v1/rpc/app_record_note_save', {method:'POST', body:{p_note:id, p_doc:doc, p_base:at, p_props:null}}); }
      catch (error) { if (/STALE/.test(`${error?.message || ''} ${error?.code || ''} ${error?.body?.message || ''}`)) throw changed(); throw error; }
    });
  } catch (error) {
    const text = `${error?.message || ''} ${error?.code || ''} ${error?.body?.message || ''}`;
    const key = Object.keys(RECORD_SAVE_MESSAGES).find(k => text.includes(k));
    if (key) throw Object.assign(new Error(RECORD_SAVE_MESSAGES[key]), {code:'record_refused'});
    throw error;
  }
  if (!res || res.ok !== true || typeof res.updated_at !== 'string') throw changed();
  if (tags !== undefined) {
    const where = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note&updated_at=eq.${encodeURIComponent(res.updated_at)}&select=${noteFields()}`;
    const row = await readNoteDoc(id, rt);
    if (row && JSON.stringify(row.tags ?? []) !== JSON.stringify(validateNoteTags(tags))) {
      const saved = await rt.api(where, {method:'PATCH', prefer:'return=representation', body:{tags:validateNoteTags(tags), updated_at:new Date().toISOString()}});
      if (!Array.isArray(saved) || saved.length !== 1) throw changed();
      return saved[0];
    }
    if (row) return row;
  }
  const row = await readNoteDoc(id, rt);
  if (!row) throw Object.assign(new Error('노트를 찾지 못했어요.'), {code:'note_missing'});
  return row;
}
// NRI2: 조직 노트(조직 기록 폴더의 그 조직 노트 — 날짜 줄을 넣으면 조직 기록이 되는 노트)인지. 서버가 붙인 종류 칸으로만 안다.
export const isOrgNote = note => !!note && note.record_kind === 'org';
// 기록 노트(서버 함수로 저장하는 노트)인지: 조직 노트이거나, 읽은 본문 맨 위 단에 날짜 줄이 있으면. 저장 길·노트 날짜 칸이 이 한 곳을 본다.
export const isRecordLineNote = note => isOrgNote(note) || recordLinesOf(note?.doc).length > 0;
// 기록 노트(조직 노트)인지: 읽은 본문 맨 위 단에 날짜 줄(record_line)이 있으면. 저장 길·지운 칩 확인에 쓴다.
export function recordLinesOf(doc) {
  const list = doc && doc.v === 'ed1' && Array.isArray(doc.doc?.content) ? doc.doc.content : [];
  return list.filter(n => n && n.type === 'record_line' && typeof n.attrs?.rid === 'string').map(n => n.attrs.rid);
}
// Links, attachments and tasks stay on the same row; its kind and title change and metadata.moved_from_update_at (the time it
// moved; the work journal's "노트: (title)" line reads it) is added. The other metadata keys are kept: the row is read again
// and the PATCH only applies while it is still the version read (updated_at, the mark itself and the keys the other
// metadata writers of an update guard), so a change made elsewhere is never overwritten.
export async function moveToNote(id, title, rt = window.KPTURuntime, now = new Date()) {
  const checked = validateNoteTitle(title);
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.basket`;
  const rows = await rt.api(`${base}&select=id,updated_at,metadata,raw_text`, {singleFlight:false});
  if (!Array.isArray(rows) || rows.length !== 1 || !rows[0]?.updated_at) throw Object.assign(new Error('글을 찾지 못했어요.'), {code:'note_missing'});
  const fresh = rows[0], old = plainObject(fresh.metadata) ? fresh.metadata : {};
  const guard = `updated_at=eq.${encodeURIComponent(fresh.updated_at)}${metaGuardValue(MOVED_KEY, old[MOVED_KEY])}${journalGuard(old)}${othersGuard(old)}`;
  // NOTE-마크다운선택 (날짜 두 번): a first line that starts with a date and became the title is not kept again in the body.
  // The guard above (updated_at) makes sure it is the text that was read. A moved update was written as plain text: markdown off
  // unless it already uses markdown marks (the same guess as an old note: metadata.markdown is left unset).
  const text = typeof fresh.raw_text === 'string' ? fresh.raw_text : null, body = text == null ? text : bodyWithoutTitleLine(text, checked);
  const saved = await rt.api(`${base}&${guard}&select=id,updated_at,metadata`, {method:'PATCH', prefer:'return=representation', body:{kind:'note', title:checked, ...(body != null && body !== text.replace(/\r\n?/g, '\n') ? {raw_text:body} : {}), metadata:{...old, [MOVED_KEY]:now.toISOString()}, updated_at:new Date().toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('글이 그사이 바뀌었어요. 다시 불러온 뒤 눌러 주세요.'), {code:'note_changed'});
  return saved[0];
}
// UI-노트고정: a pinned note keeps the time it was pinned in its existing metadata jsonb (metadata.pinned_at, an ISO time;
// no new column, no database change, like metadata.tasks and the diary's metadata.photo_comments). Other metadata keys are
// kept. Pinning is not an edit: updated_at (the note's "고친 날" and the list order) is not touched. The PATCH only applies
// while the row is the version that was read (updated_at and the pin value), so a change made elsewhere is never overwritten.
const plainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
export const notePinnedAt = note => { const value = plainObject(note?.metadata) ? note.metadata.pinned_at : null; return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null; };
// Pinned notes first (most recently pinned on top), then the rest by last change, as before.
export function sortNotes(notes) {
  const time = value => Date.parse(value) || 0;
  return notes.slice().sort((a, b) => {
    const pa = notePinnedAt(a), pb = notePinnedAt(b);
    if (!!pa !== !!pb) return pa ? -1 : 1;
    return (pa ? time(pb) - time(pa) : 0) || time(b.updated_at) - time(a.updated_at) || String(b.id).localeCompare(String(a.id));
  });
}
// Folder and pin share metadata: every metadata write here reads the row again, keeps the other keys, and only applies
// while updated_at, pinned_at and folder are still what it read (so a pin never drops a folder and a move never drops a pin).
// It also guards the request marks already saved on a row (metadata.requests, JOURNAL-요청표시; the screen no longer sets them,
// UI-요청버튼삭제), the work-journal memo mark (metadata.journal_at, update-journal.js) and the first recorded task
// (metadata.tasks, basket-note-tasks.js), so no writer drops another's key.
const metaGuardValue = (key, value) => typeof value === 'string' ? `&metadata->>${key}=eq.${encodeURIComponent(value)}` : value == null ? `&metadata->>${key}=is.null` : '';
// The same guard as noteTaskGuard (basket-note-tasks.js) for the first recorded task.
const taskGuard = id => `&metadata->tasks->0->>task_id=${id == null ? 'is.null' : 'eq.' + encodeURIComponent(typeof id === 'string' ? id : JSON.stringify(id))}`;
const firstTaskId = metadata => { const first = Array.isArray(metadata.tasks) ? metadata.tasks[0] : null; return plainObject(first) ? first.task_id : null; };
async function patchNoteMetadata(note, change, rt, extra = null, own = () => '') {
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(note.id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note`;
  const pick = extra ? 'id,updated_at,metadata,parent_note_id' : 'id,updated_at,metadata';
  const rows = await rt.api(`${base}&select=${pick}`, {singleFlight:false});
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('노트를 찾지 못했어요.');
  const fresh = rows[0], old = plainObject(fresh.metadata) ? fresh.metadata : {};
  const metadata = change({...old});
  if (metadata === null && !extra) return fresh;
  const guard = `updated_at=eq.${encodeURIComponent(fresh.updated_at)}${metaGuardValue('pinned_at', old.pinned_at)}${metaGuardValue('folder', old.folder)}${metaGuardValue('folder_id', old.folder_id)}${requestsGuard(old)}${journalGuard(old)}${taskGuard(firstTaskId(old))}${own(old)}`;
  const saved = await rt.api(`${base}&${guard}&select=${pick}`, {method:'PATCH', prefer:'return=representation', body:{...(metadata === null ? {} : {metadata}), ...(extra || {})}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 눌러 주세요.'), {code:'note_changed'});
  return saved[0];
}
export function setNotePinned(note, pinned, rt = window.KPTURuntime, now = new Date()) {
  return patchNoteMetadata(note, metadata => {
    if (pinned) metadata.pinned_at = now.toISOString(); else delete metadata.pinned_at;
    return metadata;
  }, rt);
}
// NOTE-노션편집 ①(나): 이 노트의 '블록 편집' 켜기·끄기(metadata.block_edit 참·거짓, 새 칸·DB 변경 없음). 고치기가 아니라 updated_at은 그대로,
// 다른 metadata 칸도 그대로(고정·폴더와 같은 읽고-지키며-쓰기). 같은 값이면 쓰지 않는다.
export const noteBlockEdit = note => { const v = plainObject(note?.metadata) ? note.metadata.block_edit : undefined; return typeof v === 'boolean' ? v : null; };
export function setNoteBlockEdit(note, on, rt = window.KPTURuntime) {
  return patchNoteMetadata(note, metadata => {
    if (metadata.block_edit === !!on) return null;
    metadata.block_edit = !!on;
    return metadata;
  }, rt);
}
// S69-97 노트 알림: metadata.alarm = {at: ISO UTC}(새 칸·DB 변경 없음), null이면 칸을 지운다. 고치기가 아니라 updated_at은 그대로, 다른 metadata 칸도 그대로.
// 시각이 되면 서버(phone-push)가 폰으로 한 번 알린다. 같은 값이면 쓰지 않는다.
export function setNoteAlarm(note, at, rt = window.KPTURuntime) {
  return patchNoteMetadata(note, metadata => {
    const now = plainObject(metadata.alarm) ? metadata.alarm.at : undefined;
    if (at) { if (now === at) return null; metadata.alarm = {at}; }
    else { if (!('alarm' in metadata)) return null; delete metadata.alarm; }
    return metadata;
  }, rt);
}
// NOTE-주소로 가져오기 2단계(docs/design/note-import-by-url.md 5절): 원문 정보는 노트 행의 기존 metadata jsonb(metadata.source) 하나(새 칸·DB 변경 없음).
// setNoteSource: 원문 정보만 바꾼다(실패 표시·[주소만 두기]·[다시 시도] 표시). 수정이 아니라 updated_at은 그대로, 다른 metadata 칸도 그대로
// (고정·폴더와 같은 읽고-지키며-쓰기). change(지금 source 또는 null) → 새 source, 객체가 아니면 쓰지 않는다.
export function setNoteSource(note, change, rt = window.KPTURuntime) {
  return patchNoteMetadata(note, metadata => {
    const next = change(plainObject(metadata.source) ? metadata.source : null);
    if (!plainObject(next)) return null;
    metadata.source = next;
    return metadata;
  }, rt);
}
// LIFE-L2 생활 › 옷장 [오늘 입음](요청 4634, 설계 docs/design/wardrobe.md — 입은 날 = 옷·코디 노트 metadata.wardrobe.worn, 새 칸 없음):
// change(지금 wardrobe) → {worn(날짜 글 배열), worn_by(그날을 적은 코디)} 또는 null(바뀔 것 없음). 고치기가 아니라 updated_at은 그대로, 그림 등 다른 칸도 그대로(읽고-지키며-쓰기).
export function setNoteWorn(note, change, rt = window.KPTURuntime) {
  return patchNoteMetadata(note, metadata => {
    const old = plainObject(metadata.wardrobe) ? metadata.wardrobe : {}, next = change(old);
    if (!next) return null;
    const {worn:_, worn_by:__, ...rest} = old, worn = cleanWorn(next.worn), by = Object.fromEntries(Object.entries(next.worn_by || {}).filter(([day]) => worn.includes(day)));
    const wardrobe = {...rest, ...(worn.length ? {worn} : {}), ...(Object.keys(by).length ? {worn_by:by} : {})};
    if (Object.keys(wardrobe).length) metadata.wardrobe = wardrobe; else delete metadata.wardrobe;
    return metadata;
  }, rt);
}
// 옷장 시트(요청 4756, 설계 docs/design/wardrobe-sheet.md): 옷·코디 노트를 막 읽고 build(읽은 노트) → {title?, props?, raw_text?, folder?(옮길 폴더 {id,name}), wardrobe?(바꿀 칸만: sheet·outfit·place, null이면 그 칸을 지움)} 또는 null(쓸 것 없음).
// 준 것만 PATCH 하나로 쓴다. metadata는 읽은 것 위에 준 wardrobe 칸과 폴더만 바꾸고(입은 날·그림 등은 그대로), 읽은 판(updated_at)과
// metadata 작성자들이 지키는 칸이 그대로일 때만 적용된다. 입은 날은 updated_at을 옮기지 않으므로 따로 지킨다. 그사이 바뀌었으면 한 번 더 읽고 다시 한다.
const wornGuard = old => {
  const worn = plainObject(old.wardrobe) && Array.isArray(old.wardrobe.worn) ? old.wardrobe.worn : null, at = 'metadata->wardrobe->worn->>';
  if (!worn?.length) return `&${at}0=is.null`;
  return [0, Math.floor(worn.length / 2), worn.length - 1].map(i => `&${at}${i}=eq.${encodeURIComponent(worn[i])}`).join('') + `&${at}${worn.length}=is.null`;
};
export async function saveWardrobeNote(id, build, rt = window.KPTURuntime) {
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note`;
  for (let tries = 0; tries < 2; tries++) {
    const fresh = await readNoteDoc(id, rt); if (!fresh) return null;
    const next = build(fresh); if (!next) return fresh;
    const old = plainObject(fresh.metadata) ? fresh.metadata : {};
    const wardrobe = Object.fromEntries(Object.entries({...(plainObject(old.wardrobe) ? old.wardrobe : {}), ...(next.wardrobe || {})}).filter(([, v]) => v != null));
    const metadata = {...old, wardrobe, ...(next.folder ? {folder_id:next.folder.id, folder:String(next.folder.name || '').trim()} : {})};
    const guard = `updated_at=eq.${encodeURIComponent(fresh.updated_at)}${metaGuardValue('pinned_at', old.pinned_at)}${metaGuardValue('folder', old.folder)}${metaGuardValue('folder_id', old.folder_id)}${requestsGuard(old)}${journalGuard(old)}${taskGuard(firstTaskId(old))}${wornGuard(old)}`;
    const saved = await rt.api(`${base}&${guard}&select=${noteFields()}`, {method:'PATCH', prefer:'return=representation', body:{...('title' in next ? {title:validateNoteTitle(next.title)} : {}), ...('props' in next ? {props:validateProps(next.props)} : {}), ...('raw_text' in next ? {raw_text:validateNoteBody(next.raw_text)} : {}), metadata, updated_at:new Date().toISOString()}});
    if (Array.isArray(saved) && saved.length === 1) return saved[0];
  }
  throw Object.assign(new Error('옷이 그사이 바뀌었어요. 다시 읽어 주세요.'), {code:'note_changed'});
}
// 식물 정보 카드(요청 4910번, 설계 docs/design/plant-info.md): 식물 노트의 정보는 기존 metadata jsonb 한 열쇠(metadata.plant, 새 칸·DB 변경 없음).
// change(지금 plant 또는 null) → 새 plant 객체(null이면 쓰지 않음). 고치기가 아니라 updated_at은 그대로, 다른 metadata 칸도 그대로(읽고-지키며-쓰기).
// updated_at이 그대로라 plant.rev(쓸 때마다 1 올림)로 겹쳐 쓰기를 막는다: 읽은 뒤 다른 쓰기(사람의 수정·AI 채우기·다른 기기)가 끼면 다시 읽어 change부터 다시 한다(세 번까지).
const plantRev = metadata => (plainObject(metadata.plant) && Number.isInteger(metadata.plant.rev) ? metadata.plant.rev : null);
export async function setNotePlant(note, change, rt = window.KPTURuntime) {
  for (let tries = 1; ; tries++) {
    try {
      return await patchNoteMetadata(note, metadata => {
        const next = change(plainObject(metadata.plant) ? metadata.plant : null);
        if (!plainObject(next)) return null;
        metadata.plant = {...next, rev: (plantRev(metadata) || 0) + 1};
        return metadata;
      }, rt, null, old => `&metadata->plant->>rev=${plantRev(old) == null ? 'is.null' : `eq.${plantRev(old)}`}`);
    } catch (error) { if (error?.code !== 'note_changed' || tries >= 3) throw error; }
  }
}
// 내 식물들에 적힌 AI 시도·채운 때({id, tried, at}) — 하루 상한을 기기·새로고침과 상관없이 서버 기록으로 센다.
export async function readPlantTries(rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${workspace(rt)}&kind=eq.note&metadata->plant=not.is.null&select=id,tried:metadata->plant->>tried,at:metadata->plant->>at&limit=1000`, {singleFlight:false});
  if (!Array.isArray(rows)) throw new Error('식물 정보를 확인하지 못했어요.');
  return rows;
}
// NOTE-링크원문: 링크 노트 위 '원문을 가져올까요?'에서 [괜찮아요] — 그 노트에서는 다시 묻지 않는다(metadata.link_import='no', 새 칸·DB 변경 없음,
// 고치기가 아니라 updated_at은 그대로).
export function setNoteLinkAskOff(note, rt = window.KPTURuntime) {
  return patchNoteMetadata(note, metadata => {
    if (metadata.link_import === 'no') return null;
    metadata.link_import = 'no';
    return metadata;
  }, rt);
}
// saveImportedNote: 가져온 글을 넣는다 — 제목·글자·저장 모양과 metadata.source를 한 번의 PATCH로(다른 metadata 칸은 그대로). 행을 다시 읽고,
// check(읽은 행)이 false면 쓰지 않는다(그사이 사람이 본문을 수정함: code note_edited, 읽은 행은 error.row). PATCH는 읽은 판(updated_at)과
// 다른 metadata 작성자가 지키는 칸이 그대로일 때만 적용한다(그사이 바뀐 노트는 거절, code note_changed — 아무것도 덮어쓰지 않음).
// NOTE-링크원문: build(읽은 행 {title, raw_text, doc, metadata})를 주면 넣을 것({title, raw_text, doc?})을 그 행을 보고 정한다
// (본문이 주소 하나뿐이면 바꿔 넣고, 사람이 쓴 글이 있으면 그 아래에 붙임 — note-import-model.mjs mergeImported). null이면 쓰지 않는다(code too_big).
// doc이 없으면 저장 모양은 건드리지 않는다(글자만 든 노트는 글자 끝에 붙임). 가져온 글이 든 노트는 AI 재료에서 뺀다(ai_export_allowed=false).
export async function saveImportedNote(id, {title, raw_text, doc, source, check = null, build = null}, rt = window.KPTURuntime) {
  if ((!build && (!doc || typeof doc !== 'object')) || !plainObject(source)) throw new Error('노트 서식을 확인해 주세요.');
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note`;
  const rows = await rt.api(`${base}&select=id,updated_at,${build ? 'title,doc,' : ''}raw_text,metadata`, {singleFlight:false});
  if (!Array.isArray(rows) || rows.length !== 1 || !rows[0]?.updated_at) throw Object.assign(new Error('노트를 찾지 못했어요.'), {code:'note_missing'});
  const fresh = rows[0], old = plainObject(fresh.metadata) ? fresh.metadata : {};
  if (check && !check(fresh)) throw Object.assign(new Error('노트가 그사이 바뀌었어요.'), {code:'note_edited', row:fresh});
  const made = build ? build(fresh) : {title, raw_text, doc};
  if (!made) throw Object.assign(new Error('글이 너무 길어요.'), {code:'too_big'});
  if (made.doc !== undefined && (!made.doc || typeof made.doc !== 'object')) throw new Error('노트 서식을 확인해 주세요.');
  const body = {title:validateNoteTitle(made.title), raw_text:validateNoteBody(made.raw_text), ...(made.doc ? {doc:stampDoc(made.doc)} : {}), ...(build ? {ai_export_allowed:false} : {})};
  const guard = `updated_at=eq.${encodeURIComponent(fresh.updated_at)}${metaGuardValue('pinned_at', old.pinned_at)}${metaGuardValue('folder', old.folder)}${metaGuardValue('folder_id', old.folder_id)}${requestsGuard(old)}${journalGuard(old)}${taskGuard(firstTaskId(old))}`;
  const saved = await rt.api(`${base}&${guard}&select=${noteFields()}`, {method:'PATCH', prefer:'return=representation', body:{...body, metadata:{...old, source}, updated_at:new Date().toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return saved[0];
}
// FAMILY-기억알림: 가족 '잊지 말기' 노트의 줄을 언제 보여 줬는지(metadata.remind = {day, picks, seen}, 모양은 family-remind-model.mjs readRemind).
// FORGET-업무노트: 업무 노트(metadata.work_list)도 같은 칸·같은 길.
// 고치기가 아니라 updated_at(고친 날·목록 순서)은 그대로, 다른 metadata 칸도 그대로(고정·폴더·포스트잇 자리와 같은 읽고-지키며-쓰기).
export function setNoteRemind(note, remind, rt = window.KPTURuntime) {
  return patchNoteMetadata(note, metadata => {
    if (!plainObject(remind) || (metadata.family_list !== true && metadata.work_list !== true)) return null;
    metadata.remind = remind;
    return metadata;
  }, rt);
}
// NOTE-보드여러개: 이름 붙은 보드에 붙인 자리는 같은 metadata의 boards = {보드 id: {x, y, r, z}}(같은 읽고-지키며-쓰기, updated_at 그대로).
// place가 null이면 그 보드에서 뺀다(노트는 그대로). 값의 뜻은 note-boards-model.mjs가 정한다.
export function setNoteBoardPlace(note, boardId, place, rt = window.KPTURuntime) {
  // 앱 점검 06: 보드 자리 계산(note-boards-model.mjs 묶음)은 보드에 붙일 때만 받는다 — 보드 화면은 이미 받은 파일이라 기다림이 없다.
  return import('./note-boards-model.mjs').then(({withBoardPlace}) => patchNoteMetadata(note, metadata => withBoardPlace(metadata, boardId, place), rt));
}
// UI-노트폴더 1단계 (docs/design/note-folders.md 결정 1·3): a note's folder is one name in its existing metadata jsonb
// (metadata.folder; no folder = "폴더 없음"). One level, 0 or 1 folder per note, names of 1~20 letters, at most 30 folders,
// notes only. The folder list is the names the notes hold (no stored list, so a folder with no note is not kept).
// A move is not an edit: updated_at is not touched.
export const NOTE_FOLDER_LIMITS = Object.freeze({name:20, count:30});
const RESERVED_FOLDER_NAMES = ['전체', '폴더 없음'];
export function validateFolderName(name) {
  const value = typeof name === 'string' ? name.trim() : '';
  if (!value) throw new Error('폴더 이름을 입력해 주세요.');
  if (/[\u0000-\u001f\u007f]/.test(value)) throw new Error('폴더 이름은 한 줄로 써 주세요.');
  if ([...value].length > NOTE_FOLDER_LIMITS.name) throw new Error(`폴더 이름은 ${NOTE_FOLDER_LIMITS.name}자까지 쓸 수 있어요.`);
  if (RESERVED_FOLDER_NAMES.includes(value)) throw new Error(`'${value}'은 폴더 이름으로 쓸 수 없어요.`);
  return value;
}
const validFolder = value => { try { return typeof value === 'string' && validateFolderName(value) === value ? value : null; } catch { return null; } };
export const noteFolder = note => plainObject(note?.metadata) ? validFolder(note.metadata.folder) : null;
export function noteFolders(notes, extra = []) {
  return [...new Set([...notes.map(noteFolder), ...extra.map(validFolder)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
}
// A new folder name for the list `existing`: an existing name is reused; a new one counts toward the 30-folder limit.
export function newFolderName(name, existing) {
  const value = validateFolderName(name);
  if (existing.includes(value)) return {name:value, isNew:false};
  if (existing.length >= NOTE_FOLDER_LIMITS.count) throw new Error(`폴더는 ${NOTE_FOLDER_LIMITS.count}개까지 만들 수 있어요.`);
  return {name:value, isNew:true};
}
// name null = "폴더 없음". from (optional): the folder the note must still be in (rename/delete of a folder note by note);
// a note already in the target is left as it is (no write), so [다시 시도] only finishes the rest.
export function setNoteFolder(note, name, rt = window.KPTURuntime, {from} = {}) {
  const target = name == null ? null : validateFolderName(name);
  return patchNoteMetadata(note, metadata => {
    const now = typeof metadata.folder === 'string' ? metadata.folder : null;
    if (now === target && (target !== null || !Object.hasOwn(metadata, 'folder')) && !Object.hasOwn(metadata, 'folder_id')) return null;
    if (from !== undefined && now !== from) throw Object.assign(new Error('노트가 그사이 다른 폴더로 옮겨졌어요.'), {code:'folder_moved'});
    if (target) metadata.folder = target; else delete metadata.folder;
    delete metadata.folder_id; // 이름으로 고른 폴더(맨 위 폴더): 폴더 표 id는 지운다(note-tree.mjs가 이름으로 찾음)
    return metadata;
  }, rt);
}
// NOTE-탐색기(migration 20261028170000): 폴더 표의 한 폴더({id, name}, null = 폴더 밖)로 옮긴다. id와 이름(옛 화면·되돌리기 대비)을 함께 적고,
// 다른 metadata 칸은 그대로, updated_at은 바꾸지 않는다. fromId(선택): 그 노트가 아직 그 폴더 id에 있을 때만(폴더 지우기 중 이어 하기).
export function setNoteFolderRef(note, folder, rt = window.KPTURuntime, {fromId} = {}) {
  const id = folder?.id || null, name = folder ? String(folder.name || '').trim() : null;
  return patchNoteMetadata(note, metadata => {
    const nowId = typeof metadata.folder_id === 'string' ? metadata.folder_id : null;
    if (fromId !== undefined && nowId !== fromId) throw Object.assign(new Error('노트가 그사이 다른 폴더로 옮겨졌어요.'), {code:'folder_moved'});
    if (nowId === id && (id ? metadata.folder === name : !Object.hasOwn(metadata, 'folder') && !Object.hasOwn(metadata, 'folder_id'))) return null;
    if (id) { metadata.folder_id = id; metadata.folder = name; } else { delete metadata.folder_id; delete metadata.folder; }
    return metadata;
  }, rt);
}
// NTR1 노트 나무(docs/design/note-tree-records.md 1-2): 노트를 다른 노트 아래로(parentId) 또는 밖으로(null) 옮긴다. 폴더 표시는 folder로 함께 맞춘다
// (하위 노트는 늘 상위 노트와 같은 폴더). 같은 작업공간·순환·세 단계는 서버 길목(private.app_note_parent_guard)이 다시 지킨다 — 거절은 23514 + NOTE_PARENT_*.
export function setNoteParent(note, parentId, folder, rt = window.KPTURuntime) {
  if (!noteParentReady()) return Promise.reject(Object.assign(new Error('지금은 노트를 다른 노트 안으로 옮길 수 없어요.'), {code:'parent_not_ready'}));
  const id = folder?.id || null, name = folder ? String(folder.name || '').trim() : null;
  return patchNoteMetadata(note, metadata => {
    if (id) { metadata.folder_id = id; metadata.folder = name; } else { delete metadata.folder_id; delete metadata.folder; }
    return metadata;
  }, rt, {parent_note_id:parentId || null});
}
// FOLDER-순서·색 ②(S49-38 설계 3-3): '내가 정한 순서'는 노트 행의 기존 metadata.order(정수) 하나(새 칸·DB 변경 없음, 고정·폴더·보드와 같은 읽고-지키며-쓰기).
// 순서 바꾸기는 고치기가 아니라 updated_at(고친 날)을 건드리지 않는다. 값의 뜻·계산은 folder-look-model.mjs(placeAt·sortNotesManual).
export function setNoteOrder(note, order, rt = window.KPTURuntime) {
  if (order !== null && (!Number.isInteger(order) || Math.abs(order) > 1e12)) return Promise.reject(new Error('노트 순서 값을 확인하지 못했어요.'));
  return patchNoteMetadata(note, metadata => {
    if (order === null) { if (!Object.hasOwn(metadata, 'order')) return null; delete metadata.order; return metadata; } // null = 순서 값 비움(되돌리기용)
    if (metadata.order === order) return null;
    metadata.order = order;
    return metadata;
  }, rt);
}
export function moveToBasket(note, rt = window.KPTURuntime) {
  const text = String(note?.raw_text || '');
  if (!text.trim() && !note?.attachments?.length) throw new Error('본문과 첨부가 없는 노트는 잊지 말기로 돌릴 수 없어요. 본문을 먼저 써 주세요.');
  if ([...text].length > 20000) throw new Error('잊지 말기 글은 20,000자까지라 이 노트는 돌릴 수 없어요. 본문을 줄여 주세요.');
  if (!plainObject(note?.metadata) || (!Object.hasOwn(note.metadata, 'folder') && !Object.hasOwn(note.metadata, 'folder_id'))) return patchKind(note.id, 'note', {kind:'basket', title:null}, rt);
  return moveFolderNoteToBasket(note, rt);
}
// UI-노트폴더: updates have no folders, so the folder goes with the same guarded write (other metadata keys stay).
async function moveFolderNoteToBasket(note, rt) {
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(note.id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note`;
  const rows = await rt.api(`${base}&select=id,updated_at,metadata`, {singleFlight:false});
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('노트를 찾지 못했어요.');
  const fresh = rows[0], metadata = {...(plainObject(fresh.metadata) ? fresh.metadata : {})}, was = metadata.folder, wasId = metadata.folder_id;
  delete metadata.folder; delete metadata.folder_id;
  const saved = await rt.api(`${base}&updated_at=eq.${encodeURIComponent(fresh.updated_at)}${metaGuardValue('folder', was)}${metaGuardValue('folder_id', wasId)}`, {method:'PATCH', prefer:'return=representation', body:{kind:'basket', title:null, metadata, updated_at:new Date().toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 눌러 주세요.'), {code:'note_changed'});
  return saved[0];
}
// A memo counts as classified when it has a confirmed link or its files are a project's documents ([자료로 넣기]).
// REF-참고묶음: a link to a reference bundle (bundle_id, app_reference_bundles) is a place too — "참고: 묶음 이름". It is never
// report material (journal-data.js basketPlaces keeps it apart), but the update has gone somewhere, so it is '확정'.
export const LINK_KINDS = Object.freeze([['project',word('사업영역')], ['organization',word('담당조직')], ['meeting',word('사업 보고')], ['document','업무 자료'], ['bundle','참고']]);
export function noteState(note, links, docs = []) {
  const confirmed = links.filter(l => l.note_id === note.id && l.status === 'confirmed');
  const destinations = confirmed.map(link => {
    for (const [key, label] of LINK_KINDS) {
      if (!link[key + '_id']) continue;
      const name = link[key]?.name || link[key]?.title || link[key]?.series_name;
      return name ? `${label}: ${name}` : '연결 대상 없음';
    }
    return '연결 대상 없음';
  });
  const filed = filedProjects(note, docs), filedOrgs = filedOrganizations(note, docs);
  destinations.push(...filedOrgs.map(o => word`담당조직 자료: ${o.name}`), ...filed.map(p => word`사업영역 자료: ${p.name}`));
  return {status:note.archived_at ? '보관' : confirmed.length || filed.length || filedOrgs.length ? '확정' : links.some(l => l.note_id === note.id && l.status === 'suggested') ? '분류 제안됨' : '미분류', destinations};
}
// UI-바구니거르기: where a classified memo went, from what is already read (no stored state):
// confirmed record links by target kind, [자료로 넣기] documents (a project's library documents, so both
// 'project' and 'library'), Google tasks made from it (metadata.tasks, basket-note-tasks.js) and the work-journal memo
// mark (metadata.journal_at, update-journal.js; place 'journal' = [업무일지]).
// ORG-참고묶음삭제(S71-22, 2026-11-26 사용자 "참고 묶음 기능 삭제 안씀"): [분류] 칩에 [참고]는 두지 않는다. 이미 참고 묶음에 붙은 업데이트는
// 그대로 '분류됨'이고 [전체]에 보인다(notePlaces·placeSubOptions의 'reference' 읽기는 남김 — 데이터 보존).
export const BASKET_PLACES = Object.freeze([['all','전체'], ['organization',word('담당조직')], ['project',word('사업영역')], ['library','업무 자료'], ['task','할 일'], ['journal','업무일지']]);
export function notePlaces(note, links, docs = []) {
  const places = new Set();
  for (const link of links) {
    if (link.note_id !== note.id || link.status !== 'confirmed') continue;
    if (link.organization_id) places.add('organization');
    if (link.project_id) places.add('project');
    if (link.document_id) places.add('library');
    if (link.meeting_id) places.add('meeting');
    if (link.bundle_id) places.add('reference');
  }
  if (filedProjects(note, docs).length) { places.add('project'); places.add('library'); }
  if (filedOrganizations(note, docs).length) { places.add('organization'); places.add('library'); }
  if (noteTasks(note).length) places.add('task');
  if (noteJournalAt(note)) places.add('journal');
  return places;
}
// A memo has gone somewhere when it is confirmed (noteState), a Google task was made from it, or it was kept as a
// work-journal memo (metadata.journal_at, update-journal.js; BASKET-일지로남기기).
export function noteClassified(note, links, docs = []) {
  return !note.archived_at && (noteState(note, links, docs).status === '확정' || noteTasks(note).length > 0 || !!noteJournalAt(note));
}
// BASKET-일지로남기기: [업무일지에 남기기] is offered only for an update that went to no organization and no project (a confirmed
// organization/project link, or its files put in as their documents); the mark itself can always be removed.
export function noteHasOrgOrProject(note, links, docs = []) {
  return links.some(l => l.note_id === note.id && l.status === 'confirmed' && (l.organization_id || l.project_id))
    || filedProjects(note, docs).length > 0 || filedOrganizations(note, docs).length > 0;
}
export const canKeepInJournal = (note, links, docs = []) => !note.archived_at && !noteJournalAt(note) && !noteHasOrgOrProject(note, links, docs);
// [미분류]: not archived and gone nowhere yet (a stored suggestion still waits here, marked "정리 제안 있음").
// [분류]: gone somewhere, narrowed by place. [보류] (filter value 'archived'): archived. noteState is unchanged.
export function visibleNotes(notes, links, filter, docs = [], place = 'all', sub = 'all') {
  return notes.filter(n => {
    if (filter === 'archived') return !!n.archived_at;
    if (n.archived_at) return false;
    const classified = noteClassified(n, links, docs);
    if (filter !== 'classified') return !classified;
    if (!classified || (place !== 'all' && !notePlaces(n, links, docs).has(place))) return false;
    return sub === 'all' || !SUB_PLACES[place] || placeTargets(n, links, docs, place).has(sub);
  });
}
// UI-바구니거르기2: under [분류]·[담당조직]/[프로젝트]/[자료실], one more row narrows to one organization, one project
// or one of the 7 document categories (document-categories.js). Everything comes from what the basket already reads:
// confirmed links (their organization/project ids and names, a linked document's category) and [자료로 넣기]
// documents (their project and category). [전체]·[할 일] have no second row.
const SUB_PLACES = Object.freeze({organization:word('모든 조직'), project:word('모든 사업영역'), reference:'모든 참고', library:'모든 자료'});
// The documents holding this memo's attachments ([자료로 넣기]), once each, in attachment order.
function filedDocs(note, docs) {
  const byFile = new Map(docs.map(doc => [doc.file_id, doc])), seen = new Map();
  for (const file of Array.isArray(note?.attachments) ? note.attachments : []) {
    const doc = byFile.get(String(file?.drive_file_id || ''));
    if ((doc?.project_id || doc?.organization_id) && !seen.has(doc.id ?? doc.file_id)) seen.set(doc.id ?? doc.file_id, doc);
  }
  return [...seen.values()];
}
// Map of target key → name for one place: organization/project ids, or category names for 자료실.
function placeTargetNames(note, links, docs, place) {
  const targets = new Map();
  for (const link of links) {
    if (link.note_id !== note.id || link.status !== 'confirmed') continue;
    if (place === 'organization' && link.organization_id) targets.set(link.organization_id, link.organization?.name || '');
    if (place === 'project' && link.project_id) targets.set(link.project_id, link.project?.name || '');
    if (place === 'library' && link.document_id) targets.set(categoryOf(link.document?.category), '');
    if (place === 'reference' && link.bundle_id) targets.set(link.bundle_id, link.bundle?.name || '');
  }
  for (const doc of filedDocs(note, docs)) {
    if (place === 'project' && doc.project_id && !targets.get(doc.project_id)) targets.set(doc.project_id, doc.project?.name || '');
    if (place === 'organization' && doc.organization_id && !targets.get(doc.organization_id)) targets.set(doc.organization_id, doc.organization?.name || '');
    if (place === 'library') targets.set(categoryOf(doc.category), '');
  }
  return targets;
}
function placeTargets(note, links, docs, place) { return new Set(placeTargetNames(note, links, docs, place).keys()); }
// The second row's chips for a place, or null for [전체]·[할 일]: [모든 ○○ N] first (N = memos under that place),
// then organizations/projects that hold a memo, most memos first (ties by name), or the 7 categories in their fixed order.
export function placeSubOptions(notes, links, docs, place) {
  const allLabel = SUB_PLACES[place];
  if (!allLabel) return null;
  const inPlace = visibleNotes(notes, links, 'classified', docs, place);
  const counts = new Map(), names = new Map();
  for (const note of inPlace) for (const [key, name] of placeTargetNames(note, links, docs, place)) {
    counts.set(key, (counts.get(key) || 0) + 1);
    if (name && !names.get(key)) names.set(key, name);
  }
  const head = {value:'all', label:`${allLabel} ${inPlace.length}`};
  // LIB-소분류: 소분류는 큰 분류 바로 뒤에 '선전 › 투쟁속보' 이름으로.
  if (place === 'library') return [head, ...orderedDocumentCategories().map(name => ({value:name, label:categoryLabel(name)}))];
  const fallback = place === 'organization' ? word('조직') : place === 'reference' ? '참고 묶음' : word('사업영역');
  const rows = [...counts].map(([value, count]) => ({value, label:names.get(value) || fallback, count}));
  rows.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));
  return [head, ...rows.map(({value, label}) => ({value, label}))];
}
