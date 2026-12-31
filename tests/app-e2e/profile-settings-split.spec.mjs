// 요청 5505번(2026-12-31 사용자 결정): 내 프로필 = 나와 내 기록, 설정 = 앱이 보이고 움직이고 이어지는 방식.
// - 줄은 두 화면을 합쳐 한 번씩만 있다. - 옮긴 장의 옛 주소·옛 부름은 설정의 같은 장을 열고, 뒤로가기 한 번이 앞 화면이다.
// 가짜 서버·합성 자료만 쓴다(openHome).
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {viewReady} from './helpers/view-ready.mjs';

const FEATURES = ['calls', 'telegram', 'outside', 'life', 'weekly_report', 'tg_send', 'tg_bot', 'dev_inbox', 'blog'];
const MOVED = ['home', 'edit', 'push', 'drive', 'mcp', 'tgsend', 'tgbot', 'tgroom', 'weekly'];
const at = page => page.evaluate(() => [window.KPTURouter.current, window.KPTURouter.sub]);
const go = (page, view, sub) => page.evaluate(([v, s]) => { window.KPTURouter.go(v, {source: 'delegated', sub: s}); }, [view, sub]);
const labels = (page, view) => page.locator(`#${view}View [data-ps-page=""] .sl-label`).allTextContents();
const wide = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

for (const width of [412, 1280]) test(`줄은 두 화면에 한 번씩만 (${width}px)`, async ({page}) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: 900});
  await openHome(page, {features: FEATURES, query: '?view=profile'});
  await viewReady(page, 'profile');
  await expect(page.locator('#psRoot [data-ps-logout]')).toBeVisible();
  const mine = await labels(page, 'profile');
  expect(mine).toEqual(['이름', '통화', '블로그', '내 기록 백업', '사용 현황', '계정', '로그아웃']);
  expect(await wide(page)).toBe(false);
  await go(page, 'settings');
  await viewReady(page, 'settings');
  await expect(page.locator('#settingsView [data-theme-open]')).toBeVisible();
  const app = await labels(page, 'settings');
  expect(app).toEqual(['화면 색', '앱 아이콘', '메뉴 수정', '홈 칸', '글쓰기 손잡이', '알림 설정', '잠금', '폰·음성',
    '구글 드라이브', 'AI 연결', '텔레그램 봇 연결', '텔레그램 보내기', '텔레그램 방·이름', '주간 보고 폴더', '의견 보내기', '앱 정보', '가입자 현황', '받은 의견']);
  expect(await wide(page)).toBe(false);
  expect(mine.filter(x => app.includes(x))).toEqual([]);
  // 통화·블로그는 한 묶음 '기록'.
  await expect(page.locator('#psRoot .sl-group-title')).toHaveText(['기록']);
  // 장도 한 벌씩(같은 장이 두 화면에 있지 않다).
  const keys = await page.locator('[data-ps-page]:not([data-ps-page=""])').evaluateAll(list => list.map(el => el.dataset.psPage));
  expect(new Set(keys).size).toBe(keys.length);
  expect(errors).toEqual([]);
});

test('옛 부름 go(profile, 옮긴 장)은 설정의 그 장, 뒤로가기 한 번이면 앞 화면', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  await openHome(page, {features: FEATURES, query: '?view=calendar'});
  for (const key of MOVED) {
    await go(page, 'profile', key);
    if (key === MOVED[0]) await viewReady(page, 'settings'); // 설정을 처음 받는 때
    await expect.poll(() => at(page)).toEqual(['settings', key]);
    await expect(page).toHaveURL(new RegExp(`[?&]view=settings&pane=${key}(&|$)`));
    await page.goBack();
    await expect.poll(() => at(page)).toEqual(['calendar', null]);
  }
});

for (const key of MOVED) test(`옛 주소 ?view=profile&pane=${key}는 설정의 그 장, ‹는 설정 첫 화면`, async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  // 서버 답이 '없음'인 장은 첫 화면으로 물러난다(전과 같음) — 여기서는 자리만 보므로 답이 오기 전의 자리를 본다.
  await openHome(page, {features: FEATURES, query: `?view=profile&pane=${key}`});
  await viewReady(page, 'settings');
  await expect(page).toHaveURL(/[?&]view=settings(&|$)/);
  await expect(page.locator('#profileView')).toHaveCount(0);
  if (!['home', 'edit', 'push'].includes(key)) return;
  await expect(page.locator(`#settingsView [data-ps-page="${key}"]`)).toBeVisible();
  await page.locator(`#settingsView [data-ps-page="${key}"] [data-ps-back]`).click();
  await expect(page.locator('#settingsView [data-theme-open]')).toBeVisible();
  await expect(page).not.toHaveURL(/pane=/);
});

test('내 프로필에 남은 장의 주소와 잠금 주소는 그대로', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  await openHome(page, {features: FEATURES, query: '?view=profile&pane=backup'});
  await viewReady(page, 'profile');
  await expect(page.locator('#profileView [data-ps-page="backup"]')).toBeVisible();
  await go(page, 'settings');
  await page.locator('#settingsView [data-ps-goto="lock"]').click();
  await viewReady(page, 'lock');
  await expect.poll(() => at(page)).toEqual(['lock', null]);
  await page.goBack();
  await expect.poll(() => at(page)).toEqual(['settings', null]);
  await page.goBack();
  await expect.poll(() => at(page)).toEqual(['profile', 'backup']);
});

test.describe('폰 앱', () => {
  test.use({viewport: {width: 412, height: 860}, userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.4'});
  // 앱이 false를 받으면 화면을 통째로 다시 연다 — 내 프로필은 받았고 설정은 아직인 때에도 자리만 옮긴다.
  test('폰 알림의 옛 주소는 화면을 다시 열지 않고 설정의 그 장으로', async ({page}) => {
    await openHome(page, {features: FEATURES, query: '?view=profile'});
    await viewReady(page, 'profile');
    await expect(page.locator('#psRoot [data-ps-logout]')).toBeVisible();
    await page.waitForFunction(() => !!window.KPTUAppNav);
    expect(await page.evaluate(() => window.KPTUAppNav.open('?view=profile&pane=push'))).toBe(true);
    await viewReady(page, 'settings');
    await expect.poll(() => at(page)).toEqual(['settings', 'push']);
    await page.goBack();
    await expect.poll(() => at(page)).toEqual(['profile', null]);
  });
});
