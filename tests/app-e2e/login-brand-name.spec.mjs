import {test,expect} from '@playwright/test';
import {testOrigin} from './helpers/test-origin.mjs';
import {FORBIDDEN} from '../../scripts/girok-words-allow.mjs';

// BRAND-이름WORKON+(요청 #3644 ① 로그인 화면 이름): 로그인 화면은 앱 이름 복둥닷컴만 쓰고, 옛 앱 이름(업무 현황·Web2·노동조합+ 등)이나
// 노조 색 낱말이 화면 글자에 없다. 폰 앱 로그인 뒤 잠깐 뜨는 돌아가기 화면(native-callback)도 같은 이름이다.
// PC 1280·폰 412 두 폭에서 본다.
for(const [name,size] of [['PC 1280',{width:1280,height:800}],['폰 412',{width:412,height:915}]]){
  test(`${name}: 로그인 화면 이름은 복둥닷컴이고 옛 이름·노조 색 낱말이 없다`,async({page})=>{
    await page.setViewportSize(size);
    await page.goto(`${testOrigin}/app/login/`);
    await expect(page).toHaveTitle('로그인 · 복둥닷컴');
    await expect(page.locator('.login-brand')).toHaveText('복둥닷컴 로그인');
    await expect(page.locator('.login-wordmark')).toHaveText('복둥닷컴');
    const text=await page.locator('body').innerText();
    expect(text).not.toMatch(FORBIDDEN);
    expect(text).not.toMatch(/업무 현황/);
  });
}

test('폰 앱 로그인 돌아가기 화면(native-callback) 제목·글자도 복둥닷컴', async({page})=>{
  // 돌아가기 다리(native-auth-bridge.js)가 로그인 정보 없이 열리면 화면을 바꾸므로, 다리는 막고 처음 그려지는 글자만 본다.
  await page.route('**/app/native-auth-bridge.js*',route=>route.fulfill({contentType:'text/javascript',body:''}));
  await page.route('**/app/origin-redirect.js*',route=>route.fulfill({contentType:'text/javascript',body:''}));
  await page.goto(`${testOrigin}/app/native-callback.html`);
  await expect(page).toHaveTitle('복둥닷컴 로그인');
  await expect(page.locator('body')).toHaveText('복둥닷컴 앱으로 돌아가는 중입니다.');
});
