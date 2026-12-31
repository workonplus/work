// S71-36 PROFILE-설정화면(사용자 11/26 시안 확정 "ㅇㅋ", 안드로이드 설정 화면처럼 '한 줄 메뉴 → 들어가면 상세'):
// - 첫 화면은 묶음별 한 줄 메뉴만(이름 + 오른쪽 작은 회색 요약 + ›), 맨 아래 큰 [저장] 단추 없음.
// - 줄을 누르면 그 장(?view=profile&pane=… · ?view=settings&pane=…), ‹·뒤로가기는 그 화면 첫 화면으로.
// - 요청 5505번(2026-12-31 사용자 결정): 이름·내 기록 백업·사용 현황·계정은 내 프로필, 홈 칸·글쓰기 손잡이·알림·폰·음성·연결은 설정. 두 화면이 같은 틀(settings-pages.mjs)을 쓴다.
// - 알림 종류 스위치·조용한 시간·이 폰 켜기/끄기·백업 자동 스위치·지금 백업·Claude 연결 스위치·이름·홈 칸이 서버에 저장되고 다시 열어도 그대로.
// - 사용 현황 줄은 서버가 운영자 기능을 준 사람에게만(운영자 아닌 사람은 줄 없음 — 서버 거절 시험은 collection-status·ai-usage-line 그대로).
// - 계정 삭제 줄은 따로 떨어진 묶음의 빨간 글자, 누르면 기존 확인 창.
// 네트워크 없음(지어낸 서버). 주소·메일은 가짜.
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';
import { viewReady } from './helpers/view-ready.mjs';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.4';
const TOKEN = 'fake_fcm_token-0123456789abcdefghij:XYZ';
const FOLDER = 'https://drive.google.com/drive/folders/abcdefghij12';

async function boot(page, {app = false, features = ['calls', 'telegram'], mcp = true, hold = null, drive = true, view = 'settings'} = {}) {
  const user = {id: 'ps-user', email: 'ps@example.org'}, workspace = {id: 'ps-workspace', name: 'QA', slug: 'qa'};
  const state = {name: '처음 이름', prefs: null, viewPrefs: {}, devices: [], mcp: mcp ? {workspace_id: workspace.id, enabled: false, revoked_before: null} : null,
    patches: [], push: [], backups: [], mcpPatches: [], errors: []};
  page.on('pageerror', e => state.errors.push(e.message));
  if (app) {
    await page.addInitScript(token => {
      const listeners = [];
      let on = false;
      window.__sent = [];
      const reply = data => setTimeout(() => listeners.forEach(fn => fn({data})), 0);
      window.KPTUAppShell = {
        postMessage(m) {
          m = String(m); window.__sent.push(m);
          if (m === 'push:hello') reply(on ? 'push:on:' + token : 'push:off');
          if (m === 'push:enable') { on = true; reply('push:on:' + token); }
          if (m === 'push:forget') { on = false; reply('push:off'); }
          if (m === 'widget:status') reply('widget:status:on');
          if (m === 'widget:logout') reply('widget:status:off');
        },
        addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
      };
    }, TOKEN);
  }
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    // hold: 시험이 정한 요청의 답을 시험이 풀 때까지 붙잡는다(읽기 순서를 시험이 정하는 경우만).
    if (hold) await hold({path, url, method});
    const body = () => JSON.parse(req.postData() || '{}');
    let data = [], status = 200;
    if (path === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/rest/v1/rpc/app_my_features') data = features;
    else if (path === '/rest/v1/app_workspace_members') data = [{workspace_id: workspace.id, user_id: user.id, role: 'owner'}];
    else if (path === '/rest/v1/app_workspaces') data = [workspace];
    else if (path === '/rest/v1/app_profiles' && method === 'PATCH') {
      const b = body(); state.patches.push(b);
      if ('display_name' in b) state.name = b.display_name;
      if (b.notify_prefs) state.prefs = b.notify_prefs;
      if (b.view_prefs) state.viewPrefs = b.view_prefs;
      data = [{user_id: user.id, view_prefs: state.viewPrefs}];
    }
    else if (path === '/rest/v1/app_profiles') data = [{user_id: user.id, display_name: state.name, notify_prefs: state.prefs, view_prefs: state.viewPrefs}];
    else if (path === '/rest/v1/app_push_devices') data = state.devices;
    else if (path === '/functions/v1/phone-push') {
      const action = url.searchParams.get('action');
      if (action === 'notices' || action === 'recent') data = {ok: true, items: []};
      else {
        const b = body(); state.push.push({action, body: b});
        if (action === 'register') { state.devices = [{id: 'dev-1', app_version: '0.4.4', created_at: '2026-11-26T00:00:00Z', last_seen_at: '2026-11-26T00:00:00Z'}]; data = {ok: true, device: {id: 'dev-1'}}; }
        else if (action === 'unregister') { state.devices = []; data = {ok: true, removed: 1}; }
        else if (action === 'test') data = state.devices.length ? {ok: true, sent: state.devices.length, failed: 0, revoked: 0} : (status = 409, {ok: false, error: 'NO_DEVICE'});
      }
    }
    else if (path === '/functions/v1/record-backup') {
      if (url.searchParams.get('action') === 'run') { state.backups.push(body()); data = {ok: true, date: '2026-11-26', count: 240, folder_url: FOLDER, root_url: FOLDER, root_name: '복둥닷컴 백업'}; }
      else data = {ok: true, connected: true, last_at: '2026-11-20T03:00:00Z', folder_url: FOLDER, folder_name: '복둥닷컴 백업', keep_weeks: 4,
        kinds: [{key: 'notes', label: '노트', count: 240}, {key: 'reports', label: '조직 보고 · 사업 보고', count: 258}, {key: 'family', label: '가족 기록', count: 3, default: false}]};
    }
    else if (path === '/functions/v1/workspace-drive' && url.searchParams.get('action') === 'gather-folders' && !drive) { status = 409; data = {ok: false, error: 'google_not_connected'}; }
    else if (path === '/functions/v1/workspace-drive' && url.searchParams.get('action') === 'gather-folders') data = {ok: true, root_name: 'WORK ON+', root_url: FOLDER};
    else if (path === '/rest/v1/app_mcp_settings' && method === 'PATCH') { const b = body(); state.mcpPatches.push(b); Object.assign(state.mcp, b); data = [state.mcp]; }
    else if (path === '/rest/v1/app_mcp_settings') data = state.mcp ? [state.mcp] : [];
    else if (path === '/rest/v1/app_mcp_read_log') data = [];
    else if (path === '/functions/v1/account-delete') data = {ok: true};
    else if (path === '/functions/v1/ai-assist') data = {ok: false};
    else if (path === '/functions/v1/drive-summary') data = {ok: true, checked_at: '2026-11-26T01:00:00.000Z', copy: {state: 'found', last_success_at: '2026-11-26T00:30:00.000Z', last_failure_at: null, last_failure_code: null}};
    else if (path === '/rest/v1/app_todo_radar_state') data = [{last_success_at: '2026-11-26T00:30:00Z'}];
    else if (path.startsWith('/functions/')) data = {connected: false, enabled: false, tasks: [], events: [], calendars: []};
    return route.fulfill({status, contentType: 'application/json', body: JSON.stringify(data)});
  });
  await openSignedIn(page, appOrigin + `/app/?view=${view}`, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  await viewReady(page, view);
  await expect(root(page, view)).toBeVisible();
  return state;
}
const viewOf = key => ['name', 'backup', 'status', 'account'].includes(key) ? 'profile' : 'settings';
const root = (page, view = 'settings') => page.locator(`#${view}View [data-ps-page=""]`);
const pageOf = (page, key) => page.locator(`#${viewOf(key)}View [data-ps-page="${key}"]`);
async function open(page, key) {
  await root(page, viewOf(key)).locator(`[data-ps-open="${key}"]`).click();
  await expect(pageOf(page, key)).toBeVisible();
  await expect(root(page, viewOf(key))).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`[?&]pane=${key}(&|$)`));
}

const ROWS = {
  profile: {titles: ['기록'], pages: ['name', 'backup', 'status', 'account'],
    rows: [/이름\s*처음 이름/, /내 기록 백업.*마지막 11\/20/, /사용 현황/, /계정/]},
  settings: {titles: ['화면', '알림·잠금', '연결', '도움'], pages: ['icon', 'home', 'edit', 'push', 'phone', 'drive', 'mcp', 'tgroom'],
    rows: [/앱 아이콘/, /홈 칸.*켜짐/, /글쓰기 손잡이.*양쪽/, /알림 설정.*폰 없음 · 조용한 시간 22–07/, /폰·음성/, /구글 드라이브.*WORK ON\+ 폴더/, /AI 연결.*꺼짐/, /텔레그램 방·이름/]},
};
for (const view of ['profile', 'settings']) for (const width of [412, 1280]) test(`${view}: 첫 화면은 묶음별 한 줄 메뉴만, [저장] 단추 없음 · 줄마다 그 장 → ‹·뒤로가기로 돌아옴 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {view});
  const r = root(page, view), all = page.locator(`#${view}View`), want = ROWS[view];
  await expect(r.locator('.sl-group-title')).toHaveText(want.titles); // NAV-프로필안수집: 통화·텔레그램 기능이 있는 사람은 '기록' 묶음(profile-holds-feeds.spec.mjs)
  await expect(r.locator('[data-ps-open]')).toHaveText(want.rows);
  // 첫 화면에 입력칸·스위치·큰 단추가 없다(한 줄 메뉴만).
  await expect(all.locator(':is(input, button.primary, .save-row):visible')).toHaveCount(0);
  await expect(page.locator('#psSave')).toHaveCount(0);
  for (const row of await r.locator('[data-ps-open]').all()) {
    const box = await row.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(43);
    expect(box.height).toBeLessThanOrEqual(64);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await all.screenshot({path: `test-results/${view}-root-${width}.png`});
  for (const [i, key] of want.pages.entries()) {
    await open(page, key);
    await expect(pageOf(page, key).locator('.sl-page-title')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), key).toBe(false);
    await all.screenshot({path: `test-results/${view}-${key}-${width}.png`});
    if (i % 2) await page.goBack(); else await pageOf(page, key).locator('[data-ps-back]').click();
    await expect(r).toBeVisible();
    await expect(pageOf(page, key)).toBeHidden();
    await expect(page).not.toHaveURL(/pane=/);
    await expect(all).toBeVisible();
  }
  expect(state.errors).toEqual([]);
});

// 12/28 '내 프로필도 느려': 줄은 요약(알림·백업·드라이브 …)을 기다리지 않고 곧바로 다 그린다. 요약은 오는 대로 그 줄 오른쪽에만 채우고 줄 수·차례·자리는 바뀌지 않는다(AGENTS.md 4절).
const LABELS = ['앱 아이콘', '홈 칸', '글쓰기 손잡이', '알림 설정', '폰·음성', '구글 드라이브', 'AI 연결', '텔레그램 방·이름'];
const watchRoot = page => page.addInitScript(() => {
  window.__rootShots = [];
  const t = setInterval(() => {
    const el = document.querySelector('#settingsView [data-ps-page=""]');
    if (!el) return;
    clearInterval(t);
    new MutationObserver(() => {
      const rows = [...el.querySelectorAll('[data-ps-open]')];
      if (rows.length) window.__rootShots.push(rows.map(r => [r.querySelector('.sl-label').textContent, r.querySelector('.sl-sum')?.textContent || '']));
    }).observe(el, {childList: true, subtree: true, characterData: true});
  }, 1);
});
for (const width of [412, 1280]) test(`설정은 요약 답이 하나도 안 와도 줄을 모두 그리고, 요약은 제자리에만 채운다 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  await watchRoot(page);
  const held = [];
  let free = false;
  const hold = ({path, url}) => {
    const late = /^\/functions\/v1\/(phone-push|record-backup|workspace-drive|drive-summary|ai-assist)/.test(path) || /app_mcp_settings|app_push_devices/.test(path)
      || (path === '/rest/v1/app_profiles' && /display_name|notify_prefs/.test(url.searchParams.get('select') || ''));
    return free || !late ? undefined : new Promise(release => held.push(release));
  };
  await boot(page, {hold}); // boot은 첫 화면이 보일 때까지 기다린다 — 붙잡힌 채로 보여야 한다
  const rows = root(page).locator('[data-ps-open]');
  await expect(rows.locator('.sl-label')).toHaveText(LABELS);
  await expect(rows.nth(3).locator('.sl-sum')).toHaveCount(0);
  await rows.nth(3).evaluate(el => { window.__pushRow = el; });
  const spots = () => rows.evaluateAll(list => list.map(el => [Math.round(el.getBoundingClientRect().top + scrollY), Math.round(el.getBoundingClientRect().height)]));
  const before = await spots();
  free = true; held.forEach(release => release());
  await expect(rows).toHaveText(ROWS.settings.rows);
  expect(await rows.nth(3).evaluate(el => el === window.__pushRow)).toBe(true); // 줄을 갈아 끼우지 않았다(누르는 중인 누름을 놓치지 않게)
  const shots = await page.evaluate(() => window.__rootShots);
  expect(shots.map(s => s.map(r => r[0]))).toEqual(shots.map(() => LABELS));
  expect(await spots()).toEqual(before);
});

// 먼저 그려 둔 줄이 '없음'으로 밝혀지면 지우지 않고 누를 수 없는 줄로 둔다 — 아래 줄이 밀려 다른 줄이 눌리지 않게.
test('드라이브가 연결 안 된 것으로 밝혀져도 줄 수·자리는 그대로, 그 줄만 못 누른다', async ({page}) => {
  let release; const gate = new Promise(r => { release = r; });
  await boot(page, {drive: false, hold: ({path}) => path === '/functions/v1/workspace-drive' ? gate : undefined});
  const rows = root(page).locator('[data-ps-open]'), drive = root(page).locator('[data-ps-open="drive"]');
  await expect(rows.locator('.sl-label')).toHaveText(LABELS);
  await expect(drive).toBeEnabled();
  const spots = () => rows.evaluateAll(list => list.map(el => Math.round(el.getBoundingClientRect().top + scrollY))), before = await spots();
  release();
  await expect(drive).toBeDisabled();
  await expect(drive.locator('.sl-sum')).toHaveText('연결 안 됨');
  expect(await spots()).toEqual(before);
});

// STAB124d: 설정 읽기가 겹치면(처음 열기 + 화면 이동 알림 등) 같은 장의 읽기도 겹친다. 밀린 앞 읽기는 요약을 알리지 않고 끝나고 뒤 읽기가 이어서 알린다.
// 순서를 정해 본다: '알림 설정' 장의 설정 읽기를 모두 붙잡고 → 설정 읽기를 한 번 더 부르고 → 앞 읽기들을 먼저 풀고 → 마지막 읽기를 늦게 푼다.
test('같은 장의 읽기가 겹쳐도 알림 설정 요약은 빈 글에서 마지막 값으로 한 번만 바뀐다', async ({page}) => {
  await watchRoot(page);
  const held = [];
  let free = false, asked; const firstAsk = new Promise(r => { asked = r; });
  const hold = ({path, url, method}) => {
    if (free || method !== 'GET' || path !== '/rest/v1/app_profiles' || !(url.searchParams.get('select') || '').includes('notify_prefs')) return;
    return new Promise(release => { held.push(release); asked(); });
  };
  const booted = boot(page, {hold});
  await firstAsk; // 설정 모듈이 알림 설정을 처음 물은 때
  await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('settings');
  const before = held.length;
  await page.evaluate(() => { window.KPTURouter.go('settings'); }); // 같은 화면을 다시 부르면 읽기를 한 번 더 한다
  await expect.poll(() => held.length).toBeGreaterThan(before);
  // 앞 읽기들을 먼저 끝낸다(밀린 읽기 — 요약을 알리지 않는다).
  const last = held.length - 1;
  held.slice(0, last).forEach(release => release());
  await expect(root(page).locator('[data-ps-open]')).toHaveCount(8);
  await expect(root(page).locator('[data-ps-open="push"] .sl-sum')).toHaveCount(0);
  free = true;
  held.slice(last).forEach(release => release());
  await booted;
  await expect(root(page).locator('[data-ps-open]')).toHaveCount(8);
  await expect(root(page).locator('[data-ps-open="push"] .sl-sum')).toHaveText('폰 없음 · 조용한 시간 22–07');
  const seen = await page.evaluate(() => [...new Set(window.__rootShots.map(rows => rows[3][1]))]);
  expect(seen).toEqual(['', '폰 없음 · 조용한 시간 22–07']);
});

test('주소로 바로 연 장(새로고침): ‹는 설정 첫 화면으로', async ({page}) => {
  await boot(page);
  await open(page, 'push');
  await page.reload();
  await viewReady(page, 'settings');
  await expect(pageOf(page, 'push')).toBeVisible();
  await pageOf(page, 'push').locator('[data-ps-back]').click();
  await expect(root(page)).toBeVisible();
  await expect(page).not.toHaveURL(/pane=/);
});

test('알림 설정: 종류 스위치·조용한 시간은 바로 서버 저장, 다시 열어도 그대로', async ({page}) => {
  const state = await boot(page);
  await open(page, 'push');
  const p = pageOf(page, 'push');
  await expect(p.locator('.sl-group-title')).toHaveText('알림 종류');
  await expect(p.locator('[data-ps-push-kind]')).toHaveCount(6);
  await expect(p.locator('label:has([data-ps-push-kind="collect_stall"]) .sl-desc')).toHaveText('운영자만 · 수집이 멈추면');
  await p.locator('label:has([data-ps-push-kind="morning"])').click();
  await expect(p.locator('[data-ps-push-state]')).toHaveText('저장했어요');
  expect(state.prefs.kinds.morning).toBe(false);
  await p.locator('[data-ps-push-fold="quiet"] > summary').click();
  await p.locator('[data-ps-push-quiet="from"]').fill('23:00');
  await expect.poll(() => state.prefs?.quiet?.from).toBe('23:00');
  await page.reload();
  await viewReady(page, 'settings');
  await expect(pageOf(page, 'push')).toBeVisible();
  await expect(p.locator('[data-ps-push-kind="morning"]')).not.toBeChecked();
  await expect(p.locator('[data-ps-push-kind="task_due"]')).toBeChecked();
  await expect(p.locator('[data-ps-push-quiet-sum]')).toHaveText('23:00–07:00');
  await p.locator('[data-ps-back]').click();
  await expect(root(page).locator('[data-ps-open="push"] .sl-sum')).toHaveText('폰 없음 · 조용한 시간 23–07');
  expect(state.patches.filter(b => b.notify_prefs).length).toBe(2);
  expect(state.errors).toEqual([]);
});

test.describe('폰 앱', () => {
  test.use({viewport: {width: 390, height: 844}, userAgent: ANDROID, hasTouch: true, isMobile: true});
  test('이 폰 알림 스위치: 켜면 권한을 묻고 등록, 끄면 서버에서 지우고 앱 토큰도 지운다 · 폰·음성 장의 폰 위젯 줄', async ({page}) => {
    const state = await boot(page, {app: true});
    await open(page, 'push');
    const p = pageOf(page, 'push');
    const sw = p.locator('[data-ps-push-phone-switch]');
    await expect(sw).not.toBeChecked();
    await p.locator('[data-ps-push-phone="off"]').click();
    await expect(p.locator('[data-ps-push-phone="on"]')).toBeVisible();
    await expect(sw).toBeChecked();
    expect(state.push.map(x => x.action)).toEqual(['register']);
    expect(state.push[0].body.token).toBe(TOKEN);
    await expect(p).not.toContainText(TOKEN);
    await p.locator('[data-ps-push-phone="on"]').click();
    await expect(p.locator('[data-ps-push-phone="off"]')).toBeVisible();
    expect(state.push.map(x => x.action)).toEqual(['register', 'unregister']);
    // 다리(KPTUAppShell)는 여러 모듈이 함께 쓴다(예: 공유 창 app-share.js의 out:hello가 제 때에 온다) — 이 스위치가 보낸 알림 글만 차례로 본다.
    expect((await page.evaluate(() => window.__sent)).filter(m => m.startsWith('push:') && m !== 'push:hello')).toEqual(['push:enable', 'push:forget']);
    await p.locator('[data-ps-back]').click();
    await expect(root(page).locator('[data-ps-open="push"] .sl-sum')).toHaveText(/^꺼짐 · 조용한 시간/);
    await open(page, 'phone');
    const a = pageOf(page, 'phone');
    await expect(a.locator('[data-ps-widget-state="on"]')).toContainText('로그인됨');
    await a.locator('[data-ps-widget-logout]').click();
    await expect(a.locator('[data-ps-widget-state="off"]')).toContainText('로그인 안 됨');
    await expect(a.locator('[data-ps-widget-logout]')).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });
});

test('내 기록 백업: 자동 백업 스위치는 서버 저장(다시 열어도 켜짐), 끈 항목은 지금 백업에서 빠진다', async ({page}) => {
  const state = await boot(page, {view: 'profile'});
  await open(page, 'backup');
  const p = pageOf(page, 'backup');
  await expect(p.locator('.sl-group-title')).toHaveText('백업할 것');
  await expect(p.locator('label:has([data-rb-auto]) .sl-desc')).toHaveText('앱을 열 때 · 최근 4주만 남겨요');
  await expect(p.locator('[data-rb-folder]')).toHaveAttribute('href', FOLDER);
  await expect(p.locator('.sl-note')).toHaveText('일정·할 일은 구글에, 업무 자료 파일은 내 드라이브에 이미 있어요');
  await p.locator('label:has([data-rb-auto])').click();
  await expect.poll(() => state.viewPrefs?.record_backup?.auto).toBe(true);
  // 요청 #3648 B2: 서버가 기본 꺼짐(default:false)이라 한 종류(가족 기록)는 처음 꺼진 채로 보이고, 켜야만 들어간다.
  await expect(p.locator('[data-rb-kind="family"]')).not.toBeChecked();
  await expect(p.locator('[data-rb-kind="notes"]')).toBeChecked();
  await p.locator('label:has([data-rb-kind="reports"])').click();
  await expect(p.locator('[data-rb-kind="reports"]')).not.toBeChecked();
  await p.locator('[data-rb-run]').click();
  await expect(p.locator('.rb-done')).toContainText('240건');
  expect(state.backups).toEqual([{kinds: ['notes']}]);
  await p.locator('label:has([data-rb-kind="family"])').click();
  await p.locator('[data-rb-run]').click();
  await expect.poll(() => state.backups.length).toBe(2);
  expect(state.backups[1]).toEqual({kinds: ['notes', 'family']});
  await page.reload();
  await viewReady(page, 'profile');
  await expect(pageOf(page, 'backup')).toBeVisible();
  await expect(p.locator('[data-rb-auto]')).toBeChecked();
  expect(state.errors).toEqual([]);
});

test('Claude 연결: 켜기 스위치는 서버 저장, 다시 열어도 켜짐 · 모든 연결 끊기는 빨간 글자', async ({page}) => {
  const state = await boot(page);
  await open(page, 'mcp');
  const p = pageOf(page, 'mcp');
  await p.locator('label:has([data-mr-enabled])').click();
  await expect.poll(() => state.mcpPatches).toEqual([{enabled: true}]);
  await expect(p.locator('[data-mr-revoke]')).toHaveClass(/sl-danger/);
  await page.reload();
  await viewReady(page, 'settings');
  await expect(pageOf(page, 'mcp')).toBeVisible();
  await expect(p.locator('[data-mr-enabled]')).toBeChecked();
  await p.locator('[data-ps-back]').click();
  await expect(root(page).locator('[data-ps-open="mcp"] .sl-sum')).toHaveText('켜짐');
  expect(state.errors).toEqual([]);
});

test('이름·홈 칸: 바꾸면 바로 서버 저장(저장 단추 없음), 첫 화면 요약도 바뀐다', async ({page}) => {
  const state = await boot(page, {view: 'profile'});
  await open(page, 'name');
  const p = pageOf(page, 'name');
  await expect(p.locator('.sl-note')).toHaveText('닉네임 써도 돼요');
  await expect(p.locator('button.primary')).toHaveCount(0);
  await p.locator('#psName').fill('새 이름');
  await p.locator('#psName').press('Enter');
  await expect(p.locator('#psNameState')).toHaveText('저장했어요');
  expect(state.name).toBe('새 이름');
  await p.locator('[data-ps-back]').click();
  await expect(root(page, 'profile').locator('[data-ps-open="name"] .sl-sum')).toHaveText('새 이름');
  // 빈 이름은 저장하지 않고 되돌린다.
  await open(page, 'name');
  await p.locator('#psName').fill('');
  await p.locator('[data-ps-back]').click();
  await expect(root(page, 'profile')).toBeVisible();
  expect(state.name).toBe('새 이름');
  await page.evaluate(() => window.KPTURouter.go('settings'));
  await open(page, 'home');
  const h = pageOf(page, 'home');
  const first = h.locator('[data-home-off-switch]').first();
  const id = await first.getAttribute('data-home-off-switch');
  await h.locator(`label:has([data-home-off-switch="${id}"])`).click();
  await expect.poll(() => state.viewPrefs?.home_off).toEqual([id]);
  await page.reload();
  await viewReady(page, 'settings');
  await expect(pageOf(page, 'home')).toBeVisible();
  await expect(h.locator(`[data-home-off-switch="${id}"]`)).not.toBeChecked();
  expect(state.errors).toEqual([]);
});

test('운영자 아닌 사람: 사용 현황 줄 없음, 주소로 열어도 첫 화면 · Claude 연결 행이 없으면 그 줄도 없음', async ({page}) => {
  await boot(page, {features: [], mcp: false, view: 'profile'});
  await expect(root(page, 'profile').locator('[data-ps-open="backup"]')).toBeVisible();
  await expect(root(page, 'profile').locator('[data-ps-goto]')).toHaveCount(0);
  await expect(root(page, 'profile').locator('[data-ps-open="status"]:not([disabled])')).toHaveCount(0);
  await page.goto(appOrigin + '/app/?view=profile&pane=status');
  await viewReady(page, 'profile');
  await expect(root(page, 'profile')).toBeVisible();
  await expect(pageOf(page, 'status')).toBeHidden();
  await page.evaluate(() => window.KPTURouter.go('settings'));
  await viewReady(page, 'settings');
  await expect(root(page).locator('[data-ps-open="push"]')).toBeVisible();
  await expect(root(page).locator('[data-ps-open="mcp"]:not([disabled])')).toHaveCount(0);
});

test('계정 삭제: 계정 장 따로 떨어진 묶음의 빨간 줄 → 누르면 확인 창(삭제 글자 넣기 전엔 못 누름)', async ({page}) => {
  const state = await boot(page, {view: 'profile'});
  await open(page, 'account');
  const row = pageOf(page, 'account').locator('[data-account-delete]');
  await expect(row).toHaveClass(/sl-danger/);
  await expect(row).toContainText('내 기록이 모두 삭제돼요');
  await row.click();
  const dialog = page.locator('#accountDeleteDialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-acd-go]')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(pageOf(page, 'account')).toBeVisible();
  expect(state.errors).toEqual([]);
});
