import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, gotoRepeatDetail } from './helpers/repeat-server.mjs';
// 요청 #4312: '꾸준히' → '습관' 이름 바꾸기 · 홈 습관 줄 A안(이름과 ✓만, 분수·값 글자 없음, 폰 412 한 줄) · 사진 아이콘 단추 ·
// 시트 머리 '칸 끄기' 없음(설정에서 끄고 켬) · 만들기 칸 본보기(고르면 자동 채움·한 줄 설명, '직접 만들기'만 기록 방식 고르기). 가짜 서버·가짜 이름만.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');

async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, opts);
  const home = await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(page.locator('#journalRoot [data-journal-date]')).toHaveCount(7);
  return { ...srv, home, errors };
}
const FOUR = [T('a', '걷기', { cadence: 'weekly_n', per_week: 3 }), T('b', '근력 운동', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 1 }), T('m', '식사', { shape: 'meal', cadence: 'log', sort: 2 }), T('d', '독서', { sort: 3 })];

test('412: 홈 줄 = 습관 이름표 + 이름·✓ 칩만 — 분수·값 글자 없이 4개가 한 줄에 들어감', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: FOUR, checks: [{ track_id: 'd', day: '2026-10-06' }] });
  await expect(line(page).locator('.hrp-head')).toHaveText('습관');
  await expect(line(page).locator('[data-repeat-count]')).toHaveCount(0);
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(4);
  await expect(line(page).locator('.hrp-chip-v')).toHaveCount(0);
  await expect(chip(page, '독서')).toHaveText('독서')
  await expect(chip(page, '독서').locator('svg.hrp-ic')).toHaveCount(1) // HABITCHIP A안: ✓ 대신 아이콘;
  await expect(chip(page, '식사')).toHaveText('식사');
  await expect(line(page)).not.toContainText(/\d\/\d|kcal|km|꾸준히/);
  const m = await page.evaluate(() => {
    const box = document.querySelector('[data-repeat-chips]'), chips = [...box.children];
    return { fits: box.scrollWidth <= box.clientWidth, ys: new Set(chips.map(c => Math.round(c.getBoundingClientRect().top))).size, right: Math.max(...chips.map(c => c.getBoundingClientRect().right)), edge: box.getBoundingClientRect().right };
  });
  expect(m.fits, '칩 줄이 옆으로 넘치지 않음').toBe(true);
  expect(m.ys, '한 줄').toBe(1);
  expect(m.right).toBeLessThanOrEqual(m.edge + 1);
  expect(f.errors).toEqual([]);
});

test('412: 식사 칸의 사진 단추는 글자 없는 카메라 아이콘(aria-label 사진)', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: FOUR });
  await chip(page, '식사').click();
  const btn = page.locator('.hrp-md [data-meal-photo]');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute('aria-label', '사진');
  await expect(btn).toHaveText('');
  await expect(btn.locator('svg')).toHaveCount(1);
  await expect(btn).toHaveClass(/icon-btn/);
  expect(f.errors).toEqual([]);
});

test('412: 시트 머리에 [칸 끄기] 없음 — 홈 칸 끄기·켜기는 내 프로필 홈 칸(이름 습관)에서만, 서버 저장', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: FOUR });
  await line(page).locator('[data-repeat-open]').click();
  const sheet = sheetBox(page);
  await expect(sheet.locator('.hv-sheet-head b')).toHaveText('습관');
  await expect(sheet.locator('[data-repeat-new]')).toHaveCount(0); // 사용자 결정(12/15): 카드 목록 머리에 [+ 습관] 없음
  await expect(sheet.locator('[data-repeat-off]')).toHaveCount(0);
  await expect(sheet.getByText('칸 끄기')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.KPTURouter.go('settings'));
  await page.locator('#settingsView [data-st-root] [data-ps-open="home"]').click();
  const sw = page.locator('#psHomeOffPanel [data-home-off-switch="repeat"]');
  await expect(sw).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#psHomeOffPanel')).toContainText('습관');
  await expect(page.locator('#psHomeOffPanel')).not.toContainText('꾸준히');
  await expect(sw).toBeChecked();
  await sw.click();
  await expect.poll(() => f.home.prefs.value?.home_off).toContain('repeat');
  await sw.click();
  await expect.poll(() => f.home.prefs.value?.home_off ?? []).not.toContain('repeat');
  await page.evaluate(() => window.KPTURouter.go('home'));
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(4);
  expect(f.errors).toEqual([]);
});

test('412: + 습관 — 본보기를 고르면 이름·기록 방식·자주가 채워지고 한 줄 설명만, 직접 만들기에서만 기록 방식 고르기', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [] });
  await line(page).locator('[data-repeat-new]').click();
  const form = sheetBox(page).locator('[data-repeat-form]');
  await expect(form.locator('[data-repeat-preset]')).toHaveText(['걷기·달리기', '걸음 수', '근력 운동', '식사', '음주', '독서', '직접 만들기']);
  await expect(form).not.toContainText('모양');
  await expect(form.locator('[data-repeat-shape]')).toHaveCount(0);
  // 걷기·달리기: 이름·자주 자동, 설명 한 줄, 기록 방식 고르기 없음.
  await form.locator('[data-repeat-preset="walk"]').click();
  await expect(form.locator('[data-repeat-name]')).toHaveValue('걷기');
  await expect(form.locator('[data-repeat-desc]')).toHaveText('거리와 시간을 적어요');
  await expect(form.locator('[data-repeat-shape]')).toHaveCount(0);
  await expect(form.locator('[data-repeat-cadence="weekly_n"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(form.locator('[data-repeat-cadence="weekly_n"]')).toHaveText('주 몇 번');
  await expect(form.locator('[data-repeat-cadence="log"]')).toHaveText('정하지 않음');
  await expect(form.getByText('주기', { exact: true })).toHaveCount(0);
  await expect(form.locator('.hrp-form-k', { hasText: '자주' })).toHaveCount(1);
  // 다른 본보기: 설명만 바뀐다.
  for (const [id, name, desc] of [['strength', '근력 운동', '무게와 횟수를 적어요'], ['meal', '식사', '먹은 음식을 적어요'], ['drink', '음주', '마신 술을 적어요'], ['read', '독서', '했다·안 했다만 적어요']]) {
    await form.locator(`[data-repeat-preset="${id}"]`).click();
    await expect(form.locator('[data-repeat-name]')).toHaveValue(name);
    await expect(form.locator('[data-repeat-desc]')).toHaveText(desc);
    await expect(form.locator('[data-repeat-shape]')).toHaveCount(0);
  }
  // 직접 만들기: 기록 방식 5가지 + 각각 한 줄 설명.
  await form.locator('[data-repeat-preset="custom"]').click();
  await expect(form.locator('[data-repeat-shape]')).toHaveText(['했다·안 했다만', '무게·횟수', '거리·시간', '먹은 음식', '마신 술']);
  await expect(form.locator('[data-repeat-desc]')).toHaveText('했다·안 했다만 적어요');
  await form.locator('[data-repeat-shape="distance"]').click();
  await expect(form.locator('[data-repeat-desc]')).toHaveText('거리와 시간을 적어요');
  // 본보기로 만들면 서버 값은 그대로(shape·cadence 값 변함 없음).
  await form.locator('[data-repeat-preset="walk"]').click();
  await form.locator('[data-repeat-form-save]').click();
  await expect.poll(() => f.state.tracks.length).toBe(1);
  expect(f.state.tracks[0]).toMatchObject({ name: '걷기', shape: 'distance', cadence: 'weekly_n', per_week: 3 });
  expect(f.errors).toEqual([]);
});

test('412: [수정] = 확정 시안 설정 화면 — 이름·적는 것·주 n회(− +), 본보기·기록 방식 고르기 줄은 없음', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [T('a', '걷기', { shape: 'distance', cadence: 'weekly_n', per_week: 3 }), ...FOUR.slice(1)] });
  await line(page).locator('[data-repeat-open]').click();
  await gotoRepeatDetail(sheetBox(page), 'a');
  await sheetBox(page).locator('[data-repeat-edit=\"a\"]').click();
  const form = sheetBox(page).locator('[data-repeat-edit-box="a"]');
  await expect(form.locator('[data-repeat-preset], [data-repeat-shape]')).toHaveCount(0);
  await expect(form.locator('.hv-ed-l')).toHaveText(['이름', '적는 것', '목표']);
  await expect(form.locator('.hv-ed-row').nth(1)).toContainText('거리·시간');
  await expect(form.locator('.hv-ed-step b')).toHaveText('3');
  expect(f.errors).toEqual([]);
});

// 요청 4321번(앞 판 요청 4424): 걸음 수 본보기 — 폰에서 가져오는 걷기 + 하루 목표 7,000이 채워지고, 고쳐서 저장하면 서버 fields.goal.num으로 간다.
test('412: 걸음 수 본보기 — 하루 목표 7000이 채워지고 저장하면 걷기(steps) 모양과 goal.num, 하나 더는 만들지 못함', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [] });
  await line(page).locator('[data-repeat-new]').click();
  const form = sheetBox(page).locator('[data-repeat-form]');
  await form.locator('[data-repeat-preset="steps"]').click();
  await expect(form.locator('[data-repeat-name]')).toHaveValue('걷기');
  await expect(form.locator('[data-repeat-desc]')).toHaveText('걸음 수를 폰 앱이 가져와요');
  await expect(form.locator('[data-repeat-goal="num"]')).toHaveValue('7000');
  await form.locator('[data-repeat-goal="num"]').fill('8000');
  await form.locator('[data-repeat-form-save]').click();
  await expect.poll(() => f.state.tracks.length).toBe(1);
  expect(f.state.tracks[0]).toMatchObject({ name: '걷기', shape: 'steps', fields: { goal: { num: 8000 } } });
  expect(f.errors).toEqual([]);
});
