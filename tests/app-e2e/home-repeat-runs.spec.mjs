import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY } from './helpers/repeat-server.mjs';
import { homeLineReady } from './helpers/habit-panel.mjs';
// HLTH-달리기(요청 4321번, 설계 docs/design/health-runs.md 3·4·7절): 폰 앱의 달리기 다리('health:runs:' 글)를 흉내 내어 새 달리기만 넣기·
// 지운 줄 안 살아남·손 기록 지킴·[가져오기]로 켜기·옛 앱·브라우저를 본다. 숫자는 모두 지어낸 값. 시계 2026-10-06(화).
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const entryWrites = f => f.state.calls.filter(c => c.method !== 'GET' && c.path.endsWith('/app_repeat_entries'));
const trackWrites = f => f.state.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_tracks'));
const RUN = T('r', '달리기', { shape: 'distance', cadence: 'weekly_n', per_week: 3, fields: { phone_run: true } });
const PLAIN = T('r', '달리기', { shape: 'distance', cadence: 'weekly_n', per_week: 3 });
const SWIM = T('s', '수영', { shape: 'distance', cadence: 'weekly_n', per_week: 2, sort: 1 });
const RUNS = [{ d: '2026-09-20', start: '06:30', sec: 2400, m: 7000 }, { d: '2026-10-03', start: '07:00', sec: 1800, m: 5012 }, { d: '2026-10-05', start: '19:30', sec: 1200, m: 3000 }, { d: TODAY, start: '06:10', sec: 1500, m: 4000 }];

// 가짜 앱 다리. v = 사용자 에이전트의 건강 다리 표시(2 = 달리기 다리 있음, 1 = 걷기만, 0 = 브라우저). window.__health로 상태·달리기를 바꾼다.
async function phone(page, { v = 2, state = 'ready', fields = 'steps,m,min', runs = RUNS, none = '' } = {}) {
  await page.addInitScript(o => {
    if (!o.v) return;
    const base = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', { get: () => `${base} KPTUAndroid/0.5.62 KPTUHealth/${o.v}` });
    const subs = [], H = window.__health = { ...o, sent: [], say: data => { for (const fn of subs) fn({ data }); }, tell: () => H.say('health:state:' + H.state + (H.state === 'ready' ? ':' + H.fields : '')) };
    window.KPTUAppShell = {
      addEventListener: (_, fn) => subs.push(fn), removeEventListener() {},
      postMessage: text => {
        if (typeof text !== 'string' || !text.startsWith('health:')) return;
        H.sent.push(text);
        setTimeout(() => {
          if (text === 'health:state') H.tell();
          else if (text === 'health:ask') { H.state = 'ready'; H.tell(); }
          else if (text.startsWith('health:get:')) H.say('health:days:{"days":[]}');
          else if (text.startsWith('health:runs:') && o.v >= 2) {
            const [from, to] = text.slice(12).split(':');
            H.say('health:runs:' + JSON.stringify(H.none ? { none: H.none } : { runs: H.runs.filter(r => r.d >= from && r.d <= to) }));
          }
        }, 5);
      },
    };
  }, { v, state, fields, runs, none });
}
async function boot(page, { app = {}, width = 412, height = 915, ...opts } = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await phone(page, app);
  const srv = repeatServer(page, { tracks: [RUN], ...opts });
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await homeLineReady(page, opts.tracks || [RUN]); // 홈 줄에 달리기 칩은 없다(HV10) — 받아 오기는 그대로
  return { ...srv, errors };
}
const asked = async page => (await page.evaluate(() => window.__health?.sent || [])).filter(x => x.startsWith('health:runs:'));
async function openList(page) { await line(page).locator('[data-repeat-open]').click(); return sheetBox(page); }
const liveRuns = f => f.state.entries.filter(e => e.kind === 'distance' && !e.deleted_at).map(e => `${e.day} ${e.data.start || '-'} ${e.data.meters}`).sort();

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 앱을 열면 새 달리기만 한 요청으로 넣고, 지운 줄은 안 살아나고, 손으로 적은 줄은 숫자를 지킨다`, async ({ page }) => {
    const entries = [E('t1', 'r', '2026-10-05', 'distance', { sport: 'run', meters: 3000, seconds: 1200, start: '19:30' }, { deleted_at: '2026-10-05T12:00:00Z' }), // 화면에서 지운 달리기
      E('h1', 'r', '2026-10-03', 'distance', { sport: 'run', meters: 5000, seconds: 1750 })]; // 손으로 적은 달리기
    const f = await boot(page, { width, height, entries });
    await expect.poll(() => entryWrites(f).length).toBe(2);
    // 처음(폰에서 온 줄이 아직 없음)은 29일 전부터 한 번.
    expect(await asked(page)).toEqual(['health:runs:2026-09-07:2026-10-06']);
    const [post, patch] = entryWrites(f);
    expect(post.method).toBe('POST');
    expect(post.body.map(b => [b.track_id, b.day, b.kind, b.data])).toEqual([['r', '2026-09-20', 'distance', { sport: 'run', meters: 7000, seconds: 2400, start: '06:30' }], ['r', TODAY, 'distance', { sport: 'run', meters: 4000, seconds: 1500, start: '06:10' }]]);
    expect(patch).toMatchObject({ method: 'PATCH', body: { data: { sport: 'run', meters: 5000, seconds: 1750, start: '07:00' } } }); // 적은 숫자는 그대로, 시작 시각만
    expect(liveRuns(f)).toEqual(['2026-09-20 06:30 7000', '2026-10-03 07:00 5000', '2026-10-06 06:10 4000']);
    const sheet = await openList(page);
    await expect(sheet.locator('[data-repeat-card-item="r"]')).toContainText('4km'); // 오늘 달리기가 들어왔다
    await expect(sheet.locator('[data-run-note="r"]')).toBeHidden(); // 잘 들어오면 안내 없음
    // 10분이 지나 앱으로 돌아오면 최근 7일만 다시 묻고, 새 것이 없으면 아무것도 쓰지 않는다. 새 달리기가 생기면 그것만.
    await page.clock.setFixedTime(new Date('2026-10-06T01:11:00Z'));
    await page.evaluate(() => window.__health.tell());
    await expect.poll(() => asked(page)).toEqual(['health:runs:2026-09-07:2026-10-06', 'health:runs:2026-09-30:2026-10-06']);
    await page.waitForTimeout(300);
    expect(entryWrites(f).length).toBe(2);
    await page.clock.setFixedTime(new Date('2026-10-06T01:22:00Z'));
    await page.evaluate(() => { window.__health.runs.push({ d: '2026-10-06', start: '10:00', sec: 600, m: 2000 }); window.__health.tell(); });
    await expect.poll(() => entryWrites(f).length).toBe(3);
    expect(entryWrites(f)[2].body.map(b => b.data.start)).toEqual(['10:00']);
    expect(f.errors).toEqual([]);
  });
}

test('켜지 않은 거리 습관: 달리기 카드에만 [가져오기], 누르면 그 습관에 켜고 바로 들어온다', async ({ page }) => {
  const entries = [E('s1', 's', '2026-10-04', 'distance', { sport: 'swim', meters: 800, seconds: 1500 })];
  const f = await boot(page, { tracks: [PLAIN, SWIM], entries });
  const sheet = await openList(page), note = sheet.locator('[data-run-note="r"]');
  await expect(note).toHaveText('달리기를 폰에서 저절로 가져올 수 있어요가져오기');
  await expect(sheet.locator('[data-run-note="s"]')).toBeHidden(); // 수영만 적은 습관에는 없다
  expect(await asked(page)).toEqual([]); // 누르기 전에는 묻지 않는다
  expect(entryWrites(f)).toEqual([]);
  await note.locator('[data-run-act="start"]').click();
  await expect.poll(() => trackWrites(f).length).toBe(1);
  expect(trackWrites(f)[0].body).toEqual({ fields: { phone_run: true } });
  await expect.poll(() => liveRuns(f).filter(x => !x.includes(' - ')).length).toBe(4);
  expect(f.state.entries.filter(e => e.track_id === 's').length).toBe(1);
  await expect(note).toBeHidden();
  expect(f.errors).toEqual([]);
});

test('폰이 못 읽으면 안내 한 줄과 [다시], 누르면 들어온다 · 운동 읽기가 꺼져 있으면 [설정 열기]', async ({ page }) => {
  const f = await boot(page, { app: { none: 'failed' } });
  const sheet = await openList(page), note = sheet.locator('[data-run-note="r"]');
  await expect(note).toHaveText('달리기를 가져오지 못했어요다시');
  expect(entryWrites(f)).toEqual([]);
  await page.evaluate(() => { window.__health.none = ''; });
  await note.locator('[data-run-act="again"]').click();
  await expect.poll(() => liveRuns(f).length).toBe(4);
  await expect(note).toBeHidden();
  await page.evaluate(() => { window.__health.fields = 'steps,m'; window.__health.tell(); });
  await expect(note).toHaveText('운동 읽기는 꺼져 있어요설정 열기');
  expect(f.errors).toEqual([]);
});

test('옛 폰 앱(걷기 다리만)과 브라우저: 달리기를 묻지 않고, 옛 앱은 새 판 안내 한 줄', async ({ page }) => {
  const f = await boot(page, { app: { v: 1 } });
  const sheet = await openList(page);
  await expect(sheet.locator('[data-run-note="r"]')).toHaveText('폰 앱을 새 판으로 바꾸면 달리기가 저절로 들어와요');
  expect(await asked(page)).toEqual([]);
  expect(entryWrites(f)).toEqual([]);
  expect(f.errors).toEqual([]);
});
test('브라우저: 안내 없이 저장된 달리기만 본다', async ({ page }) => {
  const f = await boot(page, { app: { v: 0 }, entries: [E('e1', 'r', TODAY, 'distance', { sport: 'run', meters: 4000, seconds: 1500, start: '06:10' })] });
  const sheet = await openList(page);
  await expect(sheet.locator('[data-repeat-card-item="r"]')).toBeVisible();
  await expect(sheet.locator('[data-run-note]')).toHaveCount(0);
  expect(entryWrites(f)).toEqual([]);
  expect(f.errors).toEqual([]);
});
