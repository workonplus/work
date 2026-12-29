// 나가는 데이터 06(요청 #4954): 업데이트(기록함) 목록을 한 벌로, 바뀐 줄만(app/basket-data.js readBasket + list-sync.mjs). 연결 줄·첨부 자료·서식은 딸린 판이 같으면 다시 받지 않는다.
// 가짜 서버가 요청과 바이트를 센다. 자료는 모두 지어낸 것이고 네트워크는 없다. '고치기 전'은 판을 모르는 서버에서 도는 예전 길(같은 코드)이다.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {selectRows, stampLists} from './app-e2e/helpers/speed-real-data.mjs';
const listeners = {};
globalThis.window = {addEventListener: (name, fn) => (listeners[name] ||= []).push(fn), removeEventListener() {}, dispatchEvent: () => {}, matchMedia: () => ({matches: false, addEventListener() {}})};
globalThis.matchMedia = window.matchMedia; globalThis.location = {href: 'https://x.invalid/app/', search: '', origin: 'https://x.invalid'};
const el = () => ({style: {}, dataset: {}, classList: {add() {}, remove() {}, toggle() {}}, setAttribute() {}, append() {}, addEventListener() {}});
globalThis.document = {addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el, documentElement: el(), head: el(), body: el(), readyState: 'complete'};
const fire = (name, detail) => (listeners[name] || []).forEach(fn => fn({detail}));
const {sortRows, listHeld} = await import('../app/list-sync.mjs');
const {readBasket, visibleNotes} = await import('../app/basket-data.js');

const WS = '11111111-2222-4333-8444-555555555555', WS2 = '21111111-2222-4333-8444-555555555555', HEX = '0123456789abcdef';
const uid = (i, kind = 0) => `${HEX[i % 16]}${String(i).padStart(6, '0')}${kind}-0000-4000-8000-000000000000`;
let clock = 1_000_000_000; Date.now = () => clock;
const wait = ms => { clock += ms; }, rest = ms => new Promise(r => setTimeout(r, ms));
beforeEach(() => wait(60_000));
const S = 'rpc/app_list_stamp', N = 'app_notes', L = 'app_record_links', D = 'app_documents', P = 'app_spaces', O = 'app_suborganizations', M = 'app_meetings';
const at = n => new Date(Date.UTC(2026, 10, 1) - n * 60000).toISOString().replace('Z', '+00:00');
const ORDERS = {'occurred_at.desc,id.desc': [['occurred_at', 'time', 'desc'], ['id', 'text', 'desc']], 'id.asc': [['id', 'text']], 'created_at.asc,id.asc': [['created_at', 'time'], ['id', 'text']]};
const STAMPS = ['updates', 'note_links', 'spaces', 'suborgs', 'meetings', 'documents'];
function world({marks = true, count = 1200, links = 900} = {}) {
  const w = {workspace_id: WS}, text = i => `지어낸 업데이트 ${i} ` + '가나다라마바사 '.repeat(30);
  const tables = {
    [P]: Array.from({length: 40}, (_, i) => ({...w, id: uid(i, 1), name: `가상 사업 ${i}`, status: 'active', sort_order: i, created_at: at(i)})),
    [O]: Array.from({length: 40}, (_, i) => ({...w, id: uid(i, 2), name: `가상 조직 ${i}`})),
    [M]: Array.from({length: 60}, (_, i) => ({...w, id: uid(i, 3), title: `가상 회의 ${i}`, series_name: '정기', meeting_at: at(i)})),
    [D]: Array.from({length: 200}, (_, i) => ({...w, id: uid(i, 4), title: `가상 자료 ${i}`, category: 'etc', file_id: `drive${i}`, project_id: i % 2 ? uid(i % 40, 1) : null, organization_id: i % 2 ? null : uid(i % 40, 2), created_at: at(i), document_date: null})),
    [N]: Array.from({length: count}, (_, i) => ({...w, id: uid(i), kind: 'basket', raw_text: text(i), doc: i % 3 === 0 ? {v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: text(i)}]}]}} : null,
      occurred_at: at(i - i % 4), created_at: at(i), updated_at: at(i), archived_at: i % 9 === 0 ? at(i) : null, ai_export_allowed: true, attachments: i % 10 === 3 ? [{drive_file_id: `drive${i % 200}`, name: 'a.pdf'}] : [], metadata: {}})),
  };
  tables[N].push({...tables[N][0], id: uid(7000), kind: 'note', title: '노트는 업데이트가 아님'});
  tables[L] = Array.from({length: links}, (_, i) => ({...w, id: uid(i, 5), note_id: uid(i % count), status: i % 5 ? 'confirmed' : 'suggested', summary: null, origin: 'user',
    project_id: i % 3 === 0 ? uid(i % 40, 1) : null, organization_id: i % 3 === 1 ? uid(i % 40, 2) : null, meeting_id: i % 3 === 2 ? uid(i % 60, 3) : null, document_id: i % 7 === 0 ? uid(i % 200, 4) : null, bundle_id: null}));
  const state = {tables, marks, log: [], user: 'u1', ws: WS, epoch: 1, fail: null};
  const live = () => Object.fromEntries(Object.entries(state.tables).map(([name, rows]) => [name, rows.filter(r => r.workspace_id === state.ws && !r.deleted_at)]));
  const one = (rows, id, fields) => { const row = id && rows.find(r => r.id === id); return row ? Object.fromEntries(fields.map(f => [f, row[f]])) : null; };
  const api = async (path, options = {}) => {
    const url = new URL(path, 'https://x.invalid'), table = url.pathname.replace('/rest/v1/', ''), entry = {path: decodeURIComponent(path), table, options, bytes: 0};
    state.log.push(entry);
    await rest(1);
    if (options.expectedSessionEpoch != null && options.expectedSessionEpoch !== state.epoch) throw Object.assign(new Error('로그인 바뀜'), {code: 'session_changed'});
    if (state.fail?.test(table)) throw Object.assign(new Error('network'), {status: 0});
    const done = answer => { entry.bytes = Buffer.byteLength(JSON.stringify(answer)); return structuredClone(answer); };
    if (table === S) { if (!state.marks) throw Object.assign(new Error('no function'), {status: 404}); return done(stampLists(live(), options.body.p_lists)); }
    if (!state.marks && /_mark/.test(path)) throw Object.assign(new Error('app_notes_mark does not exist'), {status: 400});
    const all = live(), order = url.searchParams.get('order');
    if (order) all[table] = sortRows(all[table], ORDERS[order]);
    let rows = selectRows(all, table, url.searchParams, {marks: state.marks});
    if (table === L) rows = rows.map(r => ({id: r.id, note_id: r.note_id, status: r.status, summary: r.summary, origin: r.origin, project_id: r.project_id, organization_id: r.organization_id, meeting_id: r.meeting_id, document_id: r.document_id, bundle_id: r.bundle_id,
      project: one(all[P], r.project_id, ['name', 'status']), organization: one(all[O], r.organization_id, ['name']), meeting: one(all[M], r.meeting_id, ['title', 'series_name']), document: one(all[D], r.document_id, ['title', 'category']), bundle: null}));
    return done(rows);
  };
  const rt = {api, context: {read: () => (state.ws ? {user: {id: state.user}, workspace: {id: state.ws}} : null)}, session: {epoch: () => state.epoch}};
  window.KPTURuntime = rt;
  const take = () => state.log.splice(0);
  // 서버가 지금 주는 답: 판을 모르는 서버(예전 길)로 같은 자료를 통째로 읽은 것.
  const truth = async (options) => { const old = world.old(state); const got = await readBasket(old.rt, options); return got; };
  return {state, rt, take, truth, find: (i, table = N, kind = 0) => state.tables[table].find(r => r.id === uid(i, kind)), read: options => readBasket(rt, options)};
}
// 같은 자료를 보는 '판을 모르는 서버'. 요청은 따로 센다.
world.old = state => {
  const log = [];
  const fresh = world({count: 0, links: 0}); Object.assign(fresh.state, {tables: state.tables, marks: false, ws: state.ws, user: state.user, epoch: state.epoch}); fresh.state.log = log;
  return {rt: fresh.rt, log, take: () => log.splice(0)};
};
const names = log => log.map(l => l.table), count = (log, table) => log.filter(l => l.table === table).length, bytes = log => log.reduce((a, l) => a + l.bytes, 0);
const same = async (w, got, options) => { const rt = window.KPTURuntime; const want = await w.truth(options); window.KPTURuntime = rt; assert.deepEqual(got, want); };

test('홈에 다시 들어옴, 바뀐 것 없음: 판 요청 하나. 업데이트 줄·연결 줄·자료는 다시 받지 않는다(고치기 전: 12쪽 + 연결 12번 + 자료)', async () => {
  const w = world(), first = await w.read(), log1 = w.take(); await same(w, first);
  assert.equal(count(log1, N), 2, '첫 읽기는 1,000줄씩 두 쪽'); assert.ok(count(log1, L) >= 12); assert.equal(count(log1, S), 1);
  wait(5000); const second = await w.read(), log2 = w.take(); assert.deepEqual(second, first);
  assert.deepEqual(names(log2), [S]); assert.deepEqual([...log2[0].options.body.p_lists].sort(), [...STAMPS].sort()); assert.equal(log2[0].options.readOnly, true);
  assert.notEqual(second.notes, first.notes); assert.notEqual(second.links[0], first.links[0]); second.links[0].project = {name: '화면이 고침'}; assert.deepEqual((await w.read()).links, first.links, '돌려준 줄은 사본');
  // 고치기 전(같은 자료, 판을 모르는 서버)
  const old = world.old(w.state); await readBasket(old.rt); old.take(); await readBasket(old.rt); const before = old.take();
  assert.ok(count(before, N) >= 13); assert.equal(count(before, L), count(log1, L)); assert.ok(count(before, D) >= 1);
});

test('업데이트 하나를 고침(글·보관·첨부·다른 기기의 삭제): 그 줄만 받고 연결 줄은 다시 읽지 않는다. 목록과 미분류 숫자가 서버와 같다', async () => {
  const w = world(); await w.read(); w.take();
  const step = async (change, tables) => { wait(5000); change(); const got = await w.read(); const log = w.take(); await same(w, got); assert.deepEqual(names(log), tables);
    const want = await w.truth(); assert.equal(visibleNotes(got.notes, got.links, 'unclassified', got.docs).length, visibleNotes(want.notes, want.links, 'unclassified', want.docs).length); };
  await step(() => Object.assign(w.find(20), {raw_text: '다른 기기가 고친 글', updated_at: at(-1)}), [S, N, N]);
  await step(() => { w.find(21).raw_text = '고친 시각은 그대로인 글'; }, [S, N, N]);
  await step(() => { w.find(22).archived_at = at(0); }, [S, N, N]);
  await step(() => { w.find(23).occurred_at = at(-50); }, [S, N, N]); // 맨 앞으로
  await step(() => { w.find(24).deleted_at = 'now'; }, [S, N]);
  await step(() => { w.find(25).kind = 'note'; }, [S, N]); // 노트로 옮김
  await step(() => { w.state.tables[N].push({...w.find(26), id: uid(3001), raw_text: '새 업데이트'}); }, [S, N, N, L]); // 새 업데이트의 연결만 묻는다
  await step(() => { w.find(27).attachments = [{drive_file_id: 'drive5'}]; }, [S, N, N, D, P]); // 첨부가 달라지면 그 자료를 다시 본다
});

test('연결 하나를 확정·지움: 연결 줄만 다시 읽고 업데이트 줄은 다시 읽지 않는다', async () => {
  const w = world(); await w.read(); w.take();
  wait(5000); w.find(5, L, 5).status = 'confirmed'; let got = await w.read(), log = w.take(); await same(w, got);
  assert.equal(count(log, S), 1); assert.equal(count(log, N), 0); assert.ok(count(log, L) >= 12); assert.equal(count(log, D), 0);
  wait(5000); w.find(6, L, 5).deleted_at = 'now'; got = await w.read(); log = w.take(); await same(w, got); assert.equal(count(log, N), 0); assert.ok(count(log, L) >= 12);
  // 이 탭이 저장한 직후(2초 안)에도 다시 묻는다.
  await w.read(); w.take(); w.find(7, L, 5).status = 'confirmed'; fire('kptu:api-saved', {path: '/rest/v1/app_record_links?id=eq.x'}); got = await w.read(); await same(w, got);
});

test('사업·조직·회의·자료 이름을 바꿈: 연결 줄(과 첨부 자료)을 다시 읽어 칩 이름이 새 이름이다', async () => {
  const w = world(); await w.read(); w.take();
  const renamed = async (change, pick, name, filed) => { wait(5000); change(); const got = await w.read(), log = w.take(); await same(w, got); assert.equal(count(log, N), 0); assert.ok(count(log, L) >= 12);
    assert.ok(got.links.some(l => pick(l) === name), name); assert.equal(count(log, D) > 0, filed, name); };
  await renamed(() => { w.find(3, P, 1).name = '새 사업 이름'; }, l => l.project?.name, '새 사업 이름', true);
  await renamed(() => { w.find(4, O, 2).name = '새 조직 이름'; }, l => l.organization?.name, '새 조직 이름', true);
  await renamed(() => { w.find(5, M, 3).title = '새 회의 이름'; }, l => l.meeting?.title, '새 회의 이름', false);
  await renamed(() => { w.find(7, D, 4).title = '새 자료 이름'; }, l => l.document?.title, '새 자료 이름', true);
  // 첨부가 들어간 자료가 다른 사업으로 옮겨짐
  wait(5000); Object.assign(w.find(13, D, 4), {project_id: uid(1, 1)}); const got = await w.read(); await same(w, got); assert.equal(got.docs.find(d => d.file_id === 'drive13').project.name, '가상 사업 1');
});

test('홈(서식 없음)과 기록함(서식 있음)이 같은 때 읽음: 줄·연결 읽기는 한 벌, 서식은 기록함 쪽만. 서식은 바뀐 줄 것만 다시 받는다', async () => {
  const w = world(); const [home, basket] = await Promise.all([w.read(), w.read({doc: true})]); let log = w.take();
  assert.equal(log.filter(l => l.table === N && !/select=id,doc/.test(l.path)).length, 2); const solo = world(); await solo.read(); assert.equal(count(log, L), count(solo.take(), L)); window.KPTURuntime = w.rt; assert.equal(log.filter(l => /select=id,doc/.test(l.path)).length, 1);
  assert.ok(home.notes.every(n => !('doc' in n) && !('m' in n))); await same(w, basket, {doc: true}); await same(w, home);
  wait(5000); assert.deepEqual(await w.read({doc: true}), basket); assert.deepEqual(names(w.take()), [S], '서식도 다시 받지 않는다');
  wait(5000); Object.assign(w.find(30), {doc: {v: 'ed1', doc: {type: 'doc', content: []}}, updated_at: at(-2)}); Object.assign(w.find(31), {doc: {v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph'}]}}}); w.find(33).doc = null; w.find(33).updated_at = at(-3);
  const got = await w.read({doc: true}); log = w.take(); await same(w, got, {doc: true});
  const docReads = log.filter(l => /select=id,doc/.test(l.path)); assert.equal(docReads.length, 1); assert.deepEqual(/id=in\.\(([^)]*)\)/.exec(docReads[0].path)[1].split(',').sort(), [uid(30), uid(31), uid(33)].sort());
  got.notes.find(n => n.id === uid(30)).doc.doc.content.push('화면이 고침'); assert.deepEqual((await w.read({doc: true})).notes.find(n => n.id === uid(30)).doc, {v: 'ed1', doc: {type: 'doc', content: []}});
  assert.ok((await w.read()).notes.every(n => !('doc' in n)), '서식을 붙여도 한 벌은 가벼운 줄 그대로');
});

test('연결 읽기가 실패하면 실패로 넘기고 남기지 않는다. 첨부 자료 읽기 실패는 전처럼 빈 목록이고 다음에 다시 읽는다', async () => {
  const w = world(); w.state.fail = /app_record_links/; await assert.rejects(w.read()); w.state.fail = null; wait(5000); await same(w, await w.read());
  const v = world(); v.state.fail = /app_documents/; assert.deepEqual((await v.read()).docs, []); v.state.fail = null; wait(5000); const got = await v.read(); assert.ok(got.docs.length > 0); await same(v, got);
  wait(5000); v.state.fail = /app_list_stamp/; await assert.rejects(v.read(), '망이 끊기면 옛 목록을 새것처럼 주지 않는다');
});

test('계정·작업공간이 바뀌면 앞 사람의 업데이트·연결·서식이 남지 않는다', async () => {
  const w = world({count: 60, links: 40}); await w.read({doc: true});
  w.state.tables[N].push({...w.find(0), id: uid(900), workspace_id: WS2, raw_text: '둘째 사람 글', doc: null, attachments: []}); Object.assign(w.state, {ws: WS2, user: 'u2', epoch: 2}); fire('kptu:session-changed');
  assert.equal(listHeld('updates', w.rt), false); const got = await w.read({doc: true}); assert.deepEqual(got.notes.map(n => n.raw_text), ['둘째 사람 글']); assert.deepEqual(got.links, []); assert.deepEqual(got.docs, []);
});

test('판을 모르는 서버: 처음 한 번 거절된 뒤 지금과 같은 주소로 통째로 읽고 답도 같다', async () => {
  const w = world({marks: false, count: 250, links: 120}), first = await w.read({doc: true}), log = w.take();
  // 처음 물음은 앞서 센 쪽 수(없으면 정한 쪽 수)만큼이라 1~2개다. 거절된 뒤에는 하나도 지문을 묻지 않는다.
  const asked = log.findIndex(l => !/m:app_notes_mark/.test(l.path)); assert.ok(asked === 1 || asked === 2); assert.ok(log.slice(asked).every(l => !/_mark|app_list_stamp/.test(l.path)));
  assert.deepEqual(log.slice(asked).filter(l => l.table === N).map(l => l.path).slice(0, 3), [0, 100, 200].map(o => `/rest/v1/app_notes?workspace_id=eq.${WS}&kind=eq.basket&select=id,raw_text,doc,occurred_at,created_at,updated_at,archived_at,ai_export_allowed,attachments,metadata&order=occurred_at.desc,id.desc&limit=100&offset=${o}`));
  assert.equal(first.notes.length, 250); assert.equal(first.links.length, 120); assert.ok(first.notes[0].doc);
  wait(5000); assert.deepEqual(await w.read({doc: true}), first); const again = w.take(); assert.ok(again.every(l => !/_mark|app_list_stamp/.test(l.path))); assert.ok(count(again, N) >= 3);
});

test('바이트: 업데이트 1,200줄 — 바뀐 것이 없는 둘째 읽기와 한 줄 바뀐 읽기는 고치기 전의 5% 아래', async () => {
  const w = world(), old = world.old(w.state), sum = log => [bytes(log), log.length], of = (log, table) => bytes(log.filter(l => l.table === table));
  window.KPTURuntime = old.rt; await readBasket(old.rt); const b1 = old.take(); await readBasket(old.rt); const b2 = old.take(); await readBasket(old.rt, {doc: true}); const b3 = old.take();
  window.KPTURuntime = w.rt; await w.read(); const a1 = w.take(); wait(5000); await w.read(); const a2 = w.take();
  wait(5000); w.find(40).raw_text = '한 줄 고침'; await w.read(); const a3 = w.take(); wait(5000); await w.read({doc: true}); const a4 = w.take(); wait(5000); await w.read({doc: true}); const a5 = w.take();
  const text = Buffer.byteLength(JSON.stringify(w.state.tables[N].filter(r => r.kind === 'basket').map(r => r.raw_text)));
  console.log('LIST_UPDATES_BYTES ' + JSON.stringify({before: {home_first: sum(b1.filter(l => l.bytes)), home_again: sum(b2), basket_again: sum(b3)},
    after: {home_first: sum(a1), home_again: sum(a2), one_changed: sum(a3), basket_first_doc: sum(a4), basket_again: sum(a5)}, first_rows: of(a1, N), first_text: text, first_links: of(a1, L)}));
  assert.ok(bytes(a2) < bytes(b2) * 0.05); assert.ok(bytes(a3) < bytes(b2) * 0.05); assert.ok(bytes(a5) < bytes(b3) * 0.05); assert.ok(a1.length < b1.length);
});
