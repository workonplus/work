import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { openHeadMenu, sizeBtn } from './helpers/photo-head.mjs';
import { screenFind } from './helpers/screen-find.mjs';
// PHOTO-연속묶기(요청함 11/26): 짧은 시간에 연달아 찍은 사진은 [사진] 목록에서 대표 한 장 + 장수로 묶어 보이고, 크게 보기에서는 묶음 사진이 이어서 넘어간다.
// 머리 줄 [연속 사진 묶어 보기] 단추(기본 켜짐 = 눌린 모양, 요청 4203번에 ⋯ 메뉴 체크 줄에서 옮김)를 누르면 낱장, 켜고 끈 값은 서버(view_prefs.photo_view.burst)에 저장돼 새로 고쳐도 그대로.
// 가짜 사진 칸(1x1 그림)과 지어낸 Supabase 응답만 쓴다. 폰 412·PC 1280.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const mk = (id, day, at) => ({ id, name: `${id}.jpg`, day, taken_at: `${day}T${at}.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null, uploaded_at: `${day}T${at}.000Z`, size_bytes: 100 });
// 10-05: 한 장 + 5장 연사(20초 간격). 10-04: 30초 간격 2장(묶지 않음). 10-03: 3장(1분 간격).
const MEDIA = [
  mk('S1', '2026-10-05', '08:00:00'),
  ...['03:00:00', '03:00:20', '03:00:40', '03:01:00', '03:01:20'].map((at, i) => mk(`B${i + 1}`, '2026-10-05', at)),
  mk('P1', '2026-10-04', '05:00:00'), mk('P2', '2026-10-04', '05:00:30'),
  ...[0, 1, 2].map(i => mk(`C${i + 1}`, '2026-10-03', `02:0${i}:00`)),
];
const newest = (a, b) => b.taken_at.localeCompare(a.taken_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
async function fixture(page, width, media = MEDIA) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await openHome(page);
  const server = await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'library') { const items = media.slice().sort(newest); return r.fulfill({ json: { items, next_cursor: null, indexing: false } }); }
    if (body.action === 'months') { const months = {}; for (const m of media) months[m.day.slice(0, 7)] = (months[m.day.slice(0, 7)] || 0) + 1; return r.fulfill({ json: { months, total: media.length } }); }
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  return server;
}
async function openPhotos(page, width, media = MEDIA) {
  if (width <= 760) {
    { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
  await expect(page.locator('#photosRoot [data-photos-list] [data-photos-id]')).toHaveCount(media.length);
}
const cells = page => page.locator('#photosRoot [data-photos-list] .diary-grid-item:visible');
const dayCells = (page, day) => page.locator(`#photosRoot [data-photos-day="${day}"] + .photos-grid .diary-grid-item:visible`);
const marks = page => page.locator('#photosRoot [data-photos-burst-mark]');
const toggle = page => page.locator('[data-sf-tools="photos"] [data-photos-burst]');

for (const [width, touch] of [[412, true], [1280, false]]) {
  test.describe(`연속 사진 묶어 보기 ${width}`, () => {
    test.use({ hasTouch: touch, isMobile: touch });
    test('기본 켜짐: 연달아 찍은 3장 이상만 대표 한 장 + 장수로 묶인다', async ({ page }) => {
      await fixture(page, width);
      await openPhotos(page, width);
      await expect(cells(page)).toHaveCount(1 + 1 + 2 + 1);                 // 10-05: 한 장 + 연사 대표 · 10-04: 2장 그대로 · 10-03: 대표
      await expect(dayCells(page, '2026-10-05')).toHaveCount(2);
      await expect(dayCells(page, '2026-10-04')).toHaveCount(2);
      await expect(dayCells(page, '2026-10-03')).toHaveCount(1);
      await expect(marks(page)).toHaveCount(2);
      await expect(page.locator('#photosRoot [data-photos-burst="5"] [data-photos-burst-mark]')).toHaveText('5장');
      await expect(page.locator('#photosRoot [data-photos-burst="3"] [data-photos-burst-mark]')).toHaveText('3장');
      await expect(page.locator('#photosRoot [data-photos-burst="5"]')).toHaveAttribute('aria-label', /연속 사진 5장 묶음/);
      await expect(page.locator('#photosRoot [data-photos-id="B5"]')).toHaveAttribute('data-photos-burst', '5'); // 화면 순서 첫 장(가장 늦게 찍은 장)이 대표
      for (const id of ['B1', 'B2', 'B3', 'B4']) await expect(page.locator(`#photosRoot [data-photos-id="${id}"]`)).toBeHidden();
    });

    test('대표를 누르면 크게 보기에서 묶음 사진이 이어서 넘어간다', async ({ page }) => {
      await fixture(page, width);
      await openPhotos(page, width);
      await page.locator('#photosRoot [data-photos-id="B5"]').click();
      const count = page.locator('[data-diary-viewer-count]');
      await expect(count).toHaveText(`2 / ${MEDIA.length}`);                    // 한 장(S1) 다음이 대표
      await page.keyboard.press('ArrowRight');
      await expect(count).toHaveText(`3 / ${MEDIA.length}`);                    // 묶음 안 다음 사진(숨은 칸)으로 넘어감
      await page.keyboard.press('ArrowRight');
      await expect(count).toHaveText(`4 / ${MEDIA.length}`);
    });

    test('머리 줄 단추를 한 번 누르면 낱장, 다시 누르면 묶음 · 서버에 저장돼 새로 고쳐도 유지', async ({ page }) => {
      const server = await fixture(page, width);
      await openPhotos(page, width);
      await expect(toggle(page)).toBeVisible();
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
      await openHeadMenu(page); // ⋯ 안에는 같은 스위치를 두지 않는다(겹친 자리 없음)
      await expect(page.locator('#photosHeadMenu [data-photos-burst-toggle]')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await toggle(page).click();
      await expect(cells(page)).toHaveCount(MEDIA.length);
      await expect(marks(page)).toHaveCount(0);
      await expect.poll(() => server.value?.photo_view?.burst).toBe(false);
      // 새로 고쳐도 꺼진 채(서버 값).
      await page.reload();
      await openPhotos(page, width);
      await expect(cells(page)).toHaveCount(MEDIA.length);
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
      // 다시 켜면 묶음, 기본값(켜짐)은 칸을 적지 않는다.
      await toggle(page).click();
      await expect(cells(page)).toHaveCount(5);
      await expect(marks(page)).toHaveCount(2);
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => server.value?.photo_view?.burst).toBeUndefined();
      await page.reload();
      await openPhotos(page, width);
      await expect(cells(page)).toHaveCount(5);
    });

    test('같은 종류: 날짜 순서가 아닌 정렬 · 찾는 중 · 월·연 보기에서는 묶지 않는다(스위치도 숨김)', async ({ page }) => {
      await fixture(page, width);
      await openPhotos(page, width);
      await expect(marks(page)).toHaveCount(2);
      // 정렬: 파일 이름 가나다 → 낱장 · 스위치 없음 → 찍은 날 최근 먼저로 돌아오면 다시 묶임
      const sortBtn = page.locator('[data-sf-tools="photos"] [data-photos-sort]');
      await sortBtn.click();
      await page.locator('#photosSortMenu button').nth(3).click();
      await expect(cells(page)).toHaveCount(MEDIA.length);
      await expect(marks(page)).toHaveCount(0);
      await expect(toggle(page)).toBeHidden();
      await sortBtn.click();
      await page.locator('#photosSortMenu button').nth(0).click();
      await expect(cells(page)).toHaveCount(5);
      await expect(toggle(page)).toBeVisible();
      // 찾는 중: 이름에 맞는 사진은 모두 낱장으로
      const box = await screenFind(page);
      await box.fill('B');
      await expect(cells(page)).toHaveCount(5);
      await expect(marks(page)).toHaveCount(0);
      await expect(page.locator('#photosRoot [data-photos-id="B1"]')).toBeVisible();
      await box.fill('');
      await expect(marks(page)).toHaveCount(2);
      // 월 보기: 묶음 표시도 스위치도 없다
      for (let k = 0; k < 8 && !(await page.locator('#photosRoot [data-photos-zoom]').count()); k++) { await openHeadMenu(page); await sizeBtn(page, '-1').click(); }
      await expect(page.locator('#photosRoot [data-photos-zoom]')).toHaveAttribute('data-photos-zoom', 'month');
      await expect(marks(page)).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(toggle(page)).toBeHidden(); // 월 보기에서는 머리 줄 단추도 없다
    });

    test('요청 #4179: 고르는 중에도 묶음 그대로 — 대표 칸을 고르면 묶음 사진 모두, 고르기를 끝내도 그대로', async ({ page }) => {
      await fixture(page, width);
      await openPhotos(page, width);
      const b = await page.locator('#photosRoot [data-photos-id="B5"]').boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
      await expect(page.locator('#photosRoot.is-selecting')).toHaveCount(1);
      await expect(cells(page)).toHaveCount(5);                                   // 묶음이 풀리지 않는다
      await expect(page.locator('[data-photos-sel-count]')).toHaveText('5개 선택됨'); // 대표 칸 = 묶음 5장
      await expect(page.locator('#photosRoot [data-photos-id="B5"]')).toHaveAttribute('aria-pressed', 'true');
      // 대표 칸을 한 번 더 누르면 묶음 모두 풀림, 낱장(S1)은 그 한 장.
      await page.locator('#photosRoot [data-photos-id="B5"]').click();
      await expect(page.locator('[data-photos-sel-count]')).toHaveText('0개 선택됨');
      await page.locator('#photosRoot [data-photos-id="S1"]').click();
      await expect(page.locator('[data-photos-sel-count]')).toHaveText('1개 선택됨');
      await page.locator('[data-photos-sel-off]').click();
      await expect(page.locator('#photosRoot.is-selecting')).toHaveCount(0);
      await expect(cells(page)).toHaveCount(5);
    });
  });
}

// 요청 #4179: 묶음 보기에서 화면 중간의 사진을 꾹 눌러 고르기를 시작해도 그 사진이 제자리(화면 위치·스크롤 그대로)에 있어야 한다.
// 날마다 연사 5장 묶음 + 낱장 2장을 12일치 — 누른 사진 위에 묶음이 여럿 있어, 고르기가 묶음을 풀면 아래로 크게 밀린다.
const LONG = [];
for (let d = 0; d < 12; d++) {
  const day = `2026-09-${String(28 - d).padStart(2, '0')}`;
  LONG.push(mk(`L${d}a`, day, '09:00:00'), mk(`L${d}b`, day, '07:00:00'));
  for (let k = 0; k < 5; k++) LONG.push(mk(`L${d}r${k}`, day, `03:00:${String(k * 10).padStart(2, '0')}`));
}
const scrollState = page => page.evaluate(() => {
  const out = [document.scrollingElement.scrollTop];
  for (let el = document.querySelector('#photosRoot [data-photos-list]'); el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') out.push(el.scrollTop);
  return out;
});
for (const [width, touch] of [[412, true], [884, true], [1280, false]]) {
  test.describe(`묶음 보기 꾹 눌러 고르기 제자리 ${width}`, () => {
    test.use({ hasTouch: touch, isMobile: touch && width < 800 });
    test('화면 중간 사진을 꾹 누르면 그 사진이 골라지고 위치가 그대로(스크롤은 고르기 막대 높이만)', async ({ page }) => {
      await fixture(page, width, LONG);
      await openPhotos(page, width, LONG);
      await expect(marks(page)).toHaveCount(12);
      const target = page.locator('#photosRoot [data-photos-id="L7a"]');
      // 고른 사진이 화면 가운데쯤 오게 굴린다(그 위에 묶음 7개).
      await target.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(300);
      const before = await target.boundingBox(), scrollBefore = await scrollState(page);
      expect(before.y).toBeGreaterThan(100);
      await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
      await expect(page.locator('#photosRoot.is-selecting')).toHaveCount(1);
      await expect(target).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-photos-sel-count]')).toHaveText('1개 선택됨');
      await page.waitForTimeout(300);
      const after = await target.boundingBox();
      expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(4);
      // 스크롤: 고르기 막대(목록 위에 붙는 한 줄, 공용 .kptu-selbar)가 들어오는 높이만큼만 브라우저가 맞춘다(그 밖에는 그대로).
      // 고치기 전에는 묶음이 풀려 누른 사진 위 숨은 칸 28장이 펼쳐지며 수백 px 밀렸다.
      // 막대 한 줄 자리 = 막대 높이(S8: 40px 이하) + 아래 여백·칸 사이 간격 → 48px 안.
      const barH = 48;
      const scrollAfter = await scrollState(page);
      expect(scrollAfter.length).toBe(scrollBefore.length);
      scrollAfter.forEach((v, i) => { expect(v - scrollBefore[i]).toBeGreaterThanOrEqual(0); expect(v - scrollBefore[i]).toBeLessThanOrEqual(barH); });
      await expect(marks(page)).toHaveCount(12); // 묶음이 풀리지 않는다
      // 고르기를 끝내도 제자리.
      await page.locator('[data-photos-sel-off]').click();
      await expect(page.locator('#photosRoot.is-selecting')).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(Math.abs((await target.boundingBox()).y - before.y)).toBeLessThanOrEqual(4);
    });
  });
}

// 요청 #4203(사용자 12/12): ① 머리 줄 [연속 사진 묶어 보기] 한 번 누르기로 전체 묶음 풀기 ↔ 다시 묶기, 보던 사진은 제자리.
// ② 아래로 밀면 머리 줄이 사라지고 위로 조금 밀면 맨 위에 붙어 다시 보인다(공용 screen-head-reveal.js = 글 읽기 머리 다시 보기와 같은 부품),
//    고르는 중(고르기 막대)에는 새로 보이지 않고, 맨 위로 가면 제자리. 처음 열 때 머리 줄 모양은 바뀌지 않는다.
const headLine = page => page.locator('[data-sf-tools="photos"]').locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " mobile-shell-header ") or @data-screen-tools="line"][1]');
const headInfo = page => page.evaluate(() => {
  const h = document.querySelector('[data-sf-tools="photos"]').closest('.mobile-shell-header, [data-screen-tools="line"]');
  const r = h.getBoundingClientRect(), cs = getComputedStyle(h);
  return { top: r.top, bottom: r.bottom, shown: cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5, stickTop: parseFloat(cs.top) || 0 };
});
// 화면에서 보던 사진 = 머리 줄(보이면 그 아래, 아니면 붙는 자리) 아래 첫 칸.
const topCell = page => page.evaluate(() => {
  const h = document.querySelector('[data-sf-tools="photos"]').closest('.mobile-shell-header, [data-screen-tools="line"]');
  const cs = getComputedStyle(h), shown = cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5;
  const edge = Math.max(0, shown ? h.getBoundingClientRect().bottom : parseFloat(cs.top) || 0);
  const c = [...document.querySelectorAll('#photosRoot [data-photos-list] [data-photos-id]')].find(b => !b.hidden && b.getBoundingClientRect().bottom > edge + 1);
  return { id: c.dataset.photosId, y: c.getBoundingClientRect().top };
});
const cellY = (page, id) => page.locator(`#photosRoot [data-photos-id="${id}"]`).evaluate(el => el.getBoundingClientRect().top);
const scrollSteps = async (page, dy, n) => { for (let i = 0; i < n; i++) { await page.evaluate(d => window.scrollBy(0, d), dy); await page.waitForTimeout(60); } await page.waitForTimeout(250); };
// 묶음 L{d}r0..r4의 대표는 화면 첫 장(가장 늦게 찍은 r4).
const leaderOf = id => id.replace(/^(L\d+)r\d$/, '$1r4');

for (const [width, touch] of [[412, true], [1280, false]]) {
  test.describe(`요청 #4203 묶음 전환·머리 줄 다시 보기 ${width}`, () => {
    test.use({ hasTouch: touch, isMobile: touch });
    test('머리 줄 단추로 묶음 풀기 ↔ 다시 묶기 — 보던 사진이 같은 자리', async ({ page }) => {
      const server = await fixture(page, width, LONG);
      await openPhotos(page, width, LONG);
      await expect(marks(page)).toHaveCount(12);
      await page.locator('#photosRoot [data-photos-id="L6a"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(300);
      await scrollSteps(page, -30, 3);                       // 위로 조금 → 머리 줄이 맨 위에 붙어 보인다
      expect((await headInfo(page)).shown).toBe(true);
      // 풀기: 보던 사진이 같은 높이(위 묶음 6개가 펼쳐져도)
      const a = await topCell(page);
      await toggle(page).click();
      await expect(marks(page)).toHaveCount(0);
      await expect(cells(page)).toHaveCount(LONG.length);
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
      await page.waitForTimeout(250);
      expect(Math.abs((await cellY(page, a.id)) - a.y)).toBeLessThanOrEqual(4);
      expect((await headInfo(page)).shown).toBe(true);        // 누른 머리 줄은 그대로 보인다
      await expect.poll(() => server.value?.photo_view?.burst).toBe(false);
      // 다시 묶기: 보던 사진(묶음 안이면 그 대표 칸)이 같은 높이
      await scrollSteps(page, 40, 2); await scrollSteps(page, -30, 2);
      const b = await topCell(page);
      await toggle(page).click();
      await expect(marks(page)).toHaveCount(12);
      await page.waitForTimeout(250);
      const shownId = (await page.locator(`#photosRoot [data-photos-id="${b.id}"]`).isVisible()) ? b.id : leaderOf(b.id);
      expect(Math.abs((await cellY(page, shownId)) - b.y)).toBeLessThanOrEqual(4);
      await expect.poll(() => server.value?.photo_view?.burst).toBeUndefined();
    });

    test('아래로 밀면 머리 줄이 사라지고, 위로 조금 밀면 맨 위에 붙어 다시 보인다(목록은 밀리지 않음) · 고르는 중에는 안 보임', async ({ page }) => {
      await fixture(page, width, LONG);
      // 처음 열 때 머리 줄 단추 구성이 바뀌지 않는다(묶음 단추가 나중에 나타나거나 사라지지 않음).
      await page.evaluate(() => { // 앱은 이미 떠 있고 사진 화면은 아직 안 열렸다 — 지금부터 단추 숨김 바뀜을 센다
        window.__burstFlips = 0;
        new MutationObserver(ms => { for (const m of ms) if (m.target.matches?.('[data-photos-burst]') && m.attributeName === 'hidden') window.__burstFlips++; })
          .observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
      });
      await openPhotos(page, width, LONG);
      await expect(toggle(page)).toBeVisible();
      await page.waitForTimeout(800);
      expect(await page.evaluate(() => window.__burstFlips)).toBe(0);
      const h0 = await headInfo(page);
      expect(h0.shown).toBe(true);
      // 아래로 → 사라짐
      await scrollSteps(page, 200, 6);
      await expect.poll(async () => (await headInfo(page)).shown).toBe(false);
      // 작게 흔들기(문턱 아래)에는 그대로 숨음
      await scrollSteps(page, -10, 1);
      expect((await headInfo(page)).shown).toBe(false);
      // 위로 조금 → 맨 위(붙는 자리)에 다시 보이고, 사진은 민 만큼만 움직인다
      const before = await topCell(page);
      await scrollSteps(page, -25, 2);
      const h1 = await headInfo(page);
      expect(h1.shown).toBe(true);
      expect(Math.abs(h1.top - h1.stickTop)).toBeLessThanOrEqual(1);
      expect(Math.abs((await cellY(page, before.id)) - (before.y + 50))).toBeLessThanOrEqual(1);
      await expect(toggle(page)).toBeVisible();
      // 다시 아래로 → 사라짐
      await scrollSteps(page, 30, 2);
      await expect.poll(async () => (await headInfo(page)).shown).toBe(false);
      // 고르는 중: 고르기 막대가 맨 위에 붙고, 위로 밀어도 머리 줄은 새로 보이지 않는다(막대와 겹치지 않게)
      const mid = await page.evaluate(() => [...document.querySelectorAll('#photosRoot [data-photos-list] [data-photos-id]')].find(b => !b.hidden && b.getBoundingClientRect().top > innerHeight / 3).dataset.photosId);
      const box = await page.locator(`#photosRoot [data-photos-id="${mid}"]`).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
      await expect(page.locator('#photosRoot.is-selecting')).toHaveCount(1);
      await scrollSteps(page, -30, 3);
      expect((await headInfo(page)).shown).toBe(false);
      await expect(page.locator('[data-photos-sel]')).toBeVisible();
      await page.locator('[data-photos-sel-off]').click();
      await expect(page.locator('#photosRoot.is-selecting')).toHaveCount(0);
      // 맨 위로 → 제자리(처음과 같은 자리), 보임
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
      const h2 = await headInfo(page);
      expect(h2.shown).toBe(true);
      expect(Math.abs(h2.top - h0.top)).toBeLessThanOrEqual(1);
      // 가로 넘침 없음
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  });
}
