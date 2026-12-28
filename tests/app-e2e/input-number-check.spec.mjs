import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer, TODAY } from './helpers/plants-server.mjs';
import { U } from './helpers/wardrobe-server.mjs';
import { farSession } from './helpers/habit-view-fixture.mjs';
import { goalServer, GOAL_NOW, GOAL_FEATURES } from './helpers/goal-server.mjs';
import { fixture as calls, openCalls, ORG, W1 } from './helpers/call-feed-server.mjs';

// 기능 점검 12/28 낮음 묶음과 9번·11번 남은 것: ① 적은 숫자가 말없이 바뀌지 않는다(식물 키 1,5 → 15 · 점수 150 → 100 · 72.6 → 73) ② 저장한 글 [저장] 두 번 = 요청 하나
// ③ 조직을 새로 만들면 통화의 조직 선택에 바로 있다 ④ 없는 조직 주소는 다른 조직을 대신 열지 않는다. 가짜 서버·가짜 이름만.
const SIZES = [['폰 412', 412, 860], ['PC 1280', 1280, 900]];
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', stamp = '2026-09-15T01:00:00Z';
const said = (page, text) => page.locator('.kptu-notice', { hasText: text });

for (const [label, width, height] of SIZES) test.describe(label, () => {
  test('식물 기록 키: 1,5와 -5는 저장하지 않고 알리며, 64.5는 그대로 저장한다', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const srv = plantsServer(page); await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    await page.locator(`#plantsView [data-lw-open="${U(201)}"]`).click(); await page.locator('#plantsView [data-lp-rec-new]').click();
    const sheet = page.locator('.bottom-sheet:has([data-lr-save]), dialog:has([data-lr-save])').first(), cm = sheet.locator('[data-lr-num="measure"]');
    await expect(sheet.locator('[data-lr-day]')).toHaveValue(TODAY);
    await sheet.locator('[data-lr-mark="measure"]').click();
    for (const wrong of ['1,5', '-5']) { await cm.fill(wrong); await sheet.locator('[data-lr-save]').click(); await expect(sheet.locator('[data-lr-say]')).toHaveText('키 숫자를 확인해 주세요.'); await expect(cm).toHaveValue(wrong); expect(srv.t.writes).toEqual([]); }
    await cm.fill('64.5'); await sheet.locator('[data-lr-save]').click(); await expect(sheet).toHaveCount(0);
    await expect.poll(() => JSON.stringify(srv.t.writes)).toContain('64.5');
  });

  test('모의고사 점수: 100이 넘으면 저장하지 않고 알리며, 72.6은 72.6으로 남는다', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const srv = goalServer(page); await openHome(page, { menuLayout: null, query: `?view=goals&goal=${U(1)}`, now: GOAL_NOW, features: GOAL_FEATURES, beforeLoad: async () => { await srv.install(); await farSession(page); } });
    await page.locator('#goalsView [data-gl-mock]').click();
    const sheet = page.locator('#goalMockSheet'), cell = i => sheet.locator(`input[name="s${i}"]`);
    for (let i = 0; i < 5; i++) await cell(i).fill('60');
    await cell(0).fill('150'); await sheet.locator('[data-gl-save]').click();
    await expect(said(page, '점수는 0~100으로')).toBeVisible(); await expect(sheet).toBeVisible(); expect(srv.row(1).body.mocks).toHaveLength(2);
    await cell(0).fill('72.6'); await sheet.locator('[data-gl-save]').click(); await expect(sheet).toHaveCount(0);
    await expect.poll(() => srv.row(1).body.mocks.map(m => m.s[0])).toEqual([72.6, 64, 56]);
  });

  test('저장한 글 [저장]을 거듭 눌러도 요청은 하나이고 알림은 넣었다는 것 하나', async ({ page }) => {
    await page.setViewportSize({ width, height }); await openHome(page);
    const posts = []; let open; const held = new Promise(done => { open = done; });
    await page.route(SB + '/rest/v1/app_reading_items**', async r => {
      if (r.request().method() !== 'POST') return r.fulfill({ json: [] });
      posts.push(r.request().postDataJSON()); await held;
      return r.fulfill({ status: 201, json: [{ id: 'a7083000-0000-4000-8000-000000000001', saved_at: stamp, read_at: null, body_state: 'ok', body_at: stamp, ...posts[0], title: '가짜 글' }] });
    });
    await page.evaluate(() => window.KPTURouter.go('reading', { source: 'delegated' })); await expect(page.locator('#readingView')).toBeVisible();
    await page.locator('[data-rd-add]:visible').first().click(); await page.locator('#rdAddMenu').getByRole('button', { name: '주소로 넣기', exact: true }).click();
    const url = page.locator('#readingView input.rd-url'); await url.fill('example.net/new'); await url.press('Enter'); await url.press('Enter');
    await expect.poll(() => posts.length).toBe(1); open();
    await expect(said(page, '저장한 글에 넣었어요')).toBeVisible(); expect(posts).toHaveLength(1);
    await expect(said(page, '이미 저장한 글에 있어요')).toHaveCount(0);
  });

  test('없는 조직 주소: 다른 조직을 대신 열지 않고 알린다. 보관한 조직은 주소로 열린다', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const orgs = ['가', '나'].map((n, i) => ({ id: `o${i + 1}`, workspace_id: 'w', name: `가짜 ${n} 지부`, active: true, created_by: 'home-test', updated_at: stamp })), away = { ...orgs[0], id: 'o9', name: '가짜 옛 지부', active: false };
    await page.addInitScript(() => { window.__said = []; addEventListener('DOMContentLoaded', () => new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.textContent) window.__said.push(n.textContent); }).observe(document.body, { childList: true, subtree: true })); });
    const install = async () => {
      await page.route(SB + '/rest/v1/app_suborganizations?**', r => { const q = new URL(r.request().url()).searchParams, id = q.get('id'); return r.fulfill({ json: id ? [...orgs, away].filter(o => 'eq.' + o.id === id) : orgs }); });
      await page.route(SB + '/rest/v1/app_suborganization_assignees?**', r => r.fulfill({ json: new URL(r.request().url()).searchParams.get('user_id') ? [{ user_id: 'home-test' }] : orgs.map(o => ({ organization_id: o.id, user_id: 'home-test' })) }));
    };
    await openHome(page, { query: '?view=team&org=gone', beforeLoad: install });
    await expect(page.locator('#soOrganizationList [data-so-org]')).toHaveCount(2);
    await expect.poll(() => page.evaluate(() => window.__said.some(t => /을 찾을 수 없어요\. 이미 삭제했거나 주소가 다를 수 있어요\./.test(t)))).toBe(true);
    await expect(page.locator('#wdTitle')).not.toHaveText(/가짜/); expect(new URL(page.url()).searchParams.get('org')).toBeNull();
    await page.locator('#soOrganizationList [data-so-org="o2"]').click(); await expect(page.locator('#wdTitle')).toHaveText('가짜 나 지부');
    await page.goto(page.url().replace(/org=[^&]*/, 'org=o9')); await page.waitForFunction(() => document.querySelector('#appView')?.classList.contains('kptu-ui-ready')); await expect(page.locator('#wdTitle')).toHaveText('가짜 옛 지부');
  });
});

test('통화 화면을 연 뒤 만든 조직이 조직 선택에 있고, 쓰던 칸은 다시 그리지 않는다', async ({ page }) => {
  const width = 1280, { errors } = await calls(page, { width });
  await openCalls(page, width); await page.locator(`#cfList [data-cf-item="${W1}"]`).click();
  await page.locator('#cfDetail [data-cf-who-open]').click(); await page.locator('#cfDetail [data-cf-who-name]').fill('쓰던 이름');
  const added = { id: '30000000-0000-4000-8000-0000000000c2', workspace_id: 'w', name: '새가짜지부', active: true };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_suborganizations', r => r.fulfill({ json: Number(new URL(r.request().url()).searchParams.get('offset') || 0) ? [] : [{ ...added, id: ORG, name: '예시지부' }, added] }));
  const read = Promise.all(['app_suborganizations', 'app_suborganization_assignees'].map(t => page.waitForResponse(r => new URL(r.url()).pathname === `/rest/v1/${t}`)));
  await page.evaluate(() => window.dispatchEvent(new Event('kptu:suborganization-updated'))); await read;
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done)))); // 받은 답을 화면 값에 넣은 뒤
  await expect(page.locator('#cfDetail [data-cf-who-name]')).toHaveValue('쓰던 이름');
  await page.locator('#cfDetail [data-cf-who-pick]').click();
  await expect(page.locator('#areaOrgPickSheet')).toBeVisible();
  await page.locator('#areaOrgPickSheet [data-sheet-search]').fill('새가짜');
  await expect(page.locator('#areaOrgPickSheet').getByText('새가짜지부').first()).toBeVisible();
  expect(errors).toEqual([]);
});
