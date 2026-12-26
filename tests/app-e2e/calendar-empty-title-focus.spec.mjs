// 주간 사용 점검 12/13 11번(요청 #4386 묶음 E): 일정 등록 창에서 제목 없이 저장하면 안내와 함께 커서가 제목 칸으로 간다(바로 쓸 수 있게).
// 이름·내용은 지어낸 것.
import { test, expect } from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const TEST_ORIGIN = process.env.APP_E2E_ORIGIN || 'http://127.0.0.1:8123';
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW = '2026-10-06T01:00:00Z';
test.beforeEach(async ({page}) => { await page.clock.setFixedTime(new Date(PAGE_NOW)); });
const kst = (o = 0) => new Date(Date.parse(PAGE_NOW) + 9 * 3600000 + o * 86400000).toISOString().slice(0, 10);
const task = (id, title) => ({id, title, taskListId: 'l1', taskListTitle: '업무', due: `${kst(0)}T00:00:00.000Z`, notes: '', status: 'needsAction', source: 'google-task'});

async function boot(page, width, view = 'tasks') {
  await page.setViewportSize({width, height: 860});
  const errors = [], google = {t1: task('t1', '가상 보고서 정리'), t2: task('t2', '가상 회의 자료')}, toggles = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(`${SB}/**`, async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname;
    const ok = x => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(x ?? null)});
    if (p === '/auth/v1/token') return ok({access_token: 'qa', refresh_token: 'qa', expires_in: 3600, expires_at: 4102444800, user: {id: 'qa-user', email: 'qa@example.org', user_metadata: {display_name: 'QA'}}});
    if (p === '/auth/v1/user') return ok({id: 'qa-user', email: 'qa@example.org', user_metadata: {display_name: 'QA'}});
    if (p === '/rest/v1/app_workspace_members') return ok([{workspace_id: 'qa-ws', user_id: 'qa-user', role: 'owner'}]);
    if (p === '/rest/v1/app_workspaces') return ok([{id: 'qa-ws', name: 'QA Workspace'}]);
    if (p === '/rest/v1/app_profiles') return ok([{user_id: 'qa-user', display_name: 'QA'}]);
    if (p === '/functions/v1/google-calendar') {
      const status = {connected: true, enabled: true, selected: ['own'], calendars: [{id: 'own', summary: '내 캘린더', accessRole: 'owner', backgroundColor: '#336699'}], colors: {}, eventColors: {}};
      return ok(u.searchParams.get('action') === 'events' ? {...status, events: []} : status);
    }
    if (p === '/functions/v1/google-tasks') {
      if (u.searchParams.get('action') === 'toggle') {
        const b = JSON.parse(req.postData() || '{}'); toggles.push(b);
        google[b.task_id] = {...google[b.task_id], status: b.completed ? 'completed' : 'needsAction'};
        return ok({ok: true, task: google[b.task_id]});
      }
      if (u.searchParams.get('action') === 'links') return ok({links: [], meeting_links: []});
      return ok({connected: true, authorized: true, needs_reconnect: false, tasks: Object.values(google).map(t => ({...t}))});
    }
    if (p.startsWith('/rest/v1/') || p.startsWith('/functions/v1/')) return ok([]);
    return ok({});
  });
  await openSignedIn(page, `${TEST_ORIGIN}/app/?view=library`, 'qa@example.org');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, {timeout: 20000});
  await expect.poll(() => page.evaluate(() => typeof window.KPTURouter?.go === 'function'), {timeout: 10000}).toBeTruthy();
  await page.evaluate(v => window.KPTURouter.go(v, {source: 'qa'}), view);
  if (view === 'tasks') await expect(page.locator('#gtTaskBody [data-google-task="t1"]')).toBeVisible();
  return {errors, toggles};
}
for (const width of [412, 1280]) {
  test(`일정 등록 창: 제목 없이 저장 → 안내 + 커서가 제목 칸 (${width})`, async ({page}) => {
    const {errors} = await boot(page, width, 'calendar');
    await expect.poll(() => page.evaluate(() => typeof window.KPTUCalendarEvents?.createSlot === 'function')).toBe(true);
    await page.evaluate(() => window.KPTUCalendarEvents.createSlot({kind: 'time', date: '2026-12-20', start: '09:00', end: '10:00'}));
    await expect(page.locator('#eventModal')).toBeVisible();
    await page.locator('#eventTitle').fill('');
    await page.locator('#saveEventBtn').click();
    await expect(page.locator('#eventStatus')).toContainText('제목을 입력해 주세요.');
    await expect(page.locator('#eventTitle')).toBeFocused();
    await page.keyboard.type('가상 간담회');
    await expect(page.locator('#eventTitle')).toHaveValue('가상 간담회');
    expect(errors).toEqual([]);
  });
}
