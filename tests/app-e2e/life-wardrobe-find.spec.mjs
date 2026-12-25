import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { wardrobeServer, closet, clothes, note, U } from './helpers/wardrobe-server.mjs';

// 옷장 찾기(이슈 4912): 맨 위 칸 '옷장에서'에 치면 지금 보는 목록(옷·내 코디)이 걸러지고, 지우면 전체로 돌아온다.
// 전에는 화면 안 글자 찾기(칠하기만)라 목록이 그대로였다. 가짜 서버·가짜 옷만.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 800, true], ['폰 344', 344, 882, true]];
const view = page => page.locator('#wardrobeView');
const names = page => view(page).locator('[data-lw-card] .lw-t');
const now = page => page.evaluate(() => window.KPTURouter?.current);
const look = (id, title) => note(id, title, U(4), { metadata: { folder_id: U(4), wardrobe: { outfit: [] } } });
const ALL = ['가상 남색 셔츠', '가상 회색 니트', '가상 면바지'];

async function open(page, width, height, query) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { notes: [...clothes(), look(U(201), '가상 출근 코디'), look(U(202), '가상 산책 코디')] });
  await openHome(page, { menuLayout: null, query, beforeLoad: srv.install });
  await expect.poll(() => now(page)).toBe('wardrobe');
  return { srv, errors };
}
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('[옷] 찾기: 이름·종류로 걸러지고, 없으면 한 줄, 지우면 전체, 종류 칩과 함께', async ({ page }) => {
    const { srv, errors } = await open(page, width, height, '?view=wardrobe&cloth=all');
    await expect(names(page)).toHaveText(ALL);
    const find = await screenFind(page);
    await expect(find).toHaveAttribute('placeholder', '옷장에서 찾기');
    await find.fill('니트');
    await expect(names(page)).toHaveText(['가상 회색 니트']);
    await find.fill('하의'); // 종류 이름
    await expect(names(page)).toHaveText(['가상 면바지']);
    await find.fill('없는이름zz');
    await expect(names(page)).toHaveCount(0);
    await expect(view(page)).toContainText('찾는 옷이 없어요');
    await find.fill('');
    await expect(names(page)).toHaveText(ALL);
    await view(page).locator('[data-lw-kind]').filter({ hasText: '상의' }).click();
    const again = await screenFind(page); // 폰 좁은 폭은 칸을 누르면 접혀 있어 다시 펼친다
    await again.fill('셔츠');
    await expect(names(page)).toHaveText(['가상 남색 셔츠']);
    await again.fill('');
    await expect(names(page)).toHaveText(['가상 남색 셔츠', '가상 회색 니트']);
    expect(await fits(page)).toBe(true);
    expect(srv.s.writes).toEqual([]); expect(errors).toEqual([]);
  });

  test('[코디] 찾기: 내 코디만 걸리고(오늘 코디 세 벌은 잠시 빠짐), 지우면 되돌아옴', async ({ page }) => {
    const { srv, errors } = await open(page, width, height, '?view=wardrobe');
    await expect(names(page)).toHaveCount(3);
    await expect(view(page).locator('[data-lo-home]')).toBeVisible();
    const find = await screenFind(page);
    await find.fill('산책');
    await expect(names(page)).toHaveText(['가상 산책 코디']);
    await expect(view(page).locator('[data-lo-home]')).toHaveCount(0);
    await find.fill('없는이름zz');
    await expect(view(page)).toContainText('찾는 코디가 없어요');
    await find.fill('');
    await expect(names(page)).toHaveCount(3);
    await expect(view(page).locator('[data-lo-home]')).toBeVisible();
    expect(await fits(page)).toBe(true);
    expect(srv.s.writes).toEqual([]); expect(errors).toEqual([]);
  });
});
