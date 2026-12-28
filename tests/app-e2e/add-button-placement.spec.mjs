import {test,expect} from '@playwright/test';
import {showReportsOf} from './helpers/meeting-open.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import {expectProjectDetail} from './helpers/project-detail.mjs';
import {reportFilterKeys,reportFilterLabels,pickReportFilter} from './helpers/report-filter.mjs';

import {addReport} from './helpers/report-add.mjs';
import {pickReportKind} from './helpers/report-filter.mjs';
const BASE=process.env.APP_E2E_ORIGIN||'http://127.0.0.1:8123';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const user={id:'placement-user',email:'placement@example.invalid',user_metadata:{display_name:'Placement QA'}};
const workspace={id:'placement-workspace',name:'Fixture workspace'};
const project={id:'placement-project',workspace_id:workspace.id,name:'Fixture project',description:'Fixture',parent_id:null,owner_id:user.id,created_by:user.id,status:'active',visibility:'private',sort_order:10,metadata:{project_system:'v2',management_version:2}};
const documentRow={id:'placement-document',workspace_id:workspace.id,project_id:project.id,title:'Fixture document',file_name:'fixture.pdf',category:'기타',source:'Fixture',document_date:'2026-09-28',created_at:'2026-09-28T00:00:00Z',uploaded_by:user.id};
const meeting={id:'placement-meeting',workspace_id:workspace.id,project_id:project.id,title:'Fixture meeting',meeting_at:'2026-09-28T09:00:00+09:00',created_by:user.id};
const event={id:'placement-event',workspace_id:workspace.id,project_id:project.id,title:'Fixture event',start_at:'2026-09-28T09:00:00+09:00',end_at:'2026-09-28T10:00:00+09:00',created_by:user.id};
const ok=(route,data)=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
async function openApp(page,view,{entryView='calendar'}={}){
  await page.route(`${SB}/**`,async route=>{
    const u=new URL(route.request().url()),p=u.pathname,action=u.searchParams.get('action');
    if(p==='/auth/v1/token')return ok(route,{access_token:'fixture',refresh_token:'fixture',expires_in:3600,expires_at:4102444800,user});
    if(p==='/auth/v1/user')return ok(route,user);
    if(p==='/auth/v1/logout')return ok(route,{});
    if(p==='/rest/v1/app_workspace_members')return ok(route,[{workspace_id:workspace.id,user_id:user.id,role:'owner',workspace}]);
    if(p==='/rest/v1/app_workspaces')return ok(route,[workspace]);
    if(p==='/rest/v1/app_profiles')return ok(route,[{user_id:user.id,display_name:'Placement QA'}]);
    if(p==='/rest/v1/app_spaces')return ok(route,[project,{...project,id:'placement-archive',status:'archived'}]);
    if(p==='/rest/v1/app_documents')return ok(route,[documentRow]);
    if(p==='/rest/v1/app_meetings')return ok(route,[meeting]);
    if(p==='/rest/v1/app_events')return ok(route,[event]);
    if(p==='/functions/v1/google-calendar')return ok(route,action==='events'?{events:[],colors:{},eventColors:{}}:{connected:false,enabled:false,selected:[],calendars:[]});
    if(p==='/functions/v1/google-tasks'){
      if(action==='overview')return ok(route,{connected:true,authorized:true,tasks:[]});
      if(action==='linked')return ok(route,{tasks:[],removed:0});
      if(action==='unlinked')return ok(route,{tasks:[]});
      return ok(route,{connected:true,authorized:true,tasks:[]});
    }
    if(p==='/functions/v1/event-media')return ok(route,{photos:[]});
    if(p.startsWith('/rest/v1/rpc/'))return ok(route,null);
    if(p.startsWith('/rest/v1/')||p.startsWith('/functions/v1/'))return ok(route,[]);
    return ok(route,{});
  });
  await openSignedIn(page, `${BASE}/app/?view=${entryView}`, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:15000});
  await page.evaluate(v=>window.KPTURouter.go(v,{source:'placement-test'}),view==='project_detail'?'projects':view);
  await expect(page.locator(`#${view==='project_detail'?'projects':view}View`)).toBeVisible({timeout:15000});
  if(view==='project_detail'){
    // UI-PC프로젝트좌우: PC(≥1024) shows the detail in the right pane; either way wait until this project is drawn.
    await page.locator('#projectGrid .ps3-plist [data-ps3-project]').first().click();
    await expectProjectDetail(page,project.id);
  }
}

async function assertInHeader(page,{card,head,button,title,centered=false}){
  await expect(page.locator(`${card} ${head} ${button}`)).toHaveCount(1);
  // 지금 화면에 붙어 있는 세 칸을 문서에서 한 번에 찾아 잰다: 칸을 먼저 집고 나중에 재면 그사이 목록이 바뀌어 단추가 옮겨 간 옛 칸을 잰다.
  const [box,cardBox,headBox]=await (await page.waitForFunction(([c,h,b])=>{const card=document.querySelector(c),all=[card?.querySelector(`${h} ${b}`),card,card?.querySelector(h)];
    return all.every(Boolean)&&all.map(x=>{const r=x.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};});},[card,head,button])).jsonValue();
  expect(box).toBeTruthy();expect(cardBox).toBeTruthy();expect(headBox).toBeTruthy();
  expect(box.x).toBeGreaterThanOrEqual(cardBox.x-1);
  expect(box.x+box.width).toBeLessThanOrEqual(cardBox.x+cardBox.width+1);
  // A small + keeps a 44px touch area that may reach past its heading row; its center stays in that row.
  if(centered){const mid=box.y+box.height/2;expect(mid).toBeGreaterThanOrEqual(headBox.y);expect(mid).toBeLessThanOrEqual(headBox.y+headBox.height);expect(box.y).toBeGreaterThanOrEqual(cardBox.y-1);expect(box.y+box.height).toBeLessThanOrEqual(cardBox.y+cardBox.height+1)}
  else{expect(box.y).toBeGreaterThanOrEqual(headBox.y-1);
  expect(box.y+box.height).toBeLessThanOrEqual(headBox.y+headBox.height+1);}
  const titleBox=await page.locator(`${card} ${head} ${title}`).boundingBox();
  if(titleBox){
    const overlap=box.x<titleBox.x+titleBox.width&&box.x+box.width>titleBox.x&&box.y<titleBox.y+titleBox.height&&box.y+box.height>titleBox.y;
    expect(overlap).toBe(false);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
}

// LOOK-다섯가지 ④(2026-12-28 사용자 결정): 폰의 만드는 단추는 아래 오른쪽에 떠 있는 44px [+] 하나 — 하단 탭·전환 줄(44px) 바로 위 10px(모든 화면 같은 자리는 look-five.spec.mjs).
async function assertFloating(page,button){
  const control=page.locator(button);await expect(control).toBeVisible();
  const got=await control.evaluate(el=>{const r=el.getBoundingClientRect(),dock=[...document.querySelectorAll('#appView :is(.orgbiz-tabs,.rd-bar,.menu-sub-tabs-dock)')].find(e=>e.checkVisibility())||document.querySelector('.mobile-tabs');return {position:getComputedStyle(el).position,w:r.width,h:r.height,right:innerWidth-r.right,gap:dock.getBoundingClientRect().top-r.bottom}});
  expect(got.position).toBe('fixed');expect([got.w,got.h]).toEqual([44,44]);expect(Math.round(got.right)).toBe(12);expect(Math.round(got.gap)).toBe(10);
}
async function assertPlaced(page,width,spec){if(width===390)await assertFloating(page,spec.button);else await assertInHeader(page,spec);}

for(const width of [390,1440]){
  test.describe(`${width}px`,()=>{
    test.use({viewport:{width,height:width===390?844:900},timezoneId:'Asia/Seoul'});
    test('library list card keeps add action and opens the same form',async({page})=>{
      await openApp(page,'library');
      // LOOK-다섯가지 ③④: PC는 고르기 줄 오른쪽 끝 [+ 자료 등록][⋯], 폰은 머리 줄에 ⋯만 있고 [+]는 아래 오른쪽에 떠 있다.
      if(width===390)await assertFloating(page,'#newDocumentBtn');
      else{const bar=page.locator('.sf-tools[data-sf-tools="library"]');await expect(bar.locator('.lu-head-actions > #newDocumentBtn')).toBeVisible();
        const [b,btn,more]=await bar.evaluate(el=>[el,el.querySelector('#newDocumentBtn'),document.querySelector('#libraryTopMenuBtn')].map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}}));
        expect(btn.x+btn.width).toBeLessThanOrEqual(more.x);expect(more.x+more.width).toBeCloseTo(b.x+b.width,0);expect(Math.abs((btn.y+btn.height/2)-(more.y+more.height/2))).toBeLessThan(2)}
      await expect(page.locator('#newDocumentBtn')).toHaveAttribute('aria-label','자료 등록');await expect(page.locator('#newDocumentBtn')).toHaveText('+ 자료 등록');
      await expect(page.locator('#manageLibraryBtn')).toHaveCount(0);await expect(page.locator('#libraryView .lu-pick-row > #libraryCategoryPick')).toBeVisible();
      await expect(page.locator('#libraryView>.section-head.actions-only')).toHaveCount(0);
      await page.locator('#newDocumentBtn').click();
      await expect(page.locator('#documentModal')).toBeVisible();
    });
    test('meeting list card keeps filter and opens the same form',async({page})=>{
      await openApp(page,'meetings');
      // LOOK-다섯가지 ③④: PC는 화면 안 첫 줄(#reportTop) 끝 [+ 사업 보고], 폰은 아래 오른쪽 떠 있는 [+](머리 줄에는 고르기·찾기만).
      await expect(page.locator('#reportMore')).toHaveCount(0);
      if(width===390)await assertFloating(page,'#newMeetingBtn');
      else{const bar=page.locator('#reportTop'),[b,btn]=await Promise.all([bar.boundingBox(),bar.locator('#newMeetingBtn').boundingBox()]);
        expect(btn.x+btn.width).toBeCloseTo(b.x+b.width,0);expect(Math.abs((btn.y+btn.height/2)-(b.y+b.height/2))).toBeLessThanOrEqual(1)}
      // MEET-결과정리 ⑤: PC(≥1024)는 위쪽 칩 줄 없이 왼쪽 회의 종류 목록, 폰은 지금 회의명 필터.
      // S52-22 TEAM-맨위한줄: 폰의 회의명은 [종류 ▾] 고르기 상자 안 '회의명' 묶음이다.
      await showReportsOf(page); // BIZ-주간표이번주: 지난 주 보고는 [전체 기간]으로
      // MTG-기본종류전체(11/15 사용자): 처음은 [종류 전체] — 회의 화면(종류 목록·회의명 묶음)은 [회의]를 고른 뒤.
      await pickReportKind(page,'회의');
      if(width>=761){expect(await reportFilterKeys(page)).not.toContain('name');await expect(page.locator('#meetingList .mcol-kinds [data-meeting-kind]').first()).toBeVisible()}
      else{expect(await reportFilterKeys(page)).toContain('name')}
      await addReport(page);
      await expect(page.locator('#meetingModal')).toBeVisible();
    });
    test('calendar card has the right label, 44px target and same form',async({page})=>{
      await openApp(page,'calendar');
      await assertPlaced(page,width,{card:'#calendarCard',head:'.calendar-toolbar',button:'#newEventBtn',title:'#monthTitle'});
      const button=page.locator('#newEventBtn');
      await expect(button).toHaveAttribute('aria-label','일정 등록');
      if(width!==390){
        expect((await button.innerText()).replace(/\s+/g,' ').trim()).toBe('+ 일정 등록');
        expect((await button.boundingBox()).height).toBe(32);/* UI-버튼전수조사: 중간 폭도 32px */ // UI-PC다듬기묶음: PC(≥1024)는 같은 줄 [오늘]·보기 전환과 같은 32px
      }
      await button.click();
      await expect(page.locator('#eventModal')).toBeVisible();
    });
    test('project detail places both actions in their cards after redraw',async({page})=>{
      await openApp(page,'project_detail');
      // PRJ-기록입력: the add actions are the small + beside each group title.
      const task={card:'#ps3-tasks',head:'.ps3-section-head',button:'.ps3-add-plus[data-ps3-global="task"]',title:'h3',centered:true};
      const doc={card:'#ps3-documents',head:'.ps3-section-head',button:'.ps3-add-plus[data-ps3-global="document"]',title:'h3',centered:true};
      await assertInHeader(page,task);await assertInHeader(page,doc);
      await expect(page.locator('#ps3Body .ps3-quick')).toHaveCount(0);
      await page.locator('#ps3-tasks h3').evaluate(el=>el.textContent='매우 긴 할 일 카드 제목을 반복해서 표시하는 화면 배치 확인용 제목');
      await page.locator('#ps3-documents h3').evaluate(el=>el.textContent='매우 긴 자료 카드 제목을 반복해서 표시하는 화면 배치 확인용 제목');
      await assertInHeader(page,task);await assertInHeader(page,doc);
      await page.evaluate(()=>{window.__oldPlacementTaskCard=document.querySelector('#ps3-tasks');window.dispatchEvent(new Event('kptu:tasks-changed'))});
      await expect.poll(()=>page.evaluate(()=>document.querySelector('#ps3-tasks')!==window.__oldPlacementTaskCard)).toBe(true);
      await assertInHeader(page,task);await assertInHeader(page,doc);
      await page.locator('#ps3-tasks [data-ps3-global="task"]').click();
      await expect(page.locator('#gtTaskModal')).toBeVisible();
      await page.locator('#gtTaskModal [data-gt-close]').first().click();
      await page.locator('#ps3-documents [data-ps3-global="document"]').click();
      await expect(page.locator('#documentModal')).toBeVisible();
    });
    test('task add label is canonical on direct entry and refresh without calendar',async({page})=>{
      const calendarUiRequests=[];
      page.on('request',request=>{if(new URL(request.url()).pathname.endsWith('/calendar-mobile-ui.js'))calendarUiRequests.push(request.url())});
      await openApp(page,'tasks',{entryView:'tasks'});
      // UI-할일입력: [할 일] adds through its always-visible input ([추가]), not a [+ 할 일] button.
      await expect(page.locator('#newTaskBtn')).toHaveCount(0);await expect(page.locator('#tasksView .home-quick [data-quick-save]')).toHaveCount(1);
      // S52-08 ①: 쉬는 틈 미리 받기(view-loader.js warm, modulepreload — 받기만, 실행 안 함)는 달력 사슬에 calendar-mobile-ui.js를 담는다.
      // 그래서 "할 일 화면이 달력 화면 프로그램을 띄우지 않는다"는 실행 여부(준비 표시·달력 불러옴)로 보고, 요청은 미리 받기 밖의 것만 센다.
      const calendarUiRan=()=>page.evaluate(()=>({ready:window.__KPTU_CALENDAR_MOBILE_UI_READY__!==undefined,loaded:!!window.KPTUViewLoader?.isLoaded?.('calendar')}));
      const notWarm=()=>page.evaluate(urls=>{const warm=new Set([...document.querySelectorAll('link[rel="modulepreload"][data-kptu-warm]')].map(l=>new URL(l.href).pathname));return urls.filter(u=>!warm.has(new URL(u).pathname))},calendarUiRequests);
      expect(await calendarUiRan()).toEqual({ready:false,loaded:false});
      expect(await notWarm()).toEqual([]);
      // 새로고침 직전에 옛 문서의 쉬는 틈 미리 받기가 calendar-mobile-ui.js를 걸 수 있다(옛 문서의 warm 링크는 새 문서에 없음).
      // 그래서 비우는 때를 '새로고침 전'이 아니라 '새 문서로 바뀐 때(main frame 이동)'로 잡아, 새 문서가 건 요청만 센다.
      page.on('framenavigated',frame=>{if(frame===page.mainFrame())calendarUiRequests.length=0});
      await page.reload();
      await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:15000});
      await expect(page.locator('#tasksView')).toBeVisible();
      await expect(page.locator('#tasksView .home-quick [data-quick-save]')).toHaveCount(1);
      expect(await calendarUiRan()).toEqual({ready:false,loaded:false});
      expect(await notWarm()).toEqual([]);
    });
    test('Google task card has no [+], the always-visible input adds and the editor still opens',async({page})=>{
      await openApp(page,'tasks');
      await expect(page.locator('#newTaskBtn')).toHaveCount(0);
      await expect(page.locator('#tasksView .home-quick [data-quick-input]')).toBeVisible();
      await expect(page.locator('#tasksView .home-quick [data-quick-save]')).toHaveCount(1);
      await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
      await expect(page.locator('#gtTaskModal')).toBeVisible();
    });
    test('project list card keeps archive and add action after redraw',async({page})=>{
      // MTG-프로젝트합치기 ①(10/29 시안): 사업영역 관리는 사업 보고 위 창이다. [+ 사업영역]은 PC에서 창 머리줄(제목 오른쪽, ✕ 왼쪽)에 작고 낮게(32px, 누르는 범위 44px),
      // 폰은 다른 화면과 같은 아래 오른쪽 떠 있는 [+](LOOK-다섯가지 ④). [보관 n]은 지금처럼 목록 머리줄.
      await openApp(page,'projects');
      const card='#projectGrid .ps3-plist',head='.add-list-head',title='[data-ps3-total]';
      const checkActions=async()=>{
        await assertInHeader(page,{card,head,button:'#ps3ArchiveBtn',title});
        const actions=page.locator(`${card} ${head} .ps3-project-toolbar`);
        expect(await actions.locator('button').evaluateAll(buttons=>buttons.map(button=>button.id))).toEqual(['ps3ArchiveBtn']);
        const winHead=page.locator('#areaWindow .area-window-head');
        await expect(winHead.locator('#newProjectBtn')).toBeVisible();
        const archive=await page.locator('#ps3ArchiveBtn').boundingBox();
        const add=await page.locator('#newProjectBtn').boundingBox(),headBox=await winHead.boundingBox(),titleBox=await page.locator('#areaWindowTitle').boundingBox();
        expect(archive.width).toBeGreaterThanOrEqual(44);
        expect(archive.height).toBe(44);
        if(width===390)await assertFloating(page,'#newProjectBtn');
        else{expect(add.height).toBe(32);
        expect(await page.locator('#newProjectBtn').evaluate(n=>parseFloat(getComputedStyle(n,'::after').height))).toBeGreaterThanOrEqual(44);
        expect(add.y).toBeGreaterThanOrEqual(headBox.y-1);expect(add.y+add.height).toBeLessThanOrEqual(headBox.y+headBox.height+1);
        expect(add.x).toBeGreaterThanOrEqual(titleBox.x+titleBox.width-1)}
        const end=page.locator(width===390?'#areaWindow .area-window-back':'#areaWindow .area-window-close');await expect(end).toBeVisible();
        if(width!==390)expect((await end.boundingBox()).x).toBeGreaterThanOrEqual(add.x+add.width-1);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
      };
      await checkActions();
      await expect(page.locator('#ps3ArchiveBtn')).toHaveText('보관 1');
      await expect(page.locator('#newProjectBtn')).toHaveText('+ 사업영역');
      await expect(page.locator(`${card} ${head} h2`)).toHaveCount(0);
      await expect(page.locator(`${card} ${head} [data-ps3-total]`)).toHaveText('사업영역 1개');
      await checkActions();
      await page.locator('#ps3ArchiveBtn').click();
      await expect(page.locator('#ps3ArchiveModal')).toBeVisible();
      await page.locator('[data-ps3-close="ps3ArchiveModal"]').click();
      await page.evaluate(()=>window.KPTURouter.go('calendar',{source:'placement-test'}));
      await expect(page.locator('#calendarView')).toBeVisible();
      await page.evaluate(()=>window.KPTURouter.go('projects',{source:'placement-test'}));
      await expect(page.locator('#projectsView')).toBeVisible();
      await checkActions();
      await page.locator('#newProjectBtn').click();
      await expect(page.locator('#ps3CreateModal')).toBeVisible();
    });
  });
}
