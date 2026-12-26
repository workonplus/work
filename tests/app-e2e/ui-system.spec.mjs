import {clickView} from './helpers/shell-navigation.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const APP=process.env.APP_E2E_ORIGIN||'http://127.0.0.1:8123';
const user={id:'ui-system-user',email:'ui-system@example.org',user_metadata:{display_name:'UI QA'}};
const workspace={id:'ui-system-workspace',slug:'ui-system',name:'웹2'};
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const tasks=Array.from({length:24},(_,i)=>({id:`ui-task-${i+1}`,title:`UI 점검 할 일 ${i+1}`,taskListId:'@default',taskListTitle:'내 할 일',status:'needsAction',due:new Date(Date.parse(PAGE_NOW)+9*60*60*1000).toISOString().slice(0,10)+'T00:00:00.000Z'}));

async function mockApp(page){
  await page.route(`${SB}/**`,async route=>{
    const req=route.request();
    const url=new URL(req.url());
    const path=url.pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token')return ok({access_token:'ui-access',refresh_token:'ui-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user});
    if(path==='/auth/v1/user')return ok(user);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[],eventColors:{}});
    if(path==='/functions/v1/push-notifications')return ok({enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'});
    if(path==='/functions/v1/google-tasks')return ok({connected:true,authorized:true,tasks});
    if(path.startsWith('/functions/v1/'))return ok({});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:workspace.id,user_id:user.id,role:'owner',email:user.email}]);
    if(path==='/rest/v1/app_workspaces')return ok([workspace]);
    if(path==='/rest/v1/app_profiles')return ok([{user_id:user.id,display_name:'UI QA'}]);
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
}

async function buttonHeight(page,view,selector){
  await clickView(page,view);
  const button=page.locator(selector);
  await expect(button).toBeVisible({timeout:10000});
  return button.evaluate(el=>el.getBoundingClientRect().height);
}

test('calendar uses 32px and text actions use 36px with mobile content above the bottom tabs',async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width:390,height:844});
  await mockApp(page);
  await page.goto(`${APP}/app/`);
  await signIn(page);
  await expect(page.locator('#ccMobileDock')).toHaveCount(0);

  // UI-디자인기준 3/3 2부(8-9e-2): 폰의 일정·할 일·프로젝트·자료실 추가 버튼은 하단 탭 위 동그란 [+](보이는 36px)로 한 크기.
  const round=[];
  // S48-6 UI-폰달력월보기 결정 6: 달력 [+]는 전환 줄 안 작은 단추(32px)라 동그란 [+] 묶음에서 뺀다.
  expect(await buttonHeight(page,'calendar','#newEventBtn')).toBeCloseTo(32,0);
  // MTG-프로젝트합치기 ①: [+ 사업영역]은 사업영역 관리 창 머리줄의 작은 [+](32px)라 이 둥근 [+] 묶음에서 뺀다.
  expect(await buttonHeight(page,'projects','#newProjectBtn')).toBeCloseTo(32,0);
  // LIB-위쪽한줄(11/09): 자료실 [+]도 사업 보고처럼 위 줄 작은 아이콘(32px)이라 동그란 [+] 묶음에서 뺀다.
  expect(await buttonHeight(page,'library','#newDocumentBtn')).toBeCloseTo(32,0);
  // BIZ-위쪽정돈(11/09 01:22 확정안, 사업 보고만 예외): 사업 보고 [+]는 동그란 [+]가 아니라 맨 윗줄 작은 아이콘(32px).
  expect(await buttonHeight(page,'meetings','#newMeetingBtn')).toBeCloseTo(32,0);
  for(const height of round)expect(height).toBeCloseTo(36,0);

  await clickView(page,'tasks');
  // UI-할일입력: the [할 일] screen has no [+] to wait on any more. Wait for the screen itself and its always-visible input, so the scroll below
  // never runs while the screen is still hidden (scrolling a hidden row does nothing, and the router then scrolls to the top).
  await expect(page.locator('#tasksView')).toBeVisible({timeout:10000});
  await expect(page.locator('#tasksView .home-quick [data-quick-input]')).toBeVisible({timeout:10000});
  const rows=page.locator('#gtTaskBody .gt-row');
  await expect(rows).toHaveCount(24,{timeout:10000});
  await expect(rows.last().locator('.gt-unlinked-badge')).toHaveCount(0);
  await page.evaluate(()=>{
    const items=document.querySelectorAll('#gtTaskBody .gt-row');
    items[items.length-1]?.scrollIntoView({block:'end',behavior:'instant'});
  });
  await page.waitForTimeout(80);
  const clearance=await page.evaluate(()=>{
    const items=document.querySelectorAll('#gtTaskBody .gt-row');
    const item=items[items.length-1]?.getBoundingClientRect();
    return item?{itemBottom:item.bottom,tabsTop:document.querySelector(".mobile-tabs").getBoundingClientRect().top,scrollY:window.scrollY,docHeight:document.documentElement.scrollHeight}:null;
  });
  expect(clearance).not.toBeNull();
  expect(clearance.itemBottom).toBeLessThanOrEqual(clearance.tabsTop-4);
  expect(clearance.scrollY).toBeGreaterThan(0);
});
