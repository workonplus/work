import {testOrigin} from './helpers/test-origin.mjs';
import {serveBuiltShell} from './helpers/built-shell.mjs';
import {test,expect} from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';
const app=testOrigin+'/app/';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// 8-9e-2: 폰 하단 탭 6칸 중 화면 탭 다섯(메뉴 탭은 메뉴 창을 연다). 할 일은 [일정] 탭의 [할 일] 쪽.
// MTG-프로젝트합치기 3단계: 사업영역 관리는 [사업 보고] 화면 ⋯ 안에서 연다.
// MULTI-하단바기본노트·S68-37: 메뉴를 바꾸지 않은 계정의 하단바는 홈·노트·일정·자료실·사진. [노트] 칸은 화면 이름이 아니라 노트 쪽 열기(data-basket-kind-nav)라 아래에서 따로 본다.
const tabs=['home','calendar','habits','files','team']; // NAV-파일·읽기합침: 하단바 자료실 자리는 [파일]. MENU125: 사진은 [파일] 안이라 칸이 아니다, 생활(첫 하위 습관)·조직·사업 칸을 함께 본다
async function open(page,url=app+'?view=home',{operator=false}={}){
  const user={id:'home-qa',email:'home-qa@example.org'};
  await page.route(`${SB}/**`,route=>{
    const p=new URL(route.request().url()).pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    if(p==='/auth/v1/token')return ok({access_token:'home-qa-access',refresh_token:'home-qa-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user});
    if(p==='/auth/v1/user')return ok(user);
    if(p==='/rest/v1/app_workspace_members')return ok([{workspace_id:'home-workspace',role:'owner',workspace:{id:'home-workspace',name:'QA',slug:'kptu-work'}}]);
    if(p==='/functions/v1/google-calendar')return ok({connected:false,calendars:[],events:[]});
    if(p==='/functions/v1/google-tasks')return ok({connected:false,tasks:[]});
    // UPDATE-운영자전용기록업데이트소식: 새 판 안내 줄은 운영자(서버 허용 표 dev_inbox)에게만 뜬다.
    // OPS-생활주간운영자만(요청 4882번): 이 시험은 [생활] 칸까지 본다 — 생활·주간 보고 키는 두 경우 모두 켠다.
    if(p==='/rest/v1/rpc/app_my_features')return ok(operator?['dev_inbox','life','weekly_report']:['life','weekly_report']);
    if(p.startsWith('/rest/v1/'))return ok([]);
    return ok({});
  });
  await openSignedIn(page, url, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
}
for(const width of [390,760,761,1024,1440])test(`home and navigation at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:844});
  const requests=[];page.on('request',r=>{if(r.url().startsWith(SB))requests.push(r.url())});
  await open(page);
  await expect(page.locator('#homeView')).toBeVisible();
  // HOME-업무일지홈: 홈 = 업무일지. 맨 위 제목이 오늘 날짜, 그날 일정 칸이 있다.
  await expect(page.locator('#homeView [data-journal-schedule]')).toBeVisible();
  await expect(page.locator('#homeView [data-journal-title]')).toHaveText(/^\d+월 \d+일 [일월화수목금토]요일$/);
  expect(requests.some(u=>/app_tasks/.test(u))).toBe(false);
  const mobile=width<=760;
  await expect(page.locator('.mobile-tabs')).toBeVisible({visible:mobile});
  await expect(page.locator('#mobileMenuOpen')).toHaveCount(0);
  await expect(page.locator('#mobileMenuTab')).toBeVisible({visible:mobile});
  await expect(page.locator('#appView>.app-nav')).toBeVisible({visible:!mobile});
  if(mobile){
    // MENU-폰막대(요청 #4123): 폰 하단바는 어느 폭이든 숨긴 메뉴 뺀 모든 메뉴(menu-model.mjs phoneSplit).
    expect(await page.locator('.mobile-tabs > button:not(#mobileMenuTab)').evaluateAll(ns=>ns.map(n=>n.dataset.menuId||n.dataset.view||n.dataset.basketKindNav))).toEqual(['home','note','calendar','life','files','team']); // MENU125: 메뉴 6칸(읽기는 노트 안, 사진은 파일 안)
    const box=await page.locator('.mobile-tabs').boundingBox();expect(box.y+box.height).toBe(844);expect(box.height).toBe(48); // S48-6 하단바 44px → S49-8 UI-하단바위여백: 아이콘 위 4px 더해 48px
    for(const view of tabs){
      const tab=page.locator(`.mobile-tabs :is([data-view="${view}"],[data-menu-id="${view}"])`),r=await tab.boundingBox();expect(r.width).toBeGreaterThanOrEqual(44);expect(r.height).toBeGreaterThanOrEqual(44);
      await tab.click();await expect(page.locator('#'+(view==='files'?'library':view)+'View')).toBeVisible();await expect(tab).toHaveAttribute('aria-current','page'); // FILETAB: [파일] 탭은 첫 탭 [업무 자료](libraryView)를 연다
    }
    const note=page.locator('.mobile-tabs [data-basket-kind-nav="note"]');
    await note.click();await expect(page.locator('#basketView')).toBeVisible();await expect(note).toHaveAttribute('aria-current','page');
  }else if(width<761)expect(await page.locator('.app-nav .nav-btn:visible').first().getAttribute('data-view')).toBe('home');
  else{
    // UI-PC사이드바: the top line (icon + 홈) is the home menu and carries its selection; the separate [홈] row is gone.
    const brand=page.locator('#appView>.app-nav .sidebar-brand');
    await expect(brand).toHaveText('홈');await expect(brand).toHaveClass(/active/);await expect(brand).toHaveAttribute('aria-current','page');
    await expect(page.locator('#appView>.app-nav .nav-btn[data-view="home"]')).toBeHidden();
    // MULTI-하단바기본노트: PC 왼쪽 메뉴도 하단바 기본과 같은 순서라 홈 다음 첫 줄은 [노트].
    expect(await page.locator('.app-nav .nav-btn:visible').first().getAttribute('data-basket-kind-nav')).toBe('note');
  }
});
test('drawer consumes history before navigation, theme and logout',async({page})=>{
  await page.setViewportSize({width:390,height:844});await open(page);
  const drawer=page.locator('#mobileMenu'),trigger=page.locator('#mobileMenuTab');
  for(const close of ['outside','escape','back']){
    await trigger.click();await expect(drawer).toBeVisible();
    // STAB-저장먼저닫기흔들림: '바깥'은 판(.mobile-menu-panel) 위쪽 빈 곳이다. 판은 내용 높이만큼이라(약 435px, 위 끝 y≈361) 예전 자리
    // (10,400)는 올라오는 움직임이 끝나면 판 안이었다 — 움직임이 끝난 뒤 판 위 끝을 재고 그 위 가운데를 누른다.
    if(close==='outside'){
      const panel=drawer.locator('.mobile-menu-panel');
      await expect.poll(()=>panel.evaluate(p=>p.getAnimations().length)).toBe(0);
      const top=(await panel.boundingBox()).y,sheet=await drawer.boundingBox();expect(top-sheet.y).toBeGreaterThan(40);
      await drawer.click({position:{x:10,y:Math.round((top-sheet.y)/2)}});
    }
    if(close==='escape')await page.keyboard.press('Escape');
    if(close==='back')await page.goBack();
    await expect(drawer).toBeHidden();await expect(page.locator('#homeView')).toBeVisible();
  }
  // MENU-폰막대(요청 #4123): 메뉴 칸은 모두 하단바라 메뉴 창의 [내 프로필] 줄로 본다.
  await trigger.click();await page.locator('#mobileMenu [data-profile-open]').click();await expect(page.locator('#profileView')).toBeVisible();
  await page.goBack();await expect(page.locator('#homeView')).toBeVisible();await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  // UIU3(요청 3638 ① B): [화면 색]은 [메뉴] 창 '설정' → 설정 화면 줄. 창은 뒤로가기로 닫히고 한 번 더 뒤로가면 홈.
  await trigger.click();await page.locator('#mobileMenu [data-settings-open]').click();await expect(page.locator('#settingsView')).toBeVisible();await expect(drawer).toBeHidden();
  await page.locator('#settingsView [data-theme-open]').click();await expect(page.locator('#themeModal')).toBeVisible();
  await page.locator('[data-theme-choice="navy"]').click();await expect(page.locator('html')).toHaveAttribute('data-theme','navy');
  await page.goBack();await expect(page.locator('#themeModal')).toBeHidden();await expect(drawer).toBeHidden();
  await page.goBack();await expect(page.locator('#homeView')).toBeVisible();
  // MENU-폰막대: 로그아웃은 메뉴 창이 아니라 내 프로필 화면 맨 아래.
  await expect(page.locator('#mobileMenu [data-kptu-logout]')).toHaveCount(0);
  await trigger.click();await page.locator('#mobileMenu [data-profile-open]').click();await page.locator('#profileView [data-ps-logout]').click();await expect(page).toHaveURL(/\/app\/login\//);
});
test('default is home; explicit calendar, explicit home, retired routes, project and reload preserve addresses',async({page})=>{
  await open(page,app);await expect(page.locator('#homeView')).toBeVisible();
  await page.goto(app+'?view=calendar');await expect(page.locator('#calendarView')).toBeVisible();await expect(page).toHaveURL(/view=calendar/);
  for(const view of ['home','team-ai']){ // PHOTO-사진메뉴: 'photos'는 이제 새 사진 메뉴라 옛 주소 목록에서 뺐다
    await page.goto(app+'?view='+view);await expect(page.locator('#homeView')).toBeVisible();await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe(view==='home'?'home':null);
  }
  await page.goto(app+'?project=missing');await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});await expect(page.locator('#projectsView')).toBeVisible();await expect(page).toHaveURL(/project=missing/);
  await page.locator('.sidebar-brand').click();await expect(page.locator('#homeView')).toBeVisible();await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});await expect(page.locator('#homeView')).toBeVisible();
  await page.goto(app);await expect(page.locator('#homeView')).toBeVisible();
});
test('mobile safe area, notices, toast, modal and keyboard keep controls reachable',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  // Chromium 140 cannot set safe-area insets through CDP; substitute only the
  // environment value in the served CSS while exercising the actual declarations.
  // 쉬는 틈 미리 받기(UI-기다림표시통일)가 시험이 끝날 때 아직 받는 중일 수 있다: 닫힌 화면의 요청은 조용히 끊는다.
  await page.route(/\.css(?:\?|$)/,async route=>{let r,body;try{r=await route.fetch();body=await r.text()}catch{await route.abort().catch(()=>{});return}await route.fulfill({response:r,body:body.replaceAll('env(safe-area-inset-bottom)','20px')}).catch(()=>{})});
  await serveBuiltShell(page,testOrigin);
  await open(page,app,{operator:true});
  await expect(page.locator('.mobile-tabs')).toHaveCSS('height','68px'); // S49-8: 48px + 바닥 여백 20px
  const tabs=await page.locator('.mobile-tabs').boundingBox();expect(tabs.y+tabs.height).toBe(844);
  await page.route('**/app/index.html',r=>r.fulfill({contentType:'text/html',body:'<script src="./app.js?v=999999"></script>'}));
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#versionNotice')).toBeVisible();
  await page.evaluate(()=>{const t=document.querySelector('#toast');t.textContent='QA';t.classList.remove('hidden')});
  const notice=await page.locator('#versionNotice').boundingBox(),toast=await page.locator('#toast').boundingBox();
  // HOME-모바일정리①: 알림은 화면 맨 위 한 줄, 토스트는 아래 그대로라 겹치지 않는다.
  expect(notice.y).toBe(0);expect(notice.height).toBeLessThanOrEqual(34);expect(toast.y).toBeGreaterThan(notice.y+notice.height);
  await page.locator('[data-version-dismiss]').click();
  await page.locator('.mobile-tabs [data-view="calendar"]').click();await page.locator('#newEventBtn').click();await expect(page.locator('#eventModal')).toBeVisible();
  const stacking=await page.evaluate(()=>({modal:+getComputedStyle(document.querySelector('#eventModal')).zIndex,tabs:+getComputedStyle(document.querySelector('.mobile-tabs')).zIndex}));expect(stacking.modal).toBeGreaterThan(stacking.tabs);
  await page.locator('#eventTitle').focus();
  await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>400});visualViewport.dispatchEvent(new Event('resize'))});
  await expect(page.locator('.mobile-tabs')).toBeHidden();
  await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>844});visualViewport.dispatchEvent(new Event('resize'))});
  await expect(page.locator('.mobile-tabs')).toBeVisible();
  await page.evaluate(()=>{Object.defineProperty(window,'innerHeight',{configurable:true,get:()=>400});Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>400});window.dispatchEvent(new Event('resize'));visualViewport.dispatchEvent(new Event('resize'))});
  await expect(page.locator('.mobile-tabs')).toBeHidden();
  await page.evaluate(()=>{Object.defineProperty(window,'visualViewport',{configurable:true,value:null});document.querySelector('#eventTitle').blur();document.querySelector('#eventTitle').focus()});
  await expect(page.locator('.mobile-tabs')).toBeHidden();
});
test('KST date crosses the day boundary independently of the browser timezone',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-10-05T16:00:00Z'));await open(page);
  await expect(page.locator('#homeView [data-journal-title]')).toHaveText('10월 6일 화요일');
});
test('drawer item (내 프로필) opens once and the account box has no copy-refresh row',async({page})=>{
  await page.setViewportSize({width:390,height:844});await open(page);
  // The retired 성명·보도자료 item is gone from the drawer; a drawer item opens with one header name. S68-37: 자료실은 하단바 칸이라 조직 관리로 본다.
  await page.locator('#mobileMenuTab').click();await expect(page.locator('#mobileMenu [data-mobile-press]')).toHaveCount(0);
  await expect(page.locator('#mobileMenu [data-view="media"]')).toHaveCount(0);
  await page.locator('#mobileMenu [data-profile-open]').click(); // MENU-폰막대: 메뉴 칸은 모두 하단바라 창의 [내 프로필] 줄로 본다
  await expect(page.locator('#profileView')).toBeVisible();
  await page.goBack();await expect(page.locator('#homeView')).toBeVisible();
  let posts=0;await page.route(`${SB}/functions/v1/drive-summary`,r=>{posts++;return r.fulfill({contentType:'application/json',body:'{}'})});
  await page.locator('#mobileMenuTab').click();await expect(page.locator('#mobileMenu [data-drive-summary-refresh]')).toHaveCount(0);
  await expect(page.locator('#mobileMenu [data-account-drive-slot]')).toHaveCount(0);
  await expect(page.locator('#mobileAccountGroup button')).toHaveText(['내 프로필','설정','업데이트','앱 다운로드']);
  await page.keyboard.press('Escape');await expect(page.locator('#mobileMenu')).toBeHidden();
  await page.setViewportSize({width:1440,height:844});await page.setViewportSize({width:390,height:844});
  await page.locator('#mobileMenuTab').click();await expect(page.locator('#mobileAccountGroup button')).toHaveText(['내 프로필','설정','업데이트','앱 다운로드']);
  expect(posts).toBe(0);
});
test('native final return and browser default both open home',async({page})=>{
  await open(page,app);
  await page.evaluate(async()=>{
    Object.defineProperty(navigator,'userAgent',{configurable:true,get:()=> 'KPTUAndroid QA'});
    delete window.__KPTU_NATIVE_BACK_GUARD__;window.KPTUNativeBack={handle:()=>false};
    await import('/app/native-back-guard.js?qa-native-home');
    window.KPTUNativeBack.handle();
  });
  await expect(page.locator('#homeView')).toBeVisible();await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe(null);
  await page.goto(app);await expect(page.locator('#homeView')).toBeVisible();
});
test('horizontal swipes never change the tab; the bottom tabs do',async({page})=>{
  await page.setViewportSize({width:390,height:844});await open(page);
  const swipe=async direction=>{
    const view=await page.evaluate(()=>KPTURouter.current);
    await page.locator('#'+view+'View').evaluate((el,direction)=>{
      const r=el.getBoundingClientRect(),y=r.top+Math.min(r.height/2,80),start=direction==='left'?300:90,end=direction==='left'?90:300;
      for(const [type,x] of [['touchstart',start],['touchmove',(start+end)/2],['touchend',end]]){
        const e=new Event(type,{bubbles:true,cancelable:true}),points=[{clientX:x,clientY:y}];
        Object.defineProperty(e,'touches',{value:type==='touchend'?[]:points});Object.defineProperty(e,'changedTouches',{value:points});el.dispatchEvent(e);
      }
    },direction);
    await page.waitForTimeout(300);
  };
  // UI-밀기탭이동삭제: 어느 탭에서 어느 쪽으로 밀어도 하단 탭은 그대로다.
  // 하위 탭 줄이 있는 칸 가운데 [파일]·[조직·사업]만([생활]은 2027-01-01부터 밀어서 옮기지 않는다) 그 안에서 옆 하위 탭으로 간다. [파일]은 왼쪽 밀기 = 옆 하위 탭 [업무 자료](결정 장부 P1·V89-SW1), 오른쪽 밀기 = 다시 [파일].
  // 옮긴 화면이 열려 보일 때까지 기다린 뒤 다음 손짓을 한다 — 시간만 기다리면 열기가 늦을 때 앞 화면 칸(곧 숨을 칸)을 밀게 된다(#3925).
  const afterLeft={library:'files',team:'meetings'}, firstView={files:'library'}; // FILETAB: [파일] 탭은 첫 탭 [업무 자료](library)를 열고, 왼쪽 밀기 = 둘째 탭 [드라이브](files)
  const settled=async view=>{
    await expect.poll(()=>page.evaluate(()=>KPTURouter.current)).toBe(view);
    await expect(page.locator('#'+view+'View')).toBeVisible();
  };
  for(const view of tabs){
    const tab=page.locator(`.mobile-tabs :is([data-view="${view}"],[data-menu-id="${view}"])`).first(), start=firstView[view]||view;
    await tab.click();
    await expect(page.locator('#'+start+'View')).toBeVisible();
    await swipe('left');await settled(afterLeft[start]||start);
    await swipe('right');await settled(start);
    await expect(tab).toHaveAttribute('aria-current','page');
  }
});

 test('mobile current view label and drawer close painted and touch sizes',async({page})=>{
  await page.setViewportSize({width:390,height:844});await open(page,app);
  await expect(page.locator('[data-mobile-view-name]')).toBeHidden();
  await page.locator('.mobile-tabs [data-view="calendar"]').click();
  await expect(page.locator('[data-mobile-view-name]')).toHaveText('일정');
  // S67-64 UI-윗줄한줄(사용자 11/21 D2 제목 글씨, 옛 UI-디자인기준 18px): 머리줄 이름은 15px·중간 굵기(500).
  await expect(page.locator('[data-mobile-view-name]')).toHaveCSS('font-size','15px');
  await expect(page.locator('[data-mobile-view-name]')).toHaveCSS('font-weight','500');
  await page.locator('#mobileMenuTab').click();
  // UI-디자인손질 4: on a phone the close control is the sheet's full-width grip (32px, 44px to touch with its ::after).
  const close=page.locator('[data-mobile-menu-close]');await expect(close).toHaveAccessibleName('메뉴 닫기');
  const size=await close.evaluate(el=>{const r=el.getBoundingClientRect(),panel=el.closest('.mobile-menu-panel').getBoundingClientRect(),pseudo=getComputedStyle(el,'::after');return {full:r.width>=panel.width-40,h:r.height,top:pseudo.top,bottom:pseudo.bottom}});
  expect(size).toEqual({full:true,h:32,top:'-6px',bottom:'-6px'});
  // 폰 창은 아래에서 올라오는 동안(ds-sheet-up .2s) 손잡이 자리가 움직인다. 올라온 뒤 자리가 안정되고 누를 자리에서 손잡이가 눌리는 것을
  // 확인한 다음 누른다(locator.click). 움직이는 중에 잰 좌표를 누르면 눌림·뗌 자리가 달라져 닫히지 않는다.
  await page.locator('#mobileMenu .mobile-menu-panel').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  await close.click();
  await expect(page.locator('#mobileMenu')).toBeHidden();
 });
