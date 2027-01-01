import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { plantsServer, garden, plants, PDEF, PL, HOME, GOOD, TODAY } from './helpers/plants-server.mjs';
import { folder, note, U } from './helpers/wardrobe-server.mjs';

// PLANTPAST(요청 #4187, 사용자 2026-12-20): 내 식물 안 '지난 식물' 보관함 — 사유·날짜·한마디로 보내기(한 그루·여러 그루), 사유별 거르기, 다시 기르기,
// 장소 칩·내 식물 셈에서 빠짐, 물 단추 없음, 찾기에는 '지난 식물' 표시, 뒤로가기 한 겹씩. 사진·기록·상태 값은 그대로. 가짜 서버·가짜 식물만. 시계 2026-10-06(서울).
const SIZES = [['폰 412', 412, 860, true], ['폴드 펼침 690', 690, 829, true], ['PC 1280', 1280, 900, false]];
const PAST = { reason: 'p_past0001', day: 'p_past0002', memo: 'p_past0003' }, SOLD = 'o_past0001', GIVEN = 'o_past0002', GONE = 'o_past0003';
const PASTDEF = [...PDEF, { id: PAST.reason, name: '보낸 사유', type: 'select', options: [{ id: SOLD, name: '당근', color: 6 }, { id: GIVEN, name: '나눔', color: 3 }, { id: GONE, name: '떠나보냄', color: 8 }] }, { id: PAST.day, name: '보낸 날', type: 'date' }, { id: PAST.memo, name: '보낸 한마디', type: 'text' }];
const pastGarden = () => [folder(1, '가상 식물', null, { props_def: PASTDEF, table_view: { life: 'plants' } }), folder(5, '가상 서랍')];
const withPast = () => [...plants(), note(U(206), '가상 율마', U(1), { props: { [PL.no]: 'P-004', [PL.place]: HOME, [PL.start]: '2025-02-01', [PL.state]: GOOD, [PAST.reason]: GIVEN, [PAST.day]: '2026-05-03', [PAST.memo]: '가상 이웃에게' } }),
  note(U(207), '가상 로즈마리', U(1), { props: { [PL.no]: 'P-005', [PL.place]: HOME, [PAST.reason]: SOLD, [PAST.day]: '2026-08-10' } })];
const view = page => page.locator('#plantsView');
const names = page => view(page).locator('[data-lw-card] .lw-t');
const detail = page => view(page).locator('[data-lw-detail]');
const sheet = page => page.locator('#lifePastSheet');
const card = (page, n) => view(page).locator(`[data-lw-card="${U(n)}"]`);
const opener = page => view(page).locator('[data-lp-past-open]');
const now = page => page.evaluate(() => window.KPTURouter?.current);
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const menu = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
const reason = (page, name) => sheet(page).locator('[data-lt-reason]', { hasText: name });
const undo = page => page.getByRole('button', { name: '되돌리기' }).last().click();

async function open(page, width, height, { query = '?view=plants', ...server } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = plantsServer(page, server);
  await openHome(page, { menuLayout: null, query, beforeLoad: srv.install });
  if (query === '?view=plants') { await expect.poll(() => now(page)).toBe('plants'); await expect(view(page).locator('[data-lw-new]')).toBeVisible(); }
  const prop = name => srv.s.folders.find(f => f.id === U(1)).props_def.find(p => p.name === name);
  const saved = n => { const row = srv.row(U(n)), r = prop('보낸 사유'); return { reason: r?.options.find(o => o.id === row.props?.[r.id])?.name ?? null, day: row.props?.[prop('보낸 날')?.id] ?? null, memo: row.props?.[prop('보낸 한마디')?.id] ?? null }; };
  return { ...srv, errors, prop, saved };
}
const openPlant = async (page, n) => { await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('한 그루 보내기: ⋯ [지난 식물로] → 사유·날짜·한마디 한 판 → 내 식물·장소 칩에서 빠지고 보관함 카드에 사유·날짜·함께한 기간, 사진·기록·상태는 그대로, 되돌리기', async ({ page }) => {
    const { t, row, saved, errors } = await open(page, width, height);
    await expect(opener(page)).toHaveCount(0); const before = structuredClone(row(U(201)));
    const ask = async () => { await openPlant(page, 201); await detail(page).locator('[data-lw-more]').click(); await menu(page, '지난 식물로').click(); await expect(sheet(page)).toBeVisible(); };
    await ask(); await reason(page, '당근').click(); await sheet(page).locator('[data-lt-save]').click(); await expect(names(page)).toHaveCount(2); await expect.poll(() => saved(201).reason).toBe('당근');
    await undo(page); await expect(names(page)).toHaveCount(3); await expect.poll(() => saved(201)).toEqual({ reason: null, day: null, memo: null }); expect(row(U(201)).props).toEqual(before.props);
    await ask();
    await expect(sheet(page).locator('[data-lt-reason]')).toHaveText(['당근', '나눔', '떠나보냄']); await expect(sheet(page).locator('[data-lt-save]')).toBeDisabled();
    await expect(sheet(page).locator('[data-lt-day]')).toHaveValue(TODAY); await expect(sheet(page).locator('[data-lt-day]')).toHaveAttribute('max', TODAY); expect(await over(page)).toBeLessThanOrEqual(0);
    await reason(page, '나눔').click(); await sheet(page).locator('[data-lt-day]').fill('2026-10-01'); await sheet(page).locator('[data-lt-memo]').fill('가상 이웃에게'); await sheet(page).locator('[data-lt-save]').click();
    await expect(sheet(page)).toHaveCount(0); await expect(detail(page)).toBeHidden(); await expect(names(page)).toHaveText(['가상 고무나무', '가상 선인장']);
    await expect(view(page).locator('[data-lp-group="mine"]')).toHaveText('내 식물 2'); await expect(view(page).locator('[data-lw-kind]')).toHaveText(['전체 2', '집 거실 1', '회사 자리 1']); await expect(opener(page)).toHaveText('지난 식물 1');
    await expect(page.locator('.kptu-notice-text').first()).toContainText('지난 식물로 보냈어요 · 가상 몬스테라');
    await expect.poll(() => saved(201)).toEqual({ reason: '나눔', day: '2026-10-01', memo: '가상 이웃에게' });
    for (const k of Object.keys(before.props)) expect(row(U(201)).props[k]).toEqual(before.props[k]); // 쓰던 칸 값은 그대로
    await opener(page).click(); await expect(names(page)).toHaveText(['가상 몬스테라']);
    await expect(card(page, 201).locator('.lp-sub')).toHaveText('나눔 · 2026. 10. 1.'); await expect(card(page, 201).locator('.lp-last')).toHaveText('3개월 함께함'); expect(await over(page)).toBeLessThanOrEqual(0);
    await openPlant(page, 201); await expect(detail(page).locator('[data-lw-facts]')).toHaveText(/나눔 · 2026\. 10\. 1\..*3개월 함께함/); await expect(detail(page).locator('[data-lp-past-memo]')).toHaveText('가상 이웃에게');
    await expect(detail(page).locator('[data-lp-day]')).toHaveCount(2); await expect(detail(page).locator('.lp-photo')).toHaveCount(1); await expect(detail(page).locator('[data-lp-water-open],[data-lp-state]')).toHaveCount(0);
    expect(t.writes).toEqual([]); expect(errors).toEqual([]);
  });

  test('여러 그루 보내기: 고르기 줄 [지난 식물로] → 직접 쓴 사유가 새 사유로 남고 모두 같은 사유·날짜', async ({ page }) => {
    const { prop, saved, errors } = await open(page, width, height);
    for (const n of [201, 203]) await view(page).locator(`[data-lw-open="${U(n)}"]`).click({ modifiers: ['Control'] });
    await expect(view(page).locator('[data-lw-bar]')).toContainText('2개 선택'); expect(await over(page)).toBeLessThanOrEqual(0);
    const act = view(page).locator('[data-lp-pick-past]'); if (await act.isVisible()) await act.click(); else { await view(page).locator('[data-lw-bar] [data-sb-more]').click(); await menu(page, '지난 식물로').click(); }
    await expect(sheet(page)).toContainText('지난 식물로 · 2그루'); await reason(page, '당근').click(); await sheet(page).locator('[data-lt-own]').fill('가상 교환');
    await expect(sheet(page).locator('[data-lt-reason][aria-pressed="true"]')).toHaveCount(0); await sheet(page).locator('[data-lt-save]').click();
    await expect(names(page)).toHaveText(['가상 고무나무']); await expect(view(page).locator('[data-lw-bar]')).toHaveCount(0); await expect(opener(page)).toHaveText('지난 식물 2');
    for (const n of [201, 203]) await expect.poll(() => saved(n)).toEqual({ reason: '가상 교환', day: TODAY, memo: null });
    expect(prop('보낸 사유').options.map(o => o.name)).toEqual(['당근', '나눔', '떠나보냄', '가상 교환']);
    await undo(page); await expect(names(page)).toHaveCount(3); for (const n of [201, 203]) await expect.poll(() => saved(n).reason).toBe(null); expect(errors).toEqual([]);
  });

  test('보관함: 보낸 날 최근 먼저, 사유 칩으로 거르기, [다시 기르기] = 원래 자리로(장소·상태·기록 그대로), 되돌리기', async ({ page }) => {
    const { row, saved, errors } = await open(page, width, height, { folders: pastGarden(), notes: withPast() });
    await expect(view(page).locator('[data-lp-group="mine"]')).toHaveText('내 식물 3'); await expect(view(page).locator('[data-lw-kind]')).toHaveText(['전체 3', '집 거실 2', '회사 자리 1']);
    await opener(page).click(); await expect(view(page)).toContainText('지난 식물 2'); await expect(names(page)).toHaveText(['가상 로즈마리', '가상 율마']);
    const chips = view(page).locator('[data-lp-reason]'); await expect(chips).toHaveText(['전체 2', '당근 1', '나눔 1']);
    await chips.nth(2).click(); await expect(names(page)).toHaveText(['가상 율마']); await expect(card(page, 206).locator('.lp-last')).toHaveText('1년 3개월 함께함'); await chips.nth(2).click(); await expect(names(page)).toHaveCount(2);
    await expect(card(page, 207).locator('.lp-last')).toHaveText('');
    await openPlant(page, 206); await detail(page).locator('[data-lp-back]').click(); await expect(names(page)).toHaveText(['가상 로즈마리']);
    await expect.poll(() => saved(206).reason).toBe(null); expect(row(U(206)).props).toMatchObject({ [PL.place]: HOME, [PL.state]: GOOD, [PL.start]: '2025-02-01' });
    await view(page).locator('[data-lp-past-close]').click(); await expect(names(page)).toHaveText(['가상 몬스테라', '가상 고무나무', '가상 선인장', '가상 율마']); await expect(view(page).locator('[data-lw-kind]').nth(1)).toHaveText('집 거실 3');
    await undo(page); await expect(names(page)).toHaveCount(3); await expect.poll(() => saved(206)).toEqual({ reason: '나눔', day: '2026-05-03', memo: '가상 이웃에게' }); expect(errors).toEqual([]);
  });

  test('뒤로가기: 판 → 한 그루 → 지난 식물 → 내 식물 → 앞 화면, 한 겹씩', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '?view=home', folders: pastGarden(), notes: withPast() });
    await page.evaluate(() => window.KPTURouter.go('plants', { source: 'delegated' })); await expect(names(page)).toHaveCount(3);
    await opener(page).click(); await openPlant(page, 206); await detail(page).locator('[data-lw-more]').click(); await menu(page, '사유·날짜 수정').click(); await expect(sheet(page)).toBeVisible();
    await page.goBack(); await expect(sheet(page)).toHaveCount(0); await expect(detail(page)).toBeVisible();
    await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(names(page)).toHaveText(['가상 로즈마리', '가상 율마']);
    await page.goBack(); await expect(names(page)).toHaveCount(3); expect(await now(page)).toBe('plants');
    await page.goBack(); await expect.poll(() => now(page)).toBe('home'); expect(errors).toEqual([]);
  });
});

test('사유·날짜 수정: 적어 둔 값이 채워져 있고 바꾸면 그 자리에서 바뀜, 사유 이름 고치기는 이미 보낸 식물에도, 같은 이름은 거절', async ({ page }) => {
  const { prop, saved, errors } = await open(page, 412, 860, { folders: pastGarden(), notes: withPast() });
  await opener(page).click(); await openPlant(page, 206); await detail(page).locator('[data-lw-more]').click(); await menu(page, '사유·날짜 수정').click();
  await expect(reason(page, '나눔')).toHaveAttribute('aria-pressed', 'true'); await expect(sheet(page).locator('[data-lt-day]')).toHaveValue('2026-05-03'); await expect(sheet(page).locator('[data-lt-memo]')).toHaveValue('가상 이웃에게');
  const edit = sheet(page).locator('[data-lt-edit]'), name = i => sheet(page).locator(`[data-lt-name="${i}"]`);
  await edit.click(); await name(1).fill('당근'); await edit.click(); await expect(sheet(page).locator('[data-lt-say]')).toContainText('같은 이름'); await expect(sheet(page).locator('[data-lt-save]')).toBeDisabled();
  await name(1).fill('가상 선물'); expect(await over(page)).toBeLessThanOrEqual(0); await edit.click(); await expect(sheet(page).locator('[data-lt-reason]')).toHaveText(['당근', '가상 선물', '떠나보냄']); await expect(reason(page, '가상 선물')).toHaveAttribute('aria-pressed', 'true');
  expect(prop('보낸 사유').options.map(o => [o.id, o.name])).toEqual([[SOLD, '당근'], [GIVEN, '가상 선물'], [GONE, '떠나보냄']]); await expect(detail(page).locator('[data-lw-facts]')).toContainText('가상 선물 · 2026. 5. 3.');
  await reason(page, '당근').click(); await sheet(page).locator('[data-lt-day]').fill('2026-06-01'); await sheet(page).locator('[data-lt-save]').click();
  await expect(detail(page).locator('[data-lw-facts]')).toContainText('당근 · 2026. 6. 1.'); await expect.poll(() => saved(206)).toEqual({ reason: '당근', day: '2026-06-01', memo: '가상 이웃에게' }); expect(errors).toEqual([]);
});

test('전부터 있던 상태 [떠나보냄]: 이미 골라 둔 식물은 지난 식물로 읽고 값은 고치지 않음, 새로 고르면 사유가 채워진 판이 열리고 상태는 그대로', async ({ page }) => {
  const LEFT = 'o_state005', defs = PDEF.map(p => p.id === PL.state ? { ...p, options: [...p.options, { id: LEFT, name: '떠나보냄', color: 7, group: 'done' }] } : p);
  const notes = plants().map(n => n.id === U(202) ? { ...n, props: { ...n.props, [PL.state]: LEFT } } : n);
  const { s, row, saved, errors } = await open(page, 412, 860, { folders: [folder(1, '가상 식물', null, { props_def: defs, table_view: { life: 'plants' } }), folder(5, '가상 서랍')], notes });
  await expect(names(page)).toHaveText(['가상 몬스테라', '가상 선인장']); await opener(page).click(); await expect(card(page, 202).locator('.lp-sub')).toHaveText('떠나보냄'); expect(s.writes).toEqual([]);
  await openPlant(page, 202); await detail(page).locator('[data-lp-back]').click(); await expect(view(page)).toContainText('지난 식물 없음'); await expect.poll(() => row(U(202)).props[PL.state]).toBeUndefined();
  await page.goBack(); await expect(names(page)).toHaveCount(3);
  await openPlant(page, 203); await detail(page).locator('summary').click(); await detail(page).locator(`select[data-lw-prop="${PL.state}"]`).selectOption(LEFT);
  await expect(reason(page, '떠나보냄')).toHaveAttribute('aria-pressed', 'true'); await sheet(page).locator('[data-lt-close]').click(); await expect(sheet(page)).toHaveCount(0); await expect(detail(page).locator(`select[data-lw-prop="${PL.state}"]`)).toHaveValue('');
  await detail(page).locator(`select[data-lw-prop="${PL.state}"]`).selectOption(LEFT); await sheet(page).locator('[data-lt-save]').click(); await expect(names(page)).toHaveCount(2);
  await expect.poll(() => saved(203).reason).toBe('떠나보냄'); expect(row(U(203)).props[PL.state]).toBeUndefined(); expect(errors).toEqual([]);
});

test('저장이 실패하면 내 식물에 그대로 있고 알림, 다른 기기에서 먼저 고친 노트는 그 값 위에 더함', async ({ page }) => {
  const { row, saved, errors } = await open(page, 412, 860, { folders: pastGarden(), notes: withPast() }); let mode = 'fail';
  await page.route(u => u.pathname.endsWith('/rest/v1/app_notes'), (r, q) => q.method() === 'PATCH' && mode === 'fail' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' }) : r.fallback());
  const send = async () => { await openPlant(page, 203); await detail(page).locator('[data-lw-more]').click(); await menu(page, '지난 식물로').click(); await reason(page, '떠나보냄').click(); await sheet(page).locator('[data-lt-save]').click(); await expect(sheet(page)).toHaveCount(0); };
  await send(); await expect(page.locator('.kptu-notice-text').filter({ hasText: '1개를 옮기지 못했어요' })).toBeVisible(); await expect(names(page)).toHaveCount(3); expect(saved(203).reason).toBe(null);
  mode = 'ok'; const live = row(U(203)); live.props = { ...live.props, [PL.kind]: '가상 종' }; live.updated_at = '2026-10-06T00:30:00.000Z';
  await send(); await expect.poll(() => saved(203).reason).toBe('떠나보냄'); expect(row(U(203)).props[PL.kind]).toBe('가상 종'); expect(errors).toEqual([]);
});

test('노트 찾기: 지난 식물도 나오고 생활 대신 지난 식물 표시, 누르면 그 식물 → 뒤로 = 보관함', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { query: '?view=home', folders: pastGarden(), notes: withPast() });
  await page.evaluate(() => window.KPTURouter.go('basket', { source: 'delegated' })); await chooseBasketKind(page, 'note');
  await page.evaluate(async () => { const m = await import('/app/screen-find.js'); m.screenFind().apply('가상'); });
  const found = n => page.locator(`#basketView [data-nx-life="${U(n)}"]`); await expect(found(206)).toContainText('지난 식물'); await expect(found(203)).toContainText('생활'); await expect(found(203)).not.toContainText('지난 식물');
  await found(206).click(); await expect.poll(() => now(page)).toBe('plants'); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 율마'); await expect(detail(page).locator('[data-lp-back]')).toBeVisible();
  await page.goBack(); await expect(names(page)).toHaveText(['가상 로즈마리', '가상 율마']); expect(errors).toEqual([]);
});

test('전체 검색: 지난 식물은 지난 식물 표시, 기르는 식물은 생활 표시', async ({ page }) => {
  const { errors } = await open(page, 1280, 900, { query: '?view=home', folders: pastGarden(), notes: withPast() });
  const item = (id, title) => ({ kind: 'note', source: 'note', id, title, matched_in: 'title', snippet: null, occurred_at: '2026-10-01T01:00:00Z', day: null, state: null, project_id: null, project_name: null, organization_id: null, organization_name: null });
  await page.route('**/rest/v1/rpc/app_search_records', r => { const b = r.request().postDataJSON(), items = [item(U(206), '가상 율마'), item(U(203), '가상 선인장')];
    return r.fulfill({ json: { words: ['가상'], groups: ['update', 'note', 'work', 'document', 'meeting', 'project', 'organization', 'milestone', 'reading'].map(kind => ({ kind, total: kind === 'note' ? 2 : 0, capped: false, offset: 0, items: kind === 'note' ? items.slice(0, b.p_per_kind) : [] })) } }); });
  const box = page.locator('[data-search-slot] input[type="search"]'), tail = n => page.locator(`#gsPanel [data-gs-key="note:${U(n)}"] .gs-row-folder`); await box.click(); await box.fill('가상');
  await expect(tail(206)).toHaveText('지난 식물'); await expect(tail(203)).toHaveText('생활'); expect(errors).toEqual([]);
});
test('지난 식물로 보내는 판 412: [이름 바꾸기]로 칸만 펴고 닫으면 묻지 않고, 이름이나 한마디를 고쳤으면 묻는다', async ({ page }) => {
  await open(page, 412, 860, { folders: pastGarden(), notes: withPast() });
  const ask = page.locator('.kptu-ask-text'), x = sheet(page).locator('[data-lt-close]'), edit = sheet(page).locator('[data-lt-edit]'), first = sheet(page).locator('[data-lt-name="0"]');
  const openSheet = async () => { await detail(page).locator('[data-lw-more]').click(); await menu(page, '지난 식물로').click(); await expect(sheet(page)).toBeVisible(); };
  const stay = async () => { await expect(ask).toBeVisible(); await page.getByRole('button', { name: '머물기', exact: true }).click(); await expect(ask).toHaveCount(0); };
  await openPlant(page, 201); await openSheet(); await edit.click(); await expect(first).toBeVisible(); await x.click();
  await expect(sheet(page)).toHaveCount(0); await expect(ask).toHaveCount(0);
  await openSheet(); await edit.click(); await first.fill('가상 사유'); await x.click(); await stay(); await expect(first).toHaveValue('가상 사유');
  await page.goBack(); await expect(ask).toBeVisible(); await page.locator('.kptu-ask-actions .danger').click(); await expect(sheet(page)).toHaveCount(0);
  await openSheet(); await sheet(page).locator('[data-lt-memo]').fill('가상 한마디'); await x.click(); await stay();
});
