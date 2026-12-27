import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer } from './helpers/plants-server.mjs';
import { wardrobeServer, closet, clothes, folder, note, U } from './helpers/wardrobe-server.mjs';

// 생활 › 식물·옷장: 목록을 다시 읽는 사이 삭제하거나 넣으면, 늦게 온 옛 답이 화면을 덮지 않는다(공용 길 life-list.mjs writing · quick-act-core.mjs freshRead). 가짜 서버·가짜 이름만.
const box = (page, name) => page.locator(`#${name}View`);
const cards = (page, name) => box(page, name).locator('[data-lw-card]');
const titles = (page, name) => cards(page, name).locator('.lw-t');
const notice = page => page.locator('.kptu-notice-text');
const gate = () => { let open; const wait = new Promise(r => { open = r; }); return { wait, open }; };
const at = (page, name) => expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe(name);
// 화면이 먼저 보낸 읽기가 답을 받을 만큼: 같은 서버에 차례로 세 번 물은 뒤 화면이 그린 다음까지.
const asked = page => page.evaluate(async () => { for (let i = 0; i < 3; i++) await window.KPTURuntime.api('/rest/v1/app_note_folders?select=id', { singleFlight: false }); });
const drawn = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

async function open(page, name, query, server = {}) {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = (name === 'plants' ? plantsServer : wardrobeServer)(page, server);
  await openHome(page, { menuLayout: null, query, beforeLoad: srv.install });
  await at(page, name); await expect(cards(page, name).first()).toBeVisible();
  return { ...srv, errors };
}
// 다른 화면에 다녀와 목록을 다시 읽게 한다.
async function again(page, name, tab = name === 'wardrobe' ? 'cloth' : '') {
  await page.evaluate(() => window.KPTURouter.go('habits')); await at(page, 'habits');
  await page.evaluate(v => window.KPTURouter.go(v), name); await at(page, name);
  if (tab) await box(page, name).locator(`[data-lw-tab="${tab}"]`).click(); // 옷장은 다시 들어오면 [코디]부터 보인다
}
// 다시 읽기가 답을 기다리는 채로 만든다. 돌려준 함수를 부르면 옛 줄로 된 답이 오고, 화면이 그린 뒤까지 기다린다.
async function lateRead(page, name, hold, tab) {
  const g = gate(); hold.late = g.wait; await again(page, name, tab); await expect.poll(() => hold.reading).toBeGreaterThan(0);
  return async () => { hold.late = null; g.open(); await expect.poll(() => hold.reading).toBe(0); await asked(page); await drawn(page); };
}
async function drop(page, name, n) {
  await cards(page, name).locator(`[data-lw-open="${U(n)}"]`).click({ modifiers: ['Control'] }); await box(page, name).locator('[data-lw-pick-delete]').click();
}
async function addCloth(page, title) {
  await box(page, 'wardrobe').locator('[data-lw-new]').click(); const sheet = page.locator('#lifeClothSheet');
  await sheet.locator('[data-ls-name]').fill(title); await sheet.locator('[data-ls-save]').click(); await expect(sheet).toHaveCount(0);
}
const CLOSET = '?view=wardrobe&cloth=all';

for (const [name, query, n, left] of [['plants', '?view=plants', 202, ['가상 몬스테라', '가상 선인장']], ['wardrobe', CLOSET, 101, ['가상 남색 셔츠', '가상 면바지']]]) test.describe(name, () => {
  test('다시 읽는 사이 삭제한 줄은 늦게 온 옛 답에 되살아나지 않는다', async ({ page }) => {
    const { s, errors } = await open(page, name, query), answer = await lateRead(page, name, s);
    await drop(page, name, n); await expect.poll(() => s.trash.length).toBe(1); await expect(page.locator('body')).toContainText('휴지통으로 옮겼어요');
    await expect(titles(page, name)).toHaveText(left); await answer();
    await expect(titles(page, name)).toHaveText(left); expect(errors).toEqual([]);
  });

  test('삭제가 서버에 닿기 전에 다시 읽어도 되살아나지 않는다', async ({ page }) => {
    const { s, errors } = await open(page, name, query), g = gate(); s.dropHold = g.wait;
    await drop(page, name, n); await expect(titles(page, name)).toHaveText(left);
    await again(page, name); await asked(page); await drawn(page); // 삭제를 기다리지 않고 읽는 화면이면 이 사이 옛 답이 온다
    await expect(titles(page, name)).toHaveText(left);
    g.open(); await expect.poll(() => s.trash.length).toBe(1); await asked(page); await drawn(page);
    await expect(titles(page, name)).toHaveText(left); expect(errors).toEqual([]);
  });
});

test('식물: 목록은 왔고 기록 요약을 기다리는 사이 삭제해도 되살아나지 않는다', async ({ page }) => {
  const { s, t, errors } = await open(page, 'plants', '?view=plants'), answer = await lateRead(page, 'plants', t);
  await drop(page, 'plants', 202); await expect.poll(() => s.trash.length).toBe(1); await answer();
  await expect(titles(page, 'plants')).toHaveText(['가상 몬스테라', '가상 선인장']); expect(errors).toEqual([]);
});

test('옷장: 다시 읽는 사이 넣은 새 옷이 늦게 온 옛 답에 사라지지 않는다', async ({ page }) => {
  const { s, errors } = await open(page, 'wardrobe', CLOSET), answer = await lateRead(page, 'wardrobe', s);
  await addCloth(page, '가상 코트'); await expect(cards(page, 'wardrobe')).toHaveCount(4); await answer();
  await expect(titles(page, 'wardrobe').first()).toHaveText('가상 코트'); await expect(cards(page, 'wardrobe')).toHaveCount(4); expect(errors).toEqual([]);
});

test('옷장: 다시 읽는 사이 저장한 코디가 늦게 온 옛 답에 사라지지 않는다', async ({ page }) => {
  const more = [note(U(106), '가상 코트', U(6)), note(U(107), '가상 운동화', U(7))];
  const { s, errors } = await open(page, 'wardrobe', '?view=wardrobe', { folders: [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))], notes: [...clothes(), ...more] }), answer = await lateRead(page, 'wardrobe', s, 'outfit');
  await expect(cards(page, 'wardrobe')).toHaveCount(1); await box(page, 'wardrobe').locator('[data-lo-save]').click(); await expect(cards(page, 'wardrobe')).toHaveCount(2); await answer();
  await expect(cards(page, 'wardrobe')).toHaveCount(2); expect(errors).toEqual([]);
});

test('식물: 다시 읽는 사이 넣은 새 식물이 늦게 온 옛 답에 사라지지 않는다', async ({ page }) => {
  const { s, errors } = await open(page, 'plants', '?view=plants'), answer = await lateRead(page, 'plants', s);
  await box(page, 'plants').locator('[data-lw-new]').click(); const sheet = page.locator('#lifePlantSheet');
  await sheet.locator('[data-ls-name]').fill('가상 고사리'); await sheet.locator('[data-ls-save]').click(); await expect(sheet).toHaveCount(0);
  await expect(cards(page, 'plants')).toHaveCount(4); await answer(); await expect(titles(page, 'plants').first()).toHaveText('가상 고사리'); expect(errors).toEqual([]);
});

test('옷장: 삭제가 실패해 줄이 돌아올 때 그사이 넣은 새 옷은 그대로 남는다', async ({ page }) => {
  const { s, errors } = await open(page, 'wardrobe', CLOSET), g = gate(); s.dropHold = g.wait; s.fail.add('delete');
  await drop(page, 'wardrobe', 101); await expect(cards(page, 'wardrobe')).toHaveCount(2); await addCloth(page, '가상 코트'); await expect(cards(page, 'wardrobe')).toHaveCount(3);
  g.open(); await expect(notice(page)).toContainText('삭제하지 못했어요');
  await expect(titles(page, 'wardrobe')).toHaveText(['가상 코트', '가상 남색 셔츠', '가상 회색 니트', '가상 면바지']); expect(errors).toEqual([]);
});
