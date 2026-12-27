import { appOrigin } from './helpers/test-origin.mjs';
import {test,expect} from '@playwright/test';
import {fakeGoogle,pressGoogle} from './helpers/fake-google.mjs';

const BASE=appOrigin;
const EDGE='https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/auth-handoff';
const SESSION='kptu_collab_session_v1';

for(const transport of ['hash','query']){
  test(`native callback ${transport}: failed seal scrubs immediately and has no raw app link`,async({page})=>{
    let calls=0;
    await page.route(EDGE,async route=>{
      calls++;
      expect(page.url()).not.toMatch(/synthetic-|access_token|refresh_token|provider_token/);
      expect(route.request().headers().referer).toBeUndefined();
      await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'synthetic-private-upstream'})});
    });
    const tokens='access_token=synthetic-access&refresh_token=synthetic-refresh&provider_token=synthetic-provider';
    await page.goto(`${BASE}/app/native-callback.html?native=android${transport==='hash'?'#':'&'}${tokens}`,{waitUntil:'domcontentloaded'});
    await expect(page.locator('#handoffStatus')).toContainText('새 로그인을');
    expect(calls).toBe(1);
    expect(page.url()).not.toMatch(/synthetic-|access_token|refresh_token/);
    await expect(page.locator('#backToApp')).not.toHaveAttribute('href',/.+/);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content','no-referrer');
    await expect(page.locator('body')).not.toContainText('synthetic-private');
  });
}

test('Android callback success emits only sealed handoff on the existing query transport',async({page})=>{
  await page.route(EDGE,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({token:'opaque-sealed-handoff'})}));
  await page.goto(`${BASE}/app/native-callback.html?native=android#access_token=synthetic-access&refresh_token=synthetic-refresh`,{waitUntil:'domcontentloaded'});
  await expect(page.locator('#backToApp')).toHaveAttribute('href','intent://auth?handoff=opaque-sealed-handoff#Intent;scheme=kptuwork;package=kr.or.kptu.work;end');
  expect(await page.locator('#backToApp').getAttribute('href')).not.toMatch(/payload|synthetic-|access_token|refresh_token/);
});

test('돌아온 코드와 번호는 요청 없이 앱의 두 칸으로 넘긴다',async({page})=>{
  let calls=0;
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**',route=>{calls++;return route.abort()});
  const code='11111111-2222-4333-8444-555555555555',lr='synthetic-number-01';
  await page.goto(`${BASE}/app/native-callback.html?code=${code}&lr=${lr}&native=android`,{waitUntil:'domcontentloaded'});
  await expect(page.locator('#backToApp')).toHaveAttribute('href',`intent://auth?handoff=${code}&reason=${lr}#Intent;scheme=kptuwork;package=kr.or.kptu.work;end`);
  expect(page.url()).toBe(`${BASE}/app/native-callback.html?native=android`);
  expect(calls).toBe(0);
});

for(const started of [true,false])test(`폰 앱 안 화면이 앱의 두 칸으로 받은 코드 (${started?'이 화면이 시작한 로그인: 한 번 내고 로그인':'시작하지 않은 로그인은 무시'})`,async({browser})=>{
  const context=await browser.newContext({userAgent:'Mozilla/5.0 Android WebView KPTUAndroid/0.5.17'});
  const page=await context.newPage();
  const requests=[];
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**',route=>{requests.push(new URL(route.request().url()).pathname);return route.fulfill({status:503,contentType:'application/json',body:'{}'})}); // 401이면 앱이 로그인이 끝난 것으로 보고 세션을 지운다
  const google=await fakeGoogle(page,{id:'u1',email:'member@example.org'},{auto:false});
  let code='11111111-2222-4333-8444-555555555555',lr='synthetic-number-01';
  await page.goto(`${BASE}/app/login/`);
  if(started){
    await pressGoogle(page);
    await expect(page).toHaveTitle('fake google');
    const back=new URL(google.backs[0]);
    expect(back.pathname).toBe('/app/native-callback.html');
    code=back.searchParams.get('code');lr=back.searchParams.get('lr');
  }
  await page.goto(`${BASE}/app/?handoff=${code}&reason=${lr}`,{waitUntil:'domcontentloaded'});
  if(started){
    await expect.poll(()=>google.posts.length).toBe(1);
    expect(google.posts[0].auth_code).toBe(code);
    expect(google.posts[0].at).toBe(`${BASE}/app/`);
    await expect.poll(()=>page.evaluate(()=>window.KPTURuntime?.session.read()?.user?.id)).toBe('u1');
  }else{
    await expect(page).toHaveURL(/\/app\/login\//);
    expect(await page.evaluate(key=>localStorage.getItem(key),SESSION)).toBeNull();
    expect(google.posts).toEqual([]);
    expect(requests).toEqual([]);
  }
  expect(page.url()).not.toMatch(/handoff|reason/);
  await context.close();
});
