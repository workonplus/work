import { test, expect } from '@playwright/test';
import { notePropsFixture, propsEditor as editor, openPropsEditor as openEditor, propsSettled as settled, U } from './helpers/note-props-fixture.mjs';
// NPSHEET ①안(요청 4327번, 사용자 결정 2026-12-13, 설계 docs/design/note-props-sheet.md 5·6·9절 N1~N4): 폴더 ⋯ [속성 칸…] 창.
// N1 고칠 때마다 저장 + 그 줄 '저장됨 ✓' 잠깐 · N2 실패하면 값 되돌림 + 그 줄 빨간 표시·사유(다음 저장이 성공하면 지움)
// N3 머리 줄 [완료](스크롤해도 보임, 고치던 칸은 저장부터) · N4 새로 생긴 이름 칸은 기본 이름이 통째로 골라진 채 열려 치는 글이 대신함.
// 폰 412(아래 판)·PC 1280(떠 있는 창). 자료는 모두 가짜.
test.use({ hasTouch: true });
const NAME = 'p_name0001', PLACE = 'p_place001', O1 = 'o_opt00001', O2 = 'o_opt00002';
const DEF = () => [{ id: NAME, name: '가상 이름', type: 'text' }, { id: PLACE, name: '자리', type: 'select', options: [{ id: O1, name: '거실', color: 1 }, { id: O2, name: '베란다', color: 2 }] }];
const row = (page, id) => editor(page).locator(`[data-np-ed-row="${id}"]`);
const saved = page => editor(page).locator('.np-ed-saved');
const selection = input => input.evaluate(el => [el.selectionStart, el.selectionEnd, el.value.length]);

for (const width of [412, 1280]) {
  test(`N1 이름을 고치면 바로 저장되고 그 줄에 '저장됨 ✓'가 잠깐 뜬다 (${width})`, async ({ page }) => {
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() } });
    await openEditor(page, U(3));
    const nameIn = editor(page).locator(`[data-np-ed-name="${NAME}"]`);
    const widthBefore = (await nameIn.boundingBox()).width;
    await nameIn.fill('가상 풀'); await nameIn.press('Enter');
    await expect.poll(() => f.rpc.length).toBe(1);
    expect(f.folders[2].props_def[0].name).toBe('가상 풀');
    await expect(row(page, NAME).locator('.np-ed-saved')).toHaveText('저장됨 ✓');
    await expect(saved(page)).toHaveCount(1);
    expect((await editor(page).locator(`[data-np-ed-name="${NAME}"]`).boundingBox()).width).toBeCloseTo(widthBefore, 0); // 겹쳐 떠서 이름 칸이 줄지 않는다
    await expect(editor(page).locator('[data-np-ed-live]')).toHaveText('저장했어요');
    await expect(saved(page)).toHaveCount(0, { timeout: 4000 }); // 1.5초 뒤 사라짐
    // 항목 이름을 고치면 그 항목 줄에
    const optIn = editor(page).locator(`[data-np-ed-opt-name="${PLACE}:${O2}"]`);
    await optIn.fill('창가'); await optIn.press('Enter');
    await expect(editor(page).locator(`[data-np-ed-opt="${PLACE}:${O2}"] .np-ed-saved`)).toHaveText('저장됨 ✓');
    expect(f.folders[2].props_def[1].options[1].name).toBe('창가');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(f.errors).toEqual([]);
  });

  test(`N2 저장이 거절되면 값은 되돌아가고 그 줄에 빨간 표시·사유, 다음 저장이 성공하면 지워진다 (${width})`, async ({ page }) => {
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() }, rpcFail: (_, n) => n === 1 });
    await openEditor(page, U(3));
    const nameIn = () => editor(page).locator(`[data-np-ed-name="${NAME}"]`);
    await nameIn().fill('거절될 이름'); await nameIn().press('Enter');
    await expect(row(page, NAME)).toHaveClass(/is-failed/);
    await expect(nameIn()).toHaveValue('가상 이름'); // 앞 값으로
    await expect(row(page, NAME).locator('.np-ed-saved')).toHaveText('저장 못 함');
    await expect(row(page, NAME).locator('.np-ed-why')).toHaveText('속성 칸을 저장하지 못했어요.'); // 서버 코드 글자(영문)는 보이지 않는다
    await expect(row(page, NAME).locator('.np-ed-why')).toBeInViewport();
    await expect(page.locator('#kptuNotice, .kptu-notice').filter({ hasText: '저장' })).toHaveCount(0); // 따로 뜨는 알림 없음(그 줄에 이미 보임)
    expect(f.folders[2].props_def[0].name).toBe('가상 이름');
    await page.waitForTimeout(1800); await expect(row(page, NAME)).toHaveClass(/is-failed/); // 실패 표시는 저절로 사라지지 않는다
    await nameIn().fill('가상 풀'); await nameIn().press('Enter');
    await expect(row(page, NAME).locator('.np-ed-saved')).toHaveText('저장됨 ✓');
    await expect(editor(page).locator('.is-failed, .np-ed-why')).toHaveCount(0);
    expect(f.folders[2].props_def[0].name).toBe('가상 풀');
    // 규칙에 안 맞는 값(빈 이름)도 그 줄에: 저장 요청 없이 되돌림
    const before = f.rpc.length;
    await nameIn().fill('   '); await nameIn().press('Enter');
    await expect(row(page, NAME)).toHaveClass(/is-failed/);
    await expect(nameIn()).toHaveValue('가상 풀');
    expect(f.rpc.length).toBe(before);
    expect(f.errors).toEqual([]);
  });

  test(`N3 머리 줄 [완료]: 끝까지 밀어도 보이고, 누르면 닫히며 고치던 칸은 저장부터 (${width})`, async ({ page }) => {
    const many = DEF(); many[1].options = Array.from({ length: 24 }, (_, i) => ({ id: 'o_many' + String(i).padStart(4, '0'), name: '자리 ' + (i + 1), color: (i % 8) + 1 }));
    const f = await notePropsFixture(page, width, { defs: { 3: many }, height: 640 });
    await openEditor(page, U(3));
    const done = editor(page).locator('[data-np-ed-done]');
    await expect(done).toHaveText('완료'); await expect(done).toBeInViewport();
    await editor(page).evaluate(el => { el.scrollTop = el.scrollHeight; });
    expect(await editor(page).evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await expect(done).toBeInViewport({ ratio: 1 });
    // 맨 위에 가려지는 것 없이 눌린다(머리 줄이 스크롤된 줄 위에 있다)
    expect(await done.evaluate(el => { const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit === el || el.contains(hit); })).toBe(true);
    // 이름 칸에 친 채(칸을 떠나지 않고) [완료] → 그 값 저장 뒤 닫힘
    await editor(page).evaluate(el => { el.scrollTop = 0; });
    const nameIn = editor(page).locator(`[data-np-ed-name="${NAME}"]`);
    await nameIn.click(); await nameIn.fill('친 채로 완료');
    await done.click();
    await expect(editor(page)).toHaveCount(0);
    await expect.poll(() => f.folders[2].props_def[0].name).toBe('친 채로 완료');
    expect(f.rpc.length).toBe(1);
    expect(f.errors).toEqual([]);
  });

  test(`N3 [완료]로 떠나며 한 저장이 거절되면 닫지 않고 그 줄에 표시, 다시 [완료]는 닫는다 (${width})`, async ({ page }) => {
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() }, rpcFail: () => true });
    await openEditor(page, U(3));
    const nameIn = editor(page).locator(`[data-np-ed-name="${NAME}"]`);
    await nameIn.click(); await nameIn.fill('거절될 이름');
    await editor(page).locator('[data-np-ed-done]').click();
    await expect(row(page, NAME)).toHaveClass(/is-failed/);
    await expect(editor(page)).toBeVisible();
    await editor(page).locator('[data-np-ed-done]').click();
    await expect(editor(page)).toHaveCount(0);
    expect(f.folders[2].props_def[0].name).toBe('가상 이름');
    expect(f.errors).toEqual([]);
  });

  test(`N4 [+ 항목]·[+ 속성]으로 생긴 이름 칸은 기본 이름이 통째로 골라져, 누르고 치면 그 글이 대신한다 (${width})`, async ({ page }) => {
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() } });
    await openEditor(page, U(3));
    await editor(page).locator(`[data-np-ed-opt-add="${PLACE}"]`).click();
    await expect.poll(() => f.folders[2].props_def[1].options.length).toBe(3);
    await settled(page);
    const oid = f.folders[2].props_def[1].options[2].id;
    const optIn = editor(page).locator(`[data-np-ed-opt-name="${PLACE}:${oid}"]`);
    await expect(optIn).toHaveValue('항목 3'); await expect(optIn).toBeFocused();
    await expect(optIn).toHaveAttribute('data-fresh-name', '');
    expect(await selection(optIn)).toEqual([0, 4, 4]);
    // 사용자가 그 칸을 다시 누른다(폰 = 손가락, PC = 마우스): 커서만 찍히지 않고 고름이 유지된다
    if (width < 900) await optIn.tap(); else await optIn.click();
    expect(await selection(optIn)).toEqual([0, 4, 4]);
    await page.keyboard.type('가상장소');
    await expect(optIn).toHaveValue('가상장소'); // '항목 3가상장소'가 아님
    await expect(optIn).not.toHaveAttribute('data-fresh-name', /.*/); // 첫 입력 뒤에는 보통 칸
    await page.keyboard.press('Enter');
    await expect.poll(() => f.folders[2].props_def[1].options[2].name).toBe('가상장소');
    await settled(page);
    // [+ 속성] 글 → '글'이 골라진 채
    await editor(page).locator('[data-np-ed-add="text"]').click();
    await expect.poll(() => f.folders[2].props_def.length).toBe(3);
    await settled(page);
    const pid = f.folders[2].props_def[2].id, propIn = editor(page).locator(`[data-np-ed-name="${pid}"]`);
    await expect(propIn).toBeFocused();
    expect(await selection(propIn)).toEqual([0, 1, 1]);
    if (width < 900) await propIn.tap(); else await propIn.click();
    await page.keyboard.type('들인 곳'); await page.keyboard.press('Enter');
    await expect.poll(() => f.folders[2].props_def[2].name).toBe('들인 곳');
    await settled(page);
    // 비우고 떠나면 기본 이름 그대로 · 저장 없음
    await editor(page).locator('[data-np-ed-add="number"]').click();
    await expect.poll(() => f.folders[2].props_def.length).toBe(4);
    await settled(page);
    const nid = f.folders[2].props_def[3].id, numIn = editor(page).locator(`[data-np-ed-name="${nid}"]`), before = f.rpc.length;
    await expect(numIn).toBeFocused();
    await page.keyboard.press('Backspace'); await expect(numIn).toHaveValue('');
    await page.keyboard.press('Enter');
    await expect(numIn).toHaveValue('숫자');
    await expect(editor(page).locator('.is-failed')).toHaveCount(0);
    expect(f.rpc.length).toBe(before);
    // 전부터 있던 이름 칸은 보통 칸(누르면 커서만)
    await expect(editor(page).locator(`[data-np-ed-name="${NAME}"]`)).not.toHaveAttribute('data-fresh-name', /.*/);
    expect(f.errors).toEqual([]);
  });
}

test('칸을 삭제하면 알림 한 줄, 되살리면 그 줄에 저장됨 ✓ (폰 412)', async ({ page }) => {
  const f = await notePropsFixture(page, 412, { defs: { 3: DEF() } });
  await openEditor(page, U(3));
  await editor(page).locator(`[data-np-ed-remove="${NAME}"]`).click();
  await expect.poll(() => f.folders[2].props_def[0].removed).toBe(true);
  await expect(page.locator('body')).toContainText('칸을 삭제했어요');
  await settled(page);
  await editor(page).locator('.np-ed-gone > summary').click();
  await editor(page).locator(`[data-np-ed-restore="${NAME}"]`).click();
  await expect(row(page, NAME).locator('.np-ed-saved')).toHaveText('저장됨 ✓');
  expect(f.errors).toEqual([]);
});
