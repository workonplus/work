import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { openEmphasisFixture } from './helpers/calendar-task-emphasis.mjs';
import { openWeeklyTab, openDayHome } from './helpers/weekly-tab.mjs';
// WEEK-일요일시작(사용자 결정 2026-11-29 "홈 요일 순서 일월화수목금토로" → 범위 "나"): 홈 [하루] 날짜 줄과 일정 › 달력 주간 보기의
// 한 주 = 일요일~토요일(KST). ‹ ›는 7일, [이번 주]·오늘은 오늘이 든 일~토 주. 주간보고([주간 보고])의 주는 월요일~일요일 그대로.
test.use({ timezoneId: 'Asia/Seoul' });
const days = page => page.locator('#journalRoot [data-journal-date]');
const SUNDAY = '2026-11-29T01:00:00Z', WEDNESDAY = '2026-12-02T01:00:00Z'; // 10:00 KST

for (const [width, height] of [[1280, 900], [412, 915]]) {
  test(`${width}: 홈 날짜 줄은 일요일 시작 — 오늘 일요일이면 '일 29' ~ '토 5', ‹ ›는 7일`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openHome(page, { now: SUNDAY });
    await expect(days(page)).toHaveCount(7);
    const list = await days(page).evaluateAll(els => els.map(el => el.dataset.journalDate));
    expect(list).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    await expect(days(page).first().locator('.journal-weekday')).toHaveText('일');
    await expect(days(page).first().locator('.journal-num')).toHaveText('29');
    await expect(days(page).last().locator('.journal-weekday')).toHaveText('토');
    await expect(days(page).last().locator('.journal-num')).toHaveText('5');
    await expect(days(page).first()).toHaveClass(/sunday/);
    await expect(days(page).last()).toHaveClass(/saturday/);
    await expect(days(page).first()).toHaveAttribute('aria-current', 'date');
    await page.screenshot({ path: test.info().outputPath(`home-week-sunday-${width}.png`), clip: { x: 0, y: 0, width, height: 260 } });
    const next = page.locator('#journalRoot [data-journal-next]'), prev = page.locator('#journalRoot [data-journal-prev]');
    await next.click();
    await expect(days(page).first()).toHaveAttribute('data-journal-date', '2026-12-06');
    await expect(days(page).last()).toHaveAttribute('data-journal-date', '2026-12-12');
    await prev.click(); await prev.click();
    await expect(days(page).first()).toHaveAttribute('data-journal-date', '2026-11-22');
    await page.locator('#journalRoot [data-journal-today]').click();
    await expect(days(page).first()).toHaveAttribute('data-journal-date', '2026-11-29');
  });
}

test('홈: 오늘이 수요일이어도 날짜 줄은 그 주 일요일부터', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await openHome(page, { now: WEDNESDAY });
  await expect(days(page).first()).toHaveAttribute('data-journal-date', '2026-11-29');
  await expect(days(page).last()).toHaveAttribute('data-journal-date', '2026-12-05');
  await expect(page.locator('#journalRoot [data-journal-date="2026-12-02"]')).toHaveAttribute('aria-current', 'date');
});

// NAV-조직사업합침: 주간 보고는 [조직·사업] › [주간 보고](라우터 weekly). 홈과 오가는 길은 helpers/weekly-tab.mjs.
test('[주간 보고]의 주는 월요일 시작 그대로(일요일에 열면 앞 월요일 주)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page, { now: SUNDAY });
  await openWeeklyTab(page);
  await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toContainText('11.23~11.29');
});
test('홈: [주간 보고](월~일)에서 홈으로 돌아오면 오늘이 든 일~토 주', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await openHome(page, { now: SUNDAY });
  await openWeeklyTab(page);
  await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toContainText('11.23~11.29');
  await openDayHome(page);
  await expect(days(page).first()).toHaveAttribute('data-journal-date', '2026-11-29');
  await expect(days(page).last()).toHaveAttribute('data-journal-date', '2026-12-05');
  await expect(page.locator('#journalRoot [data-journal-date="2026-11-29"]')).toHaveAttribute('aria-pressed', 'true');
});

for (const width of [1280]) test(`${width}: 달력 주간 보기는 일요일 시작 — 제목 범위·‹ › 7일·오늘`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const { calls } = await openEmphasisFixture(page, { view: 'week', now: Date.parse(SUNDAY) });
  await expect(page.locator('.cwv-day')).toHaveCount(7);
  expect(await page.locator('.cwv-date').allTextContents()).toEqual(['일 29', '월 30', '화 1', '수 2', '목 3', '금 4', '토 5']);
  await expect(page.locator('#monthTitle .calendar-title-full')).toHaveText('11.29~12.5');
  await expect.poll(() => calls.find(c => c.action === 'events')?.min).toBe('2026-11-28T15:00:00.000Z');
  await page.screenshot({ path: test.info().outputPath(`calendar-week-sunday-${width}.png`) });
  await page.locator('#nextMonthBtn').click();
  await expect(page.locator('.cwv-day').first()).toHaveAttribute('data-date', '2026-12-06');
  await expect(page.locator('#monthTitle .calendar-title-full')).toHaveText('12.6~12.12');
  await page.locator('#prevMonthBtn').click(); await page.locator('#prevMonthBtn').click();
  await expect(page.locator('.cwv-day').first()).toHaveAttribute('data-date', '2026-11-22');
  await page.locator('#calendarTodayBtn').click();
  await expect(page.locator('.cwv-day').first()).toHaveAttribute('data-date', '2026-11-29');
});

test('달력 주간 보기: 오늘이 수요일이어도 그 주 일요일부터', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await openEmphasisFixture(page, { view: 'week', now: Date.parse(WEDNESDAY) });
  await expect(page.locator('.cwv-day').first()).toHaveAttribute('data-date', '2026-11-29');
  await expect(page.locator('.cwv-day').last()).toHaveAttribute('data-date', '2026-12-05');
});
