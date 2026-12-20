// SPEEDNAV(요청 #4488, 12/20): 모든 메뉴·하위 탭을 '운영과 비슷한' 지연·자료 양(helpers/speed-real-data.mjs)으로 잰다. 운영 서버에 가지 않는다.
//   '반응' = 본문 자리가 틀로 바뀌었거나 그 화면이 나온 때.
// 첫 번째 누름 / 두 번째 누름 / 빠르게 이어 누르기(0.25초 간격) 셋을 잰다. 시간은 누른 순간부터다.
//   '보임' = 그 화면 칸이 보이고 화면 안에 회색 빈 줄(글·목록 자리의 기다림)이 없을 때. '표시 끝' = 숨지 않은 <kptu-wait>가 하나도 없을 때
//   (맨 위 가는 줄·굴려 내려야 보이는 '더 불러오기' 자리까지 — 12/20에 실제 앱에서 잰 방법). 9초에서 끊는다.
// 사용: python3 tests/app-e2e/helpers/speed-static-server.py 8125 &  뒤  node tests/app-e2e/speed-all-menus.mjs [--width=1280|412] [--out=/tmp/x.json]
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, serialDepth, homeTodayShown, openScreen, screenShown, screenReacted } from './helpers/speed-measure.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const width = Number(args.width || 1280), phone = width < 761, ORIGIN = args.origin || 'http://127.0.0.1:8125', CUT = 9000;
export const SCREENS = [['note', '노트'], ['basket', '잊지 말기'], ['calendar', '일정'], ['tasks', '할 일'], ['diary', '하루 기록'], ['habits', '습관'], ['wardrobe', '옷장'], ['plants', '식물'],
  ['library', '파일(업무 자료)'], ['files', '드라이브'], ['photos', '사진'], ['team', '조직 관리'], ['meetings', '사업 관리'], ['weekly', '주간 보고'], ['outside', '읽을 거리'], ['reading', '저장한 글'], ['home', '홈']];
const browser = await chromium.launch();
const context = await browser.newContext({viewport: {width, height: phone ? 915 : 800}, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul'});
const page = await context.newPage();
await installSpeedServer(page, {real: true, delays: REAL_DELAYS, features: ['outside', 'files']});
const log = trackRequests(page), out = [];
await page.goto(`${ORIGIN}/app/login/?return=${encodeURIComponent(`${ORIGIN}/app/`)}`);
await signInWithSession(page); await homeTodayShown(page, 60000);
await page.goto(`${ORIGIN}/app/`); await homeTodayShown(page, 60000);
await page.waitForTimeout(6000);
for (const round of ['처음', '두 번째', '이어 누르기']) for (const [view, name] of SCREENS) {
  log.mark(name);
  await openScreen(page, view);
  // 이어 누르기: 화면 둘을 0.25초 간격으로 누르고, 마지막 화면이 보일 때까지를 잰다.
  if (round === '이어 누르기') { const i = SCREENS.findIndex(s => s[0] === view), other = SCREENS[(i + 5) % SCREENS.length][0]; await page.waitForTimeout(250); await openScreen(page, other); await page.waitForTimeout(250); log.mark(name); await openScreen(page, view); }
  const react = await screenReacted(page, view);
  const shown = await screenShown(page, view, {timeout: CUT}), quiet = await screenShown(page, view, {timeout: Math.max(1, CUT - (shown ?? CUT)), every: true});
  const reqs = log.since(name).filter(r => r.kind !== 'module');
  out.push({round, view, name, react, shown, quiet, requests: reqs.length, depth: serialDepth(reqs)});
  await page.waitForTimeout(1200);
}
await browser.close();
if (args.out) writeFileSync(args.out, JSON.stringify(out, null, 1));
const cell = (view, round, key) => { const v = out.find(r => r.view === view && r.round === round)?.[key]; return v == null ? (['react', 'shown', 'quiet'].includes(key) ? '9000+' : '') : Math.round(v); };
console.log(`| 화면(${width}px) | 처음 반응 | 처음 보임 | 표시 끝 | 요청 | 직렬 | 두 번째 보임 | 표시 끝 | 요청 | 이어 누르기 보임 |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
for (const [view, name] of SCREENS) console.log(`| ${name} | ${cell(view, '처음', 'react')} | ${cell(view, '처음', 'shown')} | ${cell(view, '처음', 'quiet')} | ${cell(view, '처음', 'requests')} | ${cell(view, '처음', 'depth')} | ${cell(view, '두 번째', 'shown')} | ${cell(view, '두 번째', 'quiet')} | ${cell(view, '두 번째', 'requests')} | ${cell(view, '이어 누르기', 'shown')} |`);
