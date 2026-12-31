// TGBOT PR4(설계 docs/design/tg-bot-commands.md 4·5절 B3, 10절 3번): 설정 '텔레그램 봇 연결' 장과 동의 화면의 봇 연결.
// - 서버 허용 표에 tg_bot이 없으면 첫 화면 줄도 장도 없고 봇 서버에 묻지도 않는다. 서버가 거절해도 줄이 없다.
// - 상태와 연결 줄을 받은 뒤 한 번에 그린다: 줄이 생긴 뒤 줄 수가 바뀌지 않는다.
// - 연결 시작 → 우리 서버의 OAuth 입구로만 이동 → 돌아오면(?tgbot=linked) 이 장이 열리고 주소에서 그 값이 지워진다 →
//   [텔레그램에서 열기]는 앱이 받은 한 번 쓰는 주소(t.me)만 새 창으로 → 돌아오면 '연결됨'. 번호·코드를 적는 칸은 없다.
// - 읽을 영역은 그 칸만 저장. [이 연결 끊기]는 확인 뒤 연결 줄 끊은 시각 → 서버 지우기 → 상태 다시 확인, 그 뒤에만 '연결을 끊었어요'.
// - 봇 함수가 아직 없으면(404) 연결 줄이 있는 작업공간은 '준비 중'(단추 못 누름), 화면 오류 없음.
// - 동의 화면: 등록된 봇 연결과 client_id·되돌아갈 곳이 정확히 같을 때만 [허락]이 있고, 허락 뒤에도 등록된 주소로만 간다.
// 네트워크 없음(지어낸 서버·지어낸 봇).
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { signInWithSession } from './helpers/session-login.mjs';

const SERVER = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const SB = SERVER + '/**';
const SHOTS = 'docs/design/screens/tg-bot';
const user = {id: 'tgb-user', email: 'tgb@example.org'}, workspace = {id: 'tgb-workspace', name: 'QA', slug: 'qa'};
const BOT = 'gasang_bot', CLIENT = 'bot-client-1', PAIR = 'Zx9_pairCode';
const CALLBACK = `${SERVER}/functions/v1/tg-bot?action=oauth-callback`;
const AUTH_ID = 'auth-0123456789abcdef';
const ROW = {workspace_id: workspace.id, client_id: CLIENT, kind: 'bot', name: '텔레그램 봇', redirect_uri: CALLBACK, revoked_before: null,
  area_diary: true, area_calls: true, area_recordings: true, area_basket: true, area_family: true, area_telegram: true};

async function boot(page, {features = ['tg_bot'], status = 'off', ready = true, row = ROW, fn = 'ok', disconnect = 'ok', details = null, consent = null, authorize = null} = {}) {
  const state = {calls: [], patches: [], consents: [], errors: [], opened: [], current: status, row: row ? {...row} : null};
  page.on('pageerror', e => state.errors.push(e.message));
  await page.context().route('https://t.me/**', route => { state.opened.push(route.request().url()); return route.fulfill({status: 200, contentType: 'text/html', body: '<title>t</title>'}); });
  await page.route(SB, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    let data = [], code = 200;
    if (path === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/auth/v1/oauth/authorize') {
      // 동의 화면([허락])과 서버 되돌아오기를 한 번에 흉내 낸다: 앱으로 302.
      state.calls.push({action: 'authorize-page', query: url.search});
      state.current = 'linked';
      return route.fulfill({status: 302, headers: {location: `${appOrigin}/app/?view=profile&tgbot=linked`}});
    }
    else if (path === `/auth/v1/oauth/authorizations/${AUTH_ID}` && method === 'GET') data = details;
    else if (path === `/auth/v1/oauth/authorizations/${AUTH_ID}/consent` && method === 'POST') { state.consents.push(JSON.parse(req.postData() || '{}')); data = consent || {redirect_url: `${CALLBACK}&code=fake-code&state=s`}; }
    else if (path === '/functions/v1/tg-bot' && method === 'GET') return route.fulfill({status: 200, contentType: 'text/html', body: '<title>bot-callback</title>'});
    else if (path === '/rest/v1/rpc/app_my_features') data = features;
    else if (path === '/functions/v1/tg-bot' && method === 'POST') {
      const action = url.searchParams.get('action');
      state.calls.push({action, body: JSON.parse(req.postData() || 'null')});
      if (fn === 'absent') { code = 404; data = {code: 'NOT_FOUND', message: 'Requested function was not found'}; }
      else if (fn === 'refused') { code = 403; data = {ok: false, code: 'NOT_ALLOWED', error: 'NOT_ALLOWED'}; }
      else if (action === 'status') data = {ok: true, ready, state: state.current, bot_username: BOT, linked_at: state.current === 'off' ? null : '2026-12-24T01:00:00Z', paired_at: state.current === 'ready' ? '2026-12-24T01:05:00Z' : null};
      else if (action === 'oauth-start') data = {ok: true, authorize_url: authorize || `${SERVER}/auth/v1/oauth/authorize?client_id=${CLIENT}&state=s1`};
      else if (action === 'pair-code') data = {ok: true, code: PAIR, url: `https://t.me/${BOT}?start=${PAIR}`, expires_in: 600};
      else if (action === 'disconnect') {
        if (disconnect === 'kept') data = {ok: true, state: 'off', cleared: false};
        else { state.current = 'off'; data = {ok: true, state: 'off'}; }
      }
    }
    else if (path === '/rest/v1/app_mcp_clients') {
      if (method === 'PATCH') { const body = JSON.parse(req.postData() || '{}'); state.patches.push({query: url.search, body}); Object.assign(state.row, body); data = [state.row]; }
      else data = state.row && url.searchParams.get('kind') === 'eq.bot' ? [state.row] : [];
    }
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
const row = page => page.locator('#settingsView [data-st-root] [data-ps-open="tgbot"]');
const panel = page => page.locator('#psTgBotPanel');
const sheet = page => page.locator('#settingsView [data-ps-page="tgbot"]');
const botCalls = state => state.calls.map(c => c.action);
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function enter(page) {
  await row(page).click({timeout: 15000});
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).locator('.sl-page-title')).toHaveText('텔레그램 봇 연결');
}

for (const [name, opts] of [['허용 표에 없는 계정', {features: []}], ['서버가 거절하는 계정', {fn: 'refused'}], ['봇 함수도 연결 줄도 없는 계정', {fn: 'absent', row: null}]])
  test(`${name}: 첫 화면 줄도 장도 없고 화면은 그대로`, async ({page}) => {
    const state = await boot(page, opts);
    await openProfile(page);
    await expect(page.locator('#settingsView [data-st-root] [data-ps-open="push"]')).toBeVisible({timeout: 15000});
    await page.waitForTimeout(300);
    await expect(page.locator(`#settingsView [data-st-root] [data-ps-open="tgbot"]:not([disabled])`)).toHaveCount(0);
    await expect(panel(page)).toBeHidden();
    if (!opts.features) expect(botCalls(state)).toEqual(['status']); else expect(state.calls).toEqual([]); // 허용 표에 없으면 묻지도 않는다
    expect(state.patches).toEqual([]);
    expect(state.errors).toEqual([]);
  });

for (const width of [412, 1280]) test(`연결 시작 → 동의하고 돌아옴 → 텔레그램에서 열기 → 연결됨 → 영역 끄기 → 이 연결 끊기 (${width}px)`, async ({page, context}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page);
  await openProfile(page);
  // 첫 화면 줄은 요약과 함께 한 번에 생긴다.
  await expect(row(page).locator('.sl-sum')).toHaveText('꺼짐', {timeout: 15000});
  const rootRows = await page.locator('#settingsView [data-st-root] .sl-row').count();
  await enter(page);
  const p = panel(page);
  await expect(p.locator('[data-tgb-state]')).toHaveText('연결 안 됨');
  await expect(p.locator('[data-tgb-area]')).toHaveCount(5); // 텔레그램 수집함 줄은 그 기능이 있는 계정만
  await expect(p.locator('[data-tgb-disconnect]')).toHaveCount(0);
  await expect(p.locator('input:not([type="checkbox"]), textarea')).toHaveCount(0); // 번호·코드를 적는 칸 없음
  expect(await fits(page)).toBe(true);
  await sheet(page).screenshot({path: `${SHOTS}/off-${width}.png`});

  // 연결 시작: 우리 서버 OAuth 입구로 이동 → (동의) → ?tgbot=linked로 돌아오면 이 장이 열려 있다.
  await p.locator('[data-tgb-start]').click();
  await expect(sheet(page)).toBeVisible({timeout: 20000});
  await expect(p.locator('[data-tgb-state]')).toHaveText('연결하는 중', {timeout: 15000});
  expect(new URL(page.url()).searchParams.has('tgbot')).toBe(false);
  expect(new URL(page.url()).searchParams.get('pane')).toBe('tgbot');
  await expect(p.locator('[data-tgb-error]')).toBeHidden();
  await expect(p.locator('[data-tgb-disconnect]')).toBeVisible();

  // 텔레그램에서 열기: 한 번 쓰는 주소가 새 창으로만 열리고 화면·주소·저장 상태에는 남지 않는다.
  const [popup] = await Promise.all([context.waitForEvent('page'), p.locator('[data-tgb-pair]').click()]);
  await popup.waitForLoadState().catch(() => {});
  expect(state.opened).toEqual([`https://t.me/${BOT}?start=${PAIR}`]);
  await popup.close();
  expect(await p.innerText()).not.toContain(PAIR);
  expect((page.url() + JSON.stringify(await context.storageState())).includes(PAIR)).toBe(false);

  // 봇 방에서 [시작]을 누르고 돌아옴 → 다시 물어 '연결됨'.
  state.current = 'ready';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(p.locator('[data-tgb-state]')).toHaveText(`연결됨 · @${BOT}`);
  await expect(p.locator('[data-tgb-chat]')).toHaveAttribute('href', `https://t.me/${BOT}`);
  await expect(p.locator('[data-tgb-chat]')).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(p.locator('[data-tgb-pair]')).toHaveText('텔레그램 다시 묶기');
  expect(await fits(page)).toBe(true);
  await sheet(page).screenshot({path: `${SHOTS}/ready-${width}.png`});

  // 읽을 영역: 통화만 끄면 그 칸만 저장한다.
  await p.locator('[data-tgb-area="calls"]').uncheck();
  await expect(p.locator('[data-tgb-area="calls"]')).not.toBeChecked();
  expect(state.patches).toEqual([{query: `?workspace_id=eq.${workspace.id}&client_id=eq.${CLIENT}`, body: {area_calls: false}}]);

  // 이 연결 끊기: 확인 창 [취소]면 아무 일도 없다 → [끊기]면 연결 줄 → 서버 → 상태 확인 순서, 그 뒤에만 알림.
  await p.locator('[data-tgb-disconnect]').click();
  await page.locator('.kptu-ask-actions button.secondary').click();
  expect(state.patches).toHaveLength(1);
  expect(botCalls(state)).not.toContain('disconnect');
  await p.locator('[data-tgb-disconnect]').click();
  await page.locator('.kptu-ask-actions button.danger').click();
  await expect(p.locator('[data-tgb-state]')).toHaveText('연결 안 됨');
  await expect(page.getByText('연결을 끊었어요')).toBeVisible();
  await expect(p.locator('[data-tgb-disconnect]')).toHaveCount(0);
  expect(Object.keys(state.patches[1].body)).toEqual(['revoked_before']);
  expect(botCalls(state)).toEqual(['status', 'oauth-start', 'authorize-page', 'status', 'pair-code', 'status', 'disconnect', 'status']);
  for (const c of state.calls.filter(c => c.body !== undefined)) expect(c.body).toEqual({}); // 화면은 사람·작업공간·번호를 보내지 않는다

  // 첫 화면으로 돌아가도 줄 수는 처음 그대로.
  await sheet(page).locator('[data-ps-back]').click();
  await expect(row(page).locator('.sl-sum')).toHaveText('꺼짐');
  expect(await page.locator('#settingsView [data-st-root] .sl-row').count()).toBe(rootRows);
  expect(state.errors).toEqual([]);
});

test('끊기: 서버가 보관 줄을 비우지 못했다고 답하면 끊었다고 하지 않는다', async ({page}) => {
  const state = await boot(page, {status: 'ready', disconnect: 'kept'});
  await openProfile(page);
  await expect(row(page).locator('.sl-sum')).toHaveText('연결됨', {timeout: 15000});
  await enter(page);
  const p = panel(page);
  await p.locator('[data-tgb-disconnect]').click();
  await page.locator('.kptu-ask-actions button.danger').click();
  await expect(p.locator('[data-tgb-error]')).toContainText('끊지 못했어요');
  await expect(p.locator('[data-tgb-state]')).toHaveText(`연결됨 · @${BOT}`);
  await expect(p.locator('[data-tgb-disconnect]')).toBeVisible();
  await expect(page.getByText('연결을 끊었어요')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test('주소 판정: 서버가 다른 곳의 동의 주소를 주면 브라우저를 보내지 않는다', async ({page}) => {
  const state = await boot(page, {authorize: 'https://evil.example/auth/v1/oauth/authorize?client_id=x'});
  await openProfile(page);
  await enter(page);
  const p = panel(page);
  await p.locator('[data-tgb-start]').click();
  await expect(p.locator('[data-tgb-error]')).toContainText('열지 않았어요');
  expect(page.url()).toContain('/app/?view=settings');
  expect(botCalls(state)).toEqual(['status', 'oauth-start']);
  expect(state.errors).toEqual([]);
});

test('봇 함수가 아직 없을 때(첫 배포 전): 연결 줄이 있으면 준비 중, 단추는 못 누르고 영역은 고를 수 있다', async ({page}) => {
  const state = await boot(page, {fn: 'absent'});
  await openProfile(page);
  await expect(row(page).locator('.sl-sum')).toHaveText('준비 중', {timeout: 15000});
  await enter(page);
  const p = panel(page);
  await expect(p.locator('[data-tgb-state]')).toHaveText('준비 중');
  await expect(p.locator('[data-tgb-start]')).toBeDisabled();
  await expect(p.locator('[data-tgb-disconnect]')).toHaveCount(0);
  await p.locator('[data-tgb-area="family"]').uncheck();
  expect(state.patches.map(x => x.body)).toEqual([{area_family: false}]);
  expect(botCalls(state)).toEqual(['status']);
  expect(state.errors).toEqual([]);
});

const DETAILS = {authorization_id: AUTH_ID, redirect_uri: CALLBACK, scope: 'openid email profile', client: {client_id: CLIENT, name: '텔레그램 봇'}};
async function openConsent(page) {
  await page.goto(`${appOrigin}/app/oauth-consent/?authorization_id=${AUTH_ID}`);
  await signInWithSession(page, user.email);
  await expect(page).toHaveURL(/\/app\/oauth-consent\/\?authorization_id=/, {timeout: 15000});
}

for (const width of [412, 1280]) test(`동의 화면(봇): 읽기와 내가 명령한 쓰기·알림 셋, [허락]은 등록된 주소로만 간다 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {details: DETAILS});
  await openConsent(page);
  await expect(page.locator('[data-mc="approve"]')).toHaveText('허락', {timeout: 15000});
  await expect(page.locator('#mcCard h1')).toHaveText('텔레그램 봇 연결');
  await expect(page.locator('.mc-lead')).toContainText('읽기와 내가 명령한 쓰기');
  await expect(page.locator('.mc-row')).toHaveCount(3);
  await expect(page.locator('.mc-row').nth(2)).toContainText('xmlkxfjeagycwttklxjw.supabase.co');
  const warn = page.locator('[data-mc-warn]');
  await expect(warn).toContainText('텔레그램 계정이 곧 내 기록 열쇠가 돼요.');
  await expect(warn).toContainText('읽은 답과 받은 파일은 텔레그램 서버와 로그인한 모든 기기에 남아요.');
  await expect(warn).toContainText('텔레그램 2단계 인증과 앱 잠금을 켜 두세요.');
  expect(await fits(page)).toBe(true);
  await page.screenshot({path: `${SHOTS}/consent-${width}.png`});
  expect(state.consents).toEqual([]);
  await page.locator('[data-mc="approve"]').click();
  await page.waitForURL(u => u.href.startsWith(CALLBACK + '&code='), {timeout: 15000});
  expect(state.consents).toEqual([{action: 'approve'}]);
  expect(state.errors).toEqual([]);
});

for (const [name, opts, text] of [
  ['되돌아갈 곳이 등록된 주소와 다름', {details: {...DETAILS, redirect_uri: `${SERVER}/functions/v1/tg-bot?action=other`}}, '등록된 텔레그램 봇 주소가 아니에요'],
  ['client_id가 등록된 봇과 다름(이름만 봇)', {details: {...DETAILS, client: {client_id: 'someone-else', name: '텔레그램 봇'}}}, 'Claude 연결을 쓰지 않아요'],
  ['봇 줄이 없는 작업공간', {details: DETAILS, row: null}, 'Claude 연결을 쓰지 않아요'],
]) test(`동의 화면(봇): ${name} → 단추 없이 거절`, async ({page}) => {
  const state = await boot(page, opts);
  await openConsent(page);
  await expect(page.locator('.mc-status.is-error')).toContainText(text, {timeout: 15000});
  await expect(page.locator('[data-mc]')).toHaveCount(0);
  expect(state.consents).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('동의 화면(봇): [허락] 뒤 서버가 등록되지 않은 주소를 주면 따라가지 않는다', async ({page}) => {
  const state = await boot(page, {details: DETAILS, consent: {redirect_url: 'https://evil.example/functions/v1/tg-bot?action=oauth-callback&code=x'}});
  await openConsent(page);
  await page.locator('[data-mc="approve"]').click({timeout: 15000});
  await expect(page.locator('.mc-status.is-error')).toBeVisible();
  expect(page.url()).toContain('/app/oauth-consent/');
  expect(state.consents).toEqual([{action: 'approve'}]);
  expect(state.errors).toEqual([]);
});
