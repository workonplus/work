import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { fingers, reload } from './helpers/wardrobe-lay.mjs';

// 옷장 코디의 옷 줄을 위아래로 끌어 옮기기(요청 5277번, 설계 docs/design/wardrobe-layers.md 1-1절). 가짜 서버·코드로 그린 가짜 도형 옷만. 손가락은 실제 터치 신호. 시계 2026-10-06 10:00 KST.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 344', 344, 780, true], ['폴드 880', 880, 860, true]];
const [SWEAT, KNIT, FLEECE, SHELL, COAT, SHIRT, PANTS] = [101, 102, 103, 104, 105, 106, 107].map(U), LOOK = U(201), OTHER = U(202), WHITE = 'ffffffff-7ee0-4000-8000-000000000001';
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), tall = (color, ...boxes) => artPng(boxes.map(b => [...b, color]), 100, 150), arms = (y, h, w = 6) => [[29, y, w, h], [71 - w, y, w, h]];
const top = (c, low) => tall(c, [30, 32, 14, 12], [56, 32, 14, 12], [44, 36, 12, 8], ...arms(33, 47, 7), [37, 36, 26, low - 36]);
const CLOSET = [[SWEAT, '가상 회색 맨투맨', 2, top([130, 130, 140], 84)], [KNIT, '가상 와인 니트', 2, top([120, 20, 90], 83)], [FLEECE, '가상 플리스 재킷', 6, top([225, 190, 110], 85)], [SHELL, '가상 하드쉘 재킷', 6, top([20, 70, 170], 88)], [COAT, '가상 울 코트', 6, top([110, 80, 50], 108)], [SHIRT, '가상 하늘 셔츠', 2, top([120, 200, 235], 88)], [PANTS, '가상 검정 바지', 3, tall([60, 65, 95], [38, 80, 24, 12], [38, 90, 11, 54], [51, 90, 11, 54])]];
const PICTURES = { [BODY]: tall([240, 190, 160], [41, 6, 18, 20], [45, 26, 10, 6], [30, 34, 40, 10], [30, 34, 6, 54], [64, 34, 6, 54], [38, 32, 24, 60], [38, 90, 10, 55], [52, 90, 10, 55]), ...Object.fromEntries(CLOSET.flatMap(([, , , art], i) => [[file('wear', i), art], [file('flat', i), artPng([[20, 15, 60, 70, [140 + i * 12, 140, 146]]])]])) };
const CLOTHES = (only = null, row = {}) => CLOSET.map(([id, title, f], i) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { ...(row[id] ? { row: row[id] } : {}), sheet: { code: `A-${i}`, last: {}, pic: file('flat', i), wear: file('wear', i), body: BODY } } } })).filter(n => !only || only.includes(n.id));
const line = (id, layer, order = 0) => ({ note_id: id, layer, order, dx: 0, dy: 0, hidden: false, tuck: false }), look = (outfit, id = LOOK, title = '가상 코디') => note(id, title, U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit } } });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]'), board = page => detail(page).locator('.lo-board .lo-flat'), today = page => home(page).locator('.lo-look.is-on .lo-flat');
const row = (box, slot) => box.locator(`[data-lo-slot="${slot}"]`), pick = (box, slot, id = '') => row(box, slot).locator(`[data-lo-pick="${id}"]`).first(), now = (box, slot) => row(box, slot).locator('[data-lo-now]'), spot = (box, slot) => box.locator(`[data-lo-spot="${slot}"]`), pressed = (el, on = true) => expect(el).toHaveAttribute('aria-pressed', String(on));
const idsOf = flat => flat.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG)), says = page => page.locator('.kptu-notice-text').last(), undo = page => page.locator('.kptu-notice').last().getByRole('button', { name: '되돌리기' }), ghost = page => page.locator('.td-ghost'), menu = page => page.locator('#rowMenu');
async function open(page, width, height, { query = '', notes = CLOTHES(), ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: [...closet(), folder(6, '겉옷', U(1))], notes, pictures: PICTURES, ...server }), ready = page.waitForResponse(r => r.url().includes('/life-wardrobe-drag.js'));
  await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); await (await ready).finished(); await page.evaluate(() => import('./life-wardrobe-drag.js').then(() => new Promise(r => setTimeout(r)))).catch(() => {});
  return { ...srv, errors, rowOf: id => srv.row(id).metadata.wardrobe.row ?? null, saved: (id = LOOK) => srv.row(id).metadata.wardrobe.outfit.map(r => [r.note_id, r.layer]) };
}
const mid = async el => { const b = await el.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const inView = async el => { await el.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'nearest' })); await el.page().evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); };
// 앱이 옷을 집어 든 순간(집을 때 내는 떨림)을 기다린다: 정해 둔 시간만 기다리면 느린 기계에서 집기 전에 움직여 화면 넘기기가 됐다. 같은 때에 줄 메뉴(row-menu.js)도 떨림(10)을 내는데 그쪽이 먼저 와서, 끌기(touch-drag.js)의 떨림(12)만 본다.
const lifts = page => page.evaluate(() => { window.__lifted = false; Object.defineProperty(navigator, 'vibrate', { configurable: true, value: ms => { if (ms === 12) window.__lifted = true; return true; } }); });
const lifted = page => page.waitForFunction(() => window.__lifted, null, { polling: 20, timeout: 5000 });
// 손짓 하나: 마우스면 누르고 끌기, 손가락이면 꾹 누른 뒤 끌기. held(점) = 놓기 직전에 볼 것. to = 자리를 돌려주는 함수(끌기 시작한 뒤에 뜨는 띠도 되게).
async function drag(page, touch, from, to, held = async () => {}, { drop = true } = {}) {
  const [x, y] = await mid(from), put = touch ? await fingers(page) : null, move = async (a, b) => { if (touch) await put('touchMove', [[a, b]]); else await page.mouse.move(a, b); };
  if (touch) { await lifts(page); await put('touchStart', [[x, y]]); await lifted(page); } else { await page.mouse.move(x, y); await page.mouse.down(); }
  await move(x + 2, y + 18); await move(x + 2, y + 24); /* 크롬은 처음 15px 안의 움직임을 알리지 않는다 */ await expect(ghost(page)).toBeVisible(); const [tx, ty] = await to(); for (const t of [.35, .7, 1]) await move(x + (tx - x) * t, y + (ty - y) * t); await held([tx, ty]);
  if (!drop) return put; if (touch) await put('touchEnd'); else await page.mouse.up(); await expect(ghost(page)).toHaveCount(0); return put;
}
const head = (box, slot) => async () => { const b = await row(box, slot).boundingBox(); return [b.x + Math.min(120, b.width / 2), b.y + b.height / 2]; };
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('겉옷 ↔ 미드레이어 ↔ 셔츠 ↔ 티셔츠·맨투맨: 끌어 놓으면 그 줄에 나타나고 옷 상세와 같은 칸에 저장되며, 저절로 정해지는 줄로 돌아오면 칸을 비운다', async ({ page }) => {
    const srv = await open(page, width, height, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page), { errors, rowOf } = srv; await expect(row(D, 'outer')).toBeVisible(); await inView(row(D, 'shirt'));
    const tops = () => D.locator('[data-lo-slot]').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top))), before = await tops();
    await drag(page, touch, pick(D, 'knit', FLEECE), head(D, 'outer'), async () => {
      await expect(ghost(page)).toHaveText('가상 플리스 재킷'); await expect(D.locator('.lo-slot.is-spot')).toHaveCount(3); await expect(row(D, 'outer')).toHaveClass(/is-over/); for (const slot of ['knit', 'bottom']) await expect(row(D, slot)).not.toHaveClass(/is-spot/); expect(await tops(), '끄는 동안 줄이 안 움직임').toEqual(before);
    });
    await expect(pick(D, 'outer', FLEECE)).toBeInViewport(); await expect(pick(D, 'knit', FLEECE)).toHaveCount(0); await expect(D.locator('.is-moving,.is-spot,.is-over,.is-lifted')).toHaveCount(0); await expect(says(page)).toContainText('겉옷으로 옮겼어요'); await expect.poll(() => rowOf(FLEECE)).toBe('outer'); await pressed(pick(D, 'outer', FLEECE), false); await expect(menu(page)).toBeHidden();
    await drag(page, touch, pick(D, 'outer', FLEECE), head(D, 'knit')); await expect(pick(D, 'knit', FLEECE)).toBeInViewport(); await expect.poll(() => rowOf(FLEECE)).toBe(null); await expect(says(page)).toContainText('미드레이어로 옮겼어요');
    await drag(page, touch, pick(D, 'knit', KNIT), head(D, 'tee')); await expect(pick(D, 'tee', KNIT)).toBeInViewport(); await expect.poll(() => rowOf(KNIT)).toBe('tee'); await expect(says(page)).toContainText('티셔츠·맨투맨으로 옮겼어요');
    await drag(page, touch, pick(D, 'tee', SWEAT), head(D, 'shirt')); await expect(pick(D, 'shirt', SWEAT)).toBeInViewport(); await expect.poll(() => rowOf(SWEAT)).toBe('shirt'); await expect(says(page)).toContainText('셔츠로 옮겼어요');
    expect(srv.patches(LOOK), '입지 않은 옷을 옮기면 코디는 그대로').toHaveLength(0); await reload(page); await expect(pick(D, 'tee', KNIT)).toBeVisible(); await expect(pick(D, 'shirt', SWEAT)).toBeVisible(); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('바로 밀기·짧게 누르기·꾹 눌렀다 떼기는 전과 같다', async ({ page }) => {
    test.skip(!touch, '손가락'); const srv = await open(page, width, 600, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page), { errors, rowOf } = srv; await expect(row(D, 'outer')).toBeVisible(); await inView(row(D, 'knit')); const put = await fingers(page);
    const topOf = async () => (await row(D, 'knit').boundingBox()).y, y0 = await topOf(), [x, y] = await mid(pick(D, 'knit', FLEECE)); await put('touchStart', [[x, y]]); for (let i = 1; i <= 6; i++) await put('touchMove', [[x, y - i * 20]]); await expect(ghost(page)).toHaveCount(0); await put('touchEnd'); await expect.poll(topOf, { message: '바로 위로 밀면 화면이 넘어감' }).toBeLessThan(y0 - 20); expect(rowOf(FLEECE)).toBe(null);
    await page.waitForTimeout(400); await inView(row(D, 'knit')); const at = await mid(pick(D, 'knit', KNIT)); await put('touchStart', [at]); await page.waitForTimeout(620); await expect(ghost(page)).toHaveCount(0); await put('touchEnd'); await expect(menu(page)).toBeVisible(); await expect(menu(page).locator('[data-row-item]')).toHaveText(['옷 열기']); await page.keyboard.press('Escape'); await expect(menu(page)).toBeHidden(); await pressed(pick(D, 'knit', KNIT), false);
    await pick(D, 'knit', KNIT).tap(); await pressed(pick(D, 'knit', KNIT)); expect(errors).toEqual([]);
  });

  test('오늘 코디: 입고 있는 옷을 옮기면 세 벌이 바뀌지 않고 그 옷이 새 줄에서 이어지며, 겹칠 수 없는 옷은 바뀌고, 되돌리면 모두 처음 그대로', async ({ page }) => {
    const { errors, rowOf } = await open(page, width, height), H = home(page); await expect(row(H, 'outer')).toBeVisible(); for (const slot of ['outer', 'knit', 'shirt', 'tee']) await pick(H, slot).click();
    await pick(H, 'outer', COAT).click(); await pick(H, 'knit', FLEECE).click(); await pick(H, 'knit', KNIT).click(); await expect(today(page)).toHaveAttribute('data-look', 'worn'); const all = () => H.locator('.lo-look-name').allTextContents(), worn = [PANTS, KNIT, FLEECE, COAT]; await expect.poll(() => idsOf(today(page))).toEqual(worn); const first = await all();
    await inView(row(H, 'shirt')); await drag(page, touch, pick(H, 'knit', FLEECE), head(H, 'outer')); await expect(now(H, 'outer')).toContainText('가상 플리스 재킷'); await expect(now(H, 'knit')).toContainText('가상 와인 니트'); await pressed(pick(H, 'outer', FLEECE)); await pressed(pick(H, 'outer', COAT), false); await expect.poll(() => idsOf(today(page))).toEqual([PANTS, KNIT, FLEECE]);
    expect((await all()).slice(1), '옆 벌은 그대로').toEqual(first.slice(1)); await undo(page).click(); await expect(pick(H, 'knit', FLEECE)).toBeVisible(); await expect.poll(() => idsOf(today(page))).toEqual(worn); expect(await all()).toEqual(first); await expect.poll(() => rowOf(FLEECE)).toBe(null); expect(errors).toEqual([]);
  });

  test('빈 줄에도 놓을 수 있다: 옷이 없어 안 보이던 줄은 끄는 동안 제 차례에 띠로 뜨고, 취소하면 사라진다', async ({ page }) => {
    const { errors, rowOf, s } = await open(page, width, height, { notes: [...CLOTHES([FLEECE, KNIT, PANTS]), look([line(PANTS, 'bottom'), line(KNIT, 'knit')])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(row(D, 'knit')).toBeVisible(); await expect(row(D, 'outer')).toHaveCount(0); await expect(row(D, 'shirt')).toHaveCount(0); await inView(row(D, 'knit'));
    const writes = s.writes.length, put = await drag(page, touch, pick(D, 'knit', KNIT), () => mid(spot(D, 'shirt')), async () => { await expect(D.locator('.lo-spot')).toHaveText(['겉옷', '셔츠']); await expect(spot(D, 'shirt')).toHaveClass(/is-over/); expect(await over(page)).toBeLessThanOrEqual(0); const [a, b, c] = await Promise.all([spot(D, 'outer'), row(D, 'knit'), spot(D, 'shirt')].map(l => l.boundingBox())); expect(a.y).toBeLessThan(b.y + 24); expect(c.y).toBeGreaterThan(b.y + 24); }, { drop: false });
    if (touch) await put('touchCancel'); else { await page.keyboard.press('Escape'); await page.mouse.up(); } await expect(D.locator('.lo-spot')).toHaveCount(0); await expect(ghost(page)).toHaveCount(0); await page.waitForTimeout(150); expect(s.writes.length, '취소하면 저장 없음').toBe(writes); await pressed(pick(D, 'knit', KNIT));
    await drag(page, touch, pick(D, 'knit', KNIT), () => mid(spot(D, 'shirt'))); await pressed(pick(D, 'shirt', KNIT)); await expect(pick(D, 'shirt', KNIT)).toBeInViewport(); await expect.poll(() => rowOf(KNIT)).toBe('shirt'); await expect(board(page)).toHaveAttribute('data-look', 'worn'); expect(await idsOf(board(page))).toEqual([PANTS, KNIT]);
    await drag(page, touch, pick(D, 'knit', FLEECE), () => mid(spot(D, 'outer'))); await expect(pick(D, 'outer', FLEECE)).toBeInViewport(); await expect(row(D, 'knit')).toHaveCount(0); expect(errors).toEqual([]);
  });
});

test('저장한 코디: 겹칠 수 없는 줄로 옮기면 그 코디의 옷이 바뀌어 저장되고, 되돌리면 코디도 처음대로. 열지 않은 코디는 고치지 않고 지금 줄로 읽는다', async ({ page }) => {
  const worn = [line(PANTS, 'bottom'), line(KNIT, 'knit'), line(FLEECE, 'knit', 1), line(COAT, 'outer')], srv = await open(page, 1280, 900, { notes: [...CLOTHES(), look(worn), look([line(PANTS, 'bottom'), line(FLEECE, 'knit')], OTHER, '다른 코디')], query: `&outfit=${LOOK}` }), D = detail(page), { saved, rowOf, errors } = srv; await expect(row(D, 'outer')).toBeVisible(); await inView(row(D, 'shirt'));
  await drag(page, false, pick(D, 'knit', FLEECE), head(D, 'outer')); await expect.poll(() => saved()).toEqual([[PANTS, 'bottom'], [KNIT, 'knit'], [FLEECE, 'outer']]); await expect.poll(() => rowOf(FLEECE)).toBe('outer'); await undo(page).click(); await expect.poll(() => saved().map(r => r.join()).sort()).toEqual(worn.map(r => [r.note_id, r.layer].join()).sort()); await expect.poll(() => rowOf(FLEECE)).toBe(null); await pressed(pick(D, 'outer', COAT)); await pressed(pick(D, 'knit', FLEECE));
  await pick(D, 'outer', COAT).click(); await pick(D, 'outer').click(); await expect.poll(() => saved().map(r => r[0])).toEqual([PANTS, KNIT, FLEECE]); await drag(page, false, pick(D, 'knit', FLEECE), head(D, 'outer')); await pressed(pick(D, 'outer', FLEECE)); await expect.poll(() => rowOf(FLEECE)).toBe('outer'); await page.goBack(); await view(page).locator(`[data-lw-open="${OTHER}"]`).click(); await pressed(pick(D, 'outer', FLEECE)); expect(srv.patches(OTHER)).toHaveLength(0); expect(errors).toEqual([]);
});

test('저장이 안 되면 원래 줄·원래 코디로 돌아가고 알린다', async ({ page }) => {
  const worn = [line(PANTS, 'bottom'), line(FLEECE, 'knit'), line(COAT, 'outer')], { s, saved, rowOf, errors } = await open(page, 1280, 900, { notes: [...CLOTHES(), look(worn)], query: `&outfit=${LOOK}` }), D = detail(page); await expect(row(D, 'outer')).toBeVisible(); await inView(row(D, 'shirt'));
  await page.route(u => u.pathname === '/rest/v1/app_notes' && u.search.includes(FLEECE), (r) => r.request().method() === 'PATCH' ? r.fulfill({ status: 500, body: '{}' }) : r.fallback()); await drag(page, false, pick(D, 'knit', FLEECE), head(D, 'outer')); await expect(says(page)).toContainText('저장하지 못했어요'); await expect(pick(D, 'knit', FLEECE)).toBeVisible(); await pressed(pick(D, 'knit', FLEECE)); await pressed(pick(D, 'outer', COAT));
  await expect.poll(() => saved().map(r => r[0]).sort()).toEqual([PANTS, FLEECE, COAT].sort()); expect(rowOf(FLEECE)).toBe(null); expect(s.notes.length).toBe(8); expect(errors).toEqual([]);
});

test('빠르게 두 번 옮기면 마지막 줄이 남고, 다른 기기가 바꾼 줄은 덮지 않는다', async ({ page }) => {
  const { s, row: server, rowOf, errors } = await open(page, 1280, 900, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(row(D, 'outer')).toBeVisible(); await inView(row(D, 'shirt'));
  let go; s.hold = new Promise(ok => { go = ok; }); await drag(page, false, pick(D, 'knit', FLEECE), head(D, 'outer')); await drag(page, false, pick(D, 'outer', FLEECE), head(D, 'tee')); await expect(pick(D, 'tee', FLEECE)).toBeVisible(); go(); s.hold = null; await expect.poll(() => rowOf(FLEECE)).toBe('tee'); await page.waitForTimeout(200); await expect(pick(D, 'tee', FLEECE)).toBeVisible();
  Object.assign(server(KNIT), { metadata: { ...server(KNIT).metadata, wardrobe: { ...server(KNIT).metadata.wardrobe, row: 'shirt' } }, updated_at: '2026-10-06T00:59:00Z' }); await drag(page, false, pick(D, 'knit', KNIT), head(D, 'outer')); await expect(says(page)).toContainText('다른 기기에서'); await expect(pick(D, 'shirt', KNIT)).toBeVisible(); expect(rowOf(KNIT)).toBe('shirt'); expect(errors).toEqual([]);
});

test('끌 수 없는 것과 놓을 수 없는 곳: 하의·무지티 색·[없이]는 들리지 않고, 하의 줄·바깥에 놓으면 그대로다', async ({ page }) => {
  const { s, errors } = await open(page, 1280, 900, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(row(D, 'outer')).toBeVisible(); await inView(row(D, 'shirt')); const writes = s.writes.length;
  for (const el of [pick(D, 'bottom', PANTS), pick(D, 'tee', WHITE), pick(D, 'knit')]) { const [x, y] = await mid(el); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 60, { steps: 4 }); await expect(ghost(page)).toHaveCount(0); await expect(D.locator('.is-moving')).toHaveCount(0); await page.mouse.up(); }
  await drag(page, false, pick(D, 'knit', KNIT), head(D, 'bottom'), async () => expect(D.locator('.is-over')).toHaveCount(0)); await drag(page, false, pick(D, 'knit', KNIT), async () => { const b = await board(page).boundingBox(); return [b.x + 5, Math.max(80, b.y + 5)]; }); await drag(page, false, pick(D, 'knit', KNIT), head(D, 'knit')); await expect(pick(D, 'knit', KNIT)).toBeVisible(); await pressed(pick(D, 'knit', KNIT), false); expect(s.writes.length).toBe(writes); expect(errors).toEqual([]);
});

for (const [width, height] of [[412, 860], [344, 780]]) test.describe(`알림 자리 ${width}`, () => {
  test.use({ hasTouch: true });
  test('위 줄로 옮긴 뒤 뜨는 알림이 옮긴 줄을 가리지 않는다', async ({ page }) => {
    const { errors, rowOf } = await open(page, width, height, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(row(D, 'outer')).toBeVisible();
    // 겉옷 줄이 알림이 뜨는 화면 위쪽에 오게 굴린다(끌기는 그대로 되는 자리).
    await row(D, 'outer').evaluate(e => scrollBy(0, e.getBoundingClientRect().top - 60)); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await drag(page, true, pick(D, 'knit', FLEECE), head(D, 'outer')); await expect(says(page)).toContainText('겉옷으로 옮겼어요');
    const [a, n] = await Promise.all([row(D, 'outer').boundingBox(), page.locator('#kptuNotice').boundingBox()]);
    expect(a.y, '옮긴 줄이 화면 위쪽').toBeLessThan(140); expect(n.y, '알림은 옮긴 줄 아래').toBeGreaterThanOrEqual(a.y + a.height); expect(n.y + n.height, '화면 위쪽 반 안').toBeLessThanOrEqual(height / 2 + 1);
    await undo(page).click(); await expect(pick(D, 'knit', FLEECE)).toBeVisible(); await expect.poll(() => rowOf(FLEECE)).toBe(null); expect(errors).toEqual([]);
  });
});

test.describe('화면 끝', () => {
  test.use({ hasTouch: true });
  test('아래 끝 가까이에 대고 있으면 화면이 저절로 넘어가고, 보이게 된 줄에 놓을 수 있다', async ({ page }) => {
    const { errors, rowOf } = await open(page, 412, 620, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(row(D, 'outer')).toBeVisible(); await row(D, 'outer').evaluate(e => scrollBy(0, e.getBoundingClientRect().bottom - innerHeight + 90)); await page.waitForTimeout(100);
    const y0 = await page.evaluate(() => scrollY), bar = await page.evaluate(() => { const el = document.elementFromPoint(innerWidth / 2, innerHeight - 2); let n = el; while (n && getComputedStyle(n).position !== 'fixed') n = n.parentElement; return n ? n.getBoundingClientRect().top : innerHeight; });
    const put = await drag(page, true, pick(D, 'outer', SHELL), async () => [200, bar - 12], async () => { await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y0 + 40); await expect.poll(async () => (await row(D, 'tee').boundingBox()).y).toBeLessThan(bar - 90); }, { drop: false });
    await put('touchMove', [[200, 300]]); await page.waitForTimeout(100); const b = await row(D, 'tee').boundingBox(); await put('touchMove', [[180, b.y + 20]]); await put('touchEnd'); await expect.poll(() => rowOf(SHELL)).not.toBe(null); await expect(says(page)).toContainText('옮겼어요'); expect(errors).toEqual([]);
  });
});
