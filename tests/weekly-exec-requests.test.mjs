import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {zlib, SAMPLE} from '../scripts/weekly-hwpx/cli.mjs';
import {makeFakeReport} from '../scripts/weekly-hwpx/fixture.mjs';
import {openHwpx, packHwpx, validateHwpx} from '../app/weekly-hwpx/hwpx.mjs';
import {readReport} from './fixtures/weekly-engine.mjs';
import {prepareConfirmed, openConfirmed, startDraft, assembleDraft, buildHwpx} from './fixtures/weekly-engine.mjs';
import {parseFormDay, splitWhat, carryOver, carryCutoff, cleanItem, readItems, sortItems, mergeCarried, formRequests, requestLine,
  relatedNames, readExecRequests, changeExecRequests, EXEC_MAX_ROWS, isExecRecord, requestedBy} from '../app/weekly-exec-requests.js';
import {execPatch, execEdited, execReady, execItem, execOnto, execBack} from '../app/weekly-exec-cell.js';
import {pendingEdits, serial} from '../app/weekly-cell-edit.js';

// WEEKLY-임원요청정리: 주간보고 1. 요청사항 › 1) 임원 일정 배정·논의 요청 줄(app/weekly-exec-requests.js). 이름·조직·사업은 모두 가짜.
const REPORT_DAY = '2026-10-26', TODAY = '2026-10-23';
const CONFIRMED = [
  {day:'10.21.(수)', items:[{what:'10:30 / 가상 노동조합 결의대회 / 가상 광장', who:['가상 임원 갑']}]},           // 지난 날짜
  {day:'10.26.(월)', items:[{what:'14:00 / 가상노동조합 교섭 지원 / 가상 회의실', who:['가상 임원 을']},          // 기준일 당일 + 띄어쓰기 다른 이름
    {what:'15:00 / 다른 모임 행사 / 다른 곳', who:['가상 임원 병']}]},                                             // 관련 없는 조직
  {day:'10.28.(수)', items:[{what:'가상 공공 사업 토론회 / 가상 회관', who:['가상 임원 갑', '가상 임원 정']}]},  // 사업 이름
  {day:'10.29.(목)', items:[{what:'10:00 / 가 집회 / 어딘가', who:[]}]},                                       // 짧은 이름(확신 없음)
  {day:'10.30.(목)', items:[{what:'10:00 / 가상 노동조합 행사', who:[]}]},                                       // 요일이 날짜와 다름
  {day:'10.31.(토) ~ 11.1.(일)', items:[{what:'종일 / 가상 노동조합 수련회 / 가상 수련원', who:['가상 임원 갑']}]}, // 여러 날
  {day:'다음 주 중', items:[{what:'가상 노동조합 간담회', who:[]}]},                                              // 날짜를 못 읽음
];
const NAMES = {orgs:['가상 노동조합', '가'], projects:['가상 공공 사업', '교육']};
let n = 0; const makeId = () => `t${++n}`;

test('지난주에서 가져오기: 지난 날짜·관련 없는 조직·짧은 이름·요일 틀림·못 읽는 날짜는 빼고, 내 사업장·사업과 관련된 줄만 날짜순', () => {
  const cutoff = carryCutoff(REPORT_DAY, TODAY);
  assert.equal(cutoff, REPORT_DAY);
  const {items, counts} = carryOver(CONFIRMED, {cutoff, near:REPORT_DAY, ...NAMES, makeId});
  assert.deepEqual(items.map(i => [i.day, i.until, i.time, i.what, i.place, i.who, i.carried]), [
    ['2026-10-26', undefined, '14:00', '가상노동조합 교섭 지원', '가상 회의실', '가상 임원 을', true],
    ['2026-10-28', undefined, '', '가상 공공 사업 토론회', '가상 회관', '가상 임원 갑, 가상 임원 정', true],
    ['2026-10-31', '2026-11-01', '종일', '가상 노동조합 수련회', '가상 수련원', '가상 임원 갑', true],
  ]);
  assert.deepEqual(counts, {kept:3, requested:0, past:1, unrelated:2, unread:2});
  // 짧은 이름('가'·'교육')은 쓰지 않는다.
  assert.deepEqual(relatedNames(NAMES), ['가상노동조합', '가상공공사업']);
  // 늦게 쓰면(오늘이 보고일 뒤) 오늘이 기준: 10/26 줄도 빠진다.
  assert.equal(carryCutoff(REPORT_DAY, '2026-10-27'), '2026-10-27');
  assert.deepEqual(carryOver(CONFIRMED, {cutoff:'2026-10-27', near:REPORT_DAY, ...NAMES, makeId}).items.map(i => i.day), ['2026-10-28', '2026-10-31']);
});

test('내 임원 요청 기록이 가리키는 줄도 남긴다: 행사 이름 그대로, 또는 날짜 + 행사 낱말(표시 exec_schedule 또는 글의 "임원 요청"·"참석 요청")', () => {
  assert.equal(isExecRecord({text:'가상 모임 결의대회 위원장 참석 요청'}), true);
  assert.equal(isExecRecord({text:'아무 말', requests:['exec_schedule']}), true);
  assert.equal(isExecRecord({text:'논의 필요', requests:['discussion']}), false);
  const requested = ['10/26 다른 모임 행사 본부장 임원 요청', '다음 주 가상 노동조합 행사'];
  const {items, counts} = carryOver(CONFIRMED, {cutoff:REPORT_DAY, near:REPORT_DAY, orgs:[], projects:[], requested, makeId});
  // 담당 사업장·사업 이름 없이도, 10/26 + '다른 모임'(낱말)이 함께 있는 기록이 그 줄을 가리킨다. 날짜만 같거나 낱말만 같은 줄은 아님.
  assert.deepEqual(items.map(i => [i.day, i.what]), [['2026-10-26', '다른 모임 행사']]);
  assert.equal(counts.requested, 1);
  assert.equal(requestedBy({day:'2026-10-28', what:'가상 공공 사업 토론회'}, ['10.2 가상 토론회 참석 요청']), false); // 10.2 ≠ 10.28
  assert.equal(requestedBy({day:'2026-10-28', what:'가상 공공 사업 토론회'}, ['가상 공공 사업 토론회 임원 요청']), true);
});

test('남는 줄이 없으면 빈 목록(머리만 있는 표), 담당 사업장·사업이 없으면 아무것도 가져오지 않음', () => {
  assert.deepEqual(carryOver(CONFIRMED, {cutoff:REPORT_DAY, near:REPORT_DAY, orgs:[], projects:[], makeId}).items, []);
  assert.deepEqual(carryOver([], {cutoff:REPORT_DAY, near:REPORT_DAY, ...NAMES}).items, []);
  assert.deepEqual(formRequests([]), []);
});

test('양식 날짜 칸 읽기와 가운데 칸 나누기', () => {
  assert.deepEqual(parseFormDay('10.21.(수)', REPORT_DAY), {day:'2026-10-21'});
  assert.deepEqual(parseFormDay('10.21(수)', REPORT_DAY), {day:'2026-10-21'});
  assert.deepEqual(parseFormDay('1.5.(화)', '2026-12-28'), {day:'2027-01-05'}); // 해가 바뀌는 주
  assert.equal(parseFormDay('10.21.(목)', REPORT_DAY), null);
  assert.equal(parseFormDay('10.21. 오전', REPORT_DAY), null);
  assert.deepEqual(splitWhat('10:30 / 행사 / 장소'), {time:'10:30', what:'행사', place:'장소'});
  assert.deepEqual(splitWhat('행사 / 장소'), {time:'', what:'행사', place:'장소'});
  assert.deepEqual(splitWhat('14시 / 행사'), {time:'14시', what:'행사', place:''});
  assert.deepEqual(splitWhat('행사'), {time:'', what:'행사', place:''});
});

test('글자 수 안내는 칸 이름마다 알맞은 조사로 나온다(괄호 조사 없음)', () => {
  const message = input => { try { cleanItem({day:'2026-10-28', what:'x', ...input}, {id:'a'}); } catch (e) { return e.message; } return ''; };
  assert.equal(message({what:'가'.repeat(201)}), '내용은 200자까지 쓸 수 있어요.');
  assert.equal(message({time:'1'.repeat(41)}), '시간은 40자까지 쓸 수 있어요.');
  assert.equal(message({place:'가'.repeat(101)}), '장소는 100자까지 쓸 수 있어요.');
  assert.equal(message({who:'가'.repeat(201)}), '참석 요청은 200자까지 쓸 수 있어요.');
  for (const key of ['time', 'what', 'place', 'who']) assert.doesNotMatch(message({[key]:'가'.repeat(300)}), /\(는\)|\(은\)/);
});
test('줄 규칙: 날짜·내용 필수, 끝 날짜는 시작 뒤, 한 줄 글·길이, 날짜·시간순 정렬, 같은 줄은 두 번 가져오지 않음', () => {
  assert.deepEqual(cleanItem({day:'2026-10-28', until:'2026-10-28', time:' 10:30 ', what:' 가상  행사 ', place:'', who:'가상 임원'}, {id:'a'}),
    {id:'a', day:'2026-10-28', time:'10:30', what:'가상 행사', place:'', who:'가상 임원'});
  for (const [input, field] of [[{what:'x'}, 'day'], [{day:'2026-02-30', what:'x'}, 'day'], [{day:'2026-10-28', what:' '}, 'what'],
    [{day:'2026-10-28', until:'2026-10-27', what:'x'}, 'until'], [{day:'2026-10-28', what:'가'.repeat(201)}, 'what'], [{day:'2026-10-28', what:'a\u0007b'}, 'what']])
    assert.throws(() => cleanItem(input, {id:'a'}), e => e.code === 'invalid' && e.field === field, field);
  const rows = [{id:'c', day:'2026-10-28', time:'', what:'시간 없음'}, {id:'b', day:'2026-10-28', time:'14:00', what:'오후'}, {id:'a', day:'2026-10-27', time:'09:00', what:'앞날'}];
  assert.deepEqual(sortItems(rows).map(r => r.id), ['a', 'b', 'c']);
  assert.deepEqual(readItems([...rows.map(r => ({...r, place:'', who:''})), {id:'x', day:'bad', what:'x'}, 'nope']).map(r => r.id), ['a', 'b', 'c']);
  const carried = [{id:'k', day:'2026-10-28', time:'14:00', what:'오후', place:'', who:'', carried:true}, {id:'k2', day:'2026-10-29', time:'', what:'새 줄', place:'', who:'', carried:true}];
  assert.deepEqual(mergeCarried(readItems(rows.map(r => ({...r, place:'', who:''}))), carried).map(r => r.id), ['a', 'b', 'c', 'k2']);
});

test('출력 모양: 한글 파일 요청 표(같은 날은 한 날짜 칸, 참석 요청은 한 사람에 한 문단), 복사 한 줄 — 지난주에서 표시는 어디에도 없다', async () => {
  const items = readItems([
    {id:'b', day:'2026-10-28', time:'', what:'가상 토론회', place:'가상 회관', who:'가상 임원 갑, 가상 임원 정', carried:true},
    {id:'a', day:'2026-10-26', time:'14:00', what:'가상 교섭 지원', place:'가상 회의실', who:'가상 임원 을'},
    {id:'c', day:'2026-10-26', time:'16:00', what:'가상 면담', place:'', who:''},
    {id:'d', day:'2026-10-31', until:'2026-11-01', time:'종일', what:'가상 수련회', place:'', who:'가상 임원 갑'},
  ]);
  const form = formRequests(items);
  assert.deepEqual(form, [
    {day:'10.26.(월)', items:[{what:'14:00 / 가상 교섭 지원 / 가상 회의실', who:['가상 임원 을']}, {what:'16:00 / 가상 면담', who:[]}]},
    {day:'10.28.(수)', items:[{what:'가상 토론회 / 가상 회관', who:['가상 임원 갑', '가상 임원 정']}]},
    {day:'10.31.(토) ~ 11.1.(일)', items:[{what:'종일 / 가상 수련회', who:['가상 임원 갑']}]},
  ]);
  assert.equal(requestLine(items[2]), '- 10.28.(수) 가상 토론회 / 가상 회관 — 참석 요청: 가상 임원 갑, 가상 임원 정');
  assert.equal(JSON.stringify(form).includes('지난주'), false);
  // 확정본 바탕 → 이 줄들로 만든 파일: 규격 검사 통과, 다시 읽으면 같은 표(기존 양식 표 그대로), 직전 주 표·확인 필요 줄은 없음.
  const {team, template} = prepareConfirmed(await openConfirmed(packHwpx(makeFakeReport(openHwpx(new Uint8Array(readFileSync(SAMPLE)), zlib)), zlib)));
  const base = startDraft(team, {me:'가짜담당 갑', myOrgs:[], date:'2026년 10월 26일(월)'});
  const bytes = await buildHwpx(template, assembleDraft({...base, requests:form}));
  assert.deepEqual(validateHwpx(bytes, zlib).errors, []);
  const back = readReport(openHwpx(bytes, zlib));
  assert.deepEqual(back.requests, form);
  const empty = readReport(openHwpx(await buildHwpx(template, assembleDraft({...base, requests:formRequests([])})), zlib));
  assert.deepEqual(empty.requests, []);
});

// The REST calls the screen makes, against a fake PostgREST that keeps one row a week and honours the updated_at condition.
function fakeRest({missing = false} = {}) {
  const rows = [], calls = [];
  let clock = 0;
  const rt = {context:{read:() => ({workspace:{id:'w'}})}, api:async (path, opts = {}) => {
    const url = new URL('https://x' + path), q = url.searchParams, method = opts.method || 'GET';
    calls.push({method, path:url.pathname, query:Object.fromEntries(q), body:opts.body});
    if (missing) throw Object.assign(new Error('missing'), {status:404});
    const hit = () => rows.filter(r => ['workspace_id', 'week_start', 'updated_at'].every(k => !q.has(k) || q.get(k) === `eq.${r[k]}`));
    if (method === 'GET') return hit();
    if (method === 'POST') {
      if (rows.some(r => r.week_start === opts.body.week_start)) throw Object.assign(new Error('dup'), {status:409});
      const row = {id:'row' + rows.length, carried_at:null, ...opts.body, updated_at:`v${++clock}`}; rows.push(row); return [row];
    }
    if (method === 'PATCH') { const list = hit(); for (const r of list) Object.assign(r, opts.body, {updated_at:`v${++clock}`}); return list; }
    throw new Error('method');
  }};
  return {rt, rows, calls, touch:week => { const r = rows.find(x => x.week_start === week); r.items = [...r.items, {id:'other', day:'2026-10-30', time:'', what:'다른 기기에서 더한 줄', place:'', who:''}]; r.updated_at = `v${++clock}`; }};
}
const WEEK = '2026-10-19';
const ROW = {id:'r1', day:'2026-10-28', time:'10:30', what:'가상 결의대회', place:'가상 광장', who:'가상 임원'};

test('서버 저장: 새 주는 POST, 아는 주는 updated_at 조건 PATCH(지우기 없음), 그사이 바뀐 주는 다시 읽어 같은 변경을 한 번 더', async () => {
  const f = fakeRest();
  assert.deepEqual(await readExecRequests(WEEK, f.rt), {missing:false, row:null});
  // 넣기
  let {row} = await changeExecRequests({start:WEEK, row:null, change:list => [...list, ROW]}, f.rt);
  assert.deepEqual(row.items, [ROW]);
  assert.deepEqual(f.calls.at(-1).body, {workspace_id:'w', week_start:WEEK, items:[ROW], updated_at:f.calls.at(-1).body.updated_at});
  // 고치기
  ({row} = await changeExecRequests({start:WEEK, row, change:list => list.map(r => ({...r, what:'고친 결의대회'}))}, f.rt));
  assert.equal(row.items[0].what, '고친 결의대회');
  assert.equal(f.calls.at(-1).method, 'PATCH');
  assert.equal(f.calls.at(-1).query.updated_at, 'eq.v1');
  // 다른 곳에서 바뀐 뒤 지우기: 첫 PATCH는 0행 → 다시 읽고 그 판에서 지움(다른 기기 줄은 남음)
  f.touch(WEEK);
  ({row} = await changeExecRequests({start:WEEK, row, change:list => list.filter(r => r.id !== 'r1')}, f.rt));
  assert.deepEqual(row.items.map(r => r.id), ['other']);
  assert.equal(f.calls.filter(c => c.method === 'DELETE').length, 0);
  // 모두 지워도 행은 빈 목록으로 남는다
  ({row} = await changeExecRequests({start:WEEK, row, change:() => []}, f.rt));
  assert.deepEqual(row.items, []);
  assert.deepEqual((await readExecRequests(WEEK, f.rt)).row.items, []);
});

test('지난주에서 가져오기 저장은 그 주에 한 번(carried_at), 다른 기기가 먼저 만든 주(409)는 다시 읽어 합침, 30줄 넘으면 멈춤', async () => {
  const f = fakeRest();
  const carried = [{...ROW, id:'c1', carried:true}];
  const once = (list, row) => (row?.carried_at ? null : mergeCarried(list, carried));
  let r = await changeExecRequests({start:WEEK, row:null, change:once, carry:true}, f.rt);
  assert.ok(r.row.carried_at);
  assert.deepEqual(r.row.items.map(i => [i.id, i.carried]), [['c1', true]]);
  r = await changeExecRequests({start:WEEK, row:r.row, change:once, carry:true}, f.rt);
  assert.equal(r.skipped, true);
  // 화면이 모르는 사이 다른 기기가 만든 주: POST 409 → 다시 읽고 PATCH
  const g = fakeRest();
  await changeExecRequests({start:WEEK, row:null, change:() => [ROW]}, g.rt);
  r = await changeExecRequests({start:WEEK, row:null, change:list => [...list, {...ROW, id:'r2', what:'둘째'}]}, g.rt);
  assert.deepEqual(r.row.items.map(i => i.id), ['r1', 'r2']);
  await assert.rejects(changeExecRequests({start:WEEK, row:r.row, change:() => Array.from({length:EXEC_MAX_ROWS + 1}, (_, i) => ({...ROW, id:'m' + i}))}, g.rt), {code:'too_many'});
  // 표가 아직 없으면(404) 읽기는 missing, 쓰기는 알림
  const h = fakeRest({missing:true});
  assert.deepEqual(await readExecRequests(WEEK, h.rt), {missing:true, row:null});
  await assert.rejects(changeExecRequests({start:WEEK, row:null, change:() => [ROW]}, h.rt), {code:'missing'});
});

// STAB-주간표저장: 앞 저장이 도는 동안 고친 칸(표준 상호작용 C13).
test('칸 하나 얹기: 바뀐 칸만 바꾸고 다른 칸은 그 줄 것 그대로', () => {
  const row = {id:'r1', day:'2026-10-15', until:'2026-10-16', time:'10:00~12:00', what:'가상 토론회', place:'가상 회관', who:'가상 임원 갑', carried:true};
  assert.deepEqual(execPatch('what', '13:00 / 가상 회의 / 2층'), {time:'13:00', what:'가상 회의', place:'2층'});
  assert.deepEqual(execPatch('who', '가상 임원 을'), {who:'가상 임원 을'});
  const who = execEdited(row, 'who', '가상 임원 을');
  assert.deepEqual([who.what, who.place, who.day, who.until, who.who], ['가상 토론회', '가상 회관', '2026-10-15', '2026-10-16', '가상 임원 을']);
  // 고치지 않은 옛 시간 글은 그대로, 고친 줄에는 '지난주에서' 표시가 없다.
  const item = execItem(who, row.time);
  assert.equal(item.id, 'r1'); assert.equal(item.time, '10:00~12:00'); assert.equal(item.carried, undefined);
  assert.throws(() => execItem(who, ''), {code:'invalid', field:'time'});
  // 시작일이 끝 날짜에 닿으면 하루 줄로.
  assert.equal(execEdited(row, 'day', '2026-10-16').until, '');
});
test('서버의 지금 줄에 바뀐 칸만 얹고, 되돌리기도 그 칸만 — 다른 기기가 고친 칸은 그대로', () => {
  const before = {id:'r1', day:'2026-10-15', time:'10:00~12:00', what:'하나', place:'', who:'', carried:true};
  const now = {...before, who:'다른 기기 글'};
  const saved = execOnto(now, 'what', '13:00 / 둘');
  assert.deepEqual([saved.time, saved.what, saved.who, saved.carried], ['13:00', '둘', '다른 기기 글', undefined]);
  assert.equal(execOnto(now, 'who', '갑').time, '10:00~12:00'); // 고치지 않은 옛 시간 글은 그대로
  const back = execBack({...saved, who:'또 고침'}, before, 'what');
  assert.deepEqual([back.time, back.what, back.who, back.carried], ['10:00~12:00', '하나', '또 고침', true]);
  const day = execBack({...now, day:'2026-10-20'}, {...before, until:'2026-10-16'}, 'day');
  assert.deepEqual([day.day, day.until, day.what], ['2026-10-15', '2026-10-16', '하나']);
});
test('새 줄은 날짜와 내용이 갖춰지면 저장할 수 있고 열 때 받은 id 를 그대로 쓴다', () => {
  const draft = {id:'n1', day:'', until:'', time:'', what:'', place:'', who:''};
  const what = execEdited(draft, 'what', '가상 회의');
  assert.equal(execReady(what), false);
  const both = execEdited(what, 'day', '2026-10-15');
  assert.equal(execReady(both), true); assert.equal(execItem(both).id, 'n1');
});
test('저장을 기다리는 칸 글은 줄 위에 얹혀 보이고, 끝난 것만 빠진다', () => {
  const p = pendingEdits(), row = {id:'r1', title:'하나', note:''};
  assert.equal(p.over('r1', row), row); assert.equal(p.any(), false);
  const first = p.add('r1', {title:'둘'}), second = p.add('r1', {note:'설명'});
  assert.deepEqual(p.over('r1', row), {id:'r1', title:'둘', note:'설명'});
  assert.deepEqual(row, {id:'r1', title:'하나', note:''}); // 원래 줄은 바꾸지 않는다
  first(); assert.deepEqual(p.over('r1', row), {id:'r1', title:'하나', note:'설명'});
  first(); assert.equal(p.any(), true); second(); assert.equal(p.any(), false); assert.equal(p.over('r1', row), row);
  assert.deepEqual(p.over('r2', {id:'r2'}), {id:'r2'});
});
test('저장 차례: 앞 것이 실패해도 다음 것이 이어지고 순서가 지켜진다', async () => {
  const run = serial(), seen = [];
  const a = run(async () => { seen.push('a'); throw new Error('x'); }), b = run(async () => { seen.push('b'); return 2; });
  await assert.rejects(a); assert.equal(await b, 2); assert.deepEqual(seen, ['a', 'b']);
});

test('못 저장한 칸: 줄 선 다른 칸이 저장돼도 남고, 그 칸이 저장되거나 기다리는 저장 없이 새로 고치면 비운다', () => {
  const p = pendingEdits(), a = p.add('r1', {title:'둘'}), b = p.add('r1', {note:'글'});
  a(true); b(); assert.equal(p.missed(), true);
  const c = p.add('r2', {note:'새 글'}); assert.equal(p.missed(), false); // 안내를 본 뒤 새로 고침
  const d = p.add('r2', {note:'다시'}); c(true); assert.equal(p.missed(), true);
  d(); assert.equal(p.missed(), false); // 같은 칸이 이어서 저장됨
});
