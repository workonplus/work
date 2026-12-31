import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// NAV-프로필안수집(2026-11-29 19:59 사용자 "통화 텔레그램 소식은 아예 내 프로필을 누르면 나오게 하라는 말"):
// - [통화]·[텔레그램 소식]은 폰 [메뉴] 창 칩 줄·PC 계정 메뉴에 없다(메뉴 칸에도 없다 — nav-files-reading-merge.spec.mjs).
// - 내 프로필 화면 안 묶음 '소식'의 줄 [통화 ›]로만 있다. 누르면 그 화면, 뒤로가기는 내 프로필 첫 화면.
// - 서버 기능 목록(app_my_features)에 그 키가 없는 사람은 묶음·줄이 없고, 있는 사람은 첫 화면을 그릴 때 이미 있다(나중에 끼어들지 않음).
// 가짜 서버·합성 자료만 쓴다(openHome).

const PANEL = { calls: '#callsView', telegram: '#telegramView' };
const current = page => page.evaluate(() => window.KPTURouter?.current);

// 내 프로필 첫 화면에 '설정 줄'이 처음 생긴 순간의 '소식' 줄 수와, 그 뒤 본 가장 큰 '소식' 줄 수를 적는다.
async function watchRoot(page) {
  // 요청 4315의 [잠금] 줄('앱' 묶음, data-ps-goto=lock)은 소식 줄이 아니라 빼고 센다.
  await page.addInitScript(() => {
    window.__psFeeds = { first: null, max: 0 };
    const look = () => {
      const root = document.querySelector('#psRoot');
      if (!root) return;
      const n = root.querySelectorAll('[data-ps-goto]:not([data-ps-goto="lock"])').length;
      if (window.__psFeeds.first === null && root.querySelector('[data-ps-open]')) window.__psFeeds.first = n;
      window.__psFeeds.max = Math.max(window.__psFeeds.max, n);
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  });
}
async function accountNames(page, width) {
  if (width > 760) {
    await page.locator('#appView>.app-topline [data-account-open]').click();
    const rows = page.locator('.account-panel:not([hidden]) .account-action:visible');
    await expect(rows.first()).toBeVisible();
    return rows.evaluateAll(list => list.map(el => (el.querySelector('.account-action-name') || el).textContent.trim()));
  }
  await page.locator('#mobileMenuTab').click();
  const rows = page.locator('#mobileAccountGroup .account-action:visible');
  await expect(rows.first()).toBeVisible();
  return rows.evaluateAll(list => list.map(el => (el.querySelector('.account-action-name') || el).textContent.trim()));
}
async function openProfile(page, width) {
  if (width > 760) {
    if (!await page.locator('.account-panel:not([hidden])').count()) await page.locator('#appView>.app-topline [data-account-open]').click();
    await page.locator('.account-panel:not([hidden]) [data-profile-open]').click();
  } else {
    if (await page.locator('#mobileMenu').isHidden()) await page.locator('#mobileMenuTab').click();
    await page.locator('#mobileAccountGroup [data-profile-open]').click();
    await expect(page.locator('#mobileMenu')).toBeHidden();
  }
  await expect.poll(() => current(page), { timeout: 15000 }).toBe('profile');
  await expect(page.locator('#psRoot [data-ps-open="name"]')).toBeVisible({ timeout: 15000 });
}

for (const width of [412, 1280]) test(`${width}: 메뉴 창·계정 메뉴에 통화·텔레그램 소식 없음, 내 프로필 '소식' 묶음 [통화] 줄 → 그 화면 → 뒤로가기로 내 프로필`, async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: width > 760 ? 900 : 860 });
  await watchRoot(page);
  await openHome(page, { menuLayout: null });
  const names = await accountNames(page, width);
  expect(names[0]).toBe('내 프로필');
  expect(names).not.toContain('통화');
  expect(names).not.toContain('텔레그램 소식');
  await expect(page.locator('[data-account-view]')).toHaveCount(0);
  await openProfile(page, width);
  // 첫 화면은 칸마다 서버 요약이 올 때 통째로 다시 그려진다(같은 모양) — 그래서 한 번에 읽는 #psRoot 안에서 잰다.
  const shape = () => page.locator('#psRoot').evaluate(root => {
    const group = [...root.querySelectorAll('.sl-group')].find(g => g.querySelector('[data-ps-goto]:not([data-ps-goto="lock"])'));
    if (!group) return null;
    const title = group.previousElementSibling?.matches('.sl-group-title') ? group.previousElementSibling.textContent.trim() : '';
    const rows = [...group.querySelectorAll('[data-ps-goto]:not([data-ps-goto="lock"])')];
    const name = root.querySelector('[data-ps-open="name"]').getBoundingClientRect().height;
    return {
      groups: root.querySelectorAll('.sl-group:has([data-ps-goto]:not([data-ps-goto="lock"]))').length, title,
      titles: [...root.querySelectorAll('.sl-group-title')].map(t => t.textContent.trim()),
      rows: rows.map(r => [r.dataset.psGoto, r.querySelector('.sl-label')?.textContent.trim(), r.matches('.sl-row.sl-nav') && !!r.querySelector('.sl-chev'),
        Math.abs(r.getBoundingClientRect().height - name) <= 1]),
    };
  });
  await expect.poll(shape).toEqual({ groups: 1, title: '소식', titles: ['앱', '자료', '업무', '소식'], // 업무 = 요청 3838 LB5 '주간 보고 폴더'
    // 다른 줄과 같은 꼴(공용 설정 줄 › , 같은 높이).
    rows: [['calls', '통화', true, true]] });
  // 첫 화면을 그린 순간 이미 그 줄(나중에 끼어들지 않음).
  expect(await page.evaluate(() => window.__psFeeds.first)).toBe(1);
  await page.locator('#profileView').screenshot({ path: `test-results/profile-holds-feeds-${width}.png` });
  await expect(page.locator('#psRoot')).not.toContainText('텔레그램 소식'); // 요청 5420: 텔레그램 소식 메뉴는 없앴다
  for (const v of ['calls']) {
    await page.locator(`#psRoot [data-ps-goto="${v}"]`).click();
    await expect.poll(() => current(page), { timeout: 15000 }).toBe(v);
    await expect(page.locator(PANEL[v])).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`[?&]view=${v}(?:&|$)`));
    await page.goBack();
    await expect.poll(() => current(page)).toBe('profile');
    await expect(page.locator('#psRoot [data-ps-goto]:not([data-ps-goto="lock"])')).toHaveCount(1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

for (const width of [412, 1280]) test(`${width}: 기능 없는 계정 — 계정 메뉴·내 프로필 어디에도 통화·텔레그램 소식 없음, 열 때 줄이 생기지 않음`, async ({ page }) => {
  await page.setViewportSize({ width, height: width > 760 ? 900 : 860 });
  await watchRoot(page);
  await openHome(page, { menuLayout: null, features: [] });
  const names = await accountNames(page, width);
  expect(names).not.toContain('통화');
  expect(names).not.toContain('텔레그램 소식');
  await openProfile(page, width);
  await expect(page.locator('#psRoot .sl-group-title')).toHaveText(['앱', '자료']); // OPS-생활주간운영자만(요청 4882번): '업무'(주간 보고 폴더)는 weekly_report 키가 있을 때만
  await expect(page.locator('#psRoot [data-ps-goto]:not([data-ps-goto="lock"])')).toHaveCount(0);
  await expect(page.locator('#psRoot')).not.toContainText('통화');
  expect(await page.evaluate(() => window.__psFeeds)).toEqual({ first: 0, max: 0 });
});

for (const v of ['calls', 'telegram']) test(`옛 주소 ?view=${v}는 그대로 그 화면(기능 있는 계정)`, async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await openHome(page, { menuLayout: null, query: `?view=${v}` });
  await expect.poll(() => current(page), { timeout: 15000 }).toBe(v);
  await expect(page.locator(PANEL[v])).toBeVisible();
});
