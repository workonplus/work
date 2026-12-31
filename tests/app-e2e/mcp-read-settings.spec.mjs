// MCP-Claude읽기 M-5(설계 docs/design/mcp-claude-read.md 4.6·6·7.1절): 설정 'Claude 연결' 칸(옛 이름 'Claude 읽기 연결')과 동의 화면.
// - 칸: 설정 행이 있을 때만 보인다. 스위치는 enabled 한 칸, [모든 연결 끊기]는 revoked_before 한 칸만 PATCH. 기록은 읽기만.
// - 3판(설계 15.2): 읽을 영역 스위치 다섯(area_*), 가족 방만 기본 꺼짐. 하나씩 그 칸만 PATCH.
// - 표가 아직 없을 때(DB 적용 전, 404)·행이 없을 때: 칸 없음, 화면 오류 없음.
// - 동의 화면: [허락]은 consent action=approve 하나, 받은 claude.ai 주소로만 간다. 되돌아갈 곳·클라이언트가 다르거나 설정 행이 없으면 버튼 없이 거절 글.
// - ③ 첨부 줄(설계 11.6): 파일 수·크기, 붙이지 못한 시도는 '첨부 못 함'(되돌리기 없음), 되돌리기는 첨부 [삭제] 길(trash-file) → app_mcp_attach_undone 순서.
// - 쓰기(설계 docs/design/mcp-claude-write.md 5.2): 허용 표에 mcp_write가 있을 때만 [Claude 쓰기] 스위치(write_enabled만 저장)와 '최근 Claude가 수정한 것'. 줄을 누르면 되돌리기 RPC 하나.
// - MCX 열기(설계 docs/design/mcp-claude-write.md 13절): 원장·통화·가족 줄 줄은 '원장 대체' 등으로 보이고, 되돌리기는 app_mcp_write_undo_ext 하나만 부른다.
// 네트워크 없음(지어낸 서버). 캡처는 docs/design/screens/s67-22/.
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { signInWithSession } from './helpers/session-login.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co/**';
const SHOTS = 'docs/design/screens/s67-22';
const user = {id: 'mcp-user', email: 'mcp@example.org'}, workspace = {id: 'mcp-workspace', name: 'QA', slug: 'qa'};
const ROW = {workspace_id: workspace.id, enabled: false, revoked_before: null, area_diary: true, area_calls: true, area_recordings: true, area_basket: true, area_family: false};
const LOGS = [
  {called_at: '2026-11-19T01:12:00Z', tool: 'web2_org_status', status: 'ok', result_count: 3},
  {called_at: '2026-11-19T01:10:00Z', tool: 'ledger_search', status: 'ok', result_count: 12},
  {called_at: '2026-11-18T23:40:00Z', tool: 'web2_notes_search', status: 'limited', result_count: 0},
];
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const AUTH_ID = 'auth-0123456789abcdef';

const WRITES = [
  {id: 'w1', called_at: '2026-11-28T01:20:00Z', kind: 'note', action: 'edit', chars_before: 120, chars_after: 1400, undone_at: null},
  {id: 'w2', called_at: '2026-11-28T01:10:00Z', kind: 'org_record', action: 'create', chars_before: 0, chars_after: 80, undone_at: '2026-11-28T01:15:00Z'},
];

async function boot(page, {settings = 'row', row = ROW, logs = LOGS, monthCount = 42, details = null, consent = null, features = [], writes = WRITES, undo = null, undoExt = {}, noReadingColumn = false} = {}) {
  const state = {patches: [], consents: [], errors: [], undos: [], writeReads: 0, current: row ? {...row} : null};
  page.on('pageerror', e => state.errors.push(e.message));
  await page.route('https://claude.ai/**', route => route.fulfill({status: 200, contentType: 'text/html', body: '<p>claude</p>'}));
  await page.route(SB, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    let data = [], status = 200;
    if (path === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/rest/v1/rpc/app_my_features') data = features;
    else if (path === '/rest/v1/app_mcp_write_log') { state.writeReads++; data = method === 'GET' ? writes : {message: 'no'}; if (method !== 'GET') status = 403; }
    else if (path === '/rest/v1/rpc/app_mcp_attach_undone') { state.undos.push({attach: JSON.parse(req.postData() || '{}')}); data = {ok: true}; }
    else if (path === '/functions/v1/document-actions' && method === 'POST') { state.undos.push({trash: JSON.parse(req.postData() || '{}')}); data = {ok: true, detached: true, drive: 'trashed'}; }
    else if (path === '/rest/v1/rpc/app_mcp_write_undo_ext') { state.undos.push({ext: JSON.parse(req.postData() || '{}')}); const hit = writes.find(w => w.id === state.undos.at(-1).ext.p_log_id); if (hit) hit.undone_at = '2026-12-29T03:00:00Z'; data = {ok: true, ...undoExt}; }
    else if (path === '/functions/v1/basket-files' && url.searchParams.get('action') === 'photo-prune') { state.undos.push({prune: JSON.parse(req.postData() || '{}').file_ids}); data = {ok: true, action: 'photo-prune', trashed: 1, kept: 0, failed: 0, unknown: 0}; }
    else if (path === '/rest/v1/rpc/app_mcp_write_undo') {
      state.undos.push(JSON.parse(req.postData() || '{}'));
      if (undo) { status = 400; data = {code: '40001', message: undo}; } else data = {ok: true};
    }
    else if (path === '/rest/v1/app_workspace_members') data = [{workspace_id: workspace.id, user_id: user.id, role: 'owner'}];
    else if (path === '/rest/v1/app_workspaces') data = [workspace];
    else if (path === '/rest/v1/app_profiles') data = [{user_id: user.id, display_name: 'QA'}];
    else if (path === '/rest/v1/app_mcp_settings') {
      if (settings === 'missing') { status = 404; data = {code: 'PGRST205', message: 'Could not find the table'}; }
      else if (method === 'PATCH') {
        const body = JSON.parse(req.postData() || '{}');
        state.patches.push(body);
        state.current = {...state.current, ...body};
        data = [state.current];
      } else if ((url.searchParams.get('select') || '').includes('allowed_client_id')) { status = 403; data = {message: 'permission denied'}; }
      else if (noReadingColumn && (url.searchParams.get('select') || '').includes('area_reading')) { status = 400; data = {code: '42703', message: 'column app_mcp_settings.area_reading does not exist'}; }
      else data = state.current ? [state.current] : [];
    }
    else if (path === '/rest/v1/app_mcp_read_log') {
      if (method !== 'GET') { status = 403; data = {message: 'no'}; }
      else if (url.searchParams.get('select') === 'id') data = Array.from({length: monthCount}, (_, i) => ({id: 'l' + i}));
      else data = logs;
    }
    else if (path === `/auth/v1/oauth/authorizations/${AUTH_ID}` && method === 'GET') data = details;
    else if (path === `/auth/v1/oauth/authorizations/${AUTH_ID}/consent` && method === 'POST') {
      state.consents.push(JSON.parse(req.postData() || '{}'));
      data = consent || {redirect_url: `${CALLBACK}?code=fake-code&state=s`};
    }
    else if (path.startsWith('/functions/')) data = {connected: false, enabled: false, tasks: [], events: [], calendars: [], ok: false};
    return route.fulfill({status, contentType: 'application/json', body: JSON.stringify(data)});
  });
  return state;
}

// S71-36 PROFILE-설정화면: 설정 첫 화면의 'Claude 연결 ›' 줄을 눌러 그 장으로 들어간다(설정 행이 있을 때만 줄이 있다).
async function openProfile(page, {enter = true} = {}) {
  await page.goto(appOrigin + '/app/login/?return=' + encodeURIComponent(appOrigin + '/app/?view=settings'));
  await signInWithSession(page, user.email);
  await expect(page.locator('#settingsView')).toBeVisible({timeout: 15000});
  if (!enter) return;
  await page.locator('#settingsView [data-st-root] [data-ps-open="mcp"]').click({timeout: 15000});
  await expect(page.locator('#settingsView [data-ps-page="mcp"]')).toBeVisible();
}
const panel = page => page.locator('#psMcpReadPanel');

for (const width of [412, 884, 1280]) test(`칸: 꺼짐·최근 기록·이번 달 호출 수, 넘치지 않음 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page);
  await openProfile(page);
  const p = panel(page);
  await expect(p).toBeVisible({timeout: 15000});
  await expect(page.locator('#settingsView [data-ps-page="mcp"] .sl-page-title')).toHaveText('AI 연결');
  await expect(p.locator('[data-mr-enabled]')).not.toBeChecked();
  await expect(p.locator('[data-mr-month]')).toHaveText('42번');
  await expect(p.locator('.mr-log li')).toHaveCount(3);
  await p.locator('[data-mr-log] > summary').click(); // 최근 읽은 기록 ›(접힌 줄)
  await expect(p.locator('.mr-log li').first()).toContainText('조직 현황');
  await expect(p.locator('.mr-log li').nth(2)).toContainText('잠깐 멈춤');
  await expect(p.locator('[data-mr-revoke] .sl-label')).toHaveText('모든 연결 끊기');
  expect(state.patches).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await p.scrollIntoViewIfNeeded();
  await p.screenshot({path: `${SHOTS}/settings-${width}.png`});
  expect(state.errors).toEqual([]);
});

test('칸: 스위치는 enabled만, [모든 연결 끊기]는 revoked_before만 저장', async ({page}) => {
  const state = await boot(page);
  await openProfile(page);
  const p = panel(page);
  await p.locator('[data-mr-enabled]').check();
  await expect.poll(() => state.patches.length).toBe(1);
  await expect(p.locator('[data-mr-enabled]')).toBeChecked();
  await p.locator('[data-mr-revoke]').click();
  await page.locator('.kptu-ask-actions button', {hasText: '끊기'}).click();
  await expect(p.locator('[data-mr-revoke] .sl-desc')).toContainText('마지막으로 모두 끊은 때');
  expect(state.patches.length).toBe(2);
  expect(state.patches[0]).toEqual({enabled: true});
  expect(Object.keys(state.patches[1])).toEqual(['revoked_before']);
  expect(Number.isFinite(Date.parse(state.patches[1].revoked_before))).toBe(true);
  expect(state.errors).toEqual([]);
});

test('칸: 읽을 영역 스위치 다섯 — 가족 방만 꺼짐, 하나씩 그 칸만 저장, 처음 보일 때부터 다섯 줄', async ({page}) => {
  const state = await boot(page);
  const selects = [];
  page.on('request', req => { const u = new URL(req.url()); if (u.pathname === '/rest/v1/app_mcp_settings' && req.method() === 'GET') selects.push(u.searchParams.get('select')); });
  await openProfile(page);
  const p = panel(page);
  const areas = p.locator('[data-mr-area]');
  // 화면 열 때 한 번에 그린다: 연결 스위치가 보이는 순간 영역 줄도 이미 다섯 개.
  await expect(p.locator('[data-mr-enabled]')).toBeVisible({timeout: 15000});
  expect(await areas.count()).toBe(5);
  expect(await areas.evaluateAll(list => list.map(i => i.getAttribute('data-mr-area')))).toEqual(['diary', 'calls', 'recordings', 'basket', 'family']);
  for (const key of ['diary', 'calls', 'recordings', 'basket']) await expect(p.locator(`[data-mr-area="${key}"]`)).toBeChecked();
  await expect(p.locator('[data-mr-area="family"]')).not.toBeChecked();
  await expect(p.locator('.sl-group-title', {hasText: '읽을 영역'})).toBeVisible();
  await expect(p).not.toContainText('읽지 않아요: 일기');
  expect(selects.some(s => /area_diary.*area_family/.test(s || ''))).toBe(true);
  expect(selects.some(s => /allowed_client_id/.test(s || ''))).toBe(false);
  await p.locator('[data-mr-area="family"]').check();
  await expect.poll(() => state.patches.length).toBe(1);
  await expect(p.locator('[data-mr-area="family"]')).toBeChecked();
  await p.locator('[data-mr-area="calls"]').uncheck();
  await expect.poll(() => state.patches.length).toBe(2);
  expect(state.patches).toEqual([{area_family: true}, {area_calls: false}]);
  await expect(p.locator('[data-mr-area="calls"]')).not.toBeChecked();
  await expect(p.locator('[data-mr-enabled]')).not.toBeChecked(); // 연결 스위치는 그대로
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(state.errors).toEqual([]);
});

for (const [name, opts] of [['표가 아직 없을 때(DB 적용 전)', {settings: 'missing'}], ['설정 행이 없을 때(다른 사용자)', {row: null}]]) test(`칸: ${name} 칸 없음, 화면 그대로`, async ({page}) => {
  const state = await boot(page, opts);
  await openProfile(page, {enter: false});
  await expect(page.locator('#psPushPanel')).toBeAttached({timeout: 15000});
  await page.waitForTimeout(300);
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('#settingsView [data-st-root] [data-ps-open="mcp"]:not([disabled])')).toHaveCount(0); // 첫 화면 줄도 없다
  expect(state.patches).toEqual([]);
  expect(state.errors).toEqual([]);
});

const DETAILS = {authorization_id: AUTH_ID, redirect_uri: CALLBACK, scope: 'openid email profile', client: {client_id: 'claude-client', name: 'Claude'}};
async function openConsent(page, {stay = true} = {}) {
  await page.goto(`${appOrigin}/app/oauth-consent/?authorization_id=${AUTH_ID}`);
  await signInWithSession(page, user.email);
  if (stay) await expect(page).toHaveURL(/\/app\/oauth-consent\/\?authorization_id=/, {timeout: 15000});
}

// 요청 4189번 곁가지: 쓰기도 되는 계정에 '읽기만 해요'라고 하지 않는다. 서버 허용 표(mcp_write)와 쓰기 스위치 값 그대로 말한다.
for (const [name, opt, lead, send] of [
  ['쓰기 켜짐', {features: ['mcp_write', 'tg_send'], row: {...ROW, write_enabled: true}}, '읽고, 내가 대화에서 시킨 것을 써요', true],
  ['쓰기 꺼짐', {features: ['mcp_write'], row: {...ROW, write_enabled: false}}, '지금은 쓰기가 꺼져 있고', false],
  ['확인 못 함', {features: {message: 'no'}}, '켜 두었으면 내가 대화에서 시킨 것도 써요', true],
]) test(`동의 화면: 실제 권한대로 말한다 — ${name} (412px)`, async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  const state = await boot(page, {details: DETAILS, ...opt});
  await openConsent(page);
  await expect(page.locator('[data-mc="approve"]')).toHaveText('허락');
  await expect(page.locator('.mc-lead')).toContainText(lead);
  await expect(page.locator('.mc-lead')).not.toContainText('읽기만');
  await expect(page.locator('.mc-card')).not.toContainText('쓰기·삭제·보내기는 할 수 없어요');
  await expect(page.locator('.mc-row')).toHaveCount(5);
  await expect(page.locator('.mc-row').nth(2)).toContainText('삭제는 휴지통으로');
  if (send) await expect(page.locator('.mc-row').nth(2)).toContainText('텔레그램 보내기는 미리 보기를 보고'); else await expect(page.locator('.mc-row').nth(2)).not.toContainText('텔레그램');
  await expect(page.locator('.mc-row').nth(4)).toContainText('claude.ai');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(state.consents).toEqual([]);
  expect(state.errors).toEqual([]);
});

for (const width of [412, 884, 1280]) test(`동의 화면: 읽기만·볼 수 있는 것·볼 수 없는 것·되돌아갈 곳 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {details: DETAILS});
  await openConsent(page);
  await expect(page.locator('[data-mc="approve"]')).toHaveText('허락', {timeout: 15000});
  await expect(page.locator('[data-mc="deny"]')).toHaveText('거절');
  await expect(page.locator('.mc-lead')).toContainText('읽기만');
  await expect(page.locator('.mc-row')).toHaveCount(3);
  await expect(page.locator('.mc-row').nth(2)).toContainText('claude.ai');
  // 3판(설계 15절): 켠 영역만 보인다는 것을 허락 전에 보여 준다.
  await expect(page.locator('.mc-row').nth(0)).toContainText('설정에서 켠 영역(');
  await expect(page.locator('.mc-row').nth(0)).toContainText('가족 방');
  await expect(page.locator('.mc-row').nth(1)).toContainText('꺼 둔 영역');
  await expect(page.locator('.mc-note').first()).toContainText('켜야 읽기가 시작돼요');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({path: `${SHOTS}/consent-${width}.png`});
  expect(state.consents).toEqual([]);
  expect(state.errors).toEqual([]);
});

// 저장한 글(요청 #4994, 설계 docs/design/mcp-claude-read.md 18절): 칸 area_reading이 설정 행에 있으면 마지막 줄 '저장한 글'(기본 켬), 끄면 그 칸만 저장.
test('칸: 설정 행에 area_reading이 있으면 마지막 줄 저장한 글(기본 켬), 끄면 area_reading만 저장', async ({page}) => {
  const state = await boot(page, {row: {...ROW, area_reading: true}, features: ['telegram']});
  await openProfile(page);
  const p = panel(page);
  await expect(p.locator('[data-mr-enabled]')).toBeVisible({timeout: 15000});
  expect(await p.locator('[data-mr-area]').evaluateAll(list => list.map(i => i.getAttribute('data-mr-area')))).toEqual(['diary', 'calls', 'recordings', 'basket', 'family', 'telegram', 'reading']);
  const rd = p.locator('[data-mr-area="reading"]');
  await expect(rd).toBeChecked();
  await expect(p.locator('.sl-row:has([data-mr-area="reading"])')).toContainText('저장한 글');
  await rd.uncheck();
  await expect.poll(() => state.patches.length).toBe(1);
  expect(state.patches).toEqual([{area_reading: false}]);
  await expect(rd).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(state.errors).toEqual([]);
});

// 폭마다(PC 1280, 폰 412·360·344): '저장한 글' 줄이 마지막 줄로 보이고, 글자·스위치가 칸 밖으로 나가지 않으며, 가로 넘침이 없고, 스위치가 그 폭에서도 눌린다.
for (const width of [1280, 412, 360, 344]) {
  test(`칸: 저장한 글 줄 — 폭 ${width}에서 보이고 넘치지 않고 눌린다`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    const state = await boot(page, {row: {...ROW, area_reading: true}, features: ['telegram']});
    await openProfile(page);
    const p = panel(page);
    await expect(p.locator('[data-mr-enabled]')).toBeVisible({timeout: 15000});
    const row = p.locator('.sl-row:has([data-mr-area="reading"])');
    // 이번 달 읽은 수가 뒤에 오면 칸을 한 번 새로 그린다 — 그 순간 잡은 줄이 떨어져 나가면 새 줄로 다시 간다.
    await expect(() => row.scrollIntoViewIfNeeded({timeout: 1000})).toPass();
    await expect(row).toBeVisible();
    await expect(row).toContainText('저장한 글');
    await expect(row).toContainText('받아 둔 본문·내 밑줄·댓글');
    expect(await p.locator('[data-mr-area]').evaluateAll(list => list.at(-1).getAttribute('data-mr-area'))).toBe('reading');
    // 줄과 그 안의 스위치가 칸(panel) 좌우 안에 있고, 다른 영역 줄과 높이·왼쪽 자리가 같다(새 모양을 만들지 않음).
    const box = await row.evaluate(el => {
      const r = el.getBoundingClientRect(), host = el.closest('#psMcpReadPanel').getBoundingClientRect();
      const sw = el.querySelector('[data-mr-area="reading"]').getBoundingClientRect();
      const other = el.parentElement.querySelector('.sl-row:has([data-mr-area="basket"])').getBoundingClientRect();
      return {left: r.left - host.left, right: host.right - r.right, swRight: r.right - sw.right, swLeft: sw.left - r.left,
        sameLeft: Math.abs(r.left - other.left) < 1, sameWidth: Math.abs(r.width - other.width) < 1, sameHeight: Math.abs(r.height - other.height) < 1,
        clipped: el.scrollWidth > el.clientWidth + 1};
    });
    expect(box.left).toBeGreaterThanOrEqual(-0.5);
    expect(box.right).toBeGreaterThanOrEqual(-0.5);
    expect(box.swRight).toBeGreaterThanOrEqual(-0.5);
    expect(box.swLeft).toBeGreaterThanOrEqual(0);
    expect([box.sameLeft, box.sameWidth, box.sameHeight, box.clipped]).toEqual([true, true, true, false]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await row.screenshot({path: `test-results/mcp-reading-row-${width}.png`});
    const rd = p.locator('[data-mr-area="reading"]');
    await expect(rd).toBeChecked();
    await rd.uncheck();
    await expect.poll(() => state.patches.length).toBe(1);
    expect(state.patches).toEqual([{area_reading: false}]);
    await expect(rd).not.toBeChecked();
    expect(state.errors).toEqual([]);
  });
}

test('칸: DB에 area_reading 칸이 아직 없어도 연결 칸은 그대로 뜨고 저장한 글 줄만 없다', async ({page}) => {
  const state = await boot(page, {noReadingColumn: true});
  await openProfile(page);
  const p = panel(page);
  await expect(p.locator('[data-mr-enabled]')).toBeVisible({timeout: 15000});
  expect(await p.locator('[data-mr-area]').evaluateAll(list => list.map(i => i.getAttribute('data-mr-area')))).toEqual(['diary', 'calls', 'recordings', 'basket', 'family']);
  await p.locator('[data-mr-area="calls"]').uncheck();
  await expect.poll(() => state.patches.length).toBe(1);
  expect(state.patches).toEqual([{area_calls: false}]);
  expect(state.errors).toEqual([]);
});

// TG-수집함찾기 ⑥(docs/design/telegram-archive-search.md 6절, 요청 #3657): 운영자 기능 telegram이 있는 계정만 '텔레그램 수집함' 줄(기본 켬).
test('칸: 기능 telegram이 있으면 처음 보일 때부터 여섯째 줄 텔레그램 수집함(기본 켬), 끄면 area_telegram만 저장', async ({page}) => {
  const state = await boot(page, {features: ['telegram']});
  await openProfile(page);
  const p = panel(page);
  const areas = p.locator('[data-mr-area]');
  await expect(p.locator('[data-mr-enabled]')).toBeVisible({timeout: 15000});
  expect(await areas.evaluateAll(list => list.map(i => i.getAttribute('data-mr-area')))).toEqual(['diary', 'calls', 'recordings', 'basket', 'family', 'telegram']);
  const tg = p.locator('[data-mr-area="telegram"]');
  await expect(tg).toBeChecked();
  await expect(p.locator('.sl-row:has([data-mr-area="telegram"])')).toContainText('텔레그램 수집함');
  await tg.uncheck();
  await expect.poll(() => state.patches.length).toBe(1);
  expect(state.patches).toEqual([{area_telegram: false}]);
  await expect(tg).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(state.errors).toEqual([]);
});

test('동의 화면: [허락]은 approve 하나 보내고 claude.ai 되돌아올 주소로 간다', async ({page}) => {
  const state = await boot(page, {details: DETAILS});
  await openConsent(page);
  await page.locator('[data-mc="approve"]').click();
  await page.waitForURL(/^https:\/\/claude\.ai\/api\/mcp\/auth_callback\?code=fake-code/);
  expect(state.consents).toEqual([{action: 'approve'}]);
});

test('동의 화면: Supabase가 claude.ai 아닌 주소를 주면 따라가지 않는다', async ({page}) => {
  const state = await boot(page, {details: DETAILS, consent: {redirect_url: 'https://evil.example/cb?code=x'}});
  await openConsent(page);
  await page.locator('[data-mc="deny"]').click();
  await expect(page.locator('.mc-status.is-error')).toHaveText(/claude\.ai가 아니에요/);
  expect(page.url()).toContain('/app/oauth-consent/');
  expect(state.consents).toEqual([{action: 'deny'}]);
});

for (const [name, opts, text] of [
  ['되돌아갈 곳이 claude.ai가 아님', {details: {...DETAILS, redirect_uri: 'https://evil.example/cb'}}, /claude\.ai가 아니에요/],
  ['등록된 Claude가 아님', {details: {...DETAILS, client: {client_id: 'x', name: 'Other App'}}}, /등록된 Claude 연결이 아니에요/],
  ['설정 행 없음', {details: DETAILS, row: null}, /쓰지 않아요/],
]) test(`동의 화면: ${name} → 버튼 없이 거절 글`, async ({page}) => {
  const state = await boot(page, opts);
  await openConsent(page);
  await expect(page.locator('.mc-status.is-error')).toHaveText(text, {timeout: 15000});
  await expect(page.locator('[data-mc]')).toHaveCount(0);
  expect(state.consents).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('동의 화면: 이미 허락한 연결이면 받은 claude.ai 주소로 바로 간다', async ({page}) => {
  await boot(page, {details: {redirect_url: `${CALLBACK}?code=again`}});
  await openConsent(page, {stay: false});
  await page.waitForURL(/^https:\/\/claude\.ai\/api\/mcp\/auth_callback\?code=again/);
});

test('쓰기 칸: 허용 표에 mcp_write가 없으면 없음(쓰기 기록도 읽지 않음)', async ({page}) => {
  const state = await boot(page, {row: {...ROW, write_enabled: false}});
  await openProfile(page);
  const p = panel(page);
  await expect(p.locator('[data-mr-enabled]')).toBeVisible({timeout: 15000});
  await expect(p.locator('[data-mw-enabled]')).toHaveCount(0);
  await expect(p).not.toContainText('최근 Claude가 수정한 것');
  expect(state.writeReads).toBe(0);
  expect(state.errors).toEqual([]);
});

for (const width of [412, 1280]) test(`쓰기 칸: 스위치는 write_enabled만, 최근 고친 것 줄, 되돌리기는 RPC 하나 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {row: {...ROW, enabled: true, write_enabled: false}, features: ['calls', 'mcp_write']});
  await openProfile(page);
  const p = panel(page);
  const sw = p.locator('[data-mw-enabled]');
  // 화면 열 때 한 번에 그린다: 연결 스위치가 보이는 순간 쓰기 스위치도 이미 있다.
  await expect(p.locator('[data-mr-enabled]')).toBeVisible({timeout: 15000});
  expect(await sw.count()).toBe(1);
  await expect(sw).toBeVisible();
  await expect(sw).not.toBeChecked();
  await expect(p.locator('.sl-group-title', {hasText: '쓰기'})).toBeVisible();
  await sw.check();
  await expect.poll(() => state.patches.length).toBe(1);
  expect(state.patches).toEqual([{write_enabled: true}]);
  await expect(sw).toBeChecked();
  await p.locator('[data-mw-log] > summary').click();
  const rows = p.locator('[data-mw-log] .mr-log li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('노트 수정');
  await expect(rows.first()).toContainText('120→1,400자');
  await expect(rows.nth(1)).toContainText('되돌림');
  await expect(rows.nth(1).locator('[data-mw-undo]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await p.locator('[data-mw-log]').scrollIntoViewIfNeeded();
  await p.screenshot({path: `docs/design/screens/mcp-claude-write/settings-write-${width}.png`});
  await p.locator('[data-mw-undo="w1"]').click();
  await page.locator('.kptu-ask-actions button', {hasText: '되돌리기'}).click();
  await expect.poll(() => state.undos.length).toBe(1);
  expect(state.undos).toEqual([{p_log_id: 'w1'}]);
  await expect.poll(() => state.writeReads).toBeGreaterThan(1);
  expect(state.patches).toEqual([{write_enabled: true}]);
  expect(state.errors).toEqual([]);
});

test('쓰기 칸: 그 뒤에 바뀌어 되돌리기가 거절되면 일상어 한 줄', async ({page}) => {
  const state = await boot(page, {row: {...ROW, write_enabled: true}, features: ['mcp_write'], undo: 'CHANGED'});
  await openProfile(page);
  const p = panel(page);
  await expect(p.locator('[data-mw-enabled]')).toBeChecked({timeout: 15000});
  await p.locator('[data-mw-log] > summary').click();
  await p.locator('[data-mw-undo="w1"]').click();
  await page.locator('.kptu-ask-actions button', {hasText: '되돌리기'}).click();
  await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText('그 뒤에 또 바뀌어서 되돌리지 않았어요.');
  expect(state.undos).toEqual([{p_log_id: 'w1'}]);
  expect(state.errors).toEqual([]);
});

test('쓰기 칸(MCX 열기): 원장 대체 줄은 이름이 보이고, 되돌리기는 새 되돌리기 RPC 하나만(글자 수 없는 통화 줄은 빈칸)', async ({page}) => {
  const writes = [
    {id: 'x1', called_at: '2026-12-12T01:20:00Z', kind: 'ledger', action: 'supersede', chars_before: 40, chars_after: 52, undone_at: null},
    {id: 'x2', called_at: '2026-12-12T01:10:00Z', kind: 'call', action: 'edit', chars_before: null, chars_after: null, undone_at: null},
  ];
  const state = await boot(page, {row: {...ROW, write_enabled: true}, features: ['mcp_write'], writes});
  await openProfile(page);
  const p = panel(page);
  await expect(p.locator('[data-mw-enabled]')).toBeChecked({timeout: 15000});
  await p.locator('[data-mw-log] > summary').click();
  const rows = p.locator('[data-mw-log] .mr-log li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('원장 대체');
  await expect(rows.nth(1)).toContainText('통화 수정');
  await expect(rows.nth(1)).not.toContainText('0자');
  // 글자 수가 없는 줄은 날짜 뒤 가운뎃점만 남지 않는다(검증 발견)
  expect((await rows.nth(1).innerText()).replace(/\s+/g, ' ')).not.toMatch(/·\s*(되돌리기|되돌림)?\s*$/);
  await p.locator('[data-mw-undo="x1"]').click();
  await expect(page.locator('.kptu-ask')).toContainText('원장은 삭제하지 않아요');
  await page.locator('.kptu-ask-actions button', {hasText: '되돌리기'}).click();
  await expect.poll(() => state.undos.length).toBe(1);
  expect(state.undos).toEqual([{ext: {p_log_id: 'x1'}}]);
  expect(state.errors).toEqual([]);
});

// UI-반복단추줄이기(2026-11-28 14:03 사용자 캡처 '최근 Claude가 수정한 것 없음 ⌄' → 펼치면 '없음'이 칸 밖 왼쪽에 한 번 더):
// 비어 있으면 펼치기 없이 '이름 · 없음' 한 줄. '최근 읽은 기록'도 같은 모양. 장 제목은 'AI 연결'(2026-12-29, 다른 AI 연결이 같은 장에 들어옴).
for (const width of [412, 1280]) test(`빈 기록: '최근 Claude가 수정한 것'·'최근 읽은 기록'은 펼치기 없이 '없음' 한 번 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {row: {...ROW, enabled: true, write_enabled: true}, features: ['mcp_write'], writes: [], logs: []});
  await openProfile(page);
  const p = panel(page);
  await expect(page.locator('#settingsView [data-ps-page="mcp"] .sl-page-title')).toHaveText('AI 연결');
  await expect(p.locator('[data-mr-enabled]')).toHaveAttribute('aria-label', 'Claude 연결 켜기', {timeout: 15000});
  for (const [key, label] of [['data-mw-log', '최근 Claude가 수정한 것'], ['data-mr-log', '최근 읽은 기록']]) {
    const row = p.locator(`[${key}]`);
    await expect(row).toHaveCount(1);
    await expect(row.locator('.sl-label')).toHaveText(label);
    await expect(row.locator('.sl-sum')).toHaveText('없음');
    await expect(row.locator('summary, details, .sl-chev, [data-wait-empty]')).toHaveCount(0);
    expect(await row.evaluate(el => el.tagName)).toBe('DIV');
  }
  // '없음'은 줄 요약 두 곳뿐(빈 목록 글자가 따로 나오지 않는다).
  await expect(p.locator('[data-wait-empty]')).toHaveCount(0);
  await expect(p.getByText('없음', {exact: true})).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await p.screenshot({path: `test-results/mcp-empty-${width}.png`});
  expect(state.errors).toEqual([]);
});

test('쓰기 칸 ③: 첨부 줄은 파일 수·크기, 되돌리기는 첨부 삭제 길 → 되돌림 표시 순서', async ({page}) => {
  const NOTE_ID = '70000000-0000-4000-8000-000000000001';
  const writes = [
    {id: 'a1', called_at: '2026-11-28T02:20:00Z', kind: 'note', action: 'attach', chars_before: null, chars_after: null, undone_at: null,
      target_id: NOTE_ID, files: [{drive_file_id: 'copy-1', mime_type: 'application/pdf', size_bytes: 2097152}], file_bytes: 2097152},
    {id: 'a2', called_at: '2026-11-28T02:10:00Z', kind: 'update', action: 'attach', chars_before: 1000000, chars_after: 1000000, undone_at: null,
      target_id: NOTE_ID, files: null, file_bytes: null},
  ];
  const state = await boot(page, {row: {...ROW, write_enabled: true}, features: ['mcp_write'], writes});
  await openProfile(page);
  const p = panel(page);
  await expect(p.locator('[data-mw-enabled]')).toBeChecked({timeout: 15000});
  await p.locator('[data-mw-log] > summary').click();
  const rows = p.locator('[data-mw-log] .mr-log li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('노트 파일 첨부');
  await expect(rows.first()).toContainText('1개 · 2.0 MB');
  await expect(rows.nth(1)).toContainText('잊지 말기 파일 첨부');
  await expect(rows.nth(1)).toContainText('첨부 못 함');
  await expect(rows.nth(1).locator('[data-mw-undo]')).toHaveCount(0);
  await p.locator('[data-mw-undo="a1"]').click();
  await expect(page.locator('.kptu-ask')).toContainText('Drive 휴지통');
  await page.locator('.kptu-ask-actions button', {hasText: '되돌리기'}).click();
  await expect.poll(() => state.undos.length).toBe(2);
  expect(state.undos).toEqual([
    {trash: {action: 'trash-file', target: 'note', id: NOTE_ID, drive_file_id: 'copy-1'}},
    {attach: {p_log_id: 'a1'}},
  ]);
  expect(state.errors).toEqual([]);
});

test('업무 자료에 바로 올린 줄(설계 15절): 되돌리기는 휴지통 안내 뒤 새 되돌리기 RPC 하나만(노트 첨부 떼기 길을 부르지 않음), 못 올린 줄은 되돌리기 없음', async ({page}) => {
  const base = {kind: 'document', action: 'attach', chars_before: null, chars_after: null, undone_at: null};
  const writes = [
    {...base, id: 'd1', called_at: '2026-12-29T02:20:00Z', target_id: '70000000-0000-4000-8000-000000000002', files: [{drive_file_id: 'copy-1', mime_type: 'application/pdf', size_bytes: 2097152}], file_bytes: 2097152},
    {...base, id: 'd2', called_at: '2026-12-29T02:10:00Z', target_id: null, files: null, file_bytes: null},
  ];
  const state = await boot(page, {row: {...ROW, write_enabled: true}, features: ['mcp_write'], writes});
  await openProfile(page);
  const p = panel(page);
  await expect(p.locator('[data-mw-enabled]')).toBeChecked();
  await p.locator('[data-mw-log] > summary').click();
  const rows = p.locator('[data-mw-log] .mr-log li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('업무 자료 올림');
  await expect(rows.first()).toContainText('1개 · 2.0 MB');
  await expect(rows.nth(1).locator('[data-mw-undo]')).toHaveCount(0);
  await p.locator('[data-mw-undo="d1"]').click();
  await expect(page.locator('.kptu-ask')).toContainText('휴지통에서 되살릴 수 있어요');
  await page.locator('.kptu-ask-actions button', {hasText: '되돌리기'}).click();
  await expect.poll(() => state.undos.length).toBe(1);
  expect(state.undos).toEqual([{ext: {p_log_id: 'd1'}}]);
  expect(state.errors).toEqual([]);
});

test('식사·식물 기록을 올린 줄(설계 16절): 이름과 사진 수가 보이고, 되돌리기는 새 되돌리기 RPC 하나와 뗀 일기 사진 정리만', async ({page}) => {
  const base = {action: 'attach', chars_before: null, chars_after: null, undone_at: null, target_id: '70000000-0000-4000-8000-000000000003'};
  const photo = id => ({drive_file_id: id, mime_type: 'image/jpeg', size_bytes: 204800});
  const writes = [
    {...base, id: 'm1', kind: 'habit', called_at: '2026-12-29T02:30:00Z', files: [photo('p1'), photo('p2')], file_bytes: 409600},
    {...base, id: 'm2', kind: 'habit', called_at: '2026-12-29T02:20:00Z', files: [], file_bytes: null},
    {...base, id: 'g1', kind: 'plant_record', called_at: '2026-12-29T02:10:00Z', files: [photo('p3')], file_bytes: 204800},
    {...base, id: 'o1', kind: 'outfit', called_at: '2026-12-29T02:05:00Z', files: [photo('p4')], file_bytes: 204800},
    {...base, id: 'g2', kind: 'plant_record', called_at: '2026-12-29T02:00:00Z', files: null, file_bytes: null, target_id: null},
  ];
  const state = await boot(page, {row: {...ROW, write_enabled: true}, features: ['mcp_write'], writes, undoExt: {photos: ['p1', 'p2']}});
  await openProfile(page);
  const p = panel(page);
  await p.locator('[data-mw-log] > summary').click();
  const rows = p.locator('[data-mw-log] .mr-log li');
  await expect(rows).toHaveCount(5);
  for (const [i, words] of [['식사 기록 올림', '사진 2장 · 400 KB'], ['식사 기록 올림', '사진 없음'], ['식물 기록 올림', '사진 1장 · 200 KB'], ['입은 옷 사진 올림', '사진 1장 · 200 KB'], ['식물 기록 올림', '저장 못 함']].entries()) for (const word of words) await expect(rows.nth(i)).toContainText(word);
  await expect(rows.nth(4).locator('[data-mw-undo]')).toHaveCount(0);
  await p.locator('[data-mw-undo="m1"]').click();
  await expect(page.locator('.kptu-ask')).toContainText('Claude가 올린 식사 기록을 되돌릴까요?');
  await page.locator('.kptu-ask-actions button', {hasText: '되돌리기'}).click();
  await expect(rows.nth(0)).toContainText('되돌림');
  await expect(rows.nth(0).locator('[data-mw-undo]')).toHaveCount(0);
  await expect.poll(() => state.undos).toEqual([{ext: {p_log_id: 'm1'}}, {prune: ['p1', 'p2']}]);
  await expect(p.locator('[data-mw-undo="g1"]')).toBeEnabled();
  await p.locator('[data-mw-undo="g1"]').click();
  await expect(page.locator('.kptu-ask')).toContainText('식물 기록을 되돌릴까요?');
  await page.locator('.kptu-ask-actions button', {hasText: '되돌리기'}).click();
  await expect(rows.nth(2)).toContainText('되돌림');
  expect(state.undos.at(-1)).toEqual({ext: {p_log_id: 'g1'}});
  // 입은 옷 사진(설계 19절): 같은 되돌리기 RPC 하나뿐(사진은 휴지통에 간 기록에 남아 따로 치우지 않는다).
  await p.locator('[data-mw-undo="o1"]').click();
  await expect(page.locator('.kptu-ask')).toContainText('Claude가 올린 입은 옷 사진을 되돌릴까요?');
  await page.locator('.kptu-ask-actions button', {hasText: '되돌리기'}).click();
  await expect(rows.nth(3)).toContainText('되돌림');
  expect(state.undos.slice(3)).toEqual([{ext: {p_log_id: 'o1'}}]);
  expect(state.errors).toEqual([]);
});
