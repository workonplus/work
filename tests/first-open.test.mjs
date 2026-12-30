// 요청 5422: 켜자마자 누른 업무 자료·드라이브. 화면 없이 보는 판정 — 먼저 받은 몫만으로 그려도 되는 때, 미리 물어 둔 연결 상태를 쓰고 버리는 때, 켠 뒤 그 물음 하나를 먼저 보내는 때.
import test from 'node:test';
import assert from 'node:assert/strict';
import {firstPath, firstDocs, readFirstDocs, stubMeetings, markPart, LOOSE_MAX, RECENT_MAX} from '../app/library-first.mjs';
import {recentSettled} from '../app/library-recent.js';
import {folderCountOf, buildTree} from '../app/library-tree.js';
import {paneRows, paneContent} from '../app/library-two-pane.js';
import {askStatusAhead, takeStatus, firstStatus, waitUpTo, STATUS_HOLD_MS} from '../app/files-first.mjs';
import {startAhead, EARLY_MS} from '../app/open-ahead.mjs';
import {seedFeatures} from '../app/my-features.js';

const L = 'app_library_folder_items', doc = (id, folder, extra = {}) => ({id, title: id, file_name: id + '.pdf', created_at: '2026-12-01T00:00:00Z', [L]: folder ? {folder_id: folder} : null, ...extra});
test('물음은 늘 몇 줄까지인지 정해져 있고, 폴더 밖은 연결이 없는 줄만 묻는다', () => {
  const loose = firstPath('w 1', 'loose'), recent = firstPath('w 1', 'recent');
  assert.match(loose, new RegExp(`workspace_id=eq\\.w%201&.*${L}\\(folder_id\\)&${L}=is\\.null&order=document_date.*&limit=${LOOSE_MAX}$`));
  assert.match(recent, new RegExp(`${L}\\(folder_id\\)&order=created_at\\.desc,id\\.asc&limit=${RECENT_MAX}$`));
});
test('폴더 밖·최근이 확실할 때만 쓴다', async () => {
  const got = firstDocs([doc('a')], [doc('a'), doc('b', 'F')]);
  assert.deepEqual(got.items, [{document_id: 'b', folder_id: 'F'}]); assert.equal(got.recentAll, true);
  assert.ok(![...got.loose, ...got.recent].some(d => L in d));
  assert.equal(firstDocs([doc('a')], []), null, '자료가 없으면 기다리지 않는다');
  assert.equal(firstDocs([{id: 'a'}], [doc('a')]), null, '연결을 함께 못 읽는 서버');
  assert.equal(firstDocs([doc('a', 'F')], [doc('a')]), null, '조건을 모르는 서버');
  assert.equal(firstDocs(Array.from({length: LOOSE_MAX}, (_, i) => doc('d' + i)), [doc('z', 'F')]), null, '한 쪽을 넘음');
  assert.equal(firstDocs([doc('a')], [doc('a', 'F')]), null, '두 물음 사이에 옮겨짐');
  assert.equal(await readFirstDocs(async () => { throw Error('400'); }, 'w'), null);
  assert.deepEqual([...stubMeetings([doc('p', null, {file_name: 'p.jpg', file_id: 'x', meeting_id: 'm'}), doc('q', null, {file_id: 'y', meeting_id: 'n'})]).keys()], ['m']);
});
test('최근 칸은 보일 줄보다 하나 더 있어야 정해진다', () => {
  const rows = n => Array.from({length: n}, (_, i) => doc('d' + i));
  assert.equal(recentSettled(rows(5)), false); assert.equal(recentSettled(rows(6)), true);
});
test('안을 다 모르는 폴더는 개수를 비우고, 펼치면 빈 폴더가 아니라 기다림 줄이다', () => {
  const tree = markPart(buildTree({groupBy: 'folder', docs: [{id: 'a'}], items: [], folders: [{id: 'F', name: '폴더'}, {id: 'G', name: '안', parent_id: 'F'}], sortKey: () => ''}));
  assert.deepEqual(folderCountOf(tree.find(n => n.id === 'F')), {text: '', label: ''});
  const kinds = paneRows(paneContent(tree, null), () => true).map(r => r.kind);
  assert.deepEqual(kinds, ['out', 'wait', 'folder', 'folder', 'wait', 'wait']);
});

const rtOf = (user, api) => ({context: {read: () => ({user: {id: user}, workspace: {id: 'w'}})}, api});
test('미리 물은 연결 상태: 같은 사람이 처음 한 번만 쓰고, 남의 것·오래된 것·실패한 것은 버린다', async () => {
  const calls = [], rt = rtOf('u', async (path, o) => { calls.push(o); return {od: 1}; });
  assert.equal(takeStatus(rt), null);
  assert.equal(askStatusAhead(rt, 1000), true); assert.equal(askStatusAhead(rt, 2000), false, '또 묻지 않는다');
  assert.deepEqual([calls.length, calls[0].readOnly, calls[0].turn], [1, true, false], '저장으로 알리지 않고 줄 서지 않고');
  assert.deepEqual(await takeStatus(rt, 3000), {od: 1}); assert.equal(takeStatus(rt, 3000), null);
  askStatusAhead(rt, 1000); assert.equal(takeStatus(rtOf('v'), 1500), null);
  askStatusAhead(rt, 1000); assert.equal(takeStatus(rt, 1000 + STATUS_HOLD_MS), null);
  const bad = rtOf('u', async () => { throw Error('x'); }); askStatusAhead(bad); await new Promise(r => setTimeout(r, 0)); assert.equal(takeStatus(bad), null);
});
test('첫 열기의 연결 상태: 쓸 만한 답만 그대로 쓰고, 빈 답·다른 모양·실패·늦음이면 새로 묻는다', async () => {
  const good = {od: {connected: true}, gd: {connected: false}}, fresh = {od: {connected: false}, gd: {connected: true}};
  const run = async (reply, ask = async () => fresh) => { let asked = 0; const rt = rtOf('u', reply); askStatusAhead(rt); return [await firstStatus(rt, () => { asked++; return ask(); }, 30).catch(e => e.message), asked]; };
  assert.deepEqual(await run(async () => good), [good, 0]);
  for (const odd of [{}, [], null, 'x', {ok: true}, {od: 1}, {od: {connected: false}, gd: {connected: false}}]) assert.deepEqual(await run(async () => odd), [fresh, 1], JSON.stringify(odd));
  assert.deepEqual(await run(async () => { throw Error('x'); }), [fresh, 1]);
  assert.deepEqual(await run(() => new Promise(() => {})), [fresh, 1], '끝내 안 옴');
  const late = () => new Promise(go => setTimeout(go, 60, good));
  assert.deepEqual(await run(late, () => new Promise(() => {})), [good, 1], '새 물음이 막히면 늦게 온 먼저 것');
  assert.deepEqual(await run(late, async () => { throw Error('new'); }), [good, 1], '새 물음이 실패해도 늦게 온 먼저 것');
  assert.deepEqual(await run(async () => ({}), async () => { throw Error('new'); }), ['new', 1], '둘 다 못 쓰면 새 물음의 까닭');
  assert.deepEqual(await firstStatus(rtOf('v'), async () => fresh), fresh, '먼저 물은 것이 없음');
});
test('답 없는 문은 정한 만큼만 기다리고, 답이 오면 바로 간다', async () => {
  const at = Date.now(); await waitUpTo(new Promise(() => {}), 30); assert.ok(Date.now() - at >= 25);
  await waitUpTo(Promise.reject(Error('x')), 5000); await waitUpTo(null, 5000);
  assert.ok(Date.now() - at < 2000);
});
test('켠 뒤 그 물음 하나를 화면 미리 열기보다 먼저 보낸다 — 잠금을 모르거나 기능이 없거나 데이터 아끼기면 보내지 않는다', async () => {
  const run = async ({features = ['full_app'], lock = {features: []}, saveData = false, known = true, user}) => {
    const asked = [], win = {addEventListener() {}, setTimeout, performance, navigator: {connection: {saveData}}, dispatchEvent() {}, document: {visibilityState: 'visible', addEventListener() {}}, KPTURouter: {current: 'home'},
      KPTUFeatureLock: {settings: () => lock, locked: () => false}, KPTUViewLoader: {isLoaded: () => false, ahead: {need: () => 'full_app', busy: () => [], load: async () => ({ok: true})}}};
    win.KPTURuntime = {...rtOf(user, async (path, o) => { if (/cloud-files/.test(path)) { asked.push(o.body.action); return {}; } asked.push('기능 목록'); return features; }), turns: null, quiet: async () => {}, setTurns() { this.turns = {lastAt: () => Date.now(), ahead() {}, front() {}}; return this.turns; }};
    if (known) seedFeatures(features, win.KPTURuntime); // 시작 때 받은 답
    startAhead(win, {first: 60000}); await new Promise(r => setTimeout(r, EARLY_MS * 1.6)); takeStatus(win.KPTURuntime);
    return asked;
  };
  assert.deepEqual(await run({user: 'e1'}), ['status']);
  assert.deepEqual(await run({user: 'e2', lock: null}), []);
  assert.deepEqual(await run({user: 'e3', features: []}), []);
  assert.deepEqual(await run({user: 'e4', saveData: true}), []);
  assert.deepEqual(await run({user: 'e5', known: false}), [], '기능 답을 모르면 연결 상태도 기능 목록도 묻지 않는다');
});
