import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 느린 화면 자체를 가볍게: 가진 것부터 그리고, 첫 그림에 필요 없는 읽기는 뒤로 보낸다. 시간 대신 '무엇을 붙든 동안 무엇이 보이나'로 판정한다.
const DELAYS = {...REAL_DELAYS, calendarEvents: 200, calendarStatus: 150, tasks: 200, edge: 100, rest: 60, photoUrls: 200, photoSync: 200, photoLibrary: 200, photoMonths: 200, cloudList: 200};
async function start(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width: 1280, height: 900});
  const server = await installSpeedServer(page, {real: true, delays: DELAYS, features: ['outside', 'files', 'life', 'weekly_report', 'full_app', 'calls', 'telegram']});
  const log = trackRequests(page);
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  return {server, log, errors};
}
// match(url, body)에 맞는 요청의 답을 release()까지 붙든다. held = 붙든 수.
function hold(server, match) {
  let open; const until = new Promise(done => { open = done; }), state = {held: 0, release: () => { server.gate = null; open(); }};
  server.gate = async (url, body) => { if (match(url, body)) { state.held++; await until; } };
  return state;
}

test('달력: 구글 답을 붙든 동안 홈이 받은 그 주 일정이 먼저 보이고, 상태와 일정을 함께 묻는다', async ({ page }) => {
  const {server, log, errors} = await start(page);
  const google = hold(server, url => url.pathname.endsWith('/google-calendar'));
  log.mark('calendar'); await openScreen(page, 'calendar');
  await expect(page.locator('#calendarView [data-google-event="e1"]').first()).toBeVisible();
  await expect.poll(() => google.held).toBe(2); // 상태 답을 기다렸다 일정을 묻지 않는다
  google.release();
  await expect.poll(() => log.since('calendar').filter(r => /google-calendar/.test(r.url)).every(r => r.end !== Infinity)).toBe(true);
  await expect(page.locator('#calendarView [data-google-event="e1"]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('조직: 연락 없는 조직 셈은 보이는 화면의 읽기가 끝난 뒤에 시작한다', async ({ page }) => {
  const {server, log, errors} = await start(page);
  const list = hold(server, url => url.pathname.endsWith('/app_suborganization_updates'));
  log.mark('team'); await openScreen(page, 'team');
  await expect(page.locator('#soOrganizationList [data-so-org]').first()).toBeVisible();
  await expect.poll(() => list.held).toBeGreaterThan(0);
  const people = () => log.since('team').filter(r => /app_org_key_people\?workspace_id/.test(r.url) && !/organization_id=eq/.test(r.url)).length;
  list.release();
  await expect.poll(people).toBe(1);
  const reqs = log.since('team'), first = reqs.find(r => /app_org_key_people\?workspace_id/.test(r.url) && !/organization_id=eq/.test(r.url));
  expect(first.start).toBeGreaterThanOrEqual(Math.max(...reqs.filter(r => /app_suborganization_updates\?organization_id=in/.test(r.url)).map(r => r.end))); // 붙든 답이 끝난 뒤에야 나갔다
  expect(errors).toEqual([]);
});

test('조직: 한 번 연 조직을 다시 누르면 서버 답을 붙들어도 바로 그 내용이고, 저장이 있었으면 옛 내용을 쓰지 않는다', async ({ page }) => {
  const {server, errors} = await start(page);
  await openScreen(page, 'team');
  const row = n => page.locator('#soOrganizationList [data-so-org]').nth(n), title = page.locator('#wdTitle'), state = page.locator('#wdState');
  const open = async n => { const name = (await row(n).locator('.kptu-list-name').textContent()).trim(); await row(n).click(); await expect(title).toHaveText(name); return name; };
  await open(1); await expect(state).toHaveText(''); await expect(page.locator('#wdUpdates .wd-log-row').first()).toBeVisible();
  await open(2); await expect(state).toHaveText('');
  await expect.poll(() => server.pending).toBe(0);
  const wait = hold(server, url => url.pathname.startsWith('/rest/v1/'));
  await open(1); await expect(page.locator('#wdUpdates .wd-log-row').first()).toBeVisible();
  wait.release();
  await expect.poll(() => server.pending).toBe(0);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:api-saved', {detail: {path: '/rest/v1/app_suborganization_updates', method: 'POST'}})));
  const again = hold(server, url => url.pathname.startsWith('/rest/v1/'));
  await row(2).click(); await expect(state.locator('kptu-wait')).toHaveCount(1); // 새로 읽는 중
  await expect(page.locator('#wdUpdates .wd-log-row')).toHaveCount(0);
  again.release(); await expect(page.locator('#wdUpdates .wd-log-row').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('저장한 글: 휴지통 건수 답을 붙들어도 목록이 보이고 휴지통 줄은 처음부터 있다', async ({ page }) => {
  const {server, errors} = await start(page);
  const trash = hold(server, (url, body) => url.pathname.endsWith('/rpc/app_trash_list') && body?.p_kind === 'reading');
  await openScreen(page, 'reading');
  expect(await screenShown(page, 'reading', {timeout: 3000})).not.toBeNull();
  expect(trash.held).toBe(1);
  await expect(page.locator('#readingView [data-rd-trash]')).toHaveCount(1);
  trash.release();
  expect(errors).toEqual([]);
});
