import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openSignedIn } from './helpers/session-login.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { OPERATOR_ORG_ORDER } from '../org-order-fixture.mjs';
import { SHEET, chosenKeys, openPicker, offeredKeys, toggleKeys, removeKey } from './helpers/area-org-picker.mjs';
const TEST_ORIGIN=process.env.APP_E2E_ORIGIN||'http://127.0.0.1:8123';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// The app judges due dates in Korean time (묶음C-4), so fixtures use the Korean date too.
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const kstDateKey=(offset=0,now=Date.parse(PAGE_NOW))=>new Date(now+9*60*60*1000+offset*24*60*60*1000).toISOString().slice(0,10);
const googleDue=(offset=0)=>`${kstDateKey(offset)}T00:00:00.000Z`;
const gt=(id,due,extra={})=>({id,title:id,taskListId:'l1',taskListTitle:'업무',due,status:'needsAction',source:'google-task',...extra});

// Opens the task view at a fixed time in the given device time zone and returns the rendered Google Tasks rows.
async function renderedRows(browser,{timezoneId,now,tasks}){
  // UI-PC할일: 1024px 이상은 기한별 열(tasks-pc-columns.spec.mjs). 이 묶음 목록 시험은 목록이 그대로인 폰 폭(599px, S51-13: 600px~ 폴드 펼침부터 목록 | 상세)에서 본다.
  const context=await browser.newContext({timezoneId,viewport:{width:599,height:800}});
  const page=await context.newPage();
  await page.clock.setFixedTime(new Date(now));
  await mock(page);
  await page.route(`${SB}/functions/v1/google-tasks**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({connected:true,authorized:true,needs_reconnect:false,pending_scope:'all',tasks})}));
  await login(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskBody.gt-list')).toBeVisible({timeout:10000});
  const ids=sel=>page.locator(sel).evaluateAll(els=>els.map(el=>el.dataset.googleTask));
  const result={overdue:await ids('#gtTaskBody [data-gt-overdue] .gt-row'),today:await ids('#gtTaskBody [data-gt-today] .gt-row'),tomorrow:await ids('#gtTaskBody [data-gt-tomorrow] .gt-row'),week:await ids('#gtTaskBody [data-gt-week] .gt-row'),later:await ids('#gtTaskBody [data-gt-later] .gt-row'),undated:await ids('#gtTaskBody [data-gt-undated] .gt-row'),completed:await ids('#gtCompleted .gt-row'),head:await page.locator('#gt-overdue-head').allTextContents(),overdueClass:await ids('#gtTaskBody .gt-row.overdue')};
  await context.close();
  return result;
}

async function mock(page){
  await page.route(`${SB}/**`,async route=>{
    const u=new URL(route.request().url()),p=u.pathname;
    const ok=x=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x??null)});
    if(p==='/auth/v1/token')return ok({access_token:'qa',refresh_token:'qa',expires_in:3600,expires_at:4102444800,user:{id:'qa-user',email:'qa@example.org',user_metadata:{display_name:'QA'}}});
    if(p==='/auth/v1/user')return ok({id:'qa-user',email:'qa@example.org',user_metadata:{display_name:'QA'}});
    if(p==='/rest/v1/app_workspace_members')return ok([{workspace_id:'qa-ws',user_id:'qa-user',role:'owner'}]);
    if(p==='/rest/v1/app_workspaces')return ok([{id:'qa-ws',name:'QA Workspace'}]);
    // MULTI ②-3: 묶음·순서는 내 프로필 설정(view_prefs.org_order). 이 시험은 운영자 값을 가진 사람.
    if(p==='/rest/v1/app_profiles')return ok([{user_id:'qa-user',display_name:'QA',view_prefs:{org_order:OPERATOR_ORG_ORDER}}]);
    if(p==='/rest/v1/app_tasks')return ok([]);
    if(p==='/rest/v1/app_spaces')return ok([]);
    if(p==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,calendars:[],events:[]});
    if(p==='/functions/v1/google-tasks')return ok({tasks:[{id:'g1',title:'Google QA 할 일',taskListTitle:'업무',due:googleDue(0),notes:'',status:'needsAction',source:'google-task'}],needs_reconnect:false});
    if(p.startsWith('/rest/v1/')||p.startsWith('/functions/v1/'))return ok([]);
    return ok({});
  });
}

async function login(page){
  await openSignedIn(page, `${TEST_ORIGIN}/app/?view=calendar`, 'qa@example.org');
  await expect(page.locator('#appView')).toBeVisible({timeout:10000});
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:10000});
  await expect.poll(()=>page.evaluate(()=>typeof window.KPTURouter?.go==='function'),{timeout:10000}).toBeTruthy();
}

test('Google Tasks remains separate from the app task list',async({page})=>{
  await mock(page);await login(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskSection')).toBeVisible({timeout:10000});
  await expect(page.locator('#gtTaskSection')).toContainText('Google QA 할 일');
  await page.getByRole('button',{name:'할 일 목록 안내',exact:true}).click();
  await expect(page.locator('#gtScopeModal .gt-scope-note')).toHaveText('Google "내 할 일"만 표시합니다. 다른 목록은 표시하지 않으며, 다른 목록으로 옮기면 연결이 끊길 수 있습니다.');
  await page.locator('[data-gt-scope-close]').click();
  await expect(page.locator('#gtTaskSection [data-gt-count]')).toHaveText('할 일 1개');
});

test('Google Tasks shows pending first and only completions from the recent window (default three days, completed_days 1 to 8)',async({page})=>{
  await mock(page);
  const recent=new Date(Date.parse(PAGE_NOW)-24*60*60*1000).toISOString();
  const old=new Date(Date.parse(PAGE_NOW)-5*24*60*60*1000).toISOString();
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const action=new URL(route.request().url()).searchParams.get('action');
    const body=action==='status'?{connected:true,authorized:true}:{tasks:[
      {id:'recent-done',title:'최근 완료',taskListId:'l1',taskListTitle:'업무',due:googleDue(0),status:'completed',completed:recent,source:'google-task'},
      {id:'old-done',title:'오래된 완료',taskListId:'l1',taskListTitle:'업무',due:googleDue(0),status:'completed',completed:old,source:'google-task'},
      {id:'pending',title:'미완료 우선',taskListId:'l1',taskListTitle:'업무',due:googleDue(1),status:'needsAction',source:'google-task'}
    ],needs_reconnect:false};
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  });
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  const rows=page.locator('#gtTaskSection .gt-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('미완료 우선');
  await expect(rows.nth(1)).toContainText('최근 완료');
  await expect(page.locator('#gtTaskSection')).not.toContainText('오래된 완료');
  await expect(page.locator('[data-gt-show-completed]')).toHaveCount(0);
  // LOOK-다섯가지 ①: 끝낸 줄은 흐린 회색 글자 + 가운데 줄.
  await expect(rows.nth(1).locator('.ds-task-title')).toHaveCSS('text-decoration-line','line-through');
  await expect(rows.nth(1).locator('.ds-task-title')).not.toHaveCSS('color',await rows.nth(0).locator('.ds-task-title').evaluate(el=>getComputedStyle(el).color));
  const edge=readFileSync('supabase/functions/google-tasks/index.ts','utf8');
  // The read window comes from the request (completedMs) and defaults to the 3-day constant; completedMin is derived from it.
  expect(edge).toContain("completedMs=RECENT_COMPLETED_MS");
  expect(edge).toContain("completedMin=new Date(Date.now()-completedMs).toISOString()");
  // Run the real completedWindow() from the Edge source instead of matching its text.
  const m=edge.match(/const RECENT_COMPLETED_MS=[^\n]*\n[\s\S]*?function completedWindow\(raw:unknown\)\{[^\n]*\}\n/);
  expect(m).not.toBeNull();
  const js=m[0].replace(/:unknown/g,'').replace(/ as number\|null/g,'').replace(/:number\|null/g,'').replace(/^\s*\/\/.*$/gm,'').replace(/const MAX_COMPLETED_DAYS=8;/,'const MAX_COMPLETED_DAYS=8;');
  const completedWindow=new Function(js+';return completedWindow;')();
  const DAY=24*60*60*1000;
  for(const none of [undefined,null,'']) expect(completedWindow(none)).toEqual({ms:3*DAY,days:null});
  for(let n=1;n<=8;n++){ expect(completedWindow(String(n))).toEqual({ms:n*DAY,days:n}); expect(completedWindow(n)).toEqual({ms:n*DAY,days:n}); }
  for(const bad of ['0','9','-1','1.5','abc','3d','100']) expect(()=>completedWindow(bad)).toThrow('completed_days');
});

test('Google Tasks shows overdue first, then Korean today, tomorrow, the day after through +7 days, then recent completions whatever their due date, across a year boundary',async({browser})=>{
  // 2026-12-31 23:30 in Korea.
  const r=await renderedRows(browser,{timezoneId:'Asia/Seoul',now:'2026-12-31T14:30:00.000Z',tasks:[
    gt('yesterday','2026-12-30T00:00:00.000Z'),
    gt('minus30','2026-12-01T00:00:00.000Z'),
    gt('plus6','2027-01-06T00:00:00.000Z'),
    gt('today','2026-12-31T00:00:00.000Z'),
    gt('tomorrow','2027-01-01T00:00:00.000Z'),
    gt('plus7','2027-01-07T00:00:00.000Z'),
    gt('no-due',null),
    // Completed in the last 3 days: shown in the completed part whatever the due date (2026-09-27 decision), newest completion first.
    gt('recent-done-in','2027-01-01T00:00:00.000Z',{status:'completed',completed:'2026-12-31T13:30:00.000Z'}),
    gt('recent-done-out','2027-01-07T00:00:00.000Z',{status:'completed',completed:'2026-12-31T12:30:00.000Z'}),
    gt('recent-done-overdue','2026-12-01T00:00:00.000Z',{status:'completed',completed:'2026-12-31T11:30:00.000Z'}),
    gt('recent-done-undated',null,{status:'completed',completed:'2026-12-29T15:00:00.000Z'}),
    // Completed more than 3 days ago: hidden even with a due date inside the window.
    gt('old-done-overdue','2026-12-20T00:00:00.000Z',{status:'completed',completed:'2026-12-28T14:00:00.000Z'}),
    gt('old-done-in','2027-01-01T00:00:00.000Z',{status:'completed',completed:'2026-12-27T14:30:00.000Z'})
  ]});
  expect(r.head).toEqual(['기한 지남 2']);
  expect(r.overdue).toEqual(['minus30','yesterday']);
  expect(r.overdueClass).toEqual(['minus30','yesterday']);
  expect(r.today).toEqual(['today']);
  expect(r.tomorrow).toEqual(['tomorrow']);
  expect(r.week).toEqual(['plus6','plus7']);
  expect(r.later).toEqual([]);
  expect(r.undated).toEqual(['no-due']);
  expect(r.completed).toEqual(['recent-done-in','recent-done-out','recent-done-overdue','recent-done-undated']);
});

test('Google Tasks moves the overdue line at Korean midnight whatever the device time zone',async({browser})=>{
  const tasks=[gt('d-1','2026-09-26T00:00:00.000Z'),gt('d0','2026-09-27T00:00:00.000Z'),gt('d6','2026-10-03T00:00:00.000Z'),gt('d7','2026-10-04T00:00:00.000Z'),gt('undated',null)];
  // 09-27 23:59:59 in Korea (09-27 07:59 in Los Angeles).
  const before=await renderedRows(browser,{timezoneId:'America/Los_Angeles',now:'2026-09-27T14:59:59.000Z',tasks});
  expect(before.overdue).toEqual(['d-1']);
  expect(before.today).toEqual(['d0']);
  expect(before.week).toEqual(['d6','d7']);
  expect(before.later).toEqual([]);
  expect(before.undated).toEqual(['undated']);
  // 09-28 00:00 in Korea, still 09-27 in Los Angeles.
  const after=await renderedRows(browser,{timezoneId:'America/Los_Angeles',now:'2026-09-27T15:00:00.000Z',tasks});
  expect(after.head).toEqual(['기한 지남 2']);
  expect(after.overdue).toEqual(['d-1','d0']);
  expect(after.today).toEqual([]);
  expect(after.week).toEqual(['d6','d7']);
  expect(after.later).toEqual([]);
});

test('completing an overdue Google task moves it from the overdue group to the completed part',async({browser})=>{
  const context=await browser.newContext({timezoneId:'Asia/Seoul',viewport:{width:599,height:800}});
  const page=await context.newPage();
  await page.clock.setFixedTime(new Date('2026-09-27T03:00:00.000Z'));
  await mock(page);
  const task=gt('late','2026-09-20T00:00:00.000Z',{title:'밀린 할 일'});
  const toggles=[];
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const req=route.request(),action=new URL(req.url()).searchParams.get('action');
    if(action==='toggle'){const b=JSON.parse(req.postData()||'{}');toggles.push(b);Object.assign(task,b.completed?{status:'completed',completed:'2026-09-27T03:00:00.000Z'}:{status:'needsAction',completed:null});return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,task})});}
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({connected:true,authorized:true,needs_reconnect:false,tasks:[task,gt('today','2026-09-27T00:00:00.000Z')]})});
  });
  await login(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gt-overdue-head')).toHaveText('기한 지남 1');
  // The check is drawn in CSS inside the circle: no glyph that can spill out, same circle for pending and completed.
  const check=id=>page.locator(`[data-gt-toggle="${id}"]`).evaluate(el=>{const r=el.getBoundingClientRect(),a=getComputedStyle(el,'::after'),circle=getComputedStyle(el,'::before');return {w:r.width,h:r.height,text:el.textContent,after:a.content,left:a.left,top:a.top,pos:a.position,bg:circle.backgroundColor,circle:{w:circle.width,h:circle.height,left:circle.left,top:circle.top}}});
  let pendingCheck;
  await expect.poll(async()=>pendingCheck=await check('late')).toMatchObject({w:44,h:44,text:'',after:'none',circle:{w:'18px',h:'18px',left:'22px',top:'22px'}});
  await page.locator('[data-gt-overdue] [data-gt-toggle="late"]').click();
  await expect(page.locator('#gt-overdue-head')).toHaveCount(0);
  await expect(page.locator('#gtCompleted summary')).toContainText('완료 1');
  await page.locator('#gtCompleted summary').click();
  const row=page.locator('#gtCompleted .gt-row.completed[data-google-task="late"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText('밀린 할 일');
  let doneCheck;
  // The visible circle is 18px (LOOK-다섯가지 ①), centred in the 44px tap target; the check is centred in that target.
  await expect.poll(async()=>doneCheck=await check('late')).toMatchObject({w:44,h:44,text:'',after:'""',left:'22px',top:'22px',pos:'absolute',circle:{w:'18px',h:'18px',left:'22px',top:'22px'}});
  expect(doneCheck.bg).not.toBe(pendingCheck.bg);
  expect(toggles).toEqual([expect.objectContaining({action:'toggle',task_id:'late',completed:true})]);
  await context.close();
});

test('Google Tasks without overdue items shows no overdue group',async({browser})=>{
  const r=await renderedRows(browser,{timezoneId:'Asia/Seoul',now:'2026-09-27T03:00:00.000Z',tasks:[gt('d0','2026-09-27T00:00:00.000Z')]});
  expect(r.head).toEqual([]);
  expect(r.overdue).toEqual([]);
  expect(r.today).toEqual(['d0']);
  expect(r.week).toEqual([]);
});

test('Google Tasks layout fits supported mobile widths',async({page})=>{
  await mock(page);await login(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskSection')).toBeVisible({timeout:10000});
  for(const width of [360,390,412,430]){
    await page.setViewportSize({width,height:800});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
    const section=await page.locator('#gtTaskSection').boundingBox();
    expect(section?.width||0).toBeLessThanOrEqual(width);
    // UI-할일입력: the always-visible input replaces [+ 할 일].
    await expect(page.locator('#tasksView .home-quick [data-quick-input]')).toBeVisible();
    await expect(page.locator('#gtTaskSection').getByRole('button',{name:'새로고침',exact:true})).toHaveCount(0);
    await expect(page.locator('[data-gt-add]')).toHaveCount(0);
  }
});


test('Google Tasks can be created, edited, completed, reopened and deleted',async({page})=>{
  await mock(page);
  const calls=[];
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const req=route.request(),u=new URL(req.url()),action=u.searchParams.get('action'),body=req.method()==='GET'?{}:JSON.parse(req.postData()||'{}');
    const ok=x=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x??null)});
    const listed=[{id:'g1',title:'Google QA 할 일',taskListId:'l1',taskListTitle:'업무',due:googleDue(0),notes:'메모',status:'needsAction',source:'google-task'}];
    if(action==='status')return ok({connected:true,authorized:true});
    if(action==='lists')return ok({lists:[{id:'l1',title:'업무'}]});
    if(action==='overview')return ok({connected:true,authorized:true,needs_reconnect:false,tasks:listed});
    if(action==='tasks')return ok({tasks:listed,needs_reconnect:false});
    calls.push({action,body});if(action==='links')return ok({links:[],meeting_links:[]});if(action==='create'||action==='update')return ok({ok:true,task:{...listed[0],id:body.task_id||'created',title:body.title,notes:body.notes,due:body.due},links:(body.links||[]).map(x=>({...x,status:'confirmed'})),meeting_links:[]});return ok({ok:true});
  });
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
  await page.locator('#gtEditTitle').fill('새 Google 할 일');
  await page.locator('#gtSaveBtn').click();
  await expect.poll(()=>calls.some(x=>x.action==='create'&&x.body.title==='새 Google 할 일')).toBeTruthy();
  await page.locator('[data-gt-edit="g1"]').click();
  // 연결 정보를 다 읽기 전에는 [저장]이 잠겨 있고 엔터는 잠긴 저장을 누르지 않는다(enter-save.js buttonReady): 열림 완료 신호([저장] 활성)를 기다린 뒤 쓴다.
  await expect(page.locator('#gtSaveBtn')).toBeEnabled();
  await page.locator('#gtEditTitle').fill('수정된 Google 할 일');
  // S51-13: 할 일 화면 오른쪽 칸(PC·폴드 펼침)은 [저장] 없이 바로 저장 — 제목은 엔터로 저장한다(폰 창도 엔터 = 저장).
  await page.locator('#gtEditTitle').press('Enter');
  await expect.poll(()=>calls.some(x=>x.action==='update'&&x.body.title==='수정된 Google 할 일')).toBeTruthy();
  await page.locator('[data-gt-toggle="g1"]').click();
  await expect.poll(()=>calls.some(x=>x.action==='toggle'&&x.body.completed===true)).toBeTruthy();
  await expect(page.locator('[data-google-task="g1"]')).toHaveClass(/completed/);
  await page.locator('[data-gt-toggle="g1"]').click();
  await expect.poll(()=>calls.some(x=>x.action==='toggle'&&x.body.completed===false)).toBeTruthy();
  await expect(page.locator('[data-google-task="g1"]')).toHaveClass(/pending/);
  await page.locator('[data-gt-edit="g1"]').click();
  await page.locator('#gtDeleteBtn').click();await answerAsk(page,true);
  await expect.poll(()=>calls.some(x=>x.action==='delete')).toBeTruthy();
});


test('Google Tasks missing scope shows an explicit reconnect action',async({page})=>{
  await mock(page);
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const u=new URL(route.request().url());
    const action=u.searchParams.get('action');
    const body=action==='status'
      ? {connected:true,authorized:false,needs_reconnect:true}
      : {tasks:[],needs_reconnect:true};
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  });
  await login(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskSection')).toBeVisible({timeout:10000});
  await expect(page.locator('#gtTaskSection')).toContainText('구글 할 일 권한이 빠졌어요');
  await expect(page.locator('[data-gt-connect]')).toHaveText('구글 할 일 다시 연결');
});

// S62-16 TASK-구글할일연결문구: 한 번도 연결 안 한 새 계정은 '다시' 없이 [구글 할 일 연결], 글 한 줄 → 아래 버튼(공용 부품).
test('never-connected account sees connect, not reconnect',async({page})=>{
  await mock(page);
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const u=new URL(route.request().url());
    const action=u.searchParams.get('action');
    const body=action==='status'?{connected:false,authorized:false}:{connected:false,authorized:false,tasks:[]};
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  });
  await login(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskSection')).toBeVisible({timeout:10000});
  const note=page.locator('#gtTaskBody [data-connect-note]');
  await expect(note.locator('.connect-note-line')).toHaveText('구글 할 일을 연결하면 여기서 같이 볼 수 있어요.');
  await expect(page.locator('[data-gt-connect]')).toHaveText('구글 할 일 연결');
  await expect(page.locator('#gtTaskSection')).not.toContainText('다시 연결');
  // 글 한 줄 아래에 버튼(같은 줄에 붙지 않음).
  const [line,btn]=await Promise.all([note.locator('.connect-note-line').boundingBox(),page.locator('[data-gt-connect]').boundingBox()]);
  expect(btn.y).toBeGreaterThanOrEqual(line.y+line.height-1);
});

test('direct A-to-B session switch discards a stale Google Tasks response',async({page})=>{
  await mock(page);await login(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskSection')).toContainText('Google QA 할 일');
  let releaseA=()=>{},aRequestStarted=false;
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const request=route.request(),url=new URL(request.url()),action=url.searchParams.get('action'),auth=request.headers().authorization||'';
    const ok=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
    if(action==='status')return ok({connected:true,authorized:true});
    if(auth==='Bearer token-a'){
      aRequestStarted=true;
      await new Promise(resolve=>{releaseA=resolve});
      return ok({tasks:[{id:'a-private',title:'A의 비공개 Google 할 일',taskListTitle:'A 목록',due:googleDue(0),status:'needsAction',source:'google-task'}],needs_reconnect:false});
    }
    return ok({tasks:[{id:'b-private',title:'B의 Google 할 일',taskListTitle:'B 목록',due:googleDue(0),status:'needsAction',source:'google-task'}],needs_reconnect:false});
  });
  await page.evaluate(()=>window.KPTURuntime.session.write({access_token:'token-a',refresh_token:'token-a',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'user-a'}}));
  await expect.poll(()=>aRequestStarted).toBeTruthy();
  await page.evaluate(()=>window.KPTURuntime.session.write({access_token:'token-b',refresh_token:'token-b',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'user-b'}}));
  releaseA();
  await expect(page.locator('#gtTaskSection')).toContainText('B의 Google 할 일');
  await expect(page.locator('#gtTaskSection')).not.toContainText('A의 비공개 Google 할 일');
});

test('logout discards a stale Google Tasks response and clears its DOM',async({page})=>{
  await mock(page);await login(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskSection')).toContainText('Google QA 할 일');
  let releaseA=()=>{},aRequestStarted=false;
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const request=route.request(),url=new URL(request.url()),action=url.searchParams.get('action');
    const ok=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
    if(action==='status')return ok({connected:true,authorized:true});
    aRequestStarted=true;
    await new Promise(resolve=>{releaseA=resolve});
    return ok({tasks:[{id:'a-private',title:'A의 비공개 Google 할 일',taskListTitle:'A 목록',source:'google-task'}],needs_reconnect:false});
  });
  await page.evaluate(()=>window.KPTURuntime.session.write({access_token:'token-a',refresh_token:'token-a',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'user-a'}}));
  await expect.poll(()=>aRequestStarted).toBeTruthy();
  await page.evaluate(()=>window.KPTURuntime.session.write(null));
  releaseA();
  await expect(page.locator('#gtTaskSection')).toHaveCount(0);
});

test('Google Tasks client detects Android app and checks authorization before task fetch',async()=>{
  const source=await import('node:fs').then(({readFileSync})=>readFileSync('app/google-tasks.js','utf8'));
  expect(source).toContain("endpoint('status')");
  expect(source).toContain('/KPTUAndroid/i.test(navigator.userAgent)');
  expect(source).toContain("params.get('native')==='android'");
});

// TASK-구현 PR 4: the editor saves to "내 할 일" only and chooses any number of project and organization links.
async function mockLinkTargets(page){
  await page.route(`${SB}/rest/v1/app_spaces**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
    {id:'p1',workspace_id:'qa-ws',owner_id:'qa-user',name:'민자철도',parent_id:null,status:'active',sort_order:1,metadata:{project_system:'v2'}},
    {id:'p2',workspace_id:'qa-ws',owner_id:'qa-user',name:'국회토론회',parent_id:'p1',status:'active',sort_order:2,metadata:{project_system:'v2'}},
    {id:'p3',workspace_id:'qa-ws',owner_id:'qa-user',name:'지난 캠페인',parent_id:null,status:'archived',sort_order:3,metadata:{project_system:'v2'}}
  ])}));
  await page.route(`${SB}/rest/v1/app_suborganization_assignees**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
    ...Array.from({length:15},(_,i)=>({organization_id:'o'+(i+1)}))
  ])}));
  await page.route(`${SB}/rest/v1/app_suborganizations**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
    {id:'o0',name:'담당 아닌 조직'},
    {id:'o15',name:'아주 긴 이름이 360픽셀 화면에서도 체크박스 아래로 내려가거나 가로로 넘치지 않아야 하는 담당 조직'},
    {id:'o14',name:'가나다조직'},
    {id:'o13',name:'공항철도지부'},
    {id:'o12',name:'지티엑스에이운영지부'},
    {id:'o11',name:'신분당선지부'},
    {id:'o10',name:'서해선지부'},
    {id:'o9',name:'용인경전철지부'},
    {id:'o8',name:'김포도시철도지부'},
    {id:'o7',name:'서울교통공사9호선지부'},
    {id:'o6',name:'메트로9호선노동조합'},
    {id:'o5',name:'인천교통공사노동조합'},
    {id:'o4',name:'대구교통공사노동조합'},
    {id:'o3',name:'부산지하철노동조합'},
    {id:'o1',name:'서울교통공사노동조합'},
    {id:'o2',name:'전국철도노동조합'}
  ])}));
}

test('Google Tasks editor has no list choice and saves chosen links',async({page})=>{
  // UI-PC할일: 묶음 목록·수정 창 시험은 목록이 그대로인 폰 폭(599px, S51-13: 600px~ 폴드 펼침부터 목록 | 상세)에서 본다(PC 열은 tasks-pc-columns.spec.mjs).
  await page.setViewportSize({width:599,height:800});await mock(page);await mockLinkTargets(page);
  const calls=[];const savedLinks=new Map([['g1',[{project_id:'p1',status:'confirmed'},{project_id:'p3',status:'confirmed'},{organization_id:'o0',status:'confirmed'}]]]);
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const req=route.request(),u=new URL(req.url()),action=u.searchParams.get('action'),body=req.method()==='GET'?{}:JSON.parse(req.postData()||'{}');
    const ok=x=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x??null)});
    calls.push({action,body,query:Object.fromEntries(u.searchParams)});
    if(action==='overview')return ok({connected:true,authorized:true,needs_reconnect:false,tasks:[gt('g1',googleDue(0),{taskListId:'@default',taskListTitle:'내 할 일'})]});
    if(action==='links')return ok({links:savedLinks.get(u.searchParams.get('task_id'))||[],meeting_links:[]});
    if(action==='create'){const id='created-'+calls.filter(x=>x.action==='create').length,rows=body.links.map(x=>({...x,status:'confirmed'}));savedLinks.set(id,rows);return ok({ok:true,task:gt(id,body.due,{title:body.title,notes:body.notes}),links:rows,meeting_links:[]})}
    if(action==='link')savedLinks.set(body.task_id,[...savedLinks.get(body.task_id),...body.links.map(x=>({...x,status:'confirmed'}))]);
    if(action==='unlink')savedLinks.set(body.task_id,savedLinks.get(body.task_id).filter(x=>!body.links.some(y=>x.project_id&&x.project_id===y.project_id||x.organization_id&&x.organization_id===y.organization_id)));
    return ok({ok:true,task:gt(body.task_id||'g1',body.due,{title:body.title,notes:body.notes}),links:savedLinks.get(body.task_id)||[],meeting_links:[]});
  });
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await page.getByRole('button',{name:'할 일 목록 안내',exact:true}).click();
  await expect(page.locator('#gtScopeModal .gt-scope-note')).toHaveText('Google "내 할 일"만 표시합니다. 다른 목록은 표시하지 않으며, 다른 목록으로 옮기면 연결이 끊길 수 있습니다.');
  await page.locator('[data-gt-scope-close]').click();
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
  await expect(page.locator('#gtEditList')).toHaveCount(0);
  await expect(page.locator('#gtTaskModal [data-gt-list-note]')).toHaveCount(0); // UI-당연한안내삭제
  const links=page.locator('#gtEditLinkBody'),L='#gtEditLinkBody',sheet=page.locator(SHEET);
  // S52-01: 평소 두 줄만. 고르기 창에 보관된 사업영역(p3)·담당 아닌 조직(o0)은 없다.
  await expect(links.locator('.aop-row')).toHaveCount(2);
  await openPicker(page,L,'area');
  expect(await offeredKeys(page)).toEqual(['p:p1','p:p2']);
  await page.keyboard.press('Escape');await expect(sheet).toBeHidden();
  // TASK-조직순서: the shared order, one big group per order group, and organizations outside the 13 last in 가나다 order.
  await openPicker(page,L,'org');
  await expect(sheet.locator('.aop-list .home-choice-name')).toHaveText([
    '전국철도노동조합','서울교통공사노동조합','부산지하철노동조합','대구교통공사노동조합','인천교통공사노동조합','서해선지부','신분당선지부','지티엑스에이운영지부','공항철도지부','메트로9호선노동조합','서울교통공사9호선지부','김포도시철도지부','용인경전철지부','가나다조직','아주 긴 이름이 360픽셀 화면에서도 체크박스 아래로 내려가거나 가로로 넘치지 않아야 하는 담당 조직'
  ]);
  expect(await sheet.locator('.aop-group').evaluateAll(gs=>gs.flatMap((g,i)=>[...(i?['|']:[]),...[...g.querySelectorAll('.home-choice-name')].map(el=>el.textContent.slice(0,4))]))).toEqual([
    '전국철도','|','서울교통','부산지하','대구교통','인천교통','|','서해선지','신분당선','지티엑스','공항철도','|','메트로9','서울교통','김포도시','용인경전','|','가나다조','아주 긴'
  ]);
  await expect(sheet.locator('.aop-group-name')).toHaveCount(5);
  expect(await offeredKeys(page)).not.toContain('o:o0');
  await page.keyboard.press('Escape');await expect(sheet).toBeHidden();
  await page.locator('#gtEditTitle').fill('연결 없는 할 일');
  await page.locator('#gtSaveBtn').click();
  await expect.poll(()=>calls.find(x=>x.action==='create')?.body).toEqual(expect.objectContaining({title:'연결 없는 할 일',links:[]}));
  expect(calls.find(x=>x.action==='create').body.task_list_id).toBeUndefined();
  // 폰 폭(~599px)에서 수정 창은 뒤로 가기 이력을 하나 쌓고, 저장해 닫으면 그 이력을 history.back()으로 거둔다(비동기).
  // 거두기가 끝나기 전에 창을 다시 열면 늦게 온 뒤로 가기가 새 창을 닫는다. 사람처럼 닫힘이 끝난 뒤 다시 연다.
  const closedSettled=async()=>{await expect(page.locator('#gtTaskModal')).toBeHidden();await page.waitForFunction(()=>history.state?.kptuOverlay!=='gtTaskModal')};
  await closedSettled();
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
  await expect(page.locator('#gtEditTitle')).toBeVisible();
  await page.locator('#gtEditTitle').fill('연결 둘');
  await toggleKeys(page,L,'area',['p:p2']);
  await toggleKeys(page,L,'org',['o:o1']);
  await page.locator('#gtSaveBtn').click();
  await expect.poll(()=>calls.filter(x=>x.action==='create')[1]?.body?.links).toEqual([{project_id:'p2'},{organization_id:'o1'}]);
  await closedSettled();
  await page.locator('[data-gt-edit="g1"]').click();
  await expect.poll(()=>chosenKeys(page,L)).toEqual(['p:p1']);
  await removeKey(page,L,'p:p1');
  await toggleKeys(page,L,'org',['o:o1']);
  await page.locator('#gtSaveBtn').click();
  await expect.poll(()=>calls.find(x=>x.action==='unlink')?.body?.links).toEqual([{project_id:'p1'}]);
  expect(calls.find(x=>x.action==='link')?.body).toEqual(expect.objectContaining({task_id:'g1',links:[{organization_id:'o1'}]}));
  // The archived project link is not offered, so it is neither removed nor re-added.
  const linkChanges=JSON.stringify(calls.filter(x=>x.action==='link'||x.action==='unlink').map(x=>x.body));
  expect(linkChanges).not.toContain('p3');
  expect(linkChanges).not.toContain('o0');
  expect(calls.some(x=>x.action==='lists')).toBeFalsy();
  await expect(page.locator('#taskList')).toBeEmpty();
  await expect(page.locator('[data-gt-add]')).toHaveCount(0);
  // Saving closes the editor; reopen it before measuring the visible link options.
  await closedSettled();
  await page.locator('[data-gt-edit="g1"]').click();
  await expect(links.locator('.aop-row')).toHaveCount(2);
  await toggleKeys(page,L,'org',['o:o15']);
  for(const width of [360,1280]){
    await page.setViewportSize({width,height:800});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
    // 긴 조직 이름 꼬리표도 칸 안에서 줄어든다(가로로 넘치지 않음).
    const [chip,body]=await Promise.all([links.locator('[data-aop-chip="o:o15"]').boundingBox(),links.boundingBox()]);
    expect(chip).not.toBeNull();
    expect(chip.x+chip.width).toBeLessThanOrEqual(body.x+body.width+1);
  }
});

test('Google Tasks editor shows a short message when no organizations are assigned',async({page})=>{
  await mock(page);
  await page.route(`${SB}/rest/v1/app_spaces**`,route=>route.fulfill({status:200,contentType:'application/json',body:'[]'}));
  await page.route(`${SB}/rest/v1/app_suborganization_assignees**`,route=>route.fulfill({status:200,contentType:'application/json',body:'[]'}));
  await page.route(`${SB}/rest/v1/app_suborganizations**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:'not-mine',name:'담당 아닌 조직'}])}));
  await page.route(`${SB}/functions/v1/google-tasks**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({connected:true,authorized:true,needs_reconnect:false,tasks:[]})}));
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
  await expect(page.locator('#gtEditLinkBody [data-aop-line="org"] [data-aop-none]')).toHaveText('없음');
  await openPicker(page,'#gtEditLinkBody','org');
  expect(await offeredKeys(page)).toEqual([]);
  await expect(page.locator(`${SHEET} [data-aop-empty]`)).toHaveText('조직 없음');
});

test('rows show only confirmed project names without unlinked badges or a separate section',async({page})=>{
  // UI-PC할일: 묶음 목록·수정 창 시험은 목록이 그대로인 폰 폭(599px, S51-13: 600px~ 폴드 펼침부터 목록 | 상세)에서 본다(PC 열은 tasks-pc-columns.spec.mjs).
  await page.setViewportSize({width:599,height:800});await mock(page);await mockLinkTargets(page);
  const calls=[];
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const action=new URL(route.request().url()).searchParams.get('action');calls.push(action);
    const ok=x=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x)});
    if(action==='overview')return ok({connected:true,authorized:true,needs_reconnect:false,pending_scope:'all',tasks:[gt('g1',googleDue(0)),gt('free-undated',null),gt('free-late',googleDue(20)),gt('meeting-only',googleDue(1))]});
    if(action==='links')return ok({links:[]});
    return ok({ok:true});
  });
  await page.route(`${SB}/rest/v1/app_record_links**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
    {google_task_id:'g1',project_id:'p1',organization_id:null,status:'confirmed'},
    {google_task_id:'meeting-only',project_id:null,organization_id:null,meeting_id:'m1',status:'confirmed'}
  ])}));
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskBody [data-google-task="free-undated"]')).toBeVisible();
  await expect(page.locator('#gtTaskBody [data-google-task="free-late"]')).toBeVisible();
  await expect(page.locator('#gtUnlinked')).toHaveCount(0);
  expect(calls).not.toContain('unlinked');
  await expect(page.locator('[data-google-task="g1"] .gt-project')).toHaveCount(0);await expect(page.locator('[data-google-task="g1"]')).not.toContainText('민자철도');
  await expect(page.locator('[data-google-task="g1"] .gt-unlinked-badge')).toHaveCount(0);
  for(const id of ['free-undated','free-late','meeting-only']){await expect(page.locator(`[data-google-task="${id}"] .gt-project`)).toHaveCount(0);await expect(page.locator(`[data-google-task="${id}"] .gt-unlinked-badge`)).toHaveCount(0);}
  await expect(page.locator('#gtTaskBody [data-gt-unlinked-link]')).toHaveCount(0);
  await page.locator('[data-google-task="free-undated"] [data-gt-edit]').click();
  await expect(page.locator('#gtTaskModal')).toBeVisible();
  await expect(page.locator('#gtEditTitle')).toHaveValue('free-undated');
  await expect(page.locator('#gtEditLinkBody [data-aop-add="area"]')).toBeVisible();
  for(const width of [360,1280]){
    await page.setViewportSize({width,height:800});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
  }
});

// A single-character mismatch must be observable without logging names or user data.
test('Google Tasks editor warns by count when an assigned organization misses the name order',async({page})=>{
  await mock(page);await mockLinkTargets(page);
  await page.route(`${SB}/rest/v1/app_suborganizations**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:'o2',name:'전국철도노동조합 '},{id:'o1',name:'서울교통공사노동조합'}])}));
  const warnings=[];page.on('console',msg=>{if(msg.type()==='warning')warnings.push(msg.text())});
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
  await openPicker(page,'#gtEditLinkBody','org');
  await expect(page.locator(`${SHEET} .aop-list [data-sheet-value]`)).toHaveCount(2);
  await expect.poll(()=>warnings.filter(x=>x.startsWith('[Google Tasks] 조직 순서표 미등록:'))).toEqual(['[Google Tasks] 조직 순서표 미등록: 1개. 이름 일치 여부를 확인하세요.']);
});

test('task screen requests all pending and an old response without the marker keeps the dated window',async({page})=>{
  // UI-PC할일: 묶음 목록·수정 창 시험은 목록이 그대로인 폰 폭(599px, S51-13: 600px~ 폴드 펼침부터 목록 | 상세)에서 본다(PC 열은 tasks-pc-columns.spec.mjs).
  await page.setViewportSize({width:599,height:800});await mock(page);
  const scopes=[];
  await page.route(`${SB}/functions/v1/google-tasks**`,route=>{
    const url=new URL(route.request().url());scopes.push(url.searchParams.get('pending_scope'));
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({connected:true,authorized:true,tasks:[gt('today',googleDue(0)),gt('later',googleDue(8)),gt('undated',null)]})});
  });
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('[data-gt-today] [data-google-task="today"]')).toBeVisible();
  expect(scopes).toContain('all');
  await expect(page.locator('[data-google-task="later"],[data-google-task="undated"]')).toHaveCount(0);
  await expect(page.locator('#gtTaskBody [data-gt-later] .gt-row')).toHaveCount(0);
});

test('task rows appear before the separate link metadata read completes',async({page})=>{
  // UI-PC할일: 묶음 목록·수정 창 시험은 목록이 그대로인 폰 폭(599px, S51-13: 600px~ 폴드 펼침부터 목록 | 상세)에서 본다(PC 열은 tasks-pc-columns.spec.mjs).
  await page.setViewportSize({width:599,height:800});await mock(page);
  // 화면이 연결을 두 번 읽을 수 있다(달력이 따로 한 번) — 요청마다 새 약속을 만들면 앞 요청이 영영 안 풀려 가끔 떨어졌다. 문 하나를 모두가 기다린다.
  let release,linkStarted=false;const held=new Promise(resolve=>{release=resolve});
  await page.route(`${SB}/functions/v1/google-tasks**`,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({connected:true,authorized:true,pending_scope:'all',tasks:[gt('pending',googleDue(0))]})}));
  await page.route(`${SB}/rest/v1/app_record_links**`,async route=>{
    linkStarted=true;await held;
    return route.fulfill({status:200,contentType:'application/json',body:'[]'});
  });
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect.poll(()=>linkStarted).toBe(true);
  await expect(page.locator('[data-gt-today] [data-google-task="pending"]')).toBeVisible();
  release();
  await expect.poll(()=>page.evaluate(()=>window.KPTUGoogleTasks.peekTasks().tasks.find(t=>t.id==='pending')?.unlinked)).toBe(true);
  await expect(page.locator('[data-google-task="pending"] .gt-project')).toHaveCount(0);
});

test('completed group folds on every visit and counts a newly completed task after the effect',async({page})=>{
  // UI-PC할일: 묶음 목록·수정 창 시험은 목록이 그대로인 폰 폭(599px, S51-13: 600px~ 폴드 펼침부터 목록 | 상세)에서 본다(PC 열은 tasks-pc-columns.spec.mjs).
  await page.setViewportSize({width:599,height:800});await mock(page);
  const recent=new Date(PAGE_NOW).toISOString(),items=[gt('pending',googleDue(0)),gt('done',googleDue(-8),{status:'completed',completed:recent})];
  await page.route(`${SB}/functions/v1/google-tasks**`,route=>{
    const action=new URL(route.request().url()).searchParams.get('action');
    if(action==='toggle'){
      const body=route.request().postDataJSON(),task=items.find(t=>t.id===body.task_id);
      Object.assign(task,{status:body.completed?'completed':'needsAction',completed:body.completed?new Date(PAGE_NOW).toISOString():null});
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,task})});
    }
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({connected:true,authorized:true,pending_scope:'all',tasks:items})});
  });
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  const fold=page.locator('#gtCompleted');
  await expect(fold.locator('summary')).toContainText('완료 1');
  await expect(fold).not.toHaveAttribute('open','');
  await fold.locator('summary').click();
  await expect(fold.locator('[data-google-task="done"]')).toBeVisible();
  await fold.locator('summary').click();
  await expect(fold).not.toHaveAttribute('open','');
  await page.locator('[data-gt-toggle="pending"]').click();
  await expect(page.locator('[data-gt-today] [data-google-task="pending"]')).toHaveClass(/completed/);
  await page.waitForTimeout(1000);
  await expect(fold.locator('summary')).toContainText('완료 1');
  await expect(fold.locator('summary')).toContainText('완료 2',{timeout:4000});
  await expect(fold).not.toHaveAttribute('open','');
  await page.evaluate(()=>window.KPTURouter.go('calendar',{source:'qa'}));
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(fold).not.toHaveAttribute('open','');
});

test('editor save reentry sends one create request',async({page})=>{
  await mock(page);await mockLinkTargets(page);
  let saves=0,release;
  await page.route(`${SB}/functions/v1/google-tasks**`,async route=>{
    const action=new URL(route.request().url()).searchParams.get('action');
    if(action==='create'){
      saves++;await new Promise(resolve=>{release=resolve});
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,task:gt('created',googleDue(0)),links:(route.request().postDataJSON().links||[]).map(x=>({...x,status:'confirmed'})),meeting_links:[]})});
    }
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({connected:true,authorized:true,pending_scope:'all',tasks:[]})});
  });
  await login(page);await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
  await page.locator('#gtEditTitle').fill('QA');
  await expect(page.locator('#gtSaveBtn')).toBeEnabled();
  await page.evaluate(()=>{const save=document.querySelector('#gtSaveBtn').onclick;save();save()});
  await expect.poll(()=>saves).toBe(1);
  await expect(page.locator('#gtSaveBtn')).toBeDisabled();
  release();
  await expect(page.locator('#gtTaskModal')).toBeHidden();
  expect(saves).toBe(1);
});

// 기능 점검 12/28 11번의 뒤: PC에서 화면이 바뀌면 떠 있던 창을 닫되, 그 화면을 받는 사이에 새로 연 창은 닫지 않는다.
test('PC: 화면을 받는 동안 연 할 일 창은 화면이 바뀐 뒤에도 그대로 떠 있다',async({page})=>{
  await mock(page);await mockLinkTargets(page);await login(page);
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);
  const late=await page.evaluate(()=>{const now=window.KPTURouter.go('tasks',{source:'qa'});window.KPTUGoogleTasks.openEditor();return !now&&window.KPTURouter.current!=='tasks'});
  expect(late).toBe(true); // 아직 받는 중에 창을 열었다
  await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('tasks');
  await expect(page.locator('#gtTaskModal')).toBeVisible();await expect(page.locator('#gtEditTitle')).toBeEditable();
});
