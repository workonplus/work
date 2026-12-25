// [생활]이 없는 작업공간(LIFE-하루기록, 요청 5219번 — [생활]이 있으면 life-day-menu.spec.mjs): 메뉴 [일정] › [돌아보기](요청 #4182, 2026-12-20 사용자 결정): 달력 · 할 일 · 하루 기록 · 돌아보기. 하루 기록 안의 옛 [돌아보기] 단추는 없다.
// 메뉴로 열면 늘 이번 주, 주/달은 화면 안에서. 뒤로가기 = 앞 화면. 가짜 서버·가짜 자료만(오늘 = 2026-12-19, 12월 3주).
import {test, expect} from '@playwright/test';
import {openHome as openHomeAs, NO_LIFE_FEATURES} from './helpers/home-entry.mjs';
import {openReviewHome as openReviewHomeAs} from './helpers/review-report-server.mjs';

const openHome = (page, opt = {}) => openHomeAs(page, {features:NO_LIFE_FEATURES, ...opt}), openReviewHome = (page, opt = {}) => openReviewHomeAs(page, {features:NO_LIFE_FEATURES, ...opt});
const ROW = ['달력', '할 일', '하루 기록', '돌아보기'];
const current = page => page.evaluate(() => window.KPTURouter.current);
const on = async (page, view) => { await expect.poll(() => current(page), {timeout:20000}).toBe(view); await expect(page.locator(`#${view}View`)).toBeVisible(); };
const period = page => page.locator('#reviewView [data-rr-name]');
const made = page => expect(page.locator('#reviewView [data-rr-made]')).toBeVisible({timeout:20000});
const bar = page => page.locator('#appView .view-panel:not(.hidden) > [data-menu-sub-tabs]');
const side = page => page.locator('#appView > .app-nav .nav-sub[aria-label="일정"]');

for (const [name, size] of [['폰 412', {width:412, height:860}], ['폴드 접음 360', {width:360, height:800}], ['폴드 펼침 712', {width:712, height:860}]]) {
  test.describe(name, () => {
    test.use({viewport:size, hasTouch:true});

    test('[일정] 전환 줄 네 칸: 네 화면에서 같은 차례·같은 자리, 글자 잘림·줄바꿈 없음, 고른 칸 하나', async ({page}) => {
      const {seen} = await openReviewHome(page);
      await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click(); await on(page, 'calendar');
      const spots = [];
      for (const [view, label] of [['calendar', '달력'], ['tasks', '할 일'], ['diary', '하루 기록'], ['review', '돌아보기']]) {
        await bar(page).locator(`[data-view="${view}"]`).click(); await on(page, view);
        await expect(bar(page)).toHaveCount(1);
        await expect(bar(page).locator('button')).toHaveText(ROW);
        await expect(bar(page).locator('[aria-pressed="true"]')).toHaveText(label);
        await expect(page.locator('.mobile-tabs [data-mobile-schedule-tab]')).toHaveAttribute('aria-current', 'page');
        const cells = await bar(page).locator('button').evaluateAll(all => all.map(b => {
          const r = b.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(b); const lines = new Set([...t.getClientRects()].map(x => Math.round(x.top)));
          return {x:r.x, y:Math.round(r.y), right:r.right, lines:lines.size, cut:b.scrollWidth > b.clientWidth + 1};
        }));
        for (const c of cells) { expect(c.lines).toBe(1); expect(c.cut).toBe(false); expect(c.x).toBeGreaterThanOrEqual(0); expect(c.right).toBeLessThanOrEqual(size.width); }
        expect(new Set(cells.map(c => c.y)).size).toBe(1);
        const add = page.locator(view === 'calendar' ? '#calendarView #newEventBtn' : '#diaryView #newDiaryBtn'); // [+]는 같은 줄 오른쪽 끝 — 네 칸과 겹치지 않는다
        if (view === 'calendar' || view === 'diary') expect((await add.boundingBox()).x).toBeGreaterThanOrEqual(cells[3].right);
        spots.push(cells);
      }
      for (const cells of spots) cells.forEach((c, i) => { expect(Math.abs(c.x - spots[0][i].x)).toBeLessThanOrEqual(1); expect(c.y).toBe(spots[0][i].y); });
      await made(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      // 끝까지 내려도 마지막 줄이 전환 줄에 가리지 않는다.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const foot = await page.locator('#reviewView .rr-foot').boundingBox(), row = await bar(page).boundingBox();
      expect(foot.y + foot.height).toBeLessThanOrEqual(row.y);
      expect(seen.errors).toEqual([]);
    });

    test('뒤로가기는 앞 화면, [메뉴] 창에는 따로 없음, 좌우로 밀어도 [일정]의 다른 화면처럼 그대로', async ({page}) => {
      await openReviewHome(page);
      await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click(); await on(page, 'calendar');
      await bar(page).locator('[data-view="review"]').click(); await on(page, 'review'); await made(page);
      await expect(page.locator('#mobileMenu [data-view="review"]')).toHaveCount(0);
      const cdp = await page.context().newCDPSession(page), y = 300, x = Math.round(size.width * .8);
      await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x, y}]});
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:x - i * 25, y}]});
      await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      expect(await current(page)).toBe('review'); await expect(period(page)).toHaveText('12월 3주');
      await page.goBack(); await on(page, 'calendar');
    });
  });
}

for (const [name, size] of [['폴드 884', {width:884, height:1000}], ['PC 1280', {width:1280, height:860}]]) {
  test.describe(name, () => {
    test.use({viewport:size});

    test('왼쪽 메뉴 [일정] 아래 네 줄: 처음 모양 그대로(나중에 끼어들지 않음), 고른 표시, 머리 켜짐', async ({page}) => {
      // 왼쪽 메뉴가 화면에 보이는 순간부터 [일정] 하위 줄의 글자가 바뀔 때마다 적는다.
      await page.addInitScript(() => {
        window.__rows = [];
        const look = () => { const box = document.querySelector('#appView > .app-nav .nav-sub[aria-label="일정"]'); if (!box || !box.checkVisibility({opacityProperty:true, visibilityProperty:true})) return; const now = [...box.querySelectorAll('a')].map(a => a.textContent.trim()).join('|'); if (window.__rows.at(-1) !== now) window.__rows.push(now); };
        document.addEventListener('DOMContentLoaded', () => { if (!document.querySelector('#appView > .app-nav')) return; look(); new MutationObserver(look).observe(document.querySelector('#appView > .app-nav'), {childList:true, subtree:true, characterData:true}); });
      });
      const {seen} = await openReviewHome(page);
      await expect(side(page).locator('a')).toHaveText(ROW);
      await side(page).locator('[data-view="review"]').click(); await on(page, 'review'); await made(page);
      await expect(side(page).locator('[aria-current]')).toHaveText('돌아보기');
      await expect(page.locator('#appView > .app-nav .nav-btn[data-view="calendar"]')).toHaveClass(/active/);
      expect(await page.evaluate(() => window.__rows)).toEqual([ROW.join('|')]);
      await expect(page.locator('#reviewView > [data-menu-sub-tabs]')).toHaveCount(0); // PC는 왼쪽 메뉴가 맡는다
      await page.goBack(); await on(page, 'home');
      expect(seen.errors).toEqual([]);
    });

    test('저장해 둔 메뉴 순서는 그대로: [일정]을 맨 아래로 옮긴 사람도 네 줄이 함께 따라간다', async ({page}) => {
      await openHome(page, {menuLayout:{bar:['home', 'files', 'note'], rest:['team', 'life', 'bottom', 'calendar']}});
      const heads = page.locator('#appView > .app-nav .nav-btn:is([data-view],[data-basket-kind-nav]):not([data-view="home"])');
      await expect(heads).toHaveText(['파일', '노트', '조직·사업', '일정']);
      await expect(side(page).locator('a')).toHaveText(ROW);
    });
  });
}

test('PC 1280×800: 줄이 하나 늘어도 왼쪽 메뉴 맨 아래 줄까지 굴리지 않고 다 보인다', async ({page}) => {
  await page.setViewportSize({width:1280, height:800});
  await openReviewHome(page);
  await expect(side(page).locator('a')).toHaveText(ROW);
  expect(await page.locator('#appView > .app-nav').evaluate(n => n.scrollHeight - n.clientHeight)).toBeLessThanOrEqual(0);
});

for (const [name, size] of [['폰 412', {width:412, height:860}], ['PC 1280', {width:1280, height:860}]]) {
  test.describe(`여는 규칙 ${name}`, () => {
    test.use({viewport:size, hasTouch:size.width < 1000});
    const open = page => (size.width > 760 ? side(page) : bar(page)).locator('[data-view="review"]').click();
    const toCalendar = async page => { await page.locator(size.width > 760 ? '#appView > .app-nav .nav-btn[data-view="calendar"]' : '.mobile-tabs [data-mobile-schedule-tab]').click(); await on(page, 'calendar'); };

    test('메뉴로 열면 늘 이번 주: 다른 기간을 보고 나갔다 와도, 보던 중에 또 눌러도', async ({page}) => {
      await openReviewHome(page);
      await toCalendar(page);
      await open(page); await on(page, 'review'); await made(page);
      await expect(period(page)).toHaveText('12월 3주');
      await page.locator('[data-rr-unit="month"]').click(); await expect(period(page)).toHaveText('2026년 12월'); await made(page);
      await toCalendar(page); await open(page); await on(page, 'review');
      await expect(period(page)).toHaveText('12월 3주');
      await page.locator('[data-rr-unit="month"]').click(); await expect(period(page)).toHaveText('2026년 12월'); await made(page);
      await open(page); await expect(period(page)).toHaveText('12월 3주');
      await page.goBack(); await expect(period(page)).toHaveText('2026년 12월'); expect(await current(page)).toBe('review'); // 앞 칸에서 보던 달 그대로
      await page.goBack(); await on(page, 'calendar');
    });

    test('하루 기록에는 [돌아보기] 단추가 없다(날을 연 칸 머리 포함)', async ({page}) => {
      const {seen} = await openReviewHome(page);
      await page.evaluate(() => window.KPTURouter.go('diary'));
      await page.locator('[data-diary-day="2026-12-09"]').click();
      await expect(page.locator('#diaryView [data-diary-detail-close]')).toBeVisible();
      await expect(page.locator('#diaryRoot').getByText('돌아보기', {exact:true})).toHaveCount(0);
      expect(seen.errors).toEqual([]);
    });

    test('홈 한 줄로 열면 뒤로가기 = 홈, 그다음 메뉴로 열면 이번 주', async ({page}) => {
      await openReviewHome(page, {now:'2026-12-20T01:00:00Z'}); // 일요일: 지난주 = 12월 3주, 이번 주 = 12월 4주
      await page.locator('#homeView [data-home-review-open]').click(); await on(page, 'review');
      await expect(period(page)).toHaveText('12월 3주');
      await page.goBack(); await on(page, 'home');
      await toCalendar(page); await open(page); await on(page, 'review');
      await expect(period(page)).toHaveText('12월 4주');
      await page.goBack(); await on(page, 'calendar');
    });
  });
}
