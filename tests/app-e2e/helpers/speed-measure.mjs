// SPEED117(요청 #4488): 속도 재기 도구. 재는 것은 셋이다.
// ① 시간: 누른 순간(화면 안 performance.now)부터 그 화면이 보이고 안에 '불러오는 중'(<kptu-wait>)이 하나도 없을 때까지.
//    홈은 페이지를 연 순간부터 [오늘 일정]·[오늘 할 일] 칸에 줄이 보일 때까지.
// ② 요청 수: 그 사이 보낸 구글(google-calendar·google-tasks)·다른 서버 함수·REST 요청 수.
// ③ 직렬 단계 수: 앞 요청이 끝난 뒤에야 시작한 요청이 몇 단으로 이어졌는지(최대 길이). 서버 요청과 JS 모듈 받기를 따로 센다.
// ②·③은 기계 빠르기와 상관없이 같은 값이 나오므로 시험(speed-home-nav.spec.mjs)은 이것으로 판정한다.
export const SPEED_TABS = ['노트', '일정', '생활', '파일', '조직·사업', '메뉴', '홈'];
const kindOf = url => {
  const u = new URL(url);
  if (/\/functions\/v1\/google-(calendar|tasks)$/.test(u.pathname)) return 'google';
  if (u.pathname.startsWith('/functions/v1/')) return 'edge';
  if (u.pathname.startsWith('/rest/v1/')) return 'rest';
  if (u.pathname.startsWith('/auth/v1/')) return 'auth';
  if (/^\/app\/.+\.m?js$/.test(u.pathname)) return 'module';
  return 'other';
};
export function trackRequests(page) {
  const all = [], marks = new Map(), open = new Map();
  page.on('request', req => { const kind = kindOf(req.url()); if (kind === 'other' || req.method() === 'OPTIONS') return; const row = {url: req.url(), kind, body: req.method() === 'POST' ? req.postData() || '' : '', start: Date.now(), end: Infinity}; all.push(row); open.set(req, row); });
  const done = req => { const row = open.get(req); if (row) { row.end = Date.now(); open.delete(req); } };
  page.on('requestfinished', done); page.on('requestfailed', done);
  return {
    all,
    mark: name => marks.set(name, all.length),
    since: name => all.slice(marks.get(name) ?? 0).map(r => ({...r})),
  };
}
// 직렬 단계: 요청 r의 단계 = 1 + (r이 시작하기 전에 끝난 요청들의 단계 중 최대). 나란히 보낸 요청은 같은 단계다.
// 응답 지연이 같아도 '받고 나서 다음 요청'이 이어지면 단계가 늘어난다. 같은 묶음 안 20ms 차이는 같은 단계로 본다(받은 직후 같은 틱에 건 요청).
export function serialDepth(reqs, slack = 20) {
  const list = [...reqs].sort((a, b) => a.start - b.start), depth = [];
  let max = 0;
  for (let i = 0; i < list.length; i++) {
    let d = 1;
    for (let j = 0; j < i; j++) if (list[j].end + slack <= list[i].start) d = Math.max(d, depth[j] + 1);
    depth.push(d); max = Math.max(max, d);
  }
  return max;
}
// 홈: 페이지를 연 순간(내비게이션 시작 = performance 0)부터 홈 패널이 보인 시각과 오늘 일정·할 일 줄이 보인 시각.
export async function homeTodayShown(page, timeout = 30000) {
  const shellMs = await page.waitForFunction(() => {
    const el = document.querySelector('#homeView');
    return el && !el.classList.contains('hidden') && el.offsetParent !== null && document.querySelector('#appView')?.classList.contains('kptu-ui-ready') ? performance.now() : false;
  }, null, {polling: 'raf', timeout}).then(h => h.jsonValue());
  const ms = await page.waitForFunction(() => {
    const ev = document.querySelector('[data-journal-schedule] .journal-events li'), tk = document.querySelector('[data-journal-tasks] .journal-items li');
    return ev && tk && ev.offsetParent !== null && tk.offsetParent !== null ? performance.now() : false;
  }, null, {polling: 'raf', timeout}).then(h => h.jsonValue());
  return {ms, shellMs};
}
// 보이는지: 고정 위치(하단 탭 등)는 offsetParent가 없으므로 그림 상자로 본다.
export async function navTabs(page) {
  return page.evaluate(names => {
    const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const phone = shown(document.querySelector('.mobile-tabs'));
    const pool = phone ? [...document.querySelectorAll('.mobile-tabs button')] : [...document.querySelectorAll('.app-nav .nav-btn')];
    const have = new Set(pool.filter(shown).map(el => el.textContent.trim()));
    return names.filter(n => have.has(n));
  }, SPEED_TABS);
}
// 누르기: 화면 안에서 시각을 적고 바로 누른다(시험 도구의 지연이 시간에 섞이지 않게).
export async function tapTab(page, name) {
  return page.evaluate(name => {
    const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const phone = shown(document.querySelector('.mobile-tabs'));
    const pool = phone ? [...document.querySelectorAll('.mobile-tabs button')] : [...document.querySelectorAll('.app-nav .nav-btn')];
    const el = pool.find(b => shown(b) && b.textContent.trim() === name);
    if (!el) return {ok: false};
    const current = [...document.querySelectorAll(".view-panel")].find(p => !p.classList.contains("hidden") && p.offsetParent !== null);
    window.__SPEED_PREV__ = current?.id || '';
    window.__SPEED_T0__ = performance.now();
    el.click();
    return {ok: true};
  }, name);
}
export async function waitScreenSettled(page, name, timeout = 15000) {
  const got = await page.waitForFunction(name => {
    const t = performance.now() - window.__SPEED_T0__;
    const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    if (name === '메뉴') { const m = document.querySelector('#mobileMenu'); return m && !m.hidden && shown(m.querySelector('.mobile-menu-panel')) ? {ms: t, panel: 'mobileMenu'} : false; }
    if (document.querySelector('#deferredFeatureStatus')) return false;
    const panels = [...document.querySelectorAll('.view-panel')].filter(p => !p.classList.contains('hidden') && p.offsetParent !== null);
    if (panels.length !== 1) return false;
    const panel = panels[0];
    if (name === '홈' ? panel.id !== 'homeView' : panel.id === window.__SPEED_PREV__) return false;
    if ([...panel.querySelectorAll('kptu-wait')].some(shown)) return false;
    if (!panel.children.length) return false;
    return {ms: t, panel: panel.id};
  }, name, {polling: 'raf', timeout}).then(h => h.jsonValue()).catch(() => ({ms: null, panel: null}));
  if (name === '메뉴') await page.evaluate(() => document.querySelector('[data-mobile-menu-close]')?.click());
  return got;
}
// SPEEDNAV(요청 #4488): 화면 이름으로 열기(메뉴 누름과 같은 길 — openView, [노트]는 메뉴 단추). 누른 시각을 화면 안에 적는다.
export const openScreen = (page, view) => page.evaluate(view => {
  window.__SPEED_T0__ = performance.now();
  if (view === 'note') document.querySelector('[data-basket-kind-nav="note"]').click();
  else void window.KPTUDeferredFeatures.openView(view);
}, view);
// 그 화면이 보이고 글·목록 자리에 기다림이 없을 때까지 걸린 ms(못 보면 null). 맨 위 가는 줄(.wait-only-bar)과 화면 밖(굴려 내려야 보이는) 자리는 세지 않는다.
// every: 그런 것까지 모두 센다('표시 끝').
export const screenShown = (page, view, {timeout = 9000, every = false} = {}) => page.waitForFunction(({view, every}) => {
  const want = view === 'note' ? 'basket' : view;
  if (window.KPTURouter?.current !== want || (view === 'note' && document.querySelector('#basketView')?.dataset.kind !== 'note')) return false;
  const panel = document.getElementById((want === 'weekly' ? 'home' : want) + 'View');
  if (!panel || panel.classList.contains('hidden') || !panel.children.length || document.querySelector('#basketView [aria-busy="true"]')) return false;
  const waits = [...panel.querySelectorAll('kptu-wait')].filter(el => {
    const box = el.getClientRects()[0]; if (!box) return false;
    return every || (!el.classList.contains('wait-only-bar') && !el.classList.contains('wait-inline') && box.top < innerHeight && box.bottom > 0);
  });
  return waits.length ? false : performance.now() - window.__SPEED_T0__;
}, {view, every}, {polling: 'raf', timeout}).then(h => h.jsonValue()).catch(() => null);
// 누른 것에 화면이 반응한 때: 본문 자리에 틀(opening-view.mjs)이 붙었거나 그 화면이 보인 때(ms).
export const screenReacted = (page, view, {timeout = 9000} = {}) => page.waitForFunction(view => {
  const want = view === 'note' ? 'basket' : view;
  return document.querySelector('[data-opening-view]') || window.KPTURouter?.current === want ? performance.now() - window.__SPEED_T0__ : false;
}, view, {polling: 'raf', timeout}).then(h => h.jsonValue()).catch(() => null);
