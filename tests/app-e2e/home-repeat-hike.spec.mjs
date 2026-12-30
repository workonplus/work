import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY, gotoRepeatDetail } from './helpers/repeat-server.mjs';
import { homeLineReady, openDayPanel, dayPanel } from './helpers/habit-panel.mjs';
// HAB-등산(HV4-3, 설계 docs/design/repeat-tracks.md 22절): 거리 습관 칸의 [달리기 | 수영 | 등산], 등산 = 산 이름·왕복 시간.
// 가짜 서버(helpers/repeat-server.mjs)·가짜 산 이름만. 시계 2026-10-06(화) 10:00 KST, 이번 주 = 10/4~.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const today = page => page.locator(`#habitsView [data-repeat-item="r"] [data-repeat-day="${TODAY}"]`);
const panel = page => dayPanel(page).locator('.hrp-ex'); // 거리 습관은 홈 줄에 칩이 없다(HV10): 생활 › 습관 달력의 그날 칸
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const writes = s => s.calls.filter(c => c.method !== 'GET' && c.path.endsWith('app_repeat_entries'));
const posts = s => writes(s).filter(c => c.method === 'POST');
const H = (id, day, mountain, seconds, extra) => E(id, 'r', day, 'distance', { sport: 'hike', mountain, seconds, ...extra });
const R = (id, day, meters, seconds, extra) => E(id, 'r', day, 'distance', { sport: 'run', meters, seconds, ...extra });
const TRACKS = [T('r', '달리기', { shape: 'distance', cadence: 'weekly_n', per_week: 3 }), T('c', '책 읽기', { sort: 1 })];
async function boot(page, width, height, entries = [], opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const checks = [...new Set(entries.map(e => e.day))].map(day => ({ track_id: 'r', day }));
  const srv = repeatServer(page, { tracks: TRACKS, entries, checks, ...opts });
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await homeLineReady(page, opts.tracks || TRACKS);
  return { ...srv, errors };
}
const sport = (box, id) => box.locator(`[data-ex-sport="${id}"]`);
const openSheet = async page => { await line(page).locator('[data-repeat-open]').click(); const s = sheetBox(page); await expect(s).toHaveCount(1); return s; };

for (const [w, h] of [[1280, 900], [412, 915], [360, 780], [344, 882]]) {
  test(`${w}: 등산 고르기 — 고르기 셋은 한 줄, 거리·페이스 없이 산 이름·왕복 시간, 둘 다 맞으면 저장, 칸이 화면 폭 안`, async ({ page }) => {
    const f = await boot(page, w, h, [R('p1', '2026-10-05', 5000, 1500)]);
    await openDayPanel(page, 'r');
    const row = panel(page).locator('[data-ex-run-draft]');
    await expect(sport(row, 'run')).toHaveAttribute('aria-pressed', 'true'); // 마지막에 쓴 종류
    const seg = await row.locator('.ds-seg-btn').evaluateAll(bs => bs.map(b => ({ name: b.textContent, y: Math.round(b.getBoundingClientRect().top), one: b.scrollWidth <= b.clientWidth + 1 })));
    expect(seg.map(b => b.name)).toEqual(['달리기', '수영', '등산']);
    expect(new Set(seg.map(b => b.y)).size).toBe(1); expect(seg.every(b => b.one)).toBe(true);
    await sport(row, 'hike').click();
    await expect(row.locator('[data-ex-dist],[data-ex-pace]')).toHaveCount(0);
    await expect(row).not.toContainText('km');
    await row.locator('[data-ex-mountain]').fill('가상산'); await row.locator('[data-ex-mountain]').press('Enter');
    expect(posts(f.state)).toHaveLength(0); // 시간이 없으면 아직 저장 안 함
    await row.locator('[data-ex-time]').fill('3:20'); await row.locator('[data-ex-time]').press('Enter');
    await expect.poll(() => posts(f.state).at(-1)?.body).toMatchObject({ track_id: 'r', day: TODAY, kind: 'distance', data: { sport: 'hike', mountain: '가상산', seconds: 12000 } });
    expect(Object.keys(posts(f.state).at(-1).body.data).sort()).toEqual(['mountain', 'seconds', 'sport']);
    const saved = panel(page).locator('[data-ex-run="e1"]');
    await expect(saved.locator('[data-ex-mountain]')).toHaveValue('가상산'); await expect(saved.locator('[data-ex-time]')).toHaveValue('3:20');
    await expect(today(page)).toContainText('3:20');
    const box = await laidOutBox(panel(page));
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(w);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // [+ 한 번 더] = 마지막에 쓴 종류(등산)로 열린다.
    await panel(page).locator('[data-ex-more]').click();
    await expect(sport(panel(page).locator('[data-ex-run-draft]'), 'hike')).toHaveAttribute('aria-pressed', 'true');
    expect(posts(f.state)).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });
}

// 이슈 #5215: 산 이름 칸이 344에서 65px이라 '설악산 대청봉'이 잘렸다. 좁은 폭은 이름이 한 줄, 시간·[삭제]는 그 아래 한 줄.
const wide = el => el.evaluate(e => { const s = getComputedStyle(e), c = document.createElement('canvas').getContext('2d'); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; return e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 20 - c.measureText(e.value).width; }); // 20 = 목록 화살표 자리
for (const [w, h] of [[1280, 900], [412, 915], [360, 780], [344, 882]]) {
  test(`${w}: 산 이름 '설악산 대청봉'이 잘리지 않고, 왕복 시간·[삭제]가 한 줄에 놓인다 — 세부 달력 칸(습관 화면·홈의 창)`, async ({ page }) => {
    const f = await boot(page, w, h, [H('h1', TODAY, '설악산 대청봉', 12000)]);
    const check = async row => {
      const name = row.locator('[data-ex-mountain]'), time = row.locator('[data-ex-time]'), del = row.locator('[data-ex-trash]');
      await expect(name).toHaveValue('설악산 대청봉');
      expect(await wide(name)).toBeGreaterThanOrEqual(0);
      const [n, t, d, r] = await Promise.all([name, time, del, row].map(x => laidOutBox(x))), mid = b => b.y + b.height / 2;
      expect(Math.abs(mid(t) - mid(d))).toBeLessThanOrEqual(3); // 시간과 [삭제]는 한 줄
      if (w <= 412) { expect(n.width).toBeGreaterThan(r.width * .9); expect(n.y + n.height).toBeLessThanOrEqual(t.y + 1); }
      for (const b of [n, t, d]) expect(b.x + b.width).toBeLessThanOrEqual(w);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    };
    await openDayPanel(page, 'r'); await check(panel(page).locator('[data-ex-run="h1"]'));
    await page.evaluate(() => window.KPTURouter.go('home')); await expect(line(page)).toBeVisible();
    const item = await gotoRepeatDetail(await openSheet(page), 'r');
    await item.locator(`[data-repeat-day="${TODAY}"]`).click(); await check(item.locator('[data-ex-run="h1"]'));
    expect(f.errors).toEqual([]);
  });
}

test('412: 전에 적은 산은 목록에서 고른다 — 12주보다 앞선 산도, 최근 순으로 한 번씩, 읽기는 한 번', async ({ page }) => {
  const f = await boot(page, 412, 915, [H('p0', '2025-05-01', '옛가상봉', 7200), H('p1', '2026-09-20', '모의산', 7200), H('p2', '2026-10-03', '가상산', 7200), H('p3', '2026-10-04', '모의산', 7200)]);
  await openDayPanel(page, 'r');
  const input = panel(page).locator('[data-ex-mountain]'), list = panel(page).locator('[data-ex-mountains]');
  expect(await input.getAttribute('list')).toBe(await list.getAttribute('id'));
  await expect.poll(() => list.locator('option').evaluateAll(os => os.map(o => o.value))).toEqual(['모의산', '가상산', '옛가상봉']);
  await sport(panel(page), 'run').click(); await sport(panel(page), 'hike').click();
  await page.evaluate(() => window.KPTURuntime.quiet()); // 산 이름 읽기는 칸을 그린 뒤 뒤에서 떠난다: 요청이 모두 끝난 뒤에 센다
  const reads = f.state.calls.filter(c => c.method === 'GET' && c.query.includes('sport=eq.hike'));
  expect(reads).toHaveLength(1); expect(reads[0].query).toContain('workspace_id=eq.'); expect(reads[0].query).toContain('deleted_at=is.null');
  expect(f.errors).toEqual([]);
});

test('412: 수정·삭제·되돌리기 — 쌍점 없이 친 시간도 읽고, 틀린 시간은 저장하지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915, [H('h1', TODAY, '가상산', 12000)]);
  await openDayPanel(page, 'r');
  const row = panel(page).locator('[data-ex-run="h1"]'), at = () => f.state.entries.find(e => e.id === 'h1');
  await row.locator('[data-ex-time]').fill('415'); await row.locator('[data-ex-time]').press('Enter');
  await expect.poll(() => at().data).toEqual({ sport: 'hike', mountain: '가상산', seconds: 15300 });
  await expect(row.locator('[data-ex-time]')).toHaveValue('4:15');
  await row.locator('[data-ex-mountain]').fill('  모의   산 '); await row.locator('[data-ex-mountain]').press('Enter');
  await expect.poll(() => at().data.mountain).toBe('모의 산');
  await row.locator('[data-ex-time]').fill('9:75'); await row.locator('[data-ex-time]').press('Enter'); // 틀린 시간은 저장하지 않는다
  await row.locator('[data-ex-trash]').click();
  await expect.poll(() => !!at().deleted_at).toBe(true); expect(at().data.seconds).toBe(15300);
  await expect(row).toHaveCount(0);
  await page.locator('#kptuNotice').getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => at().deleted_at).toBe(null);
  await expect(row.locator('[data-ex-mountain]')).toHaveValue('모의 산');
  expect(f.errors).toEqual([]);
});

test('412: 저장한 달리기를 등산으로 — 산 이름을 넣어야 바뀌고(그 전에는 서버 줄 그대로), 폰에서 온 시작 시각은 남는다. 안 채우고 닫으면 달리기 그대로', async ({ page }) => {
  const f = await boot(page, 412, 915, [R('r1', TODAY, 5000, 7200, { start: '07:00' })]), at = () => f.state.entries.find(e => e.id === 'r1').data;
  await openDayPanel(page, 'r');
  const row = panel(page).locator('[data-ex-run="r1"]');
  await sport(row, 'hike').click();
  await expect(row.locator('[data-ex-time]')).toHaveValue('2:00'); // 같은 시간을 시:분으로
  await today(page).click(); await expect(panel(page)).toHaveCount(0);
  await today(page).click(); await expect(sport(row, 'run')).toHaveAttribute('aria-pressed', 'true'); await expect(row.locator('[data-ex-dist]')).toHaveValue('5');
  expect(writes(f.state)).toHaveLength(0);
  await sport(row, 'hike').click();
  await row.locator('[data-ex-mountain]').fill('가상산'); await row.locator('[data-ex-mountain]').press('Enter');
  await expect.poll(at).toEqual({ sport: 'hike', mountain: '가상산', seconds: 7200, start: '07:00' });
  await sport(row, 'run').click(); await row.locator('[data-ex-dist]').fill('6'); await row.locator('[data-ex-dist]').press('Enter');
  await expect.poll(at).toEqual({ sport: 'run', meters: 6000, seconds: 7200, start: '07:00' });
  expect(f.errors).toEqual([]);
});

test('412: 저장이 안 되면 친 글은 칸에 남고(달력에는 안 셈) [다시 시도]로 그 등산이 저장된다', async ({ page }) => {
  const f = await boot(page, 412, 915, [H('p1', '2026-10-04', '모의산', 7200)]);
  await openDayPanel(page, 'r'); f.state.entryFail = true;
  const row = panel(page).locator('[data-ex-run-draft]');
  await row.locator('[data-ex-time]').fill('2'); await row.locator('[data-ex-time]').press('Enter'); await row.locator('[data-ex-mountain]').fill('가상산'); await row.locator('[data-ex-mountain]').press('Enter');
  const again = page.locator('#kptuNotice').getByRole('button', { name: '다시 시도' }); await expect(again).toBeVisible();
  await expect(panel(page).locator('[data-ex-run] [data-ex-mountain]')).toHaveValue('가상산'); await expect(panel(page).locator('[data-ex-run-draft]')).toHaveCount(0);
  await expect(today(page)).not.toContainText('2:00'); // 저장되지 않은 것은 세지 않는다
  f.state.entryFail = false; await again.click();
  await expect(panel(page).locator('[data-ex-again]')).toHaveCount(0);
  await expect(panel(page).locator('[data-ex-run] [data-ex-mountain]')).toHaveValue('가상산'); await expect(panel(page).locator('[data-ex-run] [data-ex-time]')).toHaveValue('2:00');
  expect(f.state.entries.filter(e => e.day === TODAY)).toHaveLength(1);
  expect(f.errors).toEqual([]);
});

// 막 더한 줄(서버 답이 오기 전)에 한 고치기·종류 바꾸기·삭제가 버려지지 않는다. 더하기 답은 state.entryHold로 붙잡았다 놓는다.
const holdAdd = state => { let go; state.entryHold = new Promise(done => { go = done; }); return () => { state.entryHold = null; go(); }; };
async function addHike(page) { // 답을 기다리는 줄(임시 id)을 돌려준다
  const row = panel(page).locator('[data-ex-run-draft]');
  await sport(row, 'hike').click();
  await row.locator('[data-ex-mountain]').fill('가상산'); await row.locator('[data-ex-time]').fill('1:30'); await row.locator('[data-ex-time]').press('Enter');
  const made = panel(page).locator('[data-ex-run]'); await expect(made).toHaveAttribute('data-ex-run', /^tmp-/);
  return made;
}
for (const [w, h] of [[1280, 900], [412, 915]]) {
  test(`${w}: 더하는 답이 오기 전에 고친 시간·산 이름 — 답이 온 뒤에도 고친 값이 보이고 저장된다, 치는 중인 글도 남는다`, async ({ page }) => {
    const f = await boot(page, w, h, []); await openDayPanel(page, 'r');
    const release = holdAdd(f.state), row = await addHike(page);
    await row.locator('[data-ex-time]').fill('10:05'); await row.locator('[data-ex-time]').press('Enter');
    await expect(today(page)).toContainText('10:05');
    await row.locator('[data-ex-mountain]').fill('모의산'); await row.locator('[data-ex-mountain]').press('Enter');
    await row.locator('[data-ex-time]').fill('11:0'); // 아직 치는 중
    release();
    await expect(row).toHaveAttribute('data-ex-run', 'e1');
    await expect.poll(() => f.state.entries[0].data).toEqual({ sport: 'hike', mountain: '모의산', seconds: 36300 });
    await expect(today(page)).toContainText('10:05');
    await expect(row.locator('[data-ex-mountain]')).toHaveValue('모의산');
    await expect(row.locator('[data-ex-time]')).toHaveValue('11:0'); await expect(row.locator('[data-ex-time]')).toBeFocused();
    await row.locator('[data-ex-time]').pressSequentially('5'); await row.locator('[data-ex-time]').press('Enter');
    await expect.poll(() => f.state.entries[0].data.seconds).toBe(39900);
    expect(posts(f.state)).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });
}

test('412: 더하는 답이 오기 전에 종류 바꾸기 — 답이 와도 고르던 칸 그대로, 채우면 그 종류로 저장', async ({ page }) => {
  const f = await boot(page, 412, 915, []); await openDayPanel(page, 'r');
  const release = holdAdd(f.state), row = await addHike(page);
  await sport(row, 'run').click(); await expect(row.locator('[data-ex-dist]')).toBeVisible();
  release(); await expect(row).toHaveAttribute('data-ex-run', 'e1');
  await expect(sport(row, 'run')).toHaveAttribute('aria-pressed', 'true');
  await row.locator('[data-ex-dist]').fill('7'); await row.locator('[data-ex-dist]').press('Enter');
  await expect.poll(() => f.state.entries[0].data).toEqual({ sport: 'run', meters: 7000, seconds: 5400 });
  expect(f.errors).toEqual([]);
});

test('412: 더하는 답이 오기 전에 고치고 삭제 — 답이 온 뒤 휴지통으로, [되돌리기]하면 고친 값으로 돌아온다', async ({ page }) => {
  const f = await boot(page, 412, 915, []); await openDayPanel(page, 'r');
  const release = holdAdd(f.state), row = await addHike(page);
  await row.locator('[data-ex-time]').fill('2:00'); await row.locator('[data-ex-time]').press('Enter');
  await row.locator('[data-ex-trash]').click(); await expect(row).toHaveCount(0);
  release();
  await expect.poll(() => !!f.state.entries[0]?.deleted_at).toBe(true);
  await expect(row).toHaveCount(0);
  await page.locator('#kptuNotice').getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => f.state.entries[0].deleted_at).toBe(null);
  await expect(row.locator('[data-ex-time]')).toHaveValue('2:00');
  expect(f.errors).toEqual([]);
});

for (const [w, h] of [[1280, 900], [412, 915], [344, 882]]) {
  test(`${w}: 더하기가 안 되면 그사이 고친 글이 칸에 남고, 칸의 [다시 시도]로 한 줄만 저장된다`, async ({ page }) => {
    const f = await boot(page, w, h, []); await openDayPanel(page, 'r');
    const release = holdAdd(f.state), row = await addHike(page);
    await row.locator('[data-ex-time]').fill('2:20'); await row.locator('[data-ex-time]').press('Enter');
    f.state.entryFail = true; release();
    const again = row.locator('[data-ex-again]'); await expect(again).toBeVisible();
    await expect(row.locator('[data-ex-mountain]')).toHaveValue('가상산'); await expect(row.locator('[data-ex-time]')).toHaveValue('2:20');
    await expect(today(page)).not.toContainText('2:20');
    for (const b of [again, row.locator('[data-ex-trash]')]) { const x = await laidOutBox(b); expect(x.x + x.width).toBeLessThanOrEqual(w); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/lost-${w}.png` });
    // 칸을 닫았다 열어도 남아 있다.
    await today(page).click(); await expect(panel(page)).toHaveCount(0); await today(page).click();
    await expect(row.locator('[data-ex-time]')).toHaveValue('2:20');
    const notice = await page.locator('#kptuNotice').getByRole('button', { name: '다시 시도' }).elementHandle();
    f.state.entryFail = false; await again.click();
    await expect(row).toHaveAttribute('data-ex-run', 'e1'); await expect(again).toHaveCount(0);
    await expect(today(page)).toContainText('2:20');
    await notice.evaluate(b => b.click()); // 알림의 것을 또 눌러도 두 줄이 되지 않는다
    await expect(row).toHaveCount(1);
    expect(f.state.entries).toHaveLength(1); expect(f.state.entries[0].data).toEqual({ sport: 'hike', mountain: '가상산', seconds: 8400 });
    expect(f.errors).toEqual([]);
  });
}

test('412: 답이 오기 전에 비운 칸은 더하기가 안 된 뒤에도 빈 채 — [다시 시도]는 옛 값을 저장하지 않고 그 칸으로 간다', async ({ page }) => {
  const f = await boot(page, 412, 915, []); await openDayPanel(page, 'r');
  const release = holdAdd(f.state), row = await addHike(page), time = row.locator('[data-ex-time]');
  await time.fill(''); await time.press('Enter');
  f.state.entryFail = true; release();
  const again = row.locator('[data-ex-again]'); await expect(again).toBeVisible();
  f.state.entryFail = false; await again.click();
  await expect(time).toBeFocused(); await expect(time).toHaveValue('');
  await time.fill('3:00'); await time.press('Enter');
  await expect(row).toHaveAttribute('data-ex-run', 'e1');
  await expect.poll(() => f.state.entries.map(e => e.data.seconds)).toEqual([10800]);
  expect(f.errors).toEqual([]);
});

test('1280: 다른 기기에서 바뀐 등산은 덮지 않고 묻는다', async ({ page }) => {
  const f = await boot(page, 1280, 900, [H('h1', TODAY, '가상산', 7200)]), at = f.state.entries[0];
  await openDayPanel(page, 'r'); const time = panel(page).locator('[data-ex-time]');
  Object.assign(at, { data: { ...at.data, mountain: '모의산' }, updated_at: '2026-10-06T05:00:00Z' });
  await time.fill('5:00'); await time.press('Enter'); await answerAsk(page, false);
  await expect(panel(page).locator('[data-ex-mountain]')).toHaveValue('모의산'); expect(at.data.seconds).toBe(7200);
  expect(f.errors).toEqual([]);
});

for (const [w, h] of [[1280, 900], [412, 915], [344, 882]]) {
  test(`${w}: 카드·세부·달력 — 등산한 날도 한 날, 횟수·합친 시간은 거리와 따로, 달력에서 지난 날 등산 적기`, async ({ page }) => {
    const f = await boot(page, w, h, [R('p1', '2026-10-05', 5000, 1500), H('p2', '2026-10-04', '가상산', 12000), H('p3', '2026-09-29', '모의산', 7200)]);
    const sheet = await openSheet(page), item = await gotoRepeatDetail(sheet, 'r');
    const week = item.locator('.hv-verdict .hv-cmp');
    await expect(week.nth(0)).toContainText('5km · 등산 1회 3시간 20분'); await expect(week.nth(0).locator('.hv-dots')).toHaveAttribute('aria-label', '2/3');
    await expect(week.nth(1)).toContainText('등산 1회 2시간');
    const day = d => item.locator(`[data-repeat-day="${d}"]`);
    await expect(day('2026-10-04')).toContainText('3:20'); await expect(day('2026-10-05')).toContainText('5km');
    await day('2026-10-02').click();
    const box = item.locator('[data-repeat-pick-panel]'), row = box.locator('[data-ex-run-draft]');
    await sport(row, 'hike').click();
    await row.locator('[data-ex-mountain]').fill('가상산'); await row.locator('[data-ex-time]').fill('1:30'); await row.locator('[data-ex-time]').press('Enter');
    await expect.poll(() => posts(f.state).at(-1)?.body).toMatchObject({ day: '2026-10-02', data: { sport: 'hike', mountain: '가상산', seconds: 5400 } });
    await expect(day('2026-10-02')).toContainText('1:30'); await expect(week.nth(1)).toContainText('등산 2회 3시간 30분');
    // 고친 시간도 달력·합에 바로 보인다. 글자는 칸 안에 다 들어간다.
    await box.locator('[data-ex-time]').fill('10:05'); await box.locator('[data-ex-time]').press('Enter');
    await expect(day('2026-10-02')).toContainText('10:05'); await expect(week.nth(1)).toContainText('등산 2회 12시간 5분');
    expect(await item.locator('.hv-cal [data-repeat-day] b').evaluateAll(bs => bs.filter(b => b.scrollWidth > b.parentElement.clientWidth).length)).toBe(0);
    expect(await sheet.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(item).not.toContainText(/NaN|undefined/);
    expect(f.errors).toEqual([]);
  });
}

test('412: 등산만 적은 습관 — 거리 글자 없이 횟수·시간, 막대도 시간', async ({ page }) => {
  const f = await boot(page, 412, 915, [H('p1', '2026-10-05', '가상산', 12000), H('p2', '2026-09-28', '모의산', 7200)]);
  const card = (await openSheet(page)).locator('[data-repeat-card-item="r"]');
  await expect(card).toContainText('등산 1회 3시간 20분'); await expect(card.locator('.hv-bars')).toContainText('3:20');
  await expect(card).not.toContainText(/km|NaN/);
  expect(f.errors).toEqual([]);
});
