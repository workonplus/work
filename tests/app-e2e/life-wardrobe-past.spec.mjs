import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { wardrobeServer, closet, clothes, note, DEF, U, P, GRAY, SHEET_ID } from './helpers/wardrobe-server.mjs';

// 지난 옷(요청 4851번, 사용자 2026-12-20, 설계 docs/design/wardrobe.md 12절): 팔았거나 준 옷 보관함 — 보내기·되돌리기·값 고치기, 옷 목록·종류 칩·코디에서 빠짐, 저장된 코디의 표시,
// 시트 '처분' 열로 세 벌이 들어오는 흐름, 찾기 표시, 뒤로가기 한 겹씩. 가짜 서버·가짜 옷만. 시계 2026-10-06(서울).
const SIZES = [['폰 412', 412, 860, true], ['폴드 펼침 884', 884, 1104, true], ['PC 1280', 1280, 900, false]], TODAY = '2026-10-06';
const PAST = { reason: 'p_past0001', day: 'p_past0002', price: 'p_past0003', memo: 'p_past0004' }, SOLD = 'o_past0001', GIVEN = 'o_past0002', DROPPED = 'o_past0003';
const PASTDEF = [{ id: PAST.reason, name: '보낸 사유', type: 'select', options: [{ id: SOLD, name: '당근', color: 6 }, { id: GIVEN, name: '나눔', color: 3 }, { id: DROPPED, name: '버림', color: 8 }] }, { id: PAST.day, name: '보낸 날', type: 'date' }, { id: PAST.price, name: '판 값', type: 'number', unit: '원' }, { id: PAST.memo, name: '보낸 한마디', type: 'text' }];
// 옷장 폴더의 칸은 서버 상한 20개가 이미 차 있다(실제 옷장과 같은 모양).
const FULL = [...DEF, ...Array.from({ length: 20 - DEF.length }, (_, i) => ({ id: `p_fill00${String(i).padStart(2, '0')}`, name: `가상 칸 ${i + 1}`, type: 'text' }))];
const rooms = (extra = {}) => closet().map(f => f.id === U(1) ? { ...f, props_def: FULL, table_view: { ...f.table_view, wardrobe: { on: true, ...extra } } } : f);
const withDefs = (extra = {}) => rooms(extra).map(f => [U(2), U(3)].includes(f.id) ? { ...f, props_def: PASTDEF } : f);
const gone = () => [note(U(111), '가상 줄무늬 니트', U(2), { props: { [P.color.id]: GRAY, [P.bought.id]: '2025-03-05', [P.price.id]: 39000, [PAST.reason]: SOLD, [PAST.day]: '2026-09-01', [PAST.price]: 20000, [PAST.memo]: '가상 이유' } }),
  note(U(112), '가상 체크 바지', U(3), { props: { [PAST.reason]: GIVEN } })];
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), cards = page => view(page).locator('[data-lw-card]'), names = page => cards(page).locator('.lw-t'), card = (page, n) => view(page).locator(`[data-lw-card="${U(n)}"]`);
const sheet = page => page.locator('#lifePastSheet'), opener = page => view(page).locator('[data-lw-past-open]'), kinds = page => view(page).locator('[data-lw-kind]'), sum = page => view(page).locator('[data-lw-past-sum]');
const notice = page => page.locator('.kptu-notice-text'), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), now = page => page.evaluate(() => window.KPTURouter?.current);
const menu = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).last(), reason = (page, name) => sheet(page).locator('[data-lt-reason]', { hasText: name }), undo = page => page.getByRole('button', { name: '되돌리기' }).last().click();
const field = (page, label) => detail(page).getByLabel(label, { exact: true });

async function open(page, width, height, { query = '?view=wardrobe&cloth=all', ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: rooms(), ...server }); await openHome(page, { menuLayout: null, query, beforeLoad: srv.install });
  if (query === '?view=wardrobe&cloth=all') await expect(view(page).locator('[data-lw-screen]')).toBeVisible();
  const defs = () => srv.s.folders.filter(f => [U(1), U(2), U(3)].includes(f.id)).flatMap(f => f.props_def || []), prop = name => defs().find(p => p.name === name);
  const saved = n => { const row = srv.row(U(n)), r = prop('보낸 사유'), v = name => row.props?.[prop(name)?.id] ?? null; return { reason: r?.options.find(o => o.id === row.props?.[r.id])?.name ?? null, day: v('보낸 날'), price: v('판 값'), memo: v('보낸 한마디') }; };
  return { ...srv, errors, prop, saved };
}
const openCloth = async (page, n) => { await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); };
const ask = async (page, n, item = '지난 옷으로') => { await openCloth(page, n); await detail(page).locator('[data-lw-more]').click(); await menu(page, item).click(); await expect(sheet(page)).toBeVisible(); };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('보내기: ⋯ [지난 옷으로] → 사유만 골라도 저장, 날짜는 비울 수 있음 → 옷 목록·종류 칩에서 빠지고 보관함 한 줄에 산 값 → 판 값, 되돌리기', async ({ page }) => {
    const { s, row, saved, errors } = await open(page, width, height);
    await expect(kinds(page)).toHaveText(['전체 3', '상의 2', '하의 1']); await expect(opener(page)).toHaveCount(0); const before = structuredClone(row(U(101)));
    await ask(page, 101); await reason(page, '나눔').click(); await sheet(page).locator('[data-lt-save]').click(); await expect(names(page)).toHaveCount(2); await expect.poll(() => saved(101)).toEqual({ reason: '나눔', day: TODAY, price: null, memo: null });
    await undo(page); await expect(names(page)).toHaveCount(3); await expect.poll(() => row(U(101)).props).toEqual(before.props);
    await ask(page, 101); await expect(sheet(page).locator('[data-lt-reason]')).toHaveText(['당근', '나눔', '버림']); await expect(sheet(page).locator('[data-lt-save]')).toBeDisabled(); await expect(sheet(page).locator('[data-lt-day]')).toHaveValue(TODAY); expect(await over(page)).toBeLessThanOrEqual(0);
    await reason(page, '당근').click(); await sheet(page).locator('[data-lt-price]').fill('이만원'); await sheet(page).locator('[data-lt-save]').click(); await expect(sheet(page).locator('[data-lt-say]')).toHaveText('판 값은 숫자로 써 주세요.');
    await sheet(page).locator('[data-lt-price]').fill('20,000'); await sheet(page).locator('[data-lt-day]').fill(''); await sheet(page).locator('[data-lt-memo]').fill('가상 이유'); await sheet(page).locator('[data-lt-save]').click();
    await expect(sheet(page)).toHaveCount(0); await expect(detail(page)).toBeHidden(); await expect(kinds(page)).toHaveText(['전체 2', '상의 1', '하의 1']); await expect(opener(page)).toHaveText('지난 옷 1'); await expect(card(page, 101)).toHaveCount(0); expect(await over(page)).toBeLessThanOrEqual(0);
    await expect(notice(page).first()).toContainText('지난 옷으로 보냈어요 · 가상 회색 니트'); await expect.poll(() => saved(101)).toEqual({ reason: '당근', day: null, price: 20000, memo: '가상 이유' });
    for (const k of Object.keys(before.props)) expect(row(U(101)).props[k]).toEqual(before.props[k]);
    // 꽉 찬 옷장 폴더는 그대로, 종류 폴더 둘에 같은 칸
    const def = n => s.folders.find(f => f.id === U(n)).props_def; expect(def(1)).toEqual(FULL); const four = n => def(n).filter(p => /^(보낸|판 값)/.test(p.name)); expect(four(2).length).toBe(4); expect(four(3)).toEqual(four(2));
    await opener(page).click(); await expect(view(page)).toContainText('지난 옷 1'); await expect(names(page)).toHaveText(['가상 회색 니트']); await expect(card(page, 101).locator('.lw-note')).toHaveText(['39,000원 → 20,000원', '당근 · 가상 이유']); await expect(sum(page)).toHaveText('산 값 39,000원 · 판 값 20,000원'); expect(await over(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('보관함: 값은 그 자리에서 고치고 빈칸은 이름만, 사유로 거르기, [다시 옷장으로] = 원래 자리로·되돌리기', async ({ page }) => {
    const { s, row, saved, errors } = await open(page, width, height, { folders: withDefs(), notes: [...clothes(), ...gone()] });
    await expect(kinds(page)).toHaveText(['전체 3', '상의 2', '하의 1']); await opener(page).click(); await expect(names(page)).toHaveText(['가상 줄무늬 니트', '가상 체크 바지']);
    await expect(card(page, 111).locator('.lw-note')).toHaveText(['2025. 3. 5. · 39,000원 → 2026. 9. 1. · 20,000원', '당근 · 가상 이유']); await expect(card(page, 112).locator('.lw-note')).toHaveText(['나눔']);
    const chips = view(page).locator('[data-lw-reason]'); await expect(chips).toHaveText(['전체 2', '당근 1', '나눔 1']); await chips.nth(2).click(); await expect(names(page)).toHaveText(['가상 체크 바지']); await expect(sum(page)).toHaveCount(0); await chips.nth(0).click(); await expect(names(page)).toHaveCount(2);
    await openCloth(page, 112); await expect(detail(page).locator('[data-lw-wear]')).toHaveCount(0); await expect(detail(page).locator('[data-lw-facts]')).toContainText('지난 옷'); for (const l of ['산 값(원)', '판 값(원)', '산 날', '보낸 날', '한마디']) await expect(field(page, l)).toHaveValue(''); await expect(detail(page).locator('.lw-unit em').first()).toBeHidden(); expect(await over(page)).toBeLessThanOrEqual(0);
    await field(page, '판 값(원)').fill('1.5'); await field(page, '판 값(원)').press('Enter'); await expect(field(page, '판 값(원)')).toHaveValue('');
    await field(page, '산 값(원)').fill('50000'); await field(page, '산 값(원)').press('Enter'); await expect(field(page, '산 값(원)')).toHaveValue('50,000'); await field(page, '판 값(원)').fill('15000'); await field(page, '판 값(원)').press('Enter'); await field(page, '보낸 날').fill('2026-10-01'); await field(page, '한마디').fill('가상 메모'); await field(page, '한마디').press('Enter'); await field(page, '사유').selectOption({ label: '버림' });
    await expect.poll(() => saved(112)).toEqual({ reason: '버림', day: '2026-10-01', price: 15000, memo: '가상 메모' }); expect(row(U(112)).props[P.price.id]).toBe(50000);
    await detail(page).locator('[data-lw-back-cloth]').click(); await expect(names(page)).toHaveText(['가상 줄무늬 니트']); await expect.poll(() => saved(112)).toEqual({ reason: null, day: '2026-10-01', price: 15000, memo: '가상 메모' });
    await view(page).locator('[data-lw-past-close]').click(); await expect(kinds(page)).toHaveText(['전체 4', '상의 2', '하의 2']); await undo(page); await expect(kinds(page).first()).toHaveText('전체 3'); await expect.poll(() => saved(112).reason).toBe('버림'); expect(s.notes.length).toBe(7); expect(errors).toEqual([]);
  });

  test('뒤로가기: 판 → 한 벌 → 지난 옷 → 옷장 → 앞 화면, 한 겹씩', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '?view=home', folders: withDefs(), notes: [...clothes(), ...gone()] });
    await page.evaluate(() => window.KPTURouter.go('wardrobe', { source: 'delegated' })); await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(names(page)).toHaveCount(3); await opener(page).click(); await ask(page, 111, '사유·날짜 수정');
    await expect(reason(page, '당근')).toHaveAttribute('aria-pressed', 'true'); await expect(sheet(page).locator('[data-lt-price]')).toHaveValue('20,000'); await expect(sheet(page).locator('[data-lt-day]')).toHaveValue('2026-09-01');
    await page.goBack(); await expect(sheet(page)).toHaveCount(0); await expect(detail(page)).toBeVisible(); await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(names(page)).toHaveText(['가상 줄무늬 니트', '가상 체크 바지']);
    await page.goBack(); await expect(names(page)).toHaveCount(3); expect(await now(page)).toBe('wardrobe'); await page.goBack(); await expect.poll(() => now(page)).toBe('home'); expect(errors).toEqual([]);
  });

  test('코디: 지난 옷은 오늘 코디·바꿔 보기에서 빠지고, 저장한 코디에는 그대로 남아 그 옷에만 작은 표시', async ({ page }) => {
    const outfit = [{ note_id: U(111), layer: 'top_in', order: 0 }, { note_id: U(102), layer: 'bottom', order: 0 }], board = { ...clothes()[3], metadata: { folder_id: U(4), wardrobe: { outfit } } };
    const { row, errors } = await open(page, width, height, { folders: withDefs(), notes: [...clothes().filter(n => n.id !== U(104)), board, ...gone()] });
    await view(page).locator('[data-lw-tab="outfit"]').click(); const home = view(page).locator('[data-lo-home]'); await expect(home.locator('[data-lo-look]').first()).toBeVisible();
    for (const n of [111, 112]) await expect(home.locator(`[data-lo-pick="${U(n)}"]`)).toHaveCount(0); await expect(home.locator('[data-lo-rail]')).not.toContainText(/줄무늬|체크/); await expect(home.locator('.lo-gone')).toHaveCount(0);
    await openCloth(page, 104); const tile = detail(page).locator(`[data-lo-slot="knit"] [data-lo-pick="${U(111)}"]`); await expect(tile).toHaveAttribute('aria-pressed', 'true'); await expect(tile.locator('.lo-gone')).toHaveText('지난 옷'); await expect(detail(page).locator('.lo-gone')).toHaveCount(1); await expect(detail(page).locator('[data-lo-slot="knit"] [data-lo-now]')).toContainText('가상 줄무늬 니트 · 지난 옷');
    await expect(detail(page).locator(`[data-lo-pick="${U(112)}"]`)).toHaveCount(0); expect(row(U(104)).metadata.wardrobe.outfit).toEqual(outfit); expect(await over(page)).toBeLessThanOrEqual(0);
    // 이 코디를 오늘 입었다고 적어도 지금 없는 옷에는 적지 않는다
    await detail(page).locator('[data-lw-wear]').click(); await expect.poll(() => row(U(102)).metadata.wardrobe.worn).toEqual([TODAY]); expect(row(U(111)).metadata.wardrobe?.worn).toBeUndefined();
    await detail(page).locator(`[data-lo-slot="knit"] [data-lo-pick="${U(101)}"]`).click(); await expect.poll(() => row(U(104)).metadata.wardrobe.outfit.map(o => o.note_id)).toEqual(expect.arrayContaining([U(101), U(102)])); await expect(detail(page).locator('.lo-gone')).toHaveCount(0); expect(errors).toEqual([]);
  });

  test('시트: 같은 판을 이미 읽었어도 새 열을 한 번 읽어 세 벌이 지난 옷으로, 다시 옷장으로 되돌린 옷은 시트가 또 옮기지 않음', async ({ page }) => {
    const HEAD = ['코드', '카테고리', '제품명', '산 날', '가격', '모르는 열', '처분', '판 날', '판 가격', '처분 이유'], codes = [[101, 'K-01', '상의', '가상 회색 니트'], [102, 'K-02', '하의', '가상 면바지'], [103, 'K-03', '상의', '가상 남색 셔츠']];
    const notes = clothes().map(n => { const c = codes.find(([id]) => U(id) === n.id); return c ? { ...n, metadata: { ...n.metadata, wardrobe: { ...n.metadata.wardrobe, sheet: { code: c[1], at: n.metadata.folder_id, last: { '이름': n.title, '종류': c[2] } } } } } : n; });
    const rows = [HEAD, ['K-01', '상의', '가상 회색 니트', '2025-01-02', '', '', '당근', '2026-10-01', '20000', '안 입음'], ['K-02', '하의', '가상 면바지', '', '0', '', '당근', '', '', ''], ['K-03', '상의', '가상 남색 셔츠', '', '', '', '가상 교환', '46296', '0', ''], ['K-04', '상의', '가상 흰 셔츠', '', '', '', '', '2026-01-01', '', '']];
    const { s, row, saved, errors } = await open(page, width, height, { folders: rooms({ source: { sheet: SHEET_ID, stamp: 's1' } }), notes, sheet: { stamp: 's1', rows, pics: [] } });
    await expect(notice(page)).toHaveText('새 옷 1 · 바뀐 옷 3'); await expect(names(page)).toHaveText(['가상 흰 셔츠']); await expect(opener(page)).toHaveText('지난 옷 3'); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s1');
    expect([101, 102, 103].map(saved)).toEqual([{ reason: '당근', day: '2026-10-01', price: 20000, memo: '안 입음' }, { reason: '당근', day: null, price: null, memo: null }, { reason: '가상 교환', day: '2026-10-01', price: 0, memo: null }]); expect(row(U(101)).props[P.price.id]).toBe(39000);
    await opener(page).click(); await expect(sum(page)).toHaveText('산 값 39,000원 · 판 값 20,000원'); // 공짜로 받은 옷(0원)은 '0원', 모르는 값은 빈칸 — 섞이지 않는다
    await expect(card(page, 102).locator('.lw-note')).toHaveText(['0원', '당근']); await expect(card(page, 103).locator('.lw-note')).toHaveText(['→ 2026. 10. 1. · 0원', '가상 교환']); await openCloth(page, 102); await expect(field(page, '산 값(원)')).toHaveValue('0'); await expect(field(page, '판 값(원)')).toHaveValue(''); await expect(detail(page).locator('.lw-unit em').nth(0)).toBeVisible(); await expect(detail(page).locator('.lw-unit em').nth(1)).toBeHidden(); await detail(page).locator('[data-lw-back-cloth]').click(); await expect(names(page)).toHaveCount(2); await expect.poll(() => saved(102).reason).toBe(null); await view(page).locator('[data-lw-past-close]').click();
    rows[2][8] = '7000'; s.sheet = { stamp: 's2', rows, pics: [] }; await view(page).locator('[data-lw-screen]').click(); await menu(page, '시트 다시 읽기').click(); await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a5:s2');
    expect(saved(102).reason).toBe(null); await expect(opener(page)).toHaveText('지난 옷 2'); await expect(names(page)).toHaveCount(2); expect(s.notes.length).toBe(6); expect(errors).toEqual([]);
  });
});

test('여러 벌: 고르기 줄 [지난 옷으로] → 같은 사유, 저장이 실패하면 옷장에 그대로 있고 알림', async ({ page }) => {
  const { saved, errors } = await open(page, 1280, 900); let fail = false;
  await page.route(u => u.pathname.endsWith('/rest/v1/app_notes'), (r, q) => q.method() === 'PATCH' && fail ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' }) : r.fallback());
  const send = async name => { for (const n of [101, 102]) await view(page).locator(`[data-lw-open="${U(n)}"]`).click({ modifiers: ['Control'] }); await view(page).locator('[data-lw-pick-past]').click(); await expect(sheet(page)).toContainText('지난 옷으로 · 2벌'); await expect(sheet(page).locator('[data-lt-price]')).toHaveCount(0); await sheet(page).locator('[data-lt-own]').fill(name); await sheet(page).locator('[data-lt-save]').click(); await expect(sheet(page)).toHaveCount(0); };
  fail = true; await send('가상 교환'); await expect(notice(page).filter({ hasText: '2개를 옮기지 못했어요' })).toBeVisible(); await expect(names(page)).toHaveCount(3); expect(saved(101).reason).toBe(null);
  fail = false; await send('가상 교환'); await expect(opener(page)).toHaveText('지난 옷 2'); for (const n of [101, 102]) await expect.poll(() => saved(n)).toEqual({ reason: '가상 교환', day: TODAY, price: null, memo: null });
  await opener(page).click(); for (const n of [101, 102]) await view(page).locator(`[data-lw-open="${U(n)}"]`).click({ modifiers: ['Control'] }); await view(page).locator('[data-lw-pick-back]').click(); await expect(view(page)).toContainText('지난 옷 없음'); for (const n of [101, 102]) await expect.poll(() => saved(n).reason).toBe(null); expect(errors).toEqual([]);
});

test('노트 찾기: 지난 옷도 나오고 생활 대신 지난 옷 표시, 누르면 그 옷 → 뒤로 = 보관함', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { query: '?view=home', folders: withDefs(), notes: [...clothes(), ...gone()] });
  await page.evaluate(() => window.KPTURouter.go('basket', { source: 'delegated' })); await chooseBasketKind(page, 'note'); await page.evaluate(async () => { const m = await import('/app/screen-find.js'); m.screenFind().apply('가상'); });
  const found = n => page.locator(`#basketView [data-nx-life="${U(n)}"]`); await expect(found(111)).toContainText('지난 옷'); await expect(found(103)).toContainText('생활'); await expect(found(103)).not.toContainText('지난 옷');
  await found(111).click(); await expect.poll(() => now(page)).toBe('wardrobe'); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 줄무늬 니트'); await expect(detail(page).locator('[data-lw-back-cloth]')).toBeVisible();
  await page.goBack(); await expect(names(page)).toHaveText(['가상 줄무늬 니트', '가상 체크 바지']); expect(errors).toEqual([]);
});

test('전체 검색: 지난 옷은 지난 옷 표시, 지금 옷은 생활 표시', async ({ page }) => {
  const { errors } = await open(page, 1280, 900, { query: '?view=home', folders: withDefs(), notes: [...clothes(), ...gone()] });
  const item = (id, title) => ({ kind: 'note', source: 'note', id, title, matched_in: 'title', snippet: null, occurred_at: '2026-10-01T01:00:00Z', day: null, state: null, project_id: null, project_name: null, organization_id: null, organization_name: null });
  await page.route('**/rest/v1/rpc/app_search_records', r => { const b = r.request().postDataJSON(), items = [item(U(111), '가상 줄무늬 니트'), item(U(103), '가상 남색 셔츠')];
    return r.fulfill({ json: { words: ['가상'], groups: ['update', 'note', 'work', 'document', 'meeting', 'project', 'organization', 'milestone', 'reading'].map(kind => ({ kind, total: kind === 'note' ? 2 : 0, capped: false, offset: 0, items: kind === 'note' ? items.slice(0, b.p_per_kind) : [] })) } }); });
  const box = page.locator('[data-search-slot] input[type="search"]'), tail = n => page.locator(`#gsPanel [data-gs-key="note:${U(n)}"] .gs-row-folder`); await box.click(); await box.fill('가상');
  await expect(tail(111)).toHaveText('지난 옷'); await expect(tail(103)).toHaveText('생활'); expect(errors).toEqual([]);
});
