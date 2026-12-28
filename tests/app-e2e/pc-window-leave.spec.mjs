import { test, expect } from '@playwright/test';
import { openEmphasisFixture } from './helpers/calendar-task-emphasis.mjs';

// 기능 점검 12/28 11번(PC): 창을 연 채 뒤로가기로 화면이 바뀌면 앞 화면의 창도 닫힌다(전에는 뒤 화면만 바뀌고 창이 새 화면 위에 남았다).
// 쓴 글이 있는 창은 묻지 않고 닫지 않는다: [머물기] = 화면·창·글 그대로, [나가기] = 창을 닫고 옮긴다. 폰은 지금처럼 창만 닫힌다. 가짜 서버만.
test.use({ timezoneId: 'Asia/Seoul' });
const view = page => page.evaluate(() => window.KPTURouter.current);
const go = async (page, to) => { await page.evaluate(v => window.KPTURouter.go(v, { source: 'delegated' }), to); await expect.poll(() => view(page)).toBe(to); };
const open = async (page, width) => {
  await page.setViewportSize({ width, height: 844 });
  await openEmphasisFixture(page);
  await go(page, 'profile'); await go(page, 'calendar');
  await page.locator('#calendarGrid [data-google-event="blue-0"]').click();
  const win = page.locator('#ciGoogleModal'); await expect(win).toBeVisible(); await expect(page.locator('#ciGoogleSave')).toBeEnabled();
  return win;
};

test('PC 1280: 창을 연 채 뒤로가기 → 화면이 바뀌고 창도 닫힌다', async ({ page }) => {
  const win = await open(page, 1280);
  await page.goBack();
  await expect.poll(() => view(page)).toBe('profile');
  await expect(win).toBeHidden(); await expect(page.locator('.modal:not(.hidden)')).toHaveCount(0);
  // 새 화면을 누를 수 있다(창의 바닥이 남아 막지 않는다)
  expect(await page.evaluate(() => !document.elementFromPoint(640, 400)?.closest('.modal'))).toBe(true);
});

test('PC 1280: 쓴 글이 있는 창은 묻는다 — [머물기]는 그대로, [나가기]는 닫고 옮긴다', async ({ page }) => {
  const win = await open(page, 1280), title = page.locator('#ciGoogleTitle');
  await title.fill('가짜로 고친 제목');
  await page.goBack();
  const ask = page.locator('.kptu-ask:visible', { hasText: '쓰던 내용을 저장하지 않고 나갈까요?' });
  await expect(ask).toBeVisible(); expect(await view(page)).toBe('calendar');
  await ask.getByRole('button', { name: '머물기' }).click();
  await expect(ask).toBeHidden(); await expect(win).toBeVisible(); await expect(title).toHaveValue('가짜로 고친 제목'); expect(await view(page)).toBe('calendar');
  await page.goBack(); await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: '나가기' }).click();
  await expect.poll(() => view(page)).toBe('profile'); await expect(win).toBeHidden();
  await expect(page.locator('.kptu-ask:visible')).toHaveCount(0); // 창 주인이 한 번 더 묻지 않는다
});

test('폰 412: 뒤로가기는 지금처럼 창만 닫고 화면은 그대로', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 844 });
  await openEmphasisFixture(page);
  await go(page, 'profile'); await go(page, 'calendar');
  await page.locator('.cal-cell[data-date="2026-10-21"] .cal-day').first().click();
  await page.locator('#calendarDayList [data-google-event="overflow-event"]').click();
  const win = page.locator('#ciGoogleModal'); await expect(win).toBeVisible();
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay)).toBe('ciGoogleModal');
  await page.goBack(); await expect(win).toBeHidden(); expect(await view(page)).toBe('calendar');
});
