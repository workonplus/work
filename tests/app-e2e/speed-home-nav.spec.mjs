import { test, expect } from '@playwright/test';
import { appOrigin } from './helpers/test-origin.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import { noAhead } from './helpers/no-ahead.mjs';

// 앱 시작과 메뉴 '차가운 첫 열기'의 요청 차례·수를 센다: 쉬는 틈의 미리 열기(다른 화면의 첫 읽기)는 끈다(미리 열기는 speed-switch.spec.mjs).
test.beforeEach(({page}) => noAhead(page));
import { SPEED_SB, SPEED_USER, SPEED_WS, SPEED_EVENT_COUNT, SPEED_TASK_COUNT, holdSpeedDay } from './helpers/speed-server.mjs';

// SPEED117(요청 #4488 "홈화면 오늘일정 오늘 할일 늦게뜸"): 시간 대신 흔들리지 않는 셀 수 있는 기준으로 지킨다.
// ① 홈 오늘로 열면 구글 일정·할 일 읽기를 홈 프로그램(journal.js)을 받기 전에 보낸다(로그인 확인 직후, KPTURuntime.prefetch).
// ② 미리 보낸 읽기를 업무일지가 받아 써서 같은 읽기가 두 번 가지 않는다(일정 1번·할 일 1번).
// ③ 미리 보낸 결과는 첫 화면이 드러날 때까지만 같은 주소 묻기가 함께 쓰고 그 뒤엔 새로 읽는다. 실패했으면 받는 쪽이 새로 읽는다.
// 재는 도구(시간 표)는 tests/app-e2e/speed-nav-benchmark.mjs, 문서는 docs/design/speed-home-nav.md.
const APP = `${appOrigin}/app/`;
async function mock(page, state) {
  const today = await holdSpeedDay(page);
  await page.route(`${SPEED_SB}/**`, async route => {
    const url = new URL(route.request().url()), path = url.pathname, action = url.searchParams.get('action') || '';
    const ok = data => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(data ?? null)});
    if (path === '/auth/v1/token') return ok({access_token: 'speed-access', refresh_token: 'speed-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: SPEED_USER});
    if (path === '/auth/v1/user') return ok(SPEED_USER);
    if (path === '/functions/v1/google-calendar') {
      // 실제처럼 구글은 늦다(앞당긴 읽기가 홈 프로그램보다 먼저 떠났는지는 '보낸 순서'로 본다 — 시간이 아님).
      await new Promise(r => setTimeout(r, 300));
      // 센다: 홈 오늘의 그 주 일정 읽기(앱 시작이 미리 보내는 주소와 같은 것)만. 다른 범위(잊지 말기 '다가오는 일' 등)는 세지 않는다.
      // (앱 파일을 시험에서 import하지 않는다 — 그 주 읽기는 7일 범위, 오늘 할 일 읽기는 completed_days=8로 가린다.)
      if (action === 'events' && Date.parse(url.searchParams.get('timeMax')) - Date.parse(url.searchParams.get('timeMin')) === 7 * 86400000) state.events++;
      if (action === 'events') return ok({connected: true, events: today.events, eventColors: {}});
      return ok({connected: true, enabled: true, selected: ['primary'], colors: {}, eventColors: {}, calendars: [{id: 'primary', summary: '내 캘린더', primary: true, accessRole: 'owner'}]});
    }
    if (path === '/functions/v1/google-tasks') {
      await new Promise(r => setTimeout(r, 300));
      if (action === 'tasks' && url.searchParams.get('completed_days') === '8') state.tasks++;
      if (action === 'tasks' && url.searchParams.get('completed_days') === '3') state.probe++;
      if (state.failTasks && url.searchParams.get('completed_days') === '3') { state.failTasks = false; return route.fulfill({status: 503, contentType: 'application/json', body: '{"error":"busy"}'}); }
      return ok({connected: true, authorized: true, completed_days: 8, tasks: today.tasks, lists: []});
    }
    if (path.startsWith('/functions/v1/')) return ok({});
    if (path === '/rest/v1/app_workspace_members') return ok([{workspace_id: SPEED_WS.id, user_id: SPEED_USER.id, role: 'owner', workspace: SPEED_WS}]);
    if (path === '/rest/v1/app_workspaces') return ok([SPEED_WS]);
    if (path === '/rest/v1/app_profiles') return ok([{user_id: SPEED_USER.id, display_name: '속도'}]);
    if (path === '/rest/v1/rpc/app_lock_read' && state.appLock) return ok({has_pin: true, features: ['app'], relock: '5m', left: 5, blocked_until: null});
    if (path === '/rest/v1/rpc/app_lock_note_folders' && state.appLock) return ok({folders: []});
    if (path.startsWith('/rest/v1/rpc/')) return ok(null);
    if (path === '/rest/v1/app_documents' && state.release) { state.docsAsked = true; state.release(); }
    if (path === '/rest/v1/app_spaces' && state.holdSpaces) {
      // 프로젝트 목록 응답을 붙들어 둔다: 자료 읽기가 이것을 기다리면 5초 동안 오지 않는다(시간이 아니라 '붙든 동안 왔나'로 본다).
      await new Promise(r => { state.release = r; setTimeout(r, 5000); });
      state.holdSpaces = false;
    }
    if (path.startsWith('/rest/v1/')) { if (state.restDelay) await new Promise(r => setTimeout(r, state.restDelay)); return ok([]); }
    return ok({});
  });
}
function order(page) {
  const seen = [];
  page.on('request', req => {
    const u = new URL(req.url());
    if (/\/app\/journal\.js$/.test(u.pathname)) seen.push('journal.js');
    else if (u.pathname === '/functions/v1/google-calendar' && u.searchParams.get('action') === 'events') seen.push('events');
    else if (u.pathname === '/functions/v1/google-tasks' && u.searchParams.get('action') === 'tasks') seen.push('tasks');
  });
  return seen;
}
const homeLines = page => Promise.all([
  expect(page.locator('[data-journal-schedule] .journal-events li')).toHaveCount(SPEED_EVENT_COUNT),
  expect(page.locator('[data-journal-tasks] .journal-items li')).toHaveCount(SPEED_TASK_COUNT),
]);

test('home today sends the Google reads before the home program, once each', async ({page}) => {
  const state = {events: 0, tasks: 0}, seen = order(page);
  await mock(page, state);
  await openSignedIn(page, APP);
  await homeLines(page);
  // 직렬 단계: 구글 읽기는 홈 프로그램을 기다리지 않는다.
  expect(seen.indexOf('events')).toBeGreaterThanOrEqual(0);
  expect(seen.indexOf('events')).toBeLessThan(seen.indexOf('journal.js'));
  expect(seen.indexOf('tasks')).toBeLessThan(seen.indexOf('journal.js'));
  // 기다린 요청 수: 미리 보낸 것을 받아 써서 두 번 가지 않는다.
  await page.waitForTimeout(500);
  expect(state.events).toBe(1);
  expect(state.tasks).toBe(1);
});

test('another start screen or a past day does not send them early', async ({page}) => {
  const state = {events: 0, tasks: 0}, seen = order(page);
  await mock(page, state);
  await openSignedIn(page, `${APP}?view=home&day=2026-01-06`);
  await expect(page.locator('[data-journal-schedule]')).toBeVisible();
  await expect.poll(() => seen.includes('events')).toBe(true);
  expect(seen.indexOf('events')).toBeGreaterThan(seen.indexOf('journal.js'));
});

test('an early read is shared until the first screen is shown; a failed one is read again by the asker', async ({page}) => {
  const state = {events: 0, tasks: 0};
  await mock(page, state);
  await openSignedIn(page, APP);
  await homeLines(page);
  // 앱의 첫 화면 드러내기 신호가 지난 뒤에 본다(그 신호가 시험 도중에 오면 미리 읽은 것이 버려진다).
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  await page.waitForTimeout(50);
  state.probe = 0;
  const path = '/functions/v1/google-tasks?action=tasks&completed_days=3';
  const got = await page.evaluate(async path => {
    const rt = window.KPTURuntime;
    rt.prefetch(path);
    const a = await rt.api(path);
    const b = await rt.api(path);
    // 첫 화면이 드러났다는 신호 뒤에는 버린다 — 다음 묻기는 새로 읽는다.
    window.dispatchEvent(new Event('kptu:app-ui-ready'));
    await new Promise(r => setTimeout(r, 20));
    const c = await rt.api(path);
    return [a?.tasks?.length, b?.tasks?.length, c?.tasks?.length];
  }, path);
  expect(got).toEqual([SPEED_TASK_COUNT, SPEED_TASK_COUNT, SPEED_TASK_COUNT]);
  expect(state.probe).toBe(2);
  state.failTasks = true;
  const again = await page.evaluate(async path => { window.KPTURuntime.prefetch(path); return (await window.KPTURuntime.api(path))?.tasks?.length; }, path);
  expect(again).toBe(SPEED_TASK_COUNT);
  expect(state.probe).toBe(4);
});

test('with the whole app locked, home sends no Google read before the PIN', async ({page}) => {
  const state = {events: 0, tasks: 0, appLock: true}, seen = order(page);
  await mock(page, state);
  await openSignedIn(page, APP);
  await expect(page.locator('#lockView .lk-pad .lk-title')).toHaveText('앱 잠김', {timeout: 20000});
  await page.waitForTimeout(800);
  expect(seen.filter(x => x !== 'journal.js')).toEqual([]);
});

// SPEED117 ③(요청 4488 "하단 메뉴 이동할 때 다 로딩이 느려"): 메뉴 첫 열기의 줄 서기·같은 읽기 두 번을 센다.
function restLog(page) {
  const rows = [];
  page.on('request', req => { const u = new URL(req.url()); if (u.origin === SPEED_SB && u.pathname.startsWith('/rest/v1/') && req.method() === 'GET') rows.push({table: u.pathname.slice(9), url: req.url(), start: Date.now(), end: Infinity, req}); });
  page.on('requestfinished', req => { const row = rows.find(r => r.req === req); if (row) row.end = Date.now(); });
  return rows;
}
const tap = (page, name) => page.evaluate(name => [...document.querySelectorAll('.mobile-tabs button')].find(b => b.textContent.trim() === name).click(), name);

test('files first open: the document reads do not wait for the project list, and are not sent twice', async ({page}) => {
  await page.setViewportSize({width: 412, height: 860});
  const state = {events: 0, tasks: 0};
  await mock(page, state);
  await openSignedIn(page, APP);
  await homeLines(page);
  state.restDelay = 300; state.holdSpaces = true; state.docsAsked = false;
  const rows = restLog(page);
  await tap(page, '파일');
  await expect(page.locator('#libraryView')).toBeVisible();
  await page.waitForTimeout(1200);
  const docs = rows.filter(r => r.table === 'app_documents');
  // 직렬 단계: 자료 읽기가 프로젝트 목록 응답을 기다리지 않고 떠난다(목록 응답을 붙든 동안 자료 읽기가 왔다).
  expect(state.docsAsked).toBe(true);
  // 요청 수: 첫 열기에 자료·폴더 목록을 한 번만 읽는다(들어오기 새로 고침이 같은 읽기를 다시 보내지 않음).
  // 자료는 여러 쪽일 수 있어 처음부터 몇 쪽을 함께 묻는다(CC151-I) — 같은 쪽을 두 번 묻지 않는지 본다.
  expect(docs.filter(r => new URL(r.url).searchParams.get('offset') === '0').length).toBe(1);
  expect(new Set(docs.map(r => r.url)).size).toBe(docs.length);
  expect(rows.filter(r => r.table === 'app_library_folders').length).toBe(1);
  // 두 번째 들어오기는 뒤에서 새로 읽는다(옛 자료는 그대로 보임).
  await tap(page, '홈');
  await expect(page.locator('#homeView')).toBeVisible();
  await tap(page, '파일');
  await expect(page.locator('#libraryView')).toBeVisible();
  await expect.poll(() => rows.filter(r => r.table === 'app_documents').length).toBeGreaterThan(docs.length);
});

test('notes first open reads the remind lists once', async ({page}) => {
  await page.setViewportSize({width: 412, height: 860});
  const state = {events: 0, tasks: 0};
  await mock(page, state);
  await openSignedIn(page, APP);
  await homeLines(page);
  state.restDelay = 300;
  const rows = restLog(page);
  await tap(page, '노트');
  await expect(page.locator('#basketView')).toBeVisible();
  await page.waitForTimeout(1200);
  // 업데이트 목록 읽기는 들어오기 때 다시 건다(닫기가 모듈이 건 읽기 차례를 넘기므로 — basket.js). 응답 중이면 붙어 한 번, 이미 왔으면 두 번이다.
  // 목록 한 번 읽기는 첫 쪽과 둘째 쪽을 함께 묻는다(basket-data.js lanes: 2). 요청 수가 아니라 읽기 횟수를 세므로 첫 쪽(offset=0)만 센다.
  const updateReads = rows.filter(r => r.table === 'app_notes' && r.url.includes('kind=eq.basket'));
  expect(updateReads.filter(r => /[?&]offset=0(&|$)/.test(r.url)).length).toBeLessThanOrEqual(2);
  expect(updateReads.filter(r => !/[?&]offset=(0|1000)(&|$)/.test(r.url))).toEqual([]);
  // 잊지 말기·가족 알림 줄 읽기도 첫 열기에 한 번씩(모듈이 막 읽은 것을 들어오기가 다시 보내지 않음).
  for (const mark of ['family_list', 'work_list']) expect(rows.filter(r => r.table === 'app_notes' && r.url.includes(mark)).length, mark).toBe(1);
  await tap(page, '홈');
  await expect(page.locator('#homeView')).toBeVisible();
  await tap(page, '노트');
  await expect.poll(() => rows.filter(r => r.table === 'app_notes' && r.url.includes('kind=eq.basket')).length).toBeGreaterThanOrEqual(2);
});

// 요청 #4488(CC144): 소속 확인은 로그인이 확인되면 바로 보낸다 — 공용 프로그램(app-router.js 등 열 개)을 다 받을 때까지 기다리지 않는다.
// 전에는 그 묶음을 받고 실행한 뒤에야 물어, 그 시간이 뒤에 줄 선 읽기(소속 → 잠금·프로필 → 구글 일정·할 일)와 작업공간 확인에 그대로 더해졌다.
// 시간이 아니라 '공용 프로그램 응답을 붙든 동안 소속 확인이 떠났나'로 본다. 차례(소속 → 잠금 → 구글)는 그대로여야 한다.
test('the membership check leaves while the shared programs are still on their way', async ({page}) => {
  const state = {events: 0, tasks: 0}, seen = [];
  let asked = () => {}, free = false;
  const memberAsked = new Promise(resolve => { asked = resolve; });
  page.on('request', req => {
    const u = new URL(req.url());
    if (u.pathname === '/rest/v1/app_workspace_members') { seen.push(free ? 'member-late' : 'member'); asked(); }
    else if (u.pathname === '/rest/v1/rpc/app_lock_read') seen.push('lock');
    else if (u.pathname === '/functions/v1/google-calendar' && u.searchParams.get('action') === 'events') seen.push('events');
  });
  await mock(page, state);
  // 공용 프로그램 하나를 붙든다: 소속 확인이 떠나면 바로 놓고, 안 떠나면 3초 뒤에 놓는다(그러면 'member-late'가 적힌다).
  await page.route(/\/app\/app-router\.js(\?.*)?$/, async route => {
    await Promise.race([memberAsked, new Promise(r => setTimeout(r, 3000))]);
    free = true;
    await route.continue();
  });
  await openSignedIn(page, APP);
  // 붙든 시간(길어야 3초)까지 넉넉히 기다린다 — 판정은 아래 '보낸 차례'다.
  await expect(page.locator('[data-journal-schedule] .journal-events li')).toHaveCount(SPEED_EVENT_COUNT, {timeout: 20000});
  await expect(page.locator('[data-journal-tasks] .journal-items li')).toHaveCount(SPEED_TASK_COUNT, {timeout: 20000});
  expect(seen).toContain('member');
  expect(seen).not.toContain('member-late');
  // 차례는 그대로: 소속 확인 → 잠금 설정 → 구글 읽기. 소속 확인은 한 번만.
  expect(seen.filter(s => s.startsWith('member'))).toHaveLength(1);
  expect(seen.indexOf('member')).toBeLessThan(seen.indexOf('lock'));
  expect(seen.indexOf('lock')).toBeLessThan(seen.indexOf('events'));
  expect(state.events).toBe(1);
  expect(state.tasks).toBe(1);
});

// 로그인된 바탕('업무 공간을 확인하고 있습니다')은 소속 확인 답을 기다리지 않고 보인다 — 소속 확인을 앞당겨도 그대로다(답을 붙든 동안 바탕이 보이고, 앱 화면은 아직 숨음).
test('the signed-in boot shell shows while the membership answer is held', async ({page}) => {
  const state = {events: 0, tasks: 0};
  let release = () => {};
  const held = new Promise(resolve => { release = resolve; });
  await mock(page, state);
  await page.route(`${SPEED_SB}/rest/v1/app_workspace_members**`, async route => {
    await Promise.race([held, new Promise(r => setTimeout(r, 15000))]);
    await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify([{workspace_id: SPEED_WS.id, user_id: SPEED_USER.id, role: 'owner', workspace: SPEED_WS}])});
  });
  await openSignedIn(page, APP);
  await expect(page.locator('#bootView')).not.toHaveClass(/hidden/, {timeout: 10000});
  await expect(page.locator('#appView')).toHaveClass(/hidden/);
  // 소속을 모르는 동안에는 다른 자료를 묻지 않는다(구글 읽기 0번).
  expect(state.events + state.tasks).toBe(0);
  release();
  await expect(page.locator('[data-journal-schedule] .journal-events li')).toHaveCount(SPEED_EVENT_COUNT, {timeout: 20000});
  expect(state.events).toBe(1);
});
