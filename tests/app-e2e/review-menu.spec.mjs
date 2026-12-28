// P11 돌아보기 자리(2026-12-26 사용자 결정): 돌아보기는 [노트] › 읽을 거리의 제목 고르기 [전체 · 추천 · 아스날 · 돌아보기] 넷째 칸이다. [생활]·[일정] 하위 줄에는 없다(두 곳에 두지 않음).
// 고르기로 열면 늘 이번 주, 주/달은 화면 안에서. 뒤로가기 = 앞 화면. 홈 줄·노트 폴더·옛 주소(?view=review)는 그대로. 가짜 서버·가짜 자료만(오늘 = 2026-12-19, 12월 3주).
import {test, expect} from '@playwright/test';
import {openHome, OPERATOR_MENU_FEATURES, NO_LIFE_FEATURES} from './helpers/home-entry.mjs';
import {asUser} from './helpers/session-login.mjs';
import {openReviewHome} from './helpers/review-report-server.mjs';
import {pickRead, spreadNav} from './helpers/shell-navigation.mjs';
import {readPicked, readRows} from './helpers/read-switch.mjs';
import {NOTE_CELLS} from './helpers/note-view.mjs';

const PICKS = ['전체', '추천', '아스날', '돌아보기'];
const current = page => page.evaluate(() => window.KPTURouter.current);
const on = async (page, view) => { await expect.poll(() => current(page), {timeout:20000}).toBe(view); await expect(page.locator(`#${view}View`)).toBeVisible(); };
const period = page => page.locator('#reviewView [data-rr-name]');
const made = page => expect(page.locator('#reviewView [data-rr-made]')).toBeVisible({timeout:20000});
const bar = page => page.locator('[data-read-bar]');
const pick = page => page.locator('[data-read-pick]:visible');
const phone = page => page.viewportSize().width <= 760;
const cell = (page, id) => page.locator(phone(page) ? `.mobile-tabs [data-menu-id="${id}"]` : `#appView > .app-nav .nav-btn[data-menu-id="${id}"]`);
// 사람의 길: [노트] → [읽을 거리](추천이 열린다 — P10) → 제목 고르기 [돌아보기].
async function toFeed(page) {
  if (phone(page)) { await cell(page, 'note').click(); await on(page, 'basket'); }
  else await spreadNav(page);
  await page.locator('[data-read-bar-item="feed"]:visible').click(); await on(page, 'recs');
}
const toReview = async page => { await toFeed(page); await pickRead(page, 'review'); await on(page, 'review'); };
async function swipe(page, dx, y) {
  const cdp = await page.context().newCDPSession(page), x = page.viewportSize().width / 2 - dx / 2;
  await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x, y}]});
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:x + dx * i / 8, y}]});
  await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]}); await cdp.detach();
}

for (const [name, size] of [['폰 412', {width:412, height:860}], ['폴드 접음 360', {width:360, height:800}], ['폴드 접음 344', {width:344, height:800}], ['폴드 펼침 712', {width:712, height:860}]]) {
  test.describe(name, () => {
    test.use({viewport:size, hasTouch:true});

    test('P11: 고르기 넷째 칸 [돌아보기] — 아래 막대·하단바는 읽을 거리·노트, 고른 줄은 돌아보기, 넘침·가림 없음, 뒤로가기', async ({page}) => {
      const {seen} = await openReviewHome(page);
      await toFeed(page);
      await pick(page).click();
      const rows = page.locator('#readPickMenu button');
      await expect(rows).toHaveText(PICKS); await expect(page.locator('#readPickMenu [aria-pressed="true"]')).toHaveText('추천');
      await rows.last().click(); await on(page, 'review'); await made(page);
      await expect(page.locator('#reviewView [data-menu-sub-tabs]')).toHaveCount(0); // 옛 하위 줄 없음 — 막대 하나
      await expect(bar(page)).toHaveCount(1); await expect(readRows(page)).toHaveText(NOTE_CELLS); await expect(readPicked(page)).toHaveText(['읽을 거리']);
      await expect(page.locator('.mobile-tabs [aria-current]')).toHaveCount(1); await expect(cell(page, 'note')).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('[data-mobile-view-name] .read-title-name')).toHaveText('읽기'); await expect(pick(page)).toHaveText('돌아보기');
      expect(await pick(page).evaluate(el => { const r = el.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(el); return el.scrollWidth <= el.clientWidth + 1 && r.right <= innerWidth && new Set([...t.getClientRects()].map(x => Math.round(x.top))).size === 1; })).toBe(true);
      await pick(page).click(); await expect(page.locator('#readPickMenu [aria-pressed="true"]')).toHaveText('돌아보기');
      await page.keyboard.press('Escape'); await expect(page.locator('#readPickMenu')).toBeHidden(); expect(await current(page)).toBe('review');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      // 끝까지 내려도 마지막 줄이 아래 막대에 가리지 않는다. 막대는 하단바 바로 위.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const foot = await page.locator('#reviewView .rr-foot').boundingBox(), row = await bar(page).boundingBox(), tabs = await page.locator('.mobile-tabs').boundingBox();
      expect(foot.y + foot.height).toBeLessThanOrEqual(row.y); expect(Math.abs(row.y + row.height - tabs.y)).toBeLessThanOrEqual(4);
      await page.goBack(); await on(page, 'recs'); await expect(pick(page)).toHaveText('추천');
      await page.goBack(); await on(page, 'basket');
      expect(seen.errors).toEqual([]);
    });

    test('P11: 읽을 거리 칸끼리는 밀어서 넘어가지 않는다(RSW1) — 돌아보기에서도 옆 칸·[생활] 칸으로 가지 않음', async ({page}) => {
      await openReviewHome(page); await toReview(page); await made(page);
      for (const dx of [-180, 180]) { await swipe(page, dx, 300); await page.waitForTimeout(400); expect(await current(page)).toBe('review'); await expect(period(page)).toHaveText('12월 3주'); }
      await page.goBack(); await on(page, 'recs'); // 밀기로 기록 칸이 늘지 않았다
    });
  });
}

for (const [name, size] of [['폴드 880', {width:880, height:1000}], ['PC 1280', {width:1280, height:860}]]) {
  test.describe(name, () => {
    test.use({viewport:size});

    test('P11: 왼쪽 메뉴 — [생활]·[일정]에 돌아보기 없음, 돌아보기를 보면 [노트] › 읽을 거리 줄이 켜진다, 처음 모양 그대로', async ({page}) => {
      await page.addInitScript(() => {
        window.__rows = [];
        const look = () => { const nav = document.querySelector('#appView > .app-nav'); if (!nav?.checkVisibility({opacityProperty:true, visibilityProperty:true})) return; const now = [...nav.querySelectorAll('.nav-sub')].map(b => [...b.querySelectorAll('a')].map(a => a.textContent.trim()).join('|')).join(' / '); if (window.__rows.at(-1) !== now) window.__rows.push(now); };
        const loop = () => { look(); requestAnimationFrame(loop); }; loop();
      });
      const {seen} = await openReviewHome(page);
      await expect(page.locator('#appView > .app-nav').getByText('돌아보기', {exact:true})).toHaveCount(0);
      await toReview(page); await made(page);
      await expect(page.locator('#appView > .app-nav .nav-sub [aria-current]')).toHaveText('읽을 거리');
      await expect(cell(page, 'note')).toHaveClass(/active/); await expect(cell(page, 'life')).not.toHaveClass(/active/);
      await expect(page.locator('[data-topline-where] li')).toHaveText(['읽기돌아보기']); await expect(bar(page)).toHaveCount(0);
      await pick(page).click(); await expect(page.locator('#readPickMenu button')).toHaveText(PICKS); await expect(page.locator('#readPickMenu [aria-pressed="true"]')).toHaveText('돌아보기'); await page.keyboard.press('Escape');
      expect((await page.evaluate(() => window.__rows)).length).toBe(1);
      await page.goBack(); await on(page, 'recs'); await page.goBack(); await on(page, 'home');
      expect(seen.errors).toEqual([]);
    });
  });
}

// 메뉴를 고쳐 둔 옛 설정(돌아보기 이름이 남아 있는 것 포함)·[생활] 숨김·[생활] 없음에서도 메뉴가 깨지지 않고 같은 자리에서 열린다.
for (const [who, opt] of [
  ['옛 저장값에 돌아보기 이름이 남음', {menuLayout:{bar:['home', 'files', 'note', 'review'], rest:['team', 'life', 'review', 'bottom', 'calendar', 'review']}}],
  ['[생활]을 숨김', {menuLayout:{bar:['home', 'note', 'calendar'], rest:['files', 'team', 'bottom', 'hidden', 'life']}}],
  ['[생활] 없는 작업공간', {features:NO_LIFE_FEATURES}]]) {
  for (const width of [412, 1280]) test(`P11 ${width}: ${who} — 읽을 거리 고르기에만 있다`, async ({page}) => {
    await page.setViewportSize({width, height:860});
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await openHome(page, {now:'2026-12-19T03:00:00Z', ...opt});
    const life = await cell(page, 'life').count(), home = who.startsWith('옛') ? 'life' : 'calendar';
    expect(life).toBe(home === 'life' ? 1 : 0);
    await cell(page, home).click(); await on(page, home === 'life' ? 'habits' : 'calendar');
    const rows = page.locator(width <= 760 ? '#appView .view-panel:not(.hidden) > [data-menu-sub-tabs] button' : `#appView > .app-nav [data-nav-sub="${home}"] a`);
    await expect(rows.filter({hasText:/^일기$/})).toHaveCount(1); await expect(rows.filter({hasText:'돌아보기'})).toHaveCount(0);
    await toFeed(page); await pickRead(page, 'review'); await on(page, 'review'); await expect(readPicked(page)).toHaveText(['읽을 거리']);
    expect(errors).toEqual([]);
  });
}

// 돌아보기를 볼 수 없는 이용자: 고르기 창에도 없고, 주소로 와도 홈(판정은 view-loader.js VIEW_FEATURES·서버 그대로). asUser = 시험 도구가 full_app 키를 더하지 않게.
for (const width of [412, 1280]) test(`P11 ${width}: 전체 기능이 없는 이용자 — 고르기는 [전체·추천·아스날], 주소는 홈`, async ({page}) => {
  await page.setViewportSize({width, height:860});
  asUser(page);
  await openHome(page, {query:'?view=review', features:['outside', 'arsenal', 'life']});
  await on(page, 'home');
  await toFeed(page); await pick(page).click(); await expect(page.locator('#readPickMenu button')).toHaveText(PICKS.slice(0, 3));
});

// 읽을 거리 기능은 없고 전체 기능만 있는 작업공간: 돌아보기로 가는 길이 메뉴에서 사라지지 않는다(읽을 거리 = 돌아보기 한 칸).
for (const width of [412, 1280]) test(`P11 ${width}: 읽을 거리 기능이 없고 돌아보기만 있는 작업공간 — [읽을 거리]가 돌아보기를 연다`, async ({page}) => {
  await page.setViewportSize({width, height:860});
  asUser(page); await openReviewHome(page, {features:['full_app', 'life']});
  if (phone(page)) { await cell(page, 'note').click(); await on(page, 'basket'); }
  await page.locator('[data-read-bar-item="feed"]:visible').click(); await on(page, 'review'); await made(page);
  await pick(page).click(); await expect(page.locator('#readPickMenu button')).toHaveText(['돌아보기']);
});

test('PC 1280×800: 왼쪽 메뉴 맨 아래 줄까지 굴리지 않고 다 보인다([생활] 없는 작업공간)', async ({page}) => {
  await page.setViewportSize({width:1280, height:800});
  await openReviewHome(page, {features:NO_LIFE_FEATURES});
  await expect(page.locator('#appView > .app-nav [data-nav-sub="calendar"] a')).toHaveText(['달력', '할 일', '일기']);
  expect(await page.locator('#appView > .app-nav').evaluate(n => n.scrollHeight - n.clientHeight)).toBeLessThanOrEqual(0);
});

for (const [name, size] of [['폰 412', {width:412, height:860}], ['PC 1280', {width:1280, height:860}]]) {
  test.describe(`여는 규칙 ${name}`, () => {
    test.use({viewport:size, hasTouch:size.width < 1000});
    const toCalendar = async page => { await cell(page, 'calendar').click(); await on(page, 'calendar'); };

    test('P11: 고르기로 열면 늘 이번 주 — 다른 기간을 보고 나갔다 와도, 보던 중에 또 골라도', async ({page}) => {
      await openReviewHome(page, {features:OPERATOR_MENU_FEATURES});
      await toCalendar(page);
      await toReview(page); await made(page);
      await expect(period(page)).toHaveText('12월 3주');
      await page.locator('[data-rr-unit="month"]').click(); await expect(period(page)).toHaveText('2026년 12월'); await made(page);
      await toCalendar(page); await toReview(page);
      await expect(period(page)).toHaveText('12월 3주');
      await page.locator('[data-rr-unit="month"]').click(); await expect(period(page)).toHaveText('2026년 12월'); await made(page);
      await pickRead(page, 'review'); await expect(period(page)).toHaveText('12월 3주');
      await page.goBack(); await expect(period(page)).toHaveText('2026년 12월'); expect(await current(page)).toBe('review'); // 앞 칸에서 보던 달 그대로
      await page.goBack(); await on(page, 'recs');
    });

    test('일기에는 [돌아보기] 단추가 없다(날을 연 칸 머리 포함)', async ({page}) => {
      const {seen} = await openReviewHome(page);
      await page.evaluate(() => window.KPTURouter.go('diary'));
      await page.locator('[data-diary-day="2026-12-09"]').click();
      await expect(page.locator('#diaryView [data-diary-detail-close]')).toBeVisible();
      await expect(page.locator('#diaryRoot').getByText('돌아보기', {exact:true})).toHaveCount(0);
      expect(seen.errors).toEqual([]);
    });

    test('P11: 홈 한 줄로 열면 뒤로가기 = 홈(켜진 칸은 읽을 거리), 그다음 고르기로 열면 이번 주', async ({page}) => {
      await openReviewHome(page, {now:'2026-12-20T01:00:00Z'}); // 일요일: 지난주 = 12월 3주, 이번 주 = 12월 4주
      await page.locator('#homeView [data-home-review-open]').click(); await on(page, 'review');
      await expect(period(page)).toHaveText('12월 3주'); await expect(readPicked(page)).toHaveText(['읽을 거리']); await expect(pick(page)).toHaveText('돌아보기');
      await page.goBack(); await on(page, 'home');
      await toReview(page);
      await expect(period(page)).toHaveText('12월 4주');
      await page.goBack(); await on(page, 'recs');
    });
  });
}
