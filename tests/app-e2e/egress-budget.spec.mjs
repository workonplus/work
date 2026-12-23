import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { budgetTables } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 나가는 데이터 바이트 예산(요청 #4954, docs/design/egress-budget.md). 홈·노트·파일·사업 관리를 두 바퀴 돌며 서버가 준 답 본문을 묶음별로 잰다.
// 상한은 tests/fixtures/egress-budget.json: first = 첫 바퀴 바이트 상한, second_ratio = 둘째 바퀴 ÷ 첫 바퀴 상한(목록을 고친 PR이 자기 표를 넣는다).
// 양은 화면 폭과 상관없으므로 폰 폭(412) 한 번만 돈다. 운영 서버에 가지 않는다(가짜 자료).
const budget = JSON.parse(readFileSync(new URL('../fixtures/egress-budget.json', import.meta.url), 'utf8'));
const SCREENS = ['home', 'note', 'library', 'meetings'];
const QUICK = {calendarEvents: 40, calendarStatus: 40, tasks: 40, edge: 30, rest: 30, auth: 20, photoUrls: 40, photoSync: 40, photoLibrary: 40, photoMonths: 40, cloudList: 40};
const total = map => Object.values(map).reduce((a, b) => a + b, 0);

test('바이트 예산: 네 화면 첫 바퀴와 둘째 바퀴에 받는 양이 상한을 넘지 않는다', async ({ page }) => {
  test.setTimeout(150000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width: 412, height: 900});
  const server = await installSpeedServer(page, {real: true, delays: QUICK, realFor: budgetTables, marks: true});
  // 화면이 뜬 뒤에도 뒤에서 이어 받는 것(노트 글 등)이 다 올 때까지: 기다리는 요청이 없고 마지막 답 뒤로 새 요청이 없다.
  const settled = () => expect.poll(() => server.pending === 0 && Date.now() - server.last > 1500, {timeout: 40000}).toBe(true);
  const round = async () => {
    for (const view of SCREENS) { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 30000}), view).not.toBeNull(); await settled(); }
    return server.take();
  };
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000); await settled();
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
