import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer } from './helpers/plants-server.mjs';
import { U } from './helpers/wardrobe-server.mjs';

// 사진 복사를 목록·상세 사진에서도(PHOTO-목록사진복사, app/photo-thumb-menu.js): 식물 기록 줄 사진을 꾹 누르면(PC 우클릭) 공용 사진 메뉴 [사진 복사]가 뜨고,
// 기록 ⋯ 메뉴에도 사진이 있을 때만 [사진 복사]가 있다(사진 여러 장이면 그 줄에서 지금 보이는 첫 사진 한 장). 클립보드는 가짜(복사된 그림 종류·크기만 기록).
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]];
const view = page => page.locator('#plantsView');
const detail = page => view(page).locator('[data-lw-detail]');
const PHOTO_ROW = '[data-lp-item]:has(.lp-photo)';

async function open(page, width, height) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.__clip = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async items => { for (const it of items) { const type = it.types[0], blob = await it.getType(type); window.__clip.push([type, blob.size]); } } } });
  });
  const srv = plantsServer(page);
  await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
  await expect(view(page).locator('[data-lw-new]')).toBeVisible();
  await view(page).locator(`[data-lw-open="${U(201)}"]`).click();
  await expect(detail(page).locator(`${PHOTO_ROW} .lp-photo .diary-photo[data-state="shown"]`)).toHaveCount(1);
  return { errors };
}
const pressPhoto = async (page, touch) => {
  const photo = detail(page).locator(`${PHOTO_ROW} .lp-photo .diary-photo`).first();
  if (!touch) { await photo.click({ button: 'right' }); return; }
  await photo.evaluate(el => {
    const r = el.getBoundingClientRect(), t = new Touch({ identifier: 1, target: el, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
  });
  await page.waitForTimeout(650);
};

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('기록 줄 사진을 꾹 누르면(PC 우클릭) 공용 사진 메뉴 [사진 복사] → 그림이 클립보드로, 줄 메뉴·크게 보기는 열리지 않음', async ({ page }) => {
    const { errors } = await open(page, width, height);
    await pressPhoto(page, touch);
    const menu = page.locator('.share-menu');
    await expect(menu.locator('[data-share-act="copy"]')).toHaveText('사진 복사');
    await expect(page.locator('#rowMenu[open], #rowMenu:popover-open')).toHaveCount(0);
    await expect(page.locator('.basket-photo-view')).toHaveCount(0);
    await page.waitForTimeout(900); // 손가락을 뗄 때 따라오는 클릭을 삼키는 시간(0.8초)이 지난 뒤 누른다
    await menu.locator('[data-share-act="copy"]').click();
    await expect.poll(() => page.evaluate(() => window.__clip.length)).toBe(1);
    expect(await page.evaluate(() => window.__clip[0][0])).toBe('image/png');
    expect(errors).toEqual([]);
  });

  test('기록 ⋯ 메뉴: 사진이 있는 줄에는 [사진 복사], 사진 없는 줄에는 없음', async ({ page }) => {
    const { errors } = await open(page, width, height);
    const withPhoto = detail(page).locator(PHOTO_ROW).first();
    await withPhoto.locator('[data-lp-more]').click();
    const copy = page.locator('#rowMenu [data-row-item="copy"]');
    await expect(copy).toHaveCount(1);
    await copy.click();
    await expect.poll(() => page.evaluate(() => window.__clip.length)).toBe(1);
    const without = detail(page).locator('[data-lp-item]:not(:has(.lp-photo))').first();
    await without.locator('[data-lp-more]').click();
    await expect(page.locator('#rowMenu [data-row-item="edit"]')).toHaveCount(1);
    await expect(page.locator('#rowMenu [data-row-item="copy"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
