import { appOrigin } from './helpers/test-origin.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const user={id:'a11y-user',email:'a11y@example.org',user_metadata:{display_name:'접근성 QA'}};
const workspace={id:'a11y-workspace',slug:'a11y',name:'웹2'};
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const tasks=[{id:'a11y-task-1',title:'접근성 점검 할 일',taskListId:'@default',taskListTitle:'내 할 일',status:'needsAction',due:new Date(Date.parse(PAGE_NOW)+9*60*60*1000).toISOString().slice(0,10)+'T00:00:00.000Z'}];
const orgs=[{id:'a11y-org-1',workspace_id:workspace.id,name:'철도노조',aliases:['철도'],description:'철도 산하조직',organization_type:'철도·도시철도',default_assignee_name:null,active:true,created_by:user.id}];

function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}

async function mockApp(page,{eventSaveGate=null,failEventSave=false,profileSaveGate=null}={}){
  await page.route(`${SB}/**`,async route=>{
    const req=route.request();
    const url=new URL(req.url());
    const path=url.pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token')return ok({access_token:'a11y-access',refresh_token:'a11y-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user});
    if(path==='/auth/v1/user')return ok(user);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/functions/v1/google-calendar'){
      const action=url.searchParams.get('action'),body=(()=>{try{return req.postDataJSON()}catch{return {}}})();
      if(req.method()==='POST'&&body?.action==='create-event'){if(eventSaveGate)await eventSaveGate;if(failEventSave)return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'일정 저장 실패'})});return ok({ok:true,event:{id:'g-new',calendarId:body.calendar_id,title:body.title,location:String(body.location||''),description:body.memo||'',start:body.start_iso,end:body.end_iso,allDay:body.all_day}})}
      if(action==='events')return ok({events:[],eventColors:{}});
      return ok({connected:true,enabled:true,selected:['primary'],calendars:[{id:'primary',summary:'기본',primary:true,accessRole:'owner',backgroundColor:'#4285f4'}],colors:{},events:[],eventColors:{}});
    }
    if(path==='/functions/v1/push-notifications')return ok({enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'});
    if(path==='/functions/v1/google-tasks')return ok({connected:true,authorized:true,tasks,links:[]});
    if(path.startsWith('/functions/v1/'))return ok({});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:workspace.id,user_id:user.id,role:'owner',email:user.email}]);
    if(path==='/rest/v1/app_workspaces')return ok([workspace]);
    if(path==='/rest/v1/app_profiles'&&req.method()==='PATCH'){
      if(profileSaveGate)await profileSaveGate;
      return ok([]);
    }
    if(path==='/rest/v1/app_profiles')return ok([{user_id:user.id,display_name:'접근성 QA',job_title:'국장'}]);
    if(path==='/rest/v1/app_suborganizations')return req.method()==='GET'?ok(orgs):ok([]);
    if(path==='/rest/v1/app_suborganization_assignees')return ok([{organization_id:'a11y-org-1',user_id:user.id,assigned_by:user.id,created_at:'2026-09-17T00:00:00Z'}]);
    if(path==='/rest/v1/app_events'&&req.method()==='POST'){
      if(eventSaveGate)await eventSaveGate;
      if(failEventSave)return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({message:'일정 저장 실패'})});
      return ok([{id:'a11y-event-new',workspace_id:workspace.id,title:'접근성 일정',created_by:user.id}]);
    }
    if(path==='/rest/v1/app_spaces')return ok([]);
    if(path.startsWith('/rest/v1/'))return ok([]);
    return ok({});
  });
}

async function signIn(page){
  await enterLogin(page);
  await expect(page.locator('#googleLoginBtn')).toBeVisible({timeout:10000});
  await signInWithSession(page,user.email);
  await expect(page.locator('#appView')).toBeVisible({timeout:10000});
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:10000});
}

async function boot(page,viewport,options={}){
  await page.setViewportSize(viewport);
  await mockApp(page,options);
  await page.goto(`${appOrigin}/app/`);
  await signIn(page);
}

test('active navigation exposes aria-current',async({page})=>{
  await boot(page,{width:1024,height:768});
  await clickView(page,'tasks');
  await expect(page.locator('.app-nav [data-view="tasks"]')).toHaveAttribute('aria-current','page');
  await expect(page.locator('.app-nav [data-view="calendar"]')).not.toHaveAttribute('aria-current');
});

test('task grouping, month controls, and destructive task actions expose clear names',async({page})=>{
  await boot(page,{width:1024,height:768});
  await clickView(page,'tasks');
  await expect(page.locator('#taskScope')).toHaveCount(0);
  await expect(page.locator('#taskStatus')).toHaveCount(0);
  await expect(page.locator('#taskList')).toBeEmpty();
  await expect(page.locator('#gtTaskSection [data-gt-count]')).toHaveText(/할 일 \d+개/);
  await page.locator('[data-gt-edit="a11y-task-1"]').click();
  await expect(page.locator('#gtTaskModal')).toHaveAccessibleName('Google 할 일 수정');
  await expect(page.locator('#gtEditTitle')).toHaveValue('접근성 점검 할 일');
  await expect(page.locator('#gtDeleteBtn')).toHaveAccessibleName('삭제');
  await page.keyboard.press('Escape');
  await clickView(page,'calendar');
  await expect(page.locator('.calendar-toolbar')).toHaveAttribute('role','group');
  await expect(page.locator('.calendar-toolbar')).toHaveAttribute('aria-labelledby','monthTitle');
});

test('library toolbar exposes accessible navigation; the share page screen is gone',async({page})=>{
  await boot(page,{width:1024,height:768});
  await clickView(page,'library');
  // S70-54: 자료실 찾기 칸은 맨 위 칸(이름표 '자료실에서 찾기')이 겸한다.
  await expect(page.locator('label[for="gsTopInput"]')).toHaveText('업무 자료에서 찾기');
  await expect(page.locator('#documentProject')).toHaveAttribute('aria-label','사업영역 필터');
  // NOTE-게시 ③: 공유 페이지 화면은 화면째 지웠다(옛 Web1 카드도 DOMAIN-④ E2에서 없음).
  await expect(page.locator('#pagesView,#sharePagesRoot,.w1b-card,#web1BoardLegacy,#web1BoardDetailModal')).toHaveCount(0);
});

test('project creation dialog exposes semantics, keyboard close, and trigger restore',async({page})=>{
  await boot(page,{width:1024,height:768});
  await clickView(page,'projects');
  const trigger=page.locator('#newProjectBtn');
  await trigger.focus();
  await trigger.click();
  const modal=page.locator('#ps3CreateModal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('role','dialog');
  await expect(modal).toHaveAttribute('aria-modal','true');
  const labelledby=await modal.getAttribute('aria-labelledby');
  expect(labelledby).toBeTruthy();
  await expect(page.locator('#'+labelledby)).toBeVisible();
  await expect(page.locator('#ps3CreateName')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveClass(/hidden/);
  await expect(trigger).toBeFocused();
});

test('task dialog exposes semantics, closes on Escape, and restores trigger focus',async({page})=>{
  // UI-PC할일: PC 틀(761px~)·폴드 펼침(600px~, S51-13)에서 줄을 누르면 같은 수정 창이 오른쪽 상세 칸에 열린다(아래 시험). 팝업 창 시험은 팝업이 그대로인 폰 폭(599px).
  await boot(page,{width:599,height:768});
  await clickView(page,'tasks');
  // UI-할일입력: [할 일] has no [+]; the editor opens from a task row and returns focus to it.
  const trigger=page.locator('#gtTaskBody [data-gt-edit]').first();
  await trigger.focus();
  await trigger.click();
  const modal=page.locator('#gtTaskModal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('role','dialog');
  await expect(modal).toHaveAttribute('aria-modal','true');
  const labelledby=await modal.getAttribute('aria-labelledby');
  expect(labelledby).toBeTruthy();
  await expect(page.locator('#'+labelledby)).toBeVisible();
  await expect(page.locator('#gtEditTitle')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveClass(/hidden/);
  await expect(trigger).toBeFocused();
});

test('PC task detail pane is a labelled region, closes on Escape, and restores row focus',async({page})=>{
  await boot(page,{width:1024,height:768});
  await clickView(page,'tasks');
  const trigger=page.locator('#gtTaskBody [data-gt-edit]').first();
  // The first Google load replaces the "loading" body once; focus a card of the loaded list (later re-renders keep it).
  await expect.poll(async()=>{await trigger.focus();return trigger.evaluate(el=>el===document.activeElement&&el.closest('.gt-card')!==null)}).toBe(true);
  await page.keyboard.press('Enter');
  const pane=page.locator('#gtDetailPane'),editor=pane.locator('#gtTaskModal');
  await expect(editor).toBeVisible();
  await expect(pane).toHaveAttribute('aria-label','할 일 상세');
  await expect(editor).toHaveAttribute('role','region');
  await expect(editor).not.toHaveAttribute('aria-modal','true');
  const labelledby=await editor.getAttribute('aria-labelledby');
  expect(labelledby).toBeTruthy();
  await expect(page.locator('#'+labelledby)).toBeVisible();
  await expect(page.locator('#gtEditTitle')).toBeFocused();
  await page.keyboard.press('Escape');
  // Closing puts the same editor back as the phone popup (hidden) and empties the pane.
  await expect(page.locator('#gtTaskModal')).toHaveClass(/hidden/);
  await expect(pane).not.toHaveClass(/has-task/);
  await expect(trigger).toBeFocused();
});

test('task dialog wraps keyboard focus within the dialog',async({page})=>{
  await boot(page,{width:1024,height:768});
  await clickView(page,'tasks');
  await expect(page.locator('#gtTaskSection')).toBeVisible();
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
  const modal=page.locator('#gtTaskModal');
  const first=modal.locator('[data-gt-close]');
  const last=page.locator('#gtSaveBtn');
  await expect(modal).toBeVisible();
  await expect(last).toBeEnabled();
  await first.focus();
  await expect(first).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await last.focus();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
});

test('task detail stays inside a 390px mobile viewport',async({page})=>{
  await boot(page,{width:390,height:844});
  await clickView(page,'tasks');
  await page.locator('[data-gt-edit="a11y-task-1"]').click();
  const modal=page.locator('#gtTaskModal');
  await expect(modal).toBeVisible();
  const bounds=await modal.locator('.modal-card').evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,viewportWidth:innerWidth,viewportHeight:innerHeight,scrollWidth:document.documentElement.scrollWidth}});
  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(bounds.viewportWidth+1);
  expect(bounds.top).toBeGreaterThanOrEqual(0);
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.viewportHeight+1);
  expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.viewportWidth+1);
});

for(const c of [
  {name:'event',view:'calendar',trigger:'#newEventBtn',modal:'#eventModal',initial:'#eventTitle'},
  {name:'document',view:'library',trigger:'#newDocumentBtn',modal:'#documentModal',initial:'#docTitle'},
  {name:'meeting',view:'meetings',trigger:'#newMeetingBtn',modal:'#meetingModal',initial:'#meetingTitle',pick:['#bizAddMenu [data-report-new]','#reportKindSheet [data-sheet-value="meeting"]']} // MTG-더하기늘고르기: [+]는 늘 종류 고르기 창부터(BIZ-머리한줄: [+] 메뉴 › 새 사업 보고)
]){
  test(`${c.name} dialog focuses its first field and restores its trigger`,async({page})=>{
    await boot(page,{width:1024,height:768});
    if(c.view==='meetings')await clickView(page,'meetings'); // NAV-조직사업합침: [조직·사업] → 큰 탭 [사업 관리]
    else await page.locator(c.view==='team'?'#teamManageTop':`.app-nav [data-view="${c.view}"]`).click();
    const trigger=page.locator(c.trigger);
    await trigger.focus();
    await trigger.click();
    for(const pick of [c.pick||[]].flat())await page.locator(pick).click();
    await expect(page.locator(c.modal)).toBeVisible();
    await expect(page.locator(c.initial)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator(c.modal)).toHaveClass(/hidden/);
    await expect(trigger).toBeFocused();
  });
}

test('saving exposes busy and polite status semantics, then releases them on success',async({page})=>{
  const gate=deferred();
  await boot(page,{width:1024,height:768},{eventSaveGate:gate.promise});
  await clickView(page,'calendar');
  await page.locator('#newEventBtn').click();
  await expect(page.locator('#eventGoogleCalendar')).toHaveValue('primary'); // 캘린더 목록이 오기 전의 [저장]은 '캘린더를 선택해 주세요'로 끝나 저장 중이 되지 않는다
  await page.locator('#eventTitle').fill('접근성 일정');
  await page.locator('#eventStartDate').fill('2026-09-18');
  await page.locator('#eventStartTime').fill('10:00');
  await page.locator('#eventEndDate').fill('2026-09-18');
  await page.locator('#eventEndTime').fill('11:00');
  const save=page.locator('#saveEventBtn');
  await save.click();
  try{
    await expect(save).toBeDisabled();
    await expect(save).toHaveAttribute('aria-busy','true');
    await expect(page.locator('#eventStatus')).toHaveAttribute('role','status');
    await expect(page.locator('#eventStatus')).toHaveAttribute('aria-live','polite');
  }finally{
    gate.resolve();
  }
  await expect(page.locator('#eventModal')).toHaveClass(/hidden/);
  await expect(save).toBeEnabled();
  await expect(save).not.toHaveAttribute('aria-busy','true');
});

test('failed save releases busy state and announces the error',async({page})=>{
  const gate=deferred();
  await boot(page,{width:1024,height:768},{eventSaveGate:gate.promise,failEventSave:true});
  await clickView(page,'calendar');
  await page.locator('#newEventBtn').click();
  await expect(page.locator('#eventGoogleCalendar')).toHaveValue('primary'); // 캘린더 목록이 오기 전의 [저장]은 '캘린더를 선택해 주세요'로 끝나 저장 중이 되지 않는다
  await page.locator('#eventTitle').fill('실패 일정');
  await page.locator('#eventStartDate').fill('2026-09-18');
  await page.locator('#eventStartTime').fill('11:00');
  await page.locator('#eventEndDate').fill('2026-09-18');
  await page.locator('#eventEndTime').fill('12:00');
  const save=page.locator('#saveEventBtn');
  await save.click();
  try{
    await expect(save).toBeDisabled();
    await expect(save).toHaveAttribute('aria-busy','true');
  }finally{
    gate.resolve();
  }
  await expect(page.locator('#eventStatus')).toContainText('일정 저장 실패');
  await expect(page.locator('#eventStatus')).toHaveAttribute('role','alert');
  await expect(save).toBeEnabled();
  await expect(save).not.toHaveAttribute('aria-busy','true');
});

test('assigned organization list and compact rows expose clear names without retired filters',async({page})=>{
  await boot(page,{width:1024,height:768});
  await clickView(page,'team');
  await expect(page.locator('#sofToolbar,#sofSearch,#sofCouncil,#sofType,#sofAssignee,#sofMine,#sofUnassigned')).toHaveCount(0);
  // UI-디자인손질 3: no "N개 담당조직" line above the list.
  await expect(page.locator('#soOrgCount')).toHaveCount(0);
  const row=page.locator('[data-so-org="a11y-org-1"]');
  // UI-디자인기준 3/3: once the record dates are read, the name also says in words what the colored dot shows.
  await expect(row).toHaveAttribute('aria-label',/^철도노조(, (\d+일 전 기록|오늘 기록|기록 없음),)? 상세 열기$/);
  await expect(row).toHaveAttribute('role','button');
  await expect(row.locator('[data-so-delete],[data-so-edit],[data-so-assign]')).toHaveCount(0);
});

test('suborganization edit dialog exposes semantics, Escape close, and trigger restore',async({page})=>{
  await boot(page,{width:1024,height:768});
  await clickView(page,'team');
  // TEST-시험안정화: the click delegate is bound by the module's boot (bind() runs before load()), so wait for the rendered list before clicking.
  await expect(page.locator('[data-so-org="a11y-org-1"]')).toBeVisible();
  // UI-조직추가숨김: the add button is gone, so open the dialog through the edit delegate.
  await page.evaluate(()=>{const b=document.createElement('button');b.id='soTestOpenEdit';b.setAttribute('data-so-edit','');document.body.append(b)});
  const trigger=page.locator('#soTestOpenEdit');
  await trigger.focus();
  await trigger.click();
  const modal=page.locator('#soEditModal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('role','dialog');
  await expect(modal).toHaveAttribute('aria-modal','true');
  await expect(modal).toHaveAttribute('aria-labelledby','soEditHeading');
  await expect(page.locator('[data-so-close="soEditModal"]')).toHaveAttribute('aria-label','닫기');
  await expect(page.locator('#soEditName')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveClass(/hidden/);
  await expect(trigger).toBeFocused();
});

test('solo shell keeps logout accessible without a personal profile entry',async({page})=>{
  await boot(page,{width:1024,height:768});
  await expect(page.locator('#userBadge,#teamManageTop,#ccMessageTop')).toHaveCount(0);
  // MENU-폰막대②: 로그아웃은 계정 메뉴가 아니라 내 프로필 화면 맨 아래 한 곳.
  await page.locator('#appView>.app-topline [data-account-open]').click();
  await page.locator('#sidebarAccountPanel [data-profile-open]').click();
  const logout=page.locator('#profileView [data-ps-logout]');
  await expect(logout).toBeVisible();
  await expect(logout).toHaveAccessibleName('로그아웃');
});

test('symbol-only controls have accessible names',async({page})=>{
  await boot(page,{width:1024,height:768});
  await expect(page.locator('#prevMonthBtn')).toHaveAttribute('aria-label','이전 달');
  await expect(page.locator('#nextMonthBtn')).toHaveAttribute('aria-label','다음 달');
  await expect(page.locator('#taskModal [data-close="taskModal"]')).toHaveAttribute('aria-label','닫기');
});

for(const viewport of [
  {width:360,height:800},
  {width:768,height:1024},
  {width:1024,height:768},
  {width:1440,height:900}
]){
  test(`core views do not overflow at ${viewport.width}`,async({page})=>{
    await boot(page,viewport);
    for(const view of ['calendar','tasks','projects','library','meetings','team']){
      await clickView(page,view);
      // 화면이 다 바뀐 뒤 다음 줄을 누른다. 바뀌는 중에 누르면 좁은 폭(768)에서 앞 묶음의 하위 줄이 접히며 사라진다(합치기 줄에서 간헐 실패).
      if(view!=='projects')await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById(v+'View')?.classList.contains('hidden'),view);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      expect(overflow,view).toBeLessThanOrEqual(1);
      // 사업영역 관리는 화면 위에 뜨는 창이다. 창이 다 뜬 것을 보고(늦게 열려 다음 탭 누르기를 가리던 간헐 실패), 사람처럼 [✕]로 닫은 뒤 다음 화면으로 간다.
      if(view==='projects'){
        const areaWindow=page.locator('#areaWindow');
        await expect(areaWindow).toBeVisible();
        await areaWindow.locator('[data-close="areaWindow"]:visible').first().click(); // 폰은 [✕] 대신 '‹ 사업 관리' 뒤로 버튼이 보인다
        await expect(areaWindow).toBeHidden();
      }
    }
  });
}
