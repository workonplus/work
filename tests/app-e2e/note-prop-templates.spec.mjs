import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs';
import { notePropsFixture, propsEditor as editor, openPropsEditor as openEditor, propsSettled as settled, U } from './helpers/note-props-fixture.mjs';
import { OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
// NTP-내틀(요청 4332번, 설계 docs/design/note-prop-templates.md 1절): 폴더 ⋯ [속성 칸…] 창의 [내 틀로 저장] → 이름, [틀로 시작 ▾]에 미리 넣은 틀 + 내 틀,
// 내 틀 이름 바꾸기·삭제. 틀은 복사해서 쓰므로 이미 만든 폴더 칸에 영향 없음. 운영자 작업공간(기능 답 full_app)만, 서버에 표가 없으면 단추 없이 지금처럼.
// 폰 412·PC 1280. 자료는 모두 가짜(네트워크 없음).
test.use({ hasTouch: true });
const FULL = [...OPERATOR_MENU_FEATURES, 'full_app'];
const NAME = 'p_name0001', HIGH = 'p_high0001', PLACE = 'p_place001';
const DEF = () => [{ id: NAME, name: '가상 산 이름', type: 'text' }, { id: HIGH, name: '높이', type: 'number', unit: 'm' },
  { id: PLACE, name: '자리', type: 'select', options: [{ id: 'o_opt00001', name: '가상 북쪽', color: 1 }, { id: 'o_opt00002', name: '가상 남쪽', color: 2 }] }, { id: 'p_gone0001', name: '지운 칸', type: 'text', removed: true }];
const SHAPE = [{ name: '가상 산 이름', type: 'text' }, { name: '높이', type: 'number', unit: 'm' }, { name: '자리', type: 'select', options: [['가상 북쪽', 1], ['가상 남쪽', 2]] }];
const ask = page => page.locator('.kptu-ask-field');
const askOk = page => page.locator('.kptu-ask-input button, .kptu-ask button').filter({ hasText: /^(저장|바꾸기)$/ }).last();
const closeEditor = async page => { await editor(page).locator('[data-np-ed-done]').click(); await expect(editor(page)).toHaveCount(0); };
const mine = page => editor(page).locator('[data-np-ed-mine]');

for (const width of [412, 1280]) {
  test(`[내 틀로 저장] → 이름 → 다른 폴더 [틀로 시작]에 내 틀, 이름 바꾸기·삭제는 이미 만든 폴더 칸에 영향 없음 (${width})`, async ({ page }) => {
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() }, features: FULL, templates: [] });
    await openEditor(page, U(3));
    await expect(mine(page)).toHaveCount(0); // 내 틀이 없으면 줄도 없다
    const saveBtn = editor(page).locator('[data-np-ed-tpl-save]');
    await expect(saveBtn).toHaveText('내 틀로 저장');
    await saveBtn.click();
    await expect(ask(page)).toBeVisible();
    await expect(ask(page)).toHaveValue('병 폴더'); // 기본값 = 폴더 이름
    await ask(page).fill('가상 산행');
    await ask(page).press('Enter');
    await expect.poll(() => f.tplRows.length).toBe(1);
    const post = f.tpl.find(t => t.method === 'POST');
    expect(Object.keys(post.body).sort()).toEqual(['name', 'props', 'workspace_id']);
    expect(post.body.name).toBe('가상 산행');
    expect(post.body.props).toEqual(SHAPE); // 칸 id·지운 칸은 담지 않는다
    await expect(mine(page).locator('summary')).toHaveText('내 틀 1');
    const myRow = editor(page).locator(`[data-np-ed-my="${f.tplRows[0].id}"]`);
    await expect(myRow.locator('.np-ed-saved')).toHaveText('저장됨 ✓');
    await expect(myRow.locator('[data-np-ed-my-name]')).toHaveValue('가상 산행');
    expect(f.rpc.length).toBe(0); // 폴더 칸 세트는 안 바뀜
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await closeEditor(page);
    // 칸 없는 갑 폴더: [틀로 시작 ▾] = 미리 넣은 틀 + 내 틀
    await openEditor(page, U(1));
    const pick = editor(page).locator('[data-np-ed-tpl]');
    await expect(pick.locator('optgroup')).toHaveCount(2);
    expect(await pick.locator('optgroup[label="내 틀"] option').allTextContents()).toEqual(['가상 산행']);
    expect((await pick.locator('optgroup[label="미리 넣은 틀"] option').allTextContents()).includes('식물')).toBe(true);
    await pick.selectOption({ label: '가상 산행' });
    await expect.poll(() => f.folders[0].props_def?.length).toBe(3);
    const copied = f.folders[0].props_def;
    expect(copied.map(p => [p.name, p.type, p.unit || ''])).toEqual([['가상 산 이름', 'text', ''], ['높이', 'number', 'm'], ['자리', 'select', '']]);
    expect(copied[2].options.map(o => o.name)).toEqual(['가상 북쪽', '가상 남쪽']);
    expect(copied.some(p => [NAME, HIGH, PLACE].includes(p.id))).toBe(false); // 새 칸 id(복사)
    await settled(page);
    // 내 틀 이름 바꾸기
    await mine(page).locator('summary').click();
    const nameIn = mine(page).locator('[data-np-ed-my-name]');
    await nameIn.fill('가상 등산'); await nameIn.press('Enter');
    await expect.poll(() => f.tplRows[0].name).toBe('가상 등산');
    await expect(editor(page).locator(`[data-np-ed-my="${f.tplRows[0].id}"] .np-ed-saved`)).toHaveText('저장됨 ✓');
    await expect(mine(page)).toHaveAttribute('open', ''); // 다시 그려도 펼친 채
    await settled(page);
    // 삭제 → 알림 + 되돌리기
    const before = { one: JSON.stringify(f.folders[0].props_def), three: JSON.stringify(f.folders[2].props_def), rpc: f.rpc.length };
    await mine(page).locator('[data-np-ed-my-remove]').click();
    await expect.poll(() => f.tplRows.length).toBe(0);
    await expect(mine(page)).toHaveCount(0);
    await expect(page.locator('body')).toContainText('내 틀을 삭제했어요');
    // 틀을 바꾸고 지워도 이미 만든 폴더 칸은 그대로(서버 저장 요청도 없음)
    expect(JSON.stringify(f.folders[0].props_def)).toBe(before.one);
    expect(JSON.stringify(f.folders[2].props_def)).toBe(before.three);
    expect(f.rpc.length).toBe(before.rpc);
    await page.getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => f.tplRows.map(t => t.name)).toEqual(['가상 등산']);
    await expect(mine(page).locator('summary')).toHaveText('내 틀 1');
    expect(await page.evaluate(() => Object.keys(localStorage).filter(k => /templ|틀/i.test(k)).length)).toBe(0); // 기기 저장 없음
    expect(f.errors).toEqual([]);
  });
}

test('같은 이름으로 다시 저장하면 한 번 묻고 그 틀을 지금 칸으로 바꾼다 · 이름 겹치게 바꾸면 그 줄에 표시 (PC 1280)', async ({ page }) => {
  const f = await notePropsFixture(page, 1280, { defs: { 3: DEF() }, features: FULL, templates: [{ id: U(801), name: '가상 산행', props: [{ name: '옛 칸', type: 'text' }] }, { id: U(802), name: '가상 독서', props: [{ name: '지은이', type: 'text' }] }] });
  await openEditor(page, U(3));
  await expect(mine(page).locator('summary')).toHaveText('내 틀 2');
  await editor(page).locator('[data-np-ed-tpl-save]').click();
  await ask(page).fill('가상 산행'); await ask(page).press('Enter');
  await expect(page.locator('body')).toContainText("'가상 산행' 틀이 이미 있어요. 지금 칸으로 바꿀까요?");
  await page.getByRole('button', { name: '바꾸기', exact: true }).click();
  await expect.poll(() => f.tplRows.find(t => t.id === U(801)).props).toEqual(SHAPE);
  expect(f.tpl.filter(t => t.method === 'POST').length).toBe(0);
  expect(f.tpl.find(t => t.method === 'PATCH')).toMatchObject({ id: U(801), body: { props: SHAPE } });
  await settled(page);
  // 이름을 다른 틀과 같게 → 서버 거절 → 그 줄에 표시, 이름은 앞 이름으로
  const nameIn = editor(page).locator(`[data-np-ed-my-name="${U(802)}"]`);
  await nameIn.fill('가상 산행'); await nameIn.press('Enter');
  const row = editor(page).locator(`[data-np-ed-my="${U(802)}"]`);
  await expect(row).toHaveClass(/is-failed/);
  await expect(row.locator('.np-ed-why')).toHaveText('같은 이름의 틀이 있어요.');
  await expect(editor(page).locator(`[data-np-ed-my-name="${U(802)}"]`)).toHaveValue('가상 독서');
  expect(f.tplRows.find(t => t.id === U(802)).name).toBe('가상 독서');
  expect(f.errors).toEqual([]);
});

for (const width of [412, 1280]) {
  test(`운영자 작업공간이 아니면 내 틀 단추·줄이 없고 서버에 묻지도 않는다 — 미리 넣은 틀은 지금처럼 (${width})`, async ({ page }) => {
    asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() }, templates: [{ id: U(801), name: '보이면 안 되는 틀', props: [{ name: '칸', type: 'text' }] }] });
    await openEditor(page, U(3));
    await expect(editor(page).locator('[data-np-ed-tpl-save], [data-np-ed-mine]')).toHaveCount(0);
    await closeEditor(page);
    await openEditor(page, U(1));
    const pick = editor(page).locator('[data-np-ed-tpl]');
    await expect(pick.locator('optgroup')).toHaveCount(0);
    await expect(editor(page)).not.toContainText('보이면 안 되는 틀');
    await pick.selectOption({ label: '식물' });
    await expect.poll(() => f.folders[0].props_def?.length).toBe(6);
    expect(f.tpl.length).toBe(0); // 표에 요청 0건
    expect(f.errors).toEqual([]);
  });

  test(`서버에 내 틀 표가 아직 없으면(DB 적용 전) 단추 없이 지금처럼 돌고 오류 창이 없다 (${width})`, async ({ page }) => {
    const f = await notePropsFixture(page, width, { defs: { 3: DEF() }, features: FULL, templates: null });
    await openEditor(page, U(3));
    await expect(editor(page).locator('[data-np-ed-tpl-save], [data-np-ed-mine]')).toHaveCount(0);
    await expect(page.locator('#kptuNotice, .kptu-notice')).toHaveCount(0); // 알림·오류 창 없음
    const nameIn = editor(page).locator(`[data-np-ed-name="${NAME}"]`);
    await nameIn.fill('가상 봉우리'); await nameIn.press('Enter'); // 속성 칸 고치기는 그대로
    await expect.poll(() => f.folders[2].props_def[0].name).toBe('가상 봉우리');
    await closeEditor(page);
    await openEditor(page, U(1));
    await editor(page).locator('[data-np-ed-tpl]').selectOption({ label: '식물' });
    await expect.poll(() => f.folders[0].props_def?.length).toBe(6);
    expect(f.tpl.every(t => t.method === 'GET')).toBe(true); // 읽기만(창을 열 때 한 번씩)
    expect(f.tpl.length).toBe(2);
    expect(f.errors).toEqual([]);
  });
}

test('내 틀 저장이 실패하면 알림 한 줄, 창은 그대로 (폰 412)', async ({ page }) => {
  const f = await notePropsFixture(page, 412, { defs: { 3: DEF() }, features: FULL, templates: [], tplFail: method => method === 'POST' });
  await openEditor(page, U(3));
  await editor(page).locator('[data-np-ed-tpl-save]').click();
  await ask(page).fill('가상 산행'); await ask(page).press('Enter');
  await expect(page.locator('body')).toContainText('내 틀을 저장하지 못했어요. 다시 해 주세요.');
  await expect(editor(page)).toBeVisible();
  await expect(mine(page)).toHaveCount(0);
  expect(f.tplRows.length).toBe(0);
  expect(f.errors).toEqual([]);
});
