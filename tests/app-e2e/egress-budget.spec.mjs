import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { budgetTables } from './helpers/speed-real-data.mjs';
import { heavyServer, MENUS, QUICK, groupsOf, sum, isFirst, firstRows } from './helpers/egress-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 나가는 데이터 바이트 예산(요청 #4954, docs/design/egress-budget.md). 홈·노트·파일·사업 관리를 두 바퀴 돌며 서버가 준 답 본문을 묶음별로 잰다.
// 상한은 tests/fixtures/egress-budget.json: first = 첫 바퀴 바이트 상한, second_ratio = 둘째 바퀴 ÷ 첫 바퀴 상한(목록을 고친 PR이 자기 표를 넣는다).
// 양은 화면 폭과 상관없으므로 폰 폭(412) 한 번만 돈다. 운영 서버에 가지 않는다(가짜 자료).
const budget = JSON.parse(readFileSync(new URL('../fixtures/egress-budget.json', import.meta.url), 'utf8'));
const SCREENS = ['home', 'note', 'library', 'meetings'];
const total = map => Object.values(map).reduce((a, b) => a + b, 0);

// 화면이 뜬 뒤에도 뒤에서 이어 받는 것(노트 글·미리 열기 등)이 다 올 때까지: 기다리는 요청이 없고 마지막 답 뒤로 새 요청이 없다.
const settle = (server, quiet = 1500) => expect.poll(() => server.pending === 0 && Date.now() - server.last > quiet, {timeout: 40000, intervals: [100]}).toBe(true);
// 상한은 한 바퀴의 합이다: 화면 사이에서는 짧게(이어 묻는 틈 QUICK 답 40ms의 열 배) 쉬고, 바퀴 끝에서만 길게 기다려 늦은 읽기까지 그 바퀴에 넣는다(요청 5422 — 화면마다 1.5초씩이라 스무 번 되풀이가 30분을 넘었다).
const BETWEEN = 400;
const shownThenQuiet = async (page, server, view) => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 30000}), view).not.toBeNull(); await settle(server, BETWEEN); };
test.beforeEach(() => test.setTimeout(240000)); // 두 시험 모두 화면 여러 곳을 두 바퀴 돈다
test('바이트 예산: 네 화면 첫 바퀴와 둘째 바퀴에 받는 양이 상한을 넘지 않는다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width: 412, height: 900});
  const server = await installSpeedServer(page, {real: true, delays: QUICK, realFor: budgetTables, marks: true, answer: (url, body, method, tables) => method === 'GET' ? firstRows(url, tables) : undefined});
  const round = async () => {
    for (const view of SCREENS) await shownThenQuiet(page, server, view);
    await settle(server);
    return server.take();
  };
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000); await settle(server);
  const first = await round(), second = await round();
  const groups = [...new Set([...Object.keys(first.bytes), ...Object.keys(second.bytes)])].sort((a, b) => (first.bytes[b] || 0) - (first.bytes[a] || 0));
  const table = {first: {total: total(first.bytes), requests: total(first.counts)}, second: {total: total(second.bytes), requests: total(second.counts)},
    groups: Object.fromEntries(groups.map(g => [g, [first.counts[g] || 0, first.bytes[g] || 0, second.counts[g] || 0, second.bytes[g] || 0]]))};
  console.log('EGRESS_BUDGET ' + JSON.stringify(table));
  const over = [];
  for (const [name, limit] of Object.entries(budget.first)) { const got = name === 'total' ? total(first.bytes) : first.bytes[name] || 0; if (got > limit) over.push(`첫 바퀴 ${name}: ${got} > ${limit}`); }
  for (const [name, ratio] of Object.entries(budget.second_ratio)) {
    const base = first.bytes[name] || 0, got = second.bytes[name] || 0;
    if (!base) over.push(`${name}: 첫 바퀴에 받은 것이 없어 비율을 잴 수 없음`);
    else if (got / base > ratio) over.push(`둘째 바퀴 ${name}: ${got} ÷ ${base} = ${(got / base).toFixed(3)} > ${ratio}`);
  }
  expect(over).toEqual([]);
  expect(errors).toEqual([]);
});

// 요청 4954(12/29): 하루 양은 '앱을 새로 켠 횟수 × 켤 때 받는 양'이 정한다. 그래서 운영만큼 무거운 자료로 켜기(작은 화면 미리 열기까지)와 메뉴 한 바퀴를 따로 묶는다.
// 큰 목록을 받는 화면(BIG_VIEWS)은 이어서 BIG_STAY_MS 동안 보고 있을 때만 미리 열린다. 자료 전체는 그때도 받지 않고 업무 자료에 들어갈 때 받는다 — 들어가기 전에 나가면 실패한다.
test('켜기 예산: 앱을 한 번 켜고 메뉴를 한 바퀴 돌 때 받는 양이 상한을 넘지 않는다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width: 1280, height: 800});
  const server = await installSpeedServer(page, {...heavyServer, delays: QUICK}), limit = budget.start;
  const whole = address => { const url = new URL(address); return url.pathname === '/rest/v1/app_documents' && !isFirst(url) && !/(^|&)(meeting_id|id|file_id|document_id|organization_id|project_id)=/.test(url.search.slice(1)); };
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000); await settle(server, 800); server.take();
  await page.goto(`${appOrigin}/app/`); await homeTodayShown(page, 60000);
  // 미리 여는 화면 표는 앱이 쓰는 그 파일에서 읽는다.
  const {small, big, stay} = await page.evaluate(async () => { const m = await import('/app/open-ahead.mjs'); return {small: m.AHEAD_VIEWS.filter(view => !m.BIG_VIEWS.includes(view)), big: m.BIG_VIEWS, stay: m.BIG_STAY_MS}; });
  const ready = async (views, timeout) => { for (const view of views) await expect.poll(() => page.evaluate(view => window.KPTUViewLoader.isLoaded(view), view), {timeout, message: view, intervals: [100]}).toBe(true); };
  await ready(small, 14000); await settle(server, 800);
  const opened = server.take(), late = opened.asks.findIndex(([address]) => isFirst(new URL(address))); // 느린 기계에서 이미 stay를 넘겼으면 큰 화면(업무 자료가 첫째)을 열기 앞까지만 켜기로 센다
  const start = (late < 0 ? opened.asks : opened.asks.slice(0, late)).reduce((n, [, bytes]) => n + bytes, 0);
  await ready(big, stay + 14000); await settle(server);
  const more = server.take(), stayed = sum(opened.bytes) + sum(more.bytes);
  expect([...opened.asks, ...more.asks].filter(([address]) => whole(address)), '자료 전체는 업무 자료에 들어가기 전에 받지 않는다').toEqual([]);
  const round = async () => { const spans = []; for (const view of MENUS) { await shownThenQuiet(page, server, view); spans.push(server.take()); } await settle(server); spans.push(server.take()); return spans; };
  const first = await round(), second = await round(), bytes = spans => spans.reduce((n, s) => n + sum(s.bytes), 0);
  const got = {start, stay: stayed, start_and_round: stayed + bytes(first), second_round: bytes(second)};
  console.log('EGRESS_START ' + JSON.stringify({...got, requests: [sum(opened.counts) + sum(more.counts), first.reduce((n, s) => n + sum(s.counts), 0), second.reduce((n, s) => n + sum(s.counts), 0)], groups: groupsOf(opened, more, ...first)}));
  for (const [name, max] of Object.entries(limit)) expect(got[name], name).toBeLessThanOrEqual(max);
  expect(errors).toEqual([]);
});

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
