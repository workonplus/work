import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, P, DEF, GRAY, NAVY } from './helpers/wardrobe-server.mjs';
import { reload } from './helpers/wardrobe-lay.mjs';

// 요청 #5215(설계 docs/design/wardrobe-looks.md 4절): 옷의 색을 직접 써서 고치고, 쓴 이름은 다음부터 고를 수 있다. 색 이름을 고치거나 지워도 다른 옷의 값이 조용히 사라지지 않는다. 가짜 서버·가짜 옷만.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 780, true], ['폰 344', 344, 780, true]], KHAKI = 'o_khaki001';
const [KNIT, SHIRT, PANTS, SHOES] = [101, 102, 103, 104].map(U), color = v => ({ props: { [P.color.id]: v } });
const NOTES = () => [note(KNIT, '가상 회색 니트', U(2), color(GRAY)), note(SHIRT, '가상 남색 셔츠', U(2), color(NAVY)), note(PANTS, '가상 바지', U(3), color(GRAY)), note(SHOES, '가상 운동화', U(6))];
const palette = more => closet().map(f => f.id === U(1) ? { ...f, props_def: DEF.map(p => p.id === P.color.id ? { ...p, options: [...p.options, ...more] } : p) } : f);
const view = page => page.locator('#wardrobeView'), field = page => view(page).locator('.lw-color input'), chips = page => view(page).locator('.lw-color-list'), names = page => page.locator('#lifeColorSheet'), notice = page => page.locator('.kptu-notice-text');
const options = s => s.folders.find(f => f.id === U(1)).props_def.find(p => p.id === P.color.id).options, nameOf = (s, id) => options(s).find(o => o.id === s.notes.find(n => n.id === id).props?.[P.color.id])?.name || null;
async function open(page, width, height, { folders = [...palette([]), folder(6, '신발', U(1))], notes = NOTES(), query = '?view=wardrobe&cloth=all', ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders, notes, ...server }); await openHome(page, { menuLayout: null, query, beforeLoad: srv.install }); await expect(view(page).locator('[data-lw-open]').first()).toBeAttached(); return { ...srv, errors };
}
const cloth = async (page, id) => { await view(page).locator(`[data-lw-open="${id}"]`).click(); await expect(field(page)).toBeVisible(); };
const fits = async page => { expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); const d = page.locator('dialog.bottom-sheet'); if (!await d.count()) return; await d.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished))); expect(await d.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); const box = await d.boundingBox(); expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height); };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('옷 한 벌: 있는 색은 한 번에, 새 이름은 써서 — 그 옷에 저장되고 다음 옷에서 고를 수 있다', async ({ page }) => {
    const { s, errors } = await open(page, width, height); await cloth(page, KNIT); await expect(field(page)).toHaveValue('회색'); await expect(chips(page)).toBeHidden(); await field(page).click(); await expect(chips(page).locator('[data-lw-color]')).toHaveText(['회색', '남색']); await expect(chips(page).locator('[aria-pressed="true"]')).toHaveText('회색'); await fits(page);
    await field(page).fill('머스'); await chips(page).locator('[data-lw-color="남색"]').click(); await expect.poll(() => nameOf(s, KNIT)).toBe('남색'); await expect(chips(page)).toBeHidden(); expect(options(s).map(o => o.name)).toEqual(['회색', '남색']); // 쓰다 만 글이 새 색으로 남지 않는다
    await field(page).click(); await field(page).fill('  머스터드 '); await page.keyboard.press('Enter'); await expect(field(page)).toHaveValue('머스터드'); await expect.poll(() => nameOf(s, KNIT)).toBe('머스터드'); expect(options(s).map(o => o.name)).toEqual(['회색', '남색', '머스터드']); await expect(view(page).locator('[data-lw-facts]')).toContainText('머스터드'); await expect(chips(page)).toBeHidden();
    expect([nameOf(s, SHIRT), nameOf(s, PANTS)]).toEqual(['남색', '회색']);
    await view(page).locator('[data-lw-back]').click(); await cloth(page, SHOES); await expect(field(page)).toHaveValue(''); await field(page).click(); await chips(page).locator('[data-lw-color="머스터드"]').click(); await expect.poll(() => nameOf(s, SHOES)).toBe('머스터드'); expect(options(s).length).toBe(3);
    // 비우기, 띄어쓰기만 다른 같은 이름은 있던 색으로, Esc는 쓰던 글만 버린다
    await field(page).click(); await field(page).fill('회 색'); await page.keyboard.press('Enter'); await expect(field(page)).toHaveValue('회색'); await expect.poll(() => nameOf(s, SHOES)).toBe('회색'); await field(page).click(); await field(page).fill('버릴 글'); await page.keyboard.press('Escape'); await expect(field(page)).toHaveValue('회색'); await expect(field(page)).toBeVisible();
    await field(page).click(); await field(page).fill(''); await page.keyboard.press('Enter'); await expect.poll(() => nameOf(s, SHOES)).toBe(null); expect(options(s).length).toBe(3); expect(errors).toEqual([]);
  });

  test('색 이름 수정: 이름을 고치면 그 색인 옷이 모두 따라오고, 쓰는 색은 옮긴 뒤에만 지워지며 되돌릴 수 있다', async ({ page }) => {
    const { s, errors } = await open(page, width, height); await cloth(page, KNIT); await field(page).click(); await chips(page).locator('[data-lw-color-tidy]').click(); const line = id => names(page).locator(`[data-ln-row="${id}"]`); await expect(line(GRAY)).toContainText('2벌'); await expect(line(NAVY)).toContainText('1벌'); await fits(page);
    const name = line(GRAY).locator('input'); await name.fill('먹색'); await name.press('Enter'); await expect.poll(() => [nameOf(s, KNIT), nameOf(s, PANTS), nameOf(s, SHIRT)]).toEqual(['먹색', '먹색', '남색']); await expect(field(page)).toHaveValue('먹색');
    await line(GRAY).locator('input').fill('남색'); await line(GRAY).locator('input').press('Enter'); await expect(names(page).locator('[data-ln-say]')).toHaveText('같은 이름의 색이 있어요.'); await expect(line(GRAY).locator('input')).toHaveValue('먹색');
    // 더하기 → 안 쓰는 색은 바로 삭제
    await names(page).locator('[data-ln-add] input').fill('올리브'); await names(page).locator('[data-ln-add] button').click(); await expect.poll(() => options(s).map(o => o.name)).toEqual(['먹색', '남색', '올리브']); const olive = options(s)[2].id; await line(olive).locator('[data-ln-del]').click(); await expect.poll(() => options(s).length).toBe(2);
    // 두 벌이 쓰는 색: 옮길 색을 고르기 전에는 지울 수 없다
    await line(GRAY).locator('[data-ln-del]').click(); await expect(names(page)).toContainText('2벌을 옮길 색'); await expect(names(page).locator('[data-ln-move]')).toBeDisabled(); await fits(page); expect(options(s).length).toBe(2); await names(page).locator('[data-ln-to]').selectOption(NAVY); await names(page).locator('[data-ln-move]').click();
    await expect.poll(() => options(s).map(o => o.name)).toEqual(['남색']); expect([nameOf(s, KNIT), nameOf(s, PANTS), nameOf(s, SHIRT)]).toEqual(['남색', '남색', '남색']); await page.goBack(); await expect(names(page)).toHaveCount(0); await expect(field(page)).toHaveValue('남색'); // 뒤로가기 = 창만 닫힘
    await page.locator('.kptu-notice').getByRole('button', { name: '되돌리기' }).click(); await expect.poll(() => [nameOf(s, KNIT), nameOf(s, PANTS), nameOf(s, SHIRT)]).toEqual(['먹색', '먹색', '남색']); expect(options(s).map(o => o.name)).toEqual(['먹색', '남색']); expect(errors).toEqual([]);
  });

  test('새 옷: 있는 색 고르기와 새 이름 쓰기', async ({ page }) => {
    const { s, errors } = await open(page, width, height); const form = page.locator('#lifeClothSheet'), save = async t => { await form.locator('[data-ls-name]').fill(t); await form.locator('[data-ls-save]').click(); await expect(form).toHaveCount(0); return s.notes.find(n => n.title === t).id; };
    await view(page).locator('[data-lw-new]').click(); const chip = form.locator('[data-lw-color="남색"]'); await chip.click(); await expect(form.locator('.lw-color input')).toHaveValue('남색'); await chip.click(); await expect(form.locator('.lw-color input')).toHaveValue(''); await chip.click(); await fits(page); expect(nameOf(s, await save('가상 새 셔츠'))).toBe('남색'); expect(options(s).length).toBe(2);
    await view(page).locator('[data-lw-new]').click(); await form.locator('.lw-color input').fill('버건디'); expect(nameOf(s, await save('가상 새 바지'))).toBe('버건디'); expect(options(s).map(o => o.name)).toEqual(['회색', '남색', '버건디']);
    await view(page).locator('[data-lw-new]').click(); await expect(form.locator('[data-lw-color="버건디"]')).toBeVisible(); expect(errors).toEqual([]);
  });
});

test('저장이 실패하면 앞 색으로 돌아오고, 이 화면이 모르는 옷이 쓰는 색은 지우지 않는다', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860); await cloth(page, KNIT); let stop = true; await page.route('**/rest/v1/rpc/app_note_folder_set_props_def', r => stop ? r.fulfill({ status: 500, json: { message: 'x' } }) : r.fallback());
  await field(page).click(); await field(page).fill('머스터드'); await page.keyboard.press('Enter'); await expect(notice(page)).toContainText('색을 저장하지 못했어요 · 머스터드'); await expect(field(page)).toHaveValue('회색'); expect(nameOf(s, KNIT)).toBe('회색'); stop = false; await page.locator('.kptu-notice').getByRole('button', { name: '다시 시도' }).click(); await expect.poll(() => nameOf(s, KNIT)).toBe('머스터드');
  s.notes.push(note(U(190), '다른 기기가 넣은 옷', U(2), color(NAVY))); s.notes.find(n => n.id === SHIRT).props = {}; await field(page).click(); await chips(page).locator('[data-lw-color-tidy]').click(); await names(page).locator(`[data-ln-del="${NAVY}"]`).click(); await names(page).locator('[data-ln-to]').selectOption(GRAY); await names(page).locator('[data-ln-move]').click();
  await expect(names(page).locator('[data-ln-say]')).toContainText('이 색을 쓰는 옷이 더 있어요'); expect(options(s).some(o => o.id === NAVY)).toBe(true); expect(nameOf(s, U(190))).toBe('남색'); expect(errors).toEqual([]);
});

test('올리브와 카키: 예전 옷장에 올리브가 한 번 생기고 옷의 값은 그대로, 점 색이 다르고, 지우면 다시 생기지 않는다', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { folders: palette([{ id: KHAKI, name: '카키', color: 2 }, { id: 'o_beige001', name: '베이지', color: 6 }]), notes: [note(PANTS, '가상 바지', U(3), color(KHAKI))] });
  await expect.poll(() => options(s).map(o => [o.name, o.color])).toEqual([['회색', 8], ['남색', 1], ['올리브', 2], ['카키', 6], ['베이지', 6]]); expect(nameOf(s, PANTS)).toBe('카키'); expect(s.writes.filter(w => w.m === 'PATCH')).toEqual([]);
  await cloth(page, PANTS); await field(page).click(); const dot = n => chips(page).locator(`[data-lw-color="${n}"] .ui-color-dot`).evaluate(el => getComputedStyle(el).backgroundColor); expect(await dot('올리브')).not.toBe(await dot('카키')); await chips(page).locator('[data-lw-color="올리브"]').click(); await expect.poll(() => nameOf(s, PANTS)).toBe('올리브');
  await field(page).click(); await chips(page).locator('[data-lw-color="카키"]').click(); await expect.poll(() => nameOf(s, PANTS)).toBe('카키'); await field(page).click(); await chips(page).locator('[data-lw-color-tidy]').click(); await names(page).locator(`[data-ln-del="${options(s)[2].id}"]`).click(); await expect.poll(() => options(s).map(o => o.name)).toEqual(['회색', '남색', '카키', '베이지']);
  await reload(page); await expect(field(page)).toHaveValue('카키'); expect(options(s).map(o => o.name)).toEqual(['회색', '남색', '카키', '베이지']); expect(errors).toEqual([]);
});
