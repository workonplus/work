import { test, expect } from '@playwright/test';
import { answerAsk } from './helpers/small-notice.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';

// CAL-저장본먼저 (2026-10-22 user request): the calendar list and month, the home 오늘 일정 and the task list show this device's
// saved copy at once with a small "새로 불러오는 중" line, then replace it wholesale with Google's answer. Without a copy they say
// "불러오는 중" (never "일정 없음") until the first answer. A failed refresh keeps the copy and says
// "최신 아님 · 마지막 확인 HH:MM" with [다시 시도]. Sign-out clears the copies. Deleting in Web2 updates the copy at once, and an
// event opened from the copy that Google no longer has is shown as 삭제된 항목 and dropped.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const APP=`${appOrigin}/app/`;
const USER={id:'cache-user',email:'cache@example.org',user_metadata:{display_name:'캐시'}};
// HOME-업무일지홈: 옛 홈 표시 사본(home-read-v1)은 홈 칸 화면과 함께 없앴다 — 달력은 더 이상 그 사본을 쓰지 않는다(HOME_KEY는 비어 있어야 한다).
const COPY_KEY='kptu_owner_cache:calendar-events-v1:cache-user',HOME_KEY='kptu_owner_cache:home-read-v1:cache-user',TASK_KEY='kptu_owner_cache:google-tasks-v2:cache-user';
const DAY=86400000;
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const kstKey=(offset=0)=>new Date(Date.parse(PAGE_NOW)+9*3600000+offset*DAY).toISOString().slice(0,10);
const at=(offset,hour)=>new Date(Date.parse(kstKey(offset)+'T00:00:00+09:00')+hour*3600000).toISOString();
const event=(id,title,offset=0,hour=10)=>({id,title,start:at(offset,hour),end:at(offset,hour+1),allDay:false,calendarId:'primary',source:'google',location:'',description:'메모',recurring:false,organizationIds:[]});
const task=(id,title)=>({id,title,taskListId:'l1',taskListTitle:'업무',due:kstKey(0)+'T00:00:00.000Z',notes:'',status:'needsAction',source:'google-task'});

function newState(){
  return {events:[event('keep','남는 일정'),event('gone','삭제할 일정',0,13)],tasks:[task('t-keep','남는 할 일'),task('t-gone','삭제할 할 일')],
    hold:false,waiters:[],failEvents:false,failTasks:false,eventCalls:0,deleted:[],trashed:[]};
}
const release=state=>{state.hold=false;state.waiters.splice(0).forEach(r=>r())};
async function mock(page,state){
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    const body=(()=>{try{return req.postDataJSON()}catch{return null}})();
    const ok=(d,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(d??null)});
    if(path==='/auth/v1/token')return ok({access_token:'cache-access',refresh_token:'cache-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:USER});
    if(path==='/auth/v1/user')return ok(USER);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/functions/v1/google-calendar'){
      const action=url.searchParams.get('action')||(method==='POST'?body?.action:'status');
      if(action==='status')return ok({connected:true,enabled:true,selected:['primary'],colors:{},eventColors:{},calendars:[{id:'primary',summary:'내 캘린더',primary:true,backgroundColor:'#4285f4',accessRole:'owner'}]});
      if(action==='events'){
        state.eventCalls++;
        if(state.hold)await new Promise(r=>state.waiters.push(r));
        if(state.failEvents)return ok({error:'Google Calendar 요청 실패'},500);
        const min=Date.parse(url.searchParams.get('timeMin')),max=Date.parse(url.searchParams.get('timeMax'));
        return ok({events:state.events.filter(e=>Date.parse(e.start)<max&&Date.parse(e.end)>min),eventColors:{}});
      }
      if(action==='event'){
        const id=url.searchParams.get('eventId'),e=state.events.find(x=>x.id===id)||state.trashed.find(x=>x.id===id);
        return e?ok({event:e,eventColors:{}}):ok({error:'Google Calendar 요청 실패 (404)'},400);
      }
      if(action==='update-event'){const e=state.events.find(x=>x.id===body.event_id);if(!e)return ok({error:'Google Calendar 요청 실패 (404)'},400);e.title=body.title;return ok({ok:true,event:e})}
      if(action==='delete-event'){state.deleted.push(body.event_id);state.events=state.events.filter(e=>e.id!==body.event_id);return ok({ok:true})}
      return ok({});
    }
    if(path==='/functions/v1/google-tasks'){
      const action=url.searchParams.get('action');
      if(action==='overview'){
        if(state.hold)await new Promise(r=>state.waiters.push(r));
        if(state.failTasks)return ok({error:'Google Tasks 요청 실패'},500);
        return ok({connected:true,authorized:true,needs_reconnect:false,pending_scope:'all',tasks:state.tasks});
      }
      if(action==='links')return ok({links:[],meeting_links:[]});
      return ok({links:[],tasks:[]});
    }
    if(path.startsWith('/functions/v1/'))return ok({});
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:'ws-cache',user_id:USER.id,role:'owner'}]);
    if(path==='/rest/v1/app_workspaces')return ok([{id:'ws-cache',slug:'public-institutions',name:'웹2'}]);
    if(path==='/rest/v1/app_profiles')return ok([{user_id:USER.id,display_name:'캐시'}]);
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path.startsWith('/rest/v1/'))return ok([]);
    return ok({});
  });
}
async function signIn(page,view){
  await openSignedIn(page, APP+'?view='+view, USER.email);
  await ready(page);
}
async function ready(page){
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:15000});
}
const copy=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),COPY_KEY).catch(()=>'navigating');
const copiedIds=async page=>{const v=await copy(page);return v&&v!=='navigating'?[...new Set(Object.values(v.ranges).flatMap(r=>r.events.map(e=>e.id)))].sort():v};
const listEvent=(page,id)=>page.locator(`#calendarList [data-google-event="${id}"]`);
const fresh=page=>page.locator('#calendarFreshness');

for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
  test.describe(`calendar list at ${viewport.width}px`,()=>{
    test.use({viewport});
    test.beforeEach(async({page})=>{await installViewPrefsServer(page,{calendar_view:'list'})});

    test('saved copy shows at once, then the fresh answer replaces it wholesale',async({page})=>{
      const state=newState();await mock(page,state);
      await signIn(page,'calendar');
      await expect(listEvent(page,'gone')).toBeVisible();
      await expect.poll(()=>copiedIds(page)).toEqual(['gone','keep']);
      await expect(fresh(page)).toBeHidden();
      expect(JSON.stringify(await copy(page))).not.toContain('메모');
      // Deleted elsewhere; the next visit's read is held so the copy is what the screen shows first.
      state.events=state.events.filter(e=>e.id!=='gone');state.hold=true;
      await page.reload();await ready(page);
      await expect(listEvent(page,'gone')).toBeVisible();
      await expect(listEvent(page,'keep')).toBeVisible();
      await expect(fresh(page)).toHaveAttribute('data-freshness','refresh');await expect(fresh(page).locator('[data-wait]')).toHaveCount(1);
      await expect(page.locator('#calendarList .clv-day').first().locator('[data-wait]')).toHaveCount(0);
      release(state);
      await expect(listEvent(page,'gone')).toHaveCount(0);
      await expect(listEvent(page,'keep')).toBeVisible();
      await expect(fresh(page)).toBeHidden();
      await expect.poll(()=>copiedIds(page)).toEqual(['keep']);
      expect(await page.evaluate(k=>localStorage.getItem(k),HOME_KEY)).toBeNull();
    });

    test('without a copy the list says 불러오는 중, never 일정 없음, until the first answer',async({page})=>{
      const state=newState();state.hold=true;await mock(page,state);
      await signIn(page,'calendar');
      await expect(fresh(page)).toHaveAttribute('data-freshness','loading');await expect(fresh(page).locator('[data-wait]')).toHaveCount(1);
      await expect(page.locator('#calendarList .clv-day').nth(3).locator('[data-wait]')).toHaveCount(1);await expect(page.locator('#calendarList .clv-day').nth(3)).not.toContainText('일정 없음');
      await expect(page.locator('#calendarList')).not.toContainText('일정 없음');
      release(state);
      await expect(listEvent(page,'keep')).toBeVisible();
      await expect(page.locator('#calendarList .clv-day').nth(3)).toContainText('일정 없음');
      await expect(page.locator('#calendarList [data-wait]')).toHaveCount(0);
      await expect(fresh(page)).toBeHidden();
    });

    test('a failed refresh keeps the copy and says it is not the latest with a retry',async({page})=>{
      const state=newState();await mock(page,state);
      await signIn(page,'calendar');
      await expect(listEvent(page,'gone')).toBeVisible();
      const saved=await copy(page),savedAt=Math.min(...Object.values(saved.ranges).map(r=>r.at));
      const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(savedAt));
      state.failEvents=true;
      await page.reload();await ready(page);
      await expect(fresh(page)).toContainText(`최신 아님 · 마지막 확인 ${clock}`);
      await expect(listEvent(page,'gone')).toBeVisible();
      await expect.poll(()=>copiedIds(page)).toEqual(['gone','keep']);
      state.failEvents=false;state.events=state.events.filter(e=>e.id!=='gone');
      await fresh(page).getByRole('button',{name:'다시 시도'}).click();
      await expect(fresh(page)).toBeHidden();
      await expect(listEvent(page,'gone')).toHaveCount(0);
    });

    test('sign-out clears the calendar, home and task copies',async({page})=>{
      const state=newState();await mock(page,state);
      await signIn(page,'calendar');
      await expect(listEvent(page,'keep')).toBeVisible();
      await expect.poll(()=>copiedIds(page)).toEqual(['gone','keep']);
      await page.evaluate(()=>window.KPTURuntime.session.write(null));
      await expect.poll(()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('kptu_owner_cache:'))).catch(()=>['navigating'])).toEqual([]);
    });
  });
}

for(const viewport of [{width:390,height:844},{width:1280,height:900}])test.describe(`saved copy follow-ups at ${viewport.width}px`,()=>{
  test.use({viewport});
  test.beforeEach(async({page})=>{await installViewPrefsServer(page,{calendar_view:'list'})});

  // UI-버튼기준 (2026-10-22): the [다시 시도] of the 최신 아님 line is a small text button next to the notice, not a full-size button.
  // HOME-업무일지홈: 홈에는 사본·'최신 아님' 줄이 없다(위 홈 그날 일정 시험의 실패 줄 + [다시]).
  for(const [view,line] of [['calendar','#calendarFreshness'],['tasks','#gtTaskSection [data-gt-fresh]']])test(`the retry of the 최신 아님 line is a small text button in ${view}`,async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,view);
    await page.waitForTimeout(500);
    state.failEvents=true;state.failTasks=true;
    await page.reload();await ready(page);
    const retry=page.locator(`${line} button[data-freshness-retry]`).first();
    await expect(retry).toBeVisible();
    const m=await retry.evaluate(el=>{const b=el.getBoundingClientRect(),s=getComputedStyle(el),hit=getComputedStyle(el,'::after'),text=el.parentElement.querySelector('.data-freshness-text');
      return {height:b.height,font:parseFloat(s.fontSize),textFont:parseFloat(getComputedStyle(text).fontSize),border:s.borderTopColor,touch:Math.max(b.height,parseFloat(hit.height)||0)}});
    expect(m.height).toBeLessThanOrEqual(28);
    expect(m.font).toBeLessThanOrEqual(m.textFont);
    expect(m.border).toBe('rgba(0, 0, 0, 0)');
    expect(m.touch).toBeGreaterThanOrEqual(44);
  });

  test('deleting an event in Web2 drops it from the copy at once',async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,'calendar');
    await listEvent(page,'gone').click();
    await expect(page.locator('#ciGoogleDelete')).toBeEnabled();
    state.hold=true;
    await page.locator('#ciGoogleDelete').click();
    await answerAsk(page,true);
    await expect.poll(()=>state.deleted).toEqual(['gone']);
    await expect.poll(()=>copiedIds(page)).toEqual(['keep']);
    expect(await page.evaluate(k=>localStorage.getItem(k),HOME_KEY)).toBeNull();
    release(state);
  });

  // S47-18: 일정 창 ⋯ 메뉴가 열린 채 뒤로가기 = 메뉴만 닫힘, [일정 삭제]로 창이 닫힌 뒤 뒤로가기는 달력에서 한 칸만(건너뛰지 않음).
  // 요청 3791 MU2-7: 일정 창 머리 ⋯(하나짜리 [일정 삭제])는 없앴다 — 창 아래 [삭제]. 지우고 나서 기록이 남지 않는지는 그대로 본다.
  test('the event window has no ⋯; [삭제] at the bottom leaves no extra entry',async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,'calendar');
    const start=await page.evaluate(()=>navigation.currentEntry.index);
    await listEvent(page,'gone').click();
    const modal=page.locator('#ciGoogleModal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('.modal-head .more-dots')).toHaveCount(0);
    await expect(page.locator('.ci-actions #ciGoogleDelete')).toHaveText('삭제');
    await page.locator('#ciGoogleDelete').click();
    await answerAsk(page,true);
    await expect(modal).toBeHidden();
    await expect.poll(()=>state.deleted).toEqual(['gone']);
    await expect.poll(()=>page.evaluate(()=>navigation.currentEntry.index)).toBe(start);
    await expect(page.locator('#calendarView')).toBeVisible();
  });

  test('an event opened from the copy that Google no longer has shows 삭제된 항목 and is dropped',async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,'calendar');
    await expect(listEvent(page,'gone')).toBeVisible();
    state.events=state.events.filter(e=>e.id!=='gone');state.hold=true;
    await page.reload();await ready(page);
    await expect(fresh(page)).toHaveAttribute('data-freshness','refresh');await expect(fresh(page).locator('[data-wait]')).toHaveCount(1);
    await listEvent(page,'gone').click();
    await expect(page.locator('#ciGoogleStatus')).toContainText('삭제된 항목');
    await expect(page.locator('#ciGoogleSave')).toBeDisabled();
    await expect(listEvent(page,'gone')).toHaveCount(0);
    await expect.poll(()=>copiedIds(page)).toEqual(['keep']);
    release(state);
  });

  // HOME-업무일지홈: 홈은 업무일지 화면이고 표시 사본이 없다. 그날 일정은 매번 새로 읽고, 기다리는 동안 옛 일정 대신 기다림 칸,
  // 읽지 못하면 그 칸의 실패 줄 + [다시], 다시 읽으면 Google에서 지운 일정은 빠진다.
  test('home 그날 일정 reads fresh every time, waits without a stale copy, and [다시] after a failure replaces it',async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,'home');
    const schedule=page.locator('#homeView [data-journal-schedule]');
    await expect(schedule).toContainText('삭제할 일정');await expect(schedule).toContainText('남는 일정');
    expect(await page.evaluate(k=>localStorage.getItem(k),HOME_KEY)).toBeNull();
    state.hold=true;
    await page.reload();await ready(page);
    await expect(schedule.locator('[data-wait]').first()).toBeVisible();
    await expect(schedule).not.toContainText('삭제할 일정');
    state.failEvents=true;release(state);
    await expect(schedule.locator('[data-journal-failed]')).toBeVisible();
    await expect(schedule).not.toContainText('삭제할 일정');
    state.failEvents=false;state.events=state.events.filter(e=>e.id!=='gone');
    await schedule.locator('[data-journal-retry]').click();
    await expect(schedule).toContainText('남는 일정');
    await expect(schedule).not.toContainText('삭제할 일정');
    await expect(schedule.locator('[data-journal-failed]')).toHaveCount(0);
  });

  test('task list shows the copy first, says when it is not the latest, and drops a task opened from the copy that is gone',async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,'tasks');
    const body=page.locator('#gtTaskBody'),line=page.locator('#gtTaskSection [data-gt-fresh]');
    await expect(body).toContainText('삭제할 할 일');
    await expect.poll(()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null')?.tasks?.length,TASK_KEY)).toBe(2);
    state.tasks=state.tasks.filter(t=>t.id!=='t-gone');state.failTasks=true;
    await page.reload();await ready(page);
    await expect(body).toContainText('삭제할 할 일');
    await expect(line).toBeVisible();
    await expect(line).toContainText('최신 아님 · 마지막 확인');
    await expect(line.getByRole('button',{name:'다시 시도'})).toBeVisible();
    // Opening the task that is gone checks Google's latest list (now answering) and drops it.
    state.failTasks=false;
    await page.locator('#gtTaskBody [data-gt-edit="t-gone"]').first().click();
    await expect(page.locator('#gtEditStatus')).toContainText('삭제된 항목');
    await expect(page.locator('#gtSaveBtn')).toBeDisabled();
    await expect.poll(()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null')?.tasks?.map(t=>t.id),TASK_KEY)).toEqual(['t-keep']);
  });
  test('an event deleted elsewhere that Google still answers by ID is judged by the fresh list',async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,'calendar');
    await expect(listEvent(page,'gone')).toBeVisible();
    state.trashed=state.events.filter(e=>e.id==='gone');state.events=state.events.filter(e=>e.id!=='gone');state.hold=true;
    await page.reload();await ready(page);
    await expect(fresh(page)).toHaveAttribute('data-freshness','refresh');await expect(fresh(page).locator('[data-wait]')).toHaveCount(1);
    await listEvent(page,'gone').click();
    await expect(page.locator('#ciGoogleTitle')).toHaveValue('삭제할 일정');
    await expect(page.locator('#ciGoogleSave')).toBeDisabled();
    release(state);
    await expect(page.locator('#ciGoogleStatus')).toContainText('삭제된 항목');
    await expect(page.locator('#ciGoogleSave')).toBeDisabled();
    await expect(page.locator('#ciGoogleDelete')).toBeDisabled();
    await expect.poll(()=>copiedIds(page)).toEqual(['keep']);
  });

  // 서버가 실제로 보내는 꼴(400 + 'Google Calendar 요청 실패 (n)')과 status 'cancelled' 껍데기(시작·끝 없음)는 모두 삭제된 항목.
  for(const [name,answer] of [['404',{status:400,body:{error:'Google Calendar 요청 실패 (404)'}}],['410',{status:400,body:{error:'Google Calendar 요청 실패 (410)'}}],['cancelled',{status:200,body:{event:{id:'gone',title:'(제목 없음)',calendarId:'primary'},eventColors:{}}}]]){
    test(`opening a deleted event (${name}) from the saved copy shows 삭제된 항목, not an empty form with an error`,async({page})=>{
      const state=newState();await mock(page,state);
      await signIn(page,'calendar');
      await expect(listEvent(page,'gone')).toBeVisible();
      await page.route(u=>u.pathname==='/functions/v1/google-calendar'&&u.searchParams.get('action')==='event',r=>r.fulfill({status:answer.status,contentType:'application/json',body:JSON.stringify(answer.body)}));
      state.hold=true;await page.reload();await ready(page);
      await listEvent(page,'gone').click();
      await expect(page.locator('#ciGoogleStatus')).toContainText('삭제된 항목');
      await expect(page.locator('#ciGoogleSave')).toBeDisabled();
      await expect(listEvent(page,'gone')).toHaveCount(0);
      release(state);
    });
  }
  test('another Google failure (500) keeps the event in the list',async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,'calendar');
    await expect(listEvent(page,'gone')).toBeVisible();
    await page.route(u=>u.pathname==='/functions/v1/google-calendar'&&u.searchParams.get('action')==='event',r=>r.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'Google Calendar 요청 실패 (500)'})}));
    state.hold=true;await page.reload();await ready(page);
    await listEvent(page,'gone').click();
    await expect(page.locator('#ciGoogleStatus')).toContainText('(500)');
    await expect(listEvent(page,'gone')).toHaveCount(1);
    release(state);
  });

  test('editing an event in Web2 updates the copy at once',async({page})=>{
    const state=newState();await mock(page,state);
    await signIn(page,'calendar');
    await listEvent(page,'keep').click();
    await expect(page.locator('#ciGoogleSave')).toBeEnabled();
    await page.locator('#ciGoogleTitle').fill('수정한 일정');
    state.hold=true;
    await page.locator('#ciGoogleSave').click();
    await expect.poll(async()=>{const v=await copy(page);return v&&v!=='navigating'?Object.values(v.ranges).flatMap(r=>r.events).find(e=>e.id==='keep')?.title:v}).toBe('수정한 일정');
    expect(await page.evaluate(k=>localStorage.getItem(k),HOME_KEY)).toBeNull();
    await expect(listEvent(page,'keep')).toContainText('수정한 일정');
    release(state);
  });

  test('month view shows the copy first and replaces it with the fresh answer',async({page})=>{
    await installViewPrefsServer(page,{calendar_view:'month'});
    const state=newState();await mock(page,state);
    await signIn(page,'calendar');
    const grid=page.locator('#calendarGrid');
    await expect(grid).toContainText('삭제할 일정');
    await expect(fresh(page)).toBeHidden();
    state.events=state.events.filter(e=>e.id!=='gone');state.hold=true;
    await page.reload();await ready(page);
    await expect(grid).toContainText('삭제할 일정');
    await expect(fresh(page)).toHaveAttribute('data-freshness','refresh');await expect(fresh(page).locator('[data-wait]')).toHaveCount(1);
    release(state);
    await expect(grid).not.toContainText('삭제할 일정');
    await expect(grid).toContainText('남는 일정');
    await expect(fresh(page)).toBeHidden();
  });

  test('month view without a copy says 불러오는 중 until the first answer',async({page})=>{
    await installViewPrefsServer(page,{calendar_view:'month'});
    const state=newState();state.hold=true;await mock(page,state);
    await signIn(page,'calendar');
    await expect(fresh(page)).toHaveAttribute('data-freshness','loading');await expect(fresh(page).locator('[data-wait]')).toHaveCount(1);
    release(state);
    await expect(page.locator('#calendarGrid')).toContainText('남는 일정');
    await expect(fresh(page)).toBeHidden();
  });
});
