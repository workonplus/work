import { test, expect } from '@playwright/test';
import { folderSheet } from './helpers/folder-sheet.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { setup as librarySetup, openLibrary } from './helpers/library-multi-delete-scenario.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { server as planServer, installServer as installPlanServer } from './helpers/report-plan-marks-server.mjs';
import { clickSheetSub, navClick } from './helpers/shell-navigation.mjs';
import { readingTrashRoutes, toTrash } from './helpers/reading-trash-server.mjs';
// UI-줄밀기 Raindrop식 2/2(S68-26b, 사용자 11/22 21:31 "좌우 스와이프. 이것도 곳곳에 따라해"): 줄 밀기가 없던 목록에 공용 줄 밀기(row-swipe.js)를 붙였다.
// 목록마다: 왼쪽으로 조금 밀면 오른쪽 끝 칸(그 목록의 기존 함수만), 오른쪽으로 밀면 [선택] → 여러 개 선택, 줄 위 밀기는 다른 좌우 밀기(칩 넘김)를 하지 않는다,
// PC(761px~)는 밀기 없음. 휴지통 줄은 project-system-v3.spec.mjs(같은 서버 흉내)에 있다. 글·주소·이름은 모두 가짜.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const BASE = process.env.APP_E2E_ORIGIN || 'http://127.0.0.1:8123';

// 손가락 밀기(포인터만). 목록이 다시 그려져 찾은 줄이 빠졌으면 다시 찾아 민다(now-row-swipe.spec.mjs와 같은 방법).
async function swipe(locator, dx) {
  await expect(async () => {
    await expect(locator).toBeVisible();
    const sent = await locator.evaluate((el, { dx }) => {
      if (!el.isConnected) return false;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const fire = (type, cx) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: y }));
      fire('pointerdown', x); for (let i = 1; i <= 10; i++) fire('pointermove', x + dx * i / 10); fire('pointerup', x + dx);
      return true;
    }, { dx });
    expect(sent).toBe(true);
  }).toPass({ timeout: 10000 });
}
// 실제 손가락처럼 포인터 + 터치를 함께 보낸다(칩 넘김은 터치로 본다). onRow=false면 그 칸 맨 위(줄 밖)에서 민다.
async function both(locator, dx) {
  await expect(async () => expect(await locator.evaluate((el, { dx }) => {
    if (!el.isConnected) return false;
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 12);
    const pt = (type, cx) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: y }));
    const tc = (type, cx) => { const t = new Touch({ identifier: 1, target: el, clientX: cx, clientY: y }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
    tc('touchstart', x); pt('pointerdown', x);
    for (let i = 1; i <= 10; i++) { pt('pointermove', x + dx * i / 10); tc('touchmove', x + dx * i / 10); }
    pt('pointerup', x + dx); tc('touchend', x + dx);
    return true;
  }, { dx })).toBe(true)).toPass({ timeout: 10000 });
}
// 손가락 한 번 누르기(누름 → click). 칸에 바로 보낸다(Playwright click의 '보이게 스크롤'이 열린 칸을 닫지 않게).
async function touchTap(locator) {
  await locator.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true });
  await locator.dispatchEvent('click');
}
const ends = (root) => root.locator('[data-row-swipe-act="end"]');
const cell = (root, key) => root.locator(`[data-row-swipe-key="${key}"]`);
// S70-64 W3(결정 장부 W3): 오른쪽 밀기는 선택만 — 손을 떼면 [선택] 칸을 열어 두지 않고 바로 그 줄이 선택된다(막대가 뜬다).
// 민 뒤 목록이 다시 그려져 손동작이 빠졌으면 막대가 뜰 때까지 다시 민다(선택 중에는 줄 밀기가 꺼져 있어 두 번 골라지지 않음).
async function swipePick(page, locator, how = swipe) {
  await expect(async () => {
    await how(locator, 320);
    // READ-밀기선택분리: 오른쪽 밀기는 [선택] 칸만 연다(아직 선택 0개) → 칸을 눌러야 선택이 시작된다.
    const cell = page.locator('[data-row-swipe-key="select"]').first();
    await expect(cell).toBeVisible({ timeout: 1000 });
    await expect(page.locator('.row-swipe-pickbar:visible, .kptu-selbar:visible')).toHaveCount(0);
    // 칸 누르기에 시간 상한을 둔다: 상한이 없으면 칸이 빠졌을 때 click이 끝없이 기다려 바깥 toPass가 다시 해 보지 못한다(V91-ST1).
    await cell.click({ timeout: 2000 });
    await expect(page.locator('.row-swipe-pickbar:visible, .kptu-selbar:visible').first()).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await expect(page.locator('[data-row-swipe-key="select"]')).toHaveCount(0);
}
// 시험은 시계를 멈춰 두므로 실제처럼 1초 흐르게 한 뒤 다음 손동작을 한다(줄 밀기 시각보다 뒤에 시작한 손동작).
const tick = async page => { try { await page.clock.setFixedTime(await page.evaluate(() => Date.now() + 1000)); } catch { /* 시계를 멈추지 않은 시험 */ } };

// ---------- 읽을 거리 ----------
const RA = 'a6810000-0000-4000-8000-000000000001', RB = 'a6810000-0000-4000-8000-000000000002', RC = 'a6810000-0000-4000-8000-000000000003';
async function readingServer(page) {
  const row = (id, title, read) => ({ id, workspace_id: 'w', url: `https://example.com/${id.slice(-1)}`, title, site: 'example.com', saved_at: `2026-11-2${id.slice(-1)}T01:00:00Z`, read_at: read ? '2026-11-21T02:00:00Z' : null, body_state: 'ok', body_at: '2026-11-21T01:00:10Z', business_area_id: null, updated_at: '2026-11-21T01:00:10Z', body: '가짜 본문이에요.' });
  const s = { rows: [row(RA, '가짜 기사 하나', false), row(RB, '가짜 칼럼 둘', true), row(RC, '가짜 글 셋', false)], patches: [], deletes: [] };
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), method = req.method();
    if (u.pathname !== '/rest/v1/app_reading_items') return route.fallback();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const id = (u.searchParams.get('id') || '').replace(/^eq\./, '');
    const pick = r => { const { workspace_id, body, ...rest } = r; return rest; };
    if (method === 'PATCH') { const body = req.postDataJSON(); s.patches.push({ id, body }); const r = s.rows.find(x => x.id === id); if (r) Object.assign(r, body); return ok(r ? [pick(r)] : []); }
    if (method === 'DELETE' && s.deleteHold) await s.deleteHold; // 요청 3885: 느린 서버 흉내
    if (method === 'DELETE') { s.deletes.push(id); toTrash(s, id); return route.fulfill({ status: 204 }); } // 서버 가로채기 흉내: 휴지통으로(TRASH-저장한글)
    return ok((id ? s.rows.filter(x => x.id === id) : s.rows).map(pick));
  });
  await readingTrashRoutes(page, s);
  return s;
}
async function openReading(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const s = await readingServer(page);
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, 'reading'); // NAV-파일·읽기합침: [읽기] 칸 → 저장한 글
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '저장한 글', exact: true }));
  await expect(page.locator('#readingView')).toBeVisible();
  const list = page.locator('#readingView [data-rd-list]');
  await list.locator('.rd-switch [data-filter-value="all"]').click();
  await expect(list.locator('.rd-row[data-rd-open]')).toHaveCount(3);
  return { s, errors, list };
}
const rdRow = (list, id) => list.locator(`.rd-row[data-rd-open="${id}"]`);

// S70-62 READ-밀기메뉴(사용자 11/26 07:41 "저장된 글에서는 수정 삭제로"): 저장한 글 줄 왼쪽 밀기 칸은 [수정][삭제] 둘. 읽음·사업에 연결은 ⋯에만.
test('저장한 글 390: 왼쪽 밀기 [수정][삭제] 두 칸, 끝까지 밀어도 바로 하지 않고 칸만 열림, [수정]은 제목·매체 칸', async ({ page }) => {
  test.setTimeout(90000);
  const { s, errors, list } = await openReading(page, 390);
  await swipe(rdRow(list, RA), -60);
  await expect(ends(list)).toHaveCount(2);
  await expect.poll(() => ends(list).evaluateAll(els => els.filter(e => !e.classList.contains('row-swipe-half')).map(e => e.getAttribute('aria-label')))).toEqual(['수정', '삭제']); // ROW-밀기칸작게: 칸은 그림만, 이름은 aria-label
  await expect(ends(list).nth(0)).toHaveAttribute('data-row-swipe-key', 'edit');
  await expect(ends(list).nth(1)).toHaveAttribute('data-row-swipe-key', 'delete');
  await expect(ends(list).nth(1)).toHaveClass(/row-swipe-tone-danger/);
  // 칸은 줄 높이만큼 꽉 찬다.
  const [cellH, rowH] = await Promise.all([ends(list).first().evaluate(b => b.getBoundingClientRect().height), rdRow(list, RA).evaluate(r => r.getBoundingClientRect().height)]);
  expect(Math.abs(cellH - rowH)).toBeLessThan(1.5);
  // 끝까지 밀기: 맨 끝이 [삭제]라 아무것도 하지 않고 칸만 열린 채 멈춘다(묻는 창도 없음).
  await tick(page);
  await swipe(rdRow(list, RB), -320);
  await expect(ends(list)).toHaveCount(2);
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  // [수정] = ⋯ [수정]과 같은 길: 글 보기를 열고 제목·매체 칸.
  await touchTap(cell(list, 'edit'));
  const form = page.locator('#readingView [data-rd-edit-form]');
  await expect(form).toBeVisible();
  await expect(form.locator('input[name="title"]')).toHaveValue('가짜 칼럼 둘');
  // S70-62: '보관'은 '저장'으로 통일 — 저장한 글 화면에 '보관' 글자가 없다.
  expect(await page.locator('#readingView').evaluate(el => el.innerText)).not.toContain('보관');
  expect(s.deletes).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('읽을 거리 412: 왼쪽 밀기 [삭제] — ⋯ 삭제와 같이 묻지 않고 그 줄만 휴지통으로, [되돌리기]면 다시 그 자리(TRASH-저장한글)', async ({ page }) => {
  test.setTimeout(90000);
  const { s, errors, list } = await openReading(page, 412);
  await swipe(rdRow(list, RA), -60);
  await touchTap(cell(list, 'delete'));
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await expect(list.locator('.rd-row[data-rd-open]')).toHaveCount(2);
  await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText('글을 휴지통으로 옮겼어요.');
  await expect.poll(() => s.deletes).toEqual([RA]);
  await expect.poll(() => s.trash.map(r => r.id)).toEqual([RA]);
  await page.locator('[data-undo-notice]').getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => s.trash.length).toBe(0);
  await expect(rdRow(list, RA)).toBeVisible();
  await expect(list.locator('.rd-row[data-rd-open]')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('저장한 글 412: 오른쪽 밀기 [선택] 칸 누르기 → 막대는 [전체 선택][삭제] 두 칸(✕·개수 글자 없음), Esc로 끝', async ({ page }) => {
  test.setTimeout(90000);
  const { s, errors, list } = await openReading(page, 412);
  await swipePick(page, rdRow(list, RA));
  const bar = page.locator('#readingView .row-swipe-pickbar');
  await expect(bar).toBeVisible();
  await expect(bar.locator('.row-swipe-pick-count')).toHaveText('1개 선택됨');
  // 선택 중에 줄을 누르면 열지 않고 고르기만 한다.
  await rdRow(list, RC).click();
  await expect(bar.locator('.row-swipe-pick-count')).toHaveText('2개 선택됨');
  await expect(page.locator('#readingView [data-rd-detail] .rd-title')).toHaveCount(0);
  // S70-64b: 고르기 단추는 [삭제] 하나(+ 맨 앞 [전체 선택]). 읽음은 줄 밀기·⋯로(News에서 보낸 줄도 같은 단추).
  await expect(bar.locator('[data-row-pick-act]')).toHaveText(['삭제']);
  await expect(bar.locator('[data-row-pick-stop]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  expect(s.patches).toEqual([]);
  // Esc: 선택을 끝내면 선택 줄이 사라진다(다시 해도 같다).
  await tick(page);
  await swipePick(page, rdRow(list, RB));
  await expect(bar).toBeVisible();
  await page.keyboard.press('Escape'); // S70-64b: [✕]·[그만] 없음 — Esc(폰은 뒤로가기)로 끝
  await expect(bar).toBeHidden();
  expect(s.deletes).toEqual([]);
  expect(errors).toEqual([]);
});

test('읽을 거리 412: 고른 줄 [삭제] — 묻지 않고 고른 줄만 한 번에 휴지통으로, 알림 하나(TRASH-저장한글)', async ({ page }) => {
  test.setTimeout(90000);
  const { s, errors, list } = await openReading(page, 412);
  await swipePick(page, rdRow(list, RA));
  const bar = page.locator('#readingView .row-swipe-pickbar');
  await expect(bar).toBeVisible();
  await rdRow(list, RB).click();
  await expect(bar.locator('.row-swipe-pick-count')).toHaveText('2개 선택됨');
  // 요청 3885(UI-바로반영): 느린 서버에서도 고른 줄이 곧바로 빠지고 알림이 먼저 뜬다(서버는 뒤에서).
  let release; s.deleteHold = new Promise(r => { release = r; });
  await bar.locator('[data-row-pick-act="delete"]').click();
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await expect(list.locator('.rd-row[data-rd-open]')).toHaveCount(1, { timeout: 1500 });
  await expect(rdRow(list, RC)).toBeVisible();
  await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText('2개를 휴지통으로 옮겼어요.');
  expect(s.trash).toEqual([]);
  release(); s.deleteHold = null;
  await expect.poll(() => [...s.deletes].sort()).toEqual([RA, RB].sort());
  await expect.poll(() => s.trash.map(r => r.id).sort()).toEqual([RA, RB].sort());
  expect(errors).toEqual([]);
});

test('읽을 거리 412: 줄 위 좌우 밀기도 줄 밖(화면 칸 빈 곳) 밀기도 칩을 넘기지 않는다(RSW1)', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, list } = await openReading(page, 412);
  const allChip = list.locator('.rd-switch [data-filter-value="all"]');
  await expect(allChip).toHaveAttribute('aria-checked', 'true');
  await both(rdRow(list, RA), -120);
  await expect(ends(list)).toHaveCount(2);
  await expect(allChip).toHaveAttribute('aria-checked', 'true');
  await tick(page);
  await swipePick(page, rdRow(list, RB), both);
  await expect(page.locator('#readingView .row-swipe-pickbar')).toBeVisible();
  await expect(allChip).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape'); // S70-64b: [✕]·[그만] 없음 — Esc(폰은 뒤로가기)로 끝
  await tick(page);
  await both(page.locator('#readingView .rd-wrap'), -160); // S71-26: 목록 머리 줄이 없어 줄 밖 = 화면 칸 빈 곳
  await page.waitForTimeout(200);
  await expect(allChip).toHaveAttribute('aria-checked', 'true'); // RSW1(2026-12-10 사용자 결정, 요청 3976번): [읽기]는 좌우 밀기로 탭을 옮기지 않는다
  await expect(ends(list)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('읽을 거리 1280: PC는 줄 밀기 없음(⋯ 없이 우클릭 — PCM5)', async ({ page }) => {
  test.setTimeout(90000);
  const { s, errors, list } = await openReading(page, 1280);
  await swipe(rdRow(list, RA), -200);
  await expect(page.locator('#readingView [data-row-swipe-act]')).toHaveCount(0);
  await expect(page.locator('#readingView .row-swipe-pickbar')).toHaveCount(0);
  // PCM5(C11): 넓은 화면은 줄 ⋯ 없음 — 그 줄 우클릭이 같은 메뉴.
  await expect(rdRow(list, RA).locator('[data-rd-more]')).toHaveCount(0);
  await rdRow(list, RA).click({ button: 'right', position: { x: 12, y: 8 } });
  await expect(page.locator('#rdRowMenu')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(s.patches).toEqual([]);
  expect(errors).toEqual([]);
});

// ---------- 자료실 ----------
const luRows = page => page.locator('#documentList [data-lu-document]');
const luRow = (page, id) => page.locator(`#documentList .lu-row[data-lu-document="${id}"]`);

test('자료실 390: 왼쪽 밀기 [옮기기]·[삭제] 칸 — 끝까지 밀어도 바로 안 지움, [삭제]는 기존 길(줄 빠짐·되돌리기), [옮기기]는 폴더 고르기', async ({ page }) => {
  test.setTimeout(90000);
  const state = await librarySetup(page, 390);
  await openLibrary(page, BASE);
  const list = page.locator('#documentList');
  await expect(luRows(page)).toHaveCount(5);
  // 끝까지 밀어도 맨 끝이 삭제라 칸만 열린다.
  await swipe(luRow(page, 'n1'), -320);
  await expect(ends(list)).toHaveCount(3); // S70-65 가안: [옮기기][이름 바꾸기][삭제]
  await expect(ends(list).nth(0)).toHaveAttribute('data-row-swipe-key', 'move');
  await expect(ends(list).nth(1)).toHaveAttribute('data-row-swipe-key', 'rename');
  await expect(ends(list).nth(2)).toHaveAttribute('data-row-swipe-key', 'delete');
  await expect(luRows(page)).toHaveCount(5);
  await touchTap(cell(list, 'delete'));
  await expect(luRows(page)).toHaveCount(4);
  await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText('자료를 휴지통으로 옮겼어요.');
  await page.locator('[data-undo-notice] [data-undo-action]').click();
  await expect(luRows(page)).toHaveCount(5);
  // [옮기기] = ⋯ [폴더로 옮기기]와 같은 폴더 고르기.
  await tick(page);
  await swipe(luRow(page, 'a1'), -60);
  await touchTap(cell(list, 'move'));
  await expect(folderSheet(page)).toBeVisible(); // S69-62: [파일] '옮길 곳' 창과 같은 창
  await page.keyboard.press('Escape');
  await expect(folderSheet(page)).toHaveCount(0);
  expect(state.docTrash).toEqual([]); // 되돌린 자료는 휴지통에 남지 않는다
  expect(state.errors).toEqual([]);
});

test('자료실 390: 오른쪽 밀기 [선택] 칸 누르기 → 자료실 선택 모드가 그 줄이 골라진 채로 열림, 줄 위 밀기는 길게 누르기 메뉴를 열지 않음', async ({ page }) => {
  test.setTimeout(90000);
  const state = await librarySetup(page, 390);
  await openLibrary(page, BASE);
  await swipePick(page, luRow(page, 'a2'), both);
  await expect(page.locator('#librarySelectBar')).toBeVisible();
  await expect(page.locator('#librarySelectCount')).toHaveText('1개 선택됨');
  await expect(page.locator('[data-lu-pick="a2"]')).toBeChecked();
  await expect(page.locator('#luMorePanel')).toBeHidden();
  // 선택 중에는 줄 밀기를 하지 않는다(줄 누르기 = 고르기).
  await tick(page);
  await swipe(luRow(page, 'a3'), -60);
  await expect(page.locator('#documentList [data-row-swipe-act]')).toHaveCount(0);
  expect(state.deletes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('자료실 1280: PC는 줄 밀기 없음', async ({ page }) => {
  test.setTimeout(90000);
  const state = await librarySetup(page, 1280);
  await openLibrary(page, BASE);
  await swipe(luRow(page, 'n1'), -200);
  await expect(page.locator('#documentList [data-row-swipe-act]')).toHaveCount(0);
  await expect(luRows(page)).toHaveCount(5);
  expect(state.errors).toEqual([]);
});

// ---------- 일정 목록 보기 ----------
test.describe('일정 목록', () => {
  test.use({ timezoneId: 'Asia/Seoul' });
  async function openList(page, width) {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-11-10T00:00:00Z'));
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await installViewPrefsServer(page, { calendar_view: 'list' });
    const state = planServer();
    await installPlanServer(page, state, { base: BASE });
    await openSignedIn(page, BASE + '/app/?view=calendar', 'qa@example.org');
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
    await expect(page.locator('#calendarList [data-google-event="todo2"] .rp-mark')).toHaveCount(1);
    return { state, errors, list: page.locator('#calendarList') };
  }
  const ev = (list, id) => list.locator(`.clv-event[data-google-event="${id}"]`).first();

  test('412: 왼쪽 밀기 [보고할 일정]/[표시 끄기]·[삭제] 칸(서버 저장), 끝까지 밀어도 칸만, 오른쪽 밀기 [선택] → [보고할 일정] 여러 개', async ({ page }) => {
    test.setTimeout(90000);
    const { state, errors, list } = await openList(page, 412);
    // 켜 둔 일정(쓰기 권한 있는 캘린더): [표시 끄기]·[삭제] 두 칸. S68-31: 메뉴에 [삭제]가 있어 맨 끝에 [삭제].
    // S70-65 가안: [표시 끄기][수정][삭제]. 목록은 연 뒤 늦게 온 읽기로 한 번 더 그려져 열린 칸이 닫힐 수 있어 칸이 보일 때까지 민다.
    await expect(async () => { await swipe(ev(list, 'todo2'), -60); await expect(ends(list)).toHaveCount(3, { timeout: 1000 }); }).toPass({ timeout: 15000 });
    await expect(ends(list).nth(0)).toHaveAttribute('data-row-swipe-key', 'plan-off');
    await expect(ends(list).nth(1)).toHaveAttribute('data-row-swipe-key', 'edit');
    await expect(ends(list).nth(2)).toHaveAttribute('data-row-swipe-key', 'delete');
    await touchTap(cell(list, 'plan-off'));
    await expect.poll(() => state.planWrites.length).toBe(1);
    expect(JSON.stringify(state.planWrites[0].body)).toContain('"off"');
    await expect(ev(list, 'todo2').locator('.rp-mark')).toHaveCount(0);
    // 그냥 일정을 끝까지: 맨 끝이 [삭제]라 바로 하지 않고 칸만 열린다(일정 창·묻기 없음). 열린 [보고할 일정]을 누르면 켠다.
    await tick(page);
    await swipe(ev(list, 'none1'), -320);
    await expect(ends(list)).toHaveCount(3);
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    expect(state.planWrites.length).toBe(1);
    await touchTap(cell(list, 'plan-on'));
    await expect.poll(() => state.planWrites.length).toBe(2);
    expect(JSON.stringify(state.planWrites[1].body)).toContain('"on"');
    await expect(ev(list, 'none1').locator('.rp-mark')).toHaveCount(1);
    // [삭제] 칸 = 메뉴 [삭제]와 같은 길: 일정 창을 열고 한 번 묻는다. 취소하면 아무것도 지우지 않는다.
    await tick(page);
    await swipe(ev(list, 'off1'), -60);
    await touchTap(cell(list, 'delete'));
    const ask = page.locator('.kptu-ask');
    await expect(ask).toContainText('이 Google 일정을 삭제할까요?');
    await ask.locator('.kptu-ask-actions .secondary').click();
    await expect(ask).toHaveCount(0);
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    await expect(ev(list, 'off1')).toBeVisible();
    // 오른쪽 밀기 [선택] → 고른 일정을 한 번에 보고할 일정으로.
    await tick(page);
    await swipePick(page, ev(list, 'todo2'));
    const bar = page.locator('#calendarView .row-swipe-pickbar, .row-swipe-pickbar:visible').first();
    await expect(bar).toBeVisible();
    await expect(bar.locator('.row-swipe-pick-count')).toHaveText('1개 선택됨');
    await ev(list, 'off1').click();
    await expect(bar.locator('.row-swipe-pick-count')).toHaveText('2개 선택됨');
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    await bar.locator('[data-row-pick-act="plan-on"]').click();
    await expect.poll(() => state.planWrites.length).toBe(4);
    await expect(bar).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  // V91-ST1(main 시험 간헐 실패 원인): 일정 목록은 늦게 온 자료(할 일 목록 등)마다 통째로 다시 그린다. 그때 사용자가 밀어 연 칸·밀던 줄이
  // 옛 줄과 함께 빠져 칸이 말없이 사라지고 칸 누르기가 허공에 떨어졌다. 다시 그려도 같은 줄에 같은 칸이 그대로 열려 있어야 한다.
  const repaint = page => page.evaluate(() => new Promise(done => {
    const old = document.querySelector('#calendarList .clv-event[data-google-event]');
    window.__KPTU_RENDER_CALENDAR__();
    requestAnimationFrame(() => requestAnimationFrame(() => done(!old.isConnected)));
  }));
  test('412: 칸을 연 뒤 목록이 다시 그려져도 연 칸([표시 끄기][수정][삭제]·[선택])은 같은 줄에 그대로, 밀던 줄도 이어 밀린다', async ({ page }) => {
    test.setTimeout(90000);
    const { errors, list } = await openList(page, 412);
    await expect(async () => { await swipe(ev(list, 'todo2'), -60); await expect(ends(list)).toHaveCount(3, { timeout: 1000 }); }).toPass({ timeout: 15000 });
    expect(await repaint(page)).toBe(true); // 정말 줄을 모두 새로 그렸다
    await expect(ends(list)).toHaveCount(3);
    await expect(ev(list, 'todo2')).toHaveClass(/is-squeezed/);
    await expect(ev(list, 'todo2')).not.toHaveClass(/is-drag/);
    await expect(list.locator('.row-swipe-acts')).toHaveCount(1);
    // 다시 단 칸을 누르면 그 줄의 일: [삭제] = 일정 창 + 한 번 묻기.
    await touchTap(cell(list, 'delete'));
    const ask = page.locator('.kptu-ask');
    await expect(ask).toContainText('이 Google 일정을 삭제할까요?');
    await ask.locator('.kptu-ask-actions .secondary').click();
    await expect(ask).toHaveCount(0);
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    // 오른쪽 밀기 [선택] 칸도 다시 그려진 뒤 그대로 — 누르면 선택이 시작된다.
    await tick(page);
    await swipe(ev(list, 'todo2'), 320);
    await expect(cell(list, 'select')).toBeVisible();
    expect(await repaint(page)).toBe(true);
    await expect(cell(list, 'select')).toBeVisible();
    await expect(list.locator('.row-swipe-acts')).toHaveCount(1);
    await touchTap(cell(list, 'select'));
    const bar = page.locator('.row-swipe-pickbar:visible').first();
    await expect(bar).toBeVisible();
    await expect(bar.locator('.row-swipe-pick-count')).toHaveText('1개 선택됨');
    await page.keyboard.press('Escape');
    await expect(bar).toBeHidden();
    // 밀던 도중 다시 그려져도 손가락은 새 줄을 이어 밀고, 떼면 칸이 열린다.
    await tick(page);
    const opened = await page.evaluate(() => new Promise(done => {
      const q = () => document.querySelector('#calendarList .clv-event[data-google-event="none1"]');
      const at = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      const [x, y] = at(q());
      const fire = (el, type, cx) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: y }));
      const first = q(); fire(first, 'pointerdown', x); for (let i = 1; i <= 4; i++) fire(first, 'pointermove', x - 6 * i);
      window.__KPTU_RENDER_CALENDAR__();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const next = q(); if (next === first) return done('not repainted');
        for (let i = 5; i <= 10; i++) fire(next, 'pointermove', x - 6 * i); fire(next, 'pointerup', x - 60);
        done(next.classList.contains('is-squeezed') && !next.classList.contains('is-drag') ? 'open' : next.className);
      }));
    }));
    expect(opened).toBe('open');
    await expect(ends(list)).toHaveCount(3);
    await expect(list.locator('.row-swipe-acts')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('1280: PC 목록은 줄 밀기 없음', async ({ page }) => {
    test.setTimeout(90000);
    const { state, errors, list } = await openList(page, 1280);
    await swipe(ev(list, 'none1'), -200);
    await expect(list.locator('[data-row-swipe-act]')).toHaveCount(0);
    expect(state.planWrites).toEqual([]);
    expect(errors).toEqual([]);
  });
});

// READ-밀기선택분리(2026-12-05 사용자 "우측으로 스와이프 하면 선택 아이콘을 클릭할 수 있고 클릭하면 선택이 돼야 하는데, 밀면 아이콘은 보이지도 않고 바로 선택됨" +
// "하나를 선택하고 나면 그 다음부터는 다른 건 그냥 눌러서 복수선택"): 오른쪽 밀기는 [선택] 칸만 열고, 칸을 눌러야 선택(선택 모드)이 시작된다.
// 선택 모드에서는 줄을 그냥 누르면 고름/풀림(글이 열리지 않음), 0개가 되면 줄 누르기는 글 열기로 돌아간다.
test('읽을 거리 412: 밀기만으로는 선택 0개(칸만 보임) → 칸을 눌러야 선택 → 다른 줄은 그냥 눌러 복수 선택·해제 → 0개면 글 열기로 복귀', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, list } = await openReading(page, 412);
  const bar = page.locator('#readingView .row-swipe-pickbar');
  const sel = list.locator('[data-row-swipe-key="select"]');
  const count = bar.locator('.row-swipe-pick-count');
  // ① 밀기만: 칸(아이콘)이 보이고 선택은 0개, 막대 없음. 칸 폭은 한 칸(44px)으로 멈춰 아이콘이 눌릴 만큼 보인다.
  await swipe(rdRow(list, RA), 320);
  await expect(sel).toHaveCount(1);
  await expect(sel).toBeVisible();
  expect((await sel.boundingBox()).width).toBeGreaterThanOrEqual(40);
  await expect(bar).toBeHidden();
  await expect(page.locator('#readingView [data-rd-pick-on], #readingView .is-picked')).toHaveCount(0);
  // ② 밀어서 연 줄은 다른 줄을 밀면 닫힌다(칸은 하나만).
  await swipe(rdRow(list, RB), 320);
  await expect(sel).toHaveCount(1);
  expect(await sel.evaluate(b => b.closest('.row-swipe-acts')?.previousElementSibling?.getAttribute('data-rd-open'))).toBe(RB);
  // ③ 바깥(다른 줄 아닌 곳) 누르기로 닫는다 — 선택은 여전히 0개.
  await page.mouse.click(5, 5);
  await expect(sel).toHaveCount(0);
  await expect(bar).toBeHidden();
  // ④ 칸을 누르면 그 줄 하나가 선택(선택 모드).
  await swipe(rdRow(list, RA), 320);
  await sel.click();
  await expect(bar).toBeVisible();
  await expect(count).toHaveText('1개 선택됨');
  await expect(sel).toHaveCount(0);
  // ⑤ 선택 모드: 밀지 않고 다른 줄을 그냥 누르면 2개·3개(글은 열리지 않음).
  await rdRow(list, RB).click();
  await expect(count).toHaveText('2개 선택됨');
  await rdRow(list, RC).click();
  await expect(count).toHaveText('3개 선택됨');
  await expect(page.locator('#readingView [data-rd-detail] .rd-title')).toHaveCount(0);
  // ⑥ 선택된 줄을 다시 누르면 해제.
  await rdRow(list, RB).click();
  await expect(count).toHaveText('2개 선택됨');
  // ⑦ 선택 모드 중에는 밀어도 새 칸이 열리지 않는다(밀기 불필요).
  await swipe(rdRow(list, RB), 320);
  await expect(sel).toHaveCount(0);
  await expect(count).toHaveText('2개 선택됨');
  // ⑧ 모두 풀면 선택 모드가 끝나고, 줄 누르기는 글 열기로 돌아간다.
  await rdRow(list, RA).click();
  await rdRow(list, RC).click();
  await expect(bar).toBeHidden();
  await rdRow(list, RA).click();
  await expect(page.locator('#readingView [data-rd-detail] .rd-title')).toHaveCount(1);
  expect(errors).toEqual([]);
});
test('읽을 거리 412: 세로 스크롤 손동작은 밀기가 아니고(칸 없음), 뒤로가기는 선택 모드를 끝낸다(글 화면은 그대로)', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, list } = await openReading(page, 412);
  const bar = page.locator('#readingView .row-swipe-pickbar');
  const sel = list.locator('[data-row-swipe-key="select"]');
  // 거의 세로로 움직이는 손가락(가로 20·세로 120): 밀기로 보지 않는다.
  await rdRow(list, RA).evaluate(el => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 8;
    const fire = (type, cx, cy) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy }));
    fire('pointerdown', x, y); for (let i = 1; i <= 10; i++) fire('pointermove', x + 2 * i, y + 12 * i); fire('pointerup', x + 20, y + 120);
  });
  await expect(sel).toHaveCount(0);
  await expect(bar).toBeHidden();
  // 칸을 눌러 선택 모드 → 뒤로가기로 해제.
  await swipe(rdRow(list, RA), 320);
  await sel.click();
  await expect(bar).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(bar).toBeHidden();
  await expect(page.locator('#readingView')).toBeVisible();
  expect(errors).toEqual([]);
});
