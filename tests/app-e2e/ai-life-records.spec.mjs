import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack, repeatEntry, REPEAT_TODAY, DIARY_NOTE } from './helpers/repeat-server.mjs';
import { plantsServer, plants, logs, row, TODAY } from './helpers/plants-server.mjs';
import { U } from './helpers/wardrobe-server.mjs';
import { takenJpeg } from './helpers/taken-jpeg.mjs';
// AI 연결로 올린 식사·식물 기록(요청 #5407·#5408, 설계 docs/design/mcp-claude-write.md 16절) = 앱에서 손으로 넣은 것.
// ① 손으로 넣으면 서버에 남는 줄이 HAND와 같다. ② 같은 화면에 HAND 줄과 AI 줄을 나란히 그리면 모양이 같고, AI 줄도 앱에서 고치고 지워진다.
// 저장 함수(app_mcp_life_commit)가 정말 이 모양으로 넣는지는 tests/auth-handoff/mcp-life-add-db.test.mjs가 지킨다. 가짜 서버·가짜 음식·가짜 식물·가짜 그림만.
const SIZES = [[412, 915], [1280, 900]];
const jpeg = { name: 'a.jpg', mimeType: 'image/jpeg', buffer: takenJpeg('2026:10:06 08:00:00') };
const errorsOf = page => { const errors = []; page.on('pageerror', e => errors.push(e.message)); return errors; };
const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k]]));

const line = page => page.locator('#journalRoot [data-journal-repeat]'), meal = page => line(page).locator('.hrp-meal'), mealRow = (page, id) => meal(page).locator(`[data-meal-entry="${id}"]`);
const MEAL = { kind: 'meal', day: REPEAT_TODAY, data: { slot: 'breakfast', items: [{ name: '가상볶음 1접시', amount: '1인분', kcal: 420, carb_g: 50.5, protein_g: 18, fat_g: 15 }] }, photo: [{ src: 'att', id: `${DIARY_NOTE}:drv_1` }] };
async function openMeal(page, entries = []) {
  const srv = repeatServer(page, { tracks: [repeatTrack('m', '식사', { shape: 'meal', cadence: 'log' })], entries });
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await line(page).locator('[data-repeat-chip]', { hasText: '식사' }).click();
  await expect(meal(page).locator('[data-meal-slot]').first()).toBeVisible();
  return srv.state;
}

const view = p => p.locator('#plantsView'), detail = p => view(p).locator('[data-lw-detail]'), sheet = p => p.locator('#lifeRecSheet');
const item = (p, id) => detail(p).locator('.lp-item', { has: p.locator(`[data-lp-more="${id}"]`) });
const PLANT = { day: TODAY, marks: [], nums: {}, memo: '새 잎이 나옴', photo_files: ['up1'], pieces: [{ t: 'text', text: '새 잎이 나옴' }, { t: 'photo', id: 'up1' }] };
async function openPlant(page, server = {}) {
  const srv = plantsServer(page, server);
  await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
  await view(page).locator(`[data-lw-open="${U(203)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible();
  return { ...srv, today: () => srv.live(U(203)).filter(r => r.day === TODAY) };
}
// 줄 번호와 그림 주소(blob)만 가리고 보이는 것 그대로(입력 칸은 지금 값까지).
const look = (locator, id) => locator.evaluate((el, own) => {
  const c = el.cloneNode(true), now = el.querySelectorAll('input'); c.querySelectorAll('input').forEach((x, k) => x.setAttribute('data-now', now[k].value));
  return c.outerHTML.replaceAll(own, 'id').replace(/blob:[^"]+/g, 'blob');
}, id);

for (const [width, height] of SIZES) test.describe(`${width}`, () => {
  test.beforeEach(({ page }) => page.setViewportSize({ width, height }));

  test('식사 ①: 손으로 사진을 남기고 음식을 넣으면 서버에 남는 줄', async ({ page }) => {
    const errors = errorsOf(page), s = await openMeal(page);
    await meal(page).locator('[data-meal-file]').setInputFiles(jpeg); await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(1); // 남기기가 끝난 사진 칸
    await meal(page).locator('[data-meal-q]').fill('메뉴\t칼로리\t탄수화물\t단백질\t지방\n가상볶음 1접시\t420\t50.5\t18\t15'); await meal(page).locator('[data-meal-go]').click();
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(1);
    await expect.poll(() => s.entries.map(e => pick(e, Object.keys(MEAL)))).toEqual([MEAL]); expect(errors).toEqual([]);
  });

  test('식사 ②: AI로 올린 줄은 같은 모양이고, 앱에서 고치고 지워진다', async ({ page }) => {
    const make = (id, source) => repeatEntry(id, 'm', REPEAT_TODAY, 'meal', structuredClone(MEAL.data), { photo: MEAL.photo, source });
    const errors = errorsOf(page), s = await openMeal(page, [make('hand1', 'app'), make('ai1', 'claude')]), ai = mealRow(page, 'ai1');
    for (const id of ['hand1', 'ai1']) await expect(mealRow(page, id).locator('[data-meal-pic] img')).toHaveAttribute('src', /^blob:/);
    const seen = await look(ai, 'ai1'); expect(seen).toContain('data-now="가상볶음 1접시"'); expect(seen).toContain('식사 사진 1 크게 보기'); await expect.poll(async () => await look(ai, 'ai1') === await look(mealRow(page, 'hand1'), 'hand1')).toBe(true); // 사진이 그려지는 때가 줄마다 달라 둘 다 자리 잡은 뒤 견준다
    // 고치기: 숫자를 바꾸면 그 줄만 저장되고 사진은 그대로.
    const mine = () => s.entries.find(e => e.id === 'ai1');
    await ai.locator('[data-meal-k="kcal"]').fill('500'); await ai.locator('[data-meal-k="kcal"]').blur();
    await expect.poll(() => mine().data.items[0].kcal).toBe(500); expect(mine().photo).toEqual(MEAL.photo); expect(s.entries.find(e => e.id === 'hand1').data).toEqual(MEAL.data);
    // 지우기: 음식과 사진을 빼면 줄이 휴지통으로.
    await ai.locator('[data-meal-del]').click(); await expect(ai.locator('[data-meal-item]')).toHaveCount(0);
    await ai.locator('[data-meal-pic-x]').click(); await expect.poll(() => !!mine().deleted_at).toBe(true); await expect(ai).toHaveCount(0); await expect(mealRow(page, 'hand1')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("식사 ③: AI가 어림한 줄은 '추정'이 붙고, 사람이 고치면 사라진다", async ({ page }) => {
    const errors = errorsOf(page), s = await openMeal(page, [repeatEntry('ai1', 'm', REPEAT_TODAY, 'meal', structuredClone(MEAL.data), { estimated: true, source: 'claude' })]);
    await expect(meal(page).locator('[data-meal-est]')).toHaveText('추정');
    await meal(page).locator('[data-meal-k="fat_g"]').fill('12'); await meal(page).locator('[data-meal-k="fat_g"]').blur();
    await expect(meal(page).locator('[data-meal-est]')).toHaveCount(0); await expect.poll(() => s.entries[0].estimated).toBe(false); expect(errors).toEqual([]);
  });

  test('식물 ①: 손으로 글을 쓰고 사진을 더하면 서버에 남는 줄', async ({ page }) => {
    const errors = errorsOf(page), s = await openPlant(page);
    await detail(page).locator('[data-lp-rec-new]').click(); await sheet(page).locator('[data-lr-memo]').fill(PLANT.memo);
    await sheet(page).locator('[data-lr-file]').setInputFiles(jpeg); await expect(sheet(page).locator('[data-lr-piece="photo"]')).toHaveCount(1); await expect(sheet(page).locator('[data-lr-say]')).toHaveText('');
    await sheet(page).locator('[data-lr-save]').click(); await expect(sheet(page)).toHaveCount(0);
    expect(s.today()).toHaveLength(1); expect(pick(s.today()[0], Object.keys(PLANT))).toEqual(PLANT); expect(errors).toEqual([]);
  });

  test('식물 ②: AI로 올린 기록은 같은 모양이고, 앱에서 고치고 지워진다', async ({ page }) => {
    const notes = plants().map(n => (n.id === U(203) ? { ...n, attachments: [...n.attachments, { drive_file_id: 'up1', file_name: '식물_2026-10-06_1.jpg', mime_type: 'image/jpeg', size_bytes: 70 }] } : n));
    const hand = row(61, U(203), TODAY, PLANT), made = row(60, U(203), TODAY, { ...PLANT, source: 'claude' });
    const errors = errorsOf(page), s = await openPlant(page, { notes, rows: [hand, made, ...logs()] }), ai = item(page, made.id);
    for (const r of [hand, made]) { await item(page, r.id).locator('.lp-photo').scrollIntoViewIfNeeded(); await expect(item(page, r.id).locator('.lp-photo img')).toHaveAttribute('src', /^blob:/); } // 사진은 화면 가까이 올 때 받는다
    const seen = await look(ai, made.id); expect(seen).toContain(PLANT.memo); await expect.poll(async () => await look(ai, made.id) === await look(item(page, hand.id), hand.id)).toBe(true);
    const choose = async word => { await ai.locator('[data-lp-more]').click(); await page.getByText(word, { exact: true }).filter({ visible: true }).first().click(); };
    await choose('수정'); await sheet(page).locator('[data-lr-memo]').fill('고친 글'); await sheet(page).locator('[data-lr-save]').click(); await expect(sheet(page)).toHaveCount(0);
    expect(s.today().find(r => r.id === made.id)).toMatchObject({ memo: '고친 글', photo_files: ['up1'] }); await expect(ai).toContainText('고친 글');
    await choose('삭제'); await expect.poll(() => s.today().map(r => r.id)).toEqual([hand.id]); expect(errors).toEqual([]);
  });
});
