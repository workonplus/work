// 돌아보기 '그날 돌아보기' 묶음 규칙(요청 4878, app/review-day-model.mjs). 가짜 기록만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {composeReviewDay, dayRecords, reviewDaySize} from '../app/review-day-model.mjs';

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
