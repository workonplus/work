import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { fingers, laidIn, spotOf } from './helpers/wardrobe-lay.mjs';

// 옷장 펼친 코디를 손으로 놓기(요청 #4756, 확정 예시 docs/design/approved/wardrobe-lay/index.html): 끌어 옮기기·두 손가락 돌리기(PC는 손잡이)·[다시 놓기]·[앞으로]·[뒤로]가 서버에 남고 새로고침해도 그대로. 가짜 서버·가짜 옷·가짜 그림만.
const SIZES = [['폰 412', 412, 860, true], ['폴드 720', 720, 860, true], ['PC 1280', 1280, 900, false]], [KNIT, SHIRT, PANTS, COAT, SHOES, CAP] = [101, 102, 103, 106, 107, 110].map(U), LOOK = U(201);
const art = n => `artFile${String(n).padStart(20, 'A')}`, G = [140, 140, 146];
const PICTURES = { [art(1)]: artPng([[30, 12, 40, 70, G], [12, 16, 76, 30, G]]), [art(2)]: artPng([[30, 12, 40, 70, [200, 215, 235]], [14, 16, 72, 56, [200, 215, 235]]]), [art(3)]: artPng([[34, 6, 14, 88, [45, 60, 92]], [52, 6, 14, 88, [45, 60, 92]], [34, 6, 32, 20, [45, 60, 92]]]), [art(4)]: artPng([[22, 8, 26, 82, [90, 100, 80]], [52, 8, 26, 82, [90, 100, 80]]]), [art(5)]: artPng([[15, 35, 70, 30, [70, 60, 55]]]), [art(6)]: artPng([[20, 35, 60, 30, [45, 60, 92]]]) };
const cloth = (id, title, f, n) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { sheet: { code: `C-${n}`, last: {}, pic: art(n) } } } });
const FOLDERS = () => [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1)), folder(8, '모자', U(1))];
const CLOTHES = () => [cloth(KNIT, '가상 반팔 티', 2, 1), cloth(SHIRT, '가상 카라티', 2, 2), cloth(PANTS, '가상 바지', 3, 3), cloth(COAT, '가상 점퍼', 6, 4), cloth(SHOES, '가상 운동화', 7, 5)];
const line = (id, layer) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false }), FULL = [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(KNIT, 'top_out'), line(COAT, 'outer'), line(SHOES, 'shoes')];
const look = () => note(LOOK, '가을 출근', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit: FULL } } });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]'), board = page => detail(page).locator('[data-lo-board] .lo-flat'), first = page => home(page).locator('[data-lo-look="0"] .lo-flat'), ready = el => expect(el).toHaveAttribute('data-state', 'ready');
async function open(page, width, height, { notes = [...CLOTHES(), look()], query = '&outfit=all' } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes, pictures: PICTURES }); await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); return { ...srv, errors };
}
const openLook = async page => { await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await ready(board(page)); };
const at = async (flat, id) => (await laidIn(flat)).find(p => p.id === id), near = (a, b, off = 1.2) => { for (const k of ['x', 'y', 'r']) expect(Math.abs(a[k] - b[k]), k).toBeLessThan(off); };
const sameAll = (a, b) => { expect(a.map(p => p.id)).toEqual(b.map(p => p.id)); a.forEach((p, i) => near(p, b[i])); };
// 옷을 (dx, dy)px 끌기.
async function drag(page, hand, flat, id, dx, dy) {
  const p = await spotOf(flat, id);
  if (hand) { const put = await fingers(page); await put('touchStart', [[p.x, p.y]]); for (let i = 1; i <= 6; i++) await put('touchMove', [[p.x + dx * i / 6, p.y + dy * i / 6]]); await put('touchEnd'); }
  else { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + dx, p.y + dy, { steps: 6 }); await page.mouse.up(); }
}
// 가운데로 옮기는 쪽 — 그림 칸 끝에서 막히지 않게.
const inward = p => [p.x > 50 ? -30 : 30, p.y > 59 ? -24 : 24];

for (const [label, width, height, hand] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: hand });

  test('저장한 코디: 끌면 그 옷만 옮겨져 서버에 남고 새로고침해도 그대로, [다시 놓기]로 다른 자리, 저장에 실패하면 되돌림', async ({ page }) => {
    const srv = await open(page, width, height), { s, errors } = srv; await openLook(page); const B = board(page), before = await laidIn(B), k = 100 / (await B.locator('.lo-laid').boundingBox()).width, was = before.find(p => p.id === SHIRT), [dx, dy] = inward(was), lay = () => srv.row(LOOK).metadata.wardrobe.lay;
    await drag(page, hand, B, SHIRT, dx, dy); const now = await laidIn(B); near(now.find(p => p.id === SHIRT), { x: was.x + dx * k, y: was.y + dy * k, r: was.r }); sameAll(now.filter(p => p.id !== SHIRT), before.filter(p => p.id !== SHIRT));
    await expect(detail(page).locator(`[data-lo-tip="${SHIRT}"]`)).toBeVisible(); await expect.poll(() => lay()?.at?.[SHIRT]?.[0]).toBeCloseTo(was.x + dx * k, 0); expect(Object.keys(lay().at).length).toBe(5); expect(srv.row(LOOK).metadata.wardrobe.outfit).toEqual(FULL);
    await page.reload(); await ready(B); sameAll(await laidIn(B), now); await expect(page).toHaveURL(new RegExp(LOOK));
    const again = detail(page).locator('[data-lo-again]'), moved = await laidIn(B); await again.click(); await expect.poll(() => lay()?.at).toBe(undefined); const other = await laidIn(B); expect(other.some(p => { const q = moved.find(x => x.id === p.id); return Math.hypot(p.x - q.x, p.y - q.y) > 8; })).toBe(true); await page.reload(); await ready(B); sameAll(await laidIn(B), other);
    s.fail.add('patch'); await again.click(); await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); sameAll(await laidIn(B), other);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test(hand ? '두 손가락으로 비틀면 그 옷이 돌아 서버에 남고, 화면 확대·벌 넘기기·탭 넘기기는 움직이지 않음' : '누르면 나오는 손잡이를 끌거나 화살표로 돌리면 서버에 남음', async ({ page }) => {
    const srv = await open(page, width, height), { errors } = srv; await openLook(page); const B = board(page), was = await at(B, COAT), p = await spotOf(B, COAT);
    if (hand) {
      const put = await fingers(page), ring = deg => { const a = deg * Math.PI / 180; return [[p.x, p.y], [p.x + 70 * Math.cos(a), p.y + 70 * Math.sin(a)]]; }; await put('touchStart', [[p.x, p.y]]); await put('touchStart', ring(90)); for (let d = 95; d <= 130; d += 5) await put('touchMove', ring(d)); await put('touchEnd');
    } else {
      await page.mouse.click(p.x, p.y); const turn = detail(page).locator('.lo-turn'); await expect(turn).toBeVisible(); const b = await turn.boundingBox(), f = await B.locator('.lo-laid').boundingBox(), c = { x: f.x + was.x * f.width / 100, y: f.y + was.y * f.width / 100 }, [x, y] = [b.x + b.width / 2, b.y + b.height / 2], R = Math.hypot(x - c.x, y - c.y), a0 = Math.atan2(y - c.y, x - c.x);
      await page.mouse.move(x, y); await page.mouse.down(); for (let d = 5; d <= 40; d += 5) await page.mouse.move(c.x + R * Math.cos(a0 + d * Math.PI / 180), c.y + R * Math.sin(a0 + d * Math.PI / 180)); await page.mouse.up(); await expect(turn).toBeVisible();
    }
    await expect.poll(async () => Math.abs((await at(B, COAT)).r - was.r - 40)).toBeLessThan(5); const now = await laidIn(B); await expect.poll(() => Math.abs((srv.row(LOOK).metadata.wardrobe.lay?.at?.[COAT]?.[2] ?? 999) - now.find(q => q.id === COAT).r)).toBeLessThan(1);
    expect(await page.evaluate(() => [visualViewport.scale, window.KPTURouter.current])).toEqual([1, 'wardrobe']); await page.reload(); await ready(B); sameAll(await laidIn(B), now);
    if (!hand) { const q = await spotOf(B, COAT); await page.mouse.click(q.x, q.y); const turn = detail(page).locator('.lo-turn'); await turn.focus(); await page.keyboard.press('ArrowRight'); await expect.poll(async () => Math.round((await at(B, COAT)).r - now.find(x => x.id === COAT).r)).toBe(5); }
    expect(errors).toEqual([]);
  });

  test('오늘 코디(아직 저장 전): 옮긴 자리가 새로고침해도 그대로, 코디로 저장해도 같은 자리, 옷을 바꾸면 새 옷이 그 자리, 빈 곳을 밀면 다음 벌', async ({ page }) => {
    const extra = cloth(U(120), '가상 긴팔 티', 2, 2), srv = await open(page, width, height, { notes: [...CLOTHES(), extra] }), { s, errors } = srv, F = first(page); await ready(F); expect(s.writes).toEqual([]);
    const ids = (await laidIn(F)).map(p => p.id), was = await at(F, PANTS), [dx, dy] = inward(was); await drag(page, hand, F, PANTS, dx, dy); await expect.poll(() => s.notes.filter(n => n.metadata.wardrobe?.lays?.length).length).toBe(1); await expect(home(page).locator('[data-lo-look="0"]')).toHaveClass(/is-on/); const now = await laidIn(F); expect(Math.hypot(now.find(p => p.id === PANTS).x - was.x, now.find(p => p.id === PANTS).y - was.y)).toBeGreaterThan(5);
    await page.reload(); await ready(F); sameAll(await laidIn(F), now);
    const top = ids.find(id => id === KNIT || id === SHIRT || id === U(120)), strip = home(page).locator('[data-lo-slot="top"]'), swap = [KNIT, SHIRT, U(120)].find(id => !ids.includes(id)); if (swap) { await strip.locator(`[data-lo-pick="${swap}"]`).click(); await expect(F.locator(`[data-lo-g="${swap}"]`)).toHaveCount(1); near(await at(F, PANTS), now.find(p => p.id === PANTS)); expect(top).toBeTruthy(); }
    const kept = await laidIn(F); await home(page).locator('[data-lo-save]').click(); await expect(home(page).locator('[data-lo-save]')).toHaveText('저장됨'); await expect.poll(() => s.notes.some(n => /^코디 \d+$/.test(n.title) && n.metadata.wardrobe.lay?.at?.[PANTS])).toBe(true); sameAll(await laidIn(F), kept); await page.reload(); await ready(view(page).locator('[data-lw-card] .lo-flat')); sameAll(await laidIn(view(page).locator('[data-lw-card] .lo-flat')), kept); expect(errors).toEqual([]);
  });

  test('[앞으로]·[뒤로]: 고른 옷에만 나오고, 겹친 옷과 차례가 바뀌어 새로고침해도 그대로, 줄 자리는 안 움직임', async ({ page }) => {
    const srv = await open(page, width, height), { errors } = srv; await openLook(page); const B = board(page), D = detail(page), order = D.locator('.lo-lay-bar .lo-order'), row = async () => { const b = await D.locator('[data-lw-title]').boundingBox(), t = await B.boundingBox(); return Math.round(b.y - t.y); }, y = await row(); await expect(order).toBeHidden();
    const ids = (await laidIn(B)).map(p => p.id), low = ids[0], p = await spotOf(B, low); await (hand ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y)); await expect(order).toBeVisible(); expect(await row()).toBe(y);
    for (let i = 0; i < 5; i++) await order.getByText('앞으로').click(); await expect.poll(async () => (await laidIn(B)).at(-1).id).toBe(low); await expect(order).toBeVisible(); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.lay?.z?.at(-1)).toBe(low); await page.reload(); await ready(B); expect((await laidIn(B)).at(-1).id).toBe(low);
    await D.locator('[data-lw-title]').click(); await expect(order).toBeHidden(); expect(errors).toEqual([]);
  });
});

test('폰: 빈 곳을 옆으로 밀면 다음 벌, 옷 위에서 밀면 그 옷만, 모자 자리는 모자가 있을 때만', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true }), many = Array.from({ length: 8 }, (_, i) => cloth(U(120 + i), `가상 옷 ${i}`, [2, 3, 2, 3, 6, 7, 2, 3][i], [1, 3, 2, 3, 4, 5, 1, 3][i])), { s, errors } = await open(page, 412, 860, { notes: [...CLOTHES(), ...many] }), F = first(page); await ready(F); await expect(home(page).locator('[data-lo-slot="hat"]')).toHaveCount(0);
  const box = await F.boundingBox(), taken = []; for (const { id } of await laidIn(F)) taken.push(await F.locator(`[data-lo-g="${id}"]`).boundingBox());
  const put = await fingers(page), id = (await laidIn(F)).find(p => p.x > 50)?.id || PANTS, p = await spotOf(F, id); await put('touchStart', [[p.x, p.y]]); for (let i = 1; i <= 8; i++) await put('touchMove', [[p.x - i * 12, p.y]]); await put('touchEnd'); await page.waitForTimeout(400); await expect(home(page).locator('[data-lo-look="0"]')).toHaveClass(/is-on/); expect(await home(page).locator('[data-lo-rail]').evaluate(el => el.scrollLeft)).toBe(0); await expect.poll(() => s.writes.length).toBe(1); expect(taken.length).toBeGreaterThan(3);
  const y = box.y + 3; await put('touchStart', [[330, y]]); for (let x = 300; x >= 60; x -= 30) await put('touchMove', [[x, y]]); await put('touchEnd'); await expect(home(page).locator('[data-lo-look="1"]')).toHaveClass(/is-on/); expect(errors).toEqual([]); await page.close();
});
test('모자: 모자 자리에서 고르면 그림에 놓이고 [없이]로 빠지며, 소품 폴더에 둔 모자도 모자 자리로', async ({ page }) => {
  const srv = await open(page, 412, 860, { notes: [...CLOTHES(), cloth(CAP, '가상 볼캡', 8, 6), look()] }); await openLook(page); const D = detail(page), hat = id => D.locator(`[data-lo-slot="hat"] [data-lo-pick="${id}"]`); await expect(D.locator('[data-lo-slot="hat"] .lw-label')).toHaveText('모자'); await hat(CAP).click(); await expect(board(page).locator(`[data-lo-g="${CAP}"]`)).toHaveCount(1); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.outfit.find(r => r.note_id === CAP)?.layer).toBe('hat');
  const p = await at(board(page), CAP); expect(Math.min(p.x, 100 - p.x, p.y, 118 - p.y)).toBeLessThan(26); await hat('').click(); await expect(board(page).locator('.lo-g')).toHaveCount(5); await expect.poll(() => srv.row(LOOK).metadata.wardrobe.outfit.length).toBe(5); expect(srv.errors).toEqual([]);
});
