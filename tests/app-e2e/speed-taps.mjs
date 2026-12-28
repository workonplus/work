// 화면 안의 탭·칩·줄을 누른 뒤 무엇이 언제 바뀌는지 잰다. 서버(REST 700ms·함수 1500ms)를 일부러 늦춰 '서버 답을 기다렸다 바뀌는 곳'을 가려낸다.
// 첫 변화 = 눌린 모양이나 틀, 내용 = 기다림 표시가 없어진 때. 가짜 서버만 쓴다.
// 사용: python3 tests/app-e2e/helpers/speed-static-server.py 8125 &  뒤  node tests/app-e2e/speed-taps.mjs [--views=team,files] [--width=1280|412]
import { chromium } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v = '1'] = a.replace(/^--/, '').split('='); return [k, v]; }));
const width = Number(args.width || 1280), phone = width < 761, ORIGIN = args.origin || 'http://127.0.0.1:8125', REST = 700;
const VIEWS = (args.views || 'calendar,team,files,library,wardrobe,reading,tasks,meetings').split(',');
const browser = await chromium.launch();
const context = await browser.newContext({viewport: {width, height: phone ? 915 : 900}, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul'});
const page = await context.newPage(), delays = {...REAL_DELAYS, rest: 90, calendarEvents: 1500, calendarStatus: 1500, tasks: 1500, edge: 1500, cloudList: 1500};
await installSpeedServer(page, {real: true, delays, features: ['outside', 'files', 'life', 'weekly_report', 'full_app', 'calls', 'telegram']});
const log = trackRequests(page);
await page.goto(`${ORIGIN}/app/login/?return=${encodeURIComponent(`${ORIGIN}/app/`)}`);
await signInWithSession(page); await homeTodayShown(page, 60000); await page.waitForTimeout(4000);
const PICK = '[role="tab"],button[aria-pressed],.ds-seg-btn,.ui-chip,[data-ft-toggle],.ft-toggle,[data-so-org],[data-psw],[data-doc-id],.ft-row,[data-rd-row],[data-gt-row],[data-calendar-view],#prevMonthBtn,#nextMonthBtn,#calendarTodayBtn';
console.log(`| 화면(${width}) | 누른 것 | 첫 변화 | 마지막 변화 | 기다림 표시 | 요청 |\n|---|---|---:|---:|---|---:|`);
for (const view of VIEWS) {
  delays.rest = 90; await openScreen(page, view); await screenShown(page, view, {timeout: 12000}); await page.waitForTimeout(5000);
  const names = await page.evaluate(pick => {
    const seen = new Map(), out = [], panel = [...document.querySelectorAll('.view-panel')].find(p => p.getClientRects().length), root = panel?.closest('main') || document.body;
    for (const el of root.querySelectorAll(pick)) {
      const box = el.getBoundingClientRect(); if (!box.width || box.top > innerHeight || el.disabled) continue;
      const kind = Object.keys(el.dataset)[0] || el.className.split(' ')[0]; const n = seen.get(kind) || 0; if (n >= 3) continue; seen.set(kind, n + 1);
      el.dataset.tapNo = String(out.length); out.push(`${kind}: ${(el.getAttribute('aria-label') || el.textContent).trim().replace(/\s+/g, ' ').slice(0, 24)}`);
    }
    return out;
  }, PICK);
  delays.rest = REST;
  for (let i = 0; i < Math.min(names.length, 24); i++) {
    log.mark('tap');
    const ok = await page.evaluate(no => {
      const el = document.querySelector(`[data-tap-no="${no}"]`); if (!el?.getClientRects().length) return false;
      const m = window.__TAP__ = {t0: performance.now(), first: null, last: 0, wait: false}; window.__TAPO__?.disconnect();
      const mo = window.__TAPO__ = new MutationObserver(() => { const t = performance.now() - m.t0; m.first ??= t; m.last = t; if ([...document.querySelectorAll('kptu-wait')].some(e => e.getClientRects().length)) m.wait = true; });
      mo.observe(document.body, {childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['class', 'aria-pressed', 'aria-selected', 'aria-expanded', 'hidden']});
      el.click(); return true;
    }, i);
    if (!ok) continue;
    await page.waitForTimeout(2600);
    const got = await page.evaluate(() => window.__TAP__), n = log.since('tap').filter(r => r.kind !== 'module').length;
    console.log(`| ${view} | ${names[i]} | ${got.first == null ? '없음' : Math.round(got.first)} | ${Math.round(got.last)} | ${got.wait ? '보임' : ''} | ${n} |`);
  }
}
await browser.close();
