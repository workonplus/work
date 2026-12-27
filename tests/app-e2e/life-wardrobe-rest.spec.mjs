import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng, DEF, P, GRAY } from './helpers/wardrobe-server.mjs';

// 옷장 나머지(12/26, 설계 docs/design/wardrobe-tee.md 3절·wardrobe-layers.md 2~3절): [자세히] 목록은 칸의 실제 폭대로, 기본 무지티만 있는 코디의 [오늘 입음]·입은 모습, 긴 이름 두 벌, 유니폼은 긴팔 위, 폰 344 실측 칸. 가짜 서버·코드로 그린 가짜 도형 옷만. 시계 2026-10-06 10:00 KST.
const [SWEAT, KNIT, JERSEY, LONG, PANTS, SHOES, BARE, SHELL] = [101, 102, 103, 104, 105, 106, 107, 108].map(U), LOOK = U(201), WHITE = 'ffffffff-7ee0-4000-8000-000000000001', TODAY = '2026-10-06', NAMES = { sweat: '가상 오가닉 코튼 헤비웨이트 크루넥 맨투맨', long: '가상 와이드 스트라이프 보트넥 긴팔 티셔츠' };
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), tall = (color, ...boxes) => artPng(boxes.map(b => [...b, color]), 100, 150), arms = (y, h, w = 7) => [[29, y, w, h], [71 - w, y, w, h]];
const INK = { sweat: [130, 130, 140], knit: [120, 20, 90], jersey: [220, 60, 40], long: [40, 120, 220], pants: [60, 65, 95], shoes: [20, 20, 25], shell: [30, 130, 60], white: [250, 250, 247], skin: [240, 190, 160] };
const top = (c, low) => tall(c, [30, 32, 14, 12], [56, 32, 14, 12], [44, 36, 12, 8], ...arms(33, 47), [37, 36, 26, low - 36]);
const CLOSET = [[SWEAT, NAMES.sweat, 2, top(INK.sweat, 84)], [KNIT, '가상 와인 니트', 2, top(INK.knit, 83)], [JERSEY, '가상 축구 유니폼', 2, tall(INK.jersey, [30, 32, 14, 14], [56, 32, 14, 14], [44, 36, 12, 8], [29, 34, 9, 16], [62, 34, 9, 16], [36, 36, 28, 46])], [LONG, NAMES.long, 2, top(INK.long, 88)],
  [PANTS, '가상 검정 바지', 3, tall(INK.pants, [38, 80, 24, 12], [38, 90, 11, 54], [51, 90, 11, 54])], [SHOES, '가상 검정 구두', 7, tall(INK.shoes, [37, 141, 12, 6], [51, 141, 12, 6])], [BARE, '가상 새 청바지', 3, null], [SHELL, '가상 하드쉘 재킷', 6, tall(INK.shell, [43, 30, 4, 6], [53, 30, 4, 6], [28, 33, 15, 10], [57, 33, 15, 10], ...arms(33, 47), [37, 33, 6, 54], [57, 33, 6, 54])]];
const PICTURES = { [BODY]: tall(INK.skin, [41, 6, 18, 20], [45, 26, 10, 6], [30, 34, 40, 10], [30, 34, 6, 54], [64, 34, 6, 54], [38, 32, 24, 60], [38, 90, 10, 55], [52, 90, 10, 55]), ...Object.fromEntries(CLOSET.flatMap(([, , , art], i) => [...(art ? [[file('wear', i), art]] : []), [file('flat', i), artPng([[20, 15, 60, 70, [140, 140, 146]]])]])) };
const CLOTHES = () => CLOSET.map(([id, title, f, art], i) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', raw_text: id === SWEAT ? '가상 메모 한 줄' : '', props: { [P.brand.id]: '가상 상표 이름', [P.size.id]: '105', [P.color.id]: GRAY, [P.fall.id]: true, [P.winter.id]: true }, metadata: { folder_id: U(f), wardrobe: { sheet: { code: `A-${i}`, last: {}, pic: file('flat', i), ...(art ? { wear: file('wear', i), body: BODY } : {}) } } } }));
const line = (id, layer, order = 0) => ({ note_id: id, layer, order, dx: 0, dy: 0, hidden: false, tuck: false }), look = outfit => note(LOOK, '가상 코디', U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit } } });
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), board = page => detail(page).locator('.lo-board .lo-flat'), said = page => page.locator('.kptu-notice-text'), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const pick = (box, slot, id = '') => box.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${id}"]`).first(), now = (box, slot) => box.locator(`[data-lo-slot="${slot}"] [data-lo-now]`), idsOf = flat => flat.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG));
async function open(page, width, height, { query = '', notes = CLOTHES(), more = {}, ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: [...closet({ wardrobe: { on: true, ...more }, life: 'wardrobe' }), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))], notes, pictures: PICTURES, ...server }); srv.s.folders[0].props_def = DEF;
  await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); return { ...srv, errors, worn: id => srv.row(id).metadata.wardrobe.worn };
}
const inks = (flat, points) => flat.evaluate((el, [points, INK]) => {
  if (!el.querySelector('.lo-on > div')) return []; const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width;
  for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
  return points.map(([px, py]) => { const d = x.getImageData(px * 4 + 2, py * 4 + 2, 1, 1).data; if (d[3] < 60) return 'none'; return Object.entries(INK).map(([n, v]) => [n, v.reduce((s, q, i) => s + Math.abs(q - d[i]), 0)]).sort((a, b) => a[1] - b[1])[0][0]; });
}, [points, INK]);
const sees = (flat, rows) => expect.poll(() => inks(flat, rows.map(r => r[0])), { message: rows.map(r => r[2]).join(' · ') }).toEqual(rows.map(r => r[1]));

// ---------- [자세히] 목록: 창이 아니라 목록 칸의 폭으로 줄 수를 정한다 ----------
// 한 줄(칸)마다: 글이 놓이는 폭, 오른쪽으로 잘린 상태 단추 수, 이름 줄 수.
const rowsNow = page => view(page).locator('.lw-rows').evaluate(box => {
  const rows = [...box.querySelectorAll('.lw-row')], at = rows.map(r => r.getBoundingClientRect());
  return { cols: new Set(at.map(r => Math.round(r.left))).size, text: Math.min(...rows.map(r => r.querySelector('.lw-name').getBoundingClientRect().width)), cut: rows.reduce((n, r) => { const edge = r.querySelector('.lw-set')?.getBoundingClientRect().right ?? 1e9; return n + [...r.querySelectorAll('[data-lw-cond]')].filter(b => b.getBoundingClientRect().right > edge + 1).length; }, 0), wide: box.scrollWidth - box.clientWidth };
});
for (const [label, width, height, touch, alone] of [['PC 929', 929, 860, false, 2], ['PC 1024', 1024, 860, false, 2], ['PC 1280', 1280, 900, false, 3], ['폴드 880', 880, 860, true, 2]]) test.describe(`[자세히] ${label}`, () => {
  test.use({ hasTouch: touch });
  test('옷 하나를 열어 목록 칸이 좁아지면 한 줄에 하나씩이고, 글이 세로로 떨어지거나 상태 단추가 잘리지 않는다', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '&cloth=all', more: { look: 'detail' } }); await expect(view(page).locator('.lw-row')).toHaveCount(CLOSET.length);
    const good = async (cols, say) => { const got = await rowsNow(page); expect(got, say).toMatchObject({ cut: 0 }); expect(got.wide, say).toBeLessThanOrEqual(0); expect(got.text, say).toBeGreaterThan(120); if (cols) expect(got.cols, say).toBe(cols); };
    await good(alone, '목록만'); await view(page).locator(`[data-lw-open="${KNIT}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); await good(1, '하나를 연 뒤');
    const grip = view(page).getByRole('separator', { name: '목록과 한 개 보기 칸 폭 조절' }), drag = async dx => { const b = await grip.boundingBox(), x = b.x + b.width / 2, y = b.y + Math.min(200, b.height / 2); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 6 }); await page.mouse.up(); };
    await drag(-400); await good(1, '가장 좁게'); await drag(700); await good(null, '가장 넓게'); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

// ---------- 기본 무지티만 있는 코디 ----------
for (const [label, rows, count, shown] of [['무지티 하나', [line(WHITE, 'tee')], 1, [WHITE]], ['신발만 함께', [line(WHITE, 'tee'), line(SHOES, 'shoes')], 2, [SHOES, WHITE]], ['바지·신발과', [line(PANTS, 'bottom'), line(WHITE, 'tee'), line(SHOES, 'shoes')], 3, [SHOES, PANTS, WHITE]], ['입은 그림이 없는 바지와', [line(BARE, 'bottom'), line(WHITE, 'tee')], 2, [WHITE]]]) test(`기본 무지티만 있는 코디(${label}): 입은 모습을 그릴 수 있는 만큼 보이고, 오늘 입음은 무지티도 한 벌로 센다`, async ({ page }) => {
  const { errors, worn } = await open(page, 412, 860, { notes: [...CLOTHES(), look(rows)], query: `&outfit=${LOOK}` }), D = detail(page); await expect(board(page)).toHaveAttribute('data-look', 'worn'); await expect(D.locator('[data-lo-worn]')).toHaveAttribute('aria-pressed', 'true'); expect(await idsOf(board(page))).toEqual(shown);
  await sees(board(page), [[[50, 15], 'skin', '얼굴'], [[50, 60], 'white', '무지티'], [[43, 110], shown.includes(PANTS) ? 'pants' : 'skin', '다리']]);
  await D.locator('[data-lo-spread]').click(); await expect(board(page)).toHaveAttribute('data-look', 'flat'); await expect(board(page).locator('.lo-g')).toHaveCount(rows.length); await D.locator('[data-lo-worn]').click(); await expect(board(page)).toHaveAttribute('data-look', 'worn');
  await D.locator('[data-lw-wear]').click(); await expect(said(page)).toContainText(`오늘 입음 · 가상 코디 · 옷 ${count}벌`); await expect.poll(() => worn(LOOK)).toEqual([TODAY]);
  await D.locator('[data-lw-wear]').click(); await expect(said(page)).toContainText(`오늘 입음 뺌 · 가상 코디 · 옷 ${count}벌`); await expect.poll(() => worn(LOOK) || []).toEqual([]); expect(errors).toEqual([]);
});

test('등록한 윗옷이 있는 코디는 전처럼 하의가 없으면 입은 모습이 막힌다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(WHITE, 'tee'), line(KNIT, 'knit')])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(board(page)).toHaveAttribute('data-look', 'flat'); await D.locator('[data-lo-worn]').click({ force: true }); await expect(said(page)).toContainText('하의 없음'); expect(errors).toEqual([]);
});

// ---------- 겹친 두 벌 ----------
for (const [label, width, height] of [['폰 412', 412, 860], ['폰 344', 344, 780], ['PC 1280', 1280, 900]]) test.describe(`이름 둘 ${label}`, () => {
  test.use({ hasTouch: width < 900 });
  test('긴 이름 두 벌은 자리를 나눠 둘 다 알아볼 만큼 보이고, 짧은 쪽은 안 잘린다. 줄은 하나', async ({ page }) => {
    const { errors } = await open(page, width, height, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(LONG, 'tee'), line(SWEAT, 'tee', 1)])], query: `&outfit=${LOOK}` }), D = detail(page), names = now(D, 'tee').locator(':scope > span'); await expect(names).toHaveText([NAMES.sweat, NAMES.long]);
    const sizes = () => names.evaluateAll(els => els.map(e => ({ w: e.clientWidth, full: e.scrollWidth, line: e.parentElement.clientWidth }))); let [a, b] = await sizes(); const fair = Math.min(b.full, a.line * .4); expect(b.w, '둘째 이름').toBeGreaterThanOrEqual(Math.floor(fair)); expect(a.w, '첫 이름').toBeGreaterThanOrEqual(Math.floor(Math.min(a.full, a.line * .4)));
    await pick(D, 'tee', WHITE).click(); await expect(names).toHaveText([NAMES.sweat, '흰색 무지티']); [a, b] = await sizes(); expect(b.full, '짧은 이름은 다 보임').toBeLessThanOrEqual(b.w); expect(a.w, '긴 이름이 나머지를 씀').toBeGreaterThan(Math.min(a.full, a.line * .4) - 1); expect((await now(D, 'tee').boundingBox()).height).toBeLessThanOrEqual(20); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test('긴팔 티와 반팔 유니폼을 함께 고르면 유니폼이 위: 이름·그림·저장 차례가 같고, 맨투맨은 유니폼 위, 무지티와는 바뀐다', async ({ page }) => {
  const srv = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), { errors } = srv, D = detail(page), saved = () => srv.row(LOOK).metadata.wardrobe.outfit.filter(r => r.layer === 'tee').map(r => r.note_id);
  await pick(D, 'tee', JERSEY).click(); await pick(D, 'tee', LONG).click(); await expect(now(D, 'tee')).toHaveText(`가상 축구 유니폼 + ${NAMES.long}`); await expect.poll(saved).toEqual([LONG, JERSEY]); await expect.poll(() => idsOf(board(page))).toEqual([PANTS, LONG, JERSEY]);
  await sees(board(page), [[[50, 60], 'jersey', '몸통은 유니폼'], [[32, 40], 'jersey', '반소매'], [[32, 65], 'long', '소매 아래 긴팔'], [[32, 84], 'skin', '손']]);
  await pick(D, 'tee', WHITE).click(); await expect(now(D, 'tee')).toHaveText(`${NAMES.long} + 흰색 무지티`); await pick(D, 'tee', JERSEY).click(); await pick(D, 'tee', SWEAT).click(); await expect(now(D, 'tee')).toHaveText(`${NAMES.sweat} + 가상 축구 유니폼`); await expect.poll(() => idsOf(board(page))).toEqual([PANTS, JERSEY, SWEAT]); expect(errors).toEqual([]);
});

// ---------- 실측 칸 ----------
for (const [label, width] of [['폰 344', 344], ['폰 360', 360], ['폰 412', 412]]) test.describe(`실측 ${label}`, () => {
  test.use({ hasTouch: true });
  test('이름과 숫자가 겹치지 않고 제 칸 안에 있다', async ({ page }) => {
    const { errors } = await open(page, width, 800, { query: `&cloth=${PANTS}` }), D = detail(page), sizes = D.locator('.lw-size'); await expect(sizes).toHaveCount(6); await sizes.nth(1).locator('input').fill('105.5'); await page.keyboard.press('Enter');
    const bad = await sizes.evaluateAll(els => els.flatMap(e => { const box = e.getBoundingClientRect(), name = e.querySelector('span').getBoundingClientRect(), unit = e.querySelector('.lw-unit').getBoundingClientRect(), out = []; if (name.right > unit.left + .5) out.push(`${e.textContent} 이름과 숫자`); if (unit.right > box.right + .5) out.push(`${e.textContent} 칸 밖 ${unit.right - box.right}`); return out; })); expect(bad).toEqual([]); expect(await sizes.evaluateAll(els => new Set(els.map(e => Math.round(e.getBoundingClientRect().top))).size), '한 줄에 둘씩').toBe(3); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});
