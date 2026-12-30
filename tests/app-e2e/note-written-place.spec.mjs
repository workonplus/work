// WP1~WP3(기준표 27절, 2026-12-28 사용자 요청): 저장한 글에 직접 쓴 글의 자리.
// - 저장한 글 줄이 있는 노트인데 폴더가 없으면 노트 [폴더] 보기의 '폴더 없음'에 세지도 보이지도 않고 '저장한 글'에만 있다. 폴더에 넣은 글은 그 폴더에도 보인다. 최근·[목록]·찾기는 그대로.
// - '저장한 글' 줄에 끌어 놓기 · [폴더로 옮기기] 창의 '저장한 글' = 저장한 글로(폴더에서 빠짐), [되돌리기], 한쪽이 실패하면 그대로.
// - 저장한 글을 못 읽으면 전처럼 '폴더 없음'에 보인다. 저장한 글 줄이 없는 이용자에게는 아무것도 바뀌지 않는다. 처음 열 때 수가 바뀌지 않는다.
// PC 1280·폴드 880·폰 412·344. 글은 모두 가짜, 서버는 흉내(RLS REST·RPC). 사진: WP_SHOTS=<폴더>.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { noteViewOpen } from './helpers/note-view.mjs';
import { noteTrash } from './helpers/note-trash.mjs';
import { openNoteRowMenu, enterNoteFolder } from './helpers/note-row-menu.mjs';

test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', SHOTS = process.env.WP_SHOTS || '';
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const F1 = U(1), PLAIN = U(11), WRITTEN = U(12), WRITTEN_IN = U(13), IN_F = U(14), PLAIN2 = U(15), PARENT = U(16), CHILD = U(17), LINK = U(31);
const T = { [PLAIN]: '가상 회의 메모', [WRITTEN]: '가상 직접 쓴 글', [WRITTEN_IN]: '가상 폴더에 넣은 글', [IN_F]: '가상 폴더 노트', [PLAIN2]: '가상 장보기', [PARENT]: '가상 상위 노트', [CHILD]: '가상 하위 노트' };

async function open(page, width, { features, light = 'ok', full = 'ok', lightDelay = 0, fullDelay = 0, fullWait = null, failAdd = false, failFolder = false, folders = true, watch = false, boards = [] } = {}) {
  await page.setViewportSize({ width, height: 860 });
  const errors = [], s = { failAdd, failFolder, light, full, adds: [], drops: [], patches: [], lights: 0, fulls: 0 };
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page, features ? { features } : {});
  const note = (id, day, metadata = {}, more = {}) => ({ id, workspace_id: 'w', kind: 'note', title: T[id], raw_text: T[id] + ' 본문', occurred_at: day, created_at: day, updated_at: day, archived_at: null, ai_export_allowed: true, attachments: [], parent_note_id: null, metadata, ...more });
  const inF = folders ? { folder_id: F1, folder: '가상 폴더' } : {};
  s.notes = [note(WRITTEN, '2026-12-20T01:00:00Z'), note(PLAIN, '2026-12-19T01:00:00Z'), note(PLAIN2, '2026-12-18T01:00:00Z'), note(WRITTEN_IN, '2026-12-17T01:00:00Z', inF), note(IN_F, '2026-12-16T01:00:00Z', inF),
    note(PARENT, '2026-12-15T01:00:00Z', inF), note(CHILD, '2026-12-14T01:00:00Z', inF, { parent_note_id: PARENT })];
  s.folders = folders ? [{ id: F1, workspace_id: 'w', parent_id: null, name: '가상 폴더', sort_order: 1024, created_at: '2026-10-01T00:00:00Z' }] : [];
  const item = (id, note_id, at) => ({ id, url: note_id ? null : 'https://example.com/a', title: note_id ? null : '예시 기사 하나', site: note_id ? null : 'example.com', saved_at: at, read_at: at, body_state: 'ok', body_at: null, business_area_id: null, updated_at: at, origin: note_id ? 'note' : 'direct', news_article_id: null, outside_article_id: null, folder_id: null, note_id });
  s.items = [item(U(41), WRITTEN, '2026-12-20T01:00:00Z'), item(U(42), WRITTEN_IN, '2026-12-17T01:00:00Z'), item(LINK, null, '2026-12-10T01:00:00Z')];
  const wait = ms => (ms ? new Promise(done => setTimeout(done, ms)) : null);
  await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/'), async r => {
    const req = r.request(), u = new URL(req.url()), p = u.pathname.slice('/rest/v1/'.length), method = req.method(), q = u.searchParams, eq = k => (q.get(k) || '').replace(/^eq\./, '');
    if (p === 'app_notes' && method === 'GET') return r.fulfill({ json: structuredClone(s.notes.filter(n => (!q.get('kind') || q.get('kind') === 'eq.note') && (!q.get('id')?.startsWith('eq.') || n.id === eq('id')))) });
    if (p === 'app_notes' && method === 'PATCH') {
      const body = req.postDataJSON(); s.patches.push({ id: eq('id'), body });
      if (s.failFolder) return r.fulfill({ status: 500, json: { message: 'x' } });
      const n = s.notes.find(x => x.id === eq('id')); Object.assign(n, body); return r.fulfill({ json: [structuredClone(n)] });
    }
    if (p === 'app_notes' && method === 'DELETE') { s.trash.take(s.notes.find(n => n.id === eq('id'))); s.notes = s.notes.filter(n => n.id !== eq('id')); return r.fulfill({ status: 204 }); }
    if (p === 'app_notes' && method === 'POST') { const row = { ...note(U(51), '2026-12-28T01:00:00Z'), ...req.postDataJSON() }; s.notes.unshift(row); return r.fulfill({ status: 201, json: [structuredClone(row)] }); }
    if (p === 'app_note_folders' && method === 'GET') return r.fulfill({ json: structuredClone(s.folders) });
    if (p === 'rpc/app_reading_add_note') {
      const id = req.postDataJSON().p_note_id; s.adds.push(id);
      if (s.failAdd) return r.fulfill({ status: 403, json: { code: '42501', message: 'READING_NOTE_NOT_ALLOWED' } });
      const had = s.items.find(x => x.note_id === id), row = had || item(U(60 + s.adds.length), id, '2026-12-28T02:00:00Z'); if (!had) s.items.unshift(row);
      return r.fulfill({ json: { id: row.id, saved_at: row.saved_at, created: !had } });
    }
    if (p === 'app_reading_items' && method === 'DELETE') { s.drops.push(eq('note_id') || eq('id')); s.items = s.items.filter(x => (eq('note_id') ? x.note_id !== eq('note_id') : x.id !== eq('id'))); return r.fulfill({ status: 204 }); }
    if (p === 'app_reading_items' && method === 'GET') {
      if (q.get('news_article_id') || q.get('outside_article_id')) return r.fulfill({ json: [] });
      if (q.get('note_id') === 'not.is.null') { s.lights++; expect(q.get('select')).toBe('note_id'); await wait(lightDelay); return s.light === 'ok' ? r.fulfill({ json: s.items.filter(x => x.note_id).map(x => ({ note_id: x.note_id })) }) : r.fulfill({ status: 500, json: {} }); }
      if (++s.fulls === 1 && fullWait) { const old = structuredClone(s.items); await fullWait; return r.fulfill({ json: old.map(x => ({ ...x, note: null })) }); } // 옛 목록을 쥔 늦은 답
      await wait(fullDelay);
      if (s.full !== 'ok') return r.fulfill({ status: 500, json: {} });
      const withNote = x => { const n = s.notes.find(y => y.id === x.note_id); return { ...x, note: n ? { title: n.title, raw_text: n.raw_text } : null }; };
      return r.fulfill({ json: s.items.filter(x => !eq('id') || x.id === eq('id')).map(withNote) });
    }
    if (p === 'app_note_boards' && method === 'GET') return r.fulfill({ json: boards });
    if (p === 'app_note_board_folders' && method === 'GET') return r.fulfill({ json: [] });
    if (['app_record_links', 'app_note_comments', 'app_news_highlights'].includes(p)) return r.fulfill({ json: [] });
    return r.fallback();
  });
  s.trash = await noteTrash(page, SB);
  s.trash.onRestore = n => { const { link_count, deleted_at, ...row } = n; s.notes.push(row); };
  if (watch) await page.evaluate(() => { window.__counts = []; const look = () => { const t = document.querySelector('#basketView [data-nx-outside] .ft-num')?.textContent; if (t !== undefined && window.__counts.at(-1) !== t) window.__counts.push(t); requestAnimationFrame(look); }; look(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 7');
  return { s, errors };
}
const phone = width => width < 600;
const nav = (page, width) => page.locator(phone(width) ? '#noteRows' : '[data-nx-tree]');
const outNum = (page, width) => nav(page, width).locator('[data-nx-outside] .ft-num');
const savedRow = (page, width) => nav(page, width).locator('[data-nx-news-item="news-saved"]');
const savedNum = (page, width) => savedRow(page, width).locator('.ft-num');
const box = page => page.locator('#basketView [data-nnm]');
const press = (l, width) => (width < 761 ? l.tap() : l.click());
const rows = page => page.locator('#noteRows [data-nx-note]').evaluateAll(els => els.map(el => el.dataset.nxNote));
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
async function openOutside(page, width) {
  if (phone(width)) await enterNoteFolder(page, 'out', { root: '#noteRows', tap: true }); else await nav(page, width).locator('[data-nx-outside] .ft-main').click();
}
async function drag(page, from, to) {
  const a = await from.boundingBox(), b = await to.boundingBox();
  await page.mouse.move(a.x + 30, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + a.height / 2 + 6, { steps: 3 }); await page.mouse.move(b.x + 40, b.y + b.height / 2, { steps: 8 });
}
const pickSaved = async (page, width) => {
  const sheet = page.locator('[data-fd-sheet]'); await expect(sheet).toBeVisible();
  await press(sheet.locator('[data-fx-dest-pick="news-saved"]'), width);
  await expect(sheet.locator('[data-fx-dest-mkdir]')).toBeDisabled(); // 저장한 글 안에는 노트 폴더를 만들지 않는다
  return sheet;
};

for (const width of [1280, 880, 412, 344]) {
  test(`WP1 ${width}: 직접 쓴 글은 '폴더 없음'에 세지도 보이지도 않고 '저장한 글'에 있다 · 폴더에 넣은 글은 그 폴더에도 · 최근·목록·찾기는 그대로`, async ({ page }) => {
    const { errors } = await open(page, width);
    await expect(outNum(page, width)).toHaveText('2');
    await expect(savedNum(page, width)).toHaveText('3');
    await expect(nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-num`)).toHaveText('3');
    await shot(page, `${width}-1-tree`);
    // 최근(폰 상자·PC 오른쪽)에는 그대로 있다.
    await expect(page.locator(phone(width) ? '[data-nx-recent]' : '#noteRows').locator(`[data-nx-note="${WRITTEN}"]`)).toBeVisible();
    await openOutside(page, width);
    await expect.poll(() => rows(page)).toEqual([PLAIN, PLAIN2]);
    await expect(page.locator(phone(width) ? '#noteRows .ft-focus-head' : '[data-nx-here]')).toContainText('2');
    await shot(page, `${width}-2-outside`);
    if (phone(width)) await press(page.locator('#noteRows [data-nx-back]'), width);
    // 저장한 글 칸: 제목 · 직접 씀 · 날짜, [직접 넣은 글] 거르기에도 있다.
    await press(savedRow(page, width).locator('.ft-main'), width);
    const line = box(page).locator(`[data-nnm-note="${WRITTEN}"]`);
    await expect(line).toContainText(T[WRITTEN]); await expect(line.locator('.nnm-m')).toHaveText('직접 씀 · 12/20');
    await press(box(page).locator('[data-nnm-kind="direct"]'), width);
    await expect(line).toBeVisible();
    await press(box(page).locator('[data-nnm-kind="all"]'), width);
    await shot(page, `${width}-3-saved`);
    // 누르면 그 글이 열리고, 뒤로 한 번이면 이 칸.
    await press(line.locator('.nnm-open'), width);
    await expect(page.locator('[data-basket-read-text]')).toContainText('가상 직접 쓴 글 본문');
    await page.goBack();
    await expect(line).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    // [목록]·찾기에는 전처럼 나온다.
    if (phone(width)) await press(box(page).locator('[data-nx-back]'), width);
    await press(page.locator('[data-note-view="list"]'), width);
    await expect(page.locator(`#noteRows [data-nx-note="${WRITTEN}"]`)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test(`WP1 ${width}: 저장한 글 칸의 직접 쓴 글 메뉴 — 폴더로 옮기면 그 폴더에도 보이고, 삭제하면 두 곳에서 빠진다`, async ({ page }) => {
    const { s, errors } = await open(page, width);
    await press(savedRow(page, width).locator('.ft-main'), width);
    const line = box(page).locator(`[data-nnm-note="${WRITTEN}"]`), menu = page.locator('#noteDocMenu');
    if (width < 761) await line.locator('[data-now-more]').tap(); else await line.locator('.nnm-open').click({ button: 'right' });
    await expect(menu.locator('[data-note-edit]')).toHaveText('수정');
    await expect(menu.locator('[data-note-delete]')).toHaveText('삭제');
    await expect(menu.locator('[data-nx-select]')).toHaveCount(0);
    await press(menu.locator('[data-note-folder-move]'), width);
    const sheet = page.locator('[data-fd-sheet]');
    await expect(sheet.locator('.ft-row', { hasText: '저장한 글' })).toContainText('지금 여기');
    await press(sheet.locator('[data-fx-dest-pick="__root__"]'), width);
    await expect(sheet.locator('.fx-dest-at')).toContainText('저장한 글은 폴더로만 옮길 수 있어요');
    await press(sheet.locator(`[data-fx-dest-pick="${F1}"]`), width);
    await press(sheet.locator('[data-fx-dest-go]'), width);
    await expect.poll(() => s.patches.at(-1)?.body.metadata?.folder_id).toBe(F1);
    await expect(line).toBeVisible(); // 저장한 글에는 그대로
    if (phone(width)) await press(box(page).locator('[data-nx-back]'), width);
    await expect(nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-num`)).toHaveText('4');
    await expect(outNum(page, width)).toHaveText('2');
    expect(s.drops).toEqual([]);
    // [삭제] = 노트가 휴지통으로, 저장한 글 줄도 함께 빠진다.
    await press(savedRow(page, width).locator('.ft-main'), width);
    if (width < 761) await line.locator('[data-now-more]').tap(); else await line.locator('.nnm-open').click({ button: 'right' });
    await press(menu.locator('[data-note-delete]'), width);
    await expect(line).toHaveCount(0);
    expect(s.notes.some(n => n.id === WRITTEN)).toBe(false);
    if (phone(width)) await press(box(page).locator('[data-nx-back]'), width);
    await expect(savedNum(page, width)).toHaveText('2');
    // [되돌리기] = 노트와 줄이 함께 돌아온다.
    await press(page.locator('[data-undo-action]'), width);
    await expect(savedNum(page, width)).toHaveText('3');
    await expect(nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-num`)).toHaveText('4');
    expect(errors).toEqual([]);
  });

  test(`WP2 ${width}: [폴더로 옮기기] 창의 '저장한 글' — 폴더에서 빠지고 저장한 글로, [되돌리기]는 둘 다 제자리`, async ({ page }) => {
    const { s, errors } = await open(page, width);
    if (phone(width)) await press(nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-main`), width); else await nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-main`).click();
    await openNoteRowMenu(page, IN_F, { root: '#noteRows', width });
    await press(page.locator('#noteDocMenu [data-note-folder-move]'), width);
    const sheet = await pickSaved(page, width);
    await expect(sheet.locator('.ft-row', { hasText: '가상 폴더' })).toContainText('지금 여기');
    await shot(page, `${width}-4-sheet`);
    await press(sheet.locator('[data-fx-dest-go]'), width);
    await expect(page.locator('#kptuNotice')).toContainText('옮겼어요 1개 → 저장한 글');
    await expect(nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-num`)).toHaveText('2');
    await expect(savedNum(page, width)).toHaveText('4');
    await expect(outNum(page, width)).toHaveText('2');
    expect(s.adds).toEqual([IN_F]);
    expect(s.notes.find(n => n.id === IN_F).metadata).toEqual({});
    await press(page.locator('#kptuNotice button', { hasText: '되돌리기' }), width);
    await expect(nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-num`)).toHaveText('3');
    await expect(savedNum(page, width)).toHaveText('3');
    await expect.poll(() => s.drops).toEqual([IN_F]);
    expect(s.notes.find(n => n.id === IN_F).metadata.folder_id).toBe(F1);
    expect(errors).toEqual([]);
  });

  test(`WP1 ${width}: 처음 열 때 '폴더 없음' 수가 바뀌지 않는다(저장한 글 목록이 늦게 와도)`, async ({ page }) => {
    const { s } = await open(page, width, { lightDelay: 250, fullDelay: 900, watch: true });
    await expect(savedNum(page, width)).toHaveText('3');
    expect(await page.evaluate(() => window.__counts)).toEqual(['2']);
    expect(s.lights).toBe(1);
  });
}

for (const width of [1280, 880]) {
  test(`WP2 ${width}: 노트를 나무의 '저장한 글' 줄에 끌어 놓으면 저장한 글로, [되돌리기]`, async ({ page }) => {
    const { s, errors } = await open(page, width);
    await openOutside(page, width);
    await drag(page, page.locator(`#noteRows [data-nx-note="${PLAIN}"] .basket-title-text`), savedRow(page, width));
    await expect(savedRow(page, width)).toHaveClass(/nx-drop/);
    await page.mouse.up();
    await expect(outNum(page, width)).toHaveText('1'); await expect(savedNum(page, width)).toHaveText('4');
    await expect.poll(() => rows(page)).toEqual([PLAIN2]);
    expect(s.adds).toEqual([PLAIN]); expect(s.patches).toEqual([]);
    await page.locator('#kptuNotice button', { hasText: '되돌리기' }).click();
    await expect(outNum(page, width)).toHaveText('2'); await expect(savedNum(page, width)).toHaveText('3');
    expect(errors).toEqual([]);
  });

  test(`WP2 ${width}: 이미 저장한 글에 있는 글을 다시 놓으면 두 번 만들지 않는다 · 폴더는 놓을 수 없다`, async ({ page }) => {
    const { s, errors } = await open(page, width); // 처음 오른쪽은 '최근'(직접 쓴 글도 보임)
    await drag(page, nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-name`), savedRow(page, width));
    await expect(savedRow(page, width)).not.toHaveClass(/nx-drop/);
    await page.mouse.up();
    await drag(page, page.locator(`#noteRows [data-nx-note="${WRITTEN}"] .basket-title-text`), savedRow(page, width)); await page.mouse.up();
    await expect(page.locator('#kptuNotice')).toContainText('이미 저장한 글에 있어요');
    expect(s.adds).toEqual([]); await expect(savedNum(page, width)).toHaveText('3');
    expect(errors).toEqual([]);
  });
}

test("WP2 412: 폰에서 노트 줄을 꾹 눌러 '저장한 글' 줄에 끌어 놓아도 저장한 글로", async ({ page }) => {
  const { s, errors } = await open(page, 412);
  const cdp = await page.context().newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const row = page.locator(`[data-nx-recent] [data-nx-note="${PLAIN}"]`), a = await row.boundingBox(), b = await savedRow(page, 412).boundingBox();
  await touch('touchStart', a.x + 60, a.y + a.height / 2);
  await expect(page.locator('#basketView .re-hold, #basketView .re-dragging, #basketView .re-active').first()).toBeAttached();
  for (let i = 1; i <= 8; i++) await touch('touchMove', a.x + 60, a.y + a.height / 2 + (b.y + b.height / 2 - a.y - a.height / 2) * i / 8);
  await expect(savedRow(page, 412)).toHaveClass(/nx-drop/);
  await touch('touchEnd');
  await expect(savedNum(page, 412)).toHaveText('4'); await expect(outNum(page, 412)).toHaveText('1');
  expect(s.adds).toEqual([PLAIN]);
  expect(errors).toEqual([]);
});

test("WP2 1280: 하위 노트는 폴더 옮기기처럼 상위 노트에서 빠져 저장한 글로, [되돌리기]는 상위 노트 아래로", async ({ page }) => {
  const { s, errors } = await open(page, 1280);
  await nav(page, 1280).locator(`[data-nx-folder="${F1}"] .ft-main`).click();
  await page.locator(`#noteRows [data-nx-note="${PARENT}"] [data-nx-sub-tog]`).click();
  await drag(page, page.locator(`#noteRows [data-nx-note="${CHILD}"] .basket-title-text`), savedRow(page, 1280)); await page.mouse.up();
  await expect(savedNum(page, 1280)).toHaveText('4');
  await expect.poll(() => { const n = s.notes.find(x => x.id === CHILD); return [n.parent_note_id, n.metadata.folder_id ?? null]; }).toEqual([null, null]);
  await page.locator('#kptuNotice button', { hasText: '되돌리기' }).click();
  await expect.poll(() => { const n = s.notes.find(x => x.id === CHILD); return [n.parent_note_id, n.metadata.folder_id ?? null]; }).toEqual([PARENT, F1]);
  await expect(savedNum(page, 1280)).toHaveText('3');
  expect(errors).toEqual([]);
});

for (const [name, opts, drops] of [['저장한 글에 넣기', { failAdd: true }, []], ['폴더에서 빼기', { failFolder: true }, [IN_F]]]) {
  test(`WP2 1280: ${name}가 실패하면 반쪽으로 남지 않고 그대로, 알림에 [다시 시도]`, async ({ page }) => {
    const { s, errors } = await open(page, 1280, opts);
    await nav(page, 1280).locator(`[data-nx-folder="${F1}"] .ft-main`).click();
    await drag(page, page.locator(`#noteRows [data-nx-note="${IN_F}"] .basket-title-text`), savedRow(page, 1280)); await page.mouse.up();
    await expect(page.locator('#kptuNotice')).toContainText('옮기지 못했어요');
    await expect(nav(page, 1280).locator(`[data-nx-folder="${F1}"] .ft-num`)).toHaveText('3');
    await expect(savedNum(page, 1280)).toHaveText('3'); await expect(outNum(page, 1280)).toHaveText('2');
    expect(s.drops).toEqual(drops); expect(s.items.length).toBe(3); expect(s.notes.find(n => n.id === IN_F).metadata.folder_id).toBe(F1);
    s.failAdd = s.failFolder = false;
    await page.locator('#kptuNotice button', { hasText: '다시 시도' }).click();
    await expect(savedNum(page, 1280)).toHaveText('4'); await expect(nav(page, 1280).locator(`[data-nx-folder="${F1}"] .ft-num`)).toHaveText('2');
    expect(errors).toEqual([]);
  });
}

for (const width of [1280, 412]) {
  test(`WP1 ${width}: 저장한 글을 못 읽으면 전처럼 '폴더 없음'에 보인다`, async ({ page }) => {
    await open(page, width, { light: 'fail', full: 'fail' });
    await expect(outNum(page, width)).toHaveText('3');
    await openOutside(page, width);
    await expect.poll(() => rows(page)).toEqual([WRITTEN, PLAIN, PLAIN2]);
  });
  test(`WP1 ${width}: 저장한 글 줄이 없는 이용자는 전과 같다 — '폴더 없음'에 있고, 옮길 곳에 '저장한 글'이 없고, 가벼운 읽기도 하지 않는다`, async ({ page }) => {
    const { s } = await open(page, width, { features: ['calls'] });
    await expect(outNum(page, width)).toHaveText('3');
    await expect(savedRow(page, width)).toHaveCount(0);
    expect(s.lights).toBe(0);
    await openOutside(page, width);
    await openNoteRowMenu(page, PLAIN, { root: '#noteRows', width });
    await press(page.locator('#noteDocMenu [data-note-folder-move]'), width);
    await expect(page.locator('[data-fd-sheet]')).toBeVisible();
    await expect(page.locator('[data-fx-dest-pick="news-saved"]')).toHaveCount(0);
  });
  test(`WP3 ${width}: '저장한 글' 칸에서 [+ 새 노트]로 쓴 글은 저장한 글로 간다`, async ({ page }) => {
    const { s, errors } = await open(page, width);
    await press(savedRow(page, width).locator('.ft-main'), width);
    await press(page.locator('[data-note-new]'), width);
    const win = page.locator('#edWindow');
    await expect(win.locator('[data-edw-folder]')).toHaveText('저장한 글 ▾');
    await win.locator('.ed-window-body .ProseMirror').click(); await page.keyboard.type('가상 새 글');
    await win.locator('[data-edw-save]').click();
    await expect.poll(() => s.adds).toHaveLength(1);
    const id = s.adds[0]; expect(s.notes.some(n => n.id === id)).toBe(true);
    await expect(win).toHaveCount(0);
    await expect(page.locator('[data-basket-read-text]')).toContainText('가상 새 글'); // 저장한 글이 열린 뒤에 뒤로
    await page.goBack();
    await expect(box(page).locator(`[data-nnm-note="${id}"]`)).toBeVisible();
    if (phone(width)) await press(box(page).locator('[data-nx-back]'), width);
    await expect(outNum(page, width)).toHaveText('2');
    expect(errors).toEqual([]);
  });
}

test("WP1 412: 폴더가 하나도 없는 사람의 첫 화면 노트 목록에도 직접 쓴 글은 '저장한 글'에만", async ({ page }) => {
  await open(page, 412, { folders: false });
  await expect(savedNum(page, 412)).toHaveText('3');
  const ids = await rows(page);
  expect(ids).not.toContain(WRITTEN); expect(ids).toContain(PLAIN);
});

test('WP1 1280: 저장한 글 화면 쪽에서 줄이 바뀌면(넣기·빼기) 노트 나무가 바로 맞춰진다', async ({ page }) => {
  const { s } = await open(page, 1280);
  s.items = s.items.filter(x => x.note_id !== WRITTEN);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:reading-changed', { detail: { kind: 'trash' } })));
  await expect(outNum(page, 1280)).toHaveText('3'); await expect(savedNum(page, 1280)).toHaveText('2');
});

test('WP1 1280: 저장한 글 목록을 처음 읽는 사이에 줄이 바뀌어도(옛 답이 늦게 옴) 노트 나무가 맞춰진다', async ({ page }) => {
  let release; const held = new Promise(done => { release = done; });
  const { s } = await open(page, 1280, { fullWait: held });
  await expect(outNum(page, 1280)).toHaveText('2'); await expect.poll(() => s.fulls).toBe(1); // 첫 읽기가 옛 목록을 쥐고 있다
  s.items = s.items.filter(x => x.note_id !== WRITTEN);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:reading-changed', { detail: { kind: 'trash' } })));
  release();
  await expect(savedNum(page, 1280)).toHaveText('2'); await expect(outNum(page, 1280)).toHaveText('3');
});

// 요청 5426: 같은 폴더의 개수가 노트 [폴더] 목록과 보드에서 달랐다(보드는 하위 노트와 저장한 글에만 두는 글까지 셌다). 세는 기준은 note-subnote-model.mjs folderNotes 한 곳.
for (const width of [1280, 412]) test(`폴더 개수는 노트 목록과 보드의 노트 목록(폰: 붙이기 창)에서 같다 ${width}`, async ({ page }) => {
  const { errors } = await open(page, width, { boards: [{ id: 'b000001', folder_id: null, name: '가상 보드', sort_order: 1024, bg: null, created_at: '2026-10-01T00:00:00Z' }] });
  await expect(outNum(page, width)).toHaveText('2'); // 저장한 글을 다 읽은 뒤
  const list = [await nav(page, width).locator(`[data-nx-folder="${F1}"] .ft-num`).textContent(), await outNum(page, width).textContent()];
  await noteViewOpen(page, 'board');
  if (width < 761) await page.locator('[data-nb-add-note]:visible').first().click();
  const tree = page.locator(width < 761 ? '[data-nbb-pick-list]' : '[data-nbb-list]'), attr = width < 761 ? 'nbb-pf' : 'nbb-folder';
  const folder = tree.locator(`.ft-row:has([data-${attr}="${F1}"])`), out = tree.locator('.ft-row.nx-outside');
  await expect(folder).toBeVisible();
  expect([await folder.locator('.ft-num').textContent(), await out.locator('.ft-num').textContent()]).toEqual(list);
  // 하위 노트도 보드에 붙일 수 있게 상위 노트 아래 한 칸 들여 보인다.
  await folder.locator('.ft-main').click();
  await expect(tree.getByText(T[CHILD], { exact: true })).toBeVisible();
  await expect(tree.getByText(T[WRITTEN], { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
