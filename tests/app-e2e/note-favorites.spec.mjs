import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { openNoteRowMenu } from './helpers/note-row-menu.mjs';
import { closeNote } from './helpers/note-close.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';

// NOTE-즐겨찾기(요청 5544번): 노트 탭을 열면 여러 폴더에서 즐겨찾기한 노트가 맨 먼저 보인다(최근은 눌러서). 고정은 폴더 안 맨 위 그대로.
// 저장은 노트 metadata.favorite_at 하나. 노트·폴더 이름은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = U(1), B = U(2), SHOTS = process.env.NOTE_FAV_SHOTS || '';
const FAV = '2025-10-20T00:00:00.000Z', FAV2 = '2025-10-21T00:00:00.000Z'; // 시험 화면의 시계보다 앞
const SIZES = [1280, 690, 412];
const phone = width => width < 600;

async function fixture(page, width, { fav = true, folders = true, go = true, prefs = null } = {}) {
  const saved = prefs ? await installViewPrefsServer(page, prefs) : null;
  await page.setViewportSize({ width, height: 900 });
  const errors = [], writes = [], gate = { fail: false, slow: 0 };
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const row = (id, title, day, metadata = {}) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: day, created_at: day, updated_at: day, archived_at: null, ai_export_allowed: true, attachments: [], metadata });
  const inA = folders ? { folder_id: A, folder: '가상 회의' } : {}, inB = folders ? { folder_id: B, folder: '가상 자료' } : {};
  const rows = [
    row('n1', '새로 고친 노트', '2026-10-16T01:00:00Z', { ...inA }),
    row('n2', '회의 준비물', '2026-10-10T01:00:00Z', { ...inA, ...(fav ? { favorite_at: FAV } : {}) }),
    row('n3', '자주 보는 표', '2026-10-05T01:00:00Z', { ...inB, ...(fav ? { favorite_at: FAV2 } : {}) }),
    row('n4', '폴더 밖 노트', '2026-10-01T01:00:00Z'),
  ];
  const tree = folders ? [[A, '가상 회의'], [B, '가상 자료']].map(([id, name], i) => ({ id, workspace_id: 'w', parent_id: null, name, sort_order: 1024 * (i + 1), created_at: '2026-10-01T00:00:00Z' })) : [];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const at = key => { const want = q.get(`metadata->>${key}`); return x => want === null || (want === 'is.null' ? x.metadata[key] == null : 'eq.' + x.metadata[key] === want); };
    const pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id')) && at('pinned_at')(x) && at('favorite_at')(x);
    if (req.method() === 'GET') return r.fulfill({ json: q.get('metadata') ? [] : rows.filter(pick).slice(Number(q.get('offset') || 0)).map(x => structuredClone(x)) });
    if (req.method() !== 'PATCH') return r.fulfill({ status: 500, json: {} });
    const body = req.postDataJSON(), fail = gate.fail; if (gate.slow) await new Promise(res => setTimeout(res, gate.slow));
    if (fail) return r.fulfill({ status: 403, json: { message: 'denied' } });
    const hit = rows.filter(pick); writes.push({ id: q.get('id'), query: Object.fromEntries(q), body }); for (const x of hit) Object.assign(x, body);
    return r.fulfill({ json: hit.map(x => structuredClone(x)) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(tree) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  if (go) await openNotes(page);
  return { rows, writes, errors, gate, saved };
}
async function openNotes(page) {
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 4');
}
// 첫 화면 목록: 폰 = 맨 위 상자, PC·폴드 = 오른쪽 칸.
const box = width => phone(width) ? '[data-nx-recent]' : '#noteRows';
const titles = (page, width) => page.locator(`${box(width)} [data-note-row] .basket-title-text`).allTextContents();
const tab = (page, width, id) => page.locator(phone(width) ? `[data-nl-ph-home="${id}"]` : `[data-nx-tree] [data-nx-open="${id}"]`);
const press = (width, l) => width < 761 ? l.tap() : l.click();
async function expectAt(page, width, id) {
  if (phone(width)) await expect(tab(page, width, id)).toHaveAttribute('aria-pressed', 'true');
  else await expect(page.locator(`[data-nx-tree] [data-nx-${id}-item]`)).toHaveClass(/ft-current/);
}
const inMenu = page => page.locator('#noteDocMenu [data-note-favorite]');
const shot = (page, name) => SHOTS ? page.screenshot({ path: `${SHOTS}/note-fav-${name}.png` }) : null;

for (const width of SIZES) test(`첫 화면 ${width}: 즐겨찾기가 먼저(새로 넣은 것이 위, 폴더 이름), 최근은 누르면`, async ({ page }) => {
  const f = await fixture(page, width, { go: false });
  // 첫 그림부터 최종 모양: 목록이 나타난 순간들을 모두 모아 '최근' 순서가 한 번도 보이지 않았는지 본다.
  await page.evaluate(sel => { window.__seen = []; new MutationObserver(() => { const t = [...document.querySelectorAll(`${sel} [data-note-row] .basket-title-text`)].map(x => x.textContent).join('|'); if (t && window.__seen.at(-1) !== t) window.__seen.push(t); }).observe(document.body, { childList: true, subtree: true }); }, box(width));
  await openNotes(page);
  await expect.poll(() => titles(page, width)).toEqual(['자주 보는 표', '회의 준비물']);
  expect(await page.evaluate(() => window.__seen)).toEqual(['자주 보는 표|회의 준비물']);
  await expectAt(page, width, 'favorite');
  await expect(page.locator(`${box(width)} [data-nx-note="n3"] .nx-path`)).toContainText('가상 자료');
  await expect(page.locator(`${box(width)} [data-nx-note="n3"] [data-note-favorited]`)).toBeVisible();
  if (!phone(width)) await expect(page.locator('[data-nx-here]')).toHaveText('즐겨찾기 · 2');
  else await expect(page.locator('#noteRows [data-nx-folder]')).toHaveCount(2); // 폴더 목록은 그 아래 그대로
  await shot(page, width);
  await press(width, tab(page, width, 'recent'));
  await expect.poll(() => titles(page, width)).toEqual(['새로 고친 노트', '회의 준비물', '자주 보는 표', '폴더 밖 노트']);
  await expectAt(page, width, 'recent');
  await press(width, tab(page, width, 'favorite'));
  await expect.poll(() => titles(page, width)).toEqual(['자주 보는 표', '회의 준비물']);
  expect(f.errors).toEqual([]);
});

for (const width of SIZES) test(`켜고 끄기 ${width}: 바로 반영, 고정·폴더는 그대로, 줄 높이 그대로, 거절이면 제자리`, async ({ page }) => {
  const f = await fixture(page, width);
  await press(width, tab(page, width, 'recent'));
  const line = page.locator(`${box(width)} [data-nx-note="n1"]`), high = (await laidOutBox(line)).height;
  f.gate.slow = 700;
  await openNoteRowMenu(page, 'n1', { root: box(width), width });
  await expect(inMenu(page)).toHaveText('즐겨찾기');
  expect(await page.locator('#noteDocMenu button').evaluateAll(els => els.findIndex(e => 'noteFavorite' in e.dataset) - els.findIndex(e => 'notePin' in e.dataset))).toBe(1);
  await shot(page, `menu-${width}`);
  await inMenu(page).click();
  await expect(line.locator('[data-note-favorited]')).toBeVisible({ timeout: 500 });
  expect(f.writes).toEqual([]); // 서버보다 먼저
  expect((await laidOutBox(line)).height).toBe(high);
  // 보내는 중에 고정까지 눌러도 둘 다 남는다.
  await openNoteRowMenu(page, 'n1', { root: box(width), width });
  await page.locator('#noteDocMenu [data-note-pin]').click();
  await expect.poll(() => f.writes.length, { timeout: 8000 }).toBe(2);
  const saved = f.rows.find(r => r.id === 'n1');
  expect(Object.keys(saved.metadata).sort()).toEqual(['favorite_at', 'folder', 'folder_id', 'pinned_at']);
  expect(saved.updated_at).toBe('2026-10-16T01:00:00Z');
  expect(Object.keys(f.writes[0].body)).toEqual(['metadata']);
  await expect(line.locator('[data-note-favorited]')).toBeVisible();
  await expect(line.locator('[data-note-pinned]')).toBeVisible();
  f.gate.slow = 0;
  // 새로 넣은 것이 맨 위.
  await press(width, tab(page, width, 'favorite'));
  await expect.poll(() => titles(page, width)).toEqual(['새로 고친 노트', '자주 보는 표', '회의 준비물']);
  // 해제: 줄이 바로 빠지고 고정은 남는다. 연 노트의 ⋯에서.
  await press(width, page.locator(`${box(width)} [data-note-row="n1"]`));
  await page.locator('[data-note-detail] [data-note-more]').click();
  await expect(inMenu(page)).toHaveText('즐겨찾기 해제');
  await inMenu(page).click();
  await closeNote(page);
  await expect.poll(() => titles(page, width)).toEqual(['자주 보는 표', '회의 준비물']);
  await expect.poll(() => 'favorite_at' in f.rows.find(r => r.id === 'n1').metadata).toBe(false);
  expect(f.rows.find(r => r.id === 'n1').metadata.pinned_at).toBeTruthy();
  // 서버가 거절하면 되돌아오고 [다시 시도].
  f.gate.fail = true;
  await openNoteRowMenu(page, 'n2', { root: box(width), width });
  await inMenu(page).click();
  await expect(page.locator('#kptuNotice:not([hidden]) .kptu-notice-text')).toHaveText('즐겨찾기를 해제하지 못했어요', { timeout: 8000 });
  await expect.poll(() => titles(page, width)).toEqual(['자주 보는 표', '회의 준비물']);
  expect(f.errors).toEqual([]);
});

for (const width of SIZES) test(`0개 ${width}: 전처럼 최근이 첫 화면, 즐겨찾기를 누르면 넣는 법 한 줄`, async ({ page }) => {
  const f = await fixture(page, width, { fav: false });
  await expectAt(page, width, 'recent');
  await expect.poll(() => titles(page, width)).toEqual(['새로 고친 노트', '회의 준비물', '자주 보는 표', '폴더 밖 노트']);
  await press(width, tab(page, width, 'favorite'));
  const empty = page.locator('[data-nx-fav-empty]');
  await expect(empty).toHaveText('즐겨찾기 없음 · 노트 메뉴에서 [즐겨찾기]를 누르면 여기에 모여요');
  await expect(empty).toBeVisible();
  await expect(page.locator(`${box(width)} [data-note-row]`)).toHaveCount(0);
  await shot(page, `empty-${width}`);
  // 새로고침해도 고른 칸 그대로.
  expect(new URL(page.url()).searchParams.get('folder')).toBe('favorite');
  expect(f.errors).toEqual([]);
});

for (const width of SIZES) test(`폴더 0개 ${width}: 즐겨찾기가 있으면 먼저, 없으면 전처럼 노트 한 목록`, async ({ page }) => {
  const f = await fixture(page, width, { folders: false });
  await expectAt(page, width, 'favorite');
  await expect.poll(() => titles(page, width)).toEqual(['자주 보는 표', '회의 준비물']);
  await expect(tab(page, width, 'recent')).toBeHidden(); // 노트가 이미 한 목록이라 최근은 없다
  if (phone(width)) await expect(page.locator('#noteRows [data-note-row]')).toHaveCount(4);
  else { await press(width, page.locator('[data-nx-tree] [data-nx-open="out"]')); await expect(page.locator('#noteRows [data-note-row]')).toHaveCount(4); }
  expect(f.errors).toEqual([]);
});

for (const width of SIZES) test(`보던 자리 ${width}: 노트를 열었다 닫기·뒤로가기는 최근 그대로, 탭을 새로 열면 즐겨찾기`, async ({ page }) => {
  const f = await fixture(page, width);
  await press(width, tab(page, width, 'recent'));
  await expectAt(page, width, 'recent');
  await press(width, page.locator(`${box(width)} [data-note-row="n4"]`));
  await expect(page.locator('[data-note-detail]')).toBeVisible();
  await closeNote(page);
  await expectAt(page, width, 'recent');
  // 다른 화면에 갔다가 뒤로가기 = 보던 최근.
  expect(new URL(page.url()).searchParams.get('folder')).toBe('recent');
  await page.evaluate(() => window.KPTURouter.go('home', { source: 'delegated' }));
  await expect(page.locator('#homeView')).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-note-list]')).toBeVisible();
  await expectAt(page, width, 'recent');
  // 다른 화면에 갔다가 노트 탭을 새로 누르면 즐겨찾기(옛 최근을 보였다 바꾸지 않는다).
  await page.evaluate(() => window.KPTURouter.go('home', { source: 'delegated' }));
  await expect(page.locator('#homeView')).toBeVisible();
  const first = await page.evaluate(sel => { window.KPTURouter.go('basket', { source: 'delegated', sub: 'note' }); return [...document.querySelectorAll(`${sel} [data-note-row] .basket-title-text`)].map(x => x.textContent); }, box(width));
  expect(first).toEqual(['자주 보는 표', '회의 준비물']);
  await expectAt(page, width, 'favorite');
  if (!phone(width)) { // PC·폴드: 즐겨찾기 → 최근 → 폴더, 뒤로가기는 앞 칸
    await press(width, tab(page, width, 'recent')); await expectAt(page, width, 'recent');
    await press(width, page.locator(`[data-nx-tree] [data-nx-open="${A}"]`)); await expect(page.locator('[data-nx-here]')).toContainText('가상 회의');
    await page.goBack(); await expectAt(page, width, 'recent');
    await page.goBack(); await expectAt(page, width, 'favorite');
  }
  expect(f.errors).toEqual([]);
});

for (const width of [1280, 412]) test(`폴더로 가기 ${width}: 즐겨찾기 줄 메뉴에서 그 노트가 든 폴더로`, async ({ page }) => {
  const f = await fixture(page, width);
  await openNoteRowMenu(page, 'n3', { root: box(width), width });
  await page.locator('#noteDocMenu [data-nx-goto-folder]').click();
  await expect(page.locator('#noteRows [data-nx-note="n3"]')).toBeVisible();
  await expect(page.locator(phone(width) ? '#noteRows .ft-focus' : '[data-nx-here]')).toContainText('가상 자료');
  expect(f.errors).toEqual([]);
});

// 보기를 [목록]으로 기억해 둔 사람: 즐겨찾기가 있으면 탭을 새로 열 때 [폴더] 보기의 즐겨찾기가 처음부터(목록을 그렸다 바꾸지 않음), 기억한 값은 그대로.
const viewOn = (page, id) => expect(page.locator(`[data-note-view="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
const reopen = async (page, how) => { await page.evaluate(() => window.KPTURouter.go('home', { source: 'delegated' })); await expect(page.locator('#homeView')).toBeVisible(); if (how === 'back') await page.goBack(); else await page.evaluate(() => { window.KPTUNoteViewAsk = 'folder'; window.KPTURouter.go('basket', { source: 'delegated', sub: 'note' }); }); await expect(page.locator('[data-note-list]')).toBeVisible(); };
for (const width of [1280, 412]) test(`기억한 보기 ${width}: [목록]이어도 즐겨찾기가 있으면 그것부터, 뒤로가기·새로고침은 보던 보기`, async ({ page }) => {
  const f = await fixture(page, width, { go: false, prefs: { note_view: 'list' } });
  await page.evaluate(() => { window.__views = []; new MutationObserver(() => { const on = document.querySelector('#basketView [data-note-view][aria-pressed="true"]')?.dataset.noteView, rows = document.querySelector('#basketView [data-note-row]'); if (rows && window.__views.at(-1) !== on) window.__views.push(on); }).observe(document.body, { childList: true, subtree: true, attributes: true }); });
  await openNotes(page);
  await expectAt(page, width, 'favorite');
  await expect.poll(() => titles(page, width)).toEqual(['자주 보는 표', '회의 준비물']);
  await viewOn(page, 'folder');
  expect(await page.evaluate(() => window.__views)).toEqual(['folder']);
  expect(f.saved.value.note_view).toBe('list'); expect(f.saved.patches.filter(p => p?.note_view && p.note_view !== 'list')).toEqual([]);
  // 직접 [목록]으로 바꾸고 다른 화면에 갔다가 뒤로가기·새로고침 = 목록 그대로, 탭을 새로 열면 즐겨찾기.
  await press(width, page.locator('[data-note-view="list"]')); await viewOn(page, 'list');
  await reopen(page, 'back'); await viewOn(page, 'list');
  await page.reload(); await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 4'); await viewOn(page, 'list');
  await reopen(page, 'menu'); await viewOn(page, 'folder'); await expectAt(page, width, 'favorite');
  expect(f.errors).toEqual([]);
});
for (const width of [1280, 412]) test(`기억한 보기 ${width}: 즐겨찾기가 없으면 전처럼 [목록]`, async ({ page }) => {
  const f = await fixture(page, width, { fav: false, prefs: { note_view: 'list' } });
  await viewOn(page, 'list');
  await reopen(page, 'menu'); await viewOn(page, 'list');
  expect(f.errors).toEqual([]);
});

// 화면 검증(5552)에서 찾음: 꾹 눌러 고른 뒤 [메뉴]에서 해제하면 줄은 사라지는데 '1개 선택됨' 막대(옮기기·삭제)가 남아, 안 보이는 노트를 지울 수 있었다.
test('고른 줄을 해제 412: 줄이 사라지면 고르기도 끝난다', async ({ page }) => {
  const f = await fixture(page, 412);
  const cdp = await page.context().newCDPSession(page), title = page.locator('[data-nx-recent] [data-nx-note="n3"] .basket-title-text');
  await expect(title).toBeVisible();
  const at = await title.evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: 0 }; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await page.waitForTimeout(700); // 꾹 누르기(움직이지 않고 뗀다) — 누르고 있는 시간이 곧 동작이다
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('[data-nx-select-count]')).toHaveText('1개 선택됨');
  await page.locator('[data-nx-select-bar]').getByRole('button', { name: '메뉴' }).tap();
  await inMenu(page).tap();
  await expect(page.locator('[data-nx-recent] [data-nx-note="n3"]')).toHaveCount(0);
  await expect(page.locator('[data-nx-select-bar]')).toBeHidden();
  expect(f.errors).toEqual([]);
});

for (const width of [1280, 412]) test(`즐겨찾기 0개 ${width}: 다른 화면에 갔다가 노트 탭을 눌러도 들어가 있던 폴더 그대로`, async ({ page }) => {
  const f = await fixture(page, width, { fav: false });
  await press(width, page.locator(phone(width) ? `#noteRows [data-nx-open="${A}"]` : `[data-nx-tree] [data-nx-open="${A}"]`));
  if (!phone(width)) await expect(page.locator('[data-nx-here]')).toContainText('가상 회의');
  await page.evaluate(() => { window.__row = document.querySelector('#noteRows [data-nx-note]'); window.KPTURouter.go('home', { source: 'delegated' }); });
  await expect(page.locator('#homeView')).toBeVisible();
  await page.evaluate(() => window.KPTURouter.go('basket', { source: 'delegated', sub: 'note' }));
  await expect(page.locator('[data-note-list]')).toBeVisible();
  expect(await page.evaluate(() => window.__row?.isConnected)).toBe(true);
  expect(f.errors).toEqual([]);
});
