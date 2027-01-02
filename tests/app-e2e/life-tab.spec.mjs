import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T } from './helpers/repeat-server.mjs';

// LIFE-L1(요청 #4634, 2026-12-17 사용자 "생활 추천대로", docs/design/approved/life-tab.md · docs/design/life-tab.md 6절):
// 하단바 [생활] 칸(일정 뒤, 9칸) + 생활 화면 틀([습관|옷장|식물], 눌러서만 옮김, 뒤로가기 = 이전 화면) + 생활 › 습관(홈 습관 시트와 같은 카드·칠하기).
// 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
test.use({ hasTouch: true });
const TRACKS = [T('b', '물 마시기', { fields: { number_unit: '잔' }, sort: 1 }), T('c', '책 읽기', { sort: 2 })];
const view = page => page.evaluate(() => window.KPTURouter?.current);
const writes = s => s.state.calls.filter(c => c.method !== 'GET');

async function open(page, width, height, query = '?view=habits') {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, checks: [] });
  await openHome(page, { menuLayout: null, query, beforeLoad: srv.install });
  await expect.poll(() => view(page)).toBe(query.replace('?view=', ''));
  return { srv, errors };
}
async function swipe(page, dx) {
  const cdp = await page.context().newCDPSession(page);
  const y = 430, x0 = 206 - dx / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / 6, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('폰 412: 하단바 9칸([생활]은 일정 뒤), 글자 안 잘림·가로 넘침 없음, 생활 칸이 눌린 칸', async ({ page }) => {
  const { errors } = await open(page, 412, 860);
  const bar = page.locator('#appView .mobile-tabs');
  await expect(bar.locator('button span')).toHaveText(['홈', '노트', '일정', '생활', '파일', '조직·사업', '메뉴']);
  const m = await bar.evaluate(el => ({ clipped: [...el.querySelectorAll('button span')].filter(s => s.scrollWidth > s.clientWidth).map(s => s.textContent), over: document.documentElement.scrollWidth - innerWidth, w: [...el.querySelectorAll('button')].map(b => Math.round(b.getBoundingClientRect().width)) }));
  expect(m.clipped).toEqual([]); expect(m.over).toBeLessThanOrEqual(0);
  await expect(bar.locator('button[data-menu-id="life"]')).toHaveAttribute('aria-current', /page|true/);
  expect(errors).toEqual([]);
});

test('폰 412: 생활 칸 열기 → [습관|옷장|식물] 하위 탭이 하단바 위, 습관 카드·칠하기(서버 저장), 탭 누르기·좌우로 밀어도 그대로·뒤로가기', async ({ page }) => {
  const { srv, errors } = await open(page, 412, 860, '?view=home');
  await page.locator('#appView .mobile-tabs button[data-menu-id="life"]').click();
  await expect.poll(() => view(page)).toBe('habits');
  const tabs = page.locator('#habitsView > [data-menu-sub-tabs]');
  await expect(tabs.locator('button')).toHaveText(['습관', '옷장', '식물', '일기', '휴식', '경조사', '공부']);
  const geo = await page.evaluate(() => { const s = document.querySelector('#habitsView > [data-menu-sub-tabs]').getBoundingClientRect(), b = document.querySelector('#appView .mobile-tabs').getBoundingClientRect(); return { gap: b.top - s.bottom, over: document.documentElement.scrollWidth - innerWidth }; });
  expect(geo.gap).toBeGreaterThanOrEqual(-1); expect(geo.gap).toBeLessThan(40); expect(geo.over).toBeLessThanOrEqual(0);
  // 이 줄 몫(--kptu-switch-dock)을 화면 아래에 고정된 다른 것(알림·올리기 줄 등)이 비워 둔다 — [파일] 칸과 같은 규칙.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kptu-switch-dock').trim())).toBe('44px');
  // 홈 시트와 같은 카드 renderer: 카드 둘, 같은 머리 글자
  const cards = page.locator('#habitsView [data-repeat-card-item]');
  await expect(cards).toHaveCount(2);
  await expect(page.locator('#habitsView .hv-sheet-head b')).toHaveText('습관');
  // 칠하기: 책 읽기 카드 체크 칸 하나 → 서버 쓰기
  const before = writes(srv).length;
  await page.locator('#habitsView [data-repeat-card="c"]').click();
  await page.locator('#habitsView [data-repeat-item="c"] [data-hv-paint="2026-10-05"]').click();
  await expect.poll(() => writes(srv).length).toBeGreaterThan(before);
  await page.locator('#habitsView [data-repeat-detail-back]').click();
  await expect(cards).toHaveCount(2);
  // 탭 누르기: 옷장 → 식물
  await tabs.getByRole('button', { name: '옷장' }).click();
  await expect.poll(() => view(page)).toBe('wardrobe');
  await page.locator('#wardrobeView > [data-menu-sub-tabs]').getByRole('button', { name: '식물' }).click();
  await expect.poll(() => view(page)).toBe('plants');
  // 좌우로 밀어도 옆 칸으로 가지 않는다(2027-01-01 사용자 결정: 의도하지 않은 이동이 잦음). 칸은 눌러서만 옮긴다.
  // 화면이 바뀐 차례를 모두 적어 두고, 누른 것만 있는지 끝에 한 번에 본다(밀기 때문에 옮겨 갔다면 그 사이에 더 적힌다).
  await page.evaluate(() => { window.__views = []; window.addEventListener('kptu:view-changed', e => window.__views.push(e.detail.view)); });
  const pressed = [['옷장', 'wardrobe'], ['일기', 'diary'], ['휴식', 'mind'], ['경조사', 'occasions'], ['공부', 'study'], ['습관', 'habits'], ['식물', 'plants']];
  for (const [name, id] of pressed) {
    await page.locator('[data-menu-sub-tabs="life"]:visible').getByRole('button', { name, exact: true }).click();
    await expect.poll(() => view(page)).toBe(id);
    for (const dx of [-140, 140]) { await swipe(page, dx); await page.evaluate(() => import('./gesture-claim.js').then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))); expect(await view(page), `${name} ${dx}`).toBe(id); }
  }
  expect(await page.evaluate(() => window.__views)).toEqual(pressed.map(x => x[1]));
  await page.locator('#plantsView > [data-menu-sub-tabs]').getByRole('button', { name: '옷장' }).click();
  await expect.poll(() => view(page)).toBe('wardrobe');
  await page.locator('#wardrobeView > [data-menu-sub-tabs]').getByRole('button', { name: '습관' }).click();
  await expect.poll(() => view(page)).toBe('habits');
  await expect(cards).toHaveCount(2);
  // 뒤로가기 = 이전 화면(옷장 ← 식물 ← 옷장 ← …): 한 번 → 옷장 앞 화면
  await page.goBack();
  await expect.poll(() => view(page)).toBe('wardrobe');
  expect(errors).toEqual([]);
});

test('폰 412: 습관 카드를 열면 세부, 뒤로가기는 카드 목록, 한 번 더는 이전 화면', async ({ page }) => {
  const { errors } = await open(page, 412, 860, '?view=home');
  await page.locator('#appView .mobile-tabs button[data-menu-id="life"]').click();
  await expect.poll(() => view(page)).toBe('habits');
  await page.locator('#habitsView [data-repeat-card="c"]').click();
  await expect(page.locator('#habitsView [data-repeat-item="c"]')).toHaveCount(1);
  await page.goBack();
  await expect(page.locator('#habitsView [data-repeat-card-item]')).toHaveCount(2);
  expect(await view(page)).toBe('habits');
  await page.goBack();
  await expect.poll(() => view(page)).toBe('home');
  expect(errors).toEqual([]);
});

test('PC 1280: 왼쪽 메뉴 [생활] 아래 하위 줄 습관·옷장·식물, 습관 카드는 시트 없이 화면 안', async ({ page }) => {
  const { errors } = await open(page, 1280, 900);
  const nav = page.locator('#appNav');
  await expect(nav.locator('.nav-btn[data-menu-id="life"]')).toHaveText('생활');
  await expect(nav.locator('[data-nav-sub="life"] .nav-sub-btn')).toHaveText(['습관', '옷장', '식물', '일기', '휴식', '경조사', '공부']);
  await expect(page.locator('#habitsView [data-repeat-card-item]')).toHaveCount(2);
  await expect(page.locator('#repeatPanel, #repeatSheet[open]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await nav.locator('[data-nav-sub="life"] .nav-sub-btn', { hasText: '옷장' }).click();
  await expect.poll(() => view(page)).toBe('wardrobe');
  expect(errors).toEqual([]);
});
