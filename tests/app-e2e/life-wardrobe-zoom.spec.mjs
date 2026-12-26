import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { bigPic, enlarge, fingers, full, laidIn, shrink, spotOf, tapAt } from './helpers/wardrobe-lay.mjs';

// 옷장 코디 그림: 폰은 한 벌이 칸을 채우고(옆 벌 안 보임), 그림을 누르면 그림만 전체 화면(아래에 입은 옷 이름, 두 손가락·두 번 톡 확대, 뒤로가기·✕ = 보던 자리), 입은 옷 이름은 몇 벌이든 모두(설계 docs/design/wardrobe-outfit.md 1·2-2절, 2026-12-27 사용자 결정).
// 가짜 서버·가짜 옷·코드로 그린 가짜 도형 그림만. 손가락은 실제 터치 입력(CDP). 시계 2026-10-06 10:00 KST(가을).
const PHONES = [['폰 344', 344, 882], ['폰 412', 412, 860]], WIDE = [['폴드 880', 880, 900, true], ['PC 1280', 1280, 900, false]];
const [KNIT, SHIRT, PANTS, COAT, SHOES, TEE, FLEECE, CAP, BAG, BELT, WATCH] = [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111].map(U), LOOK = U(201);
const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), S = 8, big = (...boxes) => artPng(boxes.map(([x, y, w, h, c]) => [x * S, y * S, w * S, h * S, c]), 100 * S, 150 * S), square = (...boxes) => artPng(boxes.map(([x, y, w, h, c]) => [x * S, y * S, w * S, h * S, c]), 100 * S);
const SKIN = [222, 184, 150], C = { knit: [140, 140, 146], shirt: [200, 215, 235], pants: [60, 65, 95], coat: [90, 100, 80], shoes: [70, 60, 55], tee: [240, 240, 236], fleece: [205, 170, 100], cap: [45, 60, 92] };
// [입은 그림, 펼친 그림]. 원본은 800 × 1200 / 800 × 800 — 목록·처음 그림은 480·640으로 줄여 쓴다.
const ART = { [KNIT]: [big([29, 30, 42, 46, C.knit]), square([30, 12, 40, 70, C.knit], [12, 16, 76, 30, C.knit])], [SHIRT]: [big([29, 29, 42, 48, C.shirt]), square([30, 12, 40, 70, C.shirt], [14, 16, 72, 56, C.shirt])], [PANTS]: [big([33, 72, 34, 70, C.pants]), square([34, 6, 14, 88, C.pants], [52, 6, 14, 88, C.pants], [34, 6, 32, 20, C.pants])],
  [COAT]: [big([28, 29, 12, 85, C.coat], [60, 29, 12, 85, C.coat]), square([22, 8, 26, 82, C.coat], [52, 8, 26, 82, C.coat])], [SHOES]: [big([33, 139, 14, 8, C.shoes], [53, 139, 14, 8, C.shoes]), square([15, 35, 70, 30, C.shoes])], [TEE]: [big([30, 30, 40, 44, C.tee]), square([20, 15, 60, 70, C.tee])], [FLEECE]: [big([28, 29, 13, 50, C.fleece], [59, 29, 13, 50, C.fleece]), square([20, 15, 60, 70, C.fleece])] };
const PLAIN = square([20, 35, 60, 30, C.cap]), IDS = Object.keys(ART), PICTURES = { [BODY]: big([40, 6, 20, 20, SKIN], [30, 28, 40, 45, SKIN], [34, 73, 32, 72, SKIN]), ...Object.fromEntries(IDS.flatMap((id, i) => [[file('wear', i), ART[id][0]], [file('flat', i), ART[id][1]]])), [file('flat', 99)]: PLAIN };
const cloth = (id, title, f) => { const i = IDS.indexOf(id); return note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { sheet: { code: `Z-${id.slice(-3)}`, last: {}, pic: file('flat', i < 0 ? 99 : i), ...(i < 0 ? {} : { wear: file('wear', i), body: BODY }) } } } }); };
const CLOTHES = () => [cloth(KNIT, '가상 회색 니트', 2), cloth(SHIRT, '가상 하늘 셔츠', 2), cloth(PANTS, '가상 남색 바지', 3), cloth(COAT, '가상 국방 코트', 6), cloth(SHOES, '가상 밤색 운동화', 7)];
const MORE = () => [cloth(TEE, '가상 흰 반팔 티셔츠', 2), cloth(FLEECE, '가상 아주 긴 이름의 모래색 플리스 재킷', 6), cloth(CAP, '가상 남색 모자', 8), cloth(BAG, '가상 검정 가방', 9), cloth(BELT, '가상 밤색 벨트', 9), cloth(WATCH, '가상 은색 시계', 9)];
// 서로 다른 세 벌이 나오게 하는 같은 그림의 다른 옷.
const EXTRA = () => [[121, '가상 검정 니트', 2, KNIT], [122, '가상 흰 셔츠', 2, SHIRT], [123, '가상 회색 바지', 3, PANTS], [124, '가상 검정 바지', 3, PANTS], [125, '가상 감색 코트', 6, COAT], [126, '가상 흰 운동화', 7, SHOES]].map(([n, title, f, like]) => ({ ...cloth(like, title, f), id: U(n) }));
const line = (id, layer, order = 0) => ({ note_id: id, layer, order, dx: 0, dy: 0, hidden: false, tuck: false }), FULL = [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(KNIT, 'top_out'), line(COAT, 'outer'), line(SHOES, 'shoes')], ALL = [line(PANTS, 'bottom'), line(TEE, 'tee'), line(SHIRT, 'shirt'), line(KNIT, 'knit'), line(FLEECE, 'knit', 1), line(COAT, 'outer'), line(SHOES, 'shoes'), line(CAP, 'hat'), line(BAG, 'acc'), line(BELT, 'acc', 1), line(WATCH, 'acc', 2)];
const saved = (id, title, outfit) => note(id, title, U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit } } });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]'), look = (page, i) => home(page).locator(`[data-lo-look="${i}"]`), frameOf = (page, i = 0) => look(page, i).locator('[data-lo-at]'), board = page => detail(page).locator('[data-lo-board]'), tip = page => page.locator('#appView [data-lo-tip]'), pane = page => full(page).locator('[data-lo-full-pic]');
const ready = el => expect(el).toHaveAttribute('data-state', 'ready');
async function open(page, width, height, { notes = [...CLOTHES(), ...EXTRA(), saved(LOOK, '가을 출근', FULL)], query = '', worn = true } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: [...closet({ wardrobe: { on: true, worn }, life: 'wardrobe' }), folder(6, '겉옷', U(1)), folder(7, '신발', U(1)), folder(8, '모자', U(1)), folder(9, '소품', U(1))], notes, pictures: PICTURES }), got = page.waitForResponse(r => r.url().includes('/life-wardrobe-full.js'));
  await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); if (!query.includes('style')) { await (await got).finished(); await page.evaluate(() => import('./life-wardrobe-full.js').then(() => new Promise(done => setTimeout(done)))); } return { ...srv, errors };
}
const openLook = async page => { await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await enlarge(page, board(page)); };
// 지금 크기: 틀 안 그림의 배율과 가운데가 옮겨 간 거리.
const zoomOf = frame => frame.evaluate(el => { const f = el.querySelector('.lo-flat'), m = new DOMMatrix(getComputedStyle(f).transform); return { s: Math.round(m.a * 100) / 100, x: Math.round(m.e), y: Math.round(m.f) }; }), scale = (frame, s) => expect.poll(async () => (await zoomOf(frame)).s).toBe(s);
const mid = async frame => { const b = await frame.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; };
async function pinch(page, c, from = 30, to = 75, steps = 6) { const put = await fingers(page), at = d => [[c.x - d, c.y], [c.x + d, c.y]]; await put('touchStart', [at(from)[0]]); await put('touchStart', at(from)); for (let i = 1; i <= steps; i++) await put('touchMove', at(from + (to - from) * i / steps)); await put('touchEnd'); }
// 벌 줄이 멎을 때까지(멈춘 자리를 돌려준다).
const still = async rail => { let was = -1; await expect.poll(async () => { const now = await rail.evaluate(r => r.scrollLeft), same = now === was; was = now; return same; }, { intervals: [120] }).toBe(true); return was; };
async function slide(page, c, dx, dy, steps = 8) { const put = await fingers(page); await put('touchStart', [[c.x, c.y]]); for (let i = 1; i <= steps; i++) await put('touchMove', [[c.x + dx * i / steps, c.y + dy * i / steps]]); await put('touchEnd'); }
const twice = async (page, c) => { await page.waitForTimeout(350); await tapAt(page, c, 2); };
const places = page => page.evaluate(() => [Math.round(scrollY), document.querySelector('[data-lo-rail]')?.scrollLeft || 0, document.querySelector('[data-lw-detail]')?.scrollTop || 0, visualViewport.scale, window.KPTURouter.current]);
// 전체 화면: 창이 화면을 다 덮고(하단바까지), 그림 칸 아래에 이름 줄이 바로 이어지며, 그린 옷은 그림 칸을 넘지 않고 폭이나 높이를 거의 다 쓴다.
const fills = page => full(page).evaluate(d => { const r = e => e.getBoundingClientRect(), a = r(d), p = r(d.querySelector('[data-lo-full-pic]')), n = r(d.querySelector('[data-lo-full-names]')), o = r(d.querySelector('.lo-on,.lo-laid')), hit = document.elementFromPoint(innerWidth / 2, innerHeight - 4); return { all: [a.x, a.y, a.width, a.height].map(Math.round).join() === [0, 0, innerWidth, innerHeight].join(), under: Math.abs(p.bottom - n.top) <= 1 && Math.abs(n.bottom - a.bottom) <= 1, wide: Math.round(p.width) === innerWidth, inside: o.left >= p.left - 1 && o.right <= p.right + 1 && o.top >= p.top - 1 && o.bottom <= p.bottom + 1, most: Math.max(o.width / p.width, o.height / p.height) > .95, top: d.contains(hit) }; }), FILLS = { all: true, under: true, wide: true, inside: true, most: true, top: true };
const names = box => box.locator('.lw-t').allTextContents();

for (const [label, width, height] of PHONES) test.describe(label, () => {
  test.use({ hasTouch: true });
  test('한 벌만 보임: 멈춘 자리마다 옆 벌은 0픽셀, 밀어서 세 벌을 넘기고 점이 따라오며, 접고 펴도 보던 벌', async ({ page }) => {
    const { errors } = await open(page, width, height), rail = home(page).locator('[data-lo-rail]');
    const seen = () => rail.evaluate(el => { const r = el.getBoundingClientRect(); return [...el.children].map(c => { const b = c.getBoundingClientRect(); return Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left)) / r.width; }).map(v => Math.round(v * 1000) / 1000); }), dots = () => home(page).locator('.lo-dots i').evaluateAll(els => els.map(e => +e.classList.contains('is-on')));
    for (let i = 0; i < 3; i++) await ready(look(page, i).locator('.lo-flat')); // 넘기기 전에 옆 벌도 그려져 있다
    expect(await seen()).toEqual([1, 0, 0]); expect(await dots()).toEqual([1, 0, 0]); const c = await mid(frameOf(page)), far = c.w * .6, next = () => slide(page, { x: c.x + far / 2, y: c.y }, -far, 0);
    await next(); await expect.poll(seen).toEqual([0, 1, 0]); await expect(look(page, 1)).toHaveClass(/is-on/); expect(await dots()).toEqual([0, 1, 0]);
    await next(); await expect.poll(seen).toEqual([0, 0, 1]); expect(await dots()).toEqual([0, 0, 1]);
    await page.setViewportSize({ width: 880, height: 900 }); await expect.poll(() => seen().then(v => v.every(x => x > .3))).toBe(true); await page.setViewportSize({ width, height }); await expect.poll(seen).toEqual([0, 0, 1]);
    await slide(page, { x: c.x - far / 2, y: c.y }, far, 0); await expect.poll(seen).toEqual([0, 1, 0]); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('오늘 코디 그림을 누르면 그림만 전체 화면, 아래에 입은 옷 이름, 뒤로가기·✕ = 보던 자리. 보던 화면의 그림은 커지지 않는다', async ({ page }) => {
    const { s, errors } = await open(page, width, height), F = frameOf(page), at = async i => names(look(page, i).locator('.lo-look-name')); await ready(F.locator('.lo-flat')); await page.evaluate(() => scrollTo(0, 60)); const was = await places(page);
    await enlarge(page, F); expect(await fills(page)).toEqual(FILLS); expect(await names(full(page))).toEqual(await at(0)); await expect(tip(page)).toHaveCount(0); expect((await zoomOf(pane(page))).s).toBe(1);
    await page.goBack(); await expect(full(page)).toHaveCount(0); expect(await places(page)).toEqual(was); await expect(look(page, 0)).toHaveClass(/is-on/); expect((await zoomOf(F)).s).toBe(1);
    // 다음 벌에서 열면 그 벌, ✕로 닫아도 그 벌
    await page.waitForTimeout(200); const c = await mid(F); await slide(page, { x: c.x + c.w * .3, y: c.y }, -c.w * .6, 0); await expect(look(page, 1)).toHaveClass(/is-on/); await still(home(page).locator('[data-lo-rail]')); const there = await places(page); await page.waitForTimeout(350); await enlarge(page, frameOf(page, 1)); expect(await names(full(page))).toEqual(await at(1)); expect(await names(full(page))).not.toEqual(await at(0));
    // 전체 화면에서 옆으로 밀어도 뒤 화면의 벌·탭은 그대로
    const m = await mid(pane(page)); await slide(page, { x: m.x + 120, y: m.y }, -240, 0); await page.waitForTimeout(300); await shrink(page); expect(await places(page)).toEqual(there); await expect(look(page, 1)).toHaveClass(/is-on/); expect(s.writes).toEqual([]); expect(errors).toEqual([]);
  });

  test('보던 화면에서 두 손가락을 벌려도 전체 화면이 열린다', async ({ page }) => {
    const { errors } = await open(page, width, height), F = frameOf(page); await ready(F.locator('.lo-flat')); const was = await places(page); await pinch(page, await mid(F)); await expect(full(page)).toBeVisible(); await ready(bigPic(page)); expect(await fills(page)).toEqual(FILLS); await page.waitForTimeout(200); await page.goBack(); await expect(full(page)).toHaveCount(0); expect(await places(page)).toEqual(was); expect(errors).toEqual([]);
  });

  test('전체 화면에서 두 손가락으로 커지고 한 손가락으로 옮김, 두 번 톡 = 원래 ↔ 크게, 다시 열면 원래 크기', async ({ page }) => {
    const { s, errors } = await open(page, width, height), was = await places(page); await enlarge(page, frameOf(page)); const B = pane(page), c = await mid(B);
    await pinch(page, c); await scale(B, 2.5); await expect(tip(page)).toHaveCount(0); await slide(page, c, -60, -90); expect(await zoomOf(B)).toEqual({ s: 2.5, x: -60, y: -90 }); for (let i = 0; i < 5; i++) await slide(page, c, -150, 0); expect((await zoomOf(B)).x).toBe(Math.round(-c.w * .75)); expect(await full(page).locator('[data-lo-full-close]').evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
    await twice(page, c); await scale(B, 1); await expect(tip(page)).toHaveCount(0); await twice(page, c); await scale(B, 2.5); await expect(tip(page)).toHaveCount(0); expect(await places(page)).toEqual(was);
    await shrink(page); expect((await zoomOf(frameOf(page))).s).toBe(1); await enlarge(page, frameOf(page)); expect((await zoomOf(B)).s).toBe(1); expect(s.writes).toEqual([]); expect(errors).toEqual([]);
  });

  test('전체 화면은 처음부터 원본 그림으로 또렷하게, 옷을 누르면 이름표가 그림 칸 안에, 이름표 → 그 옷', async ({ page }) => {
    const { s, errors } = await open(page, width, height), wide = box => box.locator('.lo-flat').evaluate(el => { const p = el.querySelector('.lo-g').loPic.img; return p.naturalWidth || p.width; }); await ready(frameOf(page).locator('.lo-flat')); expect(await wide(frameOf(page))).toBeLessThan(500);
    await enlarge(page, frameOf(page)); const B = pane(page); await expect.poll(() => wide(B)).toBe(800); const f = await B.boundingBox(), inside = async () => { const t = await tip(page).boundingBox(); expect(t.y).toBeGreaterThanOrEqual(f.y - 1); expect(t.y + t.height).toBeLessThanOrEqual(f.y + f.height + 1); expect(t.x).toBeGreaterThanOrEqual(-1); expect(t.x + t.width).toBeLessThanOrEqual(width + 1); };
    const p = { x: f.x + f.width / 2, y: f.y + f.height * .4 }; await tapAt(page, p); await expect(tip(page)).toHaveCount(1); await inside(); await page.waitForTimeout(350); await full(page).locator('[data-lo-full-names]').click(); await expect(tip(page)).toHaveCount(0); await pinch(page, p); await scale(B, 2.5); await page.waitForTimeout(350); await expect(tip(page)).toHaveCount(0); await tapAt(page, p); await expect(tip(page)).toHaveCount(1); await inside();
    await page.waitForTimeout(350); const name = (await tip(page).textContent()).split(' · ')[0].replace(' ›', ''); await tip(page).locator('button').click(); await expect(full(page)).toHaveCount(0); await expect(detail(page).locator('[data-lw-title]')).toHaveValue(name); await page.goBack(); await expect(home(page)).toBeVisible(); expect(s.writes).toEqual([]); expect(errors).toEqual([]);
  });

  test('넘긴 순간 목록을 다시 그려도 넘긴 벌 그대로(앞 벌로 되돌아가지 않음)', async ({ page }) => {
    const { errors } = await open(page, width, height), rail = home(page).locator('[data-lo-rail]'); for (let i = 0; i < 3; i++) await ready(look(page, i).locator('.lo-flat'));
    // 굴린 알림이 오기 전에 다시 그리기(보기 바꾸기는 목록을 통째로 다시 그린다)
    await rail.evaluate(r => { r.scrollTo({ left: r.clientWidth, behavior: 'instant' }); r.closest('[data-lo-home]').querySelector('[data-lo-spread]').click(); });
    await expect(look(page, 1)).toHaveClass(/is-on/); await page.waitForTimeout(200); expect(await rail.evaluate(r => Math.round(r.scrollLeft / r.clientWidth))).toBe(1); await expect(look(page, 1)).toHaveClass(/is-on/); expect(errors).toEqual([]);
  });

  test('빠르게 튕겨 밀어도 한 번에 한 벌만 넘어간다', async ({ page }) => {
    const { errors } = await open(page, width, height), rail = home(page).locator('[data-lo-rail]'); for (let i = 0; i < 3; i++) await ready(look(page, i).locator('.lo-flat')); const c = await mid(frameOf(page)), cdp = await page.context().newCDPSession(page), at = () => still(rail).then(x => rail.evaluate((r, x) => Math.round(x / r.clientWidth), x));
    // 엄지로 튕기기: 폭의 절반쯤을 0.1초에, 닿은 시각을 신호에 적는다(느린 기계에서도 같은 빠르기)
    const flick = async dir => { const t0 = Date.now() / 1000, x0 = c.x - dir * c.w * .25, sent = []; for (let i = 0; i <= 8; i++) sent.push(cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x: x0 + dir * c.w * .06 * i, y: c.y, id: 0 }], timestamp: t0 + i * .012 })); sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: t0 + .098 })); await Promise.all(sent); await page.waitForTimeout(150); };
    await flick(-1); expect(await at()).toBe(1); await flick(-1); expect(await at()).toBe(2); await flick(1); expect(await at()).toBe(1); await flick(1); expect(await at()).toBe(0); expect(errors).toEqual([]);
  });

  test('넘기는 중에 높이만 바뀌어도 밀던 자리 그대로', async ({ page }) => {
    const { errors } = await open(page, width, height), rail = home(page).locator('[data-lo-rail]'); for (let i = 0; i < 3; i++) await ready(look(page, i).locator('.lo-flat')); const c = await mid(frameOf(page)), put = await fingers(page), x = c.x + c.w * .3;
    await put('touchStart', [[x, c.y]]); for (let i = 1; i <= 6; i++) await put('touchMove', [[x - i * c.w * .05, c.y]]); const was = await still(rail); expect(was).toBeGreaterThan(20); // 마지막 손짓까지 굴린 뒤
    await rail.evaluate(r => { r.style.paddingBottom = '24px'; }); await page.waitForTimeout(150); expect(Math.abs(await rail.evaluate(r => r.scrollLeft) - was)).toBeLessThan(3); await put('touchEnd'); expect(errors).toEqual([]);
  });

  test('옷 위에서 두 번 톡으로 키우고 다시 두 번 톡으로 돌리면 이름표도 고른 옷도 남지 않아, 이어서 두 손가락으로 크게 보기가 된다', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { worn: false }); await openLook(page); const B = pane(page), flat = B.locator('.lo-flat'), writes = s.writes.length;
    for (const id of [KNIT, PANTS, SHOES]) {
      const p = await spotOf(flat, id); await twice(page, p); await scale(B, 2.5); await expect(tip(page)).toHaveCount(0); await twice(page, p); await scale(B, 1);
      await expect(tip(page)).toHaveCount(0); await expect(flat.locator('.is-chosen')).toHaveCount(0); await pinch(page, await mid(B)); await scale(B, 2.5); await pinch(page, await mid(B), 75, 20); await scale(B, 1);
    }
    expect(s.writes.length, '옷 자리가 저장되지 않음').toBe(writes); expect(errors).toEqual([]);
  });

  test('저장한 코디(펼쳐 놓기) 전체 화면: 고른 옷이 있으면 두 손가락은 그 옷 돌리기, 없으면 크게 보기. 크게 본 채 고른 옷을 끌면 그 옷만', async ({ page }) => {
    const srv = await open(page, width, height, { worn: false }), { errors } = srv, B = pane(page), flat = B.locator('.lo-flat'); await openLook(page); const c = await mid(B), before = await laidIn(flat), was = await places(page), chosen = B.locator('.is-chosen'), lay = () => srv.row(LOOK).metadata.wardrobe.lay;
    await pinch(page, c); await scale(B, 2.5); expect(await places(page)).toEqual(was); expect(lay()).toBe(undefined); await twice(page, c); await scale(B, 1);
    const p = await spotOf(flat, COAT), at = async () => (await laidIn(flat)).find(q => q.id === COAT), old = before.find(q => q.id === COAT); await page.waitForTimeout(350); await tapAt(page, p); await expect(chosen).toHaveAttribute('data-lo-g', COAT);
    const put = await fingers(page), ring = deg => { const a = deg * Math.PI / 180; return [[p.x, p.y], [p.x + 70 * Math.cos(a), p.y + 70 * Math.sin(a)]]; }; await put('touchStart', [ring(90)[0]]); await put('touchStart', ring(90)); for (let d = 95; d <= 130; d += 5) await put('touchMove', ring(d)); await put('touchEnd');
    await expect.poll(async () => Math.abs((await at()).r - old.r - 40)).toBeLessThan(5); expect((await zoomOf(B)).s).toBe(1); await expect.poll(() => Object.keys(lay()?.at || {}).length).toBe(5);
    await page.keyboard.press('Escape'); await expect(chosen).toHaveCount(0); const g = await spotOf(flat, KNIT); await twice(page, g); await scale(B, 2.5); await page.waitForTimeout(300); // 톡 한 자리는 커져도 그 자리다
    // 크게 본 채: 고르지 않은 옷 위는 그림 옮기기, 고른 옷 위는 그 옷 옮기기
    const now = await laidIn(flat), z = await zoomOf(B); await slide(page, g, 0, 20); expect((await zoomOf(B)).y).toBe(z.y + 20); (await laidIn(flat)).forEach((x, i) => expect(Math.abs(x.x - now[i].x) + Math.abs(x.y - now[i].y)).toBeLessThan(.5));
    await page.waitForTimeout(350); await page.touchscreen.tap(g.x, g.y + 20); await expect(chosen).toHaveCount(1); const id = await chosen.getAttribute('data-lo-g'), pan = await zoomOf(B); await slide(page, { x: g.x, y: g.y + 20 }, 0, -40); await expect.poll(async () => Math.abs((await laidIn(flat)).find(x => x.id === id).y - now.find(x => x.id === id).y)).toBeGreaterThan(1); expect(await zoomOf(B)).toEqual(pan); expect(await places(page)).toEqual(was); expect(errors).toEqual([]);
  });
});

for (const [label, width, height, hand] of WIDE) test.describe(label, () => {
  test.use({ hasTouch: hand });
  test('셋이 나란히 그대로 보이고, 누른 벌이 골라지며 전체 화면: 폴드는 두 손가락, PC는 Ctrl+휠·더블클릭·끌기, Esc = 보던 자리', async ({ page }) => {
    const { errors } = await open(page, width, height), boxes = async () => Promise.all([0, 1, 2].map(i => look(page, i).boundingBox())), b = await boxes(); expect(new Set(b.map(x => Math.round(x.y))).size).toBe(1); expect(new Set(b.map(x => Math.round(x.width))).size).toBe(1); expect(b[2].x + b[2].width).toBeLessThanOrEqual(width); expect(b[1].x).toBeGreaterThan(b[0].x + b[0].width); await expect(home(page).locator('.lo-dots')).toBeHidden();
    const G = frameOf(page, 1), was = await places(page); await enlarge(page, G); expect(await fills(page)).toEqual(FILLS); expect(await names(full(page))).toEqual(await names(look(page, 1).locator('.lo-look-name'))); await expect(look(page, 1)).toHaveClass(/is-on/); const B = pane(page), c = await mid(B);
    if (hand) { await pinch(page, c); await scale(B, 2.5); await slide(page, c, -40, -40); expect(await zoomOf(B)).toEqual({ s: 2.5, x: -40, y: -40 }); }
    else {
      await page.mouse.move(c.x, c.y); await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control'); await expect.poll(async () => (await zoomOf(B)).s).toBeGreaterThan(1.5);
      const z = await zoomOf(B); await page.mouse.down(); await page.mouse.move(c.x - 30, c.y - 30, { steps: 4 }); await page.mouse.up(); expect(await zoomOf(B)).toEqual({ s: z.s, x: z.x - 30, y: z.y - 30 }); await expect(tip(page)).toHaveCount(0); await page.mouse.dblclick(c.x, c.y); await scale(B, 1);
    }
    await page.keyboard.press('Escape'); await expect(full(page)).toHaveCount(0); await expect(G).toBeFocused(); expect(await places(page)).toEqual(was); await page.waitForTimeout(200);
    // 키보드: Enter로 열고, 저장한 코디도 같다
    await page.keyboard.press('Enter'); await expect(full(page)).toBeVisible(); await page.keyboard.press('Escape'); await expect(full(page)).toHaveCount(0); await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await ready(board(page).locator('.lo-flat')); await board(page).focus(); await page.keyboard.press('Enter'); await expect(full(page)).toBeVisible(); expect(await fills(page)).toEqual(FILLS); await page.goBack(); await expect(full(page)).toHaveCount(0); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가을 출근'); expect(errors).toEqual([]);
  });
});

// 입은 옷 이름: 열한 벌을 다 입어도 이름이 모두 보인다.
for (const [label, width, height, hand] of [...PHONES.map(p => [...p, true]), ...WIDE]) test.describe(label, () => {
  test.use({ hasTouch: hand });
  test('입은 옷 이름: 다 입은 코디(모자·겉옷·미드레이어 둘·셔츠·티셔츠·바지·신발·소품 셋)의 이름이 모두 보이고, 넘겨도 아래 줄이 안 움직임', async ({ page }) => {
    const { errors } = await open(page, width, height, { notes: [...CLOTHES(), ...EXTRA(), ...MORE(), saved(LOOK, '다 입은 코디', ALL)] }), H = home(page), rows = ['hat', 'outer', 'knit', 'shirt', 'tee', 'bottom', 'shoes', 'acc'];
    const want = { hat: [CAP], outer: [COAT], knit: [KNIT, FLEECE], shirt: [SHIRT], tee: [TEE], bottom: [PANTS], shoes: [SHOES], acc: [BAG, BELT, WATCH] };
    for (const slot of rows) for (const id of want[slot]) { const b = H.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${id}"]`).first(); if (await b.count() && await b.getAttribute('aria-pressed') !== 'true') await b.click(); }
    const shown = async box => box.evaluate(el => { const f = el.getBoundingClientRect(); return [...el.children].map(s => { const r = s.getBoundingClientRect(), t = s.querySelector('.lw-t').getBoundingClientRect(), hit = document.elementFromPoint(t.left + 3, t.top + t.height / 2); return [s.textContent, r.height > 8 && t.width > 30 && r.bottom <= f.bottom + 1 && r.right <= f.right + 1 && !!hit && s.contains(hit)]; }); });
    const names = look(page, 0).locator('.lo-look-name'); await names.scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, 160)); const got = await shown(names); expect(got.map(g => g[0]).join()).toContain('가상 남색 바지'); expect(got.map(g => g[0]).join()).toContain('가상 밤색 운동화'); expect(got.length).toBeGreaterThanOrEqual(9); expect(got.filter(g => !g[1])).toEqual([]);
    // 이름이 적은 옆 벌도 까닭·[오늘 입음] 줄과 아래 옷 줄이 같은 자리
    const tops = () => page.evaluate(() => [...document.querySelectorAll('.lo-look-txt')].map(e => Math.round(e.getBoundingClientRect().top + scrollY))), slots = async () => Math.round((await H.locator('[data-lo-slots]').boundingBox()).y + await page.evaluate(() => scrollY)); expect(new Set(await tops()).size).toBe(1); const y = await slots(); await H.locator('.lo-look.is-on [data-lo-at]').evaluate(el => el.focus({ preventScroll: true })); await page.keyboard.press('ArrowRight'); await expect(look(page, 1)).toHaveClass(/is-on/); expect(await slots()).toBe(y);
    // 빈 줄을 미리 비워 두지 않는다: 가장 긴 벌의 이름 아래가 바로 까닭 줄
    expect(await names.evaluate(el => Math.round(el.getBoundingClientRect().bottom - el.lastElementChild.getBoundingClientRect().bottom))).toBeLessThanOrEqual(1);
    // 저장한 코디: 소품 여럿도 줄 머리에 저마다
    await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await ready(board(page).locator('.lo-flat')); const acc = detail(page).locator('[data-lo-slot="acc"] [data-lo-now] > span'); await expect(acc).toHaveText(['가상 검정 가방', '가상 밤색 벨트', '가상 은색 시계']); expect(await acc.evaluateAll(els => els.every(e => e.clientWidth > 24 && e.getBoundingClientRect().right <= e.parentElement.getBoundingClientRect().right + 1))).toBe(true);
    // 그날 입은 옷 창
    await detail(page).locator('[data-lw-wear]').click(); await view(page).locator('[data-lw-back]').click(); const day = view(page).locator('[data-lc-day="2026-10-06"]'); await day.scrollIntoViewIfNeeded(); await day.click(); const list = page.locator('#lifeWornSheet [data-lc-names]'); await expect(list.locator('.lw-t')).toHaveCount(11);
    expect(await list.evaluate(el => { const f = el.getBoundingClientRect(); return el.scrollHeight <= el.clientHeight + 1 && [...el.children].every(s => s.getBoundingClientRect().bottom <= f.bottom + 1); })).toBe(true); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test.describe('[스타일] 크게 보기', () => {
  test.use({ hasTouch: true });
  test('폰 412: 그림을 누르거나 두 손가락으로 벌리면 전체 화면, 옷을 바꾼 그대로 보이고, 뒤로가기 한 번 = 크게 보기 판 그 자리', async ({ page }) => {
    const tip = (n, wear) => ({ n, about: 'layer', say: `가상 조언 ${n}`, how: [{ part: '소매', text: '한 번 접는다.' }], wear, from: 'none' }), sheet = page.locator('#lifeStyleSheet'), B = sheet.locator('[data-lwb-pic]'), count = sheet.locator('[data-lwb-count]');
    await page.setViewportSize({ width: 412, height: 860 }); const errors = []; page.on('pageerror', e => errors.push(e.message)); const srv = wardrobeServer(page, { folders: [...closet({ wardrobe: { on: true }, life: 'wardrobe' }), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))], notes: [...CLOTHES(), ...EXTRA()], pictures: PICTURES });
    srv.s.style = { weeks: new Map([['2026-10-05', { v: 1, tips: [tip(1, [KNIT, PANTS, SHOES]), tip(2, [COAT, SHIRT, PANTS])], buys: [], reads: [] }]]), marks: new Map() }; await openHome(page, { menuLayout: null, query: '?view=wardrobe&cloth=style', beforeLoad: srv.install });
    const row = view(page).locator('[data-lws-tip="1"]'), got = page.waitForResponse(r => r.url().includes('/life-wardrobe-full.js')); await row.click(); await (await got).finished(); await ready(B.locator('.lo-flat')); await sheet.evaluate(d => Promise.all(d.getAnimations().map(a => a.finished))); await page.waitForTimeout(100); const c = await mid(B), at = () => sheet.evaluate(d => [Math.round(d.getBoundingClientRect().top), d.scrollTop, getComputedStyle(d).transform]), was = await at();
    await enlarge(page, B); expect(await fills(page)).toEqual(FILLS); expect(await names(full(page))).toEqual(['가상 회색 니트', '가상 남색 바지', '가상 밤색 운동화']); const Z = pane(page), m = await mid(Z); await pinch(page, m); await scale(Z, 2.5); await slide(page, m, 0, 60); expect((await zoomOf(Z)).y).toBe(60); await slide(page, m, -40, 0, 6);
    await page.goBack(); await expect(full(page)).toHaveCount(0); await expect(sheet).toBeVisible(); expect(await at()).toEqual(was); await expect(count).toHaveText('1 / 2'); expect((await zoomOf(B)).s).toBe(1);
    await sheet.locator('[data-lwb-cloth="1"]').click(); await sheet.locator(`[data-lwb-to="${U(123)}"]`).click(); await expect(B.locator(`[data-lo-g="${U(123)}"]`)).toHaveCount(1); await page.waitForTimeout(200); await pinch(page, await mid(B)); await expect(full(page)).toBeVisible(); expect(await names(full(page))).toContain('가상 회색 바지'); await page.waitForTimeout(350); await full(page).press('Escape'); await expect(full(page)).toHaveCount(0); await expect(sheet).toBeVisible();
    // 이름표 → 옷: 두 창이 모두 닫히고 그 옷이 열린다
    await sheet.getByRole('button', { name: '다음 코디' }).click(); await expect(count).toHaveText('2 / 2'); await ready(B.locator('.lo-flat')); await page.waitForTimeout(350); await enlarge(page, B); const p = await spotOf(bigPic(page), SHIRT); await tapAt(page, p); await page.waitForTimeout(350); await full(page).locator('[data-lo-tip] button').click(); await expect(full(page)).toHaveCount(0); await expect(sheet).toHaveCount(0); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 하늘 셔츠'); await page.goBack(); await expect(view(page).locator('[data-lws-tip="2"]')).toBeVisible(); expect(errors).toEqual([]);
  });
});
