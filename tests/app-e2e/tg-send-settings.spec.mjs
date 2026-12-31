// TGSEND PR4(요청 #4380, 설계 docs/design/tg-send.md 4.2·11·재발 방지 점검): 설정 '텔레그램 보내기' 장.
// - 서버 화면 확인(app_tg_send_login_check)이 참일 때만 첫 화면 줄·장이 있다. 거짓·없음이면 줄이 없고 화면 오류도 없다.
// - 상태(tg-send status)를 받은 뒤 한 번에 그린다(RC5-01): 줄이 생긴 뒤 바뀌지 않는다.
// - 단계: 전화번호 → [코드 받기] → 코드 → [연결] → (2단계면) 비밀번호 → [연결] → 연결됨. [연결 끊기]는 확인 뒤.
//   코드 칸 inputmode=numeric·autocomplete=one-time-code, 비밀번호 칸 type=password·autocomplete=off. 보낸 코드·비밀번호는 칸에 남지 않고
//   주소·브라우저 저장 상태(Playwright storageState)에도 없다.
// - 보낸 글: 주인 읽기 표 두 개를 읽기만(글 앞부분·사람마다 결과).
// 네트워크 없음(지어낸 서버·지어낸 번호).
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { signInWithSession } from './helpers/session-login.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co/**';
const SHOTS = 'docs/design/screens/tg-send';
const user = {id: 'tgs-user', email: 'tgs@example.org'}, workspace = {id: 'tgs-workspace', name: 'QA', slug: 'qa'};
const PHONE = '+82 10 0000 0000', CODE = '24680', PASSWORD = 'synthetic-pass-9';
const JOBS = [{id: '11111111-1111-4111-8111-111111111111', created_at: '2026-12-16T01:00:00Z', text: '내일 모임 시간 안내드립니다. 가상 회의실 3층', status: 'done', recipient_count: 2}];
const ITEMS = [
  {job_id: JOBS[0].id, position: 1, name: '가상 사람', status: 'sent', reason: null},
  {job_id: JOBS[0].id, position: 2, name: '가상 둘', status: 'failed', reason: 'PRIVACY'},
];

async function boot(page, {allowed = true, status = 'off', ready = true, needPassword = false, jobs = JOBS, items = ITEMS} = {}) {
  const state = {calls: [], checks: [], errors: [], current: status};
  page.on('pageerror', e => state.errors.push(e.message));
  await page.route(SB, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    let data = [], code = 200;
    if (path === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/rest/v1/rpc/app_my_features') data = allowed ? ['tg_send'] : [];
    else if (path === '/rest/v1/rpc/app_tg_send_login_check') { state.checks.push(method); data = {allowed}; }
    else if (path === '/functions/v1/tg-send' && method === 'POST') {
      const action = url.searchParams.get('action'), body = JSON.parse(req.postData() || '{}');
      state.calls.push({action, body});
      if (action === 'status') data = {ok: true, status: state.current, display_name: state.current === 'connected' ? '가상 계정' : null, connected_at: state.current === 'connected' ? '2026-12-15T03:00:00Z' : null, ready};
      else if (action === 'login-start') { state.current = 'pending_code'; data = {ok: true, status: 'pending_code'}; }
      else if (action === 'login-code') {
        if (body.code !== CODE) { code = 400; data = {ok: false, code: 'BAD_CODE', error: 'BAD_CODE'}; }
        else if (needPassword) { state.current = 'pending_password'; data = {ok: true, status: 'pending_password'}; }
        else { state.current = 'connected'; data = {ok: true, status: 'connected', display_name: '가상 계정', connected_at: '2026-12-16T03:00:00Z'}; }
      } else if (action === 'login-password') { state.current = 'connected'; data = {ok: true, status: 'connected', display_name: '가상 계정', connected_at: '2026-12-16T03:00:00Z'}; }
      else if (action === 'disconnect') { state.current = 'off'; data = {ok: true, status: 'off'}; }
    }
    else if (path === '/rest/v1/app_tg_sends') data = jobs;
    else if (path === '/rest/v1/app_tg_send_items') data = items;
    else if (path === '/rest/v1/app_workspace_members') data = [{workspace_id: workspace.id, user_id: user.id, role: 'owner'}];
    else if (path === '/rest/v1/app_workspaces') data = [workspace];
    else if (path === '/rest/v1/app_profiles') data = [{user_id: user.id, display_name: 'QA'}];
    else if (path.startsWith('/functions/')) data = {connected: false, enabled: false, tasks: [], events: [], calendars: [], ok: false};
    return route.fulfill({status: code, contentType: 'application/json', body: JSON.stringify(data)});
  });
  return state;
}
async function openProfile(page) {
  await page.goto(appOrigin + '/app/login/?return=' + encodeURIComponent(appOrigin + '/app/?view=settings'));
  await signInWithSession(page, user.email);
  await expect(page.locator('#settingsView')).toBeVisible({timeout: 15000});
}
const row = page => page.locator('#settingsView [data-st-root] [data-ps-open="tgsend"]');
const panel = page => page.locator('#psTgSendPanel');
async function enter(page) {
  await row(page).click({timeout: 15000});
  await expect(page.locator('#settingsView [data-ps-page="tgsend"]')).toBeVisible();
  await expect(page.locator('#settingsView [data-ps-page="tgsend"] .sl-page-title')).toHaveText('텔레그램 보내기');
}

test('허용 안 된 계정: 첫 화면 줄도 장도 없고, 상태를 묻지도 않는다', async ({page}) => {
  const state = await boot(page, {allowed: false});
  await openProfile(page);
  await expect(page.locator('#settingsView [data-st-root] [data-ps-open="mcp"], #settingsView [data-st-root] [data-ps-open="push"]').first()).toBeVisible({timeout: 15000});
  await page.waitForTimeout(300);
  await expect(row(page)).toHaveCount(0);
  expect(state.calls).toEqual([]);
  expect(state.checks).toEqual([]); // 허용 표에 없으면 화면 확인도 묻지 않는다
  expect(state.errors).toEqual([]);
});

for (const width of [412, 1280]) test(`연결하기: 번호 → 코드 → 2단계 비밀번호 → 연결됨, 넘치지 않음·값이 남지 않음 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {needPassword: true});
  await openProfile(page);
  await expect(row(page).locator('.sl-sum')).toHaveText('꺼짐', {timeout: 15000});
  await enter(page);
  const p = panel(page);
  await expect(p.locator('[data-tgs-state]')).toHaveText('연결 안 됨');
  await page.locator('#settingsView [data-ps-page="tgsend"]').screenshot({path: `${SHOTS}/off-${width}.png`});
  await p.locator('#tgsPhone').fill(PHONE);
  await p.locator('[data-tgs-start]').click();
  const code = p.locator('#tgsCode');
  await expect(code).toBeVisible();
  await expect(code).toHaveAttribute('inputmode', 'numeric');
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  await code.fill('11111');
  await p.locator('[data-tgs-code]').click();
  await expect(p.locator('[data-tgs-error]')).toContainText('코드가 맞지 않아요');
  await expect(code).toHaveValue('');
  await code.fill(CODE);
  await code.press('Enter');
  const pw = p.locator('#tgsPassword');
  await expect(pw).toBeVisible();
  await expect(pw).toHaveAttribute('type', 'password');
  await expect(pw).toHaveAttribute('autocomplete', 'off');
  await pw.fill(PASSWORD);
  await p.locator('[data-tgs-password]').click();
  await expect(p.locator('[data-tgs-state]')).toHaveText('연결됨 · 가상 계정');
  await expect(p.locator('[data-tgs-disconnect]')).toBeVisible();
  await page.locator('#settingsView [data-ps-page="tgsend"]').screenshot({path: `${SHOTS}/connected-${width}.png`});
  expect(state.calls.map(c => c.action)).toEqual(['status', 'login-start', 'login-code', 'login-code', 'login-password']);
  expect(state.calls[1].body).toEqual({phone: '+821000000000'});
  expect(state.checks).toEqual(['GET']); // 화면 확인은 읽기(GET) 한 번
  expect(state.calls[4].body).toEqual({password: PASSWORD});
  // 주소·브라우저 저장 상태 어디에도 번호·코드·비밀번호가 없다.
  const kept = page.url() + JSON.stringify(await page.context().storageState());
  for (const secret of ['821000000000', CODE, PASSWORD]) expect(kept.includes(secret)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(state.errors).toEqual([]);
});

test('연결됨: 상태를 받은 뒤 한 번에 그림, 보낸 글 펼치기, [연결 끊기]는 확인 뒤 한 번', async ({page}) => {
  const state = await boot(page, {status: 'connected'});
  await openProfile(page);
  await expect(row(page).locator('.sl-sum')).toHaveText('연결됨', {timeout: 15000});
  await enter(page);
  const p = panel(page);
  await expect(p.locator('[data-tgs-state]')).toHaveText('연결됨 · 가상 계정');
  const fold = p.locator('[data-tgs-sends]');
  await expect(fold.locator('summary .sl-sum')).toHaveText('1건');
  await fold.locator('summary').click();
  const line = p.locator('.mr-log li').first();
  await expect(line).toContainText('내일 모임 시간 안내드립니다');
  await expect(line).toContainText('1/2명 보냄');
  await expect(line).toContainText('가상 둘 실패 · 상대가 막음');
  await p.locator('[data-tgs-disconnect]').click();
  await page.locator('.kptu-ask-actions button', {hasText: '연결 끊기'}).click();
  await expect(p.locator('[data-tgs-state]')).toHaveText('연결 안 됨');
  await expect(p.locator('#tgsPhone')).toBeVisible();
  expect(state.calls.filter(c => c.action === 'disconnect').length).toBe(1);
  expect(state.errors).toEqual([]);
});

test('서버 준비 전(비밀값 없음): [코드 받기]를 누를 수 없고 안내 한 줄', async ({page}) => {
  const state = await boot(page, {ready: false});
  await openProfile(page);
  await enter(page);
  const p = panel(page);
  await expect(p.locator('[data-tgs-start]')).toBeDisabled();
  await expect(p).toContainText('서버 준비가 아직 안 됐어요');
  expect(state.calls.map(c => c.action)).toEqual(['status']);
});

// VF121f 남은 문제 ①②: 보낸 글 사람 이름은 글자 바꾸기를 한 번만 한다('&'·'<'가 든 이름이 '&amp;'처럼 보이지 않음, HTML로 실행되지도 않음).
// 폰 412에서 설명이 길어도 오른쪽 요약('1/2명 보냄')은 잘리지 않는다.
test('보낸 글: 이름의 &·<·>는 글자 그대로 한 번만, 폰에서 요약 칸이 잘리지 않음 (412px)', async ({page}) => {
  await page.setViewportSize({width: 412, height: 915});
  const items = [
    {job_id: JOBS[0].id, position: 1, name: '가상&셋 <b>굵게</b>', status: 'sent', reason: null},
    {job_id: JOBS[0].id, position: 2, name: '아주 긴 가상 이름 하나 둘 셋 넷 다섯 여섯 일곱', status: 'failed', reason: 'PRIVACY'},
  ];
  const state = await boot(page, {status: 'connected', items});
  await openProfile(page);
  await enter(page);
  const p = panel(page);
  await p.locator('[data-tgs-sends] summary').click();
  const line = p.locator('.mr-log li').first();
  await expect(line).toContainText('가상&셋 <b>굵게</b> 보냄');
  await expect(line).not.toContainText('&amp;');
  await expect(line.locator('b')).toHaveCount(0);
  const sum = line.locator('.sl-sum');
  await expect(sum).toHaveText('1/2명 보냄');
  expect(await sum.evaluate(el => el.scrollWidth <= el.clientWidth + 0.5)).toBe(true);
  expect(state.errors).toEqual([]);
});
