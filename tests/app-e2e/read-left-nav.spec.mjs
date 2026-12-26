// RLN1(2026-12-10 사용자 결정, 요청 4014 "바로 이것부터"): PC 왼쪽 메뉴 [읽기] 아래 줄은 아래 막대와 같은 [읽을 거리 · 저장한 글 · 밑줄 · 메모]
// (메뉴 표 menu-model.mjs navRowsOf 한 곳 — 두 벌 목록 없음). 추천·아스날은 왼쪽 줄이 아니라 '읽을 거리' 줄이 맡는 화면(제목 '읽을 거리 ▾' 고르기).
// 한 묶음 안 줄은 같은 모양이고(회색 칸 = 운영자 표시 없음) 지금 보는 줄 하나만 '왼쪽 막대 + 옅은 바탕'(선택 표시 규칙, --ds-select-bg·--kptu-shadow-select).
// 옛 주소(?view=recs·arsenal·reading&tab=marks)로 열어도 그 화면 그대로, 왼쪽은 그 화면을 맡는 줄이 고른 줄. 폰 412는 아래 막대가 같은 구성.
// RBP1(2026-12-10 사용자 "pc에서 하단 탭을 보여주면 어떡해"): PC 틀에는 아래 막대가 없다 — 이 줄이 그 일을 한다.
// 같은 종류 전수: 왼쪽 하위 줄이 있는 모든 묶음(일정·파일·읽기·조직·사업)에서 고른 줄은 묶음마다 하나 이하, 운영자 표시 0개, 왼쪽 막대는 메뉴 전체에서 하나
// (하위 줄이 있는 칸 머리에 새던 막대 — desktop-ui.css .nav-btn.active — 도 같은 원인 '고른 표시 둘'이라 같이 고침).
// 서버는 page.route로 흉내 낸다(운영자 기능 키 있음, 자료는 빈 목록).
import { appOrigin } from './helpers/test-origin.mjs';
import { asUser } from './helpers/session-login.mjs'; // 시험 도구가 full_app(돌아보기 = 읽을 거리 고르기 넷째 칸, P11)을 더하지 않는 진짜 새 계정
import { test, expect } from '@playwright/test';
import { serveBuiltShell } from './helpers/built-shell.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import { NOTE_CELLS_NO_FEED, NOTE_CELLS } from './helpers/note-view.mjs';

const origin = appOrigin;
const SHOTS = process.env.RLN1_SHOTS ? 'docs/design/screens/rln1/' : 'test-results/';
const ROWS = NOTE_CELLS;
async function boot(page, path, { features = ['outside', 'arsenal', 'full_app'] } = {}) {
  await serveBuiltShell(page, origin);
  const user = { id: 'rln-user', email: 'rln@example.org' }, workspace = { id: 'rln-workspace', name: 'QA', slug: 'qa' };
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**', route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname; let data = [];
    if (p === '/auth/v1/token') data = { access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user };
    else if (p === '/auth/v1/user') data = user;
    else if (p === '/rest/v1/app_workspace_members') data = [{ workspace_id: workspace.id, user_id: user.id, role: 'owner' }];
    else if (p === '/rest/v1/app_workspaces') data = [workspace];
    else if (p === '/rest/v1/app_profiles') data = [{ user_id: user.id, display_name: 'QA', notify_prefs: null }];
    else if (p === '/rest/v1/rpc/app_my_features') data = features;
    else if (p === '/functions/v1/push-notifications') data = { enabled: false, web_enabled: false, native_enabled: false, public_key: 'qa' };
    else if (p.startsWith('/functions/')) data = { connected: false, enabled: false, items: [], tasks: [], events: [], calendars: [] };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
  });
  await openSignedIn(page, origin + `/app/${path}`, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
}
const nav = page => page.locator('#appView>.app-nav');
const readRows = page => nav(page).locator('[data-nav-sub="note"] .nav-sub-btn');
const current = page => page.evaluate(() => window.KPTURouter?.current);
// 지금 보는 줄 = .active 또는 aria-current. 이름(보이는 글자)으로 돌려준다.
const picked = loc => loc.evaluateAll(rows => rows.filter(r => r.matches('.active,[aria-current]')).map(r => r.textContent.trim()));
// 고른 줄 모양: 옅은 바탕(--ds-select-bg) + 왼쪽 막대(--kptu-shadow-select), 나머지 줄은 바탕 없음.
async function look(page) {
  return readRows(page).evaluateAll(rows => {
    const probe = document.createElement('i'); probe.style.background = 'var(--ds-select-bg)'; document.body.append(probe);
    const want = getComputedStyle(probe).backgroundColor; probe.remove();
    return rows.map(r => { const s = getComputedStyle(r); return { on: r.matches('.active,[aria-current]'), sel: s.backgroundColor === want, bar: /inset/.test(s.boxShadow) || s.boxShadow.includes('px 0px 0px'), clear: s.backgroundColor === 'rgba(0, 0, 0, 0)', ops: r.classList.contains('ds-ops-only') }; });
  });
}
// 왼쪽 막대(--kptu-shadow-select, inset 그림자)가 보이는 메뉴 줄 이름들.
const barred = page => nav(page).locator('a,button').evaluateAll(els => els.filter(e => e.getClientRects().length && /inset/.test(getComputedStyle(e).boxShadow)).map(e => e.textContent.trim()));
async function onlyOne(page, name) {
  await expect.poll(() => picked(readRows(page))).toEqual([name]);
  await page.mouse.move(0, 0);
  for (const r of await look(page)) {
    expect(r.ops).toBe(false);
    if (r.on) { expect(r.sel).toBe(true); expect(r.bar).toBe(true); } else expect(r.clear).toBe(true);
  }
  expect(await barred(page)).toEqual([name]); // [읽기] 머리에도 막대 없음
}

test('PC 1280: 왼쪽 [읽기] 아래 줄 = 아래 막대와 같은 여섯 줄·순서, 회색 칸 없음, 고른 줄 하나만', async ({ page }) => {
  test.setTimeout(60000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 860 });
  await boot(page, '?view=outside');
  await expect(readRows(page)).toHaveText(ROWS);
  await expect(page.locator('[data-read-bar]')).toHaveCount(0); // RBP1: PC 틀에는 아래 막대가 없다(이 줄이 같은 일)
  await onlyOne(page, '읽을 거리');
  await page.screenshot({ path: `${SHOTS}pc-1280-outside.png` });
  // 왼쪽 줄을 누르면 그 자리, 고른 줄은 늘 하나.
  for (const [name, view, nv] of [['저장한 글', 'reading', null], ['밑줄·메모', 'basket', 'highlight'], ['보드', 'basket', 'board'], ['달력', 'basket', 'calendar'], ['노트', 'basket', 'folder'], ['저장한 글', 'reading', null], ['읽을 거리', 'recs', null]]) {
    await readRows(page).getByText(name, { exact: true }).click();
    await expect.poll(() => current(page)).toBe(view);
    await expect.poll(() => new URL(page.url()).searchParams.get('nv')).toBe(nv);
    await onlyOne(page, name);
    await expect(page.locator('[data-read-bar]')).toHaveCount(0); // RBP1: 어느 화면에서도 아래 막대 없음
  }
  // 아스날·돌아보기·전체(제목 고르기)에서도 왼쪽은 '읽을 거리' 줄.
  for (const view of ['review', 'outside', 'arsenal']) {
    await page.locator('[data-read-pick]:visible').click();
    await page.locator(`#readPickMenu [data-read-pick-view="${view}"]`).click();
    await expect.poll(() => current(page)).toBe(view);
    await onlyOne(page, '읽을 거리');
  }
  await page.screenshot({ path: `${SHOTS}pc-1280-arsenal.png` });
  expect(errors).toEqual([]);
});

for (const [path, view, name] of [['?view=recs', 'recs', '읽을 거리'], ['?view=arsenal', 'arsenal', '읽을 거리'], ['?view=reading&tab=marks', 'basket', '밑줄·메모'], ['?view=reading&tab=memos', 'basket', '밑줄·메모'], ['?view=basket&pane=note', 'basket', '노트'], ['?view=basket&pane=note&nv=board', 'basket', '보드'], ['?view=reading', 'reading', '저장한 글']]) {
  test(`PC 1280: 옛 주소 ${path} — 그 화면 그대로, 왼쪽은 '${name}' 줄 하나만`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await boot(page, path);
    await expect.poll(() => current(page)).toBe(view);
    await expect(page.locator(`#${view}View`)).toBeVisible();
    await expect(readRows(page)).toHaveText(ROWS);
    await onlyOne(page, name);
  });
}

test('PC 1280: 운영자 기능이 없으면 읽을 거리 줄만 빠짐 — 폰 아래 막대와 같은 구성', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  asUser(page); await boot(page, '?view=reading', { features: [] });
  await expect(readRows(page)).toHaveText(NOTE_CELLS_NO_FEED);
  await expect(page.locator('[data-read-bar]')).toHaveCount(0); // RBP1
  await onlyOne(page, '저장한 글');
});

// 같은 종류 전수: 왼쪽 하위 줄이 있는 묶음마다 고른 줄은 하나 이하이고 운영자 표시(회색 칸)는 없다. 왼쪽 막대는 메뉴 전체에서 하나(칸 머리 막대 없음).
for (const path of ['?view=calendar', '?view=tasks', '?view=files', '?view=library', '?view=team', '?view=meetings', '?view=recs', '?view=reading&tab=marks']) {
  test(`PC 1280 전수 ${path}: 하위 줄 묶음마다 고른 줄 하나 이하, 회색 칸 없음`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await boot(page, path);
    await expect(nav(page).locator('.nav-sub-btn').first()).toBeVisible();
    const boxes = await nav(page).locator('.nav-sub').evaluateAll(bs => bs.map(b => ({ n: [...b.querySelectorAll('.nav-sub-btn')].filter(r => r.matches('.active,[aria-current]')).length, ops: b.querySelectorAll('.ds-ops-only').length })));
    expect(boxes.length).toBeGreaterThanOrEqual(4);
    for (const b of boxes) { expect(b.n).toBeLessThanOrEqual(1); expect(b.ops).toBe(0); }
    await page.mouse.move(0, 0);
    expect(await barred(page)).toHaveLength(1); // 왼쪽 막대(고른 표시)는 메뉴 전체에서 지금 보는 줄 하나 — 칸 머리에는 없다
  });
}

test('폰 412: [읽기] 아래 막대 = 왼쪽 줄과 같은 여섯 칸·순서, 추천에서도 [읽을 거리] 칸', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await boot(page, '?view=recs');
  await expect.poll(() => current(page)).toBe('recs');
  await expect(page.locator('[data-read-bar]:visible .ds-seg-btn')).toHaveText(ROWS);
  await expect(page.locator('[data-read-bar]:visible [aria-pressed="true"]')).toHaveText(['읽을 거리']);
  await page.screenshot({ path: `${SHOTS}phone-412-recs.png` });
});
