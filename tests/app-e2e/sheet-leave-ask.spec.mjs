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
test('새 식물 412: 저장하면 묻지 않고 닫힌다', async ({page}) => {
  await page.setViewportSize({width: 412, height: 860});
  const S = SCREENS['새 식물'], plus = await S.open(page), sheet = page.locator(S.sheet);
  await plus.click(); await sheet.locator(S.field).fill('가상 새 식물'); await sheet.locator('[data-ls-save]').click();
  await expect(sheet).toHaveCount(0); await expect(ask(page)).toHaveCount(0);
  await expect(page.locator('#plantsView .lw-t').filter({hasText: '가상 새 식물'})).toBeVisible();
});
