// NTP-내틀(요청 4332번): 틀 계산(app/note-props-model.mjs templateProps·cleanTemplateProps·checkMyTemplateName)과
// 서버 읽기·쓰기(app/note-prop-templates-data.js) — 표 없음은 'none', 같은 이름은 conflict, 운영자 기능(full_app) 없으면 허용 아님.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/note-props-model.mjs';

let n = 0;
const rand = {getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = (n * 7 + i * 13) % 62; n++; return a; }};
const DEF = [
  {id: 'p_aaaa1111', name: '가상 산 이름', type: 'text'},
  {id: 'p_bbbb2222', name: '높이', type: 'number', unit: 'm'},
  {id: 'p_cccc3333', name: '번호', type: 'autonum', prefix: 'M-', digits: 3},
  {id: 'p_dddd4444', name: '다녀온 날', type: 'date', age: true},
  {id: 'p_eeee5555', name: '자리', type: 'select', options: [{id: 'o_aaaa1111', name: '가상 북쪽', color: 1}, {id: 'o_bbbb2222', name: '가상 남쪽'}]},
  {id: 'p_ffff6666', name: '상태', type: 'status', options: [{id: 'o_cccc3333', name: '갈 곳', color: 1, group: 'todo'}, {id: 'o_dddd4444', name: '다녀옴', color: 5, group: 'done'}]},
  {id: 'p_gone0001', name: '지운 칸', type: 'text', removed: true},
];

test('templateProps: 칸 id·지운 칸 없이 칸 모양만, 다시 넣으면 새 id로 같은 칸 세트', () => {
  const props = m.templateProps(DEF);
  assert.equal(props.length, 6);
  assert.equal(JSON.stringify(props).includes('p_'), false);
  assert.equal(JSON.stringify(props).includes('o_'), false);
  assert.deepEqual(props[1], {name: '높이', type: 'number', unit: 'm'});
  assert.deepEqual(props[2], {name: '번호', type: 'autonum', prefix: 'M-', digits: 3});
  assert.deepEqual(props[3], {name: '다녀온 날', type: 'date', age: true});
  assert.deepEqual(props[4].options, [['가상 북쪽', 1], ['가상 남쪽', 2]]); // 색이 없던 항목은 차례 색
  assert.deepEqual(props[5].options, [['갈 곳', 1, 'todo'], ['다녀옴', 5, 'done']]);
  const again = m.propsDef([], props, rand);
  assert.deepEqual(again.map(p => [p.name, p.type]), DEF.filter(p => !p.removed).map(p => [p.name, p.type]));
  assert.equal(again.some(p => DEF.some(d => d.id === p.id)), false);
  assert.deepEqual(m.templateProps(again), props); // 틀 → 폴더 → 틀이 같은 모양
  assert.deepEqual(m.templateProps(null), []);
});

test('cleanTemplateProps: 서버에서 읽은 줄을 거른다 — 쓸 수 없는 모양은 null', () => {
  const props = m.templateProps(DEF);
  assert.deepEqual(m.cleanTemplateProps(JSON.parse(JSON.stringify(props))), props);
  assert.deepEqual(m.cleanTemplateProps([{name: '칸', type: 'text', id: 'p_zzzz9999', removed: true, extra: 1}]), [{name: '칸', type: 'text'}]); // 모르는 칸은 버림
  for (const bad of [null, {}, [], '글', [null], ['글'], [{name: '', type: 'text'}], [{name: '칸', type: 'nope'}], [{name: '칸'}],
    [{name: '칸', type: 'select', options: '글'}], [{name: '칸', type: 'select', options: [{name: 'x'}]}], [{name: '칸', type: 'select', options: [['', 1]]}],
    [{name: '칸', type: 'status', options: [['x', 1, 'nope']]}], [{name: '가'.repeat(21), type: 'text'}], Array.from({length: 21}, (_, i) => ({name: '칸' + i, type: 'text'}))])
    assert.equal(m.cleanTemplateProps(bad), null, JSON.stringify(bad).slice(0, 60));
});

test('checkMyTemplateName: 1~20자, 앞뒤 빈칸·제어문자 불가', () => {
  assert.equal(m.checkMyTemplateName('가상 산행'), '');
  assert.equal(m.checkMyTemplateName('가'.repeat(20)), '');
  for (const bad of ['', '   ', ' 앞', '뒤 ', '탭\t글', '줄\n글', '가'.repeat(21)]) assert.notEqual(m.checkMyTemplateName(bad), '', JSON.stringify(bad));
});

// 서버 읽기·쓰기: 가짜 rt(요청을 적고 정한 답을 준다). my-features.js는 window 없이도 rt만으로 돈다.
function fakeRt(answer) {
  const calls = [];
  return {calls, session: {read: () => ({user: {id: 'u1'}})}, context: {read: () => ({workspace: {id: 'w1'}})},
    api: async (path, opts = {}) => { calls.push({path, ...opts}); return answer(path, opts); }};
}
const fail = (status, extra = {}) => Object.assign(new Error(extra.message || 'x'), {status, ...extra});

test('listMyTemplates: 표가 없으면 none, 다른 실패는 fail, 쓸 수 없는 줄은 뺀다', async () => {
  const lib = await import('../app/note-prop-templates-data.js');
  const ok = fakeRt(() => [{id: 't1', name: '가상 산행', props: [{name: '칸', type: 'text'}]}, {id: 't2', name: '깨진 틀', props: [{name: '칸'}]}, {id: '', name: 'x', props: []}]);
  assert.deepEqual(await lib.listMyTemplates(ok), {state: 'ok', rows: [{id: 't1', name: '가상 산행', props: [{name: '칸', type: 'text'}]}]});
  assert.match(ok.calls[0].path, /^\/rest\/v1\/app_note_prop_templates\?workspace_id=eq\.w1&select=id,name,props&order=name\.asc&limit=30$/);
  assert.deepEqual(await lib.listMyTemplates(fakeRt(() => { throw fail(404, {code: 'PGRST205'}); })), {state: 'none'});
  assert.deepEqual(await lib.listMyTemplates(fakeRt(() => { throw fail(400, {message: 'relation does not exist 42P01'}); })), {state: 'none'});
  assert.deepEqual(await lib.listMyTemplates(fakeRt(() => { throw fail(500); })), {state: 'fail'});
  assert.deepEqual(await lib.listMyTemplates(fakeRt(() => ({}))), {state: 'fail'});
});

test('addMyTemplate·replace·rename·remove: 보낼 칸만, 같은 이름은 conflict, 가득 차면 알림 글', async () => {
  const lib = await import('../app/note-prop-templates-data.js');
  const props = [{name: '칸', type: 'text'}];
  const rt = fakeRt(() => [{id: 't9', name: '가상 산행', props}]);
  assert.deepEqual(await lib.addMyTemplate({name: '가상 산행', props}, rt), {ok: true, row: {id: 't9', name: '가상 산행', props}});
  assert.equal(rt.calls[0].method, 'POST');
  assert.deepEqual(rt.calls[0].body, {workspace_id: 'w1', name: '가상 산행', props}); // id·시각은 보내지 않는다(서버가 정함)
  assert.equal((await lib.addMyTemplate({name: ' 나쁜 이름', props}, rt)).ok, false);
  assert.equal((await lib.addMyTemplate({name: '틀', props: []}, rt)).ok, false);
  assert.equal(rt.calls.length, 1); // 검사에 걸리면 서버에 보내지 않는다
  assert.deepEqual(await lib.addMyTemplate({name: '틀', props}, fakeRt(() => { throw fail(409); })), {ok: false, conflict: true});
  assert.match((await lib.addMyTemplate({name: '틀', props}, fakeRt(() => { throw fail(400, {message: 'NOTE_PROP_TEMPLATES_FULL'}); }))).message, /30개까지/);
  const patch = fakeRt(() => null);
  assert.deepEqual(await lib.replaceMyTemplate('t9', props, patch), {ok: true, props});
  assert.deepEqual(patch.calls[0].body, {props});
  assert.match(patch.calls[0].path, /\?id=eq\.t9&workspace_id=eq\.w1$/);
  assert.deepEqual(await lib.renameMyTemplate('t9', '새 이름', patch), {ok: true});
  assert.deepEqual(patch.calls[1].body, {name: '새 이름'});
  assert.equal((await lib.renameMyTemplate('t9', '틀', fakeRt(() => { throw fail(409); }))).message, '같은 이름의 틀이 있어요.');
  assert.deepEqual(await lib.removeMyTemplate('t9', patch), {ok: true});
  assert.equal(patch.calls[2].method, 'DELETE');
  assert.equal((await lib.removeMyTemplate('t9', fakeRt(() => { throw fail(500); }))).ok, false);
});
