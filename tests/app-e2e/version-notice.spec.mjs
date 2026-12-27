import { appOrigin } from './helpers/test-origin.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import { test, expect } from '@playwright/test';
import {serveBuiltShell,shellVersion} from './helpers/built-shell.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import {answerAsk} from './helpers/small-notice.mjs';

const origin=appOrigin;
const current=shellVersion;
// APP-낭비줄이기 ①: 앱 업데이트 확인의 최소 간격(version-notice.js)은 60초다. 시험 시계를 그만큼 보낸다.
const CHECK_GAP=60001;
// STAB-간헐묶음: page.clock.runFor는 화면이 바쁘면 그 evaluate를 조용히 건너뛴다(Playwright의 non-stalling evaluate). 그러면 시계가
// 안 가서 앱의 60초 최소 간격에 막힌다. 시계가 정말 그만큼 갔는지 화면의 Date.now()로 확인하고, 모자라면 모자란 만큼만 더 보낸다.
async function advance(page,ms){
  const start=await page.evaluate(()=>Date.now());
  for(let tries=0;tries<20;tries++){
    const done=await page.evaluate(()=>Date.now())-start;
    if(done>=ms)return;
    await page.clock.runFor(ms-Math.max(done,0));
  }
  throw new Error('시험 시계가 '+ms+'ms 가지 않음');
}
async function boot(page,{connected=false,featuresDown=null,operator=true,featureCalls=null}={}){
  // BUG-main브라우저시험: version-notice.js skips checks while navigator.onLine is false. Chromium
  // derives that value from the host's network interfaces, and a CI runner can report offline even
  // though every request here is mocked. Pin it online; the offline test below overrides it again.
  await page.addInitScript(()=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>true}));
  // STAB-업데이트안내: 화면이 index.html을 확인하는 중인지(시작 수와 끝난 수)를 센다. app/version-notice.js는 확인이 진행 중이면
  // 새 요청을 보내지 않으므로, 시험이 '응답 도착'만 보고 다음 단계로 가면 아직 끝나지 않은 확인에 가로막힐 수 있다(response()가 기다린다).
  // 끝난 수는 본문을 다 읽은 직후(앱이 flight를 비우는 같은 마이크로태스크 묶음)에 올라가므로, 시험이 이 값을 읽는 시점엔 이미 비어 있다.
  await page.addInitScript(()=>{
    const original=window.fetch,checks={started:0,done:0};window.__versionChecks=checks;
    window.fetch=function(input){
      const promise=original.apply(this,arguments);
      if(!String(input?.url||input).includes('/app/index.html'))return promise;
      checks.started++;
      promise.then(res=>{if(!res.ok){checks.done++;return}const text=res.text.bind(res);res.text=()=>text().finally(()=>{checks.done++})},()=>{checks.done++});
      return promise;
    };
  });
  await serveBuiltShell(page,origin);
  const user={id:'version-user',email:'version@example.org'},workspace={id:'version-workspace',name:'QA',slug:'qa'};
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**',route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    let data=[];
    if(path==='/auth/v1/token')data={access_token:'qa',refresh_token:'qa-refresh',expires_in:86400,expires_at:Math.floor(Date.now()/1000)+86400,user};
    else if(path==='/auth/v1/user')data=user;
    else if(path==='/rest/v1/app_workspace_members')data=[{workspace_id:workspace.id,user_id:user.id,role:'owner'}];
    else if(path==='/rest/v1/app_workspaces')data=[workspace];
    else if(path==='/rest/v1/app_profiles')data=[{user_id:user.id,display_name:'QA'}];
    // UPDATE-운영자전용기록업데이트소식: 새 판 안내 줄은 운영자에게만 뜬다(이 파일은 운영자 화면을 본다. 이용자 쪽은 release-notes.spec.mjs).
    // S70-52: featuresDown.on이면 운영자 판정 읽기가 서버 오류(503) — 열 때 한 번 실패한 경우를 흉내 낸다.
    else if(path==='/rest/v1/rpc/app_my_features'){if(featureCalls)featureCalls.n++;if(featuresDown?.on)return route.fulfill({status:503,contentType:'application/json',body:'{}'});data=operator?['dev_inbox']:[];}
    else if(path==='/rest/v1/app_spaces')data=[{id:'version-project',workspace_id:workspace.id,name:'QA project',status:'active',owner_id:user.id,metadata:{project_system:'v2',management_version:2}}];
    else if(path==='/rest/v1/app_project_modules')data=[{project_id:'version-project',module_key:'progress',enabled:true,sort_order:10}];
    // MTG-프로젝트합치기 결정 ⑥: 상세 기록 목록에는 정리함 연결 줄만 그려지고 옛 진행 기록 고치기 칸도 없다. 초안은 이 연결 줄의
    // ⋯ → [요약 수정] 칸으로 만든다(연결 읽기 GET만 흉내 낸다).
    else if(path==='/rest/v1/app_record_links'&&url.searchParams.get('select')?.includes('note:app_notes')&&url.searchParams.get('project_id')==='in.(version-project)')data=Number(url.searchParams.get('offset')||0)?[]:[{id:'version-link',workspace_id:workspace.id,summary:'QA linked summary',note_id:'version-note',organization_id:null,project_id:'version-project',status:'confirmed',note:{id:'version-note',workspace_id:workspace.id,occurred_at:'2026-10-01T01:00:00Z',raw_text:'QA note',kind:'basket',title:null}}];
    else if(path==='/functions/v1/google-calendar')data={connected,enabled:connected,selected:connected?['primary']:[],calendars:connected?[{id:'primary',summary:'QA',primary:true}]:[],events:[],colors:{event:{'1':{background:'#a4bdfc'},'2':{background:'#7ae7bf'}}}};
    else if(path.startsWith('/functions/'))data={connected:false,enabled:false,tasks:[],events:[],calendars:[]};
    return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  await openSignedIn(page, origin+'/app/?view=calendar', user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
}
async function visible(page){
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
}
const settled=page=>expect.poll(()=>page.evaluate(()=>window.__versionChecks.started===window.__versionChecks.done),{message:'진행 중인 업데이트 확인이 끝나기를 기다림'}).toBe(true);
async function response(page,version){
  await settled(page); // 앞 확인이 끝나기 전에 보낸 신호는 앱이 건너뛴다(진행 중인 확인 하나만 허용).
  await page.route(origin+'/app/index.html',route=>route.fulfill({contentType:'text/html',body:version===null?'bad html':`<script src="./app.js?v=${version}" defer></script>`}));
}
const notice=page=>page.locator('#versionNotice');
async function editLinkSummary(page){
  const row=page.locator('#ps3-progress [data-basket-link="version-link"]');
  await row.getByRole('button',{name:'기록 메뉴',exact:true}).click();await page.locator('#ps3RecordMenu').getByRole('button',{name:'수정',exact:true}).click();
  const input=row.locator('[data-link-summary-input]');await expect(input).toBeVisible();return input;
}
test('equal version has no notice; newer version appears after visibility change',async({page})=>{
  await boot(page);await response(page,current);const checked=page.waitForResponse(origin+'/app/index.html');await visible(page);await checked;
  await expect(notice(page)).toHaveCount(0);
  await page.clock.install();await advance(page,CHECK_GAP);
  await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
});
// S70-52 APP-새판알림안뜸: 열 때 운영자 판정 읽기가 한 번 실패해도, 서버가 돌아온 뒤 새 판을 보면 다시 물어 안내가 뜬다
// (전에는 그 한 번의 답을 탭이 살아 있는 내내 써서, 폰 앱처럼 오래 켜 둔 화면에는 새 판 안내가 끝내 뜨지 않았다).
test('operator check that failed at open is asked again when a newer version appears',async({page})=>{
  const featuresDown={on:true};
  // STAB108: 운영자 판정 물음(app_my_features)이 서버(시험 쪽 응답기)에서 끝났는지 센다. 새 판을 처음 본 뒤 그 물음이 실패로 끝나기 전에 응답기를 '정상'으로 바꾸면
  // 시험이 말하려는 상황(열 때 실패 → 나중에 정상)이 아니라 물음 응답이 뒤바뀌는 상황이 된다(CI에서 가끔 안내가 안 뜸). 실패 응답이 끝난 것을 보고 바꾼다.
  const feat={started:0,ended:0};
  page.on('request',r=>{if(r.url().includes('/rpc/app_my_features'))feat.started++});
  page.on('requestfinished',r=>{if(r.url().includes('/rpc/app_my_features'))feat.ended++});
  page.on('requestfailed',r=>{if(r.url().includes('/rpc/app_my_features'))feat.ended++});
  await boot(page,{featuresDown});await page.clock.install();
  await response(page,current+1);const asked=feat.started;const first=page.waitForResponse(origin+'/app/index.html');await visible(page);await first;await settled(page);
  await expect.poll(()=>feat.started>asked,{message:'새 판을 처음 보고 운영자 판정을 물었다'}).toBe(true);
  await expect.poll(()=>feat.started===feat.ended,{message:'그 물음이 실패 응답으로 끝났다'}).toBe(true);
  await page.evaluate(()=>0); // 화면 쪽이 그 실패 응답을 받아 처리할 틈(왕복 한 번)
  await expect(notice(page)).toHaveCount(0);
  featuresDown.on=false;
  await advance(page,CHECK_GAP);await visible(page);
  await expect(notice(page)).toBeVisible();
});
// 운영자 판정 물음은 화면 부품들이 함께 쓴다(my-features.js는 가는 중인 물음 하나를 나눠 쓴다). 서버가 잠깐 안 될 때 다른 부품이 먼저 보낸 물음에
// 새 판 안내가 얹혔다가 그것이 실패하면, 서버가 돌아왔어도 다음 확인까지 안내가 뜨지 않았다. 얹힌 물음이 실패하면 스스로 한 번 더 묻는다.
test('a failed operator check started by another part of the screen does not swallow the notice',async({page})=>{
  const featuresDown={on:true};await boot(page,{featuresDown});await page.clock.install();
  let release,asks=0;const held=new Promise(done=>{release=done});
  await page.route(url=>url.pathname.endsWith('/rpc/app_my_features'),async route=>{
    asks++;
    if(asks===1){await held;return route.fulfill({status:503,contentType:'application/json',body:'{}'})}
    featuresDown.on=false;return route.fallback();
  });
  // 다른 부품의 물음이 먼저 떠 있다(화면이 실제로 받은 my-features.js 그 파일).
  await page.evaluate(()=>{const src=performance.getEntriesByType?.('resource').map(e=>e.name).find(n=>/\/my-features\.js/.test(n))||new URL('./my-features.js',document.baseURI).href;return import(src).then(m=>{void m.myFeaturesOrNull()})});
  await expect.poll(()=>asks).toBe(1);
  await response(page,current+1);await visible(page);await settled(page);
  expect(asks).toBe(1);release();
  await expect(notice(page)).toBeVisible();expect(asks).toBe(2);
});
// #4205: 앞 물음이 느려 아직 안 끝났을 때 새 판을 또 보면, 그 물음이 실패로 끝난 뒤 다시 물어 안내가 떠야 한다(전에는 다음 확인까지 안 떴다).
test('a newer version seen while the operator check is still pending is asked again once that check fails',async({page})=>{
  const featuresDown={on:true};await boot(page,{featuresDown});await page.clock.install();
  let release,asks=0;const held=new Promise(done=>{release=done});
  await page.route(url=>url.pathname.endsWith('/rpc/app_my_features'),async route=>{
    asks++;
    if(asks===1){await held;return route.fulfill({status:503,contentType:'application/json',body:'{}'})}
    featuresDown.on=false;return route.fallback();
  });
  await response(page,current+1);await visible(page);await expect.poll(()=>asks).toBe(1);await settled(page);
  // 시각만 옮긴다(타이머는 안 움직임): 타이머까지 돌리면 앞 물음이 시간 초과로 먼저 끝나 이 상황이 안 된다.
  await page.clock.setSystemTime(await page.evaluate(gap=>Date.now()+gap,CHECK_GAP));
  const second=page.waitForResponse(origin+'/app/index.html');await visible(page);await second;await settled(page);
  await expect(notice(page)).toHaveCount(0);
  release();
  await expect(notice(page)).toBeVisible();
});
test('dismissed deployment stays dismissed in this tab; later deployment appears',async({page})=>{
  await boot(page);await page.clock.install();await response(page,current+1);await visible(page);
  await expect(notice(page)).toBeVisible();await notice(page).getByRole('button',{name:'닫기',exact:true}).click();
  await advance(page,CHECK_GAP);const next=page.waitForResponse(origin+'/app/index.html');await visible(page);await next;
  await expect(notice(page)).toHaveCount(0);
  await advance(page,CHECK_GAP);await response(page,current+2);await visible(page);await expect(notice(page)).toBeVisible();
});
test('content-hash and rollback deployments differ from the running version; a dismissed hash stays dismissed',async({page})=>{
  await boot(page);await page.clock.install();await response(page,'0123abcdef');await visible(page);
  await expect(notice(page)).toBeVisible();await notice(page).getByRole('button',{name:'닫기',exact:true}).click();
  await advance(page,CHECK_GAP);const same=page.waitForResponse(origin+'/app/index.html');await visible(page);await same;
  await expect(notice(page)).toHaveCount(0);
  await advance(page,CHECK_GAP);await response(page,current-1);await visible(page);await expect(notice(page)).toBeVisible();
});
test('reload without draft navigates; changed calendar input confirms first and cancel keeps draft',async({page})=>{
  await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  await page.locator('#newEventBtn').click();
  const field=page.locator('#eventTitle');await expect(field).toBeVisible();await field.fill('Unsaved QA');
  // S48-28: 확인은 공용 작은 확인창(.kptu-ask). 그 창이 쓰는 같은 문서 안 기록 이동은 새로고침이 아니므로 'load'만 센다.
  let loads=0;page.on('load',()=>{loads++});
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();
  expect(await answerAsk(page,false)).toContain('저장하지 않은 내용');expect(loads).toBe(0);await expect(field).toHaveValue('Unsaved QA');
  await field.fill('');
  const reloaded=page.waitForEvent('load');
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();await reloaded;
});
for(const mode of ['failure','malformed'])test(`${mode} index response is silent`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page);
  await page.route(origin+'/app/index.html',r=>mode==='failure'?r.fulfill({status:503,body:''}):r.fulfill({body:'<script src="./other.js?v=999"></script>'}));
  const done=page.waitForResponse(origin+'/app/index.html');await visible(page);await done;
  await expect(notice(page)).toHaveCount(0);expect(errors).toEqual([]);
});
test('no-store and simultaneous visible/focus events use one request, including after completion',async({page})=>{
  await boot(page);
  await page.evaluate(()=>{const original=window.fetch;window.versionCaches=[];window.fetch=(url,opts)=>{if(String(url).includes('index.html'))window.versionCaches.push(opts?.cache);return original(url,opts)}});
  let count=0,release;const gate=new Promise(r=>release=r);
  await page.route(origin+'/app/index.html',async r=>{count++;await gate;await r.fulfill({body:`<script src="./app.js?v=${current+1}"></script>`})});
  await page.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('focus'))});
  await expect.poll(()=>count).toBe(1);release();await expect(notice(page)).toBeVisible();
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  expect(count).toBe(1);expect(await page.evaluate(()=>window.versionCaches)).toEqual(['no-store']);
});
test('ten minute clock checks only while visible, and offline checks are ignored',async({page})=>{
  const time=new Date('2026-10-06T00:00:00Z');await page.clock.install({time});await page.clock.pauseAt(time);await boot(page);let count=0;
  await page.route(origin+'/app/index.html',r=>{count++;return r.fulfill({body:`<script src="./app.js?v=${current}"></script>`})});
  await page.clock.runFor(599999);expect(count).toBe(0);
  await page.clock.runFor(1);await expect.poll(()=>count).toBe(1);
  await page.evaluate(()=>Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'}));
  await page.clock.runFor(600000);expect(count).toBe(1);
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});Object.defineProperty(navigator,'onLine',{configurable:true,value:false})});
  await visible(page);await page.clock.runFor(600000);expect(count).toBe(1);
});
// HOME-모바일정리①: 화면 맨 위 얇은 한 줄(아이콘 + 안내 + 글자 버튼 [새로고침] + ✕), PC·폰 같은 모양. 본문은 그만큼 아래로.
for(const width of [390,1280,1440])test(`notice is one thin line at the top and covers nothing at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:844});await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  await expect(notice(page).getByRole('status')).toHaveText('새 버전이 있어요');
  await page.locator('#toast').evaluate(el=>{el.textContent='QA toast';el.classList.remove('hidden')});
  const geometry=await page.evaluate(()=>{
    const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height}};
    const box=id=>rect(document.getElementById(id));
    const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    const n=box('versionNotice'),text=document.querySelector('#versionNotice [role="status"]');
    const tops=[...document.querySelectorAll('#appView>:is(.mobile-shell-header,.app-topline,.app-nav)')].filter(el=>el.getClientRects().length).map(rect);
    const reload=document.querySelector('[data-version-reload]'),rs=getComputedStyle(reload);
    return {top:n.top,height:n.height,lines:Math.round(text.getBoundingClientRect().height/parseFloat(getComputedStyle(text).lineHeight)),
      covers:tops.some(t=>overlaps(n,t)),overlapAdd:overlaps(n,box('newEventBtn')),overlapToast:overlaps(n,box('toast')),overflow:document.documentElement.scrollWidth>innerWidth,
      reload:{bg:rs.backgroundColor,border:rs.borderTopWidth,h:reload.getBoundingClientRect().height},
      hit:[...document.querySelectorAll('#versionNotice button')].map(b=>getComputedStyle(b,'::after').height)};
  });
  expect(geometry).toMatchObject({top:0,lines:1,covers:false,overlapAdd:false,overlapToast:false,overflow:false});
  expect(geometry.height).toBeLessThanOrEqual(34);
  // 글자 버튼: 색 채운 상자 아님, 보이는 높이 28px, 누르는 범위 44px.
  expect(geometry.reload).toEqual({bg:'rgba(0, 0, 0, 0)',border:'0px',h:28});
  expect(geometry.hit).toEqual(['44px','44px']);
  await page.screenshot({path:`test-results/version-notice-${width}.png`});
});
test('login does not load version checker',async({page})=>{
  const requests=[];page.on('request',r=>requests.push(r.url()));await page.goto(origin+'/app/login/');await visible(page);
  expect(requests.some(u=>u.includes('version-notice.js')||u===origin+'/app/index.html')).toBe(false);await expect(notice(page)).toHaveCount(0);
});

test('project draft uses existing confirmDiscard; accepting reloads',async({page})=>{
  await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  await clickView(page,'projects');
  await page.locator('[data-ps3-project="version-project"]').first().click();
  // MTG-프로젝트합치기 결정 ⑥: 옛 기록 고치기 칸 대신 정리함 연결 줄의 [요약 수정] 칸에 쓴 초안으로 본다.
  const field=await editLinkSummary(page);await field.fill('QA draft');
  let message='';page.once('dialog',async d=>{message=d.message();await d.dismiss()});
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();
  expect(message).toBe('저장하지 않은 사업영역 내용이 있습니다. 저장하지 않고 이동할까요?');await expect(field).toHaveValue('QA draft');
  page.once('dialog',d=>d.accept());const reloaded=page.waitForEvent('framenavigated',f=>f===page.mainFrame());
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();await reloaded;
});

test('running script version stays fixed even if the script tag is changed',async({page})=>{
  await boot(page);await page.evaluate(()=>document.querySelector('script[src*="app.js?v="]').setAttribute('src','./app.js?v=999999'));
  await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
});

test('network abort is silent and a later focus check recovers',async({page})=>{
  await page.clock.install();await boot(page);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(origin+'/app/index.html',r=>r.abort());const failed=page.waitForEvent('requestfailed',r=>r.url()===origin+'/app/index.html');await visible(page);await failed;
  await expect(notice(page)).toHaveCount(0);expect(errors).toEqual([]);
  await advance(page,CHECK_GAP);await response(page,current+1);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(notice(page)).toBeVisible();
});

test('session loss removes notice and stops checks',async({page})=>{
  await page.clock.install();await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  // 로그인 화면으로 가는 이동은 빈 답(204)으로 받아 이 화면에 머물게 한다 — abort는 오류 화면으로 넘어가 버려, 정리된 화면이 아니라 빈 화면을 보게 되고 그 이동이 아래 evaluate와 겹친다.
  await page.route(origin+'/app/login/**',r=>r.fulfill({status:204}));
  await advance(page,CHECK_GAP); // 확인 최소 간격이 지난 뒤라, 멈추지 않았으면 아래 신호에 바로 확인한다
  let count=0;await page.route(origin+'/app/index.html',r=>{count++;return r.fulfill({body:'bad'})});
  // 세션을 잃은 순간부터(넘어가기를 기다리는 동안에도) 알림이 없고 확인하지 않는다.
  const leaving=page.waitForRequest(r=>r.url().startsWith(origin+'/app/login/'));
  expect(await page.evaluate(()=>{
    window.dispatchEvent(new CustomEvent('kptu:session-changed',{detail:{session:null}}));
    document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));
    return document.querySelectorAll('#versionNotice').length;
  })).toBe(0);
  await leaving;await expect(notice(page)).toHaveCount(0);
  await visible(page);await advance(page,600000);expect(await page.evaluate(()=>!!window.__versionChecks)).toBe(true);expect(count).toBe(0);
});

test('same owner token refresh keeps deployment checks alive',async({page})=>{
  await page.clock.install();await boot(page);await response(page,current+1);
  await page.evaluate(()=>{const s=window.KPTURuntime.session.read();window.KPTURuntime.session.write({...s,access_token:'qa-refreshed'})});
  await visible(page);await expect(notice(page)).toBeVisible();
  await notice(page).getByRole('button',{name:'닫기',exact:true}).click();
  await advance(page,CHECK_GAP);await response(page,current+2);await visible(page);await expect(notice(page)).toBeVisible();
});

async function openProject(page){
  await clickView(page,'projects');await page.locator('[data-ps3-project="version-project"]').first().click();
  await expect(page.locator('#ps3DetailModal')).toBeVisible();
}
// UI-프로젝트화면정리: the folded memo box is gone; an unsaved project record draft still confirms before reload.
// MTG-프로젝트합치기 결정 ⑥: 남은 기록 글쓰기 자리는 정리함 연결 줄의 [요약 수정] 칸이다.
test('unsaved linked summary draft still confirms before reload',async({page})=>{
  await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();await openProject(page);
  const input=await editLinkSummary(page);await input.fill('QA record');
  const dialog=page.waitForEvent('dialog');const click=notice(page).getByRole('button',{name:'최신화',exact:true}).click();
  const d=await dialog;expect(d.message()).toContain('저장하지 않은 사업영역 내용');await d.dismiss();await click;
  expect(await input.inputValue()).toBe('QA record');
});
// MTG-프로젝트합치기 결정 ⑥: 예전 'saved workstream reopened without edits reloads without confirmation'은 진행 항목 줄 → 진행 항목 창을
// 열던 시험이다. 그 줄이 목록에서 없어져, 남은 기록 편집 칸(연결 요약 수정)을 닫으면 초안이 남지 않아 묻지 않고 새로고침하는지 본다.
test('cancelled linked summary edit reloads without confirmation',async({page})=>{
  await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();await openProject(page);
  await expect(page.locator('#ps3-progress [data-ps3-record]')).toHaveCount(0);
  const input=await editLinkSummary(page);await input.fill('QA cancelled');
  const row=page.locator('#ps3-progress [data-basket-link="version-link"]');await row.locator('[data-link-summary-cancel]').click();
  await expect(row.locator('[data-link-summary-form]')).toHaveCount(0);await expect(row).toContainText('QA linked summary');
  const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());return d.dismiss()});const reload=page.waitForEvent('framenavigated',f=>f===page.mainFrame());
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();await reload;expect(dialogs).toEqual([]);
});
test('calendar color-only draft confirms before reload',async({page})=>{
  await boot(page,{connected:true});await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();await page.locator('#newEventBtn').click();
  const colors=page.locator('#eventGoogleColor [role="radio"]');await expect(colors.nth(1)).toBeVisible();await colors.nth(1).click();
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();
  expect(await answerAsk(page,false)).toContain('저장하지 않은 내용');await expect(colors.nth(1)).toHaveAttribute('aria-checked','true');
});
test('file dropped into library upload confirms before reload',async({page})=>{
  await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();await clickView(page,'library');await page.locator('#newDocumentBtn').click();
  await page.locator('#libraryDropzone').evaluate(el=>{const data=new DataTransfer();data.items.add(new File(['QA'],'qa.txt',{type:'text/plain'}));el.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}))});
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();
  expect(await answerAsk(page,false)).toContain('저장하지 않은 내용');
});

test('notice participates in an open modal keyboard focus cycle',async({page})=>{
  await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();await page.locator('#newEventBtn').click();
  const modal=page.locator('#eventModal');await expect(notice(page)).toBeVisible();
  const dismiss=notice(page).locator('[data-version-dismiss]');await dismiss.focus();await dismiss.press('Tab');await expect(modal.locator('[data-close="eventModal"]')).toBeFocused();
  await modal.locator('[data-close="eventModal"]').press('Shift+Tab');await expect(dismiss).toBeFocused();
});

test('connected calendar initializes without becoming an unsaved draft',async({page})=>{
  await boot(page,{connected:true});await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();await page.locator('#newEventBtn').click();
  await expect(page.locator('#eventGoogleColor [role="radio"]').nth(1)).toBeVisible();
  const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());return d.dismiss()});const reload=page.waitForEvent('framenavigated',f=>f===page.mainFrame());
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();await reload;expect(dialogs).toEqual([]);
});

test('restoring original calendar color removes the unsaved draft',async({page})=>{
  await boot(page,{connected:true});await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();await page.locator('#newEventBtn').click();
  const colors=page.locator('#eventGoogleColor [role="radio"]');await expect(colors.nth(1)).toBeVisible();const original=await colors.evaluateAll(nodes=>nodes.findIndex(n=>n.getAttribute('aria-checked')==='true'));
  await colors.nth((original+1)%await colors.count()).click();await colors.nth(original).click();
  const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());return d.dismiss()});const reload=page.waitForEvent('framenavigated',f=>f===page.mainFrame());
  await notice(page).getByRole('button',{name:'최신화',exact:true}).click();await reload;expect(dialogs).toEqual([]);
});

test('late-created task modal connects its last control to the notice in both directions',async({page})=>{
  await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/google-tasks**',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({connected:true,authorized:true,pending_scope:'all',tasks:[],links:[]})}));
  await clickView(page,'tasks');await expect(page.locator('#gtTaskSection')).toBeVisible();await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());const last=page.locator('#gtSaveBtn');await expect(last).toBeEnabled();
  await page.locator('#gtTaskModal').evaluate(el=>document.body.appendChild(el));
  await last.focus();await last.press('Tab');await expect(notice(page).locator('[data-version-reload]')).toBeFocused();
  await notice(page).locator('[data-version-reload]').press('Shift+Tab');await expect(last).toBeFocused();
});
// UI-앱안알림 1단계: 알림 줄 자리 주인(notice-bar.js)은 하나. 급한 손님이 오면 그 줄만 보이고, 빠지면 업데이트 안내가 다시 보인다.
// 줄이 없어지면 body 여백·PC 메뉴 보정도 함께 풀린다. 폰(폴드 접음)·폴드 펼침·PC 세 폭.
for(const width of [390,900,1280])test(`one notice bar owner shows the most urgent line only at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:844});await boot(page);await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  const state=()=>page.evaluate(()=>{
    const bar=document.getElementById('noticeBar'),nav=document.querySelector('#appView>.app-nav');
    return {bars:document.querySelectorAll('#noticeBar').length,open:document.body.classList.contains('kptu-notice-bar-open'),
      pad:parseFloat(getComputedStyle(document.body).paddingTop),height:bar?Math.round(bar.getBoundingClientRect().height):0,
      shown:bar?[...bar.children].filter(el=>!el.hidden).map(el=>el.id):[],navTop:nav&&getComputedStyle(nav).position!=='static'&&nav.getClientRects().length?Math.round(nav.getBoundingClientRect().top):null};
  });
  const withVersion=await state();
  expect(withVersion).toMatchObject({bars:1,open:true,shown:['versionNotice']});
  expect(withVersion.pad).toBe(withVersion.height);
  await page.evaluate(()=>{const el=document.createElement('aside');el.id='qaUrgentLine';el.className='kptu-notice-line';el.innerHTML='<span role="status">QA 급한 줄</span>';window.KPTUNoticeBar.put('qa',{priority:10,element:el})});
  expect(await state()).toMatchObject({bars:1,open:true,shown:['qaUrgentLine']});
  await expect(notice(page)).toBeHidden();
  await page.evaluate(()=>window.KPTUNoticeBar.remove('qa'));
  expect(await state()).toMatchObject({bars:1,shown:['versionNotice']});
  await page.locator('[data-version-dismiss]').click();
  const none=await state();
  expect(none).toMatchObject({bars:0,open:false,pad:0,height:0});
  if(width>760&&withVersion.navTop!==null)expect(withVersion.navTop-none.navTop).toBe(withVersion.height);
});

// UPD1(요청 #3724, docs/design/update-auto-swap.md 추천안 A): 새 판을 알고 있고 쓰던 내용이 없으면 화면을 떠날 때·돌아올 때 저절로 바꾼다.
// 보고 있는 동안에는 줄만 보이고, 쓰던 내용이 있으면 바꾸지 않는다(묻는 창도 띄우지 않는다). 저장(또는 비우기)한 뒤 떠나면 바꾼다.
async function setShown(page,state){
  await page.evaluate(s=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:s});document.dispatchEvent(new Event('visibilitychange'))},state);
}
// 다시 읽기가 시작되면 'load'가 온다. 오지 않아야 하는 경우는 같은 화면에서 표시 하나를 남겨 두고 잠깐 뒤에도 남아 있는지 본다.
async function stays(page){
  await page.evaluate(()=>{window.__updSame=true});
  await page.waitForTimeout(400);
  expect(await page.evaluate(()=>window.__updSame===true)).toBe(true);
}
// UPDKEEP(2026-12-15 사용자 결정 '오래 떠났을 때만 바꾸기'): 떠나는 순간에는 바꾸지 않고, 돌아왔을 때 30분 이상 숨어 있었으면 바꾼다.
// 가짜 시계(page.clock)로 숨어 있던 시간을 보낸다. 떠나는 순간 다시 읽기가 없는지도 여기서 본다.
const LONG_AWAY=31*60*1000,SHORT_AWAY=29*60*1000;
async function leaveFor(page,ms){
  await setShown(page,'hidden');await stays(page);
  await advance(page,ms);
}
test('UPDKEEP: new version seen while in use keeps the line; leaving does not swap; coming back after 31 minutes swaps',async({page})=>{
  await boot(page);await page.clock.install();await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  await stays(page);
  await leaveFor(page,LONG_AWAY);
  const reloaded=page.waitForEvent('load');await setShown(page,'visible');await reloaded;
});
test('UPDKEEP: coming back after 29 minutes keeps the screen as it was',async({page})=>{
  await boot(page);await page.clock.install();await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  await leaveFor(page,SHORT_AWAY);
  await setShown(page,'visible');await stays(page);
  await expect(notice(page)).toBeVisible();
  // 다시 떠났다 오래 있다 돌아오면 그때 바뀐다(숨은 시각은 떠날 때마다 새로 잰다).
  await leaveFor(page,LONG_AWAY);
  const reloaded=page.waitForEvent('load');await setShown(page,'visible');await reloaded;
});
test('UPDKEEP: a short trip away twice does not add up to a long one',async({page})=>{
  await boot(page);await page.clock.install();await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  await leaveFor(page,20*60*1000);await setShown(page,'visible');await stays(page);
  await advance(page,20*60*1000);
  await leaveFor(page,20*60*1000);await setShown(page,'visible');await stays(page);
});
test('UPD1: coming back after a long time with nothing unsaved swaps at once',async({page})=>{
  await boot(page);await page.clock.install();
  await response(page,current);await leaveFor(page,LONG_AWAY);await response(page,current+1);
  const reloaded=page.waitForEvent('load');await setShown(page,'visible');await reloaded;
});
test('UPD1: unsaved input blocks the automatic swap without asking even after 31 minutes; after it is cleared a long trip swaps',async({page})=>{
  await boot(page);await page.clock.install();await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();
  await page.locator('#newEventBtn').click();
  const field=page.locator('#eventTitle');await field.fill('Unsaved QA');await field.blur();
  const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());return d.dismiss()});
  await leaveFor(page,LONG_AWAY);await setShown(page,'visible');await stays(page);
  await expect(field).toHaveValue('Unsaved QA');await expect(page.locator('.kptu-ask')).toHaveCount(0);expect(dialogs).toEqual([]);
  await field.fill('');await field.blur();
  await leaveFor(page,LONG_AWAY);
  const reloaded=page.waitForEvent('load');await setShown(page,'visible');await reloaded;
});
test('UPD1: unsaved project draft blocks the automatic swap without a confirm window',async({page})=>{
  await boot(page);await page.clock.install();await response(page,current+1);await visible(page);await expect(notice(page)).toBeVisible();await openProject(page);
  const input=await editLinkSummary(page);await input.fill('QA record');await input.blur();
  const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());return d.dismiss()});
  await leaveFor(page,LONG_AWAY);await setShown(page,'visible');await stays(page);
  expect(dialogs).toEqual([]);expect(await input.inputValue()).toBe('QA record');
});

// UPD2(2026-12-09 사용자 결정 A안 확정): 저절로 바꾸기는 운영자가 아닌 이용자에게도 켠다. 이용자에게는 줄이 없다(2026-11-15 결정 유지).
// 이용자는 '운영자 아님' 답을 한 번 받으면 서버 허용 표를 다시 묻지 않고, 새 판을 안 뒤에는 index.html도 더 받지 않는다.
test('UPD2: a non-operator user gets no line but coming back after a long time swaps to the new version',async({page})=>{
  const featureCalls={n:0};
  await boot(page,{operator:false,featureCalls});await page.clock.install();
  const asked=featureCalls.n;
  await response(page,current+1);await visible(page);await settled(page);
  await stays(page);await expect(notice(page)).toHaveCount(0);
  // 새 판을 안 뒤로는 확인 요청도 허용 표 물음도 늘지 않는다.
  const started=await page.evaluate(()=>window.__versionChecks.started);
  await advance(page,CHECK_GAP);await visible(page);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await stays(page);
  expect(await page.evaluate(()=>window.__versionChecks.started)).toBe(started);
  expect(featureCalls.n).toBe(asked);
  await leaveFor(page,LONG_AWAY);
  const reloaded=page.waitForEvent('load');await setShown(page,'visible');await reloaded;
});
test('UPD2: a non-operator user coming back after a long time swaps at once',async({page})=>{
  await boot(page,{operator:false});await page.clock.install();
  await response(page,current);await leaveFor(page,LONG_AWAY);await response(page,current+1);
  const reloaded=page.waitForEvent('load');await setShown(page,'visible');await reloaded;
  await expect(notice(page)).toHaveCount(0);
});
test('UPD2: a non-operator user writing in a dialog keeps the old version without a question',async({page})=>{
  await boot(page,{operator:false});await page.clock.install();await response(page,current+1);await visible(page);await settled(page);
  await page.locator('#newEventBtn').click();
  const field=page.locator('#eventTitle');await field.fill('Unsaved QA');await field.blur();
  const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());return d.dismiss()});
  await leaveFor(page,LONG_AWAY);await setShown(page,'visible');await stays(page);
  await expect(field).toHaveValue('Unsaved QA');await expect(page.locator('.kptu-ask')).toHaveCount(0);expect(dialogs).toEqual([]);
  await expect(notice(page)).toHaveCount(0);
});
// 창 밖 화면 안 글칸(업무일지 줄·주간 보고 칸·기록 창처럼 화면이 따로 알리지 않는 곳)도 저절로 바꾸기에서는 쓰던 것으로 본다.
// 시험용 글칸 하나를 화면에 붙여 같은 추적을 본다(고르기 칸·찾기 칸은 세지 않는다).
test('UPD2: unsaved text in an on-screen field outside dialogs blocks the automatic swap',async({page})=>{
  await boot(page,{operator:false});await page.clock.install();await response(page,current+1);await visible(page);await settled(page);
  await page.evaluate(()=>{for(const [id,html] of [['updLine','<textarea id="updLine" aria-label="QA line"></textarea>'],['updFind','<input id="updFind" type="search" aria-label="QA find">']]){const box=document.createElement('div');box.innerHTML=html;document.querySelector('#calendarView').prepend(box.firstChild)}});
  await page.locator('#updFind').fill('find');await page.locator('#updFind').blur();
  await page.locator('#updLine').fill('Unsaved line');await page.locator('#updLine').blur();
  await leaveFor(page,LONG_AWAY);await setShown(page,'visible');await stays(page);
  await expect(page.locator('#updLine')).toHaveValue('Unsaved line');
  await page.locator('#updLine').fill('');await page.locator('#updLine').blur();
  await leaveFor(page,LONG_AWAY);
  const reloaded=page.waitForEvent('load');await setShown(page,'visible');await reloaded;
});
