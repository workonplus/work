import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, REPEAT_TODAY } from './helpers/repeat-server.mjs';
// 기능 점검 12/28: 홈 습관 줄과 생활 › 습관은 같은 체크를 따로 들고 있다. 한쪽에서 체크한 뒤 다른 쪽을 열면 옛 모습으로 남아,
// 다시 누르면 뜻과 거꾸로 저장됐다(이미 한 것을 또 '했음'으로 보내 그대로 남음). 다른 쪽이 쓴 뒤에 열면 다시 읽는다. 가짜 서버만.
const TRACKS = [T('c', '책 읽기', { sort: 1 })];
const view = page => page.evaluate(() => window.KPTURouter?.current);
const go = async (page, name) => { await page.evaluate(v => window.KPTURouter.go(v), name); await expect.poll(() => view(page)).toBe(name); };
const chip = page => page.locator('#journalRoot [data-journal-repeat] [data-repeat-chip="c"]');
const cell = page => page.locator(`#habitsView [data-repeat-item="c"] [data-hv-paint="${REPEAT_TODAY}"]`);
const saved = srv => srv.state.checks.find(c => c.track_id === 'c' && c.day === REPEAT_TODAY);

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 홈에서 체크한 뒤 습관 화면을 열면 그 체크가 보이고, 다시 누르면 풀린다(거꾸로 저장되지 않음) · 반대 방향도`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const srv = repeatServer(page, { tracks: TRACKS, checks: [] });
    await openHome(page, { repeatLine: true, menuLayout: null, query: '?view=habits', beforeLoad: srv.install });
    await expect.poll(() => view(page)).toBe('habits');
    await expect(page.locator('#habitsView [data-repeat-card="c"]')).toBeVisible(); // 습관 화면이 체크 없는 모습을 한 번 읽어 둔다
    await go(page, 'home');
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'false');
    await chip(page).click();
    await expect.poll(() => !!saved(srv)).toBe(true);
    // 습관 화면으로: 홈에서 한 체크가 보여야 하고, 그 칸을 누르면 풀려야 한다
    await go(page, 'habits');
    await page.locator('#habitsView [data-repeat-card="c"]').click();
    await expect(cell(page)).toBeVisible();
    await cell(page).click();
    await expect.poll(() => saved(srv)).toBeUndefined();
    // 반대 방향: 습관 화면에서 푼 것이 홈 줄에 보인다
    await go(page, 'home');
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'false');
    await chip(page).click();
    await expect.poll(() => !!saved(srv)).toBe(true);
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });
}
