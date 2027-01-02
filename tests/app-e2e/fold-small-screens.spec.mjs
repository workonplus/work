// 요청 5553번(펼친 폴드 전수조사)에서 따로 남긴 작은 화면 고장.
//  ① 맨 위에서 줄을 고르면 고르기 막대만큼 목록이 아래로 밀렸다 → 막대는 줄 위 머리 자리에 겹쳐 서고 줄은 제자리.
//  ③ 통화에서 여럿 누르고 접으면 뒤로가기가 헛돌았다 → 연 것 닫기 한 번, 앞 화면 한 번.
//  ④ 통화 목록을 다시 읽다 실패하면 보던 목록이 사라졌다 → 남고, 실패를 알린다.
//  ⑤ 식물·옷장·경조사: 연 것을 뒤로 닫고 [앞으로]를 누르면 아무것도 안 열렸다 → 그것이 다시 열린다.
//  ⑥ 옷장 690에서 목록 칸을 끝까지 넓히면 오늘 코디의 옷 이름이 잘렸다 → 반 줄에 안 들어가는 이름은 한 줄을 다 쓰고 길면 줄을 바꾼다.
// (② 노트 → 조직 → 뒤로 → 앞으로 → 뒤로는 basket-link-disconnect.spec.mjs.) 서버는 흉내, 이름·글은 지어낸 것.
import { test, expect } from '@playwright/test';
import { openFold } from './helpers/fold-rich.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { holdTouch } from './helpers/finger.mjs';
import { fingerScroll } from './helpers/finger-scroll.mjs';
import { laidOutBox, laidOutRect } from './helpers/laid-out.mjs';
import { touchDrag } from './helpers/touch-drag.mjs';
import { W1, W2, P1, fixture, openCalls } from './helpers/call-feed-server.mjs';
import { plantsServer, garden, PDEF, PL, HOME } from './helpers/plants-server.mjs';
import { openOccasions, SEED, U as O } from './helpers/occasion-server.mjs';
import { note, U, wardrobeServer, closet, folder } from './helpers/wardrobe-server.mjs';
test.use({ hasTouch: true, isMobile: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
const size = async (page, width) => { await page.setViewportSize({ width, height: width < 600 ? 850 : 770 }); await settle(page); };
const go = (page, view) => page.evaluate(v => { window.KPTURouter.go(v); }, view);
const current = page => page.evaluate(() => window.KPTURouter?.current);
const bar = page => page.locator('.row-swipe-pickbar:visible');

// ---------- ① 고르기 막대 ----------
async function openReading(page) {
  await openHome(page);
  const two = n => String(n).padStart(2, '0');
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: `a7040b00-0000-4000-8000-0000000000${i + 10}`, workspace_id: 'w', url: `https://example.com/${i}`, title: `예시 기사 ${two(i)}`, site: 'example.com', saved_at: `2026-09-${two(28 - i)}T01:00:00Z`, read_at: null, body_state: 'ok', body_at: '2026-09-28T01:00:10Z', business_area_id: null, updated_at: '2026-09-28T01:00:10Z', body: '예시 문단이에요.' }));
  await page.route(`${SB}/rest/v1/app_reading_items**`, r => { const id = (new URL(r.request().url()).searchParams.get('id') || '').replace(/^eq\./, ''); return r.fulfill({ json: id ? rows.filter(x => x.id === id) : rows }); });
  await page.route(`${SB}/rest/v1/app_news_highlights**`, r => r.fulfill({ json: [] }));
  await go(page, 'reading'); await expect(page.locator('#readingView .rd-row').first()).toBeVisible();
}
const LISTS = {
  '저장한 글': { open: openReading, row: '#readingView .rd-row', widths: [412, 690, 884, 1280], swipe: w => w <= 760 },
  '할 일': { open: async page => { await openFold(page); await go(page, 'tasks'); }, row: '#gtTaskBody .gt-row', widths: [412, 690, 1280], swipe: () => false },
};
async function pick(page, row, swipe) {
  if (!swipe) return holdTouch(row);
  const b = await laidOutBox(row); await fingerScroll(page, { x: b.x + 40, y: b.y + b.height / 2, dx: -130, dy: 0, steps: 8 }); await page.locator('[data-row-swipe-key="select"]').tap();
}
for (const [name, S] of Object.entries(LISTS)) for (const width of S.widths) test(`① ${name} ${width}: 맨 위에서 첫 줄을 골라도 줄은 제자리이고 막대는 줄을 가리지 않는다 · 다 풀어도 그대로`, async ({ page }) => {
  await size(page, width); await S.open(page); const rows = page.locator(S.row); await expect(rows.first()).toBeVisible(); await settle(page);
  const tops = () => rows.evaluateAll(els => els.slice(0, 5).map(e => Math.round(e.getBoundingClientRect().top))), was = await tops();
  await pick(page, rows.first(), S.swipe(width)); await expect(bar(page)).toBeVisible(); await settle(page);
  expect(await tops(), '고른 뒤 줄 자리').toEqual(was);
  const b = await laidOutBox(bar(page)); expect(b.y + b.height, '막대 아래 끝은 첫 줄 위').toBeLessThanOrEqual(was[0] + 1); expect(b.y).toBeGreaterThanOrEqual(0);
  expect(await bar(page).evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }), '막대가 맨 앞').toBe(true);
  await page.keyboard.press('Escape'); await expect(bar(page)).toHaveCount(0); await settle(page); expect(await tops()).toEqual(was);
});

test('① 저장한 글 412: 막대 자리 파일이 늦게 와도 오류·빈 막대·줄 밀림 없이 기다렸다가 선다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  let free; const gate = new Promise(r => { free = r; });
  await page.route(/\/row-pick-seat\.js/, async r => { await gate; await r.continue(); });
  await size(page, 412); await openReading(page); const rows = page.locator('#readingView .rd-row'); await laidOutBox(rows.first()); await settle(page);
  const top = async () => (await laidOutRect(rows.first())).top, was = await top(); expect(was, '줄이 제자리에 놓인 뒤 잰다').toBeGreaterThan(0);
  await pick(page, rows.first(), true);
  await rows.last().evaluate(e => { e.parentElement.append(document.createElement('i')); }); await settle(page); // 고르는 동안 목록이 바뀜
  expect(errors).toEqual([]); await expect(bar(page)).toHaveCount(0); expect(await top(), '기다리는 동안 줄 자리').toBe(was);
  free(); await expect(bar(page)).toBeVisible(); await settle(page); expect(await top(), '막대가 선 뒤 줄 자리').toBe(was); expect(errors).toEqual([]);
});

// 막대가 덮는 자리에 적는 칸·[+]가 있으면 비켜 선다.
const touches = (a, b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
for (const width of [412, 690]) test(`① 잊지 말기 ${width}: '기억할 것' 입력칸 바로 아래 줄을 골라도 막대가 입력칸을 덮지 않고 머리 줄 자리에 선다 · 내리면 화면 위에 붙는다`, async ({ page }) => {
  await size(page, width);
  const note = (n, over) => ({ id: `b0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, workspace_id: 'w', kind: 'memo', title: null, raw_text: `가상 글 ${n}`, attachments: [], metadata: {}, occurred_at: `2026-10-0${n % 5 + 1}T01:00:00Z`, created_at: `2026-10-0${n % 5 + 1}T01:00:00Z`, updated_at: '2026-10-05T01:00:00Z', archived_at: null, ai_export_allowed: true, ...over });
  const list = (n, key) => note(n, { kind: 'note', title: '잊지 말기', raw_text: '가상 기억 줄', doc: { v: 'ed1', doc: { type: 'doc', content: [{ type: 'paragraph', attrs: { style: 'body2' }, content: [{ type: 'text', text: '☐ 가상 기억 줄' }] }] } }, metadata: { [key]: true } });
  const memos = Array.from({ length: 20 }, (_, i) => note(i + 1)), cards = { family_list: list(90, 'family_list'), work_list: list(91, 'work_list') };
  await openHome(page, { beforeLoad: () => page.route(`${SB}/rest/v1/app_notes?**`, r => {
    if (r.request().method() !== 'GET') return r.fulfill({ json: [] });
    const u = decodeURIComponent(r.request().url()), card = Object.keys(cards).find(k => u.includes(`metadata->>${k}`)); if (card) return r.fulfill({ json: [cards[card]] });
    return r.fulfill({ json: /kind=eq\.note/.test(u) ? [] : memos });
  }) });
  await go(page, 'basket'); const rows = page.locator('#basketView [data-basket-row-item]'), input = page.locator('#basketView [data-fam-remind] input'); await expect(rows.first()).toBeVisible(); await expect(input).toBeVisible(); await settle(page);
  const tops = () => rows.evaluateAll(els => els.slice(0, 4).map(e => Math.round(e.getBoundingClientRect().top))), was = await tops();
  await pick(page, rows.first(), true); await expect(bar(page)).toBeVisible(); await settle(page); expect(await tops()).toEqual(was);
  const b = await laidOutBox(bar(page)), head = await laidOutBox(page.locator('.mobile-shell-header:visible'));

  expect(touches(b, await laidOutBox(input)), '입력칸을 덮지 않음').toBe(false);
  expect(b.y).toBeGreaterThanOrEqual(head.y - 1); expect(b.y + b.height).toBeLessThanOrEqual(head.y + head.height + 1);
  expect(await bar(page).evaluate(e => { const r = e.getBoundingClientRect(); return [.1, .5, .9].every(k => e.contains(document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2))); }), '막대가 맨 앞').toBe(true);
  await page.evaluate(() => scrollTo(0, 300)); await settle(page); expect(Math.round((await laidOutBox(bar(page))).y)).toBe(0);
  await page.evaluate(() => scrollTo(0, 0)); await settle(page); await rows.nth(1).tap({ position: { x: 60, y: 12 } }); await settle(page); expect(await tops()).toEqual(was); // 하나 더 골라도
  await page.keyboard.press('Escape'); await expect(bar(page)).toHaveCount(0); await settle(page); expect(await tops()).toEqual(was);
});

// ---------- ③ 여럿 누르고 접기 ----------
const shownCall = page => page.locator('#cfDetail [data-cf-meta]');
async function callsAt(page, width) { const f = await fixture(page, { width }); await openCalls(page, width); await expect(page.locator(`[data-cf-row="${W1}"]`)).toBeVisible(); return f; }
for (const to of [690, 412]) test(`③ 통화 884 → ${to}: 셋을 누르고 접으면 헛 뒤로가기가 없다`, async ({ page }) => {
  const f = await callsAt(page, 884);
  for (const id of [W2, W1, W2]) { await page.locator(`[data-cf-row="${id}"]`).tap(); await expect(page).toHaveURL(new RegExp(`call=${id}`)); }
  await size(page, to); await expect(shownCall(page)).toBeVisible(); await expect(page.locator('#cfList')).toBeHidden();
  await page.goBack(); await expect(page.locator('#cfDetail')).toBeHidden(); await expect(page.locator('#cfList')).toBeVisible(); expect(await current(page)).toBe('calls');
  await page.goBack(); await expect.poll(() => current(page)).toBe('home'); expect(f.errors).toEqual([]);
});
test('③ 통화 884 개인 통화함 → 690: 뒤로 = 개인 목록 → 업무 목록 → 앞 화면', async ({ page }) => {
  await callsAt(page, 884); await page.locator('#cfList [data-cf-box="personal"]').tap(); await expect(page.locator('[data-cf-pcount]')).toHaveText('1건');
  await page.locator(`[data-cf-row="${P1}"]`).tap(); await size(page, 690); await expect(shownCall(page)).toBeVisible();
  await page.goBack(); await expect(page.locator('#cfDetail')).toBeHidden(); await expect(page.locator('[data-cf-pcount]')).toBeVisible();
  await page.goBack(); await expect(page.locator('#cfList [data-cf-box="personal"]')).toBeVisible(); expect(await current(page)).toBe('calls');
  await page.goBack(); await expect.poll(() => current(page)).toBe('home');
});
test('③ 통화 884 → 690 → 884: 펼친 채로는 전처럼 뒤로 = 앞에 누른 통화', async ({ page }) => {
  await callsAt(page, 884); for (const id of [W2, W1, W2]) { await page.locator(`[data-cf-row="${id}"]`).tap(); await expect(page).toHaveURL(new RegExp(`call=${id}`)); }
  await size(page, 690); await expect(shownCall(page)).toBeVisible(); await size(page, 884); await expect(page.locator('#cfList')).toBeVisible(); await expect(page).toHaveURL(new RegExp(`call=${W2}`));
  await page.goBack(); await expect(page).toHaveURL(new RegExp(`call=${W1}`)); await expect(page.locator('#cfDetail')).toBeVisible();
});

// ---------- ④ 다시 읽기 실패 ----------
for (const width of [412, 884]) test(`④ 통화 ${width}: 다시 읽기가 실패해도 보던 목록과 연 통화가 남고 실패를 알린다 · [다시 시도]로 이어진다`, async ({ page }) => {
  await callsAt(page, width); const rows = page.locator('#cfList [data-cf-row]'), n = await rows.count(); expect(n).toBeGreaterThan(1);
  let broken = true; await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_feed_items', r => broken ? r.fulfill({ status: 500, json: { message: 'x' } }) : r.fallback());
  await page.evaluate(() => window.KPTUCallFeed.reload());
  await expect(rows).toHaveCount(n); const told = page.locator('[data-cf-restfail]'); await expect(told).toContainText('다시 불러오지 못했어요');
  if (width > 760) await expect(shownCall(page)).toBeVisible();
  broken = false; await told.locator('[data-cf-retry]').tap(); await expect(told).toHaveCount(0); await expect(rows).toHaveCount(n);
});
test('④ 통화 412: 개인 통화함만 다시 읽지 못해도 보던 개인 통화가 남고 실패를 알린다', async ({ page }) => {
  await callsAt(page, 412); await page.locator('#cfList [data-cf-box="personal"]').tap(); await expect(page.locator(`[data-cf-row="${P1}"]`)).toBeVisible();
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_call_personal', r => r.fulfill({ status: 500, json: { message: 'x' } }));
  await page.evaluate(() => window.KPTUCallFeed.reload());
  await expect(page.locator(`[data-cf-row="${P1}"]`)).toBeVisible(); await expect(page.locator('[data-cf-restfail]')).toContainText('다시 불러오지 못했어요');
});

// ---------- ⑤ 앞으로 ----------
const entry = page => page.evaluate(() => navigation.currentEntry.index);
const LIFE = {
  plants: { name: '식물', first: 301, open: page => { const srv = plantsServer(page, { folders: garden(), notes: Array.from({ length: 8 }, (_, i) => note(U(300 + i), `가상 식물 ${i + 1}`, U(1), { props: { [PL.no]: `P-${i + 1}`, [PL.place]: HOME } })), rows: [] }); return openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install }); } },
  wardrobe: { name: '옷장', first: 401, open: page => { const srv = wardrobeServer(page, { folders: closet(), notes: Array.from({ length: 8 }, (_, i) => note(U(400 + i), `가상 옷 ${i + 1}`, U(2))) }); return openHome(page, { menuLayout: null, query: '?view=wardrobe&cloth=all', beforeLoad: srv.install }); } },
};
for (const [view, S] of Object.entries(LIFE)) for (const width of [412, 690, 1280]) test(`⑤ ${S.name} ${width}: 뒤로 닫은 것이 [앞으로]로 다시 열리고, 다시 뒤로 한 번이면 목록`, async ({ page }) => {
  await size(page, width); await S.open(page); const v = page.locator(`#${view}View`), title = v.locator('[data-lw-title]'), detail = v.locator('[data-lw-detail]');
  const was = await entry(page), id = U(S.first), next = U(S.first + 1);
  await v.locator(`[data-lw-open="${id}"]`).tap(); await expect(title).toBeVisible();
  let last = id; if (width >= 600) { await v.locator(`[data-lw-open="${next}"]`).tap(); await expect(detail).toHaveAttribute('data-lw-id', next); last = next; } // 두 칸: 한 겹에서 마지막에 본 것
  for (let n = 0; n < 2; n++) {
    await page.goBack(); await expect(detail).toBeHidden(); expect(await entry(page)).toBe(was);
    await page.goForward(); await expect(detail).toHaveAttribute('data-lw-id', last); await expect(title).toBeVisible(); expect(await entry(page)).toBe(was + 1);
  }
  await expect(page).toHaveURL(new RegExp(last)); await v.locator('[data-lw-back]').tap(); await expect(detail).toBeHidden(); await expect.poll(() => entry(page)).toBe(was);
});
test('⑤ 경조사 412: 연 경조사와 그 위에 연 사람도 [앞으로]로 차례로 다시 열린다', async ({ page }) => {
  const { errors } = await openOccasions(page, SEED());
  const layer = page.locator('#occasionLayer'), row = page.locator(`.occ-home [data-occ="open"][data-v="${O(12)}"]`), at = () => page.evaluate(() => new URLSearchParams(location.search).get('occ'));
  await row.tap(); await expect(layer).toBeVisible(); await expect.poll(at).toBe(`o:${O(12)}`);
  await layer.locator('[data-occ="person"]').first().tap(); await expect.poll(at).toBe(`o:${O(12)}.p:${O(1)}`);
  for (let n = 0; n < 2; n++) {
    await page.goBack(); await expect.poll(at).toBe(`o:${O(12)}`); await page.goBack(); await expect(layer).toBeHidden();
    await page.goForward(); await expect(layer).toBeVisible(); await expect.poll(at).toBe(`o:${O(12)}`); await page.goForward(); await expect.poll(at).toBe(`o:${O(12)}.p:${O(1)}`);
  }
  await page.goBack(); await page.goBack(); await expect(layer).toBeHidden(); expect(await current(page)).toBe('occasions'); expect(errors).toEqual([]);
});
const LOOKS = () => [...Array.from({ length: 20 }, (_, i) => note(U(120 + i), i === 8 ? '가상 띄어쓰기없는아주긴이름의미드레이어' : `가상 옷 ${i}`, U([2, 3, 6, 7][i % 4]), { metadata: { folder_id: U([2, 3, 6, 7][i % 4]), wardrobe: {} } })), note(U(201), '가을 출근', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit: [{ note_id: U(121), layer: 'bottom', order: 0, dx: 0, dy: 0, hidden: false, tuck: false }] } } })];
async function openLooks(page) {
  const srv = wardrobeServer(page, { folders: [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))], notes: LOOKS() });
  await openHome(page, { menuLayout: null, query: '?view=wardrobe', beforeLoad: srv.install }); const v = page.locator('#wardrobeView'); await expect(v.locator('[data-lo-look]')).toHaveCount(3); return v;
}
test('⑤ 옷장 412: 코디에서 연 옷도 [앞으로]로 — 코디, 그 코디의 옷 차례로 다시 열린다', async ({ page }) => {
  await size(page, 412); const v = await openLooks(page), detail = v.locator('[data-lw-detail]'), look = U(201), cloth = U(121);
  await v.locator(`[data-lw-open="${look}"]`).tap(); await expect(detail).toHaveAttribute('data-lw-id', look);
  await holdTouch(detail.locator(`[data-lo-pick="${cloth}"]`).first()); await page.getByText('옷 열기', { exact: true }).tap(); await expect(detail).toHaveAttribute('data-lw-id', cloth);
  await page.goBack(); await expect(detail).toHaveAttribute('data-lw-id', look); await page.goBack(); await expect(detail).toBeHidden();
  await page.goForward(); await expect(detail).toHaveAttribute('data-lw-id', look); await page.goForward(); await expect(detail).toHaveAttribute('data-lw-id', cloth);
  await page.goBack(); await expect(detail).toHaveAttribute('data-lw-id', look); await page.goBack(); await expect(detail).toBeHidden(); expect(await current(page)).toBe('wardrobe');
});

// 지운 것으로 [앞으로]: 아무 창도 열리지 않고, 온 칸 그대로라 다음 뒤로가기도 헛돌지 않는다.
async function staysAt(page, hidden, at) {
  await expect.poll(() => entry(page)).toBe(at); await settle(page);
  for (let n = 0; n < 2; n++) {
    await page.evaluate(() => new Promise(done => { window.addEventListener('popstate', done, { once: true }); history.forward(); })); await settle(page);
    await expect.poll(() => entry(page)).toBe(at); await expect(hidden).toBeHidden();
  }
}
const confirmDelete = page => page.getByRole('menuitem', { name: '삭제', exact: true }).or(page.locator('#rowMenu').getByText('삭제', { exact: true })).first().tap();
for (const [view, S] of Object.entries(LIFE)) for (const width of [412, 690]) test(`⑤ ${S.name} ${width}: 연 것을 삭제한 뒤 [앞으로]는 아무것도 열지 않고 제자리다`, async ({ page }) => {
  await size(page, width); await S.open(page); const v = page.locator(`#${view}View`), detail = v.locator('[data-lw-detail]'), was = await entry(page);
  await v.locator(`[data-lw-open="${U(S.first)}"]`).tap(); await expect(detail).toBeVisible();
  await detail.locator('[data-lw-more]').tap(); await confirmDelete(page); await expect(detail).toBeHidden(); await expect(v.locator(`[data-lw-open="${U(S.first)}"]`)).toHaveCount(0);
  await staysAt(page, detail, was);
});
test('⑤ 옷장 412: 코디에서 연 옷을 삭제한 뒤 [앞으로]는 그 코디 그대로, 뒤로 한 번이면 목록', async ({ page }) => {
  await size(page, 412); const v = await openLooks(page), detail = v.locator('[data-lw-detail]'), look = U(201), cloth = U(121);
  const was = await entry(page); await v.locator(`[data-lw-open="${look}"]`).tap(); await expect(detail).toHaveAttribute('data-lw-id', look);
  await holdTouch(detail.locator(`[data-lo-pick="${cloth}"]`).first()); await page.getByText('옷 열기', { exact: true }).tap(); await expect(detail).toHaveAttribute('data-lw-id', cloth);
  await detail.locator('[data-lw-more]').tap(); await confirmDelete(page); await expect(detail).toHaveAttribute('data-lw-id', look);
  await staysAt(page, v.locator(`[data-lw-detail][data-lw-id="${cloth}"]`), was + 1); await expect(detail).toHaveAttribute('data-lw-id', look);
  await page.goBack(); await expect(detail).toBeHidden(); expect(await entry(page)).toBe(was);
});
const GONE = { p_past0001: 'o_past0003', p_past0002: '2026-05-03' };
const pastGarden = () => [folder(1, '가상 식물', null, { props_def: [...PDEF, { id: 'p_past0001', name: '보낸 사유', type: 'select', options: [{ id: 'o_past0003', name: '떠나보냄', color: 8 }] }, { id: 'p_past0002', name: '보낸 날', type: 'date' }], table_view: { life: 'plants' } }), folder(5, '가상 서랍')];
const onePlant = async (page, past) => {
  const srv = plantsServer(page, { folders: past ? pastGarden() : garden(), notes: [note(U(300), '가상 식물 하나', U(1), { props: { [PL.no]: 'P-1', [PL.place]: HOME, ...(past ? GONE : {}) } })], rows: [] });
  await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install }); return Object.assign(page.locator('#plantsView'), { srv });
};
test('⑤ 식물 그림 412: 식물을 모두 삭제해 그림이 없어졌으면 [앞으로]는 아무것도 열지 않는다', async ({ page }) => {
  await size(page, 412); const v = await onePlant(page, false), was = await entry(page), map = v.locator('[data-lpm-stage]').first();
  await v.locator('[data-lp-map]').tap(); await expect(map).toBeVisible(); await page.goBack(); await expect(map).toBeHidden();
  await page.goForward(); await expect(map).toBeVisible(); await page.goBack(); await expect(map).toBeHidden();
  v.srv.s.notes.splice(0); await page.evaluate(() => window.dispatchEvent(new Event('kptu:plant-photos'))); await expect(v.locator('[data-lw-card]')).toHaveCount(0); await expect(v.locator('[data-lp-map]')).toHaveCount(0); // 다른 기기에서 지움
  await staysAt(page, map, was);
});
test('⑤ 지난 식물 412: 보관함이 비었으면 [앞으로]는 아무것도 열지 않고, 있으면 다시 연다', async ({ page }) => {
  await size(page, 412); const v = await onePlant(page, true), was = await entry(page), shut = v.locator('[data-lp-past-close]');
  await v.locator('[data-lp-past-open]').tap(); await expect(shut).toBeVisible(); await page.goBack(); await expect(shut).toBeHidden(); await page.goForward(); await expect(shut).toBeVisible();
  await v.locator('[data-lw-more]').first().tap(); await confirmDelete(page); await expect(v.locator('[data-lw-card]')).toHaveCount(0);
  await page.goBack(); await expect(shut).toBeHidden(); await staysAt(page, shut, was);
});
const OCC = { '경조사': { del: 1 }, '경조사 위에 연 사람': { del: 2 }, '사람을 봤다 돌아온 경조사': { del: 1, peek: true } };
for (const [name, K] of Object.entries(OCC)) test(`⑤ 경조사 412: ${name} 삭제 뒤 [앞으로]는 아무것도 열지 않고 제자리다`, async ({ page }) => {
  const { errors } = await openOccasions(page, SEED()); const layer = page.locator('#occasionLayer'), was = await entry(page);
  await page.locator(`.occ-home [data-occ="open"][data-v="${O(12)}"]`).tap(); await expect(layer).toBeVisible();
  if (K.del === 2 || K.peek) { await layer.locator('[data-occ="person"]').first().tap(); await expect.poll(() => entry(page)).toBe(was + 2); }
  if (K.peek) { await page.goBack(); await expect.poll(() => entry(page)).toBe(was + 1); await settle(page); }
  await layer.locator('[data-occ="delete"]').tap(); await expect(layer).toBeHidden();
  await staysAt(page, layer, was); expect(errors).toEqual([]);
});
test('⑤ 경조사 412: 사람까지 연 채 새로고침하고 뒤로 두 번이어도 [앞으로]는 경조사, 사람 차례이고 칸이 늘지 않는다', async ({ page }) => {
  const { errors } = await openOccasions(page, SEED()); const layer = page.locator('#occasionLayer'), was = await entry(page), at = () => page.evaluate(() => new URLSearchParams(location.search).get('occ'));
  await page.locator(`.occ-home [data-occ="open"][data-v="${O(12)}"]`).tap(); await layer.locator('[data-occ="person"]').first().tap(); const both = `o:${O(12)}.p:${O(1)}`; await expect.poll(at).toBe(both);
  await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/); await expect(layer).toBeVisible(); await expect.poll(at).toBe(both);
  await page.goBack(); await expect.poll(at).toBe(`o:${O(12)}`); await page.goBack(); await expect(layer).toBeHidden(); expect(await entry(page)).toBe(was);
  await page.goForward(); await expect(layer).toBeVisible(); await expect.poll(at).toBe(`o:${O(12)}`); expect(await entry(page)).toBe(was + 1);
  await page.goForward(); await expect.poll(at).toBe(both); expect(await page.evaluate(() => navigation.entries().length)).toBe(was + 3);
  await page.goBack(); await page.goBack(); await expect(layer).toBeHidden(); expect(await entry(page)).toBe(was); expect(errors).toEqual([]);
});

// ---------- ⑥ 옷 이름 ----------
for (const width of [690, 884, 1280]) for (const font of ['', '.12em']) test(`⑥ 옷장 코디 ${width}${font ? ' 넓은 글꼴' : ''}: 목록 칸을 어느 폭으로 넓혀도 오늘 코디의 옷 이름이 잘리지 않는다 · 닫으면 세 벌 나란히`, async ({ page }) => {
  await size(page, width); const v = await openLooks(page); if (font) await page.addStyleTag({ content: `.lo-look-name{letter-spacing:${font}}` }); // 글꼴 폭은 기기마다 다르다
  const list = v.locator('[data-lw-list]');
  const share = () => v.locator('[data-lo-rail]').evaluate(r => r.children[0].offsetWidth / r.clientWidth);
  const cut = () => v.locator('[data-lo-look]').evaluateAll(els => els.flatMap(e => [...e.querySelectorAll('.lo-look-name .lw-t, .lo-look-name > span')]).filter(x => x.scrollWidth > x.clientWidth + 1).map(x => x.textContent));
  await v.locator(`[data-lw-open="${U(201)}"]`).tap(); await expect(v.locator('[data-lw-title]')).toBeVisible();
  const handle = v.locator('.split-resize-handle'), wide = async () => Math.round((await laidOutBox(list)).width); await expect(handle).toBeVisible();
  for (let step = 0, before = 0; step < 8 && before !== await wide(); step++) {
    before = await wide(); expect(await cut(), `목록 칸 ${before}px에서 잘린 이름`).toEqual([]);
    const h = await laidOutBox(handle), from = { x: h.x + h.width / 2, y: h.y + 200 }; await touchDrag(page, from, { x: from.x + 40, y: from.y }); await settle(page);
  }
  expect(await wide()).toBeGreaterThan(330);
  const icons = () => v.locator('[data-lo-look]').evaluateAll(els => els.flatMap(e => [...e.querySelectorAll('.lo-look-name > span')]).filter(x => { const t = document.createRange(); t.selectNodeContents(x.querySelector('.lw-t') || x.lastChild); return Math.abs(x.querySelector('.lo-kind').getBoundingClientRect().top - t.getClientRects()[0].top) > 4; }).length);
  expect(await icons(), '아이콘은 이름 첫 줄 옆').toBe(0); expect(await cut()).toEqual([]);
  await v.locator('[data-lw-back]').tap(); await expect.poll(share).toBeLessThan(.4); expect(await cut()).toEqual([]);
});
