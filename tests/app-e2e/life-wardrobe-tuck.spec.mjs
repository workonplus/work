import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { laidIn, reload } from './helpers/wardrobe-lay.mjs';

// 옷장 입은 모습(요청 4862번, 설계 docs/design/wardrobe-worn.md 3-1·3-2절): 안의 옷이 겉옷 밖으로 안 나옴, 셔츠 넣어 입기. 가짜 서버·코드로 그린 가짜 도형 옷(100 × 150칸)만. 화면에 실제로 보이는 색으로 본다.
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]], [KNIT, SHIRT, PANTS, COAT] = [101, 102, 103, 104].map(U), LOOK = U(201);
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), tall = (color, ...boxes) => artPng(boxes.map(b => [...b, color]), 100, 150);
const INK = { red: [200, 30, 40], blue: [60, 110, 220], tan: [205, 175, 110], green: [30, 110, 60], skin: [240, 190, 160] }, arms = (y, h, w = 7) => [[28, y, w, h], [72 - w, y, w, h]];
const PICTURES = { [BODY]: tall(INK.skin, [41, 6, 18, 20], [45, 26, 10, 6], [30, 34, 40, 10], [30, 34, 6, 54], [64, 34, 6, 54], [38, 32, 24, 60], [38, 90, 10, 55], [52, 90, 10, 55]),
  [file('wear', 1)]: tall(INK.red, [28, 31, 44, 12], ...arms(31, 50, 8), [37, 31, 26, 48]), [file('wear', 2)]: tall(INK.blue, [43, 29, 14, 6], [29, 32, 42, 10], ...arms(33, 46, 6), [36, 32, 28, 50]), [file('wear', 3)]: tall(INK.tan, [38, 68, 24, 22], [38, 88, 11, 56], [51, 88, 11, 56]),
  [file('wear', 4)]: tall(INK.green, [43, 30, 4, 6], [53, 30, 4, 6], [29, 34, 17, 10], [54, 34, 17, 10], ...arms(34, 44, 6), [37, 34, 9, 52], [54, 34, 9, 52]), ...Object.fromEntries([1, 2, 3, 4].map(n => [file('flat', n), artPng([[20, 15, 60, 70, [140, 140, 146]]])])) };
const cloth = (id, title, f, n) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { sheet: { code: `A-0${n}`, last: {}, pic: file('flat', n), wear: file('wear', n), body: BODY } } } });
const CLOTHES = () => [cloth(KNIT, '가상 니트', 2, 1), cloth(SHIRT, '가상 셔츠', 2, 2), cloth(PANTS, '가상 바지', 3, 3), cloth(COAT, '가상 점퍼', 6, 4)];
const line = (id, layer) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false }), ALL = [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(KNIT, 'top_out'), line(COAT, 'outer')], ONLY = [line(PANTS, 'bottom'), line(SHIRT, 'top_in')];
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), home = page => view(page).locator('[data-lo-home]'), card = page => view(page).locator(`[data-lw-card="${LOOK}"] .lo-flat`), board = page => detail(page).locator('.lo-board .lo-flat'), today = page => home(page).locator('.lo-look.is-on .lo-flat'), chip = box => box.locator('[data-lo-tuck="in"]'), out = box => box.locator('[data-lo-tuck="out"]'), worn = box => box.locator('[data-lo-worn]'), spread = box => box.locator('[data-lo-spread]'), pick = (box, slot, id = '') => box.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${id}"]`);
async function open(page, width, height, { outfit = ALL, lay = null, before = null, clothes = CLOTHES(), more = [] } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const look = note(LOOK, '가을 출근', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit, ...(lay ? { lay } : {}) } } }), srv = wardrobeServer(page, { folders: [...closet(), folder(6, '겉옷', U(1)), ...more], notes: [...clothes, look], pictures: PICTURES });
  await openHome(page, { menuLayout: null, query: '?view=wardrobe&outfit=all', beforeLoad: async () => { await srv.install(); await before?.(); } }); return { ...srv, errors };
}
const is = (el, way) => expect(el).toHaveAttribute('data-look', way), openLook = async page => { await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await is(board(page), 'worn'); };
// 그림의 점들(100 × 150칸)에 실제로 보이는 색 이름. 겹친 그림을 화면 차례대로 한 캔버스에 합쳐 읽는다.
const inks = (flat, points) => flat.evaluate((el, [points, INK]) => {
  if (!el.querySelector('.lo-on > div')) return []; const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width;
  for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
  return points.map(([px, py]) => { const d = x.getImageData(px * 4 + 2, py * 4 + 2, 1, 1).data; if (d[3] < 60) return 'none'; return Object.entries(INK).map(([n, v]) => [n, v.reduce((s, q, i) => s + Math.abs(q - d[i]), 0)]).sort((a, b) => a[1] - b[1])[0][0]; });
}, [points, INK]);
const sees = (flat, rows) => expect.poll(() => inks(flat, rows.map(r => r[0])), { message: rows.map(r => r[2]).join(' · ') }).toEqual(rows.map(r => r[1]));
const COVERED = [[[31, 32], 'none', '어깨선 위'], [[35, 60], 'none', '왼쪽 소매 틈'], [[64, 60], 'none', '오른쪽 소매 틈'], [[50, 55], 'red', '열린 앞자리'], [[50, 80], 'blue', '니트 아래 셔츠 밑단'], [[32, 79], 'skin', '소매 끝'], [[40, 60], 'green', '앞판'], [[31, 85], 'skin', '손'], [[50, 15], 'skin', '얼굴']];
const OUTSIDE = [[[50, 60], 'blue', '셔츠'], [[50, 75], 'blue', '허리 아래 셔츠'], [[36, 75], 'blue', '셔츠 옆']], INSIDE = [[[50, 60], 'blue', '셔츠'], [[50, 75], 'tan', '바지 허리'], [[36, 75], 'none', '바지 옆'], [[30, 74], 'blue', '소매']];

for (const [label, width, height, hand] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: hand });
  test('겉옷 밖으로 안의 옷이 안 보임: 작은 그림·코디 한 벌·오늘 코디가 모두 같다', async ({ page }) => {
    const { errors } = await open(page, width, height); await is(card(page), 'worn'); await sees(card(page), COVERED);
    const H = home(page); for (const [slot, id] of [['outer', COAT], ['top', KNIT], ['inner', SHIRT], ['bottom', PANTS]]) if (await pick(H, slot, id).getAttribute('aria-pressed') !== 'true') await pick(H, slot, id).click(); await is(today(page), 'worn'); await sees(today(page), COVERED);
    await openLook(page); await sees(board(page), COVERED); // 잘린 자리(소매 틈)를 눌러도 안의 옷 이름표가 뜨지 않는다
    const at = await board(page).evaluate(el => { const r = el.querySelector('.lo-on > div').getBoundingClientRect(), f = el.getBoundingClientRect(); return { x: r.x - f.x + r.width * .355, y: r.y - f.y + r.height * .405 }; }); await board(page).click({ position: at }); await expect(detail(page).locator('[data-lo-tip]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('셔츠 넣어 입기: 켜면 바지 허리가 위에 보이고 서버에 저장되어 새로고침·작은 그림에서도 그대로, 다시 누르면 빼 입기, 저장에 실패하면 되돌림', async ({ page }) => {
    const srv = await open(page, width, height, { outfit: ONLY }), { s, errors } = srv, D = detail(page), lay = () => srv.row(LOOK).metadata.wardrobe.lay; await openLook(page); await sees(board(page), OUTSIDE); await expect(chip(D)).toHaveText('넣어 입기'); await expect(out(D)).toHaveText('빼서 입기'); await expect(chip(D)).toHaveAttribute('aria-pressed', 'false'); await expect(out(D)).toHaveAttribute('aria-pressed', 'true'); expect(lay()).toBe(undefined);
    const where = async () => Promise.all([board(page), D.locator('[data-lo-slots]'), worn(D)].map(async x => { const b = await x.boundingBox(); return [b.x, b.y, b.width, b.height].map(Math.round); })), before = await where();
    await chip(D).click(); await expect(chip(D)).toHaveAttribute('aria-pressed', 'true'); await sees(board(page), INSIDE); expect(await where()).toEqual(before); await expect.poll(() => lay()?.tuck).toBe(true); expect(srv.row(LOOK).metadata.wardrobe.outfit).toEqual(ONLY);
    await reload(page); await is(board(page), 'worn'); await sees(board(page), INSIDE); await expect(chip(D)).toHaveAttribute('aria-pressed', 'true'); await expect(out(D)).toHaveAttribute('aria-pressed', 'false'); await page.goBack(); await sees(card(page), INSIDE); await openLook(page);
    s.fail.add('patch'); await out(D).click(); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); await sees(board(page), INSIDE); await expect(chip(D)).toHaveAttribute('aria-pressed', 'true');
    await out(D).click(); await sees(board(page), OUTSIDE); await expect.poll(() => lay().tuck).toBe(undefined); await reload(page); await sees(board(page), OUTSIDE);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('오늘 코디: 넣어 입기가 새로고침해도 그대로이고 코디로 저장하면 이어진다. 단추가 나와도 옆 단추·아래 줄은 안 움직임', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { outfit: [line(KNIT, 'top_in'), line(PANTS, 'bottom')] }), H = home(page);
    const look = async () => { for (const [slot, id] of [['outer', ''], ['inner', ''], ['top', SHIRT], ['bottom', PANTS]]) { const b = pick(H, slot, id); if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); } await is(today(page), 'worn'); }; await look(); await sees(today(page), OUTSIDE); await expect(chip(H)).toBeVisible();
    const spots = async () => Promise.all([worn(H), H.locator('[data-lo-slots]'), H.locator('.lo-swap-head')].map(async x => { const b = await x.boundingBox(); return [b.x, b.y, b.width, b.height].map(Math.round); })), before = await spots(), gap = await H.locator('.lo-swap-head').evaluate(el => { const r = [...el.querySelectorAll('b,[data-lo-worn],[data-lo-tuck],[data-lo-save]')].map(x => x.getBoundingClientRect()); return { apart: r.slice(1).every((q, i) => q.left >= r[i].right - 1), over: Math.round(r.at(-1).right - el.getBoundingClientRect().right), edges: r.map(q => [Math.round(q.left), Math.round(q.right)]) }; }); expect(gap.apart, JSON.stringify(gap)).toBe(true); test.info().annotations.push({ type: '보고', description: `오늘 코디 줄이 오른쪽 끝을 ${gap.over}px 넘음(글꼴에 따라 다름, 글자 크기는 줄이지 않음)` }); // 폰 412에서 [코디로 저장] 단추 안쪽 여백이 줄 끝을 2px 넘는다(글자는 안 잘림, 보고에 적음)
    await chip(H).click(); await sees(today(page), INSIDE); await expect.poll(() => s.notes.some(n => n.metadata.wardrobe?.lays?.[0]?.tuck === true)).toBe(true); expect(await spots()).toEqual(before);
    await pick(H, 'top', KNIT).click(); await expect(chip(H)).toBeHidden(); expect(await spots()).toEqual(before); await look(); await sees(today(page), INSIDE); await reload(page); await is(today(page), 'worn'); await look(); await sees(today(page), INSIDE); await expect(chip(H)).toHaveAttribute('aria-pressed', 'true');
    await H.locator('[data-lo-save]').click(); await expect.poll(() => s.notes.some(n => /^코디 \d+$/.test(n.title) && n.metadata.wardrobe.lay?.tuck === true)).toBe(true); await sees(today(page), INSIDE); expect(errors).toEqual([]);
  });
});

test('니트 밑의 셔츠를 넣으면 니트 아래로 안 나오고 깃은 그대로. 단추는 셔츠와 하의를 입은 모습으로 볼 때만', async ({ page }) => {
  const { errors } = await open(page, 412, 860), D = detail(page); await openLook(page); await pick(D, 'outer').click(); await sees(board(page), [[[50, 80], 'blue', '셔츠 밑단'], [[50, 29], 'blue', '깃'], [[34, 60], 'red', '소매'], [[36, 60], 'none', '틈'], [[50, 60], 'red', '니트']]);
  await chip(D).click(); await sees(board(page), [[[50, 80], 'tan', '바지'], [[50, 29], 'blue', '깃'], [[50, 60], 'red', '니트'], [[50, 75], 'red', '니트 밑단은 바지 위']]);
  await spread(D).click(); await is(board(page), 'flat'); await expect(chip(D)).toBeHidden(); await worn(D).click(); await is(board(page), 'worn'); await expect(chip(D)).toBeVisible(); await pick(D, 'inner').click(); await expect(chip(D)).toBeHidden(); await sees(board(page), [[[50, 75], 'red', '니트는 빼 입기']]); expect(errors).toEqual([]);
});
test('펼친 그림은 그대로: 넣어 입기를 켜도 놓인 자리가 같고, 자리를 다시 놓아도 넣어 입기가 남는다', async ({ page }) => {
  const srv = await open(page, 1280, 900, { lay: { seed: 7, at: { [SHIRT]: [30, 40, 12], [PANTS]: [66, 70, -8] }, z: [PANTS, SHIRT] }, outfit: ONLY }), D = detail(page); await openLook(page); await spread(D).click(); await is(board(page), 'flat'); const was = await laidIn(board(page));
  await worn(D).click(); await chip(D).click(); await sees(board(page), INSIDE); await spread(D).click(); await is(board(page), 'flat'); expect(await laidIn(board(page))).toEqual(was); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.lay).toEqual({ seed: 7, at: { [SHIRT]: [30, 40, 12], [PANTS]: [66, 70, -8] }, z: [PANTS, SHIRT], tuck: true });
  await D.locator('[data-lo-again]').click(); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.lay.at).toBe(undefined); expect(srv.row(LOOK).metadata.wardrobe.lay.tuck).toBe(true); await worn(D).click(); await sees(board(page), INSIDE); expect(srv.errors).toEqual([]);
});
test('깜박임 없음: 안 자른 그림이 먼저 보이지 않는다(그림이 늦게 와도, 옷을 바꿔도)', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { before: () => page.addInitScript(() => { window.raw = 0; window.seen = 0; new MutationObserver(() => { for (const on of document.querySelectorAll('.lo-on')) { const g = [...on.querySelectorAll('.lo-g')]; if (g.length === 4) { window.seen++; if (g.slice(1, 3).some(x => !x.querySelector('canvas'))) window.raw++; } } }).observe(document, { childList: true, subtree: true }); }) });
  await is(card(page), 'worn'); await openLook(page); await pick(detail(page), 'inner').click(); await pick(detail(page), 'inner', SHIRT).click(); await sees(board(page), COVERED); expect(await page.evaluate(() => [window.seen > 0, window.raw])).toEqual([true, 0]); expect(errors).toEqual([]);
});

test('이름에 셔츠가 없어도 종류가 셔츠면 [넣어 입기]가 나오고, 오늘 코디 이름 앞 아이콘이 종류마다 다르다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { more: [folder(7, '셔츠', U(1))], clothes: [...CLOTHES().filter(n => n.id !== SHIRT), cloth(SHIRT, '가상 흰옷', 7, 2)] }); await is(today(page), 'worn');
  const names = home(page).locator('.lo-look.is-on .lo-look-name > span'); await expect(names).toHaveCount(4);
  const icons = await names.evaluateAll(els => els.map(e => [e.querySelector('svg.lo-kind path').getAttribute('d'), e.querySelector('svg').getBoundingClientRect().width > 10]));
  expect(new Set(icons.map(x => x[0])).size).toBe(4); expect(icons.every(x => x[1])).toBe(true);
  await openLook(page); await expect(chip(detail(page))).toBeVisible(); expect(errors).toEqual([]);
});

// [넣어 입기 | 빼서 입기](요청 4872번): 둘 중 하나 고르기. 입은 모습·펼쳐 놓기와 같은 묶음 모양, 한 줄에 안 잘리고 들어감.
for (const [label, width, height, hand] of [['폴드 344', 344, 800, true], ...SIZES]) test(`넣어 입기 | 빼서 입기 묶음 ${label}: 기본은 빼서 입기, 고르면 서버 저장·새로고침 뒤 유지, 한 줄 안 잘림`, async ({ page }) => {
    const srv = await open(page, width, height, { outfit: ONLY }), { errors } = srv, D = detail(page), H = home(page), lay = () => srv.row(LOOK).metadata.wardrobe.lay;
  const pressed = async (box, sel) => box.locator(sel).evaluateAll(els => els.map(e => e.getAttribute('aria-pressed'))), style = box => box.locator('[data-lo-views] button, [data-lo-tucks] button').evaluateAll(els => els.map(e => { const c = getComputedStyle(e); return [c.fontSize, c.minHeight, Math.round(e.getBoundingClientRect().height)].join('/'); }));
  for (const [slot, id] of [['outer', COAT], ['inner', ''], ['top', SHIRT], ['bottom', PANTS]]) { const b = pick(H, slot, id); if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); } await is(today(page), 'worn');
  await expect(H.locator('[data-lo-tucks]')).toBeVisible(); expect(await pressed(H, '[data-lo-tuck]')).toEqual(['false', 'true']);
  for (const [box, at] of [[H, 'home'], [null, 'detail']]) {
    if (!box) await openLook(page); const B = box ?? D, seg = B.locator('[data-lo-tucks]'); await expect(seg).toBeVisible(); expect(await pressed(B, '[data-lo-tuck]')).toEqual(['false', 'true']);
    const sizes = await style(B); expect(new Set(sizes).size).toBe(1); // 두 묶음의 글자 크기·높이가 같다
    const fit = await B.locator('.lo-swap-head, .lo-swap-sec').first().evaluate(el => { const bs = [...el.querySelectorAll('button')].filter(b => getComputedStyle(b).visibility !== 'hidden'), r = bs.map(b => b.getBoundingClientRect()), h = el.getBoundingClientRect(), mid = q => q.top + q.height / 2; return { oneRow: r.every(q => Math.abs(mid(q) - mid(r[0])) < 6), apart: r.slice(1).every((q, i) => q.left >= r[i].right - 1), inside: r.every(q => q.left >= h.left - 1 && q.right <= h.right + 4), cut: bs.filter(b => b.matches('.ds-seg-btn')).some(b => b.scrollWidth > b.clientWidth + 1), over: Math.round(Math.max(...r.map(q => q.right)) - h.right) }; });
    // 폰 344·412에서는(글꼴에 따라) [코디로 저장]까지 한 줄에 다 안 들어간다(글자 크기를 줄이지 않고 보고만 한다). 그 밖의 크기에서는 모두 한 줄에 들어간다.
    if (width <= 412 && at === 'home') test.info().annotations.push({ type: '보고', description: `${label} 오늘 코디 줄: 오른쪽으로 ${fit.over}px 넘침` });
    else expect.soft(fit, `${label} ${at}`).toMatchObject({ oneRow: true, apart: true, inside: true, cut: false });
  }
  await chip(D).click(); await expect.poll(() => lay()?.tuck).toBe(true); expect(await pressed(D, '[data-lo-tuck]')).toEqual(['true', 'false']); await sees(board(page), INSIDE);
  await reload(page); await is(board(page), 'worn'); expect(await pressed(D, '[data-lo-tuck]')).toEqual(['true', 'false']);
  await out(D).click(); await expect.poll(() => lay()?.tuck).toBe(undefined); await sees(board(page), OUTSIDE); expect(await pressed(D, '[data-lo-tuck]')).toEqual(['false', 'true']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
});
test('셔츠가 없는 코디에서는 넣어 입기 | 빼서 입기 묶음이 안 보인다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { outfit: [line(PANTS, 'bottom'), line(KNIT, 'top_out')] }); await openLook(page); await expect(detail(page).locator('[data-lo-tucks]')).toBeHidden(); await expect(home(page).locator('[data-lo-tucks]')).toBeHidden(); expect(errors).toEqual([]);
});

// [없이] 칸(요청 4873번): 모든 자리 줄 맨 앞에 같은 '없음' 아이콘. 글자 없음·읽기 이름 '없이'·눌러서 고르기 그대로. 없이를 고르면 그림에서 빠지고, 셔츠가 없이면 넣어 입기 묶음도 안 보인다.
test('없이 칸은 모든 자리 줄 맨 앞에 아이콘으로 있고(글자 없음·읽기 이름 없이), 고르면 그림에서 빠진다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { outfit: ALL }), D = detail(page); await openLook(page);
  const slots = D.locator('[data-lo-slot]'), n = await slots.count(); expect(n).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < n; i++) { const none = slots.nth(i).locator('.lo-strip > button').first(); await expect(none).toHaveAttribute('data-lo-pick', ''); await expect(none).toHaveAttribute('aria-label', '없이'); await expect(none).toHaveText(''); await expect(none.locator('svg.lo-none-icon circle')).toHaveCount(1); }
  const icon = D.locator('[data-lo-slot="outer"] .lo-none svg'), box = await icon.boundingBox(); expect(box.width).toBeGreaterThan(10);
  await D.locator('[data-lo-slot="outer"] .lo-none').click(); await expect(D.locator('[data-lo-slot="outer"] .lo-none')).toHaveAttribute('aria-pressed', 'true'); await expect(D.locator('[data-lo-slot="outer"] [data-lo-now]')).toHaveText('없이'); await sees(board(page), [[[50, 60], 'red', '니트(점퍼 빠짐)']]);
  await D.locator('[data-lo-slot="inner"] .lo-none').click(); await expect(chip(D)).toBeHidden(); await sees(board(page), [[[50, 75], 'red', '니트 밑에 셔츠 없음']]);
  await pick(D, 'inner', SHIRT).click(); await expect(chip(D)).toBeVisible(); expect(errors).toEqual([]);
});
