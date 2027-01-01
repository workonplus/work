// LIFE-일기(요청 5219번, 2026-12-25 사용자 결정): [일기]는 [생활] 안 [휴식] 바로 앞, [생활]이 없는 작업공간은 [일정] 안. 돌아보기는 여기 없다(P11 — read-default-recs.spec.mjs·review-menu.spec.mjs).
// 가짜 서버·가짜 자료만(오늘 = 2026-12-19).
import {test, expect} from '@playwright/test';
import {openHome, OPERATOR_MENU_FEATURES, NO_LIFE_FEATURES} from './helpers/home-entry.mjs';
import {openReviewHome} from './helpers/review-report-server.mjs';
import {pickRead} from './helpers/shell-navigation.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const LIFE = ['습관', '옷장', '식물', '일기', '휴식', '경조사', '공부'], OLD = ['달력', '할 일', '일기'];
const current = page => page.evaluate(() => window.KPTURouter?.current);
const on = async (page, view) => { await expect.poll(() => current(page), {timeout:20000}).toBe(view); await expect(page.locator(`#${view}View`)).toBeVisible(); };
const bar = page => page.locator('#appView .view-panel:not(.hidden) > [data-menu-sub-tabs]');
const cell = (page, id) => page.locator(`.mobile-tabs [data-menu-id="${id}"]`);
const side = (page, id) => page.locator(`#appView > .app-nav [data-nav-sub="${id}"]`);
const go = (page, view) => page.evaluate(v => window.KPTUDeferredFeatures.openView(v), view);

async function lockServer(page) {
  await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_lock_'), route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (name === 'app_lock_read') return route.fulfill({json:{has_pin:true, features:['diary'], relock:'5m', left:5, blocked_until:null}});
    if (name === 'app_lock_note_folders') return route.fulfill({json:{folders:[], covered:[], top_names:[]}});
    if (name === 'app_lock_check') return route.fulfill({json:route.request().postDataJSON()?.p_pin === '1234' ? {ok:true, left:5, blocked_until:null} : {ok:false, left:4, blocked_until:null}});
    return route.fulfill({status:404, body:''});
  });
}
async function swipe(page, dx) {
  const cdp = await page.context().newCDPSession(page), {width, height} = page.viewportSize(), y = Math.round(height * .72), x0 = width / 2 - dx / 2;
  await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:x0, y}]});
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:x0 + dx * i / 6, y}]});
  await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]}); await cdp.detach();
}

for (const [width, height] of [[412, 915], [360, 780], [344, 800], [700, 840]]) {
  test.describe(`폰 ${width}`, () => {
    test.use({viewport:{width, height}, hasTouch:true});

    test('[생활] 하위 줄 일곱 칸: 이름이 잘리거나 꺾이지 않고, 열면 고른 칸이 보이며, 일기 [+]와 겹치지 않는다', async ({page}) => {
      const {seen} = await openReviewHome(page);
      await cell(page, 'calendar').click(); await on(page, 'calendar');
      await expect(bar(page).locator('button')).toHaveText(['달력', '할 일']);
      await cell(page, 'life').click(); await on(page, 'habits');
      for (const [view, label] of [['diary', '일기'], ['mind', '휴식'], ['habits', '습관']]) {
        await bar(page).locator(`[data-view="${view}"]`).click(); await on(page, view);
        await expect(bar(page)).toHaveCount(1); await expect(bar(page).locator('button')).toHaveText(LIFE);
        await expect(bar(page).locator('[aria-pressed="true"]')).toHaveText(label);
        await expect(cell(page, 'life')).toHaveAttribute('aria-current', 'page'); await expect(page.locator('.mobile-tabs [aria-current]')).toHaveCount(1);
        const got = await bar(page).evaluate(n => {
          const s = n.getBoundingClientRect(), c = getComputedStyle(n), left = s.left + parseFloat(c.borderLeftWidth), right = s.right - parseFloat(c.borderRightWidth);
          return {left, right, top:s.top, bottom:s.bottom, all:[...n.children].map(b => { const r = b.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(b);
            return {l:r.left, r:r.right, y:Math.round(r.y), lines:new Set([...t.getClientRects()].map(x => Math.round(x.top))).size, cut:b.scrollWidth > b.clientWidth + 1, on:b.getAttribute('aria-pressed') === 'true'}; })};
        });
        for (const b of got.all) { expect(b.lines).toBe(1); expect(b.cut).toBe(false); expect(b.y).toBe(got.all[0].y); }
        const pick = got.all.find(b => b.on);
        expect(pick.l).toBeGreaterThanOrEqual(got.left - 1); expect(pick.r).toBeLessThanOrEqual(got.right + 1);
        if (width === 700) { expect(got.all[0].l).toBeGreaterThanOrEqual(got.left); expect(got.all.at(-1).r).toBeLessThanOrEqual(got.right); } // 펼친 폴드: 다 보인다
        if (view === 'diary') {
          const add = await page.locator('#diaryView #newDiaryBtn').boundingBox();
          expect(add.y + add.height).toBeLessThanOrEqual(got.top); expect(add.x + add.width).toBeLessThanOrEqual(width); // LOOK-다섯가지 ④: [+]는 탭 줄 위 오른쪽에 떠 있다
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      }
      expect(seen.errors).toEqual([]);
    });
  });
}

test.describe('폰 412 움직임', () => {
  test.use({viewport:{width:412, height:915}, hasTouch:true});

  test('좌우로 밀면 식물 ↔ 일기 ↔ 휴식(돌아보기를 거치지 않음), 뒤로가기는 지나온 화면', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:'?view=plants'}); await on(page, 'plants');
    // 다 그린 뒤에 민다(그리는 도중 손끝 아래 칸이 바뀌면 그 손짓은 끊긴다 — 전부터 같은 규칙).
    const ready = {diary:'#diaryRoot [data-diary-title]'};
    for (const [dx, want] of [[-150, 'diary'], [-150, 'mind'], [150, 'diary'], [150, 'plants']]) { await swipe(page, dx); await on(page, want); if (ready[want]) await expect(page.locator(ready[want])).toBeVisible({timeout:20000}); await page.waitForTimeout(300); }
    await page.goBack(); await on(page, 'diary'); await page.goBack(); await on(page, 'mind');
    expect(seen.errors).toEqual([]);
  });

  test('메뉴에서 [생활]을 숨기면 일기는 바로 [일정] 줄로, 다시 꺼내면 [생활] 줄로', async ({page}) => {
    await openReviewHome(page, {query:'?view=diary'}); await on(page, 'diary');
    await expect(bar(page).locator('button')).toHaveText(LIFE);
    const was = await page.evaluate(() => { const m = window.KPTUMenuLayout, l = m.current(); m.setLayout({...l, bar:l.bar.filter(x => x !== 'life'), rest:l.rest.filter(x => x !== 'life'), tail:l.tail.filter(x => x !== 'life'), hidden:['life']}); return l; });
    await expect(bar(page).locator('button')).toHaveText(OLD); await expect(bar(page).locator('[aria-pressed="true"]')).toHaveText('일기');
    await expect(cell(page, 'life')).toHaveCount(0); await expect(cell(page, 'calendar')).toHaveAttribute('aria-current', 'page');
    await page.evaluate(l => window.KPTUMenuLayout.setLayout(l), was);
    await expect(bar(page).locator('button')).toHaveText(LIFE); await expect(cell(page, 'life')).toHaveAttribute('aria-current', 'page');
  });
});

// 잠금: 메뉴·주소·홈·앱 안 이동 어느 길이든 두 화면은 숫자 판에서 막힌다(자료 화면이 그려지지 않는다).
for (const [who, features, first, row] of [['생활 있음', OPERATOR_MENU_FEATURES, 'habits', 'life'], ['생활 없음', NO_LIFE_FEATURES, 'calendar', 'calendar']]) {
  const locked = async page => { await expect.poll(() => current(page), {timeout:20000}).toBe('lock'); await expect(page.locator('#lockView .lk-pad .lk-title')).toHaveText('일기 잠김'); await expect(page.locator('#diaryView')).toBeHidden(); await expect(page.locator('#reviewView:visible')).toHaveCount(0); };
  const close = page => page.locator('#lockView [data-lk-close]').click();
  for (const view of ['diary', 'review']) test(`일기 잠금 폰 412 ${who} ${view}: 메뉴 길·앱 안 이동 모두 숫자 판, 풀면 그 화면`, async ({page}) => {
    await page.setViewportSize({width:412, height:915});
    await openReviewHome(page, {features, beforeLoad:() => lockServer(page)});
    const from = view === 'review' ? 'recs' : first; // P11: 돌아보기로 가는 길은 [노트] › 읽을 거리(추천) › 제목 고르기
    if (view === 'review') { await cell(page, 'note').click(); await on(page, 'basket'); await page.locator('[data-read-bar-item="feed"]:visible').click(); await on(page, from); await pickRead(page, view); }
    else { await cell(page, row).click(); await on(page, from); await bar(page).locator(`[data-view="${view}"]`).click(); }
    await locked(page); await close(page); await on(page, from);
    await go(page, view); await locked(page);
    for (const d of '1234') await page.locator(`#lockView [data-lk-key="${d}"]`).click();
    await on(page, view);
    if (view === 'review') await expect(page.locator('[data-read-bar] [aria-pressed="true"]')).toHaveText('읽을 거리');
    else await expect(bar(page).locator('[aria-pressed="true"]')).toHaveAttribute('data-view', view);
  });
  test(`일기 잠금 폰 412 ${who} 주소: 두 화면의 주소로 바로 들어와도 자료 화면은 열리지 않고, 숫자 판에서 나가면 홈`, async ({page}) => {
    await page.setViewportSize({width:412, height:915});
    await openReviewHome(page, {features, query:'?view=diary', beforeLoad:() => lockServer(page)});
    await locked(page); await close(page); await on(page, 'home');
    // 돌아보기 주소는 숫자 판 대신 홈으로 간다(전부터 같음) — 지키는 것은 자료 화면이 열리지 않는 것.
    await page.goto(page.url().split('?')[0] + '?view=review'); await expect.poll(() => current(page), {timeout:20000}).toMatch(/^(lock|home)$/);
    await page.waitForTimeout(800); expect(await current(page)).not.toBe('review'); await expect(page.locator('#reviewView:visible')).toHaveCount(0);
  });
}

for (const [width, height] of [[1280, 800], [884, 1000]]) test(`왼쪽 메뉴 ${width}: [일정]은 달력·할 일, [생활]에 일곱 줄 — 보이는 순간부터 그 모양, 고른 표시·위 줄 이름·뒤로가기`, async ({page}) => {
  await page.setViewportSize({width, height});
  await page.addInitScript(() => {
    window.__rows = [];
    const look = () => { const nav = document.querySelector('#appView > .app-nav'); if (!nav?.checkVisibility({opacityProperty:true, visibilityProperty:true})) return;
      const now = ['일정', '생활'].map(l => [...nav.querySelectorAll(`.nav-sub[aria-label="${l}"] a`)].map(a => a.textContent.trim()).join('|')).join(' / '); if (window.__rows.at(-1) !== now) window.__rows.push(now); };
    const loop = () => { look(); requestAnimationFrame(loop); }; loop();
  });
  const {seen} = await openReviewHome(page);
  await expect(side(page, 'calendar').locator('a')).toHaveText(['달력', '할 일']); await expect(side(page, 'life').locator('a')).toHaveText(LIFE);
  for (const [view, label] of [['mind', '휴식'], ['diary', '일기']]) {
    await expect(page.locator(`#appView > .app-nav [data-view="${view}"]`)).toHaveCount(1);
    // LOOK-다섯가지 ⑤: 펼친 폴드는 지금 묶음만 펼쳐져 있으니 닫힌 [생활]은 먼저 눌러 펼친다.
    const group = page.locator('#appView > .app-nav .nav-btn[data-menu-id="life"]');
    if (await group.getAttribute('aria-expanded') === 'false') await group.click();
    await side(page, 'life').locator(`[data-view="${view}"]`).click(); await on(page, view);
    await expect(page.locator('#appView > .app-nav .nav-sub [aria-current]')).toHaveText(label);
    await expect(page.locator('#appView > .app-nav .nav-btn[data-menu-id="life"]')).toHaveClass(/active/); await expect(page.locator('#appView > .app-nav .nav-btn[data-menu-id="calendar"]')).not.toHaveClass(/active/);
    await expect(page.locator('[data-topline-where] li')).toHaveText(['생활', label]);
  }
  await expect(page.locator('#appView > .app-nav [data-view="review"]')).toHaveCount(0);
  await page.goBack(); await on(page, 'mind'); await page.goBack(); await on(page, 'home');
  expect(await page.evaluate(() => window.__rows)).toEqual([`달력|할 일 / ${LIFE.join('|')}`]);
  expect(seen.errors).toEqual([]);
});

test('PC 1280 [생활] 없음: 위 줄 이름은 일정 › 일기, [일정] 머리가 켜진다', async ({page}) => {
  await page.setViewportSize({width:1280, height:800});
  await openReviewHome(page, {features:NO_LIFE_FEATURES});
  await side(page, 'calendar').locator('[data-view="diary"]').click(); await on(page, 'diary');
  await expect(page.locator('[data-topline-where] li')).toHaveText(['일정', '일기']);
  await expect(page.locator('#appView > .app-nav .nav-btn[data-menu-id="calendar"]')).toHaveClass(/active/);
  await expect(page.locator('#appView [data-menu-id="life"], #appView [data-nav-sub="life"]')).toHaveCount(0);
});

// 생활 [준비] 칸은 없앴다(2027-01-01 사용자 결정): 옛 주소·옛 부름·서버에 저장된 메뉴 순서에 'goals'가 남아 있어도 [생활]의 첫 칸(습관)으로 간다.
const LIFE_FULL = [...OPERATOR_MENU_FEATURES, 'full_app'];
const OLD_LAYOUT = {bar: ['home', 'goals', 'note', 'calendar', 'life'], rest: ['files', 'team', 'bottom', 'goals', 'hidden', 'goals']};
for (const [label, width, height] of [['폰 412', 412, 915], ['PC 1280', 1280, 900]]) test(`옛 ?view=goals와 저장된 'goals'는 [생활] 첫 칸으로 간다 (${label})`, async ({page}) => {
  await page.setViewportSize({width, height});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page, {query: `?view=goals&goal=00000000-0000-4000-8000-000000000001`, features: LIFE_FULL, menuLayout: OLD_LAYOUT});
  await on(page, 'habits');
  await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('habits');
  expect(new URL(page.url()).searchParams.get('goal')).toBeNull();
  await expect(page.locator('#goalsView')).toHaveCount(0);
  const subs = width < 761 ? bar(page).locator('button') : side(page, 'life').locator('.nav-sub-btn');
  await expect(subs).toHaveText(LIFE);
  // 떠 있는 동안의 옛 부름(go('goals'))도 같은 곳.
  await go(page, 'diary'); await on(page, 'diary');
  await page.evaluate(() => window.KPTURouter.go('goals')); await on(page, 'habits');
  expect(errors).toEqual([]);
});

// 낮은 창에서 왼쪽 메뉴가 굴러가도 [생활] 아래 지금 칸 줄이 보인다.
for (const [width, height] of [[884, 700], [1280, 900]]) test(`생활 왼쪽 하위 줄 ${width}×${height}: 메뉴가 굴러가는 낮은 창에서도 지금 칸 줄이 보인다`, async ({page}) => {
  await page.setViewportSize({width, height});
  await openHome(page, {query: '?view=study', features: LIFE_FULL, menuLayout: null});
  await on(page, 'study');
  const visible = () => page.evaluate(() => { const n = document.querySelector('#appNav').getBoundingClientRect(), c = document.querySelector('#appNav [data-nav-sub="life"] .nav-sub-btn[aria-current]').getBoundingClientRect(); return c.height > 0 && c.top >= n.top && c.bottom <= n.bottom; });
  await expect(side(page, 'life').locator('.nav-sub-btn[aria-current]')).toHaveText('공부');
  await expect.poll(visible).toBe(true);
  await side(page, 'life').locator('.nav-sub-btn', {hasText: '습관'}).click(); await on(page, 'habits');
  await expect.poll(visible).toBe(true);
});
