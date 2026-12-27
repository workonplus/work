import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { styleMeter, PHONE } from './helpers/style-work.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 앱 점검 07(이슈 #4488, docs/design/app-audit/07-큰목록-보이는만큼.md 1번 '먼저 잰다'): 큰 목록이 문서에 남기는 요소 수를 지킨다.
// 운영과 비슷한 양(자료 2,300·노트 1,250, speed-real-data.mjs), 폰 폭 412. 요소 수는 기계 빠르기와 상관없이 같은 값이다.
// 판정: 화면 칸 요소 수·목록 줄 수가 기준표(big-list-nodes-baseline.json)보다 늘면 실패(여유 2%), 줄면 기준표를 줄인다.
// 목록을 '보이는 만큼만' 두게 고치는 PR은 이 기준표를 내린다. 돌아오기의 모양 계산·배치 횟수와 시간은 기록만 한다.
// 기준표를 다시 뽑을 때: BIG_LIST_PRINT=1 로 돌리면 잰 값을 그대로 찍는다.
const BASE = JSON.parse(readFileSync(new URL('./big-list-nodes-baseline.json', import.meta.url), 'utf8'));
test.describe.configure({timeout: 360000});
test('큰 목록: 업무 자료·노트 [목록] 보기가 문서에 남기는 요소 수가 기준표보다 늘지 않는다 (폰 412)', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width: PHONE.width, height: PHONE.height});
  await installSpeedServer(page, {real: true, delays: {...REAL_DELAYS, rest: 60, calendarEvents: 120, calendarStatus: 80, tasks: 120, edge: 60, photoUrls: 200, photoSync: 200, photoLibrary: 150, photoMonths: 150, cloudList: 200}, features: ['outside', 'files']});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 90000);
  const meter = await styleMeter(page, {cpu: PHONE.cpu});
  const go = async view => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 60000}), `${view} 화면이 보임`).not.toBeNull(); };
  const count = () => page.evaluate(() => ({library: document.querySelectorAll('#libraryView *').length, note: document.querySelectorAll('#basketView *').length, noteRows: document.querySelectorAll('#basketView [data-nx-note]').length}));
  for (const view of ['note', 'library', 'calendar', 'tasks', 'home']) await go(view); // 화면 전환 시험(style-work.spec.mjs)과 같은 데우기 — 기준 값을 그 차례에서 쟀다
  await meter.quiet();
  const warm = await count();
  // 업무 자료로 돌아오기(이미 연 화면): 모양 계산·배치(기록).
  const back = await meter.measure(() => openScreen(page, 'library'), () => screenShown(page, 'library', {timeout: 60000}));
  // 노트 [목록] 보기: 줄이 다 붙을 때까지(지금은 나눠서 끝내 모두 붙인다) 기다린 뒤 센다.
  await go('note');
  const open = await meter.measure(() => page.evaluate(() => document.querySelector('#basketView [data-note-view="list"]').click()), () => page.waitForFunction(() => document.querySelectorAll('#basketView [data-nx-note]').length > 0));
  let rows = -1;
  for (let i = 0; i < 40; i++) { await page.waitForTimeout(500); const now = (await count()).noteRows; if (now === rows) break; rows = now; }
  const list = await count();
  const home = await meter.measure(() => openScreen(page, 'home'), () => screenShown(page, 'home', {timeout: 60000}));
  const got = {libraryNodes: warm.library, noteListNodes: list.note, noteListRows: list.noteRows};
  console.log(`\n| 재는 것 | 값 |\n|---|---:|\n| 업무 자료 화면 칸 요소 | ${got.libraryNodes} |\n| 노트 [목록] 보기 화면 칸 요소 | ${got.noteListNodes} |\n| 노트 [목록] 보기 줄 | ${got.noteListRows} |`);
  console.log(`| 동작 | 모양 계산(번) | 배치(번) | 모양 계산 ms | 배치 ms |\n|---|---:|---:|---:|---:|\n` + [['홈 → 업무 자료(돌아오기)', back], ['노트 [목록] 보기 열기', open], ['노트 [목록] 보기 → 홈', home]].map(([n, r]) => `| ${n} | ${r.recalc} | ${r.layout} | ${r.recalcMs} | ${r.layoutMs} |`).join('\n'));
  if (process.env.BIG_LIST_PRINT) console.log('BIG_LIST ' + JSON.stringify(got));
  await test.info().attach('big-list-nodes.json', {body: JSON.stringify({got, back, open, home}, null, 1), contentType: 'application/json'});
  for (const [name, value] of Object.entries(got)) {
    expect(BASE[name], `${name}: 기준표에 값이 있음`).toBeGreaterThan(0);
    expect(value, `${name}: ${value}(허용 ${BASE[name]} + 2%) — 큰 목록이 문서에 남기는 요소가 늘었다. 보이는 만큼만 두거나 접힌 것은 만들지 않는다`).toBeLessThanOrEqual(Math.ceil(BASE[name] * 1.02));
  }
  expect(errors).toEqual([]);
});
