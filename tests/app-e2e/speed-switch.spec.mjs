import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, homeTodayShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// SPEED-SWITCH(12/28 속도 요청): 미리 열기(app/open-ahead.mjs)와 읽기 차례표(app/read-turns.mjs).
// 첫 화면이 뜬 뒤 쉬는 틈에 메뉴 화면을 하나씩 열어 두어, 처음 눌러도 받아 둔 내용이 곧바로 보인다. 시간 대신 '누른 바로 그 순간의 화면'으로 판정한다.
// 서버는 표 읽기를 여섯 개씩만 처리한다(helpers/speed-server.mjs crowd). 재는 도구는 speed-switch-benchmark.mjs, 표는 docs/design/speed-home-nav.md 8절.
const DELAYS = {...REAL_DELAYS, calendarEvents: 300, calendarStatus: 200, tasks: 300, edge: 150, photoLibrary: 300, photoMonths: 300, photoSync: 800, photoUrls: 800};
const CROWD = {slots: 6, ms: [10, 20], net: 6};
async function start(page, width) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: 900});
  // 화면마다 '다 불러옴' 알림을 적어 둔다(화면마다 한 번인지 본다).
  await page.addInitScript(() => { window.__READY_VIEWS__ = []; window.addEventListener('kptu:view-loader-ready', e => window.__READY_VIEWS__.push(e.detail.view)); });
  await installSpeedServer(page, {real: true, delays: DELAYS, crowd: CROWD, features: ['outside', 'files', 'life', 'weekly_report']});
  const log = trackRequests(page);
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 14000);
  return {log, errors};
}
const loaded = (page, view) => page.evaluate(view => window.KPTUViewLoader.isLoaded(view), view);
const opened = (page, view) => expect.poll(() => loaded(page, view), {timeout: 14000, intervals: [100]}).toBe(true);
// 누르고, 같은 차례 안에서 본다: 그 화면이 보이고 글이 있으며 글·목록 자리의 기다림 표시와 '여는 중' 덮개가 없다.
const pressAndLook = (page, view) => page.evaluate(view => {
  void window.KPTUDeferredFeatures.openView(view);
  const panel = document.getElementById(view + 'View');
  const waits = panel ? [...panel.querySelectorAll('kptu-wait')].filter(el => el.getClientRects().length && !el.classList.contains('wait-only-bar') && !el.classList.contains('wait-inline')).length : -1;
  return {current: window.KPTURouter.current, shown: !!panel && !panel.classList.contains('hidden'), text: (panel?.innerText || '').trim().length > 0, waits, cover: !!document.querySelector('[data-opening-view]')};
}, view);

for (const width of [412, 1280]) {
  test(`쉬는 동안 미리 열어 둔 화면은 처음 눌러도 받아 둔 내용으로 바로 보이고, 들어오면 뒤에서 새로 읽는다 ${width}`, async ({ page }) => {
    const {log, errors} = await start(page, width);
    const before = await page.evaluate(() => ({url: location.href, entries: history.length}));
    await opened(page, 'calendar'); await opened(page, 'tasks');
    // 미리 여는 동안 보이는 화면·주소·기록은 그대로다(홈).
    expect(await page.evaluate(() => ({url: location.href, entries: history.length, current: window.KPTURouter.current,
      open: [...document.querySelectorAll('#appView .view-panel')].filter(p => !p.classList.contains('hidden')).map(p => p.id), cover: !!document.querySelector('[data-opening-view]')})))
      .toEqual({...before, current: 'home', open: ['homeView'], cover: false});
    log.mark('calendar');
    expect(await pressAndLook(page, 'calendar')).toEqual({current: 'calendar', shown: true, text: true, waits: 0, cover: false});
    // 돌아올 때 새로 읽기 그대로: 들어오면 일정을 뒤에서 다시 읽는다.
    await expect.poll(() => log.since('calendar').filter(r => r.kind === 'google').length).toBeGreaterThan(0);
    expect(await pressAndLook(page, 'tasks')).toEqual({current: 'tasks', shown: true, text: true, waits: 0, cover: false});
    expect(await pressAndLook(page, 'basket')).toEqual({current: 'basket', shown: true, text: true, waits: 0, cover: false});
    // 화면마다 한 번만 열었다.
    const ready = await page.evaluate(() => window.__READY_VIEWS__);
    expect(new Set(ready).size).toBe(ready.length);
    expect(errors).toEqual([]);
  });
}

test('미리 여는 도중에 다른 화면을 누르면 그 화면이 열리고, 미리 열기는 그 뒤에 잇는다', async ({ page }) => {
  const {errors} = await start(page, 1280);
  await expect.poll(() => page.evaluate(() => window.KPTUViewLoader.loading('basket') || window.KPTUViewLoader.isLoaded('basket')), {timeout: 14000, intervals: [20]}).toBe(true);
  await page.evaluate(() => { void window.KPTUDeferredFeatures.openView('reading'); });
  await expect.poll(() => page.evaluate(() => window.KPTURouter.current), {timeout: 14000}).toBe('reading');
  await opened(page, 'calendar');
  expect(await page.evaluate(() => window.KPTURouter.current)).toBe('reading');
  expect(errors).toEqual([]);
});

// 미리 여는 화면은 숨은 칸에서 그려진다 — 그 화면의 프로그램이 보이는 화면을 굴리거나(스크롤) 초점을 가져가면 안 된다.
// (고치기 전: 사업 보고가 있는 계정에서 사업 관리를 미리 열 때 상세 칸 자리 맞추기 follow-pane.js가 화면을 위로 올렸다 — 그 경우는 ed-window-edge.spec.mjs '뒤 화면 스크롤'이 잡는다.)
for (const width of [412, 1280]) {
  test(`미리 여는 동안 보이는 화면의 스크롤 자리와 초점이 그대로다 ${width}`, async ({ page }) => {
    const {errors} = await start(page, width);
    await page.setViewportSize({width, height: 420}); // 홈이 굴려지는 높이
    const top = await page.evaluate(() => { window.scrollTo(0, 180); return document.scrollingElement.scrollTop; });
    expect(top).toBeGreaterThan(100);
    const state = () => page.evaluate(() => ({top: document.scrollingElement.scrollTop, focus: document.activeElement?.id || document.activeElement?.tagName || ''}));
    const before = await state();
    for (const view of ['calendar', 'tasks', 'team', 'meetings', 'library', 'files', 'reading']) { await opened(page, view); expect(await state(), view).toEqual(before); }
    expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
    expect(errors).toEqual([]);
  });
}
