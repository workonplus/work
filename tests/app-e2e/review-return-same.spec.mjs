// 돌아보기에서 다른 화면에 다녀오면 노트를 다시 읽는다. 바뀐 것이 없으면 보던 그림을 똑같은 그림으로 갈아 끼우지 않는다 —
// 돌아오자마자 누르려던 줄이 사라지거나(그 누름이 버려진다) 초점이 풀리지 않게. 다른 기기에서 바뀌었으면 새것으로 그린다. 가짜 자료만.
import {test, expect} from '@playwright/test';
import {openReviewHome, SB} from './helpers/review-report-server.mjs';

const D13 = '2026-12-13';
const view = page => page.locator('#reviewView');
const ready = page => expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});
const current = page => page.evaluate(() => window.KPTURouter.current);

// 돌아온 뒤의 노트 읽기를 붙들어, 옛 그림이 보이는 동안과 읽기가 끝난 뒤를 나누어 본다.
async function leaveAndReturn(page, {before = async () => {}} = {}) {
  let release, asked = 0; const gate = new Promise(r => { release = r; });
  await page.evaluate(() => window.KPTURouter.go('calendar', {source:'delegated'})); await expect.poll(() => current(page)).toBe('calendar');
  await before();
  const hold = async r => { if (r.request().method() === 'GET') { asked++; await gate; } await r.fallback(); };
  await page.route(`${SB}/rest/v1/app_notes**`, hold);
  await page.goBack(); await expect.poll(() => current(page)).toBe('review');
  await expect.poll(() => asked).toBeGreaterThan(0);
  return async () => { const done = page.waitForResponse(r => r.url().includes('/rest/v1/app_notes')); release(); await done; await page.waitForTimeout(500); await page.unroute(`${SB}/rest/v1/app_notes**`, hold); };
}
const mark = page => view(page).evaluate(v => { for (const s of ['[data-rr-made]', '[data-rr-day-panel]', '.rr-line', '.rr-cal', '[data-rr-edit="title"]']) v.querySelector(s).__same = true; });
const same = page => view(page).evaluate(v => ['[data-rr-made]', '[data-rr-day-panel]', '.rr-line', '.rr-cal', '[data-rr-edit="title"]'].map(s => v.querySelector(s)?.__same === true));

for (const [width, height] of [[1280, 900], [880, 1000], [412, 900], [344, 800]]) test.describe(`${width}`, () => {
  test.use({viewport:{width, height}, hasTouch:width < 1000});
  for (const [name, query] of [['월', 'month.2026-12-01'], ['주', 'week.2026-12-13']]) test(`${name}: 바뀐 것이 없으면 다녀와도 보던 줄·초점이 그대로`, async ({page}) => {
    const {seen} = await openReviewHome(page, {query:`?view=review&rp=${query}`});
    await ready(page); await view(page).locator(`[data-rr-day="${D13}"]`).click();
    const line = view(page).locator('[data-rr-day-panel] .rr-line').first();
    await expect(line).toBeVisible(); await expect(view(page).locator('[data-rr-day-panel] [aria-busy="true"]')).toHaveCount(0);
    await mark(page);
    const finish = await leaveAndReturn(page);
    await line.focus();
    await finish();
    expect(await same(page)).toEqual([true, true, true, true, true]);
    await expect(line).toBeFocused();
    expect(seen.errors).toEqual([]);
  });

  test('쓰던 답이 있어도 그대로, 다른 기기에서 제목이 바뀌었으면 새 제목으로 그리고 펼친 날과 답은 남는다', async ({page}) => {
    const {seen, state} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page); await view(page).locator('[data-rr-answer]').first().click();
    const answer = view(page).locator('.rr-answer-form textarea'); await answer.fill('가상 답 쓰는 중');
    await view(page).locator(`[data-rr-day="${D13}"]`).click(); await expect(view(page).locator('.rr-line').first()).toBeVisible();
    await mark(page);
    await (await leaveAndReturn(page))();
    expect(await same(page)).toEqual([true, true, true, true, true]);
    await expect(answer).toHaveValue('가상 답 쓰는 중');
    await (await leaveAndReturn(page, {before:async () => {
      const note = state.notes.find(n => n.metadata.review.kind === 'month');
      note.metadata = {...note.metadata, review:{...note.metadata.review, report:{...note.metadata.review.report, edits:{...note.metadata.review.report.edits, title:'다른 기기의 가상 제목'}}}};
      note.updated_at = new Date(Date.parse(note.updated_at) + 60000).toISOString();
    }}))();
    await expect(view(page).locator('[data-rr-edit="title"]')).toHaveText('다른 기기의 가상 제목');
    await expect(view(page).locator('[data-rr-day-panel]')).toHaveAttribute('data-rr-day-panel', D13);
    await expect(answer).toHaveValue('가상 답 쓰는 중');
    expect(seen.errors).toEqual([]);
  });

  test('[주]를 누르고 다 읽기 전에 [월]로 돌아와도 [다시 만들기]가 눌린다', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page); const again = view(page).locator('[data-rr-again]'); await expect(again).toBeEnabled();
    let release, asked = 0; const gate = new Promise(r => { release = r; }), url = `${SB}/rest/v1/app_notes**`;
    await page.route(url, async r => { if (r.request().method() === 'GET') { asked++; await gate; } await r.fallback(); });
    await view(page).locator('[data-rr-unit="week"]').click(); await expect(again).toBeDisabled(); await expect.poll(() => asked).toBeGreaterThan(0);
    await view(page).locator('[data-rr-unit="month"]').click(); release();
    await expect(again).toBeEnabled(); await expect(view(page).locator('[data-rr-unit="month"]')).toHaveAttribute('aria-pressed', 'true');
    expect(seen.errors).toEqual([]);
  });
});
