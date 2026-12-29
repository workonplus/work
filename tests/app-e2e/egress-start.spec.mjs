import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { heavyServer, MENUS, QUICK, groupsOf, sum } from './helpers/egress-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
const budget = JSON.parse(readFileSync(new URL('../fixtures/egress-budget.json', import.meta.url), 'utf8'));
// 화면이 뜬 뒤에도 뒤에서 이어 받는 것(노트 글·미리 열기)이 다 올 때까지. 둘째 바퀴의 양은 egress-budget.spec.mjs가 본다.
const settle = server => expect.poll(() => server.pending === 0 && Date.now() - server.last > 800, {timeout: 40000}).toBe(true);
const shownThenQuiet = async (page, server, view) => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 14000}), view).not.toBeNull(); await settle(server); };
// 요청 4954(12/29): 하루 양은 '앱을 새로 켠 횟수 × 켤 때 받는 양'이 정한다. 그래서 운영만큼 무거운 자료로 켜기(작은 화면 미리 열기까지)와 메뉴 한 바퀴를 따로 묶는다.
// 큰 목록을 받는 화면(BIG_VIEWS)은 이어서 BIG_STAY_MS 동안 보고 있을 때만 미리 열린다 — 자료 전체 읽기가 그보다 일찍 나가면 실패한다.
test('켜기 예산: 앱을 한 번 켜고 메뉴를 한 바퀴 돌 때 받는 양이 상한을 넘지 않는다', async ({ page }) => {
  test.setTimeout(150000); // 화면 스무 곳을 차례로 연다
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width: 1280, height: 800});
  const server = await installSpeedServer(page, {...heavyServer, delays: QUICK}), limit = budget.start;
  const whole = address => { const url = new URL(address); return url.pathname === '/rest/v1/app_documents' && !/(^|&)(meeting_id|id|file_id|document_id|organization_id|project_id)=/.test(url.search.slice(1)); };
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  const at = Date.now();
  server.take(); await page.goto(`${appOrigin}/app/`); await homeTodayShown(page, 60000);
  // 미리 여는 화면 표는 앱이 쓰는 그 파일에서 읽는다.
  const {small, stay} = await page.evaluate(async () => { const m = await import('/app/open-ahead.mjs'); return {small: m.AHEAD_VIEWS.filter(view => !m.BIG_VIEWS.includes(view)), stay: m.BIG_STAY_MS}; });
  for (const view of small) await expect.poll(() => page.evaluate(view => window.KPTUViewLoader.isLoaded(view), view), {timeout: 14000, message: view}).toBe(true);
  await settle(server);
  const opened = server.take(), early = opened.asks.findIndex(([address]) => whole(address));
  if (early >= 0) expect(opened.asks[early][2] - at, '자료 전체는 켜고 바로 받지 않는다').toBeGreaterThan(stay); // 느린 기계에서 이미 그 시간을 넘겼으면 그 앞까지만 잰다
  const start = (early < 0 ? opened.asks : opened.asks.slice(0, early)).reduce((n, [, bytes]) => n + bytes, 0);
  const round = async () => { const spans = []; for (const view of MENUS) { await shownThenQuiet(page, server, view); spans.push(server.take()); } return spans; };
  const first = await round(), bytes = spans => spans.reduce((n, s) => n + sum(s.bytes), 0);
  const got = {start, start_and_round: sum(opened.bytes) + bytes(first)};
  console.log('EGRESS_START ' + JSON.stringify({...got, requests: [sum(opened.counts), first.reduce((n, s) => n + sum(s.counts), 0)], groups: groupsOf(opened, ...first)}));
  for (const [name, max] of Object.entries(limit)) expect(got[name], name).toBeLessThanOrEqual(max);
  expect(errors).toEqual([]);
});
