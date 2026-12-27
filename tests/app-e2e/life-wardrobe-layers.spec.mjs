import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng, DEF, P, GRAY } from './helpers/wardrobe-server.mjs';
import { reload } from './helpers/wardrobe-lay.mjs';

// 옷장 겹쳐 입기(사용자 결정 12/26, 설계 docs/design/wardrobe-layers.md): 줄 이름, 한 줄에서 한 겹 더, 줄 머리 한 줄, 입는 차례, 옷마다 고르는 코디 줄. 가짜 서버·코드로 그린 가짜 도형 옷(100 × 150칸)만. 시계 2026-10-06 10:00 KST.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 780, true], ['폰 344', 344, 780, true], ['폴드 880', 880, 860, true]], TODAY = '2026-10-06', REGION = '59,127 서울 마포구';
const [SWEAT, HOODIE, JERSEY, KNIT, CARD, FLEECE, VEST, SHELL, COAT, SHIRT, PANTS, LONG] = [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112].map(U), LOOK = U(201), WHITE = 'ffffffff-7ee0-4000-8000-000000000001', NAVY = 'ffffffff-7ee0-4000-8000-000000000006';
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), tall = (color, ...boxes) => artPng(boxes.map(b => [...b, color]), 100, 150), arms = (y, h, w = 6) => [[29, y, w, h], [71 - w, y, w, h]];
const INK = { sweat: [130, 130, 140], hoodie: [20, 20, 25], jersey: [220, 60, 40], knit: [120, 20, 90], card: [150, 90, 200], fleece: [225, 190, 110], vest: [30, 130, 60], shell: [20, 70, 170], coat: [110, 80, 50], shirt: [120, 200, 235], pants: [60, 65, 95], long: [240, 120, 180], white: [250, 250, 247], skin: [240, 190, 160] };
// 닫힌 윗옷(둥근 목)·앞이 열린 겉옷(가운데 틈)·소매 없는 조끼. 안쪽 옷일수록 조금 길게 그려 삐져나옴을 본다.
const closed = (c, low, wide = 0) => tall(c, [30 - wide, 32, 14 + wide, 12], [56, 32, 14 + wide, 12], [44, 36, 12, 8], ...arms(33, 47, 7), [37 - wide, 36, 26 + wide * 2, low - 36]);
const opened = (c, low, gap, sleeves = true) => tall(c, [43, 30, 4, 6], [53, 30, 4, 6], [sleeves ? 28 : 36, 33, 22 - (sleeves ? 0 : 8) - gap, 10], [50 + gap, 33, 22 - (sleeves ? 0 : 8) - gap, 10], ...(sleeves ? arms(33, 47, 7) : []), [37, 33, 13 - gap, low - 33], [50 + gap, 33, 13 - gap, low - 33]);
const CLOSET = [[SWEAT, '가상 회색 맨투맨', 2, closed(INK.sweat, 84)], [HOODIE, '가상 검정 후디', 2, closed(INK.hoodie, 84)], [JERSEY, '가상 축구 유니폼', 2, tall(INK.jersey, [30, 32, 40, 14], [44, 34, 12, 6], [37, 36, 26, 48])], [KNIT, '가상 와인 니트', 2, closed(INK.knit, 83)], [CARD, '가상 보라 가디건', 2, opened(INK.card, 83, 5)],
  [FLEECE, '가상 플리스 재킷', 6, opened(INK.fleece, 85, 6)], [VEST, '가상 누빔 조끼', 6, opened(INK.vest, 84, 5, false)], [SHELL, '가상 하드쉘 재킷', 6, opened(INK.shell, 88, 9)], [COAT, '가상 울 코트', 6, opened(INK.coat, 108, 8)], [SHIRT, '가상 하늘 셔츠', 2, tall(INK.shirt, [43, 29, 4, 6], [53, 29, 4, 6], [30, 32, 40, 12], ...arms(33, 47), [36, 32, 28, 56])],
  [PANTS, '가상 검정 바지', 3, tall(INK.pants, [38, 80, 24, 12], [38, 90, 11, 54], [51, 90, 11, 54])], [LONG, '가상 긴팔 티셔츠', 2, closed(INK.long, 86)]];
const PICTURES = { [BODY]: tall(INK.skin, [41, 6, 18, 20], [45, 26, 10, 6], [30, 34, 40, 10], [30, 34, 6, 54], [64, 34, 6, 54], [38, 32, 24, 60], [38, 90, 10, 55], [52, 90, 10, 55]), ...Object.fromEntries(CLOSET.flatMap(([, , , art], i) => [[file('wear', i), art], [file('flat', i), artPng([[20, 15, 60, 70, [140, 140, 146]]])]])) };
const STUFF = 'p_layers_stuff', CLOTHES = () => CLOSET.map(([id, title, f], i) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', props: id === SWEAT ? { [STUFF]: '면 80 폴리에스터 20', [P.color.id]: GRAY } : id === FLEECE ? { [STUFF]: '폴리에스터' } : null, metadata: { folder_id: U(f), wardrobe: { sheet: { code: `A-${i}`, last: {}, pic: file('flat', i), wear: file('wear', i), body: BODY } } } }));
const line = (id, layer, order = 0) => ({ note_id: id, layer, order, dx: 0, dy: 0, hidden: false, tuck: false }), look = outfit => note(LOOK, '가상 코디', U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit } } });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]'), board = page => detail(page).locator('.lo-board .lo-flat'), today = page => home(page).locator('.lo-look.is-on .lo-flat');
const row = (box, slot) => box.locator(`[data-lo-slot="${slot}"]`), pick = (box, slot, id = '') => row(box, slot).locator(`[data-lo-pick="${id}"]`).first(), now = (box, slot) => row(box, slot).locator('[data-lo-now]'), pressed = (el, on = true) => expect(el).toHaveAttribute('aria-pressed', String(on));
const idsOf = flat => flat.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG)), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function open(page, width, height, { query = '', notes = CLOTHES(), sky = null, ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const folders = [...closet({ wardrobe: { on: true, ...(sky ? { region: REGION } : {}) }, life: 'wardrobe' }), folder(6, '겉옷', U(1))]; folders[0].props_def = [...DEF, { id: STUFF, name: '재질', type: 'text' }];
  const srv = wardrobeServer(page, { folders, notes, pictures: PICTURES, ...server }); if (sky) srv.s.sky = { fresh: true, days: [{ day: TODAY, feel: sky.tmin, pop: 0, rain: 0, wind: 1, sky: '맑음', wet: '', source: 'open_meteo', ...sky }] };
  await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); return { ...srv, errors, saved: () => srv.row(LOOK).metadata.wardrobe.outfit.map(r => [r.note_id, r.layer]) };
}
// 화면에 실제로 보이는 색 이름(겹친 그림을 화면 차례대로 한 캔버스에 합쳐 읽는다).
const inks = (flat, points) => flat.evaluate((el, [points, INK]) => {
  if (!el.querySelector('.lo-on > div')) return []; const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), box = el.querySelector('.lo-on > div').getBoundingClientRect(), k = 400 / box.width;
  for (const art of el.querySelectorAll('.lo-on img,.lo-on canvas')) { const r = art.getBoundingClientRect(); x.drawImage(art, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); }
  return points.map(([px, py]) => { const d = x.getImageData(px * 4 + 2, py * 4 + 2, 1, 1).data; if (d[3] < 60) return 'none'; return Object.entries(INK).map(([n, v]) => [n, v.reduce((s, q, i) => s + Math.abs(q - d[i]), 0)]).sort((a, b) => a[1] - b[1])[0][0]; });
}, [points, INK]);
const sees = (flat, rows, message = '') => expect.poll(() => inks(flat, rows.map(r => r[0])), { message: message + rows.map(r => r[2]).join(' · ') }).toEqual(rows.map(r => r[1]));

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('한 줄에서 한 겹 더: 갈래가 다르면 겹치고, 같으면 바뀌고, 다시 누르면 빠지고, 없이는 모두 비운다. 저장·새로고침에도 그대로', async ({ page }) => {
    const srv = await open(page, width, height, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page), { errors, saved } = srv; await expect(row(D, 'outer')).toBeVisible();
    await expect(D.locator('.lo-slot-head .lw-label')).toHaveText(['겉옷', '미드레이어', '셔츠', '티셔츠·맨투맨', '하의', '모자', '소품']); expect(await D.locator('.lo-slot-head .lw-label').evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth).length), '줄 이름이 안 잘림').toBe(0);
    const spots = () => D.locator('[data-lo-slot]').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top - els[0].getBoundingClientRect().top))), before = await spots();
    await pick(D, 'tee', SWEAT).click(); await expect(now(D, 'tee')).toHaveText('가상 회색 맨투맨 · 면 80 폴리에스터 20 · 회색'); await pick(D, 'tee', WHITE).click(); await expect(now(D, 'tee')).toHaveText('가상 회색 맨투맨 + 흰색 무지티'); await pressed(pick(D, 'tee', SWEAT)); await pressed(pick(D, 'tee', WHITE)); await pressed(pick(D, 'tee'), false);
    await pick(D, 'knit', FLEECE).click(); await pick(D, 'knit', KNIT).click(); await expect(now(D, 'knit')).toHaveText('가상 플리스 재킷 + 가상 와인 니트'); await pick(D, 'outer', SHELL).click();
    await expect.poll(saved).toEqual([[PANTS, 'bottom'], [WHITE, 'tee'], [SWEAT, 'tee'], [KNIT, 'knit'], [FLEECE, 'knit'], [SHELL, 'outer']]); expect(await spots(), '아래 줄이 안 움직임').toEqual(before);
    await pick(D, 'tee', HOODIE).click(); await expect(now(D, 'tee')).toHaveText('가상 검정 후디 + 흰색 무지티'); await pick(D, 'tee', JERSEY).click(); await expect(now(D, 'tee')).toHaveText('가상 검정 후디 + 가상 축구 유니폼'); await pick(D, 'tee', JERSEY).click(); await expect(now(D, 'tee')).toContainText('가상 검정 후디'); await expect(now(D, 'tee')).not.toContainText('+');
    await pick(D, 'knit', VEST).click(); await expect(now(D, 'knit')).toHaveText('가상 누빔 조끼 + 가상 와인 니트'); await reload(page); await expect(now(D, 'knit')).toHaveText('가상 누빔 조끼 + 가상 와인 니트'); await expect(board(page)).toHaveAttribute('data-look', 'worn'); expect(await idsOf(board(page))).toEqual([PANTS, HOODIE, KNIT, VEST, SHELL]);
    await pick(D, 'knit').click(); await expect(now(D, 'knit')).toHaveText('없이'); await expect.poll(saved).toEqual([[PANTS, 'bottom'], [HOODIE, 'tee'], [SHELL, 'outer']]); await pick(D, 'outer', SHELL).click(); await pressed(pick(D, 'outer', SHELL)); // 하나씩 고르는 줄은 전과 같음
    expect(await spots()).toEqual(before); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('줄 머리: 재질이 긴 옷을 골라도 한 줄이고, 모든 줄에서 이름과 그림 사이가 같다', async ({ page }) => {
    const { errors } = await open(page, width, height, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(SHIRT, 'shirt')])], query: `&outfit=${LOOK}` }), D = detail(page); await expect(row(D, 'outer')).toBeVisible();
    const gaps = () => D.locator('[data-lo-slot]').evaluateAll(els => els.map(e => [e.querySelector('.lo-slot-head').getBoundingClientRect().height, e.querySelector('.lo-strip').getBoundingClientRect().top - e.querySelector('.lo-slot-head').getBoundingClientRect().bottom].map(Math.round))), first = await gaps(); expect(new Set(first.map(String)).size, JSON.stringify(first)).toBe(1); expect(first[0][0]).toBeLessThanOrEqual(20); expect(first[0][1]).toBeLessThanOrEqual(2);
    for (const [slot, id] of [['tee', SWEAT], ['knit', FLEECE], ['knit', KNIT], ['tee', WHITE], ['outer', COAT], ['shirt', '']]) { await pick(D, slot, id).click(); await pressed(pick(D, slot, id)); expect(await gaps(), `${slot} ${id}`).toEqual(first); }
    const both = await now(D, 'knit').locator('span').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().width))); expect(both.length).toBe(2); expect(Math.min(...both)).toBeGreaterThan(40); expect(errors).toEqual([]);
  });
});

// 빠르게 이어 누르기: 첫 옷의 저장 답이 늦게 와도 그사이 고른 옷이 화면·저장에서 빠지지 않는다(12/26 반복 시험에서 찾은 고장).
test('빠르게 이어 누르기: 앞 저장의 늦은 답이 방금 고른 옷을 되돌리지 않는다', async ({ page }) => {
  const { s, patches, saved, errors } = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page), gate = () => { let go; s.hold = new Promise(ok => { go = ok; }); return go; };
  const first = gate(); await pick(D, 'tee', SWEAT).click(); await expect.poll(() => patches(LOOK).length, { message: '첫 저장이 나감' }).toBe(1);
  await pick(D, 'knit', KNIT).click(); await expect(now(D, 'knit')).toContainText('가상 와인 니트');
  const second = gate(); first(); await expect.poll(() => patches(LOOK).length, { message: '첫 저장의 답을 받은 뒤 둘째 저장이 나감(붙잡혀 있음)' }).toBe(2);
  await pick(D, 'outer', SHELL).click(); await expect(now(D, 'outer')).not.toHaveText(''); await expect(now(D, 'knit')).toContainText('가상 와인 니트');
  s.hold = null; second(); await expect.poll(saved).toEqual([[PANTS, 'bottom'], [SWEAT, 'tee'], [KNIT, 'knit'], [SHELL, 'outer']]); await expect(now(D, 'knit')).toContainText('가상 와인 니트'); expect(errors).toEqual([]);
});

test('입는 차례: 꼭 되는 세 조합이 안에서 밖으로 보이고, 안쪽 옷이 바깥으로 삐져나오지 않는다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom')])], query: `&outfit=${LOOK}` }), D = detail(page), wear = async list => { for (const slot of ['outer', 'knit', 'shirt', 'tee']) if (await pick(D, slot).getAttribute('aria-pressed') !== 'true') await pick(D, slot).click(); for (const [slot, id] of list) await pick(D, slot, id).click(); await expect(board(page)).toHaveAttribute('data-look', 'worn'); };
  const edge = [[[32, 82], 'skin', '손'], [[36, 65], 'none', '소매와 몸통 사이'], [[50, 15], 'skin', '얼굴']];
  await wear([['outer', SHELL], ['knit', FLEECE], ['tee', SWEAT], ['tee', WHITE]]); await expect.poll(() => idsOf(board(page))).toEqual([PANTS, WHITE, SWEAT, FLEECE, SHELL]); await sees(board(page), [[[50, 60], 'sweat', '열린 앞의 맨투맨'], [[43, 60], 'fleece', '셸 안의 플리스'], [[39, 60], 'shell', '셸 앞판'], [[32, 60], 'shell', '소매'], ...edge], '티+맨투맨+플리스+셸: ');
  await wear([['tee', WHITE], ['shirt', SHIRT], ['knit', KNIT], ['knit', VEST], ['outer', SHELL]]); await expect.poll(() => idsOf(board(page))).toEqual([PANTS, WHITE, SHIRT, KNIT, VEST, SHELL]); await sees(board(page), [[[50, 60], 'knit', '니트'], [[43, 60], 'vest', '조끼'], [[39, 60], 'shell', '셸'], [[45, 31], 'shell', '깃'], ...edge], '티+셔츠+니트+조끼+셸: ');
  await wear([['shirt', SHIRT], ['tee', SWEAT], ['outer', COAT]]); await expect.poll(() => idsOf(board(page))).toEqual([PANTS, SHIRT, SWEAT, COAT]); await sees(board(page), [[[50, 60], 'sweat', '셔츠 위의 맨투맨'], [[39, 60], 'coat', '코트'], [[50, 86], 'shirt', '맨투맨 아래 셔츠 밑단'], ...edge.slice(1)], '셔츠+맨투맨+코트: ');
  // 셔츠 안의 긴팔은 셔츠 밑, 맨투맨 안의 긴팔도 밑
  await wear([['shirt', SHIRT], ['tee', LONG]]); await expect.poll(() => idsOf(board(page))).toEqual([PANTS, LONG, SHIRT]); await wear([['tee', SWEAT], ['tee', LONG]]); await expect.poll(() => idsOf(board(page))).toEqual([PANTS, LONG, SWEAT]); await sees(board(page), [[[50, 60], 'sweat', '맨투맨'], [[32, 60], 'sweat', '소매'], ...edge]);
  await D.locator('[data-lo-spread]').click(); await expect(board(page)).toHaveAttribute('data-look', 'flat'); await expect(board(page).locator('.lo-g')).toHaveCount(3); expect(errors).toEqual([]);
});

test('옛 코디: 니트 자리의 맨투맨과 겉옷 자리의 플리스는 열면 제 줄에 있고, 옷을 바꾸면 새 자리로 저장된다. 열기만 해서는 쓰지 않는다', async ({ page }) => {
  const { s, errors, saved } = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(WHITE, 'tee'), line(SWEAT, 'knit'), line(FLEECE, 'outer')])], query: `&outfit=${LOOK}` }), D = detail(page);
  await expect(now(D, 'tee')).toHaveText('가상 회색 맨투맨 + 흰색 무지티'); await expect(now(D, 'knit')).toContainText('가상 플리스 재킷'); await expect(now(D, 'outer')).toHaveText('없이'); await pressed(pick(D, 'tee', SWEAT)); expect(s.writes).toEqual([]);
  await pick(D, 'outer', SHELL).click(); await expect.poll(saved).toEqual([[PANTS, 'bottom'], [WHITE, 'tee'], [SWEAT, 'tee'], [FLEECE, 'knit'], [SHELL, 'outer']]);
  s.fail.add('patch'); await pick(D, 'tee', SWEAT).click(); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); await expect(now(D, 'tee')).toHaveText('가상 회색 맨투맨 + 흰색 무지티'); expect(errors).toEqual([]);
});

test('코디 줄: 옷 상세에서 겉옷을 미드레이어로 바꾸면 그 줄로 가고 새로고침해도 이기며, 저절로 정해지는 줄로 돌리면 적은 것이 지워지고, 실패하면 되돌린다', async ({ page }) => {
  const srv = await open(page, 412, 860, { notes: CLOTHES(), query: `&cloth=${COAT}` }), { s, errors } = srv, D = detail(page), set = D.getByLabel('코디 줄'), stored = () => srv.row(COAT).metadata.wardrobe.row;
  await expect(set).toHaveValue('outer'); await expect(set.locator('option')).toHaveText(['겉옷', '미드레이어', '셔츠', '티셔츠·맨투맨']); await set.selectOption('knit'); await expect.poll(stored).toBe('knit'); expect(srv.row(COAT).metadata.wardrobe.sheet.code).toBe('A-8'); expect(srv.row(COAT).metadata.folder_id).toBe(U(6));
  await reload(page); await expect(set).toHaveValue('knit'); s.fail.add('patch'); await set.selectOption('tee'); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); await expect(set).toHaveValue('knit');
  await view(page).locator('[data-lw-back]').click(); await view(page).locator('[data-lw-tab="outfit"]').click(); await expect(pick(home(page), 'knit', COAT)).toHaveCount(1); await expect(row(home(page), 'outer').locator(`[data-lo-pick="${COAT}"]`)).toHaveCount(0);
  await pick(home(page), 'outer', SHELL).click(); if (await pick(home(page), 'knit', COAT).getAttribute('aria-pressed') !== 'true') await pick(home(page), 'knit', COAT).click(); await expect(now(home(page), 'knit')).toContainText('가상 울 코트');
  await view(page).locator('[data-lw-tab="cloth"]').click(); await view(page).locator(`[data-lw-open="${COAT}"]`).click(); await set.selectOption('outer'); await expect.poll(stored).toBe(undefined); await view(page).locator('[data-lw-back]').click(); await view(page).locator(`[data-lw-open="${PANTS}"]`).click(); await expect(D.getByLabel('종류')).toBeVisible(); await expect(set).toHaveCount(0); expect(errors).toEqual([]);
});

test('겹친 옷이 오늘 입음·달력·입은 옷 창·다시 선택 뒤에도 그대로이고, 입은 날은 겹친 옷마다 적힌다', async ({ page }) => {
  const srv = await open(page, 412, 860, { notes: [...CLOTHES(), look([line(PANTS, 'bottom'), line(WHITE, 'tee'), line(SWEAT, 'tee', 1), line(KNIT, 'knit'), line(FLEECE, 'knit', 1), line(SHELL, 'outer')])], query: `&outfit=${LOOK}` }), { errors, saved } = srv, all = saved(); await expect(board(page)).toHaveAttribute('data-look', 'worn');
  await detail(page).locator('[data-lw-wear]').click(); for (const id of [PANTS, SWEAT, KNIT, FLEECE, SHELL]) await expect.poll(() => srv.row(id).metadata.wardrobe.worn).toEqual([TODAY]); await view(page).locator('[data-lw-back]').click();
  const day = view(page).locator(`[data-lc-day="${TODAY}"]`); await day.scrollIntoViewIfNeeded(); await expect(day.locator('.lo-flat')).toHaveAttribute('data-state', 'ready'); expect(await idsOf(day)).toEqual([PANTS, WHITE, SWEAT, KNIT, FLEECE, SHELL]);
  await day.click(); const sheet = page.locator('#lifeWornSheet'); await expect(sheet.locator('[data-lc-names] .lw-t')).toHaveText(['가상 하드쉘 재킷', '가상 플리스 재킷', '가상 와인 니트', '가상 회색 맨투맨', '흰색 무지티', '가상 검정 바지']); await sheet.locator('[data-lc-close]').click(); await expect(sheet).toHaveCount(0);
  await home(page).locator('[data-lo-shuffle]').click(); await expect(home(page).locator('[data-lo-look]').first()).toBeVisible(); expect(saved()).toEqual(all); await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await expect(now(detail(page), 'knit')).toHaveText('가상 플리스 재킷 + 가상 와인 니트'); expect(errors).toEqual([]);
});

test('추운 날 추천: 무지티 + 맨투맨·니트 + 미드레이어 + 겉옷이 나오고, 바람 부는 날은 셸이 바깥. 바꿔 보다 저장해도 겹이 남는다', async ({ page }) => {
  const { s, errors } = await open(page, 1280, 900, { sky: { tmin: -3, tmax: 4, wind: 9 }, notes: CLOTHES().filter(n => n.id !== LONG) }), H = home(page); await expect(H.locator('[data-lo-look]')).toHaveCount(3); await expect(today(page)).toHaveAttribute('data-look', 'worn');
  await pressed(pick(H, 'outer', SHELL)); expect(await H.locator('[data-lo-slot="knit"] [data-lo-pick][aria-pressed="true"]:not(.lo-none)').count()).toBeGreaterThan(0); expect(await row(H, 'tee').locator('[data-lo-tone][aria-pressed="true"]').count()).toBe(1); await expect(H.locator('.lo-look.is-on .lo-why')).toHaveText(/겉옷까지 [네다]/);
  const ids = await idsOf(today(page)); await H.locator('[data-lo-save]').click(); await expect(H.locator('[data-lo-save]')).toHaveText('저장됨'); expect(s.notes.find(n => n.title === '코디 1').metadata.wardrobe.outfit.filter(r => r.layer !== 'shoes').map(r => r.note_id).sort()).toEqual([...ids].sort()); expect(errors).toEqual([]);
});

test('입은 옷 사진: 맨투맨과 그 안의 티셔츠, 플리스와 니트를 함께 찾아 겹쳐 놓고 저장한다', async ({ page }) => {
  const srv = await open(page, 412, 860, {}), { s, errors } = srv; s.photo = PICTURES[BODY]; const item = (slot, name, no) => ({ photo: 1, slot, name, color: '', pattern: '민무늬', neck: '라운드', box: [.2, .2, .5, .4], no, alike: [] });
  s.wear = b => { const no = word => b.clothes.findIndex(c => c.text.includes(word)) + 1; expect(b.clothes[no('맨투맨') - 1].slot).toBe('tee'); expect(b.clothes[no('플리스') - 1].slot).toBe('knit'); return [item('tee', '회색 맨투맨', no('맨투맨')), item('tee', '빨간 유니폼', no('유니폼')), item('knit', '플리스', no('플리스')), item('knit', '와인 니트', no('와인')), item('bottom', '검정 바지', no('바지'))]; };
  await view(page).getByRole('button', { name: '＋ 입은 옷' }).click(); const sheet = page.locator('#lifeWornSheet'); await sheet.locator('[data-lc-file="file"]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PICTURES[BODY] });
  await expect(now(sheet, 'tee')).toHaveText('가상 회색 맨투맨 + 가상 축구 유니폼', { timeout: 15000 }); await expect(now(sheet, 'knit')).toHaveText('가상 플리스 재킷 + 가상 와인 니트'); await expect(sheet.locator('[data-lc-say]')).toHaveText('');
  await pick(sheet, 'tee', WHITE).click(); await expect(now(sheet, 'tee')).toHaveText('가상 회색 맨투맨 + 흰색 무지티'); await sheet.locator('[data-lc-save]').click(); await expect(sheet).toHaveCount(0);
  await expect.poll(() => s.notes.find(n => n.metadata.wardrobe?.shot)?.metadata.wardrobe.outfit?.map(r => r.note_id)).toEqual([PANTS, WHITE, SWEAT, KNIT, FLEECE]); expect(errors).toEqual([]);
});
