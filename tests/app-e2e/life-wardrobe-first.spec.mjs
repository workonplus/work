import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { bigPic, enlarge, full, reload, spotOf } from './helpers/wardrobe-lay.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';

// 옷장은 [코디]부터(사용자 요청 2026-12-23, 설계 docs/design/wardrobe-outfit.md 1절): 어디로 들어와도 첫 칸은 [코디], [옷]은 주소에 cloth=all, 옛 주소는 그대로,
// 닫은 뒤의 칸과 새로고침이 맞고, 화면 아래 코디 그림은 가까이 올 때만 받는다. 가짜 서버·가짜 옷·가짜 그림만. 시계 2026-10-06 10:00 KST.
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]], [KNIT, PANTS, COAT, SHOES, SOLD, LOOK] = [101, 102, 106, 107, 111, 201].map(U);
const PAST = { id: 'p_past0001', name: '보낸 사유', type: 'select', options: [{ id: 'o_past0001', name: '당근', color: 6 }] };
const file = (k, n) => `${k}File${String(n).padStart(20, 'A')}`, ART = artPng([[20, 20, 60, 60, [90, 90, 120]]]), WEAR = artPng([[30, 40, 40, 50, [90, 90, 120]]], 100, 150), BODY = artPng([[35, 5, 30, 140, [220, 190, 170]]], 100, 150);
const FOLDERS = () => [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))].map(f => (f.id === U(2) ? { ...f, props_def: [PAST] } : f));
const cloth = (id, title, f, n = null, extra = {}) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), ...(n === null ? {} : { wardrobe: { sheet: { code: `C-${n}`, last: {}, pic: file('pic', n), wear: file('wear', n), body: file('body', 0), ver: { pic: 'a', wear: 'a', body: 'a' } } } }) }, ...extra });
const look = (id, title, ids) => note(id, title, U(4), { metadata: { folder_id: U(4), wardrobe: { outfit: ids.map(([note_id, layer]) => ({ note_id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false })) } } });
const NOTES = () => [cloth(KNIT, '가상 회색 니트', 2), cloth(PANTS, '가상 바지', 3), cloth(COAT, '가상 코트', 6), cloth(SHOES, '가상 운동화', 7), cloth(SOLD, '가상 판 니트', 2, null, { props: { [PAST.id]: 'o_past0001' } }), look(LOOK, '가상 출근', [[KNIT, 'knit'], [PANTS, 'bottom']])];
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), tab = (page, key) => view(page).locator(`[data-lw-tab="${key}"]`), card = (page, id) => view(page).locator(`[data-lw-open="${id}"]`);
const go = (page, to) => page.evaluate(v => window.KPTURouter.go(v, { source: 'delegated' }), to), now = page => page.evaluate(() => window.KPTURouter.current);
const place = page => page.evaluate(() => { const q = new URLSearchParams(location.search); return [q.get('cloth'), q.get('outfit')]; });
const on = async (page, key, at) => { await expect(tab(page, key)).toHaveAttribute('aria-pressed', 'true'); if (at) await expect.poll(() => place(page)).toEqual(at); };
// 장면마다 골라진 칸과 머리 글자를 적는다: 앞 칸이 잠깐 보이거나 칸 수가 바뀌면 남는다.
const watch = page => page.evaluate(() => { window.__tabs = new Set(); const look = () => { const v = document.querySelector('#wardrobeView'); if (v && !v.classList.contains('hidden')) { const all = [...v.querySelectorAll('[data-lw-tab]')]; if (all.length) window.__tabs.add(all.map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join('|')); } window.__look = requestAnimationFrame(look); }; look(); });
// 마지막에 그린 장면까지 적힌 뒤에 센다 — 느린 기계에서는 화면이 나온 것을 확인한 때가 살피기(다음 장면)보다 빨라 빈 목록이 됐다(#3383).
const seen = page => page.evaluate(async () => { for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); cancelAnimationFrame(window.__look); return [...window.__tabs]; });
async function open(page, width, height, { query = '?view=wardrobe', ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes: NOTES(), ...server }); await openHome(page, { menuLayout: null, query, beforeLoad: srv.install }); return { ...srv, errors };
}

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('메뉴·주소로 열면 [코디]가 왼쪽 첫 칸, [옷]은 새로고침해도 [옷], 다시 들어오면 처음부터 [코디], 뒤로가면 보던 [옷]', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { query: '?view=home' }); await watch(page); await go(page, 'wardrobe'); await expect(card(page, LOOK)).toBeVisible(); await expect(view(page).locator('[data-lw-tab]')).toHaveText(['코디', '옷', '스타일']); await on(page, 'outfit', [null, null]); expect(await seen(page)).toEqual(['코디*|옷|스타일']);
    await tab(page, 'cloth').click(); await on(page, 'cloth', ['all', null]); await expect(card(page, KNIT)).toBeVisible(); await reload(page); await expect(card(page, KNIT)).toBeVisible(); await on(page, 'cloth', ['all', null]);
    await tab(page, 'outfit').click(); await on(page, 'outfit', [null, null]); await reload(page); await expect(card(page, LOOK)).toBeVisible(); await on(page, 'outfit', [null, null]);
    // 다른 화면에 다녀옴: [옷]을 보던 흔적이 한 장면도 안 보인다. 뒤로가기는 그 기록 칸이 보던 [옷].
    await tab(page, 'cloth').click(); await on(page, 'cloth', ['all', null]); await go(page, 'habits'); await expect.poll(() => now(page)).toBe('habits'); await watch(page); await go(page, 'wardrobe'); await expect(card(page, LOOK)).toBeVisible(); await page.waitForTimeout(300); expect(await seen(page)).toEqual(['코디*|옷|스타일']);
    await page.goBack(); await expect.poll(() => now(page)).toBe('habits'); await watch(page); await page.goBack(); await expect.poll(() => now(page)).toBe('wardrobe'); await on(page, 'cloth', ['all', null]); await page.waitForTimeout(300); expect(await seen(page)).toEqual(['코디|옷*|스타일']);
    expect(s.writes).toEqual([]); expect(errors).toEqual([]);
  });

  test('옛 주소: outfit=all, 코디 하나, 옷 하나 — 닫거나 뒤로가면 그 칸이고 새로고침해도 그 칸', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '?view=wardrobe&outfit=all' }), at = q => page.goto(new URL(`?view=wardrobe${q}`, page.url()).href); await expect(card(page, LOOK)).toBeVisible(); await on(page, 'outfit');
    await at(`&outfit=${LOOK}`); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 출근'); await on(page, 'outfit', [null, LOOK]); await detail(page).locator('[data-lw-back]').click(); await expect(detail(page)).toBeHidden(); await on(page, 'outfit', [null, null]);
    for (const leave of ['back', 'close']) {
      await at(`&cloth=${KNIT}`); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 회색 니트'); await on(page, 'cloth', [KNIT, null]); await detail(page).locator('[data-lw-title]').click(); // 누름이 있어야 브라우저가 겹을 남긴다
      if (leave === 'back') await page.goBack(); else await detail(page).locator('[data-lw-back]').click();
      await expect(detail(page)).toBeHidden(); await on(page, 'cloth', ['all', null]); await reload(page); await expect(card(page, KNIT)).toBeVisible(); await expect(detail(page)).toBeHidden(); await on(page, 'cloth', ['all', null]);
    }
    expect(errors).toEqual([]);
  });

  test('다른 화면에서 연 옷·지난 옷: 뒤로가기 한 겹씩 [옷] 안에 남고 주소도 [옷], 코디에서 연 옷은 그 코디로', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '?view=wardrobe' }); await expect(card(page, LOOK)).toBeVisible();
    const from = async id => { await go(page, 'habits'); await page.evaluate(id => { void import('./basket-note-tasks.js').then(m => { m.requestLifeOpen(id); window.KPTURouter.go('wardrobe', { source: 'delegated' }); }); }, id); }; // 걸기만 한다: 주소 기록을 쓰는 약속을 붙잡고 있으면 CI 브라우저가 이 호출을 끊는다(#3383)
    await page.mouse.click(5, 5); await watch(page); await from(KNIT); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 회색 니트'); expect((await seen(page)).at(-1)).toBe('코디|옷*|스타일'); await on(page, 'cloth', [KNIT, null]); await page.goBack(); await expect(detail(page)).toBeHidden(); await on(page, 'cloth', ['all', null]);
    // 옷을 연 채 메뉴에서 옷장을 다시 눌러도 그대로 열려 있고 주소가 맞다
    await card(page, KNIT).click(); await go(page, 'wardrobe'); await expect.poll(() => place(page)).toEqual([KNIT, null]); await expect(detail(page)).toBeVisible(); await detail(page).locator('[data-lw-back]').click(); await on(page, 'cloth', ['all', null]);
    await from(SOLD); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 판 니트'); await detail(page).locator('[data-lw-title]').click(); await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(view(page).locator('[data-lw-past-close]')).toBeVisible(); await expect.poll(() => place(page)).toEqual(['all', null]);
    await view(page).locator('[data-lw-past-close]').click(); await on(page, 'cloth', ['all', null]); await reload(page); await expect(card(page, KNIT)).toBeVisible(); await on(page, 'cloth', ['all', null]);
    await tab(page, 'outfit').click(); await card(page, LOOK).click(); await on(page, 'outfit', [null, LOOK]); const flat = detail(page).locator('.lo-board .lo-flat'); await expect(flat).toHaveAttribute('data-state', 'ready');
    await enlarge(page, detail(page).locator('[data-lo-board]')); const at = await spotOf(bigPic(page), KNIT); await page.mouse.click(at.x, at.y); await full(page).locator('[data-lo-tip]').click(); await expect(full(page)).toHaveCount(0);
    await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 회색 니트'); await expect.poll(() => place(page)).toEqual([KNIT, null]); await page.goBack(); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 출근'); await expect.poll(() => place(page)).toEqual([null, LOOK]); await page.goBack(); await expect(detail(page)).toBeHidden(); await on(page, 'outfit', [null, null]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('옷이 하나도 없으면 [코디]에서도 [＋ 새 옷], 넣으면 [옷] 칸에 보이고 새로고침해도 [옷]', async ({ page }) => {
    const { errors } = await open(page, width, height, { notes: [] }); await on(page, 'outfit', [null, null]); await expect(view(page)).toContainText('옷이 없어요'); await expect(view(page).locator('[data-lw-new]')).toBeVisible(); await expect(view(page).locator('[data-lw-look]')).toHaveCount(0);
    await view(page).locator('[data-lw-new]').click(); const sheet = page.locator('#lifeClothSheet'); await sheet.locator('[data-ls-name]').fill('가상 새 니트'); await sheet.locator('[data-ls-save]').click(); await expect(view(page).locator('[data-lw-card]')).toHaveText(/가상 새 니트/); await on(page, 'cloth', ['all', null]);
    await reload(page); await expect(view(page).locator('[data-lw-card]')).toHaveCount(1); await on(page, 'cloth', ['all', null]); await tab(page, 'outfit').click(); await expect(view(page).locator('[data-lw-new]')).toHaveCount(0); expect(errors).toEqual([]);
  });

  test('새 옷: 판을 닫는 뒤로가기의 답이 늦어도 저장된 옷은 바로 보이고, 답이 오면 주소도 [옷]', async ({ page }) => {
    const { errors } = await open(page, width, height, { notes: [] }); await on(page, 'outfit', [null, null]); await expect(view(page)).toContainText('옷이 없어요'); await view(page).locator('[data-lw-new]').click(); const sheet = page.locator('#lifeClothSheet'); await sheet.locator('[data-ls-name]').fill('가상 새 니트');
    await page.evaluate(() => { const back = history.back.bind(history); history.back = () => { window.__back = back; }; }); await sheet.locator('[data-ls-save]').click(); await expect.poll(() => page.evaluate(() => typeof window.__back)).toBe('function');
    await expect(view(page).locator('[data-lw-card]')).toHaveText(/가상 새 니트/); await on(page, 'cloth', [null, null]); await page.evaluate(() => window.__back()); await on(page, 'cloth', ['all', null]); expect(errors).toEqual([]);
  });

  test('받는 그림: 화면 아래 내 코디의 그림은 가까이 갈 때만 받는다', async ({ page }) => {
    const all = Array.from({ length: 48 }, (_, i) => cloth(U(300 + i), `가상 옷 ${i}`, [2, 3, 6, 7][i % 4], i)), set = i => [0, 1, 2, 3].map(k => [U(300 + i * 4 + k), ['knit', 'bottom', 'outer', 'shoes'][k]]);
    // 만든 지 하루가 안 된 코디라 오늘 코디 후보에는 들지 않는다
    const looks = Array.from({ length: 12 }, (_, i) => ({ ...look(U(400 + i), `가상 코디 ${i}`, set(i)), created_at: `2026-10-06T00:${10 + i}:00Z` })), pictures = { [file('body', 0)]: BODY }; for (let i = 0; i < 48; i++) { pictures[file('pic', i)] = ART; pictures[file('wear', i)] = WEAR; }
    const { s, errors } = await open(page, width, height, { notes: [...all, ...looks], pictures }), wears = () => new Set(s.sheetCalls.filter(c => c.which === 'wear').map(c => c.file_id)).size; await expect(view(page).locator('[data-lo-look="0"] .lo-flat')).toHaveAttribute('data-state', 'ready'); await page.waitForTimeout(1500);
    const first = wears(); expect(first).toBeGreaterThanOrEqual(3); expect(first).toBeLessThanOrEqual(30); const cards = view(page).locator('[data-lw-card] .lo-flat'); await expect(cards).toHaveCount(12); await expect(cards.last()).toHaveAttribute('data-state', 'loading');
    for (const c of await cards.all()) { await c.scrollIntoViewIfNeeded(); await expect(c).toHaveAttribute('data-state', 'ready'); } expect(wears()).toBe(48); expect(errors).toEqual([]);
  });
});
