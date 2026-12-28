import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, gotoRepeatDetail, REPEAT_TODAY } from './helpers/repeat-server.mjs';
// HABITCHIP(요청 #4469 댓글 결정 3): 홈 습관 줄 칩이 시트 달력 칸과 같다 — 음주 = 누를 때마다 조금 → 적당히 → 많이 → 안 마심(같은 저장),
// 근력 = 칸 안 [했음]이 칠하기 ↔ 지우기. 잔 수 칸은 칩에서 열리지 않는다. 가짜 서버만(실제 기록 없음).
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const TRACKS = [T('d', '음주', { shape: 'drink', cadence: 'daily', sort: 0 }), T('s', '근력 운동', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 1 })];
// 음주 달력을 열고 오늘 칸을 한 번 누른다(이미 열려 있으면 칸만).
const tapToday = async page => { const cell = page.locator(`#repeatSheet[open] [data-hv-drink="${REPEAT_TODAY}"], #repeatPanel [data-hv-drink="${REPEAT_TODAY}"]`); if (!(await cell.count())) await chip(page, '음주').click(); await cell.click(); };
const saved = (f, id, day = REPEAT_TODAY) => f.state.checks.find(c => c.track_id === id && c.day === day);

async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, ...opts });
  const home = await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(page.locator('#journalRoot [data-journal-date]')).toHaveCount(7);
  return { ...srv, home, errors };
}

for (const [width, height] of [[412, 915], [1280, 900]]) {
  // 요청 4848번: 음주 칩 = 음주 달력 열기. 적는 것은 달력 칸(조금 → 적당히 → 많이 → 안 마심).
  test(`${width}: 음주 칩 = 음주 달력이 바로 열리고, 날짜를 눌러 적으면 칩도 같은 단계, 뒤로가기(폰)·칩 다시(PC) 한 번에 닫힘`, async ({ page }) => {
    const f = await boot(page, width, height), c = chip(page, '음주'), sheet = page.locator('#repeatSheet[open], #repeatPanel');
    await c.click();
    await expect(sheet.locator('[data-repeat-item="d"] .hv-c-name')).toHaveText('음주');
    await expect(sheet.locator('[data-repeat-card]')).toHaveCount(0); // 카드 목록을 거치지 않음
    expect(saved(f, 'd')).toBeUndefined(); // 여는 것만으로는 적히지 않음
    const now = sheet.locator(`[data-hv-drink="${REPEAT_TODAY}"]`), past = sheet.locator('[data-hv-drink]').first();
    for (const [word, num] of [['조금', 1], ['적당히', 2], ['많이', 3]]) {
      await now.click();
      await expect(now).toHaveAttribute('aria-label', new RegExp(word));
      await expect(c).toHaveAttribute('data-lv', String(num));
      await expect.poll(() => saved(f, 'd')?.num).toBe(num);
    }
    await past.click(); await expect(past).toHaveAttribute('aria-label', /조금/); // 지난 날도
    await expect(now).toHaveAttribute('aria-label', /많이/);
    if (width < 760) await page.goBack(); else await c.click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('#journalRoot [data-journal-date]')).toHaveCount(7); // 홈 그대로
    await c.click(); await sheet.locator('[data-repeat-detail-back]').click(); // ‹ 습관 = 카드 목록
    await expect(sheet.locator('[data-repeat-card]').first()).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test(`${width}: 시트 달력에서 바꾼 음주 단계가 칩에 같은 말·단계로 보이고, 새로고침 뒤에도 유지`, async ({ page }) => {
    const f = await boot(page, width, height, { checks: [{ track_id: 'd', day: REPEAT_TODAY, num: 3 }] });
    await expect(chip(page, '음주')).toHaveAttribute('aria-label', '음주 많이');
    await page.reload();
    await expect(page.locator('#journalRoot [data-journal-date]')).toHaveCount(7);
    await expect(chip(page, '음주')).toHaveAttribute('aria-label', '음주 많이');
    expect(f.errors).toEqual([]);
  });

  test(`${width}: 옛 음주 기록(단계 없음)은 칩에서도 '적당히'로 보이고 다음 한 번 = 많이`, async ({ page }) => {
    const f = await boot(page, width, height, { checks: [{ track_id: 'd', day: REPEAT_TODAY }] });
    await expect(chip(page, '음주')).toHaveAttribute('aria-label', '음주 적당히');
    await tapToday(page);
    await expect.poll(() => saved(f, 'd')?.num).toBe(3);
    expect(f.errors).toEqual([]);
  });

  // 2026-12-28 사용자 결정(HV11): 근력 칩은 켜고 끄지 않고 그날 내용 칸을 연다. 했음만 켜고 끄는 것은 칸 안 [했음](칸의 나머지는 home-habit-box.spec.mjs).
  test(`${width}: 근력 칸 [했음] = 칠하기 ↔ 지우기, 시트 달력 같은 날 칠해짐`, async ({ page }) => {
    const f = await boot(page, width, height);
    const c = chip(page, '근력'), done = line(page).locator('[data-day-done]');
    await c.click(); await done.click();
    await expect(c).toHaveAttribute('aria-pressed', 'true');
    await expect(c).toHaveAttribute('data-lv', '3');
    await expect.poll(() => !!saved(f, 's')).toBe(true);
    await expect(line(page).locator('.hrp-ex')).toHaveCount(0);
    await line(page).locator('[data-repeat-open]').click();
    const sheet = page.locator('#repeatSheet[open], #repeatPanel');
    await gotoRepeatDetail(sheet, 's');
    await expect(sheet.locator(`[data-repeat-item="s"] [data-hv-paint="${REPEAT_TODAY}"]`)).toHaveAttribute('aria-label', /함$/);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await c.click(); await done.click();
    await expect(c).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => saved(f, 's')).toBeUndefined();
    expect(f.errors).toEqual([]);
  });
}

test('412: 음주 단계는 아이콘 색 진하기로 보인다(조금 < 적당히 < 많이)', async ({ page }) => {
  const f = await boot(page, 412, 915, { checks: [{ track_id: 'd', day: REPEAT_TODAY, num: 1 }] });
  const ink = () => chip(page, '음주').evaluate(el => ({ ic: getComputedStyle(el.querySelector('svg.hrp-ic')).color, bg: getComputedStyle(el).backgroundColor }));
  const c1 = await ink();
  await tapToday(page); await expect(chip(page, '음주')).toHaveAttribute('data-lv', '2');
  const c2 = await ink();
  await tapToday(page); await expect(chip(page, '음주')).toHaveAttribute('data-lv', '3');
  const c3 = await ink();
  expect(new Set([c1.ic, c2.ic, c3.ic]).size, '단계마다 아이콘 색이 다름').toBe(3);
  expect(f.errors).toEqual([]);
});

test('412: 음주 칸을 빠르게 이어 누르면 저장이 느려도 누른 만큼 차례로 저장되고, 저장 중에 끝난 다시 읽기가 옛 단계로 되돌리지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { checks: [{ track_id: 'd', day: REPEAT_TODAY, num: 1 }] });
  await chip(page, '음주').click();
  const cell = page.locator(`#repeatSheet[open] [data-hv-drink="${REPEAT_TODAY}"]`);
  await expect(cell).toBeVisible();
  // 첫 저장만 늦게 닿는다(차례를 안 지키면 늦은 첫 값이 마지막 값을 덮는다). 읽기는 저장 전 값으로 답한다.
  let n = 0, go; const gate = new Promise(r => { go = r; }), sent = [], old = JSON.stringify(f.state.checks);
  await page.route('**/rest/v1/app_repeat_checks**', async route => {
    const m = route.request().method();
    if (m === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: old });
    if (n++ === 0) await gate;
    sent.push(route.request().postDataJSON()?.num); return route.fallback();
  });
  await cell.click(); await expect(chip(page, '음주')).toHaveAttribute('data-lv', '2');
  await cell.click(); await expect(chip(page, '음주')).toHaveAttribute('data-lv', '3');
  const read = page.waitForResponse(r => r.url().includes('/app_repeat_checks') && r.request().method() === 'GET');
  // 읽어 둔 기간(400일)보다 앞 달로 넘기면 다시 읽는다.
  const back = page.locator('#repeatSheet[open] [data-repeat-month="-1"]');
  for (let i = 0; i < 14; i++) await back.click();
  await read; await page.waitForTimeout(300);
  await expect(chip(page, '음주')).toHaveAttribute('data-lv', '3');
  go();
  await expect.poll(() => sent).toEqual([2, 3]);
  expect(saved(f, 'd').num).toBe(3);
  expect(f.errors).toEqual([]);
});
