import { test, expect } from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';

// 주간 사용 점검 12/13 1번(요청 #4386 묶음 A): 폰에서 할 일 수정 창을 뒤로가기로 닫으면 주소의 ?task=도 지워져,
// 새로고침해도 닫은 창이 다시 열리지 않는다. 닫기(×)·Esc 길과 PC 두 칸(옆 칸) 길도 같은지 함께 본다. 이름·내용은 지어낸 것.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const TEST_ORIGIN = process.env.APP_E2E_ORIGIN || 'http://127.0.0.1:8123';
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW = '2026-10-06T01:00:00Z';
test.beforeEach(async ({page}) => { await page.clock.setFixedTime(new Date(PAGE_NOW)); });
const kst = (o = 0) => new Date(Date.parse(PAGE_NOW) + 9 * 3600000 + o * 86400000).toISOString().slice(0, 10);
const task = (id, title) => ({id, title, taskListId: 'l1', taskListTitle: '업무', due: `${kst(0)}T00:00:00.000Z`, notes: '', status: 'needsAction', source: 'google-task'});

async function boot(page, width) {
  await page.setViewportSize({width, height: 860});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(`${SB}/**`, async route => {
    const u = new URL(route.request().url()), p = u.pathname;
    const ok = x => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(x ?? null)});
    if (p === '/auth/v1/token') return ok({access_token: 'qa', refresh_token: 'qa', expires_in: 3600, expires_at: 4102444800, user: {id: 'qa-user', email: 'qa@example.org', user_metadata: {display_name: 'QA'}}});
    if (p === '/auth/v1/user') return ok({id: 'qa-user', email: 'qa@example.org', user_metadata: {display_name: 'QA'}});
    if (p === '/rest/v1/app_workspace_members') return ok([{workspace_id: 'qa-ws', user_id: 'qa-user', role: 'owner'}]);
    if (p === '/rest/v1/app_workspaces') return ok([{id: 'qa-ws', name: 'QA Workspace'}]);
    if (p === '/rest/v1/app_profiles') return ok([{user_id: 'qa-user', display_name: 'QA'}]);
    if (p === '/functions/v1/google-calendar') return ok({connected: false, enabled: false, calendars: [], events: []});
    if (p === '/functions/v1/google-tasks') return ok({connected: true, authorized: true, needs_reconnect: false, tasks: [task('t1', '가상 보고서 정리'), task('t2', '가상 회의 자료')]});
    if (p.startsWith('/rest/v1/') || p.startsWith('/functions/v1/')) return ok([]);
    return ok({});
  });
  await openSignedIn(page, `${TEST_ORIGIN}/app/?view=library`, 'qa@example.org');
  await ready(page);
  await page.evaluate(() => window.KPTURouter.go('tasks', {source: 'qa'}));
  await expect(page.locator('#gtTaskBody [data-google-task="t1"]')).toBeVisible();
  return errors;
}
async function ready(page) {
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, {timeout: 10000});
  await expect.poll(() => page.evaluate(() => typeof window.KPTURouter?.go === 'function'), {timeout: 10000}).toBeTruthy();
}
const taskParam = page => page.evaluate(() => new URL(location.href).searchParams.get('task'));
const modal = page => page.locator('#gtTaskModal');
async function openT1(page) {
  await page.locator('#gtTaskBody [data-gt-edit="t1"]').first().click();
  await expect(modal(page)).toBeVisible();
  await expect.poll(() => taskParam(page)).toBe('t1');
}
async function reloadTasks(page) {
  await page.reload();
  await ready(page);
  await expect(page.locator('#gtTaskBody [data-google-task="t1"]')).toBeVisible();
  // 새로고침 뒤 처음 읽기가 끝날 때까지 기다린 다음 창이 다시 열리지 않는지 본다.
  await page.waitForTimeout(600);
}

for (const width of [390, 412]) {
  test(`폰 ${width}: 할 일 수정 창을 뒤로가기로 닫으면 주소의 task=도 지워지고 새로고침해도 다시 열리지 않는다`, async ({page}) => {
    const errors = await boot(page, width);
    await openT1(page);
    await page.goBack();
    await expect(modal(page)).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('tasks');
    await expect.poll(() => taskParam(page)).toBe(null);
    await reloadTasks(page);
    await expect(modal(page)).toBeHidden();
    expect(errors).toEqual([]);
  });
}

test('폰 390: × 닫기·Esc 닫기도 주소를 지운다, 다시 연 창은 새로고침 뒤 그대로 열린다(자리 기억은 그대로)', async ({page}) => {
  const errors = await boot(page, 390);
  await openT1(page);
  await modal(page).locator('[data-gt-close]').click();
  await expect(modal(page)).toBeHidden();
  await expect.poll(() => taskParam(page)).toBe(null);
  await openT1(page);
  await page.keyboard.press('Escape');
  await expect(modal(page)).toBeHidden();
  await expect.poll(() => taskParam(page)).toBe(null);
  await openT1(page);
  await reloadTasks(page);
  await expect(modal(page)).toBeVisible();
  await expect(page.locator('#gtEditTitle')).toHaveValue('가상 보고서 정리');
  expect(errors).toEqual([]);
});

test('PC 1280: 옆 칸 상세를 뒤로가기로 닫아도 주소의 task=가 지워진다', async ({page}) => {
  const errors = await boot(page, 1280);
  await openT1(page);
  await page.goBack();
  await expect.poll(() => taskParam(page)).toBe(null);
  await reloadTasks(page);
  await expect(modal(page)).toBeHidden();
  expect(errors).toEqual([]);
});
