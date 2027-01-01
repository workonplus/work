import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {plantsServer, garden, plants} from './helpers/plants-server.mjs';
import {wardrobeServer, closet, clothes, U, PNG} from './helpers/wardrobe-server.mjs';
import {repeatServer, repeatTrack} from './helpers/repeat-server.mjs';

// 요청 5553번 '자료 잃음': 새로 쓰는 아래 판(새 식물·새 옷·새 습관)에서 쓰다 뒤로가기·✕·바깥 누르기·Esc로 닫으면 먼저 묻는다.
// 전에는 묻지 않고 닫혀 쓴 것이 사라졌다. [머물기] = 쓰던 것 그대로, [닫기] = 닫힘. 쓴 것이 없으면 묻지 않는다. 서버는 흉내, 이름은 지어낸 것.
test.use({hasTouch: true});
const ask = page => page.locator('.kptu-ask-text');
const answer = (page, name) => page.locator('.kptu-ask').getByRole('button', {name, exact: true}).click();
const back = page => page.evaluate(() => history.back());
const spot = page => page.evaluate(() => ({view: window.KPTURouter.current, at: navigation.currentEntry.index}));
const SCREENS = {
  '새 식물': {sheet: '#lifePlantSheet', field: '[data-ls-name]', x: '[data-ls-close]', photo: '[data-ls-file="file"]', open: async page => { const s = plantsServer(page, {folders: garden(), notes: plants()}); await openHome(page, {menuLayout: null, query: '?view=plants', beforeLoad: s.install}); return page.locator('#plantsView [data-lw-new]'); }},
  '새 옷': {sheet: '#lifeClothSheet', field: '[data-ls-name]', x: '[data-ls-close]', photo: '[data-ls-file="file"]', open: async page => { const s = wardrobeServer(page, {folders: closet(), notes: clothes()}); await openHome(page, {menuLayout: null, query: '?view=wardrobe&cloth=all', beforeLoad: s.install}); return page.locator('#wardrobeView [data-lw-new]'); }},
  '새 습관': {sheet: '#repeatSheet', field: '[data-repeat-name]', open: async page => { const s = repeatServer(page, {tracks: []}); await openHome(page, {repeatLine: true, beforeLoad: s.install}); return page.locator('#journalRoot [data-repeat-new]'); }},
};
for (const [name, S] of Object.entries(SCREENS)) for (const width of [412, 690]) test(`${name} ${width}: 쓰던 것이 있으면 뒤로가기가 묻고, [머물기]면 그대로 [닫기]면 닫힌다`, async ({page}) => {
  await page.setViewportSize({width, height: 800});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const plus = await S.open(page), sheet = page.locator(S.sheet), field = sheet.locator(S.field);
  await expect(plus).toBeVisible(); const was = await spot(page);
  // 쓴 것이 없으면 묻지 않는다.
  await plus.click(); await expect(field).toBeVisible(); await back(page);
  await expect(sheet).toHaveCount(0); await expect(ask(page)).toHaveCount(0); expect(await spot(page)).toEqual(was);
  await plus.click(); await field.fill('가상 이름');
  for (let i = 0; i < 2; i++) { // 머문 뒤에도 또 묻는다
    await back(page); await expect(ask(page)).toHaveText('쓰던 내용을 저장하지 않고 닫을까요?');
    await answer(page, '머물기'); await expect(ask(page)).toHaveCount(0); await expect(field).toHaveValue('가상 이름');
  }
  // 물음이 떠 있을 때의 뒤로가기는 물음만 닫는다.
  await back(page); await expect(ask(page)).toBeVisible(); await back(page);
  await expect(ask(page)).toHaveCount(0); await expect(field).toHaveValue('가상 이름');
  // Esc·바깥 누르기도 같은 물음. 물음을 닫는 바깥 누름이 판까지 닫거나 또 묻지 않는다.
  await field.press('Escape'); await expect(ask(page)).toBeVisible(); await answer(page, '머물기'); await expect(ask(page)).toHaveCount(0);
  await page.mouse.click(10, 20); await expect(ask(page)).toBeVisible();
  await page.mouse.click(10, 20); await expect(ask(page)).toHaveCount(0); await expect(field).toHaveValue('가상 이름');
  if (S.x) { await sheet.locator(S.x).click(); await expect(ask(page)).toBeVisible(); await answer(page, '머물기'); await expect(ask(page)).toHaveCount(0); }
  await back(page); await answer(page, '닫기');
  await expect(sheet).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
  await expect.poll(() => spot(page)).toEqual(was);
  expect(errors).toEqual([]);
});
for (const name of ['새 식물', '새 옷']) test(`${name} 412: 이름 없이 사진만 골랐어도 묻는다`, async ({page}) => {
  await page.setViewportSize({width: 412, height: 860});
  const S = SCREENS[name], plus = await S.open(page), sheet = page.locator(S.sheet);
  await plus.click(); await sheet.locator(S.photo).setInputFiles({name: 'a.png', mimeType: 'image/png', buffer: PNG});
  await expect(sheet.locator('[data-ls-pic] img')).toBeVisible();
  await back(page); await expect(ask(page)).toBeVisible(); await answer(page, '머물기');
  await expect(sheet.locator('[data-ls-pic] img')).toBeVisible();
});
test('새 습관 1280: 창 바깥을 눌러도 쓰던 이름이 있으면 묻는다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await (await SCREENS['새 습관'].open(page)).click();
  const panel = page.locator('#repeatPanel'), field = panel.locator('[data-repeat-name]');
  await field.fill('가상 이름'); await page.mouse.click(1270, 890);
  await expect(ask(page)).toBeVisible(); await answer(page, '머물기'); await expect(field).toHaveValue('가상 이름');
  await page.mouse.click(1270, 890); await answer(page, '닫기'); await expect(panel).toHaveCount(0);
});
test('새 습관 1280: 왼쪽 메뉴·뒤로가기로 떠나려 하면 화면이 바뀌기 전에 묻고, [나가기]면 창도 닫힌다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  const plus = await SCREENS['새 습관'].open(page), panel = page.locator('#repeatPanel'), field = panel.locator('[data-repeat-name]');
  const view = () => page.evaluate(() => window.KPTURouter.current), menu = page.locator('#appView > .app-nav [data-view="calendar"]').first();
  const leaving = async () => { await expect(ask(page)).toHaveText('쓰던 내용을 저장하지 않고 나갈까요?'); await expect(ask(page)).toHaveCount(1); expect(await view()).toBe('home'); };
  // 쓴 것이 없으면 묻지 않고 옮기고 창도 닫힌다.
  await plus.click(); await expect(field).toBeVisible(); await menu.click();
  await expect.poll(view).toBe('calendar'); await expect(panel).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
  await expect.poll(() => page.url()).toContain('view=calendar'); // 앞 화면의 기록 칸이 선 뒤 홈으로
  await page.evaluate(() => window.KPTURouter.go('home', {source: 'delegated'})); await expect.poll(view).toBe('home');
  await plus.click(); await field.fill('가상 이름');
  for (const go of [() => menu.click(), () => back(page)]) {
    await go(); await leaving(); await answer(page, '머물기'); await expect(ask(page)).toHaveCount(0);
    expect(await view()).toBe('home'); await expect(field).toHaveValue('가상 이름');
  }
  await back(page); await leaving(); await answer(page, '나가기');
  await expect.poll(view).toBe('calendar'); await expect(panel).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
});
test('새 식물 412: 저장하면 묻지 않고 닫힌다', async ({page}) => {
  await page.setViewportSize({width: 412, height: 860});
  const S = SCREENS['새 식물'], plus = await S.open(page), sheet = page.locator(S.sheet);
  await plus.click(); await sheet.locator(S.field).fill('가상 새 식물'); await sheet.locator('[data-ls-save]').click();
  await expect(sheet).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
  await expect(page.locator('#plantsView .lw-t').filter({hasText: '가상 새 식물'})).toBeVisible();
});
// 습관 [수정](설정): 홈 습관 판(폰·폴드)·창(PC)과 생활 › 습관 화면. 고친 것이 있으면 뒤로가기·‹·바깥·Esc가 묻고, [취소]는 묻지 않는다.
async function openEdit(page, width) {
  await page.setViewportSize({width, height: 860});
  const s = repeatServer(page, {tracks: [repeatTrack('t1', '가상 습관', {fields: {number_unit: '쪽', goal: {num: 30}}})]});
  await openHome(page, {repeatLine: true, beforeLoad: s.install});
  await page.locator('#journalRoot [data-repeat-open]').click();
  const sheet = page.locator(width < 1100 ? '#repeatSheet' : '#repeatPanel'), name = sheet.locator('[data-hv-f="name"]');
  const card = sheet.locator('[data-repeat-card="t1"]'), pen = sheet.locator('[data-repeat-edit="t1"]');
  const edit = async () => { await pen.click(); await expect(name).toBeVisible(); }, pick = async () => { await card.click(); await edit(); };
  return {s, sheet, name, edit, pick};
}
for (const width of [412, 690, 1280]) test(`습관 수정 ${width}: 고친 것이 있으면 닫기 전에 묻고, 없으면 그냥 닫힌다`, async ({page}) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const {sheet, name, edit, pick} = await openEdit(page, width), head = sheet.locator('.hv-detail-head [data-hv-ed-cancel]'), out = width < 1100 ? [10, 10] : [1270, 850];
  const stay = async () => { await expect(ask(page)).toHaveText('쓰던 내용을 저장하지 않고 닫을까요?'); await answer(page, '머물기'); await expect(ask(page)).toHaveCount(0); await expect(name).toHaveValue('가상 새 이름'); };
  // 그대로면 묻지 않는다(같은 숫자를 다시 적은 것도 그대로다).
  await pick(); await sheet.locator('[data-hv-f="goal"]').fill('30'); await head.click(); await expect(name).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
  await edit(); await back(page); await expect(name).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
  await pick(); await name.fill('가상 새 이름');
  for (const leave of [() => back(page), () => back(page), () => head.click(), () => page.mouse.click(...out), () => name.press('Escape')]) { await leave(); await stay(); }
  // 물음이 떠 있을 때의 뒤로가기는 물음만 닫는다.
  await back(page); await expect(ask(page)).toBeVisible(); await back(page); await expect(ask(page)).toHaveCount(0); await expect(name).toHaveValue('가상 새 이름');
  // 뒤로가기 → [닫기] = 카드 목록, ‹ → [닫기] = 그 습관, 바깥 → [닫기] = 판까지. [취소]는 묻지 않는다.
  await back(page); await answer(page, '닫기'); await expect(sheet.locator('[data-repeat-card="t1"]')).toBeVisible(); await expect(name).toHaveCount(0);
  await pick(); await expect(name).toHaveValue('가상 습관'); await name.fill('가상 새 이름'); await head.click(); await answer(page, '닫기'); await expect(sheet.locator('[data-repeat-edit="t1"]')).toBeVisible();
  await edit(); await name.fill('가상 새 이름'); await sheet.locator('.hv-ed-foot [data-hv-ed-cancel]').click(); await expect(name).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
  await edit(); await name.fill('가상 새 이름'); await page.mouse.click(...out); await answer(page, '닫기'); await expect(sheet).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home'); expect(errors).toEqual([]);
});
test('습관 수정 412: 저장하면 묻지 않고 그 습관으로 돌아간다', async ({page}) => {
  const {sheet, name, pick} = await openEdit(page, 412);
  await pick(); await name.fill('가상 새 이름'); await sheet.locator('[data-hv-ed-save]').click();
  await expect(name).toHaveCount(0); await expect(ask(page)).toHaveCount(0); await expect(sheet.locator('[data-repeat-item="t1"]')).toContainText('가상 새 이름');
  await back(page); await expect(sheet.locator('[data-repeat-card="t1"]')).toBeVisible(); await expect(ask(page)).toHaveCount(0);
});
for (const width of [690, 1280]) test(`생활 › 습관 ${width}: [수정]에서 고치다 뒤로가면 묻고, 다른 화면에 다녀와도 쓰던 것이 남는다`, async ({page}) => {
  await page.setViewportSize({width, height: 860});
  const s = repeatServer(page, {tracks: [repeatTrack('t1', '가상 습관')]});
  await openHome(page, {menuLayout: null, query: '?view=habits', beforeLoad: s.install});
  const root = page.locator('#habitsView'), name = root.locator('[data-hv-f="name"]');
  await root.locator('[data-repeat-card="t1"]').click(); await root.locator('[data-repeat-edit="t1"]').click(); await name.fill('가상 새 이름');
  await back(page); await expect(ask(page)).toBeVisible(); await answer(page, '머물기'); await expect(name).toHaveValue('가상 새 이름');
  await page.evaluate(() => window.KPTURouter.go('home', {source: 'delegated'})); await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('home');
  await page.evaluate(() => window.KPTURouter.go('habits', {source: 'delegated'})); await expect(name).toHaveValue('가상 새 이름');
  await root.locator('.hv-detail-head [data-hv-ed-cancel]').click(); await answer(page, '닫기'); await expect(name).toHaveCount(0);
});
