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
test('폰 일정 목록: 다시 들어와 뒤에서 새로 읽는 동안 이미 받은 날 아래에 회색 빈 줄을 다시 띄우지 않는다', async ({ page }) => {
  const errors = await start(page, 412);
  await openScreen(page, 'calendar'); expect(await screenShown(page, 'calendar', {timeout: 20000})).not.toBeNull();
  await openScreen(page, 'home'); await screenShown(page, 'home');
  await page.evaluate(() => { window.__GREY__ = 0; new MutationObserver(() => { window.__GREY__ = Math.max(window.__GREY__, document.querySelectorAll('#calendarList>.wait:not(.wait-only-bar)').length); }).observe(document.querySelector('#calendarList'), {childList: true}); });
  await openScreen(page, 'calendar'); await page.waitForTimeout(1500);
  expect(await page.evaluate(() => ({grey: window.__GREY__, days: document.querySelectorAll('#calendarList .clv-day').length}))).toEqual({grey: 0, days: 14});
  expect(errors).toEqual([]);
});
test('아주 긴 노트 목록: 화면 밖 줄은 그리지 않되 줄은 모두 있고, 맨 아래로 굴리면 그대로 보이고 눌린다', async ({ page }) => {
  const errors = await start(page, 1280);
  await openScreen(page, 'note'); expect(await screenShown(page, 'note', {timeout: 20000})).not.toBeNull();
  const notes = page.locator('#basketView [data-nx-many] [data-nx-note]');
  await expect(notes).toHaveCount(1250);
  expect(await notes.last().evaluate(el => getComputedStyle(el).contentVisibility)).toBe('auto');
  await notes.last().scrollIntoViewIfNeeded(); await expect(notes.last().locator('.basket-title-text')).toBeInViewport();
  expect(errors).toEqual([]);
});
test('자료실 접힌 폴더 안 긴 이름: 폴더를 펼치면 그때 재어 펼치기 단추가 붙는다', async ({ page }) => {
  const errors = await start(page, 1280);
  await openScreen(page, 'library'); expect(await screenShown(page, 'library', {timeout: 20000})).not.toBeNull();
  // 자료가 많으면 접힌 폴더의 속은 펼칠 때 만든다(앱 점검 07) — 자료 줄이 나올 때까지 안쪽 폴더를 차례로 펼쳐 줄을 만들고, 그 폴더를 도로 접은 뒤 잰다.
  await expect(page.locator('#documentList [data-lu-unfilled]').first()).toBeAttached();
  const heads = page.locator('#documentList details[data-lu-node]:not([open]) > summary:visible'), rows = page.locator('#documentList .lu-row');
  for (let i = 0; i < 6 && !await rows.count(); i++) await heads.last().click();
  const id = await rows.first().getAttribute('data-lu-document'), row = page.locator(`#documentList [data-lu-document="${id}"]`);
  await row.evaluate(el => { el.closest('details').open = false; }); await expect(row).toBeHidden();
  await row.locator('.lu-row-title').evaluate(el => { el.textContent = '아주 긴 가상 자료 이름 '.repeat(30); });
  await row.evaluate(el => { for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; });
  await expect(row.locator('[data-lu-expand]')).toBeVisible();
  expect(errors).toEqual([]);
});
