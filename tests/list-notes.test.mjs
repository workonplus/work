// 나가는 데이터 05(요청 #4954): 노트 목록을 한 벌로, 바뀐 줄만(app/basket-data.js readNoteList + list-sync.mjs). 노트 고르기 창·'[[' 재료도 그 한 벌. 가짜 서버가 요청을 센다. 네트워크 없음.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {selectRows, stampLists} from './app-e2e/helpers/speed-real-data.mjs';
const listeners = {};
globalThis.window = {addEventListener: (name, fn) => (listeners[name] ||= []).push(fn), removeEventListener() {}, dispatchEvent: () => {}, matchMedia: () => ({matches: false, addEventListener() {}})};
globalThis.matchMedia = window.matchMedia; globalThis.location = {href: 'https://x.invalid/app/', search: '', origin: 'https://x.invalid'};
const el = () => ({style: {}, dataset: {}, classList: {add() {}, remove() {}, toggle() {}}, setAttribute() {}, append() {}, addEventListener() {}});
globalThis.document = {addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el, documentElement: el(), head: el(), body: el(), readyState: 'complete'};
const fire = (name, detail) => (listeners[name] || []).forEach(fn => fn({detail}));
const {LISTS, sortRows, listHeld} = await import('../app/list-sync.mjs');
const {readNoteList, readNoteBodies} = await import('../app/basket-data.js');
const {NOTE_LIST_FIELDS, noteListPath} = await import('../app/view-first-reads.mjs');
const {carryBodies, createNoteBodies, hasBody} = await import('../app/note-bodies.mjs');
const {readPickNotes, findPickNotes} = await import('../app/note-pick.js');
const {pickSections} = await import('../app/note-pick.mjs');
const {windowNoteLinks} = await import('../app/note-links.js');
const lock = await import('../app/feature-lock.js');

const WS = '11111111-2222-4333-8444-555555555555', WS2 = '21111111-2222-4333-8444-555555555555', HEX = '0123456789abcdef';
const uid = i => `${HEX[i % 16]}${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`;
let clock = 1_000_000_000; Date.now = () => clock;
const wait = ms => { clock += ms; }, rest = ms => new Promise(r => setTimeout(r, ms));
beforeEach(() => wait(60_000));
const S = 'rpc/app_list_stamp', N = 'app_notes';
const at = n => new Date(Date.UTC(2026, 10, 1) - n * 60000).toISOString().replace('Z', '+00:00');
function world({marks = true, count = 1300} = {}) {
  const rows = Array.from({length: count}, (_, i) => ({id: uid(i), workspace_id: WS, kind: 'note', title: `가상 노트 ${i}`, raw_text: `지어낸 글 ${i}\n둘째 줄 ${i}`, doc: null, occurred_at: at(i), created_at: at(i), updated_at: at(i - i % 3), archived_at: null,
    ai_export_allowed: i % 10 !== 0, attachments: [], metadata: {folder_id: `f${i % 4}`, ...(i % 200 === 7 ? {ai_title: `AI 제목 ${i}`} : {})}, tags: ['가'], props: {}, parent_note_id: null, record_kind: null, record_ref: null}));
  rows.push({...rows[0], id: uid(5000), kind: 'basket', title: null});
  const state = {rows, marks, log: [], user: 'u1', ws: WS, epoch: 1, fail: null, before: null};
  const live = () => ({[N]: state.rows.filter(r => r.workspace_id === state.ws && !r.deleted_at)});
  const api = async (path, options = {}) => {
    const url = new URL(path, 'https://x.invalid'), table = url.pathname.replace('/rest/v1/', '');
    state.log.push({path: decodeURIComponent(path), table, options});
    await rest(1);
    if (options.expectedSessionEpoch != null && options.expectedSessionEpoch !== state.epoch) throw Object.assign(new Error('로그인 바뀜'), {code: 'session_changed'});
    await state.before?.({path, table});
    if (state.fail) throw state.fail;
    if (table === S) { if (!state.marks) throw Object.assign(new Error('no function'), {status: 404}); return structuredClone(stampLists(live(), options.body.p_lists)); }
    if (!state.marks && /_mark/.test(path)) throw Object.assign(new Error('app_notes_mark does not exist'), {status: 400});
    const all = live(), order = url.searchParams.get('order');
    if (order) all[N] = sortRows(all[N], order === 'id.asc' ? [['id', 'text']] : [['updated_at', 'time', 'desc'], ['id', 'text', 'desc']]);
    return structuredClone(selectRows(all, table, url.searchParams, {marks: state.marks}));
  };
  const rt = {api, context: {read: () => (state.ws ? {user: {id: state.user}, workspace: {id: state.ws}} : null)}, session: {epoch: () => state.epoch}};
  window.KPTURuntime = rt;
  const truth = () => sortRows(live()[N].filter(r => r.kind === 'note'), LISTS.notes.order).map(r => Object.fromEntries(NOTE_LIST_FIELDS.split(',').map(f => [f, r[f]])));
  return {state, rt, truth, take: () => state.log.splice(0), find: i => state.rows.find(r => r.id === uid(i)), list: options => readNoteList(rt, options)};
}
const names = log => log.map(l => l.table), whole = log => log.filter(l => l.table === N && /limit=1000&offset=/.test(l.path) && !/id=(gte|lt|in)\./.test(l.path) && !/ilike/.test(l.path));

test('노트 화면에 다시 들어옴, 바뀐 것 없음: 처음만 1,000줄 두 쪽, 그다음은 판 요청 하나(고치기 전: 두 쪽을 다시)', async () => {
  const w = world(), first = await w.list(); assert.deepEqual(first, w.truth());
  assert.deepEqual(w.take().map(l => l.path), [noteListPath(WS), noteListPath(WS, 1000)]);
  wait(5000); assert.deepEqual(await w.list(), first); const log = w.take(); assert.deepEqual(names(log), [S]); assert.deepEqual(log[0].options.body, {p_lists: ['notes']}); assert.equal(log[0].options.readOnly, true);
});

test('목록에 보이는 칸을 다른 기기가 고침(고친 시각은 그대로여도)·휴지통·되살림·새 노트·잊지 말기로 돌림: 그 줄만 받고 서버와 순서까지 같다', async () => {
  const w = world(); await w.list(); w.take();
  const step = async (change, tables) => { wait(5000); change(); assert.deepEqual(await w.list(), w.truth()); const log = w.take(); assert.deepEqual(names(log), tables); assert.equal(whole(log).length, 0); };
  for (const change of [{title: '새 제목'}, {metadata: {folder_id: 'f9', folder: '옮긴 폴더'}}, {tags: ['가', '나']}, {metadata: {folder_id: 'f9', pinned: true}}, {metadata: {folder_id: 'f9', summary: '한 줄'}}, {archived_at: at(0)}, {ai_export_allowed: true}, {props: {a: '하나'}}, {attachments: [{drive_file_id: 'x'}]}, {parent_note_id: uid(3)}, {occurred_at: at(99)}, {record_kind: 'org'}])
    await step(() => Object.assign(w.find(20), change), [S, N, N]);
  await step(() => { w.find(900).updated_at = at(-5); }, [S, N, N]); // 맨 앞으로
  await step(() => { w.find(30).deleted_at = 'now'; }, [S, N]);
  await step(() => { delete w.find(30).deleted_at; }, [S, N, N]);
  await step(() => { w.state.rows.push({...w.find(3), id: uid(2001), title: '새 노트', updated_at: w.find(3).updated_at}); }, [S, N, N]); // 고친 시각이 같은 줄 옆: id 내림차순
  await step(() => { w.find(31).kind = 'basket'; }, [S, N]);
});

test('글을 같은 길이로 고친 다른 기기: 고친 시각이 지문에 들어 그 줄이 새 판으로 오고, 받아 둔 옛 글은 새 줄에 붙지 않는다', async () => {
  const w = world({count: 40}); let notes = await w.list();
  const bodies = createNoteBodies({rowOf: id => notes.find(n => n.id === id), readBodies: ids => readNoteBodies(ids, w.rt), readRows: async () => [], takeRow() {}});
  bodies.track(notes); await bodies.need([uid(5), uid(6)]); assert.equal(notes.find(n => n.id === uid(5)).raw_text, '지어낸 글 5\n둘째 줄 5');
  wait(5000); Object.assign(w.find(5), {raw_text: '바뀐이 글 5\n둘째 줄 5', updated_at: at(-9)});
  const fresh = carryBodies(await w.list(), notes); notes = fresh; const now = notes.find(n => n.id === uid(5));
  assert.equal(now.updated_at, at(-9)); assert.equal(hasBody(now), false); assert.equal(hasBody(notes.find(n => n.id === uid(6))), true, '안 바뀐 노트 글은 다시 받지 않는다');
  bodies.track(notes); await bodies.need([uid(5)]); assert.equal(now.raw_text, '바뀐이 글 5\n둘째 줄 5');
  // 화면이 줄에 글을 붙여도 한 벌은 가벼운 줄 그대로다.
  assert.ok((await w.list()).every(n => !('raw_text' in n) && !('m' in n)));
});

test('노트 글·서식을 고치는 DB·앱의 모든 길은 고친 시각(updated_at)도 함께 바꾼다(그래야 같은 길이로 고친 글도 지문에 잡힌다)', () => {
  let n = 0;
  for (const f of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql'))) for (const m of readFileSync('supabase/migrations/' + f, 'utf8').matchAll(/update\s+public\.app_notes\b[^;]*?\bset\b([^;]*?);/g))
    if (/\b(raw_text|doc)\s*=/.test(m[1])) { n++; assert.match(m[1], /updated_at\s*=/, f); }
  assert.ok(n >= 20);
  const files = [...readdirSync('app').filter(f => /\.m?js$/.test(f) && !/^workplace-/.test(f)).map(f => 'app/' + f), 'supabase/functions/document-actions/brief-note.mjs'];
  let patches = 0;
  for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/method:\s*'PATCH'[^\n]*?body:\s*\{([^\n]*)/g)) if (/\braw_text\b|(^|[{,])\s*doc\s*[:,}]/.test(m[1]) && !/app_(suborganization|meeting)/.test(m[0])) { patches++; if (!/body:\s*\{doc\}/.test(m[0]) /* attachNoteDoc: 업데이트(kind=basket)의 빈 서식만 */) assert.match(m[1], /updated_at/, f + ' ' + m[0].slice(0, 160)); }
  assert.ok(patches >= 2);
});

test('기다리지 않는 읽기: 판이 늦어도 가진 것을 바로 주고 달라졌을 때만 부른다. 이 탭이 노트를 만들거나 고친 뒤(서버 함수 포함)에는 기다린다', async () => {
  const w = world({count: 60}), calls = [], onFresh = rows => calls.push(rows); await w.list({onFresh}); assert.equal(listHeld('notes', w.rt), true);
  let open; w.state.before = ({table}) => (table === S ? new Promise(r => { open = r; }) : null); wait(5000); w.find(3).title = '다른 기기';
  assert.equal((await w.list({onFresh})).find(n => n.id === uid(3)).title, '가상 노트 3'); for (let i = 0; !open && i < 200; i++) await rest(2); assert.equal(calls.length, 0); open(); w.state.before = null; for (let i = 0; !calls.length && i < 200; i++) await rest(2); assert.equal(calls.length, 1); assert.deepEqual(calls[0], w.truth());
  for (const path of ['/rest/v1/app_notes', '/rest/v1/rpc/app_reading_add_note', '/functions/v1/basket-files']) { w.find(4).title = '저장 뒤 ' + path; fire('kptu:api-saved', {path}); assert.equal((await w.list({onFresh})).find(n => n.id === uid(4)).title, '저장 뒤 ' + path); }
  assert.equal(calls.length, 1);
});

test('망이 끊기면 옛 목록을 새것처럼 주지 않고 실패, 계정·작업공간이 바뀌면 앞 사람 노트가 남지 않는다', async () => {
  const w = world({count: 60}); await w.list(); wait(5000); w.state.fail = Object.assign(new Error('network'), {status: 0}); await assert.rejects(w.list()); w.state.fail = null; assert.deepEqual(await w.list(), w.truth());
  w.state.rows.push({...w.find(0), id: uid(900), workspace_id: WS2, title: '둘째 사람'}); Object.assign(w.state, {ws: WS2, user: 'u2', epoch: 2}); fire('kptu:session-changed');
  assert.equal(listHeld('notes', w.rt), false); assert.deepEqual((await w.list()).map(n => n.title), ['둘째 사람']);
  w.state.ws = null; await assert.rejects(async () => w.list());
});

test('판을 모르는 서버: 처음 한 번 거절된 뒤 지금과 같은 주소로 통째로 읽는다', async () => {
  const w = world({marks: false}); assert.deepEqual(await w.list(), w.truth()); w.take(); wait(5000); assert.deepEqual(await w.list(), w.truth());
  assert.deepEqual(w.take().map(l => l.path), [noteListPath(WS, 0, NOTE_LIST_FIELDS), noteListPath(WS, 1000, NOTE_LIST_FIELDS)]);
});

// 고치기 전 고르기 창이 읽던 것: 글과 함께 고친 때 순 1,000개, 가족 줄은 AI가 읽지 않는 노트만, 잠긴 폴더의 노트는 뺌.
const before = (w, family) => sortRows(w.state.rows.filter(r => r.kind === 'note' && !r.deleted_at && (!family || r.ai_export_allowed === false)), LISTS.notes.order).slice(0, 1000).filter(n => !lock.noteHidden(n));
const shape = (notes, options = {}) => { const {recent, tree} = pickSections({notes, folders: [0, 1, 2, 3].map(i => ({id: `f${i}`, parent_id: null, name: `폴더 ${i}`, sort_order: i})), open: new Set(['f0', 'f1', 'f2', 'f3']), ...options}); return [recent, tree].map(rows => rows.map(r => [r.type, r.id, r.name ?? r.title ?? r.text ?? null])); };

test('노트 고르기 창: 글 포함 1,000줄 읽기 없이 전과 같은 줄·순서·제목, 다시 열면 판 하나', async () => {
  const w = world(); w.find(9).title = ''; w.find(7).title = '지어낸 글 7';
  for (const family of [false, true]) {
    const rows = await readPickNotes(w.rt, {family}), log = w.take();
    assert.equal(log.filter(l => /limit=1000/.test(l.path) && /raw_text/.test(l.path)).length, 0); assert.ok(log.filter(l => /raw_text/.test(l.path)).every(l => /&id=in\./.test(l.path) && !/doc/.test(l.path)));
    assert.deepEqual(rows.map(n => n.id), before(w, family).map(n => n.id)); assert.deepEqual(shape(rows, {family}), shape(before(w, family), {family})); wait(5000);
  }
  await readPickNotes(w.rt); assert.deepEqual(names(w.take()), [S], '제목에 필요한 글도 다시 받지 않는다');
  wait(5000); Object.assign(w.find(7), {raw_text: '새로운 글 7\n둘째 줄 7', updated_at: at(-3)}); const rows = await readPickNotes(w.rt); assert.equal(rows.find(n => n.id === uid(7)).raw_text, '새로운 글 7\n둘째 줄 7');
  assert.deepEqual(w.take().filter(l => /raw_text/.test(l.path)).map(l => /id=in\.\(([^)]*)\)/.exec(l.path)[1]), [uid(7)]);
});

test('고르기 창의 찾기: 이름과 글 속까지 전과 같은 노트가 나온다(글은 받지 않고 번호만). 특수 글자도 글자 그대로', async () => {
  const w = world({count: 80}); w.find(11).raw_text = '할인 50%_표 (가)'; w.find(12).raw_text = '할인 50% 표'; const rows = await readPickNotes(w.rt); w.take();
  for (const query of ['둘째 줄 1', '가상 노트 7', '50%_', '없는 말', '(가)']) {
    const inText = await findPickNotes(w.rt, query); assert.deepEqual(shape(rows, {query, inText}), shape(before(w, false), {query}), query);
  }
  assert.ok(w.take().every(l => /&select=id&/.test(l.path)));
  // 가족 고르기는 맞는 노트가 상한(1,000개)을 넘어도 가족 노트가 밀려나지 않게 서버에도 가족만 묻는다.
  await findPickNotes(w.rt, '둘째', {family: true}); assert.match(w.take()[0].path, /&ai_export_allowed=is\.false&/);
});

test("'[[' 재료(note-links): 두 번째 창부터는 판 하나로 준비되고, 다른 기기에서 고친 이름이 보인다", async () => {
  const w = world(), a = windowNoteLinks({rt: w.rt}); await a.ready(); assert.equal(a.notes().length, 1300); w.take(); wait(5000);
  w.find(3).title = '고친 이름'; const b = windowNoteLinks({rt: w.rt}); await b.ready(); assert.equal(b.titleOf(b.notes().find(n => n.id === uid(3))), '고친 이름'); assert.equal(whole(w.take()).length, 0);
});
