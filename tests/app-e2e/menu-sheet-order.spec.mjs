import {test,expect} from '@playwright/test';
import {openHome,OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
// S68-36 메뉴 창 정리(명진 11/23 07:58 "여기 메뉴를 아래로 하고 프로필 쓰는 법 이런걸 위로 … 좀 정리좀", 시안 확정 07:59 "ㄱㄱ").
// 폰 [메뉴] 창은 위에서부터 손잡이 → 설정 링크 묶음 → 운영 줄(운영자만 보이는 줄). MENU-폰막대(요청 #4123): 메뉴 칸은 모두 하단바, 로그아웃은 내 프로필 맨 아래.
// 메뉴 칸 순서는 사람마다 서버에 저장한 메뉴 순서(view_prefs.menu_layout) 그대로. 운영 줄은 서버 기능 답(app_my_features의 dev_inbox)일 때만 그려진다.
// UIU3(요청 3638 ① B): 업데이트 소식·앱 정보·메뉴 수정·화면 색·의견 보내기·운영자 줄은 설정 화면(?view=settings)으로 옮겨 창에는 '설정' 줄 하나.
// MENU-폰막대②(2026-12-11 사용자 "업데이트 소식은 메인 메뉴로 빼줘 … 설정 밑에", 이름 '업데이트'): 내 프로필 · 설정 · 업데이트 · 잠금.
const SETTINGS=['내 프로필','설정','업데이트','잠금'];
const OPERATOR=[...OPERATOR_MENU_FEATURES,'dev_inbox'];
const LAYOUT={bar:['home','note','calendar','team'],rest:['pages','library','basket','reading','files','brief','hwp','photos','outside','bottom','calls','telegram','arsenal']};
const names=locator=>locator.evaluateAll(list=>list.filter(el=>el.getClientRects().length).map(el=>(el.querySelector('.account-action-name')||el).textContent.trim()));
const rect=locator=>locator.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right};});

async function openSheet(page){
  const panel=page.locator('#mobileMenu .mobile-menu-panel');
  await page.locator('#mobileMenuTab').click();
  await expect(page.locator('#mobileMenu')).toBeVisible();
  await expect.poll(()=>panel.evaluate(el=>el.getAnimations().length)).toBe(0);
  return panel;
}

for(const width of [390,412]){
  for(const who of ['운영자','일반 사용자']){
    test(`메뉴 창 (${width}px · ${who}): 계정 줄 내 프로필·설정·업데이트·잠금만, 메뉴 칸은 모두 하단바`,async({page})=>{
      test.setTimeout(90000);
      const operator=who==='운영자';
      await page.setViewportSize({width,height:844});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await openHome(page,operator?{features:OPERATOR,menuLayout:LAYOUT}:{features:[],menuLayout:null});
      const panel=await openSheet(page);
      const settings=page.locator('#mobileMenu .mobile-menu-settings'),ops=page.locator('#mobileMenu .mobile-menu-ops');

      // MENU-폰막대(요청 #4123, 2026-12-11): 메뉴 칸은 모두 하단바에 있어 창에는 메뉴 칸·선이 없고, 로그아웃도 없다(내 프로필 화면 맨 아래).
      await expect(page.locator('#mobileMenu .gs-menu-entry')).toHaveCount(0);
      await expect(page.locator('#mobileMenu nav')).toHaveCount(0);
      await expect(page.locator('#mobileMenu [data-kptu-logout]')).toHaveCount(0);
      // 창 아래 끝이 하단바 바로 위.
      const box=await rect(panel),bar=await rect(page.locator('.mobile-tabs'));
      expect(bar.top-box.bottom).toBeGreaterThanOrEqual(0);expect(bar.top-box.bottom).toBeLessThanOrEqual(24);

      // 설정 링크 묶음(이 기기에서만 붙는 앱 설치·내려받기 줄은 빼고 본다).
      const shown=(await names(settings.locator('.account-action'))).filter(n=>!/앱 설치|다운로드/.test(n));
      // NAV-프로필안수집: 운영자(통화·텔레그램 기능)도 [통화]·[텔레그램 소식] 칩이 없다 — 내 프로필 화면 안 줄로만 있다.
      expect(shown).toEqual(SETTINGS);
      // 운영 줄: 비어 있다(운영자 줄 가입자 현황·받은 의견은 설정 화면 [운영자] 묶음, UPDATE-기록숨김: 업데이트 기록 줄은 뺐다, 로그아웃은 내 프로필).
      expect(await names(ops.locator('.account-action'))).toEqual([]);

      // 하단바: 운영자는 저장한 메뉴 순서 그대로(옛 칸 이름은 합친 칸 한 자리), 일반 사용자는 기본 순서.
      const tiles=await page.locator('#appView .mobile-tabs > button:not(#mobileMenuTab)').evaluateAll(list=>list.map(el=>el.dataset.menuId||el.dataset.basketKindNav||el.dataset.view));
      if(operator)expect(tiles).toEqual(['home','note','calendar','team','files','life']);
      else expect(tiles).toEqual(['home','note','calendar','files','team']); // OPS-생활주간운영자만(요청 4882번): 일반 사용자는 [생활] 칸 없음

      // 가로 넘침 없음(화면도 창도).
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      await page.screenshot({path:`test-results/menu-sheet-${width}-${operator?'op':'user'}.png`});

      // 키보드: 손잡이에서 Tab → 내 프로필(화면 순서), Esc로 닫으면 [메뉴] 칸으로 돌아온다.
      const grip=page.locator('#mobileMenu [data-mobile-menu-close]');
      await expect(grip).toBeFocused();
      await page.keyboard.press('Tab');await expect(page.locator('#mobileMenu [data-profile-open]')).toBeFocused();
      await page.keyboard.press('Escape');await expect(page.locator('#mobileMenu')).toBeHidden();await expect(page.locator('#mobileMenuTab')).toBeFocused();
      // 뒤로가기로 닫힌다.
      await openSheet(page);await page.goBack();await expect(page.locator('#mobileMenu')).toBeHidden();
      expect(errors).toEqual([]);
    });
  }
}

test('메뉴 창 (390px · 낮은 화면): 창이 화면 안·하단바 위, 위로 밀면 맨 위 줄이 손잡이 아래',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await openHome(page,{features:OPERATOR,menuLayout:LAYOUT});
  await page.setViewportSize({width:390,height:360});
  const panel=await openSheet(page);
  const box=await rect(panel),bar=await rect(page.locator('.mobile-tabs'));
  expect(box.top).toBeGreaterThanOrEqual(0);expect(box.bottom).toBeLessThanOrEqual(bar.top);
  // 넘치면 아래 끝에 맞춰 열리고, 위로 밀면 맨 위 줄(내 프로필)이 손잡이 아래에 보인다.
  await panel.evaluate(el=>{el.scrollTop=0});
  const grip=await rect(page.locator('#mobileMenu [data-mobile-menu-close]')),profile=await rect(page.locator('#mobileMenu [data-profile-open]'));
  expect(profile.top).toBeGreaterThanOrEqual(grip.bottom);
});
