import {test,expect} from '@playwright/test';
import {openHome, OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
// MULTI-하단바기본노트(사용자 결정 11/13 15:24, 설계 docs/design/new-user-start.md 2-1): 메뉴를 한 번도 바꾸지 않은 새 계정은
// 폰 하단바 '홈·노트·일정·자료실·사진·메뉴'(S68-37, 사용자 11/23), [메뉴] 창 맨 앞은 읽기(NAV-잊지말기메뉴뺌: 잊지 말기는 메뉴 칸이 아님), 조직 관리·사업 관리는 읽을 거리 다음, PC 왼쪽 메뉴도 같은 순서.
// 메뉴 순서를 저장해 둔 사람(운영자 시험 고정값 OPERATOR_MENU_LAYOUT = 11/13까지의 기본 모양)은 그대로.
// MENU125(2026-12-17 사용자 결정 "목표는 7개 유지"): 메뉴는 홈·노트·일정·생활·파일·조직·사업 6칸. [읽기]는 [노트] 안, [사진]은 [파일] 안.
// 화면 사진: SHOT_DIR=docs/design/screens/s62-04a 로 돌릴 때만 남긴다. 합성 값만 쓴다.
const tabLabels=page=>page.locator('#appView .mobile-tabs > button').evaluateAll(list=>list.map(b=>b.textContent.trim()));
// MENU-폰막대(요청 4123번): [메뉴] 창에는 메뉴 줄이 없다(모두 하단바).
const sheetIds=page=>page.evaluate(()=>[...document.querySelectorAll('#mobileMenu nav button')].map(el=>el.dataset.menuId||el.dataset.view||''));
const pcMain=page=>page.evaluate(()=>{
  const root=document.querySelector('#appNav'),spacer=root.querySelector('.sidebar-spacer');
  return [...root.querySelectorAll('.nav-btn')].filter(el=>el.getClientRects().length&&!(spacer.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING))
    .map(el=>el.dataset.basketKindNav||el.dataset.menuId||el.dataset.view);
});
const shot=async(page,name)=>{if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/${name}.png`})};

for(const width of [360,412]){
  test(`새 계정 폰 하단바 (${width}px): 홈·노트·일정·파일·조직·사업·메뉴(5칸 + 메뉴, 생활은 운영자만), [메뉴] 창에 메뉴 줄 없음`,async({page})=>{
    await page.setViewportSize({width,height:900});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await openHome(page,{features:[],menuLayout:null});
    await expect.poll(()=>tabLabels(page)).toEqual(['홈','노트','일정','파일','조직·사업','메뉴']); // MENU-폰막대(요청 4123번) · OPS-생활주간운영자만(요청 4882번): [생활]은 운영자 기능 키 life가 있는 계정만
    await shot(page,`${width}-1-bar`);
    // [노트] 칸을 누르면 노트가 열리고 그 칸이 켜진다.
    await page.locator('.mobile-tabs [data-basket-kind-nav="note"]').click();
    await expect(page.locator('.mobile-tabs [data-basket-kind-nav="note"]')).toHaveAttribute('aria-current','page');
    await expect(page.locator('#basketView')).toBeVisible();
    // [메뉴] 창: 메뉴 줄 없음(계정 줄만).
    await page.locator('#mobileMenuTab').click();
    await expect(page.locator('#mobileMenu')).toBeVisible();
    expect(await sheetIds(page)).toEqual([]);
    await page.waitForTimeout(400);
    await shot(page,`${width}-2-menu`);
    await page.keyboard.press('Escape');await expect(page.locator('#mobileMenu')).toBeHidden();
    // [조직·사업] 칸을 누르면 그 화면이고 그 칸이 켜진다.
    await page.locator('.mobile-tabs [data-view="team"]').click();
    await expect(page.locator('#teamView')).toBeVisible();
    await expect(page.locator('.mobile-tabs [data-view="team"]')).toHaveAttribute('aria-current','page');
    expect(errors).toEqual([]);
  });
}

for(const width of [840,1280]){
  test(`새 계정 PC 왼쪽 메뉴(${width}px, 폴드 펼침·PC): 하단바 기본과 같은 순서 — 노트·일정·파일·조직·사업(생활은 운영자만)`,async({page})=>{
    await page.setViewportSize({width,height:900});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await openHome(page,{features:[],menuLayout:null});
    // 홈은 왼쪽 메뉴 맨 위 이름 줄(홈 줄은 폭에 따라 숨음)이라 비교에서 뺀다.
    await expect.poll(async()=>(await pcMain(page)).filter(id=>id!=='home')).toEqual(['note','calendar','files','team']); // OPS-생활주간운영자만(요청 4882번)
    await shot(page,`${width}-1-side`);
    expect(errors).toEqual([]);
  });
}

test('메뉴 순서를 저장해 둔 사람(운영자)은 그대로: 하단바 홈·노트·일정·조직·사업(저장값의 잊지 말기 자리는 NAV-잊지말기메뉴뺌으로 다른 기본 칸 노트)',async({page})=>{
  await page.setViewportSize({width:412,height:900});
  const {prefs}=await openHome(page,{features:OPERATOR_MENU_FEATURES});
  await expect.poll(()=>tabLabels(page)).toEqual(['홈','노트','일정','조직·사업','파일','생활','메뉴']); // MENU-폰막대: 저장 칸 다음(LIFE-L1: 저장값에 없던 [생활]은 위 메뉴 끝) 위 메뉴가 이어짐
  await page.locator('#mobileMenuTab').click();
  await expect.poll(()=>sheetIds(page)).toEqual([]) // NAV-파일안브리핑: 저장값 brief는 [파일]로. NAV-파일·읽기합침: 옛 칸은 합쳐 먼저 나온 자리, 통화·텔레그램은 내 프로필 줄(아래 칸이 비어 선도 없음);
  await shot(page,'412-3-saved-operator');
  expect(prefs.patches).toEqual([]);
});
