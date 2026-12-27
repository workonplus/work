import {test, expect} from '@playwright/test';
import {openSignedIn} from './helpers/session-login.mjs';

// 요청 #4504: 아침 '할 일 기한' 폰 알림을 누르면 할 일이 하나일 때는 그 할 일 창, 여럿일 때는 할 일 화면이 열린다.
// 주소 모양은 서버가 만드는 것(phone-push/done-items.ts openPath)과 같다 — 서버 쪽은 tests/security/phone-push-upcoming.test.mjs가 본다. 이름·내용은 지어낸 것.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const TEST_ORIGIN = process.env.APP_E2E_ORIGIN || 'http://127.0.0.1:8123';
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW = '2026-10-06T01:00:00Z';
test.beforeEach(async ({page}) => { await page.clock.setFixedTime(new Date(PAGE_NOW)); });
const kst = (o = 0) => new Date(Date.parse(PAGE_NOW) + 9 * 3600000 + o * 86400000).toISOString().slice(0, 10);
const REF = `td:${kst()}`;
const NOTICE = `notice=task_due.${encodeURIComponent(REF)}`;
const ONE = `?view=tasks&task=t-late&${NOTICE}`, MANY = `?view=tasks&${NOTICE}`;
const task = (id, title, day) => ({id, title, taskListId: 'l1', taskListTitle: '업무', due: `${day}T00:00:00.000Z`, notes: '', status: 'needsAction', source: 'google-task'});

async function boot(page, width, query) {
  await page.setViewportSize({width, height: 860});
  const errors = [], opened = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(`${SB}/**`, async route => {
    const u = new URL(route.request().url()), p = u.pathname;
    const ok = x => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(x ?? null)});
    const user = {id: 'qa-user', email: 'qa@example.org', user_metadata: {display_name: 'QA'}};
    if (p === '/auth/v1/token') return ok({access_token: 'qa', refresh_token: 'qa', expires_in: 3600, expires_at: 4102444800, user});
    if (p === '/auth/v1/user') return ok(user);
    if (p === '/rest/v1/app_workspace_members') return ok([{workspace_id: 'qa-ws', user_id: 'qa-user', role: 'owner'}]);
    if (p === '/rest/v1/app_workspaces') return ok([{id: 'qa-ws', name: 'QA Workspace'}]);
    if (p === '/rest/v1/app_profiles') return ok([{user_id: 'qa-user', display_name: 'QA'}]);
    if (p === '/functions/v1/google-calendar') return ok({connected: false, enabled: false, calendars: [], events: []});
    if (p === '/functions/v1/google-tasks') return ok({connected: true, authorized: true, needs_reconnect: false, tasks: [task('t-late', '가상 밀린 보고서', kst(-9)), task('t-day', '가상 오늘 회신', kst())]});
    if (p === '/functions/v1/phone-push') {
      if (u.searchParams.get('action') === 'opened') opened.push(route.request().postDataJSON());
      return ok({ok: true, items: [], opened: 1});
    }
    if (p.startsWith('/rest/v1/') || p.startsWith('/functions/v1/')) return ok([]);
    return ok({});
  });
  await openSignedIn(page, `${TEST_ORIGIN}/app/${query}`, 'qa@example.org');
  await expect(page.locator('#gtTaskBody [data-google-task="t-late"]')).toBeVisible({timeout: 15000});
  return {errors, opened};
}
const modal = page => page.locator('#gtTaskModal');

for (const width of [1280, 412, 360, 344]) {
  test(`${width}: 할 일 하나짜리 알림 주소는 그 할 일 창을 열고 '열었음'을 남긴다`, async ({page}) => {
    const {errors, opened} = await boot(page, width, ONE);
    await expect(modal(page)).toBeVisible();
    await expect(page.locator('#gtEditTitle')).toHaveValue('가상 밀린 보고서');
    await expect.poll(() => opened).toEqual([{kind: 'task_due', ref_key: REF}]);
    await expect.poll(() => new URL(page.url()).searchParams.has('notice')).toBe(false);
    expect(errors).toEqual([]);
  });
  test(`${width}: 여럿짜리 알림 주소는 할 일 화면만 연다`, async ({page}) => {
    const {errors, opened} = await boot(page, width, MANY);
    await expect.poll(() => opened).toEqual([{kind: 'task_due', ref_key: REF}]);
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('tasks');
    await expect(modal(page)).toBeHidden();
    expect(errors).toEqual([]);
  });
}
