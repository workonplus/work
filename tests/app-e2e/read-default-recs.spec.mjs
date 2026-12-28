// P10 읽을 거리는 추천부터(2026-12-26 사용자 결정): 메뉴(PC 왼쪽 줄)로 열든 아래 막대로 열든 '추천'이 골라져 있다. 고르기 차례는 [전체 · 추천 · 아스날 · 돌아보기] 그대로.
// 뒤로가기 = 보던 칸, 직접 주소 = 그 칸, 여는 동안 다른 칸(전체)이 잠깐이라도 보이지 않는다. 서버는 흉내(자료는 예시).
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {asUser} from './helpers/session-login.mjs';
import {pickRead, spreadNav} from './helpers/shell-navigation.mjs';

const phone = page => page.viewportSize().width <= 760;
const current = page => page.evaluate(() => window.KPTURouter?.current);
const on = async (page, view) => { await expect.poll(() => current(page), {timeout:20000}).toBe(view); await expect(page.locator(`#${view}View`)).toBeVisible(); };
const item = (page, id) => page.locator(`[data-read-bar-item="${id}"]:visible`);
const pick = page => page.locator('[data-read-pick]:visible');
const menu = (page, id) => page.locator(phone(page) ? `.mobile-tabs [data-menu-id="${id}"]` : `#appView > .app-nav .nav-btn[data-menu-id="${id}"]`);
// 그려진 그림마다 보이는 읽을 거리 칸(화면)과 제목 고르기 글자를 적는다.
const watch = page => page.addInitScript(() => {
  window.__feed = [];
  const shown = el => !!el && el.getClientRects().length > 0;
  const loop = () => {
    const views = ['outside', 'recs', 'arsenal', 'review'].filter(v => shown(document.getElementById(`${v}View`)));
    const name = [...document.querySelectorAll('[data-read-pick]')].find(shown)?.textContent || '';
    const now = views.length || name ? `${views.join('+')}:${name}` : '';
    if (now && window.__feed.at(-1) !== now) window.__feed.push(now);
    requestAnimationFrame(loop);
  };
  loop();
});
// 적는 쪽(watch)은 다음 그림에서 돈다. 화면이 바뀐 그 그림이 적힌 뒤에 읽게 그림 두 번을 기다린다(시간이 아니라 그리기 신호).
const seen = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done([...window.__feed])))));
const clear = page => page.evaluate(() => { window.__feed.length = 0; });

for (const [width, height] of [[1280, 860], [880, 1000], [412, 860], [360, 780], [344, 800]]) test(`P10 ${width}: 메뉴·막대로 열면 추천 — 전체가 잠깐도 보이지 않고, 다른 칸을 보다 나갔다 와도 추천, 뒤로가기는 보던 칸`, async ({page}) => {
  test.setTimeout(90000);
  await page.setViewportSize({width, height});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await watch(page); await openHome(page);
  if (!phone(page)) await spreadNav(page); // LOOK-다섯가지 ⑤: 펼친 폴드는 묶음만 보인다
  if (!phone(page)) await expect(item(page, 'feed')).toHaveAttribute('href', './?view=recs'); // 새 탭으로 열어도 추천
  const toCalendar = async () => { if (!phone(page)) await spreadNav(page); await menu(page, 'calendar').click(); };
  const enter = async () => { if (phone(page)) { await menu(page, 'note').click(); await on(page, 'basket'); } else await spreadNav(page); await clear(page); await item(page, 'feed').click(); await on(page, 'recs'); };
  await enter();
  await expect(pick(page)).toHaveText('추천'); expect(await seen(page)).toEqual(['recs:추천']);
  await pick(page).click();
  await expect(page.locator('#readPickMenu button')).toHaveText(['전체', '추천', '아스날', '돌아보기']); await expect(page.locator('#readPickMenu [aria-pressed="true"]')).toHaveText('추천');
  const box = await page.locator('#readPickMenu').boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width);
  await page.keyboard.press('Escape');
  // 아스날 → 저장한 글 → 뒤로 = 아스날(보던 칸), 다시 저장한 글 → [읽을 거리] = 추천.
  await pickRead(page, 'arsenal'); await on(page, 'arsenal');
  await item(page, 'saved').click(); await on(page, 'reading');
  await page.goBack(); await on(page, 'arsenal'); await expect(pick(page)).toHaveText('아스날');
  // 이미 읽을 거리 안이면 [읽을 거리]를 눌러도 보던 칸 그대로.
  await item(page, 'feed').click(); await page.waitForTimeout(300); expect(await current(page)).toBe('arsenal');
  await item(page, 'saved').click(); await on(page, 'reading');
  await clear(page); await item(page, 'feed').click(); await on(page, 'recs'); expect(await seen(page)).toEqual(['recs:추천']);
  // 전체를 보다 다른 메뉴로 → 뒤로 = 전체, 메뉴로 다시 = 추천.
  await pickRead(page, 'outside'); await on(page, 'outside');
  await toCalendar(); await on(page, 'calendar');
  await page.goBack(); await on(page, 'outside'); await expect(pick(page)).toHaveText('전체');
  await toCalendar(); await on(page, 'calendar');
  await enter(); expect(await seen(page)).toEqual(['recs:추천']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

for (const width of [412, 1280]) for (const [query, view, name] of [['?view=news', 'outside', '전체'], ['?view=outside', 'outside', '전체'], ['?view=recs', 'recs', '추천'], ['?view=arsenal', 'arsenal', '아스날'], ['?view=review', 'review', '돌아보기']])
  test(`P10 ${width}: 직접 주소 ${query}는 그 칸 하나로 열린다`, async ({page}) => {
    await page.setViewportSize({width, height:860});
    await watch(page); await openHome(page, {query}); await on(page, view);
    await expect(pick(page)).toHaveText(name);
    expect((await seen(page)).filter(s => !s.startsWith(view) && !s.startsWith(':'))).toEqual([]);
  });

test('P10 412: 추천이 없는 이용자는 있는 첫 칸', async ({page}) => {
  await page.setViewportSize({width:412, height:860});
  asUser(page); await openHome(page, {features:['arsenal']});
  await menu(page, 'note').click(); await on(page, 'basket'); await item(page, 'feed').click(); await on(page, 'arsenal');
  await pick(page).click(); await expect(page.locator('#readPickMenu button')).toHaveText(['아스날']);
});

// 추천을 쓸 수 없는 이용자가 추천 주소를 직접 열면 빈 틀이 아니라 그 이용자에게 있는 첫 보기. 읽을 거리 칸이 하나도 없으면 저장한 글.
for (const [width, height] of [[1280, 860], [880, 1000], [412, 860], [344, 800]]) for (const [name, features, view] of [['아스날만 있는', ['arsenal'], 'arsenal'], ['돌아보기만 있는', ['full_app'], 'review'], ['읽을 거리가 없는', [], 'reading']])
  test(`P10 ${width}: ${name} 이용자의 직접 주소 ?view=recs는 있는 첫 보기로 한 번에 열린다`, async ({page}) => {
    await page.setViewportSize({width, height});
    const errors = [], asked = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/\/app\/recs\.js|read_recs/.test(r.url() + (r.postData() || ''))) asked.push(r.url()); });
    asUser(page); await watch(page); await openHome(page, {query:'?view=recs', features}); await on(page, view);
    await expect(page.locator('#recsView')).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(new URL(page.url()).searchParams.get('view')).toBe(view);
    // 그려진 그림마다: 추천이나 다른 칸이 잠깐도 보이지 않는다.
    expect((await seen(page)).filter(s => /recs|추천|outside|전체/.test(s) || (s.split(':')[0] && s.split(':')[0] !== view))).toEqual([]);
    expect(asked).toEqual([]);
    // 앱 안에서 추천을 불러도 같은 자리.
    await page.evaluate(() => window.KPTURouter.go('calendar')); await on(page, 'calendar');
    await page.evaluate(() => window.KPTURouter.go('recs')); await on(page, view);
    expect(errors).toEqual([]);
  });

test('P10 412: 기능 답을 못 읽었으면 추천을 막지 않는다', async ({page}) => {
  await page.setViewportSize({width:412, height:860});
  await openHome(page, {query:'?view=recs', features:null, beforeLoad:() => page.route('**/rest/v1/rpc/app_my_features', r => r.fulfill({status:500, contentType:'application/json', body:'{"message":"x"}'}))});
  await on(page, 'recs');
});
