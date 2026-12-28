import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { fingerScroll } from './helpers/finger-scroll.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY, gotoRepeatDetail } from './helpers/repeat-server.mjs';
import { homeLineReady } from './helpers/habit-panel.mjs';
// 요청 #4310(HABPAST): 꾸준히 시트 밀기(⑤) · 달력 지난 날짜 세부 기록(①) · 식사 이름·양 바꾸면 다시 계산(②) · 줄 빼기 ✕ 모양·자리(③) ·
// 칸 닫기 ✕ 없음(⑥) · 음주 ▾ 없음(④, 음주 칩 열기·닫기·1잔은 home-repeat-meal.spec.mjs). 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const writes = (s, path) => s.calls.filter(c => c.method !== 'GET' && (!path || c.path.endsWith(path)));
const dayBtn = (sheet, id, day) => sheet.locator(`[data-repeat-item="${id}"] [data-repeat-day="${day}"]`);
const pick = (sheet, id) => sheet.locator(`[data-repeat-item="${id}"] [data-repeat-pick-panel]`);
const TRACKS = [
  T('m', '식사', { shape: 'meal', cadence: 'log' }), T('d', '음주', { shape: 'drink', cadence: 'log', sort: 1 }),
  T('r', '달리기', { shape: 'distance', cadence: 'weekly_n', per_week: 3, sort: 2 }), T('w', '웨이트', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 3 }),
  T('b', '물 마시기', { fields: { number_unit: '잔' }, sort: 4 }), T('c', '책 읽기', { cadence: 'weekly_n', per_week: 3, sort: 5 }),
];
const FOODS = [
  { code: 'D001', name: '가상 볶음밥', base_g: 100, serving_g: 300, kcal: 180, carb_g: 28, protein_g: 5, fat_g: 5 },
  { code: 'D002', name: '가상 국밥', base_g: 100, serving_g: 200, kcal: 100, carb_g: 15, protein_g: 6, fat_g: 2 },
  { code: 'D003', name: '가상 국수', base_g: 100, serving_g: 250, kcal: 120, carb_g: 24, protein_g: 4, fat_g: 1 },
];
// 참고 표에서 고른 줄(ref 있음) — 이름을 바꾸면 다시 계산한다. MEALPASTE(#4323 결정): 참고 표 코드 없이 숫자가 있는 줄(붙여 넣음·손으로 넣음)은
// 이름을 바꿔도 추정으로 덮지 않는다(home-repeat-meal.spec.mjs 붙여 넣기 시험).
const MEAL_NOW = E('t1', 'm', TODAY, 'meal', { slot: 'breakfast', items: [{ name: '가상 김치', amount: '1인분', kcal: 20, carb_g: 3, protein_g: 1, fat_g: 0, ref: 'D901' }, { name: '가상 나물', amount: '1인분', kcal: 30, carb_g: 4, protein_g: 2, fat_g: 1, ref: 'D902' }] });
async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, foods: FOODS, entries: [], ...opts });
  const home = await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await homeLineReady(page, opts.tracks ?? TRACKS);
  return { ...srv, home, errors };
}
const openSheet = async page => { await line(page).locator('[data-repeat-open]').click(); const s = sheetBox(page); await expect(s).toHaveCount(1); await page.waitForTimeout(250); return s; };

// ⑤ 폰 시트는 손가락 세로 밀기로 맨 아래까지 밀린다(공용 .bottom-sheet의 touch-action:none이 막던 것) — 맨 아래 칸이 하단바에 가리지 않는다.
test('412: ⑤ 꾸준히 시트 — 손가락으로 밀어 맨 아래(휴지통 줄)까지 보임, 하단바에 가리지 않음', async ({ page }) => {
  const many = Array.from({ length: 16 }, (_, i) => T(`x${i}`, `가상 습관${i}`, { sort: i })); // 기록 없는 카드는 한 줄(HABITAPPLY) — 판보다 길게 16개
  const f = await boot(page, 412, 700, { tracks: many });
  const sheet = await openSheet(page);
  const sb = await sheet.boundingBox();
  const scroller = () => sheet.evaluate(el => ({ top: el.scrollTop, max: el.scrollHeight - el.clientHeight }));
  expect((await scroller()).max).toBeGreaterThan(100); // 판보다 내용이 길다
  for (let i = 0; i < 6; i++) await fingerScroll(page, { x: sb.x + sb.width / 2, y: sb.y + sb.height * 0.7, dy: sb.height * 0.5 });
  const after = await scroller();
  expect(after.top, '손가락으로 밀면 판 안이 움직인다').toBeGreaterThan(50);
  expect(after.max - after.top).toBeLessThanOrEqual(2); // 맨 아래까지
  const last = await sheet.locator('[data-repeat-trash] summary').boundingBox(), tabs = await page.locator('.mobile-tabs').boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual(tabs.y + 1);
  await expect(sheet).toHaveCount(1); // 밀다가 판이 닫히지 않음
  expect(f.errors).toEqual([]);
});

// ① 달력에서 날짜 누르기 = 그 날짜 고르기(세부 기록 칸). HABITAPPLY(확정 시안): 음주는 단계 바꾸기, 근력·단순 체크는 칠하기 토글(기록 칸 없음).
const tap = (sheet, id, kind, day) => sheet.locator(`[data-repeat-item="${id}"] [data-hv-${kind}="${day}"]`);
test('412: ① 날짜 누르기 — 식사·달리기·숫자 칸은 그 날짜의 세부 기록(보기·더하기·고치기·지우기), 음주는 단계, 근력·체크는 칠하기, 미래 막힘, 오늘로', async ({ page }) => {
  const f = await boot(page, 412, 915, {
    entries: [E('d1', 'd', '2026-10-02', 'drink', { items: [{ type: 'beer', unit: 'glass', n: 2 }] }),
      E('m1', 'm', '2026-10-03', 'meal', { slot: 'dinner', items: [{ name: '가상 국수', amount: '1인분', kcal: 300, carb_g: 50, protein_g: 10, fat_g: 3 }] })],
    checks: [{ track_id: 'd', day: '2026-10-02' }, { track_id: 'm', day: '2026-10-03' }],
  });
  const sheet = await openSheet(page);
  // 미래 날짜는 누르는 칸이 아니다(시안: 빈 점선 칸).
  for (const id of ['m', 'r', 'b']) { await gotoRepeatDetail(sheet, id); await expect(sheet.locator(`[data-repeat-item="${id}"] .hv-cd.hv-fut`).first()).toBeVisible(); await expect(dayBtn(sheet, id, '2026-10-07')).toHaveCount(0); }
  for (const [id, kind] of [['d', 'drink'], ['w', 'paint'], ['c', 'paint']]) { await gotoRepeatDetail(sheet, id); await expect(tap(sheet, id, kind, '2026-10-07')).toHaveCount(0); await expect(tap(sheet, id, kind, '2026-10-06')).toHaveCount(1); }
  // 음주: 지난 날 칸 = 단계(옛 잔 수 기록 날은 적당히 → 많이), 기록 칸은 열리지 않고 옛 기록 줄은 그대로.
  await gotoRepeatDetail(sheet, 'd');
  await tap(sheet, 'd', 'drink', '2026-10-02').click();
  await expect(tap(sheet, 'd', 'drink', '2026-10-02')).toHaveAttribute('aria-label', '10/2 많이');
  await expect(pick(sheet, 'd')).toHaveCount(0);
  await expect.poll(() => f.state.checks.find(c => c.track_id === 'd' && c.day === '2026-10-02')?.num).toBe(3);
  expect(f.state.entries.find(e => e.id === 'd1')?.data.items).toEqual([{ type: 'beer', unit: 'glass', n: 2 }]);
  // 같은 날짜 고르기·다른 날짜·오늘로(식사).
  await gotoRepeatDetail(sheet, 'm');
  await dayBtn(sheet, 'm', '2026-10-01').click();
  await expect(pick(sheet, 'm').locator('[data-repeat-pick-day]')).toHaveText('10월 1일');
  await expect(dayBtn(sheet, 'm', '2026-10-01')).toHaveAttribute('aria-expanded', 'true');
  expect(writes(f.state, 'app_repeat_checks').filter(c => !c.query.includes('track_id=eq.d'))).toEqual([]); // 날짜를 누른 것만으로 체크가 바뀌지 않는다
  await expect(pick(sheet, 'm').locator('[data-repeat-pick-today]')).toBeVisible();
  await pick(sheet, 'm').locator('[data-repeat-pick-today]').click();
  await expect(pick(sheet, 'm').locator('[data-repeat-pick-day]')).toHaveText('10월 6일 (오늘)');
  await expect(pick(sheet, 'm').locator('[data-repeat-pick-today]')).toHaveCount(0);
  await dayBtn(sheet, 'm', TODAY).click();
  await expect(pick(sheet, 'm')).toHaveCount(0); // 같은 날짜를 다시 누르면 닫힘
  // 식사: 지난 날 기록 고치기·지우기, 더하기(음식 찾기).
  await gotoRepeatDetail(sheet, 'm');
  await dayBtn(sheet, 'm', '2026-10-03').click();
  const meal = pick(sheet, 'm');
  await meal.locator('[data-meal-slot="dinner"]').click(); // 끼니는 고르는 것 — 그 날 저녁 기록
  await expect(meal.locator('[data-meal-item="0"] [data-meal-k="name"]')).toHaveValue('가상 국수');
  const kcal = meal.locator('[data-meal-item="0"] [data-meal-k="kcal"]');
  await kcal.fill('310'); await kcal.press('Enter');
  await expect.poll(() => f.state.entries.find(e => e.id === 'm1')?.data.items[0].kcal).toBe(310);
  await expect(meal.locator('[data-meal-total]')).toHaveText('10월 3일 310kcal · 탄 50 · 단 10 · 지 3g'); // 지난 날은 그 날짜(요청 #4184)
  await meal.locator('[data-meal-q]').fill('볶음밥');
  await meal.locator('[data-meal-ref="0"]').click();
  await expect.poll(() => f.state.entries.find(e => e.id === 'm1')?.data.items.map(i => i.name)).toEqual(['가상 국수', '가상 볶음밥']);
  await meal.locator('[data-meal-item="1"] [data-meal-del]').click();
  await expect.poll(() => f.state.entries.find(e => e.id === 'm1')?.data.items.length).toBe(1);
  await meal.locator('[data-meal-item="0"] [data-meal-del]').click(); // 마지막 줄 ✕ = 묶음도 휴지통
  await expect.poll(() => f.state.entries.find(e => e.id === 'm1')?.deleted_at).toBeTruthy();
  // 달리기: 지난 날 거리·시간 더하기 → 그 날짜로 저장.
  await gotoRepeatDetail(sheet, 'r');
  await dayBtn(sheet, 'r', '2026-10-04').click();
  const run = pick(sheet, 'r').locator('[data-ex-run-draft]');
  await run.locator('[data-ex-dist]').fill('5'); await run.locator('[data-ex-time]').fill('30:00'); await run.locator('[data-ex-time]').press('Enter');
  await expect.poll(() => f.state.entries.find(e => e.kind === 'distance')).toMatchObject({ day: '2026-10-04', data: { sport: 'run', meters: 5000, seconds: 1800 } });
  // 웨이트(근력): 지난 날 칸 = 한 날 칠하기(무게·횟수 칸 없음).
  await gotoRepeatDetail(sheet, 'w');
  await tap(sheet, 'w', 'paint', '2026-10-05').click();
  await expect.poll(() => f.state.checks.some(c => c.track_id === 'w' && c.day === '2026-10-05')).toBe(true);
  await expect(tap(sheet, 'w', 'paint', '2026-10-05')).toHaveAttribute('aria-label', '10/5 함');
  await expect(pick(sheet, 'w')).toHaveCount(0);
  // 숫자 칸 체크(요청 #4707): 날짜 고르면 바로 숫자 칸('했음으로 하기' 단추 없음) → 저장 = 그날 기록됨.
  await gotoRepeatDetail(sheet, 'b');
  await dayBtn(sheet, 'b', '2026-10-02').click();
  await expect(pick(sheet, 'b').locator('[data-repeat-pick-do],[data-repeat-pick-undo]')).toHaveCount(0);
  const num = pick(sheet, 'b').locator('[data-repeat-input="num"]');
  await num.fill('4'); await num.press('Enter');
  await expect.poll(() => f.state.checks.find(c => c.track_id === 'b' && c.day === '2026-10-02')?.num).toBe(4);
  // 단순 체크(책 읽기): 날짜 = 칠하기 ↔ 지우기, 고르기 칸 없음.
  await gotoRepeatDetail(sheet, 'c');
  await tap(sheet, 'c', 'paint', '2026-10-01').click();
  await expect.poll(() => f.state.checks.some(c => c.track_id === 'c' && c.day === '2026-10-01')).toBe(true);
  await expect(tap(sheet, 'c', 'paint', '2026-10-01')).toHaveAttribute('aria-label', '10/1 함');
  await expect(sheet.locator('[data-repeat-item="c"] [data-repeat-pick-panel]')).toHaveCount(0);
  await gotoRepeatDetail(sheet, 'c');
  await tap(sheet, 'c', 'paint', '2026-10-01').click();
  await expect.poll(() => f.state.checks.some(c => c.track_id === 'c' && c.day === '2026-10-01')).toBe(false);
  expect(f.errors).toEqual([]);
});

test('1280: ① 날짜 고르기는 PC 떠 있는 창에서도 같다(달리기 지난 날 더하기·오늘로, 음주 단계)', async ({ page }) => {
  const f = await boot(page, 1280, 900);
  const sheet = await openSheet(page);
  await gotoRepeatDetail(sheet, 'r');
  await dayBtn(sheet, 'r', '2026-10-02').click();
  const run = pick(sheet, 'r').locator('[data-ex-run-draft]');
  await run.locator('[data-ex-dist]').fill('3'); await run.locator('[data-ex-time]').fill('20:00'); await run.locator('[data-ex-time]').press('Enter');
  await expect.poll(() => f.state.entries.find(e => e.kind === 'distance')).toMatchObject({ day: '2026-10-02', data: { meters: 3000, seconds: 1200 } });
  await expect(sheet.locator('[data-repeat-item="r"] .hv-cmp')).toHaveCount(2); // 판단 줄(이번 주·지난주)이 새 기록으로 다시 그려짐
  await pick(sheet, 'r').locator('[data-repeat-pick-today]').click();
  await expect(pick(sheet, 'r').locator('[data-repeat-pick-day]')).toContainText('(오늘)');
  await gotoRepeatDetail(sheet, 'd');
  await sheet.locator('[data-repeat-item="d"] [data-hv-drink="2026-10-02"]').click();
  await expect.poll(() => f.state.checks.find(c => c.track_id === 'd' && c.day === '2026-10-02')?.num).toBe(1);
  expect(f.errors).toEqual([]);
});

// ② 이름을 바꾸면 참고 표에서 다시 계산, 이름에 쓴 양도, 표에 없으면 직접 넣기, 직접 고친 숫자는 유지.
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: ② 식사 이름 바꾸면 kcal·탄단지·하루 합계 다시 계산, 이름에 쓴 인분만큼, 표에 없으면 직접 넣기, 직접 고친 숫자 유지, 후보 고르기`, async ({ page }) => {
    const f = await boot(page, width, height, { entries: [MEAL_NOW], checks: [{ track_id: 'm', day: TODAY }], ai: async body => ({ body: { ok: true, kind: 'meal_photo', food: true, items: [{ name: body.name, amount: body.amount, kcal: 120, carb_g: 20, protein_g: 4, fat_g: 3 }] } }) });
    await chip(page, '식사').click();
    const meal = line(page).locator('.hrp-meal');
    const name = i => meal.locator(`[data-meal-item="${i}"] [data-meal-k="name"]`), num = (i, k) => meal.locator(`[data-meal-item="${i}"] [data-meal-k="${k}"]`);
    await expect(meal.locator('[data-meal-total]')).toHaveText('오늘 50kcal · 탄 7 · 단 3 · 지 1g');
    // 표에 있는 이름(정확히 같음): 1인분 = 참고 표 serving_g 기준.
    await name(0).fill('가상 국밥'); await name(0).press('Enter');
    await expect(num(0, 'kcal')).toHaveValue('200');
    await expect(num(0, 'carb_g')).toHaveValue('30');
    await expect(num(0, 'protein_g')).toHaveValue('12');
    await expect(num(0, 'fat_g')).toHaveValue('4');
    await expect(meal.locator('[data-meal-total]')).toHaveText('오늘 230kcal · 탄 34 · 단 14 · 지 5g');
    await expect(chip(page, '식사')).not.toContainText('230kcal'); // 칩에는 값 글자 없음(요청 4312) — 값은 연 칸에서
    await expect.poll(() => f.state.entries.find(e => e.id === 't1')?.data.items[0]).toMatchObject({ name: '가상 국밥', kcal: 200, carb_g: 30, protein_g: 12, fat_g: 4, ref: 'D002' });
    // 이름에 양을 쓰면 그만큼(요청 #4184).
    await name(0).fill('가상 국밥 ½인분'); await name(0).press('Enter');
    await expect(num(0, 'kcal')).toHaveValue('100');
    await expect(meal.locator('[data-meal-total]')).toHaveText('오늘 130kcal · 탄 19 · 단 8 · 지 3g');
    await name(0).fill('가상 국밥 2인분'); await name(0).press('Enter');
    await expect(num(0, 'kcal')).toHaveValue('400');
    // 표에 없는 이름 = 서버 AI 추정(이름+양, 요청 #4323)으로 숫자를 채우고 '추정' 꼬리표. 표에 있는 이름은 AI를 부르지 않았다(위).
    expect(f.state.aiCalls).toHaveLength(0);
    await name(1).fill('가상 없는음식'); await name(1).press('Enter');
    await expect(num(1, 'kcal')).toHaveValue('120');
    await expect(num(1, 'carb_g')).toHaveValue('20');
    await expect(meal.locator('[data-meal-est]')).toHaveText('추정');
    await expect(meal.locator('[data-meal-item="1"] [data-meal-manual]')).toHaveCount(0);
    expect(f.state.aiCalls).toEqual([{ kind: 'meal_photo', name: '가상 없는음식', amount: '1인분' }]);
    await expect.poll(() => f.state.entries.find(e => e.id === 't1')?.estimated).toBe(true);
    // 사람이 숫자를 직접 고친 뒤에는 이름(양까지)을 바꿔도 그 숫자 유지.
    await num(1, 'kcal').fill('250'); await num(1, 'kcal').press('Enter');
    await expect(meal.locator('[data-meal-est]')).toHaveCount(0); // 숫자를 고치면 꼬리표 사라짐
    await name(1).fill('가상 국밥 2인분'); await name(1).press('Enter');
    await page.waitForTimeout(500); // 참고 표 찾기가 끝날 시간
    await expect(num(1, 'kcal')).toHaveValue('250');
    await expect.poll(() => f.state.entries.find(e => e.id === 't1')?.data.items[1]).toMatchObject({ name: '가상 국밥 2인분', kcal: 250, amount: '1인분' });
    // 이름이 여러 음식에 걸리면 후보를 그 자리에서 고른다.
    await name(0).fill('가상 국 2인분'); await name(0).press('Enter');
    await expect(meal.locator('[data-meal-item="0"] [data-meal-swap]')).toHaveCount(2);
    await meal.locator('[data-meal-item="0"] [data-meal-swap="1"]').click();
    await expect(name(0)).toHaveValue('가상 국수 2인분');
    await expect(num(0, 'kcal')).toHaveValue('600'); // 2인분 = 250g × 2 × 1.2
    await expect(meal.locator('[data-meal-item="0"] [data-meal-swap]')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
}

// ③ 줄 빼기 ✕: 첫 줄(이름 줄) 오른쪽 끝, 공용 토큰 크기. ⑥ 칸 닫기 ✕ 없음.
for (const [width, height] of [[360, 800], [412, 915], [884, 1104], [1280, 900]]) {
  test(`${width}: ③ 줄 빼기 ✕ = 이름 줄 오른쪽 끝·공용 작은 아이콘(식사 줄), ⑥ 칸 닫기 ✕ 없음·칩 다시 누르면 닫힘(식사·달리기)`, async ({ page }) => {
    const f = await boot(page, width, height, { entries: [MEAL_NOW, E('s1', 'w', TODAY, 'sets', { exercise: '가상 스쿼트', sets: [{ kg: 60, reps: 8 }] })] });
    await chip(page, '식사').click();
    const meal = line(page).locator('.hrp-meal');
    for (let i = 0; i < 2; i++) {
      const item = meal.locator(`[data-meal-item="${i}"]`), nm = await item.locator('[data-meal-k="name"]').boundingBox(), x = await item.locator('[data-meal-del]').boundingBox(), kc = await item.locator('.hrp-meal-kcal').boundingBox(), mac = await item.locator('.hrp-meal-mac').boundingBox();
      expect(Math.abs((x.y + x.height / 2) - (nm.y + nm.height / 2)), '✕는 이름과 같은 줄').toBeLessThanOrEqual(3);
      expect(x.x, '✕는 이름 오른쪽').toBeGreaterThanOrEqual(nm.x + nm.width - 1);
      expect(mac.y, '칼·탄·단·지는 이름 줄 아래(한 단계 띄움)').toBeGreaterThan(nm.y + nm.height + 4);
      // 2026-12-28 사용자 요청: 숫자 칸은 칼·탄·단·지 순서로 한 줄.
      expect(await item.locator('.hrp-meal-mac .hrp-f > span:first-child').allTextContents()).toEqual(['칼', '탄', '단', '지']);
      expect(await item.locator('.hrp-meal-mac [data-meal-k]').evaluateAll(els => els.map(el => el.dataset.mealK))).toEqual(['kcal', 'carb_g', 'protein_g', 'fat_g']);
      const ys = await item.locator('.hrp-meal-mac input').evaluateAll(els => els.map(el => el.getBoundingClientRect().top));
      expect(Math.max(...ys) - Math.min(...ys), '숫자 네 칸은 한 줄').toBeLessThanOrEqual(1);
      expect(kc.x, '칼이 맨 앞').toBeLessThan(mac.x + 40);
      const box = await item.locator('.hrp-meal-l1').boundingBox();
      expect(x.x + x.width, '✕는 첫 줄 오른쪽 끝').toBeGreaterThanOrEqual(box.x + box.width - 8);
    }
    const tok = await page.evaluate(() => { const s = getComputedStyle(document.documentElement); const probe = document.createElement('i'); probe.style.cssText = 'position:absolute;visibility:hidden;font-size:var(--ds-text-meta);height:var(--ds-compact-height)'; document.body.append(probe); const r = { font: getComputedStyle(probe).fontSize, h: probe.getBoundingClientRect().height }; probe.remove(); void s; return r; });
    const xs = await meal.locator('[data-meal-del]').evaluateAll(els => els.map(e => { const c = getComputedStyle(e); return { font: c.fontSize, w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height), border: c.borderTopColor }; }));
    for (const b of xs) { expect(b.font).toBe(tok.font); expect(b.w).toBe(Math.round(tok.h)); expect(b.h).toBe(Math.round(tok.h)); expect(b.border).toBe('rgba(0, 0, 0, 0)'); }
    expect(await meal.locator('[data-meal-del]').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeLessThan(20); // 옛 20px 글자보다 작다
    // 칸 닫기 ✕ 없음: 식사·웨이트 모두. 칩을 다시 누르면 닫힘.
    await expect(line(page).locator('[data-repeat-field-close],.hrp-field-x')).toHaveCount(0);
    await chip(page, '식사').click();
    await expect(meal).toHaveCount(0);
    await expect(chip(page, '식사')).toHaveAttribute('aria-expanded', 'false');
    await chip(page, '웨이트').click();
    await expect(line(page).locator('[data-day-box] .ed-input')).toBeVisible();
    await expect(line(page).locator('[data-repeat-field-close],.hrp-field-x')).toHaveCount(0);
    await chip(page, '웨이트').click();
    await expect(line(page).locator('[data-day-box]')).toHaveCount(0);
    // 칸 있는 체크: 값이 있으면 칩을 다시 눌러도 했음·값은 그대로 두고 칸만 닫힌다.
    await chip(page, '물 마시기').click();
    const n = line(page).locator('[data-repeat-input="num"]');
    await n.fill('3'); await n.press('Enter');
    await expect.poll(() => f.state.checks.find(c => c.track_id === 'b')?.num).toBe(3);
    await chip(page, '물 마시기').click();
    await expect(line(page).locator('[data-repeat-field="b"]')).toHaveCount(0);
    expect(f.state.checks.find(c => c.track_id === 'b')?.num).toBe(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1)).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

// main 깨짐 #4337: 늦게 온 저장 응답이 화면의 값을 덮어, 칩을 다시 누를 때 넣은 기록이 지워졌다(DELETE). 응답 순서를 고정해 늘 재현한다.
// 요청 #4732부터 시간 칸도 값과 함께 한 번에 넣는다(빈 '했음'을 먼저 넣지 않음) — 넣기 응답이 늦는 사이 고친 값이 남는지도 본다.
test('412: 늦게 온 했음 응답이 칸 값을 덮지 않는다 — 칩 다시 눌러도 기록이 남음', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [T('b', '물 마시기', { fields: { minutes: true } })] });
  let release; const gate = new Promise(r => { release = r; });
  await page.route('**/rest/v1/app_repeat_checks**', async route => {
    const req = route.request();
    if (req.method() !== 'POST') return route.fallback();
    const body = req.postDataJSON(), row = { num: null, memo: null, ...body };
    f.state.calls.push({ path: new URL(req.url()).pathname, method: 'POST', query: '', body });
    f.state.checks.push(row);
    const sent = { ...row }; // 서버가 넣은 그때의 줄
    await gate; // 칸 값을 한 번 더 고친 뒤에야 응답이 도착
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([sent]) });
  });
  await chip(page, '물 마시기').click();
  const n = line(page).locator('[data-repeat-input="minutes"]');
  await n.fill('3'); await n.press('Enter');
  await expect.poll(() => f.state.checks.find(c => c.track_id === 'b')?.minutes).toBe(3);
  await n.fill('5'); await n.press('Enter');
  const postDone = page.waitForResponse(r => r.url().includes('/app_repeat_checks') && r.request().method() === 'POST');
  release();
  await postDone;
  await expect.poll(() => f.state.checks.find(c => c.track_id === 'b')?.minutes).toBe(5);
  await expect(n).toHaveValue('5');
  await chip(page, '물 마시기').click();
  await expect(line(page).locator('[data-repeat-field="b"]')).toHaveCount(0);
  expect(writes(f.state, '/app_repeat_checks').filter(c => c.method === 'DELETE')).toEqual([]);
  expect(f.state.checks.find(c => c.track_id === 'b')?.minutes).toBe(5);
  await expect(chip(page, '물 마시기')).toHaveAttribute('aria-pressed', 'true');
  expect(f.errors).toEqual([]);
});
