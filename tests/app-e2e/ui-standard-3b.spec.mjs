import {test,expect} from '@playwright/test';
import {pickReportKind} from './helpers/report-filter.mjs';
import {enterLogin} from './helpers/login-entry.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { chooseBasketKind, openForget } from './helpers/basket-kind.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
import { segBox } from './helpers/seg-box.mjs';
import {openReportBoxes} from './helpers/report-boxes.mjs';
// UI-디자인기준 3/3 2부(8-9e-2): 폰(760px 이하) 배치만 바꾼다. 하단 탭 6칸(홈·바구니·일정·사업 보고·담당조직·메뉴; MTG-프로젝트합치기 3단계 전에는 프로젝트),
// [일정] 탭 하나에 [달력 | 할 일], 홈·바구니 입력칸 하단 고정(자판 위로), 동그란 [+], 담당조직 추가 링크, 바구니 [⋯] 메뉴와
// [분류 요청] → 조용히 복사 + 한 줄 알림 + [분류 결과 입력] 창(#577). PC(1280)는 그대로.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const user={id:'ds3b-user',email:'ds3b@example.org',user_metadata:{display_name:'배치'}};
const ws={id:'ds3b-ws',slug:'ds3b',name:'웹2'};
const now=new Date('2026-10-16T03:00:00Z');
const ago=days=>new Date(now.getTime()-days*86400000).toISOString();
const orgs=Array.from({length:9},(_,i)=>({id:'o'+i,name:'합성 담당조직 '+(i+1),active:true,created_by:user.id,workspace_id:ws.id}));
const meta={project_system:'v2',management_version:2};
const spaces=Array.from({length:9},(_,i)=>({id:'p'+i,name:'합성 프로젝트 '+(i+1),parent_id:null,status:'active',workspace_id:ws.id,owner_id:user.id,created_by:user.id,sort_order:i,metadata:meta}));
const docs=Array.from({length:12},(_,i)=>({id:'d'+i,title:'합성 자료 '+(i+1),file_name:`자료${i}.pdf`,workspace_id:ws.id,created_by:user.id,category:'교섭',document_date:`2026-10-${String(15-i).padStart(2,'0')}`,file_id:'f'+i,project_id:null}));
const tasks=Array.from({length:10},(_,i)=>({id:'t'+i,taskListId:'l1',taskListTitle:'내 할 일',title:'합성 할 일 '+(i+1),due:new Date(now.getTime()+i*86400000).toISOString().slice(0,10)+'T00:00:00.000Z',status:'needsAction',notes:''}));
const noteRow=(i,text)=>({id:`10000000-0000-4000-8000-00000000000${i}`,workspace_id:ws.id,occurred_at:ago(i),updated_at:ago(i),created_at:ago(i),raw_text:text,ai_export_allowed:true,archived_at:null,attachments:[],metadata:{}});

async function boot(page,width,{notes=[noteRow(1,'합성 메모 하나'),noteRow(2,'합성 메모 둘')],url='/app/'}={}){
 await page.setViewportSize({width,height:width<761?844:900});
 await page.clock.setFixedTime(now);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route(`${SB}/**`,route=>{
  const u=new URL(route.request().url()),path=u.pathname,q=u.searchParams,action=q.get('action');
  const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
  if(path==='/auth/v1/token')return ok({access_token:'a',refresh_token:'r',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user});
  if(path==='/auth/v1/user')return ok(user);
  if(path==='/functions/v1/google-calendar')return ok(action==='events'?{events:[],colors:{},eventColors:{}}:{connected:false,enabled:false,selected:[],calendars:[],events:[],eventColors:{}});
  if(path==='/functions/v1/google-tasks'){if(['linked','links'].includes(action))return ok({tasks:[],links:[],meeting_links:[]});return ok({connected:true,authorized:true,pending_scope:'all',tasks});}
  if(path==='/functions/v1/push-notifications')return ok({enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'});
  if(path.startsWith('/functions/v1/'))return ok({});
  if(path.startsWith('/rest/v1/rpc/'))return ok(null);
  if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:ws.id,user_id:user.id,role:'owner',email:user.email}]);
  if(path==='/rest/v1/app_workspaces')return ok([ws]);
  if(path==='/rest/v1/app_profiles')return ok([{user_id:user.id,display_name:'배치'}]);
  if(path==='/rest/v1/app_suborganizations')return ok(orgs);
  if(path==='/rest/v1/app_suborganization_assignees')return ok(orgs.map(o=>({organization_id:o.id,user_id:user.id})));
  if(path==='/rest/v1/app_documents')return ok(docs);
  if(path==='/rest/v1/app_meetings')return ok([{id:'m1',workspace_id:ws.id,title:'합성 집행국 회의',series_name:'합성 집행국 회의',meeting_at:ago(1),created_by:user.id},{id:'m2',workspace_id:ws.id,title:'합성 교섭 회의',series_name:'합성 교섭 회의',meeting_at:ago(2),created_by:user.id}]);
  if(path==='/rest/v1/app_spaces'){if((q.get('select')||'').includes('milestones:'))return ok(spaces.map(p=>({id:p.id,milestones:[]})));return ok(spaces);}
  if(path==='/rest/v1/app_notes'){if(q.get('metadata'))return ok([]);return ok(notes.slice(Number(q.get('offset')||0)));}
  if(path.startsWith('/rest/v1/'))return ok([]);
  return ok({});
 });
 await page.goto(testOrigin+url);await enterLogin(page);
 await signInWithSession(page,user.email);
 await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:15000});
 return {errors};
}
const loaded=(page,view)=>expect.poll(()=>page.evaluate(v=>window.KPTUViewLoader.isLoaded(v)&&!document.querySelector('#'+v+'View').classList.contains('hidden'),view)).toBe(true);
const box=locator=>locator.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};});
const token=(page,name)=>page.evaluate(name=>{const e=document.createElement('span');e.style.color=`var(${name})`;document.body.append(e);const c=getComputedStyle(e).color;e.remove();return c;},name);

test('폰 하단 탭(모든 메뉴): 탭 아이콘 색, [메뉴] 탭이 메뉴 창을 열고 오른쪽 위 ☰는 없다',async({page})=>{
 const {errors}=await boot(page,390);
 const tabs=page.locator('.mobile-tabs > button');
 // MULTI-하단바기본노트(사용자 11/13 15:24)·S68-37(사용자 11/23): 메뉴를 바꾸지 않은 계정의 하단바는 홈·노트·일정·자료실·사진.
 await expect(tabs).toHaveText(['홈','노트','일정','생활','파일','조직·사업','메뉴']); // NAV-파일·읽기합침: 자료실 자리는 [파일] · MENU-폰막대(요청 4123번): 숨긴 메뉴 뺀 모든 메뉴
 for(const tab of await tabs.all()){const b=await box(tab);expect(b.width).toBeGreaterThanOrEqual(44);expect(b.height).toBeGreaterThanOrEqual(44);}
 // 8-9e-3(사용자 결정): 바구니 아이콘도 다른 탭과 같다 — 고르지 않으면 회색(흐린 색), 고르면 같은 선택 색. 바구니 종류 색(주황)은 쓰지 않는다.
 const tabColor=view=>page.locator(view==='note'?'.mobile-tabs [data-basket-kind-nav="note"] svg':`.mobile-tabs :is([data-view="${view}"],[data-menu-id="${view}"]) svg`).first().evaluate(el=>getComputedStyle(el).color);
 expect(await tabColor('note')).toBe(await tabColor('files'));expect(await tabColor('note')).toBe(await token(page,'--kptu-muted'));
 expect(await tabColor('note')).not.toBe(await token(page,'--ds-kind-basket-ink'));
 await expect(page.locator('#mobileMenuOpen')).toHaveCount(0);
 const menuTab=page.locator('#mobileMenuTab');await expect(menuTab).toHaveAttribute('aria-expanded','false');
 await menuTab.click();await expect(page.locator('#mobileMenu')).toBeVisible();await expect(menuTab).toHaveAttribute('aria-expanded','true');
 // MULTI-하단바기본노트: 노트는 하단바로. NAV-잊지말기메뉴뺌: [잊지 말기] 칸은 없다(홈 줄로만).
 // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바라 창에 메뉴 줄이 없다. 창 줄 [내 프로필]을 누르면 창이 닫히고 그 화면.
 await expect(page.locator('#mobileMenu nav')).toHaveCount(0);
 await page.keyboard.press('Escape');await expect(page.locator('#mobileMenu')).toBeHidden();await expect(menuTab).toBeFocused();await expect(menuTab).toHaveAttribute('aria-expanded','false');
 await menuTab.click();await page.locator('#mobileMenu [data-profile-open]').click();await expect(page.locator('#profileView')).toBeVisible();await expect(page.locator('#mobileMenu')).toBeHidden();
 await openForget(page);await loaded(page,'basket');await expect(page.locator('.mobile-tabs [aria-current="page"]')).toHaveCount(0);
 await page.locator('.mobile-tabs [data-basket-kind-nav="note"]').click();await expect(page.locator('.mobile-tabs [data-basket-kind-nav="note"]')).toHaveAttribute('aria-current','page');
 expect(errors).toEqual([]);
});

test('[일정] 탭: [달력 | 할 일] 전환, 누르면 늘 달력, 옛 ?view=tasks·홈 "할 일 ›"·밀기 순서',async({page})=>{
 const {errors}=await boot(page,390,{url:'/app/?view=tasks'});
 const schedule=page.locator('.mobile-tabs [data-mobile-schedule-tab]'),name=page.locator('[data-mobile-view-name]');
 // 옛 할 일 주소는 [일정]의 [할 일] 쪽으로 열린다.
 await loaded(page,'tasks');await expect(page).toHaveURL(/view=tasks/);
 await expect(schedule).toHaveAttribute('aria-current','page');await expect(name).toHaveText('할 일'); // UI-화면정리 B ①: 일정 하위 화면은 머리줄에 제 이름
 const toTasks=page.locator('#tasksView [data-menu-sub-tabs] [data-view="tasks"]'),toCalendar=page.locator('#tasksView [data-menu-sub-tabs] [data-view="calendar"]');
 await expect(toTasks).toHaveAttribute('aria-pressed','true');await expect(toCalendar).toHaveAttribute('aria-pressed','false');
 // VIEW-탭거르기통일: 고른 칸은 사람별 바탕색(--ds-pick-bg) + 그 글자 색(--ds-pick-ink)(공용 ⑤ 보기 바꾸기).
 const pressed=await toTasks.evaluate(el=>({fg:getComputedStyle(el).color,bg:getComputedStyle(el).backgroundColor}));
 expect(pressed).toEqual({fg:await token(page,'--ds-pick-ink'),bg:await page.evaluate(()=>{const e=document.createElement('span');e.style.backgroundColor='var(--ds-pick-bg)';document.body.append(e);const c=getComputedStyle(e).backgroundColor;e.remove();return c;})});
 await toCalendar.click();await loaded(page,'calendar');await expect(schedule).toHaveAttribute('aria-current','page');await expect(name).toHaveText('일정');
 await expect(page.locator('#calendarView [data-menu-sub-tabs] [data-view="calendar"]')).toHaveAttribute('aria-pressed','true');
 // 고른 [달력]도 [할 일]과 같은 바탕색, 안 고른 [할 일]은 흰 바탕(--kptu-surface).
 expect(await page.locator('#calendarView [data-menu-sub-tabs] [data-view="calendar"]').evaluate(el=>({fg:getComputedStyle(el).color,bg:getComputedStyle(el).backgroundColor}))).toEqual(pressed);
 expect(await page.locator('#calendarView [data-menu-sub-tabs] [data-view="tasks"]').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(await page.evaluate(()=>{const e=document.createElement('span');e.style.backgroundColor='var(--kptu-surface)';document.body.append(e);const c=getComputedStyle(e).backgroundColor;e.remove();return c;}));
 // UI-일정탭달력기본(11/20): 탭은 마지막으로 본 쪽이 아니라 늘 달력을 연다(할 일을 보다 나가도 [일정] = 달력).
 await page.locator('.mobile-tabs [data-view="home"]').click();await loaded(page,'home');await schedule.click();await loaded(page,'calendar');
 await page.locator('#calendarView [data-menu-sub-tabs] [data-view="tasks"]').click();await loaded(page,'tasks');
 await page.locator('.mobile-tabs [data-view="home"]').click();await loaded(page,'home');await schedule.click();await loaded(page,'calendar');
 await expect(schedule).toHaveAttribute('data-view','calendar');
 // 홈 "할 일 ›"도 [일정]의 [할 일] 쪽.
 await page.locator('.mobile-tabs [data-view="home"]').click();await loaded(page,'home');await page.locator('#calendarView [data-menu-sub-tabs] [data-view="calendar"]').evaluate(el=>el.click());await loaded(page,'calendar');
 await page.locator('.mobile-tabs [data-view="home"]').click();await page.locator('#homeView [data-journal-tasks-open]').click();await loaded(page,'tasks');await expect(schedule).toHaveAttribute('aria-current','page');
 // UI-버튼작게 ③: [달력 | 할 일 | 일기](HOME-업무일지홈: 업무일지는 홈)는 아래 탭 바로 위 한 줄(가운데, 줄 높이 44px 안 32px 알약).
 const switchBox=await segBox(page.locator('#tasksView [data-menu-sub-tabs]')),tabsBox=await box(page.locator('.mobile-tabs'));
 expect(Math.round(tabsBox.top-switchBox.bottom)).toBe(6);expect(Math.round(switchBox.height)).toBe(32);
 expect(Math.abs((switchBox.left+switchBox.right)/2-195)).toBeLessThanOrEqual(1);
 // UI-밀기탭이동삭제: 탭 이동은 하단 탭 누르기로만 한다. 할 일 쪽에서도 [일정] 자리가 그대로 이어진다.
 const goTab=async(view,shown=view)=>{await page.locator(`.mobile-tabs :is([data-view="${view}"],[data-menu-id="${view}"])`).first().click();await loaded(page,shown);};
 await goTab('files','library'); // FILETAB: [파일] 탭은 첫 탭 [업무 자료]를 연다
 await goTab('habits');await goTab('team');await goTab('home'); // MENU125: 하단바 화면 칸은 홈·일정·생활·파일·조직·사업(노트는 노트 쪽 열기, 사진은 [파일] 안)
 expect(errors).toEqual([]);
});

test('PC(1280)는 그대로: 일정·할 일 따로, 위쪽 추가 버튼, 홈 입력 막대 없음',async({page})=>{
 const {errors}=await boot(page,1280);
 await expect(page.locator('.mobile-tabs')).toBeHidden();
 await expect(page.locator('#homeView .home-quick,#homeView .home-basket-link')).toHaveCount(0); // QUICK-입력정리(2026-11-28): 홈 입력 막대는 지웠다
 for(const [view,id,text] of [['calendar','#newEventBtn',null],['projects','#newProjectBtn','+ 사업영역'],['library','#newDocumentBtn','']]){/* LIB-위쪽한줄: 자료실 [+]는 글자 없는 작은 아이콘 */
  // MTG-프로젝트합치기 3단계: 사업영역 관리(projects)는 왼쪽 메뉴 줄이 없어 사업 보고 ⋯ 안에서 연다(clickView가 그 길로 간다).
  await clickView(page,view);await loaded(page,view);
  await expect(page.locator(`#${view}View [data-menu-sub-tabs]`)).toHaveCount(0); // PC는 왼쪽 메뉴 하위 줄이 맡는다
  const button=page.locator(id);await expect(button).toBeVisible();expect(await button.evaluate(el=>getComputedStyle(el).position)).not.toBe('fixed');
  if(text!==null)await expect(button).toHaveText(text);
 }
 await page.locator('.app-nav [data-view="team"]').click();await loaded(page,'team');await expect(page.locator('#soTeamMore')).toBeVisible();await expect(page.locator('#soAddOrg,#soAddOrgLink')).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('동그란 [+]: 하단 탭 바로 위 오른쪽, 보이는 원 36px·누르는 범위 44px, 이름, 같은 창, 마지막 줄이 가리지 않음',async({page})=>{
 const {errors}=await boot(page,390);
 const tabsTop=(await box(page.locator('.mobile-tabs'))).top;
 for(const [view,id,label,modal] of [['calendar','#newEventBtn','일정 등록','#eventModal'],/* 자료실은 LIB-위쪽한줄(11/09)에서 사업 보고처럼 위 줄 작은 아이콘이 되어 뺐다(library-top-row.spec.mjs). 사업 보고는 BIZ-위쪽정돈(11/09 01:22)에서 동그란 [+]가 아니라 맨 윗줄 작은 아이콘이라 이 묶음에서 뺐다(biz-top-tidy.spec.mjs) */ ]){
  await page.evaluate(v=>KPTURouter.go(v),view);await loaded(page,view);
  const button=page.locator(id);await expect(button).toBeVisible();await expect(button).toHaveAttribute('aria-label',label);
  // 보이는 원은 버튼 자체 36px, 누르는 범위는 ::after 44px(앱의 다른 버튼과 같은 방식). 누르는 범위가 탭 위 12px·오른쪽 16px.
  // S48-6 UI-폰달력월보기 결정 6: 달력 [+]만 전환 줄 안 오른쪽 끝 작은 단추(보이는 32px·모서리 8px, 누르는 범위 44px이 전환 줄에 꼭 맞음).
  const inRow=view==='calendar',size=inRow?32:36;
  const b=await box(button);expect(b.width).toBe(size);expect(b.height).toBe(size);expect(await button.evaluate(el=>getComputedStyle(el).borderRadius)).toBe(inRow?'8px':'50%');
  const t=await button.evaluate(el=>{const r=el.getBoundingClientRect(),p=getComputedStyle(el,'::after');const left=r.left+parseFloat(p.left),top=r.top+parseFloat(p.top),w=parseFloat(p.width),h=parseFloat(p.height);
   return {w,h,bottom:top+h,right:left+w,hits:[[left+1,top+h/2],[left+w-1,top+h/2],[left+w/2,top+1],[left+w/2,top+h-1]].map(([x,y])=>document.elementFromPoint(x,y)?.closest('button')===el)};});
  // UI-버튼작게 ③: 일정·할 일은 아래 탭 위에 전환 줄(44px)이 있어 [+]는 그 줄 위 12px.
  // S51-28: 자료실은 묶기 알약(아래 탭 위 44px 줄) 위에 [+]. S52-22: 사업 보고 [목록|달력|사진]도 같다.
  const dock=view==='calendar'||view==='tasks'||view==='library'||view==='meetings'?44:0;
  expect(t.w).toBe(44);expect(t.h).toBe(44);expect(t.hits).toEqual([true,true,true,true]);
  if(inRow){expect(Math.round(tabsTop-t.bottom)).toBe(0);expect(Math.round(390-t.right)).toBe(6);}
  else{expect(Math.round(tabsTop-dock-t.bottom)).toBe(12);expect(Math.round(390-t.right)).toBe(16);}
  // 8-9e-3: + 는 글자가 아닌 선으로 그린 SVG 아이콘(장식), 원의 가로·세로 정가운데.
  const plus=await button.evaluate(el=>{const p=getComputedStyle(el,'::before');return {content:p.content,mask:p.maskImage||p.webkitMaskImage,w:p.width,h:p.height};});
  expect(plus.content).toBe('""');expect(plus.mask).toContain('svg');expect([plus.w,plus.h]).toEqual(inRow?['18px','18px']:['20px','20px']);
  // 그려진 + 의 픽셀 상자(원 안에서 원 바탕색과 다른 픽셀) 가운데가 원 가운데와 1px 안(위로 치우치지 않음). 밝은·어두운 화면 모두.
  for(const scheme of ['light','dark']){
   await page.emulateMedia({colorScheme:scheme});await page.waitForTimeout(100);
   const shot=await button.screenshot();
   const center=await page.evaluate(async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);const d=g.getImageData(0,0,c.width,c.height).data;
    const cx=c.width/2,cy=c.height/2,at=(x,y)=>{const k=(y*c.width+x)*4;return [d[k],d[k+1],d[k+2]];},bg=at(Math.round(cx),Math.round(cy*0.25)+2);
    let x0=1e9,y0=1e9,x1=-1,y1=-1;for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){if(Math.hypot(x+0.5-cx,y+0.5-cy)>c.width/2-5)continue;const p=at(x,y);if(Math.abs(p[0]-bg[0])+Math.abs(p[1]-bg[1])+Math.abs(p[2]-bg[2])>150){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}}
    return {dx:(x0+x1+1)/2-cx,dy:(y0+y1+1)/2-cy,w:x1-x0+1,h:y1-y0+1};},shot.toString('base64'));
   expect(Math.abs(center.dx),view+' '+scheme+' + 가로 가운데').toBeLessThanOrEqual(1);expect(Math.abs(center.dy),view+' '+scheme+' + 세로 가운데').toBeLessThanOrEqual(1);expect(center.w).toBeGreaterThan(10);expect(center.h).toBeGreaterThan(10);
  }
  await page.emulateMedia({colorScheme:'light'});
  // 목록 끝까지 내리면 마지막 줄은 [+] 위에 있다.
  await expect.poll(()=>page.locator('#'+view+'View').evaluate(el=>{
   window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});
   // LIB-토글트리: 접힌 토글(<details>) 안 줄은 상자 크기는 있어도 보이지 않으므로 checkVisibility로 뺀다.
   const shown=[...el.querySelectorAll('*')].filter(node=>node.getClientRects().length&&node.checkVisibility()&&getComputedStyle(node).position!=='fixed'&&!node.closest('.modal,[data-menu-sub-tabs],#libraryGroupBy'));// S51-28: 자료실 묶기 안 단추는 목록 줄이 아니다
   return Math.max(...shown.map(node=>node.getBoundingClientRect().bottom));
  })).toBeLessThanOrEqual(b.top);
  await button.click();await expect(page.locator(modal)).toBeVisible();
  await page.keyboard.press('Escape');await expect(page.locator(modal)).toBeHidden();
 }
 // UI-선택표시통일: 회의 화면의 위쪽 [+ 회의]는 동그란 [+]로만 보이고(카드 머리줄 안에 글자 버튼 없음), 고른 필터 칩은 회색, 안 고른 칩은 흰 바탕(UI-전수디자인점검 F01 뒤로는 칸 칩 줄로 본다).
 await page.evaluate(()=>KPTURouter.go('meetings'));await loaded(page,'meetings');
 expect(await page.locator('#newMeetingBtn').evaluate(el=>getComputedStyle(el).position)).not.toBe('fixed'); // BIZ-위쪽정돈(11/09 01:22): 사업 보고 [+]는 맨 윗줄 작은 아이콘이라 떠 있지 않다
 // BIZ-위쪽정돈PC(11/09 10:52 A): 사업 보고 종류 칩 줄은 없앴다 — 종류는 모든 폭에서 [회의 ▾] 상자 하나이고, 고른 값이 있으면 상자 글자가 진하다(is-on).
 await expect(page.locator('#reportKindFilter')).toHaveCount(0);
 // MTG-기본종류전체(11/15 사용자): 처음은 [종류 전체]라 진하지 않고, 종류를 고르면 진하다.
 await openReportBoxes(page);await expect(page.locator('#reportKindSelect')).toBeVisible();await expect(page.locator('#reportKindSelect')).not.toHaveClass(/is-on/); // S67-75: 폰 폭이면 칩 창 안
 await pickReportKind(page,'회의');await expect(page.locator('#reportKindSelect')).toHaveClass(/is-on/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});

// S71-35 ORG-조직관리로모으기: 맨 위 [+ 담당조직]은 없앴다 — 추가는 ⋯ 맨 위 '새 담당조직'.
test('담당조직: 폰 맨 위에 [+ 담당조직]은 없고 ⋯ 맨 위 \'새 담당조직\'이 추가 창을 연다, 옛 글자 링크는 없음',async({page})=>{
 const {errors}=await boot(page,390);
 // MENU-폰막대(요청 4123번): [조직·사업]은 하단바 칸.
 await page.locator('.mobile-tabs [data-view="team"]').click();await loaded(page,'team');
 await expect(page.locator('#soAddOrg,#soAddOrgLink,.so-add-link')).toHaveCount(0);
 await expect(page.locator('#soOrganizationList')).toBeVisible();
 await page.locator('#soTeamMore').click();const menu=page.locator('#soTeamMenu');await expect(menu).toBeVisible();
 await expect(menu.locator('button').first()).toHaveText('새 담당조직');
 await menu.getByRole('button',{name:'새 담당조직'}).click();await expect(page.locator('#soEditModal')).toBeVisible();await expect(page.locator('#soEditHeading')).toHaveText('담당조직 추가');
 expect(errors).toEqual([]);
});

// QUICK-입력정리(2026-11-28 사용자 결정 '홈 막대 통째로 없앰'): 홈 아래 고정 입력 막대가 없어, 본문이 하단 탭 바로 위까지 온다(빈 띠 없음).
test('홈: 입력 막대 없음, 끝까지 내리면 마지막 카드가 하단 탭 바로 위(빈 띠 없음)',async({page})=>{
 const {errors}=await boot(page,390);
 const tabs=page.locator('.mobile-tabs');
 await expect(page.locator('#homeView .home-quick,#homeView .home-basket-link')).toHaveCount(0);
 await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
 const t=await box(tabs);
 const m=await page.evaluate(()=>({scroll:document.documentElement.scrollHeight>innerHeight+1,end:document.querySelector('#homeView').getBoundingClientRect().bottom,
  pad:parseFloat(getComputedStyle(document.querySelector('#homeView')).paddingBottom),dock:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kptu-switch-dock'))||0}));
 // 아래 여백은 전환 줄 몫 + 22px뿐(옛 입력칸 높이 몫 없음). 끝까지 내리면 본문(여백 포함)이 하단 탭 위에서 끝나고, 그 사이에 빈 띠가 없다.
 // HOME-오늘한장 TODAY-1: 하단 탭 위 잊지 말기 띠는 없앴다(입구는 '오늘 한 장' 칸 끝) — 띠 몫 여백도 없다.
 expect(m.pad).toBeLessThanOrEqual(m.dock+22+1);
 expect(m.end).toBeLessThanOrEqual(t.top+1);
 if(m.scroll)expect(t.top-m.end).toBeLessThanOrEqual(40); // 옛 입력칸 몫(약 56~120px)보다 훨씬 작다
 expect(errors).toEqual([]);
});

test('정리함: 처리할 것이 없으면 회색 한 줄 "없음"(공용 없음 부품, S52-20 한 목록)',async({page})=>{
 const {errors}=await boot(page,390,{notes:[]});
 await openForget(page);await loaded(page,'basket');
 const empty=page.locator('#basketView [data-forget-empty]');await expect(empty).toHaveText('없음');
 await expect(empty).toHaveCSS('text-align',/^(start|left)$/);
 await expect(page.locator('[data-forget-view-open]')).toHaveCount(0); // S71-58 FORGET-처리전만: 보기 단추 없음
 expect(errors).toEqual([]);
});

