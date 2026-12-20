// 돌아보기 보고서로 들어가는 길(요청 #4182): 홈 [하루] '지난주·지난달 돌아보기' 한 줄, 하루 기록의 [돌아보기]. 화면 자체는 review-report.spec.mjs. 가짜 서버·가짜 자료만.
import {test, expect} from '@playwright/test';
import {openReviewHome} from './helpers/review-report-server.mjs';

const current = page => page.evaluate(() => window.KPTURouter.current);
for (const [name, size] of [['PC 1280', {width:1280, height:800}], ['폰 412', {width:412, height:800}], ['폴드 800', {width:800, height:900}]]) {
  test.describe(name, () => {
    test.use({viewport:size, hasTouch:size.width < 1000});

    test('홈 지난주 한 줄: 일요일엔 있고, 누르면 그 주 보고서, 뒤로가기 한 번 = 홈, ×는 칸 끄기', async ({page}) => {
      const {seen} = await openReviewHome(page, {now:'2026-12-20T01:00:00Z'});
      const line = page.locator('#homeView [data-home-review]');
      await expect(line).toHaveCount(1);
      await expect(line).toContainText('지난주 돌아보기'); await expect(line).toContainText('12월 3주');
      expect((await line.boundingBox()).height).toBeLessThan(60);
      await line.locator('[data-home-review-open]').click();
      await expect.poll(() => current(page), {timeout:20000}).toBe('review');
      await expect(page.locator('#reviewView [data-rr-name]')).toHaveText('12월 3주');
      await page.goBack();
      await expect.poll(() => current(page)).toBe('home');
      await line.locator('[data-home-off-hide="review"]').click();
      await expect(line).toHaveCount(0);
      expect(seen.errors).toEqual([]);
    });

    test('홈 지난달 한 줄: 달 첫 사흘엔 지난달 보고서, 다른 날엔 없다', async ({page}) => {
      const {seen} = await openReviewHome(page, {now:'2027-01-02T01:00:00Z'}); // 토요일
      const line = page.locator('#homeView [data-home-review]');
      await expect(line).toHaveCount(1);
      await expect(line).toContainText('지난달 돌아보기');
      await line.locator('[data-home-review-open]').click();
      await expect.poll(() => current(page), {timeout:20000}).toBe('review');
      await expect(page.locator('#reviewView [data-rr-name]')).toHaveText('2026년 12월');
      expect(seen.errors).toEqual([]);
    });

    test('홈 한 줄은 토요일(달 중순)엔 없다', async ({page}) => {
      await openReviewHome(page);
      await expect(page.locator('#homeView [data-journal-day]')).toBeVisible();
      await expect(page.locator('#homeView [data-home-review]')).toHaveCount(0);
    });

    test('하루 기록의 [돌아보기]: 고른 날이 든 주 보고서, 뒤로가기 한 번 = 하루 기록', async ({page}) => {
      const {seen} = await openReviewHome(page);
      await page.evaluate(() => window.KPTURouter.go('diary'));
      await page.locator('[data-diary-day="2026-12-09"]').click();
      await page.locator('[data-diary-review]').click();
      await expect.poll(() => current(page), {timeout:20000}).toBe('review');
      await expect(page.locator('#reviewView [data-rr-name]')).toHaveText('12월 2주');
      await page.goBack();
      await expect.poll(() => current(page)).toBe('diary');
      expect(seen.errors).toEqual([]);
    });
  });
}
