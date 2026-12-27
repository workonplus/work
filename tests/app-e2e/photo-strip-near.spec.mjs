// PHOTO-더하기 P5(요청 4180번 ①-6, 고른 모양 docs/design/approved/photo-more.md B①): 사진 크게 보기 '그 무렵' 한 줄.
// 사진 칸 아래 자기 자리(높이 고정), 줄 위 좌우·‹ ›·←/→ = 기록만 넘김(사진 그대로), 위아래 = 아무것도 안 함, 누르면 크게 보기를 닫고 그 기록으로.
// 서버 허용이 없으면 줄 자리도 없다. 기록·사진은 가짜.
import {test, expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const DAY_START = '2026-10-29T15:00:00.000Z'; // 10/30 서울 0시 — 원드라이브 가짜 사진 O1(10/30 12:00 서울)의 날
const LONG = '아주 긴 가짜 회의 이름 '.repeat(12).trim();
async function start(page, width, {features = ['photo_people'], app = false, title = '가상 회의'} = {}) {
  const asked = [];
  const {state} = await phonePhotosFixture(page, {app, before: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES, ...features]}));
    const on = (r, key) => { const hit = decodeURIComponent(new URL(r.request().url()).search).includes(DAY_START); if (hit) asked.push(key); return hit; };
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/google-calendar' && u.searchParams.get('action') === 'events' && u.searchParams.get('timeMin') === DAY_START,
      r => { asked.push('events'); return r.fulfill({json: {events: [{id: 'ev1', title: '가상 현장 방문', start: '2026-10-30T14:00:00+09:00', end: '2026-10-30T15:00:00+09:00', calendarId: 'c'}]}}); });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_meetings' && u.search.includes('meeting_at'),
      r => r.fulfill({json: on(r, 'meetings') ? [{id: 'm1', series_name: title, title: '1차', meeting_at: '2026-10-30T02:30:00Z'}] : []}));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_suborganization_updates',
      r => r.fulfill({json: on(r, 'updates') ? [{id: 'u1', organization_id: 'o', occurred_at: '2026-10-30T09:00:00Z', raw_text: '가짜'}] : []}));
  }});
  await openPhotos(page, width);
  return {state, asked};
}
const root = page => page.locator('#photosRoot'), viewer = page => page.locator('[data-diary-viewer]');
const near = page => viewer(page).locator('[data-strip-near]'), text = page => near(page).locator('[data-strip-near-open]');
const count = page => viewer(page).locator('[data-diary-viewer-count]');
const stageBox = page => viewer(page).locator('.diary-viewer-stage').evaluate(e => { const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height)]; });
async function swipe(page, sel, dx, dy) {
  await page.evaluate(([s, x, y]) => {
    const el = document.querySelector(s), b = el.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const t = (px, py) => new Touch({identifier: 1, target: el, clientX: px, clientY: py});
    el.dispatchEvent(new TouchEvent('touchstart', {bubbles: true, cancelable: true, touches: [t(cx, cy)], changedTouches: [t(cx, cy)]}));
    el.dispatchEvent(new TouchEvent('touchmove', {bubbles: true, cancelable: true, touches: [t(cx + x / 2, cy + y / 2)], changedTouches: [t(cx + x / 2, cy + y / 2)]}));
    el.dispatchEvent(new TouchEvent('touchend', {bubbles: true, cancelable: true, touches: [], changedTouches: [t(cx + x, cy + y)]}));
  }, [sel, dx, dy]);
}

test.describe('PC 1280', () => {
  test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('가까운 순서 한 줄, ‹ ›·←/→는 기록만 넘기고 사진은 그대로, 사진을 넘겨도 사진 자리가 밀리지 않는다', async ({page}) => {
    const {state, asked} = await start(page, 1280);
    await root(page).locator('[data-photos-open]').first().click();
    await expect(text(page)).toHaveText('그 무렵 · 11:30 · 사업 보고 · 가상 회의');
    await expect(near(page).locator('[data-strip-near-count]')).toHaveText('1/3');
    await expect(count(page)).toHaveText('1 / 3');
    const before = await stageBox(page);
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/near-1280.png`});
    await near(page).getByRole('button', {name: '다음 기록'}).click();
    await expect(text(page)).toHaveText('그 무렵 · 14:00 · 일정 · 가상 현장 방문');
    await text(page).focus(); await page.keyboard.press('ArrowRight');
    await expect(text(page)).toHaveText('그 무렵 · 18:00 · 조직 기록 · 테스트 조직');
    await expect(near(page).getByRole('button', {name: '다음 기록'})).toBeDisabled();
    await page.keyboard.press('ArrowLeft'); await expect(near(page).locator('[data-strip-near-count]')).toHaveText('2/3');
    await expect(count(page)).toHaveText('1 / 3'); // 줄에 초점이 있을 때 ←/→는 사진을 넘기지 않는다
    // 초점이 사진 칸이면 →는 사진. 다음 사진(다른 날)은 기록이 없어 글만 비고 자리는 그대로.
    await viewer(page).locator('[data-diary-viewer-strip]').focus(); await page.keyboard.press('ArrowRight');
    await expect(count(page)).toHaveText('2 / 3'); await expect(text(page)).toBeHidden();
    expect(await stageBox(page)).toEqual(before);
    await page.keyboard.press('ArrowLeft'); await expect(count(page)).toHaveText('1 / 3');
    await expect(text(page)).toHaveText('그 무렵 · 11:30 · 사업 보고 · 가상 회의'); // 사진으로 돌아오면 첫 기록부터
    expect(await stageBox(page)).toEqual(before);
    expect(asked.filter(k => k === 'events')).toHaveLength(1); // 같은 날은 한 번만 읽는다
    await text(page).click(); await expect(viewer(page)).toHaveCount(0); // 누르면 크게 보기를 닫고 그 기록으로
    expect(state.errors).toEqual([]);
  });
  test('긴 제목은 줄임표로 한 줄, 화면 폭을 넘지 않는다', async ({page}) => {
    await start(page, 1280, {title: LONG});
    await root(page).locator('[data-photos-open]').first().click();
    await expect(text(page)).toContainText('아주 긴 가짜 회의 이름');
    const fit = await near(page).evaluate(e => { const b = e.getBoundingClientRect(), t = e.querySelector('[data-strip-near-text]'); return [b.right <= window.innerWidth + 1, b.height < 40, t.scrollWidth > t.clientWidth]; });
    expect(fit).toEqual([true, true, true]);
  });
  test('서버 허용이 없는 작업공간은 줄 자리도 없고 그날 기록을 읽지 않는다', async ({page}) => {
    asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
    const {state, asked} = await start(page, 1280, {features: []});
    await root(page).locator('[data-photos-open]').first().click();
    await expect(count(page)).toHaveText('1 / 3'); await expect(near(page)).toHaveCount(0);
    expect(asked).toEqual([]); expect(state.errors).toEqual([]);
  });
});

test.describe('폰 412', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('줄 위 좌우 밀기는 기록만, 아래로 밀기는 아무것도 안 하고, 줄은 사진·아래 막대와 겹치지 않는다', async ({page}) => {
    const {state} = await start(page, 412, {app: true});
    // 폰 사진이 늦게 끼어들면 '둘째 칸'이 다른 사진이 된다 — 두 출처가 다 온 뒤(여섯 칸) 원드라이브 O1(10/30)을 이름으로 누른다.
    await expect(root(page).locator('[data-photos-open]')).toHaveCount(6);
    await root(page).locator('[data-photos-id="O1"]').tap();
    await expect(text(page)).toHaveText('그 무렵 · 11:30 · 사업 보고 · 가상 회의');
    const at = await count(page).textContent();
    await swipe(page, '[data-strip-near]', -80, 4);
    await expect(text(page)).toHaveText('그 무렵 · 14:00 · 일정 · 가상 현장 방문'); await expect(count(page)).toHaveText(at);
    await swipe(page, '[data-strip-near]', 80, -4);
    await expect(text(page)).toHaveText('그 무렵 · 11:30 · 사업 보고 · 가상 회의');
    await swipe(page, '[data-strip-near]', 3, 160); // 아래로: 닫히지 않는다
    await expect(viewer(page)).toBeVisible(); await expect(count(page)).toHaveText(at);
    const boxes = await viewer(page).evaluate(v => { const r = s => v.querySelector(s).getBoundingClientRect(); const n = r('[data-strip-near]'), st = r('.diary-viewer-stage'), acts = [...v.querySelectorAll('button')].filter(b => !b.closest('[data-strip-near]') && b.getBoundingClientRect().top > n.bottom - 1 && b.offsetParent).map(b => b.getBoundingClientRect().top); return [n.top >= st.bottom - 1, acts.length > 0, n.right <= window.innerWidth + 1]; });
    expect(boxes).toEqual([true, true, true]);
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/near-412.png`});
    expect(state.errors).toEqual([]);
  });
});
