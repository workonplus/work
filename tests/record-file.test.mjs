// 이슈 #5561 [파일로 받기]: 읽은 기록 → zip에 담을 파일(app/record-file-model.mjs)과 끝까지 읽기(app/record-file.js). 값은 모두 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateRawSync} from 'node:zlib';
import {readZip} from '../app/weekly-hwpx/zip.mjs';
import {CATEGORIES, tablePlan, tableQuery} from '../supabase/functions/record-backup/model.mjs';
import {attachmentsOf, buildFiles, docFiles, hasRecords, planPathOk, resultText, safeName, zipFileName} from '../app/record-file-model.mjs';
import {readAll, readRecords, saveRecordFile} from '../app/record-file.js';

const WS = '10000000-0000-4000-8000-00000000000a', USER = '20000000-0000-4000-8000-000000000001';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const kindsOf = rows => [
  {key: 'notes', label: '노트', tables: [
    {name: 'app_notes', label: '노트', rows: rows.notes || []},
    {name: 'app_note_folders', label: '노트 폴더', rows: rows.folders || []},
    {name: 'app_memos', label: '메모', rows: rows.memos || []}]},
  {key: 'reports', label: '조직 보고 · 사업 보고', tables: [
    {name: 'app_suborganizations', label: '담당조직', rows: rows.orgs || []},
    {name: 'app_suborganization_updates', label: '조직 보고', rows: rows.updates || []}]},
  {key: 'projects', label: '프로젝트 · 자료 목록', tables: [{name: 'app_documents', label: '자료 목록', rows: rows.docs || []}]},
];
const fileOf = (files, name) => files.find(f => f.name === name)?.data;

test('CSV 만들기는 서버와 화면이 같은 글(바이트까지)', () => {
  assert.equal(read('app/backup-csv.mjs'), read('supabase/functions/_shared/backup-csv.mjs'));
});
test('서버가 주는 읽는 주소: 백업과 같은 조건이고, 화면이 받아들이는 모양이다(다른 길은 거절)', () => {
  for (const c of CATEGORIES) for (const t of c.tables) {
    const plan = tablePlan(t, {workspaceId: WS, userId: USER});
    assert.equal(plan.path, tableQuery(t, {workspaceId: WS, userId: USER}));
    assert.ok(planPathOk(plan.path), plan.path);
    assert.ok(plan.path.includes(t.by === 'user' ? `user_id=eq.${USER}` : `workspace_id=eq.${WS}`));
    assert.equal(plan.drop, t.by === 'join' ? t.alias : undefined);
  }
  for (const bad of ['rpc/app_my_features?x=1', '../auth/v1/user?x=1', 'app_notes', 'https://evil.example/app_notes?x=1', 'app_notes?select=*#x', 'pg_tables?select=*', null]) assert.equal(planPathOk(bad), false, String(bad));
});
test('날짜가 따로 있는 기록(일기·업무 한 줄)은 그 날짜가 제목·파일 이름·머리 줄에 — 적은 날로 보이지 않는다', () => {
  const files = buildFiles({date: '2027-01-01', appName: '가상앱', kinds: kindsOf({notes: [
    {id: 'd1', kind: 'diary', journal_day: '2026-03-15', raw_text: '가상 하루', created_at: '2026-09-20T01:00:00Z', occurred_at: '2026-09-20T01:00:00Z'},
    {id: 'd2', kind: 'diary', journal_day: '2026-03-16', raw_text: '', created_at: '2026-09-20T01:00:00Z'},
    {id: 'd3', title: '2026-03-17 가상 업무', kind: 'work', journal_day: '2026-03-17', raw_text: '글'},
    {id: 'o1', title: '옛 노트', raw_text: '글', metadata: {folder: '가상 폴더'}}]})}), names = files.map(f => f.name);
  for (const name of ['노트/2026-03-15 가상 하루.html', '노트/2026-03-16.html', '노트/2026-03-17 가상 업무.html', '노트/가상 폴더/옛 노트.html']) assert.ok(names.includes(name), name + '\n' + names.join('\n'));
  assert.match(fileOf(files, '노트/2026-03-15 가상 하루.html'), /날짜 2026-03-15 · 쓴 날 2026-09-20/);
});
test('읽는 글: 우리말 이름이 없는 칸도 빠뜨리지 않고, 기계만 쓰는 칸은 나오지 않는다', () => {
  const files = buildFiles({date: '2027-01-01', appName: '가상앱', kinds: kindsOf({notes: [{id: 'n1', title: '가상 노트', raw_text: '글'}], memos: [{id: 'm1', target_id: 'n1', target_type: 'note', body: '붙인 글', new_column: '새 칸 글'}]})});
  const html = fileOf(files, '기록/노트 폴더 · 보드 · 댓글.html');
  assert.match(html, /붙은 곳<\/th><td>가상 노트/); assert.match(html, /그 밖\(new_column\)<\/th><td>새 칸 글/); assert.doesNotMatch(html, /target_/);
});
test('노트는 노트마다 문서 하나 — 폴더 그대로, 같은 제목은 번호, 댓글, 글자는 막는다', () => {
  const files = buildFiles({date: '2027-01-01', appName: '가상앱', docHtml: () => '<div class="ed-doc"><p>본문</p></div>', kinds: kindsOf({
    folders: [{id: 'f1', name: '업무/메모', parent_id: null}, {id: 'f2', name: '아래', parent_id: 'f1'}],
    notes: [{id: 'n1', title: '회의: 첫째', metadata: {folder_id: 'f2'}, raw_text: '<script>x</script>', created_at: '2026-12-01T00:30:00Z'},
      {id: 'n2', title: '회의: 첫째', metadata: {folder_id: 'f2'}, raw_text: '둘', doc: {type: 'doc', content: []}},
      {id: 'n3', title: '셋째', raw_text: '글'}, {id: 'n4', raw_text: '제목 없는 글\n둘째 줄'}],
    memos: [{id: 'm1', target_id: 'n1', body: '붙인 메모', quote: '인용'}]})});
  const names = files.map(f => f.name);
  assert.ok(names.includes('노트/업무 메모/아래/회의 첫째.html'), names.join('\n'));
  assert.ok(names.includes('노트/업무 메모/아래/회의 첫째 (2).html'));
  assert.match(fileOf(files, '노트/업무 메모/아래/회의 첫째.html'), /&lt;script&gt;x&lt;\/script&gt;[\s\S]*댓글[\s\S]*인용[\s\S]*붙인 메모/);
  assert.match(fileOf(files, '노트/업무 메모/아래/회의 첫째 (2).html'), /<p>본문<\/p>/);
  assert.ok(names.includes('노트/제목 없는 글.html'));
  assert.match(fileOf(files, '먼저 읽어 주세요.html'), /담지 않은 것[\s\S]*휴지통에 넣은 노트와 기록/);
  assert.equal(JSON.parse(fileOf(files, '원본 자료/노트 - 노트.json')).length, 4, '원본에는 모든 줄·칸이 그대로');
  assert.ok(fileOf(files, '표/노트 - 노트.csv').startsWith('﻿id,title'));
  assert.equal(new Set(names).size, names.length, '같은 이름 파일이 둘이 되지 않는다');
});
test('조직·보고는 읽기 쉬운 칸 이름과 이름으로(번호 숨김), 첨부는 목록으로', () => {
  const kinds = kindsOf({orgs: [{id: 'o1', workspace_id: WS, name: '가상조직', member_count: 12}], updates: [{id: 'u1', organization_id: 'o1', occurred_at: '2026-12-03T01:00:00Z', raw_text: '가상 보고'}],
    docs: [{id: 'd1', title: '가상 자료', file_name: '가상.pdf', drive_url: 'https://drive.google.com/file/d/abcdefghij12/view'}],
    notes: [{id: 'n1', title: '노트', attachments: [{name: '붙인.png', drive_file_id: 'zyxwvutsrq98'}], doc: {v: 1, doc: {type: 'doc', content: [{type: 'image', attrs: {src: 'drive:imageimage12'}}]}}}]});
  const files = buildFiles({kinds, date: '2027-01-01', appName: '가상앱', docHtml: () => ''}), text = fileOf(files, '기록/조직 보고 · 사업 보고.html');
  assert.match(text, /<th>인원<\/th><td>12<\/td>/); assert.match(text, /<th>조직<\/th><td>가상조직<\/td>/); assert.match(text, /2026-12-03 10:00/); assert.match(text, /가상 보고/);
  assert.doesNotMatch(text, new RegExp(WS));
  const list = attachmentsOf(kinds);
  assert.deepEqual(list.map(f => [f.name, f.link]), [['붙인.png', 'https://drive.google.com/file/d/zyxwvutsrq98/view'], ['본문 사진', 'https://drive.google.com/file/d/imageimage12/view'], ['가상.pdf', 'https://drive.google.com/file/d/abcdefghij12/view']]);
  assert.match(fileOf(files, '첨부 목록.html'), /3개는 이 파일에 담지 않았어요/);
  assert.equal(docFiles({type: 'doc', content: [{type: 'photo_row', content: [{type: 'image', attrs: {src: 'a'}}, {type: 'file', attrs: {name: 'b'}}]}]}).length, 2);
});
test('빠진 것이 있으면 모두 받았다고 하지 않고 무엇이 빠졌는지 적는다', () => {
  const missing = [{kind: '노트', table: '메모'}];
  assert.doesNotMatch(resultText({total: 3, missing, files: 0}), /모두 받았어요/);
  assert.match(resultText({total: 3, missing, files: 0}), /일부만 받았어요.*노트 › 메모/);
  assert.match(resultText({total: 1234, missing: [], files: 2}), /기록 1,234건을 모두 받았어요.*2개는 목록만/);
  assert.equal(zipFileName('WORK ON+', '2027-01-01'), 'WORK ON+ 기록 2027-01-01.zip');
  assert.equal(zipFileName('WORK ON+', '2027-01-01', missing), 'WORK ON+ 기록 2027-01-01 (일부).zip');
  assert.match(fileOf(buildFiles({kinds: kindsOf({}), missing, date: '2027-01-01', appName: '가상앱'}), '먼저 읽어 주세요.html'), /아직 다 받지 못했어요[\s\S]*노트 › 메모/);
  assert.equal(safeName('..\\/:*?"<>|. '), '제목 없음');
});

// ---- 읽기: 합성 서버 ---------------------------------------------------------------------------------------
function server(tables, {fail = () => null} = {}) {
  const calls = [];
  const rt = {session: {epoch: () => 1}, api: async (path, options) => {
    calls.push({path, options});
    if (path.startsWith('/functions/v1/record-backup')) return {ok: true, date: '2027-01-01', kinds: [{key: 'notes', label: '노트', tables: Object.keys(tables).map(name => ({name, label: name, path: `${name}?select=*&workspace_id=eq.${WS}&order=id.asc`, ...(name === 'app_joined' ? {drop: 'o'} : {})}))}]};
    const [, name, query] = /^\/rest\/v1\/([a-z_]+)\?(.*)$/.exec(path), q = new URLSearchParams(query), offset = Number(q.get('offset')), limit = Number(q.get('limit'));
    const bad = fail({name, offset, limit, n: calls.length}); if (bad) throw Object.assign(new Error('x'), bad);
    return tables[name].slice(offset, offset + limit).map(r => ({...r}));
  }};
  return {rt, calls};
}
const many = n => Array.from({length: n}, (_, i) => ({id: `n${i}`, title: `노트 ${i}`, raw_text: '글'}));
const sleep = async () => {};

test('많은 기록: 쪽을 나눠 끝까지 읽는다(백업의 2만 줄 상한 없음)', async () => {
  const {rt, calls} = server({app_notes: many(21001), app_joined: [{id: 1, o: {workspace_id: WS}, body: 'x'}]});
  const steps = [], got = await readRecords(rt, {sleep, onStep: (a, b) => steps.push([a, b])});
  assert.equal(got.kinds[0].tables[0].rows.length, 21001);
  assert.equal(new Set(got.kinds[0].tables[0].rows.map(r => r.id)).size, 21001);
  assert.deepEqual(got.kinds[0].tables[1].rows, [{id: 1, body: 'x'}], '부모 칸은 담지 않는다');
  assert.deepEqual(got.missing, []); assert.deepEqual(steps.at(-1), [2, 2]);
  assert.ok(calls.slice(1).every(c => !c.options.method && c.options.expectedSessionEpoch === 1), '읽기만, 시작한 로그인으로만');
});
test('중간 실패: 쪽을 줄여 다시 묻고, 끝내 안 되면 그 표만 빠진 것으로 남긴다', async () => {
  let times = 0;
  const once = server({app_notes: many(1200)}, {fail: ({offset}) => offset === 500 && times++ < 2 ? {status: 500} : null});
  assert.equal((await readAll(once.rt, {path: `app_notes?select=*&workspace_id=eq.${WS}`}, {sleep})).length, 1200);
  const two = server({app_notes: many(3), app_memos: many(900)}, {fail: ({name, offset}) => name === 'app_memos' && offset >= 500 ? {code: 'network_error'} : null});
  let saved = null;
  const result = await saveRecordFile(two.rt, {sleep, save: (bytes, name) => { saved = {bytes, name}; }});
  assert.deepEqual(result.missing, [{kind: '노트', table: 'app_memos'}]);
  assert.match(saved.name, /\(일부\)\.zip$/);
  const inside = readZip(saved.bytes, {inflateRaw: inflateRawSync});
  assert.match(new TextDecoder().decode(inside[0].data), /아직 다 받지 못했어요/);
  assert.equal(inside.filter(f => f.name.startsWith('노트/')).length, 3);
});
test('모두 실패하거나 로그인이 바뀌면 파일을 만들지 않는다', async () => {
  for (const bad of [{status: 500}, {status: 401, code: 'session_required'}, {code: 'session_changed'}]) {
    let saved = 0;
    await assert.rejects(saveRecordFile(server({app_notes: many(3)}, {fail: () => bad}).rt, {sleep, save: () => saved++}));
    assert.equal(saved, 0);
  }
});
test('빈 작업공간: 파일을 만들지 않고 비었다고 알린다(프로필 한 줄은 기록이 아님)', async () => {
  let saved = 0;
  const result = await saveRecordFile(server({app_notes: [], app_profiles: [{user_id: USER, display_name: '가상'}]}).rt, {sleep, save: () => saved++});
  assert.deepEqual([result.empty, saved], [true, 0]);
  assert.equal(hasRecords([{tables: [{name: 'app_profiles', rows: [{}]}]}]), false);
});
