import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import {openDayView} from './helpers/shell-navigation.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E } from './helpers/repeat-server.mjs';
// HAB-보기 A①(요청 4184, 고른 안 docs/design/approved/repeat-carry.md): 하루 기록에서 날짜를 고르면 글 위에 그날 습관 한 줄.
// 읽어서 그리기만(일기 글은 그대로), 보일 것이 없으면 줄이 없고, 습관(운영자 기능 life)이 없는 계정은 읽지도 않는다. 지어낸 값만. 시계 2026-10-06(화).
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const TRACKS = [T('a', '약'), T('r', '달리기', { shape: 'distance', cadence: 'weekly_n', per_week: 3, sort: 1 })];
const CHECKS = [{ track_id: 'a', day: '2026-10-05' }, { track_id: 'r', day: '2026-10-05' }];
const ENTRIES = [E('e1', 'r', '2026-10-05', 'distance', { sport: 'run', meters: 5200, seconds: 1800 })];
const DIARY = { id: '00000000-0000-4000-8000-00000000d1a7', journal_day: '2026-10-05', raw_text: '가상 하루 글', doc: null, attachments: [], metadata: {}, updated_at: '2026-10-05T12:00:00.000Z' };

async function boot(page, width, { beforeDiary, data = { tracks: TRACKS, checks: CHECKS, entries: ENTRIES }, ...opts } = {}) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  const srv = repeatServer(page, data);
  srv.state.diaries.push({ ...DIARY });
  await openHome(page, { beforeLoad: srv.install, ...opts });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  // 달 읽기(journal_day=gte.…&lte.…): 공용 가짜 서버는 하루 기록을 '그날 하나'로만 주므로, 달 범위 읽기는 여기서 준다(쓰기·그날 읽기는 그대로 공용 쪽).
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && u.searchParams.get('kind') === 'eq.diary' && (u.searchParams.get('journal_day') || '').startsWith('gte.'), (r, req) => {
    if (req.method() !== 'GET') return r.fallback();
    const [from, to] = new URL(req.url()).searchParams.getAll('journal_day').map(v => v.slice(4));
    return r.fulfill({ json: srv.state.diaries.filter(d => d.journal_day >= from && d.journal_day <= to) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => r.fulfill({ json: { configured: false, connected: false } }));
  await beforeDiary?.(srv);
  if (width <= 760) {
    await openDayView(page);
  } else await page.locator('.app-nav [data-view="diary"]').click();
  await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
  return { ...srv, errors };
}
const cell = (page, day) => page.locator(`#diaryRoot [data-diary-day="${day}"]`);
const repeatReads = f => f.state.calls.filter(c => c.method === 'GET' && /app_repeat_(tracks|checks|entries)$/.test(c.path));

for (const width of [412, 1280]) {
  test(`하루 기록: 고른 날 글 위에 그날 습관 한 줄, 안 한 매일 습관은 ✕, 보일 것이 없으면 줄 없음 ${width}`, async ({ page }) => {
    const f = await boot(page, width);
    const detail = page.locator('#diaryRoot [data-diary-detail]'), habit = detail.locator('[data-diary-habit]');
    await cell(page, '2026-10-05').click();
    await expect(habit).toHaveText('습관 · 약 함 · 달리기 5.20km');
    await expect(detail.locator('[data-diary-text-view]')).toHaveText('가상 하루 글'); // 글은 그대로
    // 줄은 글 바로 위.
    // 두 자리를 한 번에 잰다(따로 재면 그 사이 위쪽 사진 칸 높이가 바뀔 때 어긋난 값끼리 견주게 된다).
    const gap = await detail.evaluate(el => { const r = q => el.querySelector(q).getBoundingClientRect(); return r('[data-diary-text-view]').top - r('[data-diary-habit]').bottom; });
    expect(gap).toBeGreaterThanOrEqual(-1);
    expect(await detail.evaluate(el => el.querySelector('[data-diary-habit]').nextElementSibling === el.querySelector('[data-diary-text-view]'))).toBe(true);
    await cell(page, '2026-10-04').click();
    await expect(habit).toHaveText('습관 · 약 ✕'); // 지난날에 안 한 매일 습관
    await cell(page, '2026-10-06').click();
    await expect(detail).toBeVisible();
    await expect(habit).toBeHidden(); // 오늘은 아직 할 수 있으니 ✕도 없다 → 줄 없음
    expect(f.state.calls.filter(c => c.method !== 'GET')).toEqual([]); // 읽기만
    expect(f.errors).toEqual([]);
  });
}

// 2026-12-26 사용자 결정: 걷기는 걸음 수만. 전에 저장한 거리·운동 시간이 남아 있어도 이 줄에 없고, 달리기의 거리는 그대로.
for (const width of [344, 1280]) test(`하루 기록 습관 줄: 걷기는 걸음 수만, 걸음이 없는 날은 걷기 없음 ${width}`, async ({ page }) => {
  const data = { tracks: [T('w', '걷기', { shape: 'steps', cadence: 'weekly_n', per_week: 5 }), TRACKS[1]], checks: [],
    entries: [E('w1', 'w', '2026-10-05', 'steps', { steps: 4200, m: 2700, min: 15, app: '가상 건강' }), E('w2', 'w', '2026-10-04', 'steps', { m: 900, min: 8 }), ...ENTRIES, E('e2', 'r', '2026-10-04', 'distance', { sport: 'run', meters: 3000, seconds: 1200 })] };
  const f = await boot(page, width, { data }), habit = page.locator('#diaryRoot [data-diary-habit]');
  await cell(page, '2026-10-05').click();
  await expect(habit).toHaveText('습관 · 걷기 4,200걸음 · 달리기 5.20km');
  await cell(page, '2026-10-04').click();
  await expect(habit).toHaveText('습관 · 달리기 3.00km');
  expect(f.errors).toEqual([]);
});

test('습관 기능이 없는 계정: 줄도 없고 습관 기록을 읽지도 않는다', async ({ page }) => {
  const f = await boot(page, 412, { features: [] });
  await cell(page, '2026-10-05').click();
  const detail = page.locator('#diaryRoot [data-diary-detail]');
  await expect(detail.locator('[data-diary-text-view]')).toHaveText('가상 하루 글');
  await expect(detail.locator('[data-diary-habit]')).toBeHidden();
  expect(repeatReads(f)).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('습관 답이 늦으면 글과 줄이 함께 보인다(글이 먼저 보였다가 줄에 밀려 내려가지 않음)', async ({ page }) => {
  let go, held = 0, months = 0;
  const gate = new Promise(r => { go = r; });
  const f = await boot(page, 412, { beforeDiary: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_repeat_entries', async r => { held++; await gate; return r.fallback(); });
    page.on('requestfinished', r => { if (/app_notes\?.*journal_day=gte/.test(r.url())) months++; });
  } });
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect.poll(() => months).toBeGreaterThan(0); // 하루 기록 답은 이미 왔다
  await cell(page, '2026-10-05').click();
  const detail = page.locator('#diaryRoot [data-diary-detail]'), text = detail.locator('[data-diary-text-view]');
  await expect(detail).toBeVisible();
  await page.waitForTimeout(300);
  await expect(text).toBeHidden();
  go();
  await expect(text).toHaveText('가상 하루 글');
  await expect(detail.locator('[data-diary-habit]')).toHaveText('습관 · 약 함 · 달리기 5.20km');
  expect(f.errors).toEqual([]);
});

test('하루 기록 습관 줄은 습관 화면에서 정한 순서(sort) 그대로', async ({ page }) => {
  const f = await boot(page, 412, { beforeDiary: srv => { srv.state.tracks.find(t => t.id === 'r').sort = -5; } });
  await cell(page, '2026-10-05').click();
  await expect(page.locator('#diaryRoot [data-diary-habit]')).toHaveText('습관 · 달리기 5.20km · 약 함');
  expect(f.errors).toEqual([]);
});
