import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, SHEET_ID, FOLDER_ID, artPng } from './helpers/wardrobe-server.mjs';
import { bigPic, enlarge, full, reload } from './helpers/wardrobe-lay.mjs';

// 옷장 코디의 입은 모습(요청 #4756, 설계 docs/design/wardrobe-worn.md): 기준 몸 + 입은 그림 겹치기 → 그림이 없거나 안 맞으면 펼친 코디 → [입은 모습] 단추. 가짜 서버·가짜 옷·가짜 그림(100 × 150칸 = 1000 × 1500의 1/10)만. 시계 2026-10-06 10:00 KST(가을).
const SIZES = [['폰 412', 412, 860, true], ['폴드 720', 720, 860, true], ['PC 1280', 1280, 900, false]];
const [KNIT, SHIRT, BIG, PANTS, JEANS, COAT, SHOES] = [101, 102, 103, 104, 105, 106, 107].map(U), LOOK = U(201);
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), wearOf = n => file('wear', n), art = n => file('flat', n);
const tall = (...boxes) => artPng(boxes, 100, 150), BLUE = [60, 80, 130], GRAY = [140, 140, 146];
const PICTURES = { [BODY]: tall([40, 6, 20, 20, [222, 184, 150]], [30, 28, 40, 45, [222, 184, 150]], [34, 73, 32, 72, [222, 184, 150]]),
  [wearOf(1)]: tall([29, 30, 42, 46, GRAY]), [wearOf(2)]: tall([29, 29, 42, 48, [235, 235, 240]]), [wearOf(3)]: tall([10, 30, 80, 50, [200, 90, 60]]), [wearOf(4)]: tall([33, 72, 34, 70, [200, 180, 140]]),
  [wearOf(6)]: tall([28, 29, 12, 85, BLUE], [60, 29, 12, 85, BLUE]), [wearOf(7)]: tall([33, 139, 14, 8, [40, 40, 40]], [53, 139, 14, 8, [40, 40, 40]]), ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(n => [art(n), artPng([[20, 15, 60, 70, n === 4 ? [200, 180, 140] : GRAY]])])) };
const FOLDERS = (wardrobe = {}) => [...closet({ wardrobe: { on: true, ...wardrobe }, life: 'wardrobe' }), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))];
// n = 그림 번호. 청바지(5)는 입은 그림이 없고, 큰 맨투맨(3)은 입은 그림이 몸의 2배로 넓어 줄여도 안 맞는다(1.15배 넘는 그림은 줄여서 겹치고, 원래의 0.6배보다 작아져야 하면 다시 그릴 그림).
const cloth = (id, title, f, n, wear = true) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { sheet: { code: `A-0${n}`, last: {}, pic: art(n), ...(wear ? { wear: wearOf(n), body: BODY } : {}) } } } });
const CLOTHES = () => [cloth(KNIT, '가상 회색 니트', 2, 1), cloth(SHIRT, '가상 셔츠', 2, 2), cloth(BIG, '가상 큰 니트', 2, 3), cloth(PANTS, '가상 바지', 3, 4), cloth(JEANS, '가상 청바지', 3, 5, false), cloth(COAT, '가상 코트', 6, 6), cloth(SHOES, '가상 운동화', 7, 7)];
const line = (id, layer) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false }), FULL = [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(KNIT, 'top_out'), line(COAT, 'outer'), line(SHOES, 'shoes')];
const look = outfit => note(LOOK, '가을 출근', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit } } });
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), home = page => view(page).locator('[data-lo-home]'), card = page => view(page).locator(`[data-lw-card="${LOOK}"] .lo-flat`), board = page => detail(page).locator('.lo-board .lo-flat'), chip = box => box.locator('[data-lo-worn]'), spread = box => box.locator('[data-lo-spread]');
// 입은 모습을 못 보는 코디: 단추가 흐리게 남고, 누르면 까닭이 공용 알림으로 보일 뿐 보기는 안 바뀐다. (Playwright는 aria-disabled 단추를 누르지 않고 기다려 force로 누른다)
const blocked = async (page, box, says) => { const c = chip(box); await expect(c).toBeVisible(); await expect(c).toHaveAttribute('aria-disabled', 'true'); await expect(c).toHaveAttribute('aria-pressed', 'false'); await c.click({ force: true }); await expect(page.locator('.kptu-notice-text')).toHaveText(says); };
const pick = (box, slot, id = '') => box.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${id}"]`), idsOf = box => box.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG)), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const is = (el, way) => expect(el).toHaveAttribute('data-look', way), wornView = s => s.folders[0].table_view.wardrobe.worn;
async function open(page, width, height, { dark = false, outfit = FULL, query = '&outfit=all', before = null, ...server } = {}) {
  if (dark) await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes: [...CLOTHES(), look(outfit)], pictures: PICTURES, ...server }); await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: async () => { await srv.install(); await before?.(); } });
  return { ...srv, errors };
}
const openLook = async page => { await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await expect(board(page)).toHaveAttribute('data-state', 'ready'); };

for (const [label, width, height, hand] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: hand });
  test('입은 모습 → 옷 바꾸기 → 그림 없는 옷(펼친 코디로) → 저장 → 새로고침, 자리 안 움직임·가로 넘침·하단바 가림 없음', async ({ page }) => {
    const srv = await open(page, width, height), { s, errors } = srv; await card(page).scrollIntoViewIfNeeded(); await is(card(page), 'worn'); await openLook(page); await is(board(page), 'worn'); const D = detail(page);
    expect(await idsOf(board(page))).toEqual([SHOES, PANTS, SHIRT, KNIT, COAT]); await expect(board(page).locator('.lo-on > :first-child')).toHaveClass('lo-g-body'); await expect(board(page).locator('img,canvas')).toHaveCount(6);
    // 모두 같은 칸에 그대로 겹치고, 사람이 그림 칸 높이를 채우며 잘리지 않는다
    const spots = await board(page).locator('.lo-on > div').evaluateAll(els => [...new Set(els.map(e => e.style.cssText))].length); expect(spots).toBe(1);
    const fit = await board(page).evaluate(el => { const f = el.getBoundingClientRect(); return [...el.querySelectorAll('.lo-on > div')].map(g => { const r = g.getBoundingClientRect(), b = g.loBox; return [r.x + b.x * r.width - f.x, f.right - r.x - (b.x + b.w) * r.width, r.y + b.y * r.height - f.y, f.bottom - r.y - (b.y + b.h) * r.height, r.width / r.height]; }); }); for (const [l, r, t, b, ratio] of fit) { expect(Math.min(l, r, t, b)).toBeGreaterThanOrEqual(0); expect(ratio).toBeCloseTo(2 / 3, 2); }
    const where = async () => [await board(page).boundingBox(), await D.locator('[data-lo-slots]').boundingBox()].map(b => [b.x, b.y, b.width, b.height].map(Math.round)), top = async () => { await D.evaluate(el => el.scrollTo(0, 0)); await page.evaluate(() => scrollTo(0, 0)); }; await top(); const before = await where(); await expect(chip(D)).toBeVisible();
    await pick(D, 'shirt').click(); await expect.poll(() => idsOf(board(page))).toEqual([SHOES, PANTS, KNIT, COAT]); await is(board(page), 'worn');
    await pick(D, 'bottom', JEANS).click(); await is(board(page), 'flat'); await blocked(page, D, '입은 그림 없음: 가상 청바지'); expect((await idsOf(board(page))).sort()).toEqual([KNIT, JEANS, COAT, SHOES]); await top(); expect(await where()).toEqual(before);
    await expect.poll(() => srv.row(LOOK).metadata.wardrobe.outfit.map(r => r.note_id)).toEqual([JEANS, KNIT, COAT, SHOES]); await reload(page); await expect(board(page)).toHaveAttribute('data-state', 'ready'); await is(board(page), 'flat'); await pick(D, 'bottom', PANTS).click(); await is(board(page), 'worn'); await expect(chip(D)).toBeVisible();
    // 그림의 옷을 누르면 맨 위 옷이 열린다(겉옷 사이로 보이는 니트)
    await enlarge(page, D.locator('[data-lo-board]')); await bigPic(page).click({ position: await bigPic(page).evaluate(el => { const r = el.querySelector('.lo-g').getBoundingClientRect(), f = el.getBoundingClientRect(); return { x: r.x - f.x + r.width * .5, y: r.y - f.y + r.height * .35 }; }) }); await full(page).locator('[data-lo-tip]').click(); await expect(D.locator('[data-lw-title]')).toHaveValue('가상 회색 니트'); await page.goBack(); await page.goBack();
    expect(await over(page)).toBeLessThanOrEqual(0); await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); const last = await card(page).boundingBox(), bar = await page.evaluate(() => Math.min(innerHeight, ...[...document.querySelectorAll('[data-menu-sub-tabs],.mobile-tabs,.kptu-mobile-tabs')].map(x => x.getBoundingClientRect()).filter(r => r.height && r.top > innerHeight / 2).map(r => r.top))); expect(last.y + last.height).toBeLessThanOrEqual(bar + 1); expect(errors).toEqual([]);
  });

  test('오늘 코디: 입은 모습 세 벌, [입은 모습]을 끄면 모두 펼친 코디로 서버에 저장되고 새로고침해도 그대로, 다시 켜기, 저장에 실패하면 되돌림', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { notes: [...CLOTHES().filter(n => ![BIG, JEANS].includes(n.id)), look(FULL)] }), H = home(page), first = H.locator('[data-lo-look="0"] .lo-flat'); await is(first, 'worn'); await expect(chip(H)).toBeVisible(); await expect(chip(H)).toHaveAttribute('aria-pressed', 'true');
    const where = async () => Promise.all([first, H.locator('[data-lo-slots]'), chip(H), card(page)].map(async x => { const b = await x.boundingBox(); return [b.x, b.y, b.width, b.height].map(Math.round); })), before = await where();
    s.fail.add('view'); await spread(H).click(); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); await is(first, 'worn');
    await spread(H).click(); await is(first, 'flat'); await is(card(page), 'flat'); await expect(chip(H)).toHaveAttribute('aria-pressed', 'false'); await expect.poll(() => wornView(s)).toBe(false); expect(await where()).toEqual(before); expect(s.folders[0].table_view.life).toBe('wardrobe');
    await reload(page); await is(first, 'flat'); await expect(chip(H)).toBeVisible(); await openLook(page); await is(board(page), 'flat'); await expect(chip(detail(page))).toBeVisible(); await chip(detail(page)).click(); await is(board(page), 'worn'); await expect.poll(() => wornView(s)).toBe(undefined);
    expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test('신발을 신으면 신발 옆으로 맨발이 안 나오고 발목은 이어지며, 신발을 빼면 맨발이 그대로 보인다', async ({ page }) => {
  const SKIN = [222, 184, 150], BLACK = [40, 40, 40], both = boxes => boxes.flatMap(([x, y, w, h, c]) => [[x, y, w, h, c], [100 - x - w, y, w, h, c]]), DEEP = [200, 180, 140];
  const pictures = { ...PICTURES, [BODY]: tall([40, 6, 20, 20, SKIN], [30, 28, 40, 45, SKIN], ...both([[38, 73, 9, 57, SKIN], [40, 130, 6, 4, SKIN], [38, 134, 8, 2, SKIN], [36, 136, 10, 2, SKIN], [34, 138, 10, 5, SKIN]])), [wearOf(4)]: tall([37, 72, 26, 20, DEEP], ...both([[37, 92, 10, 38, DEEP]])), [wearOf(7)]: tall(...both([[37, 138, 11, 3, BLACK], [35, 141, 12, 2, BLACK], [33, 143, 14, 4, BLACK]])) };
  const { errors } = await open(page, 412, 860, { pictures, outfit: [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(SHOES, 'shoes')] }); await openLook(page); await is(board(page), 'worn');
  const seen = points => board(page).evaluate((el, points) => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width; for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
    return points.map(([px, py]) => { const d = x.getImageData(px * 4 + 2, py * 4 + 2, 1, 1).data; return d[3] < 60 ? 'none' : d[0] > 120 ? 'skin' : 'shoe'; }); }, points);
  const at = [[34, 139], [65, 139], [35, 137], [64, 137], [42, 132], [57, 132], [42, 136], [57, 136], [42, 139], [57, 139]];
  await expect.poll(() => seen(at)).toEqual(['none', 'none', 'none', 'none', 'skin', 'skin', 'skin', 'skin', 'shoe', 'shoe']);
  await pick(detail(page), 'shoes').click(); await expect.poll(() => seen([[34, 139], [65, 139], [42, 139]])).toEqual(['skin', 'skin', 'skin']); expect(errors).toEqual([]);
});
// 2026-12-27 사용자 신고: 신발 윗선(평평한 목·둥근 앞코)대로 바지가 파여 신발이 바지 위로 올라온 것처럼 보였다.
for (const [label, width, height] of SIZES) test(`${label}: 바지 밑단이 신발 등을 덮으면 밑단 안에 신발이 비치지 않고(보던 화면·전체 화면), 밑단 아래로만 신발이 보인다`, async ({ page }) => {
  const SKIN = [222, 184, 150], BLACK = [40, 40, 40], TAN = [200, 180, 140], both = boxes => boxes.flatMap(([x, y, w, h, c]) => [[x, y, w, h, c], [100 - x - w, y, w, h, c]]);
  // 신발: 평평하게 잘린 목(136줄)과 그보다 낮은 넓은 앞코(139줄). 바지는 141줄까지, 발바닥은 143줄.
  const pictures = { ...PICTURES, [BODY]: tall([40, 6, 20, 20, SKIN], [30, 28, 40, 45, SKIN], ...both([[38, 73, 9, 70, SKIN]])), [wearOf(4)]: tall([35, 72, 30, 20, TAN], ...both([[35, 92, 13, 49, TAN]])), [wearOf(7)]: tall(...both([[38, 136, 8, 3, BLACK], [35, 139, 13, 7, BLACK]])) };
  const { errors } = await open(page, width, height, { pictures, outfit: [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(SHOES, 'shoes')] }); await openLook(page); await is(board(page), 'worn');
  const seen = el => el.evaluate(el => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width; for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
    const kind = (px, py) => { const d = x.getImageData(px * 4 + 2, py * 4 + 2, 1, 1).data; return d[3] < 60 ? 'none' : d[0] > 120 ? 'pants' : 'shoe'; }, xs = [36, 38, 42, 45, 46, 53, 54, 57, 61, 63]; return [[[136, 138], xs], [[140], [35, 47, 52, 64]], [[140], [41, 58]], [[142, 144], xs]].map(([ys, at]) => [...new Set(ys.flatMap(y => at.map(px => kind(px, y))))].join()); }); // 밑단 위 → 밑단 양 끝(그대로) → 밑단 가운데(신발 등 위에서 조금 들림) → 밑단 아래
  await expect.poll(() => seen(board(page))).toEqual(['pants', 'pants', 'shoe', 'shoe']); await enlarge(page, detail(page).locator('[data-lo-board]')); await expect.poll(() => seen(bigPic(page))).toEqual(['pants', 'pants', 'shoe', 'shoe']); expect(errors).toEqual([]);
});
// 2026-12-27 사용자 요청: 밑단과 신발의 관계(설계 3-3 '밑단과 신발').
test('비스듬히 그려진 신발의 안쪽 뒤축 조각은 안 보이고 밑단 아래에 그늘·바짓단 안쪽이 보인다(보던 화면·전체 화면). 신발을 빼면 밑단이 곧다', async ({ page }) => {
  const SKIN = [222, 184, 150], RED = [230, 40, 40], TAN = [200, 180, 140], both = boxes => boxes.flatMap(([x, y, w, h, c]) => [[x, y, w, h, c], [100 - x - w, y, w, h, c]]);
  const pictures = { ...PICTURES, [BODY]: tall([40, 6, 20, 20, SKIN], [30, 28, 40, 45, SKIN], ...both([[38, 73, 9, 70, SKIN]])), [wearOf(4)]: tall([35, 72, 30, 20, TAN], ...both([[35, 92, 13, 48, TAN]])), [wearOf(7)]: tall(...both([[37, 136, 8, 4, RED], [36, 140, 9, 6, RED], [45, 138, 4, 5, RED]])) };
  const { errors } = await open(page, 412, 860, { pictures, outfit: [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(SHOES, 'shoes')] }); await openLook(page); await is(board(page), 'worn');
  const seen = el => el.evaluate(el => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width; for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
    const at = (px, py) => x.getImageData(px * 4, Math.round(py * 4), 1, 1).data, kind = (px, py) => { const [r, g, , a] = at(px, py); return a < 60 ? 'none' : r > g * 2 ? 'shoe' : r > 150 ? 'pants' : 'inner'; };
    return { heel: [[46.5, 141.5], [53.5, 141.5], [48.5, 142], [51.5, 142]].map(p => kind(...p)), inner: [kind(46.5, 140.3), kind(53.5, 140.3)], middle: [kind(41.5, 139.4), kind(58.5, 139.4)], shade: at(41.5, 139.4)[0] < at(41.5, 143)[0] - 40 }; });
  const want = { heel: ['none', 'none', 'none', 'none'], inner: ['inner', 'inner'], middle: ['shoe', 'shoe'], shade: true };
  await expect.poll(() => seen(board(page))).toEqual(want); await enlarge(page, detail(page).locator('[data-lo-board]')); await expect.poll(() => seen(bigPic(page))).toEqual(want); await page.keyboard.press('Escape');
  await pick(detail(page), 'shoes').click(); await expect.poll(async () => (await seen(board(page))).middle).toEqual(['pants', 'pants']); expect(errors).toEqual([]);
});
// 2026-12-28 사용자 신고: 통 넓은 바지에서 신발이 밑단의 바깥 끝에 붙어 보였다(설계 3-3 '신발 자리').
for (const [label, width, height] of SIZES) test(`${label}: 바깥으로 치우친 신발도 밑단 가운데에 그려지고(보던 화면·전체 화면), 그려진 자리를 누르면 그 신발이 열린다`, async ({ page }) => {
  const SKIN = [222, 184, 150], RED = [230, 40, 40], TAN = [200, 180, 140], both = boxes => boxes.flatMap(([x, y, w, h, c]) => [[x, y, w, h, c], [100 - x - w, y, w, h, c]]);
  const pictures = { ...PICTURES, [BODY]: tall([40, 6, 20, 20, SKIN], [30, 28, 40, 45, SKIN], ...both([[38, 73, 9, 70, SKIN]])), [wearOf(4)]: tall([33, 72, 34, 20, TAN], ...both([[33, 92, 15, 48, TAN]])), [wearOf(7)]: tall(...both([[33, 136, 8, 10, RED]])) };
  const { errors } = await open(page, width, height, { pictures, outfit: [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(SHOES, 'shoes')] }); await openLook(page); await is(board(page), 'worn');
  const off = el => el.evaluate(el => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width; for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
    const d = x.getImageData(0, 143 * 4, 400, 1).data; return [[0, 200, 40.5], [200, 400, 59.5]].map(([a, b, want]) => { const xs = []; for (let i = a; i < b; i++) if (d[i * 4 + 3] > 128) xs.push(i / 4); return !!xs.length && Math.abs((xs[0] + xs.at(-1) + .25) / 2 - want) <= 15 * .05; }); });
  await expect.poll(() => off(board(page))).toEqual([true, true]); await enlarge(page, detail(page).locator('[data-lo-board]')); await expect.poll(() => off(bigPic(page))).toEqual([true, true]);
  await bigPic(page).click({ position: await bigPic(page).evaluate(el => { const r = el.querySelector('.lo-g').getBoundingClientRect(), f = el.getBoundingClientRect(); return { x: r.x - f.x + r.width * .435, y: r.y - f.y + r.height * 143 / 150 }; }) }); await full(page).locator('[data-lo-tip]').click(); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 운동화'); expect(errors).toEqual([]);
});
test('안 맞는 그림(몸보다 훨씬 넓음)이 든 코디와 기준 몸이 안 맞는 옷장은 펼친 코디이고 흐린 단추를 누르면 까닭을 알린다. 신발을 빼면 신발 없이 입은 모습', async ({ page }) => {
  const srv = await open(page, 412, 860), { s, errors } = srv, D = detail(page); await openLook(page); await expect(chip(D)).toHaveAttribute('aria-disabled', 'false'); await pick(D, 'knit', BIG).click(); await is(board(page), 'flat'); await blocked(page, D, '그림이 몸보다 큼: 가상 큰 니트'); await pick(D, 'knit', KNIT).click(); await is(board(page), 'worn'); // 두 번의 저장이 서버에 다 닿은 뒤 자료를 바꾼다
  await expect.poll(() => srv.patches(LOOK).length && srv.row(LOOK).metadata.wardrobe.outfit.map(r => r.note_id)).toEqual(FULL.map(r => r.note_id)); await page.waitForLoadState('networkidle');
  s.notes.find(n => n.id === LOOK).metadata.wardrobe.outfit = FULL.slice(0, 4); await reload(page); await is(board(page), 'worn'); expect(await idsOf(board(page))).toEqual([PANTS, SHIRT, KNIT, COAT]); await expect(chip(D)).toBeVisible(); await expect(chip(D)).toHaveAttribute('aria-disabled', 'false');
  const other = { ...PICTURES, [BODY]: artPng([[30, 6, 40, 90, GRAY]]) }, page2 = await page.context().newPage(), two = await open(page2, 412, 860, { pictures: other }); await card(page2).scrollIntoViewIfNeeded(); await expect(card(page2)).toHaveAttribute('data-state', 'ready'); await is(card(page2), 'flat'); await blocked(page2, home(page2), '기준 몸 그림이 안 맞음'); expect([...errors, ...two.errors]).toEqual([]);
});
for (const [label, width, height, hand] of [['폰 412', 412, 860, true], ['폴드 884', 884, 1000, true], ['PC 1280', 1280, 900, false]]) test.describe(`신발 없는 옷장 ${label}`, () => {
  test.use({ hasTouch: hand });
  test('오늘 코디도 저장한 코디도 신발 없이 입은 모습. 못 보는 옷으로 바꾸면 단추만 흐려지고 옆 단추·아래 줄이 안 움직이며, 누르면 긴 이름도 안 넘치게 알린다', async ({ page }) => {
    const LONG = '가상 브랜드 아주 긴 이름의 워싱 데님 와이드 청바지 네이비', notes = [...CLOTHES().filter(n => ![SHOES, BIG].includes(n.id)).map(n => n.id === JEANS ? { ...n, title: LONG } : n), look([line(PANTS, 'bottom'), line(KNIT, 'top_in')])];
    const { errors } = await open(page, width, height, { notes }), H = home(page), first = H.locator('[data-lo-look="0"] .lo-flat'); await card(page).scrollIntoViewIfNeeded(); await is(card(page), 'worn'); await first.scrollIntoViewIfNeeded(); await expect(first).toHaveAttribute('data-state', 'ready');
    await pick(H, 'bottom', PANTS).click(); await is(first, 'worn'); expect(await idsOf(first)).not.toContain(SHOES); await expect(first.locator('.lo-g-body')).toHaveCount(1); await expect(chip(H)).toBeVisible();
    const where = () => Promise.all([H.locator('[data-lo-again]'), H.locator('[data-lo-save]'), H.locator('[data-lo-slots]')].map(async x => { const b = await x.boundingBox(); return [b.y, b.x + b.width, b.height].map(Math.round); })), before = (await where()).map(x => [x[0], x[2]]);
    await pick(H, 'bottom', JEANS).click(); await is(first, 'flat'); expect((await where()).map(x => [x[0], x[2]])).toEqual(before);
    await blocked(page, H, `입은 그림 없음: ${LONG}`); await is(first, 'flat'); expect(await over(page)).toBeLessThanOrEqual(0);
    await openLook(page); await is(board(page), 'worn'); expect(await idsOf(board(page))).toEqual([PANTS, KNIT]); await expect(chip(detail(page))).toBeVisible(); expect(errors).toEqual([]);
  });
});
test('신발이 든 코디는 신발의 입은 그림도 있어야 하고 없으면 눌렀을 때 신발 이름을 알린다. 입은 그림이 하나도 없는 옷장에서는 단추도 없다', async ({ page }) => {
  const bare = on => CLOTHES().map(n => on(n.id) ? { ...n, metadata: { ...n.metadata, wardrobe: { sheet: { code: n.metadata.wardrobe.sheet.code, last: {}, pic: n.metadata.wardrobe.sheet.pic } } } } : n);
  const { errors } = await open(page, 412, 860, { notes: [...bare(id => id === SHOES), look(FULL)] }); await openLook(page); await is(board(page), 'flat'); await blocked(page, detail(page), '입은 그림 없음: 가상 운동화');
  const page2 = await page.context().newPage(), two = await open(page2, 412, 860, { notes: [...bare(() => true), look(FULL)] }); await expect(home(page2).locator('[data-lo-look="0"] .lo-flat')).toHaveAttribute('data-state', 'ready'); await expect(chip(home(page2))).toBeHidden(); await openLook(page2); await is(board(page2), 'flat'); await expect(chip(detail(page2))).toBeHidden(); expect([...errors, ...two.errors]).toEqual([]);
});
test('입은 모습에서는 옷을 끌어도 안 옮겨지고, 펼친 그림에서 옮긴 자리는 두 보기를 오가도 그대로', async ({ page }) => {
  const lay = { seed: 7, at: { [KNIT]: [30, 40, 12], [PANTS]: [66, 70, -8] }, z: [PANTS, KNIT] }, NOW = look([line(PANTS, 'bottom'), line(KNIT, 'top_in')]); NOW.metadata.wardrobe.lay = lay;
  const srv = await open(page, 1280, 900, { notes: [...CLOTHES(), NOW] }), D = detail(page), tf = () => board(page).locator('.lo-g').evaluateAll(els => els.map(e => [e.dataset.loG, e.style.cssText])); await openLook(page); await is(board(page), 'worn');
  const worn = await tf(), b = await board(page).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height * .35); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height * .35 + 40, { steps: 5 }); await page.mouse.up(); expect(await tf()).toEqual(worn); expect(srv.row(LOOK).metadata.wardrobe.lay).toEqual(lay);
  await page.keyboard.press('Escape'); await spread(D).click(); await is(board(page), 'flat'); const flat = await tf(); expect(flat).not.toEqual(worn); await chip(D).click(); await is(board(page), 'worn'); expect(await tf()).toEqual(worn); await spread(D).click(); await is(board(page), 'flat'); expect(await tf()).toEqual(flat); expect(srv.row(LOOK).metadata.wardrobe.lay).toEqual(lay); expect(srv.errors).toEqual([]);
});
test('한 번에 그리기: 입은 그림이 늦게 와도 칸은 그대로이고 옷이 하나씩 입혀지지 않으며, 같은 그림은 한 번만 받는다. 못 받으면 펼친 코디', async ({ page }) => {
  let go, bad = false; const gate = new Promise(r => { go = r; }), { s } = await open(page, 412, 860, { before: () => page.route(u => u.searchParams.get('action') === 'picture', async r => { const q = new URL(r.request().url()).searchParams; if (q.get('file_id') === wearOf(6)) { if (bad) return r.fulfill({ status: 502, body: '' }); await gate; } return r.fallback(); }) });
  const spots = () => view(page).locator('[data-lw-card],[data-lo-look],[data-lo-look] .lo-flat,[data-lo-slot],[data-lo-day],[data-lo-worn]').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }));
  await card(page).scrollIntoViewIfNeeded(); await expect(card(page)).toHaveAttribute('data-state', 'loading'); await expect.poll(() => s.sheetCalls.filter(c => c.which === 'wear').length).toBeGreaterThanOrEqual(3); await page.waitForTimeout(300); await expect(card(page).locator('img')).toHaveCount(0); const before = await spots();
  go(); await is(card(page), 'worn'); await expect(card(page).locator('img,canvas')).toHaveCount(6); expect(await spots()).toEqual(before); await openLook(page); await is(board(page), 'worn');
  const asked = s.sheetCalls.filter(c => ['wear', 'body'].includes(c.which)); expect(asked.every(c => c.size === 'small')).toBe(true); expect(new Set(asked.map(c => c.file_id)).size).toBe(asked.length); await expect.poll(() => s.thumbs.has(BODY)).toBe(true);
  const calls = s.sheetCalls.length; await reload(page); await is(board(page), 'worn'); expect(s.sheetCalls.slice(calls).filter(c => c.file_id === BODY)).toEqual([]); // 다음부터는 작은 사본
  bad = true; s.thumbs.delete(wearOf(6)); await reload(page); await expect(board(page)).toHaveAttribute('data-state', 'ready'); await is(board(page), 'flat'); await blocked(page, detail(page), '입은 그림을 불러오지 못했어요');
});
test('시트 다시 읽기: 폴더의 입은 그림·기준 몸이 그 옷에 이어지고 새 옷·옷 그림이 되지 않으며, 바로 입은 모습으로 바뀐다', async ({ page }) => {
  const CODES = [[KNIT, 1, '상의'], [PANTS, 4, '하의'], [SHOES, 7, '신발']], pics = [{ id: BODY, name: 'BODY-01.png', time: '2026-12-01T00:00:00Z', w: 1000, h: 1500 }, ...CODES.flatMap(([, n]) => [{ id: art(n), name: `A-0${n}.png`, time: '2026-12-01T00:00:00Z' }, { id: wearOf(n), name: `A-0${n}-w.png`, time: '2026-12-01T00:00:00Z', w: 1000, h: 1500 }, { id: file('lost', n), name: `A-0${n}-w_OLD.png`, time: '2026-12-09T00:00:00Z' }])];
  const plain = CLOTHES().filter(n => CODES.some(([id]) => id === n.id)).map(n => { const { wear: _, body: __, ...sheet } = n.metadata.wardrobe.sheet; return { ...n, metadata: { ...n.metadata, wardrobe: { sheet } } }; }), outfit = [line(PANTS, 'bottom'), line(KNIT, 'top_in'), line(SHOES, 'shoes')];
  const srv = await open(page, 412, 860, { folders: FOLDERS({ source: { sheet: SHEET_ID, folder: FOLDER_ID, stamp: 'a5:s1' } }), notes: [...plain, look(outfit)], sheet: { stamp: 's1', rows: [['코드', '카테고리', '제품명'], ...CODES.map(([, n, kind]) => [`A-0${n}`, kind, '']), ['BODY-99', '', '']].slice(0, 4), pics } }), { s, errors } = srv;
  await card(page).scrollIntoViewIfNeeded(); await is(card(page), 'flat'); s.sheet = { ...s.sheet, stamp: 's2' }; await view(page).locator('[data-lw-screen]').click(); await page.getByText('시트 다시 읽기').click(); await card(page).scrollIntoViewIfNeeded(); await is(card(page), 'worn');
  for (const [id, n] of CODES) expect(srv.row(id).metadata.wardrobe.sheet).toMatchObject({ pic: art(n), wear: wearOf(n), body: BODY }); expect(s.notes.length).toBe(4);
  await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(view(page).locator('[data-lw-card]')).toHaveCount(3); expect(await view(page).locator('[data-lw-photo]').evaluateAll(els => els.map(e => e.dataset.lwVia))).toEqual(['pic', 'pic', 'pic']); expect(errors).toEqual([]);
});
test('어두운 화면: 입은 모습도 밝은 바탕', async ({ page }) => {
  await open(page, 412, 860, { dark: true }); await openLook(page); await is(board(page), 'worn');
  const light = await detail(page).locator('.lo-board').evaluate(el => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = getComputedStyle(el).backgroundColor; c.fillRect(0, 0, 1, 1); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return (r * 3 + g * 6 + b) / 10; }); expect(light).toBeGreaterThan(120);
});

for (const [label, width, height] of [['폰 412', 412, 860], ['폴드 접힘 344', 344, 882], ['PC 1280', 1280, 900]]) test(`[입은 모습 | 펼쳐 놓기]: 둘 중 하나만 골라지고 이미 고른 것을 또 눌러도 그대로, '바꿔 보기' 제목 없음(${label})`, async ({ page }) => {
  const { s, errors } = await open(page, width, height, { notes: [...CLOTHES().filter(n => ![BIG, JEANS].includes(n.id)), look(FULL)] }), H = home(page), first = H.locator('[data-lo-look="0"] .lo-flat');
  const pressed = box => box.locator('[data-lo-views] button').evaluateAll(els => els.filter(e => e.getAttribute('aria-pressed') === 'true').map(e => e.textContent));
  await is(first, 'worn'); await expect(view(page).getByText('바꿔 보기', { exact: true })).toHaveCount(0);
  await expect.poll(() => pressed(H)).toEqual(['입은 모습']);
  await chip(H).click(); await is(first, 'worn'); expect(await pressed(H)).toEqual(['입은 모습']);
  await spread(H).click(); await is(first, 'flat'); await expect.poll(() => pressed(H)).toEqual(['펼쳐 놓기']); await expect.poll(() => wornView(s)).toBe(false);
  await spread(H).click(); await is(first, 'flat'); expect(await pressed(H)).toEqual(['펼쳐 놓기']);
  await chip(H).click(); await is(first, 'worn'); await expect.poll(() => pressed(H)).toEqual(['입은 모습']);
  // 한 줄 안에 잘리지 않고 겹치지 않는다.
  const line = await H.locator('.lo-swap-head').evaluate(el => { const r = [...el.querySelectorAll('button')].filter(b => getComputedStyle(b).visibility !== 'hidden').map(b => b.getBoundingClientRect()), h = el.getBoundingClientRect(); return { apart: r.slice(1).every((q, i) => q.left >= r[i].right - 1), inside: r.every(q => q.left >= h.left - 1 && q.right <= h.right + 1), cut: [...el.querySelectorAll('[data-lo-views] button')].some(b => b.scrollWidth > b.clientWidth + 1) }; });
  expect(line).toEqual({ apart: true, inside: true, cut: false });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
});
