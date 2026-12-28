// 앱 시작 때의 읽기 재기: 켜서 오늘 줄이 보일 때까지와 그 뒤 쉬는 동안 나간 서버 요청을 차례로 적는다(동시 처리 한도 --lanes=6인 가짜 서버).
// 사용: python3 tests/app-e2e/helpers/static-server.py 8141 &  뒤  node tests/app-e2e/speed-start.mjs [--origin=http://127.0.0.1:8141] [--width=1280|412] [--idle=6000] [--list]
import { chromium } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, serialDepth, homeTodayShown } from './helpers/speed-measure.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v = '1'] = a.replace(/^--/, '').split('='); return [k, v]; }));
const width = Number(args.width || 1280), phone = width < 761, ORIGIN = args.origin || 'http://127.0.0.1:8125';
const browser = await chromium.launch();
const context = await browser.newContext({viewport: {width, height: phone ? 915 : 900}, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul'});
const page = await context.newPage();
const server = await installSpeedServer(page, {real: true, delays: REAL_DELAYS, features: ['outside', 'files', 'life', 'weekly_report', 'full_app', 'calls', 'telegram'], crowd: {slots: Number(args.lanes || 6), ms: [Number(args.rest || 90), Number(args.rest || 90)], net: 0}});
const log = trackRequests(page);
await page.goto(`${ORIGIN}/app/login/?return=${encodeURIComponent(`${ORIGIN}/app/`)}`);
log.mark('start'); const wall = Date.now();
await signInWithSession(page); await homeTodayShown(page, 60000);
const shown = Date.now() - wall;
await page.waitForTimeout(Number(args.idle || 6000));
const reqs = log.since('start').filter(r => r.kind !== 'module'), early = reqs.filter(r => r.start - wall < shown);
const label = r => { const u = new URL(r.url), p = u.pathname.replace(/^\/(rest|functions)\/v1\//, ''), q = new URLSearchParams(u.search); const sel = (q.get('select') || '').slice(0, 50); q.delete('select'); q.delete('workspace_id'); return `${p} ${decodeURIComponent(q.toString()).slice(0, 130)} [${sel}] ${(r.body || '').slice(0, 80)}`; };
console.log(`${width}px · 오늘 줄 보임 ${shown}ms · 그때까지 요청 ${early.length}개(직렬 ${serialDepth(early)}) · 쉬는 동안까지 ${reqs.length}개 · 서버 줄 최대 ${server.crowd.peak} · 가장 늦은 답 ${server.crowd.slow}ms`);
if (args.list) for (const r of reqs) console.log(`${r.start - wall < shown ? ' ' : '+'} ${r.start - wall}~${r.end === Infinity ? '…' : r.end - wall} ${r.kind} ${label(r)}`);
await browser.close();
