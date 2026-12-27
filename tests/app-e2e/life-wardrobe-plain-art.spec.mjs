import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng, SHEET_ID, FOLDER_ID } from './helpers/wardrobe-server.mjs';
import { reload } from './helpers/wardrobe-lay.mjs';

// 기본 무지티에 사용자가 넣은 그림(요청 5277번, 설계 docs/design/wardrobe-tee.md 3-1절): 그림 폴더의 PLAIN 파일을 알아내 쓰고, 없으면 앱이 그린 그림. 가짜 서버·코드로 그린 가짜 도형 옷(100 × 150칸)만. 시계 2026-10-06 10:00 KST.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 344', 344, 780, true], ['폴드 880', 880, 860, true]];
const HALF = '반팔', LONG = '긴팔', plainId = (no, s = HALF) => `ffffffff-7ee0-4000-8000-0000000${s === LONG ? 1 : 0}${String(no).padStart(4, '0')}`;
const [SWEAT, SHIRT, PANTS, COAT, LOOK] = [101, 102, 103, 104, 201].map(U), WHITE = plainId(1);
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), ON = file('plain', 1), FLAT = file('plain', 2), NAVY_ON = file('plain', 3), LONG_ON = file('plain', 4), tall = (color, ...boxes) => artPng(boxes.map(b => [...b, color]), 100, 150), arms = (y, h, w = 6) => [[29, y, w, h], [71 - w, y, w, h]];
const INK = { sweat: [30, 110, 60], shirt: [60, 110, 220], tan: [205, 175, 110], coat: [110, 80, 50], skin: [240, 190, 160], art: [200, 30, 200], white: [250, 250, 247] };
// 넣은 그림은 눈에 띄는 보라색으로 그려 앱이 그린 흰 티셔츠와 가린다. 목이 45줄까지 깊게 파였다(맨투맨 목선은 36줄).
const TEE = c => tall(c, [30, 32, 14, 14], [56, 32, 14, 14], [29, 33, 8, 18], [63, 33, 8, 18], [37, 45, 26, 38], [44, 41, 2, 4], [54, 41, 2, 4]);
const PICTURES = () => ({ [BODY]: tall(INK.skin, [41, 6, 18, 20], [45, 26, 10, 6], [30, 34, 40, 10], [30, 34, 6, 54], [64, 34, 6, 54], [38, 32, 24, 60], [38, 90, 10, 55], [52, 90, 10, 55]),
  [file('wear', 1)]: tall(INK.sweat, [30, 32, 14, 12], [56, 32, 14, 12], [44, 36, 12, 8], ...arms(33, 47, 7), [37, 36, 26, 48]), [file('wear', 2)]: tall(INK.shirt, [43, 29, 4, 6], [53, 29, 4, 6], [29, 32, 17, 10], [54, 32, 17, 10], ...arms(33, 46), [36, 32, 10, 50], [54, 32, 10, 50]), [file('wear', 3)]: tall(INK.tan, [38, 68, 24, 22], [38, 88, 11, 56], [51, 88, 11, 56]),
  [file('wear', 4)]: tall(INK.coat, [43, 30, 4, 6], [53, 30, 4, 6], [29, 34, 17, 10], [54, 34, 17, 10], ...arms(34, 44), [37, 34, 9, 52], [54, 34, 9, 52]), ...Object.fromEntries([1, 2, 3, 4].map(n => [file('flat', n), artPng([[20, 15, 60, 70, [140, 140, 146]]])])),
  [ON]: TEE(INK.art), [FLAT]: artPng([[10, 10, 80, 30, INK.art], [30, 10, 40, 80, INK.art]]), [NAVY_ON]: tall(INK.art, [0, 0, 100, 150]), [LONG_ON]: TEE(INK.art) });
const CODES = [[SWEAT, '가상 맨투맨', 2, 1], [SHIRT, '가상 셔츠', 2, 2], [PANTS, '가상 바지', 3, 3], [COAT, '가상 점퍼', 6, 4]];
const CLOTHES = plain => CODES.map(([id, title, f, n]) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { ...(plain && id === SWEAT ? { plain } : {}), sheet: { code: `A-0${n}`, last: { 이름: title }, at: U(f), pic: file('flat', n), wear: file('wear', n), body: BODY } } } }));
const line = (id, layer) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false }), look = outfit => note(LOOK, '가상 코디', U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit } } });
const KEPT = { on: { S01: { id: ON, v: 'a1' } }, flat: { S01: { id: FLAT, v: 'b1' } } }, at = '2026-12-01T00:00:00Z', PICS = [{ id: BODY, name: 'BODY-01.png', time: at, w: 1000, h: 1500, v: 'body' }, ...[1, 2, 3, 4].flatMap(n => [{ id: file('flat', n), name: `A-0${n}.png`, time: at, v: `f${n}` }, { id: file('wear', n), name: `A-0${n}-w.png`, time: at, w: 1000, h: 1500, v: `w${n}` }])];
const TEES = [{ id: ON, name: 'PLAIN-S01-w.png', time: at, w: 1000, h: 1500, v: 'a1' }, { id: FLAT, name: 'PLAIN-S01.png', time: at, w: 1000, h: 1000, v: 'b1' }], SHEET = pics => ({ stamp: 's1', rows: [['코드', '제품명'], ...CODES.map(([, title, , n]) => [`A-0${n}`, title])], pics: [...PICS, ...pics] });
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), board = page => detail(page).locator('.lo-board .lo-flat'), pick = (box, slot, id = '') => box.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${id}"]`).first(), sleeve = (box, s) => box.locator(`[data-lo-sleeve="${s}"]`);
async function open(page, width, height, { notes = [...CLOTHES(KEPT), look([line(PANTS, 'bottom'), line(WHITE, 'tee')])], query = `&outfit=${LOOK}`, linked = false, before = async () => {}, pictures = PICTURES(), ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: [...closet({ wardrobe: { on: true, ...(linked ? { source: { sheet: SHEET_ID, folder: FOLDER_ID, stamp: linked } } : {}) }, life: 'wardrobe' }), folder(6, '겉옷', U(1))], notes, pictures, ...server });
  await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: async () => { await srv.install(); await before(); } }); return { ...srv, errors, asked: which => srv.s.sheetCalls.filter(c => c.which === which) };
}
const colorsAt = (flat, points) => flat.evaluate((el, points) => {
  if (!el.querySelector('.lo-on > div')) return []; const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width;
  for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
  return points.map(([px, py]) => { const d = x.getImageData(px * 4 + 2, py * 4 + 2, 1, 1).data; return d[3] < 60 ? null : [d[0], d[1], d[2]]; });
}, points);
const nameOf = rgb => (rgb ? Object.entries(INK).map(([n, v]) => [n, v.reduce((s, q, i) => s + Math.abs(q - rgb[i]), 0)]).sort((a, b) => a[1] - b[1])[0][0] : 'none'), sees = (flat, rows) => expect.poll(async () => (await colorsAt(flat, rows.map(r => r[0]))).map((c, i) => `${rows[i][2]}: ${nameOf(c)}`)).toEqual(rows.map(r => `${r[2]}: ${r[1]}`));
const flatInk = (page, id) => board(page).locator(`[data-lo-g="${id}"] img`).evaluate(async img => { await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 100; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 100, 100); return [...x.getImageData(50, 60, 1, 1).data].slice(0, 3); });

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('시트를 다시 읽으면 폴더의 무지티 그림을 알게 되고, 넣은 색·소매만 그 그림으로 보인다(나머지는 앱이 그린 그림)', async ({ page }) => {
    const srv = await open(page, width, height, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(WHITE, 'tee')])], linked: 'a4:s1', sheet: SHEET(TEES) }), { s, asked, errors } = srv, D = detail(page); await expect(board(page)).toHaveAttribute('data-look', 'worn');
    await sees(board(page), [[[50, 60], 'art', '몸판'], [[32, 45], 'art', '소매'], [[32, 70], 'skin', '반팔 아래 팔'], [[50, 15], 'skin', '얼굴'], [[43, 75], 'art', '밑단']]); await expect.poll(() => srv.row(SWEAT).metadata.wardrobe.plain).toEqual(KEPT); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s1'); expect(s.notes.length, '새 옷이 안 생김').toBe(5); expect(s.notes.filter(n => n.metadata.wardrobe.plain)).toHaveLength(1);
    await sleeve(D, LONG).click(); await sees(board(page), [[[50, 60], 'white', '긴팔은 앱이 그린 그림'], [[32, 70], 'white', '긴 소매']]); await sleeve(D, HALF).click(); await sees(board(page), [[[50, 60], 'art', '다시 넣은 그림']]);
    await D.locator('[data-lo-spread]').click(); await expect(board(page)).toHaveAttribute('data-look', 'flat'); expect(nameOf(await flatInk(page, WHITE))).toBe('art'); await sleeve(D, LONG).click(); await expect(board(page).locator(`[data-lo-g="${plainId(1, LONG)}"] img`)).toHaveCount(1); expect(nameOf(await flatInk(page, plainId(1, LONG)))).toBe('white');
    expect(await D.locator('.lo-basic [data-lo-tone] > span').first().evaluate(e => getComputedStyle(e).borderRadius), '색 단추는 동그라미').toBe('50%'); expect(new Set(asked('plain-wear').map(c => c.file_id))).toEqual(new Set([ON])); expect(asked('plain-wear')[0]).toMatchObject({ note_id: SWEAT, size: 'small', v: 'a1' }); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test('받는 동안 앱이 그린 그림이 먼저 보이지 않고, 한 번 받은 그림은 작은 사본으로 다시 쓴다', async ({ page }) => {
  let go; const gate = new Promise(r => { go = r; }), { s, asked, errors } = await open(page, 412, 860, { before: () => page.route(u => u.searchParams.get('which') === 'plain-wear', async r => { await gate; return r.fallback(); }) });
  await expect.poll(() => s.sheetCalls.some(c => c.which === 'body')).toBe(true); await page.waitForTimeout(500); await expect(board(page)).toHaveAttribute('data-state', 'loading'); await expect(board(page).locator('img,canvas')).toHaveCount(0);
  go(); await sees(board(page), [[[50, 60], 'art', '몸판']]); await expect.poll(() => [...s.thumbs.keys()].some(k => k === `${ON}--a1-w`)).toBe(true); const n = asked('plain-wear').length; expect(n).toBe(1); await reload(page); await sees(board(page), [[[50, 60], 'art', '몸판']]); expect(asked('plain-wear')).toHaveLength(n); expect(errors).toEqual([]);
});

test('겹침: 둥근 목 옷 안에서는 목선이 가늘게 보이고, 셔츠·겉옷 안에서는 앞이 열린 자리로만, 넣어 입으면 바지 안으로', async ({ page }) => {
  const { errors } = await open(page, 1280, 900, { notes: [...CLOTHES(KEPT), look([line(PANTS, 'bottom'), line(WHITE, 'tee'), line(SWEAT, 'tee')])] }), D = detail(page); await expect(board(page)).toHaveAttribute('data-look', 'worn');
  await sees(board(page), [[[50, 35], 'art', '맨투맨 목선 위로 가늘게'], [[50, 31], 'skin', '목'], [[50, 60], 'sweat', '맨투맨 몸판'], [[32, 45], 'sweat', '소매'], [[30, 60], 'sweat', '긴 소매']]);
  await pick(D, 'tee', SWEAT).click(); await pick(D, 'shirt', SHIRT).click(); await sees(board(page), [[[50, 55], 'art', '셔츠 사이'], [[40, 60], 'shirt', '셔츠'], [[50, 76], 'art', '빼 입으면 허리 아래로']]); await D.locator('[data-lo-tuck="in"]').click(); await sees(board(page), [[[50, 76], 'tan', '넣어 입으면 바지 허리']]);
  await pick(D, 'shirt').click(); await pick(D, 'outer', COAT).click(); await sees(board(page), [[[50, 60], 'art', '열린 앞자리'], [[40, 60], 'coat', '겉옷'], [[32, 60], 'coat', '소매']]); expect(errors).toEqual([]);
});

test('잘못 넣은 그림: 이름이 틀리거나 몸과 안 맞거나 못 받으면 앱이 그린 그림을 쓰고, 화면은 그대로다', async ({ page }) => {
  const names = ['PLAIN-S1.png', 'PLAIN-S01-w_OLD.png', 'plain s01.png', 'PLAIN-X01-w.png', 'PLAIN-S77-w.png', 'PLAIN-.png'], bad = names.map((name, i) => ({ id: file('odd', i), name, time: at, w: 1000, h: 1500, v: 'z' })), NAVY = plainId(6);
  const srv = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(NAVY, 'tee')])], linked: 'a5:s0', sheet: SHEET([...bad, { id: NAVY_ON, name: 'PLAIN-S06-w.png', time: at, w: 1000, h: 1500, v: 'n' }, { id: LONG_ON, name: 'PLAIN-L01-w.png', time: at, w: 1000, h: 1500, v: 'l' }]), before: () => page.route(u => u.searchParams.get('file_id') === LONG_ON, r => r.fulfill({ status: 502, body: '' })) }), D = detail(page), { asked, errors } = srv;
  await expect.poll(() => asked('plain-wear').some(c => c.file_id === NAVY_ON)).toBe(true); await expect(board(page)).toHaveAttribute('data-look', 'worn'); await expect.poll(async () => (await colorsAt(board(page), [[50, 60]]))[0]?.[2]).toBeGreaterThan(70); const [rgb] = await colorsAt(board(page), [[50, 60]]); expect(rgb[0], `네이비 ${rgb}`).toBeLessThan(70);
  await D.locator('[data-lo-strip="basic"]').getByRole('button', { name: '흰색', exact: true }).click(); await sleeve(D, LONG).click(); await sees(board(page), [[[50, 60], 'white', '못 받으면 앱이 그린 그림'], [[32, 70], 'white', '긴 소매']]); await expect(page.locator('.kptu-notice-text').filter({ hasText: '못했어요' })).toHaveCount(0); expect(srv.s.notes.length).toBe(5); expect(errors).toEqual([]);
});

test('그림이 적힌 옷을 삭제하면 다른 옷에 옮겨 적어 그림이 남고, 폴더에서 그림을 빼면 앱이 그린 그림으로 돌아온다', async ({ page }) => {
  const srv = await open(page, 1280, 900, { linked: 'a5:s1', sheet: SHEET(TEES), query: `&cloth=${SWEAT}` }), { s, errors } = srv; await detail(page).locator('[data-lw-more]').click(); await page.locator('#rowMenu').getByText('삭제', { exact: true }).click(); await expect.poll(() => s.notes.some(n => n.id === SWEAT)).toBe(false);
  await expect.poll(() => s.notes.filter(n => n.metadata.wardrobe.plain).map(n => [n.id, n.metadata.wardrobe.plain])).toEqual([[SHIRT, KEPT]]); s.sheet = { ...SHEET([]), stamp: 's2' }; await page.goto(page.url().replace(/([?&])cloth=[^&]*/, `$1outfit=${LOOK}`)); await expect.poll(() => s.notes.filter(n => n.metadata.wardrobe.plain).length).toBe(0); await sees(board(page), [[[50, 60], 'white', '앱이 그린 그림']]); expect(errors).toEqual([]);
});
