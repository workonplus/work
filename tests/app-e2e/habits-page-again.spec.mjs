import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T } from './helpers/repeat-server.mjs';

// 기능 점검 12/28 7번·9번: 생활 › 습관 — ① 습관이 있어도 머리 줄 [＋ 새 습관]으로 만들 수 있다(설계 docs/design/life-tab.md 3-3) ② 홈에서 누른 것이 다시 들어온 화면에 보인다
// ③ 화면을 연 채 자정(해 넘김)을 넘겨 다시 보이면 새 날을 누를 수 있다 ④ 다시 읽기에 실패해도 보던 카드는 그대로. 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const SIZES = [['폰 412', 412, 860], ['PC 1280', 1280, 900]];
const box = page => page.locator('#habitsView'), cards = page => box(page).locator('[data-repeat-card-item]');
const view = page => page.evaluate(() => window.KPTURouter?.current);
const go = async (page, to) => { await page.evaluate(v => window.KPTURouter.go(v, { source: 'delegated' }), to); await expect.poll(() => view(page)).toBe(to); };
async function open(page, width, height, { query = '?view=habits', now, tracks = [T('c', '책 읽기', { sort: 1 }), T('g', '기타', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 2 })], repeatLine = false } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks });
  await openHome(page, { menuLayout: null, query, repeatLine, ...(now ? { now } : {}), beforeLoad: srv.install });
  return { srv, errors };
}
const seen = page => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

for (const [label, width, height] of SIZES) test.describe(label, () => {
  test('습관이 있어도 머리 줄 [＋ 새 습관]으로 만든다: 이름 칸이 바로 잡히고, 저장하면 새 카드가 보인다', async ({ page }) => {
    const { srv, errors } = await open(page, width, height);
    await expect(cards(page)).toHaveCount(2);
    const add = box(page).locator('.hv-sheet-head button');
    await expect(add).toHaveCount(1); await expect(add).toHaveText('＋ 새 습관');
    await add.click();
    const name = box(page).locator('[data-repeat-name]');
    await expect(name).toBeFocused();
    await name.fill('가짜 산책'); await add.click(); // 한 번 더 눌러도 쓰던 이름은 그대로
    await expect(name).toHaveValue('가짜 산책'); await expect(box(page).locator('[data-repeat-form]')).toHaveCount(1);
    await box(page).locator('[data-repeat-form-save]').click();
    await expect(cards(page)).toHaveCount(3); await expect(cards(page).last()).toContainText('가짜 산책'); await expect(cards(page).last()).toBeInViewport();
    expect(srv.state.tracks.map(t => t.name)).toContain('가짜 산책');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('홈에서 누른 칩이 다시 들어온 습관 화면에 보이고, 그 사이 카드 자리는 비지 않는다', async ({ page }) => {
    const { srv, errors } = await open(page, width, height, { query: '?view=habits', repeatLine: true });
    const today = box(page).locator('[data-hv-paint="2026-10-06"][data-repeat-track="g"]');
    await expect(today).toHaveAttribute('aria-label', /안 함/);
    await go(page, 'home');
    await page.locator('#journalRoot [data-repeat-chip="g"]').click(); await page.locator('#journalRoot [data-day-done]').click(); // 근력 칸의 [했음](HV11)
    await expect.poll(() => srv.state.checks.length).toBe(1);
    // 다시 들어오는 순간부터 카드가 있어야 한다(기다림 줄로 바꿨다 다시 그리지 않음).
    const first = await page.evaluate(() => { window.KPTURouter.go('habits', { source: 'delegated' }); return document.querySelectorAll('#habitsView [data-repeat-card-item]').length; });
    expect(first).toBe(2);
    await expect(today).toHaveAttribute('aria-label', /10\/6 함/);
    expect(errors).toEqual([]);
  });

  test('연 채로 해를 넘겨 화면이 다시 보이면 1월 1일 칸을 누를 수 있고 그 날로 저장된다', async ({ page }) => {
    const { srv, errors } = await open(page, width, height, { now: '2026-12-31T14:58:00Z' }); // 23:58 KST
    const cell = day => box(page).locator(`[data-hv-paint="${day}"][data-repeat-track="g"]`);
    await expect(cell('2026-12-31')).toHaveCount(1); await expect(cell('2027-01-01')).toHaveCount(0);
    await page.clock.setFixedTime(new Date('2026-12-31T15:05:00Z'));
    await seen(page);
    await expect(cell('2027-01-01')).toHaveCount(1);
    await cell('2027-01-01').click(); await expect(cell('2027-01-01')).toHaveAttribute('aria-label', /1\/1 함/);
    await box(page).locator('[data-repeat-card="g"]').click();
    await expect(box(page).locator('[data-repeat-month-label]')).toHaveText(/1월/);
    await expect.poll(() => srv.state.checks.map(c => c.day)).toEqual(['2027-01-01']);
    expect(errors).toEqual([]);
  });

  test('다시 읽지 못하면 보던 카드를 두고 알린다. 쓰던 새 습관 이름도 남는다', async ({ page }) => {
    const { errors } = await open(page, width, height);
    await box(page).locator('.hv-sheet-head button').click(); await box(page).locator('[data-repeat-name]').fill('쓰던 이름');
    await go(page, 'home');
    await page.route('**/rest/v1/app_repeat_tracks**', r => r.request().method() === 'GET' ? r.fulfill({ status: 500, json: { message: 'x' } }) : r.fallback());
    await go(page, 'habits');
    await expect(page.locator('.kptu-notice', { hasText: '습관을 다시 읽지 못했어요' })).toBeVisible();
    await expect(cards(page)).toHaveCount(2); await expect(box(page).locator('[data-repeat-name]')).toHaveValue('쓰던 이름');
    expect(errors).toEqual([]);
  });
});
