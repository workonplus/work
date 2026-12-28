import { appOrigin } from './helpers/test-origin.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import { test, expect } from '@playwright/test';
import {pickReportKind} from './helpers/report-filter.mjs';
import { enterLogin } from './helpers/login-entry.mjs';
import {expectProjectTitle} from './helpers/screen-title.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import {OPERATOR_ORG_ORDER,OPERATOR_REPORT_CALENDAR} from '../org-order-fixture.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const user={id:'design-system-user',email:'design-system@example.org',user_metadata:{display_name:'Design QA'}};
const workspace={id:'design-system-workspace',slug:'design-system',name:'웹2'};

async function mockApp(page,{spaces=[],tasks=[],calendarEvents=[]}={}){
  await installViewPrefsServer(page,{calendar_view:'month'},{base:{org_order:OPERATOR_ORG_ORDER,report_calendar:OPERATOR_REPORT_CALENDAR}}); // MULTI ②-3: 운영자 설정을 가진 사람
  await page.route(`${SB}/**`,async route=>{
    const url=new URL(route.request().url());
    const path=url.pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token')return ok({access_token:'design-access',refresh_token:'design-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user});
    if(path==='/auth/v1/user')return ok(user);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/functions/v1/google-calendar')return ok(url.searchParams.get('action')==='event'?{event:calendarEvents[0]}:{connected:calendarEvents.length>0,enabled:calendarEvents.length>0,selected:['primary'],calendars:[{id:'primary',summary:'QA',primary:true}],events:calendarEvents,eventColors:{}});
    if(path==='/functions/v1/google-tasks')return ok({connected:true,authorized:true,pending_scope:"all",tasks});
    if(path==='/functions/v1/push-notifications')return ok({enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'});
    if(path.startsWith('/functions/v1/'))return ok({});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:workspace.id,user_id:user.id,role:'owner',email:user.email}]);
    if(path==='/rest/v1/app_workspaces')return ok([workspace]);
    if(path==='/rest/v1/app_profiles')return ok([{user_id:user.id,display_name:'Design QA'}]);
    if(path==='/rest/v1/app_meetings')return ok([{id:'type-meeting',workspace_id:workspace.id,title:'Fixture meeting',meeting_name:'Fixture meeting',round_no:2,meeting_at:'2026-10-05T12:00:00'}]);
    if(path==='/rest/v1/app_suborganizations')return ok([{id:'type-org',name:'Fixture organization',active:true,created_by:user.id}]);
    if(path==='/rest/v1/app_suborganization_assignees')return ok([{organization_id:'type-org',user_id:user.id}]);
    if(path==='/rest/v1/app_documents')return ok([{id:'size-doc',workspace_id:workspace.id,title:'Fixture document',created_by:user.id,url:'https://example.org/fixture.pdf'}]);
    if(path==='/rest/v1/app_tasks')return ok([]);
    if(path==='/rest/v1/app_spaces')return ok(spaces);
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



import {execFileSync} from 'node:child_process';
import { signInWithSession } from './helpers/session-login.mjs';
import { closeProjectDetail } from './helpers/project-detail.mjs';
import {addReport} from './helpers/report-add.mjs';
// Compare retained styles on the same calendar day in both the historical device-time app and KST app.
const fixtureNow=new Date('2026-10-05T03:00:00Z');
const fixtureTaskDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(fixtureNow);
async function boot(page,tasks=[{id:'font-task',title:'Typography QA task',notes:'Typography QA notes',due:fixtureTaskDay(),status:'needsAction',taskListId:'@default',taskListTitle:'QA',source:'google-task'}],calendarEvents=[{id:'font-event',calendarId:'primary',title:'Typography QA event',start:fixtureTaskDay()+'T12:00:00+09:00',end:fixtureTaskDay()+'T13:00:00+09:00',color:'var(--kptu-primary)'}]){
 await page.clock.setFixedTime(fixtureNow);
 await mockApp(page,{tasks,calendarEvents,spaces:[{id:'type-project',workspace_id:workspace.id,name:'Fixture project',status:'active',owner_id:user.id,created_by:user.id,metadata:{project_system:'v2',management_version:2}},{id:'type-archive',workspace_id:workspace.id,name:'Archive fixture',status:'archived',owner_id:user.id,created_by:user.id,metadata:{project_system:'v2',management_version:2}}]});
 await page.goto(`${appOrigin}/app/`);await signIn(page);
}
async function view(page,name){await clickView(page,name);await expect.poll(()=>page.evaluate(name=>window.KPTUViewLoader.isLoaded(name),name)).toBe(true);}
async function baseline(page,ref='3824ca580ddcc1ba50154b45cf220c6e73742627'){
 const cache=new Map();
 await page.route(new RegExp('^'+appOrigin.replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&')+"\\/(?:app|press)\\/"),route=>{
  let path=new URL(route.request().url()).pathname.slice(1);if(path.endsWith('/'))path+='index.html';
  if(!/\.(css|js|html)$/.test(path))return route.continue();
  if(!cache.has(path))cache.set(path,execFileSync('git',['show',ref+':'+path],{encoding:'utf8'}));
  const contentType=path.endsWith('.css')?'text/css':path.endsWith('.js')?'text/javascript':'text/html';
  return route.fulfill({status:200,contentType,body:cache.get(path)});
 });
}


// UI-디자인기준 2/3(8-9d): 일정·할 일·프로젝트 목록은 새 기준(ui-standard.css)으로 바뀌어 옛 main과의 전체 계산 스타일 비교에서 뺀다.
// 이 세 화면의 새 모양은 각 화면 검사(button-sizing·calendar-toolbar-one-row·project-system-v3·task-screen-cleanup 등)가 맡고,
// 대화상자 검사(audit)는 그대로 한다.
// UI-디자인기준 3/3 1부(8-9e-1): 담당조직·자료실·회의도 새 기준으로 바뀌어 같은 방식으로 뺀다. 새 모양은 ui-standard-3a 검사가 맡고,
// 아래 필터 검사는 홈 빠른 입력 탭과 비교로 되돌린다. 남은 화면(성명·게시판)은 2부에서 옮긴다.
// UI-디자인기준 3/3 3부(8-9e-3, 마지막): 성명·게시판도 새 기준으로 옮겼다. 옛 main 비교에서 뺀 화면은 이제 모두
// 새 기준과 비교한다(2/3 원장 ② 되돌림): 보이는 글자의 굵기는 400·500 두 가지, 버튼 모양 컨트롤은 높이 하나(46px)·13px(UI-버튼크기부터 필터 칩·보조 버튼은 32px).
// 일정 월간·주간 칸(#calendarGrid·#calendarWeek)과 글 본문(.md-body)은 내용 표시라 뺀다.
const DS_VIEWS=new Set(['projects','tasks','calendar','team','library','meetings']);
const newStandard=p=>p.evaluate(()=>{
 const view=document.querySelector('.view-panel:not(.hidden)'),bad=[];
 for(const e of view.querySelectorAll('*')){
  // UI-PC프로젝트좌우: PC(≥1024) 프로젝트 화면 오른쪽 칸은 상세 창(#ps3DetailModal)을 그대로 옮긴 것이라 창 검사(D-6b·audit)가 맡는다.
  // ORG-PC좌우: 담당조직 화면 오른쪽 칸(#wdDetailPane)도 같은 상세 창(#wdModal)을 옮긴 것이다.
  if(!e.checkVisibility()||e.closest('#calendarGrid,#calendarWeek,.md-body,.a11y-only,#ps3DetailPane,#wdDetailPane'))continue;
  const s=getComputedStyle(e),text=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  // LIB-목록간격(2026-10-23 사용자 확정 11:02): 자료실 트리의 맨 위 단 이름(프로젝트·'프로젝트 없음')만 굵게(700) — 두 가지 굵기 기준의 유일한 예외.
  // UI-보기탭한모양(S52-17, 시안 승인): 보기 바꾸기 탭의 고른 칸만 굵게(--ds-weight-strong) — 두 번째 예외.
  // ORG-탭안보기메뉴(#3374): PC 큰 탭은 고른 칸 글자가 칸 안 span(탭 이름·보기 이름 폭 잡기)에 있다 — 고른 칸 안 글자도 같은 예외(보기 이름 자체는 보통 굵기).
  if(text&&!['400','500'].includes(s.fontWeight)&&!(s.fontWeight==='700'&&e.matches('summary[data-lu-top] > .lu-node-name'))&&!(s.fontWeight==='600'&&e.closest('.ds-seg button.ds-seg-btn:is([aria-pressed="true"],[aria-selected="true"],[aria-checked="true"])')))bad.push([e.tagName,e.className,s.fontWeight].join(' '));
  if(e.matches('button.primary,button.secondary,button.mini,.filter-chips button')&&!e.matches('.icon-btn,.chip-rows-more,#newEventBtn,#newTaskBtn,#newProjectBtn,#newDocumentBtn,#newMeetingBtn,#reportRecordBtn,#phoneRecordBtn,.calendar-toolbar *')&&(innerWidth>760||!e.matches('.so-add-link,[data-sp-new],.lb-add'))/* BIZ-위쪽정돈PC(11/09): 사업 보고 [+]·[녹음]은 모든 폭 작은 아이콘(글자 없음) */){
   // UI-버튼크기: 필터 칩·보조 버튼([분류 수정])은 32px. UI-버튼전수조사: 채운 버튼은 36px, 나머지 버튼도 32px.
   // UI-칩줄두줄(2026-10-31): 칩 줄의 칩은 26px·12px.
   const chip=e.matches('.filter-chips button');
   const h=Math.round(e.getBoundingClientRect().height),want=chip?26:e.closest('.head-btns')?28:e.matches('#manageLibraryBtn')||e.matches('#newMeetingBtn')&&innerWidth>760||e.matches('[data-sp-new]')&&innerWidth>760?32:e.matches('.primary')?36:32;/* BIZ-버튼줄정리: [+ 사업 보고]는 작고 낮게 32px *//* V91-BR3: 창 머리 줄 글자 단추(.head-btns — 사업 보고 오른쪽 칸 [녹음]·[취소][저장])는 창 아래 버튼 줄 가족 28px *//* UI-버튼전수조사(2026-10-24): 채운 버튼 36px, 나머지 32px(46px 버튼 없음) */// UI-버튼줄이기: [새 공유 페이지]는 폰도 36px.// UI-PC회의·UI-PC버튼36: PC 목록 머리 추가 버튼은 입력칸 높이(36px).
   if(h!==want||s.fontSize!==(chip?'12px':'13px'))bad.push([e.tagName,e.id||e.className,h,s.fontSize].join(' '));
  }
 }
 return bad;
});
// LOOK-다섯가지 ①: 할 일 줄 ⋯는 보이는 폭 36px, 누르는 범위(::after)는 44px.
const touchBox=locator=>locator.evaluate(el=>{const r=el.getBoundingClientRect(),p=getComputedStyle(el,'::after'),on=p.content!=='none'&&p.position==='absolute';return {width:Math.max(r.width,on?parseFloat(p.width)||0:0),height:Math.max(r.height,on?parseFloat(p.height)||0:0)}});
for(const width of [390,1440])test('D-3e modal roles and excluded list computed styles '+width,async({page,browser})=>{
 await page.setViewportSize({width,height:900});await boot(page);
 const original=await browser.newPage({viewport:{width,height:900}});await baseline(original,'b9dbcaee0b8e92bd8d80334bf97999f561deef94');await boot(original);
 for(const name of ['projects','meetings','team','tasks','calendar','library']){
  for(const p of [page,original])await view(p,name);
  // Empty headings disappear; retained headings keep the established style.
  // The changed task region gets explicit D-할일화면정리 roles below.
  // UI-PC할일: PC(≥1024)는 기한별 열(tasks-pc-columns.spec.mjs). 열 머리·카드 글자 역할을 여기서 같은 값으로 보고, 묶음 목록 역할은 폰(390)에서 본다.
  if(name==='tasks'&&width>=761){
    const style=el=>{const s=getComputedStyle(el);return [el.tagName,s.fontSize,s.color,s.fontWeight]};
    await expect.poll(()=>page.locator('[data-gt-col="now"] .gt-col-head').evaluate(style)).toEqual(['H3','13px','rgb(15, 110, 86)','500']);
    await expect(page.locator('[data-gt-count]')).toHaveText('할 일 1개');
    await expect(page.locator('[data-gt-count]')).toHaveCSS('font-size','12px');
    await expect(page.locator('#gtTaskBody .gt-main b')).toHaveCSS('font-size','13px');
    await expect(page.locator('#gtTaskBody .gt-meta')).toHaveCSS('font-size','12px');
    await expect(page.locator('#newTaskBtn')).toHaveCount(0);await expect(page.locator('#tasksView .home-quick [data-quick-save]')).toHaveCount(1); // QUICK-추가칸안: [추가]는 칸 안
    for(const selector of ['[data-gt-info]','[data-gt-menu]','[data-gt-toggle]']){
      const box=await touchBox(page.locator(selector));expect(box.width,selector).toBe(44);expect(box.height,selector).toBe(44);
    }
    await page.locator('[data-gt-info]').click();await audit(page,'gtScopeModal');await expect(page.locator('#gtScopeModal .gt-scope-note')).toHaveCSS('font-size','14px');await page.locator('[data-gt-scope-close]').click();
  }else if(name==='tasks'){
    const style=el=>{const s=getComputedStyle(el);return [el.tagName,el.className,s.fontSize,s.color,s.fontWeight,s.lineHeight]};
    await expect(original.locator('#gt-week-head')).toBeVisible();
    // UI-디자인기준 2/3(8-9d): 기한 묶음 이름은 섹션 이름(13px·500·할 일 색 --ds-kind-task-ink).
    await expect.poll(()=>page.locator('#gt-today-head').evaluate(style)).toEqual(['H4','gt-group-head','13px','rgb(15, 110, 86)','500','20.15px']);
    await expect(page.locator('#gt-week-head')).toHaveCount(0);
    await expect(page.locator('[data-gt-count]')).toHaveText('할 일 1개');
    await expect(page.locator('[data-gt-count]')).toHaveCSS('font-size','12px');
    await expect(page.locator('#gtTaskBody .gt-main b')).toHaveCSS('font-size','13px');
    await expect(page.locator('#gtTaskBody .gt-main b')).toHaveCSS('white-space','nowrap');await expect(page.locator('#gtTaskBody .gt-main b')).toHaveCSS('text-overflow','ellipsis');
    await expect(page.locator('#gtTaskBody .gt-meta')).toHaveCSS('font-size','12px');
    await expect(page.locator('#gtTaskBody .gt-meta')).toHaveCSS('color',await page.locator('[data-gt-count]').evaluate(el=>getComputedStyle(el).color));
    // UI-할일입력: no [+ 할 일]; the always-visible input's [추가] is 13px. UI-버튼줄이기: 폰도 36px(누르는 범위 44px).
    await expect(page.locator('#newTaskBtn')).toHaveCount(0);await expect(page.locator('#tasksView .home-quick [data-quick-save]')).toHaveCount(1);/* QUICK-추가칸안 */
    for(const selector of ['[data-gt-info]','[data-gt-menu]']){
      const box=await touchBox(page.locator(selector));expect(box.width,selector).toBe(44);expect(box.height,selector).toBe(44);
    }
    await page.locator('[data-gt-info]').click();await audit(page,'gtScopeModal');await expect(page.locator('#gtScopeModal .gt-scope-note')).toHaveCSS('font-size','14px');await page.locator('[data-gt-scope-close]').click();
  }
  // UI-필터알약 replaces these list controls; compare their new roles with home below.
  // Every retained list role and the unchanged modal audits still compare in full.
  const snapshot=async p=>p.locator('#'+name+'View').evaluate(el=>[...el.querySelectorAll('*')].filter(e=>!(e.id==='gt-week-head'&&el.querySelector('#gt-today-head'))&&!e.closest('#gtTaskSection,.calendar-view-switch,#calendarTodayBtn,.cmv-task-count,[data-calendar-task],#meetingTypeFilter,label[for="meetingTypeFilter"],#documentProject,label[for="documentProject"],#libraryViewFilter')&&e.checkVisibility()&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>{const s=getComputedStyle(e);const title=e.closest('#monthTitle');if(title)return ['B','',e.id==='monthTitle'&&innerWidth<=760?'20px':s.fontSize,s.color,s.fontWeight,e.id==='monthTitle'&&innerWidth<=760?'24px':s.lineHeight];if(e.id==='prevMonthBtn'||e.id==='nextMonthBtn')return [e.tagName,e.className,'calendar-arrow','muted',s.fontWeight,'1'];return [e.tagName,e.className,s.fontSize,s.color,s.fontWeight,s.lineHeight]}));
  // STAB-E2E간헐1104: 목록이 아직 그려지는 중에 한 번만 찍으면 어긋난다(#1845 브랜치에서 390 연속 실패, 재실행 통과). 옛 화면은 같은 값이 두 번 연달아 나올 때까지(그려짐이 끝날 때까지), 새 화면은 기대 값과 같아질 때까지 다시 읽는다.
  let expected=await snapshot(original);
  await expect.poll(async()=>{const next=await snapshot(original),same=JSON.stringify(next)===JSON.stringify(expected);expected=next;return same&&(name!=='projects'||next.some((row,i)=>row[0]==='SPAN'&&row[1]===''&&next.slice(0,i).some(r=>r[1]==='ps3-prow-name')))}).toBe(true); // 사업 목록은 줄 끝 숫자까지 그려져야 다 그린 것이다
  if(name==='projects'){
    // D-project-list changes exactly these retained list roles; other views and all dialog audits remain.
    const muted=await original.evaluate(()=>{const e=document.createElement('span');e.style.color='var(--kptu-muted)';document.body.append(e);const color=getComputedStyle(e).color;e.remove();return color});
    const heading=expected.findIndex(row=>row[0]==='H2');expect(heading).toBe(0);
    expected[heading]=['SPAN','muted','12px',muted,'400','18px'];
    const archive=expected.findIndex(row=>row[1]==='secondary ps3-toolbar-btn');expect(archive).toBeGreaterThan(heading);
    expected[archive]=['BUTTON','ps3-archive-link','12px',muted,'400','18.6px'];
    const nameIndex=expected.findIndex(row=>row[1]==='ps3-prow-name');expect(nameIndex).toBeGreaterThan(archive);
    expected[nameIndex]=['SPAN','ps3-prow-name kptu-list-name','16px',expected[nameIndex][3],'750','21.6px'];
    const oldZero=expected.findIndex((row,i)=>i>nameIndex&&row[0]==='SPAN'&&row[1]==='');expect(oldZero).toBeGreaterThan(nameIndex);
    expected[oldZero]=['SPAN','kptu-list-chevron','20px',muted,'400','20px'];
    await expect(page.locator('#projectGrid .add-list-head h2')).toHaveCount(0);
    await expect(page.locator('[data-ps3-total]')).toHaveText('사업영역 1개');
    await expect(page.locator('#projectGrid .ps3-prow-meta .ps3-dday')).toHaveCount(0);
  }
  if(name==='team'){
    // D-담당조직목록 intentionally replaces only the type role with a group heading above the retained name.
    const typeIndex=expected.findIndex(row=>row[1]==='sof-type');expect(typeIndex).toBeGreaterThan(0);
    expected.splice(typeIndex,1);
    const nameIndex=expected.findIndex(row=>row[0]==='H4');expect(nameIndex).toBeGreaterThan(0);
    expected[nameIndex][1]='kptu-list-name';
    const chevron=expected.findIndex(row=>row[1]==='so-chevron');expect(chevron).toBeGreaterThan(nameIndex);expected[chevron][1]='so-chevron kptu-list-chevron';
    const muted=await original.evaluate(()=>{const e=document.createElement('span');e.style.color='var(--kptu-muted)';document.body.append(e);const color=getComputedStyle(e).color;e.remove();return color});
    expected.splice(nameIndex,0,['DIV','so-group-heading','12px',muted,'400','18px']);
    await expect(page.locator('#soOrganizationList .sof-type')).toHaveCount(0);
    // UI-디자인기준 3/3: 묶음 이름 왼쪽, 오른쪽 "N곳".
    await expect(page.locator('#soOrganizationList .so-group-heading > span')).toHaveText(['그 외','1곳']);
  }
  if(!DS_VIEWS.has(name))await expect.poll(()=>snapshot(page),{message:name}).toEqual(expected);
  else expect(await newStandard(page),name+' new standard').toEqual([]);
  // UI-PC회의 → MEET-결과정리 ⑤(시안 C): PC(≥1024) 회의는 위쪽 칩 줄 없이 왼쪽 회의 종류 목록. 종류 줄은 목록 글자(13px)·누르는 높이 44px, 고른 종류 하나만 표시.
  if(name==='meetings'&&width>=761){
    await expect(page.locator('#meetingTypeFilter')).toHaveCount(0);
    await expect(page.locator('#meetingColumnPicker')).toHaveCount(0);
    await pickReportKind(page,'회의'); // MTG-기본종류전체: 처음은 [종류 전체], 회의 세 칸은 [회의]에서
    const kinds=page.locator('#meetingList .mcol-kinds [data-meeting-kind]');await expect.poll(()=>kinds.count()).toBeGreaterThan(0);
    await expect(page.locator('#meetingList .mcol-kinds [aria-current="true"]')).toHaveCount(1);
    for(const kind of await kinds.all())expect(await kind.evaluate(el=>{const s=getComputedStyle(el);return [s.fontSize,Math.round(el.getBoundingClientRect().height)]})).toEqual(['13px',44]);
  }
  if(name==='library'||name==='meetings'&&width<761){
    const groups=page.locator('#'+name+'View .filter-chips:not(#meetingColumnPicker):not(.report-period-chips)');// REPORT-기간고르기: 기간 칩 줄은 report-period.spec이 따로 본다
    // UI-바구니첨부메모 ⑪: 자료실은 프로젝트에 분류 7개 칩 줄이 더해진다. UI-바구니거르기: 자료 종류([일반 자료|회의자료만]) 줄은 없앴다.
    // UI-전수디자인점검 F01: 사업 보고(폰)는 위쪽 칸 칩 줄 하나(사업영역·회의명은 줄 끝 [거르기 ▾] 창으로 접었다).
    // LIB-위쪽한줄(11/09): 자료실은 묶기·분류 모두 위 줄 고르기([폴더 ▾][분류 ▾])라 칩 줄이 없다(library-top-row.spec.mjs가 본다).
    // BIZ-위쪽정돈PC(11/09 10:52 A): 사업 보고 종류 칩 줄도 없앴다(모든 폭 [회의 ▾] 상자) — 두 화면 모두 칩 줄 0.
    await expect(groups).toHaveCount(0);
    // The home view is hidden here, so its tabs (height:auto) are compared by their declared min-height; the filters' real height is checked too.
    const style=el=>{const s=getComputedStyle(el);return [s.fontSize,s.fontWeight,s.lineHeight,s.minHeight,s.paddingLeft,s.paddingRight,s.color,s.backgroundColor,s.borderRadius]};
    // UI-버튼크기(2026-10-17): meeting/library filters are pill chips (32px, 999px corners, 13px/500, 12px side padding),
    // no longer copies of the home quick-input tabs (those became a small segment). Unselected chips are white with ink text,
    // the selected one is gray (종류 색 '그 밖'). The touch target stays 44px through ::after.
    const tokens=await page.evaluate(()=>Object.fromEntries(['--kptu-ink','--kptu-surface','--kptu-muted','--ds-kind-other-ink','--ds-kind-other-soft','--ds-select-ink','--ds-select-bg'].map(n=>{const e=document.createElement('span');e.style.color=`var(${n})`;document.body.append(e);const c=getComputedStyle(e).color;e.remove();return [n,c];})));
    for(const group of await groups.all()){
      await expect(group).toHaveAttribute('role','radiogroup');
      await expect(group.locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
      for(const radio of await group.getByRole('radio').all()){
        const selected=await radio.getAttribute('aria-checked')==='true';
        const [fontSize,fontWeight,,minHeight,paddingLeft,paddingRight,color,background,radius]=await radio.evaluate(style);
        expect([fontSize,fontWeight,minHeight,paddingLeft,paddingRight,radius],name+' filter chip style').toEqual(['12px','500','26px','8px','8px','999px']);
        expect([color,background],name+' filter chip color').toEqual(selected?[tokens['--ds-select-ink'],tokens['--ds-select-bg']]:[tokens['--kptu-ink'],tokens['--kptu-surface']]);
        expect((await radio.boundingBox()).height,name+' filter height').toBe(26);
        expect(await radio.evaluate(el=>parseFloat(getComputedStyle(el,'::after').height)),name+' filter touch').toBe(30);// UI-칩줄두줄: 두 줄이라 칩 둘레 2px
      }
    }
  }
  if(name==='calendar'){for(const id of ['prevMonthBtn','nextMonthBtn']){await expect(page.locator('#'+id)).toHaveCSS('font-size','24px');await expect(page.locator('#'+id)).toHaveCSS('line-height','24px');}}
  if(name==='calendar'&&width<=760){await expect(page.locator('#monthTitle')).toHaveCSS('font-size','18px');await expect(page.locator('#monthTitle')).toHaveCSS('line-height','24px');}

 }
 await view(page,'projects');await page.locator('#ps3ArchiveBtn').click();await audit(page,'ps3ArchiveModal');await page.locator('[data-ps3-close="ps3ArchiveModal"]').click();await page.locator('#newProjectBtn').click();await audit(page,'ps3CreateModal');await page.locator('[data-ps3-close="ps3CreateModal"]').click();await page.locator('[data-ps3-project="type-project"]').first().click();await expectProjectTitle(page,'Fixture project');await audit(page,'ps3DetailModal');await page.evaluate(()=>window.KPTUGoogleTasks.openLinkPicker({project_id:'type-project'}));await audit(page,'gtPickModal');await page.locator('[data-gt-pick-close]').click();await closeProjectDetail(page);
 await view(page,'meetings');await addReport(page);await audit(page,'meetingModal');await page.locator('#meetingModal').evaluate(el=>el.classList.add('hidden'));
 await view(page,'team');// UI-조직추가숨김: no add button on screen, so open the same dialog through the edit delegate.
 await page.evaluate(()=>{const b=document.createElement('button');b.id='soTestOpenEdit';b.setAttribute('data-so-edit','');document.body.append(b)});await page.locator('#soTestOpenEdit').dispatchEvent('click');await audit(page,'soEditModal');await page.locator('[data-so-close="soEditModal"]').click();
 await view(page,'library');await page.locator('#newDocumentBtn').click();await audit(page,'documentModal');await page.locator('#documentModal').evaluate(el=>el.classList.add('hidden'));
 await view(page,'calendar');await page.locator('#newEventBtn').click();await audit(page,'eventModal');await page.locator('#eventModal').evaluate(el=>el.classList.add('hidden'));
 // UI-디자인기준 3/3 3부(8-9e-3): 화면 색 창 줄은 목록 줄 이름 13px.
 await expect(page.locator('.theme-choices button').first()).toHaveCSS('font-size','13px');await original.close();
});
async function audit(page,id){
 const modal=page.locator('#'+id);await expect(modal).toBeVisible();
 const small=await modal.evaluate(root=>[...root.querySelectorAll('*')].filter(e=>e.checkVisibility()&&!e.closest('button,.icon-btn,[aria-hidden="true"]')&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<12).map(e=>({tag:e.tagName,id:e.id,class:e.className,size:getComputedStyle(e).fontSize})));
 expect(small,id).toEqual([]);
 for(const input of await modal.locator('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]),textarea,select').all())await expect(input).toHaveCSS('font-size','14px');
 // UI-회의결과창정리: 자료 등록 창 [📎 파일 고르기]는 label이지만 보조 버튼(13px)이다.
 for(const label of await modal.locator('label:not(.secondary):not(.primary):not(.library-pick-button)').all())await expect(label).toHaveCSS('font-size','12px');
 // UI-디자인기준 3/3 3부(8-9e-3): 창 제목은 새 기준 18px(--ds-text-title).
 for(const h2 of await modal.locator('.modal-head h2').all())await expect(h2).toHaveCSS('font-size','18px');
}

const modalIds=['ps3DetailModal','ps3CreateModal','ps3WorkstreamModal','ps3ProgressModal','ps3MilestoneModal','ps3ArchiveModal','ps3DeleteModal','meetingModal','meetingRoundDetailModal','wdModal','wdAffModal','wdTimeModal','soEditModal','soAssignModal','documentModal','libraryEditModal','libraryManageModal','eventModal','ciGoogleModal','taskModal','gtTaskModal','gtPickModal','gtScopeModal','themeModal','warDraftModal','polManageModal'];
for(const width of [390,1440])test('D-3e installed dialog templates use role sizes '+width,async({page},testInfo)=>{
 await page.setViewportSize({width,height:900});await boot(page);
 for(const name of ['projects','meetings','team','library','tasks','calendar'])await view(page,name);
 await view(page,'tasks');await page.locator('[data-gt-info]').click();await page.locator('[data-gt-scope-close]').click();
 const inventory=await page.evaluate(ids=>{
  const result={present:[],notInstalled:[],counts:{},violations:[]};
  // Synchronous template measurement avoids adding overlay history entries while walking closed templates.
  for(const id of ids){const root=document.getElementById(id);if(!root){result.notInstalled.push(id);continue}result.present.push(id);
   const className=root.className,aria=root.getAttribute('aria-hidden');root.classList.remove('hidden');root.setAttribute('aria-hidden','false');
   const text=[...root.querySelectorAll('*')].filter(e=>!e.closest('button,.icon-btn,[aria-hidden="true"]')&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()));
   result.counts[id]=text.length;
   for(const e of text){const size=parseFloat(getComputedStyle(e).fontSize);if(size<12)result.violations.push({id,element:e.id||e.className||e.tagName,size})}
   for(const e of root.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]),textarea,select'))if(getComputedStyle(e).fontSize!=='14px')result.violations.push({id,element:e.id,size:getComputedStyle(e).fontSize,want:14});
   for(const e of root.querySelectorAll('label:not(.secondary):not(.primary):not(.library-pick-button)'))if(getComputedStyle(e).fontSize!=='12px')result.violations.push({id,element:e.id||e.className,size:getComputedStyle(e).fontSize,want:12});
   for(const e of root.querySelectorAll('.modal-head h2'))if(getComputedStyle(e).fontSize!=='18px')result.violations.push({id,element:e.id,size:getComputedStyle(e).fontSize,want:18});root.className=className;if(aria===null)root.removeAttribute('aria-hidden');else root.setAttribute('aria-hidden',aria);
  }return result;
 },modalIds);
 expect(inventory.violations).toEqual([]);
 await testInfo.attach('dialog-inventory',{body:JSON.stringify({width,...inventory},null,2),contentType:'application/json'});
});

for(const width of [390,1440])test('D-4b month task style contract moves to retained day rows '+width,async({page,browser})=>{
 await page.setViewportSize({width,height:900});await boot(page);await view(page,'calendar');
   const dayOriginal=await browser.newPage({viewport:{width,height:900}});
   await baseline(dayOriginal,'5c81cfd845ee9d08f9e337ce1d0cb378d20c4169');await boot(dayOriginal);await view(dayOriginal,'calendar');
   // The old build keeps the calendar view on this device; the current build reads it from the server (view_prefs). Pick month through the button in both.
   await dayOriginal.locator('[data-calendar-view="month"]').click();
   for(const p of [page,dayOriginal]){
    const date=fixtureTaskDay();
    await expect.poll(()=>p.evaluate(date=>window.KPTUCalendarMonthView?.dayEvents(date).filter(e=>e.source==='task').length,date)).toBe(1);
    await p.evaluate(date=>KPTUCalendarDayOverflow.open(new Date(date+'T12:00:00'),KPTUCalendarMonthView.dayEvents(date)),date);
    await expect(p.locator('#calendarDayList [data-calendar-task="font-task"]')).toBeVisible();
   }
   // Compare every pre-existing task role unchanged, then check the added metadata role.
   const taskStyles=async p=>p.locator('#calendarDayList [data-calendar-task="font-task"]').evaluate(el=>[el,el.querySelector('.cmv-task-mark'),el.querySelector('.cmv-event-title')].map(e=>{const s=getComputedStyle(e);return [e.tagName,e.className,s.fontSize,s.color,s.fontWeight,s.lineHeight,s.backgroundColor,s.borderColor,s.opacity,s.textDecorationLine]}));
   // UI-디자인손질 2 (2026-10-16 사용자 결정): the day rows keep the same elements and roles, but are drawn as plain rows
   // (no fill or border, check circle, name 13px·400). Compare the roles with the baseline, then check the new look.
   const roles=rows=>rows.map(([tag,cls])=>[tag,cls.split(' ').filter(c=>!c.startsWith('ds-task-')).join(' ')]); // LOOK-다섯가지 ①: 공용 할 일 줄 이름표(ds-task-*)는 더해진 것이라 뺀다
   expect(roles(await taskStyles(page)),'calendar day task retained roles').toEqual(roles(await taskStyles(dayOriginal)));
   const row=page.locator('#calendarDayList [data-calendar-task="font-task"]');
   await expect(row).toHaveCSS('background-color','rgba(0, 0, 0, 0)');await expect(row).toHaveCSS('border-left-width','0px');
   await expect(row.locator('.cmv-event-title')).toHaveCSS('font-size','13px');await expect(row.locator('.cmv-event-title')).toHaveCSS('font-weight','400');
   await expect(page.locator('#calendarDayTasks .gt-day-main')).toHaveCount(1);
   await expect(page.locator('#calendarDayTasks .gt-meta')).toHaveCSS('font-size','12px');
   await expect(page.locator('#calendarDayTasks .gt-due')).not.toBeEmpty();
   await expect(page.locator('#calendarDayTasks')).not.toContainText('연결 안 됨');
   for(const p of [page,dayOriginal]){
    await p.locator('[data-close="calendarDayModal"]').click();
    await expect(p.locator('#calendarDayModal')).toBeHidden();
    await expect.poll(()=>p.evaluate(()=>history.state?.kptuOverlay)).toBeUndefined();
   }
   await dayOriginal.close();
});

// D-6b compares the exact pre-cleanup main, independent of future origin/main movement.
const d6bMain='23f5b87241a6a8b2db4f6bb552237ef4d41a3139';
const d6bSource=path=>execFileSync('git',['show',d6bMain+':app/'+path],{encoding:'utf8'});
const d6bSelectors=d6bSource('base-ui.css').split('\n').slice(194,210).map(line=>line.split('{')[0]);
// PRJ-기록입력: main line 202 styled the progress line (.ps3-pg-summary/.ps3-pg-next) and the header line under the title (#ps3Objective).
// The progress line is gone; the header line is now #ps3Summary with the same role, so the current page is read through that selector.
const d6bProgressLine='#ps3DetailModal :is(.ps3-pg-summary,.ps3-pg-next,#ps3Objective)',d6bHeaderLine='#ps3DetailModal #ps3Summary';
// PRESS-자료실편입 Contract: 삭제된 성명·보도자료 창(#pressDetailModal)은 현재 CSS 묶음 선택자에서 빠졌다.
// DOMAIN-④ E2: the Web1 board reader (#web1BoardDetailModal) is removed with Web1, like the press dialog before it.
const d6bDropPress=selector=>selector.replace(',#pressDetailModal','').replace(',#web1BoardDetailModal','');
const d6bCurrentSelectors=d6bSelectors.map(selector=>d6bDropPress(selector===d6bProgressLine?d6bHeaderLine:selector));
// UI-회의결과창정리: 업로드 상자 글자(#documentModal .library-dropzone strong)와 회의자료 라벨 설명은 화면에서 없어졌다.
const d6bRetired=['#documentModal .library-dropzone strong','#meetingModal .meeting-materials-block label span','#web1BoardDetailModal .w1b-detail-head h2'];

async function d6bPrepare(page,source){
 await boot(page);
 for(const name of ['projects','meetings','team','library','tasks','calendar'])await view(page,name);
 await view(page,'projects');await page.locator('#ps3ArchiveBtn').click();await page.locator('[data-ps3-close="ps3ArchiveModal"]').click();
 await page.locator('[data-ps3-project="type-project"]').first().click();
 await expect(page.locator('#ps3DetailModal')).toBeVisible();
 await expect(page.locator('#ps3Body [data-ps3-gtasks] .gt-row')).toHaveCount(1);
 await page.evaluate(()=>KPTUGoogleTasks.openLinkPicker({project_id:'type-project'}));
 await expect(page.locator('#gtPickModal')).toBeVisible();
 // 앱 점검 08: 옛 회의 AI 창(workflow-ai-v3.js)은 파일째 지웠다 — 그 창과 할 일 창 안 안내 줄의 글자 검사도 함께 걷었다.
 await page.evaluate(()=>{
  // Deferred/retained roles whose normal templates need additional API data, or no longer render.
  // Same structural markup on both sides, including status variants overridden by D-3e metadata color.
  const deferred={
   ps3DetailModal:'<div class="ps3-summary"><b>목표</b></div><div class="ps3-stat-grid"><b>1</b><span>개수</span></div><div class="ps3-row-main"><b>제목</b></div><div class="ps3-row-title"><b>제목</b></div><div class="ps3-type-row"><b>유형</b><small>설명</small></div><span class="badge published">완료</span>',
   ps3CreateModal:'<div class="ps3-type-row"><b>유형</b><small>설명</small></div>',
   wdModal:'<div class="wd-year">2026년</div><span class="wd-aff-chip taskforce">소속</span>',
   documentModal:'<div class="library-selected-file error"><span class="library-upload-state">실패</span></div><div class="library-selected-file unknown"><span class="library-upload-state">확인</span></div>'
  };
  for(const [id,html] of Object.entries(deferred))document.getElementById(id).insertAdjacentHTML('beforeend',html);
 });
}

// UI-PC프로젝트좌우: on a PC (≥1024) the project detail element sits in the projects screen's right pane, earlier in the
// page than the other dialogs, so each rule's elements are compared in one fixed order (tag, id, class) on both sides.
const d6bKey=el=>[el.tag,el.id,el.class,el.fontSize,el.color,el.ps3Head].join('\u0001');
async function d6bSnapshot(page,selectors=d6bSelectors){
 const rows=await page.evaluate(selectors=>selectors.map((selector,index)=>({line:index+195,elements:[...document.querySelectorAll(selector)].filter(el=>!el.closest('#mrdLeave,#mrdLoading,#mrdTodoCand,#mrdTodoLine')).map(el=>{
  const style=getComputedStyle(el);return {tag:el.tagName,id:el.id,class:el.className,fontSize:style.fontSize,color:style.color,ps3Head:(!!el.closest('#ps3DetailModal')&&el.matches('.ps3-section-head>h3,.ps3-fold>summary>h3'))||undefined,recordDoc:!!el.closest('.record-doc')||undefined,summaryCard:!!el.closest('.wd-summary-card')||undefined};
 })})),selectors);
 for(const row of rows)row.elements.sort((a,b)=>d6bKey(a)<d6bKey(b)?-1:d6bKey(a)>d6bKey(b)?1:0);
 return rows;
}

for(const width of [390,1280])test('D-6b all 16 rules preserve main font-size and color '+width,async({page,browser},testInfo)=>{
 const fs=await import('node:fs');
 await page.setViewportSize({width,height:900});
 const original=await browser.newPage({viewport:{width,height:900}});
 try{
  await baseline(original,d6bMain);
  await d6bPrepare(original,d6bSource);await d6bPrepare(page,path=>fs.readFileSync('app/'+path,'utf8'));
  // Compare the new meeting field under both style sets, retaining every existing element.
  // This keeps the full 16-rule comparison and also covers the added label/select.
  const meetingField=await page.locator('#libraryEditMeeting').evaluate(el=>el.closest('label').outerHTML);
  await original.locator('#libraryEditProject').evaluate((el,html)=>el.closest('label').insertAdjacentHTML('afterend',html),meetingField);
  // Compare the added record region under both style sets too; exclude no existing nodes.
  // PRJ-기록입력 rebuilt the project detail (one record list, small +, line lists) and removed the progress dialog.
  // Main's header line under the title keeps its size; then the same current markup is compared under main's and current styles.
  const mainHeaderSize=await original.locator('#ps3Objective').evaluate(el=>getComputedStyle(el).fontSize);
  for(const id of ['ps3DetailModal','ps3WorkstreamModal']){const html=await page.locator('#'+id).evaluate(el=>el.outerHTML);await original.locator('#'+id).evaluate((el,html)=>{el.outerHTML=html},html)}
  // MULTI-다른담당자맞춤 ①: 담당조직 창은 이름·종류 두 칸이 되었다 — 지금 마크업을 main 스타일 아래에서도 같은 값으로 비교한다.
  {const html=await page.locator('#soEditModal').evaluate(el=>el.outerHTML);await original.locator('#soEditModal').evaluate((el,html)=>{el.outerHTML=html},html)}
  await original.locator('#ps3ProgressModal').evaluate(el=>el.remove());await expect(page.locator('#ps3ProgressModal')).toHaveCount(0);
  // BASKET-할일출처 added the task editor's source-note line; compare it under both style sets too.
  const sourceNote=await page.locator('#gtSourceNote').evaluate(el=>el.outerHTML);
  await original.locator('#gtMeetingLinks').evaluate((el,html)=>el.insertAdjacentHTML('afterend',html),sourceNote);
  // UI-PC손맛묶음 ⑥(S56-52): 조직 상세 기록 표 아래 진행 한 줄(#wdLogState, 공용 .status)을 더했다 — main 쪽에도 넣어 양쪽 스타일로 비교한다.
  if(await page.locator('#wdLogState').count()&&await original.locator('#wdUpdates').count()&&!(await original.locator('#wdLogState').count())){const logState=await page.locator('#wdLogState').evaluate(el=>el.outerHTML);await original.locator('#wdUpdates').evaluate((el,html)=>el.insertAdjacentHTML('afterend',html),logState)}
  // UI-화면점검 ③: 할 일 수정 창 "연결할 프로젝트·조직"은 legend에 짧은 이름만 두고 안내문은 legend 밖 아래 작은 글씨로 옮겼고, legend 글자는 다른 라벨과 같은 12px로 맞췄다.
  // 현재 마크업을 main 쪽에도 넣고, 새로 정한 두 요소(.gt-links-legend·.gt-links-hint)의 크기는 아래 generic에서 빼고 pickers-org-project.spec이 확인한다.
  // S52-01: 연결은 두 줄(area-org-picker.css, .aop-*)로 바뀌었다. 그 모양은 generic에서 빼고 area-org-picker.spec·pickers-org-project.spec이 확인한다.
  const taskLinks=await page.locator('#gtTaskModal .gt-links').evaluate(el=>el.outerHTML);
  await original.locator('#gtTaskModal .gt-links').evaluate((el,html)=>{el.outerHTML=html},taskLinks);
  // S52-01 ③b·③c: 일정 추가·Google 일정 수정 '관련 담당조직'은 체크 목록 대신 한 줄(.aop-*), 자료 올리기·정보 수정 사업영역은 <select> 옆 칸 단추.
  // 그 모양은 area-org-picker.spec 등이 확인한다. 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다(기존 요소는 하나도 빼지 않는다).
  for(const sel of ['#soEventOrganizations','#soGoogleEditOrganizations']){if(!(await page.locator(sel).count())||!(await original.locator(sel).count()))continue;const html=await page.locator(sel).evaluate(el=>el.outerHTML);await original.locator(sel).evaluate((el,html)=>{el.outerHTML=html},html)}
  for(const id of ['docProject','libraryEditProject']){const html=await page.locator('#'+id).evaluate(el=>el.closest('label').outerHTML);await original.locator('#'+id).evaluate((el,html)=>{el.closest('label').outerHTML=html},html)}
  // UI-디자인손질 1 (2026-10-16 사용자 결정): "차수" has no separate "선택" tag any more; drop that removed node from
  // the baseline only. Every other optional tag (특이사항·약칭 etc.) is still compared.
  await original.evaluate(()=>document.querySelectorAll('#meetingRoundNo,#mrdEditRound').forEach(input=>input.closest('label')?.querySelector(':scope > .optional')?.remove()));
  // UI-안써도됨삭제(S67-15): 칸 이름 옆 '안 써도 됨'·'꼬리표 하나'·옛 '선택' 보조 글자를 없앴다. 없앤 표시만 main 쪽에서도 빼고 나머지는 그대로 비교한다.
  await original.evaluate(()=>document.querySelectorAll('.optional').forEach(el=>{if(/^(안 써도 됨|꼬리표 하나|선택)$/.test(el.textContent.trim()))el.remove()}));
  // PRJ-색 added the project color field (hidden value input + choices); compare it under both style sets too.
  const colorField=await page.locator('#ps3CreateColorField').evaluate(el=>el.outerHTML);
  await original.locator('#ps3CreateParent').evaluate((el,html)=>el.closest('label').insertAdjacentHTML('afterend',html),colorField);
  // FORM-시간입력 turned each date-time field into a date picker + 4-digit time cell; compare those fields under both style sets.
  for(const id of ['meetingAt','mrdEditAt','ps3MilestoneAt']){const html=await page.locator('#'+id).evaluate(el=>el.closest('label').outerHTML);await original.locator('#'+id).evaluate((el,html)=>{el.closest('label').outerHTML=html},html)}
  // FORM-시간입력 added the place field to the event edit window; compare it under both style sets too.
  const placeField=await page.locator('#ciGoogleLocation').evaluate(el=>el.closest('label').outerHTML);
  await original.locator('#ciGoogleEndTime').evaluate((el,html)=>el.closest('.ci-date-grid').insertAdjacentHTML('afterend',html),placeField);
  // CAL-반복일정수정(요청 5206번): 일정 수정·등록 창의 날짜 칸 아래에 '반복' 칸이 생겼다. 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다(기존 요소는 하나도 빼지 않는다).
  for(const [sel,near] of [['#ciGoogleRepeat','#ciGoogleEndTime'],['#eventRepeat','#eventEndTime']]){const html=await page.locator(sel).evaluate(el=>el.outerHTML);await original.locator(near).evaluate((el,html)=>el.closest('.ci-date-grid').insertAdjacentHTML('afterend',html),html)}
  // BIZ-보고할일정 PR A(S57-20): Google 일정 수정 창 메모 아래에 '보고할 일정' 한 줄 칸(기존 '종일' 칸과 같은 모양, 새 CSS 없음)이 생겼다.
  // 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다(기존 요소는 하나도 빼지 않는다).
  {const html=await page.locator('#ciGooglePlanRow').evaluate(el=>el.outerHTML);await original.locator('#ciGoogleMemo').evaluate((el,html)=>el.closest('label').insertAdjacentHTML('afterend',html),html)}
  // UI-회의결과창정리(2026-10-17 사용자 결정): 회의 결과 창(만들기·수정)의 첨부·후속 묶음과 자료 등록 창 업로드 칸을 작은 묶음으로 바꿨다.
  // 바뀐 부분은 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다. 없어진 두 요소(업로드 상자 글자·회의자료 라벨 설명)의 규칙은 아래에서 뺀다.
  for(const [from,to] of [['#meetingModal fieldset:has(#meetingActionList)','#meetingModal fieldset:has(#meetingActionList)'],['#mrdView .mrd-followup-section','#mrdView .mrd-followup-section'],['#mrdAttach .mrd-material-section','#mrdView .mrd-material-section'],['#mrdView .mrd-result-section','#mrdView .mrd-result-section'],['#documentModal .library-file-block','#documentModal .library-file-block']]){const html=await page.locator(from).evaluate(el=>el.outerHTML);await original.locator(to).evaluate((el,html)=>{el.outerHTML=html},html)}
  // ACT-사진 3단계: 사업 보고 상세 창에 '사진' 줄(제목·[+ 사진]·숨은 파일 칸·상태 줄)이 생겼다. 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다(기존 요소는 하나도 빼지 않는다).
  {const html=await page.locator('#mrdAttach .mrd-photo-section').evaluate(el=>el.outerHTML);await original.locator('#mrdView .mrd-material-section').evaluate((el,html)=>el.insertAdjacentHTML('beforebegin',html),html)}
  // MEET-기록보내기 1단계: 회의 결과 원문 줄에 [바구니에 담기] 버튼·안내·상태 줄이 생겼다. 위 묶음 비교에 결과 구역도 함께 넣어 양쪽 스타일로 비교한다.
  // UI-바구니첨부메모(2026-10-18 사용자 결정): 자료 등록·수정 창의 분류는 자유 입력 대신 7개 중 고르기. 현재 칸을 main 쪽에도 넣어 양쪽 스타일로 비교한다.
  for(const id of ['docCategory','libraryEditCategory']){const html=await page.locator('#'+id).evaluate(el=>el.outerHTML);await original.locator('#'+id).evaluate((el,html)=>{el.outerHTML=html},html)}
  // MEET-결과정리 ③: 회의 만들기·수정 창의 차수 아래에 "짧은 이름" 칸이 생겼다. 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다.
  for(const [round,shortName] of [['meetingRoundNo','meetingShortName'],['mrdEditRound','mrdEditShortName']]){const html=await page.locator('#'+shortName).evaluate(el=>el.closest('label').outerHTML);await original.locator('#'+round).evaluate((el,html)=>el.closest('label').insertAdjacentHTML('afterend',html),html)}
  // MEET-파일로만들기(2026-10-17 사용자 결정): 회의 [+] 창에 [직접 쓰기 | 파일·글로 만들기] 전환과 파일·글 칸이 생겼다. 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다.
  const filesPanel=await page.locator('#meetingModal').evaluate(el=>[el.querySelector('.meeting-create-modes').outerHTML,el.querySelector('#mffPanel').outerHTML].join(''));
  await original.locator('#meetingModal .modal-head').evaluate((el,html)=>el.insertAdjacentHTML('afterend',html),filesPanel);
  // UI-바구니첨부메모 PR 3(2026-10-19): 담당조직 상세에 [자료] 묶음이 생기고, 자료실 [분류 수정] 창에 분류 목록 편집 칸이 생겼다('자료별 분류' 칸은 LIB-분류칸삭제로 없어짐).
  // 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다(기존 요소는 하나도 빼지 않는다).
  // ORG-PC좌우: on a PC (≥1024) the 담당조직 screen opens the first organization in its right pane, so the current detail
  // carries that organization's drawn content (basic info rows etc.) that main never drew without a click. Like the project
  // detail above, the current detail markup goes to main's side too and is compared under both style sets.
  if(width>=761){const html=await page.locator('#wdModal').evaluate(el=>el.outerHTML);await original.locator('#wdModal').evaluate((el,html)=>{el.outerHTML=html},html)}
  else{const orgDocs=await page.locator('#wdModal #wdDocs').evaluate(el=>el.outerHTML);
  await original.locator('#wdModal #wdTasks').evaluate((el,html)=>el.insertAdjacentHTML('afterend',html),orgDocs);
  // ORG-기록첨부(S50-22): 기록 칸에 📎(공용 첨부 부품)와 고른 파일 줄이 생겼다. 현재 기록 칸 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다.
  const orgInbox=await page.locator('#wdModal #wdInbox').evaluate(el=>el.outerHTML);
  await original.locator('#wdModal #wdInbox').evaluate((el,html)=>{el.outerHTML=html},orgInbox);}
  // MTG-사업보고 6단계(PR #1042): 담당조직 상세에 [사업 보고] 묶음이 생겼다(폰 쪽만 — PC는 위에서 상세 전체를 옮긴다).
  // UI-전수디자인점검 F08: 담당조직 창 이름 위 '담당조직' 작은 제목(.eyebrow)은 없앴다(창 이름과 중복). 비교 기준 쪽에서도 그 줄을 뺀다.
  await original.evaluate(()=>document.querySelectorAll('#wdModal .modal-head .eyebrow').forEach(el=>el.remove()));
  if(width<761){const reports=await page.locator('#wdModal #wdReports').evaluate(el=>el.outerHTML);await original.locator('#wdModal #wdDocs').evaluate((el,html)=>el.insertAdjacentHTML('afterend',html),reports)}
  // ORG-주요인물 2/2: 접힌 묶음 '기본 정보 · 소속 · 이전 요약'(머리 h3·설명 small)과 그 안의 h4 '기본 정보'·'이전 요약'은
  // 작은 탭 [주요 인물][기본 정보][소속][이전 요약]으로 바뀌어 화면에서 없어졌다(탭 이름이 제목 역할). 같은 모양으로 main 쪽에서도 뺀다(폰 쪽만 — PC는 위에서 상세 전체를 옮긴다).
  // 남은 h3·h4·small(할 일·자료·협의회·사업단 등)은 그대로 양쪽 스타일로 비교한다.
  if(width<761){const gone=await original.evaluate(()=>{const els=[...document.querySelectorAll('#wdModal #wdMoreSec summary h3,#wdModal #wdMoreSec summary small,#wdModal #wdBasic .wd-head h4,#wdModal #wdRecent .wd-head h4')];els.forEach(el=>el.remove());return els.length});expect(gone,'retired 담당조직 headings in main').toBe(4)}
  // 사업 보고 만들기·수정 창: '프로젝트' 고르기가 [연결할 곳 ▾](+ 숨은 프로젝트 칸)으로 바뀌고 장소 칸이 생겼다. 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다.
  for(const [project,places,location] of [['meetingProject','meetingPlaces','meetingLocationRow'],['mrdEditProject','mrdEditPlaces','mrdEditLocationRow']]){
   const parts=await page.locator('#'+places).evaluate((el,location)=>{const label=el.closest('label');return [label.outerHTML+label.nextElementSibling.outerHTML,document.getElementById(location).outerHTML]},location);
   await original.locator('#'+project).evaluate((el,[html,loc])=>{const label=el.closest('label'),box=label.parentElement;label.outerHTML=html;box.insertAdjacentHTML('afterend',loc)},parts);
  }
  // MTG-참석인원칸(S56-31): 사업 보고 만들기·수정 창 '회의 결과' 맨 위에 참석인원 한 줄 칸(장소 칸과 같은 부품)이 생겼다. 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다.
  for(const [row,text] of [['meetingAttendeesRow','meetingTranscript'],['mrdEditAttendeesRow','mrdEditTranscript']]){
   const html=await page.locator('#'+row).evaluate(el=>el.outerHTML);
   await original.locator('#'+text).evaluate((el,html)=>el.closest('label').insertAdjacentHTML('beforebegin',html),html);
  }
  const manageParts=await page.locator('#libraryManageModal').evaluate(el=>el.querySelector('#libraryCategoryEditor').outerHTML);
  await original.locator('#libraryManageList').evaluate((el,html)=>el.insertAdjacentHTML('beforebegin',html),manageParts);
  // LIB-분류칸삭제: 창 머리의 안내문(p.muted '직접 수정합니다')과 '자료별 분류' 칸(#libraryManageList)은 화면에서 없어졌다. 같은 모양으로 main 쪽에서도 뺀다.
  await original.locator('#libraryManageModal .modal-head p.muted').evaluate(el=>el.remove());
  await original.locator('#libraryManageList').evaluate(el=>el.remove());
  // TASK-추가창파일: 할 일 등록 창·Google 할 일 추가 창의 메모 아래에 [파일 붙이기] 줄(숨은 파일 칸·안내 글자)이 생겼다.
  // 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다(기존 요소는 하나도 빼지 않는다).
  // CAL-일정첨부(S59-15): 일정 수정 창 메모 아래 [사진·파일] 칸(고르기 칸·숨은 파일 칸·안내 글자)도 같은 방식으로 main 쪽에 넣어 비교한다.
  for(const [id,memo] of [['eventTaskFiles','#eventDescription'],['gtNewFiles','#gtEditNotes'],['ciGoogleFiles','#ciGoogleMemo']]){if(!await page.locator('#'+id).count())continue;const html=await page.locator('#'+id).evaluate(el=>el.outerHTML);if(await original.locator(memo).count())await original.locator(memo).evaluate((el,html)=>el.closest('label').insertAdjacentHTML('afterend',html),html)}
  // TASK-첨부교체: the edit window's 첨부 box now mounts its own part (rows + two hidden file inputs); the original side gets the same part.
  // The baseline commit (d6bMain) may predate #gtEditAttach; then the current box is inserted after the title field instead.
  if(await page.locator('#gtEditAttach').count()){const html=await page.locator('#gtEditAttach').evaluate(el=>el.outerHTML);
   if(await original.locator('#gtEditAttach').count())await original.locator('#gtEditAttach').evaluate((el,html)=>{el.outerHTML=html},html);
   else if(await original.locator('#gtEditTitle').count())await original.locator('#gtEditTitle').evaluate((el,html)=>el.closest('label').insertAdjacentHTML('afterend',html),html)}
  // LIB-수정파일교체: 자료 [수정] 창 맨 위에 파일 줄(현재 파일·[파일 교체]·[이전 파일 ▾]·숨은 파일 칸)이 생겼다. 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다(기존 요소는 하나도 빼지 않는다).
  {const html=await page.locator('#libraryEditFile').evaluate(el=>el.outerHTML);await original.locator('#libraryEditTitle').evaluate((el,html)=>el.closest('label').insertAdjacentHTML('beforebegin',html),html)}
  // MTG-고치기바로: 사업 보고 창 요소는 PC에서 세 번째 칸에 붙고(불러오는 중 줄·떠나기 확인 줄이 더해졌다) 창으로도 쓰인다. 창으로 떼어 놓은 현재 마크업을 main 쪽에도 넣어 양쪽 스타일로 비교한다.
  await page.evaluate(()=>window.KPTUMeetingRoundDetail?.undock?.());
  {const html=await page.locator('#meetingRoundDetailModal').evaluate(el=>el.outerHTML);await original.locator('#meetingRoundDetailModal').evaluate((el,html)=>{el.outerHTML=html},html)}
  // DOMAIN-④ E2: main's Web1 board reader dialog is gone from the current page; take it out of main's page too.
  await original.locator('#web1BoardDetailModal').evaluate(el=>el.remove());
  // UI-당연한안내삭제(S48-38): 화면만 봐도 아는 안내 줄(할 일 창 목록·연결 안내, 담당자 지정·협의회 고르기·담당조직 선택 설명)은 지웠다.
  // 같은 줄을 main 쪽에서도 글자로 찾아 뺀다(main 기준 판의 옛 글자 포함, 남은 요소는 그대로 양쪽 스타일로 비교한다). 다시 생기지 않는지는 obvious-hints-removed.test가 본다.
  await original.evaluate(()=>{const gone=['목록에 저장됩니다','고르지 않아도 됩니다','연결하지 않은 미완료 할 일입니다','연결 안 된 미완료 할 일입니다','담당자를 지정합니다','내 담당조직만 표시됩니다','함께 고를 수 있습니다','동시에 지정할 수 있습니다','중복 소속 가능'];
   document.querySelectorAll('p,small').forEach(el=>{if(!el.children.length&&gone.some(t=>el.textContent.includes(t)))el.remove()})});
  // UI-줄입력늘어나기(S53-15): 할 일 수정 창 제목 칸이 글만큼 늘어나는 한 줄 칸(textarea)으로 바뀌었다. 현재 칸을 main 쪽에도 넣어 양쪽 스타일로 비교한다(기존 요소는 하나도 빼지 않는다).
  if(await original.locator('#gtEditTitle').count()){const html=await page.locator('#gtEditTitle').evaluate(el=>el.outerHTML);await original.locator('#gtEditTitle').evaluate((el,html)=>{el.outerHTML=html},html)}
  // CC149-K(2026-12-28): 조직 상세 창의 구획 제목은 사업영역 상세와 같은 13px(--ds-text-section)로 정했다. main 쪽 같은 제목에 새 값을 넣어 비교한다(빼는 요소 없음).
  await original.evaluate(()=>document.querySelectorAll('#wdModal .wd-head h3,#wdModal .wd-sec summary h3').forEach(el=>{el.style.setProperty('font-size','13px','important')}));
  const before=await d6bSnapshot(original,d6bCurrentSelectors),after=await d6bSnapshot(page,d6bCurrentSelectors);
  // Line 202: main styled #ps3Objective by this rule; the same header line (#ps3Summary) keeps that font size.
  const headerRow=before[d6bSelectors.indexOf(d6bProgressLine)];
  expect(headerRow.elements.map(el=>el.id)).toEqual(['ps3Summary']);headerRow.elements[0].fontSize=mainHeaderSize;
  // Two new elements carry their own PRJ-기록입력 rules that main never had: the header line (compared above on line 202)
  // and the empty-list text (project-record-input.spec). Drop exactly those from the generic dialog rows on both sides.
  // UI-회의결과창정리: 묶음 설명(.mtg-note 12px)과 빈 상태(.mtg-empty 13px)도 자기 규칙이 있다(meeting-entry.spec에서 크기 확인).
  // ORG-주요인물: 담당조직 상세 [주요 인물] 탭의 글(.okp-*)은 자기 규칙(작은 흐린 글씨)을 가진 새 요소라 양쪽 비교에서 뺀다(org-key-people.test 확인).
  // UI-기다림표시통일 3차: 빈 칸 글자(main의 .empty·.empty.compact)는 공용 '없음'(.wait-empty, 회색 12px — wait-state.test에서 확인)으로
  // 모두 옮겼다(앱에 .empty 요소 0곳). 그 둘은 양쪽에서 빼고, main 줄이 빈 칸 글자만 덮던 경우는 아래 '덮음' 검사에서 뺀다.
  const emptyText=el=>el.class==='empty'||el.class==='empty compact'||el.class==='wait-empty';
  const emptyOnlyRows=new Set(before.map((row,i)=>row.elements.length&&row.elements.every(emptyText)?i:-1).filter(i=>i>=0));
  // THEME-흙빛·탭색(2026-11-30): 화면 색 창 아래 '버튼·탭 색' 칸 제목(h3#themeToneTitle)은 main에 없던 새 요소라 양쪽 비교에서 뺀다(모양은 공용 창 h3 규칙 그대로 — theme.spec 확인).
  // V90-BR1(이슈 3757): 사업 보고 결과 원문·특이사항 칸은 노트 편집기(.record-doc 안 .ed-*)가 되었다 — 편집기 글은 자기 규칙(ed-doc.css: 본문 색·크기)을 가진
  // 새 요소라 양쪽 비교에서 뺀다(모양은 meeting-doc-field.spec·노트 편집기 시험이 확인). 칸 이름 줄 등 나머지는 그대로 비교한다.
  // ORGNOW ④ Q4: 이 시험의 조직은 '이전 요약' 두 칸이 모두 비어, 새 화면은 두 칸(.wd-summary-card 안의 이름·글)을 그리지 않는다(org-now 시험이 확인). 새 '지금' 문단(.wd-now*)도 새 요소라 뺀다.
  const generic=el=>!(el.recordDoc||String(el.class||'').startsWith('okp-')||String(el.class||'').startsWith('aop-')||String(el.class||'').split(' ').includes('gt-meta')||/* LOOK-다섯가지 ①: 할 일 줄 기한은 공용 .ds-task-due */el.class==='gt-links-legend'||el.class==='gt-links-hint'||el.class==='ps3-rec-empty'||el.class==='mtg-note'||el.class==='mtg-empty'||String(el.class||'').startsWith('wd-now')||el.summaryCard||emptyText(el)||el.id==='ps3Summary'||el.id==='themeToneTitle');
  for(const rows of [before,after])rows.forEach((row,i)=>{if(i!==d6bSelectors.indexOf(d6bProgressLine))row.elements=row.elements.filter(generic)});
  // UI-디자인기준 3/3 3부(8-9e-3): 창 제목(h2)만 새 기준 18px. 나머지 15개 규칙과 색은 그대로 비교한다.
  for(const row of before)for(const el of row.elements)if(el.tag==='H2')el.fontSize='18px';
  // UI-기다림표시통일 2차: 민트 상자는 완료 알림에만 — 회의 AI 창 안내·프로젝트 지우기 창 안내(main의 .notice)는 회색 글자(.muted)로 바꿨다.
  // 글자 크기는 main 200번째 줄 그대로, 색은 초록 대신 main의 같은 창 회색 안내 글자(#ps3DeleteModal p.muted)와 같아야 한다.
  const mainMuted=await original.locator('#ps3DeleteModal p.muted').first().evaluate(el=>getComputedStyle(el).color);
  for(const row of before)for(const el of row.elements)if(el.class==='notice'){el.class='muted';el.color=mainMuted}
  // UI-전수디자인점검 F19(10/29): 사업영역 상세 창의 칸 제목(h3)만 다른 화면 칸 제목과 같은 13px(--ds-text-section). 색과 나머지 h3는 그대로 비교한다.
  for(const row of before)for(const el of row.elements)if(el.ps3Head)el.fontSize='13px';
  for(const row of before)row.elements.sort((a,b)=>d6bKey(a)<d6bKey(b)?-1:d6bKey(a)>d6bKey(b)?1:0);
  expect(before).toHaveLength(16);
  for(const [i,row] of before.entries())if(!d6bRetired.includes(d6bSelectors[i])&&!emptyOnlyRows.has(i))expect(row.elements.length,'main line '+row.line+' is covered').toBeGreaterThan(0);
  for(const [i,row] of after.entries())if(d6bRetired.includes(d6bSelectors[i]))expect(row.elements,'retired main line '+row.line).toEqual([]);
  expect(after).toEqual(before);
  await testInfo.attach('d6b-main-style-comparison',{body:JSON.stringify({main:d6bMain,width,before,after},null,2),contentType:'application/json'});
 }finally{await original.close()}
});

test('D-6b keeps hide priorities and removes only dialog priorities',async()=>{
 const fs=await import('node:fs'),css=fs.readFileSync('app/base-ui.css','utf8');
 // S71-74: 없는 #authView를 숨기던 줄(죽은 숨김)은 지웠다 — 남은 숨김 우선(.hidden·#appView 준비 전)은 그대로.
 expect(css.match(/!important/g)).toHaveLength(3);
 expect(css.split('\n').slice(54,56)).toEqual(d6bSource('base-ui.css').split('\n').slice(54,57).filter(line=>!line.startsWith('#authView')));
 const owners=['workspace-ui.css','project-system-v3.css','workplace-detail.css','library-upload.css','meeting-ui.css','google-tasks.css'];
 const owned=owners.map(path=>{
  const current=fs.readFileSync('app/'+path,'utf8');
  expect((current.match(/!important/g)||[]).length,path+' adds no priorities').toBeLessThanOrEqual((d6bSource(path).match(/!important/g)||[]).length);
  return current;
 }).join('\n');
 for(const selector of d6bSelectors.filter(selector=>!d6bRetired.includes(selector))){
  const rule=owned.split('\n').find(line=>line.startsWith(d6bDropPress(selector===d6bProgressLine?d6bHeaderLine:selector)+'{'));
  expect(rule,selector+' stays explicit').toBeDefined();expect(rule).not.toContain('!important');
 }
});
