// 텔레그램 봇 [열기] 주소(2026-12-26 사용자 요청): 메모·사업 기록이 홈으로 가던 것을, 봇이 만드는 주소마다 그 기록이 바로 열리게.
// 주소는 봇 코드(open-path.mjs)가 만든 그대로 쓴다. 이름·내용은 모두 지어낸 것. 폰 앱은 흉내(사용자 에이전트만).
import {test,expect} from '@playwright/test';
import {linkFixture,reading,O,UP,R1,D1,P1,U} from './helpers/record-links-fixture.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {plantsServer} from './helpers/plants-server.mjs';
import {U as W} from './helpers/wardrobe-server.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {openPath} from '../../supabase/functions/_shared/tg-bot/open-path.mjs';

const MEMO=U(7,21),BIZ=U('b',1),READ=U('c',1),PLANT=U(7,31),PLANTS=U(1,31),NONE=U('d',9);
const at='2026-10-06T01:00:00Z';
const EV={id:'botevent1',calendarId:'work@group.example',summary:'가상 간담회',title:'가상 간담회',start:'2026-11-20T14:00:00+09:00',end:'2026-11-20T15:00:00+09:00',allDay:false,status:'confirmed'};
const ANDROID='Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.65';
const shot=(page,name)=>process.env.KPTU_SHOTS?page.screenshot({path:`${process.env.KPTU_SHOTS}/${name}.png`}):null;
const row=(id,kind,title,over={})=>({id,workspace_id:'w',kind,title:kind==='note'?title:null,raw_text:title,doc:null,attachments:[],ai_export_allowed:true,archived_at:null,deleted_at:null,occurred_at:at,created_at:at,updated_at:at,tags:[],metadata:{},parent_note_id:null,...over});

async function boot(page,width){
  const f=await linkFixture(page,width,{notes:[row(MEMO,'basket','가상 봇 메모')],readings:[reading(READ,'가상 저장한 기사')],events:[EV]});
  f.tables.app_business_records=[{id:BIZ,workspace_id:'w',space_id:P1,space:{name:'가상 임금 교섭'},day:'2026-10-06',end_day:null,body:'가상 봇 사업 기록',source_kind:'user',source_id:null,deleted_at:null,created_at:at,updated_at:at}];
  return f;
}
const current=page=>page.evaluate(()=>window.KPTURouter.current);
const back=page=>page.evaluate(()=>window.KPTURouter.back());
// 기록마다: 봇이 만드는 주소 → 그 기록이 보이는 자리, 그 화면 이름.
const CASES={
  '메모':{path:openPath('update',MEMO),view:'basket',shown:p=>expect(p.locator('#basketView')).toContainText('가상 봇 메모')},
  '조직 기록':{path:openPath('org_record',UP,{org:O}),view:'team',shown:async p=>{await expect(p.locator('#wdTitle')).toHaveText('가상지부');await expect(p.locator(`#wdUpdates [data-wd-up="${UP}"]`)).toBeInViewport()}},
  '조직 기록(조직 번호 모름)':{path:openPath('org_record',UP),view:'team',shown:p=>expect(p.locator(`#wdUpdates [data-wd-up="${UP}"]`)).toBeInViewport()},
  '사업 기록':{path:openPath('business_record',BIZ),view:'meetings',shown:async p=>{await expect(p.locator('#kptuRecordSheet')).toBeVisible();await expect(p.locator('#kptuRecordSheet')).toContainText('가상 봇 사업 기록');await expect(p.locator('#kptuRecordSheet')).toContainText('가상 임금 교섭')}},
  '사업 보고':{path:`?view=meetings&meeting=${R1}`,view:'meetings',shown:async p=>{await expect(p.locator('#meetingRoundDetailModal')).toBeVisible();await expect(p.locator('#meetingRoundDetailModal')).toHaveAttribute('data-meeting-id',R1)}},
  '저장한 글':{path:openPath('reading',READ),view:'reading',shown:p=>expect(p.locator('[data-rd-detail]')).toContainText('둘째 문단')},
  '자료실 파일':{path:openPath('file',D1,{folder:U(1,1)}),view:'library',shown:async p=>{await expect(p.locator('#kptuRecordSheet')).toBeVisible();await expect(p.locator('#kptuRecordSheet')).toContainText('가상 초안 파일')}},
  '일정':{path:openPath('google_event',EV.id,{day:'2026-11-20'}),view:'calendar',shown:async p=>{await expect(p.locator('#ciGoogleModal')).toBeVisible();await expect(p.locator('#ciGoogleTitle')).toHaveValue('가상 간담회')}},
};

for(const width of [1280,412,344])test.describe(`봇 [열기] 주소를 새로 열기 ${width}`,()=>{
  test.use({hasTouch:width<761});
  test.setTimeout(90000);
  for(const [name,c] of Object.entries(CASES))test(`${name}: 그 기록이 열리고, 뒤로가기는 그 화면을 거쳐 홈 ${width}`,async({page})=>{
    const f=await boot(page,width);
    await page.goto('about:blank');await page.goto(`${testOrigin}/app/${c.path}`);
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
    await c.shown(page);
    expect(await current(page)).toBe(c.view);
    await expect(page).not.toHaveURL(/[?&](rec|event|meeting)=/); // 새로고침에 다시 열리지 않는다
    await shot(page,`${name.replace(/[^가-힣]/g,'')}-${width}`);
    // 폰: 뒤로 한 번 = 그 화면(기록만 닫힘), 한 번 더 = 홈. PC에서 기록 칸을 쌓지 않는 창은 한 번에 홈.
    const place=()=>page.evaluate(()=>`${window.KPTURouter.current}:${navigation.currentEntry.index}`);
    const settled=async()=>{let was='',now=await place();while(was!==now){was=now;await page.waitForTimeout(400);now=await place()}return now}; // 창의 기록 칸은 창이 뜬 바로 뒤에 붙는다
    const first=await settled();
    if(width<761)expect(first).toBe(`${c.view}:1`);
    if(first===`${c.view}:1`){await back(page);await expect.poll(place).toBe(`${c.view}:0`)}
    await back(page);await expect.poll(()=>current(page),{timeout:15000}).toBe('home');
    await expect(page.locator('.modal:visible')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
  test(`식물: 그 한 그루가 열린다 ${width}`,async({page})=>{
    await page.setViewportSize({width,height:860});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const srv=plantsServer(page,{});
    await openHome(page,{menuLayout:null,query:openPath('plant',W(201)),beforeLoad:srv.install});
    await expect(page.locator('#plantsView [data-lw-detail] [data-lw-title]')).toHaveValue('가상 몬스테라',{timeout:20000});
    expect(errors).toEqual([]);
  });
  test(`지워진 기록이면 말로 알리고 그 화면에 있다 ${width}`,async({page})=>{
    const f=await boot(page,width);
    await page.goto('about:blank');await page.goto(`${testOrigin}/app/${openPath('business_record',NONE)}`);
    await expect(page.getByText('글을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.').first()).toBeVisible({timeout:20000});
    expect(await current(page)).toBe('meetings');expect(f.errors).toEqual([]);
  });
});

test.describe('폰 앱이 떠 있을 때 봇 [열기]',()=>{
  test.use({userAgent:ANDROID,viewport:{width:412,height:860},hasTouch:true});
  test.setTimeout(90000);
  for(const [name,c] of Object.entries(CASES))test(`${name}: 다시 불러오지 않고 그 기록, 뒤로 한 번이면 보던 화면`,async({page})=>{
    const f=await boot(page,412);
    await page.waitForFunction(()=>typeof window.KPTUAppNav?.open==='function');
    await page.evaluate(()=>{window.__samePage=true});
    expect(await page.evaluate(q=>window.KPTUAppNav.open(q),c.path)).toBe(true);
    await c.shown(page);
    expect(await page.evaluate(()=>window.__samePage===true)).toBe(true);
    await back(page);await expect.poll(()=>current(page)).toBe('home');
    expect(f.errors).toEqual([]);
  });
  test('할 일: 다른 화면에서도, 이미 할 일 화면이어도 그 할 일 창',async({page})=>{
    const f=await boot(page,412),task=(id,title)=>({id,title,taskListId:'l1',taskListTitle:'업무',due:'2026-10-06T00:00:00.000Z',notes:'',status:'needsAction',source:'google-task'});
    await page.route('**/functions/v1/google-tasks**',r=>r.fulfill({json:{connected:true,authorized:true,needs_reconnect:false,tasks:[task('botTask_1','가상 첫 할 일'),task('botTask_2','가상 둘째 할 일')]}}));
    await page.waitForFunction(()=>typeof window.KPTUAppNav?.open==='function');
    for(const [id,title] of [['botTask_1','가상 첫 할 일'],['botTask_2','가상 둘째 할 일']]){
      expect(await page.evaluate(q=>window.KPTUAppNav.open(q),openPath('google_task',id))).toBe(true);
      await expect(page.locator('#gtTaskModal')).toBeVisible();await expect(page.locator('#gtEditTitle')).toHaveValue(title);
    }
    expect(f.errors).toEqual([]);
  });
  test('할 일 · 업무일지 그날 · 식물: 그 화면으로 옮기고 다시 불러오지 않는다',async({page})=>{
    const f=await boot(page,412);
    f.tables.app_notes.push(row(PLANT,'note','가상 나무',{metadata:{folder_id:PLANTS}}));
    await page.waitForFunction(()=>typeof window.KPTUAppNav?.open==='function');
    await page.evaluate(()=>{window.__samePage=true});
    for(const [path,view] of [[openPath('google_task','botTask_1'),'tasks'],[openPath('work',null,{day:'2026-10-05'}),'home'],[openPath('plant',PLANT),'plants']]){
      expect(await page.evaluate(q=>window.KPTUAppNav.open(q),path),path).toBe(true);
      await expect.poll(()=>current(page),{message:path}).toBe(view);
    }
    expect(await page.evaluate(()=>window.__samePage===true)).toBe(true);
    expect(f.errors).toEqual([]);
  });
});
