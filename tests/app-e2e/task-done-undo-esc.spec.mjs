import { test, expect } from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';

// 주간 사용 점검 12/13 2·13·9번(요청 #4386 묶음 B, 사용자 결정 12/14):
// ① 할 일 화면의 동그라미·수정 칸 [완료]로 끝내면 달력·홈과 같은 "'…'을 끝냈어요. [되돌리기]" (단추 이름 [완료]는 그대로).
// ② 새로 쓰는 창(일정 등록·새 할 일)에 글이 있을 때 Esc = '쓰던 내용을 저장하지 않고 닫을까요?' 한 번([계속 쓰기][닫기]). 글이 없으면 바로 닫힘.
// 이름·내용은 지어낸 것.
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
const notice = page => page.locator('[data-undo-notice]');

for (const width of [412, 1280]) {
  test(`할 일 화면 동그라미로 끝내면 '끝냈어요 [되돌리기]', 되돌리면 다시 할 일 (${width})`, async ({page}) => {
    const {errors, toggles} = await boot(page, width);
    await page.locator('#gtTaskBody [data-gt-toggle="t1"]').first().click();
    await expect(notice(page)).toContainText("'가상 보고서 정리'를 끝냈어요.");
    await notice(page).getByRole('button', {name: '되돌리기'}).click();
    await expect.poll(() => toggles.map(t => t.completed)).toEqual([true, false]);
    await expect(page.locator('#gtTaskBody .gt-row.pending[data-google-task="t1"]').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('수정 칸 [완료]도 같은 알림(단추 이름은 [완료] 그대로)', async ({page}) => {
  const {errors, toggles} = await boot(page, 412);
  await page.locator('#gtTaskBody [data-gt-edit="t2"]').first().click();
  await expect(page.locator('#gtTaskModal')).toBeVisible();
  const done = page.locator('#gtToggleBtn');
  await expect(done).toHaveText('완료');
  await expect(done).toBeEnabled();
  await done.click();
  await expect(page.locator('#gtTaskModal')).toBeHidden();
  await expect(notice(page)).toContainText("'가상 회의 자료'를 끝냈어요.");
  expect(toggles.map(t => [t.task_id, t.completed])).toEqual([['t2', true]]);
  expect(errors).toEqual([]);
});

test('새 할 일 창: 글이 있으면 Esc에 한 번 묻고([계속 쓰기]면 그대로), 글이 없으면 바로 닫힘', async ({page}) => {
  const {errors} = await boot(page, 1280);
  await page.evaluate(() => window.KPTUGoogleTasks.openEditor(null));
  const m = page.locator('#gtTaskModal');
  await expect(m).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(m).toBeHidden();
  await page.evaluate(() => window.KPTUGoogleTasks.openEditor(null));
  await expect(m).toBeVisible();
  await page.locator('#gtEditTitle').fill('가상 새 할 일');
  await page.keyboard.press('Escape');
  const ask = page.locator('.kptu-ask');
  await expect(ask).toContainText('쓰던 내용을 저장하지 않고 닫을까요?');
  await ask.getByRole('button', {name: '계속 쓰기'}).click();
  await expect(ask).toHaveCount(0);
  await expect(m).toBeVisible();
  await expect(page.locator('#gtEditTitle')).toHaveValue('가상 새 할 일');
  await page.keyboard.press('Escape');
  await ask.getByRole('button', {name: '닫기'}).click();
  await expect(m).toBeHidden();
  expect(errors).toEqual([]);
});

for (const width of [412, 1280]) {
  test(`일정 등록 창: 제목을 쓴 채 Esc = 한 번 묻기, 빈 창은 바로 닫힘 (${width})`, async ({page}) => {
    const {errors} = await boot(page, width, 'calendar');
    await expect.poll(() => page.evaluate(() => typeof window.KPTUCalendarEvents?.createSlot === 'function')).toBe(true);
    const open = () => page.evaluate(() => window.KPTUCalendarEvents.createSlot({kind: 'time', date: '2026-12-20', start: '09:00', end: '10:00'}));
    const m = page.locator('#eventModal');
    await open();
    await expect(m).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(m).toBeHidden();
    await open();
    await expect(m).toBeVisible();
    await page.locator('#eventTitle').fill('가상 간담회');
    await page.keyboard.press('Escape');
    const ask = page.locator('.kptu-ask');
    await expect(ask).toContainText('쓰던 내용을 저장하지 않고 닫을까요?');
    await ask.getByRole('button', {name: '계속 쓰기'}).click();
    await expect(m).toBeVisible();
    await expect(page.locator('#eventTitle')).toHaveValue('가상 간담회');
    await page.keyboard.press('Escape');
    await ask.getByRole('button', {name: '닫기'}).click();
    await expect(m).toBeHidden();
    expect(errors).toEqual([]);
  });
}
