// 로그인 돌아오기(PKCE): 버튼을 누른 브라우저가 짝 값을 갖고, 돌아온 코드와 함께 내어 로그인한다. 앱 첫 화면·허락 화면·저장 창.
import {test,expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {fakeGoogle,pressGoogle} from './helpers/fake-google.mjs';

const APP=`${appOrigin}/app/`,SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const user={id:'pkce-user',email:'pkce@example.org'},AUTH_ID='auth-0123456789abcdef';
const STRAY='code=11111111-2222-4333-8444-555555555555&lr=synthetic-number-01';
async function server(page,s={saved:[],tokens:0}){
  await page.route(`${SB}/**`,route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const ok=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(path==='/auth/v1/token'){s.tokens++;return ok({message:'no'},400)}
    if(path==='/auth/v1/user')return ok(user);
    if(path===`/auth/v1/oauth/authorizations/${AUTH_ID}`)return ok({authorization_id:AUTH_ID,redirect_uri:'https://claude.ai/api/mcp/auth_callback',scope:'openid',client:{client_id:'claude-client',name:'Claude'}});
    if(path==='/rest/v1/app_mcp_settings')return ok([{workspace_id:'w1',enabled:false,revoked_before:null}]);
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:'w1',role:'owner',user_id:user.id,workspace:{id:'w1',slug:'private',name:'QA'}}]);
    if(path==='/rest/v1/app_workspaces')return ok([{id:'w1',slug:'private',name:'QA'}]);
    if(path==='/rest/v1/app_reading_items'&&req.method()==='POST'){const body=req.postDataJSON();s.saved.push(body.url);return ok([{id:'a6900000-0000-4000-8000-000000000001',saved_at:'2026-11-24T02:00:00Z',body_state:'pending',...body}],201)}
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path.startsWith('/rest/v1/'))return ok([]);
    return ok({connected:false,enabled:false,authorized:false,selected:[],calendars:[],events:[],tasks:[]});
  });
  return s;
}

for(const [name,width,height] of [['폰',412,915],['PC',1280,900]])test(`버튼 → 돌아온 코드로 로그인되고 보던 곳이 열린다, 주소에 코드가 남지 않는다 (${name} ${width})`,async({page})=>{
  await page.setViewportSize({width,height});
  await server(page);
  const google=await fakeGoogle(page,user);
  await page.goto(`${APP}login/?return=${encodeURIComponent(APP+'?view=calendar')}`);
  await pressGoogle(page);
  await expect(page.locator('#appView')).toBeVisible({timeout:20000});
  await expect(page).toHaveURL(`${APP}?view=calendar`);
  await expect.poll(()=>google.posts.length).toBe(1); // 앱 틀은 코드 내기 전에도 보일 수 있다
  await expect.poll(()=>page.evaluate(()=>window.KPTURuntime?.session.read()?.user?.id)).toBe(user.id);
  expect(google.asked).toHaveLength(1);
  expect(google.asked[0].get('code_challenge_method')).toBe('s256');
  expect(google.asked[0].get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(google.posts[0].at).toBe(`${APP}?view=calendar`);
  await page.reload();
  await expect(page.locator('#appView')).toBeVisible({timeout:20000});
  expect(google.posts).toHaveLength(1);
});

test('시작하지 않은 코드로 열면 로그인 화면 그대로이고 아무것도 내지 않는다',async({page})=>{
  const s=await server(page);
  await page.goto(`${APP}?view=calendar&${STRAY}`);
  await expect(page).toHaveURL(/\/app\/login\//);
  await expect(page.locator('#googleLoginBtn')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('return')).toBe(`${APP}?view=calendar`);
  expect(s.tokens).toBe(0);
});

test('코드 내기가 실패하면 로그인 화면으로 가고, 다시 누르면 로그인된다',async({page})=>{
  await server(page);
  const google=await fakeGoogle(page,user);
  await page.route(`${SB}/auth/v1/token?grant_type=pkce`,route=>route.fulfill({status:400,contentType:'application/json',body:'{"message":"synthetic-private"}'}),{times:1});
  await page.goto(`${APP}login/`);
  await pressGoogle(page);
  await page.waitForURL(/\/app\/login\/\?return=/);
  await expect(page.locator('body')).not.toContainText('synthetic-private');
  await pressGoogle(page);
  await expect.poll(()=>google.posts.length).toBe(1);
  await expect(page.locator('#appView')).toBeVisible({timeout:20000});
  await expect(page).toHaveURL(APP);
});

test('Claude 허락 화면으로 돌아와 이어서 열린다',async({page})=>{
  await server(page);
  const google=await fakeGoogle(page,user);
  await page.goto(`${APP}oauth-consent/?authorization_id=${AUTH_ID}`);
  await page.waitForURL(/\/app\/login\//);
  await pressGoogle(page);
  await expect(page.locator('[data-mc="approve"]')).toHaveText('허락',{timeout:15000});
  await expect(page).toHaveURL(`${APP}oauth-consent/?authorization_id=${AUTH_ID}`);
  expect(google.posts).toHaveLength(1);
});

test('저장 창으로 돌아와 이어서 저장한다',async({page})=>{
  const s=await server(page);
  const google=await fakeGoogle(page,user);
  await page.goto(`${APP}save/?u=${encodeURIComponent('https://news.example.com/one?code=7')}&t=${encodeURIComponent('예시 기사 하나')}`);
  await page.waitForURL(/\/app\/login\//);
  await pressGoogle(page);
  await expect(page.locator('[data-sv-msg]')).toHaveText('이 글을 저장할까요?',{timeout:15000});
  expect(s.saved).toEqual([]); // 돌아온 것만으로는 저장하지 않는다
  await page.locator('[data-sv-act="save"]').click();
  await expect(page.locator('[data-sv-msg]')).toHaveText('저장됨 ✓',{timeout:15000});
  expect(s.saved).toEqual(['https://news.example.com/one?code=7']);
  expect(google.posts).toHaveLength(1);
});
