// 나가는 데이터 재기 도구(요청 #4954, docs/design/egress-budget.md 4절): 앱 한 번 켜기 → 그대로 두기(미리 열기) → 메뉴 한 바퀴 → 한 바퀴 더로 나눠 답 본문 크기(압축 전)와 요청 수를 묶음별로 적는다.
// 운영 서버에 가지 않는다(지어낸 자료 helpers/egress-data.mjs). 옛 판과 견줄 때는 그 판을 git worktree로 띄우고 --origin만 바꾼다.
// 사용: python3 tests/app-e2e/helpers/static-server.py 8125 &  뒤  node tests/app-e2e/egress-bench.mjs [--origin=http://127.0.0.1:8125] [--width=1280|412] [--idle=40] [--away=70] [--top=14] [--out=x.json]
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { heavyServer, MENUS, QUICK, groupsOf, sum } from './helpers/egress-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const width = Number(args.width || 1280), phone = width < 761, ORIGIN = args.origin || 'http://127.0.0.1:8125', idle = Number(args.idle || 40) * 1000;
const browser = await chromium.launch(), out = [], asks = [], menus = {};
const context = await browser.newContext({viewport: {width, height: phone ? 915 : 800}, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul'});
const page = await context.newPage();
const server = await installSpeedServer(page, {...heavyServer, delays: QUICK});
// 답을 기다리는 요청이 없고 마지막 답 뒤로 quiet 동안 새 답이 없을 때까지(뒤에서 이어 받는 노트 글·미리 열기까지).
const nap = ms => new Promise(done => setTimeout(done, ms));
const settled = async (quiet = 1500, limit = 40000) => { const end = Date.now() + limit; while (Date.now() < end && !(server.pending === 0 && Date.now() - server.last > quiet)) await nap(100); };
const put = (name, ...spans) => { const groups = groupsOf(...spans); out.push({name, requests: spans.reduce((n, s) => n + sum(s.counts), 0), bytes: spans.reduce((n, s) => n + sum(s.bytes), 0), groups}); for (const s of spans) for (const [address, bytes] of s.asks) asks.push([name, address, bytes]); };
const round = async name => {
  const spans = [];
  for (const view of MENUS) {
    await openScreen(page, view); if (await screenShown(page, view, {timeout: 15000}) == null) console.log(`(${view}: 15초 안에 다 보이지 않음)`);
    await settled(); const got = server.take(); spans.push(got); (menus[view] ||= []).push([sum(got.counts), sum(got.bytes)]);
  }
  put(name, ...spans);
};
await page.goto(`${ORIGIN}/app/login/?return=${encodeURIComponent(`${ORIGIN}/app/`)}`);
await signInWithSession(page); await homeTodayShown(page, 60000); await settled(800); server.take();
await page.goto(`${ORIGIN}/app/`); await homeTodayShown(page, 60000);
await nap(10000); await settled(); put('켜고 10초 남짓', server.take());
await nap(idle); await settled(); put('더 두기', server.take());
// 다른 창에 갔다가 돌아오기: 탭이 가려졌다 다시 보일 때 앱이 듣는 신호를 그대로 낸다(가려 둔 시간은 --away=초, 기본 70초).
const seen = state => page.evaluate(s => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => s}); Object.defineProperty(document, 'hidden', {configurable: true, get: () => s === 'hidden'}); document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); window.dispatchEvent(new Event(s === 'hidden' ? 'blur' : 'focus')); }, state);
await seen('hidden'); await nap(Number(args.away || 70) * 1000); await seen('visible'); await nap(3000); await settled(); put('돌아오기', server.take());
await round('한 바퀴'); await round('두 바퀴');
await browser.close();
if (args.out) writeFileSync(args.out, JSON.stringify({out, menus, asks}, null, 1));
const kb = n => (n / 1024).toFixed(0);
for (const step of out) { console.log(`${step.name}: ${step.requests}번 ${kb(step.bytes)}KB`); for (const [g, [n, b]] of Object.entries(step.groups).slice(0, Number(args.top || 14))) console.log(`   ${g}: ${n}번 ${kb(b)}KB`); }
console.log('| 메뉴 | 한 바퀴 요청 | KB | 두 바퀴 요청 | KB |\n|---|---:|---:|---:|---:|');
for (const [view, [a, b]] of Object.entries(menus)) console.log(`| ${view} | ${a[0]} | ${kb(a[1])} | ${b[0]} | ${kb(b[1])} |`);
