import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// MTG-프로젝트합치기 2단계: 사업 보고 사업영역 꼬리표·다음 할 일 — 규칙(business-area-model.mjs), 주간보고 ② 재료, 미리보기 표, 화면 연결.
// 가짜 이름만 쓴다.
const m = await import('../app/business-area-model.mjs');
const weekly = await import('../app/journal-weekly.js');
const ok = items => ({status:'ok', items});
const tree = [
  {project:{id:'A', name:'사업영역 A'}, depth:0},
  {project:{id:'A1', name:'세부 과제 A-1'}, depth:1},
  {project:{id:'A1x', name:'사안 가'}, depth:2},
  {project:{id:'B', name:'사업영역 B'}, depth:0},
];

test('꼬리표: 직접 단 것이 먼저, 빈 옛 보고는 첫 연결 프로젝트를 화면에서만 빌림(결정 ②)', () => {
  assert.deepEqual(m.shownArea({business_area_id:'A1', project_id:'B'}), {id:'A1', legacy:false});
  assert.deepEqual(m.shownArea({business_area_id:null, project_id:'B'}), {id:'B', legacy:true});
  assert.deepEqual(m.shownArea({}), {id:'', legacy:false});
  assert.equal(m.areaIdOf({project_id:'B'}), '');
});

test('다음 할 일: 줄 나누기·표시 빼기, 1000자 한도, 빈 값은 null', () => {
  assert.deepEqual(m.nextPlanLines('- 면담 잡기\n\n· 자료 보내기 \n• 셋째'), ['면담 잡기', '자료 보내기', '셋째']);
  assert.equal(m.nextPlanValue('  \n '), null);
  assert.equal(m.nextPlanValue(' 한 줄\r\n둘 '), '한 줄\n둘');
  assert.throws(() => m.nextPlanValue('가'.repeat(1001)), /1000자/);
  assert.equal(m.nextPlanValue('가'.repeat(1000)).length, 1000);
});

test('사업영역 경로와 주(서울 월~일)', () => {
  assert.deepEqual(m.areaTrail(tree, 'A1x'), ['사업영역 A', '세부 과제 A-1', '사안 가']);
  assert.equal(m.areaLabel(tree, 'B'), '사업영역 B');
  assert.equal(m.areaLabel(tree, 'none'), '');
  assert.deepEqual(m.weekOf('2026-10-28'), {from:'2026-10-26', to:'2026-11-01'});
  assert.deepEqual(m.weekOf('2026-11-01'), {from:'2026-10-26', to:'2026-11-01'});
  assert.equal(m.shiftDays('2026-10-26', -7), '2026-10-19');
});

const meetings = [
  {id:'r1', series_name:'가상 간담회', meeting_at:'2026-10-05T23:30:00Z', business_area_id:'A1', next_plan:'후속 면담'}, // 서울 10.6
  {id:'r2', series_name:'옛 보고', meeting_at:'2026-10-07T01:00:00Z', business_area_id:null, project_id:'B'},
  {id:'r3', series_name:'사안 회의', meeting_at:'2026-10-08T01:00:00Z', business_area_id:'A1x', next_plan:null},
  {id:'r4', series_name:'다음 주', meeting_at:'2026-10-12T01:00:00Z', business_area_id:'A'},
];

test('미리보기 재료: 기간 안 꼬리표 단 보고만 표로, 안 단 보고는 따로, 세부 내용은 날짜순 전부', () => {
  const p = m.previewRecords(meetings, {from:'2026-10-05', to:'2026-10-11'});
  assert.deepEqual(p.records.map(r => [r.id, r.day, r.text, r.requests, r.meeting]), [['A1', '2026-10-06', '가상 간담회', ['후속 면담'], 'r1'], ['A1x', '2026-10-08', '사안 회의', [], 'r3']]);
  assert.deepEqual(p.untagged.map(x => x.id), ['r2']);
  assert.deepEqual(p.all.map(x => x.id), ['r1', 'r2', 'r3']);
  const placed = weekly.placeRecords(p.records, tree);
  assert.deepEqual(placed.areas.map(a => [a.name, a.rows.map(r => [r.task?.name, r.items.map(weekly.summaryLine)])]),
    [['사업영역 A', [['세부 과제 A-1', ['세부 과제 A-1: 가상 간담회', '세부 과제 A-1 › 사안 가: 사안 회의']]]]]);
});

test('주간보고 ②: 꼬리표 단 사업 보고가 사업영역 줄에 "보고 → 이후: 다음 할 일"로, 옛 보고(꼬리표 빈 것)는 넣지 않음', () => {
  const empty = ok([]);
  const w = weekly.weeklySummary({start:'2026-10-05', lines:new Map(), linesState:'ok', today:'2026-10-06',
    materials:{basket:ok({notes:[], links:[], docs:[]}), projectUpdates:empty, catalog:ok(tree), meetings:ok(meetings), orgUpdates:ok(Object.assign([], {mine:new Set()}))}});
  const lines = w.summary.areas.flatMap(a => a.rows.flatMap(r => r.items.map(weekly.summaryLine)));
  assert.deepEqual(lines, ['세부 과제 A-1: 가상 간담회 → 이후: 후속 면담', '세부 과제 A-1 › 사안 가: 사안 회의']);
  assert.equal(w.summary.count, 2);
  assert.equal(JSON.stringify(w.summary).includes('옛 보고'), false);
  // ③ 회의·활동 결과는 지금처럼 그 주 사업 보고 전부.
  assert.equal(w.meetings.items.length, 3);
});

test('화면 연결: 쓰기 창·고치기 창·보기 면·미리보기·⋯ 사업영역 관리·바구니 문구 (정적 확인)', () => {
  const read = p => readFileSync(new URL(`../app/${p}`, import.meta.url), 'utf8');
  const html = read('index.html'), team = read('team.js'), mrd = read('meeting-round-detail.js'), fields = read('business-area-fields.js');
  assert.match(html, /id="meetingAreaFields"/);
  // BIZ-머리한줄(S71-23): 첫 줄 끝은 [+] 하나 — [녹음]·⋯는 없고, 사업영역 관리는 [+] 메뉴(공용 메뉴 부품) 구분선 아래 옅은 줄이다.
  assert.match(html, /<div class="report-head-actions"><button id="newMeetingBtn"[^>]*aria-haspopup="true"[^>]*><\/button><\/div>/);
  assert.doesNotMatch(html, /id="reportMore"|id="reportRecordBtn"/);
  assert.doesNotMatch(html, /id="reportPreviewBtn"/);
  // WEEKLY-메뉴짝짓기 P5: 미리보기 팝업 → 사업 보고 위 접는 칸 '이번 주 주간보고'. ⋯ 메뉴에는 사업영역 관리만.
  assert.match(team, /<hr class="biz-add-sep" role="separator"><button type="button" class="row-act biz-add-quiet" data-report-areas>사업영역 관리<\/button>/);
  assert.doesNotMatch(team, /data-help-open/); // 쓰는 법은 없앴다
  assert.doesNotMatch(team, /data-report-preview/);
  // BIZ-위쪽정돈(B안, 11/09): 접는 칸(details·summary)이 아니라 늘 펼친 칸. 바뀐 동작이라 기대를 새로 쓴다(지우지 않음).
  // BIZ-주간보고접기: 제목 줄은 처음부터 접고 펴는 버튼(부품이 붙을 때 높이가 바뀌어 아래 목록이 밀리지 않게 — biz-week-no-shift).
  assert.match(html, /<section id="bizWeekBox" class="biz-week" aria-label="이번 주 주간 보고" hidden><h3 class="biz-week-title"><button type="button" class="row-act biz-week-fold" data-bw-fold aria-expanded="true">이번 주 주간 보고 <i class="kptu-chev is-open" aria-hidden="true"><\/i><\/button><\/h3>/);
  assert.doesNotMatch(html, /<details id="bizWeekBox"/);
  assert.match(team, /createAnchoredMenu\(\{id:'bizAddMenu',className:'topline-add-menu biz-add-menu'/);
  assert.match(team, /activity_kind:kind,project_id:projectId,\.\.\.areaBody,/);
  assert.match(team, /weekBoxKit\.mountWeekSummary\(el,\{meetings:\(\)=>meetings,week,fold:many,auto:weekAuto,visit:weekVisit,onFold:weekBoxFolded,areas:areaCount,nav:weekOn\(\)\?weekNavHtml:'',groups:gs\?names=>gs\.groups\(week,names\):null,groupsPending:gs\?\(\)=>reportActive\(\)\?gs\.pending\(week\):true:null,groupsReady:gs\?\(\)=>reportActive\(\)\?gs\.ensure\(week\):null:null,groupsFailed:gs\?\(\)=>gs\.failed\(week\):\(\)=>true\}\)/); // WEEKLY-요약표사업관리마감: 양식 묶음 읽기(weekly-area-groups.js)를 같이 넘김. BIZ-빈표잠깐보임다시: 부품을 미리 받아 같은 순간에 그림. BIZ-주간보고접기: 보고를 열면 자동 접힘·화면 떠나면 잊음·위 띠도 같이. MULTI-사업보고빈화면: 사업영역 수(0이면 안내 한 줄)
  assert.match(mrd, /id="mrdEditArea"/); assert.match(mrd, /id="mrdAreaView"/);
  assert.match(mrd, /Object\.assign\(body,await \(mrdAreaFields\?\.body\(\{only:true\}\)/);
  // [할 일로]는 기존 할 일 만들기 길(google-tasks create)만 쓴다(기기 저장 금지는 audit 검사가 본다).
  assert.match(fields, /\/functions\/v1\/google-tasks\?action=create/);
  assert.match(read('basket-manual-link.js'), /data-manual-pick="project"[^>]*>사업영역 꼬리표 달기 ▾</);
  assert.match(read('journal.js'), /show:showDay, showWeek\};/);
  assert.doesNotMatch(read('report-links.js'), /select=business_area_id,next_plan&limit=1/); // 앱 점검 10: 묻는 요청을 걷음(20261028191500 적용 확인)
  assert.match(read('report-links.js'), /export const areaAvailable=\(rt\)=>answer\('area',rt\);/);
});

test('사업영역 선택: 보고가 있는 1단만(트리 순서), 옛 보고는 빌린 꼬리표로, 안 단 보고는 목록에 없음(S52-22)', () => {
  const list = [...meetings, {id:'r5', series_name:'아무 데도', meeting_at:'2026-10-09T01:00:00Z'}];
  assert.deepEqual(m.areaChipOptions(list, tree), [{value:'all', label:'전체'}, {value:'A', label:'사업영역 A'}, {value:'B', label:'사업영역 B'}]);
  const roots = m.areaRoots(tree);
  assert.equal(roots.get('A1x'), 'A');
  assert.deepEqual(list.filter(x => m.matchesAreaChip(x, 'A', roots)).map(x => x.id), ['r1', 'r3', 'r4']);
  assert.deepEqual(list.filter(x => m.matchesAreaChip(x, 'B', roots)).map(x => x.id), ['r2']);
  assert.equal(list.filter(x => m.matchesAreaChip(x, 'all', roots)).length, 5);
  // 칩·목록 연결(정적): 거르기는 목록·달력·사진·PC 세 칸이 함께 쓰는 reportRows·meetingColumnList 한 곳에서.
  const team = readFileSync(new URL('../app/team.js', import.meta.url), 'utf8');
  // MTG-프로젝트합치기 3단계: [목록] 보기의 주 거르기(weekMatch)가 사업영역 거르기 바깥에 한 겹 더 걸린다(같은 두 곳).
  // S70-57: 맨 위 칸 '사업 관리에서 찾기'(findMatch)가 그 바깥에 한 겹 더(같은 두 곳).
  assert.match(team, /function reportRows\(\)\{return findMatch\(weekMatch\(areaMatch\(filterByReportKind\(meetings,reportChip\)\)\)\)\}/);
  assert.match(team, /meetingColumns\(findMatch\(weekMatch\(areaMatch\(filterByReportKind\(meetings,DEFAULT_KIND\)\)\)\)/);
  assert.match(team, /resetPrivateState\(\)\{reportChip=DEFAULT_CHIP;areaChip='all';reportWeek=null;reportWeekIn='';reportPeriod='week';reportRange=null;reportPeriodChosen=false;periodPanel='';periodDraft=null;isoDraft=null;weekNumbered=false;areaTree=null;/);
});
