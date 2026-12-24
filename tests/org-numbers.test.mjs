// ORN1 조직 폴더 번호(요청 #4251): 화면 쪽 한 곳 app/org-numbers.mjs — 조직 관리 순서의 조직 id, 서버 번호 맞추기 부름, 드라이브 맞추기 부탁.
// 이름은 합성 값. 서버 쪽 번호·이름 규칙은 tests/auth-handoff/org-list-numbers-db.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {orgNumberIds, orgNumbersKey, numbersMissing, numbersState, createOrgNumbersSync, ORG_NUMBERS_PATH} from '../app/org-numbers.mjs';

const orgs = [{id: 'o1', name: '가상다지부'}, {id: 'o2', name: '가상가지부'}, {id: 'o3', name: '가상나지부'}, {id: 'o4', name: '가상보관지부'}, {id: 'o5', name: '가상라지부'}];
const byName = list => [...list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));

test('조직 관리 목록 순서: 보이는 조직은 정한 정렬, 보관한 조직은 맨 아래 가나다순, 겹친 id는 한 번', () => {
  assert.deepEqual(orgNumberIds(orgs, {sort: byName}), ['o2', 'o3', 'o1', 'o5', 'o4']);
  assert.deepEqual(orgNumberIds(orgs, {sort: byName, hidden: ['가상가지부']}), ['o3', 'o1', 'o5', 'o4', 'o2']);
  assert.deepEqual(orgNumberIds(orgs, {sort: byName, hidden: ['가상보관지부', '가상다지부']}), ['o2', 'o3', 'o5', 'o1', 'o4']);
  const custom = list => [list.find(o => o.id === 'o1'), ...list.filter(o => o.id !== 'o1')];
  assert.deepEqual(orgNumberIds(orgs, {sort: custom}), ['o1', 'o2', 'o3', 'o4', 'o5']);
  assert.deepEqual(orgNumberIds([...orgs, orgs[0], null, {name: 'id 없음'}], {sort: byName}), ['o2', 'o3', 'o1', 'o5', 'o4']);
  assert.deepEqual(orgNumberIds(null), []);
});

test('보기만 해서는 쓰지 않는다: 읽은 번호가 이미 이 순서면 same, 다르면 stale, 번호 칸이 없는 서버(적용 전)는 absent', () => {
  const rows = [{id: 'a', name: '가', list_no: 1}, {id: 'b', name: '나', list_no: 2}, {id: 'c', name: '다', list_no: 3}];
  assert.equal(numbersState(rows, ['a', 'b', 'c']), 'same');
  assert.equal(numbersState(rows, ['b', 'a', 'c']), 'stale', '순서가 바뀜');
  assert.equal(numbersState(rows, ['a']), 'same', '목록에 없는 조직은 서버처럼 이름순으로 뒤에');
  assert.equal(numbersState([{id: 'c', name: '다', list_no: 2}, {id: 'a', name: '가', list_no: 1}], ['a']), 'same');
  assert.equal(numbersState([...rows, {id: 'd', name: '라', list_no: null}], ['a', 'b', 'c', 'd']), 'stale', '새 조직(번호 없음)');
  assert.equal(numbersState([{id: 'a', name: '가', list_no: 1}, {id: 'c', name: '다', list_no: 3}], ['a', 'c']), 'stale', '중간이 빠짐');
  assert.equal(numbersState(rows.map(({list_no, ...r}) => r), ['a', 'b', 'c']), 'absent');
  assert.equal(numbersState([], []), 'same');
});

test('열쇠: 작업공간·순서·이름 바꾸기 알림이 같으면 같다(알림 칸 차례는 상관없음)', () => {
  assert.equal(orgNumbersKey('w', ['a', 'b'], {x: '1', y: '2'}), orgNumbersKey('w', ['a', 'b'], {y: '2', x: '1'}));
  assert.notEqual(orgNumbersKey('w', ['a', 'b']), orgNumbersKey('w', ['b', 'a']));
  assert.notEqual(orgNumbersKey('w', ['a']), orgNumbersKey('v', ['a']));
});

test('적용 전 서버(함수 없음) 판정', () => {
  assert.equal(numbersMissing({status: 404}), true);
  assert.equal(numbersMissing({code: 'PGRST202'}), true);
  assert.equal(numbersMissing({message: 'Could not find the function public.app_org_numbers_apply'}), true);
  assert.equal(numbersMissing({status: 500}), false);
});

function fakeApi(answer = () => ({ok: true, folders_renamed: 0})) {
  const calls = [];
  const api = async (path, options) => { calls.push({path, body: structuredClone(options.body), method: options.method}); return answer(calls.length, options.body); };
  return {api, calls};
}

test('맞추기: 서버 함수에 작업공간·순서·이름 바꾸기 알림을 보내고, 같은 부탁은 다시 하지 않는다', async () => {
  const {api, calls} = fakeApi();
  const drive = [];
  const s = createOrgNumbersSync({api, askDrive: a => drive.push(a)});
  const r = await s.sync({workspace: 'w1', ids: ['o2', 'o1'], renamed: {}});
  assert.deepEqual(r, {ok: true, folders_renamed: 0});
  assert.deepEqual(calls, [{path: ORG_NUMBERS_PATH, method: 'POST', body: {p_workspace: 'w1', p_orgs: ['o2', 'o1'], p_renamed: null}}]);
  assert.equal(await s.sync({workspace: 'w1', ids: ['o2', 'o1'], renamed: {}}), null);
  assert.equal(calls.length, 1);
  await s.sync({workspace: 'w1', ids: ['o1', 'o2'], renamed: {o1: '옛 이름'}});
  assert.deepEqual(calls[1].body, {p_workspace: 'w1', p_orgs: ['o1', 'o2'], p_renamed: {o1: '옛 이름'}});
  assert.equal(drive.length, 0, '폴더 이름이 안 바뀌면 드라이브 맞추기 부탁 없음');
  s.reset();
  await s.sync({workspace: 'w1', ids: ['o1', 'o2'], renamed: {o1: '옛 이름'}});
  assert.equal(calls.length, 3);
});

test('폴더 이름이 바뀌면 드라이브 맞추기를 부탁한다(드라이브 실제 폴더 이름도 같은 번호)', async () => {
  const {api} = fakeApi(() => ({ok: true, folders_renamed: 2}));
  const drive = [];
  const s = createOrgNumbersSync({api, askDrive: a => drive.push(a)});
  await s.sync({workspace: 'w1', ids: ['o1']});
  assert.equal(drive.length, 1);
  assert.equal(drive[0], api);
});

test('함수가 없는 서버는 조용히 건너뛰고 다시 묻지 않는다; 다른 실패는 다음에 다시 한다', async () => {
  let fail = {status: 404, code: 'PGRST202'};
  const {api, calls} = fakeApi(() => { if (fail) throw Object.assign(new Error('x'), fail); return {ok: true, folders_renamed: 0}; });
  const s = createOrgNumbersSync({api});
  assert.equal(await s.sync({workspace: 'w1', ids: ['o1']}), null);
  assert.equal(await s.sync({workspace: 'w1', ids: ['o1']}), null);
  assert.equal(calls.length, 1);
  fail = {status: 500};
  const warn = console.warn; console.warn = () => {};
  try { assert.equal(await s.sync({workspace: 'w1', ids: ['o2']}), null); } finally { console.warn = warn; }
  fail = null;
  assert.deepEqual(await s.sync({workspace: 'w1', ids: ['o2']}), {ok: true, folders_renamed: 0});
  assert.equal(calls.length, 3);
});

test('도는 중에 순서가 또 바뀌면 끝난 뒤 마지막 순서로 한 번만 더', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const {api, calls} = fakeApi(async n => { if (n === 1) await gate; return {ok: true, folders_renamed: 0}; });
  const s = createOrgNumbersSync({api});
  const first = s.sync({workspace: 'w1', ids: ['a']});
  s.sync({workspace: 'w1', ids: ['b']});
  s.sync({workspace: 'w1', ids: ['c']});
  release(); await first;
  assert.deepEqual(calls.map(c => c.body.p_orgs), [['a'], ['c']]);
});

test('작업공간·목록이 없으면 부르지 않는다; 화면 버튼 없이 조직 관리 화면이 읽기·순서 저장 때 부른다', async () => {
  const {api, calls} = fakeApi();
  const s = createOrgNumbersSync({api});
  assert.equal(await s.sync({workspace: '', ids: ['a']}), null);
  assert.equal(await s.sync({workspace: 'w', ids: null}), null);
  assert.equal(calls.length, 0);
  const screen = readFileSync(new URL('../app/suborganizations.js', import.meta.url), 'utf8');
  assert.match(screen, /renderTeam\(\);syncNumbers\(\);/, '목록을 읽을 때');
  assert.match(screen, /window\.dispatchEvent\(new CustomEvent\('kptu:report-settings-changed'\)\);syncNumbers\(\)\}\}\);/, '순서를 저장할 때(저장이 서버에 들어간 뒤 — 바로 반영 quickAct send 안)');
  assert.match(screen, /soRenamed\.set\(base\.id,before\)/, '이름을 바꿀 때 옛 이름을 알림');
  assert.match(screen, /KPTUViewPrefs\?\.status\?\.\(\)!=='ok'\)return/, '순서 값을 못 읽은 때는 건너뜀');
  assert.match(screen, /if\(state==='absent'\|\|\(state==='same'&&!gone&&!Object\.keys\(renamed\)\.length\)\)return;/, '이미 맞으면·적용 전이면 부르지 않음(보기만 해서는 쓰지 않음)');
  assert.doesNotMatch(screen, /번호 붙이기|번호 맞추기/, '화면 버튼·메뉴 글자 없음');
});
