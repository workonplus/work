import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, note, U, SHEET_ID, FOLDER_ID, artPng } from './helpers/wardrobe-server.mjs';

// 드라이브에서 바뀐 옷 사진이 저절로 보임(요청 4857번, 설계 docs/design/wardrobe-sheet.md '바뀐 사진'): 같은 파일의 새 내용 · 같은 이름으로 갈아 끼움 · 다른 기기가 먼저 읽음 · 앱에서 넣은 사진 지킴. 가짜 서버·가짜 그림만.
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]];
const RED = [200, 30, 30], BLUE = [30, 30, 200], box = c => artPng([[10, 10, 80, 80, c]]), id = c => `fakeFile${c.repeat(18)}`, [KNIT, SHIRT, PANTS, PHOTO, PHOTO2, SOLD] = ['K', 'S', 'P', 'F', 'G', 'D'].map(id);
const PAST = { id: 'p_past0001', name: '보낸 사유', type: 'select', options: [{ id: 'o_past0001', name: '당근', color: 6 }] };
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), card = (page, n) => view(page).locator(`[data-lw-card="${U(n)}"]`), notice = page => page.locator('.kptu-notice-text');
const cloth = (n, title, folder, sheet, extra = {}) => note(U(n), title, U(folder), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(folder), wardrobe: { sheet: { last: {}, ...sheet } } }, ...extra });
const HEAD = ['코드', '제품명', '사진'], link = file => `https://drive.google.com/file/d/${file}/view`;
const ROWS = [HEAD, ['K-01', '가상 니트', ''], ['K-02', '가상 셔츠', link(PHOTO)], ['K-03', '가상 바지', ''], ['K-04', '가상 판 니트', '']];
const pic = (file, name, v) => ({ id: file, name, time: '2026-01-01T00:00:00Z', v }); // 고친 시각은 늘 옛날 그대로(새 판을 올려도 그럴 수 있다)
const PICS = (k = 'a1', d = 'a1') => [pic(KNIT, 'K-01.png', k), pic(PANTS, 'K-03.png', 'a1'), pic(SOLD, 'K-04.png', d)];
const CLOTHES = () => [cloth(101, '가상 니트', 2, { code: 'K-01', pic: KNIT, ver: { pic: 'a1' } }), cloth(102, '가상 셔츠', 2, { code: 'K-02', photo: PHOTO, ver: { photo: 'p1' } }), cloth(103, '가상 바지', 3, { code: 'K-03', pic: PANTS, ver: { pic: 'a1' } }),
  cloth(104, '가상 판 니트', 2, { code: 'K-04', pic: SOLD, ver: { pic: 'a1' } }, { props: { [PAST.id]: 'o_past0001' } }),
  note(U(201), '가상 코디', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit: [[U(103), 'bottom'], [U(101), 'top_in']].map(([note_id, layer]) => ({ note_id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false })) } } })];
const FOLDERS = () => closet({ wardrobe: { on: true, source: { sheet: SHEET_ID, folder: FOLDER_ID, stamp: 'a5:s1' } }, life: 'wardrobe' }).map(f => [U(2), U(3)].includes(f.id) ? { ...f, props_def: [PAST] } : f);

async function open(page, width, height, { query = '&cloth=all', notes = CLOTHES() } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const pictures = { [KNIT]: box(RED), [PHOTO]: box(RED), [PANTS]: box(RED), [SOLD]: box(RED) };
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes, pictures, sheet: { stamp: 's1', rows: ROWS, pics: PICS(), links: [{ id: PHOTO, v: 'p1' }] } });
  await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); await expect(view(page).locator('[data-lw-screen]')).toBeVisible();
  const reads = () => srv.s.sheetCalls.filter(c => c.action === 'read').length, got = file => srv.s.sheetCalls.filter(c => c.action === 'picture' && c.file_id === file); await expect.poll(reads).toBe(1);
  return { ...srv, errors, pictures, reads, got };
}
// 보이는 그림 한가운데 색.
const color = img => img.evaluate(async i => { await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 9; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 9, 9); const [r, , b, a] = x.getImageData(4, 4, 1, 1).data; return a < 200 ? 'none' : r > b ? 'red' : 'blue'; }).catch(() => 'none');
const shot = box => box.locator('.diary-photo[data-state="shown"] > img:not(.img-slot-preview)').first(), is = (box, want) => expect.poll(() => color(shot(box)), { timeout: 15000 }).toBe(want);
// 작은 사본 줄은 '파일 id--지문'(photo-thumbs.js thumbKey).
const thumbOf = (s, file) => [...s.thumbs].find(([key]) => key.startsWith(`${file}--`))?.[1];
const later = (page, ms) => page.evaluate(ms => { const now = Date.now.bind(Date); Date.now = () => now() + ms; }, ms);
const back = page => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('옷장을 열어 둔 채 드라이브에서 사진을 바꾸고 돌아오면(1분에 한 번까지) 목록·한 벌·지난 옷이 새 그림, 안 바뀐 것은 그대로, 깜박임·알림 없음', async ({ page }) => {
    const { s, row, errors, pictures, reads, got } = await open(page, width, height); for (const n of [101, 102, 103]) await is(card(page, n), 'red');
    await card(page, 103).locator('.diary-photo').evaluate(e => { e.dataset.same = '1'; }); await expect.poll(() => s.thumbs.size).toBeGreaterThanOrEqual(2); const pants = got(PANTS).length;
    pictures[KNIT] = box(BLUE); pictures[PHOTO] = box(BLUE); pictures[SOLD] = box(BLUE); s.sheet = { ...s.sheet, stamp: 's2', pics: PICS('a2', 'a2'), links: [{ id: PHOTO, v: 'p2' }] }; s.picDelay = 400;
    await back(page); await page.waitForTimeout(200); expect(reads()).toBe(1); // 1분이 안 지남
    // 새 그림이 오는 동안 그림 자리가 비는 순간이 있나 장면마다 본다
    await page.evaluate(ids => { window.__empty = 0; const look = () => { for (const i of ids) { const imgs = [...document.querySelectorAll(`[data-lw-card="${i}"] .lw-pic img`)]; if (!imgs.some(x => x.complete && x.naturalWidth && getComputedStyle(x).visibility === 'visible' && +getComputedStyle(x).opacity > 0)) window.__empty++; } window.__watch = requestAnimationFrame(look); }; look(); }, [U(101), U(102), U(103)]);
    await later(page, 61000); await back(page); await is(card(page, 101), 'blue'); await is(card(page, 102), 'blue'); await page.waitForTimeout(400); expect(await page.evaluate(() => { cancelAnimationFrame(window.__watch); return window.__empty; })).toBe(0);
    await expect(card(page, 103).locator('.diary-photo')).toHaveAttribute('data-same', '1'); expect(got(PANTS).length).toBe(pants); await expect(notice(page)).toHaveCount(0);
    expect(row(U(101)).metadata.wardrobe.sheet.ver).toEqual({ pic: 'a2' }); expect(got(PHOTO).at(-1).v).toBe('p2'); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s2');
    await card(page, 101).locator('[data-lw-open]').click(); await is(detail(page).locator('[data-lw-art]'), 'blue'); await detail(page).locator('[data-lw-back]').click(); await card(page, 102).locator('[data-lw-open]').click(); await is(detail(page).locator('[data-lw-hero]'), 'blue'); await detail(page).locator('[data-lw-back]').click();
    await view(page).locator('[data-lw-past-open]').click(); await is(card(page, 104), 'blue');
    // 새로고침해도 새 그림(작은 사본도 새것), 그대로면 다시 받지 않음
    await expect.poll(() => s.thumbs.size).toBe(4); const asked = got(KNIT).length; await page.reload(); await is(card(page, 101), 'blue'); expect(got(KNIT).length).toBe(asked);
    const seen = reads(), writes = s.writes.length; await later(page, 61000); await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await expect.poll(reads).toBeGreaterThan(seen); await page.waitForTimeout(200); expect(s.writes.length).toBe(writes); expect(errors).toEqual([]);
  });

  test('코디: 내 코디 카드와 [바꿔 보기] 칸도 새 그림', async ({ page }) => {
    const { s, errors, pictures } = await open(page, width, height, { query: '&outfit=all' }), look = card(page, 201).locator('.lo-flat'), piece = look.locator(`[data-lo-g="${U(101)}"] img`);
    await look.scrollIntoViewIfNeeded(); await expect(look).toHaveAttribute('data-state', 'ready'); await expect.poll(() => color(piece)).toBe('red'); await card(page, 201).locator('[data-lw-open]').click();
    const tile = detail(page).locator(`[data-lo-slot="knit"] [data-lo-pick="${U(101)}"]`), board = detail(page).locator(`.lo-board [data-lo-g="${U(101)}"] img`); await tile.scrollIntoViewIfNeeded(); await is(tile, 'red'); await expect.poll(() => color(board)).toBe('red');
    pictures[KNIT] = box(BLUE); s.sheet = { ...s.sheet, stamp: 's2', pics: PICS('a2') }; await later(page, 61000); await back(page);
    await expect.poll(() => color(board)).toBe('blue'); await is(tile, 'blue'); await detail(page).locator('[data-lw-back]').first().click(); await expect.poll(() => color(piece)).toBe('blue'); expect(errors).toEqual([]);
  });

  test('지우고 같은 이름으로 새로 올린 사진으로 이어지고, 시트 칸이 옛 링크여도 되돌아가지 않으며, 링크를 바꾸면 그것으로', async ({ page }) => {
    const { s, row, errors, pictures } = await open(page, width, height); await is(card(page, 102), 'red'); const sheetNow = () => row(U(102)).metadata.wardrobe.sheet;
    pictures[PHOTO2] = box(BLUE); s.sheet = { ...s.sheet, stamp: 's2', links: [{ id: PHOTO, now: PHOTO2, v: 'p9' }] }; await later(page, 61000); await back(page);
    await is(card(page, 102), 'blue'); expect(sheetNow()).toMatchObject({ photo: PHOTO2, from: { photo: PHOTO }, ver: { photo: 'p9' } });
    s.sheet = { ...s.sheet, stamp: 's3', links: [{ id: PHOTO2, v: 'p9' }] }; await page.reload(); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s3'); expect(sheetNow().photo).toBe(PHOTO2); await is(card(page, 102), 'blue');
    const third = id('H'); pictures[third] = box(RED); s.sheet = { ...s.sheet, stamp: 's4', rows: ROWS.map(r => r[0] === 'K-02' ? ['K-02', '가상 셔츠', link(third)] : r) }; await later(page, 61000); await back(page);
    await is(card(page, 102), 'red'); expect([sheetNow().photo, sheetNow().from]).toEqual([third, undefined]); expect(errors).toEqual([]);
  });
});

test('다른 기기가 먼저 읽어 새 지문을 적어 둠: 옷장에 다시 들어오면 새 그림. 앱에서 넣은 사진은 드라이브 사진이 바뀌어도 그대로', async ({ page }) => {
  const mine = CLOTHES().map(n => n.id === U(102) ? { ...n, attachments: [{ drive_file_id: 'f1', file_name: 'a.png', mime_type: 'image/png', size: 70 }] } : n);
  const { s, row, errors, pictures, got } = await open(page, 412, 860, { notes: mine }); await is(card(page, 101), 'red'); await expect(card(page, 102).locator('[data-diary-photo="f1"]')).toBeVisible();
  pictures[KNIT] = box(BLUE); /* 옛 사본은 남아 있다 */ for (const [n, ver] of [[101, { pic: 'a2' }], [102, { photo: 'p2' }]]) { const m = row(U(n)).metadata; row(U(n)).metadata = { ...m, wardrobe: { ...m.wardrobe, sheet: { ...m.wardrobe.sheet, ver } } }; }
  s.sheet = { ...s.sheet, stamp: 's2', pics: PICS('a2'), links: [{ id: PHOTO, v: 'p2' }] };
  await page.evaluate(() => window.KPTURouter.go('home', { source: 'delegated' })); await page.evaluate(() => window.KPTURouter.go('wardrobe', { source: 'delegated' })); await view(page).locator('[data-lw-tab="cloth"]').click(); await is(card(page, 101), 'blue');
  await expect(card(page, 102).locator('[data-diary-photo="f1"]')).toBeVisible(); expect(got(PHOTO)).toEqual([]); expect(errors).toEqual([]);
});

test('작은 사본을 못 지우면 새 지문을 적지 않고 다음에 다시 한다 · 예전 서버 함수(지문 없음)로도 옷장은 그대로', async ({ page }) => {
  const { s, row, errors, pictures, reads } = await open(page, 412, 860); await is(card(page, 101), 'red'); await expect.poll(() => !!thumbOf(s, KNIT)).toBe(true); let bad = true;
  await page.route(u => u.pathname === '/rest/v1/app_photo_thumbs', r => (bad && r.request().method() === 'DELETE' ? r.fulfill({ status: 500, body: '{}' }) : r.fallback()));
  pictures[KNIT] = box(BLUE); s.sheet = { ...s.sheet, stamp: 's2', pics: PICS('a2') }; await later(page, 61000); await back(page); await expect.poll(reads).toBe(2); await page.waitForTimeout(300); expect(row(U(101)).metadata.wardrobe.sheet.ver).toEqual({ pic: 'a1' }); await expect(notice(page)).toHaveCount(0);
  bad = false; await later(page, 61000); await back(page); await is(card(page, 101), 'blue');
  s.sheet = { stamp: 's3', rows: ROWS, pics: PICS().map(({ v: _, ...p }) => p) }; const writes = s.writes.length; await later(page, 61000); await back(page); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s3'); expect(s.writes.length).toBe(writes); await is(card(page, 101), 'blue'); expect(errors).toEqual([]);
});

for (const [label, width, height, touch] of SIZES) test.describe(`바뀐 직후 · ${label}`, () => {
  test.use({ hasTouch: touch });

  test('구글이 아직 옛 줄인 그림을 줄 때 돌아와도 새 그림·새 사본. 서버가 확인하지 못하면 사본으로 남기지 않고 다음에 다시 받는다', async ({ page }) => {
    const { s, errors, pictures } = await open(page, width, height); for (const n of [101, 102]) await is(card(page, n), 'red'); await expect.poll(() => !!thumbOf(s, KNIT) && !!thumbOf(s, PHOTO)).toBe(true); const copies = () => [KNIT, PHOTO].map(f => thumbOf(s, f)?.image || ''), old = copies();
    s.shrunk = new Map([[KNIT, pictures[KNIT]], [PHOTO, pictures[PHOTO]]]); pictures[KNIT] = box(BLUE); pictures[PHOTO] = box(BLUE); s.unsure = true;
    s.sheet = { ...s.sheet, stamp: 's2', pics: PICS('a2'), links: [{ id: PHOTO, v: 'p2' }] }; await later(page, 61000); await back(page); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s2'); await page.waitForTimeout(600);
    for (const n of [101, 102]) await is(card(page, n), 'red'); expect(copies()).toEqual(['', '']); // 옛 그림이 왔지만 확정하지 않음
    s.unsure = false; await later(page, 61000); await back(page); for (const n of [101, 102]) await is(card(page, n), 'blue'); await expect.poll(() => copies().every(Boolean)).toBe(true); expect(copies().some((x, i) => x === old[i])).toBe(false);
    await page.reload(); for (const n of [101, 102]) await is(card(page, n), 'blue'); expect(errors).toEqual([]);
  });

  test('새 그림 받기가 실패하면 앞 그림이 남고, 다음에 돌아오면(또는 옷장을 다시 열면) 다시 받는다 — 목록·한 벌·코디', async ({ page }) => {
    const { s, errors, pictures } = await open(page, width, height); for (const n of [101, 102]) await is(card(page, n), 'red'); const kept = n => card(page, n).locator('.img-slot-preview');
    pictures[KNIT] = box(BLUE); pictures[PHOTO] = box(BLUE); s.picBad = true; s.sheet = { ...s.sheet, stamp: 's2', pics: PICS('a2'), links: [{ id: PHOTO, v: 'p2' }] }; await later(page, 61000); await back(page);
    for (const n of [101, 102]) { await expect(card(page, n).locator('.diary-photo')).toHaveAttribute('data-state', 'link'); await expect.poll(() => color(kept(n))).toBe('red'); }
    await later(page, 61000); await back(page); await page.waitForTimeout(500); for (const n of [101, 102]) await expect.poll(() => color(kept(n))).toBe('red'); // 또 실패해도 앞 그림
    await card(page, 101).locator('[data-lw-open]').click(); await expect(detail(page).locator('[data-lw-art] .diary-photo')).toHaveAttribute('data-state', 'link');
    s.picBad = false; await later(page, 61000); await back(page); await is(detail(page).locator('[data-lw-art]'), 'blue'); await detail(page).locator('[data-lw-back]').click(); for (const n of [101, 102]) await is(card(page, n), 'blue');
    s.picBad = true; pictures[KNIT] = box(RED); s.sheet = { ...s.sheet, stamp: 's3', pics: PICS('a3') }; await later(page, 61000); await back(page); await expect(card(page, 101).locator('.diary-photo')).toHaveAttribute('data-state', 'link'); s.picBad = false;
    await page.evaluate(() => window.KPTURouter.go('home', { source: 'delegated' })); await page.evaluate(() => window.KPTURouter.go('wardrobe', { source: 'delegated' })); await view(page).locator('[data-lw-tab="cloth"]').click(); await is(card(page, 101), 'red'); expect(errors).toEqual([]);
  });

  test('코디 그림을 못 받으면 앞 그림이 남고 다음에 돌아오면 새 그림', async ({ page }) => {
    const { s, errors, pictures } = await open(page, width, height, { query: '&outfit=all' }), look = card(page, 201).locator('.lo-flat'), piece = look.locator(`[data-lo-g="${U(101)}"] img`); await look.scrollIntoViewIfNeeded(); await expect(look).toHaveAttribute('data-state', 'ready'); await expect.poll(() => color(piece)).toBe('red');
    pictures[KNIT] = box(BLUE); s.picBad = true; s.sheet = { ...s.sheet, stamp: 's2', pics: PICS('a2') }; await later(page, 61000); await back(page); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s2'); await page.waitForTimeout(600); await expect.poll(() => color(piece)).toBe('red');
    s.picBad = false; await later(page, 61000); await back(page); await expect.poll(() => color(piece)).toBe('blue'); expect(errors).toEqual([]);
  });

  test('옛 파일을 안 지우고 같은 이름(확장자만 달라도)으로 또 올리면 새 파일의 그림', async ({ page }) => {
    const { s, row, errors, pictures } = await open(page, width, height), NEW = id('N'); await is(card(page, 101), 'red'); pictures[NEW] = box(BLUE);
    s.sheet = { ...s.sheet, stamp: 's2', pics: [...PICS(), { ...pic(NEW, 'K-01.jpg', 'n1'), at: '2026-12-19T00:00:00Z' }] }; await later(page, 61000); await back(page); await is(card(page, 101), 'blue'); expect(row(U(101)).metadata.wardrobe.sheet.pic).toBe(NEW); expect(errors).toEqual([]);
  });

  test('서로 다른 옷의 사진 이름이 같아도 제 사진 그대로, 잘못 끼워진 옷은 다음 확인 때 시트 링크의 사진으로 되돌아온다', async ({ page }) => {
    const notes = CLOTHES().map(n => n.id === U(102) ? cloth(102, '가상 셔츠', 2, { code: 'K-02', photo: PHOTO2, from: { photo: PHOTO }, ver: { photo: 'p9' } }) : n.id === U(103) ? cloth(103, '가상 바지', 3, { code: 'K-03', photo: PHOTO2, ver: { photo: 'p9' } }) : n);
    const { s, row, errors, pictures } = await open(page, width, height, { notes }); pictures[PHOTO2] = box(BLUE); const of = n => row(U(n)).metadata.wardrobe.sheet;
    s.sheet = { stamp: 's2', rows: ROWS.map(r => r[0] === 'K-03' ? ['K-03', '가상 바지', link(PHOTO2)] : r), pics: [pic(KNIT, 'K-01.png', 'a1'), pic(SOLD, 'K-04.png', 'a1')], links: [{ id: PHOTO, v: 'p1' }, { id: PHOTO2, v: 'p9' }] }; await later(page, 61000); await back(page);
    await is(card(page, 102), 'red'); await expect.poll(() => [of(102).photo, of(102).from, of(103).photo]).toEqual([PHOTO, undefined, PHOTO2]); expect(errors).toEqual([]);
  });
});
