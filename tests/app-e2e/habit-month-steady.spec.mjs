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
    // 한 순간에 함께 잰다(옛 달을 다 읽어 다시 그리는 사이 재면 떼어진 요소의 0이 나온다).
    const at = () => page.evaluate(() => { const q = s => document.querySelector(s).getBoundingClientRect(), r = n => [n.x, n.y, n.width, n.height].map(v => Math.round(v * 10) / 10); return { prev: r(q('[data-repeat-month="-1"]')), next: r(q('[data-repeat-month="1"]')), height: r(q('#repeatSheet, #repeatPanel'))[3] }; });
    const same = async month => expect({ month, ...await at() }).toEqual({ month, ...before });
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

// 묶음 검토에서 더함: 처음 읽기는 기록 줄을 12주까지만 받는다. 그보다 앞 달의 기록이 있는데 '기록 없음'이라 하던 것 · 못 읽었을 때 · 읽기 전에 날짜를 눌러 덮는 것.
for (const width of [1280, 412, 360, 344]) test(`${width} 옛 달: 읽는 동안은 '없음'이라 하지 않고 날짜를 못 누름 · 못 읽으면 [다시] · 읽으면 그 달 기록`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width, height: 915 }, isMobile: width < 761, hasTouch: width < 761 });
  const page = await ctx.newPage();
  const f = fixture(); f.entries.push(repeatEntry('old1', 'steps', '2026-07-10', 'steps', { steps: 4000 }, { source: 'health' }), repeatEntry('old2', 'steps', '2026-07-11', 'steps', { steps: 6000 }, { source: 'health' }));
  const srv = repeatServer(page, f), asked = [];
  let mode = 'hold', open; const gate = new Promise(r => { open = r; });
  await openHome(page, { menuLayout: null, repeatLine: true, query: '?view=habits', now: HV_NOW, beforeLoad: async () => {
    await srv.install(); await farSession(page);
    await page.route(u => u.pathname === '/rest/v1/app_repeat_entries', async route => {
      const q = new URL(route.request().url()).searchParams, to = q.getAll('day').find(v => v.startsWith('lte.'))?.slice(4) || '';
      if (route.request().method() !== 'GET' || !to) return route.fallback();
      const from = q.getAll('day').find(v => v.startsWith('gte.')).slice(4), rows = srv.state.entries.filter(e => e.day >= from && e.day <= to); // 진짜 서버처럼 물은 날짜만
      if (to >= '2026-12-01') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
      asked.push(q.getAll('day').join(' '));
      if (mode === 'hold') await gate;
      return mode === 'fail' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' }) : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
    });
  } });
  await page.locator('#habitsView [data-repeat-card="steps"]').click();
  const item = page.locator('#habitsView [data-repeat-item="steps"]'), prev = item.locator('[data-repeat-month="-1"]'), line = item.locator('[data-walk-month]'), note = item.locator('[data-repeat-month-note]');
  await expect(note).toHaveCount(0); await expect(item.locator('[data-repeat-day="2026-12-10"]')).toHaveCount(1);
  const before = await rect(prev);
  for (let i = 0; i < 5; i++) await page.mouse.click(before[0] + before[2] / 2, before[1] + before[3] / 2);
  await expect(item.locator('[data-repeat-month-label]')).toHaveText('2026년 7월');
  await expect(note.locator('[data-wait]')).toBeVisible();
  await expect(line).not.toContainText('없음'); await expect(item.locator('[data-repeat-day]')).toHaveCount(0);
  expect(await rect(prev)).toEqual(before);
  mode = 'fail'; open();
  await expect(note).toContainText('불러오지 못했어요.'); await expect(line).not.toContainText('없음'); await expect(item.locator('[data-repeat-day]')).toHaveCount(0); await expect(item.locator('.hv-cal')).not.toContainText('4,000');
  expect(await rect(prev)).toEqual(before);
  if (process.env.KPTU_SHOTS) await page.screenshot({ path: `${process.env.KPTU_SHOTS}/old-month-fail-${width}.png` });
  mode = 'ok'; await note.locator('[data-repeat-month-retry]').click();
  await expect(line).toHaveText('이 달 10,000걸음 · 하루 평균 5,000'); await expect(note).toHaveCount(0);
  await expect(item.locator('[data-repeat-day="2026-07-10"]')).toContainText('4');
  expect(await rect(prev)).toEqual(before);
  if (process.env.KPTU_SHOTS) await page.screenshot({ path: `${process.env.KPTU_SHOTS}/old-month-ok-${width}.png` });
  const reads = asked.length; await prev.click(); await expect(line).toHaveText('이 달 기록 없음'); // 6월은 다 읽은 뒤에만 '없음'
  await item.locator('[data-repeat-month="1"]').click(); await expect(line).toContainText('10,000걸음');
  expect(asked.length).toBe(reads + 1); // 읽은 달은 다시 읽지 않는다
  await ctx.close();
});
