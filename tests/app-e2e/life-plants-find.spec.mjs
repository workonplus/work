import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { plantsServer } from './helpers/plants-server.mjs';

// 식물 찾기(고장신고 "식물 검색. 안됨"): 맨 위 칸 '식물에서'에 치면 내 식물 목록이 걸러지고, 지우면 전체로 돌아온다.
// 전에는 화면 안 글자 찾기(칠하기만)라 목록이 그대로였다. 가짜 서버·가짜 식물만.
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]];
const view = page => page.locator('#plantsView');
const names = page => view(page).locator('[data-lw-card] .lw-t');
const now = page => page.evaluate(() => window.KPTURouter?.current);

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('찾기 칸에 치면 식물 목록이 걸러지고, 없으면 한 줄 안내, 지우면 전체', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const srv = plantsServer(page, {});
    await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    await expect.poll(() => now(page)).toBe('plants');
    await expect(names(page)).toHaveText(['가상 몬스테라', '가상 고무나무', '가상 선인장']);
    const find = await screenFind(page);
    await expect(find).toHaveAttribute('placeholder', '식물에서 찾기');
    await find.fill('고무');
    await expect(names(page)).toHaveText(['가상 고무나무']);
    await find.fill('없는이름zz');
    await expect(names(page)).toHaveCount(0);
    await expect(view(page)).toContainText('찾는 식물이 없어요');
    await find.fill('');
    await expect(names(page)).toHaveText(['가상 몬스테라', '가상 고무나무', '가상 선인장']);
    expect(srv.s.writes).toEqual([]); expect(errors).toEqual([]);
  });
});
