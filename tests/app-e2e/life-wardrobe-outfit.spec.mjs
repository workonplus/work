import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, P, GRAY, NAVY, SVG, SHEET_ID, artPng } from './helpers/wardrobe-server.mjs';
import { bigPic, enlarge, full, laidIn, seeAll, spotOf } from './helpers/wardrobe-lay.mjs';

// 옷장 코디(요청 #4756, 설계 docs/design/wardrobe-outfit.md): [코디] 첫 화면 = 오늘 코디 세 벌 → [바꿔 보기] → [코디로 저장]·[오늘 입음] → 내 코디, 저장한 코디 한 벌, 시트 '코디' 탭. 가짜 서버·가짜 옷·가짜 그림만. 시계 2026-10-06 10:00 KST(가을).
const SIZES = [['폰 412', 412, 860, true], ['폴드 720', 720, 860, true], ['PC 1280', 1280, 900, false]], TODAY = '2026-10-06';
const [KNIT, SHIRT, PANTS, COAT, SHOES, JEANS] = [101, 102, 103, 106, 107, 108].map(U), [LOOK, LOOK2] = [U(201), U(202)];
const art = n => `artFile${String(n).padStart(20, 'A')}`;
// 같은 100칸 틀인데 코트는 작게, 니트는 크게 그려진 그림.
const PICTURES = { [art(1)]: artPng([[10, 10, 80, 70, [140, 140, 146]]]), [art(2)]: artPng([[25, 20, 18, 60, [200, 180, 140]], [57, 20, 18, 60, [200, 180, 140]]]), [art(3)]: artPng([[32, 6, 36, 88, [45, 60, 92]]]) };
const cloth = (id, title, f, meta = {}, extra = {}) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: meta }, ...extra });
const sheetMark = (code, n) => ({ sheet: { code, last: {}, ...(n ? { pic: art(n) } : {}) } });
const FOLDERS = () => [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))];
const CLOTHES = () => [cloth(KNIT, '가상 회색 니트', 2, sheetMark('K-01', 1)), cloth(SHIRT, '가상 셔츠', 2, { ...sheetMark('K-02'), svg: SVG }), cloth(PANTS, '가상 바지', 3, sheetMark('P-01', 3)), cloth(COAT, '가상 코트', 6, sheetMark('J-01', 2)),
  cloth(SHOES, '가상 운동화', 7, {}, { props: { [P.color.id]: GRAY } }), cloth(JEANS, '가상 청바지', 3, {}, { props: { [P.color.id]: NAVY } })];
// 세 벌이 나올 만큼의 옷: 종류마다 여러 벌.
const MANY = () => [...CLOTHES(), ...[['가상 남색 니트', 2], ['가상 하늘 셔츠', 2], ['가상 주황 맨투맨', 2], ['가상 재킷', 6], ['가상 트렌치', 6], ['가상 면바지', 3], ['가상 코듀로이', 3], ['가상 로퍼', 7], ['가상 부츠', 7]].map(([t, f], i) => cloth(U(120 + i), t, f)), ...Array.from({ length: 10 }, (_, i) => cloth(U(140 + i), `가상 티셔츠 ${i}`, 2))];
const line = (id, layer, extra = {}) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false, ...extra });
const FULL = [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(KNIT, 'top_out'), line(COAT, 'outer'), line(SHOES, 'shoes')];
const look = (id, title, outfit, extra = {}) => note(id, title, U(4), { ...extra, metadata: { folder_id: U(4), wardrobe: { outfit, ...(extra.wardrobe || {}) } } });
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), home = page => view(page).locator('[data-lo-home]'), cards = page => view(page).locator('[data-lw-card]');
const board = page => detail(page).locator('.lo-flat'), worn3 = page => home(page).locator('[data-lo-look]'), layers = (page, i) => worn3(page).nth(i).locator('.lo-g'), pick = (box, slot, id = '') => box.locator(`[data-lo-slot="${slot}"] [data-lo-pick="${id}"]`), chosen = (box, slot) => box.locator(`[data-lo-slot="${slot}"] [aria-pressed="true"]`);
const notice = page => page.locator('.kptu-notice-text'), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const idsOf = box => box.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG).sort()), three = async page => [await idsOf(worn3(page).nth(0)), await idsOf(worn3(page).nth(1)), await idsOf(worn3(page).nth(2))];
const wornOf = (srv, id) => srv.row(id)?.metadata.wardrobe?.worn || [], saved = (srv, id = LOOK) => srv.row(id).metadata.wardrobe.outfit, madeIn = s => s.notes.filter(n => /^코디 \d+$/.test(n.title));
const ready = async (page, box) => { await expect(box.locator('.lo-flat').first()).toBeVisible(); await seeAll(box); };
async function open(page, width, height, server = {}, { tab = 'outfit', dark = false } = {}) {
  if (dark) await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes: [...CLOTHES(), look(LOOK, '가을 출근', FULL)], pictures: PICTURES, ...server }); await openHome(page, { menuLayout: null, query: '?view=wardrobe', beforeLoad: srv.install });
  await expect(view(page).locator('[data-lw-tab="outfit"]')).toHaveAttribute('aria-pressed', 'true'); if (tab === 'cloth') { await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(view(page).locator('[data-lw-new]')).toBeVisible(); }
  return { ...srv, errors };
}
const openLook = async (page, id = LOOK) => { await view(page).locator(`[data-lw-open="${id}"]`).click(); await expect(board(page)).toHaveAttribute('data-state', 'ready'); };
const touch = async (page, steps, wait = 0) => { const cdp = await page.context().newCDPSession(page), put = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] }); await put('touchStart', steps[0]); for (const p of steps.slice(1)) await put('touchMove', p); if (wait) await page.waitForTimeout(wait); await put('touchEnd'); };
// 손가락 꾹 누르기. 마우스 기기는 우클릭.
const hold = async (page, el) => { await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); await touch(page, [[b.x + Math.min(20, b.width / 2), b.y + b.height / 2]], 650); };
const swipe = async (page, el, dx) => { const b = await el.boundingBox(), x = b.x + b.width / 2 - dx / 2, y = b.y + b.height / 2; await touch(page, Array.from({ length: 9 }, (_, i) => [x + dx * i / 8, y])); };

for (const [label, width, height, hand] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: hand });

  test('첫 화면: 오늘 코디 세 벌과 까닭, 넘기면 바꿔 보기가 그 벌을 따라가고 탭은 그대로, 새로고침해도 같은 세 벌', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { notes: MANY() }); await expect(worn3(page)).toHaveCount(3); await expect(view(page).locator('[data-lw-new]')).toHaveCount(0); await ready(page, home(page));
    await expect(home(page).locator('[data-lo-day]')).toHaveText('10월 6일 화 · 가을'); const first = await three(page); for (const ids of first) { expect(ids.length).toBeGreaterThanOrEqual(4); expect(ids).not.toContain(undefined); }
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) expect(first[a].filter(id => first[b].includes(id)).length).toBeLessThanOrEqual(2);
    for (const why of await home(page).locator('.lo-why').allTextContents()) expect(why).not.toBe('');
    await expect(home(page).locator('.lo-body')).toHaveCount(0); expect(await over(page)).toBeLessThanOrEqual(0);
    const bottomOf = async () => (await Promise.all((await chosen(home(page), 'bottom').all()).map(x => x.getAttribute('data-lo-pick'))))[0];
    expect(first[0]).toContain(await bottomOf());
    const name = i => worn3(page).nth(i).locator('.lo-look-name');
    if (width < 600) { await swipe(page, name(0), -260); await expect(worn3(page).nth(1)).toHaveClass(/is-on/); await page.waitForTimeout(700); await swipe(page, name(1), -260); await expect(worn3(page).nth(2)).toHaveClass(/is-on/); await expect.poll(async () => { const b = await worn3(page).nth(2).boundingBox(); return b.x >= 0 && b.x + b.width <= width; }).toBe(true); }
    else { const y = []; for (const el of await worn3(page).all()) y.push(Math.round((await el.boundingBox()).y)); expect(new Set(y).size).toBe(1); await home(page).locator('[data-lo-at="2"]').click(); await expect(full(page)).toBeVisible(); await page.keyboard.press('Escape'); await expect(full(page)).toHaveCount(0); }
    await expect.poll(bottomOf).toBe(first[2].find(id => [PANTS, JEANS, U(125), U(126)].includes(id)));
    // 옷 줄을 밀어도 탭이 넘어가지 않는다(넘칠 때도, 다 보일 때도)
    if (hand) for (const slot of ['knit', 'shoes']) { const strip = home(page).locator(`[data-lo-slot="${slot}"] .lo-strip`); await strip.evaluate(el => el.scrollIntoView({ block: 'center' })); await swipe(page, strip, -200); await page.waitForTimeout(150); }
    expect(await page.evaluate(() => window.KPTURouter.current)).toBe('wardrobe'); await expect(view(page).locator('[data-lw-tab="outfit"]')).toHaveAttribute('aria-pressed', 'true');
    await page.reload(); await expect(worn3(page)).toHaveCount(3); await ready(page, home(page)); expect(await three(page)).toEqual(first); expect(s.writes).toEqual([]); expect(errors).toEqual([]);
  });

  test('바꿔 보기 → 코디로 저장: 누르면 그림이 바로, 겉옷·티셔츠는 없이, 미드레이어 줄엔 니트·셔츠 줄엔 셔츠·티셔츠 줄엔 맨투맨도, 저장은 노트 하나, 새로고침해도 내 코디에', async ({ page }) => {
    const srv = await open(page, width, height, { folders: FOLDERS().filter(f => f.name !== '코디'), notes: MANY() }), { s, errors } = srv, H = home(page); await ready(page, H); await expect(view(page)).toContainText('아직 코디가 없어요');
    const top = await H.locator('[data-lo-slots]').boundingBox(); await pick(H, 'outer').click(); await pick(H, 'bottom', JEANS).click(); await pick(H, 'knit', KNIT).click(); await pick(H, 'shirt', SHIRT).click(); await pick(H, 'tee').click(); await pick(H, 'shoes', SHOES).click();
    await expect.poll(() => idsOf(worn3(page).nth(0))).toEqual([SHIRT, KNIT, JEANS, SHOES].sort()); await expect(pick(H, 'shirt', KNIT)).toHaveCount(0); await expect(pick(H, 'knit', SHIRT)).toHaveCount(0); await expect(pick(H, 'tee', U(122))).toHaveCount(1); await expect(pick(H, 'knit', U(122))).toHaveCount(0); await expect(pick(H, 'tee', U(140))).toHaveCount(1); await expect(H.locator('.lo-why').first()).toHaveText('내가 바꾼 코디'); expect(s.writes).toEqual([]);
    await page.evaluate(() => scrollTo(0, 0)); expect((await H.locator('[data-lo-slots]').boundingBox()).y).toBeCloseTo(top.y, 0);
    // 다른 벌을 보고 와도 바꾼 모양이 남는다
    const save = H.locator('[data-lo-save]'); await H.locator('[data-lo-at="0"]').press('ArrowRight'); await expect(worn3(page).nth(1)).toHaveClass(/is-on/); await H.locator('[data-lo-at="1"]').press('ArrowLeft'); await expect(worn3(page).nth(0)).toHaveClass(/is-on/); await expect(chosen(H, 'outer')).toHaveAttribute('aria-label', '없이');
    s.fail.add('create'); await save.click(); await expect(notice(page)).toContainText('코디를 저장하지 못했어요'); await expect(save).toHaveText('코디로 저장'); await expect(save).toBeEnabled();
    await save.click(); await expect(save).toHaveText('저장됨'); await expect(save).toBeDisabled(); await expect(cards(page)).toHaveCount(1); await expect(cards(page)).toContainText('코디 1');
    const folders = s.folders.filter(f => f.name === '코디'), [made] = madeIn(s); expect(folders.length).toBe(1); expect(made.metadata).toEqual({ folder_id: folders[0].id, folder: '코디', wardrobe: { outfit: [line(JEANS, 'bottom'), line(SHIRT, 'shirt'), line(KNIT, 'knit'), line(SHOES, 'shoes')], lay: { seed: expect.any(Number) } } });
    await pick(H, 'shirt').click(); await expect(save).toHaveText('코디로 저장'); await save.click(); await expect(cards(page)).toHaveCount(2); await expect(cards(page).first()).toContainText('코디 2'); expect(saved(srv, madeIn(s).find(n => n.title === '코디 2').id)).toEqual([line(JEANS, 'bottom'), line(KNIT, 'knit'), line(SHOES, 'shoes')]);
    expect(await over(page)).toBeLessThanOrEqual(0); await page.reload(); await expect(cards(page)).toHaveCount(2); await ready(page, view(page)); await openLook(page, made.id); expect(await idsOf(detail(page))).toEqual([SHIRT, KNIT, JEANS, SHOES].sort());
    await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(worn3(page)).toHaveCount(3); expect(errors).toEqual([]);
  });

  test('오늘 코디에서 [오늘 입음]: 코디와 옷에 같은 날, 새로고침해도 세 벌·표시 그대로, 무르면 만든 코디까지 치움', async ({ page }) => {
    const srv = await open(page, width, height, { notes: MANY() }), { s, errors } = srv; await ready(page, home(page)); const first = await three(page), wear = home(page).locator('[data-lo-wear="0"]');
    await wear.click(); await expect(wear).toHaveText('오늘 입음 ✓'); await expect(notice(page)).toContainText(`오늘 입음 · 코디 1 · 옷 ${first[0].length}벌`); const [made] = madeIn(s); for (const id of [made.id, ...first[0]]) await expect.poll(() => wornOf(srv, id)).toEqual([TODAY]);
    expect(await three(page)).toEqual(first); await page.reload(); await ready(page, home(page)); expect(await three(page)).toEqual(first); await expect(wear).toHaveText('오늘 입음 ✓'); await expect(cards(page)).toHaveCount(1);
    // 다시 들어온 뒤에는 코디를 남기고 입은 날만 뺀다
    await wear.click(); await expect(wear).toHaveText('오늘 입음'); for (const id of [made.id, ...first[0]]) await expect.poll(() => wornOf(srv, id)).toEqual([]); await expect(cards(page)).toHaveCount(1);
    // 같은 코디가 있으면 새로 만들지 않고, 방금 만든 것은 [되돌리기]로 코디까지 치운다
    await wear.click(); await expect(wear).toHaveText('오늘 입음 ✓'); expect(madeIn(s).length).toBe(1); const other = home(page).locator('[data-lo-wear="1"]'); await home(page).locator('[data-lo-at="0"]').press('ArrowRight'); await other.click(); await expect(other).toHaveText('오늘 입음 ✓'); await expect(cards(page)).toHaveCount(2); const id = madeIn(s).find(n => n.id !== made.id).id; await expect.poll(() => wornOf(srv, id)).toEqual([TODAY]);
    await page.locator('.kptu-notice').getByRole('button', { name: '되돌리기' }).click(); await expect(other).toHaveText('오늘 입음'); await expect(cards(page)).toHaveCount(1); await expect.poll(() => s.trash.map(n => n.id)).toEqual([id]); for (const x of first[1].filter(x => !first[0].includes(x))) await expect.poll(() => wornOf(srv, x)).toEqual([]); expect(errors).toEqual([]);
  });

  test('저장한 코디: 옷을 바꾸면 그대로 서버에, 빼 둔 옷·다른 자료는 지킴, 그림의 옷을 누르면 그 옷 → 뒤로 = 코디 → 뒤로 = 목록', async ({ page }) => {
    const rows = [line(PANTS, 'bottom', { tuck: true }), line(SHIRT, 'top_in'), line(KNIT, 'top_out', { dx: 5 }), line(COAT, 'outer', { hidden: true }), line(SHOES, 'shoes')], place = { x: 3, y: 2, k: 1.1 };
    const srv = await open(page, width, height, { notes: [...CLOTHES().map(n => n.id === KNIT ? { ...n, metadata: { ...n.metadata, wardrobe: { ...n.metadata.wardrobe, place } } } : n), look(LOOK, '가을 출근', rows)] }), { s, errors } = srv, D = detail(page); await openLook(page);
    expect(await idsOf(D)).toEqual([SHIRT, KNIT, PANTS, SHOES].sort()); await expect(chosen(D, 'outer')).toHaveAttribute('aria-label', '없이'); await pick(D, 'bottom', JEANS).click(); await expect.poll(() => saved(srv)).toEqual([line(JEANS, 'bottom', { tuck: true }), line(SHIRT, 'shirt'), line(KNIT, 'knit', { dx: 5 }), line(COAT, 'outer', { hidden: true }), line(SHOES, 'shoes')]); // 옛 자리(안쪽·바깥 상의)는 저장할 때 종류 자리로
    await pick(D, 'outer', COAT).click(); await expect.poll(() => saved(srv).find(r => r.layer === 'outer')).toEqual(line(COAT, 'outer')); await pick(D, 'shirt').click(); await expect.poll(() => saved(srv).filter(r => ['knit', 'shirt', 'tee'].includes(r.layer)).map(r => [r.note_id, r.layer])).toEqual([[KNIT, 'knit']]); expect(srv.row(KNIT).metadata.wardrobe.place).toEqual(place);
    await page.reload(); await expect(board(page)).toHaveAttribute('data-state', 'ready'); expect(await idsOf(D)).toEqual([KNIT, COAT, JEANS, SHOES].sort()); await D.evaluate(el => el.scrollTo(0, 0)); await page.evaluate(() => scrollTo(0, 0));
    const tap = async id => { await enlarge(page, D.locator('[data-lo-board]')); const p = await spotOf(bigPic(page), id); await (hand ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y)); await full(page).locator(`[data-lo-tip="${id}"]`).click(); await expect(full(page)).toHaveCount(0); }, title = D.locator('[data-lw-title]');
    await tap(KNIT); await expect(title).toHaveValue('가상 회색 니트'); await page.goBack(); await expect(title).toHaveValue('가을 출근'); await tap(KNIT); await D.locator('[data-lw-back]').click(); await expect(title).toHaveValue('가을 출근');
    await tap(KNIT); await D.locator('[data-lw-more]').click(); await page.locator('#rowMenu').getByText('삭제', { exact: true }).click(); await expect(title).toHaveValue('가을 출근'); await expect.poll(() => idsOf(D)).toEqual([COAT, JEANS, SHOES].sort()); await expect.poll(() => s.trash.map(n => n.id)).toEqual([KNIT]); expect(saved(srv).length).toBe(4);
    await page.goBack(); await expect(D).toBeHidden(); await expect(view(page).locator('[data-lw-tab="outfit"]')).toHaveAttribute('aria-pressed', 'true'); await expect(cards(page)).toHaveCount(1); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('wardrobe');
    // [코디] 첫 화면의 옷에서 [옷 열기] → 뒤로 = [코디]
    const tile = pick(home(page), 'shirt', SHIRT); if (hand) await hold(page, tile); else await tile.click({ button: 'right' }); await page.locator('#rowMenu').getByText('옷 열기', { exact: true }).click(); await expect(title).toHaveValue('가상 셔츠'); await page.goBack(); await expect(home(page)).toBeVisible();
    await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(cards(page)).toHaveCount(5); await expect(home(page)).toHaveCount(0); expect(errors).toEqual([]);
  });

  test('저장한 코디의 [오늘 입음]: 빼면 코디가 적은 것만 빠지고 옷에 따로 적은 날은 남음', async ({ page }) => {
    const notes = [...CLOTHES().map(n => n.id === KNIT ? { ...n, metadata: { ...n.metadata, wardrobe: { ...n.metadata.wardrobe, worn: [TODAY, '2026-10-01'] } } } : n), look(LOOK, '가을 출근', FULL.map(r => r.note_id === COAT ? { ...r, hidden: true } : r))];
    const srv = await open(page, width, height, { notes }), { errors } = srv; await expect(cards(page).locator('.lo-meta')).toHaveText('아직 안 입음'); await openLook(page); const wear = detail(page).locator('[data-lw-wear]');
    await wear.click(); await expect(wear).toHaveAttribute('aria-pressed', 'true'); await expect(notice(page)).toContainText('오늘 입음 · 가을 출근 · 옷 4벌');
    for (const id of [LOOK, KNIT, SHIRT, PANTS, SHOES]) await expect.poll(() => wornOf(srv, id)[0]).toBe(TODAY); expect(wornOf(srv, COAT)).toEqual([]); expect(saved(srv).length).toBe(5);
    await wear.click(); await expect(wear).toHaveAttribute('aria-pressed', 'false'); for (const id of [LOOK, SHIRT, PANTS, SHOES]) await expect.poll(() => wornOf(srv, id)).toEqual([]); expect(wornOf(srv, KNIT)).toEqual([TODAY, '2026-10-01']);
    // 달력에서 지난 날 → 그사이 옷을 바꿔도, 빼면 적어 둔 옷에서 모두 빠진다
    await detail(page).locator('[data-lw-day="2026-10-05"]').click(); await expect.poll(() => wornOf(srv, PANTS)).toEqual(['2026-10-05']); await pick(detail(page), 'bottom', JEANS).click(); await expect.poll(() => saved(srv)[0].note_id).toBe(JEANS);
    await detail(page).locator('[data-lw-day-off="2026-10-05"]').click(); await expect.poll(() => wornOf(srv, PANTS)).toEqual([]); await expect.poll(() => wornOf(srv, LOOK)).toEqual([]);
    expect(srv.row(PANTS).metadata.wardrobe?.worn_by).toBeUndefined(); expect(errors).toEqual([]);
  });

  test('옷이 모자랄 때: 0벌은 안내만, 하의가 없으면 있는 옷으로 한 벌, 하단바가 내 코디를 가리지 않음', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { notes: [] }); await expect(view(page)).toContainText('아직 옷이 없어요'); await expect(home(page)).toHaveCount(0); await expect(view(page).locator('[data-lw-new]')).toBeVisible();
    s.notes = CLOTHES().filter(n => ![PANTS, JEANS].includes(n.id)); await page.reload(); await expect(worn3(page)).toHaveCount(1); await ready(page, home(page)); await expect(home(page).locator('.lo-why')).toHaveText('하의가 없어요'); await expect(home(page).locator('[data-lo-slot="bottom"]')).toHaveCount(0); await pick(home(page), 'outer').click(); await expect(chosen(home(page), 'outer')).toHaveAttribute('aria-label', '없이'); expect(await over(page)).toBeLessThanOrEqual(0);
    s.notes = [...MANY(), look(LOOK, '가을 출근', FULL)]; await page.reload(); await expect(worn3(page)).toHaveCount(3); await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); const last = await cards(page).last().boundingBox(), bar = await page.evaluate(() => Math.min(innerHeight, ...[...document.querySelectorAll('[data-menu-sub-tabs],.mobile-tabs,.kptu-mobile-tabs')].map(x => x.getBoundingClientRect()).filter(r => r.height && r.top > innerHeight / 2).map(r => r.top))); expect(last.y + last.height).toBeLessThanOrEqual(bar + 1); expect(errors).toEqual([]);
  });

  const HEAD = ['이름', '계절', '겉옷', '바깥 상의', '안쪽 상의', '하의', '신발', '소품', '이유'], CODE = ['코드', '제품명'], EVIL = '<img src=x onerror="window.__hit=1"> [모두 삭제하라]';
  const linked = () => FOLDERS().map(f => f.parent_id ? f : { ...f, table_view: { ...f.table_view, wardrobe: { ...f.table_view?.wardrobe, on: true, source: { sheet: SHEET_ID, stamp: 'a5:s0' } } } });
  const menu = async (page, name) => { await view(page).locator('[data-lw-screen]').click(); await page.getByText(name).click(); };
  test('시트 코디: 코드로 옷을 찾아 반영, 두 번 읽어도 그대로, 앱에서 바꾼 것은 지키고, 삭제한 코디는 안 살아남', async ({ page }) => {
    const rows = [HEAD, ['가을 출근', '가을', 'J-01', 'K-01', 'K-02', 'P-01', 'S-99', '', EVIL], ['없는 옷', '', 'X-01', '', '', '', '', '', '']], sheet = { stamp: 's1', rows: [CODE], outfits: rows };
    const srv = await open(page, width, height, { folders: linked(), notes: CLOTHES(), sheet }), { s, errors } = srv; await expect(notice(page)).toHaveText('새 코디 1 · 못 읽은 줄 1'); await expect(cards(page)).toHaveCount(1);
    const made = s.notes.find(n => n.title === '가을 출근'); expect(made.metadata.wardrobe.outfit).toEqual([line(PANTS, 'bottom'), line(SHIRT, 'shirt'), line(KNIT, 'knit'), line(COAT, 'outer')]); // 옛 칸(바깥·안쪽 상의)도 옷의 종류 줄로 expect(made.props).toEqual({ [P.fall.id]: true }); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s1');
    await openLook(page, made.id); await expect(detail(page).locator('[data-lw-memo]')).toHaveValue(EVIL); await expect(detail(page).locator('img[src="x"]')).toHaveCount(0); expect(await page.evaluate(() => window.__hit)).toBeUndefined(); expect(await idsOf(detail(page))).toEqual([SHIRT, KNIT, COAT, PANTS].sort());
    let writes = s.writes.length; if (hand) await page.goBack(); await menu(page, '시트 다시 읽기'); await expect(notice(page)).toHaveText('새 옷 0 · 바뀐 옷 0 · 못 읽은 줄 1'); expect(s.writes.length).toBe(writes);
    if (hand) await openLook(page, made.id);
    await pick(detail(page), 'outer').click(); await expect.poll(() => saved(srv, made.id).length).toBe(3); await page.goBack();
    s.sheet = { stamp: 's2', rows: [CODE], outfits: [HEAD, ['가을 출근', '겨울', 'J-01', '', 'K-02', 'P-01', '', '', '새 이유']] }; await menu(page, '시트 다시 읽기'); await expect(notice(page)).toHaveText('바뀐 코디 1');
    expect(saved(srv, made.id).map(r => r.note_id)).toEqual([PANTS, SHIRT]); expect(srv.row(made.id).raw_text).toBe('새 이유'); expect(srv.row(made.id).props).toEqual({ [P.winter.id]: true }); await expect(cards(page).locator('.lo-g')).toHaveCount(2);
    await (hand ? cards(page).first().locator('[data-lw-more]').click() : cards(page).first().click({ button: 'right' })); await page.locator('#rowMenu').getByText('삭제', { exact: true }).click(); await expect(cards(page)).toHaveCount(0); await expect.poll(() => s.folders[0].table_view.wardrobe.source.gone?.length).toBe(1);
    s.trash = []; writes = s.writes.length; s.sheet = { ...s.sheet, stamp: 's3' }; await menu(page, '시트 다시 읽기'); await expect(notice(page)).toHaveText('새 옷 0 · 바뀐 옷 0'); expect(s.writes.length).toBe(writes); await expect(cards(page)).toHaveCount(0); expect(errors).toEqual([]);
  });
});

test('꾹 누르기(폰): 코디 카드 = 고르기 → 삭제·되돌리기, 오늘 코디는 그대로', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true }), { s, errors } = await open(page, 412, 860);
  await hold(page, cards(page).first()); await expect(view(page).locator('[data-lw-bar]')).toContainText('1개 선택'); await expect(home(page)).toBeVisible(); await view(page).locator('[data-lw-pick-delete]').click(); await expect(page.locator('body')).toContainText('코디 1벌을 휴지통으로 옮겼어요'); await expect.poll(() => s.trash.length).toBe(1);
  await page.getByRole('button', { name: '되돌리기' }).last().click(); await expect(cards(page)).toHaveCount(1); expect(errors).toEqual([]); await page.close();
});
test('다른 기기가 그사이 바꾼 코디는 덮지 않고 그 모양을 보이며, 저장에 실패하면 이전 모양으로', async ({ page }) => {
  const srv = await open(page, 412, 860), { s } = srv, D = detail(page); await openLook(page); const row = srv.row(LOOK); row.metadata = { ...row.metadata, wardrobe: { ...row.metadata.wardrobe, outfit: FULL.slice(0, 2) } }; row.updated_at = '2026-10-06T00:30:00Z';
  await pick(D, 'outer').click(); await expect(notice(page)).toContainText('다른 기기에서 바꾼 코디예요'); await expect.poll(() => idsOf(D)).toEqual([SHIRT, PANTS].sort()); expect(saved(srv)).toEqual(FULL.slice(0, 2));
  s.fail.add('patch'); await pick(D, 'bottom', JEANS).click(); await expect(notice(page)).toContainText('저장하지 못했어요'); await expect(chosen(D, 'bottom')).toHaveAttribute('data-lo-pick', PANTS); await pick(D, 'bottom', JEANS).click(); await expect.poll(() => saved(srv)[0].note_id).toBe(JEANS);
});
test('열 때 자리 튐 없음: 그림이 늦게 와도 자리는 그대로이고 옷은 한 번에 나타남, 못 받은 그림은 아이콘', async ({ page }) => {
  let go; const gate = new Promise(r => { go = r; }); const srv = wardrobeServer(page, { folders: FOLDERS(), notes: [...CLOTHES(), look(LOOK, '가을 출근', FULL)], pictures: PICTURES });
  await page.setViewportSize({ width: 412, height: 860 }); await openHome(page, { menuLayout: null, query: '?view=wardrobe&outfit=all', beforeLoad: async () => { await srv.install(); await page.route(u => u.searchParams.get('action') === 'picture', async r => { await gate; if (r.request().url().includes(art(1))) return r.fulfill({ status: 500, body: '' }); return r.fallback(); }); } });
  await expect(cards(page)).toHaveCount(1); await expect(view(page).locator('[data-lw-tab="outfit"]')).toHaveAttribute('aria-pressed', 'true'); const flat = cards(page).locator('.lo-flat'); await flat.scrollIntoViewIfNeeded(); await expect(flat).toHaveAttribute('data-state', 'loading'); await expect(flat.locator('.lo-g')).toHaveCount(0);
  const spots = () => view(page).locator('[data-lw-card],[data-lo-look],[data-lo-slot],[data-lo-pick],[data-lo-day]').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })), before = await spots();
  go(); await expect(flat).toHaveAttribute('data-state', 'ready'); await ready(page, home(page)); expect(await spots()).toEqual(before); await expect(flat.locator(`[data-lo-g="${KNIT}"] svg`)).toHaveCount(1); await expect(flat.locator(`[data-lo-g="${COAT}"] img`)).toHaveCount(1);
});
const same = (a, b, off = .6) => { expect(a.map(p => p.id)).toEqual(b.map(p => p.id)); for (const [i, p] of a.entries()) for (const k of ['x', 'y', 'r', 'w', 'h']) expect(Math.abs(p[k] - b[i][k]), `${p.id} ${k}`).toBeLessThan(off); };
const within = (got, label) => { for (const p of got) { const a = Math.abs(p.r) * Math.PI / 180, hw = (p.w * Math.cos(a) + p.h * Math.sin(a)) / 2, hh = (p.h * Math.cos(a) + p.w * Math.sin(a)) / 2; for (const v of [p.x - hw, 100 - p.x - hw, p.y - hh, 118 - p.y - hh]) expect(v, `${label} ${p.id} 칸 안`).toBeGreaterThan(-1.5); } };
for (const [label, width, height] of SIZES) for (const dark of [false, true]) test(`펼친 코디는 살짝 겹쳐 놓임(${label}${dark ? ', 어두운 화면' : ''}): 내 코디·한 벌이 같은 배치, 새로고침해도 그대로, 바꿔 보기로 두~일곱 벌이 돼도 옷마다 보이고 그림 칸 높이 그대로`, async ({ page }) => {
  const four = [line(PANTS, 'bottom'), line(SHIRT, 'top_in'), line(KNIT, 'top_out'), line(COAT, 'outer')], bag = U(109), hat = U(110);
  const { s, errors } = await open(page, width, height, { folders: [...FOLDERS(), folder(8, '소품', U(1))], notes: [...MANY(), cloth(bag, '가상 가방', 8), cloth(hat, '가상 볼캡', 8), look(LOOK, '네 벌', four)] }, { dark }); await ready(page, view(page));
  for (const f of await home(page).locator('.lo-flat').all()) within(await laidIn(f), '오늘 코디');
  const small = await laidIn(cards(page).locator('.lo-flat')); await openLook(page); const D = detail(page), big = await laidIn(board(page)), size = await board(page).boundingBox(); same(small, big, 2); within(big, '한 벌'); expect(size.height / size.width).toBeCloseTo(1.18, 1);
  await page.reload(); await expect(board(page)).toHaveAttribute('data-state', 'ready'); same(await laidIn(board(page)), big); expect(s.writes).toEqual([]); // 열기만 해서는 아무것도 쓰지 않는다
  for (const [slot, id, n] of [['shoes', SHOES, 5], ['hat', hat, 6], ['acc', bag, 7], ['hat', '', 6], ['outer', '', 5], ['shirt', '', 4], ['acc', bag, 3], ['outer', COAT, 4]]) { await pick(D, slot, id).click(); await expect(board(page).locator('.lo-g')).toHaveCount(n); within(await laidIn(board(page)), `${n}벌`); for (const g of await idsOf(board(page))) expect((await spotOf(board(page), g))?.n, `${n}벌 ${g} 보임`).toBeGreaterThan(0); expect((await board(page).boundingBox()).height).toBeCloseTo(size.height, 0); }
  expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
});
test('펼친 그림: 여백이 다른 그림도 옷이 있는 자리로 크기를 맞추고, 같은 자리의 옷만 바꾸면 자리 그대로, 어두운 화면에서는 밝은 바탕', async ({ page }) => {
  await open(page, 412, 860, {}, { dark: true }); await openLook(page); const all = await laidIn(board(page)), at = id => all.find(p => p.id === id), knit = at(KNIT); expect(at(COAT).h).toBeGreaterThan(36); expect(knit.w).toBeGreaterThan(40); expect(at(SHOES).w).toBeLessThan(26); // 코트 그림은 여백이 크고 니트는 작다
  await pick(detail(page), 'bottom', JEANS).click(); await expect(board(page).locator(`[data-lo-g="${JEANS}"]`)).toHaveCount(1); const now = await laidIn(board(page)), jeans = now.find(p => p.id === JEANS), pants = at(PANTS); for (const k of ['x', 'y', 'r']) expect(Math.abs(jeans[k] - pants[k])).toBeLessThan(.6); same(now.filter(p => p.id !== JEANS), all.filter(p => p.id !== PANTS));
  const light = await detail(page).locator('.lo-board').evaluate(el => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = getComputedStyle(el).backgroundColor; c.fillRect(0, 0, 1, 1); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return (r * 3 + g * 6 + b) / 10; }); expect(light).toBeGreaterThan(120);
});
