// FEEDBACK-의견보내기 PR5(사용자 11/15 18:13 '가'): 계정 메뉴 맨 아래 '의견 보내기'(모두) · 운영자 '받은 의견'.
// 서버는 page.route로 흉내 낸다(보내기 app_feedback_send — 보낸 사람은 서버가 정함, 읽기 app_feedback_* — 운영자만).
// 화면 사진은 docs/design/screens/s62-19/에 남긴다(폰 412·폴드 펼침 880·PC 1280).
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import {serveBuiltShell} from './helpers/built-shell.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import {openSettings} from './helpers/shell-navigation.mjs';

const origin=appOrigin;
const SHOTS=process.env.S62_19_SHOTS?'docs/design/screens/s62-19/':'test-results/';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64');
const ITEMS=[
  {id:'f2',email:'user-a@example.test',created_at:'2026-11-15T09:10:00Z',screen:'사진',device:'fold',client:'app',version:'abc123',body:'사진 화면에서 별표가 안 눌려요.\n두 번 눌러야 돼요.',photos:1,done_at:null},
  {id:'f1',email:'user-b@example.test',created_at:'2026-11-15T08:00:00Z',screen:'홈',device:'phone',client:'browser',version:'',body:'홈 입력칸 글자가 작아요',photos:0,done_at:null}
];
async function boot(page,{operator=false,view='calendar'}={}){
  const calls=[];
  await serveBuiltShell(page,origin);
  const user={id:'fb-user',email:'fb@example.org'},workspace={id:'fb-workspace',name:'QA',slug:'qa'};
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**',route=>{
    const req=route.request(),path=new URL(req.url()).pathname;let data=[];
    if(path.startsWith('/rest/v1/rpc/app_feedback'))calls.push({path,body:req.postDataJSON?.()??null});
    if(path==='/auth/v1/token')data={access_token:'qa',refresh_token:'qa-refresh',expires_in:86400,expires_at:Math.floor(Date.now()/1000)+86400,user};
    else if(path==='/auth/v1/user')data=user;
    else if(path==='/rest/v1/app_workspace_members')data=[{workspace_id:workspace.id,user_id:user.id,role:'owner'}];
    else if(path==='/rest/v1/app_workspaces')data=[workspace];
    else if(path==='/rest/v1/app_profiles')data=[{user_id:user.id,display_name:'QA'}];
    else if(path==='/rest/v1/rpc/app_my_features')data=operator?['dev_inbox']:[];
    else if(path==='/rest/v1/rpc/app_feedback_send')data='f3';
    else if(path.startsWith('/rest/v1/rpc/app_feedback_')){
      if(!operator)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({code:'42501',message:'OPERATOR_FEATURE_REQUIRED'})});
      if(path.endsWith('app_feedback_list'))data=ITEMS;
      else if(path.endsWith('app_feedback_open_count'))data=2;
      else if(path.endsWith('app_feedback_photo'))data={mime:'image/png',data:PNG.toString('base64')};
      else data=true;
    }
    else if(path==='/functions/v1/push-notifications')data={enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'};
    else if(path.startsWith('/functions/'))data={connected:false,enabled:false,tasks:[],events:[],calendars:[]};
    return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  await openSignedIn(page, origin+`/app/?view=${view}`, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  return calls;
}
// UIU3(요청 3638 ① B): 의견 보내기·받은 의견 줄은 계정 메뉴가 아니라 설정 화면(?view=settings) 줄이다(PC 오른쪽 위 [⚙ 설정], 폰 [메뉴] 창 '설정').
const openAccount=page=>openSettings(page);

for(const width of [412,880,1280])test(`이용자: 설정 [의견 보내기] → 글·사진·자동 정보 → 서버로, 받은 의견 줄 없음 (${width}px)`,async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width,height:860});
  const calls=await boot(page);
  const panel=await openAccount(page);
  // 이용자 설정 화면에는 운영자 묶음(받은 의견)이 없다(숨김이 아니라 목록에 없음).
  await expect(page.locator('[data-feedback-inbox]')).toHaveCount(0);
  const entry=panel.locator('[data-feedback-open]');
  await expect(entry).toBeVisible();
  await entry.click();
  const modal=page.locator('#feedbackModal');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('운영팀만 봐요');
  await expect(modal.locator('.fb-auto')).toContainText(`함께 보내는 정보: 설정 · ${width<=760?'폰':width<=1100?'폴드':'PC'} · 브라우저 · 판 300`);
  await modal.getByRole('button',{name:'보내기',exact:true}).click();
  await expect(modal.locator('[data-sfm-status]')).toHaveText('보낼 글을 써 주세요');
  await modal.getByLabel('의견').fill('  사진 화면에서 별표가 안 눌려요  ');
  await modal.getByLabel('사진·화면 캡처 붙이기').setInputFiles({name:'shot.png',mimeType:'image/png',buffer:PNG});
  await expect(modal.locator('.fb-thumb img')).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  await page.screenshot({path:`${SHOTS}feedback-send-${width}.png`});
  await modal.getByRole('button',{name:'보내기',exact:true}).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText('보냈어요, 고맙습니다')).toBeVisible();
  const send=calls.find(c=>c.path.endsWith('app_feedback_send'));
  expect(send.body.p_body).toBe('사진 화면에서 별표가 안 눌려요');
  expect(send.body.p_context).toEqual({screen:'설정',device:width<=760?'phone':width<=1100?'fold':'pc',client:'browser',version:'300'});
  expect(send.body.p_photos).toHaveLength(1);
  expect(send.body.p_photos[0].mime).toBe('image/jpeg');
  expect(Object.keys(send.body).sort()).toEqual(['p_body','p_context','p_photos']);
  expect(calls.some(c=>/list|open_count|photo$|done/.test(c.path))).toBe(false);
});

// DEBT-RENDER ①(운영자 화면 막기): 주소로 열어도 화면을 받기 전에 홈으로 간다(view-loader.js VIEW_FEATURES). 서버 거절(42501)은 그대로.
test('이용자: 받은 의견 주소로 열어도 홈으로',async({page})=>{
  const calls=await boot(page,{view:'feedback'});
  await expect.poll(()=>page.evaluate(()=>window.KPTURouter?.current)).toBe('home');
  await expect(page.locator('#feedbackView')).toHaveCount(0);
  expect(calls.some(c=>/list|photo$|done/.test(c.path))).toBe(false);
});

test('이용자: 하루 상한이면 한 줄 안내, 창은 열린 채',async({page})=>{
  await boot(page);
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/rest/v1/rpc/app_feedback_send',route=>route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({code:'54000',message:'FEEDBACK_DAILY_LIMIT'})}));
  const panel=await openAccount(page);
  await panel.locator('[data-feedback-open]').click();
  const modal=page.locator('#feedbackModal');
  await modal.getByLabel('의견').fill('한 줄');
  await modal.getByRole('button',{name:'보내기',exact:true}).click();
  await expect(modal.locator('[data-sfm-status]')).toHaveText('오늘은 더 보낼 수 없어요. 내일 다시 보내 주세요');
  await expect(modal).toBeVisible();
});

for(const width of [412,880,1280])test(`운영자: 받은 의견 n → 목록·사진·처리함 (${width}px)`,async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width,height:860});
  const calls=await boot(page,{operator:true});
  const panel=await openAccount(page);
  const inbox=panel.locator('[data-feedback-inbox]');
  await expect(inbox).toBeVisible();
  await expect(inbox.locator('[data-feedback-count]')).toHaveText('2');
  await inbox.click();
  const view=page.locator('#feedbackView');
  await expect(view.locator('.fb-item')).toHaveCount(2,{timeout:15000});
  await expect(page).toHaveURL(/view=feedback/);
  const first=view.locator('.fb-item').first();
  await expect(first.locator('.fb-name')).toHaveText('user-a@example.test'); // S68-58: 보낸 사람은 이메일주소(이름 없음)
  await expect(first.locator('.fb-meta')).toContainText('사진 · 폴드 · 앱 · 판 abc123');
  await expect(first.locator('.fb-body')).toHaveText('사진 화면에서 별표가 안 눌려요.\n두 번 눌러야 돼요.');
  await first.getByRole('button',{name:'사진 1'}).click();
  await expect(first.locator('img.fb-img')).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  await page.screenshot({path:`${SHOTS}feedback-inbox-${width}.png`});
  await first.getByRole('button',{name:'처리함'}).click();
  await expect.poll(()=>calls.find(c=>c.path.endsWith('app_feedback_done'))?.body).toEqual({p_id:'f2',p_done:true});
  await view.getByRole('button',{name:'처리함',exact:true}).first().isVisible();
  await view.locator('[data-fb-filter="done"]').click();
  await expect.poll(()=>calls.filter(c=>c.path.endsWith('app_feedback_list')).at(-1)?.body).toEqual({p_state:'done'});
});

// DEBT-RENDER ①: 목록을 다시 읽는 중에 거르기를 바꾸거나(처리 전 → 처리함) 처리함을 누르면, 앞 읽기를 그대로 돌려주지 않고
// 새 조건으로 다시 읽는다(마지막 요청이 이김). 앞 읽기의 늦은 답이 뒤 화면을 덮지 않는다. 목록 읽기를 늦춰 겹침을 늘 만든다.
test('운영자: 목록을 읽는 중에 거르기를 바꾸면 새 조건으로 다시 읽고, 늦은 앞 답이 덮지 않는다',async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width:1280,height:860});
  const calls=await boot(page,{operator:true,view:'feedback'});
  const view=page.locator('#feedbackView');
  await expect(view.locator('.fb-item')).toHaveCount(2,{timeout:15000});
  // 지금부터 '처리 전' 읽기는 1.5초 늦게, '처리함' 읽기는 바로 답한다(처리함 목록은 한 줄).
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/rest/v1/rpc/app_feedback_list',async route=>{
    const body=route.request().postDataJSON();calls.push({path:'/rest/v1/rpc/app_feedback_list',body});
    if(body?.p_state==='open')await new Promise(r=>setTimeout(r,1500));
    const items=body?.p_state==='done'?[{...ITEMS[1],id:'f9',body:'처리한 의견',done_at:'2026-11-15T10:00:00Z'}]:ITEMS;
    return route.fulfill({contentType:'application/json',body:JSON.stringify(items)});
  });
  await view.locator('.fb-item').first().getByRole('button',{name:'처리함'}).click(); // 처리 뒤 '처리 전' 다시 읽기(늦음)가 떠남
  await expect.poll(()=>calls.filter(c=>c.path.endsWith('app_feedback_list')).at(-1)?.body).toEqual({p_state:'open'});
  await view.locator('[data-fb-filter="done"]').click(); // 그 읽기가 끝나기 전에 거르기를 바꿈
  await expect.poll(()=>calls.filter(c=>c.path.endsWith('app_feedback_list')).at(-1)?.body).toEqual({p_state:'done'});
  await expect(view.locator('.fb-item')).toHaveCount(1);
  await page.waitForTimeout(1800); // 늦은 '처리 전' 답이 와도
  await expect(view.locator('.fb-item')).toHaveCount(1); // 화면은 '처리함' 그대로
  await expect(view.locator('.fb-body')).toHaveText('처리한 의견');
});
