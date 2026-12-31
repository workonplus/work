// MCP-다른AI(설계 docs/design/mcp-other-ai.md 3·4절, 요청 #5427): 설정 'AI 연결' 장의 다른 AI 묶음(ChatGPT·Gemini)과 동의 화면.
// - 연결 표의 일반 줄(Claude 줄 말고)마다 묶음 하나. 받은 뒤 한 번에 그리고 줄 수가 바뀌지 않는다. 줄이 없으면 그 자리는 비어 있고 Claude 칸은 전과 같다.
// - 켜기·읽을 영역·쓰기·이 연결 끊기는 그 줄 하나만 고친다(작업공간 + 클라이언트 id를 둘 다 건 주소). 다른 연결 줄·Claude 설정은 건드리지 않는다.
// - 기록은 연결마다 따로 읽고, Claude 칸의 기록에서는 다른 AI 연결 줄을 뺀다. 되돌리기는 Claude 칸과 같은 서버 길.
// - 동의 화면: 등록된 줄과 client_id·되돌아갈 곳이 글자 하나까지 같을 때만 [허락]이 있고, 허락 뒤에도 등록된 주소로만 간다. 등록 안 된 클라이언트는 거절.
// 네트워크 없음(지어낸 서버·지어낸 연결). 화면 판정은 편의이고 실제 차단은 DB 문지기다(tests/auth-handoff/mcp-other-ai-rows-db.test.mjs).
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { signInWithSession } from './helpers/session-login.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co/**';
const SHOTS = 'docs/design/screens/mcp-other-ai';
const user = {id: 'aic-user', email: 'aic@example.org'}, workspace = {id: 'aic-workspace', name: 'QA', slug: 'qa'};
const AUTH_ID = 'auth-0123456789abcdef';
const GPT_BACK = 'https://gasang-ai.example/connector/back', GEM_BACK = 'https://gasang-gem.example/r/one';
const AREAS = {area_diary: true, area_calls: true, area_recordings: true, area_basket: true, area_family: true, area_telegram: true, area_reading: true};
const GPT = {workspace_id: workspace.id, client_id: 'cid-gpt', client_key: 'chatgpt', name: 'ChatGPT', redirect_uri: GPT_BACK, kind: 'general', enabled: false, write_on: false, revoked_before: null, ...AREAS};
const GEM = {workspace_id: workspace.id, client_id: 'cid-gem', client_key: 'gemini', name: 'Gemini', redirect_uri: GEM_BACK, kind: 'general', enabled: true, write_on: false, revoked_before: null, ...AREAS};
// 이 PC에서 도는 Codex(설계 10절): 되돌아올 곳은 이 PC 안의 정한 주소 하나. 꺼진 채로 생긴다.
const COD_BACK = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA';
const COD = {workspace_id: workspace.id, client_id: 'cid-cod', client_key: 'codex', name: 'Codex', redirect_uri: COD_BACK, kind: 'general', enabled: false, write_on: false, revoked_before: null, ...AREAS};
const SETTINGS = {workspace_id: workspace.id, enabled: true, revoked_before: null, area_diary: true, area_calls: true, area_recordings: true, area_basket: true, area_family: true, write_enabled: false};
const READS = {
  chatgpt: [{called_at: '2026-12-29T01:12:00Z', tool: 'ledger_search', status: 'ok', result_count: 4}],
  gemini: [{called_at: '2026-12-29T02:12:00Z', tool: 'web2_notes_search', status: 'ok', result_count: 2}, {called_at: '2026-12-29T02:10:00Z', tool: 'web2_org_status', status: 'limited', result_count: 0}],
};
const WRITES = {chatgpt: [{id: 'gw1', called_at: '2026-12-29T03:20:00Z', kind: 'note', action: 'edit', chars_before: 10, chars_after: 40, undone_at: null}], gemini: []};

async function boot(page, {rows = [GPT, GEM], features = ['mcp_write'], details = null, consent = null, settings = SETTINGS, hold = null, owner = true} = {}) {
  const state = {settings: settings && {...settings}, patches: [], settingsPatches: [], logQueries: [], writeQueries: [], consents: [], undos: [], errors: [], local: [], rows: rows.map(r => ({...r}))};
  page.on('pageerror', e => state.errors.push(e.message));
  for (const host of ['https://gasang-ai.example/**', 'https://gasang-gem.example/**', 'https://claude.ai/**'])
    await page.route(host, route => route.fulfill({status: 200, contentType: 'text/html', body: '<title>back</title>'}));
  // 이 PC 안 주소는 진짜로 열지 않고 어디로 가려 했는지만 적는다(시험 서버와 같은 127.0.0.1이라 포트까지 본다).
  await page.route(u => u.hostname === '127.0.0.1' && u.port === '55437', route => { state.local.push(route.request().url()); return route.fulfill({status: 200, contentType: 'text/html', body: '<title>codex</title>'}); });
  await page.route(SB, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method(), q = url.searchParams;
    let data = [], status = 200;
    if (path === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/rest/v1/rpc/app_my_features') data = features;
    else if (path === '/rest/v1/app_mcp_clients') {
      if (method === 'PATCH') {
        const body = JSON.parse(req.postData() || '{}');
        await hold?.();
        const hit = state.rows.find(r => q.get('workspace_id') === `eq.${r.workspace_id}` && q.get('client_id') === `eq.${r.client_id}`);
        state.patches.push({client: q.get('client_id'), workspace: q.get('workspace_id'), body});
        if (hit) { Object.assign(hit, body); data = [hit]; }
      } else if (method !== 'GET') { status = 403; data = {message: 'permission denied'}; }
      else data = q.get('kind') === 'eq.general' && q.get('client_key') === 'neq.claude' ? state.rows : [];
    }
    else if (path === '/rest/v1/app_mcp_settings') {
      if (method === 'PATCH') {
        const body = JSON.parse(req.postData() || '{}');
        state.settingsPatches.push(body);
        await hold?.();
        Object.assign(state.settings, body); data = [state.settings];
        // 서버 트리거: 모두 끊은 때를 연결 줄마다 옮긴다(20261217180000).
        if (body.revoked_before) for (const r of state.rows) r.revoked_before = body.revoked_before;
      }
      else if ((q.get('select') || '').includes('allowed_client_id')) { status = 403; data = {message: 'permission denied'}; }
      else data = state.settings ? [state.settings] : [];
    }
    else if (path === '/rest/v1/app_mcp_read_log') {
      const key = q.get('client_key') || '';
      state.logQueries.push(key);
      const list = key.startsWith('eq.') ? READS[key.slice(3)] || [] : [{called_at: '2026-12-29T00:10:00Z', tool: 'web2_org_status', status: 'ok', result_count: 1}];
      data = q.get('select') === 'id' ? list.map((_, i) => ({id: key + i})) : list;
    }
    else if (path === '/rest/v1/app_mcp_write_log') {
      const key = q.get('client_key') || '';
      state.writeQueries.push(key);
      data = key.startsWith('eq.') ? WRITES[key.slice(3)] || [] : [];
    }
    else if (path === '/rest/v1/rpc/app_mcp_write_undo') { state.undos.push(JSON.parse(req.postData() || '{}')); data = {ok: true}; }
    else if (path === '/rest/v1/app_workspace_members') data = owner ? [{workspace_id: workspace.id, user_id: user.id, role: 'owner'}] : [];
    else if (path === '/rest/v1/app_workspaces') data = [workspace];
    else if (path === '/rest/v1/app_profiles') data = [{user_id: user.id, display_name: 'QA'}];
    else if (path === `/auth/v1/oauth/authorizations/${AUTH_ID}` && method === 'GET') data = details;
    else if (path === `/auth/v1/oauth/authorizations/${AUTH_ID}/consent` && method === 'POST') { state.consents.push(JSON.parse(req.postData() || '{}')); data = consent || {redirect_url: `${GPT_BACK}?code=fake-code&state=s`}; }
    else if (path.startsWith('/functions/')) data = {connected: false, enabled: false, tasks: [], events: [], calendars: [], ok: false};
    return route.fulfill({status, contentType: 'application/json', body: JSON.stringify(data)});
  });
  return state;
}
async function openPage(page) {
  await page.goto(appOrigin + '/app/login/?return=' + encodeURIComponent(appOrigin + '/app/?view=settings'));
  await signInWithSession(page, user.email);
  await expect(page.locator('#settingsView')).toBeVisible();
  await page.locator('#settingsView [data-st-root] [data-ps-open="mcp"]').click();
  await expect(page.locator('#settingsView [data-ps-page="mcp"]')).toBeVisible();
}
const panel = page => page.locator('#psAiClientsPanel');
const group = (page, key) => panel(page).locator(`[data-ac-client="${key}"]`);
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const width of [412, 1280]) test(`AI 연결 장: Claude 칸 아래에 ChatGPT·Gemini 묶음, 받은 뒤 줄 수 그대로, 넘치지 않음 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page);
  await openPage(page);
  await expect(page.locator('#settingsView [data-ps-page="mcp"] .sl-page-title')).toHaveText('AI 연결');
  // Claude 칸은 전과 같은 자리·같은 스위치.
  await expect(page.locator('#psMcpReadPanel [data-mr-enabled]')).toBeChecked();
  await expect(panel(page).locator('[data-ac-client]')).toHaveCount(2);
  const gpt = group(page, 'chatgpt'), gem = group(page, 'gemini');
  // 새 연결은 꺼진 채, 쓰기도 꺼진 채.
  await expect(gpt.locator('[data-ac-enabled]')).not.toBeChecked();
  await expect(gpt.locator('[data-ac-enabled]')).toHaveAttribute('aria-label', 'ChatGPT 연결 켜기');
  await expect(gpt.locator('[data-ac-write]')).not.toBeChecked();
  await expect(gem.locator('[data-ac-enabled]')).toBeChecked();
  await expect(gpt.locator('.sl-note')).toContainText('ChatGPT를 만든 회사로 나가요');
  await expect(gpt.locator('[data-ac-area]')).toHaveCount(6); // 텔레그램 수집함 스위치는 없다(요청 #5420)
  // 기록은 연결마다 따로: 횟수·줄 수가 서로 다르다.
  await expect(gpt.locator('[data-ac-month]')).toHaveText('1번');
  await expect(gem.locator('[data-ac-month]')).toHaveText('2번');
  await expect(gem.locator('[data-ac-log] .mr-log li')).toHaveCount(2);
  const rowsBefore = await panel(page).locator('.sl-row, .sl-fold').count();
  expect(await fits(page)).toBe(true);
  await gpt.scrollIntoViewIfNeeded();
  await page.screenshot({path: `${SHOTS}/settings-${width}.png`, fullPage: true});
  // Claude 칸의 기록 읽기에는 다른 AI 연결을 뺀 조건이, 다른 AI 묶음의 읽기에는 그 연결 하나만 고르는 조건이 붙는다.
  expect(state.logQueries.filter(k => k === 'not.in.(chatgpt,gemini)').length).toBe(2);
  expect(new Set(state.logQueries.filter(k => k.startsWith('eq.')))).toEqual(new Set(['eq.chatgpt', 'eq.gemini']));
  expect(new Set(state.writeQueries.filter(k => k.startsWith('eq.')))).toEqual(new Set(['eq.chatgpt', 'eq.gemini']));
  // 켜기 → 그 줄 하나만(작업공간 + 클라이언트 id), 그 칸 하나만.
  await gpt.locator('[data-ac-enabled]').check();
  await expect(gpt.locator('[data-ac-enabled]')).toBeChecked();
  await gpt.locator('[data-ac-area="family"]').uncheck();
  await gpt.locator('[data-ac-write]').check();
  await expect(gpt.locator('[data-ac-write]')).toBeChecked();
  expect(state.patches).toEqual([
    {client: 'eq.cid-gpt', workspace: `eq.${workspace.id}`, body: {enabled: true}},
    {client: 'eq.cid-gpt', workspace: `eq.${workspace.id}`, body: {area_family: false}},
    {client: 'eq.cid-gpt', workspace: `eq.${workspace.id}`, body: {write_on: true}},
  ]);
  // Gemini 줄·Claude 설정은 그대로, 줄 수도 그대로.
  await expect(gem.locator('[data-ac-area="family"]')).toBeChecked();
  await expect(gem.locator('[data-ac-write]')).not.toBeChecked();
  expect(state.settingsPatches).toEqual([]);
  expect(await panel(page).locator('.sl-row, .sl-fold').count()).toBe(rowsBefore);
  expect(state.errors).toEqual([]);
});

test('이 연결 끊기: 확인 뒤 그 줄의 끊은 시각만 저장, 다른 연결·Claude는 그대로', async ({page}) => {
  const state = await boot(page);
  await openPage(page);
  const gem = group(page, 'gemini');
  await gem.locator('[data-ac-revoke]').click();
  const ask = page.locator('.small-ask, [role="alertdialog"], [role="dialog"]').filter({hasText: 'Gemini 연결을 끊을까요?'});
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('다른 AI 연결은 그대로예요');
  expect(state.patches).toEqual([]);
  await ask.getByRole('button', {name: '끊기'}).click();
  await expect(gem.locator('[data-ac-revoke]')).toContainText('마지막으로 끊은 때');
  expect(state.patches.length).toBe(1);
  expect(state.patches[0].client).toBe('eq.cid-gem');
  expect(Object.keys(state.patches[0].body)).toEqual(['revoked_before']);
  expect(Number.isNaN(Date.parse(state.patches[0].body.revoked_before))).toBe(false);
  await expect(group(page, 'chatgpt').locator('[data-ac-revoke]')).not.toContainText('마지막으로 끊은 때');
  expect(state.settingsPatches).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('최근 수정한 것: 그 연결이 쓴 줄만 보이고, 되돌리기는 확인 뒤 Claude 칸과 같은 서버 길로', async ({page}) => {
  const state = await boot(page);
  await openPage(page);
  const gpt = group(page, 'chatgpt');
  await gpt.locator('[data-ac-wlog] summary').click();
  const undo = gpt.locator('[data-ac-undo="gw1"]');
  await expect(undo).toContainText('노트 수정');
  await undo.click();
  const ask = page.locator('.small-ask, [role="alertdialog"], [role="dialog"]').filter({hasText: 'ChatGPT가 한 이 일을 되돌릴까요?'});
  await expect(ask).toBeVisible();
  await ask.getByRole('button', {name: '되돌리기'}).click();
  await expect.poll(() => state.undos).toEqual([{p_log_id: 'gw1'}]);
  await expect(group(page, 'gemini').locator('[data-ac-wlog]')).toContainText('없음');
  expect(state.errors).toEqual([]);
});

test('다른 AI 줄이 없으면 그 자리는 비어 있고 Claude 칸은 전과 같다(기록 조건도 전과 같음)', async ({page}) => {
  const state = await boot(page, {rows: []});
  await openPage(page);
  await expect(page.locator('#psMcpReadPanel [data-mr-enabled]')).toBeChecked();
  await expect(page.locator('#psMcpReadPanel [data-mr-revoke]')).toBeVisible();
  await expect(panel(page).locator('[data-ac-client]')).toHaveCount(0);
  await expect(panel(page)).toBeEmpty();
  expect(state.logQueries.every(k => k === '')).toBe(true);
  expect(state.patches).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('쓰기를 쓰지 않는 계정: 쓰기 스위치·최근 수정한 것이 없고 쓰기 기록도 읽지 않는다', async ({page}) => {
  const state = await boot(page, {features: []});
  await openPage(page);
  const gpt = group(page, 'chatgpt');
  await expect(gpt.locator('[data-ac-enabled]')).toBeVisible();
  await expect(gpt.locator('[data-ac-write]')).toHaveCount(0);
  await expect(gpt.locator('[data-ac-wlog]')).toHaveCount(0);
  expect(state.writeQueries).toEqual([]);
  expect(state.errors).toEqual([]);
});

const sum = page => page.locator('#settingsView [data-st-root] [data-ps-open="mcp"] .sl-sum');
const top = async page => { await page.locator('[data-ps-page="mcp"] [data-ps-back]').click(); await expect(page.locator('#settingsView [data-st-root]')).toBeVisible(); };

for (const width of [412, 1280]) test(`다른 AI 묶음의 쓰기 상자와 최근 읽은 기록 상자 사이도 Claude 칸과 같은 간격 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  await boot(page);
  await openPage(page);
  await expect(panel(page).locator('[data-ac-client]')).toHaveCount(2);
  // 기록까지 다 받아 마지막으로 그린 뒤에 잰다(받을 때마다 묶음을 새로 그려, 그 사이에 재면 떼어진 옛 상자를 잰다).
  await expect(page.locator('#psMcpReadPanel [data-mr-month]')).toHaveText('1번');
  await expect(page.locator('#psMcpReadPanel [data-mw-log]')).toContainText('없음');
  for (const [key, month, wrote] of [['chatgpt', '1번', '1줄'], ['gemini', '2번', '없음']]) {
    await expect(group(page, key).locator('[data-ac-month]')).toHaveText(month);
    await expect(group(page, key).locator('[data-ac-wlog]')).toContainText(wrote);
  }
  const gap = (box, last) => box.locator(last).evaluate(el => { const b = el.closest('.sl-group'); let a = b.previousElementSibling; while (a && !a.matches('.sl-group')) a = a.previousElementSibling; return Math.round(b.getBoundingClientRect().top - a.getBoundingClientRect().bottom); });
  const claude = await gap(page.locator('#psMcpReadPanel'), '[data-mr-revoke]');
  expect(claude).toBeGreaterThan(4);
  for (const key of ['chatgpt', 'gemini']) expect(await gap(group(page, key), '[data-ac-revoke]')).toBe(claude);
  // Claude 칸에도 이름 제목.
  await expect(page.locator('#psMcpReadPanel .sl-group-title')).toHaveText(['Claude', 'Claude · 읽을 영역', 'Claude · 쓰기']);
});

test('첫 화면 AI 연결 줄: 하나라도 켜져 있으면 켜짐과 그 이름, 장에서 바꾸면 바로 따라 바뀐다', async ({page}) => {
  const state = await boot(page, {settings: {...SETTINGS, enabled: false}});
  await openPage(page);
  await expect(group(page, 'gemini').locator('[data-ac-enabled]')).toBeChecked();
  await top(page);
  await expect(sum(page)).toHaveText('Gemini 켜짐');
  await page.locator('#settingsView [data-st-root] [data-ps-open="mcp"]').click();
  await group(page, 'gemini').locator('[data-ac-enabled]').uncheck();
  await expect.poll(() => state.patches.length).toBe(1);
  await expect(group(page, 'chatgpt').locator('[data-ac-enabled]')).toBeEnabled();
  await top(page);
  await expect(sum(page)).toHaveText('꺼짐');
  expect(state.errors).toEqual([]);
});

test('Claude 설정이 없는 작업공간: 다른 AI 연결이 있으면 줄이 나오고 그 묶음으로 들어간다', async ({page}) => {
  const state = await boot(page, {settings: null});
  await openPage(page);
  await expect(page.locator('#psMcpReadPanel')).toBeEmpty();
  await expect(panel(page).locator('[data-ac-client]')).toHaveCount(2);
  await top(page);
  await expect(sum(page)).toHaveText('Gemini 켜짐');
  expect(state.errors).toEqual([]);
});

test('[모든 연결 끊기] 뒤 다른 AI 묶음의 마지막으로 끊은 때도 바로 바뀐다', async ({page}) => {
  const state = await boot(page);
  await openPage(page);
  const all = page.locator('#psMcpReadPanel [data-mr-revoke]');
  await expect(all).toContainText('Claude와 아래 다른 AI 모두');
  await expect(group(page, 'chatgpt').locator('[data-ac-revoke]')).not.toContainText('마지막으로 끊은 때');
  await all.click();
  await page.locator('.kptu-ask-actions button', {hasText: '끊기'}).click();
  for (const key of ['chatgpt', 'gemini']) await expect(group(page, key).locator('[data-ac-revoke]')).toContainText('마지막으로 끊은 때');
  expect(state.patches).toEqual([]);
  expect(state.errors).toEqual([]);
});

for (const [name, at, fail] of [['Claude', '#psMcpReadPanel [data-mr-enabled]', false], ['ChatGPT', '[data-ac-client="chatgpt"] [data-ac-enabled]', false], ['ChatGPT 저장 실패', '[data-ac-client="chatgpt"] [data-ac-enabled]', true]]) test(`저장하는 동안 누른 스위치는 누른 모양 그대로, 키보드 초점도 남는다 (${name})`, async ({page}) => {
  let release, held = new Promise(r => { release = r; });
  const state = await boot(page, {hold: () => held, rows: fail ? [{...GPT, workspace_id: 'gone'}] : [GPT, GEM]});
  await openPage(page);
  const box = page.locator(at), was = await box.isChecked();
  if (fail) await page.route(u => u.pathname === '/rest/v1/app_mcp_clients', async r => { if (r.request().method() !== 'PATCH') return r.fallback(); await held; return r.fulfill({status: 500, json: {message: '가상 고장'}}); });
  await expect(page.locator('#psAiClientsPanel [data-ac-month]').first()).toHaveText('1번');
  await box.focus();
  // 그 스위치가 그려질 때마다의 모양을 적어 둔다(옛 모양으로 한 번이라도 돌아가면 잡힌다).
  await page.evaluate(sel => { window.__seen = []; const mark = () => window.__seen.push(document.querySelector(sel)?.checked); new MutationObserver(mark).observe(document.querySelector('[data-ps-page="mcp"]'), {childList: true, subtree: true}); }, at);
  await page.keyboard.press('Space');
  await expect(box).toBeChecked({checked: !was});
  await expect(box).toBeFocused();
  // 저장이 끝나기 전에 또 눌러도 저장하는 모양 그대로.
  await page.keyboard.press('Space');
  await expect(box).toBeChecked({checked: !was});
  await expect(box).toBeFocused();
  release();
  await expect(page.locator('#psMcpReadPanel [data-mr-revoke]')).toBeEnabled();
  await expect(page.locator('#psAiClientsPanel [data-ac-revoke]').first()).toBeEnabled();
  await expect(box).toBeChecked({checked: fail ? was : !was});
  await expect(box).toBeFocused();
  if (fail) await expect(page.locator('#kptuNotice')).toContainText('저장하지 못했어요');
  else { expect(new Set(await page.evaluate(() => window.__seen))).toEqual(new Set([!was])); expect(state.patches.length + state.settingsPatches.length).toBe(1); }
  expect(state.errors).toEqual([]);
});

const DETAILS = {authorization_id: AUTH_ID, redirect_uri: GPT_BACK, scope: 'openid email profile', client: {client_id: 'cid-gpt', name: 'Anything'}};
async function openConsent(page) {
  await page.goto(`${appOrigin}/app/oauth-consent/?authorization_id=${AUTH_ID}`);
  await signInWithSession(page, user.email);
  await expect(page).toHaveURL(/\/app\/oauth-consent\/\?authorization_id=/);
}

for (const width of [412, 1280]) test(`동의 화면(다른 AI): 우리 표의 이름·되돌아갈 곳을 보이고, [허락]은 등록된 주소로만 간다 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {details: DETAILS});
  await openConsent(page);
  await expect(page.locator('[data-mc="approve"]')).toHaveText('허락');
  // 이름은 Auth가 준 이름('Anything')이 아니라 연결 표의 이름.
  await expect(page.locator('#mcCard h1')).toHaveText('ChatGPT 연결');
  await expect(page.locator('.mc-lead')).toContainText('ChatGPT');
  await expect(page.locator('#mcCard')).not.toContainText('Anything');
  await expect(page.locator('.mc-lead')).toContainText('지금은 쓰기가 꺼져 있고');
  await expect(page.locator('.mc-row').last()).toContainText('gasang-ai.example');
  await expect(page.locator('[data-mc-out]')).toContainText('ChatGPT를 만든 회사로 나가요');
  await expect(page.locator('#mcCard')).toContainText('ChatGPT 연결을 켜야 읽기가 시작돼요');
  expect(await fits(page)).toBe(true);
  await page.screenshot({path: `${SHOTS}/consent-${width}.png`});
  expect(state.consents).toEqual([]);
  await page.locator('[data-mc="approve"]').click();
  await page.waitForURL(u => u.href.startsWith(GPT_BACK + '?code='));
  expect(state.consents).toEqual([{action: 'approve'}]);
  expect(state.errors).toEqual([]);
});

for (const [name, opts, text] of [
  ['되돌아갈 곳이 등록된 주소와 다름', {details: {...DETAILS, redirect_uri: GPT_BACK + '/more'}}, '등록된 주소가 아니에요'],
  ['되돌아갈 곳이 다른 AI 연결의 주소', {details: {...DETAILS, redirect_uri: GEM_BACK}}, '등록된 주소가 아니에요'],
  ['등록 안 된 클라이언트가 등록된 주소로 돌아가려 함', {details: {...DETAILS, client: {client_id: 'cid-unknown', name: 'ChatGPT'}}}, 'claude.ai가 아니에요'],
  ['연결 표에 줄이 없는 작업공간', {details: DETAILS, rows: []}, 'claude.ai가 아니에요'],
]) test(`동의 화면(다른 AI): ${name} → 단추 없이 거절`, async ({page}) => {
  const state = await boot(page, opts);
  await openConsent(page);
  await expect(page.locator('.mc-status.is-error')).toContainText(text);
  await expect(page.locator('[data-mc]')).toHaveCount(0);
  expect(state.consents).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('동의 화면(다른 AI): [허락] 뒤 서버가 등록되지 않은 주소를 주면 따라가지 않는다', async ({page}) => {
  const state = await boot(page, {details: DETAILS, consent: {redirect_url: 'https://evil.example/connector/back?code=x'}});
  await openConsent(page);
  await page.locator('[data-mc="approve"]').click();
  await expect(page.locator('.mc-status.is-error')).toBeVisible();
  expect(page.url()).toContain('/app/oauth-consent/');
  expect(state.consents).toEqual([{action: 'approve'}]);
  expect(state.errors).toEqual([]);
});

for (const width of [412, 1280]) test(`AI 연결 장: Codex 묶음도 ChatGPT와 같은 모양이고 켜기·쓰기·영역·끊기가 그 줄 하나에만 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {rows: [GPT, COD]});
  await openPage(page);
  const cod = group(page, 'codex'), gpt = group(page, 'chatgpt');
  await expect(panel(page).locator('[data-ac-client]')).toHaveCount(2);
  // 새 줄은 꺼진 채, 쓰기도 꺼진 채. 줄 이름·수는 ChatGPT 묶음과 같다(AI 이름만 다름).
  await expect(cod.locator('[data-ac-enabled]')).not.toBeChecked();
  await expect(cod.locator('[data-ac-write]')).not.toBeChecked();
  await expect(cod.locator('.sl-group-title')).toHaveText(['Codex', 'Codex · 읽을 영역', 'Codex · 쓰기']);
  await expect(cod.locator('[data-ac-area]')).toHaveCount(await gpt.locator('[data-ac-area]').count());
  await expect(cod.locator('.sl-note')).toContainText('Codex를 만든 회사로 나가요');
  await expect(cod.locator('[data-ac-month]')).toHaveText('0번');
  expect(await fits(page)).toBe(true);
  await cod.scrollIntoViewIfNeeded();
  await page.screenshot({path: `${SHOTS}/codex-settings-${width}.png`, fullPage: true});
  await cod.locator('[data-ac-enabled]').check();
  await expect(cod.locator('[data-ac-enabled]')).toBeEnabled();
  await expect(cod.locator('[data-ac-enabled]')).toBeChecked();
  await cod.locator('[data-ac-area="diary"]').uncheck();
  await expect(cod.locator('[data-ac-area="diary"]')).toBeEnabled();
  await expect(cod.locator('[data-ac-area="diary"]')).not.toBeChecked();
  await cod.locator('[data-ac-write]').check();
  await expect(cod.locator('[data-ac-revoke]')).toBeEnabled();
  await expect(cod.locator('[data-ac-write]')).toBeChecked();
  await cod.locator('[data-ac-revoke]').click();
  const ask = page.locator('.small-ask, [role="alertdialog"], [role="dialog"]').filter({hasText: 'Codex 연결을 끊을까요?'});
  await ask.getByRole('button', {name: '끊기'}).click();
  await expect(cod.locator('[data-ac-revoke]')).toContainText('마지막으로 끊은 때');
  expect(state.patches.map(p => [p.client, p.workspace, Object.keys(p.body).join()])).toEqual(['enabled', 'area_diary', 'write_on', 'revoked_before'].map(k => ['eq.cid-cod', `eq.${workspace.id}`, k]));
  expect(state.patches.slice(0, 3).map(p => Object.values(p.body)[0])).toEqual([true, false, true]);
  await expect(gpt.locator('[data-ac-enabled]')).not.toBeChecked();
  await expect(gpt.locator('[data-ac-revoke]')).not.toContainText('마지막으로 끊은 때');
  expect(state.settingsPatches).toEqual([]);
  expect(state.errors).toEqual([]);
});

const COD_ON = {...COD, enabled: true};
const COD_DETAILS = {authorization_id: AUTH_ID, redirect_uri: COD_BACK, scope: 'openid email profile', client: {client_id: 'cid-cod', name: 'Anything'}};
for (const width of [412, 1280]) test(`동의 화면(Codex): 되돌아갈 곳을 이 PC라고 말하고, [허락]은 이 PC 안 그 주소로만 간다 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const back = COD_BACK + '?code=fake-code&state=s';
  const state = await boot(page, {rows: [GPT, COD_ON], details: COD_DETAILS, consent: {redirect_url: back}});
  await openConsent(page);
  await expect(page.locator('[data-mc="approve"]')).toHaveText('허락');
  await expect(page.locator('#mcCard h1')).toHaveText('Codex 연결');
  await expect(page.locator('.mc-row').last()).toContainText('이 PC (127.0.0.1)');
  // 안내 줄은 상자(mc-list) 밖의 다른 안내 줄과 같은 자리, 깨진 글자 없음.
  await expect(page.locator('p.mc-note[data-mc-local]')).toHaveText('허락하면 이 PC에서 도는 Codex 프로그램으로 돌아가요. 이 PC에서 방금 직접 시작한 연결일 때만 허락하세요.');
  await expect(page.locator('.mc-list [data-mc-local]')).toHaveCount(0);
  await expect(page.locator('#mcCard')).not.toContainText('??');
  await expect(page.locator('#mcCard')).not.toContainText('켜야 읽기가 시작돼요');
  expect(await fits(page)).toBe(true);
  await page.screenshot({path: `${SHOTS}/codex-consent-${width}.png`, fullPage: true});
  expect(state.consents).toEqual([]);
  await page.locator('[data-mc="approve"]').click();
  await expect.poll(() => state.local).toEqual([back]);
  expect(state.consents).toEqual([{action: 'approve'}]);
  expect(state.errors).toEqual([]);
});

test('동의 화면(Codex): [거절]하면 거절했다는 답만 들고 이 PC로 돌아간다', async ({page}) => {
  const back = COD_BACK + '?error=access_denied&state=s';
  const state = await boot(page, {rows: [COD_ON], details: COD_DETAILS, consent: {redirect_url: back}});
  await openConsent(page);
  await page.locator('[data-mc="deny"]').click();
  await expect.poll(() => state.local).toEqual([back]);
  expect(state.consents).toEqual([{action: 'deny'}]);
  expect(state.errors).toEqual([]);
});

const WRONG = '등록된 주소가 아니에요', OFF = '설정 › AI 연결에서 Codex 연결을 먼저 켜 주세요.';
for (const [name, opts, text] of [
  ['꺼져 있음', {rows: [COD], details: COD_DETAILS}, OFF],
  ['전에 허락했지만 지금은 꺼져 있음', {rows: [COD], details: {redirect_url: COD_BACK + '?code=x&state=s'}}, OFF],
  ['다른 포트로 돌아가려 함', {rows: [COD_ON], details: {...COD_DETAILS, redirect_uri: COD_BACK.replace('55437', '55438')}}, WRONG],
  ['localhost로 돌아가려 함', {rows: [COD_ON], details: {...COD_DETAILS, redirect_uri: COD_BACK.replace('127.0.0.1', 'localhost')}}, WRONG],
  ['바깥 주소로 돌아가려 함', {rows: [COD_ON], details: {...COD_DETAILS, redirect_uri: 'https://evil.example/callback'}}, WRONG],
  ['ChatGPT 클라이언트가 이 PC 주소로 돌아가려 함', {rows: [GPT, COD_ON], details: {...DETAILS, redirect_uri: COD_BACK}}, WRONG],
  ['남의 계정(작업공간 주인 아님)', {rows: [COD_ON], details: COD_DETAILS, owner: false}, '내 작업공간이 있는 계정에서만'],
  ['연결 줄이 없는 작업공간', {rows: [], details: COD_DETAILS}, 'claude.ai가 아니에요'],
]) test(`동의 화면(Codex): ${name} → 단추 없이 까닭만`, async ({page}) => {
  const state = await boot(page, opts);
  await openConsent(page);
  await expect(page.locator('.mc-status.is-error')).toContainText(text);
  await expect(page.locator('[data-mc]')).toHaveCount(0);
  expect(state.consents).toEqual([]);
  expect(state.local).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('동의 화면(Codex): [허락] 뒤 서버가 이 PC의 다른 주소를 주면 따라가지 않는다', async ({page}) => {
  const state = await boot(page, {rows: [COD_ON], details: COD_DETAILS, consent: {redirect_url: COD_BACK + '/more?code=x&state=s'}});
  await openConsent(page);
  await page.locator('[data-mc="approve"]').click();
  await expect(page.locator('.mc-status.is-error')).toBeVisible();
  expect(page.url()).toContain('/app/oauth-consent/');
  expect(state.local).toEqual([]);
  expect(state.errors).toEqual([]);
});

// 동의 화면의 작은 문제 셋: 실패 글의 앱 이름 · 저장 실패 글이 보이는 자리 · [허락]을 눌러도 단추가 움직이지 않음.
for (const width of [412, 690, 1280]) for (const [name, opts, app] of [
  ['Codex', {rows: [GPT, COD_ON], details: COD_DETAILS}, 'Codex'],
  ['ChatGPT', {details: DETAILS}, 'ChatGPT'],
  ['Claude', {details: {...DETAILS, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', client: {client_id: 'cid-claude', name: 'Claude'}}}, 'claude.ai'],
]) test(`동의 화면: [허락]을 눌러도 단추가 움직이지 않고, 실패하면 지금 연결하는 앱(${name}) 이름으로 말한다 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  await boot(page, opts);
  let answer; const held = new Promise(done => { answer = done; });
  await page.route(u => u.pathname.endsWith(`/oauth/authorizations/${AUTH_ID}/consent`), async route => { await held; return route.fulfill({status: 500, json: {message: '가상 고장'}}); });
  await openConsent(page);
  const buttons = page.locator('[data-mc]');
  await expect(buttons).toHaveCount(2);
  const spots = () => Promise.all([0, 1].map(i => buttons.nth(i).boundingBox()));
  const before = await spots();
  await page.locator('[data-mc="approve"]').click();
  await expect(page.locator('#mcStatus > *')).toHaveCount(1); // 기다림 표시가 들어온 뒤에 잰다
  expect(await spots()).toEqual(before);
  expect(await fits(page)).toBe(true);
  answer();
  await expect(page.locator('.mc-status.is-error')).toHaveText(`연결 요청을 읽지 못했어요. ${app}에서 다시 연결해 주세요.`);
  await expect(page.locator('.mc-status.is-error')).toBeInViewport();
});
test('동의 화면(ChatGPT): 되돌아온 주소가 다르면 claude.ai가 아니라 등록된 주소로 말한다', async ({page}) => {
  await boot(page, {details: DETAILS, consent: {redirect_url: 'https://evil.example/connector/back?code=x'}});
  await openConsent(page);
  await page.locator('[data-mc="approve"]').click();
  await expect(page.locator('.mc-status.is-error')).toHaveText('되돌아갈 곳이 등록된 주소가 아니에요. 허락하지 마세요.');
});
test('동의 화면: 어느 앱의 요청인지 읽지 못했으면 앱 이름을 지어 말하지 않는다', async ({page}) => {
  await boot(page, {details: DETAILS});
  await page.route(u => u.pathname.endsWith(`/oauth/authorizations/${AUTH_ID}`), route => route.fulfill({status: 500, json: {message: '가상 고장'}}));
  await openConsent(page);
  await expect(page.locator('.mc-status.is-error')).toHaveText('연결 요청을 읽지 못했어요. 연결을 시작한 앱에서 다시 연결해 주세요.');
});

for (const width of [412, 690, 1280]) for (const [name, at, path] of [
  ['Claude', '#psMcpReadPanel [data-mr-enabled]', '/rest/v1/app_mcp_settings'],
  ['ChatGPT', '[data-ac-client="chatgpt"] [data-ac-enabled]', '/rest/v1/app_mcp_clients'],
]) test(`AI 연결 장: 맨 위 스위치 저장이 실패하면 글이 화면 안에 보인다 (${name}, ${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  await boot(page);
  await page.route(u => u.pathname === path, route => route.request().method() === 'PATCH' ? route.fulfill({status: 500, json: {message: '가상 고장'}}) : route.fallback());
  await openPage(page);
  const box = page.locator(at), was = await box.isChecked();
  await expect(page.locator('#psAiClientsPanel [data-ac-month]').first()).toHaveText('1번');
  // 스위치가 화면 가운데 있을 때 누른다(전에는 글이 그 묶음 맨 아래에 떠 화면 밖이었다).
  await box.evaluate(el => el.closest('.sl-row').scrollIntoView({block: 'center'}));
  await box.focus(); await page.keyboard.press('Space');
  const said = page.getByRole('alert').filter({hasText: '저장하지 못했어요. 잠시 뒤 다시 해 주세요.'});
  await expect(said).toBeVisible();
  await expect(said).toBeInViewport({ratio: 1});
  await expect(box).toBeChecked({checked: was});
});
