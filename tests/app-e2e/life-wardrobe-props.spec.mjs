import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
import { bigPic, enlarge, full, reload, shrink } from './helpers/wardrobe-lay.mjs';

// 옷장의 기본 소품(설계 docs/design/wardrobe-outfit.md 1-2절): 옷을 등록하지 않아도 모자·소품 줄에서 볼캡·비니·안경·목도리를 색과 함께 고른다. 가짜 서버·코드로 그린 가짜 도형 옷(100 × 150칸)만. 시계 2026-10-06 10:00 KST.
// 번호와 색은 app/wardrobe-prop-model.mjs·wardrobe-color-model.mjs의 값(tests/wardrobe-prop-model.test.mjs가 지킨다).
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 344', 344, 780, true]], TODAY = '2026-10-06', KIND = { cap: 2, beanie: 3, round: 4, square: 5, muffler: 6 }, prop = (kind, no) => `ffffffff-7ee0-4000-8000-0000000${KIND[kind]}${String(no).padStart(4, '0')}`;
const [SHIRT, PANTS, COAT, GLASSES, LOOK, SHOT] = [102, 103, 104, 106, 201, 301].map(U), CAP = prop('cap', 5), BEANIE = prop('beanie', 5), ROUND = prop('round', 1), SQUARE = prop('square', 1), SCARF = prop('muffler', 11);
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), tall = (color, ...boxes) => artPng(boxes.map(b => [...b, color]), 100, 150), arms = (y, h, w = 6) => [[29, y, w, h], [71 - w, y, w, h]];
const INK = { shirt: [60, 110, 220], tan: [205, 175, 110], coat: [30, 110, 60], skin: [240, 190, 160], black: [43, 43, 43], wine: [110, 42, 53], art: [200, 30, 200] };
const PICTURES = () => ({ [BODY]: tall(INK.skin, [42, 10, 16, 20], [45, 30, 10, 4], [30, 34, 40, 10], [30, 34, 6, 54], [64, 34, 6, 54], [38, 32, 24, 60], [38, 90, 10, 55], [52, 90, 10, 55]),
  [file('wear', 2)]: tall(INK.shirt, [43, 29, 4, 6], [53, 29, 4, 6], [29, 32, 17, 10], [54, 32, 17, 10], ...arms(33, 46), [36, 32, 28, 50]), [file('wear', 3)]: tall(INK.tan, [38, 68, 24, 22], [38, 88, 11, 56], [51, 88, 11, 56]),
  [file('wear', 4)]: tall(INK.coat, [41, 29, 6, 7], [53, 29, 6, 7], [29, 34, 17, 10], [54, 34, 17, 10], ...arms(34, 44), [37, 34, 9, 52], [54, 34, 9, 52]), ...Object.fromEntries([2, 3, 4].map(n => [file('flat', n), artPng([[20, 15, 60, 70, [140, 140, 146]]])])) });
const cloth = (id, title, f, n, more = {}) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { ...more, sheet: { code: `A-0${n}`, last: {}, pic: file('flat', n), wear: file('wear', n), body: BODY } } } });
const CLOTHES = (more = {}) => [cloth(SHIRT, '가상 셔츠', 2, 2, more), cloth(PANTS, '가상 바지', 3, 3), cloth(COAT, '가상 점퍼', 6, 4)];
const line = (id, layer, order = 0) => ({ note_id: id, layer, order, dx: 0, dy: 0, hidden: false, tuck: false }), BASE = [line(PANTS, 'bottom'), line(SHIRT, 'shirt')], look = outfit => note(LOOK, '가상 코디', U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit } } });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]'), today = page => home(page).locator('.lo-look.is-on .lo-flat'), board = page => detail(page).locator('.lo-board .lo-flat');
const row = (box, spot) => box.locator(`[data-lo-strip="${spot}"]`), dot = (box, spot, name) => row(box, spot).getByRole('button', { name, exact: true }), form = (box, name) => box.getByRole('button', { name, exact: true }), now = (box, slot) => box.locator(`[data-lo-slot="${slot}"] [data-lo-now]`), pick = (box, slot, id = '') => box.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${id}"]`).first();
const idsOf = box => box.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG)), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), pressed = (el, on = true) => expect(el).toHaveAttribute('aria-pressed', String(on));
async function open(page, width, height, { query = '', notes = CLOTHES(), pictures = PICTURES(), folders = [], ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: [...closet(), folder(6, '겉옷', U(1)), ...folders], notes, pictures, ...server }); await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); return { ...srv, errors, saved: id => srv.row(id).metadata.wardrobe.outfit.map(r => r.note_id) };
}
// 겹친 그림을 화면 차례대로 한 캔버스에 합쳐 그 점(100 × 150칸)의 색을 읽는다.
const colorsAt = (flat, points) => flat.evaluate((el, points) => {
  if (!el.querySelector('.lo-on > div')) return []; const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width;
  for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
  return points.map(([px, py]) => { const d = x.getImageData(px * 4 + 2, py * 4 + 2, 1, 1).data; return d[3] < 60 ? null : [d[0], d[1], d[2]]; });
}, points);
const sees = (flat, rows) => expect.poll(async () => { const got = await colorsAt(flat, rows.map(r => r[0])); return rows.filter(([, want], i) => !(got[i] && Math.max(...got[i].map((v, c) => Math.abs(v - INK[want][c]))) < 45)).map(r => `${r[2]} ${got[rows.indexOf(r)]}`); }).toEqual([]);

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('등록한 모자·소품이 없어도 고르고, 함께 쓰고, 저장·새로고침·되돌아가기까지 그대로', async ({ page }) => {
    const srv = await open(page, width, height), { errors } = srv, H = home(page); await expect(row(H, 'head')).toBeVisible(); for (const slot of ['outer', 'shirt', 'bottom']) await pick(H, slot, { outer: COAT, shirt: SHIRT, bottom: PANTS }[slot]).click(); await pick(H, 'tee').click(); // 추천이 받쳐 둔 무지티는 뺀다
    await expect(now(H, 'tee')).toHaveText('없이');
    await expect(H.locator('[data-lo-slot] .lw-label')).toHaveText(['겉옷', '셔츠', '티셔츠·맨투맨', '하의', '모자', '소품']); await expect(row(H, 'head').locator('[data-lo-form]')).toHaveText(['볼캡', '비니']); await expect(row(H, 'face').locator('[data-lo-form]')).toHaveText(['둥근 안경', '네모 안경']); await expect(row(H, 'neck')).toContainText('목도리');
    for (const [spot, n] of [['head', 11], ['face', 4], ['neck', 11]]) { await expect(row(H, spot).locator('[data-lo-tone]')).toHaveCount(n); expect((await laidOutBox(row(H, spot))).height).toBeLessThanOrEqual(40); } expect(await over(page)).toBeLessThanOrEqual(0);
    const box = await laidOutBox(H.locator('[data-lo-slots]')); await dot(H, 'head', '검정').click(); await dot(H, 'face', '검정').click(); await dot(H, 'neck', '버건디').click(); await expect(now(H, 'hat')).toHaveText('검정 볼캡'); await expect(now(H, 'acc')).toHaveText('검정 둥근 안경, 버건디 목도리'); await expect(today(page)).toHaveAttribute('data-look', 'worn'); await expect.poll(() => idsOf(today(page))).toEqual([PANTS, SHIRT, COAT, CAP, ROUND, SCARF]); expect((await laidOutBox(H.locator('[data-lo-slots]'))).height).toBeCloseTo(box.height, 0);
    // 모자는 머리 위, 눈은 그대로 보이고, 목도리는 겉옷 깃 위
    await sees(today(page), [[[48, 13], 'black', '정수리'], [[46, 22], 'skin', '알 속 눈 자리'], [[50, 26], 'skin', '얼굴'], [[44, 34], 'wine', '깃 위의 목도리'], [[53, 50], 'wine', '앞자락'], [[40, 60], 'coat', '겉옷']]);
    await form(H, '비니').click(); await pressed(form(H, '비니')); await pressed(dot(H, 'head', '검정')); await expect(now(H, 'hat')).toHaveText('검정 비니'); await form(H, '네모 안경').click(); await expect(now(H, 'acc')).toHaveText('버건디 목도리, 검정 네모 안경');
    await H.locator('[data-lo-save]').click(); await expect(H.locator('[data-lo-save]')).toHaveText('저장됨'); const card = view(page).locator('.lw-card').filter({ hasText: '코디 1' }).locator('[data-lw-open]').first(); await expect(card).toBeVisible(); const id = await card.getAttribute('data-lw-open'); await expect.poll(() => srv.saved(id)).toEqual([PANTS, SHIRT, COAT, BEANIE, SCARF, SQUARE]); await expect(card).toContainText('코디 1');
    await card.click(); const D = detail(page); await expect(board(page)).toHaveAttribute('data-look', 'worn'); await pressed(form(D, '비니')); await form(D, '볼캡').click(); await expect.poll(() => srv.saved(id)).toContain(CAP); await expect(now(D, 'hat')).toHaveText('검정 볼캡'); await dot(D, 'neck', '버건디').click(); await pressed(dot(D, 'neck', '버건디'), false); await expect.poll(() => srv.saved(id)).toEqual([PANTS, SHIRT, COAT, CAP, SQUARE]);
    await reload(page); await expect(board(page)).toHaveAttribute('data-look', 'worn'); expect(await idsOf(board(page))).toEqual([PANTS, SHIRT, COAT, CAP, SQUARE]); await pressed(form(D, '볼캡')); await pressed(form(D, '네모 안경')); await pressed(dot(D, 'head', '검정')); await pick(D, 'acc').click(); await expect.poll(() => srv.saved(id)).toEqual([PANTS, SHIRT, COAT, CAP]); await expect(now(D, 'acc')).toHaveText('없이'); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test('펼쳐 놓기에도 그림이 있고, 전체 화면에서 누르면 이름만 보인다(열리지 않음)', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { notes: [...CLOTHES(), look([...BASE, line(CAP, 'hat'), line(ROUND, 'acc'), line(SCARF, 'acc', 1)])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(board(page)).toHaveAttribute('data-look', 'worn');
  await enlarge(page, D.locator('[data-lo-board]')); const tip = full(page).locator('[data-lo-tip]'), at = (x, y) => bigPic(page).evaluate((el, [x, y]) => { const r = el.querySelector('.lo-on > div').getBoundingClientRect(), f = el.getBoundingClientRect(); return { x: r.x - f.x + r.width * x, y: r.y - f.y + r.height * y }; }, [x / 100, y / 150]);
  for (const [x, y, want] of [[50, 13, '검정 볼캡'], [46.5, 22, '검정 둥근 안경'], [53, 50, '버건디 목도리']]) { await bigPic(page).click({ position: await at(x, y) }); await expect(tip).toHaveText(want); await expect(tip.locator('button')).toHaveCount(0); await tip.click(); await expect(tip).toHaveCount(0); } await shrink(page);
  await D.locator('[data-lo-spread]').click(); await expect(board(page)).toHaveAttribute('data-look', 'flat'); for (const id of [CAP, ROUND, SCARF]) await expect(board(page).locator(`[data-lo-g="${id}"] img`)).toHaveCount(1); await expect(D.locator('[data-lw-title]')).toHaveValue('가상 코디'); expect(errors).toEqual([]);
});

test('등록한 안경: 소품 줄에 나오고 기본 안경과는 서로 바뀌며, 목도리는 그대로. 저장에 실패하면 되돌린다', async ({ page }) => {
  const srv = await open(page, 412, 860, { folders: [folder(8, '소품', U(1))], notes: [...CLOTHES(), note(GLASSES, '가상 뿔테 안경', U(8)), look([...BASE, line(ROUND, 'acc'), line(SCARF, 'acc', 1)])], query: `&outfit=${LOOK}` }), D = detail(page); await pressed(dot(D, 'face', '검정'));
  await pick(D, 'acc', GLASSES).click(); await expect.poll(() => srv.saved(LOOK)).toEqual([PANTS, SHIRT, SCARF, GLASSES]); await pressed(dot(D, 'face', '검정'), false); await dot(D, 'face', '금색').click(); await expect.poll(() => srv.saved(LOOK)).toEqual([PANTS, SHIRT, SCARF, prop('round', 4)]);
  srv.s.fail.add('patch'); await dot(D, 'head', '회색').click(); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); await pressed(dot(D, 'head', '회색'), false); await expect.poll(() => srv.saved(LOOK)).toEqual([PANTS, SHIRT, SCARF, prop('round', 4)]); expect(srv.errors).toEqual([]);
});

test('입은 옷 창: 사진에서 읽은 모자·소품을 기본 소품으로 고르면 고를 것이 없어지고 그날 옷으로 저장된다', async ({ page }) => {
  const guess = [['hat', '검정 볼캡'], ['acc', '검정 안경'], ['acc', '회색 목도리']].map(([slot, name]) => ({ slot, name, color: '검정', look: '', id: null, alike: [] })), rec = note(SHOT, '10월 6일 입은 옷', U(4), { attachments: [{ drive_file_id: 'f1', file_name: 'a.png', mime_type: 'image/png', size: 70 }], metadata: { folder_id: U(4), wardrobe: { shot: true, worn: [TODAY], outfit: [...BASE, line(COAT, 'outer')], guess } } });
  const srv = await open(page, 344, 780, { notes: [...CLOTHES(), rec] }); await view(page).locator(`[data-lc-day="${TODAY}"]`).click(); const sheet = page.locator('#lifeWornSheet'), say = sheet.locator('[data-lc-say]'); await expect(say).toContainText('모자·소품'); await sheet.locator('[data-lc-swap] > summary').click();
  await dot(sheet, 'head', '검정').click(); await expect(say).not.toContainText('모자'); await pressed(dot(sheet, 'head', '검정')); await form(sheet, '비니').click(); await pressed(form(sheet, '비니')); await form(sheet, '볼캡').click(); await dot(sheet, 'face', '검정').click(); await expect(say).not.toContainText('소품'); await dot(sheet, 'neck', '회색').click(); await expect(sheet.locator('[data-lc-names]')).toContainText('회색 목도리');
  expect(await sheet.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); await sheet.locator('[data-lc-save]').click(); await expect.poll(() => srv.saved(SHOT)).toEqual([PANTS, SHIRT, COAT, CAP, ROUND, prop('muffler', 3)]); await expect.poll(() => srv.row(SHIRT).metadata.wardrobe.worn).toEqual([TODAY]); expect(srv.s.writes.every(w => !String(w.id).startsWith('ffffffff'))).toBe(true); expect(srv.errors).toEqual([]);
});

test('그림 폴더에 넣은 그림이 있으면 그 색·모양만 그 그림으로 보인다', async ({ page }) => {
  const ON = file('plain', 1), plain = { on: { C05: { id: ON, v: 'a1' } }, flat: {} }, srv = await open(page, 1280, 900, { notes: [...CLOTHES({ plain }), look([...BASE, line(CAP, 'hat')])], query: `&outfit=${LOOK}`, pictures: { ...PICTURES(), [ON]: tall(INK.art, [40, 6, 20, 12]) } });
  await sees(board(page), [[[50, 12], 'art', '넣은 볼캡'], [[50, 26], 'skin', '얼굴']]); await form(detail(page), '비니').click(); await sees(board(page), [[[48, 13], 'black', '비니는 앱이 그린 그림']]); expect(srv.errors).toEqual([]);
});
