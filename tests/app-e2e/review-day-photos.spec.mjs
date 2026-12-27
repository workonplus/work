// 2026-12-27 사용자 지적: 돌아보기 달력에 사진 없는 날이 많다 / 만든 뒤에 지난 날은 고쳐지지 않는다 / 언제까지 담겼는지 모른다 / 밑의 네 칸은 없앤다. 가짜 서버·가짜 글만.
import {test, expect} from '@playwright/test';
import {openReviewHome} from './helpers/review-report-server.mjs';

const view = page => page.locator('#reviewView'), cell = (page, d) => view(page).locator(`[data-rr-calendar] [data-rr-day="2026-12-${d}"]`);
const ready = page => expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});
const photo = (page, d) => cell(page, d).locator('[data-rr-photo]');
const URL_MONTH = '?view=review&rp=month.2026-12-01';
const DAYS = {'2026-12-03':[{id:'A3', name:'20261203_100000.jpg', taken_at:'2026-12-03T01:00:00Z'}], '2026-12-05':[{id:'A5', name:'20261205_100000.jpg', taken_at:'2026-12-05T01:00:00Z'}],
  '2026-12-08':[{id:'S8', name:'Screenshot_20261208.jpg', taken_at:'2026-12-08T01:00:00Z'}], '2026-12-23':[{id:'A23', name:'20261223_100000.jpg', taken_at:'2026-12-23T01:00:00Z'}]};
// 12월 19일에 만든 보고서를 12월 27일에 다시 연다.
async function later(page) {
  const first = await openReviewHome(page, {query:URL_MONTH, od:{days:DAYS}}); await ready(page);
  await page.clock.setFixedTime?.(new Date('2026-12-27T03:00:00Z'));
  await page.goto(page.url()); await ready(page);
  return first;
}
for (const [name, size] of [['폰 412', {width:412, height:900}], ['폴드 884', {width:884, height:900}], ['PC 1280', {width:1280, height:900}]]) {
  test.describe(name, () => {
    test.use({viewport:size, hasTouch:size.width < 1000});
    test('사진 없는 날은 그날 찍은 사진(화면 갈무리 빼고), 만든 뒤 지난 날도. 보고서가 고른 사진은 그대로', async ({page}) => {
      const {seen} = await later(page);
      await expect(photo(page, '03')).toHaveAttribute('data-rr-photo', 'od:A3');
      await expect(photo(page, '23')).toHaveAttribute('data-rr-photo', 'od:A23');
      await expect(photo(page, '08')).toHaveCount(0);
      await expect(photo(page, '05')).toHaveAttribute('data-rr-photo', /^att:/);
      expect(seen.errors).toEqual([]);
    });
    test('만든 뒤 지난 날의 짧은 글도 쓰면 달력에 보인다', async ({page}) => {
      const {seen, state} = await later(page);
      await cell(page, '23').click();
      await view(page).locator('[data-rr-day-panel] [data-rr-edit="d:2026-12-23:w"]').click();
      const box = view(page).locator('[data-rr-day-panel] :is(textarea,input)').first(); await box.fill('가상 송년회'); await box.evaluate(e => e.blur());
      await expect(cell(page, '23').locator('.rr-word')).toHaveText('가상 송년회');
      await expect.poll(() => state.notes.at(-1).metadata.review.report.edits['d:2026-12-23:w']).toBe('가상 송년회');
      expect(seen.errors).toEqual([]);
    });
    test('맨 밑에 [테마 추가]·[다시 만들기]와 어디까지 담겼는지. 마디·먹은 것·경기·빠진 것 칸은 없다', async ({page}) => {
      const {seen} = await later(page);
      expect(await view(page).locator('.rr-body > *').evaluateAll(els => els.slice(-2).map(e => e.className))).toEqual(['rr-add', 'rr-foot']);
      await expect(view(page).locator('[data-rr-tools] button')).toHaveText(['테마 추가', '다시 만들기']);
      await expect(view(page).locator('[data-rr-stale]')).toHaveText('12월 19일까지 담겼어요');
      await expect(view(page).locator('[data-rr-quotes],[data-rr-foods],[data-rr-games],[data-rr-asks]')).toHaveCount(0);
      expect(seen.errors).toEqual([]);
    });
  });
}
