import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY, gotoRepeatDetail } from './helpers/repeat-server.mjs';
// 요청 #4184(MEALDAY, 사용자 결정 12/20): 식사 끼니에 '하루' — 지난 날에 새로 적을 때 미리 골라짐, 끼니와 겹치면 더할지 바꿀지 한 번 묻기(바꾸기 = 휴지통 + 되돌리기),
// 저장한 기록의 끼니 옮기기, 서버가 아직 '하루'를 모를 때 쓴 것 지키기, 합계 줄 머리 = 보고 있는 날. 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const PASTDAY = '2026-10-05';
const TRACKS = [T('m', '식사', { shape: 'meal', cadence: 'log' }), T('d', '음주', { shape: 'drink', cadence: 'log', sort: 1 })];
const food = (name, kcal) => ({ name, amount: '1인분', kcal, carb_g: 10, protein_g: 5, fat_g: 2 });
const TABLE = '| 메뉴 | 섭취 분량 | 칼로리 | 탄수화물 | 단백질 | 지방 |\n|---|---|---|---|---|---|\n| 가상 김밥 | 2줄 | 900 | 120 | 30 | 25 |\n| 가상 우유 | 1인분 | 100 | 10 | 6 | 4 |';
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const ask = page => page.locator('.kptu-ask');
const live = (s, day = PASTDAY) => s.entries.filter(e => e.day === day && e.kind === 'meal' && !e.deleted_at);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1);
async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, entries: [], ...opts });
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(2);
  return { ...srv, errors };
}
// 습관 세부 달력에서 지난 날을 눌러 그날 식사 칸을 연다.
async function openDay(page, day = PASTDAY) {
  if (!(await sheetBox(page).count())) await line(page).locator('[data-repeat-open]').click();
  await expect(sheetBox(page)).toHaveCount(1);
  await page.waitForTimeout(250);
  const item = await gotoRepeatDetail(sheetBox(page), 'm');
  await item.locator(`[data-repeat-day="${day}"]`).click();
  const box = item.locator('[data-repeat-pick-panel] .hrp-meal');
  await expect(box).toBeVisible();
  return box;
}
const slotBtn = (box, id) => box.locator(`[data-meal-slot="${id}"]`);
const cell = (box, i, k) => box.locator(`[data-meal-item="${i}"] [data-meal-k="${k}"]`);
const paste = async box => { await box.locator('[data-meal-q]').fill(TABLE); await box.locator('[data-meal-go]').click(); };

for (const [width, height] of [[412, 915], [884, 1104], [1280, 900]]) {
  test(`${width}: 지난 날은 '하루'가 미리 골라짐 → 표 붙여 넣기 = 한 기록(끼니로 안 나눔), 합계 줄 머리는 그 날짜, 오늘은 시각대로, 끼니 다섯 칸·이름 줄 잘림 없음`, async ({ page }) => {
    const f = await boot(page, width, height);
    await line(page).locator('[data-repeat-chip]', { hasText: '식사' }).click();
    const home = line(page).locator('.hrp-meal');
    await expect(home.locator('[data-meal-slot]')).toHaveText(['아침', '점심', '저녁', '간식', '하루']);
    await expect(slotBtn(home, 'breakfast')).toHaveAttribute('aria-pressed', 'true');
    await expect(home.locator('[data-meal-total]')).toHaveText(/^오늘 0kcal/);
    const box = await openDay(page);
    await expect(slotBtn(box, 'day')).toHaveAttribute('aria-pressed', 'true');
    await expect(box.locator('[data-meal-slot-total]')).toHaveText(/^하루 0kcal/);
    await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 5일 0kcal/);
    await paste(box);
    await expect(box.locator('[data-meal-item]')).toHaveCount(2);
    await expect(cell(box, 0, 'name')).toHaveValue('가상 김밥 2줄');
    await expect(box.locator('[data-meal-total]')).toHaveText('10월 5일 1,000kcal · 탄 130 · 단 36 · 지 29g');
    await expect(box).not.toContainText('오늘');
    await expect.poll(() => live(f.state).map(e => [e.data.slot, e.data.items.map(i => i.name)])).toEqual([['day', ['가상 김밥 2줄', '가상 우유']]]);
    await cell(box, 0, 'kcal').fill('950'); await cell(box, 0, 'kcal').press('Enter'); // 줄을 고쳐 합계만 다시 그려도 머리는 그 날짜
    await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 5일 1,050kcal/);
    // 끼니 다섯 칸이 한 줄에, 이름·kcal·✕ 줄이 칸 밖으로 나가지 않는다.
    const fit = await box.evaluate(el => {
      const r = el.getBoundingClientRect(), seg = [...el.querySelectorAll('[data-meal-slot]')].map(b => ({ top: Math.round(b.getBoundingClientRect().top), cut: b.scrollWidth - b.clientWidth, right: b.getBoundingClientRect().right - r.right }));
      const l1 = [...el.querySelectorAll('.hrp-meal-l1')].map(l => Math.max(...[...l.children].map(c => c.getBoundingClientRect().right - r.right)));
      return { rows: new Set(seg.map(s => s.top)).size, cut: Math.max(...seg.map(s => s.cut)), right: Math.max(...seg.map(s => s.right), ...l1) };
    });
    expect(fit.rows).toBe(1); expect(fit.cut).toBeLessThanOrEqual(1); expect(fit.right).toBeLessThanOrEqual(1);
    expect(await noOverflow(page)).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

test("412: 이미 적은 지난 날은 그 끼니가 골라지고, 자정을 막 넘긴 때의 어제도 지난 날('하루')", async ({ page }) => {
  await boot(page, 412, 915, { entries: [E('l1', 'm', PASTDAY, 'meal', { slot: 'lunch', items: [food('가상 국수', 500)] })] });
  let box = await openDay(page);
  await expect(slotBtn(box, 'lunch')).toHaveAttribute('aria-pressed', 'true');
  await page.clock.setFixedTime(new Date('2026-10-07T00:05:00+09:00'));
  box = await openDay(page, TODAY);
  await expect(slotBtn(box, 'day')).toHaveAttribute('aria-pressed', 'true');
  await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 6일 0kcal/);
});

const MEALS = [E('b1', 'm', PASTDAY, 'meal', { slot: 'breakfast', items: [food('가상 토스트', 300)] }), E('l1', 'm', PASTDAY, 'meal', { slot: 'lunch', items: [food('가상 국수', 500)] }, { created_at: `${PASTDAY}T04:00:00Z` })];
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 아침·점심이 있는 날 '하루'에 적으면 한 번 묻는다 — 닫으면 그대로(쓴 글 남음), 더하기 = 함께 더함·다시 안 물음`, async ({ page }) => {
    const f = await boot(page, width, height, { entries: MEALS });
    const box = await openDay(page);
    await slotBtn(box, 'day').click();
    await paste(box);
    await expect(ask(page).locator('.kptu-ask-text')).toHaveText('아침·점심이 이미 있어요. 더할까요, 바꿀까요?');
    const r = await ask(page).boundingBox();
    expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(width);
    await ask(page).getByRole('button', { name: '취소' }).click();
    await expect(box.locator('[data-meal-q]')).toHaveValue(TABLE);
    await expect(box.locator('[data-meal-item]')).toHaveCount(0);
    expect(live(f.state).map(e => e.id)).toEqual(['b1', 'l1']);
    await box.locator('[data-meal-go]').click();
    await ask(page).getByRole('button', { name: '더하기' }).click();
    await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 5일 1,800kcal/);
    await expect.poll(() => live(f.state).map(e => e.data.slot).sort()).toEqual(['breakfast', 'day', 'lunch']);
    await box.locator('[data-meal-add]').click();
    await expect(box.locator('[data-meal-item]')).toHaveCount(3);
    await expect(ask(page)).toHaveCount(0);
    await slotBtn(box, 'dinner').click();
    await box.locator('[data-meal-add]').click();
    await expect(box.locator('[data-meal-item]')).toHaveCount(1);
    await expect(ask(page)).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
}

test("412: 바꾸기 — '하루'가 저장된 뒤 아침·점심은 휴지통(지우기 요청 없음), [되돌리기]로 둘 다 돌아온다. 반대(하루가 있는 날 끼니)도 묻는다", async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: MEALS });
  const box = await openDay(page);
  await slotBtn(box, 'day').click();
  await paste(box);
  await ask(page).getByRole('button', { name: '바꾸기' }).click();
  await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 5일 1,000kcal/);
  await expect.poll(() => live(f.state).map(e => e.data.slot)).toEqual(['day']);
  const writes = f.state.calls.filter(c => c.path.endsWith('app_repeat_entries') && c.method !== 'GET').map(c => (c.method === 'POST' ? 'add' : c.body.deleted_at ? 'trash' : 'edit'));
  expect(writes).toEqual(['add', 'trash', 'trash']); // 새 기록이 먼저 저장된 뒤에만 뺀다
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => live(f.state).map(e => e.data.slot).sort()).toEqual(['breakfast', 'day', 'lunch']);
  await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 5일 1,800kcal/);
  for (const e of f.state.entries) if (['b1', 'l1'].includes(e.id)) e.deleted_at = '2026-10-06T01:00:00Z';
  await page.reload();
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(2);
  const again = await openDay(page);
  await expect(slotBtn(again, 'day')).toHaveAttribute('aria-pressed', 'true'); // 하루만 적은 날
  await slotBtn(again, 'lunch').click();
  await paste(again);
  await expect(ask(page).locator('.kptu-ask-text')).toHaveText('하루가 이미 있어요. 더할까요, 바꿀까요?');
  expect(f.errors).toEqual([]);
});

test('412: 뺄 끼니가 아직 저장 중(답이 오기 전)일 때 바꾸기 — 그 끼니도 휴지통으로 간다', async ({ page }) => {
  const f = await boot(page, 412, 915);
  let go; f.state.entryHold = new Promise(done => { go = done; });
  const box = await openDay(page);
  await slotBtn(box, 'lunch').click(); await paste(box);
  await expect(box.locator('[data-meal-save]')).toHaveAttribute('data-save-state', 'busy'); // 저장 중
  await slotBtn(box, 'day').click(); await paste(box);
  await ask(page).getByRole('button', { name: '바꾸기' }).click();
  f.state.entryHold = null; go();
  await expect.poll(() => f.state.entries.map(e => [e.data.slot, !!e.deleted_at])).toEqual([['lunch', true], ['day', false]]);
  await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 5일 1,000kcal/);
  expect(f.errors).toEqual([]);
});

test('412: 저장한 점심 기록을 하루로 옮기기 — 그 줄 끼니만 바뀌고(음식·사진 그대로) 다시 불러와도 하루, 다른 끼니가 있으면 묻고 취소하면 그대로', async ({ page }) => {
  const old = { name: '가상 맥주', amount: '2병', kcal: 300, carb_g: 24, protein_g: 2, fat_g: 0 };
  const f = await boot(page, 412, 915, { entries: [E('l1', 'm', PASTDAY, 'meal', { slot: 'lunch', items: [old] })] });
  let box = await openDay(page);
  await box.locator('[data-meal-move]').selectOption('day');
  await expect(slotBtn(box, 'day')).toHaveAttribute('aria-pressed', 'true');
  await expect(box.locator('[data-meal-item]')).toHaveCount(1);
  await expect.poll(() => live(f.state).map(e => [e.id, e.data])).toEqual([['l1', { slot: 'day', items: [old] }]]);
  await expect(ask(page)).toHaveCount(0);
  f.state.entries.push({ ...E('b1', 'm', PASTDAY, 'meal', { slot: 'breakfast', items: [food('가상 토스트', 300)] }), photo: null });
  f.state.entries.find(e => e.id === 'l1').data.slot = 'lunch';
  await page.reload();
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(2);
  box = await openDay(page);
  await slotBtn(box, 'lunch').click();
  await box.locator('[data-meal-move]').selectOption('day');
  await expect(ask(page).locator('.kptu-ask-text')).toHaveText('아침이 이미 있어요. 더할까요, 바꿀까요?');
  await page.keyboard.press('Escape');
  await expect(box.locator('[data-meal-move]')).toHaveValue('lunch');
  expect(live(f.state).map(e => e.data.slot).sort()).toEqual(['breakfast', 'lunch']);
  expect(f.errors).toEqual([]);
});

test("412: 서버가 아직 '하루'를 거절하면 — 쓴 것은 화면에 그대로, 바꾸기로 빼려던 끼니도 그대로 두고 알린다, 다시 시도하면 저장·그때 휴지통", async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: MEALS });
  f.state.refuseDay = true;
  const box = await openDay(page);
  await slotBtn(box, 'day').click();
  await paste(box);
  await ask(page).getByRole('button', { name: '바꾸기' }).click();
  await expect(page.locator('.kptu-notice')).toContainText("'하루'로는 아직 저장할 수 없어요");
  await expect(box.locator('[data-meal-item]')).toHaveCount(2);
  await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 5일 1,800kcal/); // 아침·점심도 화면에 그대로
  expect(live(f.state).map(e => e.id)).toEqual(['b1', 'l1']);
  f.state.refuseDay = false;
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect.poll(() => live(f.state).map(e => e.data.slot)).toEqual(['day']);
  await expect(box.locator('[data-meal-total]')).toHaveText(/^10월 5일 1,000kcal/);
  expect(f.errors).toEqual([]);
});
