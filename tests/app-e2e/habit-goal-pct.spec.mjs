import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer } from './helpers/repeat-server.mjs';
import { habitViewFixture, HV_NOW, farSession } from './helpers/habit-view-fixture.mjs';

// 요청 4314 '목표 대비 %': 숫자 목표가 있는 습관(걷기·식사)의 추이에만 %를 그린다. 100%를 넘으면 넘은 만큼. 가짜 자료(오늘 = 2026-12-15).
for (const [width, height, mobile] of [[1280, 900, false], [412, 915, true], [360, 800, true], [344, 882, true]]) {
  test(`${width}: 걷기·식사 추이에 목표 대비 %, 목표 없는 습관에는 없음, 넘침 없음`, async ({ browser }) => {
    test.setTimeout(90000);
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const srv = repeatServer(page, habitViewFixture());
    await openHome(page, { menuLayout: null, repeatLine: true, query: '?view=habits', now: HV_NOW, beforeLoad: async () => { await srv.install(); await farSession(page); } });
    const card = id => page.locator(`#habitsView [data-repeat-card-item="${id}"]`);
    // 걷기(목표 10,000): 지난 7일 글 + 7일·5주 막대 아래 %(100% 넘는 날은 넘은 만큼 — 12,800보 = 128%)
    await expect(card('walk').locator('.hv-gg-v')).toHaveText(/^하루 .+보 · \d+%$/);
    const rows = card('walk').locator('[data-hv-goal-pct]');
    await expect(rows).toHaveCount(2);
    await expect(rows.first().locator('span')).toHaveText(['112%', '84%', '103%', '', '128%', '61%', '42%']);
    await expect(rows.first().locator('b')).toHaveText(['112%', '103%', '128%']);
    // 식사: 목표 4개 줄 끝 칸에 지난 날 평균 %
    await expect(card('meal').locator('.hv-mt .hv-cnt i')).toHaveText([/^\d+%$/, /^\d+%$/, /^\d+%$/, /^\d+%$/]);
    for (const id of ['run', 'gym', 'read', 'drink']) await expect(card(id)).not.toContainText('%');
    // 글자가 칸을 넘지 않는다
    const spill = await page.locator('#habitsView [data-hv-goal-pct] span, #habitsView .hv-mt .hv-cnt i').evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0).map(e => e.textContent));
    expect(spill).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await card('walk').scrollIntoViewIfNeeded();
    if (process.env.SHOT_DIR) { await card('walk').screenshot({ path: `${process.env.SHOT_DIR}/walk-${width}.png` }); await card('meal').screenshot({ path: `${process.env.SHOT_DIR}/meal-${width}.png` }); }
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
