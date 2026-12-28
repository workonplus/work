// DAYTURN(기능 점검 12/28): 화면을 연 채 한국 자정을 넘기면 '오늘'을 보던 홈·일기·습관만 새 오늘로 옮기고, 고른 다른 날과 쓰던 글은 그대로 둔다.
// 날 바뀜은 공용 한 곳(app/load-deadline.js onNewDay): 화면이 다시 보일 때 + 계속 보고 있을 때. 가짜 서버·가짜 글만.
import { test, expect } from '@playwright/test';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T } from './helpers/repeat-server.mjs';
import { typeInto } from './helpers/note-editor.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', FULL = [...OPERATOR_MENU_FEATURES, 'full_app'];
const SIZES = [[412, 915], [1280, 900]];
// 해 넘김(목 → 금, 같은 주)과 주가 바뀌는 밤 둘: 토 → 일(홈의 주), 일 → 월(보고의 주).
const YEAR = { from: '2026-12-31', to: '2027-01-01', other: '2026-12-30' };
const NIGHTS = [YEAR, { from: '2026-10-10', to: '2026-10-11', other: '2026-10-08' }, { from: '2026-10-11', to: '2026-10-12', other: '2026-10-14' }];
const kst = (day, time) => new Date(`${day}T${time}+09:00`);
const TRACKS = [T('c', '책 읽기', { sort: 1 }), T('n', '물 마시기', { fields: { number_unit: '잔' }, sort: 2 })];

// 일기 표(app_notes kind=diary) 흉내: 날짜 거르기, 새로 쓰기, 고치기. hold = 쓰기를 붙듦.
function diaryServer(page, rows = []) {
  const f = { rows: rows.map((r, i) => ({ id: `00000000-0000-4000-8000-00000000000${i + 1}`, workspace_id: 'w', kind: 'diary', title: null, doc: null, attachments: [], metadata: {}, tags: [], occurred_at: null, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', archived_at: null, ...r })), hold: null };
  let n = 0;
  f.text = day => f.rows.filter(r => r.journal_day === day).map(r => r.raw_text).join('|');
  f.install = () => page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async route => {
    const req = route.request(), q = new URL(req.url()).searchParams, m = req.method(), body = m === 'GET' || m === 'DELETE' ? null : req.postDataJSON();
    if (q.get('kind') !== 'eq.diary' && body?.kind !== 'diary') return route.fallback();
    const hit = f.rows.filter(r => [...q].every(([k, v]) => { const [, op, val] = v.match(/^(eq|gte|lte)\.(.*)$/) || []; return !op || !['id', 'journal_day', 'updated_at'].includes(k) || (op === 'eq' ? r[k] === val : op === 'gte' ? r[k] >= val : r[k] <= val); }));
    if (m === 'GET') return route.fulfill({ json: q.get('metadata') ? [] : structuredClone(hit) });
    if (f.hold) await f.hold;
    const stamp = `2026-10-02T00:00:${String(++n).padStart(2, '0')}Z`;
    if (m === 'POST') { const row = { id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`, doc: null, attachments: [], metadata: {}, tags: [], ...body, updated_at: stamp, created_at: stamp }; f.rows.push(row); return route.fulfill({ status: 201, json: [row] }); }
    if (m === 'DELETE') { f.rows = f.rows.filter(r => !hit.includes(r)); return route.fulfill({ json: hit }); }
    for (const r of hit) Object.assign(r, body, { updated_at: stamp });
    return route.fulfill({ json: structuredClone(hit) });
  });
  return f;
}
async function open(page, [width, height], night, { query = '', at = '23:58:00', diary = [], tracks = TRACKS, features = FULL, beforeLoad = null } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const habits = repeatServer(page, { tracks }), diaries = diaryServer(page, diary);
  await openHome(page, { query, features, menuLayout: null, repeatLine: true, now: kst(night.from, at).toISOString(), beforeLoad: async () => { await habits.install(); await diaries.install(); await beforeLoad?.(); } });
  return { errors, habits: habits.state, diaries };
}
const setNow = (page, day, time = '00:05:00') => page.clock.setFixedTime(kst(day, time));
// 다른 앱에 갔다 옴(폰: 화면 숨김 → 보임).
const comeBack = page => page.evaluate(() => { for (const v of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); } });
const home = page => page.locator('#journalRoot'), input = page => home(page).locator('[data-journal-input]'), save = page => home(page).locator('[data-journal-save]');
const chosen = page => home(page).locator('[data-journal-days] button[aria-pressed="true"]');
const dayOfHome = page => page.evaluate(() => document.querySelector('#journalRoot [data-journal-day]').getAttribute('aria-label'));
const label = day => `${+day.slice(5, 7)}월 ${+day.slice(8)}일`;
const onDay = (page, day) => expect.poll(() => dayOfHome(page)).toContain(label(day));
const lineName = page => home(page).locator('[data-journal-line-name]');
const urlDay = page => page.evaluate(() => new URL(location.href).searchParams.get('day'));

for (const size of SIZES) test.describe(`${size[0]}`, () => {
  for (const night of NIGHTS) test(`DAYTURN 홈 ${night.from} → ${night.to}: 다시 보이면 새 오늘, 한 줄·습관 칩이 새 날로 저장된다`, async ({ page }) => {
    const f = await open(page, size, night);
    await onDay(page, night.from); await expect(lineName(page)).toHaveText('오늘 한 줄');
    await expect(home(page).locator('[data-repeat-chip="c"]')).toBeVisible();
    await setNow(page, night.to); await comeBack(page);
    await onDay(page, night.to); await expect(lineName(page)).toHaveText('오늘 한 줄'); expect(await urlDay(page)).toBe(null);
    await expect(chosen(page)).toHaveCount(1); await expect(chosen(page)).toContainText(String(+night.to.slice(8)));
    await input(page).fill('새 날 가상 한 줄'); await save(page).click();
    await expect.poll(() => f.diaries.text(night.to)).toBe('새 날 가상 한 줄'); expect(f.diaries.text(night.from)).toBe('');
    await home(page).locator('[data-repeat-chip="c"]').click();
    await expect.poll(() => f.habits.checks.map(c => c.day)).toEqual([night.to]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(f.errors).toEqual([]);
  });

  test('DAYTURN 홈: 계속 보고 있어도(숨김 없이) 자정을 넘기면 옮긴다', async ({ page }) => {
    const f = await open(page, size, YEAR, { at: '23:59:58' });
    await onDay(page, YEAR.from);
    await setNow(page, YEAR.to, '00:00:01');
    await onDay(page, YEAR.to);
    expect(f.errors).toEqual([]);
  });

  test('DAYTURN 홈: 일부러 고른 다른 날은 그대로, 그 뒤 [홈]으로 다시 들어오면 새 오늘', async ({ page }) => {
    const f = await open(page, size, YEAR);
    await home(page).locator('[data-journal-days] button').filter({ hasText: '30' }).click();
    await onDay(page, YEAR.other);
    await setNow(page, YEAR.to); await comeBack(page);
    await page.waitForTimeout(300); await onDay(page, YEAR.other); expect(await urlDay(page)).toBe(YEAR.other);
    await expect(lineName(page)).toHaveText('그날 한 줄');
    await input(page).fill('고른 날 가상 한 줄'); await save(page).click();
    await expect.poll(() => f.diaries.text(YEAR.other)).toBe('고른 날 가상 한 줄');
    expect(f.errors).toEqual([]);
  });

  test('DAYTURN 홈: 쓰던 한 줄은 원래 날에 남고, 저장하면 그날로 저장된 뒤 새 오늘로', async ({ page }) => {
    const f = await open(page, size, YEAR);
    await input(page).fill('섣달그믐 가상 한 줄');
    await setNow(page, YEAR.to); await comeBack(page);
    await expect(lineName(page)).toHaveText('그날 한 줄'); await expect(input(page)).toHaveValue('섣달그믐 가상 한 줄'); await onDay(page, YEAR.from);
    let free; f.diaries.hold = new Promise(done => { free = done; });
    await save(page).click(); await comeBack(page); // 저장 중에도 옮기지 않는다
    await onDay(page, YEAR.from);
    f.diaries.hold = null; free();
    await onDay(page, YEAR.to); await expect(input(page)).toHaveValue(''); await expect(lineName(page)).toHaveText('오늘 한 줄');
    await expect(home(page).locator('[data-journal-line-status]')).toHaveText(/12.*31.*한 줄을 저장했어요/);
    expect(f.diaries.text(YEAR.from)).toBe('섣달그믐 가상 한 줄'); expect(f.diaries.text(YEAR.to)).toBe('');
    expect(await urlDay(page)).toBe(null);
    expect(f.errors).toEqual([]);
  });

  test('DAYTURN 홈: 적던 습관 숫자는 원래 날로 저장되고, 그 뒤 새 오늘로', async ({ page }) => {
    const f = await open(page, size, YEAR);
    await home(page).locator('[data-repeat-chip="n"]').click();
    const num = home(page).locator('[data-repeat-field="n"] [data-repeat-input="num"]');
    await num.pressSequentially('3');
    await setNow(page, YEAR.to); await comeBack(page);
    await page.waitForTimeout(300); await expect(num).toHaveValue('3');
    await home(page).locator('[data-repeat-field="n"] [data-repeat-save]').click();
    await expect.poll(() => f.habits.checks.map(c => [c.day, c.num])).toEqual([[YEAR.from, 3]]);
    await comeBack(page); await onDay(page, YEAR.to);
    await expect(home(page).locator('[data-repeat-chip="n"]')).toHaveAttribute('data-rec', 'false');
    expect(f.errors).toEqual([]);
  });

  test('DAYTURN 홈: 다른 화면에 있다가 자정을 넘기고 뒤로 와도 새 오늘', async ({ page }) => {
    const f = await open(page, size, YEAR);
    await onDay(page, YEAR.from);
    await page.evaluate(() => window.KPTURouter.go('basket'));
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('basket');
    await setNow(page, YEAR.to); await comeBack(page);
    await page.evaluate(() => history.back());
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('home');
    await onDay(page, YEAR.to); await expect(lineName(page)).toHaveText('오늘 한 줄');
    expect(f.errors).toEqual([]);
  });

  test('DAYTURN 홈: 하루 정리에 쓰던 글은 자정을 넘겨 [하루 닫기]를 눌러도 그날 일기로', async ({ page }) => {
    const f = await open(page, size, YEAR, { beforeLoad: () => page.route(SB + '/rest/v1/rpc/app_day_plan_on**', r => r.fulfill({ json: true })) });
    await home(page).locator('[data-day-plan-entry="close"]').click();
    const note = home(page).locator('[data-day-plan-note-input]'); await note.fill('가상 내일 메모');
    await setNow(page, YEAR.to); await comeBack(page);
    await page.waitForTimeout(300); await expect(note).toHaveValue('가상 내일 메모');
    await home(page).locator('[data-day-plan-shut]').click();
    await expect.poll(() => f.diaries.text(YEAR.from)).toContain('가상 내일 메모'); expect(f.diaries.text(YEAR.to)).toBe('');
    await onDay(page, YEAR.to);
    expect(f.errors).toEqual([]);
  });

  // ── 일기 ──
  const diary = page => page.locator('#diaryRoot'), title = page => diary(page).locator('[data-diary-title]');
  const pressed = page => diary(page).locator('[data-diary-day][aria-pressed="true"]');
  test('DAYTURN 일기: 이번 달 달력은 새 달로, 열어 둔 오늘은 새 오늘로', async ({ page }) => {
    const f = await open(page, size, YEAR, { query: '?view=diary', diary: [{ journal_day: YEAR.from, raw_text: '그믐 가상 일기' }] });
    await expect(title(page)).toHaveText('2026년 12월'); await expect(diary(page).locator(`[data-diary-day="${YEAR.from}"]`)).toHaveAttribute('aria-current', 'date');
    await diary(page).locator(`[data-diary-day="${YEAR.from}"]`).click(); await expect(diary(page).locator('[data-diary-text-view]')).toContainText('그믐 가상 일기');
    await setNow(page, YEAR.to); await comeBack(page);
    await expect(title(page)).toHaveText('2027년 1월'); await expect(pressed(page)).toHaveAttribute('data-diary-day', YEAR.to); expect(await urlDay(page)).toBe(YEAR.to);
    await expect(diary(page).locator('[aria-current="date"]')).toHaveAttribute('data-diary-day', YEAR.to);
    await page.evaluate(() => history.back()); // 겹은 하나 그대로: 뒤로 한 번 = 날짜 닫기
    await expect(pressed(page)).toHaveCount(0); await expect(title(page)).toHaveText('2027년 1월');
    expect(f.errors).toEqual([]);
  });
  test('DAYTURN 일기: 계속 보고 있던 이번 달 달력도 새 달로', async ({ page }) => {
    const f = await open(page, size, YEAR, { query: '?view=diary', at: '23:59:58' });
    await expect(title(page)).toHaveText('2026년 12월');
    await setNow(page, YEAR.to, '00:00:01');
    await expect(title(page)).toHaveText('2027년 1월'); expect(await urlDay(page)).toBe(null);
    expect(f.errors).toEqual([]);
  });
  test('DAYTURN 일기: 고른 다른 날은 그대로, 오늘 표시만 옮긴다(일 → 월)', async ({ page }) => {
    const night = NIGHTS[2], f = await open(page, size, night, { query: '?view=diary', diary: [{ journal_day: '2026-10-05', raw_text: '고른 날 가상 일기' }] });
    await diary(page).locator('[data-diary-day="2026-10-05"]').click();
    await setNow(page, night.to); await comeBack(page);
    await expect(diary(page).locator('[aria-current="date"]')).toHaveAttribute('data-diary-day', night.to);
    await expect(pressed(page)).toHaveAttribute('data-diary-day', '2026-10-05'); await expect(diary(page).locator('[data-diary-text-view]')).toContainText('고른 날 가상 일기');
    expect(f.errors).toEqual([]);
  });
  test('DAYTURN 일기: 쓰던 글은 자정을 넘겨도 그대로이고 쓰던 날로 저장된다', async ({ page }) => {
    const f = await open(page, size, YEAR, { query: '?view=diary' });
    await diary(page).locator(`[data-diary-day="${YEAR.from}"]`).click();
    await diary(page).getByRole('button', { name: '일기 쓰기' }).first().click();
    const field = diary(page).locator('[data-diary-text] .ProseMirror'); await typeInto(page, field, '그믐에 쓰던 가상 글');
    await setNow(page, YEAR.to); await comeBack(page);
    await page.waitForTimeout(300); await expect(field).toContainText('그믐에 쓰던 가상 글'); await expect(diary(page).locator('[data-diary-date]')).toHaveValue(YEAR.from);
    await diary(page).locator('[data-diary-editor]').getByRole('button', { name: '저장', exact: true }).click();
    await expect.poll(() => f.diaries.text(YEAR.from)).toBe('그믐에 쓰던 가상 글'); expect(f.diaries.text(YEAR.to)).toBe('');
    await expect(diary(page).locator('[data-diary-text-view]')).toContainText('그믐에 쓰던 가상 글');
    await comeBack(page); await page.waitForTimeout(300); await expect(pressed(page)).toHaveAttribute('data-diary-day', YEAR.from); // 방금 쓴 날을 계속 보인다
    expect(f.errors).toEqual([]);
  });

  // ── 생활 › 습관 ──
  test('DAYTURN 습관: 계속 보고 있어도 새 날을 누를 수 있고 그 날로 저장된다(일 → 월)', async ({ page }) => {
    const night = NIGHTS[2], f = await open(page, size, night, { query: '?view=habits', at: '23:59:58', tracks: [T('g', '기타', { shape: 'sets', cadence: 'weekly_n', per_week: 3 })] });
    const cell = day => page.locator(`#habitsView [data-hv-paint="${day}"][data-repeat-track="g"]`);
    await expect(cell(night.from)).toHaveCount(1); await expect(cell(night.to)).toHaveCount(0);
    await setNow(page, night.to, '00:00:01');
    await expect(cell(night.to)).toHaveCount(1); await cell(night.to).click();
    await expect.poll(() => f.habits.checks.map(c => c.day)).toEqual([night.to]);
    expect(f.errors).toEqual([]);
  });
});
