import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
// 구글 연결 줄(app/link-state.js·notice-lines.js)이 까닭을 가르는지, [연결]·[다시 연결]을 누르면 실제로 연결이 시작되는지. 서버·구글은 모두 흉내다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',CONSENT='https://accounts.google.com/o/oauth2/v2/auth?state=fake';
const line=page=>page.locator('#noticeBar [data-notice="link"]');
const text=page=>line(page).getByRole('status');
const REFUSED={status:400,json:{error:'Google 재인증이 필요합니다. (토큰 갱신 실패)'}};
const NO_TASKS={json:{connected:true,authorized:false,needs_reconnect:true,tasks:[]}};
const NO_CALENDAR={json:{connected:true,events:[],calendars:[],selected:['primary'],colors:{},eventColors:{},warning:'Google Calendar 편집 권한이 필요합니다. Google 계정을 다시 연결해 주세요.',scope_missing:true}};
const SHOT=(page,name)=>process.env.SHOT_DIR?page.screenshot({path:`${process.env.SHOT_DIR}/${name}-${page.viewportSize().width}.png`}):null;
const EXPIRED='구글 연결이 끊겨 일정·할 일 저장이 안 돼요';

// 흉내 구글: tasks·calendar 답을 시험이 바꾼다(null = 바탕 흉내 서버가 답함 = 잘 됨). starts = 연결 시작을 부른 함수.
async function open(page,{width=1280,tasks=null,calendar=null,view=null,first=null}={}){ // first: 그 화면으로 바로 시작(홈의 읽기 없이)
  await page.setViewportSize({width,height:844});
  const g={tasks,calendar,starts:[],start:{json:{url:CONSENT}},reads:{tasks:0,calendar:0}};
  await openHome(page);
  for(const kind of ['tasks','calendar'])await page.route(u=>u.origin===SB&&u.pathname===`/functions/v1/google-${kind}`,route=>{
    const req=route.request(),action=new URL(req.url()).searchParams.get('action');
    if(req.method()==='GET'&&action==='start'){g.starts.push(kind);return route.fulfill(g.start)}
    if(req.method()!=='GET')return route.fallback();
    g.reads[kind]++;return g[kind]?route.fulfill(g[kind]):route.fallback();
  });
  await page.route('https://accounts.google.com/**',route=>route.fulfill({contentType:'text/html',body:'<title>동의</title>'}));
  if(first)await page.goto(new URL(`?view=${first}`,page.url()).href);else await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  if(view)await page.evaluate(v=>window.KPTURouter.go(v),view);
  return g;
}
const back=page=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange'))); // 다른 앱에 갔다가 돌아옴
const fits=async page=>{
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  expect(await text(page).evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
};

for(const width of [412,1280])test.describe(`${width}px`,()=>{
  test('구글이 토큰 갱신을 거절하면 홈에서 바로 끊김 줄, 다시 연결하고 돌아오면 바로 꺼진다',async({page})=>{
    const g=await open(page,{width,tasks:REFUSED,calendar:REFUSED});
    await expect(text(page)).toHaveText(EXPIRED);
    await fits(page);await SHOT(page,'expired');
    // 아직 끊겨 있으면 돌아와도 그대로
    const before=g.reads.tasks;await back(page);await expect.poll(()=>g.reads.tasks).toBeGreaterThan(before);
    await expect(line(page)).toBeVisible();
    g.tasks=g.calendar=null;await back(page);
    await expect(line(page)).toHaveCount(0);
  });

  test('되묻는 중에 다시 연결하고 돌아오면 끝난 뒤 한 번만 더 묻고 꺼진다',async({page})=>{
    const g=await open(page,{width,tasks:REFUSED,calendar:REFUSED});
    await expect(text(page)).toHaveText(EXPIRED);
    await page.waitForFunction(()=>window.KPTUGoogleTasks?.recheckLink);
    // 되묻기의 답을 붙잡는다: 첫 물음은 끊긴 때의 답, 그 뒤는 다시 연결된 답
    await page.evaluate(()=>{const G=window.KPTUGoogleTasks,real=G.recheckLink;window.__asks=0;G.recheckLink=async()=>{const n=++window.__asks;await real();if(n===1)await new Promise(done=>{window.__release=done})}});
    await back(page);await page.waitForFunction(()=>window.__release);
    g.tasks=g.calendar=null;
    await back(page);await back(page);await back(page);
    expect(await page.evaluate(()=>window.__asks)).toBe(1);
    await page.evaluate(()=>window.__release());
    await expect(line(page)).toHaveCount(0);
    expect(await page.evaluate(()=>window.__asks)).toBe(2);
  });

  test('할 일 권한만 빠지면 무엇이 안 되는지 한 줄, [다시 연결]은 바로 구글 동의 화면으로',async({page})=>{
    const g=await open(page,{width,tasks:NO_TASKS});
    await expect(text(page)).toHaveText('구글 할 일 권한이 빠져 할 일을 못 읽어요. 다시 연결할 때 모두 체크해 주세요');
    await fits(page);await SHOT(page,'tasks-scope');
    await line(page).getByRole('button',{name:'다시 연결'}).click();
    await page.waitForURL(/accounts\.google\.com/);
    expect(g.starts).toEqual(['tasks']);
  });

  for(const view of [null,'calendar'])test(`캘린더 권한만 빠지면 ${view||'홈'}에서 일정 한 줄, 고치고 돌아오면 꺼진다`,async({page})=>{
    const g=await open(page,{width,calendar:NO_CALENDAR,first:view});
    await expect(text(page)).toHaveText('구글 캘린더 권한이 빠져 일정을 못 읽어요. 다시 연결할 때 모두 체크해 주세요');
    if(view)await expect(page.locator('#calendarView')).toBeVisible();
    await fits(page);if(view)await SHOT(page,'calendar-scope');
    g.calendar=null;await back(page);
    await expect(line(page)).toHaveCount(0);
  });

  test('둘 다 빠지면 한 줄로 묶는다',async({page})=>{
    await open(page,{width,tasks:NO_TASKS,calendar:NO_CALENDAR});
    await expect(text(page)).toHaveText('구글 권한이 빠져 일정·할 일을 못 읽어요. 다시 연결할 때 모두 체크해 주세요');
    await fits(page);await SHOT(page,'both-scope');
  });

  for(const [name,reply] of [['갱신이 잠깐 안 됨',{status:400,json:{error:'Google 토큰 갱신 실패'}}],['사용량 제한',{status:400,json:{error:'Google Tasks 요청 실패 (403)'}}],['서버 오류',{status:503,json:{error:'x'}}]])test(`${name}: 줄이 켜지지도, 켜진 줄이 꺼지지도 않는다`,async({page})=>{
    const g=await open(page,{width,tasks:reply,calendar:reply,view:'tasks'});
    await page.waitForFunction(()=>window.KPTUGoogleTasks?.recheckLink);
    await page.evaluate(()=>window.KPTUGoogleTasks.recheckLink()); // 실패한 읽기 하나가 끝까지 온 뒤에도
    expect(g.reads.tasks).toBeGreaterThan(0);
    await expect(line(page)).toHaveCount(0);
    // 끊김이 확인된 뒤의 잠깐 오류는 줄을 끄지 않는다
    g.tasks=REFUSED;await page.evaluate(()=>window.KPTUGoogleTasks.recheckLink());
    await expect(text(page)).toHaveText(EXPIRED);
    g.tasks=reply;await page.evaluate(()=>window.KPTUGoogleTasks.recheckLink());
    await expect(text(page)).toHaveText(EXPIRED);
  });

  test('연결을 시작하지 못하면 줄은 남고 까닭이 보인다',async({page})=>{
    const g=await open(page,{width,tasks:REFUSED});
    g.start={status:400,json:{error:'시험'}};
    await line(page).getByRole('button',{name:'다시 연결'}).click();
    await expect(text(page)).toHaveText('연결을 시작하지 못했어요. 잠시 뒤 다시 해 주세요');
    await expect(line(page).getByRole('button',{name:'다시 연결'})).toBeEnabled();
  });

  test('노트 달력 칸의 [연결]: 일정 화면을 거쳐 바로 연결, 시작하지 못하면 연결 단추가 있는 칸을 펼친다',async({page})=>{
    const g=await open(page,{width,calendar:{json:{connected:false}},view:'basket'});
    await expect(page.locator('#basketView')).toBeVisible();
    const press=()=>page.evaluate(async()=>{
      const src=performance.getEntriesByType('resource').map(r=>r.name).find(n=>/\/google-link\.js/.test(n));
      (await import(src||new URL('./google-link.js',document.baseURI).href)).connectCalendarFromAway();
    });
    g.start={status:400,json:{error:'시험'}};
    await press();
    await expect(page.locator('#googleConnectBtn')).toBeVisible();
    await SHOT(page,'note-connect');
    expect(g.starts).toEqual(['calendar']);
    g.start={json:{url:CONSENT}};
    await page.evaluate(()=>window.KPTURouter.go('basket'));await expect(page.locator('#basketView')).toBeVisible();
    await press();
    await page.waitForURL(/accounts\.google\.com/);
  });

  test('내 기록 백업 장의 [드라이브 연결]은 바로 드라이브 연결을 시작한다. 끊긴 때도 [드라이브 다시 연결]',async({page})=>{
    await installViewPrefsServer(page,{record_backup:{auto:false,intro:true}});
    await open(page,{width});
    let status={json:{ok:true,connected:false,last_at:null,kinds:[{key:'notes',label:'노트',note:null,count:3,default:true}]}},start={status:403,json:{error:'시험'}};const starts=[];
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/record-backup',route=>route.request().method()==='OPTIONS'?route.fulfill({status:204}):route.fulfill(status));
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/public-policy-drive',route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204});
      starts.push(route.request().postDataJSON().action);return route.fulfill(start);
    });
    const panel=page.locator('#psBackupPanel'),go=()=>page.evaluate(()=>window.KPTURouter.go('profile',{sub:'backup'}));
    await go();
    await expect(panel.getByRole('button',{name:/^드라이브 연결/})).toBeVisible();await SHOT(page,'backup-connect');
    await panel.getByRole('button',{name:/^드라이브 연결/}).click();
    await expect(panel.getByRole('alert')).toHaveText('드라이브 연결을 시작하지 못했어요. 잠시 뒤 다시 해 주세요');
    await expect(page.locator('#profileView')).toBeVisible();
    // 연결했던 드라이브가 끊기면 상태 읽기가 409로 온다 — 예전에는 [다시]만 있었다.
    status={status:409,json:{error:'DRIVE_AUTH_EXPIRED'}};start={json:{url:CONSENT}};
    await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);await go();
    await expect(panel.getByRole('button',{name:/^드라이브 다시 연결/})).toBeVisible();await SHOT(page,'backup-reconnect');
    await panel.getByRole('button',{name:/^드라이브 다시 연결/}).click();
    await page.waitForURL(/accounts\.google\.com/);
    expect(starts).toEqual(['drive-start','drive-start']);
  });

  test('원드라이브가 풀렸을 때 [다시 연결]은 단추 없는 사진 화면이 아니라 바로 마이크로소프트로',async({page})=>{
    await open(page,{width});
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/onedrive-photos',route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204});
      const action=route.request().postDataJSON()?.action;
      if(action==='status')return route.fulfill({json:{configured:true,connected:true,whole:true,folder:{name:'QA'}}});
      if(action==='auth-start')return route.fulfill({json:{url:'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state=fake'}});
      return route.fulfill({status:424,json:{error:'onedrive_auth_expired'}});
    });
    await page.route('https://login.microsoftonline.com/**',route=>route.fulfill({contentType:'text/html',body:'<title>동의</title>'}));
    await page.evaluate(()=>window.KPTURouter.go('photos'));
    await expect(text(page)).toHaveText('원드라이브 연결이 풀려 사진을 못 읽어요');
    await line(page).getByRole('button',{name:'다시 연결'}).click();
    await page.waitForURL(/login\.microsoftonline\.com.*state=fake(~|%7E)photos/);
  });
});
