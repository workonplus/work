// UI-업데이트안내: 새 버전 알림 한 줄 문구(바뀐 것). UI-업데이트기록입구: 계정 메뉴 [내 프로필] 아래 [업데이트 기록] → 업데이트 기록 화면(?view=updates).
// 요청 4954번: 새 판 안내 문구는 기록 전체가 아니라 업데이트 소식(app_update_news_page)에서 센다.
// UPDATE-운영자전용기록업데이트소식 PR1: 기록은 공개 배포물이 아니라 서버 함수(app_release_notes_read, 운영자만)에서 읽는다. 여기서는 page.route로 흉내 낸다.
// 운영자 판정은 서버 허용 표(app_my_features의 dev_inbox). 운영자가 아니면 메뉴 줄·새 판 안내·기록 화면이 없다.
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import {serveBuiltShell,shellVersion} from './helpers/built-shell.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import {screenFind,screenFindLocator,screenTools} from './helpers/screen-find.mjs';
// UPDATE-기록숨김(2026-11-28 사용자 결정 "업데이트 기록 별도로 불필요. 업데이트 소식이면 족함. 일단 숨겨놔요"): 운영자 '업데이트 기록' 화면은 입구를 뺐다
// (계정 메뉴 줄 없음, ?view=updates → 홈). 화면 코드는 그대로라, 그 화면 안을 보는 시험은 다시 켤 때까지 screenTest(건너뜀)로 둔다.
// 다시 켤 때: UPDATES_LOG_HIDDEN을 false로(app-router.js·view-loader.js VIEW_ALIAS의 updates:'home' 지우기, topbar-actions.js UPDATES_LOG_ENTRY=true와 함께).
const UPDATES_LOG_HIDDEN=true;
const screenTest=UPDATES_LOG_HIDDEN?test.skip:test;

const origin=appOrigin,current=shellVersion;
const note=(v,changes,checks=[])=>({v,date:'2026-10-29',changes,checks});
const list=notes=>({schema:1,current:notes[0]?.v??null,notes});
// 업데이트 소식(app_update_news_page): 최신 먼저, 40개씩. 새 판 안내의 문구는 이것으로 만든다.
const news=(n,line)=>({id:`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,title:null,lines:[line],sent_at:new Date(Date.UTC(2026,9,1)+n*60000).toISOString(),edited_at:null});
const state={deployed:false,reads:0,newsReads:[]};
async function boot(page,{view='calendar',notes=()=>null,news=()=>[],operator=true}={}){
  state.deployed=false;state.reads=0;state.newsReads=[];
  await page.addInitScript(()=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>true}));
  await serveBuiltShell(page,origin);
  const user={id:'notes-user',email:'notes@example.org'},workspace={id:'notes-workspace',name:'QA',slug:'qa'};
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**',route=>{
    const path=new URL(route.request().url()).pathname;let data=[];
    if(path==='/auth/v1/token')data={access_token:'qa',refresh_token:'qa-refresh',expires_in:86400,expires_at:Math.floor(Date.now()/1000)+86400,user};
    else if(path==='/auth/v1/user')data=user;
    else if(path==='/rest/v1/app_workspace_members')data=[{workspace_id:workspace.id,user_id:user.id,role:'owner'}];
    else if(path==='/rest/v1/app_workspaces')data=[workspace];
    else if(path==='/rest/v1/app_profiles')data=[{user_id:user.id,display_name:'QA'}];
    else if(path==='/rest/v1/rpc/app_my_features')data=operator?['dev_inbox']:[];
    else if(path==='/rest/v1/rpc/app_release_notes_read'){
      state.reads++;
      // 서버는 운영자가 아니면 거절한다(42501). 배포 전·뒤로 다른 기록을 돌려준다. null이면 서버 오류.
      if(!operator)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({code:'42501',message:'OPERATOR_FEATURE_REQUIRED'})});
      const body=notes(String(state.deployed?current+1:current));
      return body===null?route.fulfill({status:500,body:''}):route.fulfill({contentType:'application/json',body:typeof body==='string'?body:JSON.stringify(body)});
    }
    else if(path==='/rest/v1/rpc/app_update_news_page'){
      const all=news(state.deployed),{p_before_id}=route.request().postDataJSON();
      if(all===null)return route.fulfill({status:500,body:''});
      const from=p_before_id?all.findIndex(n=>n.id===p_before_id)+1:0;
      const body=typeof all==='string'?all:JSON.stringify({items:all.slice(from,from+40),more:from+40<all.length});
      state.newsReads.push(Buffer.byteLength(body));
      return route.fulfill({contentType:'application/json',body});
    }
    else if(path==='/functions/v1/push-notifications')data={enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'};
    else if(path.startsWith('/functions/'))data={connected:false,enabled:false,tasks:[],events:[],calendars:[]};
    return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  // 기록 파일은 배포물에 없다: 화면이 옛 주소를 부르면 시험이 실패하도록 404로 두고 센다.
  await page.route(url=>url.origin===origin&&url.pathname==='/app/release-notes.json',route=>{state.publicFile=(state.publicFile||0)+1;return route.fulfill({status:404,body:''})});
  await openSignedIn(page, origin+`/app/?view=${view}`, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
}
const deploy=(page,version)=>{state.deployed=true;return page.route(origin+'/app/index.html',route=>route.fulfill({contentType:'text/html',body:`<script src="./app.js?v=${version}" defer></script>`}))};
const status=page=>page.locator('#versionNotice [role="status"]');
async function baseline(page){
  // 알림은 열린 뒤 3초쯤 업데이트 소식 첫 쪽을 한 번 읽어 마지막 소식을 기억한다(운영자만).
  await page.waitForTimeout(3500);
}
const visible=page=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));

test('새 기록 1건이면 알림 한 줄에 그 바뀐 점이 보인다',async({page})=>{
  const old=news(1,'옛 변경'),fresh=news(2,'일정 목록이 더 빨리 열려요');
  await boot(page,{news:deployed=>deployed?[fresh,old]:[old]});
  await baseline(page);
  await deploy(page,current+1);await visible(page);
  await expect(status(page)).toHaveText('새 버전: 일정 목록이 더 빨리 열려요');
  // 한 줄 유지(높이 그대로, 가로 넘침 없음)
  const box=await page.locator('#versionNotice').boundingBox();expect(box.height).toBeLessThanOrEqual(34);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

test('여러 건이면 건수, 모양이 틀린 기록은 빼고 글자는 실행되지 않는다',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const old=news(1,'옛 변경');
  await boot(page,{news:deployed=>deployed?[news(4,'둘째'),news(3,'<img src=x onerror="window.__pwned=1">'),news(2,'첫째'),old]:[old]});
  await baseline(page);
  await deploy(page,current+1);await visible(page);
  await expect(status(page)).toHaveText('새 버전 · 바뀐 것 2건');
  expect(await page.evaluate(()=>window.__pwned)).toBeUndefined();expect(errors).toEqual([]);
});

// 요청 4954번: 켤 때마다·새 판마다 개발 기록 전체(약 1.1MB)를 받던 것을 최근 소식 한 쪽으로 줄였다. 운영만큼 많은 소식(1,238개)으로 받는 양을 지킨다.
test('운영자가 앱을 켤 때 개발 기록 전체를 받지 않고, 새 판의 건수는 쪽을 이어 받아 센다',async({page})=>{
  const line=i=>`가상 화면의 목록이 더 빨리 열리고 자리가 밀리지 않아요 ${i} `.padEnd(60,'가'),all=Array.from({length:1238},(_,i)=>({...news(1238-i,line(i)),lines:[line(i),line(i),line(i)]}));
  await boot(page,{news:deployed=>deployed?all:all.slice(50)});
  await baseline(page);
  await expect.poll(()=>state.newsReads.length).toBe(1);
  console.log('EGRESS_NOTICE '+JSON.stringify(state.newsReads));
  expect(state.newsReads[0]).toBeLessThanOrEqual(26500);
  await deploy(page,current+1);await visible(page);
  await expect(status(page)).toHaveText('새 버전 · 바뀐 것 50건');
  expect(state.newsReads).toHaveLength(3); // 켤 때 한 쪽 + 새로 생긴 50개를 세는 두 쪽
  expect(state.reads,'개발 기록 전체 읽기').toBe(0);
});

for(const mode of ['missing','broken','unknown-baseline'])test(`기록을 못 쓰면 지금 문구 그대로 (${mode})`,async({page})=>{
  await boot(page,{news:deployed=>mode==='missing'?null:mode==='broken'?'{not json':deployed?[news(1,'새것')]:[]});
  await baseline(page);
  await deploy(page,current+1);await visible(page);
  await expect(page.locator('#versionNotice')).toBeVisible();
  await expect(status(page)).toHaveText('새 버전이 있어요');
});

const phoneLike=width=>width<=760;
const accountPanel=(page,width)=>page.locator(phoneLike(width)?'#mobileMenu':'#sidebarAccountPanel');
async function openUpdates(page,width){
  await page.locator('#appView>.app-topline [data-account-open]:visible,#mobileMenuTab:visible').click();
  const panel=accountPanel(page,width);
  await expect(panel).toBeVisible();
  return panel;
}

// 계정 메뉴: [내 프로필] 바로 아래 [업데이트 기록](오른쪽에 지금 판 이름) → 누르면 기록 화면, 뒤로가기 = 이전 화면. 하단 탭은 만들지 않는다.
for(const width of [1440,412])screenTest(`계정 메뉴 [내 프로필] 아래 [업데이트 기록]이 기록 화면을 열고 뒤로가기로 돌아온다 (${width}px)`,async({page})=>{
  test.setTimeout(60000);
  // 목록 끝 [이전 기록 더 보기]가 화면에 들어오면 저절로 더 그리므로, 첫 20개를 확인하도록 낮은 창으로 연다.
  await page.setViewportSize({width,height:500});
  const notes=Array.from({length:23},(_,i)=>note(`10/${30-Math.floor(i/3)}-${23-i}`,[`바뀐 점 ${i+1}`],i===0?['메뉴 → 계정 → 업데이트 기록 열어 보기']:[]));
  await boot(page,{view:'calendar',notes:()=>list(notes)});
  await expect(page.locator('#calendarView')).toBeVisible();
  await expect(page.locator('#updatesView')).toHaveCount(0);
  const panel=await openUpdates(page,width);
  const rows=panel.locator(phoneLike(width)?'#mobileAccountGroup button':'button');
  const names=await rows.evaluateAll(list=>list.map(b=>(b.querySelector('.account-action-name')||b).textContent.trim()));
  expect(names).toEqual(['내 프로필','업데이트 소식','앱 정보','앱 다운로드','메뉴 수정','화면 색','잠금','의견 보내기','업데이트 기록','가입자 현황','받은 의견','로그아웃']);
  const entry=panel.locator('[data-updates-open]');
  // 사용자 11/23: 메뉴 줄은 '업데이트 기록' 이름만(옆 '현재 판' 글자 없음).
  await expect(entry).toHaveText('업데이트 기록');
  await expect(entry.locator('[data-account-ver]')).toHaveCount(0);
  await page.screenshot({path:`test-results/account-updates-menu-${width}.png`});
  await entry.click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#updatesView')).toBeVisible({timeout:15000});
  await expect(page.locator('#calendarView')).toBeHidden();
  await expect(page).toHaveURL(/view=updates/);
  // 하단 탭에는 업데이트 기록이 없다.
  await expect(page.locator('.mobile-tabs [data-view="updates"]')).toHaveCount(0);
  const view=page.locator('#updatesView'),list20=view.locator('.rn-note');
  await expect(list20).toHaveCount(20);
  await expect(list20.first()).toHaveAttribute('open','');
  await expect(list20.first().locator('.rn-now')).toHaveText('지금');
  await expect(list20.first().locator('.rn-check')).toContainText('확인할 것');
  await expect(view).not.toContainText('폰에서 볼 것');
  await expect(list20.nth(1)).not.toHaveAttribute('open','');
  await expect(list20.nth(1).locator('.rn-one')).toHaveText('바뀐 점 2');
  await list20.nth(1).locator('summary').focus();await page.keyboard.press('Enter');
  await expect(list20.nth(1)).toHaveAttribute('open','');
  // UI-업데이트기록찾기: 아래로 내려 [이전 기록 더 보기]가 보이면 다음 기록을 더 그린다.
  await view.getByRole('button',{name:'이전 기록 더 보기'}).scrollIntoViewIfNeeded();
  await expect(list20).toHaveCount(23);
  await expect(view.getByRole('button',{name:'이전 기록 더 보기'})).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  await page.screenshot({path:`test-results/updates-view-${width}.png`,fullPage:true});
  // 새로고침해도 기록 화면 그대로
  await page.reload();
  await expect(page.locator('#updatesView')).toBeVisible({timeout:20000});
  await expect(page.locator('#updatesView .rn-note').first()).toBeVisible();
  // 뒤로가기 = 이전 화면
  await page.goBack();
  await expect(page.locator('#calendarView')).toBeVisible();
  await expect(page.locator('#updatesView')).toBeHidden();
  await expect(page).toHaveURL(/view=calendar/);
});

// UPDATE-기록숨김(2026-11-28 사용자 결정): 운영자도 계정 메뉴에 [업데이트 기록] 줄이 없고, 옛 주소 ?view=updates·go('updates')는 홈을 연다.
// 메뉴 구성은 처음 연 때와 서버 답(운영자 줄) 뒤가 같다(줄이 늦게 생기거나 빠지지 않음). [업데이트 소식]은 그대로.
for(const width of [1280,412])test(`운영자: 계정 메뉴에 [업데이트 기록] 줄 없음, 옛 주소는 홈 (${width}px)`,async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width,height:900});
  await boot(page,{view:'calendar',notes:()=>list([note('10/30-1',['개발 기록'])])});
  await expect(page.locator('#calendarView')).toBeVisible();
  const panel=await openUpdates(page,width);
  const rows=panel.locator(phoneLike(width)?'#mobileAccountGroup button':'button');
  const names=()=>rows.evaluateAll(list=>list.filter(b=>!b.hidden&&b.offsetParent!==null).map(b=>(b.querySelector('.account-action-name')||b).textContent.trim()));
  // UIU3(요청 3638 ① B) → MENU-폰막대②: 운영자 줄 등 설정 줄은 설정 화면 — 계정 메뉴는 PC·폰 같은 줄 내 프로필·설정·업데이트·잠금(로그아웃은 내 프로필 맨 아래).
  const want=['내 프로필','설정','업데이트','앱 다운로드'];
  await expect.poll(names).toEqual(want);
  await page.waitForTimeout(800);
  expect(await names()).toEqual(want);
  await expect(page.locator('[data-updates-open]')).toHaveCount(0);
  expect(await panel.innerText()).not.toContain('업데이트 기록');
  await page.screenshot({path:`test-results/account-no-updates-${width}.png`});
  await page.keyboard.press('Escape');
  await page.goto(origin+'/app/?view=updates');
  await expect(page.locator('#homeView')).toBeVisible({timeout:15000});
  await expect(page).not.toHaveURL(/view=updates/);
  await expect(page.locator('#updatesView')).toHaveCount(0);
  await page.evaluate(()=>window.KPTURouter.go('updates'));
  await expect(page.locator('#homeView')).toBeVisible();
  await expect(page.locator('#updatesView')).toHaveCount(0);
});

// 같은 기록 두 곳 금지: 내 프로필에는 업데이트 기록 칸이 없다.
for(const width of [1440,412])test(`내 프로필에 업데이트 기록 칸이 없다 (${width}px)`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await boot(page,{view:'profile',notes:()=>list([note('10/30-1',['바뀐 점'])])});
  await expect(page.locator('#profileView')).toBeVisible({timeout:15000});
  await expect(page.locator('#psStatusPanel')).toBeAttached();
  await expect(page.locator('#psReleaseNotes')).toHaveCount(0);
  await expect(page.locator('#profileView')).not.toContainText('업데이트 기록');
});

screenTest('기록을 못 읽으면 기록 화면에 실패 한 줄과 [다시], 메뉴의 판 이름은 비운 채',async({page})=>{
  let fail=true;
  await boot(page,{view:'calendar',notes:()=>fail?null:list([note('10/30-2',['고친 점'])])});
  const panel=await openUpdates(page,1280);
  await expect(panel.locator('[data-updates-open]')).toHaveText('업데이트 기록');
  await panel.locator('[data-updates-open]').click();
  await expect(page.locator('#updatesView [data-wait-fail]')).toBeVisible({timeout:15000});
  fail=false;
  await page.locator('#updatesView [data-rn-retry]').click();
  await expect(page.locator('#updatesView .rn-note')).toHaveCount(1);
});

// UI-업데이트기록줄바꿈(요청 10/29 08:13): 긴 줄도 자르지 않고 접는다. 폰은 버전·날짜 한 줄, 바뀐 것은 그 아래.
for(const width of [412,884,1440])screenTest(`업데이트 기록 긴 줄이 폰 폭을 넘지 않고 다음 줄로 접힌다 (${width}px)`,async({page})=>{
  await page.setViewportSize({width,height:900});
  const long='일정 창에서 색을 고르면 고른 색 그대로 보이고 그 위에 체크 표시만 더해져요. 다른 색으로 바뀌어 보이지 않아요.';
  const notes=[note('10/29-12',[long,long],['내 프로필 열어 참고 일정 색 하나 골라 보기']),note('10/29-11',['띄어쓰기없이아주길게이어진한줄도폰폭에서잘리지않고다음줄로접혀야해요'.repeat(2)+' '+long.slice(0,30)]),note('10/29-10',['짧은 줄'])];
  await boot(page,{view:'updates',notes:()=>list(notes)});
  const view=page.locator('#updatesView');
  await expect(view).toBeVisible({timeout:15000});
  const rows=view.locator('.rn-note');await expect(rows).toHaveCount(3);
  const head=rows.nth(1).locator('.rn-head');
  const geo=await head.evaluate(el=>{const box=el.getBoundingClientRect(),r=sel=>{const b=el.querySelector(sel).getBoundingClientRect();return {top:b.top,bottom:b.bottom,right:b.right}};const one=el.querySelector('.rn-one');return {box:{l:box.left,r:box.right},ver:r('.rn-ver'),date:r('.rn-date'),one:r('.rn-one'),oneScroll:one.scrollWidth<=one.clientWidth+1}});
  expect(Math.abs(geo.ver.top-geo.date.top)).toBeLessThanOrEqual(4);
  expect(geo.oneScroll).toBe(true);
  expect(geo.one.right).toBeLessThanOrEqual(geo.box.r+1);
  if(width<=700)expect(geo.one.top).toBeGreaterThanOrEqual(geo.ver.bottom-1);
  await expect(rows.nth(1).locator('.rn-one')).toHaveCSS('white-space','normal');
  for(const sel of ['.rn-changes li','.rn-check'])for(const el of await rows.first().locator(sel).all())expect(await el.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().right<=innerWidth)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  await page.screenshot({path:`test-results/release-notes-wrap-${width}.png`,fullPage:true});
});

screenTest('기록이 하나도 없으면 기록 화면은 없음 한 줄',async({page})=>{
  await boot(page,{view:'updates',notes:()=>list([])});
  await expect(page.locator('#updatesView [data-wait-empty]')).toHaveText('없음',{timeout:15000});
});

// UI-업데이트기록찾기(요청함 11/02): 치는 대로 이 화면 안에서만 거르고 낱말을 칠한다(서버 호출 없음).
// S71-31: 화면 안 찾기 칸은 없고 맨 위 칸 '업데이트 기록에서 찾기'가 겸한다(폰 390은 머리 줄 돋보기를 누르면 그 자리에서 칸이 열림).
for(const width of [390,1440])screenTest(`업데이트 기록 찾기(맨 위 칸): '사진'이면 관련 줄만 남고 칠해진다 (${width}px)`,async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width,height:900});
  const notes=[
    note('10/30-3',['노트 폴더가 생겼어요'],['노트 열어 보기']),
    {v:'10/29-2',date:'2026-10-29',changes:['사진 메뉴가 빨라졌어요','일정 색을 고를 수 있어요'],checks:['사진 탭 열어 보기']},
    {v:'9/12-1',date:'2026-09-12',changes:['Google 캘린더 일정이 보여요'],checks:[]},
    ...Array.from({length:30},(_,i)=>({v:`9/11-${30-i}`,date:'2026-09-11',changes:[`옛 변경 ${i+1}`],checks:[]}))
  ];
  await boot(page,{view:'updates',notes:()=>list(notes)});
  const view=page.locator('#updatesView'),rows=view.locator('.rn-note');
  await expect(view).toBeVisible({timeout:15000});
  await expect(rows.first()).toBeVisible({timeout:15000});
  // 화면 안 찾기 칸('낱말로 찾기')은 없다 — 맨 위 칸 하나
  await expect(view.locator('input')).toHaveCount(0);
  await expect(page.getByPlaceholder('낱말로 찾기')).toHaveCount(0);
  if(width<600){
    await expect(screenFindLocator(page)).toBeHidden();
    await expect(page.locator('.mobile-shell-header .sf-open')).toBeVisible();
  }
  const search=await screenFind(page);
  await expect(search).toHaveAttribute('placeholder','업데이트 기록에서 찾기');
  // 찾는 동안 서버로 가는 요청이 없다
  const sent=[];page.on('request',r=>{if(/search/i.test(r.url()))sent.push(r.url())});
  await search.fill('사진');
  await expect(rows).toHaveCount(1);
  const hit=rows.first();
  await expect(hit).toHaveAttribute('open','');
  await expect(hit.locator('.rn-ver')).toHaveText('10/29-2');
  await expect(hit.locator('.rn-changes li')).toHaveText(['사진 메뉴가 빨라졌어요']);
  await expect(hit.locator('.rn-check')).toContainText('사진 탭 열어 보기');
  await expect(hit.locator('mark.rn-mark').first()).toHaveText('사진');
  expect(await hit.locator('mark.rn-mark').count()).toBeGreaterThanOrEqual(2);
  await expect(view.locator('.rn-count')).toHaveText('찾은 기록 1개');
  // 낱말 여럿 = 모두 든 줄만, 날짜로도 찾는다
  await search.fill('사진 탭');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('.rn-changes')).toHaveCount(0);
  await search.fill('9/12');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('.rn-changes li')).toHaveText(['Google 캘린더 일정이 보여요']);
  await search.fill('일정');
  await expect(rows).toHaveCount(2);
  // 없는 낱말
  await search.fill('없는낱말');
  await expect(rows).toHaveCount(0);
  await expect(view.locator('.rn-count')).toHaveText('찾는 기록이 없어요');
  await expect(view.getByRole('button',{name:'이전 기록 더 보기'})).toBeHidden();
  expect(sent).toEqual([]);
  await page.screenshot({path:`test-results/release-notes-search-${width}.png`,fullPage:true});
  // 비우면 처음 그대로(20개부터, 맨 위 지금 판만 펼침, 칠하기 없음)
  await search.fill('');
  await expect(view.locator('.rn-count')).toBeHidden();
  await expect(view.locator('mark')).toHaveCount(0);
  expect(await rows.count()).toBeGreaterThanOrEqual(20);
  await expect(rows.first()).toHaveAttribute('open','');
  await expect(rows.nth(1)).not.toHaveAttribute('open','');
  // 글자는 실행되지 않는다(검색어를 꺾쇠로 넣어도 글자로만)
  await search.fill('<img src=x onerror="window.__pwned=1">');
  await expect(rows).toHaveCount(0);
  expect(await page.evaluate(()=>window.__pwned)).toBeUndefined();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

// UPDATE-운영자전용기록업데이트소식 PR1: 운영자가 아닌 이용자는 개발 기록을 어디서도 못 본다.
for(const width of [1280,412])test(`이용자: 메뉴에 업데이트 기록 줄 없음, 새 판 안내 창 없음, 옛 주소는 홈 (${width}px)`,async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width,height:900});
  await boot(page,{view:'calendar',operator:false,notes:()=>list([note('10/30-1',['개발 기록'])])});
  const panel=await openUpdates(page,width);
  await expect(panel.locator('[data-updates-open]')).toBeHidden();
  expect(await panel.innerText()).not.toContain('업데이트 기록');
  await page.keyboard.press('Escape');
  await baseline(page);
  await deploy(page,current+1);await visible(page);
  await page.waitForTimeout(1500);
  await expect(page.locator('#versionNotice')).toHaveCount(0);
  // UPDATE-기록숨김: 옛 주소로 들어와도 홈(기록 화면은 만들지도 않는다). 다시 켜면 '운영자만 볼 수 있어요' 한 줄이 이 자리 기대값이다.
  await page.goto(origin+'/app/?view=updates');
  await expect(page.locator('#homeView')).toBeVisible({timeout:15000});
  await expect(page).not.toHaveURL(/view=updates/);
  await expect(page.locator('#updatesView')).toHaveCount(0);
  expect(state.reads).toBe(0);
  expect(state.newsReads).toEqual([]);
  expect(state.publicFile||0).toBe(0);
});
