import { appOrigin } from './helpers/test-origin.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { closeProjectDetail, expectProjectDetail } from './helpers/project-detail.mjs';
import { closeOrganizationDetail } from './helpers/organization-detail.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const user={id:'design-system-user',email:'design-system@example.org',user_metadata:{display_name:'Design QA'}};
const workspace={id:'design-system-workspace',slug:'design-system',name:'웹2'};

async function mockApp(page,{spaces=[],tasks=[],calendarEvents=[]}={}){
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
import {addReport} from './helpers/report-add.mjs';
async function boot(page,tasks=[],calendarEvents=[]){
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

const listButtons={projects:['#ps3ArchiveBtn','#newProjectBtn'],calendar:['#googleConnectBtn'],meetings:['#newMeetingBtn']};
async function muted(page){return page.evaluate(()=>{const el=document.createElement('span');el.style.color='var(--kptu-muted)';document.body.append(el);const value=getComputedStyle(el).color;el.remove();return value})}
async function size(el){return el.evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {height:r.height,font:s.fontSize,paddingLeft:s.paddingLeft,paddingRight:s.paddingRight,radius:s.borderRadius,weight:s.fontWeight,color:s.color,background:s.backgroundColor}})}
async function standard(page,selector){const el=page.locator(selector);await expect(el).toBeVisible();await expect(el).toHaveCSS('font-size','12px');const s=await size(el);expect(s.height,selector).toBeGreaterThanOrEqual(35);expect(s.height,selector).toBeLessThanOrEqual(37);expect(s.paddingLeft).toBe('12px');expect(s.paddingRight).toBe('12px');if(!selector.includes('press-type'))expect(s.radius).toBe('8px');}
// UI-디자인기준 2/3(8-9d): 일정·할 일·프로젝트의 버튼은 새 기준(13px·모서리 8px·굵기 500).
// UI-버튼전수조사(2026-10-24): 높이는 보조 버튼 32px(--ds-compact-height), 채운 버튼(주 동작)은 36px(--kptu-control-height).
async function dsStandard(page,selector,h){if(h===undefined)h=await page.locator(selector).first().evaluate(el=>el.matches('.primary')?36:32);const el=page.locator(selector).first();await expect(el).toBeVisible();const s=await size(el);expect(s.height,selector).toBe(h);expect(s.font,selector).toBe('13px');expect(s.radius,selector).toBe('8px');expect(s.weight,selector).toBe('500');}
// UI-PC버튼36(2026-10-20): PC(≥1024) 목록 머리 추가 버튼은 입력칸 높이(--kptu-control-height 36px)·13px·8px·500, 누르는 범위 44px.
async function pcAdd(page,selector){const el=page.locator(selector);await expect(el).toBeVisible();const s=await size(el);expect(s.height,selector).toBe(36);expect(s.font,selector).toBe('13px');expect(s.radius,selector).toBe('8px');expect(s.weight,selector).toBe('500');expect(await el.evaluate(n=>getComputedStyle(n,'::after').minHeight),selector).toBe('44px');}
// UI-PC프로젝트좌우(2026-10-20 사용자 확정): PC(≥1024) [+ 프로젝트]는 왼쪽 목록 머리의 낮은 버튼(--ds-compact-height 32px)·13px·8px·500, 누르는 범위 44px.
async function pcCompactAdd(page,selector){const el=page.locator(selector);await expect(el).toBeVisible();const s=await size(el);expect(s.height,selector).toBe(32);expect(s.font,selector).toBe('13px');expect(s.radius,selector).toBe('8px');expect(s.weight,selector).toBe('500');expect(await el.evaluate(n=>getComputedStyle(n,'::after').minHeight),selector).toBe('44px');}
// UI-디자인기준 3/3(8-9e-1): 회의·담당조직(·자료실)의 버튼도 새 기준.
// UI-디자인기준 3/3 3부(8-9e-3): 일정 [Google Calendar] 설정 칸 버튼(2/3 원장 ③, calendar-health.js의 !important 정리)·공용 창 버튼도 새 기준.
const dsViews=new Set(['projects','meetings','team','calendar']);
// LOOK-다섯가지 ③④(2026-12-28 사용자 결정): 화면의 만드는 단추는 부품 하나(.ds-new) — PC 32px 테두리 글자 단추(누르는 범위 44px), 폰은 아래 오른쪽에 떠 있는 44×44 [+].
async function phoneFab(page,selector){const el=page.locator(selector);await expect(el).toBeVisible();const b=await el.boundingBox();expect([b.width,b.height],selector).toEqual([44,44]);expect(await el.evaluate(n=>getComputedStyle(n).position),selector).toBe('fixed');expect(b.x+b.width,selector).toBeLessThanOrEqual(page.viewportSize().width);expect(b.y+b.height,selector).toBeLessThanOrEqual((await laidOutBox(page.locator('.mobile-tabs'))).y);}
const fabs=new Set(['#newEventBtn','#newDocumentBtn','#newMeetingBtn','#newProjectBtn']);
for(const width of [390,1440])test('D-button list sizes and compact exclusions '+width,async({page,browser})=>{
 await page.setViewportSize({width,height:900});await boot(page);
 const original=await browser.newPage({viewport:{width,height:900}});await baseline(original);await boot(original);
 for(const [name,selectors]of Object.entries(listButtons)){
  await view(page,name);await view(original,name);
  if(name==='calendar')for(const p of [page,original])await p.locator('.calendar-google-panel').evaluate(el=>{el.hidden=false;el.open=true}); // CAL-머리한줄: 지금은 hidden 하나, 옛 판(original)은 details
  for(const selector of selectors){
   if(selector==='#ps3ArchiveBtn'){
    const el=page.locator(selector);await expect(el).toHaveText('보관 1');const after=await size(el);
    expect(after.height).toBe(44);expect(after.font).toBe('12px');expect(after.weight).toBe('400');expect(after.color).toBe(await muted(page));expect(after.background).toBe('rgba(0, 0, 0, 0)');expect(after.paddingLeft).toBe('0px');expect(after.paddingRight).toBe('0px');await expect(el).toHaveCSS('border-width','0px');
   }else if(width<=760&&fabs.has(selector))await phoneFab(page,selector);
   else if(fabs.has(selector))await pcCompactAdd(page,selector);
   else if(dsViews.has(name))await dsStandard(page,selector);
   else{await standard(page,selector);const before=await size(original.locator(selector)),after=await size(page.locator(selector));expect(after.weight).toBe(name==='calendar'?'500':before.weight);expect(after.color).toBe(before.color);expect(after.background).toBe(before.background);}
  }
  expect(await page.locator('#'+name+'View').evaluate(el=>({overflow:el.scrollWidth>el.clientWidth,clipped:[...el.querySelectorAll('button.primary,button.secondary')].filter(b=>b.checkVisibility()&&!(innerWidth<=760&&['newEventBtn','newTaskBtn','newProjectBtn','newDocumentBtn','newMeetingBtn'].includes(b.id))&&b.scrollWidth>b.clientWidth+1).map(b=>b.id||b.className)}))).toEqual({overflow:false,clipped:[]});
 }
 for(const [name,selectors]of Object.entries({calendar:['#prevMonthBtn','#nextMonthBtn'],library:['#newDocumentBtn'],menu:['.app-nav [data-view="team"]','#appView [data-account-open]']})){
  if(name!=='menu')for(const p of [page,original])await view(p,name);
  if(name==='library'){await (width<=760?phoneFab:pcCompactAdd)(page,'#newDocumentBtn');continue}
  if(name==='calendar'){for(const selector of selectors){const s=await size(page.locator(selector));expect(s,selector).toMatchObject({height:32,font:'24px',paddingLeft:'0px',paddingRight:'0px',color:await muted(page),background:'rgba(0, 0, 0, 0)'})}continue}
  if(name==='menu'&&width<=760){await expect(page.locator('.mobile-tabs [data-mobile-schedule-tab]')).toHaveCSS('font-size','12px');await expect(page.locator('#mobileMenuTab')).toHaveCSS('min-height','44px');}else for(const selector of selectors){const before=await size(original.locator(selector).first());
   // 8-9e-3: PC 메뉴·[계정 ▾]는 13px·보통 굵기(400), 크기·색은 그대로.
   // UI-상단줄: the PC [계정 ▾] moved to the top line as a small button (32px visible, UI-버튼기준); its letters stay the menu's.
   if(selector.includes('account-open'))expect(await size(page.locator(selector).first()),selector).toEqual({...before,height:32,paddingLeft:'8px',paddingRight:'8px',font:'13px',weight:'400'});
   // UI-전수디자인점검 F22: PC(1024px~) 사이드바 메뉴 줄의 보이는 높이는 28px(--ds-compact-height-sm).
   else expect(await size(page.locator(selector).first()),selector).toEqual({...before,...(width>=761?{height:28}:{}),font:'13px',weight:'400'});}
 }
 await original.close();
});

for(const width of [390,760,761,1440])test('calendar controls paint 32px with real 44px targets and borderless month arrows '+width,async({page,browser},testInfo)=>{
 await page.setViewportSize({width,height:900});await boot(page);await view(page,'calendar');
 const button=page.locator('#newEventBtn');await expect(button).toBeVisible();
 if(width<=760){await phoneFab(page,'#newEventBtn');await expect(button).toHaveAttribute('aria-label','일정 등록');return;}
 const painted=await size(button),rect=await button.boundingBox();
 expect(painted.height).toBe(32); // UI-PC다듬기묶음: PC(≥1024)는 같은 줄 [오늘]·보기 전환과 같은 32px. UI-버튼전수조사: 중간 폭(761~1023)도 머리줄 버튼은 32px
 expect(painted.font).toBe('13px');expect(painted.radius).toBe('8px');
 expect((await button.innerText()).replace(/\s+/g,' ').trim()).toBe(width<=760?'+':'+ 일정 등록');
 if(width<=760){expect(rect.width).toBeGreaterThanOrEqual(45);expect(rect.width).toBeLessThanOrEqual(47);}
 else{const pad='12px';/* UI-버튼전수조사: 머리줄 버튼은 작은 버튼 여백(--ds-compact-pad-x) */expect(painted.paddingLeft).toBe(pad);expect(painted.paddingRight).toBe(pad);}
 const original=await browser.newPage({viewport:{width,height:900}});
 await baseline(original,'8d9a30626b11c0826def8393cefdf65934489d2f');await boot(original);await view(original,'calendar');
 for(const selector of ['#prevMonthBtn','#nextMonthBtn']){
  const before=await size(original.locator(selector));
  expect(await size(page.locator(selector))).toEqual({...before,height:32,font:'24px',/* UI-버튼전수조사: 화살표 보이는 높이 32px(누르는 범위 44px) */paddingLeft:'0px',paddingRight:'0px',weight:'500',color:await muted(page),background:'rgba(0, 0, 0, 0)'});
  expect((await page.locator(selector).boundingBox()).width).toBe(width<=760?16:32);
 }
 const before=await size(original.locator('#newEventBtn'));
 expect(painted.background).toBe(before.background);expect(painted.weight).toBe('500');
 expect(painted.color).toBe(await page.evaluate(()=>getComputedStyle(document.body).color)); // 기본 버튼 글자는 본문 색(--kptu-ink)
 await original.close();
 const target=await button.evaluate(el=>{
  const r=el.getBoundingClientRect(),s=getComputedStyle(el),p=getComputedStyle(el,'::after');
  const x=r.x+parseFloat(s.borderLeftWidth)+parseFloat(p.left),y=r.y+parseFloat(s.borderTopWidth)+parseFloat(p.top),w=parseFloat(p.width),h=parseFloat(p.height);
  const points=[[x+1,y+h/2],[x+w-1,y+h/2],[x+w/2,y+1],[x+w/2,y+h-1]];
  return {w,h,points,hits:points.map(([x,y])=>document.elementFromPoint(x,y)?.closest('button')===el)};
 });
 expect(target.w).toBeGreaterThanOrEqual(44);expect(target.h).toBeGreaterThanOrEqual(44);
 expect(target.hits).toEqual([true,true,true,true]);
 await page.screenshot({path:testInfo.outputPath('calendar-'+width+'.png')});
 await testInfo.attach('calendar bounds',{body:JSON.stringify({width,painted,rect,target}),contentType:'application/json'});
 for(const [x,y]of target.points){
  await page.mouse.click(x,y);await expect(page.locator('#eventModal')).toBeVisible();
  await page.locator('#eventModal [data-close="eventModal"]').click();await expect(page.locator('#eventModal')).toBeHidden();
 }
 await button.focus();await page.keyboard.press('Enter');await expect(page.locator('#eventModal')).toBeVisible();
});
for(const width of [390,1440])test('D-button real painted and pointer bounds in project toolbar '+width,async({page})=>{
 await page.setViewportSize({width,height:900});await boot(page);await view(page,'projects');
 for(const selector of ['#ps3ArchiveBtn','#newProjectBtn']){
  const el=page.locator(selector);await el.scrollIntoViewIfNeeded();
  const target=await el.evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el),p=getComputedStyle(el,'::after'),native=el.id==='ps3ArchiveBtn'||p.content==='none',x=native?r.x:r.x+parseFloat(s.borderLeftWidth)+parseFloat(p.left),y=native?r.y:r.y+parseFloat(s.borderTopWidth)+parseFloat(p.top),w=native?r.width:parseFloat(p.width),h=native?r.height:parseFloat(p.height);return {w,h,hits:[[x+1,y+h/2],[x+w-1,y+h/2],[x+w/2,y+1],[x+w/2,y+h-1]].map(([x,y])=>document.elementFromPoint(x,y)?.closest('button')===el)}});
  expect(target.w).toBeGreaterThanOrEqual(44);expect(target.h).toBeGreaterThanOrEqual(44);expect(target.hits).toEqual([true,true,true,true]);
 }
});


for(const width of [390,1440])test('D-button project and organization detail and meeting input '+width,async({page})=>{
 await page.setViewportSize({width,height:900});await boot(page);await view(page,'projects');
 await page.locator('#projectGrid .ps3-plist [data-ps3-project="type-project"]').click();await expectProjectDetail(page,'type-project');
 await page.locator('#ps3Menu .ps3-more>summary').click();
 // ⋯ 메뉴 안 항목은 버튼 모양이 아닌 메뉴(옛 크기 그대로). 창 안 [저장]·[삭제]는 새 기준.
 for(const selector of ['[data-ps3-toggle-done]','[data-ps3-edit-project]','[data-ps3-archive-project]','[data-ps3-delete-project]'])await standard(page,selector);
 await page.keyboard.press('Escape');await expect(page.locator('#ps3Menu .ps3-more')).not.toHaveAttribute('open','');// STD-메뉴바깥닫기: 메뉴를 연 채 바깥(아래 탭)을 누르면 닫기만 하므로 먼저 닫는다
 await closeProjectDetail(page);
 await view(page,'team');await page.locator('[data-ps-workplace-org="type-org"]').click();await dsStandard(page,'#wdInboxSave',32);/* ORG-PC상세정리 → UI-전수디자인점검 F08: 담당조직 상세 [저장]은 PC 칸·폰 창 모두 작은 버튼 32px */
 await closeOrganizationDetail(page);
 await view(page,'meetings');await addReport(page);await page.locator('#addMeetingAction').click();for(let i=0;i<await page.locator('.meeting-action-remove').count();i++)await standard(page,'.meeting-action-remove >> nth='+i);
});

for(const width of [390,1440])test('D-button undo painted size and real 44px target '+width,async({page})=>{
 await page.setViewportSize({width,height:900});await boot(page,[{id:'size-task',title:'Fixture task',taskListId:'l1',taskListTitle:'QA',status:'needsAction',due:null}]);await view(page,'tasks');
 // UI-PC할일후속: PC(1440)에서 기한 없는 할 일은 "나중 N ▸" 접기 줄 안에 있어 먼저 펼친다.
 if(width>=761)await page.locator('#gtLater summary').click();
 await page.locator('#gtTaskBody [data-google-task="size-task"] [data-gt-menu]').click();await page.locator('#gtTaskMenu [data-gt-menu-action="delete"]').click();
 await standard(page,'[data-gt-undo="size-task"]');
 const el=page.locator('[data-gt-undo="size-task"]');await el.scrollIntoViewIfNeeded();
 const bounds=await el.evaluate(el=>{const r=el.getBoundingClientRect(),p=getComputedStyle(el,'::after'),x=r.x+parseFloat(p.left),y=r.y+parseFloat(p.top),w=parseFloat(p.width),h=parseFloat(p.height);return {w,h,hit:document.elementFromPoint(x+w/2,y+1)?.closest('button')===el}});
 expect(bounds.w).toBeGreaterThanOrEqual(44);expect(bounds.h).toBeGreaterThanOrEqual(44);expect(bounds.hit).toBe(true);await el.click();await expect(page.locator('#gtTaskBody [data-google-task="size-task"]')).toBeVisible();
});

for(const width of [390,1440])test('D-button Google event editor delete and save '+width,async({page})=>{
 await page.clock.setFixedTime(new Date('2026-10-05T03:00:00Z'));await page.setViewportSize({width,height:900});
 await boot(page,[],[{id:'size-event',calendarId:'primary',title:'Fixture event',start:'2026-10-05',end:'2026-10-06',allDay:true,color:'#7986cb'}]);
 await view(page,'calendar');const chip=page.locator('.cp-event[data-google-event="size-event"]').first();await expect(chip).toBeVisible();await chip.click();
 await expect(page.locator('#ciGoogleDelete')).toBeEnabled();await dsStandard(page,'#ciGoogleDelete',28);/* 요청 3791 MU2-7: [삭제]는 창 아래 줄(같은 28px) */await dsStandard(page,'#ciGoogleSave',28);/* DESIGN-단추정리 ③: 창 아래 버튼 줄 28px */
 expect(await page.locator('#ciGoogleModal .modal-card').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
});

// S47-18 UI-뒤로가기겹규칙 2차: 홈 → 사업영역 → 상세 → ⋯ 메뉴 → 뒤로(메뉴만) → 뒤로(상세 창 닫힘) → 뒤로(사업영역 목록 창 닫힘) → 뒤로(홈). 폰 412.
test('뒤로가기: 사업영역 상세 ⋯ 메뉴는 메뉴만, 다음은 상세, 그다음 홈 412',async({page})=>{
 await page.setViewportSize({width:412,height:900});await boot(page);await view(page,'projects');
 await page.locator('#projectGrid .ps3-plist [data-ps3-project="type-project"]').click();await expectProjectDetail(page,'type-project');
 // 상세 창의 기록(창·프로젝트 주소)이 다 붙은 뒤에 ⋯를 연다.
 await expect.poll(()=>page.evaluate(()=>history.state?.project&&history.state?.kptuOverlay&&String(navigation.currentEntry.index)===document.querySelector('#ps3DetailModal').dataset.kptuHistoryIndex)).toBe(true);
 const more=page.locator('#ps3Menu .ps3-more');
 await more.locator('>summary').click();await expect(more).toHaveAttribute('open','');
 // 메뉴 겹의 기록 칸이 붙은 뒤에 뒤로가기.
 await expect.poll(()=>page.evaluate(()=>(history.state?.kptuLayers||[]).includes('small-menu'))).toBe(true);
 await page.goBack();await expect(more).not.toHaveAttribute('open','');await expect(page.locator('#ps3DetailModal')).toBeVisible();
 await page.goBack();await expect(page.locator('#ps3DetailModal')).toBeHidden();await expect(page.locator('#homeView')).toBeHidden();
 // 사업영역 목록 창(사업 보고 위) → 뒤로 = 목록 창 닫힘(사업 보고) → 뒤로 = 홈.
 await expect(page.locator('#areaWindow')).toBeVisible();
 await page.evaluate(()=>window.KPTURouter.back());await expect(page.locator('#areaWindow')).toBeHidden();await expect(page.locator('#meetingsView')).toBeVisible();
 await page.evaluate(()=>window.KPTURouter.back());await expect(page.locator('#homeView')).toBeVisible();
});
