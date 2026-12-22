// 돌아보기 '그날 돌아보기' 펼침 칸의 손길(주·월): 작은 사진 메뉴(대표 사진으로·빼기), 업무 기록 줄 열기, 업무·그 밖 일정 나누기. 가짜 자료만.
import {test, expect} from '@playwright/test';
import {openReviewHome} from './helpers/review-report-server.mjs';

const view = page => page.locator('#reviewView');
const ready = page => expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});
const panel = page => view(page).locator('[data-rr-day-panel]');
const cell = (page, day) => view(page).locator(`[data-rr-day="${day}"]`);
const thumbs = page => panel(page).locator('.rr-strip button[data-rr-photo]');
const thumb = (page, ref) => panel(page).locator(`.rr-strip [data-rr-photo="${ref}"]`);
const item = (page, id) => page.locator(`#rowMenu [data-row-item="${id}"]`);
const D13 = '2026-12-13', key = `p:d:${D13}`;
const PERIODS = [['월', 'month.2026-12-01'], ['주', 'week.2026-12-13']];
async function openDay(page, query, opts = {}, day = D13) {
  const got = await openReviewHome(page, {query:`?view=review&rp=${query}`, ...opts});
  await ready(page);
  await cell(page, day).click();
  await expect(thumbs(page)).not.toHaveCount(0);
  await expect(panel(page).locator('[aria-busy="true"]')).toHaveCount(0);
  return got;
}
const saved = seen => seen.patches.at(-1)?.metadata.review.report.edits[key];
const rep = page => cell(page, D13).locator('[data-rr-photo]');
const refsOf = async page => {
  const main = await rep(page).getAttribute('data-rr-photo'), all = await thumbs(page).evaluateAll(els => els.map(e => e.dataset.rrPhoto));
  expect(all).toContain(main);
  return {main, other:all.find(r => r !== main)};
};

test.describe('PC 1280', () => {
  test.use({viewport:{width:1280, height:900}});
  for (const [name, query] of PERIODS) test(`${name}: 작은 사진 우클릭 → 대표 설정·빼기·되돌리기, 짧게 누르면 크게 보기`, async ({page}) => {
    const {seen} = await openDay(page, query);
    const {main, other} = await refsOf(page);
    await thumb(page, main).click({button:'right'});
    await expect(item(page, 'unrep')).toHaveText('대표 사진 빼기');
    await expect(item(page, 'rep')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await thumb(page, other).click({button:'right'});
    await expect(item(page, 'rep')).toHaveText('대표 사진으로');
    await item(page, 'rep').click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', other);
    await expect(thumb(page, other).locator('xpath=..').locator('.rr-star')).toHaveText('대표');
    await expect.poll(() => saved(seen)?.ref).toBe(other);
    await page.getByRole('button', {name:'되돌리기'}).click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', main);
    await expect.poll(() => saved(seen)).toBeUndefined();
    await thumb(page, main).click({button:'right'});
    await item(page, 'unrep').click();
    await expect(rep(page)).toHaveCount(0);
    await expect.poll(() => saved(seen)).toBe('');
    await page.getByRole('button', {name:'되돌리기'}).click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', main);
    // Shift+F10도 같은 메뉴
    await thumb(page, other).focus(); await page.keyboard.press('Shift+F10');
    await item(page, 'rep').click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', other);
    await expect(thumb(page, other)).toBeFocused();
    await page.reload(); await ready(page);
    await expect(rep(page)).toHaveAttribute('data-rr-photo', other);
    await cell(page, D13).click();
    await thumb(page, main).click();
    await expect(page.locator('[role="dialog"]:visible')).toHaveCount(1);
    await expect(page.locator('#rowMenu:visible')).toHaveCount(0);
    expect(seen.errors).toEqual([]);
  });

  test('표지가 그날 자동 대표 그대로면 대표를 바꿀 때 표지도 따라간다', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page);
    const hero = view(page).locator('.rr-hero [data-rr-photo]'), ref = await hero.getAttribute('data-rr-photo');
    const day = await view(page).locator(`.rr-day:has([data-rr-photo="${ref}"])`).getAttribute('data-rr-day');
    await cell(page, day).click();
    await expect(thumbs(page).nth(1)).toBeVisible();
    const next = (await thumbs(page).evaluateAll(els => els.map(e => e.dataset.rrPhoto))).find(r => r !== ref);
    await thumb(page, next).click({button:'right'});
    await item(page, 'rep').click();
    await expect(hero).toHaveAttribute('data-rr-photo', next);
    await page.getByRole('button', {name:'되돌리기'}).click();
    await expect(hero).toHaveAttribute('data-rr-photo', ref);
    expect(seen.errors).toEqual([]);
  });
});

test.describe('폰 412', () => {
  test.use({viewport:{width:412, height:900}, hasTouch:true});
  const hold = async (page, locator) => {
    const box = await locator.boundingBox(), cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:box.x + box.width / 2, y:box.y + box.height / 2}]});
    await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  };
  test('꾹 누르면 대표 메뉴, 짧게 누르면 크게 보기', async ({page}) => {
    const {seen} = await openDay(page, 'week.2026-12-13');
    const {other} = await refsOf(page);
    await hold(page, thumb(page, other));
    await expect(item(page, 'rep')).toBeVisible();
    await expect(page.locator('[role="dialog"]:visible')).toHaveCount(0);
    await item(page, 'rep').click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', other);
    await thumb(page, other).tap();
    await expect(page.locator('[role="dialog"]:visible')).toHaveCount(1);
    expect(seen.errors).toEqual([]);
  });

  test('폰 사진첩 사진은 대표로 못 고르고 까닭을 보인다', async ({browser}) => {
    const context = await browser.newContext({viewport:{width:412, height:900}, hasTouch:true, serviceWorkers:'block', userAgent:'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.1'});
    const page = await context.newPage();
    await page.addInitScript(() => {
      const listeners = [], k = 'PhoneKeyForTest_0123456789';
      window.KPTUAppShell = {postMessage(m) { if (m === 'photos:hello') setTimeout(() => listeners.forEach(fn => fn({data:`photos:state:{"access":"full","key":"${k}","trash":true}`})), 0); }, addEventListener(type, fn) { if (type === 'message') listeners.push(fn); }};
    });
    const {seen} = await openDay(page, 'month.2026-12-01', {beforeLoad:async () => {
      await page.route('**/__phone/**', r => (new URL(r.request().url()).pathname.endsWith('/page')
        ? r.fulfill({json:{items:[{id:'7', name:'IMG_7.jpg', day:D13, taken_at:`${D13}T12:00:00+09:00`, kind:'photo', size_bytes:7, width:10, height:10}], next:null, total:1}})
        : r.fulfill({contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'})));
    }});
    const before = await rep(page).getAttribute('data-rr-photo');
    await hold(page, thumb(page, 'ph:7'));
    await expect(item(page, 'rep')).toHaveAttribute('aria-disabled', 'true');
    await item(page, 'rep').click({force:true});
    await expect(page.locator('.kptu-notice')).toContainText('폰에만 있는 사진은 대표로 고를 수 없어요');
    await expect(rep(page)).toHaveAttribute('data-rr-photo', before);
    expect(saved(seen)).toBeUndefined();
    await context.close();
  });
});
