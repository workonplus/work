// 요청 5553번(2027-01-02, PR 5608 검증에서 나온 것): 펼친 폴드·PC 두 칸에서
//  ① 저장한 글·할 일의 줄을 꾹 눌러(또는 밀어) 고르면 고르기 막대가 두 칸 틀의 한 칸을 차지해 목록·글이 밀리거나(저장한 글) 막대가 목록 끝 아래로 갔다(할 일)
//    → 막대는 목록 칸 안 맨 위, 두 칸 자리는 그대로.
//  ② 창 파일을 받는 사이 뒤로 가면 앞 화면 위에 조직·사업 보고·사업영역 창이 뒤늦게 떴다 → 뜨지 않는다.
//  ③ 여럿 고르고 (새로 고침한 뒤) 접으면 고른 수만큼 뒤로가기가 헛돌았다 → 창 닫기 한 번, 앞 화면 한 번.
// 서버는 흉내, 이름·글은 지어낸 것.
import { test, expect } from '@playwright/test';
import { openFold } from './helpers/fold-rich.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { holdTouch } from './helpers/finger.mjs';
import { fingerScroll } from './helpers/finger-scroll.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
test.use({ hasTouch: true, isMobile: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
const size = async (page, width) => { await page.setViewportSize({ width, height: width < 600 ? 850 : 770 }); await settle(page); };
const go = (page, view) => page.evaluate(v => { window.KPTURouter.go(v); }, view);
const current = page => page.evaluate(() => window.KPTURouter?.current);
const bar = page => page.locator('.row-swipe-pickbar:visible');

async function openReading(page) {
  await openHome(page);
  const two = n => String(n).padStart(2, '0');
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: `a7040b00-0000-4000-8000-0000000000${i + 10}`, workspace_id: 'w', url: `https://example.com/${i}`, title: `예시 기사 ${two(i)}`, site: 'example.com', saved_at: `2026-09-${two(28 - i)}T01:00:00Z`, read_at: null, body_state: 'ok', body_at: '2026-09-28T01:00:10Z', business_area_id: null, updated_at: '2026-09-28T01:00:10Z', body: '예시 문단이에요.\n\n'.repeat(60) }));
  await page.route(`${SB}/rest/v1/app_reading_items**`, r => { const id = (new URL(r.request().url()).searchParams.get('id') || '').replace(/^eq\./, ''); return r.fulfill({ json: id ? rows.filter(x => x.id === id) : rows }); });
  await page.route(`${SB}/rest/v1/app_news_highlights**`, r => r.fulfill({ json: [] }));
  await go(page, 'reading');
  await expect(page.locator('#readingView .rd-row').first()).toBeVisible();
}
const openTasks = async page => { await openFold(page); await go(page, 'tasks'); await expect(page.locator('#gtTaskBody .gt-row').first()).toBeVisible(); };
const SCREENS = {
  '저장한 글': { open: openReading, row: '#readingView .rd-row', list: '#readingView [data-rd-list]', pane: '#readingView [data-rd-detail]', widths: [690, 884, 1280] },
  '할 일': { open: openTasks, row: '#gtTaskBody .gt-row', list: '#gtTaskBody .gt-cols', pane: '#gtDetailPane', widths: [690, 884, 1280] },
  '할 일(하나를 연 채)': { open: async page => { await openTasks(page); await page.locator('#gtTaskBody [data-gt-edit]').first().tap(); await expect(page.locator('#gtSaveBtn')).toBeEnabled(); }, row: '#gtTaskBody .gt-row', list: '#gtTaskBody .gt-cols', pane: '#gtDetailPane', widths: [690, 884, 1280] },
};
// 690(폰 틀)에서 저장한 글 줄은 꾹 누르면 폴더로 끌기라, 공용 고르기 길인 오른쪽 밀기로 고른다.
async function pickRow(page, name, width, row) {
  if (name === '저장한 글' && width <= 760) { const b = await laidOutBox(row); await fingerScroll(page, { x: b.x + 40, y: b.y + b.height / 2, dx: -130, dy: 0, steps: 8 }); await page.locator('[data-row-swipe-key="select"]').tap(); } else await holdTouch(row);
}
for (const [name, S] of Object.entries(SCREENS)) for (const width of S.widths) test(`① ${name} ${width}: 줄을 골라도 두 칸 자리는 그대로이고 고르기 막대는 목록 칸 안 맨 위에 붙는다`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await size(page, width); await S.open(page); await settle(page);
  const box = async () => { const a = await laidOutBox(page.locator(S.list)), b = await laidOutBox(page.locator(S.pane)); return [a.x, a.y, a.width, b.x, b.y, b.width].map(Math.round); };
  const was = await box();
  await pickRow(page, name, width, page.locator(S.row).nth(2));
  await expect(bar(page)).toBeVisible(); await settle(page);
  expect(await box(), '목록·글 칸 자리').toEqual(was);
  // 목록 칸이 따로 구르면 그 칸 맨 위, 화면째 구르면(PC에서 할 일을 고르기 전) 맨 위 줄 바로 아래.
  const own = await page.locator(S.list).evaluate(el => /auto|scroll/.test(getComputedStyle(el).overflowY));
  const atTop = async () => {
    const b = await laidOutBox(bar(page)), l = await laidOutBox(page.locator(S.list));
    expect(Math.round(b.x - l.x)).toBe(0); expect(b.width).toBeLessThanOrEqual(l.width);
    const edge = own ? l.y : Math.max(l.y, 0); expect(b.y - edge).toBeGreaterThanOrEqual(0); expect(b.y - edge).toBeLessThanOrEqual(own || l.y > 60 ? 6 : 64);
  };
  await atTop();
  // 목록을 내려도 막대는 그 자리에 붙어 있다.
  await page.locator(S.list).evaluate((el, pane) => { if (pane) el.scrollTop = 150; else scrollTo(0, 150); }, own); await settle(page); await atTop();
  // 고르는 동안 목록 주인이 목록을 통째로 다시 그려도(저장·새로 읽기) 막대는 그 자리에 하나, 보던 줄도 그대로.
  const top = () => page.locator(S.row).nth(8).evaluate(el => Math.round(el.getBoundingClientRect().top)), at = await top();
  await page.locator(S.list).evaluate(el => { const y = el.scrollTop, html = [...el.children].filter(c => !c.matches('.row-swipe-pickbar')).map(c => c.outerHTML).join(''); el.innerHTML = html; el.scrollTop = y; });
  await settle(page); await expect(bar(page)).toHaveCount(1); await atTop(); expect(Math.abs(await top() - at)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape'); await expect(bar(page)).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 0)); await settle(page); expect(await box()).toEqual(was);
  expect(errors).toEqual([]);
});
for (const name of ['저장한 글', '할 일']) test(`① ${name}: 고르는 중에 접었다 펴도 막대는 목록 칸 안, 두 칸은 그대로`, async ({ page }) => {
  const S = SCREENS[name]; await size(page, 884); await S.open(page); await settle(page);
  const box = async () => { const a = await laidOutBox(page.locator(S.list)), b = await laidOutBox(page.locator(S.pane)); return [a.x, a.width, b.x, b.width].map(Math.round); };
  const was = await box(); await holdTouch(page.locator(S.row).nth(2)); await expect(bar(page)).toBeVisible();
  const inList = () => page.locator(S.list).evaluate(l => l.contains(document.querySelector('.row-swipe-pickbar')));
  expect(await inList()).toBe(true);
  await size(page, 412); await expect(bar(page)).toHaveCount(1); // 한 칸
  await size(page, 884); await expect.poll(inList).toBe(true); await expect.poll(box).toEqual(was);
});
test('① 412 저장한 글·할 일: 한 칸에서는 지금처럼 막대가 목록 바로 위에 선다', async ({ page }) => {
  await size(page, 412); await openTasks(page);
  await holdTouch(page.locator('#gtTaskBody .gt-row').nth(2)); await expect(bar(page)).toBeVisible();
  expect(await bar(page).evaluate(b => b.nextElementSibling?.id)).toBe('gtTaskBody');
});

// ② 파일을 받는 사이(문을 닫아 둠) 뒤로 간 뒤 파일이 오면.
async function gated(page, file) {
  let open; const gate = new Promise(r => { open = r; }), held = { asked: 0, free: () => open() };
  await page.route(file, async r => { held.asked++; await gate; await r.fallback(); });
  return held;
}
const windows = page => page.evaluate(() => [...document.querySelectorAll('.modal')].filter(m => m.getClientRects().length).map(m => m.id));
test('② 412 조직 관리: 창이 뜨기 전에 뒤로 가면 앞 화면 위에 조직 창이 뒤늦게 뜨지 않고, 다시 누르면 열린다', async ({ page }) => {
  await size(page, 412); const held = await gated(page, '**/workplace-detail.js*'); await openFold(page); await go(page, 'team');
  const rows = page.locator('#soOrganizationList [data-so-org]'); await rows.nth(1).tap(); await expect(rows.nth(1)).toHaveAttribute('aria-busy', 'true');
  await page.goBack(); await expect.poll(() => current(page)).toBe('home');
  held.free(); await expect(rows.nth(1)).not.toHaveAttribute('aria-busy', 'true'); await settle(page);
  expect(await windows(page)).toEqual([]);
  await go(page, 'team'); await rows.nth(1).tap();
  await expect(page.locator('#wdModal')).toBeVisible(); await expect(page.locator('#wdTitle')).toHaveText('가상 01 지부');
});
test('② 412 조직 관리: 받는 사이 둘을 누르면 마지막에 누른 조직이 열리고 뒤로 한 번이면 목록', async ({ page }) => {
  await size(page, 412); const held = await gated(page, '**/workplace-detail.js*'); await openFold(page); await go(page, 'team');
  const rows = page.locator('#soOrganizationList [data-so-org]');
  for (const n of [1, 2]) { await rows.nth(n).tap(); await expect(rows.nth(n)).toHaveAttribute('aria-busy', 'true'); }
  held.free(); await expect(page.locator('#wdModal')).toBeVisible(); await expect(page.locator('#wdTitle')).toHaveText('가상 02 지부');
  await page.goBack(); await expect(page.locator('#wdModal')).toBeHidden(); expect(await current(page)).toBe('team');
});
const LATE = {
  '조직(다른 화면 위)': ['workplace-detail.js', () => { window.__late = window.KPTUViewLoader.load('team').then(() => { window.__opening = true; return window.KPTUWorkplace.open('o1'); }); }],
  '사업 보고': ['meeting-round-detail.js', () => { window.__late = import('./report-open.js').then(m => { window.__opening = true; return m.openReport('m3'); }); }],
  '사업영역 관리': ['project-system-v3.js', () => { window.__late = window.KPTUAreaWindow.open({}); window.__opening = true; }],
};
for (const [name, [file, open]] of Object.entries(LATE)) test(`② 412 ${name}: 받는 사이 뒤로 가면 창이 앞 화면 위에 뒤늦게 뜨지 않는다`, async ({ page }) => {
  await size(page, 412); const held = await gated(page, `**/${file}*`); await openTasks(page);
  await page.evaluate(open); await expect.poll(() => held.asked).toBeGreaterThan(0); await expect.poll(() => page.evaluate(() => window.__opening)).toBe(true); // 여는 일이 시작된 뒤에 뒤로 간다
  await page.goBack(); await expect.poll(() => current(page)).toBe('home');
  held.free(); await page.evaluate(() => window.__late); await settle(page);
  expect(await windows(page)).toEqual([]);
});
test('② 412 사업 보고: 파일은 있고 내용 답만 늦을 때 뒤로 가도 앞 화면 위에 뜨지 않는다', async ({ page }) => {
  await size(page, 412); await openTasks(page);
  await page.evaluate(() => window.KPTUViewLoader.prepare('meetings').then(() => import('./meeting-round-detail.js')).then(() => window.__KPTU_MEETING_ROUND_DETAIL_READY__));
  const held = await gated(page, '**/rest/v1/app_meetings?*');
  await page.evaluate(() => { window.__late = window.KPTUMeetingRoundDetail.open('m3'); }); await expect.poll(() => held.asked).toBeGreaterThan(0);
  await page.goBack(); await expect.poll(() => current(page)).toBe('home');
  held.free(); await page.evaluate(() => window.__late); await settle(page);
  expect(await windows(page)).toEqual([]);
});

// ③ 여럿 누르고 접기.
const taps = async (page, sel, list) => { for (const n of list) { await page.locator(sel).nth(n).tap({ position: { x: 60, y: 12 } }); await settle(page); } };
const MANY = {
  '사업 관리': { open: async page => { await openFold(page); await go(page, 'meetings'); await expect(page.locator('#mcolResult #meetingRoundDetailModal')).toContainText('가상 결과 0'); }, view: 'meetings', widths: [690],
    pick: async page => { for (const id of ['m3', 'm2', 'm4']) { await page.locator(`#meetingList [data-meeting-round="${id}"]`).tap(); await expect(page.locator('#meetingRoundDetailModal')).toHaveAttribute('data-meeting-id', id); } await settle(page); }, shown: '#meetingRoundDetailModal' },
  '할 일': { open: openTasks, view: 'tasks', widths: [690, 884], shown: '#gtTaskModal',
    pick: async page => { for (const id of ['t2', 't3', 't4']) { await page.locator(`#gtTaskBody [data-google-task="${id}"] [data-gt-edit]`).tap(); await expect(page.locator('#gtEditTitle')).toHaveValue(`가상 할 일 0${id[1]}`); await expect(page.locator('#gtSaveBtn')).toBeEnabled(); } await settle(page); } },
  '저장한 글': { open: openReading, view: 'reading', widths: [690, 884], shown: '#readingView [data-rd-detail]', pick: page => taps(page, '#readingView .rd-row', [2, 3, 1]) },
  '아스날': { open: async page => { await openHome(page); await go(page, 'arsenal'); await expect(page.locator('[data-ars-row]').first()).toBeVisible(); }, view: 'arsenal', widths: [690, 884], shown: '[data-ars-review]', pick: page => taps(page, '[data-ars-row]', [2, 3, 1]) },
};
// 접은 뒤: 떠 있는 것은 뒤로 한 번에 그것만 닫히고, 그다음 한 번이면 앞 화면. floats = 접어도 창·글이 떠 있는가(새로 고친 사업 관리는 목록만).
async function foldedBack(page, S, floats = true) {
  await size(page, 412); await settle(page);
  if (floats) { await expect(page.locator(S.shown)).toBeVisible(); await page.goBack(); await settle(page); expect(await current(page)).toBe(S.view); }
  await expect(page.locator(S.shown)).toBeHidden();
  await page.goBack(); await expect.poll(() => current(page)).toBe('home');
}
for (const [name, S] of Object.entries(MANY)) for (const width of S.widths) {
  test(`③ ${name} ${width}: 셋을 누르고 접으면 헛 뒤로가기가 없다`, async ({ page }) => { await size(page, width); await S.open(page); await S.pick(page); await foldedBack(page, S); });
  if (name !== '아스날') test(`③ ${name} ${width}: 셋을 누르고 새로 고침한 뒤 접어도 헛 뒤로가기가 없다`, async ({ page }) => {
    await size(page, width); await S.open(page); await S.pick(page);
    await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/); await expect.poll(() => current(page)).toBe(S.view); await expect(page.locator(S.shown)).toBeVisible();
    await foldedBack(page, S, name !== '사업 관리');
  });
}
test('③ 사업 관리 690: 새로 고침한 뒤에도 펼친 채로는 뒤로 = 앞에 누른 보고', async ({ page }) => {
  const S = MANY['사업 관리']; await size(page, 690); await S.open(page); await S.pick(page);
  await page.reload(); await expect(page.locator(S.shown)).toHaveAttribute('data-meeting-id', 'm4');
  for (const id of ['m2', 'm3']) { await page.goBack(); await expect(page.locator(S.shown)).toHaveAttribute('data-meeting-id', id); }
  await page.goBack(); await expect.poll(() => current(page)).toBe('home');
});
