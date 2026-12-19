import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// SPEEDNAV ③(요청 #4488): 처음 여는 화면도 누르면 바로 본문 자리가 '불러오는 중' 틀로 바뀌고(앞 화면이 그대로 남아 안 눌린 것처럼 보이지 않음),
// 다 받으면 그 화면이 한 번에 나온다. 이미 연 화면은 틀 없이 바로.
async function start(page, width) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: 900});
  await installSpeedServer(page, {real: true, delays: {...REAL_DELAYS, rest: 700, calendarEvents: 300, calendarStatus: 200, tasks: 300, edge: 150}, features: ['outside', 'files']});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  return errors;
}
const cover = page => page.locator('[data-opening-view]');
// 누른 뒤 덮개가 처음 붙은 때(ms)와 끝에 걷힌 뒤 남은 것을 화면 안에서 적는다.
const watch = page => page.evaluate(() => {
  window.__COVER__ = {at: null, gone: null};
  new MutationObserver(() => { const el = document.querySelector('[data-opening-view]'); if (el && window.__COVER__.at === null) window.__COVER__.at = performance.now() - window.__SPEED_T0__; if (!el && window.__COVER__.at !== null && window.__COVER__.gone === null) window.__COVER__.gone = window.KPTURouter.current; })
    .observe(document.querySelector('#appView'), {childList: true});
});
for (const width of [412, 1280]) test(`처음 여는 화면: 누르면 바로 본문 자리가 틀로 바뀌고 다 받으면 걷힌다 ${width}`, async ({ page }) => {
  const errors = await start(page, width);
  await watch(page); await openScreen(page, 'library');
  await expect(cover(page)).toBeVisible();
  expect(await cover(page).evaluate(el => { const r = el.getBoundingClientRect(), p = document.querySelector('#homeView').getBoundingClientRect(), row = el.querySelector('.wait-row'); return {left: Math.abs(r.left - p.left) < 1, width: Math.abs(r.width - p.width) < 1, shown: getComputedStyle(row.parentElement).visibility, bg: getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'}; })).toEqual({left: true, width: true, shown: 'visible', bg: true});
  if (width < 761) expect(await page.evaluate(() => { const t = document.querySelector('.mobile-tabs').getBoundingClientRect(); return !!document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2)?.closest('.mobile-tabs'); })).toBe(true); // 하단 탭은 가리지 않는다
  expect(await screenShown(page, 'library', {timeout: 20000})).not.toBeNull();
  await expect(cover(page)).toHaveCount(0);
  const seen = await page.evaluate(() => window.__COVER__);
  expect(seen.at).toBeLessThan(400); // 자료 답(0.7초)보다 먼저. 보통 0.1초 안 — 시험 기계가 바쁠 때의 여유
  expect(seen.gone).toBe('library');
  // 다시 누르면(이미 연 화면) 틀 없이 바로.
  await openScreen(page, 'home'); await screenShown(page, 'home'); await watch(page); await openScreen(page, 'library');
  expect(await page.evaluate(() => ({current: window.KPTURouter.current, cover: window.__COVER__.at}))).toEqual({current: 'library', cover: null});
  expect(errors).toEqual([]);
});
test('받는 동안 다른 메뉴를 누르면 틀이 남지 않고 나중에 누른 화면이 보인다', async ({ page }) => {
  const errors = await start(page, 1280);
  await openScreen(page, 'library'); await expect(cover(page)).toBeVisible();
  await openScreen(page, 'home'); // 이미 연 화면
  await page.waitForTimeout(3000);
  expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
  await expect(cover(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});
