import { test, expect } from '@playwright/test';
import { notePropsFixture, U } from './helpers/note-props-fixture.mjs';
import { enterNoteFolder } from './helpers/note-row-menu.mjs';
import { pickInSheet } from './helpers/folder-sheet.mjs';
// NPSHEET 새 노트 창 속성 줄(요청 4327번, 설계 docs/design/note-props-sheet.md 7·9절 W1~W5): 칸 세트가 있는 폴더의 [+ 새 노트] 창에서
// 속성 값을 바로 넣는다. 노트 열기와 같은 부품(.note-props, paintNoteProps), 번호 자동·같은 번호 막기 그대로. 폰 412·PC 1280. 자료는 모두 가짜.
test.use({ hasTouch: true });
const NUM = 'p_num00001', KIND = 'p_kind0001', DAY = 'p_day00001', PLACE = 'p_place001', O1 = 'o_opt00001', O2 = 'o_opt00002';
const DEF = () => [{ id: NUM, name: '번호', type: 'autonum', prefix: 'P-', digits: 3 }, { id: KIND, name: '종류', type: 'text' }, { id: DAY, name: '심은 때', type: 'date' },
  { id: PLACE, name: '자리', type: 'select', options: [{ id: O1, name: '거실', color: 1 }, { id: O2, name: '베란다', color: 2 }] }];
const win = page => page.locator('.modal.ed-window');
const box = page => win(page).locator('[data-edw-props]');
async function openNew(page, folder) {
  await enterNoteFolder(page, folder, { root: '[data-nx-tree], #noteRows' });
  await page.locator('[data-note-new]:visible').first().click();
  await expect(win(page)).toBeVisible();
}
const save = page => win(page).locator('[data-edw-save]').click();

for (const width of [412, 1280]) {
  test(`W1·W2 칸 세트 폴더의 새 노트 창에 속성 줄(번호 자동), 넣은 값이 노트에 그대로 저장된다 (${width})`, async ({ page }) => {
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() }, props: { n3: { [NUM]: 'P-004' } } });
    await openNew(page, U(3));
    await expect(box(page)).toBeVisible();
    await expect(box(page)).toHaveClass(/note-props/);
    await expect(box(page).locator('.np-name')).toHaveText(['번호', '종류', '심은 때', '자리']); // 노트 열기와 같은 칸 차례
    await expect(box(page).locator(`[data-np-in="${NUM}"]`)).toHaveValue('P-005'); // 가장 큰 번호 + 1
    await box(page).locator(`[data-np-in="${KIND}"]`).fill('가상 고무나무');
    await box(page).locator(`[data-np-in="${KIND}"]`).press('Enter');
    await box(page).locator(`[data-np-in="${PLACE}"]`).selectOption(O2);
    await expect(box(page).locator(`[data-np="${PLACE}"] [data-np-tag]`)).toHaveText('베란다');
    const day = box(page).locator(`[data-np-in="${DAY}"]`);
    await day.fill('2026-03-02'); await day.dispatchEvent('change');
    expect(f.patches.length).toBe(0); expect(f.posts.length).toBe(0); // 아직 서버 저장 없음(창 안 초안)
    await win(page).locator('[data-edw-title]').fill('가상 화분');
    await save(page);
    await expect.poll(() => f.posts.length).toBe(1);
    const want = { [NUM]: 'P-005', [KIND]: '가상 고무나무', [PLACE]: O2, [DAY]: '2026-03-02' };
    await expect.poll(() => f.rows.find(n => n.id === f.posts[0].id)?.props).toEqual(want);
    expect(f.patches.filter(p => p.body.props).length).toBe(1); // 속성 저장은 한 번
    // 열린 노트의 속성 줄에 같은 값
    const open = page.locator('[data-note-detail] [data-note-props]');
    await expect(open.locator(`[data-np-in="${KIND}"]`)).toHaveValue('가상 고무나무');
    await expect(open.locator(`[data-np-in="${NUM}"]`)).toHaveValue('P-005');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(f.errors).toEqual([]);
  });

  test(`W3 같은 번호는 칸에서 막고, 글 칸에 친 채 바로 [저장]해도 그 값이 담긴다 (${width})`, async ({ page }) => {
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() }, props: { n3: { [NUM]: 'P-004' } } });
    await openNew(page, U(3));
    const num = box(page).locator(`[data-np-in="${NUM}"]`);
    await num.fill('P-004'); await num.press('Enter');
    expect(await num.evaluate(el => el.validationMessage)).toBe('이미 있는 번호예요.');
    await num.fill('P-009'); await num.press('Enter');
    expect(await num.evaluate(el => el.validationMessage)).toBe('');
    await win(page).locator('[data-edw-title]').fill('가상 화분 둘');
    const kind = box(page).locator(`[data-np-in="${KIND}"]`);
    await kind.click(); await kind.fill('떠나지 않고 저장'); // 칸을 떠나지 않은 채
    await save(page);
    await expect.poll(() => f.rows.find(n => n.id === f.posts[0]?.id)?.props).toEqual({ [NUM]: 'P-009', [KIND]: '떠나지 않고 저장' });
    expect(f.errors).toEqual([]);
  });
}

test('W4 칸 없는 폴더에서는 속성 줄이 없고, 창에서 폴더를 바꾸면 그 폴더 칸으로 다시 그리며 같은 칸 값은 남는다 (PC 1280)', async ({ page }) => {
  // 갑 폴더(1)에 칸, 그 아래 을 폴더(2)는 물려받고 자기 칸 하나. 병 폴더(3)는 칸 없음.
  const f = await notePropsFixture(page, 1280, { defs: { 1: DEF(), 2: [{ id: 'p_extra001', name: '메모', type: 'text' }] } });
  await openNew(page, U(3));
  await expect(box(page)).toBeHidden(); // 칸 없는 폴더
  await win(page).locator('[data-edw-folder]').click();
  await pickInSheet(page, ['갑 폴더']);
  await expect(box(page)).toBeVisible();
  await expect(box(page).locator('.np-name')).toHaveText(['번호', '종류', '심은 때', '자리']);
  await expect(box(page).locator(`[data-np-in="${NUM}"]`)).toHaveValue('P-001');
  await box(page).locator(`[data-np-in="${KIND}"]`).fill('남는 값'); await box(page).locator(`[data-np-in="${KIND}"]`).press('Enter');
  await win(page).locator('[data-edw-folder]').click();
  await pickInSheet(page, ['갑 폴더', '을 폴더']);
  await expect(box(page).locator('.np-name')).toHaveText(['번호', '종류', '심은 때', '자리', '메모']);
  await expect(box(page).locator(`[data-np-in="${KIND}"]`)).toHaveValue('남는 값');
  await win(page).locator('[data-edw-title]').fill('가상 옮긴 노트');
  await save(page);
  await expect.poll(() => f.rows.find(n => n.id === f.posts[0]?.id)?.props).toEqual({ [NUM]: 'P-001', [KIND]: '남는 값' });
  expect(f.rows.find(n => n.id === f.posts[0].id).metadata.folder_id).toBe(U(2));
  expect(f.errors).toEqual([]);
});

test('W5 속성 저장이 실패해도 노트는 남고 알림 한 줄 (폰 412)', async ({ page }) => {
  const f = await notePropsFixture(page, 412, { defs: { 3: DEF() } });
  f.patchFail = body => !!body.props;
  await openNew(page, U(3));
  await box(page).locator(`[data-np-in="${KIND}"]`).fill('가상 선인장'); await box(page).locator(`[data-np-in="${KIND}"]`).press('Enter');
  await win(page).locator('[data-edw-title]').fill('가상 실패 노트');
  await save(page);
  await expect(page.locator('body')).toContainText('노트는 저장했지만 속성을 저장하지 못했어요. 노트에서 다시 적어 주세요.');
  expect(f.rows.some(n => n.title === '가상 실패 노트')).toBe(true);
  expect(f.errors).toEqual([]);
});

test('저장하지 않고 닫은 속성 값은 다음 새 노트 창에 다시 채워진다(이 탭 메모리, 기기 저장 없음) (PC 1280)', async ({ page }) => {
  const f = await notePropsFixture(page, 1280, { defs: { 3: DEF() } });
  await openNew(page, U(3));
  await box(page).locator(`[data-np-in="${KIND}"]`).fill('쓰다 만 값'); await box(page).locator(`[data-np-in="${KIND}"]`).press('Enter');
  await page.keyboard.press('Escape');
  const leave = page.getByRole('button', { name: /저장하지 않고 닫기|닫기/ }).last();
  if (await win(page).count() && await leave.isVisible().catch(() => false)) await leave.click();
  await expect(win(page)).toHaveCount(0);
  await page.locator('[data-note-new]:visible').first().click();
  await expect(box(page).locator(`[data-np-in="${KIND}"]`)).toHaveValue('쓰다 만 값');
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => /prop|draft/i.test(k)).length + Object.keys(sessionStorage).filter(k => /prop/i.test(k)).length)).toBe(0);
  expect(f.posts.length).toBe(0);
  expect(f.errors).toEqual([]);
});
