import { test, expect } from '@playwright/test';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';

// OPS-생활주간운영자만(요청 4882번, 2026-12-21 사용자 결정): [생활](습관·옷장·식물)과 [조직·사업] › [주간 보고]는 운영자 기능 키
// (서버 허용 표 app_operator_features → app_my_features 답: life, weekly_report)가 있는 작업공간에만 있다.
// - 키가 없는 계정: 메뉴 칸·하위 줄·폰 큰 탭·내 프로필 '주간 보고 폴더' 줄이 목록에 없다(숨김이 아니라 빼기), 주소로 들어와도 홈.
// - 처음 그릴 때 이미 최종 모양: 화면이 보인 뒤 메뉴 구성이 바뀌지 않고, 주간 보고 화면이 잠깐도 열리지 않는다.
// - 키가 있는 계정(운영자 흉내): 지금 그대로.
// 가짜 서버·합성 자료만 쓴다(openHome).

const NEW = { features: [], menuLayout: null };
const OPERATOR = { features: OPERATOR_MENU_FEATURES, menuLayout: null };
const menuShape = page => page.evaluate(() => {
  const ids = sel => [...document.querySelectorAll(sel)].filter(el => el.getClientRects().length).map(el => el.dataset.menuId || el.dataset.view || el.dataset.basketKindNav || el.textContent.trim());
  const texts = sel => [...document.querySelectorAll(sel)].filter(el => el.getClientRects().length).map(el => el.textContent.trim());
  return { bar: ids('#appView .mobile-tabs > button'), pc: ids('#appNav .nav-btn'), sub: texts('#appNav [data-nav-sub="team"] .nav-sub-btn') };
});
// 화면이 보이기 시작한 때부터 라우터가 연 화면과 [생활]·[주간 보고] 칸이 한 번이라도 보였는지 적는다(첫 그림 확인).
const watchFirstPaint = page => page.addInitScript(() => {
  const seen = window.__OPS_SEEN__ = { views: [], life: false, weekly: false };
  addEventListener('kptu:view-changed', e => seen.views.push(e.detail?.view));
  const look = () => {
    if (!document.querySelector('#appView.kptu-ui-ready')) return;
    const shown = sel => [...document.querySelectorAll(sel)].some(el => el.getClientRects().length);
    if (shown('#appView [data-menu-id="life"], #appView [data-view="habits"], #appView [data-view="wardrobe"], #appView [data-view="plants"]')) seen.life = true;
    if (shown('#appView [data-view="weekly"], #appView [data-nav-key^="weekly:"]')) seen.weekly = true;
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true });
});

for (const width of [1280, 412]) {
  test(`키 없는 계정 (${width}px): [생활]·[주간 보고]가 메뉴 목록에 없고, 처음 그린 뒤 메뉴 구성이 바뀌지 않는다`, async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewportSize({ width, height: 900 });
    await watchFirstPaint(page);
    await openHome(page, NEW);
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
    const first = await menuShape(page);
    await page.waitForTimeout(800);
    expect(await menuShape(page)).toEqual(first);
    expect(first.bar).not.toContain('life');
    expect(first.pc).not.toContain('life');
    await expect(page.locator('#appView [data-menu-id="life"], #appView [data-nav-sub="life"]')).toHaveCount(0);
    if (width > 760) expect(first.sub).toEqual(['조직 관리', '사업 관리']);
    // 폰: [조직·사업] 큰 탭 줄에도 [주간 보고]가 없다.
    await page.locator(width > 760 ? '#appNav .nav-btn[data-menu-id="team"]' : '#appView .mobile-tabs [data-view="team"]').click();
    await expect(page.locator('#teamView')).toBeVisible();
    await expect(page.locator('#teamView [data-orgbiz-tabs] [data-view="weekly"], #appView [data-view="weekly"]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__OPS_SEEN__)).toMatchObject({ life: false, weekly: false });
    expect(errors).toEqual([]);
  });
}

for (const [view, query] of [['weekly', '?view=weekly'], ['weekly', '?mode=week'], ['habits', '?view=habits'], ['wardrobe', '?view=wardrobe'], ['plants', '?view=plants']]) {
  test(`키 없는 계정: 주소 ${query}로 들어오면 그 화면을 열지 않고 홈(주소도 홈)`, async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    await watchFirstPaint(page);
    await openHome(page, { ...NEW, query });
    await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('home');
    await expect(page.locator('#homeView')).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get('view') || 'home').toBe('home');
    expect(new URL(page.url()).searchParams.get('mode')).not.toBe('week');
    const seen = await page.evaluate(() => window.__OPS_SEEN__);
    expect(seen.views).not.toContain(view);
    expect(seen.views).not.toContain('weekly');
    await expect(page.locator('#habitsView, #wardrobeView, #plantsView')).toHaveCount(0);
    // 라우터로 불러도 같다(메뉴 밖의 길 — 찾기·옛 링크).
    await page.evaluate(v => window.KPTURouter.go(v), view);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
    expect(errors).toEqual([]);
  });
}

test('키 없는 계정: 설정에 [주간 보고 폴더] 줄이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page, { ...NEW, query: '?view=settings' });
  await expect(page.locator('#settingsView [data-st-root] [data-ps-open="push"]')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#settingsView [data-st-root] [data-ps-open="weekly"]:not([disabled])')).toHaveCount(0);
});

test('키 있는 계정(운영자 흉내): [생활]·[주간 보고]는 지금 그대로 있고 열린다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page, OPERATOR);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
  const shape = await menuShape(page);
  expect(shape.pc).toContain('life');
  expect(shape.sub).toEqual(['조직 관리', '사업 관리', '주간 보고']);
  await page.locator('#appNav [data-nav-sub="team"] .nav-sub-btn').nth(2).click();
  await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('weekly');
  await page.locator('#appNav .nav-btn[data-menu-id="life"]').click();
  await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('habits');
  expect(errors).toEqual([]);
});

test('키 있는 계정(운영자 흉내): 주소 ?view=weekly로 바로 열린다', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await openHome(page, { ...OPERATOR, query: '?view=weekly' });
  await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('weekly');
  await expect(page.locator('#homeView')).toBeVisible();
});
