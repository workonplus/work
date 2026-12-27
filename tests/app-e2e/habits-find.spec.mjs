import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { repeatServer, repeatTrack } from './helpers/repeat-server.mjs';

// 생활 › 습관 찾기(이슈 4912): 맨 위 칸 '습관에서'에 치면 카드 목록이 걸러지고, 지우면 전체로 돌아온다.
// 전에는 화면 안 글자 찾기(칠하기만)라 카드가 그대로였다. 가짜 서버·가짜 습관만.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 800, true], ['폰 344', 344, 882, true]];
const view = page => page.locator('#habitsView');
const names = page => view(page).locator('.hv-card .hv-c-name');
const ALL = ['가상 걷기', '가상 독서', '가상 물 마시기'];
const tracks = () => [repeatTrack('a', ALL[0]), repeatTrack('b', ALL[1], { sort: 1 }), repeatTrack('c', ALL[2], { sort: 2 }),
  repeatTrack('d', '가상 옛 산책', { sort: 3, archived_at: '2026-09-01T00:00:00Z' })];

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('찾기: 카드가 걸러지고, 없으면 한 줄, 지우면 전체, 세부를 열었다 와도 그대로', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const srv = repeatServer(page, { tracks: tracks() });
    await openHome(page, { menuLayout: null, repeatLine: true, query: '?view=habits', beforeLoad: srv.install });
    await expect(names(page)).toHaveText(ALL);
    const find = await screenFind(page);
    await expect(find).toHaveAttribute('placeholder', '습관에서 찾기');
    await find.fill('독서');
    await expect(names(page)).toHaveText(['가상 독서']);
    await view(page).locator('[data-repeat-card="b"]').click();
    await expect(view(page).locator('[data-repeat-item="b"]')).toBeVisible();
    await view(page).locator('[data-repeat-detail-back]').click();
    await expect(names(page)).toHaveText(['가상 독서']);
    const again = await screenFind(page);
    await expect(again).toHaveValue('독서');
    await again.fill('옛 산책'); // 그만 챙긴 것도 걸림
    await expect(names(page)).toHaveCount(0);
    await expect(view(page).locator('.hrp-old-list span')).toHaveText(['가상 옛 산책']);
    await expect(view(page)).not.toContainText('찾는 습관이 없어요');
    await again.fill('없는이름zz');
    await expect(names(page)).toHaveCount(0);
    await expect(view(page)).toContainText('찾는 습관이 없어요');
    await again.fill('');
    await expect(names(page)).toHaveText(ALL);
    await expect(view(page).locator('.hrp-old summary')).toHaveText('그만 챙긴 것 1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
});
