// 돌아보기 '그날 돌아보기' 모으기(요청 4878, app/review-day-data.js). 화면은 아직 없어 로그인한 앱에서 모듈을 직접 부른다. 가짜 기록만.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {OPERATOR_REPORT_CALENDAR} from '../org-order-fixture.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const DAY = '2026-10-05';
const at = clock => `${DAY}T${clock}:00+09:00`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');

test('날짜 하나 펼치기 자료: 그날 것만 모이고, 자리 크기가 사진 정보보다 먼저 온다', async ({page}) => {
  const writes = [], reads = [], talk = [];
  await openHome(page);
  const get = (path, answer) => page.route(u => u.origin === SB && u.pathname === path, r => {
    if (r.request().method() !== 'GET') { writes.push(r.request().url()); return r.fulfill({status:500, json:{}}); }
    const q = new URL(r.request().url()).searchParams; reads.push(`${path}?${q}`);
    return r.fulfill({json:answer(q)});
  });
  await get('/rest/v1/app_notes', q => {
    const kind = q.get('kind');
    if (kind === 'eq.diary') {
      const row = {id:'d1', journal_day:DAY, raw_text:'가상 하루 첫 줄\n둘째 줄', doc:null, metadata:{}, attachments:[{drive_file_id:'a1', file_name:'a1.jpg', mime_type:'image/jpeg'}], updated_at:at('20:00')};
      return q.get('journal_day') === `eq.${DAY}` || q.getAll('journal_day')[0]?.startsWith('gte.') ? [row] : [];
    }
    if (kind === 'eq.basket') return q.get('occurred_at') ? [{id:'u1', raw_text:'가상 업데이트', occurred_at:at('09:00'), attachments:[], metadata:{}}] : [];
    if (kind === 'eq.note') return q.get('record_kind') === 'is.null' ? [{id:'n1', title:'가상 노트', raw_text:'', occurred_at:at('16:00'), metadata:{}}] : [];
    return [];
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_day_lines', r => { talk.push(r.request().postDataJSON()); return r.fulfill({json:{lines:[{kind:'call', ref:'c1', sub:null, at:at('15:00'), title:'가상 통화', more:''}, {kind:'ledger', ref:'L1', at:null, title:'가상 원장'}]}}); });
  await get('/rest/v1/app_meetings', () => [{id:'m1', title:'가상 회의', meeting_at:at('14:00'), transcript_text:'가상 결과'}]);
  await get('/rest/v1/app_suborganizations', () => [{id:'org1', name:'가상지부', active:true}]);
  await get('/rest/v1/app_suborganization_assignees', () => []);
  await get('/rest/v1/app_suborganization_updates', q => (q.get('day_none') ? [{id:'o2'}] : [
    {id:'o1', organization_id:'org1', occurred_at:at('00:00'), raw_text:'가상 현장 방문'}, {id:'o2', organization_id:'org1', occurred_at:at('00:00'), raw_text:'날짜 없는 기록'}]));
  await get('/rest/v1/app_business_records', () => [{id:'b1', space_id:'s1', day:DAY, end_day:null, body:'가상 사업 줄', source_kind:'user'}, {id:'b2', space_id:'s1', day:'2026-10-07', end_day:null, body:'다른 날 줄', source_kind:'user'}]);
  await get('/rest/v1/app_diary_stars', () => [{source:'onedrive', item_key:'od1', taken_day:DAY}, {source:'onedrive', item_key:'od2', taken_day:'2026-10-01'}]);
  await get('/rest/v1/app_photo_words', () => []);
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/google-calendar', r => {
    const action = new URL(r.request().url()).searchParams.get('action');
    if (action === 'status') return r.fulfill({json:{connected:true, authorized:true, calendars:[{id:'c', summary:OPERATOR_REPORT_CALENDAR}]}}); // 업무 캘린더의 일정(다르면 '그날 일정'으로 따로)
    return action === 'events'
      ? r.fulfill({json:{events:[{id:'e1', title:'가상 일정', start:at('10:00'), end:at('11:00'), calendarId:'c'}, {id:'e2', title:'다른 날 일정', start:'2026-10-06T10:00:00+09:00', end:'2026-10-06T11:00:00+09:00', calendarId:'c'}]}}) : r.fallback();
  });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', r => r.fulfill({status:200, contentType:'image/png', body:PNG}));

  const got = await page.evaluate(async day => {
    const {openReviewDay} = await import(new URL('review-day-data.js', location.href).href);
    const order = [], {size, full} = openReviewDay(day, window.KPTURuntime);
    const [s, d] = await Promise.all([size.then(x => (order.push('size'), x)), full.then(x => (order.push('full'), x))]);
    return {size:s, day:d, order};
  }, DAY);

  expect(got.day.failed).toEqual([]);
  expect(got.order[0]).toBe('size');
  expect(got.day.diary).toEqual({id:'d1', lines:['가상 하루 첫 줄', '둘째 줄']});
  expect(got.day.records.map(r => [r.time, r.label, r.title])).toEqual([
    ['', '사업', '가상 사업 줄'], ['', '조직', '가상지부 · 가상 현장 방문'],
    ['09:00', '잊지 말기', '가상 업데이트'], ['10:00', '일정', '가상 일정'], ['14:00', '회의', '가상 회의'], ['15:00', '통화', '가상 통화'], ['16:00', '노트', '가상 노트'],
  ]);
  expect(got.day.photos.map(p => p.ref)).toEqual(['od:od1', 'att:d1:a1']); // 별표 먼저(요청 4878)
  expect(got.size).toEqual({diaryLines:2, records:6, photos:2, talk:1});
  expect(talk).toEqual([{p_day:DAY, p_kinds:['call', 'telegram']}]); // 원장은 묻지도 보이지도 않는다
  // 좁힌 읽기: 업데이트·노트는 그날(서울) 범위만 묻는다
  expect(reads.filter(u => /app_notes\?.*kind=eq\.(basket|note)&.*occurred_at=gte\.2026-10-04T15/.test(decodeURIComponent(u))).length).toBeGreaterThanOrEqual(2);
  expect(writes).toEqual([]);
});
