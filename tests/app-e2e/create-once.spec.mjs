// 앱 점검 04(docs/design/app-audit/04): 새로 만들기는 한 번만 — 사업 보고 쓰기 창.
// 가짜 서버가 첫 저장을 받아 넣고 답만 끊는다 → 창에 실패 알림이 뜨고 쓴 글이 남는다 → 다시 [저장] → 보고는 하나(고치기 전에는 둘).
// 정말 거절된 저장은 다시 눌러 하나가 생기고, 저장 뒤 이어 쓴 다음 보고는 다른 id다. 나머지 종류(잊지 말기·조직 기록·사업 기록)는 tests/create-once.test.mjs. 이름·글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {baseState,mockApp,signIn} from './helpers/filter-chip-fixture.mjs';
import {fillDateTime} from './helpers/date-time.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {showAllReportWeeks} from './helpers/report-week.mjs';
import {pickReportKind} from './helpers/report-filter.mjs';
import {addReport} from './helpers/report-add.mjs';
import {fillRecordText} from './helpers/record-doc.mjs';
test.use({timezoneId:'Asia/Seoul'});

async function open(page,width){
  const s=baseState();s.meetings=[{id:'m-1',workspace_id:s.workspace.id,title:'합성 운영위원회 앞 회의',series_name:'합성 운영위원회 앞 회의',round_no:null,meeting_at:'2026-10-08T01:00:00Z',transcript_text:'합성 결과',location:'합성 회의실',created_by:s.user.id,activity_kind:'meeting',attendees:null}];s.made=[];s.posts=[];s.cut=0;s.refuse=0;
  await page.setViewportSize({width,height:width>760?900:915});await mockApp(page,s);
  // 서버처럼: 같은 id가 이미 있으면 409, cut이면 받아 넣고 답만 끊는다, refuse면 넣지 않고 거절한다.
  await page.route(/\/rest\/v1\/app_meetings(\?|$)/,async route=>{
    const req=route.request(),q=new URL(req.url()).searchParams,json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(req.method()==='GET'&&q.get('id')?.startsWith('eq.')&&!q.get('select'))return json(s.made.filter(r=>'eq.'+r.id===q.get('id')));
    if(req.method()!=='POST')return route.fallback();
    const body=req.postDataJSON();s.posts.push(body);
    if(s.refuse){s.refuse--;return json({message:'합성 거절'},400)}
    if(s.made.some(r=>r.id===body.id))return json({code:'23505',message:'duplicate key value violates unique constraint'},409);
    const row={...body,id:body.id||'no-id-'+s.made.length,created_at:'2026-10-22T01:00:00Z',updated_at:'2026-10-22T01:00:00Z'};s.made.push(row);s.meetings.push(row);
    if(s.cut){s.cut--;return route.abort()}
    return json([row],201);
  });
  await signIn(page,testOrigin+'/app/?view=reports');await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('meetings'));
  await expect(page.locator('#meetingsView')).toBeVisible();await showAllReportWeeks(page);return s;
}
const nameOther=async page=>{if(await page.locator('#meetingNameSelect').isVisible())await page.locator('#meetingNameSelect').selectOption('__other__')};
async function write(page,title){
  await pickReportKind(page,'회의');await addReport(page);const modal=page.locator('#meetingModal');await expect(modal).toBeVisible();
  await nameOther(page);await page.locator('#meetingTitle').fill(title);await fillDateTime(page,'#meetingAt','2026-10-22T10:00');await fillRecordText(page.locator('#meetingTranscript'),'합성 결과 원문');return modal;
}
for(const width of [412,1280])test(`${width} 사업 보고: 저장 답만 끊겨 실패로 보여도 다시 저장하면 하나만 생긴다`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const s=await open(page,width),modal=await write(page,'합성 운영위원회'),status=page.locator('#meetingStatus'),save=page.locator('#saveMeetingBtn');
  s.cut=1;await save.click();await expect(status).toContainText('저장 결과를 확인하지 못했어요');await expect(modal).toBeVisible();await expect(page.locator('#meetingTitle')).toHaveValue('합성 운영위원회');
  expect(await status.evaluate(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth})).toBe(true);
  expect(s.made).toHaveLength(1);
  await save.click();await expect(modal).toBeHidden();expect(s.made).toHaveLength(1);expect(s.posts).toHaveLength(2);expect(s.posts[1].id).toBe(s.posts[0].id);expect(s.posts[0].id).toMatch(/^[0-9a-f-]{36}$/);
  // 정말 거절된 저장은 다시 눌러 하나가 생긴다. 앞 보고 다음에 쓴 보고는 다른 id다.
  const again=await write(page,'합성 대표자회의');s.refuse=1;await save.click();await expect(again).toBeVisible();await expect(status).toContainText('합성 거절');expect(s.made).toHaveLength(1);
  await save.click();await expect(again).toBeHidden();expect(s.made).toHaveLength(2);expect(s.made[1].id).not.toBe(s.made[0].id);expect(errors).toEqual([]);
});
