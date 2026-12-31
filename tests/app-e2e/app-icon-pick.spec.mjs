// BRAND-복둥닷컴 ②(2026-12-29 사용자 결정): 설정 '앱 아이콘' 장에서 강아지 그림 일곱과 바탕색을 고른다.
// - 누르는 즉시 탭 파비콘과 앱 안 머리 표시가 바뀌고 서버(view_prefs.app_icon)에 저장돼 다시 열거나 다른 기기에서도 그대로다. 기기 저장 없음.
// - 저장이 안 되면 앞서 고른 것으로 되돌리고 한 줄 알린다. 그림 02는 바탕색을 고를 수 없다. 켤 때 기본 아이콘이 보였다가 바뀌지 않는다.
// - 폰 앱에는 '할 수 있다'고 답한 앱에만, 저장된 뒤에만 알린다.
// 네트워크 없음(지어낸 서버). 주소·메일은 가짜.
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';

const SIZES = [['폰 412', 412, 915, true], ['폴드 884', 884, 1104, true], ['PC 1280', 1280, 900, false]];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.71';
const newServer = (prefs = {}) => ({ prefs, patches: [], mode: 'ok', hold: null });

async function wire(page, server) {
  const user = { id: 'icon-user', email: 'icon@example.org' }, workspace = { id: 'icon-ws', name: 'QA', slug: 'qa' };
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    let data = [], status = 200;
    if (path === '/auth/v1/token') data = { access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user };
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/rest/v1/rpc/app_my_features') data = [];
    else if (path === '/rest/v1/app_workspace_members') data = [{ workspace_id: workspace.id, user_id: user.id, role: 'owner' }];
    else if (path === '/rest/v1/app_workspaces') data = [workspace];
    else if (path === '/rest/v1/app_profiles' && method === 'PATCH') {
      const body = JSON.parse(req.postData() || '{}');
      if ('view_prefs' in body) {
        server.patches.push(body.view_prefs);
        if (server.mode === 'down') return route.abort('internetdisconnected');
        if (server.mode === 'refuse' && body.view_prefs?.app_icon) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"23514"}' });
        server.prefs = body.view_prefs || {};
      }
      data = [{ user_id: user.id, view_prefs: server.prefs }];
    } else if (path === '/rest/v1/app_profiles') {
      if (server.hold && url.searchParams.get('select')?.includes('view_prefs')) await server.hold;
      data = [{ user_id: user.id, display_name: '가짜 이름', view_prefs: server.prefs, custom_words: null }];
    } else if (path.startsWith('/functions/')) data = { ok: false, connected: false, enabled: false, tasks: [], events: [], calendars: [] };
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  return user;
}
async function openProfile(page, server) {
  const user = await wire(page, server);
  await openSignedIn(page, appOrigin + '/app/?view=settings', user.email);
  await expect(row(page)).toBeVisible();
}
const row = page => page.locator('#settingsView [data-st-root] [data-ps-open="icon"]');
const pane = page => page.locator('#settingsView [data-ps-page="icon"]');
const sum = page => row(page).locator('.sl-sum'); // 장이 열려 있는 동안에도 첫 화면 줄의 글은 바로 바뀐다
const face = (page, id) => pane(page).locator(`[data-app-face="${id}"]`);
const bg = (page, id) => pane(page).locator(`[data-app-bg="${id}"]`);
const openRow = async page => { await row(page).click(); await expect(face(page, '00')).toBeVisible(); };
// 지금 탭 파비콘·보이는 머리 표시가 같은 그림인가. 그 그림의 바탕색(위 가운데 점)도 읽는다.
const shown = page => page.evaluate(async () => {
  const favicons = [...document.querySelectorAll('link[rel="icon"]')].map(l => l.getAttribute('href'));
  const marks = [...document.querySelectorAll('.sidebar-brand > img, .head-mark > img')].map(i => i.getAttribute('src'));
  const src = marks[0], img = new Image();
  img.src = src; await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, 64, 64);
  const [r, g, b] = x.getImageData(20, 2, 1, 1).data;
  return { same: new Set(marks).size === 1, custom: src.startsWith('data:'), favicon: favicons.every(f => f === src), back: '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('') };
});
const DEFAULT = { same: true, custom: false, back: '#2b2f36' };

for (const [name, width, height, touch] of SIZES) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });
    test('그림·바탕색을 누르면 바로 바뀌고, 다시 열어도 다른 기기에서도 그대로', async ({ page, browser }) => {
      const server = newServer();
      await openProfile(page, server);
      await expect(sum(page)).toHaveText('강아지 1 · 먹색');
      expect(await shown(page)).toMatchObject(DEFAULT);
      await openRow(page);
      await expect(face(page, '00')).toHaveAttribute('aria-checked', 'true');
      await expect(bg(page, 'ink')).toHaveAttribute('aria-checked', 'true');
      // 칸이 화면 밖으로 넘치지 않고 가로 스크롤이 없다.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const box = await pane(page).locator('.ps-icon-pick').boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width);

      await face(page, '04').click();
      await expect(face(page, '04')).toHaveAttribute('aria-checked', 'true');
      await expect(face(page, '00')).toHaveAttribute('aria-checked', 'false');
      await expect.poll(() => shown(page)).toEqual({ same: true, custom: true, favicon: true, back: '#2b2f36' });
      await expect(sum(page)).toHaveText('강아지 5 · 먹색');
      await bg(page, 'own').click();
      await expect.poll(() => shown(page)).toEqual({ same: true, custom: true, favicon: true, back: '#4f6f96' });
      await expect.poll(() => server.prefs.app_icon).toEqual({ face: '04', bg: 'own' });
      await expect(sum(page)).toHaveText('강아지 5 · 그림 색');
      await expect(pane(page)).toBeVisible(); // 고르는 동안 장이 닫히거나 갈아 끼워지지 않는다
      await expect(bg(page, 'own')).toBeFocused();

      await page.reload();
      await expect(face(page, '04')).toBeVisible(); // 주소가 그 장이라 다시 열어도 그 장
      await expect(sum(page)).toHaveText('강아지 5 · 그림 색');
      expect(await shown(page)).toEqual({ same: true, custom: true, favicon: true, back: '#4f6f96' });
      const other = await browser.newContext({ viewport: { width: 1000, height: 800 } }), second = await other.newPage();
      await openProfile(second, server);
      await expect(sum(second)).toHaveText('강아지 5 · 그림 색');
      expect(await shown(second)).toEqual({ same: true, custom: true, favicon: true, back: '#4f6f96' });
      await other.close();
      // 기기에는 남기지 않는다.
      expect(JSON.stringify(await page.context().storageState())).not.toMatch(/app_icon|app-icon|data:image|강아지/);
    });
  });
}

for (const [name, width, height, touch] of [SIZES[0], SIZES[2]]) {
  test.describe(`뒤로가기 ${name}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });
    // 전에는 이 줄만 그 자리에서 펴져, 뒤로가기 한 번이 설정을 벗어나 앞 화면으로 갔다.
    test('설정 첫 화면의 › 줄은 모두 새 장·화면·창으로 열리고, 앱 아이콘에서 뒤로가기 한 번이면 설정이다', async ({ page }) => {
      const user = await wire(page, newServer());
      await openSignedIn(page, appOrigin + '/app/?view=home', user.email);
      await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
      await page.evaluate(() => window.KPTURouter.go('settings'));
      await expect(row(page)).toBeVisible();
      expect(await page.locator('#settingsView [data-st-root] details').count()).toBe(0);
      for (const back of [() => page.goBack(), () => pane(page).locator('[data-ps-back]').click()]) {
        await openRow(page);
        await expect(page).toHaveURL(/view=settings&pane=icon/);
        await expect(row(page)).toBeHidden();
        if (process.env.ICON_SHOTS) await page.screenshot({ path: `${process.env.ICON_SHOTS}/icon-${width}.png` });
        await back();
        await expect(row(page)).toBeVisible();
        await expect(pane(page)).toBeHidden();
        await expect(row(page)).toBeFocused();
        await expect(page).toHaveURL(/view=settings$/);
      }
      if (process.env.ICON_SHOTS) await page.screenshot({ path: `${process.env.ICON_SHOTS}/settings-${width}.png` });
      await page.goBack();
      await expect(page.locator('#homeView')).toBeVisible();
    });
  });
}

test('기본으로 돌아가면 처음 아이콘 그대로이고 서버 칸을 비운다', async ({ page }) => {
  const server = newServer({ theme: 'navy', app_icon: { face: '05', bg: 'ink' } });
  await openProfile(page, server);
  const first = await page.evaluate(async () => (await (await fetch('./?view=home')).text()).match(/<link rel="icon"[^>]*>/g));
  await openRow(page);
  await face(page, '00').click();
  await expect.poll(() => shown(page)).toMatchObject(DEFAULT);
  await expect.poll(() => server.prefs).toEqual({ theme: 'navy' });
  expect(await page.evaluate(() => [...document.querySelectorAll('link[rel="icon"]')].map(l => [l.getAttribute('href'), l.getAttribute('type'), l.getAttribute('sizes')])))
    .toEqual(first.map(t => [/href="([^"]+)"/, /type="([^"]+)"/, /sizes="([^"]+)"/].map(r => t.match(r)?.[1] ?? null)));
});

test('그림 02는 크림 바탕 하나뿐이라 바탕색 고르기가 꺼지고, 다른 그림으로 가면 앞서 고른 바탕색이 이어진다', async ({ page }) => {
  const server = newServer({ app_icon: { face: '01', bg: 'ochre' } });
  await openProfile(page, server);
  await openRow(page);
  await face(page, '02').click();
  for (const id of ['own', 'ink', 'green', 'khaki', 'ochre', 'chestnut']) { await expect(bg(page, id)).toBeDisabled(); await expect(bg(page, id)).toHaveAttribute('aria-checked', 'false'); }
  await expect(sum(page)).toHaveText('강아지 3');
  await expect.poll(async () => (await shown(page)).custom).toBe(true);
  await face(page, '03').click();
  await expect(bg(page, 'ochre')).toBeEnabled();
  await expect(bg(page, 'ochre')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => shown(page)).toMatchObject({ custom: true, back: '#a07c45' });
});

for (const [mode, name] of [['down', '연결이 끊김'], ['refuse', '서버가 거절(DB 적용 전)']]) {
  test(`저장 실패(${name}): 앞서 고른 아이콘으로 되돌리고 한 줄 알린다`, async ({ page }) => {
    const server = newServer({ app_icon: { face: '03', bg: 'green' } });
    await openProfile(page, server);
    await openRow(page);
    server.mode = mode;
    await face(page, '06').click();
    await expect(page.getByText('아이콘을 저장하지 못해 앞서 선택한 것으로 되돌렸어요.')).toBeVisible();
    await expect(face(page, '03')).toHaveAttribute('aria-checked', 'true');
    await expect(sum(page)).toHaveText('강아지 4 · 초록');
    await expect.poll(() => shown(page)).toEqual({ same: true, custom: true, favicon: true, back: '#6d8d66' });
    expect(server.prefs.app_icon).toEqual({ face: '03', bg: 'green' });
    // 다시 되면 그때 고른 것이 저장된다.
    server.mode = 'ok';
    await face(page, '05').click();
    await expect.poll(() => server.prefs.app_icon).toEqual({ face: '05', bg: 'green' });
  });
}

for (const [name, width, height] of SIZES) {
  test(`켤 때 기본 아이콘이 보였다가 바뀌지 않는다 ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const server = newServer({ app_icon: { face: '04', bg: 'own' } });
    const user = await wire(page, server);
    // 매 화면 칠하기 직전에, 보이는 앱 아이콘이 어떤 그림이었는지 모두 적는다.
    await page.addInitScript(() => {
      const seen = window.__iconSeen = new Set();
      const look = () => {
        for (const img of document.querySelectorAll('.brand-icon, .sidebar-brand > img, .head-mark > img')) {
          if (img.checkVisibility({ visibilityProperty: true, opacityProperty: true })) seen.add(img.getAttribute('src').startsWith('data:') ? 'picked' : 'default');
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await openSignedIn(page, appOrigin + '/app/?view=home', user.email);
    await expect(page.locator('.sidebar-brand > img')).toHaveAttribute('src', /^data:/);
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
    // 화면 기억 답을 붙잡아 두고 다시 켠다: 확인 중 카드가 보이는 동안에도 기본 그림이 나오지 않아야 한다.
    let release; server.hold = new Promise(r => { release = r; });
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('.brand-icon')).toBeAttached();
    await expect(page.locator('body')).not.toHaveClass(/kptu-session-pending/);
    await expect(page.locator('.brand-icon')).toBeHidden();
    release();
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
    await expect(page.locator(width <= 760 ? '#homeView .head-mark > img' : '.sidebar-brand > img')).toBeVisible();
    expect(await page.evaluate(() => [...window.__iconSeen])).toEqual(['picked']);
  });
}

test('고른 바탕색의 ✓는 어두운 화면에서도 보인다(짙은 칸 위 흰색)', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openProfile(page, newServer());
  await openRow(page);
  await expect(bg(page, 'ink')).toHaveAttribute('aria-checked', 'true');
  expect(await bg(page, 'ink').locator('.ui-swatch-fill').evaluate(el => { const s = getComputedStyle(el, '::after'); return [s.content, s.color]; })).toEqual(['"✓"', 'rgb(255, 255, 255)']);
});

test.describe('폰 앱', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true });
  async function phone(page, answer) {
    await page.addInitScript(reply => {
      const listeners = [];
      window.__sent = [];
      window.KPTUAppShell = {
        postMessage(m) { window.__sent.push(String(m)); if (m === 'app-icon:state' && reply) setTimeout(() => listeners.forEach(fn => fn({ data: reply })), 0); },
        addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
      };
    }, answer);
  }
  const iconSent = page => page.evaluate(() => window.__sent.filter(m => m.startsWith('app-icon:set')));
  const NOTE = '폰 첫 화면 아이콘은 잠깐 사라졌다 나올 수 있어요';
  test('할 수 있는 앱: 안내 한 줄, 저장된 것만 앱에 알린다', async ({ page }) => {
    const server = newServer();
    await phone(page, 'app-icon:state:{"face":"00","bg":"ink"}');
    await openProfile(page, server);
    await openRow(page);
    await expect(pane(page).getByText(NOTE)).toBeVisible();
    expect(await iconSent(page)).toEqual([]);
    await face(page, '04').click();
    await expect.poll(() => iconSent(page)).toEqual(['app-icon:set:{"face":"04","bg":"ink"}']);
    expect(server.prefs.app_icon).toEqual({ face: '04', bg: 'ink' });
    await face(page, '02').click();
    await expect.poll(() => iconSent(page)).toEqual(['app-icon:set:{"face":"04","bg":"ink"}', 'app-icon:set:{"face":"02","bg":"own"}']);
    server.mode = 'down';
    await face(page, '06').click();
    await expect(page.getByText('아이콘을 저장하지 못해 앞서 선택한 것으로 되돌렸어요.')).toBeVisible();
    expect((await iconSent(page)).length).toBe(2);
  });
  for (const [name, answer] of [['답이 없는 옛 앱', null], ['못 한다고 답한 앱', 'app-icon:state:none']]) {
    test(`${name}: 안내도 알림도 없고 화면 아이콘은 그대로 바뀐다`, async ({ page }) => {
      const server = newServer();
      await phone(page, answer);
      await openProfile(page, server);
      await openRow(page);
      await face(page, '01').click();
      await expect.poll(() => server.prefs.app_icon).toEqual({ face: '01', bg: 'ink' });
      await expect(pane(page).getByText(NOTE)).toBeHidden();
      expect(await iconSent(page)).toEqual([]);
    });
  }
});
