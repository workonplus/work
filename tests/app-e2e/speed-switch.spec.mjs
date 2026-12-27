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
const CROWD = {slots: 6, ms: [20, 40], net: 10};
test.setTimeout(150000);
async function start(page, width, {features = ['outside', 'files', 'life', 'weekly_report'], answers = null} = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: 900});
  const server = await installSpeedServer(page, {real: true, delays: DELAYS, crowd: CROWD, features, answers});
  const log = trackRequests(page);
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  return {log, errors, server};
}
const loaded = (page, view) => page.evaluate(view => window.KPTUViewLoader.isLoaded(view), view);
const aheadDone = (page, last) => expect.poll(() => loaded(page, last), {timeout: 120000, intervals: [500]}).toBe(true);
// 누르고, 같은 차례 안에서 본다: 그 화면이 보이고 글이 있으며 글·목록 자리의 기다림 표시와 '여는 중' 덮개가 없다.
const pressAndLook = (page, view) => page.evaluate(view => {
  void window.KPTUDeferredFeatures.openView(view);
  const panel = document.getElementById(view + 'View');
  const waits = panel ? [...panel.querySelectorAll('kptu-wait')].filter(el => el.getClientRects().length && !el.classList.contains('wait-only-bar') && !el.classList.contains('wait-inline')).length : -1;
  return {current: window.KPTURouter.current, shown: !!panel && !panel.classList.contains('hidden'), text: (panel?.innerText || '').trim().length > 0, waits, cover: !!document.querySelector('[data-opening-view]')};
}, view);
const rest = (reqs, table) => reqs.filter(r => r.kind === 'rest' && new URL(r.url).pathname.endsWith('/' + table));

for (const width of [412, 1280]) {
  test(`쉬는 동안 미리 열어 둔 화면은 처음 눌러도 받아 둔 내용으로 바로 보이고, 들어오면 뒤에서 새로 읽는다 ${width}`, async ({ page }) => {
    const {log, errors} = await start(page, width);
    const before = await page.evaluate(() => ({url: location.href, entries: history.length}));
    await aheadDone(page, 'weekly');
    // 미리 여는 동안 보이는 화면·주소·기록은 그대로다(홈).
    expect(await page.evaluate(() => ({url: location.href, entries: history.length, current: window.KPTURouter.current,
      open: [...document.querySelectorAll('#appView .view-panel')].filter(p => !p.classList.contains('hidden')).map(p => p.id), cover: !!document.querySelector('[data-opening-view]')})))
      .toEqual({...before, current: 'home', open: ['homeView'], cover: false});
    // 켤 때 한 번: 다 열어 둔 뒤에는 더 읽지 않는다.
    const settled = log.all.length;
    await page.waitForTimeout(2500);
    expect(log.all.filter(r => r.kind !== 'module').length).toBe(log.all.slice(0, settled).filter(r => r.kind !== 'module').length);
    for (const view of ['library', 'calendar', 'team', 'meetings', 'reading', 'tasks', 'files', 'wardrobe']) {
      log.mark(view);
      expect(await pressAndLook(page, view), view).toEqual({current: view, shown: true, text: true, waits: 0, cover: false});
      if (view === 'library') await expect.poll(() => rest(log.since('library'), 'app_documents').length, {timeout: 10000}).toBeGreaterThan(0); // 돌아올 때 새로 읽기 그대로
      await page.waitForTimeout(400);
    }
    expect(errors).toEqual([]);
  });
}

test('잠긴 화면과 기능 키가 없는 화면은 미리 열지 않고 그 자료도 읽지 않는다', async ({ page }) => {
  const lock = {has_pin: true, features: ['diary', 'photos'], relock: '5m', left: 5, blocked_until: null};
  const {log, errors} = await start(page, 1280, {features: ['outside'], answers: {'/rest/v1/rpc/app_lock_read': lock}});
  await aheadDone(page, 'outside');
  await page.waitForTimeout(1500);
  const state = await page.evaluate(() => Object.fromEntries(['library', 'diary', 'photos', 'habits', 'wardrobe', 'plants', 'weekly', 'telegram', 'calls'].map(v => [v, window.KPTUViewLoader.isLoaded(v)])));
  expect(state).toEqual({library: true, diary: false, photos: false, habits: false, wardrobe: false, plants: false, weekly: false, telegram: false, calls: false});
  // 잠긴 사진·일기, 키 없는 통화·텔레그램의 자료 요청이 하나도 없다.
  const asked = log.all.map(r => r.url + ' ' + r.body);
  expect(asked.filter(a => /onedrive-photos|gdrive-photos|app_onedrive_photos|app_call_|app_tg_|app_feed_rooms/.test(a))).toEqual([]);
  expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
  expect(errors).toEqual([]);
});

test('미리 여는 도중에 누른 화면은 기다리지 않고 열리고, 미리 열기는 그 뒤 조용해지면 잇는다', async ({ page }) => {
  const {errors} = await start(page, 1280);
  // 첫 화면(정리함)을 미리 여는 중일 때 아직 차례가 오지 않은 화면을 누른다.
  await expect.poll(() => page.evaluate(() => window.KPTUViewLoader.loading('basket') || window.KPTUViewLoader.isLoaded('basket')), {timeout: 60000, intervals: [50]}).toBe(true);
  await page.evaluate(() => { void window.KPTUDeferredFeatures.openView('reading'); });
  await expect.poll(() => page.evaluate(() => window.KPTURouter.current), {timeout: 15000}).toBe('reading');
  await aheadDone(page, 'library');
  expect(await page.evaluate(() => window.KPTURouter.current)).toBe('reading');
  expect(errors).toEqual([]);
});
