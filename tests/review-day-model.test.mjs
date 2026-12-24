// 돌아보기 '그날 돌아보기' 묶음 규칙(요청 4878, app/review-day-model.mjs). 가짜 기록만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {composeReviewDay, dayRecords, reviewDaySize, dayPhotoList, lineOpens} from '../app/review-day-model.mjs';

const DAY = '2026-12-11';
const at = clock => `${DAY}T${clock}:00+09:00`;
const read = {
  events:[{id:'e1', title:'가상 일정', start:at('10:00'), end:at('11:00'), calendarId:'c'}, {id:'e2', title:'취소된 일정', start:at('12:00'), status:'cancelled'}],
  meetings:[{id:'m1', name:'가상 회의', summary:'가상 결과', meeting_at:at('14:00')}, {id:'m2', name:'가상 집회', activity_kind:'struggle', meeting_at:at('00:00')}, {id:'m9', name:'다음 날', meeting_at:'2026-12-12T01:00:00+09:00'}],
  orgs:[{id:'o1', occurred_at:at('00:00'), raw_text:'현장 방문\n둘째 줄', organization:{name:'가상지부'}}],
  business:[{key:'b1', day:'2026-12-09', end_day:'2026-12-12', text:'가상 사업 준비'}, {key:'b2', day:'2026-12-10', end_day:null, text:'전날 줄'},
    {key:'b3', day:DAY, end_day:null, text:'가상 업데이트 첫 줄', source_kind:'update'}],
  notes:[{id:'n1', title:'', raw_text:'노트 첫 줄', occurred_at:at('16:00')}, {id:'n2', title:'12월 둘째 주', occurred_at:at('17:00'), metadata:{review:{v:1}}}],
  updates:[{id:'u1', line:'가상 업데이트 첫 줄', occurred_at:at('09:00')}],
};

test('업무 기록: 그날 것만, 종류 꼬리표, 시각 없는 줄 먼저 그다음 시각순', () => {
  const rows = dayRecords(DAY, read);
  assert.deepEqual(rows.map(r => [r.time, r.label, r.title]), [
    ['', '사업', '가상 사업 준비'], ['', '조직', '가상지부 · 현장 방문'], ['', '투쟁', '가상 집회'],
    ['09:00', '잊지 말기', '가상 업데이트 첫 줄'], ['10:00', '일정', '가상 일정'], ['14:00', '회의', '가상 회의'], ['16:00', '노트', '노트 첫 줄'],
  ]);
  assert.equal(rows.find(r => r.title === '가상 회의').more, '가상 결과');
  assert.deepEqual(rows.find(r => r.label === '일정').open, {kind:'event', sub:'c', ref:'e1'});
});

test('그날 묶음: 하루 기록 줄·그날 사진만·못 읽은 갈래, 아무것도 없으면 빈 묶음', () => {
  const got = composeReviewDay(DAY, {diary:{id:'d1', raw_text:'첫 줄\n\n둘째 줄'}, photos:[{day:DAY, ref:'att:d1:a'}, {day:'2026-12-10', ref:'att:d0:b'}], failed:['events']});
  assert.deepEqual(got.diary, {id:'d1', lines:['첫 줄', '둘째 줄']});
  assert.deepEqual(got.photos.map(p => p.ref), ['att:d1:a']);
  assert.deepEqual(got.failed, ['events']);
  assert.deepEqual(composeReviewDay(DAY, {diary:{id:'d2', raw_text:' '}}), {day:DAY, diary:null, photos:[], records:[], failed:[]});
});

test('자리 크기: 하루 기록 줄 수·기록 줄 수·사진 수', () => {
  assert.deepEqual(reviewDaySize({diary:{raw_text:'가\n나'}, records:dayRecords(DAY, read), photos:3}), {diaryLines:2, records:7, photos:3});
  assert.deepEqual(reviewDaySize(), {diaryLines:0, records:0, photos:0});
});

test('펼침 사진: 별표 → 하루 기록에 넣은 것 → 찍은 시각 순, 캡처 맨 뒤. 겹친 것만 한 번, 나머지는 빼지 않는다(요청 4878)', () => {
  const row = {id:'d0000000-0000-4000-8000-000000000001', journal_day:DAY, attachments:[{drive_file_id:'f1', file_name:'가.jpg', mime_type:'image/jpeg'}, {drive_file_id:'f2', file_name:'나.jpg', mime_type:'image/jpeg', taken_at:at('08:00')}], metadata:{photo_origins:{f1:'onedrive:FROM'}}};
  const att = id => `att:${row.id}:${id}`, base = [{day:DAY, ref:att('f1'), cap:''}, {day:DAY, ref:att('f2'), cap:''}, {day:DAY, ref:'od:FROM', cap:'', starred:true}, {day:'2026-12-10', ref:'od:OTHER', cap:''}];
  const od = (id, clock, name = `${id}.jpg`) => ({kind:'od', source:'onedrive', key:id, id, name, taken_at:at(clock)});
  const phone = (n, clock, more = {}) => ({kind:'phone', source:'phone', key:`ms:${n}`, phoneId:String(n), name:`IMG_${n}.jpg`, taken_at:at(clock), ...more});
  const items = [od('LATE', '20:00'), od('EARLY', '07:00'), od('BURST', '07:00'), od('FROM', '09:00'), od('SAME', '08:00', '나.jpeg'), od('STAR', '23:00'), od('SHOT', '06:00', 'Screenshot_1.png'), phone(5, '12:00'), phone(6, '05:00', {screenshot:true})];
  const got = dayPhotoList(DAY, {base, row, items, starred:new Set(['onedrive:STAR'])});
  assert.deepEqual(got.map(p => p.ref), ['od:STAR', att('f1'), att('f2'), 'od:EARLY', 'od:BURST', 'ph:5', 'od:LATE', 'ph:6', 'od:SHOT']);
  assert.ok(got.every(p => p.day === DAY));
  assert.deepEqual(dayPhotoList(DAY, {base, row}).map(p => p.ref), [att('f1'), att('f2')]);
});

test('하루 기록의 사진 자리글은 빼고, 그것뿐이면 하루 기록 묶음이 없다(자리 줄 수도 같이)', () => {
  const only = {id:'x', raw_text:'[사진]\n[사진: 정상]', doc:null}, mixed = {id:'x', raw_text:'산에 올랐다 [사진: 정상]\n[사진]', doc:null};
  assert.equal(composeReviewDay(DAY, {diary:only}).diary, null);
  assert.equal(reviewDaySize({diary:only}).diaryLines, 0);
  assert.deepEqual(composeReviewDay(DAY, {diary:mixed}).diary.lines, ['산에 올랐다']);
  assert.equal(reviewDaySize({diary:mixed}).diaryLines, 1);
});

test('업무 기록 줄: 가리킬 원본이 있는 줄만 눌러 연다(사업 기록 줄은 사업 번호까지)', () => {
  const lines = dayRecords('2026-12-10', {business:[{key:'b1', space:'s1', day:'2026-12-10', text:'가상 사업 줄'}, {key:'b2', day:'2026-12-10', text:'사업 없는 줄'}],
    notes:[{id:'n1', title:'가상 노트', occurred_at:'2026-12-10T10:00:00+09:00', metadata:{}}], events:[{title:'번호 없는 일정', start:'2026-12-10T11:00:00+09:00'}]});
  assert.deepEqual(lines.map(l => [l.title, lineOpens(l)]), [['가상 사업 줄', true], ['사업 없는 줄', false], ['가상 노트', true], ['번호 없는 일정', false]].sort((a, b) => lines.findIndex(l => l.title === a[0]) - lines.findIndex(l => l.title === b[0])));
});

test('업무 캘린더가 아닌 일정은 따로, (취소)·(연기)는 흐리게 — 설정이 없으면 모두 업무(주간보고와 같은 규칙)', async () => {
  const ev = (id, title, calendarName) => ({id, title, calendarId:id, calendarName, start:'2026-12-10T10:00:00+09:00'});
  const events = [ev('a', '가상 업무 회의', '가상 업무'), ev('b', '가상 개인 약속', '가상 개인'), ev('c', '(취소) 가상 방문', ' 가상  업무 '), ev('d', '가상 저녁 （연기）', ''), ev('e', '가상 연기 수업', '가상 업무')];
  const got = dayRecords('2026-12-10', {events, workCalendar:'가상 업무'});
  const pick = key => got.filter(r => r[key]).map(r => r.open.ref).sort();
  assert.deepEqual(pick('other'), ['b', 'd']);
  assert.deepEqual(pick('off'), ['c', 'd']);
  const {isReportCalendar} = await import('../app/journal-weekly.js');
  assert.deepEqual(events.filter(e => !isReportCalendar(e, '가상 업무')).map(e => e.id), ['b', 'd']);
  assert.deepEqual(dayRecords('2026-12-10', {events}).filter(r => r.other), []);
  assert.deepEqual(reviewDaySize({records:got}), {diaryLines:0, records:3, photos:0, events:2});
});
