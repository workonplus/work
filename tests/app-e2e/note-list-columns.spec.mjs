import { test, expect } from '@playwright/test';
import { openNoteBlankMenu } from './helpers/note-blank-menu.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { openNoteRowMenu } from './helpers/note-row-menu.mjs'; // C11: ⋯ 없는 기기는 줄 우클릭
import { noteViewOpen } from './helpers/note-view.mjs';
// S70-35 NOTE-목록표머리 ①(설계 docs/design/note-list-columns.md, 사용자 11/25 10:54 "노트 목록화면 제목줄을 만들어주고 … 드래그해서 열 간격 조절" ·
// "스크롤할 때 제목줄은 틀고정"): 노트 [목록] 보기 머리 줄(제목 | 폴더 | 태그 | 수정일 | 첨부), 칸 자리 맞춤, 틀 고정, 칸 너비 끌기(서버 저장), 폰은 아래 작은 줄.
// 이름·내용은 모두 가짜. 서버는 흉내 낸다(기기 저장 없음).
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const rowsBox = page => page.locator('#basketView [data-note-rows]');
const head = page => rowsBox(page).locator('[data-nl-head]');
const headCell = (page, key) => head(page).locator(`[data-nl-col="${key}"]`);

async function fixture(page, width, { prefs = null, locked = false, view = 'list' } = {}) {
  await page.setViewportSize({ width, height: 700 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const server = await installViewPrefsServer(page, { note_view: view, ...(prefs || {}) });
  // ② 잠긴 노트 시험: '아주 긴 하위 폴더'(U(2))만 잠김(PIN 있음, 풀지 않음) — 그 폴더 노트(n1·n4·…)는 제목 '잠김'.
  const lockRoute = () => page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_lock_'), route => {
    const name = new URL(route.request().url()).pathname.split('/').pop(), json = v => route.fulfill({ contentType: 'application/json', body: JSON.stringify(v) });
    if (name === 'app_lock_read') return json({ has_pin: true, features: [], relock: '5m', left: 5, blocked_until: null });
    if (name === 'app_lock_note_folders') return json({ folders: [U(2)], covered: [U(2)], top_names: [] });
    return route.fulfill({ status: 404, body: '' });
  });
  await openHome(page, locked ? { beforeLoad: lockRoute } : undefined);
  const row = (i, extra = {}) => {
    const at = new Date(Date.parse('2026-11-20T01:00:00Z') - i * 3600e3).toISOString();
    return { id: 'n' + i, workspace_id: 'w', kind: 'note', title: `가짜 노트 ${i}`, raw_text: `가짜 노트 ${i} 본문`, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, ...extra };
  };
  const rows = Array.from({ length: 30 }, (_, i) => row(i + 1, i % 3 === 0 ? { metadata: { folder_id: U(2), folder: '아주 긴 하위 폴더 이름입니다' } } : i % 3 === 1 ? { metadata: { folder_id: U(1), folder: '갑' } } : {}));
  rows[0].raw_text = '가짜 노트 1 본문 #준비 #회의 #가짜 #넷째';
  rows[0].tags = ['준비', '회의', '가짜', '넷째']; // V90-TG1: 태그 원본은 태그 칸(본문 #글자는 글자 수 칸 시험용으로 그대로)
  rows[1].attachments = [{ id: 'a1', name: '가짜.pdf' }, { id: 'a2', name: '가짜2.pdf' }];
  const folders = [
    { id: U(1), workspace_id: 'w', parent_id: null, name: '갑', sort_order: 1024, created_at: '2026-10-01T00:00:00Z', color: null },
    { id: U(2), workspace_id: 'w', parent_id: U(1), name: '아주 긴 하위 폴더 이름입니다', sort_order: 2048, created_at: '2026-10-02T00:00:00Z', color: null },
  ];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(rows) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  const show = async () => {
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
    await page.waitForFunction(() => window.KPTURouter?.go);
    await page.evaluate(() => window.KPTURouter.go('basket'));
    await chooseBasketKind(page, 'note');
    await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 30');
    await expect(page.locator(`#basketView [data-note-view="${view}"]`)).toHaveAttribute('aria-pressed', 'true');
    if (view === 'list') await expect(rowsBox(page).locator('.nl-cols')).toHaveCount(30);
    await settle(page);
  };
  await show();
  return { errors, server, show };
}

test('PC 1280: 머리 줄이 보이고 날짜 칸이 줄마다 같은 x', async ({ page }) => {
  const s = await fixture(page, 1280);
  await expect(head(page)).toBeVisible();
  await expect(head(page).locator('[role="columnheader"]')).toHaveText([/^제목/, /^폴더/, /^태그/, /^수정일/, /^첨부/]);
  const xs = await rowsBox(page).locator('.nl-cols [data-nl-cell="day"]').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().right)));
  expect(new Set(xs).size).toBe(1);
  // 머리 '수정일' 칸과 줄 날짜 칸의 오른쪽 끝이 맞는다.
  const h = await headCell(page, 'day').boundingBox();
  expect(Math.abs(h.x + h.width - xs[0])).toBeLessThan(3);
  // 폴더 칸은 끝 폴더 이름, 마우스를 올리면 전체 경로.
  const sub = rowsBox(page).locator('[data-nx-note="n1"] .nl-folder .nx-path');
  await expect(sub).toContainText('아주 긴 하위 폴더 이름입니다');
  await expect(sub).toHaveAttribute('title', '갑 › 아주 긴 하위 폴더 이름입니다');
  // 첨부 칸은 클립 + 수.
  await expect(rowsBox(page).locator('[data-nx-note="n2"] .nl-clip')).toContainText('2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(s.errors).toEqual([]);
});

for (const width of [880, 1280]) test(`${width}: 머리 줄 고정 — 목록을 내려도 머리 줄 top이 위 줄 바로 아래`, async ({ page }) => {
  const s = await fixture(page, width);
  // 위 줄(--kptu-stick-top, 폰·폴드·PC마다 다름) 값은 머리 줄 자신의 계산된 top으로 읽는다(고르기 막대가 없으면 막대 높이 0).
  const stick = () => head(page).evaluate(el => parseFloat(getComputedStyle(el).top));
  const before = (await head(page).boundingBox()).y;
  const r = await rowsBox(page).locator('.nl-cols').nth(3).boundingBox();
  await page.mouse.move(r.x + 40, r.y + r.height / 2);
  await page.mouse.wheel(0, 600); await page.waitForTimeout(200); await settle(page);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
  expect(await stick()).toBeGreaterThan(0);
  const top = (await head(page).boundingBox()).y, want = await stick();
  expect(Math.abs(top - want)).toBeLessThan(2);
  expect(top).toBeLessThan(before);
  // 바탕이 비치지 않는다(화면 바탕색).
  const bg = await head(page).evaluate(el => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(s.errors).toEqual([]);
});

test('PC 1280: 고르기 막대와 머리 줄이 겹치지 않음', async ({ page }) => {
  const s = await fixture(page, 1280);
  await openNoteRowMenu(page, 'n3');
  await page.locator('#noteDocMenu [data-nx-select]').click();
  const bar = page.locator('#basketView [data-nx-select-bar]');
  await expect(bar).toBeVisible();
  await page.mouse.wheel(0, 600); await page.waitForTimeout(200); await settle(page);
  const b = await bar.boundingBox(), h = await head(page).boundingBox();
  expect(h.y).toBeGreaterThanOrEqual(b.y + b.height - 1);
  expect(h.y - (b.y + b.height)).toBeLessThan(3);
  expect(s.errors).toEqual([]);
});

test('PC 1280: 칸 경계를 끌면 폴더 칸 너비가 바뀌고 새로 열어도 같음(서버 저장)', async ({ page }) => {
  const s = await fixture(page, 1280);
  const stored = () => s.server.value?.col_widths?.notes ?? null;
  expect(stored()).toBeNull();
  const w0 = (await headCell(page, 'folder').boundingBox()).width;
  expect(Math.abs(w0 - 120)).toBeLessThan(3);
  const grip = head(page).locator('[data-col-grip="folder"]');
  const g = await grip.boundingBox(), y = g.y + g.height / 2, x = g.x + g.width / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 20, y, { steps: 4 }); await page.mouse.move(x + 60, y, { steps: 4 }); await page.mouse.up(); await settle(page);
  expect(Math.abs((await headCell(page, 'folder').boundingBox()).width - (w0 + 60))).toBeLessThan(3);
  // 줄의 폴더 칸도 같은 너비(머리와 줄이 같은 칸).
  expect(Math.abs((await rowsBox(page).locator('[data-nx-note="n1"] .nl-folder').boundingBox()).width - (w0 + 60))).toBeLessThan(3);
  await expect.poll(() => Math.abs((stored()?.folder ?? 0) - (w0 + 60))).toBeLessThan(3);
  const saved = stored().folder;
  await page.reload(); await s.show();
  await expect.poll(async () => Math.abs(((await headCell(page, 'folder').boundingBox())?.width ?? NaN) - saved)).toBeLessThan(3); // 다시 그리는 순간(null)이면 다시 잰다
  // 칸 금을 끌어도 노트가 열리지 않는다(목록 그대로).
  await expect(page.locator('#basketView [data-note-detail]')).toBeHidden();
  expect(s.errors).toEqual([]);
});

test('PC 1280: 금 두 번 누르기 = 글자 길이 맞춤', async ({ page }) => {
  const s = await fixture(page, 1280, { prefs: { col_widths: { notes: { folder: 300 } } } });
  await expect.poll(async () => Math.round((await headCell(page, 'folder').boundingBox()).width)).toBe(300);
  const g = await head(page).locator('[data-col-grip="folder"]').boundingBox();
  await page.mouse.dblclick(g.x + g.width / 2, g.y + g.height / 2); await settle(page);
  await expect.poll(() => s.server.value?.col_widths?.notes?.folder).not.toBe(300);
  const fit = s.server.value.col_widths.notes.folder;
  expect(fit).toBeGreaterThanOrEqual(40); expect(fit).toBeLessThan(300);
  // 맞춘 너비에서 가장 긴 폴더 이름이 잘리지 않는다.
  const cut = await rowsBox(page).locator('[data-nx-note="n1"] .nl-folder .nx-path').evaluate(el => el.scrollWidth - el.clientWidth);
  expect(cut).toBeLessThanOrEqual(1);
  expect(s.errors).toEqual([]);
});

test('폰 390은 머리 줄 없이 아래 작은 줄', async ({ page }) => {
  const s = await fixture(page, 390);
  await expect(head(page)).toBeHidden();
  await expect(rowsBox(page).locator('.col-grip:visible')).toHaveCount(0);
  const one = rowsBox(page).locator('[data-nx-note="n1"]');
  const t = await one.locator('.basket-title').boundingBox(), d = await one.locator('[data-nl-cell="day"]').boundingBox(), f = await one.locator('[data-nl-cell="folder"]').boundingBox();
  // 제목 한 줄 아래에 폴더·날짜가 작은 줄로(같은 줄 높이).
  expect(d.y).toBeGreaterThanOrEqual(t.y + t.height - 1);
  expect(Math.abs(d.y - f.y)).toBeLessThan(4);
  expect(await one.locator('[data-nl-cell="day"]').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeLessThanOrEqual(11);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(s.errors).toEqual([]);
});

// [태그] 보기는 지금 모양 그대로(칸 줄 아님). [폴더] 보기 넓은 화면 오른쪽 목록은 S70-82(NOTE-폴더디자인통일, 사용자 11/26 "파일쪽에 맞춰서")부터
// [목록]과 같은 머리 줄·칸 줄(같은 보일 칸) — 자세한 것은 note-folder-unify.spec.mjs.
test('[태그] 보기 줄은 지금 모양 그대로(칸 줄 아님), [폴더] 보기 오른쪽은 [목록]과 같은 머리·칸 줄', async ({ page }) => {
  const s = await fixture(page, 1280);
  await page.locator('#basketView [data-note-view="tag"]').click();
  await expect(rowsBox(page).locator('.nx-note').first()).toBeVisible();
  await expect(rowsBox(page).locator('.nl-cols')).toHaveCount(0);
  await expect(head(page)).toHaveCount(0);
  await page.locator('#basketView [data-note-view="folder"]').click();
  await expect(rowsBox(page).locator('.nx-note').first()).toBeVisible();
  await expect(head(page)).toHaveCount(1);
  expect(await rowsBox(page).locator('.nx-note:not(.nl-cols)').count()).toBe(0);
  expect(s.errors).toEqual([]);
});

// ---------- ①-2 머리 눌러 정렬(결정 ③가, 기준표 H1). 서버 view_prefs.note_list_sort({key, dir}, 기본 수정일 내림) ----------
const ids = page => rowsBox(page).locator('.nl-cols').evaluateAll(els => els.map(e => e.dataset.nxNote));
const sortBtn = (page, key) => head(page).locator(`[data-head-sort="${key}"]`);
const sortCell = (page, key) => sortBtn(page, key).locator('xpath=..');

test('PC 1280: 머리 칸 두 번 누르기 = 오름·내림, aria-sort, 새로 열어도 같음', async ({ page }) => {
  test.setTimeout(90000);
  const s = await fixture(page, 1280);
  const saved = () => s.server.value?.note_list_sort ?? null;
  // 처음 = 수정일 내림(지금 순서), 서버 값 없음.
  await expect(sortCell(page, 'changed')).toHaveAttribute('aria-sort', 'descending');
  await expect(sortBtn(page, 'changed').locator('svg[data-sort-mark="desc"]')).toHaveCount(1);
  expect((await ids(page)).slice(0, 3)).toEqual(['n1', 'n2', 'n3']);
  expect(saved()).toBeNull();
  // 제목: 처음 누르면 오름(가짜 노트 1, 2, … 30 — 숫자 자연 정렬), 다시 누르면 내림.
  await sortBtn(page, 'title').click();
  await expect(sortCell(page, 'title')).toHaveAttribute('aria-sort', 'ascending');
  await expect(sortCell(page, 'changed')).toHaveAttribute('aria-sort', 'none');
  await expect.poll(async () => (await ids(page)).slice(0, 3)).toEqual(['n1', 'n2', 'n3']);
  expect((await ids(page)).at(-1)).toBe('n30');
  await sortBtn(page, 'title').click();
  await expect(sortCell(page, 'title')).toHaveAttribute('aria-sort', 'descending');
  await expect(sortBtn(page, 'title').locator('svg[data-sort-mark="desc"]')).toHaveCount(1);
  await expect.poll(async () => (await ids(page))[0]).toBe('n30');
  await expect.poll(saved).toEqual({ key: 'title', dir: 'desc' });
  // 태그 칸은 정렬 칸이 아니다(누를 단추 없음).
  await expect(head(page).locator('[data-nl-col="tags"] [data-head-sort]')).toHaveCount(0);
  // 키보드: 머리 칸에 초점 → Enter = 반대로, 다시 그린 뒤에도 초점은 그 칸.
  await sortBtn(page, 'title').focus();
  await page.keyboard.press('Enter');
  await expect(sortCell(page, 'title')).toHaveAttribute('aria-sort', 'ascending');
  expect(await sortBtn(page, 'title').evaluate(el => el === document.activeElement)).toBe(true);
  // 폴더: 오름 = 가나다(갑 → 아주 긴 …), 폴더 없는 노트는 맨 아래. 같은 폴더 안은 수정일 최신순.
  await sortBtn(page, 'folder').click();
  await expect(sortCell(page, 'folder')).toHaveAttribute('aria-sort', 'ascending');
  const byFolder = await ids(page);
  expect(byFolder.slice(0, 2)).toEqual(['n2', 'n5']);
  expect(byFolder.at(-1)).toBe('n30');
  // 새로 열어도 같은 정렬(서버 값).
  await expect.poll(saved).toEqual({ key: 'folder', dir: 'asc' });
  await page.reload(); await s.show();
  await expect(sortCell(page, 'folder')).toHaveAttribute('aria-sort', 'ascending');
  expect((await ids(page)).slice(0, 2)).toEqual(['n2', 'n5']);
  // 수정일로 돌아가면 기본(내림)이라 서버 값을 지운다.
  await sortBtn(page, 'changed').click();
  await expect(sortCell(page, 'changed')).toHaveAttribute('aria-sort', 'descending');
  await expect.poll(saved).toBeNull();
  expect(s.errors).toEqual([]);
});

test('PC 1280: 너비 손잡이 끌기는 정렬 안 됨', async ({ page }) => {
  const s = await fixture(page, 1280);
  const before = await ids(page);
  for (const key of ['title', 'day']) {
    const g = await head(page).locator(`[data-col-grip="${key}"]`).boundingBox(), y = g.y + g.height / 2, x = g.x + g.width / 2;
    await page.mouse.click(x, y); await page.waitForTimeout(150);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 30, y, { steps: 4 }); await page.mouse.up(); await settle(page);
  }
  expect(await ids(page)).toEqual(before);
  await expect(sortCell(page, 'changed')).toHaveAttribute('aria-sort', 'descending');
  expect(s.server.value?.note_list_sort ?? null).toBeNull();
  await expect(page.locator('#basketView [data-note-detail]')).toBeHidden();
  expect(s.errors).toEqual([]);
});

test('폰 390: 머리 줄 없는 [목록]은 빈 곳 메뉴 정렬로 같은 값, 새로 열어도 같음', async ({ page }) => {
  test.setTimeout(90000);
  const s = await fixture(page, 390);
  const menu = page.locator('#noteDocMenu');
  const openMenu = async () => { await openNoteBlankMenu(page); await expect(menu).toBeVisible(); };
  await openMenu();
  await expect(menu.locator('[data-nl-sort]')).toHaveText(['정렬: 제목', '정렬: 폴더', '정렬: 수정일 ▼', '정렬: 첨부']);
  await menu.locator('[data-nl-sort="title"]').click();
  await expect.poll(async () => (await ids(page)).slice(0, 3)).toEqual(['n1', 'n2', 'n3']);
  expect((await ids(page)).at(-1)).toBe('n30');
  await openMenu();
  await expect(menu.locator('[data-nl-sort="title"]')).toHaveText('정렬: 제목 ▲');
  await menu.locator('[data-nl-sort="title"]').click();
  await expect.poll(async () => (await ids(page))[0]).toBe('n30');
  await expect.poll(() => s.server.value?.note_list_sort ?? null).toEqual({ key: 'title', dir: 'desc' });
  await page.reload(); await s.show();
  expect((await ids(page))[0]).toBe('n30');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(s.errors).toEqual([]);
});

test('[폴더] 보기 빈 곳 메뉴에는 [목록] 정렬 줄이 없다(폴더 보기 정렬은 지금 그대로)', async ({ page }) => {
  const s = await fixture(page, 1280);
  await page.locator('#basketView [data-note-view="folder"]').click();
  await openNoteBlankMenu(page);
  await expect(page.locator('#noteDocMenu')).toBeVisible();
  await expect(page.locator('#noteDocMenu [data-nl-sort]')).toHaveCount(0);
  expect(s.errors).toEqual([]);
});

// ---------- NOTE-폰머리줄(2026-11-28 사용자 시안 '가', docs/design/approved/note-list-phone-head.md) ----------
// 폰(600 미만) [목록]·[폴더] 맨 위 얇은 머리 줄: 왼쪽 '노트 N', 오른쪽 '수정한 날 순 ▾'(정렬 메뉴 = ⋯ 메뉴 정렬과 같은 값·서버 저장)·'칸'(보일 칸).
// 앱 위 줄과 첫 노트 사이 빈 띠(빈 .note-list-head 여백)가 없고, 목록을 내려도 위에 붙는다. PC에는 이 줄이 없다.
const ph = page => page.locator('#basketView [data-nl-ph]');
const phMenu = page => page.locator('#noteDocMenu');
for (const width of [412, 411]) {
  test(`폰 ${width}: [목록] 머리 줄 — 빈 띠 없음·개수·정렬 메뉴(같은 값·서버)·칸·틀 고정`, async ({ page }) => {
    test.setTimeout(90000);
    const s = await fixture(page, width);
    await expect(ph(page)).toBeVisible();
    await expect(ph(page).locator('[data-nl-ph-count]')).toHaveText('노트 30');
    await expect(ph(page).locator('[data-nl-ph-sort]')).toHaveText('수정한 날 순 ▾');
    // 높이·글자는 기준값(--ds-compact-height-sm · --ds-text-meta)이고, 앱 위 줄 → 보기 전환 줄(MENU125b, 이 머리와 같은 줄) → 첫 노트 사이에 빈 띠가 없다.
    const m = await page.evaluate(() => {
      const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;font-size:var(--ds-text-meta);height:var(--ds-compact-height-sm)'; document.body.append(probe);
      const tokens = { font: parseFloat(getComputedStyle(probe).fontSize), h: probe.getBoundingClientRect().height }; probe.remove();
      const head = document.querySelector('[data-nl-ph]').getBoundingClientRect(), line = document.querySelector('#basketView .note-list-head').getBoundingClientRect(), sw = document.querySelector('#basketView .nv-switch[data-nv-group="note"]').getBoundingClientRect(), cs = getComputedStyle(document.querySelector('[data-nl-ph]'));
      const view = document.querySelector('#basketView').getBoundingClientRect(), first = document.querySelector('#basketView [data-nx-recent]:not([hidden]) .ft-box, #basketView [data-note-rows] .nl-cols').getBoundingClientRect();
      return { tokens, font: parseFloat(cs.fontSize), h: head.height, gapTop: line.top - view.top, gapBottom: first.top - line.bottom, lineH: line.height, swH: sw.height, sameLine: head.top >= sw.top && head.bottom <= sw.bottom };
    });
    expect(m.font).toBe(m.tokens.font);
    expect(m.h).toBeLessThanOrEqual(m.tokens.h + 2);
    expect(m.gapTop).toBeLessThanOrEqual(1);
    expect(m.gapBottom).toBeLessThanOrEqual(9); // 둥근 '최근' 칸과는 8px 띄운다(12/29 사용자 요청, note-phone-head-gap.spec)
    // 얇은 머리 줄은 보기 전환 오른쪽 같은 줄, 글자가 다 안 들어가면 바로 아래 줄(겹치지 않고 그 사이 빈 띠 없음).
    expect(m.lineH).toBeLessThanOrEqual(m.sameLine ? m.swH + 2 : m.swH + m.h + 2);
    // 정렬 메뉴: ⋯ 메뉴 '정렬: …'와 같은 칸·같은 값(서버 note_list_sort).
    const sortBtn = ph(page).locator('[data-nl-ph-sort]');
    await sortBtn.click();
    await expect(sortBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(phMenu(page).locator('[data-nl-sort]')).toHaveText(['제목 순', '폴더 순', '✓수정한 날 순 ▼', '첨부 순']);
    await phMenu(page).locator('[data-nl-sort="title"]').click();
    await expect.poll(async () => (await ids(page)).slice(0, 3)).toEqual(['n1', 'n2', 'n3']);
    await expect(sortBtn).toHaveText('제목 순 ▾');
    await expect.poll(() => s.server.value?.note_list_sort ?? null).toEqual({ key: 'title', dir: 'asc' });
    // ⋯ 메뉴 정렬 줄도 같은 값을 보여 준다(상태 주인 하나).
    await openNoteBlankMenu(page);
    await expect(page.locator('#noteDocMenu [data-nl-sort="title"]')).toHaveText('정렬: 제목 ▲');
    await page.keyboard.press('Escape');
    // 칸: PC 머리 줄 칸 고르기와 같은 메뉴·같은 서버 값(note_cols).
    await ph(page).locator('[data-nl-ph-cols]').click();
    await expect(phMenu(page).locator('[data-nl-col-toggle]')).toHaveText(['✓폴더', '✓태그', '✓수정일', '노트 날짜', '✓첨부', '댓글', '글자 수', '공유']);
    await phMenu(page).locator('[data-nl-col-toggle="made"]').click();
    await expect.poll(() => s.server.value?.note_cols ?? null).toContain('made');
    await page.keyboard.press('Escape');
    // 목록을 내려도 머리 줄이 위에 붙어 있다.
    await page.evaluate(() => window.scrollTo(0, 900)); await settle(page);
    const stuck = await ph(page).boundingBox();
    expect(stuck.y).toBeGreaterThanOrEqual(-1);
    expect(stuck.y).toBeLessThan(80);
    // 새로 열어도 같은 정렬 이름.
    await page.reload(); await s.show();
    await expect(ph(page).locator('[data-nl-ph-sort]')).toHaveText('제목 순 ▾');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(s.errors).toEqual([]);
  });
}

// NOTE-머리한줄(2026-11-29 사용자 결정, docs/design/approved/notes-head-one-line.md): 머리 줄 하나 = 왼쪽 '최근 ⌄',
// [목록]만 '· 노트 N'·'수정한 날 순 ▾'·'칸', [폴더] 첫 화면은 오른쪽 끝 '+ 새 폴더'(맨 아래 '+ 새 폴더' 줄은 없음). 폴더 보기 정렬은 ⋯ 메뉴에 그대로.
const phParts = page => page.evaluate(() => {
  const ph = document.querySelector('[data-nl-ph]'), r = ph.getBoundingClientRect();
  const shown = [...ph.querySelectorAll('[data-nl-ph-recent],[data-nl-ph-count],[data-nl-ph-sort],[data-nl-ph-cols],[data-nl-ph-new]')].filter(el => el.getClientRects().length);
  const boxes = shown.map(el => el.getBoundingClientRect());
  return {
    names: shown.map(el => Object.keys(el.dataset).find(k => k.startsWith('nlPh'))),
    oneLine: boxes.every(b => b.top >= r.top - 1 && b.bottom <= r.bottom + 1),
    inside: boxes.every(b => b.left >= r.left - 1 && b.right <= r.right + 1),
    overflow: document.documentElement.scrollWidth - innerWidth,
    headLines: document.querySelectorAll('#basketView [data-note-list] .ft-box-head').length,
  };
});
for (const width of [412, 344]) {
  test(`폰 ${width}: 머리 한 줄 — [목록] 최근·노트 N·정렬·칸 / [폴더] 최근·새 폴더(맨 아래 줄 없음)·폴더 정렬은 ⋯`, async ({ page }) => {
    test.setTimeout(90000);
    const s = await fixture(page, width);
    // [목록]: 네 가지가 한 줄, 가로 넘침 없음, '최근' 상자는 머리 줄 없이 그 아래.
    let p = await phParts(page);
    expect(p.names).toEqual(['nlPhRecent', 'nlPhCount', 'nlPhSort', 'nlPhCols']);
    expect(p.oneLine && p.inside).toBe(true);
    expect(p.overflow).toBeLessThanOrEqual(1);
    expect(p.headLines).toBe(0);
    await expect(ph(page).locator('[data-nl-ph-recent]')).toHaveText('최근');
    await expect(ph(page).locator('[data-nl-ph-count]')).toHaveText('노트 30');
    await expect(page.locator('[data-nx-recent] [data-note-row]')).toHaveCount(5);
    // 최근 접기·펼치기(서버 기억).
    await ph(page).locator('[data-nl-ph-recent]').click();
    await expect(page.locator('[data-nx-recent] [data-note-row]')).toHaveCount(0);
    await expect(ph(page).locator('[data-nl-ph-recent]')).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => s.server.value?.recent_folded ?? null).toEqual(['notes']);
    await ph(page).locator('[data-nl-ph-recent]').click();
    await expect(page.locator('[data-nx-recent] [data-note-row]')).toHaveCount(5);
    // [폴더]: 최근 + 새 폴더만, 같은 한 줄. 노트 N·정렬·칸 없음, 맨 아래 '+ 새 폴더' 없음.
    const h0 = (await ph(page).boundingBox()).height;
    await page.locator('#basketView [data-note-view="folder"]').click(); await settle(page);
    p = await phParts(page);
    expect(p.names).toEqual(['nlPhRecent', 'nlPhNew']);
    expect(p.oneLine && p.inside).toBe(true);
    expect(p.overflow).toBeLessThanOrEqual(1);
    expect(p.headLines).toBe(0);
    expect(Math.abs((await ph(page).boundingBox()).height - h0)).toBeLessThanOrEqual(1);
    await expect(ph(page).locator('[data-nl-ph-new]')).toHaveText('+ 새 폴더');
    await expect(page.locator('#basketView [data-nx-new-top]')).toHaveCount(1);
    await expect(page.locator('#basketView .nx-new-folder')).toHaveCount(0);
    // V91-NM1(사용자 "노트 정렬: 내가 정한 순서로 이것도 없애"): 빈 곳 메뉴에 폴더 보기 정렬 줄이 없다.
    await openNoteBlankMenu(page);
    await expect(page.locator('#noteDocMenu [data-nx-sort]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    // 내려도 머리 줄이 위에 붙는다.
    await page.evaluate(() => window.scrollTo(0, 600)); await settle(page);
    const stuck = await ph(page).boundingBox();
    expect(stuck.y).toBeGreaterThanOrEqual(-1);
    expect(stuck.y).toBeLessThan(80);
    // 다른 보기에는 머리 줄이 없다.
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const v of ['board', 'tag', 'comment', 'highlight', 'calendar']) {
      await noteViewOpen(page, v); await settle(page);
      await expect(ph(page)).toBeHidden();
    }
    expect(s.errors).toEqual([]);
  });
}

test('폰 412: 머리 줄 [+ 새 폴더] = 맨 위 단계에 새 폴더(같은 서버 길)', async ({ page }) => {
  const s = await fixture(page, 412);
  const posted = [];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => {
    if (r.request().method() !== 'POST') return r.fallback();
    const body = r.request().postDataJSON(); posted.push(body);
    const one = Array.isArray(body) ? body[0] : body;
    return r.fulfill({ status: 201, json: [{ id: U(9), workspace_id: 'w', created_at: '2026-11-29T00:00:00Z', color: null, sort_order: 4096, ...one }] });
  });
  await page.locator('#basketView [data-note-view="folder"]').click(); await settle(page);
  await ph(page).locator('[data-nl-ph-new]').click();
  const input = page.locator('input:visible').last();
  await input.fill('가짜 새 폴더');
  await input.press('Enter');
  await expect.poll(() => posted.length).toBe(1);
  const one = Array.isArray(posted[0]) ? posted[0][0] : posted[0];
  expect(one.name).toBe('가짜 새 폴더');
  expect(one.parent_id ?? null).toBeNull();
  expect(s.errors).toEqual([]);
});

test('화면 열 때 머리 줄 구성이 바뀌지 않는다(폰 412 [폴더])', async ({ page }) => {
  await page.addInitScript(() => {
    window.__phLog = [];
    const snap = () => { const ph = document.querySelector('[data-nl-ph]'); if (!ph) return; const k = ph.hidden ? 'hidden' : [...ph.querySelectorAll('button,[data-nl-ph-count]')].filter(el => !el.hidden).map(el => Object.keys(el.dataset).find(x => x.startsWith('nlPh'))).join(','); if (window.__phLog.at(-1) !== k) window.__phLog.push(k); };
    new MutationObserver(snap).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  });
  const s = await fixture(page, 412, { view: 'folder' });
  await expect(ph(page)).toBeVisible();
  await settle(page);
  const log = await page.evaluate(() => window.__phLog.filter(k => k !== 'hidden'));
  expect(log).toEqual(['nlPhHome,nlPhRecent,nlPhNew']);
  expect(s.errors).toEqual([]);
});

test('폰 412: [태그] 보기에는 얇은 머리 줄이 없고, 보기 전환 줄 말고 빈 자리를 먹지 않는다', async ({ page }) => {
  const s = await fixture(page, 412);
  await page.locator('#basketView [data-note-view="tag"]').click(); await settle(page);
  await expect(ph(page)).toBeHidden();
  const h = await page.evaluate(() => document.querySelector('.note-list-head').getBoundingClientRect().height + parseFloat(getComputedStyle(document.querySelector('.note-list-head')).marginTop) + parseFloat(getComputedStyle(document.querySelector('.note-list-head')).marginBottom));
  const sw = await page.locator('#basketView .nv-switch:visible').boundingBox();
  expect(h).toBeLessThanOrEqual(sw.height + 8); // MENU125b: 보기 전환이 이 줄에 있다(첫 상자와 8px)
  expect(s.errors).toEqual([]);
});

test('PC 1280: 폰 머리 줄은 없다(표 머리 줄만)', async ({ page }) => {
  const s = await fixture(page, 1280);
  await expect(ph(page)).toBeHidden();
  await expect(head(page)).toBeVisible();
  expect(s.errors).toEqual([]);
});

// UI-줄점세로(사용자 시안 '나'): 줄 끝 ⋯는 네모 테두리·배경 없는 회색 세로 점. 칸 폭은 좁고(제목이 더 길게), 누르는 범위는 손가락 크기(44px) 그대로.
// LIST-DRAG(요청 3658 ④, C11): 줄 ⋯는 손가락 기기에만 그린다 — 손가락 폰으로 본다.
test.describe('폰 손가락', () => {
  test.use({ hasTouch: true, isMobile: true });
test('폰 412: 노트 줄 ⋯ = 테두리·배경 없는 세로 점, 폭 32, 누르는 범위 44', async ({ page }) => {
  const s = await fixture(page, 412);
  const more = rowsBox(page).locator('[data-note-row-more]').first();
  const m = await more.evaluate(el => {
    const cs = getComputedStyle(el), dots = el.querySelector('.more-dots'), dcs = getComputedStyle(dots), after = getComputedStyle(el, '::after'), r = el.getBoundingClientRect();
    const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;font-size:var(--ds-text-read)'; document.body.append(probe);
    const read = parseFloat(getComputedStyle(probe).fontSize); probe.remove();
    return { border: cs.borderTopWidth, bg: cs.backgroundColor, w: r.width, h: r.height, afterW: parseFloat(after.width), transform: dcs.transform, font: parseFloat(dcs.fontSize), read, label: el.getAttribute('aria-label') };
  });
  expect(m.border).toBe('0px');
  expect(m.bg).toBe('rgba(0, 0, 0, 0)');
  expect(m.w).toBeLessThanOrEqual(32.5);
  expect(m.h).toBeGreaterThanOrEqual(44);
  expect(m.afterW).toBeGreaterThanOrEqual(44);
  expect(m.transform).toBe('matrix(0, 1, -1, 0, 0, 0)'); // 90도 = 세로 점
  expect(m.font).toBe(m.read);
  expect(m.label).toMatch(/ 메뉴$/);
  // 제목은 ⋯ 바로 왼쪽까지 쓴다(오른쪽 빈칸이 36px 이하).
  const gap = await rowsBox(page).locator('.nl-cols').first().evaluate(row => row.getBoundingClientRect().right - parseFloat(getComputedStyle(row.querySelector('.basket-row')).paddingRight) - row.querySelector('.basket-title').getBoundingClientRect().left > 0);
  expect(gap).toBe(true);
  expect(s.errors).toEqual([]);
});});


// 요청 3979(C11): 폴더 줄 ⋯는 좁은 화면 손가락 기기에만 있다(마우스 기기·넓은 화면은 ⋯ 없이 우클릭) — 손가락 폰으로 본다.
test.describe('폰 412 손가락', () => {
  test.use({ hasTouch: true, isMobile: true });
test('폰 412: 폴더 줄 ⋯(공용 .ft-dots)도 세로 점이고 머리·도구 줄 ⋯는 가로 점 그대로', async ({ page }) => {
  const s = await fixture(page, 412);
  await page.locator('#basketView [data-note-view="folder"]').click(); await settle(page);
  const folderDots = page.locator('#basketView [data-nx-folder-more]').first();
  await expect(folderDots).toBeVisible();
  expect(await folderDots.locator('.more-dots').evaluate(el => getComputedStyle(el).transform)).toBe('matrix(0, 1, -1, 0, 0, 0)');
  expect(await folderDots.evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(28.5);
  // V91-NM1: 맨 위 줄 단추 상자의 화면 ⋯는 없다.
  await expect(page.locator('[data-note-folder-more]')).toHaveCount(0);
  expect(s.errors).toEqual([]);
});
});

// ---------- ② 보일 칸(결정 ⑦가 메뉴 이름 '보일 칸', ⑤가 칸 차례 고정). 서버 view_prefs.note_cols ----------
const colsMenu = page => page.locator('#noteDocMenu');
const openCols = async page => { await head(page).locator('[data-nl-cols-menu]').click(); await expect(colsMenu(page)).toBeVisible(); await expect(colsMenu(page)).toHaveAttribute('aria-label', '보일 칸'); };
const headNames = page => head(page).locator('[role="columnheader"]').evaluateAll(els => els.map(e => e.dataset.nlCol));

test('PC 1280: 칸을 켜면 머리·줄에 칸이 생기고 끄면 사라짐, 새로 열어도 같음(서버)', async ({ page }) => {
  test.setTimeout(90000);
  const s = await fixture(page, 1280);
  const saved = () => s.server.value?.note_cols ?? null;
  expect(await headNames(page)).toEqual(['title', 'folder', 'tags', 'day', 'clip']);
  await openCols(page);
  await expect(colsMenu(page).locator('[data-nl-col-toggle]')).toHaveText(['✓폴더', '✓태그', '✓수정일', '노트 날짜', '✓첨부', '댓글', '글자 수', '공유']);
  // 제목은 끌 수 없다(목록에 없음).
  await expect(colsMenu(page).locator('[data-nl-col-toggle="title"]')).toHaveCount(0);
  // 노트 날짜·글자 수 켜기(메뉴는 열린 채) → 칸 차례는 고정(제목 | 폴더 | 태그 | 수정일 | 노트 날짜 | 첨부 | 글자 수).
  await colsMenu(page).locator('[data-nl-col-toggle="made"]').click();
  await expect(colsMenu(page)).toBeVisible();
  await expect(colsMenu(page).locator('[data-nl-col-toggle="made"]')).toHaveAttribute('aria-checked', 'true');
  await colsMenu(page).locator('[data-nl-col-toggle="chars"]').click();
  // 폴더 끄기.
  await colsMenu(page).locator('[data-nl-col-toggle="folder"]').click();
  expect(await headNames(page)).toEqual(['title', 'tags', 'day', 'made', 'clip', 'chars']);
  await expect(rowsBox(page).locator('[data-nx-note="n1"] [data-nl-cell]')).toHaveCount(5);
  await expect(rowsBox(page).locator('[data-nl-cell="folder"]')).toHaveCount(0);
  await expect(rowsBox(page).locator('[data-nx-note="n1"] [data-nl-cell="chars"]')).toHaveText(String([...'가짜 노트 1 본문 #준비 #회의 #가짜 #넷째'].length));
  await expect(rowsBox(page).locator('[data-nx-note="n1"] [data-nl-cell="made"]')).toHaveText('11.20');
  // 머리 칸과 줄 칸 자리가 맞는다(그리드 하나).
  const hx = (await headCell(page, 'chars').boundingBox()), cx = await rowsBox(page).locator('[data-nx-note="n1"] [data-nl-cell="chars"]').boundingBox();
  expect(Math.abs(hx.x + hx.width - (cx.x + cx.width))).toBeLessThan(3);
  await expect.poll(saved).toEqual(['tags', 'day', 'made', 'clip', 'chars']);
  await page.keyboard.press('Escape');
  // 새로 열어도 같은 칸.
  await page.reload(); await s.show();
  expect(await headNames(page)).toEqual(['title', 'tags', 'day', 'made', 'clip', 'chars']);
  // [기본으로] = 서버 값 지움, 기본 넷.
  await openCols(page);
  await colsMenu(page).locator('[data-nl-cols-reset]').click();
  await expect.poll(saved).toBeNull();
  expect(await headNames(page)).toEqual(['title', 'folder', 'tags', 'day', 'clip']);
  // 노트 날짜 칸 머리를 누르면 노트 날짜 정렬(①-2와 같은 정렬 값).
  await openCols(page); await colsMenu(page).locator('[data-nl-col-toggle="made"]').click(); await page.keyboard.press('Escape');
  await sortBtn(page, 'created').click();
  await expect(sortCell(page, 'created')).toHaveAttribute('aria-sort', 'descending');
  await expect.poll(() => s.server.value?.note_list_sort ?? null).toEqual({ key: 'created', dir: 'desc' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(s.errors).toEqual([]);
});

test('제목만 남겨도(모두 끄기) 줄이 그려지고, 폰 390도 ⋯ [보일 칸…]으로 같은 값', async ({ page }) => {
  test.setTimeout(90000);
  const s = await fixture(page, 390, { prefs: { note_cols: ['day'] } });
  // 폰: 아래 작은 줄에 켠 칸(수정일)만.
  const one = rowsBox(page).locator('[data-nx-note="n1"]');
  await expect(one.locator('[data-nl-cell]')).toHaveCount(1);
  await expect(one.locator('[data-nl-cell="day"]')).toBeVisible();
  await openNoteBlankMenu(page);
  await colsMenu(page).locator('[data-nl-cols-open]').click();
  await expect(colsMenu(page)).toHaveAttribute('aria-label', '보일 칸');
  await colsMenu(page).locator('[data-nl-col-toggle="day"]').click();
  await expect.poll(() => s.server.value?.note_cols ?? null).toEqual([]);
  await expect(one.locator('[data-nl-cell]')).toHaveCount(0);
  await expect(one.locator('.basket-title-text')).toHaveText('가짜 노트 1');
  expect(s.errors).toEqual([]);
});

test('PC 1280: 잠긴 노트는 메모·글자 수·공유 칸이 빈칸', async ({ page }) => {
  const s = await fixture(page, 1280, { locked: true, prefs: { note_cols: ['folder', 'tags', 'day', 'clip', 'memo', 'chars', 'pub'] } });
  const lockedRow = rowsBox(page).locator('[data-nx-note="n1"]'), open = rowsBox(page).locator('[data-nx-note="n2"]');
  await expect(lockedRow.locator('.basket-title-text')).toHaveText('잠김');
  for (const key of ['memo', 'chars', 'pub', 'tags']) await expect(lockedRow.locator(`[data-nl-cell="${key}"]`)).toBeEmpty();
  // 잠기지 않은 노트는 글자 수가 보인다.
  await expect(open.locator('[data-nl-cell="chars"]')).not.toBeEmpty();
  expect(s.errors).toEqual([]);
});

// ---------- ③ 태그 칸(칸 너비 기준 +N, 결정 ⑥가 태그 누르기 = 노트 열기) ----------
const tagsOf = row => row.locator('[data-nl-cell="tags"]').evaluate(el => ({ shown: [...el.querySelectorAll('.nl-tag')].filter(t => !t.hidden).length, more: el.querySelector('.nl-more')?.hidden ? '' : el.querySelector('.nl-more')?.textContent || '' }));

test('PC 1280: 태그 4개 노트 — 칸 너비를 줄이면 보이는 태그가 줄고 +N이 늘어남', async ({ page }) => {
  const s = await fixture(page, 1280, { prefs: { col_widths: { notes: { tags: 400 } } } });
  const row = rowsBox(page).locator('[data-nx-note="n1"]');
  await expect.poll(() => tagsOf(row)).toEqual({ shown: 4, more: '' });
  // 글자로는 모든 태그('태그: #준비 #회의 …', 지금 [태그] 칸 글자와 같은 꼴).
  await expect(row.locator('[data-nx-tags]')).toHaveText('태그: #준비 #회의 #가짜 #넷째');
  // 금을 끌어 칸을 줄이면(서버 저장) 보이는 태그가 줄고 +N.
  const grip = head(page).locator('[data-col-grip="tags"]');
  const g = await grip.boundingBox(), y = g.y + g.height / 2, x = g.x + g.width / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 150, y, { steps: 5 }); await page.mouse.move(x - 300, y, { steps: 5 }); await page.mouse.up(); await settle(page);
  await expect.poll(async () => (await tagsOf(row)).shown).toBeLessThan(4);
  const narrow = await tagsOf(row);
  expect(narrow.shown).toBeGreaterThanOrEqual(1);
  expect(narrow.more).toBe(`+${4 - narrow.shown}`);
  await expect(row.locator('.nl-more')).toHaveAttribute('aria-label', `외 ${4 - narrow.shown}개`);
  // 칸 안에 넘치지 않는다.
  expect(await row.locator('[data-nl-cell="tags"]').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  // 태그를 누르면 줄 누르기와 같다(노트 열기).
  await row.locator('.nl-tag').first().click();
  await expect(page.locator('#basketView [data-note-detail]')).toBeVisible();
  expect(s.errors).toEqual([]);
});

test('PC 1280: 태그 칸 끄면 줄에 #태그 0개', async ({ page }) => {
  const s = await fixture(page, 1280, { prefs: { note_cols: ['folder', 'day'] } });
  await expect(rowsBox(page).locator('[data-nx-note="n1"]')).toBeVisible();
  await expect(rowsBox(page).locator('.nl-cols [data-nx-tags], .nl-cols .nl-tag')).toHaveCount(0);
  expect(await rowsBox(page).locator('[data-nx-note="n1"] .note-row').innerText()).not.toContain('#');
  expect(s.errors).toEqual([]);
});

test('폰 390: 태그는 앞 두 개 + N(아래 작은 줄)', async ({ page }) => {
  const s = await fixture(page, 390);
  await expect.poll(() => tagsOf(rowsBox(page).locator('[data-nx-note="n1"]'))).toEqual({ shown: 2, more: '+2' });
  expect(s.errors).toEqual([]);
});

// NOTE-목록머리겹침(사용자 11/27 PC 캡처 "수정일 쪽 뭔가 겹쳐 있네" · "⋯ 이 아니라 보이기 눈동자"): 머리 칸마다 글자·▲▼·너비 금이 서로 다른 자리를 차지한다.
// 원인(사실): 오른쪽 맞춤 칸(수정일)의 글자·화살표가 칸 오른쪽 끝에 붙는데 너비 금(.col-grip, 24px)이 칸 안쪽 4px 지점에 걸려 화살표 위에 놓이고
// 그 손잡이가 오른쪽 '첨부' 칸 쪽으로 12px 넘쳐 있었다. 금은 칸 사이 틈 한가운데로 옮기고 글자·화살표는 자기 칸 안에만 둔다.
const headParts = (page) => head(page).evaluate(h => {
  const r = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right }; };
  const out = {};
  for (const c of h.querySelectorAll('[data-nl-col]')) {
    const btn = c.querySelector('.hs-btn'), grip = c.querySelector('.col-grip');
    const gr = grip ? r(grip) : null, mid = gr ? (gr.l + gr.r) / 2 : null;
    out[c.dataset.nlCol] = { cell: r(c), btn: btn ? r(btn) : null, line: mid === null ? null : { l: mid - 1, r: mid + 1 } };
  }
  return out;
});
const hit = (a, b) => !!a && !!b && a.l < b.r && b.l < a.r;
for (const width of [1100, 1400, 1750]) test(`PC ${width}: 수정일·첨부 머리 칸의 글자·화살표·금이 서로 겹치지 않음(기본 폭과 가장 좁힌 폭)`, async ({ page }) => {
  const s = await fixture(page, width);
  const check = async when => {
    const p = await headParts(page), cells = Object.values(p).map(v => v.cell), why = `${width} ${when}`;
    // 칸 범위는 서로 겹치지 않는다.
    for (let i = 1; i < cells.length; i++) expect(cells[i - 1].r, `${why}: 칸 ${i - 1}·${i}`).toBeLessThanOrEqual(cells[i].l + 0.5);
    // 글자·화살표(단추)는 자기 칸 안, 너비 금(가운데 선)은 어느 단추 위에도 놓이지 않는다.
    for (const [key, v] of Object.entries(p)) {
      if (v.btn) { expect(v.btn.l, `${why}: ${key} 단추 왼쪽`).toBeGreaterThanOrEqual(v.cell.l - 0.5); expect(v.btn.r, `${why}: ${key} 단추 오른쪽`).toBeLessThanOrEqual(v.cell.r + 0.5); }
      for (const [k2, w] of Object.entries(p)) expect(hit(v.line, w.btn), `${why}: ${key} 금이 ${k2} 글자 위`).toBe(false);
    }
    // 수정일 값(줄)도 머리 칸과 같은 오른쪽 끝, 첨부 칸 범위를 넘지 않는다.
    const day = await rowsBox(page).locator('.nl-cols [data-nl-cell="day"]').first().evaluate(e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right }; });
    expect(Math.abs(day.r - p.day.cell.r), `${why}: 값·머리 오른쪽 끝`).toBeLessThan(1);
    expect(day.r, `${why}: 값이 첨부 칸 안으로`).toBeLessThanOrEqual(p.clip.cell.l + 0.5);
  };
  await check('기본');
  const grip = head(page).locator('[data-col-grip="day"]');
  await grip.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await settle(page);
  expect((await headCell(page, 'day').boundingBox()).width).toBeLessThan(48);
  await check('좁힘');
  expect(s.errors).toEqual([]);
});

test('PC: 보일 칸 진입 단추는 ⋯가 아니라 눈 아이콘이고 누르면 칸 고르기 메뉴가 열림', async ({ page }) => {
  const s = await fixture(page, 1280);
  const btn = head(page).locator('[data-nl-cols-menu]');
  await expect(btn).toBeVisible();
  await expect(btn.locator('svg.ui-ico-svg')).toHaveCount(1);
  await expect(btn.locator('.more-dots')).toHaveCount(0);
  await expect(btn).toHaveAttribute('aria-label', '보일 칸');
  const box = await btn.boundingBox();
  expect(box.width).toBeLessThanOrEqual(34); expect(box.height).toBeLessThanOrEqual(34);
  await btn.click();
  const menu = page.locator('#noteDocMenu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-nl-col-toggle]')).toHaveCount(8);
  await expect(menu.locator('[data-nl-cols-reset]')).toHaveText('기본으로');
  expect(s.errors).toEqual([]);
});

// LIST-정렬꺾쇠(사용자 결정 11/28 PC 노트 [목록] 캡처 "아래 세모가 좀 삐뚤어져 있고 조악해" → 시안 A 'a 좋다', docs/design/approved/list-sort-chevron.md):
// 정렬 표시 = 칸 이름 오른쪽 작은 선 꺾쇠 SVG(내림 ⌄·오름 ⌃), 칸 이름과 세로 가운데, 정렬 칸만 진한 글자. 칸 사이 너비 금은 평소 안 보이고 머리 줄에 올리거나 키보드 초점일 때만.
for (const width of [1280, 884]) test(`LIST-정렬꺾쇠 노트 ${width}: 꺾쇠 SVG·세로 가운데·방향 바뀜·정렬 칸만 진함, 금은 올릴 때·초점 때만`, async ({ page }) => {
  const { expectSortMark, gripOpacities } = await import('./helpers/sort-mark.mjs');
  const s = await fixture(page, width);
  await expectSortMark(head(page), { key: 'changed', dir: 'desc', why: '처음' });
  await sortBtn(page, 'title').click();
  await expect(sortCell(page, 'title')).toHaveAttribute('aria-sort', 'ascending');
  await expectSortMark(head(page), { key: 'title', dir: 'asc', why: '제목 오름' });
  await sortBtn(page, 'title').click();
  await expect(sortCell(page, 'title')).toHaveAttribute('aria-sort', 'descending');
  await expectSortMark(head(page), { key: 'title', dir: 'desc', why: '제목 내림' });
  // 금: 마우스를 목록 줄 위로 → 안 보임, 머리 줄 위로 → 보임. 자리·폭은 그대로.
  const before = await head(page).locator('.col-grip').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().left)));
  const row = await rowsBox(page).locator('.nl-cols').nth(5).boundingBox();
  await page.mouse.move(row.x + row.width / 2, row.y + row.height / 2);
  await expect.poll(() => gripOpacities(head(page))).toEqual(before.map(() => 0));
  const hb = await head(page).boundingBox();
  await page.mouse.move(hb.x + hb.width / 3, hb.y + hb.height / 2);
  await expect.poll(() => gripOpacities(head(page))).toEqual(before.map(() => 1));
  expect(await head(page).locator('.col-grip').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().left)))).toEqual(before);
  // 키보드: 정렬 단추에서 Tab → 금에 초점 → 금이 보이고 → 화살표로 폭 조절 그대로.
  await page.mouse.move(row.x + row.width / 2, row.y + row.height / 2);
  await expect.poll(() => gripOpacities(head(page))).toEqual(before.map(() => 0));
  await sortBtn(page, 'folder').focus();
  await page.keyboard.press('Tab');
  await expect(head(page).locator('[data-col-grip="folder"]')).toBeFocused();
  await expect.poll(() => gripOpacities(head(page))).toEqual(before.map(() => 1));
  const w0 = (await headCell(page, 'folder').boundingBox()).width;
  await page.keyboard.press('ArrowRight'); await settle(page);
  expect((await headCell(page, 'folder').boundingBox()).width).toBeGreaterThan(w0 + 4);
  // 초점이 머리 줄 밖으로 나가면 다시 안 보임.
  await page.locator('#basketView [data-note-view="list"]').focus();
  await expect.poll(() => gripOpacities(head(page))).toEqual(before.map(() => 0));
  expect(s.errors).toEqual([]);
});

test('LIST-정렬꺾쇠 노트 큰 글자(화면 130%): 꺾쇠가 칸 이름과 세로 가운데', async ({ page }) => {
  const { expectSortMark } = await import('./helpers/sort-mark.mjs');
  const s = await fixture(page, 1280);
  await page.evaluate(() => { document.documentElement.style.zoom = '1.3'; });
  await settle(page);
  await expectSortMark(head(page), { key: 'changed', dir: 'desc', why: '큰 글자' });
  expect(s.errors).toEqual([]);
});

test('LIST-정렬꺾쇠 노트 폰 412: 머리 줄 없음(아래 작은 줄), ▼▲ 글자 기호도 없음', async ({ page }) => {
  const s = await fixture(page, 412);
  await expect(head(page)).toBeHidden();
  expect(await rowsBox(page).evaluate(el => /[▼▲]/.test(el.innerText))).toBe(false);
  expect(s.errors).toEqual([]);
});

test.describe('LIST-정렬꺾쇠 노트 터치 폴드 884', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('터치 화면은 금이 지금처럼 늘 보임', async ({ page }) => {
    const { gripOpacities } = await import('./helpers/sort-mark.mjs');
    const s = await fixture(page, 884);
    const ops = await gripOpacities(head(page));
    expect(ops.length).toBeGreaterThan(0);
    expect(ops.every(v => v === 1)).toBe(true);
    expect(s.errors).toEqual([]);
  });
});

// NOTE-제목칸폭(사용자 12/04 "제목 폭이 여기서 더 안늘어남. 노트."): 제목 칸 끝 금을 끌면 정한 폭 그대로 넓어지고(폴더·태그 칸과 남는 자리를 나눠 갖지 않음),
// 오른쪽 칸이 줄어들 수 있는 최소 폭을 남긴 곳(상한)에서 멈추며, 하한(40px)까지 좁힐 수 있고, 서버에 저장돼 새로고침해도 유지된다.
// 원인(사실): 제목 칸이 minmax(최소, 저장폭)이라 저장폭이 '고정 폭'이 아니라 '상한'이어서, 남는 자리를 폴더·태그 칸이 함께 가져가 정한 폭보다 좁게 그려졌다(35% 밑으로는 좁힐 수도 없었다).
// 이름·내용은 모두 가짜.
const dragGrip = async (page, key, dx) => {
  const g = await head(page).locator(`[data-col-grip="${key}"]`).boundingBox(), y = g.y + g.height / 2, x = g.x + g.width / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 5 }); await page.mouse.move(x + dx, y, { steps: 5 }); await page.mouse.up(); await settle(page);
};
const widthOf = async (page, key) => (await headCell(page, key).boundingBox()).width;
test('PC 1280: 제목 칸 금을 끌면 그만큼 넓어지고 줄·다른 칸·저장이 맞는다', async ({ page }) => {
  const s = await fixture(page, 1280);
  const stored = () => s.server.value?.col_widths?.notes ?? null;
  const t0 = await widthOf(page, 'title'), f0 = await widthOf(page, 'folder');
  await dragGrip(page, 'title', 60);
  expect(Math.abs((await widthOf(page, 'title')) - (t0 + 60))).toBeLessThan(3);
  // 줄의 제목 칸도 같은 폭(머리와 줄이 같은 칸), 폴더 칸은 그대로 읽을 수 있는 폭(최소 48px 이상)
  expect(Math.abs((await rowsBox(page).locator('[data-nx-note="n1"] .basket-title').boundingBox()).width - (t0 + 60))).toBeLessThan(3);
  expect(await widthOf(page, 'folder')).toBeGreaterThanOrEqual(47);
  expect(await widthOf(page, 'folder')).toBeLessThanOrEqual(f0 + 1);
  await expect.poll(() => Math.abs((stored()?.title ?? 0) - (t0 + 60))).toBeLessThan(3);
  const saved = stored().title;
  await page.reload(); await s.show();
  await expect.poll(async () => Math.abs((await widthOf(page, 'title')) - saved)).toBeLessThan(3);
  // 칸 금을 끌어도 노트가 열리지 않고 날짜 칸은 줄마다 같은 x
  await expect(page.locator('#basketView [data-note-detail]')).toBeHidden();
  const xs = await rowsBox(page).locator('.nl-cols [data-nl-cell="day"]').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().right)));
  expect(new Set(xs).size).toBe(1);
  expect(s.errors).toEqual([]);
});
test('PC 1280: 제목 칸은 상한(오른쪽 칸 최소 폭을 남긴 곳)에서 멈추고, 하한까지 좁힐 수 있고, 정한 폭은 35%보다 좁아도 그대로다', async ({ page }) => {
  const s = await fixture(page, 1280);
  const box = await rowsBox(page).boundingBox();
  await dragGrip(page, 'title', 1500); // 화면보다 훨씬 오른쪽까지
  const wide = await widthOf(page, 'title'), headBox = await head(page).boundingBox();
  const lastRight = (await head(page).locator('[role="columnheader"]').last().boundingBox());
  // 가로로 넘치지 않는다(마지막 칸이 머리 줄 안) · 오른쪽 칸 글자가 남는다
  expect(lastRight.x + lastRight.width).toBeLessThanOrEqual(headBox.x + headBox.width + 1);
  expect(wide).toBeGreaterThan(box.width * 0.35);
  expect(await widthOf(page, 'folder')).toBeGreaterThanOrEqual(47);
  await expect(rowsBox(page).locator('[data-nx-note="n1"] .nl-day')).toBeVisible();
  // 다시 좁히기: 화면 폭의 35%보다 좁게도 정한 대로(하한 40px)
  const narrow = Math.round(box.width * 0.2);
  const g = await head(page).locator('[data-col-grip="title"]').boundingBox();
  await dragGrip(page, 'title', narrow - (await widthOf(page, 'title')));
  expect(Math.abs((await widthOf(page, 'title')) - narrow)).toBeLessThan(4);
  expect(g).not.toBeNull();
  expect(s.errors).toEqual([]);
});

// ---------- NOTECOLS(요청 #4527): 보일 칸 해제가 안 되거나 저절로 다시 켜짐 · 제목 칸이 '일정 구간'에서 멈춤 ----------
// 원인: 칸을 켜고 끌 때마다 목록(머리 줄의 눈 단추 포함)을 다시 그리는데, 열린 메뉴는 옛 눈 단추를 기준으로 붙들고 있어서
// 다음 보이는 화면 움직임(폰 주소창·확대)에 '기준 사라짐'으로 메뉴가 닫혔다 — 그다음 누름은 메뉴 대신 아래 목록에 떨어졌다.
// 폰 주소창이 나오고 들어가거나 화면 확대가 바뀌면 보이는 화면(visualViewport)만 움직인다 — 창 스크롤·창 크기 바뀜(바깥 닫기 규칙 C8 ③)과 다르다.
const nudge = page => page.evaluate(() => { window.visualViewport.dispatchEvent(new Event('resize')); window.visualViewport.dispatchEvent(new Event('scroll')); });
for (const [width, view] of [[412, 'list'], [884, 'list'], [884, 'folder'], [1280, 'folder'], [1280, 'list']]) {
  test(`${width} [${view === 'list' ? '목록' : '폴더'}]: 선택 칸을 하나씩 모두 끄면 메뉴가 열린 채 모두 꺼지고, 새로 열어도 다시 켜지지 않음`, async ({ page }) => {
    test.setTimeout(90000);
    const s = await fixture(page, width, { view });
    const opener = page.locator('#basketView [data-nl-cols-menu], #basketView [data-nl-ph-cols]').filter({ visible: true });
    await expect(opener).toHaveCount(1);
    await opener.click();
    await expect(colsMenu(page)).toHaveAttribute('aria-label', '보일 칸');
    for (const key of ['folder', 'tags', 'day', 'clip']) {
      const item = colsMenu(page).locator(`[data-nl-col-toggle="${key}"]`);
      await expect(item).toHaveAttribute('aria-checked', 'true');
      await item.click();
      await expect(item).toHaveAttribute('aria-checked', 'false');
      // 보이는 화면이 움직여도(폰 주소창·확대) 메뉴는 열린 채(다음 칸을 이어서 끌 수 있다), 지금 보이는 눈 단추가 '열림'.
      await nudge(page); await settle(page); await settle(page);
      await expect(colsMenu(page)).toBeVisible();
      await expect(page.locator('#basketView [data-nl-cols-menu], #basketView [data-nl-ph-cols]').filter({ visible: true })).toHaveAttribute('aria-expanded', 'true');
      await expect(rowsBox(page).locator(`[data-nl-cell="${key}"]`)).toHaveCount(0);
    }
    await expect.poll(() => s.server.value?.note_cols ?? null).toEqual([]);
    await page.keyboard.press('Escape');
    await page.reload(); await s.show();
    await expect(rowsBox(page).locator('[data-nx-note="n1"] [data-nl-cell]')).toHaveCount(0);
    await page.locator('#basketView [data-nl-cols-menu], #basketView [data-nl-ph-cols]').filter({ visible: true }).click();
    await expect(colsMenu(page).locator('[data-nl-col-toggle][aria-checked="true"]')).toHaveCount(0);
    expect(s.errors).toEqual([]);
  });
}
for (const [width, view] of [[884, 'folder'], [884, 'list'], [1280, 'list']]) {
  test(`${width} [${view === 'list' ? '목록' : '폴더'}]: 제목 칸은 다른 칸이 최소 폭(글 칸 48 = 글 4자)만 남을 때까지 넓어진다`, async ({ page }) => {
    const s = await fixture(page, width, { view });
    const g = await head(page).locator('[data-col-grip="title"]').boundingBox(), y = g.y + g.height / 2;
    await page.mouse.move(g.x + g.width / 2, y); await page.mouse.down();
    for (let i = 1; i <= 25; i++) await page.mouse.move(g.x + g.width / 2 + i * 40, y);
    await page.mouse.up(); await settle(page);
    const m = await head(page).evaluate(h => { const cs = getComputedStyle(h), w = k => h.querySelector(`[data-nl-col="${k}"]`).getBoundingClientRect().width;
      return { inner: h.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), gap: parseFloat(cs.columnGap), title: w('title'), folder: w('folder'), tags: w('tags'), day: w('day'), clip: w('clip') }; });
    expect(Math.round(m.folder)).toBe(48);
    expect(Math.round(m.tags)).toBe(48);
    // 제목 = 머리 줄 안쪽 폭 - 다른 칸 최소 폭 - 칸 틈(끝까지 넓힘).
    expect(Math.abs(m.title - (m.inner - m.folder - m.tags - m.day - m.clip - 4 * m.gap))).toBeLessThan(2);
    // 줄 제목 칸도 같은 폭(머리와 줄이 같은 그리드).
    expect(Math.abs((await rowsBox(page).locator('[data-nx-note="n1"] .basket-title').boundingBox()).width - m.title)).toBeLessThan(2);
    await expect.poll(() => s.server.value?.col_widths?.notes ?? null).not.toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(s.errors).toEqual([]);
  });
}
