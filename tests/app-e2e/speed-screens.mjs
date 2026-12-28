// 화면별 요청 재기: 앱을 켜고 쉰 뒤 메뉴를 하나씩 누른다. speed-all-menus.mjs와 같은 가짜 서버에 '동시 처리 한도'(--lanes=6)를 넣는다.
// 화면마다 보임·마지막 내용 바뀜(ms), 요청 수(전체 / 보이기 전), 직렬 단계, 가장 긴 일(ms), 같은 요청을 두 번 이상 보낸 수를 적는다. --list면 요청을 모두 적는다.
// 사용: python3 tests/app-e2e/helpers/speed-static-server.py 8125 &  뒤  node tests/app-e2e/speed-screens.mjs [--views=team,files] [--width=1280|412] [--lanes=6] [--list] [--wide=90(요청 본문 글자 수)]
import { chromium } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, serialDepth, homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v = '1'] = a.replace(/^--/, '').split('='); return [k, v]; }));
const width = Number(args.width || 1280), phone = width < 761, ORIGIN = args.origin || 'http://127.0.0.1:8125';
const VIEWS = (args.views || 'calendar,team,files,library,wardrobe,reading,tasks,meetings').split(',');
const FEATURES = ['outside', 'files', 'life', 'weekly_report', 'full_app', 'calls', 'telegram'];
const browser = await chromium.launch();
const context = await browser.newContext({viewport: {width, height: phone ? 915 : 900}, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul'});
const page = await context.newPage();
await installSpeedServer(page, {real: true, delays: REAL_DELAYS, features: FEATURES, crowd: {slots: Number(args.lanes || 6), ms: [Number(args.rest || 90), Number(args.rest || 90)], net: 0}});
await page.addInitScript(() => {
  window.__LONG__ = []; try { new PerformanceObserver(list => { for (const e of list.getEntries()) window.__LONG__.push([e.startTime, e.duration]); }).observe({entryTypes: ['longtask']}); } catch {}
  window.__MUT__ = 0; new MutationObserver(list => { if (list.some(m => (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest?.('.view-panel:not(.hidden)'))) window.__MUT__ = performance.now(); }).observe(document, {childList: true, subtree: true, characterData: true});
});
const log = trackRequests(page);
await page.goto(`${ORIGIN}/app/login/?return=${encodeURIComponent(`${ORIGIN}/app/`)}`);
await signInWithSession(page); await homeTodayShown(page, 60000);
await page.waitForTimeout(Number(args.idle || 8000));
const label = r => { const u = new URL(r.url), p = u.pathname.replace(/^\/(rest|functions)\/v1\//, ''), q = new URLSearchParams(u.search); const sel = (q.get('select') || '').slice(0, 60); q.delete('select'); q.delete('workspace_id'); return `${p} ${decodeURIComponent(q.toString()).slice(0, 150)} [${sel}] ${(r.body || '').slice(0, Number(args.wide || 90))}`; };
console.log(`| 화면(${width}) | 차례 | 보임 | 마지막 바뀜 | 요청(보이기 전) | 직렬 | 긴 일 합 | 가장 긴 일 | 같은 요청 |\n|---|---|---:|---:|---:|---:|---:|---:|---:|`);
for (const round of ['처음', '두 번째']) for (const view of VIEWS) {
  log.mark(view); const wall = Date.now(); await openScreen(page, view);
  const shown = await screenShown(page, view, {timeout: 12000});
  await page.waitForTimeout(Number(args.settle || 5000));
  const got = await page.evaluate(() => { const t = window.__SPEED_T0__, long = window.__LONG__.filter(x => x[0] + x[1] > t).map(x => x[1]); return {last: window.__MUT__ - t, sum: long.reduce((a, b) => a + b, 0), max: Math.max(0, ...long)}; });
  const reqs = log.since(view).filter(r => r.kind !== 'module'), seen = new Map(); for (const r of reqs) { const k = r.url + r.body; seen.set(k, (seen.get(k) || 0) + 1); }
  console.log(`| ${view} | ${round} | ${Math.round(shown ?? -1)} | ${Math.round(got.last)} | ${reqs.length}(${reqs.filter(r => r.start - wall < shown).length}) | ${serialDepth(reqs)} | ${Math.round(got.sum)} | ${Math.round(got.max)} | ${[...seen.values()].reduce((a, n) => a + n - 1, 0)} |`);
  if (args.list) for (const r of reqs) console.log(`   ${r.start - wall}~${r.end === Infinity ? '…' : r.end - wall} ${label(r)}`);
}
await browser.close();
