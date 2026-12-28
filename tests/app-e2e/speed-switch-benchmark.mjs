// SPEED-SWITCH(12/28 속도 재기): 메뉴를 누른 뒤 그 화면의 '내용'이 보일 때까지를 잰다. 운영 서버에 가지 않는다.
// 가짜 서버는 '한꺼번에 많이 보내면 줄이 밀리는' 서버다(helpers/speed-server.mjs crowd — 표 읽기를 slots개씩, 하나에 ms). 자료 양은 speed-real-data.mjs.
// 장면 ① 쉰 뒤 처음 누름: 앱을 새로 켜고 --rest초 쉰 뒤 화면을 하나씩 처음 누른다. ② 두 번째 누름. ③ 빨리 옮겨 다니기: 앱을 새로 켜고 홈이 보이자마자
//   화면 여섯을 0.15초 간격으로 누르고 마지막 화면의 내용이 보일 때까지(그동안 서버 줄에 가장 많이 선 수·가장 늦은 답도 적는다).
//   '반응' = 본문 자리가 틀로 바뀌었거나 그 화면이 나온 때, '내용' = 그 화면 칸이 보이고 글·목록 자리에 기다림이 없을 때(9초에서 끊음).
// 사용: python3 tests/app-e2e/helpers/speed-static-server.py 8125 &  뒤
//   node tests/app-e2e/speed-switch-benchmark.mjs [--width=1280|412] [--rest=40] [--slots=6] [--ms=60-120] [--origin=http://127.0.0.1:8125] [--out=/tmp/x.json]
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, serialDepth, homeTodayShown, openScreen, screenShown, screenReacted } from './helpers/speed-measure.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const width = Number(args.width || 1280), phone = width < 761, ORIGIN = args.origin || 'http://127.0.0.1:8125', CUT = 9000;
const rest = Number(args.rest ?? 40), crowd = {slots: Number(args.slots || 6), ms: (args.ms || '60-120').split('-').map(Number)};
const SCREENS = [['note', '노트'], ['basket', '잊지 말기'], ['calendar', '일정'], ['tasks', '할 일'], ['team', '조직 관리'], ['meetings', '사업 관리'], ['library', '업무 자료'],
  ['files', '드라이브'], ['photos', '사진'], ['reading', '저장한 글'], ['outside', '읽을 거리'], ['weekly', '주간 보고'], ['wardrobe', '옷장'], ['plants', '식물'], ['habits', '습관'], ['diary', '일기']];
const HOP = ['team', 'library', 'calendar', 'reading', 'meetings', 'note'];
const browser = await chromium.launch();
async function start() {
  const context = await browser.newContext({viewport: {width, height: phone ? 915 : 800}, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul'});
  const page = await context.newPage();
  const server = await installSpeedServer(page, {real: true, delays: REAL_DELAYS, crowd, features: ['outside', 'files', 'life', 'weekly_report']});
  const log = trackRequests(page);
  await page.goto(`${ORIGIN}/app/login/?return=${encodeURIComponent(`${ORIGIN}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  await page.goto(`${ORIGIN}/app/`);
  const home = await homeTodayShown(page, 60000);
  return {context, page, server, log, home};
}
const out = {width, rest, crowd, rows: []};
{
  const {context, page, server, log, home} = await start();
  out.home = {shown: Math.round(home.shellMs), today: Math.round(home.ms)};
  await page.waitForTimeout(rest * 1000);
  out.restRequests = log.all.filter(r => r.kind !== 'module').length;
  for (const round of ['처음', '두 번째']) for (const [view, name] of SCREENS) {
    log.mark(name);
    await openScreen(page, view);
    const react = await screenReacted(page, view), shown = await screenShown(page, view, {timeout: CUT});
    await page.waitForTimeout(1000);
    const reqs = log.since(name).filter(r => r.kind !== 'module');
    out.rows.push({round, view, name, react, shown, requests: reqs.length, serial: serialDepth(reqs)});
  }
  out.slow = server.crowd.slow; out.peak = server.crowd.peak;
  await context.close();
}
{
  const {context, page, server} = await start();
  await page.waitForTimeout(1500);
  server.crowd.slow = 0; server.crowd.peak = 0;
  for (const view of HOP.slice(0, -1)) { await openScreen(page, view); await page.waitForTimeout(150); }
  await openScreen(page, HOP.at(-1));
  const shown = await screenShown(page, HOP.at(-1), {timeout: 30000});
  await page.waitForTimeout(500);
  out.hop = {shown, slow: server.crowd.slow, peak: server.crowd.peak};
  await context.close();
}
await browser.close();
if (args.out) writeFileSync(args.out, JSON.stringify(out, null, 1));
const cell = (view, round, key) => { const v = out.rows.find(r => r.view === view && r.round === round)?.[key]; return v == null ? (key === 'requests' || key === 'serial' ? '' : '9000+') : Math.round(v); };
console.log(`${width}px · 쉰 시간 ${rest}초 · 서버 ${crowd.slots}개씩 ${crowd.ms.join('~')}ms · 홈 보임 ${out.home.shown} · 오늘 줄 ${out.home.today} · 쉬는 동안까지 요청 ${out.restRequests}`);
console.log('| 화면 | 처음 반응 | 처음 내용 | 요청 | 직렬 | 두 번째 내용 | 요청 |\n|---|---:|---:|---:|---:|---:|---:|');
for (const [view, name] of SCREENS) console.log(`| ${name} | ${cell(view, '처음', 'react')} | ${cell(view, '처음', 'shown')} | ${cell(view, '처음', 'requests')} | ${cell(view, '처음', 'serial')} | ${cell(view, '두 번째', 'shown')} | ${cell(view, '두 번째', 'requests')} |`);
console.log(`빨리 옮겨 다니기(여섯 화면 0.15초 간격): 마지막 화면 내용 ${out.hop.shown == null ? '30000+' : Math.round(out.hop.shown)}ms · 서버 줄 최대 ${out.hop.peak} · 가장 늦은 답 ${out.hop.slow}ms (한 번씩 누를 때: 줄 최대 ${out.peak} · 가장 늦은 답 ${out.slow}ms)`);
