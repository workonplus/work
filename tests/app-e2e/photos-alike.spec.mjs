// PHOTO-더하기 P4b 비슷한 사진 정리(요청 4180번 ②, 고른 모양 docs/design/approved/photo-more.md A①): 거르기 '비슷한 사진'.
// 묶음마다 남길 한 장 크게 + 이유 한 줄, 작은 칸을 누르면 남길 사진이 바뀌고 다른 칸은 제자리, [나머지 n장 삭제]는 지금 지우기 길(폰 사진 = 고르기 창)로.
// 서버 허용이 없으면 거르기 줄이 없다. 사진·점수는 가짜.
import {test, expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const ph = (id, day, hour, size = 10) => ({id: String(id), name: `IMG_${id}.jpg`, day, taken_at: `${day}T0${hour}:00:00.000Z`, size_bytes: 100 + id, approx: false, kind: 'photo', width: size, height: size, duration_ms: null, screenshot: false, uploaded_at: `${day}T0${hour}:00:00.000Z`});
// 10/20 세 장(22가 가장 큼)·10/18 두 장. 1·2는 다른 날이라 묶이지 않고, 99는 폰에 없는 사진.
const EXTRA = [ph(21, '2026-10-20', 1), ph(22, '2026-10-20', 2, 40), ph(23, '2026-10-20', 3), ph(31, '2026-10-18', 1), ph(32, '2026-10-18', 2)];
const row = (a, b, score) => ({item_key: `ms:${a}`, other_key: `ms:${b}`, score});
const ROWS = [row(31, 32, 0.99), row(1, 2, 0.99), row(21, 99, 0.99), row(21, 22, 0.97), row(22, 23, 0.95)];

async function start(page, {features = ['photo_people']} = {}) {
  const asked = {alikes: 0, ids: [], stars: []}; // stars: 서버 폰 사진 별표 줄(가짜), 'fail'이면 별표 읽기 실패
  const {state, prefs} = await phonePhotosFixture(page, {app: true, extra: {phone: EXTRA}, before: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES, ...features]}));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars' && u.search.includes('source=eq.phone'), r => (asked.stars === 'fail' ? r.fulfill({status: 500, json: {message: 'x'}}) : r.fulfill({json: asked.stars})));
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
  await expect(filter(page).locator('option')).toHaveText(['전체', '★ 별표', '동영상', '스크린샷', '비슷한 사진']);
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
  // [나머지 2장 삭제] = 폰 사진 지우기 확인 창([폰 휴지통으로]) — 같은 사진의 원드라이브 사본까지 지우는 두 갈래 창은 내지 않는다. 닫으면 아무것도 지우지 않는다.
  await g.locator('[data-alike-del]').tap();
  await expect(page.locator('.kptu-ask').getByRole('button', {name: '폰 휴지통으로', exact: true})).toBeVisible();
  await expect(page.locator('.kptu-ask-choice')).toHaveCount(0);
  await page.keyboard.press('Escape'); await expect(page.locator('.kptu-ask')).toHaveCount(0);
  expect(state.sent.filter(m => /trash|delete/i.test(String(m)))).toEqual([]);
  await expect(root(page).locator('[data-alike-group]')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  // 다른 거르기로 돌아가면 격자.
  await filter(page).selectOption('all'); await expect(root(page).locator('[data-photos-open]').first()).toBeVisible(); await expect(root(page).locator('[data-alike-group]')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test('별표: 서버 별표가 붙은 사진은 지킴 · 누를 때 새로 붙은 별표는 다시 확인하게 · 별표를 못 읽으면 묶음을 내지 않는다', async ({page}) => {
  const {state, asked} = await start(page);
  asked.stars = [{source: 'phone', item_key: 'ms:23', taken_day: '2026-10-20'}];
  await expect(root(page).locator('[data-photos-open]').first()).toBeVisible();
  await filter(page).selectOption('alike');
  const g = group(page, 0);
  await expect(g.locator('.photos-alike-keep [data-alike-cell]')).toHaveAttribute('data-alike-cell', 'ph:23'); // 별표 사진이 남길 한 장
  await expect(g.locator('[data-alike-del]')).toHaveText('나머지 2장 삭제');
  // 화면을 그린 뒤 21에도 별표가 붙었다(다른 기기) → 누르면 지우지 않고 그 묶음을 다시 그린다(21은 지킴).
  asked.stars = [...asked.stars, {source: 'phone', item_key: 'ms:21', taken_day: '2026-10-20'}];
  await g.locator('[data-alike-del]').tap();
  await expect(page.getByText('별표·앨범에 든 사진이 있어 다시 확인해 주세요')).toBeVisible();
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await expect(group(page, 0).locator('[data-alike-del]')).toHaveText('나머지 1장 삭제');
  await expect(group(page, 0).locator('.photos-alike-cell.is-safe')).toHaveCount(1); // 별표 둘 가운데 하나는 남김, 하나는 지킴 — 지울 것은 22뿐
  // 누를 때 별표를 못 읽으면 지우지 않는다.
  asked.stars = 'fail';
  await group(page, 1).locator('[data-alike-del]').tap();
  await expect(page.getByText('별표·앨범을 확인하지 못해 삭제하지 않았어요')).toBeVisible();
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  // 처음부터 못 읽으면 묶음 대신 [다시].
  await filter(page).selectOption('all'); await filter(page).selectOption('alike');
  await expect(root(page).locator('[data-alike-retry]')).toBeVisible();
  await expect(root(page).locator('[data-alike-group]')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test('서버 허용이 없는 작업공간은 거르기 줄이 없고 닮은 사진 줄을 읽지 않는다', async ({page}) => {
  asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
  const {state, asked} = await start(page, {features: []});
  await expect(root(page).locator('[data-photos-open]').first()).toBeVisible();
  await expect(filter(page).locator('option')).toHaveText(['전체', '★ 별표', '동영상', '스크린샷']);
  expect(asked.alikes).toBe(0); expect(state.errors).toEqual([]);
});
