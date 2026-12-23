import { appOrigin } from './helpers/test-origin.mjs';
import {clickView,accountButton} from './helpers/shell-navigation.mjs';
import {test,expect} from '@playwright/test';
import { signInWithSession } from './helpers/session-login.mjs';

const BASE=appOrigin;
const APP=`${BASE}/app/`;
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const SESSION_KEY='kptu_collab_session_v1';
const privatePath=/\/(?:rest\/v1|functions\/v1)\//;

function trackSupabase(page){
  const calls={publicIndex:0,private:[],auth:[],featureModules:[],publicWorkspaceAssets:[]};
  page.on('request',request=>{
    const url=new URL(request.url());
    if(url.origin===BASE){
      if(/^\/app\/(?:team|app-router|capabilities|view-loader|public-workspace)\.js$/.test(url.pathname))calls.featureModules.push(url.pathname);
      if(/^\/app\/public-workspace(?:-extras)?\.(?:js|css)$/.test(url.pathname))calls.publicWorkspaceAssets.push(url.pathname);
    }
    if(url.origin!==SB)return;
    if(url.pathname==='/rest/v1/rpc/app_public_workspace_index')calls.publicIndex+=1;
    if(privatePath.test(url.pathname))calls.private.push(url.pathname);
    if(url.pathname.startsWith('/auth/v1/'))calls.auth.push(url.pathname);
  });
  return calls;
}

async function expectLoginOnly(page,target){
  await expect(page).toHaveURL(/\/app\/login\/?\?return=/,{timeout:10000});
  const url=new URL(page.url());
  expect(url.searchParams.get('return')).toBe(target);
  await expect(page.locator('.login-shell')).toBeVisible();
  await expect(page.locator('#googleLoginBtn')).toBeVisible();
  await expect(page.locator('#appView,.app-nav,.modal,#publicLoginBtn')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('공개 업무');
  await expect(page.locator('body')).not.toContainText('로그인 없이 공개 업무 보기');
}

async function mockSignedIn(page){
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token'&&url.searchParams.get('grant_type')==='password')return ok({access_token:'access',refresh_token:'refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:{id:'u1',email:'member@example.org',user_metadata:{display_name:'테스트 사용자'}}});
    if(path==='/auth/v1/token'&&url.searchParams.get('grant_type')==='refresh_token')return ok({access_token:'refreshed',refresh_token:'refresh-2',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:{id:'u1',email:'member@example.org'}});
    if(path==='/auth/v1/user')return ok({id:'u1',email:'member@example.org',user_metadata:{display_name:'테스트 사용자'}});
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/rest/v1/app_workspace_members'&&url.searchParams.has('user_id')){
      const id=url.searchParams.get('user_id').replace(/^eq\./,'');
      return ok([{workspace_id:'w1',role:'owner',user_id:id,workspace:{id:'w1',slug:'private',name:'웹2'}}]);
    }
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:'w1',role:'owner',user_id:'u1'}]);
    if(path==='/rest/v1/app_workspaces')return ok([{id:'w1',slug:'private',name:'웹2'}]);
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[]});
    if(path==='/functions/v1/google-tasks')return ok({connected:false,authorized:false,tasks:[]});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path.startsWith('/rest/v1/'))return ok([]);
    if(path.startsWith('/functions/v1/'))return ok({});
    return ok({});
  });
}

async function signIn(page,returnTo=APP){
  await page.goto(`${APP}login/?return=${encodeURIComponent(returnTo)}`);
  await signInWithSession(page,'member@example.org');
  await expect(page.locator('#appView')).toBeVisible({timeout:20000});
}

test('anonymous Web2 root renders only the dedicated login and makes no workspace request',async({page})=>{
  const calls=trackSupabase(page);
  await page.goto(APP);
  await expectLoginOnly(page,APP);
  expect(calls.publicIndex).toBe(0);
  expect(calls.private).toEqual([]);
  expect(calls.featureModules).toEqual([]);
  expect(calls.publicWorkspaceAssets).toEqual([]);
});

for(const query of [
  '?view=calendar','?view=tasks','?view=projects','?view=meetings','?view=library','?view=team','?view=media','?view=pages','?project=00000000-0000-0000-0000-000000000000'
]){
  test(`anonymous deep link ${query} redirects to login without workspace traffic`,async({page})=>{
    const calls=trackSupabase(page);
    const target=APP+query;
    await page.goto(target);
    await expectLoginOnly(page,target);
    expect(calls.publicIndex).toBe(0);
    expect(calls.private).toEqual([]);
  });
}

for(const width of [360,390,412,430,1280,1440,1920]){
  test(`anonymous ${width}px viewport has no Web2 shell flash`,async({page})=>{
    await page.setViewportSize({width,height:width<800?844:1000});
    await page.addInitScript(()=>{
      window.__shellFrames=[];
      const sample=()=>{
        const app=document.querySelector('#appView');
        const nav=document.querySelector('.app-nav');
        if(app||nav)window.__shellFrames.push({app:!!app&&getComputedStyle(app).visibility!=='hidden'&&getComputedStyle(app).display!=='none',nav:!!nav&&getComputedStyle(nav).visibility!=='hidden'&&getComputedStyle(nav).display!=='none'});
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    const target=APP+'?view=tasks';
    await page.goto(target);
    await expectLoginOnly(page,target);
    const shellStates=await page.evaluate(()=>window.__shellFrames||[]);
    expect(shellStates.some(state=>state.app||state.nav)).toBe(false);
  });
}

test('dedicated login returns to the authenticated deep link',async({page})=>{
  await mockSignedIn(page);
  // MTG-프로젝트합치기 ①: 사업영역 관리 창의 주소는 사업 보고 + 창 자리(?view=reports&areas=1). 옛 ?view=projects도 같은 곳으로 온다.
  const target=APP+'?view=reports&areas=1';
  await signIn(page,target);
  await expect(page).toHaveURL(target,{timeout:20000});
  await expect(page.locator('#projectsView')).toBeVisible();
  await expect(page.locator('.app-nav')).toBeVisible();
});

test('logout clears the session and back or forward cannot restore private DOM',async({page})=>{
  await mockSignedIn(page);
  await signIn(page,APP);
  await clickView(page,'tasks');
  await expect(page.locator('#tasksView')).toBeVisible();
  await page.locator('#tasksView').evaluate(node=>node.insertAdjacentHTML('beforeend','<div id="privateSentinel">PRIVATE_SENTINEL</div>'));
  await accountButton(page).click();
  // MENU-폰막대②: 로그아웃은 계정 메뉴가 아니라 내 프로필 화면 맨 아래 한 곳.
  await page.locator('#mobileMenu:visible [data-profile-open],#sidebarAccountPanel:visible [data-profile-open]').click();
  await page.locator('#profileView [data-ps-logout]').click();
  await expect(page).toHaveURL(/\/app\/login\//,{timeout:20000});
  expect(await page.evaluate(key=>localStorage.getItem(key),SESSION_KEY)).toBeNull();
  await expect(page.locator('#privateSentinel,#appView')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/login\//,{timeout:20000});
  await expect(page.locator('#privateSentinel,#appView')).toHaveCount(0);
  await page.goForward().catch(()=>null);
  await expect(page).toHaveURL(/\/app\/login\//,{timeout:20000});
  await expect(page.locator('#privateSentinel,#appView')).toHaveCount(0);
});

// 로그인 화면으로 넘어가기 전 잠깐, 떼어 낸 화면에 예약해 둔(또는 뒤늦게 온 자료가 예약한) 달력 그리기가 돌면 오류가 났다.
// 이동은 빈 답(204)으로 받아 그 화면에 머물게 하고, 두 경우를 같은 순서로 만든 뒤 두 프레임을 기다려 본다.
for(const [name,late] of [['예약해 둔',false],['뒤늦게 온 자료의',true]])test(`로그인이 끝나면 ${name} 달력 그리기가 떼어 낸 화면에 돌지 않는다`,async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await mockSignedIn(page);await signIn(page,APP+'?view=calendar');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
  // 예약한 그리기가 정말 도는지부터 본다(이 시험이 헛돌지 않게).
  expect(await page.evaluate(async()=>{const paint=window.__KPTU_RENDER_CALENDAR__,title=document.querySelector('#monthTitle');title.textContent='';paint();const waited=paint.pending();await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));return waited&&title.textContent!=='';})).toBe(true);
  await page.route(BASE+'/app/login/**',route=>route.fulfill({status:204}));
  const left=await page.evaluate(async late=>{
    const paint=window.__KPTU_RENDER_CALENDAR__;let asked=false;
    if(!late){paint();asked=paint.pending()}
    window.KPTURuntime.session.write(null);
    if(late){paint();asked=paint.pending()}
    const view=!!document.querySelector('#appView');
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    return {asked,view};
  },late);
  expect(errors).toEqual([]);expect(left).toEqual({asked:true,view:false});
});

test('expired session refresh failure reaches login without private API calls',async({page})=>{
  const calls=trackSupabase(page);
  await page.route(`${SB}/auth/v1/token?grant_type=refresh_token`,route=>route.fulfill({status:401,contentType:'application/json',body:'{"message":"expired"}'}));
  await page.goto(`${APP}login/`);
  await page.evaluate(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:SESSION_KEY,value:{access_token:'expired',refresh_token:'expired-refresh',expires_at:1,user:{id:'u1'}}});
  await page.goto(APP+'?view=calendar');
  await expect(page).toHaveURL(/\/app\/login\//,{timeout:20000});
  await expect(page.locator('#appView')).toHaveCount(0);
  expect(calls.publicIndex).toBe(0);
  expect(calls.private).toEqual([]);
});

test('direct session owner switch reloads without retaining the previous private DOM',async({page})=>{
  await mockSignedIn(page);
  await signIn(page,APP+'?view=projects');
  // Exercise the initialized workspace; the separate pending-feature test covers earlier switching.
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
  await page.locator('#projectsView').evaluate(node=>node.insertAdjacentHTML('beforeend','<div id="privateSentinel">USER_ONE_PRIVATE</div>'));
  await page.evaluate(()=>window.KPTURuntime.session.write({access_token:'second-access',refresh_token:'second-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'u2',email:'second@example.org'}})).catch(()=>null);
  await expect.poll(()=>page.evaluate(()=>window.__KPTU_BOOT_CONTEXT__?.user?.id||'').catch(()=>''),{timeout:20000}).toBe('u2');
  await expect(page.locator('#privateSentinel')).toHaveCount(0);
  await expect(page.locator('#appView')).toBeVisible({timeout:20000});
});

test('owner switch while project features are still loading clears the old shell before reload',async({page})=>{
  await mockSignedIn(page);
  let releaseFeature,featureRequested=false,taskRequests=0;
  const featureGate=new Promise(resolve=>{releaseFeature=resolve});
  await page.route('**/app/google-tasks.js*',async route=>{
    featureRequested=true;
    await featureGate;
    await route.continue();
  });
  page.on('request',request=>{
    if(new URL(request.url()).pathname==='/functions/v1/google-tasks')taskRequests++;
  });
  await signIn(page,APP+'?view=projects');
  await expect.poll(()=>featureRequested).toBe(true);
  await expect(page.locator('#appView')).toHaveClass(/kptu-shell-ready/);
  await expect(page.locator('#appView')).not.toHaveClass(/kptu-ui-ready/);
  expect(await page.evaluate(()=>window.__KPTU_BOOT_CONTEXT__?.user?.id==='u1')).toBe(true);
  const navigation=page.waitForEvent('framenavigated',frame=>frame===page.mainFrame());
  const cleared=await page.evaluate(()=>{
    const app=document.querySelector('#appView');
    app.insertAdjacentHTML('beforeend','<div id="privateSentinel"></div>');
    window.KPTURuntime.session.write({access_token:'second-access',refresh_token:'second-refresh',expires_at:4102444800,user:{id:'u2'}});
    return {
      disconnected:!app.isConnected,sentinelRemoved:!document.querySelector('#privateSentinel'),contextCleared:!window.__KPTU_BOOT_CONTEXT__
    };
  });
  await navigation;
  releaseFeature();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
  expect(cleared).toEqual({disconnected:true,sentinelRemoved:true,contextCleared:true});
  expect(await page.evaluate(()=>window.__KPTU_BOOT_CONTEXT__?.user?.id==='u2')).toBe(true);
  await expect(page.locator('#privateSentinel')).toHaveCount(0);
  expect(taskRequests).toBe(0);
});

test('logout in another tab locks the current private UI and returns it to login',async({browser})=>{
  const context=await browser.newContext();
  const page=await context.newPage();
  const control=await context.newPage();
  await mockSignedIn(page);
  await signIn(page,APP+'?view=tasks');
  await page.locator('#tasksView').evaluate(node=>node.insertAdjacentHTML('beforeend','<div id="privateSentinel">USER_ONE_PRIVATE</div>'));
  await control.goto(`${BASE}/tests/app-e2e/home-dashboard-v2-fixture.html`);
  await control.evaluate(key=>localStorage.removeItem(key),SESSION_KEY);
  await expect(page).toHaveURL(/\/app\/login\//,{timeout:20000});
  await expect(page.locator('#privateSentinel,#appView')).toHaveCount(0);
  await context.close();
});

test('account switch in another tab reloads without retaining the previous private DOM',async({browser})=>{
  const context=await browser.newContext();
  const page=await context.newPage();
  const control=await context.newPage();
  await mockSignedIn(page);
  await signIn(page,APP+'?view=projects');
  await page.locator('#projectsView').evaluate(node=>node.insertAdjacentHTML('beforeend','<div id="privateSentinel">USER_ONE_PRIVATE</div>'));
  await control.goto(`${BASE}/tests/app-e2e/home-dashboard-v2-fixture.html`);
  await Promise.all([
    page.waitForNavigation({waitUntil:'domcontentloaded'}),
    control.evaluate(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{
      key:SESSION_KEY,
      value:{access_token:'second-access',refresh_token:'second-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'u2',email:'second@example.org'}}
    })
  ]);
  // 다시 불러오는 도중(문서가 바뀌는 순간)에 읽으면 page.evaluate가 'Execution context was destroyed'로 던진다.
  // 그 순간은 '아직 u2 아님'으로 보고 다음 읽기에서 다시 본다(기다리는 시간·재시도 수는 그대로).
  await expect.poll(()=>page.evaluate(()=>window.__KPTU_BOOT_CONTEXT__?.user?.id||'').catch(()=>''),{timeout:20000}).toBe('u2');
  await expect(page.locator('#privateSentinel')).toHaveCount(0);
  await expect(page.locator('#appView')).toBeVisible();
  await context.close();
});

test('authenticated workspace initialization failure is explicit and retryable',async({page})=>{
  let failMembership=true;
  await mockSignedIn(page);
  await page.route(`${SB}/rest/v1/app_workspace_members**`,route=>{
    if(failMembership)return route.fulfill({status:503,contentType:'application/json',body:'{"message":"temporary failure"}'});
    const url=new URL(route.request().url());
    const id=(url.searchParams.get('user_id')||'eq.u1').replace(/^eq\./,'');
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{workspace_id:'w1',role:'owner',user_id:id,workspace:{id:'w1',slug:'private',name:'웹2'}}])});
  });
  await page.goto(`${APP}login/?return=${encodeURIComponent(APP)}`);
  await signInWithSession(page,'member@example.org');
  await expect(page.locator('#bootView')).toBeVisible({timeout:20000});
  await expect(page.locator('#bootView')).toContainText('업무 공간을 열 수 없어요.');
  await expect(page.locator('#bootRetryBtn')).toBeVisible();
  failMembership=false;
  await page.locator('#bootRetryBtn').click();
  await expect(page.locator('#appView')).toBeVisible({timeout:20000});
});

const oauthReturn=(sub,view='')=>{
  const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const token=`${part({alg:'none',typ:'JWT'})}.${part({sub,email:`${sub}@example.org`,role:'authenticated',aud:'authenticated'})}.signature`;
  return `${APP}${view}#access_token=${encodeURIComponent(token)}&refresh_token=oauth-refresh&expires_in=3600&token_type=bearer`;
};
const signedInUser=async page=>{await page.waitForFunction(()=>!!window.KPTURuntime);return page.evaluate(()=>window.KPTURuntime.session.read()?.user?.id||null)};
// 구글 자리: 로그인 버튼이 가려는 주소(redirect_to)를 받아 두고, 구글 화면 대신 빈 장을 보인다.
async function fakeGoogle(page){
  const asked=[];
  await page.route(`${SB}/auth/v1/authorize**`,route=>{asked.push(new URL(route.request().url()).searchParams.get('redirect_to'));return route.fulfill({status:200,contentType:'text/html',body:'<title>fake google</title>'})});
  return asked;
}
async function pressGoogle(page,returnTo=APP){
  await page.goto(`${APP}login/?return=${encodeURIComponent(returnTo)}`);
  // 로그인 확인이 끝나 버튼에 동작이 붙은 뒤에 누른다.
  await page.waitForFunction(()=>!!document.querySelector('#googleLoginBtn')?.onclick);
  await page.locator('#googleLoginBtn').click();
  await expect(page).toHaveTitle('fake google');
}

test('로그인 버튼을 누르고 돌아오면 로그인되고 원래 보던 곳으로 간다',async({page})=>{
  await mockSignedIn(page);
  const asked=await fakeGoogle(page);
  await pressGoogle(page,`${APP}?view=calendar`);
  expect(asked).toEqual([`${APP}?view=calendar`]);
  await page.goto(oauthReturn('u1','?view=calendar'));
  await expect(page.locator('#appView')).toBeVisible({timeout:20000});
  await expect(page).toHaveURL(`${APP}?view=calendar`);
  expect(await signedInUser(page)).toBe('u1');
});

test('시작하지 않은 로그인 값은 무시한다: 로그인 전이면 로그인 화면, 로그인돼 있으면 그대로',async({page})=>{
  await mockSignedIn(page);
  await page.goto(oauthReturn('u2'));
  await expect(page).toHaveURL(/\/app\/login\//);
  expect(page.url()).not.toContain('access_token');
  expect(await signedInUser(page)).toBeNull();
  await signIn(page);
  await page.goto('about:blank');
  await page.goto(oauthReturn('u2'));
  await expect(page.locator('#appView')).toBeVisible({timeout:20000});
  await expect(page).toHaveURL(APP);
  expect(await signedInUser(page)).toBe('u1');
});

test('뒤로 와서 다시 누르기와 두 탭에서 함께 로그인하기',async({page,context})=>{
  await mockSignedIn(page);
  await fakeGoogle(page);
  await pressGoogle(page);
  await page.goBack();
  await page.waitForFunction(()=>!!document.querySelector('#googleLoginBtn')?.onclick);
  await page.locator('#googleLoginBtn').click();
  await expect(page).toHaveTitle('fake google');
  const other=await context.newPage();
  await mockSignedIn(other);
  await fakeGoogle(other);
  await pressGoogle(other);
  for(const tab of [other,page]){
    await tab.goto(oauthReturn('u1'));
    await expect(tab.locator('#appView')).toBeVisible({timeout:20000});
    expect(await signedInUser(tab)).toBe('u1');
  }
  await other.close();
});

test('Android app Google login still targets the native auth callback',async({browser})=>{
  const context=await browser.newContext({userAgent:'Mozilla/5.0 Android WebView KPTUAndroid/0.1.10'});
  const page=await context.newPage();
  let authorizeUrl='';
  await page.route(`${SB}/auth/v1/authorize**`,route=>{authorizeUrl=route.request().url();return route.abort()});
  await page.goto(`${APP}login/`);
  await page.locator('#googleLoginBtn').click();
  await expect.poll(()=>authorizeUrl).not.toBe('');
  const target=new URL(authorizeUrl);
  expect(target.searchParams.get('provider')).toBe('google');
  expect(target.searchParams.get('redirect_to')).toBe(`${APP}native-callback.html?native=android`);
  await context.close();
});

test('Android Calendar OAuth return is handed to the native app before auth gating',async({page})=>{
  await page.goto(`${APP}?google=connected&native=android`);
  await expect(page.locator('h2')).toContainText('Google Calendar 연결이 완료됐어요.');
  await expect(page.locator('#openKptuApp')).toHaveAttribute('href','kptuwork://auth?google=connected');
  await expect(page.locator('#appView')).toHaveCount(0);
});
