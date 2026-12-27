import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { bigPic, enlarge, full, laidIn, reload, shrink } from './helpers/wardrobe-lay.mjs';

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
async function open(page, width, height, { outfit = ALL, lay = null, before = null, clothes = CLOTHES(), more = [], pictures = {} } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const look = note(LOOK, '가을 출근', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit, ...(lay ? { lay } : {}) } } }), srv = wardrobeServer(page, { folders: [...closet(), folder(6, '겉옷', U(1)), ...more], notes: [...clothes, look], pictures: { ...PICTURES, ...pictures } });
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
    const { errors } = await open(page, width, height); await card(page).scrollIntoViewIfNeeded(); await is(card(page), 'worn'); await sees(card(page), COVERED);
    const H = home(page); for (const [slot, id] of [['outer', COAT], ['knit', KNIT], ['shirt', SHIRT], ['bottom', PANTS]]) if (await pick(H, slot, id).getAttribute('aria-pressed') !== 'true') await pick(H, slot, id).click(); await is(today(page), 'worn'); await sees(today(page), COVERED);
    await openLook(page); await sees(board(page), COVERED); // 잘린 자리(소매 틈)를 눌러도 안의 옷 이름표가 뜨지 않는다
    await enlarge(page, detail(page).locator('[data-lo-board]')); const at = await bigPic(page).evaluate(el => { const r = el.querySelector('.lo-on > div').getBoundingClientRect(), f = el.getBoundingClientRect(); return { x: r.x - f.x + r.width * .355, y: r.y - f.y + r.height * .405 }; }); await bigPic(page).click({ position: at }); await expect(full(page).locator('[data-lo-tip]')).toHaveCount(0); await shrink(page);
    expect(errors).toEqual([]);
  });

  test('셔츠 넣어 입기: 켜면 바지 허리가 위에 보이고 서버에 저장되어 새로고침·작은 그림에서도 그대로, 다시 누르면 빼 입기, 저장에 실패하면 되돌림', async ({ page }) => {
    const srv = await open(page, width, height, { outfit: ONLY }), { s, errors } = srv, D = detail(page), lay = () => srv.row(LOOK).metadata.wardrobe.lay; await openLook(page); await sees(board(page), OUTSIDE); await expect(chip(D)).toHaveText('넣입'); await expect(out(D)).toHaveText('빼입'); await expect(chip(D)).toHaveAttribute('aria-pressed', 'false'); await expect(out(D)).toHaveAttribute('aria-pressed', 'true'); expect(lay()).toBe(undefined);
    const where = async () => Promise.all([board(page), D.locator('[data-lo-slots]'), worn(D)].map(async x => { const b = await x.boundingBox(); return [b.x, b.y, b.width, b.height].map(Math.round); })), before = await where();
    await chip(D).click(); await expect(chip(D)).toHaveAttribute('aria-pressed', 'true'); await sees(board(page), INSIDE); expect(await where()).toEqual(before); await expect.poll(() => lay()?.tuck).toBe(true); expect(srv.row(LOOK).metadata.wardrobe.outfit).toEqual(ONLY);
    await reload(page); await is(board(page), 'worn'); await sees(board(page), INSIDE); await expect(chip(D)).toHaveAttribute('aria-pressed', 'true'); await expect(out(D)).toHaveAttribute('aria-pressed', 'false'); await page.goBack(); await sees(card(page), INSIDE); await openLook(page);
    s.fail.add('patch'); await out(D).click(); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); await sees(board(page), INSIDE); await expect(chip(D)).toHaveAttribute('aria-pressed', 'true');
    await out(D).click(); await sees(board(page), OUTSIDE); await expect.poll(() => lay().tuck).toBe(undefined); await reload(page); await sees(board(page), OUTSIDE);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('오늘 코디: 넣어 입기가 새로고침해도 그대로이고 코디로 저장하면 이어진다. 단추가 나와도 옆 단추·아래 줄은 안 움직임', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { outfit: [line(KNIT, 'top_in'), line(PANTS, 'bottom')] }), H = home(page);
    const look = async () => { for (const [slot, id] of [['outer', ''], ['knit', ''], ['shirt', SHIRT], ['bottom', PANTS]]) { const b = pick(H, slot, id); if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); } await is(today(page), 'worn'); }; await look(); await sees(today(page), OUTSIDE); await expect(chip(H)).toBeVisible();
    const spots = async () => Promise.all([worn(H), H.locator('[data-lo-slots]'), H.locator('.lo-swap-head')].map(async x => { const b = await x.boundingBox(); return [b.x, b.y, b.width, b.height].map(Math.round); })), before = await spots(), gap = await H.locator('.lo-swap-head').evaluate(el => { const r = [...el.querySelectorAll('b,[data-lo-worn],[data-lo-tuck],[data-lo-save]')].map(x => x.getBoundingClientRect()); return { apart: r.slice(1).every((q, i) => q.left >= r[i].right - 1), over: Math.round(r.at(-1).right - el.getBoundingClientRect().right), edges: r.map(q => [Math.round(q.left), Math.round(q.right)]) }; }); expect(gap.apart, JSON.stringify(gap)).toBe(true); expect(gap.over, JSON.stringify(gap)).toBeLessThanOrEqual(0);
    await chip(H).click(); await sees(today(page), INSIDE); await expect.poll(() => s.notes.some(n => n.metadata.wardrobe?.lays?.[0]?.tuck === true)).toBe(true); expect(await spots()).toEqual(before);
    await pick(H, 'knit', KNIT).click(); await pick(H, 'shirt').click(); await expect(chip(H)).toBeHidden(); expect(await spots()).toEqual(before); await look(); await sees(today(page), INSIDE); await reload(page); await is(today(page), 'worn'); await look(); await sees(today(page), INSIDE); await expect(chip(H)).toHaveAttribute('aria-pressed', 'true');
    await H.locator('[data-lo-save]').click(); await expect.poll(() => s.notes.some(n => /^코디 \d+$/.test(n.title) && n.metadata.wardrobe.lay?.tuck === true)).toBe(true); await sees(today(page), INSIDE); expect(errors).toEqual([]);
  });
});

test('니트 밑의 셔츠를 넣으면 니트 아래로 안 나오고 깃은 그대로. 단추는 셔츠와 하의를 입은 모습으로 볼 때만', async ({ page }) => {
  const { errors } = await open(page, 412, 860), D = detail(page); await openLook(page); await pick(D, 'outer').click(); await sees(board(page), [[[50, 80], 'blue', '셔츠 밑단'], [[50, 29], 'blue', '깃'], [[34, 60], 'red', '소매'], [[36, 60], 'none', '틈'], [[50, 60], 'red', '니트']]);
  await chip(D).click(); await sees(board(page), [[[50, 80], 'tan', '바지'], [[50, 29], 'blue', '깃'], [[50, 60], 'red', '니트'], [[50, 75], 'red', '니트 밑단은 바지 위']]);
  await spread(D).click(); await is(board(page), 'flat'); await expect(chip(D)).toBeHidden(); await worn(D).click(); await is(board(page), 'worn'); await expect(chip(D)).toBeVisible(); await pick(D, 'shirt').click(); await expect(chip(D)).toBeHidden(); await sees(board(page), [[[50, 75], 'red', '니트는 빼 입기']]); expect(errors).toEqual([]);
});
// 얼굴·손은 옷 위, 깃은 목 위(설계 3-3절): 깃이 얼굴 아래쪽까지 올라온 셔츠로, 어깨가 각진 몸과 완만한 몸 둘 다.
const HIGH = tall(INK.blue, [40, 23, 20, 12], [29, 34, 42, 10], ...arms(34, 54, 8), [36, 32, 28, 50]), SLOPE_AT = [...[[10, 6], [12, 10], [14, 14], [17, 16], [24, 16], [25, 14], [27, 12], [29, 10], [33, 14], [34, 18], [35, 22], [36, 26], [37, 32], [39, 36], [42, 38]].flatMap(([y, w], i, all) => [[50 - w / 2, y, w, (all[i + 1]?.[0] ?? 45) - y]]), [30, 45, 6, 45], [64, 45, 6, 45], [38, 45, 24, 45], [38, 90, 10, 55], [52, 90, 10, 55]], SLOPE = tall(INK.skin, ...SLOPE_AT);
for (const [name, body] of [['각진 어깨', null], ['완만한 어깨', SLOPE]]) test(`얼굴·손은 옷 위, 깃은 목 위: ${name}`, async ({ page }) => {
  const { errors } = await open(page, 412, 860, { outfit: ONLY, pictures: { [file('wear', 2)]: HIGH, ...(body ? { [BODY]: body } : {}) } }); await openLook(page);
  await sees(board(page), [[[50, 15], 'skin', '얼굴'], [[50, 24], 'skin', '깃이 덮은 턱'], [[50, 30], 'blue', '목 위의 깃'], [[50, 33], 'blue', '깃 아래'], [[32, 60], 'blue', '소매'], [[32, 86], 'skin', '소매가 덮은 손'], [[50, 86], 'tan', '손 사이 바지'], [[50, 60], 'blue', '몸통']]); expect(errors).toEqual([]);
});
test('몸 그림에 떨어진 무늬·점·선이 남아도 양손이 소매 위로 나오고, 그 무늬는 그려지지 않으며 사람 크기도 그대로', async ({ page }) => {
  const parts = SLOPE_AT.map(b => [...b, INK.skin]), faint = [...INK.green, 140], marks = [[83, 130, 5, 6, faint], [23, 120, 1, 1, INK.green], [25, 100, 1, 1, INK.green], [80, 20, 1, 30, faint]];
  const { errors } = await open(page, 412, 860, { outfit: ONLY, pictures: { [file('wear', 2)]: HIGH, [BODY]: artPng([...parts, ...marks], 100, 150) } }); await openLook(page);
  await sees(board(page), [[[32, 86], 'skin', '왼손'], [[67, 86], 'skin', '오른손'], [[50, 86], 'tan', '손 사이 바지'], [[50, 24], 'skin', '턱'], [[50, 30], 'blue', '깃'], [[85, 133], 'none', '별 무늬'], [[23, 120], 'none', '점'], [[25, 100], 'none', '점 둘'], [[80, 30], 'none', '선']]);
  expect(await board(page).locator('.lo-on').evaluate(el => el.style.aspectRatio.split('/').map(v => Math.round(Number(v)))[0]), '무늬 때문에 그림 칸이 넓어지지 않음').toBe(500); expect(errors).toEqual([]);
});
// 모자·소품(요청 4885번 검증): 몸에 걸친 옷이 아니므로 어깨 윤곽·드러난 팔이 모자나 가방이 있어도 없을 때와 같다.
for (const [why, hatOn, bagOn] of [['없음', false, false], ['모자', true, false], ['가방', false, true]]) test(`모자·가방을 더해도 어깨 옆 윤곽선이 안 비치고 목 빈틈은 메워지며, 가방 옆 맨팔은 그대로(${why})`, async ({ page }) => {
  // 400 × 600칸(한 칸 = 2.5): 100칸 그림은 늘리며 가장자리가 번져 얇은 윤곽을 잴 수 없다. 몸 어깨는 136줄, 셔츠 어깨는 140줄(10칸 낮음)
  const HAT = U(105), BAG = U(106), big = (color, ...boxes) => artPng(boxes.map(b => [...b, color]), 400, 600), body = big(INK.skin, [164, 24, 72, 80], [180, 104, 40, 34], [120, 136, 160, 40], [120, 136, 24, 216], [256, 136, 24, 216], [152, 130, 96, 240], [152, 360, 40, 220], [208, 360, 40, 220]);
  const low = big(INK.blue, [160, 118, 10, 44], [230, 118, 10, 44], [170, 130, 10, 32], [220, 130, 10, 32], [114, 140, 54, 46], [232, 140, 54, 46], [144, 160, 112, 168], [114, 140, 32, 64], [254, 140, 32, 64]), hat = big(INK.green, [152, 8, 96, 36], [132, 36, 136, 12]), bag = big(INK.tan, [262, 240, 60, 80]);
  const clothes = [...CLOTHES(), cloth(HAT, '가상 모자', 7, 5), cloth(BAG, '가상 가방', 8, 6)], more = [folder(7, '모자', U(1)), folder(8, '가방', U(1))], pictures = { [BODY]: body, [file('wear', 2)]: low, [file('wear', 5)]: hat, [file('wear', 6)]: bag, [file('flat', 5)]: artPng([[20, 15, 60, 70, INK.green]]), [file('flat', 6)]: artPng([[20, 15, 60, 70, INK.tan]]) };
  const rows = [[[31, 34], 'none', '왼쪽 어깨 윤곽'], [[33, 34], 'none', '왼쪽 어깨 윤곽 안쪽'], [[68, 34], 'none', '오른쪽 어깨 윤곽'], [[50, 15], 'skin', '얼굴'], [[50, 33], 'skin', '목'], [[43, 30], 'fill', '왼쪽 목 빈틈'], [[56, 30], 'fill', '오른쪽 목 빈틈'], [[64, 68], 'skin', '가방 옆 맨팔'], [[50, 60], 'blue', '셔츠']];
  const extra = [...(hatOn ? [line(HAT, 'hat')] : []), ...(bagOn ? [line(BAG, 'acc')] : [])], { errors } = await open(page, 412, 860, { outfit: [...ONLY, ...extra], clothes, more, pictures }); await openLook(page); await expect(board(page).locator('.lo-g')).toHaveCount(2 + extra.length);
  // 메운 자리는 어둡게 한 셔츠 색이라 배경도 살도 아니다
  await expect.poll(async () => (await inks(board(page), rows.map(r => r[0]))).map((ink, i) => (rows[i][1] === 'fill' && !['none', 'skin'].includes(ink) ? 'fill' : ink)), { message: rows.map(r => r[2]).join(' · ') }).toEqual(rows.map(r => r[1])); expect(errors).toEqual([]);
});
// 목 둘레(설계 3-1 '목 위'): 셔츠 깃(43~46·54~57칸, 29줄부터)이 겉옷 깃 위·바깥으로 안 솟고 깃 사이는 보인다. 터틀넥 위로는 안 보이고, 깃 없는 라운드 위로는 그대로 선다.
const NECK = (() => {
  const shirt = tall(INK.blue, [43, 29, 3, 8], [54, 29, 3, 8], [46, 32, 8, 6], [29, 34, 42, 10], ...arms(34, 45), [36, 32, 28, 50]), coat = (top, y = top + 3) => tall(INK.green, [41, top, 5, 6], [54, top, 5, 6], [28, y, 18, 10], [54, y, 18, 10], ...arms(y, 45), [36, y, 10, 52], [54, y, 10, 52]);
  const vest = () => tall(INK.green, [36, 34, 10, 52], [54, 34, 10, 52]);
  const knit = (...neck) => tall(INK.red, [28, 35, 17, 12], [55, 35, 17, 12], ...arms(35, 45), [36, 41, 28, 38], ...neck), round = knit(), turtle = knit([43, 32, 14, 10]), above = ink => [[[45, 30], ink, '왼쪽 깃 위'], [[54, 30], ink, '오른쪽 깃 위']];
  return { shirt, buttoned: tall(INK.blue, [43, 29, 3, 8], [54, 29, 3, 8], [45, 31, 10, 6], [29, 34, 42, 10], ...arms(34, 45), [36, 32, 28, 50]), cases: [
    ['겉옷 + 라운드 니트', coat(32), round, '가상 점퍼', [...above('skin'), [[47, 36], 'blue', '깃 사이'], [[50, 60], 'red', '니트']]],
    ['깃이 낮은 겉옷 + 라운드 니트', coat(35, 36), round, '가상 점퍼', [...above('skin'), [[47, 37], 'blue', '깃 사이'], [[50, 60], 'red', '니트']]],
    ['깃이 낮은 겉옷 + 목까지 채운 셔츠', coat(35, 36), null, '가상 점퍼', [...above('skin'), [[50, 32], 'skin', '깃보다 위의 셔츠 앞'], [[50, 40], 'blue', '셔츠']]],
    ['깃 없는 겉옷(이름에 카디건) + 라운드 니트', coat(35, 36), round, '가상 울 카디건', [...above('blue'), [[47, 37], 'blue', '목선 안'], [[50, 60], 'red', '니트']]],
    ['조끼(이름에 말이 없어도 소매가 없음)', vest(), null, '가상 겉옷', [...above('blue'), [[44, 32], 'blue', '셔츠 깃'], [[50, 40], 'blue', '앞자리'], [[40, 60], 'green', '조끼'], [[32, 60], 'blue', '셔츠 소매']]],
    ['집업 조끼', vest(), null, '가상 집업 패딩 조끼', [...above('blue'), [[40, 60], 'green', '조끼']]],
    ['카라 조끼', vest(), null, '가상 카라 조끼', [...above('skin'), [[50, 40], 'blue', '앞자리'], [[40, 60], 'green', '조끼']]],
    ['겉옷 + 터틀넥', coat(32), turtle, '가상 점퍼', [...above('skin'), [[47, 36], 'red', '터틀넥']]],
    ['터틀넥만', null, turtle, '', [[[43, 30], 'none', '터틀넥 위 왼쪽'], [[56, 30], 'none', '터틀넥 위 오른쪽'], [[50, 36], 'red', '터틀넥']]],
    ['라운드 니트만', null, round, '', [[[43, 30], 'blue', '왼쪽 깃'], [[56, 30], 'blue', '오른쪽 깃'], [[50, 37], 'blue', '목선 안'], [[50, 60], 'red', '니트']]]
  ] };
})();
for (const [why, coat, knit, name, rows] of NECK.cases) test(`목 둘레: ${why}`, async ({ page }) => {
  const { errors } = await open(page, 412, 860, { outfit: ALL.filter(r => (coat || r.note_id !== COAT) && (knit || r.note_id !== KNIT)), clothes: CLOTHES().map(n => (n.id === COAT && name ? { ...n, title: name } : n)), pictures: { ...(knit ? { [file('wear', 1)]: knit } : {}), [file('wear', 2)]: knit ? NECK.shirt : NECK.buttoned, ...(coat ? { [file('wear', 4)]: coat } : {}) } }); await openLook(page);
  await sees(board(page), rows); expect(errors).toEqual([]);
});
for (const [why, dip, want] of [['앞 허리단이 맨 위인 바지는 허리단이 그대로 보인다', 0, 'green'], ['뒤 허리단이 보이는 바지는 그 자리에 셔츠가 보인다', 6, 'blue']]) test(`넣어 입기: ${why}`, async ({ page }) => {
  // 400 × 600칸(한 칸 = 2.5). 허리단 바탕은 초록, 아래는 황토. dip = 앞 허리선이 가운데에서 처진 깊이(옆 끝은 윗선에서 만남), 그 위는 뒤 허리단(빨강)
  const DARK = [40, 30, 20], across = Array.from({ length: 104 }, (_, i) => 148 + i), sag = x => 1 - ((x + .5 - 200) / 52) ** 2;
  const pants = artPng([[148, 280, 104, 300, INK.tan], ...across.flatMap(x => { const y = 280 + Math.round(dip * sag(x)), low = 280 + Math.round(8 + (dip + 4) * sag(x)); return [[x, 280, 1, y - 280, INK.red], [x, y, 1, low - y, INK.green], [x, y, 1, 1, DARK], [x, low, 1, 1, DARK], [x, 280, 1, 1, DARK]]; })], 400, 600);
  const { errors } = await open(page, 412, 860, { outfit: ONLY, lay: { seed: 1, tuck: true }, pictures: { [file('wear', 3)]: pants } }); await openLook(page);
  await sees(board(page), [[[50, 65], 'blue', '셔츠'], [[45, 70], want, '허리 맨 윗줄 왼쪽'], [[55, 70], want, '허리 맨 윗줄 오른쪽'], [[50, 72], 'green', '앞 허리단'], [[50, 80], 'tan', '바지']]); expect(errors).toEqual([]);
});
test('펼친 그림은 그대로: 넣어 입기를 켜도 놓인 자리가 같고, 자리를 다시 놓아도 넣어 입기가 남는다', async ({ page }) => {
  const srv = await open(page, 1280, 900, { lay: { seed: 7, at: { [SHIRT]: [30, 40, 12], [PANTS]: [66, 70, -8] }, z: [PANTS, SHIRT] }, outfit: ONLY }), D = detail(page); await openLook(page); await spread(D).click(); await is(board(page), 'flat'); const was = await laidIn(board(page));
  await worn(D).click(); await chip(D).click(); await sees(board(page), INSIDE); await spread(D).click(); await is(board(page), 'flat'); expect(await laidIn(board(page))).toEqual(was); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.lay).toEqual({ seed: 7, at: { [SHIRT]: [30, 40, 12], [PANTS]: [66, 70, -8] }, z: [PANTS, SHIRT], tuck: true });
  await D.locator('[data-lo-again]').click(); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.lay.at).toBe(undefined); expect(srv.row(LOOK).metadata.wardrobe.lay.tuck).toBe(true); await worn(D).click(); await sees(board(page), INSIDE); expect(srv.errors).toEqual([]);
});
test('깜박임 없음: 안 자른 그림이 먼저 보이지 않는다(그림이 늦게 와도, 옷을 바꿔도)', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { before: () => page.addInitScript(() => { window.raw = 0; window.seen = 0; new MutationObserver(() => { for (const on of document.querySelectorAll('.lo-on')) { const g = [...on.querySelectorAll('.lo-g')]; if (g.length === 4) { window.seen++; if (g.slice(1, 3).some(x => !x.querySelector('canvas'))) window.raw++; } } }).observe(document, { childList: true, subtree: true }); }) });
  await card(page).scrollIntoViewIfNeeded(); await is(card(page), 'worn'); await openLook(page); await pick(detail(page), 'shirt').click(); await pick(detail(page), 'shirt', SHIRT).click(); await sees(board(page), COVERED); expect(await page.evaluate(() => [window.seen > 0, window.raw])).toEqual([true, 0]); expect(errors).toEqual([]);
});

test('이름에 셔츠가 없어도 종류가 셔츠면 [넣어 입기]가 나오고, 오늘 코디 이름 앞 아이콘이 종류마다 다르다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { more: [folder(7, '셔츠', U(1))], clothes: [...CLOTHES().filter(n => n.id !== SHIRT), cloth(SHIRT, '가상 흰옷', 7, 2)] }); await is(today(page), 'worn');
  const names = home(page).locator('.lo-look.is-on .lo-look-name > span'); await expect(names).toHaveCount(4);
  const icons = await names.evaluateAll(els => els.map(e => [e.querySelector('svg.lo-kind path').getAttribute('d'), e.querySelector('svg').getBoundingClientRect().width > 10]));
  expect(new Set(icons.map(x => x[0])).size).toBe(4); expect(icons.every(x => x[1])).toBe(true);
  await openLook(page); await expect(chip(detail(page))).toBeVisible(); expect(errors).toEqual([]);
});

// [넣입] [빼입](요청 4872번, 읽기 이름은 넣어 입기·빼서 입기): 테두리 없는 글자 단추 둘, 고른 쪽만 진하다. 한 줄에 안 잘리고 들어감.
for (const [label, width, height, hand] of [['폴드 344', 344, 800, true], ...SIZES]) test(`넣어 입기·빼서 입기 단추 ${label}: 기본은 빼서 입기, 고르면 서버 저장·새로고침 뒤 유지, 한 줄 안 잘림`, async ({ page }) => {
    const srv = await open(page, width, height, { outfit: ONLY }), { errors } = srv, D = detail(page), H = home(page), lay = () => srv.row(LOOK).metadata.wardrobe.lay;
  const pressed = async (box, sel) => box.locator(sel).evaluateAll(els => els.map(e => e.getAttribute('aria-pressed'))), style = box => box.locator('[data-lo-tuck]').evaluateAll(els => els.map(e => { const c = getComputedStyle(e); return [c.fontSize, c.minHeight, Math.round(e.getBoundingClientRect().height)].join('/'); }));
  for (const [slot, id] of [['outer', COAT], ['knit', ''], ['shirt', SHIRT], ['bottom', PANTS]]) { const b = pick(H, slot, id); if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); } await is(today(page), 'worn');
  await expect(H.locator('[data-lo-tucks]')).toBeVisible(); expect(await pressed(H, '[data-lo-tuck]')).toEqual(['false', 'true']);
  for (const [box, at] of [[H, 'home'], [null, 'detail']]) {
    if (!box) await openLook(page); const B = box ?? D, seg = B.locator('[data-lo-tucks]'); await expect(seg).toBeVisible(); expect(await pressed(B, '[data-lo-tuck]')).toEqual(['false', 'true']);
    const sizes = await style(B); expect(new Set(sizes).size).toBe(1); // 두 묶음의 글자 크기·높이가 같다
    const fit = await B.locator('.lo-swap-head, .lo-swap-sec').first().evaluate(el => { const bs = [...el.querySelectorAll('button')].filter(b => getComputedStyle(b).visibility !== 'hidden'), r = bs.map(b => b.getBoundingClientRect()), h = el.getBoundingClientRect(), mid = q => q.top + q.height / 2; return { oneRow: r.every(q => Math.abs(mid(q) - mid(r[0])) < 6), apart: r.slice(1).every((q, i) => q.left >= r[i].right - 1), inside: r.every(q => q.left >= h.left - 1 && q.right <= h.right + 1), cut: bs.filter(b => b.matches('.ds-seg-btn,.ds-chip')).some(b => b.scrollWidth > b.clientWidth + 1), over: Math.round(Math.max(...r.map(q => q.right)) - h.right) }; });
    expect(fit, `${label} ${at} 줄 끝 넘침 ${fit.over}px`).toMatchObject({ oneRow: true, apart: true, inside: true, cut: false }); expect(fit.over, `${label} ${at} 줄 끝 넘침 px`).toBeLessThanOrEqual(0);
  }
  await chip(D).click(); await expect.poll(() => lay()?.tuck).toBe(true); expect(await pressed(D, '[data-lo-tuck]')).toEqual(['true', 'false']); await sees(board(page), INSIDE);
  await reload(page); await is(board(page), 'worn'); expect(await pressed(D, '[data-lo-tuck]')).toEqual(['true', 'false']);
  await out(D).click(); await expect.poll(() => lay()?.tuck).toBe(undefined); await sees(board(page), OUTSIDE); expect(await pressed(D, '[data-lo-tuck]')).toEqual(['false', 'true']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
});
test('셔츠가 없는 코디에서는 넣어 입기·빼서 입기 단추가 안 보인다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { outfit: [line(PANTS, 'bottom'), line(KNIT, 'top_out')] }); await openLook(page); await expect(detail(page).locator('[data-lo-tucks]')).toBeHidden(); await expect(home(page).locator('[data-lo-tucks]')).toBeHidden(); expect(errors).toEqual([]);
});

// [없이] 칸(요청 4873번): 모든 자리 줄 맨 앞에 같은 '없음' 아이콘. 글자 없음·읽기 이름 '없이'·눌러서 고르기 그대로. 없이를 고르면 그림에서 빠지고, 셔츠가 없이면 넣어 입기 묶음도 안 보인다.
test('없이 칸은 모든 자리 줄 맨 앞에 아이콘으로 있고(글자 없음·읽기 이름 없이), 고르면 그림에서 빠진다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { outfit: ALL }), D = detail(page); await openLook(page);
  const slots = D.locator('[data-lo-slot]'), n = await slots.count(); expect(n).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < n; i++) { const none = slots.nth(i).locator('.lo-strip > button').first(); await expect(none).toHaveAttribute('data-lo-pick', ''); await expect(none).toHaveAttribute('aria-label', '없이'); await expect(none).toHaveText(''); await expect(none.locator('svg.lo-none-icon circle')).toHaveCount(1); }
  const icon = D.locator('[data-lo-slot="outer"] .lo-none svg'), box = await icon.boundingBox(); expect(box.width).toBeGreaterThan(10);
  await D.locator('[data-lo-slot="outer"] .lo-none').click(); await expect(D.locator('[data-lo-slot="outer"] .lo-none')).toHaveAttribute('aria-pressed', 'true'); await expect(D.locator('[data-lo-slot="outer"] [data-lo-now]')).toHaveText('없이'); await sees(board(page), [[[50, 60], 'red', '니트(점퍼 빠짐)']]);
  await D.locator('[data-lo-slot="shirt"] .lo-none').click(); await expect(chip(D)).toBeHidden(); await sees(board(page), [[[50, 75], 'red', '니트 밑에 셔츠 없음']]);
  await pick(D, 'shirt', SHIRT).click(); await expect(chip(D)).toBeVisible(); expect(errors).toEqual([]);
});

// 자리는 종류(요청 4873번): 겉옷·니트·셔츠·티셔츠·하의 줄, 줄마다 그 종류만. 니트를 [없이]로 해도 셔츠는 셔츠 줄 그대로(위로 안 올라감). 입은 모습 겹침은 티셔츠(맨 안) → 셔츠 → 니트 → 겉옷.
const TEE = U(105), withTee = () => [...CLOTHES(), cloth(TEE, '가상 흰 티셔츠', 2, 2)];
test('줄은 종류: 이름·차례, 니트 줄엔 니트만·셔츠 줄엔 셔츠만, 옛 코디(안쪽·바깥 상의)도 제 종류 줄에', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { outfit: ALL, clothes: withTee() }), D = detail(page); await openLook(page);
  await expect(D.locator('[data-lo-slot] .lo-slot-head .lw-label')).toHaveText(['겉옷', '미드레이어', '셔츠', '티셔츠·맨투맨', '하의', '모자', '소품']);
  for (const [slot, has, not] of [['knit', [KNIT], [SHIRT, TEE]], ['shirt', [SHIRT], [KNIT, TEE]], ['tee', [TEE], [KNIT, SHIRT]]]) { for (const id of has) await expect(pick(D, slot, id)).toHaveCount(1); for (const id of not) await expect(pick(D, slot, id)).toHaveCount(0); }
  await expect(pick(D, 'knit', KNIT)).toHaveAttribute('aria-pressed', 'true'); await expect(pick(D, 'shirt', SHIRT)).toHaveAttribute('aria-pressed', 'true'); await expect(pick(D, 'tee')).toHaveAttribute('aria-pressed', 'true'); expect(s.writes).toEqual([]);
  // 니트 [없이]: 셔츠는 셔츠 줄에 남고 니트 줄은 비어 있다. 저장은 새 형식(종류 자리)
  await pick(D, 'knit').click(); await expect(pick(D, 'knit')).toHaveAttribute('aria-pressed', 'true'); await expect(pick(D, 'shirt', SHIRT)).toHaveAttribute('aria-pressed', 'true'); await expect(D.locator('[data-lo-slot="knit"] [data-lo-now]')).toHaveText('없이');
  await expect.poll(() => s.notes.find(n => n.id === LOOK).metadata.wardrobe.outfit.map(r => [r.note_id, r.layer])).toEqual([[PANTS, 'bottom'], [SHIRT, 'shirt'], [COAT, 'outer']]); expect(errors).toEqual([]);
});
test('티셔츠는 셔츠 안쪽: 입은 모습에서 하의 → 티셔츠 → 셔츠 → 니트 → 겉옷 차례로 겹치고, 티셔츠만으로는 넣어 입기가 없다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { outfit: [...ALL, line(TEE, 'tee')], clothes: withTee() }), D = detail(page); await openLook(page);
  const order = () => board(page).locator('.lo-on .lo-g').evaluateAll(els => els.map(e => e.dataset.loG));
  await expect.poll(order).toEqual([PANTS, TEE, SHIRT, KNIT, COAT]); await expect(chip(D)).toBeVisible();
  await pick(D, 'shirt').click(); await expect.poll(order).toEqual([PANTS, TEE, KNIT, COAT]); await expect(chip(D)).toBeHidden(); expect(errors).toEqual([]);
});

// 어깨선(설계 3-3 '어깨 높이'): 깃 없이 목 옆부터 부푼 겉옷이 턱 옆까지 솟지 않고 몸의 어깨선 조금 위에 놓인다. 400 × 600칸(한 칸 = 2.5), 줄마다 가운데에서의 반폭으로 그린 가짜 도형.
const HIGH_SHOULDER = (() => {
  const at = (rows, y) => { for (let i = 1; i < rows.length; i++) if (y >= rows[i - 1][0] && y <= rows[i][0]) return rows[i - 1][1] + (rows[i][1] - rows[i - 1][1]) * (y - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]); return 0; };
  // big = 목 자리(281줄)를 두고 넓게 그린 그림(앱이 1.15배로 줄여 겹침)
  const part = (color, outer, inner = null, big = 1) => Array.from({ length: 600 }, (_, y) => { const yy = 281 + ((y + .5) * 2.5 - 281) / big, o = Math.round(at(outer, yy) * big / 2.5), n = inner ? Math.round(at(inner, yy) * big / 2.5) : 0; return o <= n ? [] : n ? [[200 - o, y, o - n, 1, color], [200 + n, y, o - n, 1, color]] : [[200 - o, y, o * 2, 1, color]]; }).flat();
  const png = (...parts) => artPng(parts.flat(), 400, 600), FRONT = [[281, 48], [340, 28], [867, 28]], FLEECE = [[281, 85], [290, 102], [306, 136], [323, 158], [348, 181], [425, 212], [633, 240], [842, 228], [843, 155], [867, 155]];
  const body = png(part(INK.skin, [[75, 40], [120, 85], [230, 82], [290, 50], [300, 42], [330, 42], [385, 165], [430, 190], [880, 212]], null), part(INK.skin, [[860, 110], [1450, 100]], [[860, 0], [900, 0], [901, 12], [1450, 25]]));
  const knit = png(part(INK.red, [[335, 60], [390, 168], [440, 195], [820, 214], [821, 150], [840, 150]], [[335, 45], [365, 0]])), coat = big => png(part(INK.green, FLEECE, FRONT, big)), pants = png(part(INK.tan, [[700, 115], [860, 125], [1420, 130]], [[700, 0], [900, 0], [901, 10], [1420, 25]]));
  // 깃이 선 겉옷: 어깨는 몸 조금 위, 깃만 목 옆에 높다
  const collar = png(part(INK.green, [[285, 80], [345, 90], [361, 160], [385, 185], [440, 205], [842, 215], [843, 150], [867, 150]], FRONT));
  return { knit, body, pants, coat, collar };
})();
for (const [label, width, height] of SIZES) for (const [why, coat, rows] of [
  ['목 옆부터 솟은 겉옷', HIGH_SHOULDER.coat(1), [[[39, 30], 'none', '왼쪽 턱 옆'], [[60, 30], 'none', '오른쪽 턱 옆'], [[33, 34], 'none', '왼쪽 어깨 위'], [[66, 34], 'none', '오른쪽 어깨 위']]],
  ['몸보다 넓게 그린 겉옷(줄여서 겹침)', HIGH_SHOULDER.coat(1.3), [[[39, 30], 'none', '왼쪽 턱 옆'], [[60, 30], 'none', '오른쪽 턱 옆']]],
  ['깃이 선 겉옷은 그대로', HIGH_SHOULDER.collar, [[[43, 29], 'green', '왼쪽 깃'], [[56, 29], 'green', '오른쪽 깃'], [[39, 30], 'none', '깃 밖']]]
]) test(`어깨 높이 ${label}: ${why}`, async ({ page }) => {
  const { errors } = await open(page, width, height, { outfit: ALL.filter(r => r.note_id !== SHIRT), pictures: { [BODY]: HIGH_SHOULDER.body, [file('wear', 1)]: HIGH_SHOULDER.knit, [file('wear', 3)]: HIGH_SHOULDER.pants, [file('wear', 4)]: coat } }); await openLook(page);
  const same = why.startsWith('몸보다') ? [] : [[[40, 85], 'green', '밑단'], [[40, 88], 'tan', '밑단 아래 바지'], [[29, 83], 'green', '소매 끝'], [[29, 86], 'skin', '손']];
  await sees(board(page), [...rows, [[40, 35], 'green', '어깨는 옷이 덮음'], [[34, 38], 'green', '어깨 끝도 덮음'], [[50, 60], 'red', '앞자리의 니트'], [[50, 20], 'skin', '얼굴'], ...same]);
  expect(errors).toEqual([]);
});
// 소매 끝(설계 3-3 '손목·손'): 끝단(파랑 띠)이 온전히 보이고 손이 그 밑에서 나온다. 손끝은 y 87, 한 칸 = 10. [왼쪽 소매 끝, 오른쪽 소매 끝, 몸판 끝, 몸판 반폭].
const HEMMED = (l, r, torso, half) => artPng([[28, 34, 44, 10, INK.green], [50 - half, 34, half * 2, torso - 34, INK.green], ...[[28, l], [64, r]].flatMap(([x, end]) => [[x, 34, 8, end - 37, INK.green], [x, end - 3, 8, 3, INK.blue]])], 100, 150);
for (const [label, width, height] of SIZES) for (const [why, coat, rows] of [
  ['손등까지 오면 그대로', HEMMED(81, 81, 78, 13), [[[31, 79], 'blue', '왼쪽 끝단'], [[35, 79], 'blue', '끝단 안쪽'], [[67, 79], 'blue', '오른쪽 끝단'], [[31, 76], 'green', '끝단 위'], [[40, 76], 'green', '몸판']]],
  ['손가락까지 덮으면 소매만 줄임', HEMMED(86, 86, 78, 13), [[[31, 80], 'blue', '왼쪽 끝단'], [[67, 80], 'blue', '오른쪽 끝단'], [[29, 85], 'none', '손 옆에 남은 소매 없음'], [[40, 76], 'green', '몸판은 그대로']]],
  ['좌우 길이가 다름', HEMMED(80, 92, 78, 13), [[[31, 78], 'blue', '왼쪽 끝단'], [[67, 80], 'blue', '오른쪽 끝단'], [[71, 88], 'none', '손 옆에 남은 소매 없음']]],
  ['소매가 몸판에 붙은 긴 코트', HEMMED(86, 86, 120, 14), [[[31, 80], 'blue', '왼쪽 끝단'], [[67, 80], 'blue', '오른쪽 끝단'], [[40, 110], 'green', '코트 자락'], [[29, 85], 'none', '손 옆에 남은 소매 없음']]]
]) test(`소매 끝 ${label}: ${why}`, async ({ page }) => {
  const { errors } = await open(page, width, height, { outfit: ALL.filter(r => r.note_id !== SHIRT), pictures: { [file('wear', 4)]: coat } }); await openLook(page);
  await sees(board(page), [...rows, [[32, 84], 'skin', '왼손'], [[67, 84], 'skin', '오른손']]); expect(errors).toEqual([]);
});
