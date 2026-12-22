// 잊지 말기 줄 [보낼 곳] → [일정으로] 창에서 [할 일]로 바꿔 만들어도 그 줄이 잊지 말기에서 바로 빠진다(고장신고: 보냈는데 줄이 안 없어짐).
// 원인: 일정 등록 창이 '처음 만들어지면 알림(onCreated)'을 일정 저장에서만 불렀고, 같은 창의 할 일 저장(cmSaveTask)은 부르지 않았다.
// 가족 줄·업데이트 줄 모두 같은 창을 쓰므로 창 한 곳에서 고친다. 일정으로 만든 경우는 그대로(한 번만 알림). 서버는 흉내, 글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {pressRowAct} from './helpers/nbx-act.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const uid=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const famId='f0000000-0000-4000-8000-000000000001';
const family=()=>[{id:famId,kind:'plan',body:'지어낸 약속 한 줄',said_when:null,firmness:'planned',origin:'telegram',origin_day:'2026-10-05',status:'new',created_at:'2026-10-06T02:30:00Z'}];
const base={workspace_id:'w',kind:'basket',title:null,created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{},attachments:[]};
const CALENDARS=[{id:'cal-a',summary:'가상 업무',accessRole:'owner',primary:true}];
const COLORS={1:{background:'#a4bdfc',foreground:'#1d1d1d'}};

async function fixture(page,{width,failTask=false}={}){
  await page.setViewportSize({width,height:900});
  const famPatches=[],notePatches=[],tasks=[],events=[],noteRows=[{...base,id:uid(1),raw_text:'지어낸 업데이트 하나',occurred_at:'2026-10-06T04:00:00Z'}];
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['family']}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_candidates',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_family_notes',r=>{
      const req=r.request();
      if(req.method()==='PATCH'){const b=req.postDataJSON();famPatches.push(b);return r.fulfill({json:[{id:famId}]});}
      return r.fulfill({json:famPatches.length?[]:family()});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      if(req.method()==='PATCH'){const b=req.postDataJSON();notePatches.push(b);noteRows.forEach(n=>Object.assign(n,b));return r.fulfill({json:noteRows});}
      if(req.method()==='GET')return r.fulfill({json:q.get('metadata')?[]:noteRows.filter(row=>!q.get('kind')||'eq.'+row.kind===q.get('kind'))});
      return r.fulfill({json:[]});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_record_links',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_journal_memorable',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-tasks',r=>{
      const req=r.request(),a=new URL(req.url()).searchParams.get('action');
      if(req.method()==='POST'&&a==='create'){
        if(failTask)return r.fulfill({status:500,json:{error:'x'}});
        const b=req.postDataJSON();tasks.push(b);return r.fulfill({json:{ok:true,task:{id:'task-1',title:b.title,due:b.due,notes:b.notes},links:[]}});
      }
      return r.fulfill({json:{connected:true,authorized:true,tasks:[],pending_scope:'all'}});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-calendar',r=>{
      const req=r.request(),a=new URL(req.url()).searchParams.get('action');
      if(req.method()==='POST'){const b=req.postDataJSON();events.push(b);return r.fulfill({json:{ok:true,event:{id:'created-event',calendarId:b.calendar_id,title:b.title,description:'',location:b.location||'',allDay:b.all_day,start:b.start_iso||b.start_date,end:b.end_iso||b.end_date,organizationIds:[],colorId:null,color:null,htmlLink:'',recurring:false}}});}
      if(a==='events')return r.fulfill({json:{events:[],eventColors:COLORS}});
      return r.fulfill({json:{connected:true,enabled:true,selected:['cal-a'],calendars:CALENDARS,colors:{},eventColors:COLORS}});
    });
  }});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  return {famPatches,notePatches,tasks,events};
}
const line=(page,key)=>page.locator(`#basketView [data-nbx-row="${key}"]`);
const modal=page=>page.locator('#eventModal');
const undo=page=>page.locator('[data-undo-notice]');

async function saveAsTask(page){
  await expect(modal(page)).toBeVisible();
  await expect(page.locator('#eventGoogleCalendar option')).toHaveText(['가상 업무 (기본)']);
  await page.locator('[data-event-mode="task"]').click();
  await expect(page.locator('#eventModalTitle')).toHaveText('할 일 등록');
  await page.locator('#saveEventBtn').click();
}

for(const width of [412,1280]){
  test(`${width}px: 가족 줄 [보낼 곳]→[일정으로] 창에서 [할 일]로 만들면 줄이 바로 빠지고 [되돌리기] 알림`,async({page})=>{
    const s=await fixture(page,{width});
    await expect(line(page,`f:${famId}`)).toBeVisible();
    await pressRowAct(page,line(page,`f:${famId}`),'event');
    await saveAsTask(page);
    await expect(modal(page)).toBeHidden();
    expect(s.tasks).toHaveLength(1);
    expect(s.events).toHaveLength(0);
    await expect(line(page,`f:${famId}`)).toHaveCount(0);
    expect(s.famPatches).toHaveLength(1);
    expect(s.famPatches[0]).toMatchObject({status:'scheduled'});
    await expect(undo(page)).toContainText('일정으로 만들었어요');
    await expect(undo(page).getByRole('button',{name:'되돌리기'})).toBeVisible();
  });

  test(`${width}px: 업데이트 줄 [보낼 곳]→[일정으로] 창에서 [할 일]로 만들면 줄이 바로 빠진다`,async({page})=>{
    const s=await fixture(page,{width});
    await expect(line(page,`u:${uid(1)}`)).toBeVisible();
    await pressRowAct(page,line(page,`u:${uid(1)}`),'event');
    await saveAsTask(page);
    await expect(modal(page)).toBeHidden();
    expect(s.tasks).toHaveLength(1);
    await expect(line(page,`u:${uid(1)}`)).toHaveCount(0);
    expect(s.notePatches.length).toBeGreaterThan(0);
    await expect(undo(page)).toContainText('일정으로 만들었어요');
  });
}

test('일정으로 만들면 그대로 한 번만 빠지고, 저장이 실패하면 줄은 제자리',async({page})=>{
  const s=await fixture(page,{width:412});
  await pressRowAct(page,line(page,`f:${famId}`),'event');
  await expect(modal(page)).toBeVisible();
  await expect(page.locator('#eventGoogleCalendar option')).toHaveText(['가상 업무 (기본)']);
  await page.locator('#saveEventBtn').click();
  await expect(modal(page)).toBeHidden();
  expect(s.events).toHaveLength(1);
  await expect(line(page,`f:${famId}`)).toHaveCount(0);
  expect(s.famPatches).toHaveLength(1);
});

test('할 일 저장이 실패하면 줄은 제자리, 처리 표시도 없다',async({page})=>{
  const s=await fixture(page,{width:412,failTask:true});
  await pressRowAct(page,line(page,`f:${famId}`),'event');
  await saveAsTask(page);
  await expect(page.locator('#eventStatus')).not.toHaveText('');
  await expect(modal(page)).toBeVisible();
  await expect(line(page,`f:${famId}`)).toHaveCount(1);
  expect(s.famPatches).toHaveLength(0);
});
