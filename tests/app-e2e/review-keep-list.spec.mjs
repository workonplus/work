// 돌아보기 모음(요청 4878): 잡지 표지, 거르기, 뒤로가기 자리, 앞뒤 확정본(밀기·화살표·‹ ›), 두 번째 방문의 받는 양.
import {test, expect} from '@playwright/test';
import {openKeep, reviewNote, sample} from './helpers/review-keep-server.mjs';

const view = page => page.locator('#reviewView');
const tiles = page => view(page).locator('[data-rk-open]');
const tile = (page, key) => view(page).locator(`[data-rk-open="${key}"]`);
const name = page => view(page).locator('[data-rr-name]');
const read = page => expect(view(page).locator('.rk-mag:not([aria-busy])')).toBeVisible({timeout:20000});
const shown = async page => expect(tiles(page).first()).toBeVisible({timeout:20000});
const keys = page => tiles(page).evaluateAll(els => els.map(e => e.dataset.rkOpen));
const noOverflow = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
async function swipe(page, from, to) {
  await page.evaluate(([a, b]) => {
    const el = document.elementFromPoint(a, 400), fire = (type, x) => { const t = new Touch({identifier:1, target:el, clientX:x, clientY:400}); el.dispatchEvent(new TouchEvent(type, {bubbles:true, cancelable:true, touches:type === 'touchend' ? [] : [t], changedTouches:[t]})); };
    fire('touchstart', a); for (let i = 1; i <= 4; i++) fire('touchmove', a + (b - a) * i / 4); fire('touchend', b);
  }, [from, to]);
}

for (const [label, size] of [['폰 412', {width:412, height:900}], ['폴드 884', {width:884, height:1000}], ['PC 1280', {width:1280, height:900}]]) {
  test(`${label}: 표지 모음의 차례, 사진 없는 표지, 거르기, 뒤로가기 = 보던 자리`, async ({browser}) => {
    const page = await (await browser.newContext({viewport:size, hasTouch:size.width < 1000})).newPage();
    const {seen, lists} = await openKeep(page); await shown(page);
    expect(await keys(page)).toEqual(['week.2026-11-29', 'month.2026-11-01', 'week.2026-11-22', 'week.2026-11-15', 'week.2026-10-25', 'month.2025-12-01']);
    await expect(view(page).locator('.rk-year')).toHaveText(['2026년', '2025년']);
    await expect(view(page).locator('.rk-left')).toContainText('확정 안 한 것 2'); await expect(view(page).locator('[data-rk-wait]')).toHaveText(['12월 2주', '11월 2주']);
    await expect(tile(page, 'week.2026-11-15')).toHaveClass(/is-plain/); await expect(tile(page, 'week.2026-11-15').locator('.rk-pic')).toHaveCount(0);
    const [w, h] = await tile(page, 'week.2026-11-15').evaluate(e => [e.offsetWidth, e.offsetHeight]); expect(Math.abs(h / w - 4 / 3)).toBeLessThan(.03);
    await expect(tile(page, 'week.2026-11-29').locator('img').first()).toBeVisible(); await noOverflow(page);
    await tile(page, 'week.2026-10-25').scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
    const y = await page.evaluate(() => scrollY); expect(y).toBeGreaterThan(100);
    await tile(page, 'week.2026-10-25').click(); await read(page); await expect(name(page)).toHaveText('10월 5주');
    expect(await page.evaluate(() => scrollY)).toBeLessThan(5); await noOverflow(page);
    // 수정 모드 → 보는 모드 → 모음의 보던 자리
    await view(page).locator('.rr-nav [data-rr-fix]').click(); await expect(view(page).locator('[data-rr-done]')).toBeVisible();
    await page.goBack(); await read(page); await expect(name(page)).toHaveText('10월 5주');
    await page.goBack(); await shown(page); await expect(tile(page, 'week.2026-10-25')).toBeFocused();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y - 5); expect(await page.evaluate(() => scrollY)).toBeLessThan(y + 5);
    await page.waitForTimeout(400); // 표지 전환이 끝난 뒤 누른다(시험 도구가 가려진 줄 알고 화면을 굴리지 않게)
    // [모음]으로 돌아와도 같은 자리
    await tile(page, 'week.2026-10-25').click(); await read(page); await view(page).locator('[data-rr-unit="list"]').click();
    await expect(tile(page, 'week.2026-10-25')).toBeFocused(); expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(5);
    await view(page).locator('[data-rk-filter="month"]').click(); expect(await keys(page)).toEqual(['month.2026-11-01', 'month.2025-12-01']); await noOverflow(page);
    // 본문은 한 번도 받지 않고, 다시 열 때는 번호와 고친 때만
    expect(lists.filter(s => s !== 'id,updated_at')).toHaveLength(1); expect(lists.length).toBeGreaterThan(1);
    expect(seen.errors).toEqual([]); await page.context().close();
  });
}

test('폰: 밀기로 앞뒤 확정본, 끝에서는 그대로(달력·할 일로 넘어가지 않는다)', async ({browser}) => {
  const page = await (await browser.newContext({viewport:{width:412, height:900}, hasTouch:true, reducedMotion:'reduce'})).newPage();
  const {seen} = await openKeep(page); await shown(page);
  await tile(page, 'month.2026-11-01').click(); await read(page);
  await swipe(page, 320, 90); await expect(name(page)).toHaveText('12월 1주'); await read(page);
  await swipe(page, 320, 90); await page.waitForTimeout(400); await expect(name(page)).toHaveText('12월 1주'); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('review');
  await swipe(page, 90, 320); await expect(name(page)).toHaveText('2026년 11월'); await read(page);
  await swipe(page, 90, 320); await expect(name(page)).toHaveText('11월 4주'); await read(page);
  await page.goBack(); await expect(tile(page, 'week.2026-11-22')).toBeFocused(); await expect(tile(page, 'week.2026-11-22')).toBeInViewport(); // 마지막에 본 표지
  expect(seen.errors).toEqual([]);
});

test('PC: 화살표·‹ ›로 앞뒤 확정본, 모음을 거치지 않은 ‹ ›는 지난주·다음 주', async ({page}) => {
  await page.setViewportSize({width:1280, height:900});
  const {seen} = await openKeep(page); await shown(page);
  await tile(page, 'week.2026-11-29').focus(); await page.keyboard.press('Enter'); await read(page);
  await expect(view(page).locator('[data-rr-go="1"]')).toBeDisabled();
  await page.keyboard.press('ArrowLeft'); await expect(name(page)).toHaveText('2026년 11월'); await read(page);
  await view(page).locator('[data-rr-go="-1"]').click(); await expect(name(page)).toHaveText('11월 4주'); await read(page);
  await page.reload(); await read(page); await expect(view(page).locator('[data-rr-go="-1"]')).toBeEnabled(); // 새로고침해도 앞뒤가 이어진다
  await page.keyboard.press('ArrowRight'); await expect(name(page)).toHaveText('2026년 11월'); await read(page);
  await view(page).locator('[data-rr-unit="week"]').click(); await expect(name(page)).toHaveText('12월 1주'); await read(page);
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(300); await expect(name(page)).toHaveText('12월 1주');
  await view(page).locator('[data-rr-go="-1"]').click(); await expect(name(page)).toHaveText('11월 4주');
  expect(seen.errors).toEqual([]);
});

test("'확정 안 한 것'에서 확정하고 뒤로 오면 모음에 있다. 어두운 화면·사진 없는 표지 글자가 읽힌다", async ({page}) => {
  await page.emulateMedia({colorScheme:'dark'}); await page.setViewportSize({width:412, height:900});
  const {seen} = await openKeep(page); await shown(page);
  await view(page).locator('[data-rk-wait]').first().click(); await expect(view(page).locator('[data-rr-keep]')).toBeVisible({timeout:20000});
  await view(page).locator('[data-rr-keep]').click(); await read(page);
  await page.goBack(); await expect(tile(page, 'week.2026-12-06')).toBeVisible(); await expect(view(page).locator('.rk-left')).toContainText('확정 안 한 것 1');
  const low = await view(page).evaluate(root => {
    const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => x / 255).map(x => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
    return [...root.querySelectorAll('.rk-cover')].map(e => { const a = lum(getComputedStyle(e).color), b = lum(getComputedStyle(e).backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }).filter(x => x < 4.5);
  });
  expect(low).toEqual([]); expect(seen.errors).toEqual([]);
});

test('확정한 것이 없을 때, 목록을 못 읽을 때, 그사이 없어진 것을 눌렀을 때', async ({page}) => {
  const {state} = await openKeep(page, {notes:[reviewNote('week', '2026-12-13', '2026-12-19'), ...sample().slice(2, 4)]}); await shown(page);
  state.notes.splice(1, 1); await tile(page, 'week.2026-11-29').click();
  await expect(page.locator('.kptu-notice')).toContainText('찾지 못했어요', {timeout:20000}); await expect(tile(page, 'week.2026-11-29')).toHaveCount(0);
  state.notes.splice(1, 1); await view(page).locator('[data-rr-unit="week"]').click(); await expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});
  await view(page).locator('[data-rr-unit="list"]').click(); await expect(view(page)).toContainText('확정한 돌아보기 없음');
});
