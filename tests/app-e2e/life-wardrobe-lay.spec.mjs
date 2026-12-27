import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { bigPic, enlarge, fingers, full, laidIn, reload, shrink, spotOf, tapAt } from './helpers/wardrobe-lay.mjs';
import { seedOf } from '../../app/wardrobe-lay-model.mjs';

// 옷장 펼친 코디를 손으로 놓기 — 그림을 눌러 연 전체 화면에서(2026-12-27 사용자 결정) (요청 #4756, 확정 예시 docs/design/approved/wardrobe-lay/index.html): 끌어 옮기기·두 손가락 돌리기(PC는 손잡이)·[다시 놓기]·[앞으로]·[뒤로]가 서버에 남고 새로고침해도 그대로. 가짜 서버·가짜 옷·가짜 그림만.
const SIZES = [['폰 412', 412, 860, true], ['폴드 720', 720, 860, true], ['PC 1280', 1280, 900, false]], [KNIT, SHIRT, PANTS, COAT, SHOES, CAP] = [101, 102, 103, 106, 107, 110].map(U), LOOK = U(201);
const art = n => `artFile${String(n).padStart(20, 'A')}`, G = [140, 140, 146];
const PICTURES = { [art(1)]: artPng([[30, 12, 40, 70, G], [12, 16, 76, 30, G]]), [art(2)]: artPng([[30, 12, 40, 70, [200, 215, 235]], [14, 16, 72, 56, [200, 215, 235]]]), [art(3)]: artPng([[34, 6, 14, 88, [45, 60, 92]], [52, 6, 14, 88, [45, 60, 92]], [34, 6, 32, 20, [45, 60, 92]]]), [art(4)]: artPng([[22, 8, 26, 82, [90, 100, 80]], [52, 8, 26, 82, [90, 100, 80]]]), [art(5)]: artPng([[15, 35, 70, 30, [70, 60, 55]]]), [art(6)]: artPng([[20, 35, 60, 30, [45, 60, 92]]]) };
const cloth = (id, title, f, n) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { sheet: { code: `C-${n}`, last: {}, pic: art(n) } } } });
const FOLDERS = () => [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1)), folder(8, '모자', U(1))];
const CLOTHES = () => [cloth(KNIT, '가상 반팔 티', 2, 1), cloth(SHIRT, '가상 카라티', 2, 2), cloth(PANTS, '가상 바지', 3, 3), cloth(COAT, '가상 점퍼', 6, 4), cloth(SHOES, '가상 운동화', 7, 5)];
const line = (id, layer) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false }), FULL = [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(KNIT, 'top_out'), line(COAT, 'outer'), line(SHOES, 'shoes')];
const look = () => note(LOOK, '가을 출근', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit: FULL } } });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]'), card = page => detail(page).locator('[data-lo-board]'), small = page => card(page).locator('.lo-flat'), board = bigPic, look0 = page => home(page).locator('[data-lo-at="0"]'), first = page => home(page).locator('[data-lo-look="0"] .lo-flat'), ready = el => expect(el).toHaveAttribute('data-state', 'ready');
async function open(page, width, height, { notes = [...CLOTHES(), look()], query = '&outfit=all', sky = null } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes, pictures: PICTURES }); srv.s.sky = sky; await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); return { ...srv, errors };
}
const openLook = async page => { await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await enlarge(page, card(page)); }, renew = async page => { await reload(page); await enlarge(page, card(page)); };
const at = async (flat, id) => (await laidIn(flat)).find(p => p.id === id), near = (a, b, off = 1.2) => { for (const k of ['x', 'y', 'r']) expect(Math.abs(a[k] - b[k]), k).toBeLessThan(off); };
const sameAll = (a, b) => { expect(a.map(p => p.id)).toEqual(b.map(p => p.id)); a.forEach((p, i) => near(p, b[i])); };
// 손가락은 한 번 눌러 고른 옷만 옮긴다. 이미 골랐으면 그대로(다시 누르면 풀린다).
const chosen = flat => flat.locator('.lo-g.is-chosen'), choose = async (page, hand, flat, id) => { if (await flat.locator(`.lo-g.is-chosen[data-lo-g="${id}"]`).count()) return; const p = await spotOf(flat, id); await page.waitForTimeout(350); /* 앞 누름과 이어져 두 번 톡(그림 크게 보기)이 되지 않게 */ await (hand ? tapAt(page, p) : page.mouse.click(p.x, p.y)); await expect(chosen(flat)).toHaveAttribute('data-lo-g', id); };
const slide = async (page, from, dx, dy, steps = 6) => { const put = await fingers(page); await put('touchStart', [[from.x, from.y]]); for (let i = 1; i <= steps; i++) await put('touchMove', [[from.x + dx * i / steps, from.y + dy * i / steps]]); await put('touchEnd'); };
const notice = page => page.locator('#kptuNotice'), scrolled = page => page.evaluate(() => scrollY + (document.querySelector('[data-lw-detail]')?.scrollTop || 0));
// 민 뒤 미끄러지던 화면이 멎을 때까지(미끄러지는 동안의 누름은 브라우저가 멈추기로만 쓴다).
const rest = async page => { let was = -1; await expect.poll(async () => { const now = await scrolled(page), same = now === was; was = now; return same; }, { intervals: [150] }).toBe(true); };
// 옷을 (dx, dy)px 끌기.
async function drag(page, hand, flat, id, dx, dy) {
  if (hand) await choose(page, hand, flat, id); const p = await spotOf(flat, id);
  if (hand) await slide(page, p, dx, dy);
  else { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + dx, p.y + dy, { steps: 6 }); await page.mouse.up(); }
}
// 가운데로 옮기는 쪽 — 그림 칸 끝에서 막히지 않게.
const inward = p => [p.x > 50 ? -30 : 30, p.y > 59 ? -24 : 24];

for (const [label, width, height, hand] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: hand });

  test('저장한 코디: 끌면 그 옷만 옮겨져 서버에 남고 새로고침해도 그대로, [다시 놓기]로 다른 자리, 저장에 실패하면 되돌림', async ({ page }) => {
    const srv = await open(page, width, height), { s, errors } = srv; await openLook(page); const B = board(page), before = await laidIn(B), k = 100 / (await B.locator('.lo-laid').boundingBox()).width, was = before.find(p => p.id === SHIRT), [dx, dy] = inward(was), lay = () => srv.row(LOOK).metadata.wardrobe.lay;
    await drag(page, hand, B, SHIRT, dx, dy); const now = await laidIn(B); near(now.find(p => p.id === SHIRT), { x: was.x + dx * k, y: was.y + dy * k, r: was.r }); sameAll(now.filter(p => p.id !== SHIRT), before.filter(p => p.id !== SHIRT));
    await expect(full(page).locator(`[data-lo-tip="${SHIRT}"]`)).toBeVisible(); await expect.poll(() => lay()?.at?.[SHIRT]?.[0]).toBeCloseTo(was.x + dx * k, 0); expect(Object.keys(lay().at).length).toBe(5); expect(srv.row(LOOK).metadata.wardrobe.outfit).toEqual(FULL);
    await renew(page); sameAll(await laidIn(B), now); await expect(page).toHaveURL(new RegExp(LOOK)); await shrink(page); const A = small(page); sameAll(await laidIn(A), now); // 닫으면 보던 화면의 그림도 같은 자리
    const again = detail(page).locator('[data-lo-again]'), moved = await laidIn(A); await again.click(); await expect.poll(() => lay()?.at).toBe(undefined); const other = await laidIn(A); expect(other.some(p => { const q = moved.find(x => x.id === p.id); return Math.hypot(p.x - q.x, p.y - q.y) > 8; })).toBe(true); await reload(page); await ready(A); sameAll(await laidIn(A), other);
    s.fail.add('patch'); await again.click(); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); sameAll(await laidIn(A), other);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test(hand ? '고른 옷을 두 손가락으로 비틀면 그 옷이 돌아 서버에 남고, 화면 확대·벌 넘기기·탭 넘기기는 움직이지 않음' : '누르면 나오는 손잡이를 끌거나 화살표로 돌리면 서버에 남음', async ({ page }) => {
    const srv = await open(page, width, height), { errors } = srv; await openLook(page); const B = board(page), was = await at(B, COAT), p = await spotOf(B, COAT); if (hand) await choose(page, hand, B, COAT);
    if (hand) {
      const put = await fingers(page), ring = deg => { const a = deg * Math.PI / 180; return [[p.x, p.y], [p.x + 70 * Math.cos(a), p.y + 70 * Math.sin(a)]]; }; await put('touchStart', [[p.x, p.y]]); await put('touchStart', ring(90)); for (let d = 95; d <= 130; d += 5) await put('touchMove', ring(d)); await put('touchEnd');
    } else {
      await page.mouse.click(p.x, p.y); const turn = full(page).locator('.lo-turn'); await expect(turn).toBeVisible(); const b = await turn.boundingBox(), f = await B.locator('.lo-laid').boundingBox(), c = { x: f.x + was.x * f.width / 100, y: f.y + was.y * f.width / 100 }, [x, y] = [b.x + b.width / 2, b.y + b.height / 2], R = Math.hypot(x - c.x, y - c.y), a0 = Math.atan2(y - c.y, x - c.x);
      await page.mouse.move(x, y); await page.mouse.down(); for (let d = 5; d <= 40; d += 5) await page.mouse.move(c.x + R * Math.cos(a0 + d * Math.PI / 180), c.y + R * Math.sin(a0 + d * Math.PI / 180)); await page.mouse.up(); await expect(turn).toBeVisible();
    }
    await expect.poll(async () => Math.abs((await at(B, COAT)).r - was.r - 40)).toBeLessThan(5); const now = await laidIn(B); await expect.poll(() => Math.abs((srv.row(LOOK).metadata.wardrobe.lay?.at?.[COAT]?.[2] ?? 999) - now.find(q => q.id === COAT).r)).toBeLessThan(1);
    expect(await page.evaluate(() => [visualViewport.scale, window.KPTURouter.current])).toEqual([1, 'wardrobe']); await renew(page); sameAll(await laidIn(B), now);
    if (!hand) { const q = await spotOf(B, COAT); await page.mouse.click(q.x, q.y); const turn = full(page).locator('.lo-turn'); await turn.focus(); await page.keyboard.press('ArrowRight'); await expect.poll(async () => Math.round((await at(B, COAT)).r - now.find(x => x.id === COAT).r)).toBe(5); }
    expect(errors).toEqual([]);
  });

  test('오늘 코디(아직 저장 전): 옮긴 자리가 새로고침해도 그대로, 코디로 저장해도 같은 자리, 옷을 바꾸면 새 옷이 그 자리', async ({ page }) => {
    const extra = cloth(U(120), '가상 흰 반팔 티', 2, 2), srv = await open(page, width, height, { notes: [...CLOTHES(), extra] }), { s, errors } = srv, F = first(page), B = board(page); await ready(F); expect(s.writes).toEqual([]);
    const ids = (await laidIn(F)).map(p => p.id), was = await at(F, PANTS), [dx, dy] = inward(was); await enlarge(page, look0(page)); await drag(page, hand, B, PANTS, dx, dy); await expect.poll(() => s.notes.filter(n => n.metadata.wardrobe?.lays?.length).length).toBe(1); await expect(home(page).locator('[data-lo-look="0"]')).toHaveClass(/is-on/); const now = await laidIn(B); await shrink(page); sameAll(await laidIn(F), now); expect(Math.hypot(now.find(p => p.id === PANTS).x - was.x, now.find(p => p.id === PANTS).y - was.y)).toBeGreaterThan(5);
    await reload(page); await ready(F); sameAll(await laidIn(F), now);
    const top = ids.find(id => id === KNIT || id === SHIRT || id === U(120)), strip = home(page).locator('[data-lo-slot="tee"]'), swap = [KNIT, SHIRT, U(120)].find(id => !ids.includes(id)); if (swap) { await strip.locator(`[data-lo-pick="${swap}"]`).click(); await expect(F.locator(`[data-lo-g="${swap}"]`)).toHaveCount(1); near(await at(F, PANTS), now.find(p => p.id === PANTS)); expect(top).toBeTruthy(); }
    const kept = await laidIn(F); await home(page).locator('[data-lo-save]').click(); await expect(home(page).locator('[data-lo-save]')).toHaveText('저장됨'); await expect.poll(() => s.notes.some(n => /^코디 \d+$/.test(n.title) && n.metadata.wardrobe.lay?.at?.[PANTS])).toBe(true); sameAll(await laidIn(F), kept); await reload(page); await view(page).locator('[data-lw-card] .lo-flat').scrollIntoViewIfNeeded(); await ready(view(page).locator('[data-lw-card] .lo-flat')); sameAll(await laidIn(view(page).locator('[data-lw-card] .lo-flat')), kept); expect(errors).toEqual([]);
  });

  test('[앞으로]·[뒤로]: 고른 옷에만 나오고, 겹친 옷과 차례가 바뀌어 새로고침해도 그대로, 줄 자리는 안 움직임', async ({ page }) => {
    const srv = await open(page, width, height), { errors } = srv; await openLook(page); const B = board(page), D = detail(page), order = full(page).locator('.lo-order'), row = async () => { const b = await full(page).locator('[data-lo-full-names]').boundingBox(), t = await B.boundingBox(); return [b, t].flatMap(q => [q.y, q.height]).map(Math.round).join(); }, y = await row(); await expect(order).toBeHidden();
    const ids = (await laidIn(B)).map(p => p.id), low = ids[0], p = await spotOf(B, low); await (hand ? tapAt(page, p) : page.mouse.click(p.x, p.y)); await expect(order).toBeVisible(); expect(await row()).toBe(y);
    for (let i = 0; i < 5; i++) await order.getByText('앞으로').click(); await expect.poll(async () => (await laidIn(B)).at(-1).id).toBe(low); await expect(order).toBeVisible(); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.lay?.z?.at(-1)).toBe(low); await renew(page); expect((await laidIn(B)).at(-1).id).toBe(low); await expect(order).toBeHidden();
    await (hand ? tapAt(page, p) : page.mouse.click(p.x, p.y)); await expect(order).toBeVisible(); await full(page).locator('[data-lo-full-names]').click(); await expect(order).toBeHidden(); await shrink(page); await expect(D.locator('[data-lw-title]')).toBeVisible(); expect(errors).toEqual([]);
  });
});

test('폰 오늘 코디: 전체 화면에서 고른 옷을 옆으로 끌면 그 옷만, 보던 화면의 그림은 옷 위든 빈 곳이든 옆으로 밀면 다음 벌, 등록한 모자가 없으면 모자 자리는 기본 모자 색 줄뿐', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true }), many = Array.from({ length: 8 }, (_, i) => cloth(U(120 + i), `가상 옷 ${i}`, [2, 3, 2, 3, 6, 7, 2, 3][i], [1, 3, 2, 3, 4, 5, 1, 3][i])), { s, errors } = await open(page, 412, 860, { notes: [...CLOTHES(), ...many] }), F = first(page); await ready(F); await expect(home(page).locator('[data-lo-slot="hat"] .lo-strip')).toHaveCount(1); await expect(home(page).locator('[data-lo-strip="head"] [data-lo-pick=""]')).toHaveAttribute('aria-pressed', 'true');
  const box = await F.boundingBox(), taken = []; for (const { id } of await laidIn(F)) taken.push(await F.locator(`[data-lo-g="${id}"]`).boundingBox());
  const put = await fingers(page), id = (await laidIn(F)).find(p => p.x > 50)?.id || PANTS; await enlarge(page, look0(page)); await drag(page, true, board(page), id, -96, 0); await page.waitForTimeout(400); await expect(home(page).locator('[data-lo-look="0"]')).toHaveClass(/is-on/); expect(await home(page).locator('[data-lo-rail]').evaluate(el => el.scrollLeft)).toBe(0); await expect.poll(() => s.writes.length).toBe(1); expect(taken.length).toBeGreaterThan(3); await shrink(page);
  const y = box.y + 3; await put('touchStart', [[330, y]]); for (let x = 300; x >= 60; x -= 30) await put('touchMove', [[x, y]]); await put('touchEnd'); await expect(home(page).locator('[data-lo-look="1"]')).toHaveClass(/is-on/);
  // 둘째 벌: 고르지 않은 옷 위에서 시작한 옆 밀기도 벌 넘기기 — 옷은 그대로, 저장 없음
  const G = home(page).locator('[data-lo-look="1"] .lo-flat'); await ready(G); await page.waitForTimeout(400); const was = await laidIn(G), sent = s.writes.length, on = (await Promise.all(was.map(async q => spotOf(G, q.id)))).filter(Boolean).sort((a, b) => b.x - a.x)[0]; await slide(page, on, -Math.min(260, on.x - 20), 0, 10); await expect(home(page).locator('[data-lo-look="2"]')).toHaveClass(/is-on/); sameAll(await laidIn(G), was); expect(s.writes.length).toBe(sent); expect(errors).toEqual([]); await page.close();
});
test('모자: 모자 자리에서 고르면 그림에 놓이고 [없이]로 빠지며, 소품 폴더에 둔 모자도 모자 자리로', async ({ page }) => {
  const srv = await open(page, 412, 860, { notes: [...CLOTHES(), cloth(CAP, '가상 볼캡', 8, 6), look()] }); await openLook(page); await shrink(page); const D = detail(page), hat = id => D.locator(`[data-lo-slot="hat"] [data-lo-pick="${id}"]`); await expect(D.locator('[data-lo-slot="hat"] .lw-label')).toHaveText('모자'); await hat(CAP).click(); await expect(small(page).locator(`[data-lo-g="${CAP}"]`)).toHaveCount(1); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.outfit.find(r => r.note_id === CAP)?.layer).toBe('hat');
  const p = await at(small(page), CAP); expect(Math.min(p.x, 100 - p.x, p.y, 118 - p.y)).toBeLessThan(26); await hat('').click(); await expect(small(page).locator('.lo-g')).toHaveCount(5); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.outfit.length).toBe(5); expect(srv.errors).toEqual([]);
});

test.describe('폰: 고른 옷만 움직임', () => {
  test.use({ hasTouch: true });
  test('보던 화면의 옷 위를 밀면 화면이 내려가고, 전체 화면에서도 고르지 않은 옷은 밀어도 그대로·저장 없음, 고르면 테두리만 생기고, 끌면 저장, [되돌리기]로 원래 자리', async ({ page }) => {
    const { s, row, errors } = await open(page, 412, 860); await openLook(page); await shrink(page); const A = small(page), B = board(page), before = await laidIn(A), writes = s.writes.length, p = await spotOf(A, SHIRT), y = await scrolled(page); await slide(page, p, 0, -180, 10);
    await expect.poll(async () => await scrolled(page) - y).toBeGreaterThan(100); sameAll(await laidIn(A), before); await rest(page); expect(s.writes.length).toBe(writes); await expect(chosen(B)).toHaveCount(0); await expect(notice(page)).toBeHidden();
    await page.evaluate(() => { scrollTo(0, 0); document.querySelector('[data-lw-detail]').scrollTop = 0; }); await enlarge(page, card(page)); await slide(page, await spotOf(B, SHIRT), 0, -120); sameAll(await laidIn(B), before); expect(s.writes.length).toBe(writes); await expect(chosen(B)).toHaveCount(0); const boxes = () => full(page).locator('.lo-board,.lo-flat,[data-lo-full-names],[data-lo-full-close]').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })), still = await boxes();
    await choose(page, true, B, SHIRT); expect(await boxes()).toEqual(still); sameAll(await laidIn(B), before); expect(await chosen(B).evaluate(el => getComputedStyle(el).filter.split('drop-shadow').length - 1)).toBe(4); expect(s.writes.length).toBe(writes);
    const [dx, dy] = inward(before.find(q => q.id === SHIRT)); await drag(page, true, B, SHIRT, dx, dy); await expect.poll(() => !!row(LOOK).metadata.wardrobe.lay?.at).toBe(true); const now = await laidIn(B); expect(Math.hypot(now.find(q => q.id === SHIRT).x - before.find(q => q.id === SHIRT).x, now.find(q => q.id === SHIRT).y - before.find(q => q.id === SHIRT).y)).toBeGreaterThan(5); await expect(chosen(B)).toHaveAttribute('data-lo-g', SHIRT);
    await expect(notice(page)).toContainText('옷을 옮겼어요'); await notice(page).getByText('되돌리기').click(); await expect(notice(page)).toContainText('되돌렸어요'); sameAll(await laidIn(B), before); await expect.poll(() => row(LOOK).metadata.wardrobe.lay?.at).toBe(undefined); await renew(page); sameAll(await laidIn(B), before); expect(errors).toEqual([]);
  });
  test('두 손가락: 고른 옷만 돌고, 고른 옷이 없거나 멀리서 시작하면 옷은 그대로(확대도 안 됨)', async ({ page }) => {
    const { s, errors } = await open(page, 412, 860); await openLook(page); const B = board(page), before = await laidIn(B), writes = s.writes.length, box = await B.locator('.lo-laid').boundingBox(), put = await fingers(page);
    const twist = async (x, y) => { const ring = d => { const a = d * Math.PI / 180; return [[x - 30 * Math.cos(a), y - 30 * Math.sin(a)], [x + 30 * Math.cos(a), y + 30 * Math.sin(a)]]; }; await put('touchStart', ring(0)); for (let d = 5; d <= 40; d += 5) await put('touchMove', ring(d)); await put('touchEnd'); };
    const other = await spotOf(B, COAT); await twist(other.x, other.y); await page.waitForTimeout(200); sameAll(await laidIn(B), before); expect(s.writes.length).toBe(writes);
    await choose(page, true, B, SHOES); const shoe = before.find(p => p.id === SHOES), far = [shoe.x > 50 ? 12 : 88, shoe.y > 59 ? 14 : 104]; await twist(box.x + far[0] * box.width / 100, box.y + far[1] * box.width / 100); await page.waitForTimeout(200); sameAll(await laidIn(B), before); expect(s.writes.length).toBe(writes);
    const q = await spotOf(B, SHOES); await twist(q.x, q.y); await expect(notice(page)).toContainText('옷을 돌렸어요'); const now = await laidIn(B); expect(Math.abs(now.find(p => p.id === SHOES).r - shoe.r)).toBeGreaterThan(25); sameAll(now.filter(p => p.id !== SHOES), before.filter(p => p.id !== SHOES)); expect(await page.evaluate(() => visualViewport.scale)).toBe(1); expect(errors).toEqual([]);
  });
  test('두 손가락으로 돌리다 한 손가락만 떼도 남은 손가락으로 이어서 옮겨진다', async ({ page }) => {
    const srv = await open(page, 412, 860); await openLook(page); const flat = board(page); await choose(page, true, flat, KNIT); const was = await at(flat, KNIT), p = await spotOf(flat, KNIT), a = [p.x, p.y, 0], b = [p.x + 60, p.y, 1];
    const cdp = await page.context().newCDPSession(page), send = (type, ...list) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([x, y, id]) => ({ x, y, id })) }); // 뗄 손가락을 번호로 고른다
    await send('touchStart', a); await send('touchStart', a, b); await send('touchMove', a, [b[0], b[1] + 8, 1]); await send('touchEnd', [b[0], b[1] + 8, 1]); const lifted = await at(flat, KNIT);
    for (let i = 1; i <= 6; i++) await send('touchMove', [a[0], a[1] + i * 8, 0]); const mid = await at(flat, KNIT); await send('touchEnd'); expect(mid.y - lifted.y, '한 손가락을 뗀 뒤에도 따라옴').toBeGreaterThan(8); near(await at(flat, KNIT), mid, 1.5); expect(mid.y).toBeGreaterThan(was.y); expect(srv.errors).toEqual([]);
  });
  test('한 겹씩: 고른 옷 → 전체 화면 → 보던 화면 차례로 뒤로가기, ✕는 한 번에, 빈 곳·이름 줄을 누르면 고름만 풀림', async ({ page }) => {
    const { errors } = await open(page, 412, 860), F = first(page), B = board(page), layers = () => page.evaluate(() => (history.state?.kptuLayers || []).filter(x => x.startsWith('wardrobe-outfit')).length); await ready(F); const top = (await laidIn(F))[0].id;
    await enlarge(page, look0(page)); await choose(page, true, B, top); await expect.poll(layers).toBe(2); await page.goBack(); await expect(chosen(B)).toHaveCount(0); await expect(full(page).locator('[data-lo-tip]')).toHaveCount(0); await expect(full(page)).toBeVisible(); await page.waitForTimeout(200); await page.goBack(); await expect(full(page)).toHaveCount(0); await expect(home(page)).toBeVisible(); expect(await layers()).toBe(0);
    // 고른 채 ✕: 두 겹이 함께 빠져, 다음 뒤로가기가 헛돌지 않는다
    await openLook(page); await choose(page, true, B, SHIRT); await expect.poll(layers).toBe(2); await shrink(page); await expect.poll(layers).toBe(0); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가을 출근');
    await enlarge(page, card(page)); await choose(page, true, B, SHIRT); await full(page).locator('[data-lo-full-names]').click(); await expect(chosen(B)).toHaveCount(0); await choose(page, true, B, COAT); const c = await full(page).locator('[data-lo-full-pic]').boundingBox(); await tapAt(page, { x: c.x + c.width / 2, y: c.y + 60 }); await expect(chosen(B)).toHaveCount(0); await expect(full(page)).toBeVisible();
    await page.waitForTimeout(200); await page.goBack(); await expect(full(page)).toHaveCount(0); await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(home(page)).toBeVisible(); expect(errors).toEqual([]);
  });
  test('칸 밖으로 끌어도 옷의 대부분(70% 넘게)이 칸 안에 남고 새로고침해도 그대로', async ({ page }) => {
    const { errors } = await open(page, 412, 860); await openLook(page); const B = board(page);
    const shown = id => B.evaluate((el, id) => { const f = el.querySelector('.lo-laid').getBoundingClientRect(), g = el.querySelector(`[data-lo-g="${id}"]`), s = getComputedStyle(g), [ox, oy] = s.transformOrigin.split(' ').map(parseFloat), m = new DOMMatrix(s.transform), p = g.loPic; let all = 0, kept = 0; for (let j = 0; j < p.rows; j++) for (let i = 0; i < p.cols; i++) if (p.alpha[j * p.cols + i] > 24) { const q = new DOMPoint((i + .5) / p.cols * g.offsetWidth - ox, (j + .5) / p.rows * g.offsetHeight - oy).matrixTransform(m), x = q.x + ox + g.offsetLeft, y = q.y + oy + g.offsetTop; all++; if (x >= 0 && y >= 0 && x <= f.width && y <= f.height) kept++; } return kept / all; }, id);
    for (const [id, dx, dy] of [[SHIRT, -400, 0], [SHIRT, 0, -600], [COAT, 400, 600], [SHOES, -400, 600]]) { await drag(page, true, B, id, dx, dy); expect(await shown(id), `${id} ${dx} ${dy}`).toBeGreaterThanOrEqual(.7); expect(await shown(id)).toBeLessThan(1); }
    const now = await laidIn(B); await page.waitForTimeout(300); await renew(page); sameAll(await laidIn(B), now); expect(errors).toEqual([]);
  });
});
test('PC: 고르지 않은 옷도 바로 끌리고 Ctrl+Z·Ctrl+Y로 되돌리고 다시 하며, 사용법 안내 글은 어디에도 없다', async ({ page, browser }) => {
  const { row, errors } = await open(page, 1280, 900); await openLook(page); const B = board(page), before = await laidIn(B); const [dx, dy] = inward(before.find(p => p.id === SHIRT));
  await drag(page, false, B, SHIRT, dx, dy); const one = await laidIn(B); await drag(page, false, B, PANTS, ...inward(before.find(p => p.id === PANTS))); const two = await laidIn(B); await page.keyboard.press('Control+z'); await expect(notice(page)).toContainText('되돌렸어요: 옷 옮기기'); sameAll(await laidIn(B), one); await page.keyboard.press('Control+z'); await expect.poll(async () => Math.abs((await at(B, SHIRT)).x - before.find(p => p.id === SHIRT).x) < 1).toBe(true); sameAll(await laidIn(B), before); await expect.poll(() => row(LOOK).metadata.wardrobe.lay?.at).toBe(undefined);
  await page.keyboard.press('Control+y'); await expect.poll(() => !!row(LOOK).metadata.wardrobe.lay?.at).toBe(true); sameAll(await laidIn(B), one); expect(two.length).toBe(5); expect(errors).toEqual([]);
  for (const width of [412, 720]) { const phone = await browser.newPage({ hasTouch: true }); await open(phone, width, 860); const help = view(phone).getByText(/두 손가락|옮기기/), head = home(phone).locator('.lo-swap-head'); await expect(head).toBeVisible(); await expect(help).toHaveCount(0); expect(await head.evaluate(el => el.getBoundingClientRect().height - parseFloat(getComputedStyle(el).minHeight))).toBeLessThanOrEqual(1); await openLook(phone); await expect(help).toHaveCount(0); expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await phone.close(); }
});

// 요청 4842번(#4756 이어서): 재검증에서 나온 둘.
test('두 기기: 다른 기기에서 먼저 옮긴 옷은 그 자리에 두고, 내가 옮긴 옷만 서버 자리표에 합친다', async ({ page }) => {
  const srv = await open(page, 1280, 900), { errors } = srv; await openLook(page); const B = board(page), before = await laidIn(B), k = 100 / (await B.locator('.lo-laid').boundingBox()).width, r1 = v => Math.round(v * 10) / 10;
  const shirt = before.find(p => p.id === SHIRT), coat = before.find(p => p.id === COAT), [sx, sy] = inward(shirt).map(v => v / 2), [dx, dy] = inward(coat), lay = () => srv.row(LOOK).metadata.wardrobe.lay;
  // 다른 기기: 같은 코디에서 셔츠를 옮겨 먼저 저장했다(이 화면은 아직 모른다).
  const theirs = { seed: seedOf(LOOK), at: Object.fromEntries(before.map(p => [p.id, [r1(p.x), r1(p.y), r1(p.r)]])), z: before.map(p => p.id) }; theirs.at[SHIRT] = [r1(shirt.x + sx), r1(shirt.y + sy), r1(shirt.r)];
  const row = srv.row(LOOK); row.metadata = { ...row.metadata, wardrobe: { ...row.metadata.wardrobe, lay: theirs } }; row.updated_at = '2026-12-24T00:00:00.000Z';
  await drag(page, false, B, COAT, dx, dy);
  await expect.poll(() => lay()?.at?.[COAT]?.[0]).toBeCloseTo(coat.x + dx * k, 0); expect(lay().at[SHIRT]).toEqual(theirs.at[SHIRT]); expect(Object.keys(lay().at).length).toBe(5);
  // 저장이 끝나면 이 화면에도 그쪽에서 옮긴 셔츠가 보인다.
  await expect.poll(async () => Math.abs((await at(B, SHIRT)).x - theirs.at[SHIRT][0])).toBeLessThan(1.2); near(await at(B, COAT), { x: coat.x + dx * k, y: coat.y + dy * k, r: coat.r });
  await renew(page); near(await at(B, SHIRT), { x: theirs.at[SHIRT][0], y: theirs.at[SHIRT][1], r: shirt.r }); near(await at(B, COAT), { x: coat.x + dx * k, y: coat.y + dy * k, r: coat.r }); expect(errors).toEqual([]);
});

test.describe('폰: 전체 화면에서 고른 채 새로고침', () => {
  test.use({ hasTouch: true });
  test('옷을 고른 채 새로고침해도 뒤로가기 한 번에 목록으로(남은 고름·전체 화면 칸이 헛돌지 않음)', async ({ page }) => {
    const { errors } = await open(page, 412, 860), layers = () => page.evaluate(() => history.state?.kptuLayers || []); await openLook(page); const B = board(page);
    await choose(page, true, B, SHIRT); await expect.poll(layers).toContain('wardrobe-outfit-pick');
    await reload(page); await ready(small(page)); await expect(full(page)).toHaveCount(0); await expect.poll(async () => (await layers()).filter(x => x.startsWith('wardrobe-outfit'))).toEqual([]);
    await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(home(page)).toBeVisible(); expect(errors).toEqual([]);
  });
});
