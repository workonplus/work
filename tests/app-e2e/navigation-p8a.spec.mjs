import { appOrigin } from './helpers/test-origin.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {test,expect} from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const app=`${appOrigin}/app/`;
// MTG-프로젝트합치기 3단계: [프로젝트] 메뉴 줄은 없다(사업영역 관리는 사업 보고 ⋯ 안에서 연다).
// HOME-업무일지홈: 업무일지는 홈이라 [일정] 아래에 없다.
// MULTI-하단바기본노트: 메뉴를 바꾸지 않은 계정의 PC 왼쪽 메뉴는 하단바 기본(S68-37: 홈·노트·일정·자료실·사진) 뒤 위 메뉴(잊지 말기부터). 노트 줄은 data-view가 없다.
// NAV-잊지말기홈맨아래: 잊지 말기는 메뉴 칸이 아니다(홈 맨 아래 입구)
const views=['home','calendar','tasks','habits','wardrobe','plants','diary','mind','occasions','goals','study','library','files','photos','team','meetings','weekly']; // 요청 5219: 일기는 [생활] 아래(돌아보기는 읽을 거리 고르기 — P11) 휴식 앞. LIFE-L1: [생활](머리 = 습관) 아래 옷장·식물. MENU125: [읽기] 칸 없음(줄은 [노트] 아래 data-read-bar-item) // NAV-조직사업하위줄: [조직·사업] 아래 하위 줄(조직 관리는 머리와 같은 화면 data-goto, 사업 관리·주간 보고는 data-view) // NAV-파일안브리핑 → V93-FT1: [파일] 아래 하위 줄은 업무 자료 하나(자료 요약 없음) // S71-61: HWP 편집은 메뉴가 아님(노트 안)  // S69-71: '쓰는 법'은 왼쪽 메뉴가 아니라 계정 메뉴 안 // NAV-파일·읽기합침: [파일](업무 자료)·[읽기](머리 = 읽을 거리, 저장한 글·아스날 — 읽을 거리 하위 줄은 data-goto), 통화·텔레그램은 내 프로필 줄 // FILETAB: [파일] 머리(첫 탭 업무 자료 = library) → 하위 [드라이브](files)
const user={id:'p8a-user',email:'p8a@example.org',user_metadata:{display_name:'내비게이션 QA'}};
const event={id:'p8a-event',title:'현장 일정',start_at:'2026-09-18T09:00:00+09:00',event_type:'meeting',location:'현장'};

async function mockApp(page){
  const messages={unread:0,myspaceAllowed:false};
  await page.route(`${SB}/**`,route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token')return ok({access_token:'p8a-access',refresh_token:'p8a-refresh',expires_at:Math.floor(Date.now()/1000)+3600});
    if(path==='/auth/v1/user')return ok(user);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/rest/v1/app_workspace_members'){
      const members=[{workspace_id:'p8a-workspace',user_id:user.id,role:'owner',email:user.email},{workspace_id:'p8a-workspace',user_id:'p8a-peer',role:'author',email:'peer@example.org'}];
      return ok(url.searchParams.has('user_id')?members.filter(m=>m.user_id===url.searchParams.get('user_id').replace(/^eq\./,'')):members);
    }
    if(path==='/rest/v1/app_workspaces')return ok([{id:'p8a-workspace',name:'QA Workspace'}]);
    if(path==='/rest/v1/app_profiles'){
      const profiles=[{user_id:user.id,display_name:'내비게이션 QA',job_title:'담당자'},{user_id:'p8a-peer',display_name:'동료 QA'}];
      return ok(url.searchParams.has('user_id')?profiles.filter(p=>p.user_id===url.searchParams.get('user_id').replace(/^eq\./,'')):profiles);
    }
    if(path==='/rest/v1/app_events')return ok([event]);
    if(path==='/rest/v1/app_private_feature_access')return ok(messages.myspaceAllowed?[{feature_key:'myspace'}]:[]);
    if(path==='/rest/v1/app_direct_messages'){
      if(route.request().method()==='PATCH'){messages.unread=0;return ok([])}
      if(url.searchParams.has('read_at'))return ok(Array.from({length:messages.unread},(_,i)=>({id:`unread-${i}`})));
      return ok(messages.unread?[{id:'inbound',sender_id:'p8a-peer',recipient_id:user.id,body:'확인 부탁드립니다',created_at:'2026-09-18T09:00:00+09:00'}]:[]);
    }
    if(path==='/rest/v1/app_pages')return ok([{id:'media-case',slug:'media-20260918-case',title:'[언론대응] 현장 사건',summary:'검토 중',visibility:'workspace',status:'draft',owner_id:user.id,updated_at:'2026-09-18T00:00:00Z'}]);
    if(path==='/functions/v1/event-media')return ok({photos:[]});
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[]});
    if(path.startsWith('/functions/v1/'))return ok({});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path.startsWith('/rest/v1/'))return ok([]);
    return ok({});
  });
  return messages;
}

async function signIn(page){
  await openSignedIn(page, app, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
}

test('top-level V3 navigation opens the library and keeps removed controls absent',async({page})=>{
  test.setTimeout(60000);
  await mockApp(page);
  await signIn(page);
  // UI-디자인손질 8: the sidebar has no [쓰기] any more (UI-쓰기메뉴삭제).
  // UI-PC일정묶음: 할 일·일기 are sub rows under [일정]; the order of the views is unchanged.
  const nav=page.locator('.app-nav :is(.nav-btn,.nav-sub-btn)[data-view]');
  await expect(nav).toHaveCount(views.length);await expect(page.locator('.app-nav [data-menu-write]')).toHaveCount(0);
  expect(await nav.evaluateAll(nodes=>nodes.map(node=>node.dataset.view))).toEqual(views);
  // RLN1(2026-12-10 사용자 결정, 요청 4014): [노트] 아래 읽기 줄(MENU125)은 아래 막대와 같은 칸(data-read-bar-item) — MENU125b 6칸.
  expect(await page.locator('.app-nav [data-nav-sub="note"] .nav-sub-btn').evaluateAll(n=>n.map(x=>x.dataset.readBarItem))).toEqual(['note','board','calendar','marks','feed','saved']);
  await expect(page.locator('.app-nav [data-view="journal"]')).toHaveCount(0);
  await expect(page.locator('#userBadge,#teamManageTop,#ccMessageTop,#pagesMediaEntry')).toHaveCount(0);
  await page.locator('#appView>.app-topline [data-account-open]').click();
  await expect(page.locator('#sidebarAccountPanel [data-profile-open]')).toBeVisible();
  await expect(page.locator('[data-kptu-logout]')).toHaveCount(0); // MENU-폰막대②: 로그아웃은 내 프로필 맨 아래
  await page.keyboard.press('Escape');

  await clickView(page,'library');
  await expect(page.locator('#libraryView')).toBeVisible();
  await expect(page.locator('.app-nav [data-view="library"]')).toHaveAttribute('aria-current','page');
  await expect(page.locator('.app-nav [data-view="media"]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#libraryView')).toBeVisible({timeout:20000});
  await expect(page.locator('.app-nav [data-view="library"]')).toHaveAttribute('aria-current','page');
  // NOTE-게시 ③: 공유 페이지 화면·메뉴는 없다.
  await expect(page.locator('#pagesView,#pagesMediaEntry,[data-view="pages"]')).toHaveCount(0);
  await page.locator('#appView>.app-topline [data-account-open]').click();
  await page.locator('#sidebarAccountPanel [data-profile-open]').click();
  await page.locator('#profileView [data-ps-logout]').click();
  await expect(page).toHaveURL(/\/app\/login\//,{timeout:20000});
  await expect(page.locator('.login-shell')).toBeVisible();
  await expect(page.locator('#appView')).toHaveCount(0);
});

test('removed personal deep links return to home, the retired media link opens the library, and ?view=photos is the new photo menu',async({page})=>{
  test.setTimeout(60000);
  await mockApp(page);
  await signIn(page);
  for(const view of ['messages','myspace']){
    await page.goto(app+'?view='+view);
    await expect(page.locator('#homeView')).toBeVisible({timeout:20000});
    await expect(page.locator('#'+view+'View')).toHaveCount(0);
  }
  await page.goto(app+'?view=media');
  await expect(page.locator('#libraryView')).toBeVisible({timeout:20000});
  await expect(page.locator('#mediaView')).toHaveCount(0);
  await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('library');
  // PHOTO-사진메뉴: ?view=photos는 이제 새 '사진' 메뉴(원드라이브 갤러리)다. 옛 포토룸의 일정 사진 기록 칸은 돌아오지 않는다.
  await page.goto(app+'?view=photos');
  await expect(page.locator('#photosView')).toBeVisible({timeout:20000});
  await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('photos');
  await expect(page.locator('#eventRecordSection,#eventRecordList')).toHaveCount(0);
});

for(const width of [390,360]){
  test(`mobile ${width}px keeps V3 tabs navigable without horizontal page overflow`,async({page})=>{
    test.setTimeout(60000);
    await page.setViewportSize({width,height:844});
    await mockApp(page);
    await signIn(page);
    await expect(page.locator('.app-nav :is(.nav-btn,.nav-sub-btn)[data-view]')).toHaveCount(views.length);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await clickView(page,'library');
    await expect(page.locator('#libraryView')).toBeVisible();
    await expect(page.locator('.app-nav')).toBeHidden();
    await expect(page.locator('.mobile-tabs')).toBeVisible();
  });
}
