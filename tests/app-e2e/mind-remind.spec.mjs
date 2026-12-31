import { test, expect } from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import { openMind, pause, ago } from './helpers/mind-server.mjs';
import { OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';

// MIND-고치기(이슈 #5215, 2026-12-25 사용자 결정): 머리 줄에는 잠깐 멈춤 단추가 없다(휴식 화면 안에만). 다시 볼 때 앱 안 알림은 켠 사람에게만.
// 가짜 서버·가짜 글만.
test.use({ hasTouch: true });
const view = page => page.evaluate(() => window.KPTURouter?.current);
const record = page => page.locator('#mindView .mind-form');
const NONE = OPERATOR_MENU_FEATURES.filter(f => f !== 'calls');
// 보이는 머리 줄(폰·폴드 = 화면 이름 줄, PC = 위 줄)의 누를 것들 자리·폭.
const headShape = page => page.evaluate(() => {
  const host = [...document.querySelectorAll('#appView > .mobile-shell-header, [data-app-topline]')].find(el => el.getBoundingClientRect().width > 0);
  if (!host) return null; // 공용 머리 줄이 없는 화면(폰 홈은 자체 머리)
  const r = el => { const b = el.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.left), y: Math.round(b.top) }; };
  const items = [...host.querySelectorAll('button, a, input, [role="button"]')].filter(el => el.getBoundingClientRect().width > 0);
  return { hostH: Math.round(host.getBoundingClientRect().height), items: items.map(el => ({ key: el.getAttribute('aria-label') || el.dataset.view || el.className, ...r(el) })), over: document.documentElement.scrollWidth - innerWidth };
});
// 머리 줄이 다 그려질 때까지 기다린 모양: 1.5초 동안 그대로일 때.
async function settled(page) {
  let last = '', same = 0;
  for (let i = 0; i < 60 && same < 6; i++) { await page.waitForTimeout(250); const s = JSON.stringify(await headShape(page)); same = s === last ? same + 1 : 0; last = s; }
  return JSON.parse(last);
}
const noButton = async page => { await expect(page.locator('[data-mind-pause], .mind-pause-btn')).toHaveCount(0); await expect(page.locator('#appView > .mobile-shell-header, [data-app-topline]').getByRole('button', { name: /잠깐 멈춤/ })).toHaveCount(0); };

for (const [width, height] of [[344, 800], [360, 800], [412, 860], [884, 900], [1280, 860]]) for (const query of ['?view=home', '?view=calendar', '?view=photos']) {
  test(`폭 ${width} ${query}: 머리 줄에 잠깐 멈춤 단추가 없고, 자리·폭이 그 기능이 없는 이용자와 똑같다`, async ({ page }) => {
    test.setTimeout(90000);
    const at = query.replace('?view=', '');
    asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
    // 견주는 것은 휴식 단추뿐: 그 이용자에게만 뜨는 '기록 받기' 알림 줄(이슈 5561번)은 이미 받은 사람으로 두어 뺀다.
    await installViewPrefsServer(page, { record_backup: { auto: false, intro: true, got: '2026-10-01' } });
    const small = await openMind(page, { width, height, query, features: NONE });
    await expect.poll(() => view(page)).toMatch(new RegExp(`^(${at}|home)$`)); // 사진 화면은 기능이 없으면 홈
    await noButton(page);
    const opened = await view(page), base = await settled(page);
    expect(small.srv.state.calls).toEqual([]);
    const { errors } = await openMind(page, { width, height, query });
    await expect.poll(() => view(page)).toBe(at);
    await noButton(page);
    const full = await settled(page);
    await noButton(page);
    if (full) expect(full.over).toBeLessThanOrEqual(0);
    if (opened === at) expect(full).toEqual(base);
    expect(errors).toEqual([]);
  });
}

test('전체 기능 키가 없으면 알림 설정도 읽지 않는다 · 표가 아직 없으면 조용히 멈춘다', async ({ page }) => {
  asUser(page);
  const a = await openMind(page, { query: '?view=calendar', features: NONE, pauses: [pause(1)] });
  await expect.poll(() => view(page)).toBe('calendar');
  await page.waitForTimeout(600);
  expect(a.srv.state.calls).toEqual([]);
  const b = await openMind(page, { query: '?view=calendar', noTable: true });
  await expect.poll(() => view(page)).toBe('calendar');
  await expect.poll(() => b.srv.state.calls.length).toBeGreaterThan(0);
  expect(b.srv.writes()).toEqual([]);
  expect(b.errors).toEqual([]);
});

test('알림 기본 꺼짐: 다시 볼 때가 지나도 알림이 없고 글 줄을 읽지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, { query: '?view=calendar', pauses: [pause(1, { review_at: ago(3) })] });
  await expect.poll(() => srv.state.calls.length).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  await expect(page.getByText('다시 볼 글이 있어요')).toHaveCount(0);
  expect(srv.state.calls.map(c => c.name)).toEqual(['prefs']);
});

test('알림 켬: 다시 볼 때가 되면 고정 문장 한 줄(받은 말 없음), [보기]는 휴식 화면으로 가서 그 글을 연다', async ({ page }) => {
  const { srv, errors } = await openMind(page, { query: '?view=calendar', prefs: [{ workspace_id: 'w', remind: true }], pauses: [pause(1, { review_at: ago(3) }), pause(2, { review_at: ago(-60) })] });
  const open = page.locator('.kptu-notice-action', { hasText: '보기' });
  await expect(open).toBeVisible();
  // 알림 글자는 고정 문장 그대로(단추 글자 '보기'만 덧붙음)
  expect((await open.locator('xpath=..').innerText()).replace(/\s+/g, ' ').trim()).toMatch(/^다시 볼 글이 있어요 ?보기( ?✕)?$/);
  await expect(page.locator('body')).not.toContainText('가짜 받은 말');
  // 읽은 것은 설정과 'id·다시 볼 때'뿐
  expect(srv.state.calls.filter(c => c.name === 'pauses').every(c => /select=id%2Creview_at|select=id,review_at/.test(c.query))).toBe(true);
  await open.click();
  await expect.poll(() => view(page)).toBe('mind');
  await expect(record(page)).toContainText('가짜 받은 말 1');
  // 뒤로가기 한 번 = 펼친 기록 접기(휴식 그대로)
  await page.goBack();
  await expect(record(page)).toHaveCount(0);
  expect(await view(page)).toBe('mind');
  expect(errors).toEqual([]);
});

test('잠깐 멈춤을 펼치면 [다시 볼 때 알림 켜기] → 서버 설정 저장, 알림 글은 고정 문장만 보인다고 알린다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  const toggle = page.locator('#mindView [data-mind="remind"]');
  await page.locator('#mindView [data-mind="sec"][data-v="pause"]').click();
  await expect(toggle).toHaveText('다시 볼 때 알림 켜기');
  await toggle.click();
  await expect.poll(() => srv.state.prefs.length).toBe(1);
  expect(srv.state.prefs[0]).toMatchObject({ remind: true, workspace_id: 'w' });
  await expect(page.getByText('알림을 켰어요 · ‘다시 볼 글이 있어요’만 보여요')).toBeVisible();
  await expect(toggle).toHaveText('다시 볼 때 알림 끄기');
  await toggle.click();
  await expect.poll(() => srv.state.prefs[0].remind).toBe(false);
  await expect(toggle).toHaveText('다시 볼 때 알림 켜기');
});

test('앱 잠금 중에는 다시 볼 때가 되어도 알리지 않고, 풀리면 알린다', async ({ page }) => {
  const { srv } = await openMind(page, { query: '?view=calendar', prefs: [{ workspace_id: 'w', remind: false }], pauses: [pause(1, { review_at: ago(3) })] });
  await expect.poll(() => srv.state.calls.length).toBeGreaterThan(0);
  await page.evaluate(() => { window.KPTUFeatureLock.appLocked = () => true; window.dispatchEvent(new CustomEvent('kptu:mind-remind', { detail: { on: true } })); });
  await page.waitForTimeout(400);
  await expect(page.getByText('다시 볼 글이 있어요')).toHaveCount(0);
  await page.evaluate(() => { window.KPTUFeatureLock.appLocked = () => false; window.dispatchEvent(new CustomEvent('kptu:feature-lock-changed')); });
  await expect(page.getByText('다시 볼 글이 있어요')).toBeVisible();
});
