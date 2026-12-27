import {test,expect} from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';

// CAL-반복일정수정(요청 5206번): 반복 일정을 저장·삭제·끌어 옮길 때 [이 일정만 / 이후 모두 / 전체]와 [취소]를 한 번 묻고,
// 반복이 아닌 일정은 지금과 똑같다. 일정 창·등록 창에는 '반복' 칸 한 줄(고르면 아래 한 줄이 펼쳐짐). 서버는 흉내(값은 모두 지어낸 것).
const BASE=process.env.APP_E2E_ORIGIN||'http://127.0.0.1:8123';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const calendars=[{id:'own',summary:'내 캘린더',accessRole:'owner',backgroundColor:'#336699'},{id:'second',summary:'둘째 캘린더',accessRole:'writer',backgroundColor:'#557755'}];
const iso=(d,t)=>new Date(`${d}T${t}:00+09:00`).toISOString();
const SER='ser_20261021T010000Z',CX='cx_20261022T010000Z';
const UNDO={v:1,calendar_id:'own',steps:[{op:'delete',id:'synthetic'}]};
// 회차가 아니라 묶음 자체(본 일정 id)로 열릴 때의 답: 첫 회 날짜, recurringEventId 없음.
const MASTER={id:'ser',calendarId:'own',title:'합성 주간 회의',start:iso('2026-10-07','10:00'),end:iso('2026-10-07','11:00'),allDay:false,description:'메모',location:'가상 회의실',organizationIds:[],source:'google',recurring:true,recurringEventId:null,etag:'"m-ser"'};
const SIZES=[['PC 1280',{width:1280,height:844}],['폰 412',{width:412,height:915}],['폰 360',{width:360,height:780}],['폰 344',{width:344,height:882}]];
test.use({timezoneId:'Asia/Seoul'});
// oldServer = 범위를 모르는 옛 서버(etag·series 칸이 없다).
async function open(page,{oldServer=false,view='week',over={}}={}){
  const base={description:'메모',location:'가상 회의실',organizationIds:[],source:'google',allDay:false};
  const mark=e=>oldServer?e:{...e,etag:'"e-'+e.id+'"',recurringEventId:e.recurring?e.id.split('_')[0]:null};
  const state={writes:[],reads:0,gate:null,readFail:null,failDelete:false,partialOnce:false,events:[
    mark({...base,id:SER,calendarId:'own',title:'합성 주간 회의',start:iso('2026-10-21','10:00'),end:iso('2026-10-21','11:00'),recurring:true}),
    mark({...base,id:CX,calendarId:'own',title:'합성 월말 마감',start:iso('2026-10-22','10:00'),end:iso('2026-10-22','11:00'),recurring:true}),
    mark({...base,id:'one',calendarId:'own',title:'합성 한 번 일정',start:iso('2026-10-20','10:00'),end:iso('2026-10-20','11:00'),recurring:false})
  ]};
  const series={[SER]:{id:'ser',etag:'"m-ser"',rule:{freq:'weekly',interval:1,days:[3],until:null,count:null},text:'매주 수',complex:false,first:false,locked:false},[CX]:{id:'cx',etag:'"m-cx"',rule:null,text:'매월 말일',complex:true,first:false,locked:false}};
  for(const id of Object.keys(over))Object.assign(series[id],over[id]);
  await page.clock.setFixedTime(new Date('2026-10-20T00:00:00Z'));
  await installViewPrefsServer(page,{calendar_view:view});
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===BASE)return route.continue();
    if(url.origin!==SB)return route.abort();
    const ok=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
    const user={id:'recur-user',email:'qa@example.org',user_metadata:{display_name:'QA'}};
    if(url.pathname==='/auth/v1/token')return ok({access_token:'synthetic',refresh_token:'synthetic',expires_at:4102444800,user});
    if(url.pathname==='/auth/v1/user')return ok(user);
    if(url.pathname==='/rest/v1/app_workspace_members')return ok([{workspace_id:'recur-ws',user_id:user.id,role:'owner'}]);
    if(url.pathname==='/rest/v1/app_workspaces')return ok([{id:'recur-ws',name:'QA'}]);
    if(url.pathname==='/rest/v1/app_profiles')return ok([{user_id:user.id,display_name:'QA'}]);
    if(url.pathname==='/functions/v1/google-calendar'){
      const action=url.searchParams.get('action');
      if(req.method()==='POST'){
        const body=req.postDataJSON();state.writes.push(body);
        if(body.action==='undo-series')return ok({ok:true});
        if(body.action==='delete-event'){if(state.failDelete)return ok({ok:false,partial_failure:true,failed_stage:'write',scope:body.scope,message:'삭제 결과를 확인하지 못했어요. 달력에서 확인해 주세요.'});state.events=state.events.filter(e=>e.id!==body.event_id);return ok(body.scope?{ok:true,scope:body.scope,undo:UNDO}:{ok:true})}
        if(body.action==='create-event'){const made=mark({...base,id:'made',calendarId:body.calendar_id,title:body.title,start:body.start_iso||body.start_date,end:body.end_iso||body.end_date,allDay:!!body.all_day,location:body.location||'',description:body.memo||'',recurring:!!body.recurrence});state.events.push(made);return ok({ok:true,event:made})}
        if(body.event_id==='ser')return ok({ok:true,scope:body.scope,event:MASTER,undo:UNDO});
        const ev=state.events.find(e=>e.id===body.event_id&&e.calendarId===body.calendar_id);
        if(body.scope&&state.partialOnce){state.partialOnce=false;return ok({ok:false,partial_failure:true,failed_stage:'split',scope:body.scope,message:'저장을 끝내지 못해 이후 일정이 두 벌로 보일 수 있어요. 다시 저장하면 이어서 마무리해요.',event:{...ev}})}
        Object.assign(ev,{title:body.title,location:body.location??ev.location,start:body.start_iso,end:body.end_iso});
        if(body.scope==='following')ev.id='next_'+ev.id.split('_')[1];
        return ok(body.scope?{ok:true,scope:body.scope,event:{...ev},undo:UNDO}:{ok:true,event:{...ev}});
      }
      if(action==='event'){state.reads++;if(state.gate)await state.gate;if(state.readFail)return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:state.readFail})})}
      if(action==='event'&&url.searchParams.get('eventId')==='ser'&&!oldServer)return ok({event:{...MASTER,series:{...series[SER],first:true,master:true}},eventColors:{}});
      if(action==='event'){const e=state.events.find(x=>x.id===url.searchParams.get('eventId'));return ok({event:e&&!oldServer&&e.recurring?{...e,series:series[e.id]||null}:e,eventColors:{}})}
      const status={connected:true,enabled:true,selected:['own','second'],calendars,colors:{},eventColors:{}};
      return ok(action==='events'?{...status,events:state.events.map(e=>({...e}))}:status);
    }
    if(url.pathname==='/functions/v1/google-tasks')return ok({connected:true,authorized:true,tasks:[],links:[],meeting_links:[]});
    return ok([]);
  });
  await openSignedIn(page, BASE+'/app/?view=calendar', 'qa@example.org');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:15000});
  await expect.poll(()=>page.evaluate(()=>!!window.__KPTU_CALENDAR_INTERACTIONS_READY__&&!!window.KPTUCalendarEvents&&(window.__KPTU_GOOGLE_EVENTS__||[]).length>=3)).toBe(true);
  return state;
}
const openEvent=async(page,id)=>{
  await page.evaluate(id=>window.KPTUCalendarEvents.open(id,'own'),id);
  await expect(page.locator('#ciGoogleModal')).toBeVisible();
  await expect(page.locator('#ciGoogleSave')).toBeEnabled();
};
const ask=page=>page.locator('.kptu-ask');
const picks=page=>ask(page).locator('[data-ask-pick]');
// 묻는 창이 화면 안에 있고 폰 하단바에 가리지 않는다.
async function askFits(page){
  const r=await page.evaluate(()=>{const a=document.querySelector('.kptu-ask').getBoundingClientRect(),t=document.querySelector('.mobile-tabs'),tr=t&&getComputedStyle(t).display!=='none'&&t.getClientRects().length?t.getBoundingClientRect():null;return {left:a.left,right:a.right,top:a.top,bottom:a.bottom,w:innerWidth,h:innerHeight,tab:tr?tr.top:null}});
  expect(r.left).toBeGreaterThanOrEqual(0);expect(r.right).toBeLessThanOrEqual(r.w+0.5);expect(r.top).toBeGreaterThanOrEqual(0);expect(r.bottom).toBeLessThanOrEqual((r.tab??r.h)+0.5);
}
// 반복 칸이 창 폭을 넘지 않는다(가로 스크롤 없음).
const repeatFits=page=>page.evaluate(()=>{const card=document.querySelector('#ciGoogleModal .modal-card'),box=document.querySelector('#ciGoogleRepeat').getBoundingClientRect(),c=card.getBoundingClientRect();return card.scrollWidth<=card.clientWidth+1&&box.left>=c.left-0.5&&box.right<=c.right+0.5});

for(const [name,viewport] of SIZES)test.describe(name,()=>{
  test.use({viewport});
  test('반복 일정 저장: 한 번 묻고(세 가지 + 취소), 취소는 아무것도 보내지 않고, 고르면 그 범위로 한 번만 저장 · 되돌리기',async({page})=>{
    const state=await open(page);
    await openEvent(page,SER);
    const repeat=page.locator('#ciGoogleRepeat');
    await expect(repeat.locator('.cal-repeat-freq')).toHaveValue('weekly');
    await expect(repeat.locator('.cal-repeat-days [aria-pressed="true"]')).toHaveText(['수']);
    await expect(repeat.locator('.cal-repeat-more')).toBeVisible();
    expect(await repeatFits(page)).toBe(true);
    await expect(page.locator('#ciGoogleCalendar')).toBeEnabled();
    await expect(page.locator('#ciGoogleCalendarHint')).toHaveText('');
    await page.screenshot({path:`test-results/recurring-window-${viewport.width}.png`}).catch(()=>{});
    await page.locator('#ciGoogleTitle').fill('바뀐 주간 회의');
    await page.locator('#ciGoogleSave').click();
    await expect(ask(page).locator('.kptu-ask-text')).toHaveText('반복 일정 수정');
    await expect(picks(page)).toHaveText(['이 일정만','이후 모두','전체']);
    await expect(ask(page).getByRole('button',{name:'취소'})).toBeVisible();
    await askFits(page);
    await page.screenshot({path:`test-results/recurring-ask-${viewport.width}.png`}).catch(()=>{});
    await ask(page).getByRole('button',{name:'취소'}).click();
    await expect(ask(page)).toHaveCount(0);
    await expect(page.locator('#ciGoogleModal')).toBeVisible();
    await expect(page.locator('#ciGoogleTitle')).toHaveValue('바뀐 주간 회의');
    expect(state.writes).toEqual([]);
    await page.locator('#ciGoogleSave').click();
    await picks(page).filter({hasText:'이후 모두'}).click();
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toMatchObject({action:'update-event',calendar_id:'own',event_id:SER,title:'바뀐 주간 회의',scope:'following',etag:'"e-'+SER+'"',series_etag:'"m-ser"'});
    expect(state.writes[0].request_id).toMatch(/^[0-9a-f-]{36}$/);
    expect('recurrence' in state.writes[0]).toBe(false);
    expect('target_calendar_id' in state.writes[0]).toBe(false);
    const notice=page.locator('[data-undo-notice]');
    await expect(notice).toContainText('Google 일정을 수정했습니다.');
    await notice.getByRole('button',{name:'되돌리기'}).click();
    await expect.poll(()=>state.writes.length).toBe(2);
    expect(state.writes[1]).toEqual({action:'undo-series',calendar_id:'own',undo:UNDO});
    await expect(notice).toContainText('반복 일정을 되돌렸어요.');
  });
  test('반복이 아닌 일정은 지금과 똑같다(묻지 않고 범위 없이 저장) · 반복을 고르면 아래 한 줄이 펼쳐지고 규칙과 함께 저장',async({page})=>{
    const state=await open(page);
    await openEvent(page,'one');
    const repeat=page.locator('#ciGoogleRepeat');
    await expect(repeat.locator('.cal-repeat-freq')).toHaveValue('none');
    await expect(repeat.locator('.cal-repeat-freq option')).toHaveText(['반복 안 함','매일','매주','매월','매년']);
    await expect(repeat.locator('.cal-repeat-more')).toBeHidden();
    await page.locator('#ciGoogleTitle').fill('고친 한 번 일정');
    await page.locator('#ciGoogleSave').click();
    await expect.poll(()=>state.writes.length).toBe(1);
    await expect(ask(page)).toHaveCount(0);
    for(const key of ['scope','recurrence','request_id','etag','series_etag'])expect(key in state.writes[0]).toBe(false);
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    await openEvent(page,'one');
    await repeat.locator('.cal-repeat-freq').selectOption('weekly');
    await expect(repeat.locator('.cal-repeat-more')).toBeVisible();
    await expect(repeat.locator('.cal-repeat-days [aria-pressed="true"]')).toHaveText(['화']);
    await repeat.locator('.cal-repeat-days button',{hasText:'목'}).click();
    await repeat.locator('.cal-repeat-interval').fill('2');
    await repeat.locator('.cal-repeat-endkind').selectOption('count');
    await repeat.locator('.cal-repeat-count input').fill('6');
    expect(await repeatFits(page)).toBe(true);
    await page.screenshot({path:`test-results/recurring-rule-${viewport.width}.png`}).catch(()=>{});
    await page.locator('#ciGoogleSave').click();
    await expect.poll(()=>state.writes.length).toBe(2);
    await expect(ask(page)).toHaveCount(0);
    expect(state.writes[1]).toMatchObject({event_id:'one',scope:'this',recurrence:{freq:'weekly',interval:2,days:[2,4],count:6}});
  });
  test('규칙을 바꾸면 이후 모두·전체만 고른다 · 앱이 나타낼 수 없는 규칙은 글로만 보이고 손대지 않는다',async({page})=>{
    const state=await open(page);
    await openEvent(page,SER);
    await page.locator('#ciGoogleRepeat .cal-repeat-freq').selectOption('daily');
    await page.locator('#ciGoogleSave').click();
    await expect(picks(page)).toHaveText(['이후 모두','전체']);
    await picks(page).filter({hasText:'전체'}).click();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toMatchObject({scope:'all',recurrence:{freq:'daily',interval:1}});
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    await openEvent(page,CX);
    const freq=page.locator('#ciGoogleRepeat .cal-repeat-freq');
    await expect(freq).toHaveValue('keep');
    await expect(freq.locator('option:checked')).toHaveText('매월 말일');
    await expect(page.locator('#ciGoogleRepeat .cal-repeat-more')).toBeHidden();
    await page.locator('#ciGoogleLocation').fill('다른 회의실');
    await page.locator('#ciGoogleSave').click();
    await expect(picks(page)).toHaveText(['이 일정만','이후 모두','전체']);
    await picks(page).filter({hasText:'이 일정만'}).click();
    await expect.poll(()=>state.writes.length).toBe(2);
    expect(state.writes[1]).toMatchObject({event_id:CX,scope:'this',location:'다른 회의실'});
    expect('recurrence' in state.writes[1]).toBe(false);
  });
  test('캘린더를 바꾸면 전체만 고른다 · 삭제도 한 번 묻고(반복이 아닌 일정은 지금 확인 그대로) 되돌리기',async({page})=>{
    const state=await open(page);
    await openEvent(page,SER);
    await page.locator('#ciGoogleCalendar').selectOption('second');
    await page.locator('#ciGoogleSave').click();
    await expect(picks(page)).toHaveText(['전체']);
    await ask(page).getByRole('button',{name:'취소'}).click();
    expect(state.writes).toEqual([]);
    await page.locator('#ciGoogleDelete').click();
    await expect(ask(page).locator('.kptu-ask-text')).toHaveText('반복 일정 삭제');
    await expect(picks(page)).toHaveText(['이 일정만','이후 모두','전체']);
    await askFits(page);
    await picks(page).filter({hasText:'이 일정만'}).click();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toEqual({action:'delete-event',calendar_id:'own',event_id:SER,scope:'this',series_etag:'"m-ser"'});
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    const notice=page.locator('[data-undo-notice]');
    await expect(notice).toContainText('Google 일정을 삭제했습니다.');
    await notice.getByRole('button',{name:'되돌리기'}).click();
    await expect.poll(()=>state.writes.length).toBe(2);
    expect(state.writes[1].action).toBe('undo-series');
    await openEvent(page,'one');
    await page.locator('#ciGoogleDelete').click();
    await expect(ask(page).locator('.kptu-ask-text')).toHaveText('이 Google 일정을 삭제할까요?');
    await ask(page).getByRole('button',{name:'삭제'}).click();
    await expect.poll(()=>state.writes.length).toBe(3);
    expect(state.writes[2]).toEqual({action:'delete-event',calendar_id:'own',event_id:'one'});
  });
  test('옛 서버(범위를 모름)면 지금 그대로: 묻지 않고 그 회차만, 반복 칸·캘린더는 고르지 못한다',async({page})=>{
    const state=await open(page,{oldServer:true});
    await openEvent(page,SER);
    await expect(page.locator('#ciGoogleRepeat .cal-repeat-freq')).toBeDisabled();
    await expect(page.locator('#ciGoogleRepeat .cal-repeat-freq option:checked')).toHaveText('반복 일정');
    await expect(page.locator('#ciGoogleCalendar')).toBeDisabled();
    await expect(page.locator('#ciGoogleCalendarHint')).toHaveText('반복 일정은 Google 캘린더에서 옮겨 주세요');
    await page.locator('#ciGoogleTitle').fill('옛 서버 저장');
    await page.locator('#ciGoogleSave').click();
    await expect.poll(()=>state.writes.length).toBe(1);
    await expect(ask(page)).toHaveCount(0);
    for(const key of ['scope','recurrence','request_id'])expect(key in state.writes[0]).toBe(false);
  });
  test('새 일정에도 같은 반복 칸: 고르지 않으면 지금 그대로, 고르면 규칙과 함께 만든다 · 창을 연 뒤 항목 수가 바뀌지 않는다',async({page})=>{
    const state=await open(page);
    await page.evaluate(()=>document.querySelector('#newEventBtn').click());
    await expect(page.locator('#eventModal')).toBeVisible();
    const repeat=page.locator('#eventRepeat');
    const shape=()=>page.evaluate(()=>[document.querySelectorAll('#eventRepeat .cal-repeat-freq option').length,document.querySelector('#eventRepeat .cal-repeat-more').hidden,document.querySelector('#eventRepeat .cal-repeat-freq').disabled]);
    const first=await shape();
    expect(first).toEqual([5,true,false]);
    await expect(page.locator('#eventGoogleCalendar')).toHaveValue('own');
    expect(await shape()).toEqual(first);
    await page.locator('#eventTitle').fill('합성 새 반복');
    await repeat.locator('.cal-repeat-freq').selectOption('monthly');
    await expect(repeat.locator('.cal-repeat-more')).toBeVisible();
    await expect(repeat.locator('.cal-repeat-days')).toBeHidden();
    await repeat.locator('.cal-repeat-endkind').selectOption('until');
    await repeat.locator('.cal-repeat-until').fill('2027-03-31');
    expect(await page.evaluate(()=>{const c=document.querySelector('#eventModal .modal-card');return c.scrollWidth<=c.clientWidth+1})).toBe(true);
    await page.screenshot({path:`test-results/recurring-create-${viewport.width}.png`}).catch(()=>{});
    await page.locator('#saveEventBtn').click();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toMatchObject({action:'create-event',title:'합성 새 반복',recurrence:{freq:'monthly',interval:1,until:'2027-03-31'}});
    await expect(page.locator('#eventModal')).toBeHidden();
    await page.evaluate(()=>document.querySelector('#newEventBtn').click());
    await expect(repeat.locator('.cal-repeat-freq')).toHaveValue('none');
    await page.locator('#eventTitle').fill('합성 새 일정');
    await page.locator('#saveEventBtn').click();
    await expect.poll(()=>state.writes.length).toBe(2);
    expect('recurrence' in state.writes[1]).toBe(false);
  });
});

test.describe('PC 1280 묶음 id·실패 알림',()=>{
  test.use({viewport:{width:1280,height:844}});
  test('본 일정 id로 열린 창(어느 날인지 모름)은 저장·삭제 모두 전체만 고르게 한다',async({page})=>{
    const state=await open(page);
    await openEvent(page,'ser');
    await expect(page.locator('#ciGoogleRepeat .cal-repeat-freq')).toHaveValue('weekly');
    await page.locator('#ciGoogleTitle').fill('묶음 이름');
    await page.locator('#ciGoogleSave').click();
    await expect(picks(page)).toHaveText(['전체']);
    await ask(page).getByRole('button',{name:'취소'}).click();
    await page.locator('#ciGoogleDelete').click();
    await expect(ask(page).locator('.kptu-ask-text')).toHaveText('반복 일정 삭제');
    await expect(picks(page)).toHaveText(['전체']);
    await ask(page).getByRole('button',{name:'취소'}).click();
    expect(state.writes).toEqual([]);
    await page.locator('#ciGoogleSave').click();
    await picks(page).filter({hasText:'전체'}).click();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toMatchObject({event_id:'ser',scope:'all',title:'묶음 이름'});
  });
  test('삭제 결과를 모른다고 서버가 답하면 삭제했다고 하지 않고 그대로 알린다(창은 열려 있다)',async({page})=>{
    const state=await open(page);state.failDelete=true;
    await openEvent(page,SER);
    await page.locator('#ciGoogleDelete').click();
    await picks(page).filter({hasText:'이후 모두'}).click();
    await expect(page.locator('#ciGoogleStatus')).toHaveText('삭제 결과를 확인하지 못했어요. 달력에서 확인해 주세요.');
    await expect(page.locator('#ciGoogleModal')).toBeVisible();
    await expect(page.locator('[data-undo-notice]')).toHaveCount(0);
    await expect(page.locator('#toast')).not.toContainText('삭제했습니다');
  });
  test('저장을 끝내지 못했다는 답 뒤 같은 내용으로 다시 저장하면 같은 요청 번호로 보낸다(서버가 이어서 마무리)',async({page})=>{
    const state=await open(page);state.partialOnce=true;
    await openEvent(page,SER);
    await page.locator('#ciGoogleTitle').fill('바뀐 주간 회의');
    await page.locator('#ciGoogleSave').click();
    await picks(page).filter({hasText:'이후 모두'}).click();
    await expect(page.locator('#ciGoogleStatus')).toContainText('다시 저장하면 이어서 마무리해요');
    await expect(page.locator('#ciGoogleModal')).toBeVisible();
    await expect(page.locator('#ciGoogleSave')).toBeEnabled();
    await page.locator('#ciGoogleSave').click();
    await picks(page).filter({hasText:'이후 모두'}).click();
    await expect.poll(()=>state.writes.length).toBe(2);
    expect(state.writes[1].request_id).toBe(state.writes[0].request_id);
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
  });
});

test.describe('PC 1280 끌어 옮기기',()=>{
  test.use({viewport:{width:1280,height:844}});
  test('반복 일정을 끌어 놓으면 한 번 묻는다: 취소 = 옮기지 않음, 전체 = 그 범위로 저장 · 되돌리기',async({page})=>{
    const state=await open(page);
    const card=page.locator(`#calendarWeek .cwv-timeline [data-google-event="${SER}"]`);
    await expect(card).toHaveAttribute('data-drag','timed');
    await expect.poll(()=>page.evaluate(()=>!!window.__KPTU_CALENDAR_DRAG_READY__)).toBe(true);
    const drag=async()=>{
      await page.evaluate(()=>new Promise(done=>{const root=document.querySelector('#calendarWeek');let quiet=0,dirty=false;new MutationObserver(()=>{dirty=true}).observe(root,{childList:true,subtree:true});const tick=()=>{if(dirty){dirty=false;quiet=0}else quiet++;if(quiet>=10)done();else requestAnimationFrame(tick)};requestAnimationFrame(tick)}));
      const b=await card.boundingBox();
      await page.mouse.move(b.x+b.width/2,b.y+10);await page.mouse.down();
      await page.mouse.move(b.x+b.width/2,b.y+30,{steps:3});await page.mouse.move(b.x+b.width/2,b.y+10+48,{steps:4});
      await page.mouse.up();
    };
    await drag();
    await expect(ask(page).locator('.kptu-ask-text')).toHaveText('반복 일정 수정');
    await expect(picks(page)).toHaveText(['이 일정만','이후 모두','전체']);
    await ask(page).getByRole('button',{name:'취소'}).click();
    await expect(ask(page)).toHaveCount(0);
    expect(state.writes).toEqual([]);
    await expect(page.locator('[data-undo-notice]')).toHaveCount(0);
    await expect(page.locator(`.cwv-day[data-date="2026-10-21"] [data-google-event="${SER}"]`)).toBeVisible();
    await drag();
    await picks(page).filter({hasText:'전체'}).click();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toMatchObject({action:'update-event',event_id:SER,scope:'all',series_etag:'"m-ser"',start_iso:iso('2026-10-21','11:00'),end_iso:iso('2026-10-21','12:00')});
    const notice=page.locator('[data-undo-notice]');
    await expect(notice).toContainText('옮김 · 전체');
    await notice.getByRole('button',{name:'되돌리기'}).click();
    await expect.poll(()=>state.writes.length).toBe(2);
    expect(state.writes[1]).toEqual({action:'undo-series',calendar_id:'own',undo:UNDO});
    await expect(notice).toContainText('반복 일정을 되돌렸어요.');
  });
  test('끌어 옮기기가 끝나지 못했다는 답 뒤 같은 자리로 다시 끌면 같은 요청 번호로 보낸다',async({page})=>{
    const state=await open(page);state.partialOnce=true;
    const card=page.locator(`#calendarWeek .cwv-timeline [data-google-event="${SER}"]`);
    await expect(card).toHaveAttribute('data-drag','timed');
    await expect.poll(()=>page.evaluate(()=>!!window.__KPTU_CALENDAR_DRAG_READY__)).toBe(true);
    for(const round of [1,2]){
      await page.evaluate(()=>new Promise(done=>{const root=document.querySelector('#calendarWeek');let quiet=0,dirty=false;new MutationObserver(()=>{dirty=true}).observe(root,{childList:true,subtree:true});const tick=()=>{if(dirty){dirty=false;quiet=0}else quiet++;if(quiet>=10)done();else requestAnimationFrame(tick)};requestAnimationFrame(tick)}));
      const b=await card.boundingBox();
      await page.mouse.move(b.x+b.width/2,b.y+10);await page.mouse.down();
      await page.mouse.move(b.x+b.width/2,b.y+30,{steps:3});await page.mouse.move(b.x+b.width/2,b.y+10+48,{steps:4});
      await page.mouse.up();
      await picks(page).filter({hasText:'이후 모두'}).click();
      await expect.poll(()=>state.writes.length).toBe(round);
      if(round===1)await expect(page.locator('#toast')).toContainText('다시 저장하면 이어서 마무리해요');
    }
    expect(state.writes[1].request_id).toBe(state.writes[0].request_id);
    expect(state.writes[1]).toMatchObject({scope:'following',start_iso:iso('2026-10-21','11:00')});
  });
});

// 검증에서 나온 것(e3422c686 확인 뒤): 흐려진 묻는 창 · 잘린 횟수 · 기기 모양 날짜 칸 · 여는 동안 밀리는 자리 · 초대받은 일정 삭제 · 창 밖 삭제의 판 · 누르고 있는 Enter.
const gate=state=>{let go;state.gate=new Promise(r=>{go=r});return ()=>{state.gate=null;go()}};
// 묻는 창 안이 넘치지 않고(아래가 흐려지지 않음), 고르는 줄 아래 끝을 눌러도 [취소]가 받지 않는다.
const askWhole=page=>page.evaluate(()=>{const p=document.querySelector('.kptu-ask'),last=[...p.querySelectorAll('[data-ask-pick]')].at(-1),b=last?.getBoundingClientRect(),no=p.querySelector('.kptu-ask-actions button'),n=no?.getBoundingClientRect(),at=(x,y)=>document.elementFromPoint(x,y)?.closest('button');return {over:p.scrollHeight-p.clientHeight,faded:p.dataset.scrollBelow||'',mask:getComputedStyle(p).maskImage,pick:!no||!last||at(n.left+n.width/2,b.bottom-1)===last,cancel:!no||!last||(at(n.left+n.width/2,n.top+n.height/2-21)===no&&at(n.left+n.width/2,n.top+n.height/2+21)===no)}});
const WHOLE={over:0,faded:'',mask:'none',pick:true,cancel:true};
for(const [name,viewport] of SIZES.filter(([n])=>n!=='폰 360'))test.describe(name+' 검증 뒤 손질',()=>{
  test.use({viewport});
  test('묻는 창은 넘치지 않아 아래가 흐려지지 않는다(저장·삭제·공용 묻는 창 모두)',async({page})=>{
    await open(page);await openEvent(page,SER);
    for(const id of ['#ciGoogleSave','#ciGoogleDelete']){
      await page.locator(id).click();await expect(ask(page)).toBeVisible();
      expect(await askWhole(page)).toEqual(WHOLE);
      await page.keyboard.press('Escape');await expect(ask(page)).toHaveCount(0);
    }
    for(const kind of ['choice','foot','check','confirm','note','text','date']){
      await page.evaluate(async kind=>{
        const m={...await import('./small-notice.js'),...await import('./ask-pick.js')},a=document.querySelector('#ciGoogleSave'),choices=[{value:'a',label:'가'},{value:'b',label:'나',note:'설명'}];
        void ({choice:()=>m.askChoice(a,{text:'고르기',choices,cancel:'취소'}),foot:()=>m.askChoice(a,{text:'고르기',choices,foot:'아래 글'}),check:()=>m.askChoice(a,{choices,check:{label:'함께'},cancel:'취소'}),confirm:()=>m.askConfirm(a,{text:'할까요?'}),note:()=>m.askConfirm(a,{text:'할까요?',note:'설명',danger:true}),text:()=>m.askText(a,{text:'이름'}),date:()=>m.askDate(a,{text:'날짜'})})[kind]();
      },kind);
      await expect(ask(page)).toBeVisible();
      expect({kind,...await askWhole(page)}).toEqual({kind,...WHOLE});
      await page.keyboard.press('Escape');await expect(ask(page)).toHaveCount(0);
    }
  });
  test('반복 횟수 세 자리가 다 보이고, 끝나는 날은 다른 날짜 칸과 같은 공용 칸이다(등록 창·수정 창)',async({page})=>{
    await open(page);
    const look=async host=>{
      const r=page.locator(host);
      await r.locator('.cal-repeat-freq').selectOption('weekly');
      await r.locator('.cal-repeat-endkind').selectOption('count');
      for(const v of ['100','730']){
        await r.locator('.cal-repeat-count input').fill(v);
        expect(await r.locator('.cal-repeat-count input').evaluate(el=>{const cs=getComputedStyle(el),c=document.createElement('canvas').getContext('2d');c.font=cs.font;return el.offsetWidth-['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((n,k)=>n+parseFloat(cs[k]),0)-16/* 위아래 화살표 */-c.measureText(el.value).width})).toBeGreaterThanOrEqual(0);
      }
      await r.locator('.cal-repeat-endkind').selectOption('until');
      await r.locator('.cal-repeat-until').fill('2027-12-31');
      await expect(r.locator('.date-field')).toHaveAttribute('data-date-text','2027.12.31 (금)');
      expect(await r.evaluate(el=>{const box=el.querySelector('.date-field'),i=box.querySelector('.cal-repeat-until'),c=document.createElement('canvas').getContext('2d'),cs=getComputedStyle(i);c.font=cs.font;const b=box.getBoundingClientRect(),e=el.querySelector('.cal-repeat-endkind').getBoundingClientRect(),h=el.getBoundingClientRect();
        return {seen:getComputedStyle(i).opacity,fits:c.measureText('2027.12.31 (금)').width<=b.width-parseFloat(cs.paddingLeft)-22,line:Math.abs(b.top-e.top)<1&&Math.abs(b.height-e.height)<1,inside:b.right<=h.right+0.5}})).toEqual({seen:'0',fits:true,line:true,inside:true});
      await r.locator('.cal-repeat-endkind').selectOption('never');
      await expect(r.locator('.date-field')).toBeHidden();
    };
    await page.evaluate(()=>document.querySelector('#newEventBtn').click());
    await expect(page.locator('#eventRepeat .cal-repeat-freq')).toBeEnabled();
    await look('#eventRepeat');
    await page.locator('#eventModal [data-close]').click();
    await openEvent(page,'one');
    await look('#ciGoogleRepeat');
  });
  for(const [what,id,patch] of [['매주',SER,{}],['매주·끝나는 날',SER,{rule:{freq:'weekly',interval:2,days:[1,3],until:'2027-12-31',count:null}}],['매주·횟수',SER,{rule:{freq:'weekly',interval:1,days:[3],until:null,count:730}}],['매일',SER,{rule:{freq:'daily',interval:1,days:[],until:null,count:null}}],['매월',SER,{rule:{freq:'monthly',interval:1,days:[],until:null,count:null}}],['나타낼 수 없는 규칙',CX,{}],['초대받은 일정',SER,{locked:true}],['반복 아님','one',null]])
  test('창을 여는 동안 반복 칸은 틀린 값을 보이지 않고 고를 수 없으며, 다 읽어도 아래가 밀리지 않는다 — '+what,async({page})=>{
    const state=await open(page,{over:patch?{[id]:patch}:{}});
    // 첫 번째는 부품을 처음 받을 때, 두 번째는 다른 일정을 본 뒤 다시 열 때.
    for(const round of [1,2]){
      const go=gate(state);
      await page.evaluate(id=>window.KPTUCalendarEvents.open(id,'own'),id);
      await expect(page.locator('#ciGoogleModal')).toBeVisible();
      const freq=page.locator('#ciGoogleRepeat .cal-repeat-freq');
      const below=()=>page.evaluate(()=>{const r=document.querySelector('#ciGoogleRepeat').getBoundingClientRect(),l=document.querySelector('#ciGoogleLocation').getBoundingClientRect();return Math.round((l.top-r.top)*10)/10});
      if(patch){await expect.poll(()=>state.reads).toBeGreaterThan(0);await page.waitForTimeout(150);await expect(freq).toBeDisabled();expect(await freq.evaluate(el=>el.selectedOptions[0]?.textContent||'')).toBe('');await expect(page.locator('#ciGoogleRepeat .cal-repeat-more')).toBeHidden()}
      const before=await below();
      go();await expect(page.locator('#ciGoogleSave')).toBeEnabled();
      expect(await below()).toBe(before);
      await expect(freq).not.toHaveValue('');
      if(id===CX){
        if(round===1){await freq.selectOption('none');expect(await below()).toBeLessThan(before);await freq.selectOption('keep')}
        else expect(await page.locator('#ciGoogleRepeat').evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(40); // 한 번 본 일정은 빈자리도 없다
      }
      await page.locator('#ciGoogleClose').click();await expect(page.locator('#ciGoogleModal')).toBeHidden();
      if(round===1){await openEvent(page,id==='one'?SER:'one');await page.locator('#ciGoogleClose').click();await expect(page.locator('#ciGoogleModal')).toBeHidden()}
      state.reads=0;
    }
  });
});
test.describe('PC 1280 삭제·Enter',()=>{
  test.use({viewport:{width:1280,height:844}});
  test('초대받은(남이 만든) 반복 일정 삭제는 이 일정만 고를 수 있다(창·창 밖 모두) — 서버가 받지 않는 범위는 보이지 않는다',async({page})=>{
    const state=await open(page,{over:{[SER]:{locked:true}}});
    await openEvent(page,SER);
    await page.locator('#ciGoogleDelete').click();
    await expect(picks(page)).toHaveText(['이 일정만']);
    await ask(page).getByRole('button',{name:'취소'}).click();
    await page.locator('#ciGoogleClose').click();
    await page.evaluate(id=>{void window.KPTUCalendarEvents.act(id,'own','delete')},SER);
    await expect(picks(page)).toHaveText(['이 일정만']);
    expect(state.writes).toEqual([]);
    await picks(page).click();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toEqual({action:'delete-event',calendar_id:'own',event_id:SER,scope:'this',series_etag:'"m-ser"'});
  });
  test('창 밖에서 바로 삭제해도 먼저 그 일정을 읽어 읽은 판을 같이 보낸다 · 이미 지워졌거나 읽지 못하면 묻지도 보내지도 않는다',async({page})=>{
    const state=await open(page);
    const remove=id=>page.evaluate(id=>{const at=document.querySelector(`#calendarWeek [data-google-event="${id}"]`);void window.KPTUCalendarEvents.act(id,'own','delete',{anchor:at})},id);
    state.readFail='잠시 뒤 다시 해 주세요.';
    await remove(SER);
    await expect(page.locator('#toast')).toContainText('잠시 뒤 다시 해 주세요.');
    await expect(ask(page)).toHaveCount(0);
    state.readFail=null;
    await remove(SER);
    await expect(picks(page)).toHaveText(['이 일정만','이후 모두','전체']);
    await picks(page).filter({hasText:'전체'}).click();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toEqual({action:'delete-event',calendar_id:'own',event_id:SER,scope:'all',series_etag:'"m-ser"'});
    state.readFail='Google Calendar 요청 실패 (410)';
    await remove(CX);
    await expect(page.locator('#toast')).toContainText('삭제된 항목입니다.');
    await expect(ask(page)).toHaveCount(0);
    expect(state.writes.length).toBe(1);
    state.readFail=null;state.reads=0;
    await remove('one'); // 반복이 아니면 지금 그대로: 읽지 않고 바로 묻는다
    await expect(ask(page).locator('.kptu-ask-text')).toHaveText('이 Google 일정을 삭제할까요?');
    expect(state.reads).toBe(0);
  });
  test("창을 여는 순간의 '반복' 칸 자리는 달력이 아는 것만으로 정한다(목록에 없는 회차·묶음 자신·옛 서버·한 번 본 모양)",async({page})=>{
    await open(page);
    expect(await page.evaluate(async()=>{
      const m=await import('./calendar-repeat.js'),id='abc_20261021T010000Z',ev={id,recurring:true,recurringEventId:'abc',etag:'"e"'},h=(...a)=>{const r=m.seriesHold(...a);return [r.none,r.hold]};
      const out=[h('one',{id:'one',recurring:false}),h(id,ev),h(id,null),h('abc',null,[ev]),h('one',null),h(id,{id,recurring:true})];
      m.keepSeriesShape(ev,true);out.push(h('abc_20261028T010000Z',{...ev,id:'abc_20261028T010000Z'}),h(id,null));
      m.keepSeriesShape(ev,false);out.push(h(id,ev));return out;
    })).toEqual([[true,false],[false,true],[false,true],[false,true],[false,false],[false,false],[false,false],[false,false],[false,true]]);
  });
  test('Enter를 누르고 있어도 묻는 창이 저절로 골라지지 않는다 · 따로 누른 Enter는 고른다',async({page})=>{
    const state=await open(page);
    await openEvent(page,SER);
    await page.locator('#ciGoogleTitle').fill('엔터 저장');
    await page.keyboard.down('Enter');
    await expect(picks(page).first()).toBeFocused();
    for(let i=0;i<3;i++)await page.keyboard.down('Enter');
    await page.waitForTimeout(100);
    await expect(ask(page)).toBeVisible();
    expect(state.writes).toEqual([]);
    await page.keyboard.up('Enter');
    await page.keyboard.press('Enter');
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0]).toMatchObject({title:'엔터 저장',scope:'this'});
  });
});
