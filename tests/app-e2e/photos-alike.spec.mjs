// PHOTO-더하기 P4b 비슷한 사진 정리(요청 4180번 ②, 고른 모양 docs/design/approved/photo-more.md A①): 거르기 '비슷한 사진'.
// 묶음마다 남길 한 장 크게 + 이유 한 줄, 작은 칸을 누르면 남길 사진이 바뀌고 다른 칸은 제자리, [나머지 n장 삭제]는 지금 지우기 길(폰 사진 = 고르기 창)로.
// 서버 허용이 없으면 거르기 줄이 없다. 사진·점수는 가짜.
import {test, expect} from '@playwright/test';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const ph = (id, day, hour, size = 10) => ({id: String(id), name: `IMG_${id}.jpg`, day, taken_at: `${day}T0${hour}:00:00.000Z`, size_bytes: 100 + id, approx: false, kind: 'photo', width: size, height: size, duration_ms: null, screenshot: false, uploaded_at: `${day}T0${hour}:00:00.000Z`});
// 10/20 세 장(22가 가장 큼)·10/18 두 장. 1·2는 다른 날이라 묶이지 않고, 99는 폰에 없는 사진.
const EXTRA = [ph(21, '2026-10-20', 1), ph(22, '2026-10-20', 2, 40), ph(23, '2026-10-20', 3), ph(31, '2026-10-18', 1), ph(32, '2026-10-18', 2)];
const row = (a, b, score) => ({item_key: `ms:${a}`, other_key: `ms:${b}`, score});
const ROWS = [row(31, 32, 0.99), row(1, 2, 0.99), row(21, 99, 0.99), row(21, 22, 0.97), row(22, 23, 0.95)];

async function start(page, {features = ['photo_people']} = {}) {
  const asked = {alikes: 0, ids: []};
  const {state, prefs} = await phonePhotosFixture(page, {app: true, extra: {phone: EXTRA}, before: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES, ...features]}));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_alikes', r => { asked.alikes++; return r.fulfill({json: ROWS}); });
    await page.route(u => u.pathname.includes('/__phone/') && u.pathname.endsWith('/ids'), r => {
      const want = (new URL(r.request().url()).searchParams.get('ids') || '').split(','); asked.ids.push(want);
      return r.fulfill({json: {items: EXTRA.filter(p => want.includes(p.id))}});
    });
  }});
  await openPhotos(page, 412);
  return {state, prefs, asked};
}
const root = page => page.locator('#photosRoot'), filter = page => page.locator('[data-sf-tools="photos"] [data-photos-filter]');
const group = (page, n) => root(page).locator('[data-alike-group]').nth(n);
const box = l => l.evaluate(e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width)]; });

test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});

test('묶음·남길 한 장·이유, 누르면 남길 사진이 바뀌고 다른 칸은 제자리, [나머지 삭제]는 지우기 창으로', async ({page}) => {
  const {state, prefs, asked} = await start(page);
  await expect(root(page).locator('[data-photos-open]').first()).toBeVisible();
  await expect(filter(page).locator('option')).toHaveText(['전체', '★', '동영상', '스크린샷', '비슷한 사진']);
  await filter(page).selectOption('alike');
  await expect(root(page).locator('[data-alike-sum]')).toHaveText('비슷한 묶음 2 · 삭제할 사진 3장');
  await expect(root(page).locator('[data-alike-group] .photos-pp-head')).toHaveText(['3장10월 20일', '2장10월 18일']);
  await expect(root(page).locator('[data-photos-open]')).toHaveCount(0); // 격자 대신 묶음 목록
  const g = group(page, 0), keep = g.locator('.photos-alike-keep [data-alike-cell]');
  await expect(keep).toHaveAttribute('data-alike-cell', 'ph:22'); await expect(keep).toContainText('남김');
  await expect(g.locator('.photos-alike-why')).toHaveText('가장 큰 사진이에요');
  await expect(g.locator('[data-alike-del]')).toHaveText('나머지 2장 삭제');
  await expect(g.locator('.photos-alike-rest [data-alike-cell]')).toHaveCount(2);
  expect(asked.ids.flat().sort()).toEqual(['1', '2', '21', '22', '23', '31', '32', '99']);
  await expect.poll(() => prefs.value?.photo_view?.filter).toBe('alike'); // 고른 거르기는 서버 화면 기억에
  if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/alike-412.png`});
  // 남길 사진 바꾸기: 누른 칸과 남김 칸만 자리를 바꾸고 다른 칸·이유 줄·아래 묶음은 제자리.
  const other = g.locator('[data-alike-cell="ph:23"]'), why = g.locator('.photos-alike-why'), next = group(page, 1);
  const before = [await box(other), await box(why), await box(next)];
  await g.locator('[data-alike-cell="ph:21"]').tap();
  await expect(keep).toHaveAttribute('data-alike-cell', 'ph:21'); await expect(why).toHaveText('직접 선택했어요');
  await expect(g.locator('.photos-alike-rest [data-alike-cell]').first()).toHaveAttribute('data-alike-cell', 'ph:22');
  expect([await box(other), await box(why), await box(next)]).toEqual(before);
  await expect(root(page).locator('[data-alike-sum]')).toHaveText('비슷한 묶음 2 · 삭제할 사진 3장');
  // [나머지 2장 삭제] = 사진 지우기와 같은 고르기 창(폰 사진). 닫으면 아무것도 지우지 않는다.
  await g.locator('[data-alike-del]').tap();
  await expect(page.locator('.kptu-ask-choice')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.locator('.kptu-ask-choice')).toHaveCount(0);
  await expect(root(page).locator('[data-alike-group]')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  // 다른 거르기로 돌아가면 격자.
  await filter(page).selectOption('all'); await expect(root(page).locator('[data-photos-open]').first()).toBeVisible(); await expect(root(page).locator('[data-alike-group]')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test('서버 허용이 없는 작업공간은 거르기 줄이 없고 닮은 사진 줄을 읽지 않는다', async ({page}) => {
  const {state, asked} = await start(page, {features: []});
  await expect(root(page).locator('[data-photos-open]').first()).toBeVisible();
  await expect(filter(page).locator('option')).toHaveText(['전체', '★', '동영상', '스크린샷']);
  expect(asked.alikes).toBe(0); expect(state.errors).toEqual([]);
});
