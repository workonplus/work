import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { bigPic, enlarge, fingers, full, reload, shrink } from './helpers/wardrobe-lay.mjs';

// 옷장 티셔츠(요청 12/26, 설계 docs/design/wardrobe-tee.md): 티셔츠 등록 종류, 등록하지 않고 색만 고르는 기본 무지티. 가짜 서버·코드로 그린 가짜 옷만. 시계 2026-10-06 10:00 KST.
// 번호와 색은 app/wardrobe-plain-model.mjs·wardrobe-color-model.mjs의 값(tests/wardrobe-plain-model.test.mjs가 지킨다).
const HALF = '반팔', LONG = '긴팔', plainId = (no, s = HALF) => `ffffffff-7ee0-4000-8000-0000000${s === LONG ? 1 : 0}${String(no).padStart(4, '0')}`;
const PLAIN_COLORS = [['흰색', '#fafaf7'], ['아이보리', '#ece3cd'], ['회색', '#a9abae'], ['차콜', '#4c4e53'], ['검정', '#2b2b2b'], ['네이비', '#2d3c5c'], ['베이지', '#d9c8a6'], ['브라운', '#7a5238'], ['올리브그린', '#6a7030'], ['하늘색', '#9cc3e4']].map(([name, css], i) => ({ no: i + 1, name, css }));
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 780, true], ['폰 344', 344, 780, true], ['폴드 880', 880, 860, true]], TODAY = '2026-10-06', REGION = '59,127 서울 마포구';
const [KNIT, SHIRT, PANTS, COAT, TEE, LOOK] = [101, 102, 103, 104, 105, 201].map(U), WHITE = plainId(1), NAVY = plainId(6);
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), tall = (color, ...boxes) => artPng(boxes.map(b => [...b, color]), 100, 150), arms = (y, h, w = 6) => [[29, y, w, h], [71 - w, y, w, h]];
const INK = { knit: [200, 30, 40], shirt: [60, 110, 220], tan: [205, 175, 110], coat: [30, 110, 60], skin: [240, 190, 160], white: [250, 250, 247] };
const PICTURES = { [BODY]: tall(INK.skin, [41, 6, 18, 20], [45, 26, 10, 6], [30, 34, 40, 10], [30, 34, 6, 54], [64, 34, 6, 54], [38, 32, 24, 60], [38, 90, 10, 55], [52, 90, 10, 55]),
  [file('wear', 1)]: tall(INK.knit, [28, 31, 44, 12], ...arms(31, 50, 8), [37, 31, 26, 48]), [file('wear', 2)]: tall(INK.shirt, [43, 29, 4, 6], [53, 29, 4, 6], [29, 32, 17, 10], [54, 32, 17, 10], ...arms(33, 46), [36, 32, 10, 50], [54, 32, 10, 50]), [file('wear', 3)]: tall(INK.tan, [38, 68, 24, 22], [38, 88, 11, 56], [51, 88, 11, 56]),
  [file('wear', 4)]: tall(INK.coat, [43, 30, 4, 6], [53, 30, 4, 6], [29, 34, 17, 10], [54, 34, 17, 10], ...arms(34, 44), [37, 34, 9, 52], [54, 34, 9, 52]), [file('wear', 5)]: tall([230, 120, 40], [29, 32, 42, 18], [36, 32, 28, 48]), ...Object.fromEntries([1, 2, 3, 4, 5].map(n => [file('flat', n), artPng([[20, 15, 60, 70, [140, 140, 146]]])])) };
const cloth = (id, title, f, n) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { sheet: { code: `A-0${n}`, last: {}, pic: file('flat', n), wear: file('wear', n), body: BODY } } } });
const CLOTHES = () => [cloth(KNIT, '가상 니트', 2, 1), cloth(SHIRT, '가상 셔츠', 2, 2), cloth(PANTS, '가상 바지', 3, 3), cloth(COAT, '가상 점퍼', 6, 4)];
const line = (id, layer) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false }), look = (outfit, more = {}) => note(LOOK, '가상 코디', U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit, ...more } } });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]'), today = page => home(page).locator('.lo-look.is-on .lo-flat'), board = page => detail(page).locator('.lo-board .lo-flat');
const tee = box => box.locator('[data-lo-slot="tee"]'), basic = box => tee(box).locator('.lo-basic'), dot = (box, name) => basic(box).getByRole('button', { name, exact: true }), sleeve = (box, s) => basic(box).locator(`[data-lo-sleeve="${s}"]`), pick = (box, slot, id = '') => box.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${id}"]`);
const idsOf = box => box.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG)), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), pressed = (el, on = true) => expect(el).toHaveAttribute('aria-pressed', String(on));
async function open(page, width, height, { query = '', notes = CLOTHES(), sky = null, ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: [...closet({ wardrobe: { on: true, ...(sky ? { region: REGION } : {}) }, life: 'wardrobe' }), folder(6, '겉옷', U(1))], notes, pictures: PICTURES, ...server }); if (sky) srv.s.sky = { fresh: true, days: [{ day: TODAY, feel: sky.tmin, pop: 0, rain: 0, wind: 1, sky: '맑음', wet: '', source: 'open_meteo', ...sky }] };
  await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); return { ...srv, errors };
}
// 겹친 그림을 화면 차례대로 한 캔버스에 합쳐 그 점(100 × 150칸)의 색을 읽는다.
const colorsAt = (flat, points) => flat.evaluate((el, points) => {
  if (!el.querySelector('.lo-on > div')) return []; const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width;
  for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
  return points.map(([px, py]) => { const d = x.getImageData(px * 4 + 2, py * 4 + 2, 1, 1).data; return d[3] < 60 ? null : [d[0], d[1], d[2]]; });
}, points);
const near = (rgb, want) => !!rgb && Math.max(...rgb.map((v, i) => Math.abs(v - want[i]))), sees = (flat, rows) => expect.poll(async () => { const got = await colorsAt(flat, rows.map(r => r[0])); return rows.filter(([, want], i) => (want === null ? got[i] : !(got[i] && near(got[i], INK[want]) < 40))).map((r, i) => `${r[2]} ${got[i]}`); }).toEqual([]);

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('기본 무지티: 등록한 티셔츠가 없어도 색 동그라미 한 줄, 누르면 입고 다시 누르면 빠지며, 긴팔로 바꾸고, 저장·새로고침에도 그대로', async ({ page }) => {
    const srv = await open(page, width, height), { s, errors } = srv, H = home(page); await expect(tee(H)).toBeVisible(); await tee(H).scrollIntoViewIfNeeded();
    await expect(tee(H).locator('.lo-strip')).toHaveCount(1); await expect(basic(H).locator('[data-lo-tone]')).toHaveCount(10); expect(await basic(H).locator('[data-lo-tone]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')))).toEqual(PLAIN_COLORS.map(c => c.name)); await expect(basic(H).locator('[data-lo-sleeve]')).toHaveText([HALF, LONG]);
    // 한 줄: 모두 같은 높이, 화면은 옆으로 안 넘치고 누르는 자리는 36칸
    const at = await basic(H).evaluate(el => ({ h: el.getBoundingClientRect().height, tops: new Set([...el.querySelectorAll('[data-lo-tone]')].map(b => Math.round(b.getBoundingClientRect().top))).size, w: Math.min(...[...el.querySelectorAll('[data-lo-tone]')].map(b => Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))) })); expect(at.tops).toBe(1); expect(at.h).toBeLessThanOrEqual(40); expect(at.w).toBeGreaterThanOrEqual(35.5); expect(await over(page)).toBeLessThanOrEqual(0);
    for (const slot of ['outer', 'knit', 'shirt', 'tee']) await pick(H, slot).click(); await pressed(sleeve(H, HALF)); const box = await H.locator('[data-lo-slots]').boundingBox();
    await dot(H, '네이비').click(); await pressed(dot(H, '네이비')); await pressed(sleeve(H, HALF)); await expect(tee(H).locator('[data-lo-now]')).toHaveText('네이비 무지티 · 반팔'); await expect(today(page)).toHaveAttribute('data-look', 'worn'); expect(await idsOf(today(page))).toEqual([PANTS, NAVY]);
    await sleeve(H, LONG).click(); await pressed(sleeve(H, LONG)); await pressed(dot(H, '네이비')); await expect(tee(H).locator('[data-lo-now]')).toHaveText('네이비 무지티 · 긴팔'); await expect.poll(() => idsOf(today(page))).toEqual([PANTS, plainId(6, LONG)]);
    await dot(H, '네이비').click(); await pressed(dot(H, '네이비'), false); await pressed(pick(H, 'tee')); await expect.poll(() => idsOf(today(page))).not.toContain(plainId(6, LONG)); expect((await H.locator('[data-lo-slots]').boundingBox()).height).toBeCloseTo(box.height, 0); // 고르고 빼도 줄 높이가 그대로
    await sleeve(H, HALF).click(); await dot(H, '흰색').click(); await expect.poll(() => idsOf(today(page))).toEqual([PANTS, WHITE]); await H.locator('[data-lo-save]').click(); await expect(H.locator('[data-lo-save]')).toHaveText('저장됨');
    await expect.poll(() => s.notes.some(n => n.title === '코디 1'), { message: '글자는 바로 바뀌고 서버에는 뒤에서 들어감' }).toBe(true); const saved = s.notes.find(n => n.title === '코디 1'); expect(saved.metadata.wardrobe.outfit).toEqual([line(PANTS, 'bottom'), line(WHITE, 'tee')]);
    // 한 벌로 열어 색을 바꾸면 바로 저장, 새로고침해도 그대로
    await view(page).locator(`[data-lw-open="${saved.id}"]`).click(); const D = detail(page); await expect(board(page)).toHaveAttribute('data-look', 'worn'); await pressed(dot(D, '흰색')); await dot(D, '올리브그린').click(); await expect.poll(() => srv.row(saved.id).metadata.wardrobe.outfit.map(r => r.note_id)).toEqual([PANTS, plainId(9)]);
    await sleeve(D, LONG).click(); await expect.poll(() => srv.row(saved.id).metadata.wardrobe.outfit.map(r => r.note_id)).toEqual([PANTS, plainId(9, LONG)]); await reload(page); await expect(board(page)).toHaveAttribute('data-look', 'worn'); expect(await idsOf(board(page))).toEqual([PANTS, plainId(9, LONG)]); await pressed(sleeve(D, LONG)); await pressed(dot(D, '올리브그린'));
    expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test('색마다 입은 모습이 그 색이고, 펼쳐 놓기에도 그림이 있다', async ({ page }) => {
  test.setTimeout(60000); const { errors } = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(WHITE, 'tee')])], query: `&outfit=${LOOK}` }), D = detail(page);
  for (const { name, css, no } of PLAIN_COLORS) for (const s of [HALF, LONG]) {
    await sleeve(D, s).click(); if (await dot(D, name).getAttribute('aria-pressed') !== 'true') await dot(D, name).click(); await expect.poll(() => idsOf(board(page))).toEqual([PANTS, plainId(no, s)]);
    const want = [1, 3, 5].map(i => parseInt(css.slice(i, i + 2), 16)), [mid, arm, face] = await colorsAt(board(page), [[52, 48], [32, 66], [50, 15]]); expect(near(mid, want), `${name} ${s} ${mid}`).toBeLessThan(45); expect(near(face, INK.skin)).toBeLessThan(6); expect(near(arm, s === LONG ? want : INK.skin), `${name} ${s} 팔 ${arm}`).toBeLessThan(70);
  }
  await D.locator('[data-lo-spread]').click(); await expect(board(page)).toHaveAttribute('data-look', 'flat'); await expect(board(page).locator(`[data-lo-g="${plainId(10, LONG)}"] img`)).toHaveCount(1); expect(errors).toEqual([]);
});

test('겹침은 등록한 티셔츠와 같다: 셔츠·겉옷 안에 들어가 앞이 열린 자리로만 보이고, 셔츠를 넣어 입으면 함께 들어가며, 그림에서 누르면 이름만 보인다', async ({ page }) => {
  const { errors } = await open(page, 1280, 900, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(plainId(1, LONG), 'tee'), line(SHIRT, 'shirt'), line(COAT, 'outer')])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(board(page)).toHaveAttribute('data-look', 'worn');
  expect(await idsOf(board(page))).toEqual([PANTS, plainId(1, LONG), SHIRT, COAT]); await sees(board(page), [[[50, 55], 'white', '앞이 열린 자리'], [[40, 60], 'coat', '겉옷 앞판'], [[32, 60], 'coat', '소매'], [[50, 15], 'skin', '얼굴'], [[36, 60], null, '소매와 몸통 사이']]);
  await pick(D, 'outer').click(); await sees(board(page), [[[50, 55], 'white', '셔츠 사이'], [[40, 60], 'shirt', '셔츠'], [[50, 76], 'white', '빼 입으면 허리 아래로']]); await D.locator('[data-lo-tuck="in"]').click(); await sees(board(page), [[[50, 76], 'tan', '넣어 입으면 바지 허리']]);
  await enlarge(page, D.locator('[data-lo-board]')); const p = await bigPic(page).evaluate(el => { const r = el.querySelector('.lo-on > div').getBoundingClientRect(), f = el.getBoundingClientRect(); return { x: r.x - f.x + r.width * .5, y: r.y - f.y + r.height * .35 }; }); await bigPic(page).click({ position: p }); const tip = full(page).locator('[data-lo-tip]'); await expect(tip).toHaveText('흰색 무지티 · 긴팔'); await expect(tip.locator('button')).toHaveCount(0); await tip.click(); await expect(tip).toHaveCount(0); await shrink(page); await expect(D.locator('[data-lw-title]')).toHaveValue('가상 코디'); expect(errors).toEqual([]);
});

test('오늘 입음·달력·다시 선택: 등록한 옷에만 입은 날이 적히고 달력 그림에 무지티가 있으며, 옷 목록·벌 수에는 없다', async ({ page }) => {
  const srv = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(NAVY, 'tee')])] }), { s, errors } = srv; await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await detail(page).locator('[data-lw-wear]').click(); await expect(page.locator('.kptu-notice-text')).toContainText('옷 2벌');
  await expect.poll(() => srv.row(PANTS).metadata.wardrobe.worn).toEqual([TODAY]); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.worn).toEqual([TODAY]); expect(s.writes.every(w => !String(w.id).startsWith('ffffffff'))).toBe(true); await expect(page.locator('.kptu-notice-text')).not.toContainText('못했어요');
  await page.goBack(); const day = view(page).locator(`[data-lc-day="${TODAY}"]`); await day.scrollIntoViewIfNeeded(); await expect(day.locator('.lo-flat')).toHaveAttribute('data-state', 'ready'); expect(await idsOf(day)).toEqual([PANTS, NAVY]);
  await day.click(); const sheet = page.locator('#lifeWornSheet'); await expect(sheet.locator('[data-lc-names]')).toContainText('네이비 무지티'); await sheet.locator('[data-lc-close]').click(); await expect(sheet).toHaveCount(0);
  await home(page).locator('[data-lo-shuffle]').click(); await expect(home(page).locator('[data-lo-look]').first()).toBeVisible(); expect(srv.row(LOOK).metadata.wardrobe.outfit.map(r => r.note_id)).toEqual([PANTS, NAVY]);
  await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(view(page).locator('[data-lw-kind=""]')).toHaveText('전체 4'); await expect(view(page).locator('.lw-card')).toHaveCount(4); await expect(view(page)).not.toContainText('무지티'); expect(errors).toEqual([]);
});

test('저장에 실패하면 되돌리고, 다른 자리를 고쳐도 무지티는 남는다', async ({ page }) => {
  const srv = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(NAVY, 'tee')])], query: `&outfit=${LOOK}` }), D = detail(page), ids = () => srv.row(LOOK).metadata.wardrobe.outfit.map(r => r.note_id); await pressed(dot(D, '네이비'));
  await pick(D, 'shirt', SHIRT).click(); await expect.poll(ids).toEqual([PANTS, NAVY, SHIRT]); srv.s.fail.add('patch'); await dot(D, '흰색').click(); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); await pressed(dot(D, '네이비')); expect(ids()).toEqual([PANTS, NAVY, SHIRT]); expect(srv.errors).toEqual([]);
});

test('입은 옷 창에서도 색만 골라 그날 옷으로 저장한다', async ({ page }) => {
  const SHOT = U(301), rec = note(SHOT, '10월 6일 입은 옷', U(4), { attachments: [{ drive_file_id: 'f1', file_name: 'a.png', mime_type: 'image/png', size: 70 }], metadata: { folder_id: U(4), wardrobe: { shot: true, worn: [TODAY], outfit: [] } } });
  const srv = await open(page, 344, 780, { notes: [...CLOTHES(), rec] }); await view(page).locator(`[data-lc-day="${TODAY}"]`).click(); const sheet = page.locator('#lifeWornSheet'); await dot(sheet, '회색').click(); await pressed(dot(sheet, '회색')); await sleeve(sheet, LONG).click(); await pressed(sleeve(sheet, LONG)); await dot(sheet, '회색').click(); await pressed(dot(sheet, '회색'), false); await dot(sheet, '검정').click(); await pick(sheet, 'bottom', PANTS).click();
  expect(await sheet.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); await sheet.locator('[data-lc-save]').click(); await expect.poll(() => srv.row(SHOT).metadata.wardrobe.outfit.map(r => r.note_id)).toEqual([PANTS, plainId(5, LONG)]); await expect.poll(() => srv.row(PANTS).metadata.wardrobe.worn).toEqual([TODAY]); expect(srv.errors).toEqual([]);
});

test('티셔츠 등록: [＋ 새 옷]에서 반팔 티셔츠를 고르면 이름에 티셔츠라는 말이 없어도 목록과 티셔츠 줄에 나오고, 기본 무지티보다 앞에 있다', async ({ page }) => {
  const srv = await open(page, 412, 860, { query: '&cloth=all' }), { s, errors } = srv; await view(page).locator('[data-lw-new]').click(); const form = page.locator('#lifeClothSheet'); await expect(form.locator('[data-ls-kind]')).toHaveText(['상의', '하의', '겉옷', '반팔 티셔츠', '긴팔 티셔츠', '신발', '모자', '소품']);
  await form.locator('[data-ls-name]').fill('가상 여름 로고'); await form.getByRole('button', { name: '반팔 티셔츠' }).click(); await form.getByRole('button', { name: '여름', exact: true }).click(); await expect(form.locator('[data-ls-size="어깨"]')).toBeAttached(); await form.locator('[data-ls-save]').click(); await expect(form).toHaveCount(0);
  const made = s.notes.find(n => n.title === '가상 여름 로고'), kind = s.folders.find(f => f.name === '반팔 티셔츠'); expect(made.metadata.folder_id).toBe(kind.id); expect(kind.parent_id).toBe(U(1)); await expect(view(page).locator(`[data-lw-kind="${kind.id}"]`)).toHaveText('반팔 티셔츠 1');
  await view(page).locator('[data-lw-tab="outfit"]').click(); const H = home(page); await expect(tee(H).locator('.lo-strip')).toHaveCount(2); await pick(H, 'tee', made.id).click(); await pressed(pick(H, 'tee', made.id)); await expect(tee(H).locator('[data-lo-now]')).toContainText('가상 여름 로고'); await dot(H, '흰색').click(); await pressed(pick(H, 'tee', made.id), false); await pressed(dot(H, '흰색'));
  expect((await tee(H).locator('.lo-strip').first().boundingBox()).y).toBeLessThan((await basic(H).boundingBox()).y); await pick(H, 'tee', made.id).click(); await pressed(dot(H, '흰색'), false); expect(errors).toEqual([]);
});

test('날씨: 더운 날은 무지티 한 장 코디가 나오고, 등록한 티셔츠가 맞으면 그것만. 추운 날은 무지티가 없다', async ({ page }) => {
  const seen = () => home(page).locator('.lo-look-name').allTextContents(); await open(page, 1280, 900, { sky: { tmin: 25, tmax: 33 } }); await expect(home(page).locator('[data-lo-look]')).toHaveCount(3); expect((await seen()).filter(t => /무지티/.test(t) && !/니트|셔츠|점퍼/.test(t)).length).toBeGreaterThan(0);
  await expect(home(page).locator('.lo-flat').first()).toHaveAttribute('data-look', 'worn');
  for (const [sky, notes, want] of [[{ tmin: 25, tmax: 33 }, [...CLOTHES(), cloth(TEE, '가상 줄무늬 반팔 티셔츠', 2, 5)], false], [{ tmin: -5, tmax: 3 }, CLOTHES(), false], [{ tmin: 12, tmax: 19 }, CLOTHES(), true]]) { await page.unrouteAll({ behavior: 'ignoreErrors' }); await open(page, 1280, 900, { sky, notes }); await expect(home(page).locator('.lo-day')).toContainText('마포구'); expect((await seen()).some(t => /무지티/.test(t)), JSON.stringify(sky)).toBe(want); }
});

test('[스타일]: 조언에 든 기본 무지티가 그림과 이름으로 보이고, 크게 보기에서 다른 티셔츠로 바꿔 입어도 옷이 열리지 않는다', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { query: '&cloth=style' }); s.style = { weeks: new Map([['2026-10-05', { v: 1, tips: [{ n: 1, about: 'layer', say: '셔츠를 열고 흰색 무지티 보이기', how: [{ part: '겹치기', text: '흰색 무지티를 안에 받친다.' }], wear: [SHIRT, WHITE, PANTS], from: null }], buys: [], reads: [] }]]), marks: new Map() }; await reload(page);
  await view(page).locator('[data-lws-tip="1"]').click(); const big = page.locator('#lifeStyleSheet'), strip = big.locator('[data-lwb-cloth]'); await expect(strip).toHaveText(['가상 셔츠', '흰색 무지티', '가상 바지']); await expect(strip.nth(1).locator('img')).toBeVisible(); await strip.nth(1).click();
  await expect(big.locator('[data-lwb-open]')).toHaveCount(0); await expect(big.locator('[data-lwb-now]')).toHaveText('흰색 무지티 · 반팔'); await big.getByRole('button', { name: '회색 무지티 · 반팔', exact: true }).click(); await expect(strip.nth(1)).toHaveText('회색 무지티'); await expect(view(page).locator('[data-lw-title]')).toHaveCount(0); expect(errors).toEqual([]);
});

test.describe('폰 344 손가락', () => {
  test.use({ hasTouch: true });
  test('색 줄을 옆으로 밀면 그 줄만 움직이고 탭·벌은 안 넘어가며, 끝의 색까지 보인다. 다시 그려도 민 자리 그대로', async ({ page }) => {
    await open(page, 344, 780); const H = home(page); await basic(H).evaluate(el => el.scrollIntoView({ block: 'center' })); const b = await basic(H).boundingBox(), y = b.y + b.height / 2, touch = await fingers(page), at = await H.locator('.lo-look.is-on').getAttribute('data-lo-look');
    await touch('touchStart', [[300, y]]); for (let x = 280; x >= 40; x -= 20) await touch('touchMove', [[x, y]]); await touch('touchEnd'); await expect.poll(() => basic(H).evaluate(el => el.scrollLeft)).toBeGreaterThan(20);
    expect(await page.evaluate(() => window.KPTURouter.current)).toBe('wardrobe'); expect(await H.locator('.lo-look.is-on').getAttribute('data-lo-look')).toBe(at); await expect(view(page).locator('[data-lw-tab="outfit"]')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => dot(H, '하늘색').evaluate(el => el.getBoundingClientRect().right <= innerWidth)).toBe(true); const x = await basic(H).evaluate(el => el.scrollLeft); await dot(H, '하늘색').click(); await pressed(dot(H, '하늘색')); expect(Math.abs(await basic(H).evaluate(el => el.scrollLeft) - x)).toBeLessThan(2);
  });
});
