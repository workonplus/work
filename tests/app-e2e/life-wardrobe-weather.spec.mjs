import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U } from './helpers/wardrobe-server.mjs';

// 옷장 [코디]의 오늘 날씨(요청 #4756, 설계 docs/design/wardrobe-weather.md): [지역 정하기] → 하루 한 번 받기 → 날씨에 맞는 세 벌. 가짜 서버·가짜 날씨·가짜 옷만. 시계 2026-10-06 10:00 KST(가을).
const SIZES = [['폰 412', 412, 860, true], ['폴드 720', 720, 860, true], ['PC 1280', 1280, 900, false]], TODAY = '2026-10-06', REGION = '59,127 서울 마포구';
const FOLDERS = region => [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))].map(f => f.id !== U(1) ? f : { ...f, table_view: { ...f.table_view, life: 'wardrobe', wardrobe: { on: true, ...(region ? { region } : {}) } } });
const CLOTHES = () => [['가상 패딩', 6], ['가상 얇은 재킷', 6], ['가상 레인 재킷', 6], ['가상 회색 니트', 2], ['가상 남색 니트', 2], ['가상 반팔 티셔츠', 2], ['가상 반팔 셔츠', 2], ['가상 흰 셔츠', 2], ['가상 바지', 3], ['가상 청바지', 3], ['가상 반바지', 3], ['가상 운동화', 7], ['가상 장화', 7], ['가상 부츠', 7]]
  .map(([title, f], i) => note(U(101 + i), title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: {} } }));
const day = (x = {}) => ({ day: TODAY, tmin: -3, tmax: 4, feel: -6, pop: 10, rain: 0, wind: 2, sky: '맑음', wet: '', source: 'open_meteo', ...x });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), looks = page => home(page).locator('[data-lo-look]'), sky = page => home(page).locator('[data-lo-day]');
const worn = async page => (await home(page).locator('[data-lo-at]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')))).join(' / ');
async function open(page, width, height, { region = null, weather = {}, server = {} } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(region), notes: CLOTHES(), ...server }); srv.s.sky = weather; await openHome(page, { menuLayout: null, query: '?view=wardrobe&outfit=all', beforeLoad: srv.install });
  return { ...srv, errors };
}

for (const [label, width, height, hand] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: hand });
  test('지역 정하기: 시·도 → 시·군·구를 누르면 서버에 저장되고 날씨와 그에 맞는 세 벌, 새로고침해도 그대로·다시 안 받음, 바꾸기', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { weather: { feed: [day()] } }); await expect(looks(page)).toHaveCount(3); await expect(sky(page)).toContainText('10월 6일 화 · 가을'); expect(s.skyCalls || 0).toBe(0); const top = await looks(page).first().boundingBox();
    await sky(page).getByRole('button', { name: '지역 정하기' }).click(); const panel = page.locator('#lifeRegionSheet'); await expect(panel.locator('[data-lr-pick]')).toHaveCount(25); await panel.getByRole('button', { name: '제주', exact: true }).click(); await expect(panel.locator('[data-lr-pick]')).toHaveText(['서귀포시', '제주시']); await panel.getByRole('button', { name: '서울', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    s.fail.add('view'); await panel.getByRole('button', { name: '마포구' }).click(); await expect(panel.locator('[data-lr-say]')).toContainText('저장하지 못했어요'); await panel.getByRole('button', { name: '마포구' }).click(); await expect(panel).toHaveCount(0);
    await expect(sky(page)).toHaveText('화 · 마포구 · 맑음 · 아침 −3° 낮 4°'); const view1 = s.folders.find(f => f.id === U(1)).table_view; expect(view1).toEqual({ ...view1, life: 'wardrobe', wardrobe: { on: true, region: REGION } }); expect(s.skyCalls).toBe(1);
    const cold = await worn(page); expect(cold).toContain('가상 패딩'); expect(cold).not.toMatch(/반팔|반바지/); expect((await looks(page).first().boundingBox()).y).toBeCloseTo(top.y, 0);
    await page.reload(); await expect(sky(page)).toContainText('마포구'); expect(await worn(page)).toBe(cold); expect(s.skyCalls).toBe(1);
    await sky(page).locator('button').click(); await expect(page.locator('#rowMenu button')).toHaveText(['지역 바꾸기', '날씨 자료: Open-Meteo']); s.sky = { feed: [day({ tmin: 24, tmax: 31, feel: 26 })] }; await page.locator('#rowMenu').getByText('지역 바꾸기').click(); await expect(panel.getByRole('button', { name: '마포구' })).toHaveAttribute('aria-pressed', 'true'); await panel.getByRole('button', { name: '부산', exact: true }).click(); await panel.getByRole('button', { name: '해운대구' }).click();
    await expect(sky(page)).toHaveText('화 · 해운대구 · 맑음 · 아침 24° 낮 31°'); const hot = await worn(page); expect(hot).toContain('반팔'); expect(hot).not.toMatch(/패딩|재킷|니트/); expect(errors).toEqual([]);
  });
  test('다시 선택: 누르면 세 벌이 새로 골라지고(맞지 않는 옷은 그대로 안 나옴), 다시 열면 그날 기본 세 벌, 가로로 넘치지 않음', async ({ page }) => {
    // 앱이 뽑는 무작위 수(정수 하나)를 정해 둔 차례로 준다: 옷이 몇 벌 안 되어, 아무 수나 뽑으면 여섯 번 안에 서로 다른 벌이 셋뿐인 때가 있었다.
    await page.addInitScript(() => { const real = crypto.getRandomValues.bind(crypto); let n = 0; crypto.getRandomValues = a => { if (!(a instanceof Uint32Array) || a.length !== 1) return real(a); a[0] = ++n * 7919; return a; }; });
    const { errors } = await open(page, width, height, { region: REGION, weather: { feed: [day()] } }); await expect(looks(page)).toHaveCount(3); await expect(sky(page)).toHaveText('화 · 마포구 · 맑음 · 아침 −3° 낮 4°');
    const btn = home(page).locator('[data-lo-shuffle]'); await expect(btn).toHaveText('↻ 다시 선택'); const first = await worn(page), seen = new Set([first]);
    for (let i = 0; i < 6; i++) { await btn.click(); await expect(looks(page)).toHaveCount(3); const now = await worn(page); expect(now).not.toMatch(/반팔|반바지/); seen.add(now); }
    expect(seen.size).toBeGreaterThanOrEqual(4); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.reload(); await expect(looks(page)).toHaveCount(3); expect(await worn(page)).toBe(first); expect(errors).toEqual([]);
  });
});
test('비 오는 날: 비 글자와 방수 겉옷, 오늘 [오늘 입음]을 눌러도 세 벌은 그대로', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { region: REGION, weather: { fresh: true, days: [day({ tmin: 10, tmax: 16, feel: 9, pop: 80, rain: 12, sky: '흐림', wet: '비' })] } }); await expect(sky(page)).toHaveText('화 · 마포구 · 비 80% · 아침 10° 낮 16°');
  const before = await worn(page); expect(before.split(' / ')[0]).toMatch(/레인 재킷/); await expect(home(page).locator('.lo-why').first()).toHaveText('비 오는 날 겉옷'); await home(page).locator('[data-lo-wear="0"]').click(); await expect(home(page).locator('[data-lo-wear="0"]')).toHaveText('오늘 입음 ✓'); expect(await worn(page)).toBe(before); expect(errors).toEqual([]);
});
test('날씨가 늦게 오거나 실패해도 세 벌은 한 번만 그려짐: 늦으면 받아 둔 줄, 없으면 계절, 서버 적용 전이면 지역 단추 없음', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { region: REGION, weather: { delay: 4000, days: [day({ tmin: 20, tmax: 29, feel: 21 })], feed: [day()] } }); await expect(view(page).locator('[data-lw-tab="outfit"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(sky(page)).toHaveText('화 · 마포구 · 맑음 · 아침 20° 낮 29°', { timeout: 8000 }); const first = await worn(page); await page.waitForTimeout(2500); expect(await worn(page)).toBe(first); await expect(sky(page)).toContainText('낮 29°');
  s.sky = { error: true }; await page.reload(); await expect(sky(page)).toHaveText('10월 6일 화 · 가을 · 마포구'); await expect(looks(page)).toHaveCount(3);
  s.sky = null; await page.reload(); await expect(sky(page)).toHaveText('10월 6일 화 · 가을'); await expect(sky(page).locator('button')).toHaveCount(0); await expect(looks(page)).toHaveCount(3); expect(errors).toEqual([]);
});
