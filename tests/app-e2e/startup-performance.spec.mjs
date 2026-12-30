import {clickView} from './helpers/shell-navigation.mjs';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loginEntry } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
const TEST_ORIGIN=process.env.APP_E2E_ORIGIN||'http://127.0.0.1:8123';

const loaderUrl=`${TEST_ORIGIN}/app/loader-v2.js?p6-startup-contract=1`;
const read=path=>readFileSync(path,'utf8');

test('Web2 first paint uses the final icon without a green placeholder or late favicon rewrite',async()=>{
  const html=read('app/index.html');
  const pwa=read('app/pwa.js');
  const manifest=read('app/windows-manifest.json');
  const sw=read('app/sw.js');
  // UI-디자인손질 7: the 9-6 frame icon (one SVG; its dot grows at 32px and below). iOS gets a PNG.
  const icon='./app-icon.svg';
  expect(html).toContain(`rel="icon" href="${icon}"`);
  expect(html).toContain('rel="apple-touch-icon" href="./icons/app-icon-180.png"');
  expect(html).toContain('rel="manifest" href="./windows-manifest.json"');
  expect(html).toContain(`class="brand-icon" src="${icon}"`);
  expect(html).not.toContain('class="leaf"');
  expect(pwa).not.toContain('favicon');
  expect(pwa).not.toContain('apple-touch-icon');
  expect(pwa).not.toContain('createElement(\'link\')');
  expect(manifest).toContain('20261229-bokdoong');
  for(const source of [html,pwa,manifest,sw])expect(source).not.toContain('20261115-nojoplus');
  expect(sw).not.toContain("addEventListener('push'");
  expect(sw).not.toContain("addEventListener('notificationclick'");
  for(const source of [html,pwa,manifest,sw])expect(source).not.toContain('20260913-3');
});

test('shell has a single visible Web2 brand and no duplicate workspace heading',async()=>{
  const html=read('app/index.html');
  expect((html.match(/data-core-brand/g)||[]).length).toBe(2);
  expect(html).toContain('class="brand" data-core-brand');
  expect(html).toContain('class="sidebar-brand" data-core-brand');
  expect(html).not.toContain('class="workspace-head"');
  expect(html).not.toContain('id="workspaceName"');
});

test('authenticated session exposes a non-sensitive startup shell before workspace membership resolves', async () => {
  const html=read('app/index.html');
  expect(html).toContain('id="bootView"');
  expect(html).toContain('업무 공간을 확인하고 있습니다.');
  const loader=read('app/loader-v2.js');
  // 요청 #4488(CC144): 소속 확인은 로그인 확인 직후에 보내고(공용 프로그램을 기다리지 않음) 로그인된 바탕은 그 답을 기다리지 않고 보인다.
  // 그래서 '바탕 코드가 소속 확인 코드보다 앞'이 아니라 뜻 그대로 본다: 소속 확인은 세션 확인 뒤에 시작하고, 바탕을 보인 뒤에야 그 답(작업공간 준비)을 기다린다.
  // 실제 동작(소속 확인 답을 붙든 동안 바탕이 보임)은 speed-home-nav.spec.mjs가 화면으로 본다.
  expect(loader.indexOf("mark('sessionCheckComplete'")).toBeLessThan(loader.indexOf("workspacePrefetchStart"));
  expect(loader.indexOf("workspacePrefetchStart")).toBeLessThan(loader.indexOf("document.querySelector('#bootView')"));
  expect(loader.indexOf("document.querySelector('#bootView')")).toBeLessThan(loader.indexOf("await window.__KPTU_TEAM_READY__"));
  expect(loader.slice(loader.indexOf("workspacePrefetchStart"),loader.indexOf("mark('authenticatedShellVisible')"))).not.toMatch(/await\s+(?:window\.)?__KPTU_(?:BOOT_MEMBERSHIP_PROMISE|TEAM_READY|CUSTOM_WORDS)__/);
  expect(loader).toContain("mark('authenticatedShellVisible')");
  expect(loader).toContain("mark('membershipCheckStart')");
  expect(loader).toContain("mark('membershipCheckComplete')");
  const team=read('app/team.js');
  expect(team).toContain("'accessDeniedView','appView','bootView'");
});

test('startup preloads only route-agnostic core assets', async () => {
  const html=read('app/index.html');
  const head=html.slice(0,html.indexOf('</head>'));
  expect(head).toContain('<script src="./app.js" defer></script>');
  for(const asset of [
    './loader-v2.js','./runtime-client.js','./native-auth-bridge.js',
    './calendar-return-bridge.js'
  ]) expect(head).toContain('rel="modulepreload" href="'+asset+'"');
  expect(head).not.toContain('rel="modulepreload" href="./team.js');
  expect(head).not.toContain('home-dashboard-v2.js');
  expect(read('app/app.js')).toContain("import('./loader-v2.js')");
  const loader=read('app/loader-v2.js');
  const viewLoader=read('app/view-loader.js');
  expect(loader).toContain("const runtimeReady=import('./runtime-client.js')");
  expect(loader).toContain("import('./team.js')");
  expect(loader).toContain("import('./view-loader.js')");
  expect(loader).not.toContain("import('./google-tasks.js");
  expect(loader).not.toContain("push-notifications-ui.js");
  expect(viewLoader).not.toContain('notification-center-ui');
  expect(loader.indexOf('await runtimeReady')).toBeLessThan(loader.indexOf("const authenticated=await window.KPTURuntime.session.ensure()"));
});

test('startup loads only requested route CSS before showing the shell', async () => {
  const loader=read('app/loader-v2.js');
  const views=read('app/view-loader.js');
  expect(loader).toContain('await viewLoader.prepare(requested)');
  expect(loader).not.toContain('ensureFeatureStyles');
  expect(loader).not.toContain("styles.css");
  for(const asset of [
    './calendar-ui.css',
    './task-layout.css',
    './google-tasks.css',
    './project-system-v3.css',
    './library-upload.css',
    './meeting-ui.css',
    './suborganizations.css',
    './workplace-detail.css'
  ]) expect(views).toContain(asset);
});

test('requested route is resolved before view-specific feature loading', async () => {
  const source=read('app/loader-v2.js');
  const viewLoader=read('app/view-loader.js');
  expect(source).toContain("const rawRequested=params.get('view')||(params.get('project')?'projects':'home')");
  expect(source).toContain("result=await viewLoader.load(requested)");
  expect(source).not.toContain("const homeResult=await window.__KPTU_HOME_READY__");
  expect(source).not.toContain("if(requested&&requested!=='home')await loadFeatures()");
  expect(source).not.toContain("defer(()=>loadFeatures()");
  // HOME-업무일지홈: 홈 = 업무일지(home 불러오기가 journal.js), 옛 journal 이름은 별칭.
  expect(viewLoader).toContain("const loaders={home,weekly,basket,calendar,tasks,diary,projects,library,meetings,team:organizations,hwp:hwpLab,profile,search,photos,calls,telegram,arsenal,habits:life,wardrobe:life,plants,mind,occasions,goals,study,recs,outside,files,updates,whatsnew,review,feedback,signups,blog,reading,lock,settings}"); // NAV-조직사업합침: 주간 보고(weekly)는 업무일지 칸을 함께 쓴다 // UIU3: 설정 화면(?view=settings)
  expect(viewLoader).toContain("async function home(){ await module('./journal.js'); return {ok:true} }");
  expect(viewLoader).not.toContain("home-read.js");
});

test('direct feature URLs load one requested view and keep failures visible', async () => {
  const source=read('app/loader-v2.js');
  expect(source).toContain("startup?.mark('requestedViewLoadStart',{view:requested})");
  expect(source).toContain("startup?.mark('requestedViewReady',{view:requested})");
  expect(source).toContain("box.id='deferredFeatureError'");
  expect(source).toContain("setAttribute('role','alert')");
  expect(source).not.toContain("await window.__KPTU_HOME_READY__");
  expect(source).not.toContain("await loadFeatures()");
});

test('feature modules reuse authenticated boot context', async () => {
  const team=read('app/team.js');
  const runtime=read('app/runtime-client.js');
  expect(team).toContain("user=userFromSession()||await getUser()");
  expect(team).toContain("workspace:app_workspaces(id,slug,name)");
  expect(team).toContain("window.KPTURuntime?.context?.set?.(window.__KPTU_BOOT_CONTEXT__)");
  expect(runtime).toContain("context:{read:contextRead,set:contextSet,clear:contextClear}");
});

test('route manifest keeps retired modules out and Web1 views isolated', async () => {
  const source=read('app/view-loader.js');
  for(const retired of ['./page-list-controller.js','./page-save-controller.js','./page-builder.js','./page-shortcut.js','./page-management.js','./page-inline-viewer-v2.js']){
    expect(source).not.toContain(retired);
  }
  expect(source).not.toContain('web1-board');
  expect(source).not.toContain('./web1-press.js');
  expect(source).not.toContain('./press-import');
  expect(source).not.toContain('./workflow-ai-v3.js');
  expect(source).not.toContain('./media-workflow.js');
});

test('calendar and Web1 board startup exclude non-critical integrations and duplicate project reads', async () => {
  const views=read('app/view-loader.js');
  const team=read('app/team.js');
  const library=read('app/library-upload.js');
  const meetings=read('app/meeting-round-detail.js');
  const health=read('app/calendar-health.js');

  const calendarStart=views.indexOf('async function calendar()');
  const tasksStart=views.indexOf('async function tasks()');
  const calendarBlock=views.slice(calendarStart,tasksStart);
  expect(calendarBlock).toContain("background(google)");
  expect(calendarBlock).toContain("background(style('./suborganizations.css').then(organizationOrder).then(()=>module('./suborganizations.js'");
  expect(calendarBlock).toContain("google.then(()=>module('./calendar-health.js'))");
  expect(calendarBlock.indexOf("return {ok:true}")).toBeGreaterThan(calendarBlock.indexOf("background(google)"));
  expect(health).toContain("window.__KPTU_GOOGLE_STATE__");
  expect(health).toContain("cached&&typeof cached.connected==='boolean'?cached");

  // NOTE-게시 ③: 공유 페이지 화면(async function pages)은 없다. 옛 Web1 부품도 돌아오지 않는다.
  expect(views).not.toContain('async function pages()');
  expect(views).not.toContain("module('./share-pages.js')");
  expect(views).not.toContain('web1-board');
  expect(views).not.toContain('page-design-core');

  expect(team).toContain('window.KPTUTeamData={');
  expect(library).toContain('window.KPTUProjectCatalog');
  expect(library).not.toContain('/rest/v1/app_spaces');
  expect(meetings).toContain('window.KPTUTeamData?.spaces?.()');
});

test('feature navigation lazy-loads only the destination view and nonmembers stop before feature loading', async () => {
  const source=read('app/loader-v2.js');
  expect(source).toContain("if(teamState!=='workspace')return;");
  expect(source).not.toContain("access-approval.js");
  expect(source).toContain("event.stopImmediatePropagation()");
  expect(source).toContain('#appView [data-goto]');
  expect(source).not.toContain('data-hdv-goto'); // HOME-업무일지홈: 옛 홈 대시보드(home-dashboard-v2) 이동 버튼은 화면째 없음
  expect(source).toContain('#newTaskBtn');
  expect(source).toContain("viewLoader.load(view).then");
  // BIZ-버튼줄정리: openView는 ⋯ 메뉴 판(#appView 밖)이 같은 기다림·실패 줄로 화면을 여는 길이다.
  expect(source).toContain("window.KPTUDeferredFeatures={load:()=>viewLoader.loadAll(),loadView:viewLoader.load,openView,withView}");
  expect(source).not.toContain("const homeResult=await window.__KPTU_HOME_READY__");
});

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
async function loginWithMock(page){
  const user={id:'p6-flow-user',email:'p6-flow@example.org',user_metadata:{display_name:'P6 QA'}};
  await page.route(SB+'/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const data=path==='/auth/v1/token'?{access_token:'p6-flow-access',refresh_token:'p6-flow-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}:
      path==='/auth/v1/user'?user:
      path==='/rest/v1/app_workspace_members'?[{workspace_id:'p6-flow-workspace',user_id:user.id,role:'owner',workspace:{id:'p6-flow-workspace',slug:'kptu-work',name:'웹2'}}]:
      path==='/rest/v1/app_workspaces'?[{id:'p6-flow-workspace',name:'웹2'}]:
      path==='/rest/v1/app_profiles'?[{user_id:user.id,display_name:'P6 QA'}]:
      path==='/functions/v1/google-calendar'?{connected:false,enabled:false,selected:[],calendars:[],events:[]}:
      path.startsWith('/rest/v1/')?[]:{};
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto(loginEntry(`${TEST_ORIGIN}/app/`));
  await signInWithSession(page,user.email);
  await page.waitForURL(`${TEST_ORIGIN}/app/`);
  await page.waitForFunction(()=>typeof window.__KPTU_STARTUP__?.marks?.homeUsable==='number');
}

test('tab navigation waits for deferred feature data on first click',async({page})=>{
  let release;
  const pending=new Promise(resolve=>release=resolve);
  // Home preloads this dependency in the background; the first task navigation awaits it.
  // Keep it pending until the loading state is observed instead of racing a fixed delay.
  await page.route('**/app/google-tasks.js*',async route=>{await pending;await route.continue();});
  try{
    await loginWithMock(page);
    await clickView(page,'tasks');
    await expect(page.locator('#deferredFeatureStatus')).toBeAttached();
    await expect(page.locator('#deferredFeatureStatus')).toHaveAttribute('role','status');
    // UI-기다림표시통일: 글자 없이 위쪽 가는 줄 하나(민트 상자 아님).
    await expect(page.locator('#deferredFeatureStatus')).toHaveText('');
    await expect(page.locator('#deferredFeatureStatus')).toHaveAttribute('aria-label','불러오는 중');
    await expect(page.locator('#deferredFeatureStatus')).not.toHaveClass(/\bnotice\b/);
    await expect(page.locator('.top-wait')).toHaveCount(1); // UI-로딩맨위: 막대는 화면 맨 위 한 곳
    await expect(page.locator('.wait-bar')).toHaveCount(0);
    await expect(page.locator('#homeView')).toBeVisible();
    await expect(page.locator('#tasksView')).toBeHidden();
  }finally{release();}
  await expect(page.locator('#tasksView')).toBeVisible({timeout:15000});
  await expect(page.locator('#deferredFeatureStatus')).toHaveCount(0);
});

test('deferred module failure leaves the screen before usable and shows an alert',async({page})=>{
  await page.route('**/app/project-system-v3.js*',route=>route.abort());
  await loginWithMock(page);
  // MTG-프로젝트합치기 3단계: 사업영역 관리(projects)는 사업 보고 ⋯ 안에서 연다(clickView). 그래서 그 앞 화면은 홈이 아니라 사업 보고다.
  await clickView(page,'projects');
  await expect(page.locator('#deferredFeatureError')).toHaveAttribute('role','alert');
  await expect(page.locator('#deferredFeatureError')).toContainText('불러오지 못했어요');
  await expect(page.locator('#deferredFeatureError .wait-retry')).toHaveText('다시');
  await expect(page.locator('#deferredFeatureError')).not.toHaveClass(/\bnotice\b/);
  await expect(page.locator('#meetingsView')).toBeVisible();await expect(page.locator('#projectsView')).toBeHidden();
});


test('startup diagnostics keep only timing metadata and debug UI is opt-in',async({page})=>{
  await loginWithMock(page);
  const sample=await page.evaluate(()=>window.KPTUStartupDiagnostics?.latest?.());
  expect(sample).toBeTruthy();
  expect(sample.outcome).toBe('home-usable');
  expect(sample.totalMs).toBeGreaterThan(0);
  expect(sample.requests.map(x=>x.name)).toContain('workspace-member');
  // Home data is asynchronous; project requests can complete after shell diagnostics finalize.
  expect(sample.requests.map(x=>x.name)).not.toEqual(expect.arrayContaining(['tasks','documents','app_events']));
  const serialized=JSON.stringify(sample);
  expect(serialized).not.toContain('p6-flow-user');
  expect(serialized).not.toContain('p6-flow-access');
  await expect(page.locator('#startupDiagCopy')).toHaveCount(0);

  await page.goto(`${TEST_ORIGIN}/app/?startup-debug=1`);
  await page.waitForFunction(()=>typeof window.__KPTU_STARTUP__?.marks?.homeUsable==='number');
  await expect(page.locator('#startupDiagCopy')).toBeVisible();
});
