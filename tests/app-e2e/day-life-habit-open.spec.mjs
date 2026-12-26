// 2026-12-27 사용자 요청: 그날 기록에 습관까지. 습관 줄을 누르면 그 습관의 그날이 열리고, 뒤로가기 한 번이면 누른 자리다. 가짜 자료만.
import {test, expect} from '@playwright/test';
import {openReviewHome} from './helpers/review-report-server.mjs';
import {repeatServer, repeatTrack, repeatEntry} from './helpers/repeat-server.mjs';

const view = page => page.locator('#reviewView'), current = page => page.evaluate(() => window.KPTURouter.current);
for (const [name, size] of [['폰 412', {width:412, height:900}], ['폴드 884', {width:884, height:900}], ['PC 1280', {width:1280, height:900}]]) {
  test.describe(name, () => {
    test.use({viewport:size, hasTouch:size.width < 1000});
    test('습관 줄 → 그 습관 그날, 뒤로가기 한 번 = 펼친 그날', async ({page}) => {
      const srv = repeatServer(page, {tracks:[repeatTrack('w', '가상 걷기', {shape:'steps', cadence:'daily'}), repeatTrack('m', '가상 식사', {shape:'meal', cadence:'log'})],
        entries:[repeatEntry('b1', 'm', '2026-12-13', 'meal', {slot:'lunch', items:[{name:'가상 국수', amount:'1인분', kcal:480, carb_g:88, protein_g:16, fat_g:4}]})]});
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=week.2026-12-13', repeatLine:true, beforeLoad:srv.install});
      await expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});
      await view(page).locator('[data-rr-day="2026-12-13"]').click();
      const life = view(page).locator('[data-rr-day-panel] h3:has-text("그날 생활") + ul > li'), line = life.filter({hasText:'가상 식사'});
      await expect(line).toHaveCount(1, {timeout:20000}); await expect(line.locator('.drl-kind')).toHaveText('습관');
      if (process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}-${size.width}.png`, fullPage:true});
      await line.locator('.rr-line').click();
      await expect.poll(() => current(page), {timeout:20000}).toBe('habits');
      await expect(page.locator('#habitsView')).toContainText('가상 식사');
      await expect(page.locator('#habitsView [data-repeat-detail-back]')).toBeVisible();
      await expect(page.locator('#habitsView .hrp-meal [data-meal-k="kcal"]').first()).toHaveValue('480'); // 그날 적은 것이 펼쳐져 있다
      if (process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}-h-${size.width}.png`});
      await page.goBack();
      await expect.poll(() => current(page)).toBe('review');
      await expect(view(page).locator('[data-rr-day-panel]')).toHaveAttribute('data-rr-day-panel', '2026-12-13');
      await expect(line).toBeVisible();
      expect(seen.errors).toEqual([]);
    });
  });
}
