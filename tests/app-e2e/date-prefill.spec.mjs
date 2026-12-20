// DATE-글속날짜(2026-12-20 사용자 결정, 요청 #4814): 글을 일정·할 일 창으로 보내면 글 속 날짜가 처음부터 골라져 있다. 저장은 사람이 누른다.
// 이 파일: 잊지 말기의 가족 줄·업데이트 줄. 다른 입구는 그 화면 시험에 있다 — 업데이트 [할 일 만들기](basket-manual-link), 공유하기(share-note-task),
// [할 일] 입력칸 [+](ui-task-quick-detail), 사업 보고 다음 할 일(task-due-today-all), 후속 할 일 줄(meeting-entry), 노트 체크 줄(note-evernote).
// 읽는 규칙 표는 tests/when-in-text.test.mjs. 화면 시계 2026-10-06(화) 10:00 KST, 글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {pressRowAct} from './helpers/nbx-act.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const famId='f0000000-0000-4000-8000-000000000001',updId='10000000-0000-4000-8000-000000000001';

async function fixture(page,{width,body,said=null,update='지어낸 업데이트'}){
  await page.setViewportSize({width,height:900});
  const writes=[],tasks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  await openHome(page,{beforeLoad:async()=>{
    const on=(path,reply)=>page.route(u=>u.origin===SB&&u.pathname===path,reply);
    await on('/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['family']}));
    await on('/rest/v1/app_todo_candidates',r=>r.fulfill({json:[]}));
    await on('/rest/v1/app_record_links',r=>r.fulfill({json:[]}));
    await on('/rest/v1/app_family_notes',r=>r.fulfill({json:r.request().method()==='PATCH'?[{id:famId}]:[{id:famId,kind:'plan',body,said_when:said,firmness:'firm',origin:'call',origin_day:'2026-10-05',status:'new',created_at:'2026-10-05T02:30:00Z'}]}));
    await on('/rest/v1/app_notes',r=>{const q=new URL(r.request().url()).searchParams;return r.fulfill({json:r.request().method()==='GET'&&!q.get('metadata')&&q.get('kind')!=='eq.note'?[{id:updId,workspace_id:'w',kind:'basket',title:null,raw_text:update,occurred_at:'2026-10-06T00:00:00Z',created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{},attachments:[]}]:[]});});
    await on('/functions/v1/google-calendar',r=>{const req=r.request();
      if(req.method()==='POST'){const b=req.postDataJSON();writes.push(b);return r.fulfill({json:{ok:true,event:{id:'made',calendarId:b.calendar_id,title:b.title,description:'',location:'',allDay:b.all_day,start:b.start_iso||b.start_date,end:b.end_iso||b.end_date,organizationIds:[],recurring:false}}});}
      return r.fulfill({json:new URL(req.url()).searchParams.get('action')==='events'?{events:[],eventColors:{}}:{connected:true,enabled:true,selected:['cal-a'],calendars:[{id:'cal-a',summary:'가상 업무',accessRole:'owner',primary:true}],colors:{},eventColors:{}}});});
  }});
  await page.route(SB+'/functions/v1/google-tasks?action=create',r=>{const b=r.request().postDataJSON();tasks.push(b);return r.fulfill({json:{ok:true,task:{id:'t1',title:b.title,notes:b.notes||'',status:'needsAction',taskListId:'@default',due:b.due},links:[],meeting_links:[]}});});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  // 창이 보이는 동안 화면에 그려진 날짜·종일 값을 프레임마다 적는다(늦게 바뀌는 깜박임 없음).
  await page.evaluate(()=>{window.__seen=[];const tick=()=>{const m=document.querySelector('#eventModal'),t=document.querySelector('#gtTaskModal'),open=el=>el&&!el.classList.contains('hidden');
    const v=open(m)?[eventStartDate.value,eventEndDate.value,eventAllDay.checked,eventStartTime.value,[...document.querySelectorAll('.event-time-row')].some(x=>x.getClientRects().length)].join('|'):open(t)?gtEditDue.value:'';
    if(v&&window.__seen.at(-1)!==v)window.__seen.push(v);requestAnimationFrame(tick);};tick();});
  return {writes,tasks,errors};
}
const row=(page,key)=>page.locator(`#basketView [data-nbx-row="${key}"]`);
// 창이 다 준비된 뒤 몇 프레임을 더 그리게 하고, 그동안 보인 값들을 돌려준다(첫 프레임 전에 읽지 않게).
const seenValues=page=>page.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);return window.__seen;});
const ready=page=>expect(page.locator('#saveEventBtn')).toBeEnabled();
const dates=async page=>({start:await page.locator('#eventStartDate').inputValue(),end:await page.locator('#eventEndDate').inputValue(),allDay:await page.locator('#eventAllDay').isChecked()});

for(const width of [412,1280]){
  test(`가족 줄 [일정으로]: '2월 13일'이면 그 날짜·종일로 처음부터 뜨고 같은 말은 메모에 없다 ${width}`,async({page},info)=>{
    const s=await fixture(page,{width,body:'2월 13일에 가상 모임 가기',said:'2월 13일'});
    await pressRowAct(page,row(page,`f:${famId}`),'event');await ready(page);
    expect(await dates(page)).toEqual({start:'2027-02-13',end:'2027-02-13',allDay:true});
    await expect(page.locator('#eventTitle')).toHaveValue('2월 13일에 가상 모임 가기');
    await expect(page.locator('#eventDescription')).toHaveValue('');
    await expect(page.locator('#eventStartTime')).toBeHidden();
    expect(await seenValues(page)).toHaveLength(1);
    expect(s.writes).toEqual([]); // 저장은 사람이 누른다
    await page.screenshot({path:info.outputPath(`event-${width}.png`)});
    await page.locator('#saveEventBtn').click();await expect(page.locator('#eventModal')).toBeHidden();
    expect(s.writes).toHaveLength(1);expect(s.writes[0]).toMatchObject({action:'create-event',all_day:true,start_date:'2027-02-13'});
    expect(s.errors).toEqual([]);
  });
  test(`가족 줄 [일정으로]: 시각이 있으면 그 시각, 끝 시각 길이는 시작을 바꿔도 그대로 ${width}`,async({page})=>{
    await fixture(page,{width,body:'가상 모임',said:'다음 주 수요일 오후 3시~5시'});
    await pressRowAct(page,row(page,`f:${famId}`),'event');await ready(page);
    expect(await dates(page)).toEqual({start:'2026-10-14',end:'2026-10-14',allDay:false});
    await expect(page.locator('#eventStartTime')).toHaveValue('15:00');await expect(page.locator('#eventEndTime')).toHaveValue('17:00');
    expect(await seenValues(page)).toHaveLength(1);
    await page.locator('#eventStartTime').fill('16:00');await page.locator('#eventStartTime').press('Tab');
    await expect(page.locator('#eventEndTime')).toHaveValue('18:00');
  });
  test(`가족 줄 [할 일로]: 기한 칸이 그 날짜 ${width}`,async({page})=>{
    const s=await fixture(page,{width,body:'가상 서류 챙기기',said:'10월 13일까지'});
    await pressRowAct(page,row(page,`f:${famId}`),'task');
    await expect(page.locator('#gtTaskModal')).toBeVisible();
    await expect(page.locator('#gtEditDue')).toHaveValue('2026-10-13');await expect(page.locator('#gtEditNotes')).toHaveValue('');
    await expect(page.locator('#gtSaveBtn')).toBeEnabled();expect(await seenValues(page)).toEqual(['2026-10-13']);
    await page.locator('#gtSaveBtn').click();
    await expect.poll(()=>s.tasks.length).toBe(1);expect(s.tasks[0]).toMatchObject({title:'가상 서류 챙기기',due:'2026-10-13'});
  });
  test(`업데이트 줄 [일정으로]: 본문 속 기간이 시작·종료 날짜 ${width}`,async({page})=>{
    await fixture(page,{width,body:'가상 줄',update:'가상 수련회 안내\n11/13~15 가상 연수원'});
    await pressRowAct(page,row(page,`u:${updId}`),'event');await ready(page);
    expect(await dates(page)).toEqual({start:'2026-11-13',end:'2026-11-15',allDay:true});
  });
}
test('날짜를 못 읽으면 지금 그대로: 오늘·지금 시각, 읽지 못한 말은 메모에',async({page})=>{
  await fixture(page,{width:412,body:'가상 모임',said:'토요일쯤'});
  await pressRowAct(page,row(page,`f:${famId}`),'event');await ready(page);
  expect(await dates(page)).toEqual({start:'2026-10-06',end:'2026-10-06',allDay:false});
  await expect(page.locator('#eventStartTime')).toHaveValue('10:00');
  await expect(page.locator('#eventDescription')).toHaveValue('말한 때: 토요일쯤');
});
