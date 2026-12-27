import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { styleMeter, PHONE } from './helpers/style-work.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 앱 점검 05(이슈 #4488, docs/design/app-audit/05-화면전환-모양계산.md 가): 화면을 옮길 때 브라우저가 하는 모양 계산 횟수를 지킨다.
// 폰 흉내(폭 412, CPU 4배 느리게), 운영과 비슷한 자료 양(speed-real-data.mjs), 주요 화면을 한 번씩 연 뒤의 전환 넷.
// 판정은 횟수(모양 계산 + 배치)만: 기준표(style-work-baseline.json)보다 늘면 실패(여유 2번), 줄면 기준표를 줄인다. 시간은 기계마다 달라 기록만 한다.
// 기준표를 다시 뽑을 때: STYLE_WORK_PRINT=1 로 돌리면 잰 값을 그대로 찍는다.
const BASE = JSON.parse(readFileSync(new URL('./style-work-baseline.json', import.meta.url), 'utf8'));
const REPEAT = 3;
// 그림 틀이 한두 번 더 끼는 흔들림(기계가 바쁠 때)은 봐준다. 강제로 재는 고리가 새로 생기면 수십 번씩 늘어 이 여유를 훌쩍 넘는다.
const SLACK = 2;
test.describe.configure({timeout: 480000});
test('화면 전환: 모양 계산·배치 횟수가 기준표보다 늘지 않는다 (폰 412·CPU 4배)', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width: PHONE.width, height: PHONE.height});
  // 지연은 재는 것과 상관없으므로 짧게(자료 양만 운영과 비슷하게).
  await installSpeedServer(page, {real: true, delays: {...REAL_DELAYS, rest: 60, calendarEvents: 120, calendarStatus: 80, tasks: 120, edge: 60, photoUrls: 200, photoSync: 200, photoLibrary: 150, photoMonths: 150, cloudList: 200}, features: ['outside', 'files']});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 90000);
  const meter = await styleMeter(page, {cpu: PHONE.cpu});
  const go = async view => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 60000}), `${view} 화면이 보임`).not.toBeNull(); };
  // 데우기: 주요 화면을 한 번씩 연다(문서에 남는다).
  for (const view of ['note', 'library', 'calendar', 'tasks', 'home']) await go(view);
  const move = (from, to) => async () => {
    const runs = [];
    for (let i = 0; i < REPEAT; i++) { await go(from); runs.push(await meter.measure(() => openScreen(page, to), () => screenShown(page, to, {timeout: 60000}))); }
    return meter.best(runs);
  };
  const fold = async () => {
    await go('library');
    const pick = () => page.evaluate(() => { const d = [...document.querySelectorAll('#documentList details[data-lu-node]')].find(x => x.getClientRects().length); window.__FOLD__ = d; return !!d; });
    expect(await pick()).toBe(true);
    const runs = [];
    for (let i = 0; i < REPEAT * 2; i++) runs.push(await meter.measure(() => page.evaluate(() => { const d = window.__FOLD__; window.__FOLD_WAS__ = d.open; d.querySelector('summary').click(); }), () => page.waitForFunction(() => window.__FOLD__.open !== window.__FOLD_WAS__ || !window.__FOLD__.isConnected)));
    return meter.best(runs);
  };
  const got = {};
  for (const [name, run] of [['일정 → 할 일', move('calendar', 'tasks')], ['할 일 → 일정', move('tasks', 'calendar')], ['노트 → 업무 자료', move('note', 'library')], ['업무 자료 → 홈', move('library', 'home')], ['업무 자료 폴더 줄 접기·펴기', fold]]) got[name] = await run();
  const table = Object.entries(got).map(([name, r]) => `| ${name} | ${r.recalc} | ${r.layout} | ${r.recalcMs} | ${r.layoutMs} | ${r.scriptMs} |`).join('\n');
  console.log(`\n| 동작(${REPEAT}번) | 모양 계산(번) | 배치(번) | 모양 계산 ms | 배치 ms | 스크립트 ms |\n|---|---:|---:|---:|---:|---:|\n${table}`);
  if (process.env.STYLE_WORK_PRINT) console.log('STYLE_WORK ' + JSON.stringify(Object.fromEntries(Object.entries(got).map(([k, r]) => [k, {recalc: r.recalc, layout: r.layout}]))));
  await test.info().attach('style-work.json', {body: JSON.stringify(got, null, 1), contentType: 'application/json'});
  for (const [name, r] of Object.entries(got)) {
    const allow = BASE[name];
    expect(allow, `${name}: 기준표에 줄이 있음`).toBeTruthy();
    if (allow.record) continue; // 기록만(판마다 횟수가 달라 아직 판정하지 않는 동작 — 까닭은 기준표 note)
    expect(r.recalc, `${name}: 모양 계산 ${r.recalc}번(허용 ${allow.recalc} + 여유 ${SLACK}) — 전환 중 강제로 재는 곳·문서 전체를 묻는 CSS가 늘었다`).toBeLessThanOrEqual(allow.recalc + SLACK);
    expect(r.layout, `${name}: 배치 ${r.layout}번(허용 ${allow.layout} + 여유 ${SLACK})`).toBeLessThanOrEqual(allow.layout + SLACK);
  }
  expect(errors).toEqual([]);
});
