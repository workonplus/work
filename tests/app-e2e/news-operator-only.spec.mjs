import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs'; // 시험 도구가 full_app(돌아보기 = 읽을 거리 고르기 넷째 칸, P11)을 더하지 않는 진짜 새 계정
import { openHome } from './helpers/home-entry.mjs';
// NEWS-운영자만(S63-03, 사용자 11/16 "사용자 외 나머지 가입자에게는 메뉴 숨기고"): S62-12g에서 모두에게 열었던 News를 다시 운영자 기능 키 'outside'로.
// - 새 계정(기능 없음): [메뉴] 창·PC 왼쪽 메뉴·하단바 어디에도 News가 없다.
// - 같은 새 계정이 주소 ?view=news·옛 ?view=outside·?view=now를 직접 열어도 News 화면이 생기지 않고 홈이 열린다(주소도 홈으로).
// - 운영자(기본 OPERATOR_MENU_FEATURES, 'outside' 있음)는 그대로 ?view=news가 열린다.
// - 기능 답을 못 읽으면(null) 막지 않는다 — menu-features.spec(답 실패 시 아무것도 안 뺌)과 같은 규칙.
const menuViews = page => page.evaluate(() => {
  const view = el => el.dataset.view || el.dataset.basketKindNav || '';
  return {
    sheet: [...document.querySelectorAll('#mobileMenu nav[aria-label="더 보기"] button')].map(view),
    pc: [...document.querySelectorAll('#appNav .nav-btn[data-view]')].map(view),
    bar: [...document.querySelectorAll('#appView .mobile-tabs [data-view]')].map(view),
  };
});

for (const width of [412, 1280]) {
  test(`NEWS-운영자만 새 계정 ${width}px: News 입구가 없다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    asUser(page); await openHome(page, { features: [], menuLayout: null });
    // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 폰 하단바([메뉴] 창에 메뉴 줄 없음). NAV-잊지말기홈맨아래: 잊지 말기는 메뉴 칸이 아니다(홈 맨 아래 입구)
    await expect.poll(async () => (await menuViews(page)).bar).toEqual(['home', 'calendar', 'library', 'team']); // OPS-생활주간운영자만(요청 4882번): 새 계정은 [생활] 칸 없음 // MENU125: 읽기·사진 칸 없음(노트 칸은 data-view가 없다). LIFE-L1: [생활] 칸의 data-view = 첫 탭 habits. FILETAB: [파일] 칸의 data-view = 첫 탭 library
    expect((await menuViews(page)).sheet).toEqual([]);
    // NAV-파일안브리핑: 브리핑 룸은 [파일] 안 // NAV-파일·읽기합침: [읽기] 칸은 기능 없는 계정에서 저장한 글을 연다 // NAV-조직사업합침 // S71-61: HWP 편집은 메뉴가 아님
    const v = await menuViews(page);
    expect([...v.sheet, ...v.pc, ...v.bar]).not.toContain('outside');
    for (const where of ['#appNav', '#mobileMenu']) await expect(page.locator(where)).not.toContainText('읽을 거리');
    // 화면 사진(가짜 자료만): CI 묶음 ui-audit-*에 남는다. 폰은 [메뉴] 창을 연 모습, PC는 왼쪽 메뉴.
    if (width <= 760) { await page.locator('#mobileMenuTab').click(); await expect(page.locator('#mobileMenu')).toBeVisible(); await page.waitForTimeout(400); }
    await page.screenshot({ path: `test-results/ui-audit/s63-03-news-operator-only-${width}.png` });
    expect(errors).toEqual([]);
  });
}

for (const name of ['news', 'outside', 'now']) {
  test(`NEWS-운영자만 새 계정: ?view=${name}로 열어도 홈`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openHome(page, { features: [], menuLayout: null, query: `?view=${name}`, quickRest: true });
    await expect(page.locator('#homeView')).toBeVisible();
    await expect(page.locator('#outsideView')).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe(null);
    expect(errors).toEqual([]);
  });
}

test('NEWS-운영자만 운영자: ?view=news는 그대로 열린다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page, { query: '?view=news', quickRest: true });
  await expect(page.locator('#outsideView')).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('news');
});
