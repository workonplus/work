import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { heavyServer, QUICK, groupsOf, sum } from './helpers/egress-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 나가는 데이터(요청 4954, docs/design/egress-budget.md 1-3절): 탭끼리 나눠 쓰기·통화 미리 열기. 상한 시험(egress-budget.spec.mjs)과 따로 둔다 — 한 파일이면 스무 번 되풀이가 30분을 넘는다.
// 앱이 미리 여는 것까지 다 조용해질 때까지: 큰 화면은 15초 이어서 보고 있은 뒤에야 열려 그보다 길게 둔다(egress-budget.spec.mjs settle과 같음).
const settle = (server, quiet = 1500) => expect.poll(() => server.pending === 0 && Date.now() - server.last > quiet, {timeout: 40000, intervals: [100]}).toBe(true);
const shownThenQuiet = async (page, server, view) => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 14000}), view).not.toBeNull(); await settle(server, 400); };
test.beforeEach(() => test.setTimeout(120000)); // 운영만큼 무거운 자료로 탭 둘을 열고, 통화는 이어서 15초 보고 있어야 미리 열린다

// 요청 4954(2027-01-01): 앱 탭을 하나 더 열면 목록을 서버에서 다시 받지 않고 열려 있는 탭의 것으로 시작한다(app/tab-share.mjs). 서버에는 판만 묻는다.
test('두 번째 탭: 큰 목록은 열려 있는 탭에서 받고, 그 사이 바뀐 줄만 서버에서 받는다', async ({ page, context }) => {
  await page.setViewportSize({width: 1280, height: 800});
  const server = await installSpeedServer(page, {...heavyServer, delays: QUICK});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  for (const view of ['note', 'library']) await shownThenQuiet(page, server, view);
  await settle(server); const alone = server.take();
  const next = await context.newPage(); await next.setViewportSize({width: 1280, height: 800});
  const other = await installSpeedServer(next, {...heavyServer, realFor: () => structuredClone(server.tables), delays: QUICK});
  other.tables.app_notes.find(n => n.kind === 'note' && !n.archived_at).updated_at = new Date().toISOString();
  await next.goto(`${appOrigin}/app/`); await homeTodayShown(next, 60000);
  for (const view of ['note', 'library']) await shownThenQuiet(next, other, view);
  await settle(other); const second = other.take();
  const of = (span, name) => span.bytes[name] || 0, big = ['app_notes:note', 'app_notes:basket', 'app_library_folder_items', 'app_note_folders'];
  console.log('EGRESS_SECOND_TAB ' + JSON.stringify({first: sum(alone.bytes), second: sum(second.bytes), groups: groupsOf(second)}));
  for (const name of big) expect(of(second, name) / of(alone, name), name).toBeLessThan(0.15);
  expect(sum(second.bytes) / sum(alone.bytes)).toBeLessThan(0.25);
});
// 통화 화면을 미리 열 때는 최근 것만 읽고, 들어오면 그것이 바로 보인 채 전체(120일)를 읽는다. 덜 받은 채 개수·'없음'을 말하지 않는다.
test('통화: 미리 열 때는 최근 14일만, 들어오면 전체가 이어진다', async ({ page }) => {
  await page.setViewportSize({width: 1280, height: 800});
  const server = await installSpeedServer(page, {...heavyServer, delays: QUICK});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  for (const view of ['reading', 'weekly', 'library', 'calls']) await expect.poll(() => page.evaluate(view => window.KPTUViewLoader.isLoaded(view), view), {timeout: 14000, message: view}).toBe(true); // 미리 열기 차례
  await settle(server);
  const calls = asks => asks.map(([address]) => new URL(address)).filter(url => /app_(feed_items|call_personal)$/.test(url.pathname) && url.searchParams.get('source') !== 'eq.telegram' && /points/.test(url.searchParams.get('select'))); // 통화 화면의 목록 읽기만
  const early = calls(server.take().asks), days = url => Math.round((Date.now() - Date.parse(url.searchParams.get('day').slice(4))) / 86400000);
  expect(early.length).toBe(2); for (const url of early) expect(/call_personal/.test(url.pathname) ? url.searchParams.get('kind') === 'in.(unsure)' : days(url) <= 16).toBe(true);
  let open; server.gate = url => /app_feed_items$/.test(url.pathname) && /points/.test(url.search) ? new Promise(done => { open = done; }) : null;
  await openScreen(page, 'calls');
  const list = page.locator('#cfList .feed-call'); await expect(list.first()).toBeVisible();
  const before = await list.count(), top = await list.first().innerText(); expect(before).toBeGreaterThan(0);
  await expect(page.locator('#cfList [data-wait]')).toHaveCount(1); await expect(page.locator('[data-cf-box="personal"]')).toHaveText(/^개인 통화함\s*›$/);
  await expect.poll(() => !!open).toBe(true); server.gate = null; open();
  await expect.poll(() => list.count()).toBeGreaterThan(before);
  await expect(page.locator('#cfList [data-wait]')).toHaveCount(0); expect(await list.first().innerText()).toBe(top);
  await expect(page.locator('[data-cf-box="personal"]')).toHaveText(/개인 통화함 \d+/);
});
test('통화: 미리 연 뒤 전체 읽기가 실패해도 보이던 최근 줄은 남고, 다시 시도로 이어진다', async ({ page }) => {
  await page.setViewportSize({width: 1280, height: 800});
  const server = await installSpeedServer(page, {...heavyServer, delays: QUICK});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  for (const view of ['reading', 'weekly', 'library', 'calls']) await expect.poll(() => page.evaluate(view => window.KPTUViewLoader.isLoaded(view), view), {timeout: 14000, message: view}).toBe(true);
  await settle(server);
  const fail = url => /app_feed_items$/.test(url.pathname) && url.searchParams.get('source') !== 'eq.telegram' && /points/.test(url.search);
  server.gate = url => (fail(url) ? 'cut' : null);
  await openScreen(page, 'calls');
  const list = page.locator('#cfList .feed-call'), note = page.locator('#cfList [data-cf-restfail]');
  await expect(note).toContainText('지난 통화를 불러오지 못했어요');
  const before = await list.count(); expect(before).toBeGreaterThan(0);
  await expect(page.locator('#cfList [data-wait]')).toHaveCount(0);
  server.gate = null;
  await note.getByRole('button', {name: '다시 시도'}).click();
  await expect.poll(() => list.count()).toBeGreaterThan(before);
  await expect(note).toHaveCount(0);
});
