import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// SUMMARY-자료요약노트 ①: 자료 요약 = 노트 한 개 + metadata.summary(새 표·새 칸 없음). 모양·고정 쓰기·폴더·원문 줄·백단 구분·서버 쓰기와의 충돌 없음.
import {noteSig, buildSummaryMeta, summaryOf, isSummaryNote, summaryState, canRedoOverwrite, summaryTitle, findSummaryFolder, summaryFolderOrder, summaryNoteForDoc, sourceLine, sourceSlot, SUMMARY_NO_SOURCE, SUMMARY_UNLINKED, SUMMARY_FOLDER, SUMMARY_NAME_MAX} from '../app/summary-note-model.mjs';
import {createNoteDoc} from '../app/basket-data.js';
import {startSummaryNote, ensureSummaryFolder, findSummaryNoteId} from '../app/summary-note-create.js';

const DOC = '11111111-2222-3333-4444-555555555555';
const FOLDER = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

test('metadata.summary is built in one fixed shape: unknown keys dropped, by is ai|user, doc is a uuid', () => {
  assert.deepEqual(buildSummaryMeta({doc: DOC.toUpperCase(), by: 'user', name: '  가상 자료 \n 이름 '}), {by: 'user', doc: DOC, name: '가상 자료 이름'});
  assert.deepEqual(buildSummaryMeta({by: 'admin', url: 'https://x.test', html: '<b>', __proto__: {x: 1}}), {by: 'user'});
  assert.deepEqual(buildSummaryMeta({doc: 'not-a-uuid', by: 'user'}), {by: 'user'});
  assert.equal(buildSummaryMeta({by: 'user', name: '가'.repeat(500)}).name.length, SUMMARY_NAME_MAX);
  assert.equal(buildSummaryMeta(null), null);
  assert.equal(buildSummaryMeta('x'), null);
  assert.equal(buildSummaryMeta([1]), null);
});

test('sig is kept only for AI text and only as a 14-hex fingerprint', () => {
  const sig = noteSig('본문');
  assert.match(sig, /^[0-9a-f]{14}$/);
  assert.equal(buildSummaryMeta({by: 'ai', sig}).sig, sig);
  assert.equal(buildSummaryMeta({by: 'user', sig}).sig, undefined);
  assert.equal(buildSummaryMeta({by: 'ai', sig: '<script>'}).sig, undefined);
  assert.equal(noteSig('가\r\n나 '), noteSig('가\n나'));
  assert.notEqual(noteSig('가'), noteSig('나'));
});

test('back-end state: not a summary / user-written / AI untouched / AI edited — and only untouched AI text may be overwritten', () => {
  const text = '## 요지\n\n가상 요약';
  const ai = {raw_text: text, metadata: {summary: {by: 'ai', doc: DOC, sig: noteSig(text)}}};
  assert.equal(summaryState({raw_text: 'x', metadata: {}}), null);
  assert.equal(summaryState({raw_text: 'x', metadata: null}), null);
  assert.equal(summaryState({raw_text: 'x', metadata: {summary: 'oops'}}), null);
  assert.equal(summaryState({raw_text: 'x', metadata: {summary: {by: 'user'}}}), 'user');
  assert.equal(summaryState(ai), 'ai');
  assert.equal(summaryState({...ai, raw_text: text + ' 고침'}), 'ai-edited');
  assert.equal(summaryState({raw_text: text, metadata: {summary: {by: 'ai', doc: DOC}}}), 'ai-edited'); // 옮겨 온 글(sig 없음)은 고친 글 취급
  assert.equal(canRedoOverwrite(ai), true);
  assert.equal(canRedoOverwrite({...ai, raw_text: 'x'}), false);
  assert.equal(canRedoOverwrite({raw_text: 'x', metadata: {summary: {by: 'user'}}}), false);
  assert.equal(isSummaryNote({metadata: {summary: {by: 'user'}}}), true);
});

test('title: 한 줄 200자 이하, 원문 이름이 없으면 머리말만', () => {
  assert.equal(summaryTitle('가상 자료'), '[요약]가상 자료');
  assert.equal(summaryTitle(''), '[요약]');
  assert.equal(summaryTitle('가\n나'), '[요약]가 나');
  assert.ok([...summaryTitle('가'.repeat(500))].length <= 200);
});

test("the '자료 요약' folder is the top-level folder of that name; lowest order wins; a sub-folder of that name is not it", () => {
  const folders = [
    {id: 'f1', parent_id: null, name: '다른', sort_order: 0},
    {id: 'f2', parent_id: 'f1', name: SUMMARY_FOLDER, sort_order: -5},
    {id: 'f3', parent_id: null, name: SUMMARY_FOLDER, sort_order: 2, created_at: '2026-12-02'},
    {id: 'f4', parent_id: null, name: ` ${SUMMARY_FOLDER} `, sort_order: 1, created_at: '2026-12-03'},
  ];
  assert.equal(findSummaryFolder(folders).id, 'f4');
  assert.equal(findSummaryFolder([folders[0], folders[1]]), null);
  assert.equal(findSummaryFolder(null), null);
  assert.equal(summaryFolderOrder([]), 0);
  assert.equal(summaryFolderOrder(folders), -1); // 맨 위 폴더들보다 앞
});

test('the note for a source: newest first, hidden (locked) ones skipped, bad ids give nothing', () => {
  const mk = (id, at, doc = DOC) => ({id, updated_at: at, metadata: {summary: {by: 'user', doc}}});
  const notes = [mk('a', '2026-12-01T00:00:00Z'), mk('b', '2026-12-03T00:00:00Z'), mk('c', '2026-12-02T00:00:00Z', '99999999-2222-3333-4444-555555555555'), {id: 'd', metadata: {}}];
  assert.equal(summaryNoteForDoc(notes, DOC).id, 'b');
  assert.equal(summaryNoteForDoc(notes, DOC, n => n.id === 'b').id, 'a');
  assert.equal(summaryNoteForDoc(notes, 'nope'), null);
  assert.equal(summaryNoteForDoc([], DOC), null);
});

test('source line: only a summary with a source gets one; the name comes from the saved copy', () => {
  assert.deepEqual(sourceLine({metadata: {summary: {by: 'user', doc: DOC, name: '가상 자료'}}}), {doc: DOC, name: '가상 자료', text: '원자료: 가상 자료'});
  assert.equal(sourceLine({metadata: {summary: {by: 'user'}}}), null);
  assert.equal(sourceLine({metadata: {}}), null);
  assert.equal(sourceLine({metadata: {summary: {by: 'user', doc: DOC}}}).text, '원자료');
});

test('source slot: every summary note gets exactly one final line (open · gone · unlinked); plain notes get none', () => {
  const withDoc = {metadata: {summary: {by: 'ai', doc: DOC, name: '가상 자료'}}};
  assert.deepEqual(sourceSlot(withDoc), {kind: 'open', text: '원자료: 가상 자료', doc: DOC, chips: [{doc: DOC, name: '가상 자료'}]});
  assert.deepEqual(sourceSlot(withDoc, false), {kind: 'open', text: '원자료: 가상 자료', doc: DOC, chips: [{doc: DOC, name: '가상 자료'}]});
  assert.deepEqual(sourceSlot(withDoc, true), {kind: 'gone', text: SUMMARY_NO_SOURCE, doc: DOC, chips: [{doc: DOC, name: '가상 자료'}]});
  assert.equal(SUMMARY_NO_SOURCE, '원자료를 찾을 수 없어요');
  // 연결 값이 없는 옛 요약(by 만 있거나 doc 이 uuid 가 아님): 안내 한 줄
  for (const summary of [{by: 'user'}, {by: 'ai', name: '가상 자료'}, {by: 'ai', doc: 'not-a-uuid'}]) assert.deepEqual(sourceSlot({metadata: {summary}}, true), {kind: 'none', text: SUMMARY_UNLINKED, doc: '', chips: []});
  assert.deepEqual(sourceSlot({metadata: {summary: {by: 'user', doc: DOC}}}).chips, [{doc: DOC, name: '원자료'}]); // 이름 사본이 없으면 칩 이름은 '원자료'
  assert.equal(sourceSlot({metadata: {}}), null);
  assert.equal(sourceSlot({}), null);
});

function runtime({folders = [], notes = []} = {}) {
  const calls = [];
  const rt = {context: {read: () => ({workspace: {id: 'w'}})}, api: async (path, options = {}) => {
    calls.push({path, options});
    if (path.includes('app_note_folders') && !options.method) return folders;
    if (path.includes('app_note_folders') && options.method === 'POST') return [{id: FOLDER, ...options.body}];
    if (path.includes('app_notes') && options.method === 'POST') return [{updated_at: '2026-12-03T00:00:00Z', ...options.body, id: 'new-note'}];
    if (path.includes('app_notes')) return notes;
    throw new Error('unexpected ' + path);
  }};
  return {rt, calls};
}

test('createNoteDoc writes metadata.summary in the fixed shape and keeps the other keys; no summary key without one', async () => {
  const {rt, calls} = runtime();
  await createNoteDoc({title: 't', raw_text: '', markdown: true, summary: {doc: DOC, by: 'user', name: '가상', evil: 1}}, rt);
  assert.deepEqual(calls[0].options.body.metadata, {markdown: true, summary: {by: 'user', doc: DOC, name: '가상'}});
  assert.equal(calls[0].options.body.kind, 'note');
  assert.equal('ai_export_allowed' in calls[0].options.body, false); // 노트와 같은 기본값(AI 재료로 씀)
  await createNoteDoc({title: 't', raw_text: '', markdown: true}, rt);
  assert.equal('summary' in calls[1].options.body.metadata, false);
});

test('start: creates the folder once and a linked empty note in it; opens the existing note instead of a second one', async () => {
  const fresh = runtime();
  const made = await startSummaryNote({id: DOC, name: '가상 자료'}, fresh.rt);
  assert.deepEqual(made, {id: 'new-note', created: true});
  const folderPost = fresh.calls.find(c => c.path.includes('app_note_folders') && c.options.method === 'POST');
  assert.equal(folderPost.options.body.name, SUMMARY_FOLDER);
  assert.equal(folderPost.options.body.parent_id, null);
  const notePost = fresh.calls.find(c => c.path.includes('/app_notes') && c.options.method === 'POST');
  assert.equal(notePost.options.body.metadata.folder_id, FOLDER);
  assert.equal(notePost.options.body.metadata.summary.doc, DOC);
  assert.equal(notePost.options.body.metadata.summary.by, 'user');
  assert.equal(notePost.options.body.title, '[요약]가상 자료');
  assert.equal(notePost.options.body.workspace_id, 'w');

  const again = runtime({folders: [{id: FOLDER, parent_id: null, name: SUMMARY_FOLDER, sort_order: 0}], notes: [{id: 'old-note', updated_at: 'x'}]});
  assert.deepEqual(await startSummaryNote({id: DOC, name: '가상 자료'}, again.rt), {id: 'old-note', created: false});
  assert.equal(again.calls.some(c => c.options.method === 'POST'), false);

  const reuse = runtime({folders: [{id: FOLDER, parent_id: null, name: SUMMARY_FOLDER, sort_order: 0}]});
  assert.deepEqual(await ensureSummaryFolder(reuse.rt), {id: FOLDER, name: SUMMARY_FOLDER});
  assert.equal(reuse.calls.some(c => c.options.method === 'POST'), false);
});

test('start refuses a client-supplied id that is not a uuid, and looks up by the workspace of the signed-in session only', async () => {
  const {rt, calls} = runtime();
  await assert.rejects(() => startSummaryNote({id: "x' or '1'='1", name: 'a'}, rt), /자료를 확인/);
  assert.equal(await findSummaryNoteId('../x', rt), null);
  assert.equal(calls.length, 0);
  await findSummaryNoteId(DOC, rt);
  assert.match(calls[0].path, /workspace_id=eq\.w&kind=eq\.note&metadata->summary->>doc=eq\./);
});

test('Claude 연결 쓰기 keeps metadata.summary: it starts from the row metadata and only swaps folder keys', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261128100000_mcp_claude_write.sql', import.meta.url), 'utf8');
  assert.match(sql, /v_meta := v_note\.metadata;/);
  assert.match(sql, /\(v_meta - 'folder_id' - 'folder'\)/);
  assert.equal(/metadata\s*=\s*pg_catalog\.jsonb_build_object/.test(sql), false); // 통째로 새 객체로 덮는 쓰기가 없다
});

test('no browser storage and no service-role key in the summary code', () => {
  for (const file of ['summary-note-model.mjs', 'summary-note-create.js']) {
    const text = readFileSync(new URL('../app/' + file, import.meta.url), 'utf8');
    assert.equal(new RegExp(['local', 'session'].map(w => w + 'Storage').concat(['service_role', 'innerHTML']).join('|')).test(text), false, file);
  }
});
