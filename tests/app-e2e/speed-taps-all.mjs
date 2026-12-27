// CC149: 화면 안에서 누르는 모든 것(탭·칩·줄·창 열고 닫기·뒤로·접기·날짜 넘기기·메뉴 판·우클릭/꾹 누르기·저장류)을 전수로 잰다. 가짜 서버만 쓴다(운영 서버에 가지 않음).
// 서버: 답 하나 300ms, 한꺼번에 여섯까지만 처리(helpers/speed-taps-data.mjs serverTurns). 폰 412는 CPU 4배 느리게.
// 누를 것은 손으로 적지 않는다: 화면에 보이는 누를 수 있는 것을 모두 찾아 같은 모양(태그+이름표+클래스)마다 하나씩, 줄은 둘씩 누른다. 누른 뒤 새로 생긴 창·상세 안의 것도 같은 방법으로 한 겹 더 누른다.
// 재는 값(누른 순간 = 화면이 받은 click·contextmenu 이벤트 시각):
//   첫 반응 = 처음으로 화면이 바뀐 다음 그려진 때 · 내용 = 보이는 글·칸이 마지막으로 바뀐 때(같은 글을 다시 그린 것은 세지 않음) · 요청 = 그 사이 서버에 보낸 수 · 긴 일 = 50ms 넘는 일의 합
// 사용: python3 tests/app-e2e/helpers/speed-static-server.py 8125 &  뒤  node tests/app-e2e/speed-taps-all.mjs --width=1280|412 [--views=team,files] [--out=x.json] [--deep=0]
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { tapTables, tapAnswer, serverTurns, NO_DELAYS, TAP_FEATURES } from './helpers/speed-taps-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, homeTodayShown, openScreen } from './helpers/speed-measure.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v = '1'] = a.replace(/^--/, '').split('='); return [k, v]; }));
const width = Number(args.width || 1280), phone = width < 761, ORIGIN = args.origin || 'http://127.0.0.1:8125', DEEP = args.deep !== '0';
export const TAP_VIEWS = ['home', 'note', 'basket', 'calendar', 'tasks', 'diary', 'habits', 'wardrobe', 'plants', 'mind', 'occasions', 'goals', 'library', 'files', 'photos', 'team', 'meetings', 'weekly', 'outside', 'reading', 'recs', 'calls', 'telegram', 'review', 'search', 'profile', 'settings', 'updates', 'arsenal', 'shell'];
const VIEWS = args.views ? args.views.split(',') : TAP_VIEWS, out = [];
const browser = await chromium.launch();

// 화면 안 재기 도구: 눌린 순간을 스스로 잡고, 바뀐 것을 적어 두었다가 끝난 뒤에 셈한다(재는 일이 누름을 늦추지 않게).
function probe() {
  const S = window.__TAPS__ = {t0: null, first: null, recs: [], long: [], arm() { S.t0 = null; S.first = null; S.recs = []; S.long = []; S.on = true; }};
  const press = e => { if (S.on && S.t0 == null) S.t0 = performance.now(), S.recs.length = 0, S.type = e.type; };
  addEventListener('click', press, true); addEventListener('contextmenu', press, true);
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) S.long.push([e.startTime, e.duration]); }).observe({type: 'longtask', buffered: false}); } catch { /* 없음 */ }
  const start = () => new MutationObserver(list => {
    if (!S.on || S.t0 == null) return;
    const at = performance.now();
    S.recs.push([at, list]);
    if (S.first == null) { S.first = -1; requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { S.first = performance.now(); }; c.port2.postMessage(0); }); }
  }).observe(document, {childList: true, subtree: true, characterData: true, characterDataOldValue: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'hidden', 'open', 'style', 'aria-expanded', 'aria-pressed', 'aria-selected', 'aria-current', 'checked']});
  if (document.documentElement) start(); else addEventListener('DOMContentLoaded', start);
  const shown = el => { const e = el?.nodeType === 1 ? el : el?.parentElement; return !!e?.isConnected && e.getClientRects().length > 0; };
  S.result = () => {
    S.on = false;
    if (S.t0 == null) return null;
    let last = 0, wait = 0, what = '';
    for (const [at, list] of S.recs) {
      let seen = false, why = ''; const add = [], cut = [], mark = m => { why = `${m.type === 'attributes' ? m.attributeName : m.type} ${(m.target.nodeType === 1 ? m.target : m.target.parentElement)?.className || m.target.id || m.target.nodeName}`.slice(0, 60); return true; };
      for (const m of list) {
        if (m.target.nodeType === 1 && m.target.closest('head,script,style,kptu-wait,.wait-only-bar')) continue;
        if (m.type === 'childList') {
          for (const n of m.addedNodes) { if (n.nodeType === 1 && (n.matches?.('kptu-wait') || n.querySelector?.('kptu-wait'))) wait = Math.max(wait, at); if (shown(n) || !n.isConnected) add.push(n.textContent); }
          for (const n of m.removedNodes) { if (n.nodeType === 1 && (n.matches?.('kptu-wait') || n.querySelector?.('kptu-wait'))) wait = Math.max(wait, at); if (shown(m.target)) cut.push(n.textContent); }
          if (!seen) mark(m);
        } else if (m.type === 'characterData') { if (shown(m.target) && m.oldValue !== m.target.data) seen = mark(m); }
        else if (['hidden', 'open'].includes(m.attributeName)) { if ((m.oldValue === null) === m.target.hasAttribute(m.attributeName)) seen = mark(m); } // 같은 값을 다시 쓴 것은 바뀐 것이 아니다
        else if (m.attributeName === 'class' && /(^| )(hidden|open|is-open|on|active|selected)( |$)/.test(`${m.oldValue || ''} ${m.target.className?.baseVal ?? m.target.className}`) && m.oldValue !== m.target.className) seen = seen || (shown(m.target) && mark(m));
        else if (m.attributeName.startsWith('aria-')) seen = seen || (shown(m.target) && m.oldValue !== m.target.getAttribute(m.attributeName) && mark(m));
      }
      if (!seen && (add.length || cut.length)) seen = add.filter(Boolean).sort().join('\u0001') !== cut.filter(Boolean).sort().join('\u0001');
      if (seen) { last = at; what = why; }
    }
    return {first: S.first > 0 ? S.first - S.t0 : null, last: last ? last - S.t0 : null, wait: wait ? wait - S.t0 : null, what, long: S.long.filter(([s, d]) => s + d > S.t0).reduce((n, [, d]) => n + d, 0), quiet: S.recs.length ? performance.now() - S.recs.at(-1)[0] : 9999};
  };
  // 누를 수 있는 것 찾기: 같은 모양은 하나만, 줄(같은 모양이 셋 이상이거나 목록 안)은 둘, 탭은 넷까지.
  const PICK = 'button,a[href],summary,label,[role="tab"],[role="button"],[role="row"],[role="option"],[role="menuitem"],[role="treeitem"],[role="checkbox"],[role="switch"],select,li[tabindex],[tabindex="0"],[data-id],[data-org-id],[data-so-org]';
  const ROW = 'li,tr,[role="row"],[role="listitem"],[role="option"],[role="treeitem"]';
  const spot = el => {
    const b = el.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    if (b.width < 4 || b.height < 4 || b.bottom <= 0 || b.top >= H || b.right <= 0 || b.left >= W || el.disabled || el.closest('[inert],[hidden]')) return null;
    const x = Math.min(Math.max(b.left + Math.min(b.width / 2, 60), 1), W - 2), y = Math.min(Math.max(b.top + b.height / 2, 1), H - 2), hit = document.elementFromPoint(x, y);
    return hit && (el === hit || el.contains(hit)) ? {x, y} : null;
  };
  const scan = root => {
    const shape = el => [el.tagName, [...el.classList].filter(c => !/^(on|active|is-|has-|selected|open)/.test(c)).slice(0, 3).join('.'), Object.keys(el.dataset).slice(0, 3).join(',')].join('|');
    const all = root === 'shell' ? [...document.querySelectorAll(PICK)].filter(e => !e.closest('.view-panel') && !e.closest('.app-nav,.mobile-tabs button:not([data-mobile-menu])')) : [...root.querySelectorAll(PICK)], many = new Map(), found = [];
    for (const el of all) { const s = shape(el); many.set(s, (many.get(s) || 0) + 1); }
    const nth = new Map();
    for (const el of all) {
      const pos = spot(el); if (!pos) continue;
      const s = shape(el), tab = el.getAttribute('role') === 'tab', row = !tab && (!!el.closest(ROW) || !!el.dataset.id || many.get(s) > 3);
      const label = (el.getAttribute('aria-label') || el.title || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 22), sig = tab || row ? s : `${s}|${label}`;
      const n = nth.get(sig) || 0; nth.set(sig, n + 1); if (n >= (tab ? 4 : row ? 2 : 1)) continue;
      found.push({sig, n, label, row, tab, tag: el.tagName, cls: el.classList[0] || '', data: Object.keys(el.dataset).slice(0, 2).join(','), href: el.getAttribute('href') || '', pos});
    }
    return found;
  };
  const rootOf = where => where === 'shell' ? 'shell' : where === 'top' ? S.top() || S.panel() : S.panel();
  S.find = where => scan(rootOf(where));
  S.at = (where, sig, n) => scan(rootOf(where)).find(x => x.sig === sig && x.n === n)?.pos || null;
  const over = () => [...document.querySelectorAll('dialog[open],[role="dialog"],[role="menu"],[role="listbox"],.modal,.sheet,[popover]')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  S.top = () => over().at(-1) || null;
  S.panel = () => [...document.querySelectorAll('.view-panel')].find(p => !p.classList.contains('hidden') && p.getClientRects().length) || document.body;
  S.state = () => `${window.KPTURouter?.current}|${location.search}|${over().length}`;
}

async function boot() {
  const context = await browser.newContext({viewport: {width, height: phone ? 915 : 900}, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul'});
  const page = await context.newPage(), gate = serverTurns({ms: 60});
  page.on('dialog', d => d.dismiss().catch(() => {})); page.on('popup', p => p.close().catch(() => {})); page.on('filechooser', () => {});
  await page.addInitScript(probe);
  const server = await installSpeedServer(page, {real: true, realFor: tapTables, delays: NO_DELAYS, features: TAP_FEATURES, answer: tapAnswer()});
  server.gate = gate;
  const log = trackRequests(page);
  await page.goto(`${ORIGIN}/app/login/?return=${encodeURIComponent(`${ORIGIN}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000).catch(() => {});
  await page.waitForTimeout(3000);
  gate.conf.ms = 300;
  if (phone) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', {rate: 4}); }
  return {context, page, log, server};
}
let app = await boot();
// 잠잠해질 때까지(서버 답도 화면 바뀜도 없이 0.5초, 길어야 max).
async function settle(max = 5000) {
  const until = Date.now() + max; let calm = 0;
  while (Date.now() < until) {
    await app.page.waitForTimeout(100);
    const q = await app.page.evaluate(() => { const S = window.__TAPS__; return S?.recs.length ? performance.now() - S.recs.at(-1)[0] : 9999; }).catch(() => 0);
    calm = app.server.pending <= 0 && q > 350 ? calm + 1 : 0;
    if (calm >= 3) return true;
  }
  if (args.debug) console.error('안 잠잠', app.server.pending, await app.page.evaluate(() => { const r = window.__TAPS__?.recs.at(-1); return r ? [Math.round(performance.now() - r[0]), r[1][0].type, r[1][0].attributeName, r[1][0].target.id || r[1][0].target.className || r[1][0].target.nodeName].join(' ') : ''; }).catch(() => 'x'));
  return false;
}
async function press(pos, how) {
  const {page} = app;
  if (how === 'back') return page.evaluate(() => { const S = window.__TAPS__; S.t0 = performance.now(); S.type = 'back'; history.back(); });
  if (how === 'escape') return page.evaluate(() => { const S = window.__TAPS__; S.t0 = performance.now(); S.type = 'escape'; }).then(() => page.keyboard.press('Escape'));
  if (how === 'menu') {
    if (!phone) return page.mouse.click(pos.x, pos.y, {button: 'right'});
    const cdp = await app.context.newCDPSession(page); // 꾹 누르기: 눌린 순간부터 센다(0.5초 기다림이 들어 있음)
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: pos.x, y: pos.y}]}); await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); return cdp.detach();
  }
  if (phone) return page.touchscreen.tap(pos.x, pos.y);
  await page.mouse.move(pos.x, pos.y); await page.mouse.down(); await page.waitForTimeout(50); await page.mouse.up();
}
async function measure(view, what, how, pos, round = 1) {
  const {page, log} = app;
  await page.evaluate(() => window.__TAPS__.arm()); log.mark('tap');
  await press(pos, how); await page.waitForTimeout(60);
  await settle();
  const got = await page.evaluate(() => window.__TAPS__.result()).catch(() => null);
  if (!got) return null;
  const reqs = log.since('tap'), net = reqs.filter(r => r.kind !== 'module' && !r.body.includes('photo-urls'));
  const row = {width, view, what, how: how || 'tap', round, first: got.first == null ? null : Math.round(got.first), content: got.last == null ? null : Math.round(got.last), wait: got.wait == null ? null : Math.round(got.wait), requests: net.length, modules: reqs.filter(r => r.kind === 'module').length, long: Math.round(got.long), last: got.what, urls: [...new Set(net.map(r => new URL(r.url).pathname.replace(/^\/(rest|functions)\/v1\//, '')))].slice(0, 12)};
  out.push(row); if (args.out) writeFileSync(args.out, JSON.stringify(out));
  return row;
}
const stateNow = () => app.page.evaluate(() => window.__TAPS__?.state()).catch(() => '');
async function reopen(view) {
  for (let i = 0; i < 4; i++) { if (!(await app.page.evaluate(() => !!window.__TAPS__?.top()).catch(() => false))) break; await app.page.keyboard.press('Escape'); await app.page.waitForTimeout(120); }
  try {
    if (!(await app.page.evaluate(() => !!window.KPTUDeferredFeatures).catch(() => false))) throw new Error('gone');
    await openScreen(app.page, view); await app.page.waitForTimeout(150); await settle(6000);
  } catch { await app.context.close().catch(() => {}); app = await boot(); await openScreen(app.page, view); await settle(8000); }
}
const SKIP = /로그아웃|계정 삭제|탈퇴|다른 계정|앱 설치|내려받기|다운로드/;
const find = where => app.page.evaluate(w => window.__TAPS__.find(w), where).catch(() => []);
const at = (where, x) => app.page.evaluate(([w, s, n]) => window.__TAPS__.at(w, s, n), [where, x.sig, x.n]).catch(() => null);
const usable = x => !SKIP.test(x.label) && !/^(view|orgbizMenu)\b/.test(x.data) && !/(^|,)view$/.test(x.data) && // 화면을 옮기는 것(메뉴·하위 탭)은 speed-all-menus.mjs가 잰다
  !(x.tag === 'A' && /^https?:/.test(x.href));
for (const view of VIEWS) {
  if (view !== VIEWS[0]) { await app.context.close().catch(() => {}); app = await boot(); } // 화면마다 새로 켠다(앞 화면에서 누른 것이 남지 않게)
  const t = Date.now(), where = view === 'shell' ? 'shell' : 'panel', base = view === 'shell' ? 'calendar' : view;
  await reopen(base); await settle(6000);
  const home = await stateNow(), list = (await find(where)).filter(usable), groups = new Map();
  for (const x of list) groups.set(x.sig, [...(groups.get(x.sig) || []), x]);
  for (const group of groups.values()) {
    const again = new Set();
    for (let round = 1; round <= 2; round++) for (const x of group) {
      const name = `${x.label || x.cls || x.data} [${x.data || x.cls}]`.slice(0, 80);
      let pos = await at(where, x);
      if (!pos) { // 앞 누름이 보기·거르기를 바꿔 사라졌으면 새로 켜서 처음 모양으로
        if (round === 1 && x.n === 0) { await app.context.close().catch(() => {}); app = await boot(); await reopen(base); await settle(6000); pos = await at(where, x); }
        if (!pos) continue;
      }
      if (round === 2 && !again.has(x.n)) continue; // 첫 번째가 빠르고 요청도 없었으면 두 번째는 같은 값이다
      const row = await measure(view, name, null, pos, round).catch(() => null);
      if (!row) { await reopen(base); continue; }
      if (round === 1 && (row.requests || row.first > 100 || row.content > 150)) again.add(x.n);
      const after = await stateNow();
      if (DEEP && round === 1 && x.n === 0 && after !== home) { // 새로 뜬 창·상세 안의 것도 한 겹
        const known = new Set(list.map(l => l.sig)), inner = (await find('top')).filter(y => !known.has(y.sig) && usable(y) && !/닫기|뒤로/.test(y.label) && y.n < 2).slice(0, Number(args.inner || 10));
        for (const y of inner) {
          const p2 = await at('top', y); if (!p2) continue;
          await measure(view, `${name.slice(0, 34)} › ${y.label || y.cls || y.data} [${y.data || y.cls}]`.slice(0, 120), null, p2).catch(() => null);
          if ((await stateNow()) !== after) { // 다시 그 창으로
            await reopen(base); const p1 = await at(where, x); if (!p1) break;
            await press(p1).catch(() => {}); await settle();
            if ((await stateNow()) !== after) break;
          }
        }
        if ((await stateNow()) !== after) { await reopen(base); continue; }
      }
      const over = await app.page.evaluate(() => !!window.__TAPS__.top()).catch(() => false);
      if (over || (await stateNow()).split('|')[0] !== home.split('|')[0] || (phone && !await at(where, x))) {
        await measure(view, `${name} 닫기`, over && !phone ? 'escape' : 'back', null, round).catch(() => null);
        if ((await stateNow()) !== home) await reopen(base);
      }
    }
    if (group[0].row) { // 우클릭·꾹 누르기
      const pos = await at(where, group[0]);
      if (pos) { await measure(view, `${group[0].label} [${group[0].data || group[0].cls}]`, 'menu', pos).catch(() => null); if ((await stateNow()) !== home || phone) await reopen(base); }
    }
  }
  console.error(`${view}: ${list.length}종 ${out.filter(r => r.view === view).length}번 ${Math.round((Date.now() - t) / 1000)}초`);
}
await browser.close();
const slow = r => r.first == null || r.first > 100 || (r.content ?? 0) > (r.round === 2 || r.how !== 'tap' ? (phone ? 300 : 200) : 1e9);
console.log(`| 화면(${width}) | 누른 것 | 방법 | 몇 번째 | 첫 반응 | 내용 | 요청 | 프로그램 | 긴 일 |\n|---|---|---|---:|---:|---:|---:|---:|---:|`);
for (const r of [...out].filter(slow).sort((a, b) => (b.content ?? 0) - (a.content ?? 0)).slice(0, 200)) console.log(`| ${r.view} | ${r.what.replace(/\|/g, '/')} | ${r.how} | ${r.round} | ${r.first ?? '없음'} | ${r.content ?? '-'} | ${r.requests} | ${r.modules} | ${r.long} |`);
console.error(`모두 ${out.length}번, 기준을 넘은 것 ${out.filter(slow).length}번`);
