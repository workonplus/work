import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { plantsServer, garden, plants, PL, OFFICE, GOOD, TODAY } from './helpers/plants-server.mjs';
import { folder, note, U, PNG } from './helpers/wardrobe-server.mjs';

// LIFE-L3 생활 › 식물(요청 #4634·#4187, 설계 docs/design/life-tab.md 3-2절, 확정 docs/design/approved/life-tab.md 3번).
// 사진 카드 + 장소 칩·[＋ 새 식물] 판·한 그루(사진 크게, 그 자리 고치기, [＋ 기록], 타임라인 기록)·지우기·노트 목록에서 빠지고 찾기에는 '생활'. 가짜 서버·가짜 식물만. 시계 2026-10-06 10:00(서울).
const SIZES = [['폰 412', 412, 860, true, 2], ['폴드 접힘 344', 344, 780, true, 2], ['PC 1280', 1280, 900, false, 4]];
const view = page => page.locator('#plantsView');
const cards = page => view(page).locator('[data-lw-card]');
const names = page => cards(page).locator('.lw-t');
const detail = page => view(page).locator('[data-lw-detail]');
const now = page => page.evaluate(() => window.KPTURouter?.current);
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function open(page, width, height, { query = '?view=plants', ...server } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = plantsServer(page, server);
  await openHome(page, { menuLayout: null, query, beforeLoad: srv.install });
  if (query === '?view=plants') { await expect.poll(() => now(page)).toBe('plants'); await expect(view(page).locator('[data-lw-new]')).toBeVisible(); }
  return { ...srv, errors };
}
const openPlant = async (page, n) => { await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); };

for (const [label, width, height, touch, cols] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('처음 열 때 한 번에 최종 모양: 카드 열 수·장소 칩 줄(전체 n · 장소 n)·사진/아이콘 자리 같은 크기, 다른 노트는 빠짐, 가로 넘침 없음', async ({ page }) => {
    const { errors, s, t } = await open(page, width, height);
    await expect(names(page)).toHaveText(['가상 몬스테라', '가상 고무나무', '가상 선인장']);
    expect(await view(page).locator('.lw-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(cols);
    await expect(view(page).locator('[data-lw-kind]')).toHaveText(['전체 3', '집 거실 2', '회사 자리 1']);
    await expect(view(page)).not.toContainText('식물 3그루');
    await expect(view(page).locator('.lp-water, .lp-foot, [data-lp-water], [data-lp-last]')).toHaveCount(0); await expect(cards(page).first()).not.toContainText(/물 (오늘|어제|\d|기록)/);  // 물 단추·'물 n일 전' 줄 없음(요청 4901 이어서)
    await expect(view(page).locator(`[data-lw-card="${U(201)}"] .lp-sub`)).toHaveText('집 거실 · 들인 지 3개월');
    await expect(view(page).locator(`[data-lw-card="${U(202)}"] .lp-sub`)).toHaveText('회사 자리 · 오늘 들임');
    await expect(view(page).locator(`[data-lw-card="${U(201)}"] .lp-no`)).toHaveText('P-001');
    await expect(view(page).locator(`[data-lw-card="${U(201)}"] .lw-photo img`)).toHaveCount(1); await expect(view(page).locator(`[data-lw-card="${U(202)}"] svg.lw-ico`)).toHaveCount(1);
    const pics = await cards(page).locator('.lw-pic').evaluateAll(els => els.map(e => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }));
    for (const [w, h] of pics) { expect(w).toBe(pics[0][0]); expect(h).toBe(pics[0][1]); expect(Math.abs(w / h - 4 / 3)).toBeLessThan(0.05); }
    const chips = view(page).locator('[data-lw-kind]');
    await chips.nth(1).click(); await expect(cards(page)).toHaveCount(2); await chips.nth(1).click(); await expect(cards(page)).toHaveCount(3);
    expect(await over(page)).toBeLessThanOrEqual(0); expect(s.writes).toEqual([]); expect(t.writes).toEqual([]); expect(s.views).toEqual([]); expect(errors).toEqual([]);
  });

  test('목록 대표 사진: 처음 한 번만 원본 길로 받고 작은 사본을 남겨, 다시 열면 사본만 읽는다', async ({ page }) => {
    const asked = []; page.on('request', r => { if (r.method() === 'GET' && r.url().includes('/functions/v1/basket-files?') && r.url().includes('size=small')) asked.push(r.url()); });
    const { errors, s } = await open(page, width, height), img = view(page).locator(`[data-lw-card="${U(201)}"] .lw-photo img`);
    await expect(img).toHaveAttribute('src', /^blob:/); await expect.poll(() => asked.length > 0 && s.thumbs.size === asked.length).toBe(true); const n = asked.length; expect(n).toBeGreaterThan(0); expect(s.thumbs.size).toBe(n);
    await page.reload(); await expect(view(page).locator('[data-lw-new]')).toBeVisible(); await expect(img).toHaveAttribute('src', /^blob:/);
    expect(asked.length).toBe(n); expect(errors).toEqual([]);
  });

  test('한 그루: 사진 크게·이름·한 줄·[＋ 기록]·상태 칩·더 적기, 기록은 날짜 머리 + 사진 크게(최신 위), 뒤로가기 = 목록 → 앞 화면', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '?view=home' });
    await page.evaluate(() => window.KPTURouter.go('plants', { source: 'delegated' }));
    await expect(cards(page)).toHaveCount(3);
    await openPlant(page, 201);
    const hero = await detail(page).locator('.lw-hero').boundingBox();
    expect(hero.width).toBeGreaterThanOrEqual(width < 761 ? width - 60 : 280); expect(hero.height).toBeGreaterThan(150);
    await expect(detail(page).locator('.lw-hero img')).toHaveCount(1);
    const facts = detail(page).locator('[data-lw-facts]');
    await expect(facts).toContainText('P-001'); await expect(facts).toContainText('집 거실'); await expect(facts).toContainText('들인 지 3개월');
    await expect(facts).not.toContainText('물 '); await expect(facts).toContainText('키 40cm');
    await expect(detail(page)).not.toContainText('본문이 없는 노트'); await expect(detail(page)).not.toContainText('관련');
    await expect(detail(page).locator('[data-lp-water-open]')).toHaveCount(0); await expect(detail(page).locator('[data-lp-rec-new]')).toBeVisible();
    await expect(detail(page).locator('[data-lp-state]')).toHaveText(['좋음', '보통', '나쁨']);
    await expect(detail(page).locator('.lp-day-head')).toHaveText(['2026. 10. 3. (토)', '2026. 9. 20. (일)']);
    await expect(detail(page).locator('[data-lp-day="2026-09-20"] .lp-memo')).toHaveText('새 잎이 났어요');
    await expect(detail(page).locator('[data-lp-day="2026-09-20"] .lp-photo img')).toHaveCount(1);
    const shot = await detail(page).locator('[data-lp-day="2026-09-20"] .lp-photo').boundingBox();
    const room = await detail(page).locator('[data-lp-day="2026-09-20"] .lp-top').boundingBox();
    expect(shot.width).toBeLessThanOrEqual(330); expect(shot.width).toBeGreaterThan(Math.min(330, room.width * 0.84) - 3); expect(Math.abs(shot.width / shot.height - 4 / 3)).toBeLessThan(0.03); // 카드 폭 84%·최대 330, 사진 4:3
    await expect(detail(page).locator('[data-lp-day="2026-09-20"] [data-lp-mark="measure"]')).toContainText('키 40cm');
    // 타임라인: 동그라미·날짜·⋯는 한 줄, 왼쪽 선은 기록 사이에서 끊기지 않고, 설명은 자기 사진 바로 아래 같은 카드 안.
    await expect(detail(page).locator('.lp-dot')).toHaveCount(2); await expect(detail(page).locator('[data-lp-day="2026-09-20"] [data-lp-dot]')).toHaveAttribute('data-lp-dot', 'camera'); await expect(detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-dot]')).toHaveAttribute('data-lp-dot', 'mark');
    const row = await detail(page).evaluate(el => {
      const at = q => el.querySelector(q).getBoundingClientRect(), day = '[data-lp-day="2026-09-20"]', mid = r => r.top + r.height / 2;
      const head = at(`${day} .lp-day-head`), more = at(`${day} .lp-more`), dot = at(`${day} .lp-dot`), pic = at(`${day} .lp-photo`), card = at(`${day} .lp-shot`), memo = at(`${day} .lp-memo`), prev = at('[data-lp-day="2026-10-03"] .lp-item'), own = at(`${day} .lp-item`), line = getComputedStyle(el.querySelector(`${day} .lp-item`), '::before');
      return { oneLine: Math.abs(mid(head) - mid(more)), dotLine: Math.abs(mid(head) - mid(dot)), dot: dot.width, line: line.width, gap: own.top - prev.bottom, pic: pic.top >= head.bottom, cap: memo.top >= pic.bottom - 1 && memo.bottom <= card.bottom + 1, border: getComputedStyle(el.querySelector(`${day} .lp-photo`)).borderTopWidth };
    });
    expect(row.oneLine).toBeLessThanOrEqual(1); expect(row.dotLine).toBeLessThanOrEqual(1); expect(row).toMatchObject({ dot: 20, line: '2px', pic: true, cap: true, border: '0px' }); expect(Math.abs(row.gap)).toBeLessThanOrEqual(1);
    if (width < 761) await expect(view(page).locator('[data-lw-list]')).toBeHidden(); else await expect(cards(page).first()).toBeVisible();
    expect(await over(page)).toBeLessThanOrEqual(0);
    await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(cards(page)).toHaveCount(3);
    await openPlant(page, 201); await page.keyboard.press('Escape'); await expect(detail(page)).toBeHidden(); expect(await now(page)).toBe('plants');
    await page.goBack(); await expect.poll(() => now(page)).toBe('home');
    expect(errors).toEqual([]);
  });

  test('[＋ 기록]: 날짜(달력)·표시 칩·키 숫자·코멘트·이 식물 사진 고르기 → 저장하면 기록 맨 위, 비면 안내, 수정·삭제 [되돌리기]', async ({ page }) => {
    const { errors, t, live } = await open(page, width, height);
    await openPlant(page, 203);
    await detail(page).locator('[data-lp-rec-new]').click();
    const sheet = page.locator('#lifeRecSheet');
    await expect(sheet.locator('[data-lr-day]')).toHaveAttribute('type', 'date');
    await sheet.locator('[data-lr-save]').click(); await expect(sheet.locator('[data-lr-say]')).toContainText('하나는 넣어 주세요'); expect(t.writes).toEqual([]);
    await sheet.locator('[data-lr-mark="measure"]').click(); await sheet.locator('[data-lr-num="measure"]').fill('64.5');
    await sheet.locator('[data-lr-memo]').fill('가지가 뻗었어요'); await sheet.locator('[data-lr-had] summary').click(); await sheet.locator('[data-lr-pick="f3"]').click();
    const box = await sheet.boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await sheet.locator('[data-lr-save]').click();
    await expect(sheet).toHaveCount(0);
    expect(t.writes.find(w => w.m === 'POST').body).toMatchObject({ day: TODAY, marks: ['measure'], nums: { measure: 64.5 }, memo: '가지가 뻗었어요', photo_files: ['f3'] });
    await expect(detail(page).locator('.lp-day-head').first()).toHaveText('2026. 10. 6. (화)');
    await expect(detail(page).locator('[data-lp-day="2026-10-06"] [data-lp-mark="measure"]')).toContainText('키 64.5cm'); await expect(detail(page).locator('[data-lw-facts]')).toContainText('키 64.5cm');
    await expect(detail(page).locator('[data-lp-day="2026-10-06"] .lp-photo img:not(.img-slot-preview)')).toHaveCount(1); // 사진 한 장(아래쪽이라 아직 읽는 중이면 미리보기 그림이 하나 더 붙는다 — 식물 정보 카드가 위에 생긴 뒤)
    // 수정
    await detail(page).locator('[data-lp-day="2026-10-06"] [data-lp-more]').click(); await page.getByText('수정', { exact: true }).filter({ visible: true }).first().click();
    await sheet.locator('[data-lr-memo]').fill('가지가 많이 뻗었어요'); await sheet.locator('[data-lr-save]').click(); await expect(sheet).toHaveCount(0);
    await expect(detail(page).locator('[data-lp-day="2026-10-06"] .lp-memo')).toHaveText('가지가 많이 뻗었어요'); expect(t.writes.some(w => w.m === 'PATCH' && w.body.memo === '가지가 많이 뻗었어요')).toBe(true);
    // 삭제 + 되돌리기
    await detail(page).locator('[data-lp-day="2026-10-06"] [data-lp-more]').click(); await page.getByText('삭제', { exact: true }).filter({ visible: true }).first().click();
    await expect(detail(page).locator('[data-lp-day="2026-10-06"]')).toHaveCount(0); expect(live(U(203)).length).toBe(1);
    await page.getByRole('button', { name: '되돌리기' }).last().click(); await expect(detail(page).locator('[data-lp-day="2026-10-06"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('기록 표시(요청 4901): 고르는 칩은 새순~문제 아홉 개, 물·비료는 없지만 옛 기록에는 그대로 보이고 고쳐 저장해도 남음', async ({ page }) => {
    const { errors, t } = await open(page, width, height);
    await openPlant(page, 201);
    await expect(detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-mark="water"]')).toContainText('물'); // 옛 기록의 물 표시는 그대로
    await detail(page).locator('[data-lp-rec-new]').click();
    const sheet = page.locator('#lifeRecSheet');
    await expect(sheet.locator('[data-lr-mark]')).toHaveText(['새순', '꽃눈', '개화', '열매', '낙엽', '가지치기', '분갈이', '키', '문제']);
    await expect(sheet.locator('[data-lr-mark="water"], [data-lr-mark="feed"]')).toHaveCount(0);
    for (const k of ['shoot', 'bud', 'bloom', 'fruit', 'leaf', 'prune', 'repot', 'measure', 'issue']) await expect(sheet.locator(`[data-lr-mark="${k}"] svg`)).toHaveCount(1);
    const box = await sheet.boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(await sheet.locator('.lw-chips').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.goBack(); await expect(sheet).toHaveCount(0);
    await detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-more]').click(); await page.getByText('수정', { exact: true }).filter({ visible: true }).first().click();
    await sheet.locator('[data-lr-mark="bloom"]').click(); await sheet.locator('[data-lr-add-text]').click(); await sheet.locator('[data-lr-memo]').fill('꽃이 폈어요'); await sheet.locator('[data-lr-save]').click(); await expect(sheet).toHaveCount(0);
    expect(t.writes.find(w => w.m === 'PATCH' && w.body.memo === '꽃이 폈어요').body.marks).toEqual(['bloom', 'water']);
    await expect(detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-mark]')).toHaveText([/개화/, /물/]);
    expect(errors).toEqual([]);
  });

  test('표시 한도(서버 8개): 한도에 닿으면 안 고른 칩이 흐려져 눌리지 않고, 옛 물·비료 표시도 센다', async ({ page }) => {
    const { errors } = await open(page, width, height);
    await openPlant(page, 201);
    await detail(page).locator('[data-lp-rec-new]').click();
    const sheet = page.locator('#lifeRecSheet'), keys = ['shoot', 'bud', 'bloom', 'fruit', 'leaf', 'prune', 'repot', 'measure', 'issue'];
    for (const k of keys.slice(0, 8)) await sheet.locator(`[data-lr-mark="${k}"]`).click();
    await expect(sheet.locator('[data-lr-mark="issue"]')).toBeDisabled(); await expect(sheet.locator('[data-lr-mark][aria-pressed="true"]')).toHaveCount(8);
    await sheet.locator('[data-lr-mark="shoot"]').click(); await expect(sheet.locator('[data-lr-mark="issue"]')).toBeEnabled();
    await sheet.locator('[data-lr-close]').click(); await expect(sheet).toHaveCount(0);
    // 옛 물 표시가 달린 기록: 숨은 표시 1개까지 세어 고를 수 있는 것은 7개
    await detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-more]').click(); await page.getByText('수정', { exact: true }).filter({ visible: true }).first().click();
    for (const k of keys.slice(0, 7)) await sheet.locator(`[data-lr-mark="${k}"]`).click();
    await expect(sheet.locator('[data-lr-mark="issue"]')).toBeDisabled(); await expect(sheet.locator('[data-lr-mark][aria-pressed="true"]')).toHaveCount(7);
    await expect(page.locator('.kptu-notice-text')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('그 자리 고치기: 이름·상태·장소가 서버 저장, 실패하면 되돌림', async ({ page }) => {
    const { errors, s, row: noteRow } = await open(page, width, height);
    await openPlant(page, 201);
    const d = detail(page), bad = d.locator('[data-lp-state="o_state003"]');
    await bad.click(); await expect(bad).toHaveAttribute('aria-pressed', 'true');
    await d.locator('[data-lw-title]').fill('가상 큰 몬스테라'); await page.keyboard.press('Enter');
    await d.locator('details.lw-more-box summary').click();
    await d.locator(`[data-lw-prop="${PL.place}"]`).selectOption(OFFICE);
    await expect.poll(() => noteRow(U(201)).props).toMatchObject({ [PL.state]: 'o_state003', [PL.place]: OFFICE });
    await expect.poll(() => noteRow(U(201)).title).toBe('가상 큰 몬스테라');
    expect(await over(page)).toBeLessThanOrEqual(0);
    s.fail.add('patch'); await d.locator(`[data-lp-state="${GOOD}"]`).click();
    await expect(page.locator('.kptu-notice-text').first()).toContainText('저장하지 못했어요'); await expect(d.locator(`[data-lp-state="${GOOD}"]`)).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('[＋ 새 식물]: 사진·이름·장소(전에 쓴 칩 / 직접 입력)·들인 날(달력, 기본 오늘) → 저장하면 맨 앞 카드, 이름이 비면 저장 흐림, 새 장소는 칩이 늘어남', async ({ page }) => {
    const { errors, s } = await open(page, width, height);
    await view(page).locator('[data-lw-new]').click();
    const sheet = page.locator('#lifePlantSheet'); await expect(sheet.locator('[data-ls-save]')).toBeDisabled();
    await expect(sheet.locator('[data-ls-day]')).toHaveAttribute('type', 'date'); await expect(sheet.locator('[data-ls-day]')).toHaveValue(TODAY);
    const box = await sheet.boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await expect(sheet.locator('[data-ls-place]')).toHaveText(['집 거실', '회사 자리']);
    await sheet.locator('[data-ls-file="file"]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
    await expect(sheet.locator('[data-ls-pic] img')).toHaveCount(1);
    await sheet.locator('[data-ls-name]').fill('가상 고사리'); await expect(sheet.locator('[data-ls-save]')).toBeEnabled();
    await sheet.locator('[data-ls-place-in]').fill('베란다'); await sheet.locator('[data-ls-save]').click();
    await expect(names(page).first()).toHaveText('가상 고사리');
    const made = s.notes.find(n => n.title === '가상 고사리');
    expect(made.props).toMatchObject({ [PL.start]: TODAY });
    expect(s.folders.find(f => f.id === U(1)).props_def.find(p => p.id === PL.place).options.map(o => o.name)).toEqual(['집 거실', '회사 자리', '베란다']);
    await expect.poll(() => made.attachments.length).toBe(1);
    await expect(view(page).locator('[data-lw-kind]')).toHaveText(['전체 4', '집 거실 2', '회사 자리 1', '베란다 1']);
    expect(errors).toEqual([]);
  });

  test('지우기: 카드 우클릭(PC)이 같은 메뉴, 삭제 = 노트 휴지통 + [되돌리기] · 고르기 중 뒤로가기 = 고르기만 끝', async ({ page }) => {
    const { errors, s } = await open(page, width, height);
    if (!touch) { await cards(page).first().click({ button: 'right' }); await expect(page.getByText('사진 바꾸기', { exact: true }).first()).toBeVisible(); await page.keyboard.press('Escape'); }
    await view(page).locator(`[data-lw-open="${U(201)}"]`).click({ modifiers: ['Control'] });
    await expect(view(page).locator('[data-lw-bar]')).toBeVisible();
    await page.goBack(); await expect(view(page).locator('[data-lw-bar]')).toHaveCount(0); await expect(cards(page)).toHaveCount(3); expect(await now(page)).toBe('plants');
    await view(page).locator(`[data-lw-open="${U(202)}"]`).click({ modifiers: ['Control'] }); await view(page).locator('[data-lw-pick-delete]').click();
    await expect(cards(page)).toHaveCount(2); await expect(page.locator('body')).toContainText('식물 1그루를 휴지통으로 옮겼어요'); expect(s.trash.length).toBe(1);
    await page.getByRole('button', { name: '되돌리기' }).last().click(); await expect(cards(page)).toHaveCount(3);
    expect(errors).toEqual([]);
  });

  test('노트 화면: 식물 폴더·식물은 목록과 개수에서 빠지고, 찾기에는 생활 줄로 남아 누르면 생활 › 식물의 그 한 그루', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '?view=home' });
    await page.evaluate(() => window.KPTURouter.go('basket', { source: 'delegated' })); await chooseBasketKind(page, 'note');
    const notes = page.locator('#basketView');
    await expect(notes.locator('[data-nx-count]')).toHaveText('노트 · 1');
    await expect(notes).toContainText('가상 서랍'); await expect(notes).not.toContainText('가상 식물'); await expect(notes).not.toContainText('가상 선인장');
    await page.evaluate(async () => { const m = await import('/app/screen-find.js'); m.screenFind().apply('선인장'); });
    const found = notes.locator(`[data-nx-life="${U(203)}"]`);
    await expect(found).toBeVisible(); await expect(notes.locator('#noteRows')).toContainText('생활');
    await found.click();
    await expect.poll(() => now(page)).toBe('plants'); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 선인장');
    expect(errors).toEqual([]);
  });
});

test('사진 바꾸기: 새 사진이 대표(맨 앞)가 되고 옛 사진은 기록이 쓸 수 있어 그대로 남음, 실패하면 옛 사진 그대로', async ({ page }) => {
  const { row: noteRow, s } = await open(page, 412, 860);
  await openPlant(page, 203);
  const file = { name: 'b.png', mimeType: 'image/png', buffer: PNG };
  s.fail.add('upload'); await view(page).locator('[data-lw-file]').evaluate(el => { el.click = () => {}; });
  await detail(page).locator('[data-lw-photo-set]').click(); await view(page).locator('[data-lw-file]').setInputFiles(file);
  await expect(page.locator('.kptu-notice-text').first()).toContainText('사진을 올리지 못했어요'); expect(noteRow(U(203)).attachments.map(a => a.drive_file_id)).toEqual(['f3']);
  await page.locator('.kptu-notice-action', { hasText: '다시 시도' }).click();
  await expect.poll(() => noteRow(U(203)).attachments.map(a => a.drive_file_id)).toEqual(['up2', 'f3']);
});

test('기록 표가 아직 없으면(DB 적용 전) 기록 단추 없이 식물 목록만 보임', async ({ page }) => {
  const { errors, t } = await (async () => { await page.setViewportSize({ width: 412, height: 860 }); const srv = plantsServer(page); srv.t.missing = true; const errs = []; page.on('pageerror', e => errs.push(e.message));
    await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install }); return { ...srv, errors: errs }; })();
  await expect(cards(page)).toHaveCount(3); await expect(view(page).locator('.lp-water')).toHaveCount(0); await expect(view(page).locator('.lp-foot')).toHaveCount(0);
  await openPlant(page, 201); await expect(detail(page).locator('[data-lp-water-open]')).toHaveCount(0); await expect(detail(page).locator('[data-lp-log]')).toHaveCount(0);
  expect(t.writes).toEqual([]); expect(errors).toEqual([]);
});

test('예전에 식물 틀을 깐 폴더는 열 때 저절로 생활 것이 됨(표시만 붙고 노트는 그대로, 식물 메뉴 ⋯ 없음)', async ({ page }) => {
  const { s } = await open(page, 1280, 900, { folders: [folder(1, '가상 식물', null, { props_def: garden()[0].props_def, table_view: { cols: ['x'] } }), folder(5, '가상 서랍')] });
  await expect(cards(page)).toHaveCount(3);
  expect(s.views).toEqual([{ p_id: U(1), p_view: { cols: ['x'], life: 'plants' } }]);
  await expect(view(page).locator('[data-lw-screen]')).toHaveCount(0);
  expect(s.folders.find(f => f.id === U(1)).table_view).toEqual({ cols: ['x'], life: 'plants' }); expect(s.notes.length).toBe(4); expect(s.writes).toEqual([]);
});

test('처음 쓰는 사람: 빈 화면 안내 한 줄 → 첫 [＋ 새 식물] 저장이 식물 폴더(식물 틀 칸)를 만들고 life 표시를 붙임', async ({ page }) => {
  const { s } = await open(page, 412, 860, { folders: [], notes: [], rows: [] });
  await expect(view(page)).toContainText('식물이 없어요'); await expect(view(page).locator('[data-lw-kind]')).toHaveCount(0);
  await view(page).locator('[data-lw-new]').click();
  await page.locator('#lifePlantSheet [data-ls-name]').fill('가상 허브'); await page.locator('#lifePlantSheet [data-ls-place-in]').fill('집 창가'); await page.locator('#lifePlantSheet [data-ls-save]').click();
  await expect(names(page)).toHaveText(['가상 허브']);
  const root = s.folders.find(f => f.name === '식물');
  expect(root.table_view.life).toBe('plants'); expect(root.props_def.map(p => p.name)).toEqual(['번호', '종류', '심은 때', '장소', '상태', '문제']);
  expect(root.props_def.find(p => p.name === '장소').options.map(o => o.name)).toEqual(['집 창가']);
});

test('식물 폴더가 둘이면 노트가 많은 쪽을 생활 식물로 삼고 알림 한 줄', async ({ page }) => {
  const def = garden()[0].props_def;
  const { s } = await open(page, 1280, 900, { folders: [folder(1, '가상 식물', null, { props_def: def }), folder(7, '가상 화분', null, { props_def: def }), folder(5, '가상 서랍')], notes: [...plants().slice(0, 3), note(U(210), '가상 고사리', U(7), { props: {} })] });
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator('.kptu-notice-text').first()).toContainText('식물 폴더 2개 중 가상 식물를 생활에서 관리해요');
  expect(s.views).toEqual([{ p_id: U(1), p_view: { life: 'plants' } }]);
});

test('대표 사진 선택: 큰 사진을 누르면 기록 사진 중에서 고르고, 기록 ⋯에서 바로 대표로, 되돌리기·실패하면 앞 사진', async ({ page }) => {
  const { row: noteRow, s, errors } = await open(page, 412, 860), ids = () => noteRow(U(201)).attachments.map(a => a.drive_file_id), sheet = page.locator('#lifeCoverSheet');
  await openPlant(page, 201); expect(ids()).toEqual(['f1', 'f2']);
  await detail(page).locator('[data-lw-photo-set]').click();
  await expect(sheet.locator('[data-lc-pick]')).toHaveCount(2); await expect(sheet.locator('[data-lc-pick="f1"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await over(page)).toBeLessThanOrEqual(0);
  await detail(page).locator('.lp-photo').first().evaluate(el => { el.dataset.same = '1'; });
  await sheet.locator('[data-lc-pick="f2"]').click(); await expect(sheet).toHaveCount(0);
  await expect(detail(page).locator('[data-lw-hero]')).toHaveAttribute('data-look', 'f2'); await expect.poll(ids).toEqual(['f2', 'f1']);
  await expect(detail(page).locator('.lp-photo[data-same="1"]')).toHaveCount(1); // 기록 사진은 다시 그리지 않는다(자리 흔들림 없음)
  await page.getByRole('button', { name: '되돌리기' }).last().click();
  await expect(detail(page).locator('[data-lw-hero]')).toHaveAttribute('data-look', 'f1'); await expect.poll(ids).toEqual(['f1', 'f2']);
  await detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-more]').click(); await expect(page.getByText('수정', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('대표 사진으로', { exact: true }).filter({ visible: true })).toHaveCount(0); await page.keyboard.press('Escape');
  await detail(page).locator('[data-lp-day="2026-09-20"] [data-lp-more]').click(); await page.getByText('대표 사진으로', { exact: true }).filter({ visible: true }).first().click();
  await expect(detail(page).locator('[data-lw-hero]')).toHaveAttribute('data-look', 'f2'); await expect.poll(ids).toEqual(['f2', 'f1']);
  expect(s.uploads?.length || 0).toBe(0); expect(errors).toEqual([]);
});

test('대표 사진 선택이 저장되지 않으면 앞 대표 사진으로 돌아간다', async ({ page }) => {
  const { row: noteRow } = await open(page, 412, 860); await openPlant(page, 201);
  await page.route(url => url.pathname.endsWith('/rest/v1/app_notes'), (r, q) => q.method() === 'PATCH' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' }) : r.fallback());
  await detail(page).locator('[data-lw-photo-set]').click(); await page.locator('#lifeCoverSheet [data-lc-pick="f2"]').click();
  await expect(detail(page).locator('[data-lw-hero]')).toHaveAttribute('data-look', 'f1'); expect(noteRow(U(201)).attachments.map(a => a.drive_file_id)).toEqual(['f1', 'f2']);
});

for (const [label, width, height] of [['폰 412', 412, 860], ['PC 1280', 1280, 900]]) test(`기록 합치기(${label}): 고른 기록의 사진·글이 이 기록으로 모이고 고른 기록은 휴지통, 다른 날 표시는 날짜와 함께 글로 남음, 되돌리기`, async ({ page }) => {
  const { t, live, errors } = await open(page, width, height), sheet = page.locator('#lifeMergeSheet'), before = structuredClone(live(U(201)));
  await openPlant(page, 201);
  await detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-more]').click(); await page.getByText('다른 기록 합치기', { exact: true }).filter({ visible: true }).first().click();
  await expect(sheet).toContainText('2026. 10. 3. (토) 기록에 합치기'); await expect(sheet.locator('[data-lm-pick]')).toHaveCount(1); await expect(sheet.locator('[data-lm-save]')).toBeDisabled();
  expect(await over(page)).toBeLessThanOrEqual(0);
  await sheet.locator('[data-lm-pick]').click(); await sheet.locator('[data-lm-save]').click(); await expect(sheet).toHaveCount(0);
  await expect(detail(page).locator('[data-lp-day]')).toHaveCount(1); const day = detail(page).locator('[data-lp-day="2026-10-03"]');
  await expect(day.locator('.lp-photo')).toHaveCount(1); await expect(day.locator('.lp-memo')).toHaveText('2026. 9. 20. (일) 키 40cm · 새 잎이 났어요'); await expect(day.locator('[data-lp-mark]')).toHaveCount(1);
  expect(live(U(201)).map(r => [r.day, r.marks, r.photo_files])).toEqual([['2026-10-03', ['water'], ['f2']]]);
  await page.getByRole('button', { name: '되돌리기' }).last().click();
  await expect(detail(page).locator('[data-lp-day]')).toHaveCount(2);
  const pick = r => [r.id, r.day, r.marks, r.nums, r.memo, r.photo_files]; expect(live(U(201)).map(pick)).toEqual(before.map(pick)); expect(t.writes.some(w => w.m === 'POST')).toBe(false); expect(errors).toEqual([]);
});

test('기록 합치기가 저장되지 않으면 아무것도 옮기지 않는다', async ({ page }) => {
  const { t, live } = await open(page, 412, 860); await openPlant(page, 201);
  await detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-more]').click(); await page.getByText('다른 기록 합치기', { exact: true }).filter({ visible: true }).first().click();
  t.fail.add('PATCH'); const sheet = page.locator('#lifeMergeSheet'); await sheet.locator('[data-lm-pick]').click(); await sheet.locator('[data-lm-save]').click();
  await expect(sheet.locator('[data-lm-say]')).not.toHaveText(''); expect(live(U(201)).length).toBe(2); expect(t.writes.filter(w => w.m === 'PATCH').length).toBe(1);
});

for (const [label, width, height, touch] of SIZES) test(`내 식물·길에서 본 식물(${label}): ⋯로 옮기면 '구분' 칸이 생기고 목록이 나뉨, 길에서 본 쪽은 물·번호 없이 사진 수와 마지막 날, 되돌리기`, async ({ page }) => {
  const { s, t, row: noteRow, errors } = await open(page, width, height), tab = k => view(page).locator(`[data-lp-group="${k}"]`);
  await expect(tab('mine')).toHaveText('내 식물 3'); await expect(tab('seen')).toHaveText('길에서 본 0'); await expect(tab('mine')).toHaveAttribute('aria-pressed', 'true');
  const tops = await view(page).locator('.lw-head').first().evaluate(el => [...el.children].filter(c => getComputedStyle(c).position !== 'fixed' /* LOOK-다섯가지 ④: 폰 [+]는 떠 있다 */).map(c => { const r = c.getBoundingClientRect(); return [Math.round(r.top + r.height / 2), r.right <= innerWidth]; }));
  expect(new Set(tops.map(x => x[0])).size).toBe(1); expect(tops.every(x => x[1])).toBe(true); expect(await over(page)).toBeLessThanOrEqual(0);
  await openPlant(page, 201); await detail(page).locator('[data-lw-more]').click(); await page.getByText('길에서 본 식물로 옮기기', { exact: true }).filter({ visible: true }).first().click();
  await expect(detail(page).locator('[data-lp-water-open]')).toHaveCount(0); await expect(detail(page).locator('[data-lp-state]')).toHaveCount(0); await expect(detail(page).locator('[data-lw-facts]')).toHaveText(/사진 2장.*2026\. 10\. 3\./);
  await page.goBack(); await expect(tab('seen')).toHaveText('길에서 본 1'); await expect(tab('mine')).toHaveText('내 식물 2'); await expect(names(page)).toHaveText(['가상 고무나무', '가상 선인장']);
  const prop = s.folders.find(f => f.id === U(1)).props_def.find(p => p.name === '구분'); expect(prop.options.map(o => o.name)).toEqual(['내 식물', '길에서 본 식물']);
  await expect.poll(() => noteRow(U(201)).props[prop.id]).toBe(prop.options[1].id);
  await tab('seen').click(); await expect(names(page)).toHaveText(['가상 몬스테라']); await expect(view(page).locator('[data-lp-water]')).toHaveCount(0); await expect(view(page).locator('.lp-no')).toHaveCount(0);
  await expect(view(page).locator('.lp-sub')).toHaveText('사진 2장 · 2026. 10. 3.'); await expect(view(page).locator('[data-lw-kind]')).toHaveCount(0); expect(await over(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: '되돌리기' }).last().click(); await expect(tab('seen')).toHaveText('길에서 본 0'); await expect(view(page)).toContainText('길에서 본 식물 없음');
  await expect.poll(() => noteRow(U(201)).props[prop.id]).toBeUndefined(); expect(t.writes).toEqual([]); expect(errors).toEqual([]);
});

test('길에서 본 쪽에서 [＋ 새 식물]은 길에서 본 식물로 들어가고 들인 날·장소를 묻지 않는다', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860); await view(page).locator('[data-lp-group="seen"]').click(); await view(page).locator('[data-lw-new]').click();
  const sheet = page.locator('#lifePlantSheet'); await expect(sheet.locator('[data-ls-day]')).toBeHidden(); await expect(sheet.locator('[data-ls-place-in]')).toBeHidden();
  await sheet.locator('[data-ls-name]').fill('가상 능소화'); await sheet.locator('[data-ls-save]').click();
  await expect(names(page)).toHaveText(['가상 능소화']); await expect(view(page).locator('[data-lp-group="seen"]')).toHaveText('길에서 본 1');
  const prop = s.folders.find(f => f.id === U(1)).props_def.find(p => p.name === '구분'); expect(s.notes.find(n => n.title === '가상 능소화').props).toEqual(expect.objectContaining({ [prop.id]: prop.options[1].id })); expect(errors).toEqual([]);
});

test('장소를 저장하는 중에 누른 상태가 저장에 실패하면 상태만 되돌리고 장소는 남는다', async ({ page }) => {
  const { row: noteRow } = await open(page, 412, 915);
  await openPlant(page, 201);
  const d = detail(page), good = d.locator(`[data-lp-state="${GOOD}"]`), bad = d.locator('[data-lp-state="o_state003"]');
  await bad.click(); await expect.poll(() => noteRow(U(201)).props[PL.state]).toBe('o_state003');
  await d.locator('details.lw-more-box summary').click();
  let n = 0, go; const gate = new Promise(r => { go = r; });
  await page.route('**/rest/v1/**', async route => {
    if (route.request().method() !== 'PATCH' || !/app_notes/.test(route.request().url())) return route.fallback();
    if (n++ === 0) { await gate; return route.fallback(); }
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"fail"}' });
  });
  await d.locator(`[data-lw-prop="${PL.place}"]`).selectOption(OFFICE);
  await expect.poll(() => n).toBe(1);
  await good.click(); await expect(good).toHaveAttribute('aria-pressed', 'true');
  go();
  await expect(page.locator('.kptu-notice-text').first()).toContainText('저장하지 못했어요');
  await expect(good).toHaveAttribute('aria-pressed', 'false'); await expect(bad).toHaveAttribute('aria-pressed', 'true');
  await expect(d.locator(`[data-lw-prop="${PL.place}"]`)).toHaveValue(OFFICE);
  expect(noteRow(U(201)).props).toMatchObject({ [PL.state]: 'o_state003', [PL.place]: OFFICE });
});

// 식물 통째로 합치기(life-plants-join.js): 고른 식물의 기록·사진이 이 식물로 오고, 고른 식물은 휴지통, 되돌리기로 모두 제자리. 가짜 식물만.
test('식물 합치기: ⋯ [다른 식물 합치기] → 고르면 기록·사진이 이 식물로, 고른 식물은 휴지통, [되돌리기]로 제자리', async ({ page }) => {
  const { s, t, live, row: noteRow, errors } = await open(page, 1280, 900), sheet = page.locator('#lifeJoinSheet');
  await openPlant(page, 202);
  await detail(page).locator('[data-lw-more]').click(); await page.getByText('다른 식물 합치기', { exact: true }).filter({ visible: true }).first().click();
  await expect(sheet.locator('[data-lj-pick]')).toHaveCount(2); await expect(sheet.locator('[data-lj-save]')).toBeDisabled();
  await sheet.locator('[data-lj-find]').fill('몬스'); await expect(sheet.locator('[data-lj-item]:visible')).toHaveCount(1);
  await sheet.locator(`[data-lj-pick="${U(201)}"]`).click(); await sheet.locator('[data-lj-save]').click(); await expect(sheet).toHaveCount(0);
  await expect(page.locator('body')).toContainText('가상 고무나무에 합쳤어요. 기록 2개를 옮기고 합친 식물은 휴지통으로 옮겼어요');
  await expect.poll(() => live(U(202)).length).toBe(2); expect(live(U(201)).length).toBe(0);
  expect(noteRow(U(202)).attachments.map(f => f.drive_file_id)).toEqual(['f1', 'f2']); expect(noteRow(U(202)).props[PL.place]).toBe(OFFICE); expect(s.trash.map(n => n.id)).toEqual([U(201)]);
  await expect(cards(page)).toHaveCount(2);
  await page.getByRole('button', { name: '되돌리기' }).last().click();
  await expect(cards(page)).toHaveCount(3); await expect.poll(() => live(U(201)).length).toBe(2); await expect.poll(() => live(U(202)).length).toBe(0);
  // 되돌려도 이 식물에 모아 둔 사진 연결·채운 칸은 남는다 → 그 사실을 한 줄로 알린다(요청 4989번 ②). 끝난 합치기의 이어 하기 표시는 남지 않는다.
  await expect(page.locator('body')).toContainText('가상 고무나무에 모아 둔 것(사진 연결'); await expect(page.locator('body')).toContainText('그대로 있어요');
  expect(noteRow(U(202)).metadata?.plant_join).toBeUndefined();
  expect(errors).toEqual([]);
});

test('식물 합치기: 기록을 옮기다 막히면 사진·칸은 모아 두고 아무것도 잃지 않는다', async ({ page }) => {
  const { s, t, live } = await open(page, 1280, 900), sheet = page.locator('#lifeJoinSheet');
  await openPlant(page, 202);
  await detail(page).locator('[data-lw-more]').click(); await page.getByText('다른 식물 합치기', { exact: true }).filter({ visible: true }).first().click();
  t.fail.add('POST'); await sheet.locator(`[data-lj-pick="${U(201)}"]`).click(); await sheet.locator('[data-lj-save]').click();
  await expect(page.locator('body')).toContainText('기록을'); await expect(cards(page)).toHaveCount(3);
  expect(live(U(201)).length).toBe(2); expect(s.trash.length).toBe(0);
});

test('식물 합치기: 옛 기록을 휴지통으로 보낸 답만 끊겨도 합치기가 끝나고 기록이 이 식물에 다 보인다', async ({ page }) => {
  const { s, t, live } = await open(page, 1280, 900), sheet = page.locator('#lifeJoinSheet');
  await openPlant(page, 202);
  await detail(page).locator('[data-lw-more]').click(); await page.getByText('다른 식물 합치기', { exact: true }).filter({ visible: true }).first().click();
  t.lose = ({ m, body }) => m === 'PATCH' && !!body.deleted_at;
  await sheet.locator(`[data-lj-pick="${U(201)}"]`).click(); await sheet.locator('[data-lj-save]').click();
  await expect(page.locator('body')).toContainText('가상 고무나무에 합쳤어요'); expect(live(U(202)).length).toBe(2); expect(live(U(201)).length).toBe(0); expect(s.trash.map(n => n.id)).toEqual([U(201)]);
  await expect(detail(page).locator('[data-lp-item]')).toHaveCount(2);
});

test('식물 합치기: 첫 저장이 막히면 일상어로 알리고 서버 글은 보이지 않는다', async ({ page }) => {
  const { s, live } = await open(page, 1280, 900), sheet = page.locator('#lifeJoinSheet');
  await openPlant(page, 202);
  await detail(page).locator('[data-lw-more]').click(); await page.getByText('다른 식물 합치기', { exact: true }).filter({ visible: true }).first().click();
  await sheet.locator(`[data-lj-pick="${U(201)}"]`).click(); s.fail.add('patch'); await sheet.locator('[data-lj-save]').click();
  await expect(page.locator('.kptu-notice-text')).toHaveText('사진과 칸을 모으지 못했어요. 다시 시도해 주세요.');
  expect(live(U(201)).length).toBe(2); expect(s.trash.length).toBe(0);
});

test('식물 합치기: 대표에서 뺀 사진은 고르는 판에 안 보이고, 합친 뒤에도 대표로 되살아나지 않는다', async ({ page }) => {
  const { row: noteRow, errors } = await open(page, 1280, 900), sheet = page.locator('#lifeJoinSheet');
  Object.assign(noteRow(U(201)), { metadata: { ...noteRow(U(201)).metadata, plant_cover_off: ['f1'] } });
  await page.reload(); await openPlant(page, 202);
  await detail(page).locator('[data-lw-more]').click(); await page.getByText('다른 식물 합치기', { exact: true }).filter({ visible: true }).first().click();
  await expect(sheet.locator(`[data-lj-pick="${U(201)}"] .lp-merge-text span`)).toHaveText('집 거실'); // 장소 이름(객체 글자 아님)
  await expect(sheet.locator(`[data-lj-pick="${U(201)}"] [data-diary-photo]`)).toHaveAttribute('data-diary-photo', 'f2');
  await sheet.locator(`[data-lj-pick="${U(201)}"]`).click(); await sheet.locator('[data-lj-save]').click(); await expect(sheet).toHaveCount(0);
  await expect.poll(() => noteRow(U(202)).metadata?.plant_cover_off).toEqual(['f1']);
  expect(errors).toEqual([]);
});
