import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, P, DEF, NAVY, GRAY, artPng } from './helpers/wardrobe-server.mjs';
import { enlarge, full, seeAll, shrink, spotOf, tapAt } from './helpers/wardrobe-lay.mjs';

// 옷장 코디: 고른 옷의 이름·정보(요청 #4756, 설계 docs/design/wardrobe-outfit.md 1-1절). 줄마다 이름, 그림의 옷을 누르면 이름표, 올리거나 꾹 누르면 고르지 않고 이름, 고른 옷이 보이는 자리로. 가짜 서버·가짜 옷·가짜 그림만. 시계 2026-10-06 10:00 KST(가을).
const SIZES = [['폰 412', 412, 860, true], ['폴드 720', 720, 860, true], ['PC 1280', 1280, 900, false]];
const MADE = 'p_made0001', FIT = 'p_fit00001', WIDE = 'o_wide0001', TIGHT = 'o_tight001';
const art = n => `artFile${String(n).padStart(20, 'A')}`, NAVY_PIC = artPng([[12, 12, 76, 70, [45, 60, 92]]]);
const PICTURES = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [art(i), NAVY_PIC]));
const FOLDERS = () => [...closet().map(f => f.props_def ? { ...f, props_def: [...DEF, { id: MADE, name: '재질', type: 'text' }, { id: FIT, name: '핏', type: 'select', options: [{ id: WIDE, name: '큼', color: 1 }, { id: TIGHT, name: '딱', color: 2 }] }] } : f), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))];
const cloth = (n, title, f, { made, fit, color = NAVY } = {}) => note(U(n), title, U(f), { created_at: '2026-01-01T00:00:00Z', props: { ...(color ? { [P.color.id]: color } : {}), ...(made ? { [MADE]: made } : {}), ...(fit ? { [FIT]: fit } : {}) }, metadata: { folder_id: U(f), wardrobe: { sheet: { code: `C-${n}`, last: {}, pic: art(n % 60) } } } });
const LONG = '가상 아주 긴 이름의 남색 메리노 울 하프 집업 스웨터 봄가을용 두꺼운 실로 짠 두 번째 벌 소매 긴 것';
// 색이 같은 남색 상의 다섯: 질감·핏만 다르다.
const TOPS = () => [cloth(101, '가상 남색 니트', 2, { made: '울', fit: WIDE }), cloth(102, '가상 남색 셔츠', 2, { made: '면', fit: TIGHT }), cloth(103, '가상 남색 셔츠', 2, { made: '린넨', fit: WIDE }), cloth(104, LONG, 2, { made: '울', fit: TIGHT }), cloth(105, '가상 무지 상의', 2, { color: null })];
const REST = () => [cloth(111, '가상 코트', 6, { made: '울' }), cloth(112, '가상 재킷', 6), cloth(113, '가상 바지', 3, { made: '면', fit: WIDE }), cloth(114, '가상 청바지', 3), cloth(115, '가상 운동화', 7, { color: GRAY }), cloth(116, '가상 로퍼', 7)];
const CROWD = () => [...TOPS(), ...REST(), ...Array.from({ length: 29 }, (_, i) => cloth(200 + i, `가상 셔츠 ${String(i).padStart(2, '0')}`, 2, { made: '면' }))];
const line = (n, layer) => ({ note_id: U(n), layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false }), LOOK = U(301), FOUR = [line(113, 'bottom'), line(102, 'top_in'), line(101, 'top_out'), line(111, 'outer')];
const look = outfit => note(LOOK, '가을 출근', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit } } });
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]');
const now = (box, slot) => box.locator(`[data-lo-slot="${slot}"] [data-lo-now]`), tile = (box, slot, n) => box.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${n ? U(n) : ''}"]`), tip = page => page.locator('#appView [data-lo-tip]');
const ready = async box => { await expect(box.locator('.lo-flat').first()).toBeVisible(); await seeAll(box); };
const ys = box => box.locator('[data-lo-slot]').evaluateAll(els => els.map(e => { const top = els[0].parentElement.getBoundingClientRect().top, r = e.getBoundingClientRect(); return [Math.round(r.top - top), Math.round(r.height)]; }));
// 줄마다 고른 칸이 그 줄 안에 온전히 보이나.
const inSight = box => box.locator('[data-lo-slot]').evaluateAll(els => els.map(line => { const s = line.querySelector('.lo-strip').getBoundingClientRect(), b = line.querySelector('[aria-pressed="true"]').getBoundingClientRect(); return b.left >= s.left - 1 && b.right <= s.right + 1; }));
const all = async box => expect.poll(async () => (await inSight(box)).every(Boolean)).toBe(true);
async function open(page, width, height, { notes = CROWD(), dark = false, query = '&outfit=all' } = {}) {
  if (dark) await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes, pictures: PICTURES }); await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install });
  await expect(home(page).locator('[data-lo-look]')).toHaveCount(3); await ready(home(page)); return { ...srv, errors };
}
const openLook = async page => { await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); await ready(detail(page)); };
// 그림에서 그 옷이 보이는 자리(화면 기준).
const spot = (box, n) => spotOf(box.locator('.lo-flat'), U(n));
// 이어서 누르는 두 번은 두 번 톡(그림 크게 보기)이 아니라 한 번씩 누르기다.
const press = async (page, hand, box, n) => { const p = await spot(box, n); await page.waitForTimeout(350); await (hand ? tapAt(page, p) : page.mouse.click(p.x, p.y)); };
const touch = async page => { const cdp = await page.context().newCDPSession(page); return (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); };
const idsOf = box => box.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG));

for (const [label, width, height, hand] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: hand });

  test('남색 상의 다섯 벌에서 고르기: 줄에 이름·재질·핏·색, 누르면 바로 바뀌고 줄은 안 움직임, 긴 이름도 한 줄(읽기 이름에는 다), 빈 정보는 이름만', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { notes: [...TOPS(), ...REST()] }), H = home(page), before = await ys(H);
    // 미드레이어 줄엔 니트(와 아무 말도 없는 윗옷), 셔츠 줄엔 셔츠만(요청 4873번)
    for (const [slot, n, says] of [['knit', 101, '가상 남색 니트 · 울 · 핏 큼 · 남색'], ['shirt', 102, '가상 남색 셔츠 · 면 · 핏 딱 · 남색'], ['shirt', 103, '가상 남색 셔츠 · 린넨 · 핏 큼 · 남색'], ['knit', 105, '가상 무지 상의']]) {
      await tile(H, slot, n).click(); await expect(now(H, slot)).toHaveText(says); await expect(tile(H, slot, n)).toHaveAttribute('aria-label', says); expect(await ys(H)).toEqual(before);
    }
    for (const n of [102, 103]) await expect(tile(H, 'knit', n)).toHaveCount(0); for (const n of [101, 104, 105]) await expect(tile(H, 'shirt', n)).toHaveCount(0);
    await tile(H, 'knit', 104).click(); await expect(now(H, 'knit')).toContainText(LONG); expect(await ys(H)).toEqual(before);
    // 긴 이름도 머리는 한 줄(사용자 결정 12/26: 빈 줄을 비워 두지 않고 모든 줄의 간격이 같게). 다 못 보인 이름은 옷 칸의 읽기 이름·이름표에 있다
    const lines = await H.locator('.lo-slot-head').evaluateAll(els => [...new Set(els.map(e => Math.round(e.getBoundingClientRect().height)))]); expect(lines.length, String(lines)).toBe(1); expect(lines[0]).toBeLessThanOrEqual(20); await expect(tile(H, 'knit', 104)).toHaveAttribute('aria-label', new RegExp(LONG));
    await tile(H, 'outer', 0).click(); await expect(now(H, 'outer')).toHaveText('없이'); await tile(H, 'shirt', 0).click(); await expect(now(H, 'shirt')).toHaveText('없이'); await expect(now(H, 'knit')).toContainText(LONG); await tile(H, 'shirt', 102).click(); await expect(now(H, 'shirt')).toHaveText('가상 남색 셔츠 · 면 · 핏 딱 · 남색'); expect(await ys(H)).toEqual(before);
    expect(s.writes).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('옷 40벌: 열 때·넘길 때·다시 들어올 때 고른 옷이 보이는 자리, 밀어 본 줄과 누른 직후는 그대로', async ({ page }) => {
    const { errors } = await open(page, width, height), H = home(page), strip = H.locator('[data-lo-slot="shirt"] .lo-strip'), at = () => strip.evaluate(el => Math.round(el.scrollLeft)); await all(H);
    for (const i of [1, 2, 0]) { await H.locator('.lo-look.is-on [data-lo-at]').evaluate(el => el.focus()); await page.keyboard.press(i === 0 ? 'ArrowLeft' : 'ArrowRight'); if (i === 0) await page.keyboard.press('ArrowLeft'); await expect(H.locator(`[data-lo-look="${i}"]`)).toHaveClass(/is-on/); await all(H); }
    // 사람이 민 자리에서 누르면 그 자리 그대로, 저장·다시 그리기에도 그대로
    await strip.evaluate(el => { el.scrollLeft = el.scrollWidth / 2; }); await page.waitForTimeout(100); const mine = await at(), id = await strip.evaluate(el => [...el.children].find(b => b.getBoundingClientRect().left > el.getBoundingClientRect().left + 10 && b.getAttribute('aria-pressed') === 'false').dataset.loPick);
    await strip.locator(`[data-lo-pick="${id}"]`).click(); await expect(strip.locator(`[data-lo-pick="${id}"]`)).toHaveAttribute('aria-pressed', 'true'); expect(await at()).toBe(mine);
    await strip.evaluate(el => { el.scrollLeft = 0; }); await page.waitForTimeout(100); await H.locator('[data-lo-save]').click(); await expect(H.locator('[data-lo-save]')).toHaveText('저장됨'); await expect(view(page).locator('[data-lw-card]')).toHaveCount(1); expect(await at()).toBe(0);
    // [옷]에 다녀오면 고른 옷이 다시 보인다
    await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(H).toHaveCount(0); await page.waitForTimeout(100); await view(page).locator('[data-lw-tab="outfit"]').click(); await all(H); expect(await at()).toBeGreaterThan(0);
    await view(page).locator('[data-lw-open]').first().click(); await ready(detail(page)); await all(detail(page)); expect(errors).toEqual([]);
  });

  test('그림의 옷을 누르면 그 옷 가까이에 이름, 다시·다른 곳을 누르면 사라짐, 이름표 → 그 옷 → 뒤로 = 코디, 오늘 코디에는 네 벌 이름 모두', async ({ page }) => {
    const { errors } = await open(page, width, height, { notes: [...TOPS(), ...REST(), look(FOUR)] }), H = home(page), first = H.locator('[data-lo-look="0"]'), T = tip(page);
    const names = first.locator('.lo-look-name > span'), ids = await idsOf(first); await expect(names).toHaveCount(ids.length);
    for (const i of [0, 1, 2, 3]) expect(await names.nth(i).evaluate(el => { const r = el.getBoundingClientRect(), b = el.parentElement.getBoundingClientRect(); return r.width > 20 && r.bottom <= b.bottom + 1 && r.right <= b.right + 1; })).toBe(true);
    const n = +ids[0].slice(-3), at0 = first.locator('[data-lo-at]'), Z = full(page), was = await first.boundingBox(); await enlarge(page, at0); const where = await Z.locator('[data-lo-full-pic]').boundingBox(); await press(page, hand, Z, n); await expect(T).toHaveAttribute('data-lo-tip', U(n)); const box = await T.boundingBox(), p = await spot(Z, n);
    expect(box.x).toBeGreaterThanOrEqual(where.x - 1); expect(box.x + box.width).toBeLessThanOrEqual(where.x + where.width + 1); expect(Math.abs(box.y - p.y)).toBeLessThan(320); expect(await Z.locator('[data-lo-full-pic]').boundingBox()).toEqual(where); expect(await first.boundingBox()).toEqual(was); await expect(Z.locator('[data-lo-full-names] > span')).toHaveCount(ids.length);
    const other = ids.map(x => +x.slice(-3)).find(x => x !== n); await page.keyboard.press('Escape'); await expect(T).toHaveCount(0); await expect(Z).toBeVisible(); await press(page, hand, Z, n); await expect(T).toHaveCount(1);
    await Z.locator('[data-lo-full-names]').click(); await expect(T).toHaveCount(0); await press(page, hand, Z, other); await expect(T).toHaveAttribute('data-lo-tip', U(other)); await shrink(page); await expect(T).toHaveCount(0);
    if (width < 600) { const put = await touch(page), y = await first.locator('.lo-look-name').evaluate(el => el.getBoundingClientRect().top + 14); await put('touchStart', 330, y); for (let x = 300; x >= 60; x -= 30) await put('touchMove', x, y); await put('touchEnd'); await expect(H.locator('[data-lo-look="1"]')).toHaveClass(/is-on/); }
    // 저장한 코디 한 벌
    await openLook(page); const D = detail(page), board = Z; await enlarge(page, D.locator('.lo-board')); await press(page, hand, board, 101); await expect(T).toContainText('가상 남색 니트 · 울 · 핏 큼 · 남색'); await press(page, hand, board, 113); await expect(T).toContainText('가상 바지 · 면 · 핏 큼 · 남색');
    await press(page, hand, board, 113); await expect(T).toHaveCount(0); await press(page, hand, board, 113); await T.click(); await expect(D.locator('[data-lw-title]')).toHaveValue('가상 바지'); await page.goBack(); await expect(D.locator('[data-lw-title]')).toHaveValue('가을 출근'); await expect(T).toHaveCount(0);
    for (const [slot, says] of [['outer', '가상 코트'], ['knit', '가상 남색 니트'], ['shirt', '가상 남색 셔츠'], ['bottom', '가상 바지'], ['shoes', '없이']]) await expect(now(D, slot)).toContainText(says);
    await page.goBack(); await expect(D).toBeHidden(); expect(errors).toEqual([]);
  });

  test('고르지 않고 이름 보기: 폰은 꾹 누르는 동안 이름 → 떼면 이름이 머리인 메뉴, PC는 올리면 이름표, 고른 옷은 그대로', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { notes: [...TOPS(), ...REST(), look(FOUR)] }), H = home(page), T = tip(page), was = await now(H, 'shirt').textContent(), n = was.includes('린넨') ? 102 : 103, says = `가상 남색 셔츠 · ${n === 102 ? '면 · 핏 딱' : '린넨 · 핏 큼'} · 남색`, el = tile(H, 'shirt', n);
    await el.evaluate(x => x.scrollIntoView({ block: 'center', inline: 'center' })); await page.waitForTimeout(100); const b = await el.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (hand) {
      const put = await touch(page); await put('touchStart', x, y); await expect(T).toHaveText(says); expect((await T.boundingBox()).y + (await T.boundingBox()).height).toBeLessThanOrEqual(b.y); await put('touchEnd'); await expect(T).toHaveCount(0);
      const menu = page.locator('#rowMenu'); await expect(menu).toContainText('가상 남색 셔츠'); await expect(menu).toContainText(n === 102 ? '면 · 핏 딱' : '린넨 · 핏 큼'); await page.goBack(); await expect(menu).toBeHidden();
    } else {
      await page.mouse.move(x, y); await expect(T).toHaveText(says); await page.mouse.move(x, 5); await expect(T).toHaveCount(0);
      await H.locator('[data-lo-slot="shirt"] [data-lo-pick]').first().focus(); await page.keyboard.press('ArrowRight'); await expect(T).toHaveCount(1); await page.keyboard.press('Tab');
      const card = view(page).locator(`[data-lw-card="${LOOK}"]`), p = await (async () => { await card.scrollIntoViewIfNeeded(); await expect(card.locator('.lo-flat')).toHaveAttribute('data-state', 'ready'); return spot(card, 111); })(); await page.mouse.move(p.x, p.y); await expect(T).toContainText('가상 코트 · 울 · 남색');
      await view(page).locator('[data-lw-tab="cloth"]').click(); await view(page).locator(`[data-lw-card="${U(102)}"] .lw-pic`).hover(); await expect(T).toHaveText('가상 남색 셔츠 · 면 · 핏 딱 · 남색'); await view(page).locator('[data-lw-tab="outfit"]').click();
    }
    await expect(now(H, 'shirt')).toHaveText(was); expect(s.writes).toEqual([]); expect(errors).toEqual([]);
  });
});

test('손가락으로 줄을 밀고 있는 동안에는 벌이 바뀌어도 그 줄은 움직이지 않는다', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true }), { errors } = await open(page, 412, 860), H = home(page), strip = H.locator('[data-lo-slot="shirt"] .lo-strip'), at = () => strip.evaluate(el => Math.round(el.scrollLeft));
  await strip.evaluate(el => { el.scrollIntoView({ block: 'center' }); el.scrollLeft = el.scrollWidth; }); await page.waitForTimeout(100); const b = await strip.boundingBox(), put = await touch(page); await put('touchStart', b.x + 60, b.y + 30); const mine = await at();
  await H.locator('[data-lo-at="0"]').evaluate(el => { el.focus({ preventScroll: true }); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); }); await expect(H.locator('[data-lo-look="1"]')).toHaveClass(/is-on/); expect(await at()).toBe(mine); await put('touchEnd'); expect(errors).toEqual([]); await page.close();
});
test('어두운 화면: 고른 칸 테두리와 이름표 글자가 바탕과 또렷하게 다르다', async ({ page }) => {
  await open(page, 412, 860, { dark: true, notes: [...TOPS(), ...REST()] }); const first = home(page).locator('[data-lo-look="0"]'); await enlarge(page, first.locator('[data-lo-at]')); await press(page, false, full(page), +(await idsOf(first))[0].slice(-3));
  const gap = await tip(page).evaluate(el => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), light = css => { c.fillStyle = css; c.fillRect(0, 0, 1, 1); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return (r * 3 + g * 6 + b) / 10; }, s = getComputedStyle(el); return [Math.abs(light(s.color) - light(s.backgroundColor)), ...[...document.querySelectorAll('[data-lo-home] .lo-pick:not(.lo-none)[aria-pressed="true"] .lw-pic')].map(x => { const p = getComputedStyle(x, '::after'); return p.outlineStyle === 'solid' ? Math.abs(light(p.outlineColor) - light(getComputedStyle(x).backgroundColor)) : 0; })]; }); for (const v of gap) expect(v).toBeGreaterThan(90);
});
