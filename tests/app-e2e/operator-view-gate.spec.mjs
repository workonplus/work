import { test, expect } from '@playwright/test';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';

// 운영자 화면 막기(DEBT-RENDER ①, docs/qa/render-debt-20261217.md 5절): 운영자 전용 화면은 서버 허용 표의 기능 키가 있는 계정만 연다.
// 판정은 view-loader.js VIEW_FEATURES 표 한 곳 — 키가 없다는 답이면 화면 모양·프로그램을 받기 전에 멈추고 홈으로 보낸다.
// 화면 판정은 편의일 뿐 보안이 아니다(자료는 서버 RLS·함수가 같은 키로 막는다 — 이 시험은 서버를 바꾸지 않는다).
// 이름·자료는 지어낸 값이고 서버 쓰기는 없다(가짜 서버, tests/app-e2e/helpers/home-entry.mjs).

// [화면 이름, 라우터 이름, 화면 요소, 화면 프로그램 파일, 기능 키]
const GATED = [
  ['통화', 'calls', '#callsView', 'call-feed.js', 'calls'],
  ['받은 의견', 'feedback', '#feedbackView', 'feedback-inbox.js', 'dev_inbox'],
  ['가입자 현황', 'signups', '#signupsView', 'signups-view.js', 'dev_inbox'],
];

const watchModule = (page, file) => {
  const asked = [];
  page.on('request', req => { if (new URL(req.url()).pathname.endsWith('/app/' + file)) asked.push(req.url()); });
  return asked;
};

for (const [name, view, sel, file, key] of GATED) {
  test(`운영자 화면 막기: 기능 키 없는 계정이 ${name} 주소(?view=${view})로 시작하면 홈으로 가고 화면을 받지 않는다`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const asked = watchModule(page, file);
    await openHome(page, { query: `?view=${view}`, features: [] });
    await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('home');
    await expect(page.locator('#homeView')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('view')).not.toBe(view);
    await page.waitForTimeout(300);
    expect(await page.locator(sel).count()).toBe(0); // 화면 틀·쓰기 단추가 한 번도 생기지 않는다
    expect(asked).toEqual([]); // 화면 프로그램을 받지 않는다
    expect(errors).toEqual([]);
  });

  test(`운영자 화면 막기: 기능 키 없는 계정이 메뉴 길로 ${name}을 열어도 홈에 머문다`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const asked = watchModule(page, file);
    await openHome(page, { features: [] });
    expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
    const result = await page.evaluate(v => window.KPTUViewLoader.load(v), view);
    expect(result).toMatchObject({ ok: false, denied: true });
    await page.evaluate(v => window.KPTURouter.go(v), view);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
    expect(await page.locator(sel).count()).toBe(0);
    expect(asked).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`운영자 화면 막기: 기능 키(${key})가 있는 계정은 ${name}을 연다`, async ({ page }) => {
    await openHome(page, { query: `?view=${view}`, features: [...OPERATOR_MENU_FEATURES, 'dev_inbox'] });
    await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe(view);
    await expect(page.locator(sel)).toBeVisible();
  });
}

test('운영자 화면 막기: 기능 답을 못 읽으면(null) 막지 않는다 — 잠깐 못 읽었다고 운영자 화면이 닫히지 않게', async ({ page }) => {
  await openHome(page, { query: '?view=calls', features: null, beforeLoad: () => page.route('**/rest/v1/rpc/app_my_features', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' })) });
  await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('calls');
  await expect(page.locator('#callsView')).toBeVisible();
});
