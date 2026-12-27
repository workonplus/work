// PCM2(2026-12-09 16:21 사용자 결정 "2번 대신 꾹누르면 우클릭으로 작동 (선택이랑 겹치는 경우 있으면 대안제시)", 조사 #3507 ②):
// 넓은 화면(PC 크기, 761px~)이면 줄 ⋯ 없음 — 공용 판정 한 곳(app/input-kind.mjs rowDotsShown). 메뉴로 가는 길은 우클릭·Shift+F10, 그리고
// 꾹 누르기가 다른 일(고르기·끌기)에 쓰이지 않는 줄은 손가락 꾹 누르기 = 우클릭과 같은 메뉴(app/row-menu.js bindRowMenuInput).
// 터치 되는 PC 흉내: 마우스 PC(hover:hover · pointer:fine · any-pointer:fine)에 손가락 입력도 있다(any-pointer:coarse 참) — #3507의 원인 기기.
// 화면 표: helpers/row-menu-screens.mjs SCREENS의 rowOnly 화면(업무 자료·파일·잊지 말기). 꾹 누르기 = 메뉴는 holdMenu 화면(잊지 말기).
import { test, expect } from '@playwright/test';
import { SCREENS, MENUS } from './helpers/row-menu-screens.mjs';
import { holdTouch } from './helpers/finger.mjs';

const ROW_ONLY = SCREENS.filter(([, , opt]) => opt?.rowOnly);
const HOLD = SCREENS.filter(([, , opt]) => opt?.holdMenu);
// 터치 되는 PC: 화면을 그리기 전에 matchMedia의 any-pointer:coarse만 참으로(나머지 마우스 판정은 브라우저 값 그대로).
const touchLaptop = page => page.addInitScript(() => {
  const real = window.matchMedia.bind(window);
  window.matchMedia = q => {
    const m = real(q);
    if (/^\(\s*any-pointer\s*:\s*coarse\s*\)$/.test(String(q).trim())) Object.defineProperty(m, 'matches', { get: () => true });
    return m;
  };
});
const menuItems = page => page.locator(MENUS).filter({ visible: true }).first().evaluate(box =>
  [...box.querySelectorAll('button')].filter(b => b.checkVisibility()).map(b => (b.querySelector('span:not(.lu-menu-key)')?.textContent ?? b.textContent).replace(/\s+/g, ' ').trim()).filter(Boolean));
const menuShown = page => expect.poll(() => page.locator(MENUS).filter({ visible: true }).count(), { message: '메뉴가 열림' }).toBeGreaterThan(0);
const firstRow = async (page, { root, row }) => { const r = page.locator(`${root} ${row}`).filter({ visible: true }).first(); await expect(r).toBeVisible(); return r; };

test.describe('터치 되는 PC 1280', () => {
  test.use({ hasTouch: false, isMobile: false });
  for (const [name, open] of ROW_ONLY) test(`${name}: 줄 ⋯가 없고 우클릭이 그 줄 메뉴`, async ({ page }) => {
    await touchLaptop(page);
    const screen = await open(page, 1280);
    expect(await page.evaluate(() => matchMedia('(any-pointer:coarse)').matches && matchMedia('(hover:hover) and (pointer:fine)').matches), '터치 되는 PC 흉내').toBe(true);
    const row = await firstRow(page, screen);
    expect(await page.locator(`${screen.root} ${screen.pick}`).count(), '넓은 화면은 줄 ⋯ 없음(숨김이 아니라 없음)').toBe(0);
    await row.click({ button: 'right', position: { x: 12, y: 8 } });
    await menuShown(page);
    expect(screen.errors).toEqual([]);
  });
  for (const [name, open] of HOLD) test(`${name}: 꾹 누르기 = 우클릭 메뉴와 같은 항목·같은 순서`, async ({ page }) => {
    await touchLaptop(page);
    const screen = await open(page, 1280);
    const row = await firstRow(page, screen);
    await row.click({ button: 'right', position: { x: 12, y: 8 } });
    await menuShown(page);
    const byRight = await menuItems(page);
    expect(byRight.length).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(page.locator(MENUS).filter({ visible: true })).toHaveCount(0);
    await holdTouch(await firstRow(page, screen));
    await menuShown(page);
    expect(await menuItems(page), '꾹 누르기 메뉴 = 우클릭 메뉴').toEqual(byRight);
    // 손을 뗄 때 따라오는 누름은 삼킨다 — 메뉴가 그대로 열려 있고, 줄의 다른 동작(원문 열기 등)이 일어나지 않는다.
    await page.waitForTimeout(300);
    await expect(page.locator(MENUS).filter({ visible: true })).toHaveCount(1);
    expect(screen.errors).toEqual([]);
  });
  for (const [name, open] of HOLD) test(`${name}: 짧게 누르기·꾹 누른 뒤 움직이기는 메뉴 없음`, async ({ page }) => {
    await touchLaptop(page);
    const screen = await open(page, 1280);
    await holdTouch(await firstRow(page, screen), 150);
    await page.waitForTimeout(300);
    await expect(page.locator(MENUS).filter({ visible: true })).toHaveCount(0);
    // 꾹(0.65초) 누른 뒤 옆으로 움직이고 떼기 = 메뉴 없음(밀기·굴리기가 맡는다).
    const b = await (await firstRow(page, screen)).boundingBox(), x = b.x + 40, y = b.y + b.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 30, y, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await page.waitForTimeout(300);
    await expect(page.locator(MENUS).filter({ visible: true })).toHaveCount(0);
    expect(screen.errors).toEqual([]);
  });
});

// 화면이 바쁘면 브라우저는 밀린 0.5초 예약보다 손 뗌을 먼저 처리한다. 그 차례를 늘 같게 만들려고 누르기 직전에 0.5초 예약만 늦춘다
// (photos-delete-two-way.spec.mjs holdWithLateTimer와 같은 방법). 꾹인지는 누른 시각과 뗀 시각으로 가린다.
const lateHoldTimer = page => page.evaluate(() => {
  const real = window.setTimeout;
  window.setTimeout = (fn, wait, ...rest) => real(fn, wait === 500 ? 2500 : wait, ...rest);
});
for (const [name, open] of HOLD) test.describe(`${name} 바쁜 화면`, () => {
  test.use({ hasTouch: false, isMobile: false });
  test('손 뗌이 0.5초 예약보다 먼저 처리돼도 꾹 누르기는 메뉴를 열고 뒤따르는 누름은 삼킨다, 짧게 누르기는 메뉴 없음', async ({ page }) => {
    await touchLaptop(page);
    const screen = await open(page, 1280);
    await firstRow(page, screen);
    await lateHoldTimer(page);
    await holdTouch(await firstRow(page, screen), 150);
    await page.waitForTimeout(300);
    await expect(page.locator(MENUS).filter({ visible: true })).toHaveCount(0);
    await page.evaluate(() => { window.__clicks = 0; document.addEventListener('click', () => { window.__clicks++; }, true); });
    await holdTouch(await firstRow(page, screen));
    await menuShown(page);
    await page.waitForTimeout(300);
    await expect(page.locator(MENUS).filter({ visible: true })).toHaveCount(1);
    expect(await page.evaluate(() => window.__clicks), '뒤따르는 누름은 줄에 닿지 않음').toBe(0);
    expect(screen.errors).toEqual([]);
  });
});

for (const [name, open] of HOLD) test.describe(`${name} 폰 412`, () => {
  test.use({ hasTouch: true, isMobile: true });
  test('폰은 줄 ⋯(항목 하나뿐인 줄은 그 단추)가 있고 눌러 열린다', async ({ page }) => {
    const screen = await open(page, 412);
    const more = (await firstRow(page, screen)).locator(screen.dots).first();
    await expect(more).toBeVisible();
    await more.tap();
    await menuShown(page);
    expect(screen.errors).toEqual([]);
  });
});

for (const [name, open] of HOLD) test.describe(`${name} 마우스 PC 1280`, () => {
  test.use({ hasTouch: false, isMobile: false });
  test('우클릭은 그대로 그 줄 메뉴(⋯ 없음)', async ({ page }) => {
    const screen = await open(page, 1280);
    expect(await page.locator(`${screen.root} ${screen.pick}`).count()).toBe(0);
    await (await firstRow(page, screen)).click({ button: 'right', position: { x: 12, y: 8 } });
    await menuShown(page);
    expect(screen.errors).toEqual([]);
  });
});

// 읽을 거리(News) 글 줄(now-row-acts.js bindNowRows — 전부터 ⋯ 없이 우클릭): 꾹 누르기 = 우클릭과 같은 메뉴.
test.describe('읽을 거리 글 줄 터치 되는 PC 1280', () => {
  test.use({ hasTouch: false, isMobile: false });
  test('꾹 누르기 = 우클릭 메뉴와 같은 항목·같은 순서', async ({ page }) => {
    await touchLaptop(page);
    const { start, openNews } = await import('./helpers/news-server.mjs');
    const { errors } = await start(page, 1280);
    await openNews(page, 1280);
    const row = () => page.locator('#nowPanelNews [data-nw-key]').filter({ visible: true }).first();
    await expect(row()).toBeVisible();
    await row().click({ button: 'right', position: { x: 12, y: 8 } });
    await menuShown(page);
    const byRight = await menuItems(page);
    expect(byRight.length).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(page.locator(MENUS).filter({ visible: true })).toHaveCount(0);
    await holdTouch(row());
    await menuShown(page);
    expect(await menuItems(page), '꾹 누르기 메뉴 = 우클릭 메뉴').toEqual(byRight);
    await page.waitForTimeout(300);
    await expect(page.locator(MENUS).filter({ visible: true })).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});
