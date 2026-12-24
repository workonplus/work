import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// V93-BR5(요청 #3870): 사업영역마다 '주간 보고 사업요약표에 넣기' 켜기/끄기.
// 저장 = 그 사업영역 줄 app_spaces.metadata.weekly_summary(false = 뺌, 없음 = 넣음). 뺀 사업영역은 사업요약표(화면 표·한글 파일 줄·AI 초안 재료)에서만 빠지고,
// 사업영역·사업 기록·2) 주요 사업 같은 다른 칸은 그대로다. 가짜 이름만 쓴다.
const m = await import('../app/business-area-model.mjs');
const weekly = await import('../app/journal-weekly.js');
const draft = await import('../app/weekly-hwpx/draft.mjs');
const ok = items => ({status:'ok', items});
const area = (id, name, metadata = {}) => ({id, name, metadata});
const treeOf = offB => [
  {project:area('A', '가상 사업 가'), depth:0},
  {project:{...area('A1', '세부 과제 가-1'), parent_id:'A'}, depth:1},
  {project:area('B', '가상 사업 나', offB ? {project_system:'v2', weekly_summary:false} : {project_system:'v2'}), depth:0},
  {project:{...area('B1', '세부 과제 나-1'), parent_id:'B'}, depth:1},
  {project:{...area('B1x', '사안 나-1-가'), parent_id:'B1'}, depth:2},
  {project:area('C', '가상 사업 다'), depth:0},
];
const meetings = [
  {id:'r1', series_name:'가상 간담회', meeting_at:'2026-12-07T01:00:00Z', business_area_id:'A1'},
  {id:'r2', series_name:'가상 설명회', meeting_at:'2026-12-08T01:00:00Z', business_area_id:'B1', next_plan:'후속 자료'},
  {id:'r3', series_name:'가상 사안 회의', meeting_at:'2026-12-09T01:00:00Z', business_area_id:'B1x'},
  {id:'r4', series_name:'가상 한 줄', meeting_at:'2026-12-09T02:00:00Z', business_area_id:'B', activity_kind:'oneline', title:'나 사업 한 줄'},
];

test('저장 값: 없음 = 넣음(기존 자료 그대로), false = 뺌, 다시 켜면 키가 없어지고 다른 metadata는 그대로', () => {
  assert.equal(m.inWeeklySummary(area('X', 'x')), true);
  assert.equal(m.inWeeklySummary({id:'X'}), true);
  assert.equal(m.inWeeklySummary(area('X', 'x', {weekly_summary:false})), false);
  const off = m.weeklySummaryMetadata({project_system:'v2', color:'blue', folded:true}, false);
  assert.deepEqual(off, {project_system:'v2', color:'blue', folded:true, weekly_summary:false});
  assert.deepEqual(m.weeklySummaryMetadata(off, true), {project_system:'v2', color:'blue', folded:true});
  assert.deepEqual(m.weeklySummaryMetadata(null, false), {weekly_summary:false});
  // 켜고 끄는 것은 1단 사업영역만(세부 과제·사안은 사업영역을 따른다).
  assert.equal(m.canToggleSummary(area('A', 'a')), true);
  assert.equal(m.canToggleSummary({id:'A1', parent_id:'A'}), false);
});

test('뺀 사업영역은 그 아래 세부 과제·사안과 함께 요약표 트리에서 빠진다(차례 그대로)', () => {
  assert.deepEqual([...m.summaryOffIds(treeOf(true))], ['B', 'B1', 'B1x']);
  assert.deepEqual(m.summaryTree(treeOf(true)).map(x => x.project.id), ['A', 'A1', 'C']);
  const on = treeOf(false);
  assert.equal(m.summaryTree(on), on);
  assert.equal(m.summaryOffIds(null).size, 0);
});

test('placeRecords: 뺀 사업영역은 줄·빈 사업영역 이름(names·quiet)에 없고, 그 기록은 사업영역 밖(others)으로도 가지 않는다', () => {
  const records = [
    {id:'A1', name:'', day:'2026-12-07', at:'2026-12-07T01:00:00Z', text:'가 기록'},
    {id:'B1x', name:'', day:'2026-12-08', at:'2026-12-08T01:00:00Z', text:'나 사안 기록'},
    {id:'B', name:'', day:'2026-12-08', at:'2026-12-08T02:00:00Z', text:'나 기록'},
  ];
  const off = weekly.placeRecords(records, treeOf(true));
  assert.deepEqual(off.areas.map(a => a.name), ['가상 사업 가']);
  assert.deepEqual(off.names, ['가상 사업 가', '가상 사업 다']);
  assert.deepEqual(off.quiet, ['가상 사업 다']);
  assert.deepEqual(off.others, []);
  // 다시 켜면(키 없음) 돌아온다.
  const on = weekly.placeRecords(records, treeOf(false));
  assert.deepEqual(on.names, ['가상 사업 가', '가상 사업 나', '가상 사업 다']);
  assert.deepEqual(on.areas.map(a => a.name), ['가상 사업 가', '가상 사업 나']);
});

test('사업요약표 화면 표(previewRecords → placeRecords → fullTable): 뺀 사업영역 줄이 없고, 켜면 돌아온다', () => {
  const build = offB => {
    const tree = treeOf(offB), p = m.previewRecords(meetings, {from:'2026-12-07', to:'2026-12-13'});
    return {p, areas:m.fullTable(weekly.placeRecords(p.records, tree).areas, tree)};
  };
  const off = build(true);
  assert.deepEqual(off.areas.map(a => [a.name, a.rows.map(r => r.task?.name ?? '')]), [['가상 사업 가', ['세부 과제 가-1']], ['가상 사업 다', ['']]]);
  // 2) 주요 사업·회의결과 재료(all)는 그대로 — 뺀 사업영역 보고도 남는다(한 줄 업데이트는 원래 2)에 없음).
  assert.deepEqual(off.p.all.map(x => x.id), ['r1', 'r2', 'r3']);
  const on = build(false);
  assert.deepEqual(on.areas.map(a => a.name), ['가상 사업 가', '가상 사업 나', '가상 사업 다']);
  // 이미 placeRecords 결과에 뺀 사업영역이 남아 있어도(다른 트리로 만든 것) fullTable이 뒤에 붙이지 않는다.
  const stale = weekly.placeRecords(m.previewRecords(meetings, {from:'2026-12-07', to:'2026-12-13'}).records, treeOf(false)).areas;
  assert.deepEqual(m.fullTable(stale, treeOf(true)).map(a => a.name), ['가상 사업 가', '가상 사업 다']);
});

test('[주간 정리] 2. 1) 요약 모형(weeklySummary)·한글 파일 재료(weekMaterial)·AI 재료: 뺀 사업영역 기록이 없고, 3) 회의·활동 결과는 그대로', () => {
  const model = offB => weekly.weeklySummary({start:'2026-12-07', lines:new Map(), linesState:'ok', today:'2026-12-09',
    materials:{basket:ok({notes:[], links:[], docs:[]}), projectUpdates:ok([]), catalog:ok(treeOf(offB)), meetings:ok(meetings), orgUpdates:ok(Object.assign([], {mine:new Set()}))}});
  const off = model(true), on = model(false);
  assert.deepEqual(off.summary.names, ['가상 사업 가', '가상 사업 다']);
  assert.equal(JSON.stringify(off.summary).includes('가상 설명회'), false);
  assert.equal(JSON.stringify(off.summary).includes('나 사업 한 줄'), false);
  assert.equal(off.meetings.items.length, on.meetings.items.length);
  assert.ok(JSON.stringify(off.meetings).includes('가상 설명회'));
  assert.deepEqual(on.summary.names, ['가상 사업 가', '가상 사업 나', '가상 사업 다']);
  assert.ok(JSON.stringify(on.summary).includes('가상 설명회'));
  // 한글 파일 바탕 줄에 재료를 짝지을 때(AI 초안 재료 포함)도 뺀 사업영역 기록은 짝 없는 줄(unmatched)로도 가지 않는다.
  const rows = [{index:0, area:'가상 사업 가', task:'세부 과제 가-1', lines:[]}, {index:1, area:'가상 사업 나', task:'세부 과제 나-1', lines:[]}];
  const lines = mat => JSON.stringify([...[...mat.byRow.values()].flat(), ...mat.unmatched]);
  const matOff = draft.weekMaterial(off, rows, []), matOn = draft.weekMaterial(on, rows, []);
  assert.equal(lines(matOff).includes('가상 설명회'), false);
  assert.ok(lines(matOff).includes('가상 간담회'));
  assert.ok(lines(matOn).includes('가상 설명회'));
  // 한글 파일 바탕: 내 사업영역 가운데 바탕에 줄이 없는 것만 빈 내 줄로 더한다(journal-hwpx.js areaNames = summary.names). 뺀 사업영역은 더하지 않는다.
  const own = [{index:0, area:'가상 사업 가', task:'세부 과제 가-1', lines:[]}];
  assert.deepEqual(draft.missingAreas(own, off.summary.names), ['가상 사업 다']);
  assert.deepEqual(draft.missingAreas(own, on.summary.names), ['가상 사업 나', '가상 사업 다']);
  // 한글 파일 2. 1) 줄(사업요약표 상자 fileRows = 화면 표 줄)이 뺀 사업영역을 싣지 않으면 앱이 새 줄을 더하지 않는다.
  const base = {summary:[{area:['가상 사업 가'], rows:[{task:['세부 과제 가-1'], progress:[], paras:[], owner:['가상 담당']}]}]};
  const filed = draft.applyBizWindow(base, '가상 담당', [{area:'가상 사업 가', task:'세부 과제 가-1', lines:['- 가 줄'], owner:'가상 담당'}, {area:'가상 사업 다', task:'', lines:['- 다 줄'], owner:'가상 담당'}]);
  assert.deepEqual(filed.base.summary.map(a => a.area.join('')), ['가상 사업 가', '가상 사업 다']);
  assert.deepEqual(filed.added, ['가상 사업 다']);
});

test('화면 연결(정적): 사업영역 관리 ⋯ 메뉴 짝 글자·소유자 PATCH·목록 표시, 공용 목록 바뀜 알림', () => {
  const read = p => readFileSync(new URL(`../app/${p}`, import.meta.url), 'utf8');
  const ps = read('project-system-v3.js');
  assert.match(ps, /요약표에서 빼기/);
  assert.match(ps, /요약표에 넣기/);
  // 앱 점검 03: 화면이 가진 metadata를 통째 쓰지 않고 방금 읽은 값에 이 표시만 바꿔 쓴다(소유자 조건 그대로).
  assert.match(ps, /putMetadata\(id,owner,meta=>weeklySummaryMetadata\(meta,on\)\)/);
  assert.match(ps, /putMetadata=\(id,owner,change\)=>\{const at=`\/rest\/v1\/app_spaces\?id=eq\.\$\{encodeURIComponent\(id\)\}&owner_id=eq\.\$\{encodeURIComponent\(owner\)\}`/);
  assert.match(ps, /요약표 뺌/);
  assert.match(read('project-catalog.js'), /p\.metadata\?\.weekly_summary===false/);
});
