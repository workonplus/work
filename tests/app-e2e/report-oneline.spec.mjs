import {pickReportKind} from './helpers/report-filter.mjs';
// MTG-한줄업데이트(요청함 10/29 08:59, 사용자 09:01 '추천대로'): 새로 쓰는 길은 없앴다(요청 #5412). [+]에는 보고 종류만 있고, 이미 쓴 한 줄은 목록에 그대로 보인다. 폰 412, PC 1440.
// 모든 이름·글은 합성 값.
import {test,expect} from '@playwright/test';
import {baseState,mockApp,signIn} from './helpers/filter-chip-fixture.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {showAllReportWeeks} from './helpers/report-week.mjs';

test.use({timezoneId:'Asia/Seoul'});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const LINE='합성 안전 개정은 단기 접근이 어려워 연구·토론으로 요구안을 먼저 정돈하기로 함';

function state(){
  const s=baseState();s.meetingWrites=[];s.linkCalls=[];
  s.meetings=[{id:'m-1',workspace_id:s.workspace.id,title:'합성 정기 회의',series_name:'합성 정기 회의',round_no:1,meeting_at:'2026-10-08T01:00:00Z',transcript_text:'합성 결과',activity_kind:'meeting',business_area_id:null,next_plan:null,created_by:s.user.id,updated_at:'2026-10-08T01:00:00Z'}];
  return s;
}
async function open(page,s,width){
  await page.setViewportSize({width,height:900});await mockApp(page,s);
  // 연결 저장 함수(app_meeting_set_links): 받은 곳을 기록하고 성공으로 답한다.
  await page.route(`${SB}/rest/v1/rpc/app_meeting_set_links`,route=>{s.linkCalls.push(route.request().postDataJSON());return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,updated_at:'2026-10-29T01:00:00Z',created:1,removed:0})})});
  await signIn(page,testOrigin+'/app/?view=reports');await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('meetings'));
  await expect(page.locator('#meetingsView')).toBeVisible();
  await showAllReportWeeks(page);
}
// S52-22 → BIZ-위쪽정돈PC(11/09): 종류는 모든 폭에서 [종류 ▾] 상자의 줄(PC 칩 줄 없앰).
const chip=(page,name)=>page.locator('#reportKindSelect option').filter({hasText:new RegExp(`^${name}$`)});
const noSideScroll=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);

// ONELINE-OFF(12/15 사용자 '한 줄 업데이트 없애줘'): [+] 고르기 창 맨 위 [한 줄 업데이트] 줄은 없다. 첫 줄은 보고 종류 첫 칸, 종류를 누르면 쓰기 창이 열린다.
for(const width of [412,1440])test(`${width}: [전체] [+] 고르기 창에 한 줄 업데이트 줄 없음 → 첫 줄은 보고 종류 → 쓰기 창`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const s=state();await open(page,s,width);
  await pickReportKind(page,'전체');
  await page.locator('#newMeetingBtn').click();await page.locator('#bizAddMenu [data-report-new]').click();
  const sheet=page.locator('#reportKindSheet');await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-report-oneline]')).toHaveCount(0);
  await expect(sheet).not.toContainText('한 줄 업데이트');
  const rows=sheet.locator('[data-sheet-content] > button');
  await expect(rows).toHaveCount(8);await expect(rows.first()).toHaveAttribute('data-sheet-value',/.+/);
  await expect(sheet.locator('[data-sheet-value]')).toHaveCount(8);
  if(width<=884)expect(await noSideScroll(page)).toBe(true);
  await rows.first().click();
  await expect(sheet).toBeHidden();await expect(page.locator('#meetingModal')).toBeVisible();
  await expect(page.locator('#reportOnelineDialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// 요청 #5412: 새로 쓰는 창은 없앴다. 이미 쓴 한 줄 업데이트는 목록에 전처럼 보이고 누르면 열린다.
for(const width of [412,1440])test(`${width}: 이미 쓴 한 줄 업데이트는 목록·[한 줄] 거르기에 그대로 보인다`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const s=state();s.meetings.push({...s.meetings[0],id:'m-one',title:LINE,series_name:LINE,round_no:null,meeting_at:'2026-10-05T15:00:00Z',transcript_text:'',activity_kind:'oneline',business_area_id:'top-a'});
  await open(page,s,width);
  await expect(chip(page,'한 줄')).toHaveCount(1);
  await pickReportKind(page,'한 줄');
  const list=page.locator('#meetingList');await expect(list.getByText(LINE).first()).toBeVisible();await expect(list.getByText('합성 정기 회의',{exact:true})).toHaveCount(0);
  expect(s.meetingWrites).toEqual([]);expect(errors).toEqual([]);
});

// MTG-더하기늘고르기(11/14 사용자 '거르기 상관 없이 늘 고르기 창'): [회의]를 고른 채여도 [+]는 고르기 창, 고른 종류 줄이 표시된다.
test('412: 칸 칩([회의])에서도 [+]는 고르기 창([회의] 줄 표시) → [회의]로 쓰기 창',async({page})=>{
  const s=state();await open(page,s,412);
  await pickReportKind(page,'회의');
  await page.locator('#newMeetingBtn').click();await page.locator('#bizAddMenu [data-report-new]').click();
  const sheet=page.locator('#reportKindSheet');await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-sheet-value="meeting"]')).toHaveAttribute('aria-pressed','true');
  await expect(sheet.locator('[data-sheet-value="meeting"]')).toBeFocused();
  await expect(sheet.locator('[data-report-oneline]')).toHaveCount(0);
  await sheet.locator('[data-sheet-value="meeting"]').click();
  await expect(page.locator('#meetingModal')).toBeVisible();
  await expect(page.locator('#reportOnelineDialog')).toHaveCount(0);
});
