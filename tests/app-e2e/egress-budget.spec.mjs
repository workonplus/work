import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { budgetTables } from './helpers/speed-real-data.mjs';
import { heavyServer, MENUS, QUICK, groupsOf, sum, isFirst, firstRows, prepareAway, awayAndBack } from './helpers/egress-data.mjs';
import { overBudget } from './helpers/egress-limit.mjs';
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
// 이슈 #5560: 떠났다가 돌아올 때(잠깐 1분, 한참 11분 — 서버 맞추기 간격 10분을 넘김)와 요청 수·묻는 곳 목록까지 본다. 가짜 서버는 모르는 표에 빈 답을 주므로 새 표를 읽기 시작해도 바이트로는 안 보인다: '묻는 곳'이 그것을 잡는다.
test('켜기 예산: 앱을 켜고, 다시 돌아오고, 메뉴를 한 바퀴 돌 때 받는 양이 상한을 넘지 않는다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width: 1280, height: 800});
  await prepareAway(page);
  const server = await installSpeedServer(page, {...heavyServer, delays: QUICK});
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
  const back = async minutes => { await awayAndBack(page, minutes); server.last = Date.now(); await settle(server); return server.take(); }; // 돌아온 때부터 다시 조용함을 센다: 한 박자 쉬고 묻는 화면이 있다(달력 0.25초 등)
  // 켤 때 시작한 사진 달 미리 받기(od-warm.js)는 한가한 틈마다 한 달씩 이어져, 바쁜 기계에서는 끝이 이 구간까지 넘어온다(CI에서 24번·1.1KB).
  // 돌아와서 받은 것이 아니므로 짧게 떠난 구간에서만 뺀다. 한참 뒤(backLate)는 그대로 잰다.
  const backHome = await back(1); for (const map of [backHome.counts, backHome.bytes]) delete map['functions/onedrive-photos'];
  const round = async () => { const spans = []; for (const view of MENUS) { await shownThenQuiet(page, server, view); spans.push(server.take()); } await settle(server); spans.push(server.take()); return spans; };
  const first = await round(), second = await round(), backLate = await back(11); // backLate: 메뉴를 모두 연 채 홈에서 한참 떠났다 돌아온다
  const bytes = spans => spans.reduce((n, s) => n + sum(s.bytes), 0), requests = spans => spans.reduce((n, s) => n + s.asks.filter(([address]) => new URL(address).pathname.startsWith('/rest/v1/')).length, 0); // 표·RPC 물음만: 뒤에서 도는 사진 달 미리 받기(od-warm.js)는 기계 빠르기에 따라 몇 달을 받는지가 달라진다
  const steps = {stay: [opened, more], back: [backHome], round: first, second_round: second, back_late: [backLate]};
  const got = {start, stay: stayed, back: bytes([backHome]), start_and_round: stayed + bytes(first), second_round: bytes(second), back_late: bytes([backLate]),
    requests: Object.fromEntries(Object.entries(steps).map(([name, spans]) => [name, requests(spans)])),
    asks: Object.fromEntries(['stay', 'back', 'back_late'].map(name => [name, Object.keys(groupsOf(...steps[name])).sort()]))};
  console.log('EGRESS_START ' + JSON.stringify({...got, groups: groupsOf(opened, more, ...first), back: groupsOf(backHome, backLate)}));
  expect(overBudget(got, budget.start)).toEqual([]);
  expect(errors).toEqual([]);
});
