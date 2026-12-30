// 나가는 데이터 04(요청 #4954): 자료·사업 보고·사업 나무 목록을 한 벌로, 바뀐 줄만(app/report-list-read.js + list-sync.mjs). 가짜 서버가 요청을 센다. 네트워크 없음.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {selectRows, stampLists} from './app-e2e/helpers/speed-real-data.mjs';
const listeners = {};
globalThis.window = {addEventListener: (name, fn) => (listeners[name] ||= []).push(fn), dispatchEvent: () => {}};
const fire = (name, detail) => (listeners[name] || []).forEach(fn => fn({detail}));
const {LISTS, sortRows, listInfo, readList} = await import('../app/list-sync.mjs');
const {readDocuments, readMeetings, readSpaces, TEXT_KEEP_MS, DOCUMENT_LIST_FIELDS, MEETING_LIST_FIELDS} = await import('../app/report-list-read.js');
const {readChangedReports, readReportDocuments, ATTACHED_FIELDS} = await import('../app/report-docs.js');
await import('../app/project-catalog.js');

const WS = '11111111-2222-4333-8444-555555555555', WS2 = '21111111-2222-4333-8444-555555555555', HEX = '0123456789abcdef';
const uid = i => `${HEX[i % 16]}${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`;
let clock = 1_000_000_000; Date.now = () => clock;
const wait = ms => { clock += ms; };
beforeEach(() => wait(60_000));
const S = 'rpc/app_list_stamp', D = 'app_documents', M = 'app_meetings', P = 'app_spaces';
function world({marks = true, docs = 60, meets = 40} = {}) {
  const tables = {
    [D]: Array.from({length: docs}, (_, i) => ({id: uid(i), workspace_id: WS, project_id: null, meeting_id: null, organization_id: null, title: `가상 자료 ${i}`, category: '기타', document_date: i % 7 ? `2026-11-${String(1 + i % 5).padStart(2, '0')}` : null,
      description: '가상 요약', tags: ['가'], created_at: `2026-11-01T00:00:${String(i % 60).padStart(2, '0')}+00:00`, updated_at: 'x', extraction_status: 'ready', extracted_text: '긴 글'})),
    [M]: Array.from({length: meets}, (_, i) => ({id: uid(i), workspace_id: WS, title: `가상 회의 ${i}`, meeting_at: i % 4 ? `2026-10-${String(1 + i % 28).padStart(2, '0')}T05:30:00+00:00` : `2026-10-${String(1 + i % 28).padStart(2, '0')}T15:00:00+00:00`,
      transcript_text: `일시: 2026. 10. ${1 + i % 28}. 14:00`, project_id: null, created_at: 'x', updated_at: `u${i}`})),
    [P]: Array.from({length: 12}, (_, i) => ({id: uid(i), workspace_id: WS, owner_id: i === 11 ? 'u9' : 'u1', name: `가상 사업 ${i}`, parent_id: null, status: 'active', sort_order: i % 5, created_at: `2026-10-01T00:00:${String(i).padStart(2, '0')}+00:00`, metadata: {}})),
  };
  const state = {tables, marks, log: [], user: 'u1', ws: WS, epoch: 1, fail: null, before: null, bytes: 0};
  const live = () => Object.fromEntries(Object.entries(tables).map(([t, rows]) => [t, rows.filter(r => r.workspace_id === state.ws && !r.deleted_at)]));
  const kind = {[D]: 'documents', [M]: 'meetings', [P]: 'spaces'};
  const api = async (path, options = {}) => {
    const url = new URL(path, 'https://x.invalid'), table = url.pathname.replace('/rest/v1/', '');
    state.log.push({path, table, options}); const turn = state.log.length;
    await new Promise(r => setTimeout(r, 1));
    if (options.expectedSessionEpoch != null && options.expectedSessionEpoch !== state.epoch) throw Object.assign(new Error('로그인 바뀜'), {code: 'session_changed'});
    await state.before?.({path, table, turn});
    if (state.fail) throw state.fail;
    const answer = value => { const text = JSON.stringify(value); state.bytes += Buffer.byteLength(text); return JSON.parse(text); };
    if (table === S) { if (!state.marks) throw Object.assign(new Error('no function'), {status: 404}); return answer(stampLists(live(), options.body.p_lists)); }
    if (!state.marks && /_mark/.test(path)) throw Object.assign(new Error('column does not exist'), {status: 400});
    const all = live(), byId = /[?&]order=id\.asc/.test(path);
    if (byId || /[?&]order=/.test(path)) all[table] = sortRows(all[table], byId ? [['id', 'text']] : LISTS[kind[table]].order);
    return answer(selectRows(all, table, url.searchParams, {marks: state.marks}));
  };
  const rt = {api, context: {read: () => (state.ws ? {user: {id: state.user}, workspace: {id: state.ws}} : null)}, session: {epoch: () => state.epoch}};
  window.KPTURuntime = rt;
  const cut = (table, fields) => sortRows(live()[table], LISTS[kind[table]].order).map(r => Object.fromEntries(fields.split(',').filter(f => f in r).map(f => [f, r[f]])));
  const text = rows => rows.map(({transcript_text, ...r}) => r);
  return {state, rt, tables, take: () => state.log.splice(0), find: (t, i) => tables[t].find(r => r.id === uid(i)),
    docs: options => readDocuments(api, WS, options), meets: () => readMeetings(api, WS), spaces: () => readSpaces(api, WS), docTruth: () => cut(D, DOCUMENT_LIST_FIELDS), meetTruth: () => cut(M, MEETING_LIST_FIELDS), text};
}
const names = log => log.map(l => l.table);
const asksText = log => log.filter(l => /select=id,transcript_text/.test(l.path));

test('두 화면이 같은 때 읽어도, 차례로 읽어도 자료 전부 읽기는 한 번', async () => {
  const w = world(); const [a, b] = await Promise.all([w.docs(), w.docs()]);
  const first = w.take(); assert.ok(first.every(l => l.table === D)); assert.equal(new Set(first.map(l => l.path)).size, first.length, '같은 쪽을 두 번 읽지 않음'); assert.deepEqual(a, w.docTruth()); assert.deepEqual(b, a); assert.notEqual(a[0], b[0], '줄은 화면마다 사본');
  wait(5000); assert.deepEqual(await w.docs(), a); const log = w.take(); assert.deepEqual(names(log), [S]); assert.deepEqual(log[0].options.body, {p_lists: ['documents']});
});

test('다른 기기에서 제목·요약·상태·연결·날짜를 고침, 휴지통, 되살림, 새 자료: 그 줄만 받고 서버와 순서까지 같다', async () => {
  const w = world(); await w.docs(); w.take();
  const step = async (change, tables, id) => { wait(5000); change(); assert.deepEqual(await w.docs(), w.docTruth()); const log = w.take(); assert.deepEqual(names(log), tables); if (id != null) assert.ok(log[2].path.includes(`id=in.(${uid(id)})`)); };
  await step(() => { w.find(D, 3).title = '새 제목'; }, [S, D, D], 3); // updated_at은 그대로(고친 시각을 안 바꾸는 고침)
  await step(() => { w.find(D, 4).description = '새 요약'; }, [S, D, D], 4);
  await step(() => { w.find(D, 5).extraction_status = 'failed'; }, [S, D, D], 5);
  await step(() => { w.find(D, 6).meeting_id = uid(1); }, [S, D, D], 6);
  await step(() => { w.find(D, 8).document_date = '2026-12-01'; }, [S, D, D], 8); // 맨 앞으로
  await step(() => { w.find(D, 8).document_date = null; }, [S, D, D], 8); // 빈 날짜는 맨 뒤
  await step(() => { w.find(D, 9).deleted_at = 'now'; }, [S, D]);
  await step(() => { delete w.find(D, 9).deleted_at; }, [S, D, D], 9);
  await step(() => { w.tables[D].push({...w.find(D, 10), id: uid(700), title: '새 자료'}); }, [S, D, D], 700); // 날짜·만든 시각이 같은 줄 옆: id 차례
});

test('순서: desc는 빈 값이 앞, desc.nullslast는 뒤, 같은 값은 다음 칸으로', () => {
  const rows = [{id: 'c', at: null}, {id: 'b', at: '2026-01-02'}, {id: 'a', at: '2026-01-02'}, {id: 'd', at: '2026-01-03'}];
  const by = way => sortRows(rows, [['at', 'time', way], ['id', 'text']]).map(r => r.id).join('');
  assert.deepEqual([by('desc'), by('desc.nullslast'), by('asc')], ['cdab', 'dabc', 'abdc']);
});

test('1,000개를 넘는 사업 보고도 처음부터 모두, 같은 일시가 쪽 경계에 걸려도 겹치거나 빠지지 않는다', async () => {
  const w = world({meets: 1500}); for (const m of w.tables[M]) m.meeting_at = '2026-10-01T05:30:00+00:00';
  const rows = await w.meets(); assert.equal(new Set(rows.map(r => r.id)).size, 1500); assert.deepEqual(rows, w.meetTruth());
});

test('회의록 전문: 처음 한 번 받고, 그 뒤에는 바뀐 보고의 전문만 다시 받는다', async () => {
  const w = world(); const first = await w.meets(); let log = w.take();
  assert.deepEqual(w.text(first), w.meetTruth()); assert.equal(asksText(log).length, 1); const untimed = first.filter(m => m.transcript_text !== undefined).length; assert.equal(untimed, 10);
  wait(5000); assert.deepEqual(await w.meets(), first); assert.deepEqual(names(w.take()), [S], '바뀐 것 없음: 전문도 묻지 않음');
  wait(5000); Object.assign(w.find(M, 4), {transcript_text: '일시: 2026. 10. 5. 16:00', updated_at: 'new'}); // 글 길이는 그대로, 고친 시각만 바뀜
  const got = await w.meets(); log = w.take(); assert.equal(got.find(m => m.id === uid(4)).transcript_text, '일시: 2026. 10. 5. 16:00');
  assert.deepEqual(asksText(log).map(l => l.path.match(/in\.\(([^)]*)\)/)[1]), [uid(4)]); assert.equal(log.length, 4);
  // 시각을 직접 고르면 전문을 떼고, 다시 0시로 돌리면 새로 받는다.
  wait(5000); w.find(M, 4).meeting_at = '2026-10-05T05:00:00+00:00'; assert.equal((await w.meets()).find(m => m.id === uid(4)).transcript_text, undefined); w.take();
});

test('전문을 고친 시각도 길이도 그대로인 채 바꾼 줄: 지문으로는 못 잡지만 30분이 지나면 다시 받는다', async () => {
  const w = world(); await w.meets(); w.take(); w.find(M, 4).transcript_text = '일시: 2026. 10. 5. 17:00';
  wait(5000); assert.notEqual((await w.meets()).find(m => m.id === uid(4)).transcript_text, '일시: 2026. 10. 5. 17:00');
  wait(TEXT_KEEP_MS); assert.equal((await w.meets()).find(m => m.id === uid(4)).transcript_text, '일시: 2026. 10. 5. 17:00');
});

test('전문을 고치는 앱·DB의 모든 길은 고친 시각(updated_at)도 함께 바꾼다(그래야 전문만 바뀐 것도 지문에 잡힌다)', () => {
  const app = readdirSync('app').filter(f => /\.m?js$/.test(f)).flatMap(f => readFileSync('app/' + f, 'utf8').split('\n').map(line => [f, line]));
  const patches = app.filter(([, l]) => /app_meetings\?/.test(l) && /method:\s*'PATCH'/.test(l) && /body:\s*\{[^}]*transcript_text/.test(l));
  assert.ok(patches.length >= 1); for (const [f, l] of patches) assert.match(l, /updated_at/, f);
  assert.match(readFileSync('app/meeting-round-detail.js', 'utf8'), /body=\{meeting_at:meetingAt,.*transcript_text:transcript,.*updated_at:new Date\(\)\.toISOString\(\)\}/);
  let n = 0;
  for (const f of readdirSync('supabase/migrations')) for (const m of readFileSync('supabase/migrations/' + f, 'utf8').matchAll(/update public\.app_meetings[^;]*?\bset\b([^;]*?);/g)) if (/\btranscript_text\s*=/.test(m[1])) { n++; assert.match(m[1], /updated_at\s*=/, f); }
  assert.ok(n >= 3);
});

test('기다리지 않는 읽기: 가진 것을 바로 주고, 바뀌었을 때만 새 줄로 한 번 부른다', async () => {
  const w = world(), calls = [], onFresh = rows => calls.push(rows); const first = await w.docs({onFresh}); assert.equal(calls.length, 0); w.take();
  let open; w.state.before = ({table}) => (table === S ? new Promise(r => { open = r; }) : null);
  wait(5000); assert.deepEqual(await w.docs({onFresh}), first, '판이 안 와도 바로'); await new Promise(r => setTimeout(r, 10)); open(); await new Promise(r => setTimeout(r, 10)); assert.equal(calls.length, 0, '같으면 부르지 않음');
  wait(5000); w.find(D, 3).title = '다른 기기'; w.state.before = null; await w.docs({onFresh}); await new Promise(r => setTimeout(r, 30));
  assert.equal(calls.length, 1); assert.deepEqual(calls[0], w.docTruth());
  // 이 탭이 방금 저장했으면 기다렸다가 새것을 준다.
  w.find(D, 3).title = '이 탭'; fire('kptu:api-saved'); assert.equal((await w.docs({onFresh})).find(d => d.id === uid(3)).title, '이 탭');
  // 다른 표를 고친 저장·서버 함수 부름은 화면을 기다리게 하지 않되, 뒤에서 반드시 새로 묻는다(2초 안이라도).
  w.take(); calls.length = 0; w.find(D, 3).title = '함수가 고침'; fire('kptu:api-saved', {path: '/functions/v1/library-files'}); assert.equal((await w.docs({onFresh})).find(d => d.id === uid(3)).title, '이 탭');
  await new Promise(r => setTimeout(r, 30)); assert.equal(calls[0].find(d => d.id === uid(3)).title, '함수가 고침');
  w.find(D, 3).title = '바로 고침'; fire('kptu:api-saved', {path: '/rest/v1/app_documents?id=eq.x'}); assert.equal((await w.docs({onFresh})).find(d => d.id === uid(3)).title, '바로 고침');
  // 뒤에서 맞추는 사이 저장: 저장 전 답은 주지 않고 다시 맞춘 것만.
  wait(5000); calls.length = 0; w.find(D, 3).title = '저장 전'; let once = true;
  w.state.before = ({path}) => { if (once && /id=in\./.test(path)) { once = false; return Promise.resolve().then(() => {}); } }; const run = w.docs({onFresh});
  await run; await new Promise(r => setTimeout(r, 2)); w.find(D, 3).title = '저장 뒤'; fire('kptu:api-saved'); await new Promise(r => setTimeout(r, 40)); assert.deepEqual(calls.map(c => c.find(d => d.id === uid(3)).title), ['저장 뒤']);
  // 뒤에서 맞추기 실패(망 끊김): 부르지 않고, 다음 읽기가 다시 묻는다.
  w.state.before = null; wait(5000); calls.length = 0; w.state.fail = Object.assign(new Error('network'), {status: 0}); w.find(D, 3).title = '끊긴 사이'; await w.docs({onFresh}); await new Promise(r => setTimeout(r, 10)); assert.equal(calls.length, 0);
  w.state.fail = null; assert.equal((await w.docs()).find(d => d.id === uid(3)).title, '끊긴 사이');
});

test('뒤에서 맞추는 자료 판은 화면이 기다리는 사업 나무 판과 한 요청으로 묶지 않는다', async () => {
  const w = world(); await Promise.all([w.docs(), w.spaces()]); w.take(); wait(5000);
  await Promise.all([w.docs({onFresh() {}}), w.spaces()]); await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(w.take().map(l => l.options.body.p_lists.join()).sort(), ['documents', 'spaces']);
});

test('다시 들어온 사업 관리: 바뀐 것 없으면 판 하나, 바뀌면 새 줄, 묻는 사이 저장·예전 서버면 손대지 않는다', async () => {
  const w = world(), shown = {meetings: await w.meets(), documents: await w.docs()}; w.take(); wait(5000);
  assert.equal(await readChangedReports(w.rt.api, WS, shown), null); let log = w.take(); assert.deepEqual(names(log), [S]); assert.deepEqual(log[0].options.body.p_lists, ['meetings', 'documents']);
  wait(5000); w.find(M, 5).title = '바뀐 보고'; let got = await readChangedReports(w.rt.api, WS, shown); assert.equal(got.meetingsChanged, true); assert.equal(got.meetings.find(m => m.id === uid(5)).title, '바뀐 보고');
  assert.equal(got.meetings.filter(m => m.transcript_text !== undefined).length, 10, '전문도 그대로 붙는다');
  assert.equal(await readChangedReports(w.rt.api, WS, got), null);
  // 다른 화면(자료실)이 먼저 새것을 받아 갔어도 이 화면이 보여 주는 것과 다르면 새로 준다.
  wait(5000); w.find(D, 2).title = '자료실이 먼저 앎'; await w.docs(); const later = await readChangedReports(w.rt.api, WS, got); assert.equal(later.meetingsChanged, false); assert.equal(later.documents.find(d => d.id === uid(2)).title, '자료실이 먼저 앎');
  wait(5000); w.find(M, 6).title = 'x'; w.state.before = () => { fire('kptu:api-saved'); }; assert.equal(await readChangedReports(w.rt.api, WS, later), null); w.state.before = null;
  const old = world({marks: false}), was = {meetings: await old.meets(), documents: await old.docs()}; old.take(); wait(5000); assert.equal(await readChangedReports(old.rt.api, WS, was), null); assert.equal(old.take().length, 0);
});

test('다시 들어온 사업 관리: 묻는 사이 상관없는 저장이 끝나면 그 답을 버리고 한 번 더 물어 다른 기기의 바뀜을 놓치지 않는다', async () => {
  const w = world(), shown = {meetings: await w.meets(), documents: await w.docs()}; w.take(); wait(5000);
  w.find(M, 5).title = '다른 기기'; let once = true; w.state.before = ({table}) => { if (once && table === S) { once = false; fire('kptu:api-saved', {path: '/rest/v1/app_view_prefs'}); } };
  const got = await readChangedReports(w.rt.api, WS, shown); assert.equal(got?.meetings.find(m => m.id === uid(5)).title, '다른 기기'); assert.equal(names(w.take()).filter(t => t === S).length, 2);
  // 바뀐 것이 없으면 두 번 물어도 null, 저장이 이어지면 두 번에서 멈춘다.
  wait(5000); once = true; assert.equal(await readChangedReports(w.rt.api, WS, got), null); w.take();
  wait(5000); w.state.before = ({table}) => { if (table === S) fire('kptu:api-saved'); }; assert.equal(await readChangedReports(w.rt.api, WS, got), null); assert.equal(names(w.take()).filter(t => t === S).length, 2);
});

test('자료·보고가 0건이던 계정도 다시 들어올 때 묻고, 다른 기기에서 처음 만든 것을 받는다', async () => {
  for (const [docs, meets] of [[0, 0], [0, 40], [60, 0]]) {
    const w = world({docs, meets}), shown = {meetings: await w.meets(), documents: await w.docs()}; w.take(); wait(5000);
    assert.equal(await readChangedReports(w.rt.api, WS, shown), null); assert.ok(w.take().length <= 2, '0건은 빈 답 하나');
    const extra = world({docs: 1, meets: 1}).tables; wait(5000); w.tables[D].push({...extra[D][0], id: uid(701)}); w.tables[M].push({...extra[M][0], id: uid(701)}); window.KPTURuntime = w.rt;
    const got = await readChangedReports(w.rt.api, WS, shown); assert.deepEqual([got.documents.length, got.meetings.length, got.meetingsChanged], [docs + 1, meets + 1, true]);
  }
  const w = world(); assert.equal(await readChangedReports(w.rt.api, WS, {meetings: [], documents: []}), null); assert.equal(w.take().length, 0, '아직 한 번도 안 읽었으면 묻지 않는다');
});

test('자료가 바뀌었다는 앱 안 알림 뒤 읽기는 2초 안이라도 새로 묻는다', async () => {
  const w = world(); await w.docs(); w.find(D, 1).title = '서버 함수가 고침'; w.take(); fire('kptu:documents-changed');
  assert.equal((await w.docs()).find(d => d.id === uid(1)).title, '서버 함수가 고침');
  await w.meets(); w.find(M, 1).title = '서버 함수가 고침'; fire('kptu:meetings-changed'); assert.equal((await w.meets()).find(m => m.id === uid(1)).title, '서버 함수가 고침');
});

test('사업 나무: force로 다시 읽어도 바뀐 것 없으면 판 하나, 내 줄만 남고, 바뀌면 그 줄만', async () => {
  const w = world(), catalog = window.KPTUProjectCatalog, load = () => catalog.load({workspaceId: WS, userId: 'u1', force: true}); catalog.reset();
  const first = await load(); assert.equal(first.spaces.length, 11); assert.ok(first.spaces.every(p => p.owner_id === 'u1' && !('m' in p))); assert.deepEqual(names(w.take()), [P]);
  wait(5000); assert.deepEqual((await load()).spaces, first.spaces); assert.deepEqual(names(w.take()), [S]);
  wait(5000); w.find(P, 3).metadata = {folded: true}; assert.equal((await load()).spaces.find(p => p.id === uid(3)).metadata.folded, true); assert.deepEqual(names(w.take()), [S, P, P]);
  assert.equal((await w.spaces()).length, 12, '사업 관리 화면은 전처럼 작업공간 줄 모두');
});

test('계정·작업공간이 바뀌면 앞 사람 자료·전문이 남지 않는다', async () => {
  const w = world(); await w.docs(); await w.meets(); w.take();
  Object.assign(w.state, {ws: WS2, user: 'u2', epoch: 2}); w.tables[D].push({...w.find(D, 0), id: uid(900), workspace_id: WS2, title: '둘째 사람'}); fire('kptu:session-changed');
  assert.deepEqual((await readDocuments(w.rt.api, WS2)).map(d => d.title), ['둘째 사람']); assert.deepEqual(await readMeetings(w.rt.api, WS2), []);
  // 뒤에서 맞추는 사이 바뀜: 새 줄로 부르지 않는다.
  const v = world(); await v.docs(); wait(5000); v.find(D, 1).title = 'x'; let called = 0; await v.docs({onFresh: () => { called++; }}); Object.assign(v.state, {ws: WS2, user: 'u2', epoch: 2}); await new Promise(r => setTimeout(r, 30)); assert.equal(called, 0);
});

test('판을 모르는 서버: 처음 한 번 거절된 뒤 지금과 같은 요청·같은 답', async () => {
  const w = world({marks: false}); assert.deepEqual(await w.docs(), w.docTruth()); assert.deepEqual(w.text(await w.meets()), w.meetTruth()); await w.spaces(); w.take(); wait(5000);
  await w.docs(); await w.spaces(); await w.meets();
  assert.deepEqual(w.take().map(l => l.path), [
    `/rest/v1/app_documents?workspace_id=eq.${WS}&select=${DOCUMENT_LIST_FIELDS}&order=document_date.desc.nullslast,created_at.desc,id.asc&limit=1000&offset=0`,
    `/rest/v1/app_spaces?workspace_id=eq.${WS}&select=*&order=sort_order.asc,created_at.asc`,
    `/rest/v1/app_meetings?workspace_id=eq.${WS}&select=${MEETING_LIST_FIELDS}&order=meeting_at.desc`,
    `/rest/v1/app_meetings?workspace_id=eq.${WS}&id=in.(${sortRows(w.tables[M].filter((_, i) => i % 4 === 0), LISTS.meetings.order).map(m => m.id).join(',')})&select=id,transcript_text`]);
});

test('받은 줄을 화면이 고쳐도 다른 화면·다음 읽기가 상하지 않고, 고친 묶음은 모르는 묶음이 된다', async () => {
  const w = world(), a = await w.docs(), want = structuredClone(a); a[0].tags.push('더럽힘'); a[1].title = 'x'; assert.deepEqual(await w.docs(), want);
  assert.ok(listInfo(a)); assert.equal(listInfo(a.slice()), null); assert.equal(listInfo(null), null); assert.ok(await readList('documents', {rt: w.rt}));
});

test('정적: 자료·사업 보고·사업 나무 목록 전부 읽기는 이 파일 하나(예전 길 둘만 예외)', () => {
  const lines = readdirSync('app').filter(f => /\.m?js$/.test(f)).flatMap(f => readFileSync('app/' + f, 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => [f, l]));
  const users = re => [...new Set(lines.filter(([, l]) => re.test(l)).map(([f]) => f))];
  // 칸 묶음을 쓰는 다른 파일은 한 건·한 사업 읽기뿐이다(나가는 데이터 09: select=* 대신 목록 칸).
  // 요청 5422: library-first.mjs는 첫 화면에 보이는 몫만(폴더 밖·최근) — 두 물음 모두 limit이 있다(tests/first-open.test.mjs).
  assert.deepEqual(users(/(DOCUMENT|MEETING)_LIST_FIELDS/), ['library-first.mjs', 'library-upload.js', 'project-system-v3.js', 'report-list-read.js']);
  for (const [f, l] of lines) if (!/^(report-list-read\.js|library-first\.mjs)$/.test(f)) for (const m of l.matchAll(/app_documents\?([^`']*)['`+${\s]*[^`']*?DOCUMENT_LIST_FIELDS/g)) assert.match(m[1], /^(id|project_id)=eq\./, f);
  assert.deepEqual(users(/app_spaces\?workspace_id=eq\.[^`]*select=\*/), ['project-catalog.js', 'report-list-read.js', 'team.js']);
  assert.equal(lines.filter(([f, l]) => f === 'team.js' && /app_spaces\?workspace_id=eq\.[^`]*select=\*/.test(l)).length, 1, 'team.js에는 부르는 곳 없는 loadAll 한 줄만');
});

// 요청 4954(12/29): 사업 화면은 보고에 붙은 자료만 받는다 — 업무 자료 화면이 받아 둔 한 벌이 있으면 그것을 쓴다.
test('사업 화면의 자료: 보고에 붙은 것만 가벼운 칸으로 받고, 다시 들어오면 판이 같을 때 판 하나로 끝난다', async () => {
  const w = world(); for (let i = 0; i < 30; i++) w.find(D, i).meeting_id = uid(i % 6);
  const read = () => readReportDocuments(w.rt.api, WS), truth = () => w.docTruth().filter(d => d.meeting_id).map(d => d.id);
  const meetings = await w.meets(); w.take();
  const documents = await read(); let log = w.take();
  assert.equal(log.length, 1); assert.match(log[0].path, /&meeting_id=not\.is\.null&/); assert.doesNotMatch(log[0].path, /_mark/);
  assert.deepEqual(documents.map(d => d.id), truth()); assert.deepEqual(Object.keys(documents[0]).sort(), ATTACHED_FIELDS.split(',').filter(f => f in documents[0]).sort());
  assert.ok(!('description' in documents[0]));
  // 처음 다시 들어올 때만 판을 알려고 한 번 새로 받고(같으면 다시 그리지 않음), 그 뒤로는 판 하나.
  const shown = {meetings, documents}; assert.equal(await readChangedReports(w.rt.api, WS, shown), null); assert.equal(w.take().length, 0, '방금 받았으면 묻지 않는다'); wait(5000);
  assert.equal(await readChangedReports(w.rt.api, WS, shown), null); assert.deepEqual(names(w.take()).sort(), [D, S].sort());
  wait(5000); assert.equal(await readChangedReports(w.rt.api, WS, shown), null); log = w.take(); assert.deepEqual(names(log), [S]); assert.deepEqual(log[0].options.body.p_lists, ['meetings', 'documents']);
  // 다른 기기에서 붙은 자료의 제목을 고치고 하나를 떼면 새 묶음, 붙지 않은 자료만 바뀌면 다시 그리지 않는다.
  wait(5000); w.find(D, 3).title = '고친 자료'; w.find(D, 4).meeting_id = null;
  const got = await readChangedReports(w.rt.api, WS, shown); assert.equal(got.meetingsChanged, false); assert.deepEqual(got.documents.map(d => d.id), truth()); assert.equal(got.documents.find(d => d.id === uid(3)).title, '고친 자료');
  wait(5000); w.find(D, 45).title = '붙지 않은 자료'; assert.equal(await readChangedReports(w.rt.api, WS, got), null);
  // 업무 자료 화면이 전부 받아 둔 뒤에는 그 한 벌(더 묻지 않고 판만).
  await w.docs(); w.take(); wait(5000); assert.equal((await read()).length, w.docTruth().length); assert.deepEqual(names(w.take()), [S]);
  // 판을 모르는 서버면 다시 들어올 때 손대지 않는다.
  const old = world({marks: false}), was = {meetings: await old.meets(), documents: await readReportDocuments(old.rt.api, WS)}; old.take(); wait(5000);
  assert.equal(await readChangedReports(old.rt.api, WS, was), null);
});
