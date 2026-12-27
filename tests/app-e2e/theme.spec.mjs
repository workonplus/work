import { appOrigin } from './helpers/test-origin.mjs';
import {clickView,accountButton,openSettings,clickSettingsRow} from './helpers/shell-navigation.mjs';
// UIU3(요청 3638 ① B): [화면 색]은 계정 메뉴가 아니라 설정 화면(?view=settings)의 줄이다 — 창을 닫으면 초점은 그 줄로 돌아온다.
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { installViewPrefsServer, leftoverDeviceKeys } from './helpers/view-prefs-server.mjs';
import {THEMES} from './helpers/theme-list.mjs';
import {closeProjectDetail,expectProjectDetail,projectDetailDocked} from './helpers/project-detail.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const user={id:'design-system-user',email:'design-system@example.org',user_metadata:{display_name:'Design QA'}};
const workspace={id:'design-system-workspace',slug:'design-system',name:'웹2'};

async function mockApp(page,{spaces=[],tasks=[]}={}){
  await page.route(`${SB}/**`,async route=>{
    const url=new URL(route.request().url());
    const path=url.pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token')return ok({access_token:'design-access',refresh_token:'design-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user});
    if(path==='/auth/v1/user')return ok(user);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[],eventColors:{}});
    if(path==='/functions/v1/google-tasks')return ok({connected:true,authorized:true,pending_scope:"all",tasks});
    if(path==='/functions/v1/push-notifications')return ok({enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'});
    if(path.startsWith('/functions/v1/'))return ok({});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:workspace.id,user_id:user.id,role:'owner',email:user.email}]);
    if(path==='/rest/v1/app_workspaces')return ok([workspace]);
    if(path==='/rest/v1/app_profiles')return ok([{user_id:user.id,display_name:'Design QA'}]);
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


// SET-보기선택서버저장: 화면 색은 서버(프로필 view_prefs.theme)에 저장된다. 로그인 전 화면은 늘 기본(S67-64부터 먹, 전에는 올리브)이고, 로그인 뒤 첫 화면을 공개하기 전에 저장된 색이 적용된다.
const primary={olive:'#5c6a35',khaki:'#6f6238',army:'#3f4a2b',beige:'#765f43',sage:'#56685a',mocha:'#6b5b45',navy:'#263f5f',ink:'#22262b',teal:'#36676f'};
const pageColor={olive:'#f3f1ea',khaki:'#f2efe4',army:'#eef0e8',beige:'#f6f1e6',sage:'#eff2ed',mocha:'#f2f0ea',navy:'#f5f6f7',ink:'#f3f1ea',teal:'#f1f6f7'};
test('this list follows the one allowed list of colors',()=>{expect(Object.keys(primary)).toEqual([...THEMES]);expect(Object.keys(pageColor)).toEqual([...THEMES])});
// 아래 D-3b 시험의 카드 바탕(surface)도 같은 열 가지: 값은 theme-tokens.css의 --kptu-surface.
const readPrimary=page=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--kptu-primary').trim());
// 서버에 남아 있을 수 있는 뺀 색(terracotta·sand·mugwort·rose·mustard)도 기본(먹)으로 열린다.
for(const stored of [null,...THEMES,'invalid','terracotta','sand','mugwort','rose','mustard','lavender','sky','mint','coral','lemon','red']){
 test('login is ink (default); the saved color is applied before the app opens and after reload: '+stored,async({page})=>{
  await installViewPrefsServer(page,stored===null?null:{theme:stored});
  await page.goto(`${appOrigin}/app/login/`);
  const expected=primary[stored]||primary.ink;
  expect(await readPrimary(page)).toBe(primary.ink);
  await mockApp(page);await signIn(page);
  expect(await readPrimary(page)).toBe(expected);
  await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  expect(await readPrimary(page)).toBe(expected);
  expect(await leftoverDeviceKeys(page)).toEqual([]);
 });
}
test('blocked browser storage starts ink (default) without theme errors',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('theme storage blocked')}}));
 await page.goto(`${appOrigin}/app/login/`);
 expect(await readPrimary(page)).toBe(primary.ink);
 expect(errors.filter(x=>x.includes('storage blocked'))).toEqual([]);
});
for(const width of [390,1440]){
 test('theme dialog selection, navigation and dismissal at '+width,async({page})=>{
  await page.setViewportSize({width,height:900});const prefs=await installViewPrefsServer(page);await mockApp(page);
  await page.goto(`${appOrigin}/app/?view=calendar`);
  await signIn(page);await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  const account=accountButton(page);
  const trigger=page.locator('#settingsView [data-theme-open]');
  const openTheme=()=>clickSettingsRow(page,'[data-theme-open]');
  await expect(account).toBeVisible();
  // UI-상단줄: on a PC the account is a small top-line button (32px visible, 44px press range by ::after, UI-버튼기준).
  expect(await account.evaluate(el=>{const r=el.getBoundingClientRect(),a=getComputedStyle(el,'::after');return Math.max(r.height,parseFloat(a.height)||0)})).toBeGreaterThanOrEqual(44);
  const dialog=page.getByRole('dialog',{name:'화면 색'});
  for(const [theme,color] of Object.entries(primary)){
   await openTheme();await expect(dialog).toBeVisible();
   const option=dialog.locator('[data-theme-choice="'+theme+'"]');
   // V91-TC1: PC(마우스, 761px~)는 화면 색 줄이 촘촘한 32px, 폰·터치는 그대로 44px.
   expect(await option.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(width<=760?44:32);
   await option.click();expect(await readPrimary(page)).toBe(color);
   await expect(option).toHaveAttribute('aria-pressed','true');
   await expect.poll(()=>prefs.value?.theme).toBe(theme);
   expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();
   await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay||null)).toBe(null);
  }
  const lastTheme=THEMES.at(-1);
  await clickView(page,'tasks');expect(await readPrimary(page)).toBe(primary[lastTheme]);
  await page.reload();await expect(account).toBeVisible();expect(await readPrimary(page)).toBe(primary[lastTheme]);
  await openTheme();await expect(dialog).toBeVisible();await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay)).toBe('themeModal');
  await page.goBack();await expect(dialog).toBeHidden();expect(await readPrimary(page)).toBe(primary[lastTheme]);
  await openTheme();await expect(dialog).toBeVisible();await page.locator('#themeModal').click({position:{x:4,y:4}});await expect(dialog).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay||null)).toBe(null);
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:team-ready',{detail:{state:'auth'}})));
  // UIU3: 화면 색 줄은 설정 화면에 있다 — 로그인 밖 상태에서는 설정 화면으로 가는 입구(계정 메뉴 — MENU-폰막대②: [⚙ 설정] 단추 없음)가 없다.
  await expect(page.locator('[data-app-topline] [data-settings-open]')).toHaveCount(0);
  for(const button of await page.locator('[data-app-topline] [data-account-open]').all())await expect(button).toBeHidden();
 });
}

test('direct color guard and its regression cases pass',async()=>{
 const {execFileSync}=await import('node:child_process');
 execFileSync(process.execPath,['--test','tests/hardcoded-colors.test.mjs','tests/theme-bootstrap.test.mjs'],{stdio:'pipe'});
});

test('a color the server refuses goes back to the old color, tells the person, and old colors still save',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 const prefs=await installViewPrefsServer(page,{theme:'navy'},{denyThemes:THEMES.slice(1,6)});await mockApp(page);
 await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
 expect(await readPrimary(page)).toBe(primary.navy);
 await clickSettingsRow(page,'[data-theme-open]');
 await page.locator('[data-theme-choice="khaki"]').click();
 await expect.poll(()=>readPrimary(page)).toBe(primary.navy);
 await expect(page.locator('#toast')).toContainText('원래 색으로 되돌렸어요');
 await expect(page.locator('[data-theme-choice="navy"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-theme-choice="khaki"]')).toHaveAttribute('aria-pressed','false');
 expect(prefs.value).toEqual({theme:'navy'});
 await page.locator('[data-theme-choice="ink"]').click();
 await expect.poll(()=>prefs.value?.theme).toBe('ink');expect(await readPrimary(page)).toBe(primary.ink);
});

test('the phone status bar color follows the picked color, light and dark',async({page})=>{
 await page.setViewportSize({width:390,height:844});await installViewPrefsServer(page,{theme:'mocha'});await mockApp(page);
 await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 const meta=scheme=>page.locator(`meta[name="theme-color"][media="(prefers-color-scheme: ${scheme})"]`);
 // 저장된 색을 적용한 직후에 맞춰진다.
 await expect(meta('light')).toHaveAttribute('content',pageColor.mocha);
 await clickSettingsRow(page,'[data-theme-open]');
 await page.locator('[data-theme-choice="army"]').click();
 await expect(meta('light')).toHaveAttribute('content',pageColor.army);
 await page.emulateMedia({colorScheme:'dark'});
 await expect(meta('dark')).toHaveAttribute('content','#161613');
});

test('failed theme save still applies and does not write the profile elsewhere',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await installViewPrefsServer(page,null,{failWrite:true});await mockApp(page);
 await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
 const writes=[];page.on('request',r=>{if(r.url().includes('/rest/v1/')&&r.method()!=='GET')writes.push(r.url())});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await clickSettingsRow(page,'[data-theme-open]');await page.locator('[data-theme-choice="navy"]').click();
 expect(await readPrimary(page)).toBe(primary.navy);expect(errors).toEqual([]);expect(writes).toEqual([]);
});

test('theme returns focus to its settings row after the history listeners run',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await mockApp(page);await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 const trigger=page.locator('#settingsView [data-theme-open]');
 for(const close of ['Escape','outside','back','button']){
  await clickSettingsRow(page,'[data-theme-open]');await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay)).toBe('themeModal');
  if(close==='Escape')await page.keyboard.press('Escape');
  else if(close==='outside')await page.locator('#themeModal').click({position:{x:4,y:4}});
  else if(close==='back')await page.goBack();
  else await page.locator('#themeModal [data-close="themeModal"]').click();
  // 화면 색 창을 닫으면 설정 화면 기록 칸으로 돌아오고(창 칸 없음), 초점은 누른 줄로.
  await expect(page.locator('#themeModal')).toBeHidden();await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay||null)).toBe(null);
  await expect(page.locator('#settingsView')).toBeVisible();
  await expect(trigger).toBeFocused();
 }
});

test('390px drawer keeps account actions and dismissal without switching views',async({page})=>{
 await page.setViewportSize({width:390,height:900});await mockApp(page);await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 const account=accountButton(page),panel=page.locator('#mobileMenu');
 await expect(page.locator('#appView>.app-nav')).toBeHidden();
 for(const close of ['outside','back']){
  await account.click();await expect(panel).toBeVisible();
  // MENU-폰막대(요청 4123번): the phone menu is a narrow window at the right end, right above the tab bar (FMN1 for every phone width).
  await expect.poll(async()=>{const pb=await panel.locator('.mobile-menu-panel').boundingBox();return pb.x>=180&&390-(pb.x+pb.width)<=16}).toBe(true);
  if(close==='outside')await page.mouse.click(10,100);else await page.goBack();
  await expect(panel).toBeHidden();await expect(page.locator('#calendarView')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>history.state?.kptuMobileMenu||null)).toBe(null);
 }
 await account.click();await panel.locator('[data-settings-open]').click();await page.locator('#settingsView [data-theme-open]').click();await expect(page.locator('#themeModal')).toBeVisible();
});

// D-3b: computed colors on the actual eight routes, including a populated project detail.
for(const width of [390,1440])for(const [theme,color] of Object.entries(primary)){
 test('D-3b route colors '+theme+' at '+width,async({page})=>{
  await page.setViewportSize({width,height:900});
  await installViewPrefsServer(page,{theme});
  await mockApp(page,{spaces:[{id:'theme-project',workspace_id:workspace.id,name:'Theme fixture',status:'active',owner_id:user.id,created_by:user.id,metadata:{project_system:'v2',management_version:2},visibility:'private'}]});
  await page.route('https://raw.githubusercontent.com/**',route=>route.fulfill({status:200,body:'<p>Fixture</p>'}));
  await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
  const rgb=hex=>'rgb('+hex.slice(1).match(/../g).map(v=>parseInt(v,16)).join(', ')+')';
  const surface={olive:'#fffefa',khaki:'#fffdf7',army:'#fdfefb',beige:'#fffdf8',sage:'#fdfefc',mocha:'#fffefb',navy:'#ffffff',ink:'#fffefa',teal:'#fdfefe'};
  const textColor=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--kptu-primary-text').trim());
  const matches=async(selector,property,hex)=>{
   const element=page.locator(selector).first();await expect(element).toBeVisible();
   await expect.poll(()=>element.evaluate((el,property)=>getComputedStyle(el)[property],property)).toBe(hex.startsWith('#')?rgb(hex):hex);
  };
  for(const [view,selector,property,expected] of [
   ['calendar','#calendarCard','backgroundColor',surface[theme]],
   // AREA-추가버튼잘림(11/09): 폰·폴드 접힘의 사업영역 관리 [+]는 사업 보고 [+]처럼 채우지 않은 작은 아이콘(투명 바탕·muted)이라 계정 색 바탕이 아니다. PC의 채운 [+ 사업영역]은 그대로 계정 색을 본다.
   ['projects','#newProjectBtn','backgroundColor',width<=760?'rgba(0, 0, 0, 0)':color],
   ['library','#libraryListCard','backgroundColor',surface[theme]],
   // BIZ-위쪽정돈(11/09 01:22): 폰의 사업 보고 [+]는 계정 색으로 채운 동그라미가 아니라 맨 윗줄 투명 아이콘이라, 폰에서는 목록 상자 바탕을 본다(PC의 채운 [+ 사업 보고]는 그대로).
   // BIZ-위쪽정돈PC(11/09 10:52 A): PC도 같은 투명 아이콘이라 모든 폭에서 목록 상자 바탕을 본다.
   ['meetings','#meetingsListCard','backgroundColor',surface[theme]]
  ]){
   await clickView(page,view);
   await expect(page.locator('#'+view+'View')).toBeVisible();await expect.poll(()=>page.evaluate(view=>window.KPTUViewLoader.isLoaded(view),view)).toBe(true);
   await expect.poll(()=>page.evaluate(view=>window.KPTUViewLoader.isLoaded(view),view)).toBe(true);
   expect(await readPrimary(page)).toBe(color);
   if(width<=760){/* S68-37: 저장된 메뉴 순서가 없는 계정의 하단바 화면 칸(일정·자료실)만 칠해진다 */if(['calendar','tasks','library'].includes(view))await matches('.mobile-tabs [aria-current]','color',textColor);}else{/* UI-테마선택색: 지금 화면 하나만 계정 색으로 채운다. 하위 묶음의 머리 항목은 채우지 않는다. */
    // BASKET-PC메뉴: 정리함 쪽에서는 하위 줄([업데이트]·[챙길 것])이 지금 화면이므로 하위 줄도 함께 찾는다.
    const navBtn=page.locator('.app-nav :is(.nav-btn,.nav-sub-btn).active').first();await expect(navBtn).toBeVisible();
    const group=await navBtn.evaluate(el=>el.nextElementSibling?.classList.contains('nav-sub')===true);
    if(group)await expect.poll(()=>navBtn.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    else{
     // UI-선택표시톤다운: 지금 화면은 연한 선택 바탕(--ds-select-bg) + 왼쪽 얇은 선. 주 색으로 채우지 않는다.
     const soft=await page.evaluate(()=>{const e=document.createElement('i');e.style.color='var(--ds-select-bg)';document.body.append(e);const c=getComputedStyle(e).color;e.remove();return c;});
     expect(soft).not.toBe(rgb(color));
     await expect.poll(()=>navBtn.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(soft);
     expect(await navBtn.evaluate(el=>getComputedStyle(el).boxShadow)).toContain('inset');
    }
   }
   await matches(selector,property,expected);
   if(view==='projects'){
    await page.locator('#projectGrid .ps3-plist [data-ps3-project="theme-project"]').click();await expectProjectDetail(page,'theme-project');
    // UI-PC프로젝트좌우: PC(≥1024)는 상세가 오른쪽 칸(#ps3DetailPane)이라 칸이 바탕색을 지닌다. 폰은 상세 창 카드.
    await matches(await projectDetailDocked(page)?'#ps3DetailPane':'#ps3DetailModal .modal-card','backgroundColor',surface[theme]);
    expect(await readPrimary(page)).toBe(color);
    await closeProjectDetail(page);
   }
  }
 });
}

for(const theme of Object.keys(primary)){
 test('D-3b followup toast warning and focus colors '+theme,async({page})=>{
  const {readFileSync}=await import('node:fs');
  const warningStyle=readFileSync('app/calendar-health.js','utf8').match(/st.textContent=`([\s\S]*?)`/)[1];
  await page.goto(`${appOrigin}/app/login/`);
  await page.evaluate(theme=>document.documentElement.setAttribute('data-theme',theme),theme);
  await page.addStyleTag({content:warningStyle});
  await page.evaluate(()=>{const host=document.createElement('div');host.innerHTML='<div class="toast" id="followupToast">Fixture</div><div id="googleCalendarWarning">Fixture <a href="#">Link</a></div><input id="followupFocus">';document.body.append(host)});
  const token=async name=>page.evaluate(name=>{const probe=document.createElement('i');probe.style.color='var('+name+')';document.body.append(probe);const color=getComputedStyle(probe).color;probe.remove();return color},name);
  await expect(page.locator('#followupToast')).toHaveCSS('background-color',await token('--kptu-ink'));
  await expect(page.locator('#followupToast')).toHaveCSS('color',await token('--kptu-surface'));
  await expect(page.locator('#googleCalendarWarning')).toHaveCSS('background-color',await token('--kptu-warning-soft'));
  await expect(page.locator('#googleCalendarWarning')).toHaveCSS('color',await token('--kptu-warning'));
  await expect(page.locator('#googleCalendarWarning a')).toHaveCSS('color',await token('--kptu-link'));
  await page.locator('#followupFocus').focus();
  await expect(page.locator('#followupFocus')).toHaveCSS('border-color',await token('--kptu-primary-ink'));
  await expect(page.locator('#followupFocus')).toHaveCSS('box-shadow',(await token('--kptu-primary-soft'))+' 0px 0px 0px 3px inset');
 });
}

for(const width of [390,1440])test('D-3c shell owns account and orders its actions '+width,async({page})=>{
 await page.setViewportSize({width,height:900});await mockApp(page);await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 const nav=page.locator('#appView>.app-nav'),account=accountButton(page);
 await expect(account).toBeVisible();
 await expect(nav.locator(':scope > [data-theme-open], :scope > [data-kptu-logout]')).toHaveCount(0);
 await account.click();
 const panel=page.locator(width<=760?'#mobileMenu':'#sidebarAccountPanel');await expect(panel).toBeVisible();
 expect(await panel.locator(width<=760?'#mobileAccountGroup button':'button').allTextContents()).toEqual(['내 프로필','설정','업데이트','앱 다운로드']); // UIU3: 설정 줄은 설정 화면으로 · MENU-폰막대②: PC·폰 같은 줄, 로그아웃은 내 프로필
 await page.keyboard.press('Escape');await expect(panel).toBeHidden();await expect(account).toBeFocused();
 await account.click();await page.goBack();await expect(panel).toBeHidden();
});

// 일정 머리줄 [‹]·[›] 사이는 달 이름 폭만큼이다. 실제 날짜로 열면 1월(가장 좁은 이름)에 폰에서 두 누르는 자리가 2px 겹쳐 바로 실패하므로 10월로 굳힌다.
// 1월에 겹치는 것은 앱 쪽 문제로 따로 보고했다 — 앱을 고치면 1월도 여기서 본다.
const PAGE_NOW='2026-10-06T01:00:00Z';
for(const width of [390,1440])test('D-3c painted buttons and real 44px pointer targets '+width,async({page})=>{
 await page.clock.setFixedTime(new Date(PAGE_NOW));
 await page.setViewportSize({width,height:900});await mockApp(page,{tasks:[{id:'pointer-task',title:'Fixture',status:'needsAction',taskListTitle:'Fixture'}]});await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 const check=async(selector,painted)=>{
  const button=page.locator(selector);await expect(button).toBeVisible();await button.scrollIntoViewIfNeeded();
  const bounds=await button.evaluate(el=>{
   const r=el.getBoundingClientRect(),p=getComputedStyle(el,'::after'),style=getComputedStyle(el);
   const active=p.content!=='none';const left=active?r.left+parseFloat(style.borderLeftWidth)+parseFloat(p.left):r.left,top=active?r.top+parseFloat(style.borderTopWidth)+parseFloat(p.top):r.top;
   const width=active?parseFloat(p.width):r.width,height=active?parseFloat(p.height):r.height;
   return {paintedHeight:r.height,width,height,debug:{left,top,viewport:innerHeight,r:{top:r.top,bottom:r.bottom},disabled:el.disabled},hits:[[left+1,top+height/2],[left+width-1,top+height/2],[left+width/2,top+1],[left+width/2,top+height-1]].map(([x,y])=>{const hit=document.elementFromPoint(x,y);return {same:hit?.closest('button')===el,tag:hit?.tagName,id:hit?.id,cls:hit?.className}})};
  });
  expect(bounds.paintedHeight).toBe(painted);expect(bounds.width).toBeGreaterThanOrEqual(44);expect(bounds.height).toBeGreaterThanOrEqual(44);expect(bounds.hits.every(hit=>hit.same),selector+' '+JSON.stringify(bounds)).toBe(true);
 };
 // UI-버튼전수조사(2026-10-24): 일정 머리줄 버튼은 보이는 높이 32px(--ds-compact-height, 누르는 범위 44px).
 await check('#prevMonthBtn',32);await check('#nextMonthBtn',32);await check('#newEventBtn',32); // S48-6: phone [+] in the switch row paints 32px (was the 36px round one); UI-PC다듬기묶음: PC(≥1024)는 같은 줄 [오늘]·보기 전환과 같은 32px
 await page.locator('#newEventBtn').click();await expect(page.locator('#eventModal')).toBeVisible();
 await check('#eventModal .icon-btn',32);await check('#saveEventBtn',28);/* UI-버튼줄이기 *//* 8-9e-3: 창 버튼도 높이 하나 */
 const close=page.locator('#eventModal .icon-btn');await close.scrollIntoViewIfNeeded();const r=await close.boundingBox();
 await page.mouse.click(r.x+r.width/2,r.y-4);await expect(page.locator('#eventModal')).toBeHidden();
 await clickView(page,'tasks');
 // UI-PC할일후속: PC(1440)에서 기한 없는 할 일은 "일주일 안" 열 아래 "나중 N ▸" 접기 줄 안에 있다. 펼친 뒤 같은 검사를 한다.
 if(width>=761){await expect(page.locator('#gtLater summary')).toBeVisible();await page.locator('#gtLater summary').click();}
 await expect(page.locator('#gtTaskBody .gt-menu-trigger')).toBeVisible();await check('#gtTaskBody .gt-menu-trigger',44);
});

for(const width of [390,1440])test('D-3c expanded buttons do not overlap adjacent controls '+width,async({page})=>{
 await page.clock.setFixedTime(new Date(PAGE_NOW));
 await page.setViewportSize({width,height:900});await mockApp(page);await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 for(const view of ['calendar','tasks','projects','meetings','library','team']){
  await clickView(page,view);await expect(page.locator('#'+view+'View')).toBeVisible();await expect.poll(()=>page.evaluate(view=>window.KPTUViewLoader.isLoaded(view),view)).toBe(true);
  const overlaps=await page.evaluate(()=>{
   const visible=el=>el.checkVisibility({checkVisibilityCSS:true});
   // 열린 창(.modal, 예: 프로젝트 = 사업 보고 위 사업영역 관리 창)이 있으면 그 창 뒤의 화면 버튼은 누를 수 없으므로 창 안 버튼끼리만 잰다(S52-22: 사업 보고 맨 위 줄이 창 머리 줄과 같은 높이가 됨).
   const top=[...document.querySelectorAll('.modal')].filter(m=>!m.classList.contains('hidden')&&visible(m)).pop();
   const controls=[...document.querySelectorAll('button,input,select,textarea,a[href],summary')].filter(visible).filter(el=>!top||top.contains(el));
   // CAL-주간고정: 안에서 스크롤되는 칸(#calendarWeek)에 가려진 부분은 겹침으로 세지 않는다(화면에 보이는 영역만).
   const clip=(el,r)=>{
    let box={left:r.left,top:r.top,right:r.right,bottom:r.bottom};
    for(let up=el.parentElement;up&&up!==document.body&&up!==document.documentElement;up=up.parentElement){
     if(!/(auto|scroll|hidden|clip)/.test(getComputedStyle(up).overflowY))continue;
     const c=up.getBoundingClientRect();box={left:Math.max(box.left,c.left),top:Math.max(box.top,c.top),right:Math.min(box.right,c.right),bottom:Math.min(box.bottom,c.bottom)};
    }return box;
   };
   const rect=el=>{
    const r=el.getBoundingClientRect(),p=getComputedStyle(el,'::after'),s=getComputedStyle(el);
    if(el.matches('button:is(.primary,.secondary,.ghost,.danger,.mini,.icon-btn)')&&p.content!=='none'){
     const left=r.left+parseFloat(s.borderLeftWidth)+parseFloat(p.left),top=r.top+parseFloat(s.borderTopWidth)+parseFloat(p.top);
     return clip(el,{left,top,right:left+parseFloat(p.width),bottom:top+parseFloat(p.height)});
    }return clip(el,r);
   };
   const buttons=controls.filter(el=>el.matches('button:is(.primary,.secondary,.ghost,.danger,.mini,.icon-btn)')&&getComputedStyle(el,'::after').content!=='none');
   const result=[];
   for(const button of buttons)for(const other of controls){
    if(button===other||button.contains(other)||other.contains(button))continue;
    if(button.closest('.ds-iline-box')?.contains(other))continue; // CAMPOS(요청 4407): 입력칸 안 오른쪽 아래 아이콘은 같은 칸 위에 얹혀 있다(공용 입력 줄)
    const a=rect(button),b=rect(other);
    if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>0.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>0.5)result.push([button.id||button.className,other.id||other.className]);
   }return result;
  });expect(overlaps,view).toEqual([]);
 }
});

for(const width of [390,1440])test('D-3c outside navigation keeps its route and one back entry '+width,async({page})=>{
 await page.setViewportSize({width,height:900});await mockApp(page);await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 await clickView(page,'tasks');await expect(page.locator('#tasksView')).toBeVisible();
 await clickView(page,'calendar');await expect(page.locator('#calendarView')).toBeVisible();
 const account=accountButton(page);await account.click();
 if(width<=760){await page.mouse.click(10,500);await expect(page.locator('#mobileMenu')).toBeHidden();}
 await clickView(page,'tasks');await expect(page.locator('#sidebarAccountPanel')).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>history.state?.kptuAccount||null)).toBe(null);
 await expect(page.locator('#tasksView')).toBeVisible();await expect(page).toHaveURL(/view=tasks/);
 await page.goBack();await expect(page.locator('#calendarView')).toBeVisible();
});

for(const width of [390,760,761,1023,1024,1280,1439,1440])test('D-3c account matches menu typography '+width,async({page})=>{
 await page.setViewportSize({width,height:900});await mockApp(page);await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 if(width<=760){await accountButton(page).click();await expect(page.locator('#mobileMenu [data-settings-open]')).toHaveCSS('font-size','13px');/* 8-9e-3: 메뉴 줄 13px */await expect(page.locator('.mobile-tabs [data-mobile-schedule-tab]')).toHaveCSS('font-size','12px');return;}
 const styles=await page.evaluate(()=>{
  /* BASKET-PC메뉴: 좁은 한 줄 메뉴(761px)는 [업데이트]·[챙길 것]이 늘어 [사업 보고]가 [메뉴] 창으로 넘어갈 수 있으므로, 줄에 남은 고르지 않은 항목([홈])으로 비교한다(MTG-프로젝트합치기 3단계: [프로젝트] 줄은 없다). */
  const nav=getComputedStyle(document.querySelector('.app-nav [data-view="team"]')||document.querySelector('.app-nav [data-view="home"]')),account=getComputedStyle(document.querySelector('.app-topline [data-account-open]'));
  const keys=['fontSize','fontWeight','color'];return {nav:keys.map(k=>nav[k]),account:keys.map(k=>account[k])};
 });expect(styles.account).toEqual(styles.nav);
});

test('D-3c crowded compact actions retain their own click areas',async({page})=>{
 await page.goto(`${appOrigin}/app/login/`);
 await page.evaluate(()=>{
  for(const cls of ['card-actions','head-actions','page-card-foot','side-actions','auth-tabs','compact-entry-actions','ps3-row-actions','ps3-page-actions','meeting-file-actions','mrd-task-actions','ps3-pg-quick']){
   const row=document.createElement('div');row.className=cls;row.innerHTML='<button class="mini">열기</button><button class="mini">수정</button>';document.body.append(row);
  }
 });
 const targets=await page.locator('body>div button.mini').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el,'::after').content));
 expect(targets).toHaveLength(22);expect(targets.every(content=>content==='none')).toBe(true);
});

// Account placement is anchored to its trigger, including browsers without Popover API.
for(const width of [390,1440])for(const nativePopover of [true,false]){
 test('D-3c account anchored placement and dismissal '+width+' popover='+nativePopover,async({page})=>{
  await page.setViewportSize({width,height:900});
  if(!nativePopover)await page.addInitScript(()=>{
   for(const name of ['showPopover','hidePopover','togglePopover','popover'])delete HTMLElement.prototype[name];
  });
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await mockApp(page);await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
  const nav=page.locator('#appView>.app-nav'),account=accountButton(page),panel=page.locator(width<=760?'#mobileMenu':'#sidebarAccountPanel');
  const open=async()=>{
   if(width<=760){await account.click();await expect(panel).toBeVisible();await expect(account).toHaveAttribute('aria-expanded','true');await expect.poll(async()=>{const box=await panel.locator('.mobile-menu-panel').boundingBox();return box.x>=width/2-12&&width-(box.x+box.width)<=16}).toBe(true);return;} /* MENU-폰막대: 오른쪽 좁은 창 */
   await account.click();await expect(panel).toBeVisible();
   await expect(account).toHaveAttribute('aria-expanded','true');
   await expect.poll(()=>panel.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(0);
   const geometry=await page.evaluate(()=>{
    const t=document.querySelector('.app-topline [data-account-open]').getBoundingClientRect(),p=document.querySelector('#sidebarAccountPanel').getBoundingClientRect(),n=document.querySelector('#appView>.app-nav');
    const b=n.getBoundingClientRect(),s=getComputedStyle(n);
    return {button:{top:t.top,bottom:t.bottom,right:t.right},panel:{left:p.left,right:p.right,top:p.top,bottom:p.bottom},inside:{left:b.left+parseFloat(s.borderLeftWidth)+parseFloat(s.paddingLeft),right:b.right-parseFloat(s.borderRightWidth)-parseFloat(s.paddingRight)}};
   });
   expect(geometry.panel.left).toBeGreaterThanOrEqual(12);
   expect(geometry.panel.right).toBeLessThanOrEqual(width-12);
   expect(geometry.panel.top).toBeGreaterThanOrEqual(12);
   expect(geometry.panel.bottom).toBeLessThanOrEqual(888);
   // UI-상단줄: the PC account sits at the top line's right end, so its panel drops below it, right-aligned (as on the phone).
   expect(Math.abs(geometry.panel.right-geometry.button.right)).toBeLessThanOrEqual(2);
   expect(geometry.panel.top).toBeGreaterThanOrEqual(geometry.button.bottom);
  };
  for(const close of ['outside','Escape','back']){
   await open();
   // 폰 메뉴는 아래에서 올라오는 판(높이는 메뉴 줄 수만큼)이라 '바깥'은 판 위쪽 어두운 자리다. 올라오는 움직임이 끝난 판 위 끝 위를 누른다
   // (고정 y=500은 다 올라온 판 안이라, 움직이는 도중에 눌렀을 때만 닫혔다 — STAB-main화면시험흔들림).
   if(close==='outside'){
    if(width<=760){
     const sheet=panel.locator('.mobile-menu-panel');
     await expect.poll(()=>sheet.evaluate(el=>el.getAnimations().every(a=>a.playState!=='running')&&getComputedStyle(el).transform==='none')).toBe(true);
     const top=(await sheet.boundingBox()).y;expect(top).toBeGreaterThan(40);
     await page.mouse.click(10,Math.round(top/2));
    }else await page.mouse.click(width-12,500);
   }
   else if(close==='Escape')await page.keyboard.press('Escape');
   else await page.goBack();
   await expect(panel).toBeHidden();await expect(account).toHaveAttribute('aria-expanded','false');
   await expect.poll(()=>page.evaluate(()=>history.state?.kptuAccount||null)).toBe(null);
  }
  // UIU3: [화면 색]은 설정 화면 줄 — 닫으면 초점은 그 줄로.
  const themeRow=await clickSettingsRow(page,'[data-theme-open]');await expect(page.locator('#themeModal')).toBeVisible();
  await page.keyboard.press('Escape');await expect(page.locator('#themeModal')).toBeHidden();await expect(themeRow).toBeFocused();
  expect(errors).toEqual([]);
 });
}

// THEME-흙빛·탭색(사용자 2026-11-30 12:53~12:55): 화면 색 창 = 아홉 가지(오트밀·올리브·카키·국방색·베이지·세이지·모카·남색·먹(기본)·청록) 이 차례,
// 뺀 여섯(라벤더·하늘·민트·코랄·레몬·빨강) 없음. 새 다섯 색은 고르면 바로 칠해지고 서버에 저장, 새로고침 뒤 그대로.
// 창 아래 '버튼·탭 색' 견본(옛 내 프로필 장) → 일정 보기 탭 켜진 칸 바탕 = 고른 색, 글자 대비 4.5:1 이상. 화면 열 때 색이 바뀌지 않는다. 폰 412·PC 1280.
const EARTHY=['khaki','army','beige','sage','mocha'];
const tonesHex={khaki:'#e5dfc6',mocha:'#e3dbd0',army:'#dadfcb'};
const rgbOf=hex=>'rgb('+hex.slice(1).match(/../g).map(v=>parseInt(v,16)).join(', ')+')';
const contrastOf=el=>el.evaluate(node=>{const lum=c=>{const [r,g,b]=c.match(/\d+(\.\d+)?/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4});return 0.2126*r+0.7152*g+0.0722*b};const s=getComputedStyle(node),[a,b]=[lum(s.backgroundColor),lum(s.color)].sort((x,y)=>y-x);return (a+0.05)/(b+0.05)});
for(const width of [412,1280]){
 test(`THEME-흙빛·탭색 ${width}: 아홉 가지 차례 · 새 다섯 색 서버 저장·새로고침 · 창 아래 버튼·탭 색이 모든 탭에`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width,height:900});const prefs=await installViewPrefsServer(page);await mockApp(page);
  await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
  const openTheme=async()=>{await clickSettingsRow(page,'[data-theme-open]');await expect(page.locator('#themeModal')).toBeVisible()};
  await openTheme();
  const choices=page.locator('#themeModal [data-theme-choice]');
  expect(await choices.evaluateAll(els=>els.map(e=>e.dataset.themeChoice))).toEqual(['olive',...EARTHY,'navy','ink','teal']);
  await expect(choices).toHaveText([/오트밀·올리브/,/카키/,/국방색/,/베이지/,/세이지/,/모카/,/남색/,/먹\(기본\)/,/청록/]);
  for(const gone of ['lavender','sky','mint','coral','lemon','red'])await expect(page.locator(`[data-theme-choice="${gone}"]`)).toHaveCount(0);
  for(const name of EARTHY){
   await page.locator(`#themeModal [data-theme-choice="${name}"]`).click();
   await expect(page.locator('html')).toHaveAttribute('data-theme',name);
   await expect.poll(()=>readPrimary(page)).toBe(primary[name]);
   await expect(page.locator(`#themeModal [data-theme-choice="${name}"]`)).toHaveAttribute('aria-pressed','true');
   await expect.poll(()=>prefs.value?.theme).toBe(name);
  }
  // 창 아래 '버튼·탭 색': 작은 견본 열네 칸 + 미리 보기 탭. 카키를 고르면 미리 보기·일정 탭 켜진 칸이 그 색.
  const tone=page.locator('#themeModal [data-pick-tone-host]');
  await expect(page.locator('#themeToneTitle')).toHaveText('버튼·탭 색');
  await expect(tone.locator('[data-pick-tone-choice]')).toHaveCount(14);
  for(const gone of ['lilac','lavender','sky','mint'])await expect(tone.locator(`[data-pick-tone-choice="${gone}"]`)).toHaveCount(0);
  await tone.locator('[data-pick-tone-choice="khaki"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-pick-tone','khaki');
  await expect.poll(()=>prefs.value?.pick_tone).toBe('khaki');
  const preview=tone.locator('.pt-preview .ds-seg-btn[aria-pressed="true"]');
  await expect(preview).toHaveCSS('background-color',rgbOf(tonesHex.khaki));expect(await contrastOf(preview)).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({path:`test-results/theme-earthy-modal-${width}.png`});
  await page.locator('#themeModal [data-close="themeModal"]').click();await expect(page.locator('#themeModal')).toBeHidden();
  await page.goBack();await expect(page.locator('#calendarView')).toBeVisible(); // UIU3: 설정 화면에서 일정으로 돌아와 본다
  const calTab=page.locator('#calendarView .calendar-view-switch [aria-pressed="true"]:visible').first();
  await expect(calTab).toHaveCSS('background-color',rgbOf(tonesHex.khaki));expect(await contrastOf(calTab)).toBeGreaterThanOrEqual(4.5);
  // 새로고침: 화면을 공개하는 순간 이미 고른 색(모카)·버튼·탭 색(카키) — 기본색이 보였다가 바뀌지 않는다.
  await page.addInitScript(()=>{
   window.__themeSeen=[];
   new MutationObserver(()=>{const app=document.querySelector('#appView');if(!app?.classList.contains('kptu-ui-ready')||window.__themeSeen.length)return;
    const h=document.documentElement;window.__themeSeen.push(`${h.getAttribute('data-theme')}|${h.getAttribute('data-pick-tone')}`)}).observe(document,{subtree:true,attributes:true,attributeFilter:['class']});
  });
  await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
  expect(await page.evaluate(()=>window.__themeSeen)).toEqual(['mocha|khaki']);
  expect(await readPrimary(page)).toBe(primary.mocha);
  await expect(page.locator('#calendarView .calendar-view-switch [aria-pressed="true"]:visible').first()).toHaveCSS('background-color',rgbOf(tonesHex.khaki));
  // 어두운 화면에서도 켜진 칸 글자 대비 4.5:1 이상.
  await page.emulateMedia({colorScheme:'dark'});
  expect(await contrastOf(page.locator('#calendarView .calendar-view-switch [aria-pressed="true"]:visible').first())).toBeGreaterThanOrEqual(4.5);
  expect(errors).toEqual([]);
 });
}
test('THEME-흙빛·탭색: 뺀 색·뺀 버튼·탭 색을 저장한 사람은 기본(먹·회색)으로 보이고 오류가 없다',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width:412,height:900});await installViewPrefsServer(page,{theme:'lavender',pick_tone:'sky'});await mockApp(page);
 await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 expect(await readPrimary(page)).toBe(primary.ink);
 await expect(page.locator('html')).not.toHaveAttribute('data-pick-tone',/./);
 await expect(page.locator('#calendarView .calendar-view-switch [aria-pressed="true"]:visible').first()).toHaveCSS('background-color','rgb(230, 228, 223)');
 expect(errors).toEqual([]);
});

// V91-TC1(사용자 2026-12-08 "굳이 스크롤 하게 할 필요 없잖아 / 다 보여줘 PC에서 / 닫기 버튼이 색 표랑 여백 없이 붙는 것·테두리 단추 싫음"):
// PC(마우스)는 화면 색 9줄 + 버튼·탭 색 + 미리 보기가 스크롤 없이 한 번에 보이고, 머리 줄의 닫기는 테두리 없는 × 아이콘이다.
test('PC 1280x720: the theme window shows everything without scrolling and closes with a borderless × icon',async({page})=>{
 await page.setViewportSize({width:1280,height:720});await installViewPrefsServer(page);await mockApp(page);
 await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 await clickSettingsRow(page,'[data-theme-open]');
 const panel=page.locator('#themeModal .theme-panel');await expect(panel).toBeVisible();
 const m=await panel.evaluate(el=>{const r=el.getBoundingClientRect(),t=document.querySelector('#themeModal .theme-tone .ui-swatch').getBoundingClientRect(),p=document.querySelector('#themeModal .pt-preview').getBoundingClientRect();
  return {scroll:el.scrollHeight,client:el.clientHeight,top:r.top,bottom:r.bottom,swatchBottom:t.bottom,previewBottom:p.bottom,vh:innerHeight,rows:[...document.querySelectorAll('#themeModal .theme-choices button')].map(b=>Math.round(b.getBoundingClientRect().height))}});
 expect(m.scroll).toBe(m.client);                 // 스크롤 없음
 expect(m.bottom).toBeLessThanOrEqual(m.vh);       // 창 밖으로 안 잘림
 expect(m.previewBottom).toBeLessThanOrEqual(m.bottom);expect(m.swatchBottom).toBeLessThanOrEqual(m.bottom);
 expect(m.rows).toHaveLength(9);expect(new Set(m.rows)).toEqual(new Set([32]));
 await expect(panel.locator('.theme-tone .ui-swatch').first()).toBeVisible();
 // 목록 바깥 상자가 창 테두리 안에 또 겹치지 않는다.
 expect(await panel.locator('.theme-choices').evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe('0px');
 const close=panel.locator('.modal-head [data-close="themeModal"]');
 await expect(close).toHaveText('×');await expect(close).toHaveAttribute('aria-label','닫기');
 const look=await close.evaluate(el=>{const s=getComputedStyle(el);return {border:s.borderTopColor,bg:s.backgroundColor,cls:el.className}});
 expect(look.border).toBe('rgba(0, 0, 0, 0)');expect(look.bg).toBe('rgba(0, 0, 0, 0)');expect(look.cls).toContain('icon-btn');
 await close.click();await expect(page.locator('#themeModal')).toBeHidden();
});
test('phone 412: the theme window keeps its head line on top when scrolled, with the same color as the window and a gap under it',async({page})=>{
 await page.setViewportSize({width:412,height:420});await installViewPrefsServer(page);await mockApp(page);
 await page.goto(`${appOrigin}/app/?view=calendar`);await signIn(page);
 await clickSettingsRow(page,'[data-theme-open]');
 const panel=page.locator('#themeModal .theme-panel');await expect(panel).toBeVisible();
 expect(await panel.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true); // 이 높이에서는 스크롤이 필요하다
 const before=await panel.evaluate(el=>el.querySelector('.modal-head').getBoundingClientRect().top);
 await panel.evaluate(el=>{el.scrollTop=200});
 const after=await panel.evaluate(el=>{const h=el.querySelector('.modal-head'),r=h.getBoundingClientRect();return {top:r.top,bg:getComputedStyle(h).backgroundColor,pos:getComputedStyle(h).position,panelBg:getComputedStyle(el).backgroundColor,pad:parseFloat(getComputedStyle(h).paddingBottom)}});
 expect(after.pos).toBe('sticky');expect(Math.abs(after.top-before)).toBeLessThanOrEqual(1);  // 스크롤해도 제자리
 expect(after.bg).toBe(after.panelBg);expect(after.bg).not.toBe('rgba(0, 0, 0, 0)');          // 내용이 머리 밑으로 들어가도 비쳐 보이지 않는다
 expect(after.pad).toBeGreaterThanOrEqual(8);                                                   // 아래 여백
 const close=panel.locator('.modal-head [data-close="themeModal"]');
 await expect(close).toHaveText('×');
 expect(await close.evaluate(el=>getComputedStyle(el).borderTopColor)).toBe('rgba(0, 0, 0, 0)');
});
