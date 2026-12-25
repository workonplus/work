import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack, repeatEntry } from './helpers/repeat-server.mjs';
import { habitViewFixture, HV_NOW, farSession } from './helpers/habit-view-fixture.mjs';

// 요청 5175: 습관 세부에서 달을 ‹ › 로 넘겨도 창 높이와 ‹ › 자리가 그대로라 같은 자리를 이어 눌러 넘긴다.
// 오늘 = 2026-12-15. 12월·11월(5주), 8월(6주), 2월(일요일 시작 4주), 기록 있는 달·없는 달을 오간다. 가짜 자료만.
const SIZES = [[1280, 900, false], [412, 915, true], [360, 800, true], [344, 882, true]];
const SHAPES = [['walk', '숫자 목표(걸음)'], ['steps', '걷기(폰 걸음)'], ['meal', '식사'], ['drink', '음주'], ['gym', '근력'], ['run', '달리기'], ['read', '체크·독서']];
const MONTHS = ['12월', '11월', '10월', '9월', '8월', '7월', '6월', '5월', '4월', '3월', '2월'].map(m => `2026년 ${m}`);
function fixture() {
  const f = habitViewFixture();
  f.tracks.push(repeatTrack('steps', '가상 걷기', { shape: 'steps', sort: 6 }));
  f.entries.push(repeatEntry('st1', 'steps', '2026-12-14', 'steps', { steps: 12345, meters: 8100, seconds: 5400 }, { source: 'health' }));
  return f;
}
const rect = el => el.evaluate(n => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10); });

for (const [width, height, mobile] of SIZES) for (const [id, name] of SHAPES) {
  test(`${width} ${name}: 달을 넘겨도 ‹ › 자리·창 높이 그대로, 같은 자리 열 번 = 열 달`, async ({ browser }) => {
    test.setTimeout(90000);
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const srv = repeatServer(page, fixture());
    await openHome(page, { repeatLine: true, now: HV_NOW, beforeLoad: async () => { await srv.install(); await farSession(page); } });
    await page.locator('#journalRoot [data-journal-repeat] [data-repeat-open]').click();
    await page.locator(`[data-repeat-sheet] [data-repeat-card="${id}"]`).click();
    const win = page.locator('#repeatSheet, #repeatPanel').first();
    const prev = page.locator('[data-repeat-month="-1"]'), next = page.locator('[data-repeat-month="1"]'), label = page.locator('[data-repeat-month-label]');
    await expect(label).toHaveText(MONTHS[0]);
    await prev.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400); // 판 올라오는 움직임이 끝난 뒤 잰다
    const before = { prev: await rect(prev), next: await rect(next), height: (await rect(win))[3] };
    const same = async month => expect({ month, prev: await rect(prev), next: await rect(next), height: (await rect(win))[3] }).toEqual({ month, ...before });
    const [x, y, w, h] = before.prev;
    for (let i = 1; i <= 10; i++) {
      await page.mouse.click(x + w / 2, y + h / 2); // 늘 같은 자리
      await expect(label).toHaveText(MONTHS[i]);
      await same(MONTHS[i]);
    }
    for (let i = 9; i >= 0; i--) { await next.click(); await expect(label).toHaveText(MONTHS[i]); await same(MONTHS[i]); }
    // 기다리지 않고 잇달아 열 번
    for (let i = 0; i < 10; i++) await page.mouse.click(x + w / 2, y + h / 2);
    await expect(label).toHaveText(MONTHS[10]);
    await same(MONTHS[10]);
    // 여섯 주 자리: 달력 칸은 늘 42개, 칸 높이 한 가지
    const cells = await page.locator('[data-repeat-item] .hv-cal > :not(.hv-wd)').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().height)));
    expect(cells.length).toBe(42);
    expect(new Set(cells).size).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

test('생활 › 습관 화면의 세부: 읽어 둔 것보다 옛 달로 넘겨도 화면이 읽기 칸으로 바뀌지 않는다', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const srv = repeatServer(page, fixture());
  await openHome(page, { menuLayout: null, repeatLine: true, query: '?view=habits', now: HV_NOW, beforeLoad: async () => { await srv.install(); await farSession(page); } });
  await page.locator('#habitsView [data-repeat-card="steps"]').click();
  const prev = page.locator('#habitsView [data-repeat-month="-1"]'), label = page.locator('#habitsView [data-repeat-month-label]');
  await expect(label).toHaveText('2026년 12월');
  const [x, y, w, h] = await rect(prev);
  for (let i = 0; i < 16; i++) await page.mouse.click(x + w / 2, y + h / 2);
  await expect(label).toHaveText('2025년 8월');
  await expect.poll(() => rect(prev)).toEqual([x, y, w, h]); // 옛 기록을 다 읽은 뒤 다시 그려도 같은 자리
  await expect(page.locator('#habitsView [data-walk-month]')).toHaveText('이 달 기록 없음');
  await ctx.close();
});
