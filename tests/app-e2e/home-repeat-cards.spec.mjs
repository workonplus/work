import { segFill } from './helpers/seg-fill.mjs';
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, gotoRepeatDetail } from './helpers/repeat-server.mjs';
// 요청 #4314(HABITCARD) → HABITAPPLY(확정 시안 가안, 12/15): 습관 시트 = 습관마다 모양에 맞는 카드(식사 표·음주/근력 달력·달리기 막대·체크 칸), 카드를 누르면 세부(달력·지난 날짜 기록).
// 글 계산은 tests/habit-view-model.test.mjs, 시안과 똑같은지는 habit-view-match.spec.mjs. 가짜 서버·가짜 이름만.
// 시계 2026-10-06(화) 10:00 KST: 이번 주 10-04(일)~, 지난주 09-27~10-03(요청 4599: 일요일 시작), 30일 09-07~10-06.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const writes = s => s.calls.filter(c => c.method !== 'GET');
const meal = (id, day, kcal, p) => E(id, 'm', day, 'meal', { slot: 'lunch', items: [{ name: '가상 밥', amount: '1인분', kcal, carb_g: 200, protein_g: p, fat_g: 60 }] });
const TRACKS = [
  T('m', '식사', { shape: 'meal', cadence: 'log', fields: { goal: { kcal: 2000, protein_g: 100 } } }),
  T('r', '달리기', { shape: 'distance', cadence: 'weekly_n', per_week: 3, sort: 1 }),
  T('w', '웨이트', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 2 }),
  T('d', '음주', { shape: 'drink', cadence: 'log', sort: 3 }),
  T('b', '물 마시기', { fields: { number_unit: '잔' }, sort: 4 }),
  T('c', '책 읽기', { cadence: 'weekly_n', per_week: 3, sort: 5 }),
];
const ENTRIES = [
  meal('m1', '2026-10-06', 1800, 50), meal('m2', '2026-10-05', 2200, 110), meal('m3', '2026-09-30', 1000, 50),
  E('r1', 'r', '2026-10-05', 'distance', { sport: 'run', meters: 5000, seconds: 1500 }), E('r2', 'r', '2026-10-02', 'distance', { sport: 'run', meters: 10000, seconds: 3000 }),
  E('w1', 'w', '2026-10-05', 'sets', { exercise: '가상 스쿼트', sets: [{ kg: 60, reps: 10 }, { kg: 80, reps: 5 }] }),
  E('d1', 'd', '2026-10-04', 'drink', { items: [{ type: 'beer', unit: 'glass', n: 2 }] }),
];
const CHECKS = [{ track_id: 'b', day: '2026-10-06', num: 4 }, { track_id: 'b', day: '2026-10-05', num: 6 }, { track_id: 'c', day: '2026-10-05' },
  ...ENTRIES.filter(e => e.track_id !== 'm').map(e => ({ track_id: e.track_id, day: e.day })), ...ENTRIES.filter(e => e.track_id === 'm').map(e => ({ track_id: 'm', day: e.day }))];

async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, entries: ENTRIES, checks: CHECKS, ...opts });
  const home = await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount((opts.tracks || TRACKS).length);
  return { ...srv, home, errors };
}
const openSheet = async page => { await line(page).locator('[data-repeat-open]').click(); const s = sheetBox(page); await expect(s).toHaveCount(1); await page.waitForTimeout(250); return s; };
const card = (sheet, id) => sheet.locator(`[data-repeat-card-item="${id}"]`);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const stack = page => page.evaluate(() => Object.keys(history.state || {}).filter(k => /^kptu(BottomSheet|RepeatDetail|RepeatField)$/.test(k)));

for (const [width, height] of [[412, 915], [884, 915], [1280, 900]]) {
  test(`${width}: 습관마다 모양에 맞는 카드(확정 시안 가안) — 띠 색은 모양별, 볼 숫자 칩·14일 막대 없음, 쓰기 요청 없음`, async ({ page }) => {
    const f = await boot(page, width, height);
    const sheet = await openSheet(page);
    await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(6);
    await expect(sheet.locator('[data-repeat-item]')).toHaveCount(0);
    await expect(sheet.locator('[data-repeat-metric], .hrp-num, .hrp-bar')).toHaveCount(0); // 옛 카드(숫자 셋·14일 막대·볼 숫자 칩)는 없다
    await expect(sheet.locator('.hv-sheet-head b')).toHaveText('습관');
    // 모양별 그림: 식사 = 오늘 4칸 + 7일 표, 음주·근력 = 5주 달력(누르는 칸), 달리기 = 이번 주·지난주 + 8주 막대, 숫자 칸(목표 없음)·체크 = 4주 칸
    await expect(card(sheet, 'm').locator('.hv-td-i')).toHaveCount(4);
    await expect(card(sheet, 'm').locator('.hv-td-v').first()).toHaveText('1,800/2,000');
    await expect(card(sheet, 'm').locator('.hv-mt .hv-rl')).toHaveText(['열량', '단백질']); // 목표가 있는 줄만
    await expect(card(sheet, 'd').locator('.hv-dcal [data-hv-drink]')).toHaveCount(31);
    await expect(card(sheet, 'd').locator('[data-hv-drink="2026-10-04"]')).toHaveAttribute('aria-label', '10/4 적당히'); // 단계 없는 옛 기록 = 적당히
    await expect(card(sheet, 'w').locator('.hv-dcal.hv-wc [data-hv-paint]')).toHaveCount(31);
    await expect(card(sheet, 'w').locator('.hv-wn')).toHaveText(['0회', '0회', '0회', '0회', '1회']);
    await expect(card(sheet, 'r').locator('.hv-cmp-v')).toHaveText(['5km', '10km']);
    await expect(card(sheet, 'r').locator('.hv-bar')).toHaveCount(8);
    await expect(card(sheet, 'b').locator('.hv-wg .hv-sum')).toHaveCount(4);
    await expect(card(sheet, 'c').locator('.hv-cmp-v').first()).toHaveText('연속 1일');
    // 띠 색: 모양마다 다르다(식사·음주·달리기·근력·체크)
    const bars = await sheet.locator('.hv-card[data-repeat-card-item]').evaluateAll(els => els.map(e => getComputedStyle(e).borderLeftColor));
    expect(new Set(bars.slice(0, 5)).size).toBe(5);
    expect(await noOverflow(page)).toBe(true);
    const box = await sheet.boundingBox();
    for (const id of ['m', 'r', 'w', 'd', 'b', 'c']) { const b = await card(sheet, id).boundingBox(); expect(b.x).toBeGreaterThanOrEqual(box.x - 1); expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1); }
    // 폰 412는 한 줄, 폴드·PC는 두 줄
    const xs = new Set(await sheet.locator('.hv-card[data-repeat-card-item]').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().x))));
    expect(xs.size).toBe(width === 412 ? 1 : 2);
    expect(writes(f.state)).toEqual([]);
    expect(f.errors).toEqual([]);
  });
}

test('412: 음주 달력 칸 = 조금 → 적당히 → 많이 → 안 마심(서버 했음 줄 num), 안 마심은 알림 [되돌리기], 옛 잔 수 기록 줄은 그대로', async ({ page }) => {
  const f = await boot(page, 412, 915);
  const sheet = await openSheet(page);
  const cell = d => card(sheet, 'd').locator(`[data-hv-drink="${d}"]`);
  await cell('2026-10-05').click();
  await expect(cell('2026-10-05')).toHaveAttribute('aria-label', '10/5 조금');
  await expect(cell('2026-10-05')).toBeFocused();
  await expect.poll(() => f.state.checks.find(c => c.track_id === 'd' && c.day === '2026-10-05')?.num).toBe(1);
  await cell('2026-10-05').click();
  await expect(cell('2026-10-05')).toHaveAttribute('aria-label', '10/5 적당히');
  await expect.poll(() => f.state.checks.find(c => c.track_id === 'd' && c.day === '2026-10-05')?.num).toBe(2);
  // 단계 없는 옛 날(10/4, 잔 수 기록 줄 있음) = 적당히 → 많이 → 안 마심
  await cell('2026-10-04').click();
  await expect(cell('2026-10-04')).toHaveAttribute('aria-label', '10/4 많이');
  await cell('2026-10-04').click();
  await expect(cell('2026-10-04')).toHaveAttribute('aria-label', '10/4 안 마심');
  await expect.poll(() => f.state.checks.some(c => c.track_id === 'd' && c.day === '2026-10-04')).toBe(false);
  expect(f.state.entries.filter(e => e.track_id === 'd')).toHaveLength(1); // 옛 기록 줄은 지우지도 바꾸지도 않는다
  expect(writes(f.state).filter(c => c.path.endsWith('/app_repeat_entries'))).toEqual([]);
  await page.locator('.kptu-undo-notice [data-undo-action], .kptu-notice-undo').first().click();
  await expect(cell('2026-10-04')).toHaveAttribute('aria-label', '10/4 많이');
  await expect.poll(() => f.state.checks.find(c => c.track_id === 'd' && c.day === '2026-10-04')?.num).toBe(3);
  await expect(card(sheet, 'd').locator('[data-hv-drink="2026-10-07"]')).toHaveCount(0); // 앞날은 누르는 칸이 아니다
  expect(f.errors).toEqual([]);
});

test('412: 근력 달력 칸 = 한 날 칠하기 ↔ 지우기(했음 줄), 그 주 횟수·주 n회 채운 주 강조, 무게·횟수 기록 줄은 그대로', async ({ page }) => {
  const f = await boot(page, 412, 915);
  const sheet = await openSheet(page);
  const cell = d => card(sheet, 'w').locator(`[data-hv-paint="${d}"]`);
  await cell('2026-10-06').click();
  await expect(cell('2026-10-06')).toHaveAttribute('aria-label', '10/6 함');
  await cell('2026-10-01').click(); await cell('2026-10-02').click(); await cell('2026-10-03').click();
  await expect(card(sheet, 'w').locator('.hv-wn').nth(3)).toHaveText('3회');
  await expect(card(sheet, 'w').locator('.hv-wn').nth(3)).toHaveClass(/hv-hit/);
  await expect.poll(() => f.state.checks.filter(c => c.track_id === 'w').length).toBe(5);
  // 무게 기록이 있는 날(10/5)을 지우면 기록 줄은 그대로, 알림 [되돌리기]
  await cell('2026-10-05').click();
  await expect(cell('2026-10-05')).toHaveAttribute('aria-label', '10/5 안 함');
  expect(f.state.entries.filter(e => e.track_id === 'w')).toHaveLength(1);
  await page.locator('.kptu-undo-notice [data-undo-action], .kptu-notice-undo').first().click();
  await expect(cell('2026-10-05')).toHaveAttribute('aria-label', '10/5 함');
  expect(f.errors).toEqual([]);
});

test('412: 카드 → 세부(달력) → 뒤로가기는 카드 목록, 한 번 더 → 시트 닫힘 / 세부의 ‹ 습관 단추 / 세부에서 지난 날짜 기록', async ({ page }) => {
  const f = await boot(page, 412, 915);
  const sheet = await openSheet(page);
  expect(await stack(page)).toEqual(['kptuBottomSheet']);
  await card(sheet, 'm').locator('[data-repeat-card]').click();
  await expect(sheet.locator('[data-repeat-item="m"] .hv-cal')).toBeVisible();
  await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(0);
  await expect(sheet.locator('.hv-detail-head .hv-c-name')).toHaveText('식사');
  await expect(sheet.locator('[data-repeat-new]')).toHaveCount(0); // [+ 습관]은 카드 목록에만
  await expect(sheet.locator('[data-repeat-trash]')).toHaveCount(0);
  expect(await stack(page)).toEqual(expect.arrayContaining(['kptuBottomSheet', 'kptuRepeatDetail']));
  // 지난 날짜 기록(#4310)은 세부 달력에서.
  await sheet.locator('[data-repeat-item="m"] [data-repeat-day="2026-10-05"]').click();
  await expect(sheet.locator('[data-repeat-item="m"] [data-repeat-pick-panel] [data-repeat-pick-day]')).toHaveText('10월 5일');
  // 뒤로가기 한 번 = 카드 목록(시트는 열린 채), 그 카드에 초점.
  await page.evaluate(() => history.back());
  await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(6);
  await expect(sheet.locator('[data-repeat-item]')).toHaveCount(0);
  await expect(sheetBox(page)).toHaveCount(1);
  expect(await stack(page)).toEqual(['kptuBottomSheet']);
  // 세부의 [‹ 습관] 단추도 같다(브라우저 기록 한 칸을 같이 걷음).
  await card(sheet, 'r').locator('[data-repeat-card]').click();
  await expect(sheet.locator('[data-repeat-item="r"]')).toBeVisible();
  await sheet.locator('[data-repeat-detail-back]').click();
  await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(6);
  await expect(card(sheet, 'r').locator('[data-repeat-card]')).toBeFocused();
  await expect.poll(() => stack(page)).toEqual(['kptuBottomSheet']);
  // 한 번 더 뒤로가기 = 시트 닫힘.
  await page.evaluate(() => history.back());
  await expect(sheetBox(page)).toHaveCount(0);
  expect(await stack(page)).toEqual([]);
  expect(writes(f.state)).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('412: 세부에서 시트를 닫아도(Esc·바깥) 남는 기록 칸이 없다', async ({ page }) => {
  const f = await boot(page, 412, 915);
  const sheet = await openSheet(page);
  await gotoRepeatDetail(sheet, 'w');
  await page.keyboard.press('Escape');
  await expect(sheetBox(page)).toHaveCount(0);
  await expect.poll(() => stack(page)).toEqual([]);
  // 다시 열면 카드 목록부터.
  await line(page).locator('[data-repeat-open]').click();
  await expect(sheetBox(page).locator('[data-repeat-card-item]')).toHaveCount(6);
  expect(f.errors).toEqual([]);
});

test('1280: PC 떠 있는 창도 카드 목록 → 세부 → [‹ 습관], 창을 닫으면 기록 칸이 남지 않음', async ({ page }) => {
  const f = await boot(page, 1280, 900);
  const sheet = await openSheet(page);
  await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(6);
  await gotoRepeatDetail(sheet, 'r');
  await expect(sheet.locator('[data-repeat-item="r"] .hv-cal')).toBeVisible();
  await sheet.locator('[data-repeat-detail-back]').click();
  await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(6);
  await gotoRepeatDetail(sheet, 'r');
  await page.keyboard.press('Escape');
  await expect(sheetBox(page)).toHaveCount(0);
  await expect.poll(() => stack(page)).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('412: 기록이 없는 습관 카드는 제목 줄 + 아직 기록 없음 한 줄(빈 막대·– 칸 없음), 음주·근력은 기록이 없어도 달력(적는 칸), 넘침 없음', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [T('a', '가상 걷기', { shape: 'distance', cadence: 'weekly_n', per_week: 3 }), T('c', '책 읽기', { sort: 1 }), T('d', '음주', { shape: 'drink', cadence: 'log', sort: 2 })], entries: [], checks: [] });
  const sheet = await openSheet(page);
  await expect(card(sheet, 'a').locator('[data-hv-empty]')).toHaveText('아직 기록 없음');
  await expect(card(sheet, 'a').locator('.hv-bar, .hv-cmp')).toHaveCount(0);
  await expect(card(sheet, 'c').locator('[data-hv-empty]')).toHaveText('아직 기록 없음');
  await expect(card(sheet, 'd').locator('[data-hv-drink]')).toHaveCount(31);
  expect(await noOverflow(page)).toBe(true);
  expect(f.errors).toEqual([]);
});

test('412: 습관이 없으면 카드도 없고 [+ 습관]만 — 만들기 창은 카드 목록 위에서 열림', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [], entries: [], checks: [] });
  await expect(line(page).locator('[data-repeat-new]')).toHaveText('+ 습관');
  await line(page).locator('[data-repeat-new]').click();
  const sheet = sheetBox(page);
  await expect(sheet.locator('[data-repeat-form]')).toBeVisible();
  await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

// HABITAPPLY(확정 시안 설정 화면): [수정] = 습관별 설정(이름·주 n회 − +·자주·하루 목표) → [저장]은 표 고치기 한 번(모양 그대로), [취소]·‹ 는 세부로.
test('412: 설정 — 근력 주 n회 − +, 독서 매일 ↔ 주 몇 번, 걸음 하루 목표, 취소는 아무것도 안 바뀜', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [...TRACKS, T('s', '가상 걸음', { fields: { number_unit: '보', goal: { num: 8000 } }, sort: 6 })] });
  const sheet = await openSheet(page);
  const patches = () => f.state.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_tracks'));
  const edit = async id => { await gotoRepeatDetail(sheet, id); await sheet.locator(`[data-repeat-edit="${id}"]`).click(); return sheet.locator(`[data-repeat-edit-box="${id}"]`); };
  // 근력(웨이트) 주 3회 → − 한 번 → 2회 저장
  let box = await edit('w');
  await expect(box.locator('.hv-ed-step b')).toHaveText('3');
  await box.locator('[data-hv-step="-1"]').click();
  await expect(box.locator('.hv-ed-step b')).toHaveText('2');
  await expect(box.locator('[data-hv-step="-1"]')).toBeFocused();
  await box.locator('[data-hv-ed-save]').click();
  await expect(sheet.locator('[data-repeat-edit-box]')).toHaveCount(0); // 저장이 끝나 세부로 돌아온 뒤 다음 단계(설정 화면에는 ‹ 습관이 없다)
  await expect.poll(() => patches().length).toBe(1);
  expect(patches()[0].body).toMatchObject({ name: '웨이트', cadence: 'weekly_n', per_week: 2 });
  await expect(sheet.locator('[data-repeat-item="w"] .hv-detail-head .hv-c-name')).toHaveText('웨이트'); // 저장하면 세부로
  // 독서(책 읽기, 주 3회) → 매일
  box = await edit('c');
  await expect(box.locator('[data-hv-cad="weekly_n"]')).toHaveAttribute('aria-pressed', 'true');
  // SEG-칸채움(이슈 #5215): [매일|주 몇 번]은 공용 ⑤ 작은 판 — 고른 바탕이 칸을 꽉 채우고 작은 단추 높이, 글자가 잘리지 않는다.
  const [seg] = await segFill(box.locator('.ds-seg')); expect(seg).toMatchObject({ gap: 0, height: 28, heights: [28], fill: 1, cut: false }); expect(seg.contrast).toBeGreaterThanOrEqual(4.5);
  await box.locator('[data-hv-cad="daily"]').click();
  await expect(box.locator('.hv-ed-step')).toHaveCount(0);
  await box.locator('[data-hv-ed-save]').click();
  await expect(sheet.locator('[data-repeat-edit-box]')).toHaveCount(0); // 저장이 끝나 세부로 돌아온 뒤 다음 단계(설정 화면에는 ‹ 습관이 없다)
  await expect.poll(() => patches().length).toBe(2);
  expect(patches()[1].body).toMatchObject({ cadence: 'daily', per_week: null });
  // 걸음 하루 목표 8000 → 10000
  box = await edit('s');
  await expect(box.locator('[data-hv-f="goal"]')).toHaveValue('8000');
  await box.locator('[data-hv-f="goal"]').fill('10000');
  await box.locator('[data-hv-ed-save]').click();
  await expect(sheet.locator('[data-repeat-edit-box]')).toHaveCount(0); // 저장이 끝나 세부로 돌아온 뒤 다음 단계(설정 화면에는 ‹ 습관이 없다)
  await expect.poll(() => patches().length).toBe(3);
  expect(patches()[2].body.fields).toEqual({ number_unit: '보', goal: { num: 10000 } });
  // 취소: 아무것도 안 바뀜
  box = await edit('r');
  await box.locator('[data-hv-step="1"]').click();
  await box.locator('[data-hv-f="name"]').fill('가상 이름');
  await box.locator('.hv-ed-foot [data-hv-ed-cancel]').click();
  await expect(sheet.locator('[data-repeat-edit-box]')).toHaveCount(0);
  await expect(sheet.locator('[data-repeat-item="r"] .hv-detail-head .hv-c-name')).toHaveText('달리기');
  expect(patches()).toHaveLength(3);
  expect(f.state.calls.filter(c => c.path.endsWith('/rpc/app_repeat_track_reshape'))).toEqual([]);
  expect(await noOverflow(page)).toBe(true);
  expect(f.errors).toEqual([]);
});
