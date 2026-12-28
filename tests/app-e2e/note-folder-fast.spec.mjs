import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { routeManyNotes, manyNotes, FID, NID } from './helpers/note-many-server.mjs';
import { noteMenuAction } from './helpers/note-menu.mjs';

// NFT1(요청 4855번 2): 노트가 많아도 [폴더] 나무는 폴더 목록 + 글 없는 가벼운 노트 줄만으로 최종 모양으로 바로 뜨고, 글은 뒤에서 채운다.
// 글이 아직 안 왔을 때도 찾기·열기·메뉴·옮기기·보기 바꾸기가 틀리지 않는다('없음'을 성급히 보이지 않고, 저장은 온 줄을 잃지 않음). 글·이름은 지어낸 것.
test.use({ hasTouch: true });
const wantsBody = r => r.path === 'notes' && (!r.select || /(^|,)raw_text(,|$)/.test(r.select));
const tree = page => page.evaluate(() => {
  const box = innerWidth >= 600 ? document.querySelector('[data-nx-tree]') : document.querySelector('#noteRows');
  return [...box.querySelectorAll('.ft-row,[data-nx-note]')].map(e => `${e.dataset.nxFolder || e.dataset.nxNote || e.className.split(' ').pop()} ${e.querySelector('.ft-num')?.textContent || ''} ${Math.round(e.getBoundingClientRect().top + scrollY)}`);
});
// 글 읽기를 붙들어 둔 채 연다. open(): 글을 풀어 준다.
async function boot(page, { width = 412, open = [FID(1)], query = '', data = manyNotes({ notes: 420, folders: 40, tops: 12, lines: 6 }), prefs = {}, held = true, passTitles = false } = {}) {
  await page.setViewportSize({ width, height: 860 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await installViewPrefsServer(page, { note_view: 'folder', note_open: { tree: open }, ...prefs });
  let release; const gate = new Promise(r => { release = r; });
  let srv; const first = { ids: null };
  await openHome(page, { query: '?view=basket&pane=note' + query, beforeLoad: async () => {
    srv = await routeManyNotes(page, { data, hold: r => { if (!held || !wantsBody(r)) return; if (srv.pass?.(r)) return; return r.titles && passTitles ? undefined : gate; } });
  } });
  return { srv, release, errors, first };
}
const row = (page, id) => page.locator(`[data-note-row="${id}"]:visible`).first();
const viewBtn = (page, v) => page.locator(`[data-note-view="${v}"]`);

for (const width of [412, 1280]) {
  test(`글이 안 와도 나무가 바로 뜨고, 온 뒤에도 폴더 수·자리·차례가 그대로 (${width})`, async ({ page }) => {
    const { release, errors } = await boot(page, { width });
    await expect(page.locator('[data-nx-folder]').first()).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(400);
    const before = await tree(page);
    expect(before.length).toBeGreaterThan(12);
    await expect(page.locator(`[data-nx-folder="${FID(0)}"]:visible .ft-num`).first()).toHaveText(/^[1-9]\d*$/);
    // 제목이 글에서 나오는 줄은 빈 회색 자리, '제목 없음' 아님
    await expect(page.locator('[data-note-list]')).not.toContainText('제목 없음');
    await page.evaluate(() => { document.querySelector('[data-nx-folder]').dataset.same = '1'; });
    release();
    await expect(page.locator('[data-nx-title-wait]')).toHaveCount(0);
    await page.waitForTimeout(600);
    expect(await tree(page)).toEqual(before);
    expect(await page.locator('[data-same]').count(), '줄을 갈아 끼우지 않음').toBe(1);
    expect(errors).toEqual([]);
  });

  test(`폴더를 펼치면 그 폴더 노트가 바로 보이고 그 글을 먼저 묻는다 (${width})`, async ({ page }) => {
    const { srv, release } = await boot(page, { width });
    const f = page.locator(`[data-nx-folder="${FID(3)}"]:visible`).first(); await expect(f).toBeVisible({ timeout: 15000 });
    const asked = srv.reads.filter(wantsBody); const push = srv.reads.push.bind(srv.reads); srv.reads.push = r => { if (wantsBody(r)) asked.push(r); return push(r); };
    await (width === 1280 ? f.locator('.ft-tog') : f.locator('[data-nx-open]')).click();
    const inside = page.locator(`[data-nx-note][data-ft-parent="${FID(3)}"]:visible`); await expect(inside.first()).toBeVisible();
    // 제목을 아직 모르는 줄(이 폴더의 AI 제목·빈 제목)이 있으면 그것부터 따로 묻는다
    const waits = await page.evaluate(id => [...document.querySelectorAll(`[data-ft-parent="${id}"] [data-nx-title-wait]`)].map(e => e.closest('[data-nx-note]').dataset.nxNote), FID(3));
    await expect.poll(() => waits.every(id => asked.some(r => r.ids?.has(id)))).toBe(true);
    release();
  });

  test(`글이 안 온 노트를 누르면 그 글만 받아 바로 열리고 뒤로가면 목록 (${width})`, async ({ page }) => {
    const { srv, release, errors } = await boot(page, { width });
    await expect(page.locator('[data-nx-folder]').first()).toBeVisible({ timeout: 15000 });
    const id = NID(6); // 최근 줄 밖이어도 되게 폴더에서 연다
    const f = page.locator(`[data-nx-folder="${FID(6)}"]:visible`).first();
    await (width === 1280 ? f.locator('.ft-tog') : f.locator('[data-nx-open]')).click();
    srv.pass = r => r.ids?.has(id) && r.ids.size < 20;
    await row(page, id).click();
    await expect(page.locator('[data-basket-read-text]')).toContainText('가상 노트 7', { timeout: 8000 });
    await expect(page.locator('[data-basket-read-text]')).toContainText('6번째 줄');
    await page.evaluate(() => history.back());
    await expect(page.locator('[data-note-detail]')).toBeHidden();
    await expect(f).toBeVisible();
    release(); expect(errors).toEqual([]);
  });

  test(`글이 다 오기 전 찾기: '없음'이라 하지 않고 기다렸다 찾는다 (${width})`, async ({ page }) => {
    const { release } = await boot(page, { width });
    await expect(page.locator('[data-nx-folder]').first()).toBeVisible({ timeout: 15000 });
    await (await screenFind(page)).fill('깊이묻은낱말');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-note-list-status]')).not.toContainText('없음');
    await expect(page.locator('[data-note-list-status] [data-wait]')).toHaveCount(1);
    release();
    await expect(page.locator(`#noteRows [data-nx-note="${NID(413)}"]:visible`)).toHaveCount(1);
    if (width === 1280) await expect(page.locator(`[data-nx-tree] [data-nx-note="${NID(413)}"]:visible`)).toHaveCount(1); // 왼쪽 나무도 맞는 노트가 있는 폴더를 펼쳐 보인다(Q8)
  });

  test(`글이 안 온 노트를 옮기고 고정해도 값을 잃지 않는다 (${width})`, async ({ page }) => {
    const { srv, release, errors } = await boot(page, { width, open: [FID(6)] });
    const id = NID(6); await expect(row(page, id)).toBeVisible({ timeout: 15000 });
    srv.pass = r => r.ids?.has(id) && r.ids.size < 20;
    await page.locator(`[data-nx-note="${id}"]:visible`).first().evaluate(el => { const b = el.querySelector('[data-note-row-more]'); if (b) b.click(); else el.querySelector('[data-note-row]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 300 })); });
    await page.locator('#noteDocMenu').getByRole('button', { name: '고정', exact: true }).click();
    await expect.poll(() => srv.noteRows.find(n => n.id === id).metadata.pinned_at || '').not.toBe('');
    for (const s of srv.saves) for (const k of ['raw_text', 'doc', 'title']) expect(Object.hasOwn(s.body, k), `저장이 ${k}을 보내지 않음`).toBe(false);
    release();
    await page.waitForTimeout(600);
    await expect(page.locator(`[data-nx-note="${id}"]:visible [data-note-pinned]`).first()).toBeAttached(); // 늦게 온 글이 고정을 되돌리지 않음
    expect(srv.noteRows.find(n => n.id === id).metadata.folder_id).toBe(FID(6));
    await row(page, id).click();
    await expect(page.locator('[data-basket-read-text]')).toContainText('6번째 줄');
    expect(errors).toEqual([]);
  });

  test(`줄을 받은 뒤 다른 곳에서 고친 노트는 새 글·새 판으로 열린다 (${width})`, async ({ page }) => {
    const { srv, release } = await boot(page, { width, open: [FID(6)] });
    const id = NID(6); await expect(row(page, id)).toBeVisible({ timeout: 15000 });
    const n = srv.noteRows.find(x => x.id === id); Object.assign(n, { title: '다른 곳에서 고친 제목', raw_text: '다른 곳에서 고친 글', doc: null, updated_at: '2026-10-06T00:30:00.000+00:00' });
    release();
    await expect(page.locator(`[data-nx-note="${id}"]`).first()).toBeVisible();
    await page.waitForTimeout(500);
    await row(page, id).click();
    await expect(page.locator('[data-basket-read-text]')).toContainText('다른 곳에서 고친 글');
    await expect(page.locator('[data-basket-read-text]')).not.toContainText('6번째 줄');
  });

  test(`주소로 바로 여는 노트는 글 전부를 기다리지 않고, 목록이 먼저 번쩍이지 않는다 (${width})`, async ({ page }) => {
    const id = NID(300);
    await page.addInitScript(() => { window.__list = 0; const tick = () => { const n = document.querySelector('[data-note-list]'); if (n?.getClientRects().length && document.querySelector('[data-nx-folder]')?.getClientRects().length && document.querySelector('[data-note-detail]')?.hidden) window.__list++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await page.route('**/__never__', r => r.abort());
    const opening = boot(page, { width, query: `&doc=${id}`, held: true });
    const s = await opening; s.srv.pass = r => r.ids?.has(id) && r.ids.size < 20;
    // 먼저 물은 것은 붙들려 있으므로 새로 고쳐 처음부터 본다
    await page.reload();
    await expect(page.locator('[data-basket-read-text]')).toContainText('가상 노트 301', { timeout: 20000 });
    expect(await page.evaluate(() => window.__list)).toBe(0);
    s.release();
  });
}

test('글을 못 받으면 나무는 그대로, 찾기는 실패를 말하고 [다시 시도]로 이어진다', async ({ page }) => {
  const { srv, release } = await boot(page, { held: false, data: manyNotes({ notes: 260, folders: 20, tops: 8, lines: 4 }) });
  srv.fail = wantsBody; await page.reload();
  await expect(page.locator('[data-nx-folder]').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-nx-title-wait]')).toHaveCount(0, { timeout: 10000 });
  await expect(page.locator('[data-note-list]')).not.toContainText('제목 없음');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:note-view', { detail: { view: 'calendar' } })));
  await expect(page.locator('[data-note-list-status]')).toContainText('불러오지 못했어요');
  srv.fail = null; await page.locator('[data-note-retry]').click();
  await expect(page.locator('[data-nt-cal-cell]').first()).toBeVisible();
  release();
});

test('다시 들어와 바뀐 것이 없으면 글을 다시 받지 않고 목록도 갈아 끼우지 않는다', async ({ page }) => {
  const { srv } = await boot(page, { held: false });
  await expect(page.locator('[data-nx-folder]').first()).toBeVisible({ timeout: 15000 });
  await expect.poll(() => srv.reads.filter(wantsBody).reduce((n, r) => n + (r.ids?.size || 0), 0)).toBeGreaterThanOrEqual(420);
  await page.waitForTimeout(500);
  await page.evaluate(() => { document.querySelector('[data-nx-folder]').dataset.same = '1'; window.KPTURouter.go('home'); });
  await page.waitForTimeout(300); srv.reads.length = 0;
  await chooseBasketKind(page, 'note');
  await expect.poll(() => srv.reads.length).toBeGreaterThan(0);
  await page.waitForTimeout(700);
  expect(srv.reads.filter(wantsBody)).toEqual([]);
  expect(await page.locator('[data-same]').count()).toBe(1);
  // 한 노트가 바뀌었으면 그것만 다시 받는다
  const n = srv.noteRows.find(x => x.id === NID(6)); Object.assign(n, { raw_text: '새로 고친 글', doc: null, updated_at: '2026-10-06T00:30:00.000+00:00' });
  await page.evaluate(() => window.KPTURouter.go('home')); await page.waitForTimeout(200);
  await chooseBasketKind(page, 'note');
  await expect.poll(() => srv.reads.filter(wantsBody).map(r => [...r.ids])).toEqual([[NID(6)]]);
});

test('보기를 바꾸면 긴 목록도 첫 화면이 먼저, 나머지 줄은 빠짐없이 같은 차례로 이어진다', async ({ page }) => {
  const { srv } = await boot(page, { held: false, data: manyNotes({ notes: 700, folders: 20, tops: 8, lines: 2 }) });
  await expect(page.locator('[data-nx-folder]').first()).toBeVisible({ timeout: 15000 });
  const sync = await page.evaluate(() => { document.querySelector('[data-note-view="list"]').click(); return document.querySelectorAll('#noteRows [data-nx-note]').length; });
  await expect(page.locator('#noteRows [data-nx-note]')).toHaveCount(700);
  if (sync) expect(sync).toBeLessThan(200);
  const ids = await page.evaluate(() => [...document.querySelectorAll('#noteRows [data-nx-note]')].map(e => e.dataset.nxNote));
  expect(ids).toEqual(srv.noteRows.map(n => n.id)); // 최근 고친 차례
  await viewBtn(page, 'folder').click();
  await expect(page.locator('[data-nx-folder]').first()).toBeVisible();
});

test('계정이 바뀐 뒤 늦게 온 앞 계정 글·목록은 버린다', async ({ page }) => {
  const { release, errors } = await boot(page);
  await expect(page.locator('[data-nx-folder]').first()).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => { const c = window.KPTURuntime.context.read(); Object.assign(c, { user: { ...c.user, id: 'other-user' }, workspace: { ...c.workspace, id: 'w2' } }); });
  const before = await page.evaluate(() => document.querySelector('[data-note-list]').textContent);
  release(); await page.waitForTimeout(600);
  expect(await page.evaluate(() => document.querySelector('[data-note-list]').textContent)).toBe(before);
  expect(errors).toEqual([]);
});

// 글을 잃는 길 막기(요청 4855번 검토): 들고 있는 글의 판은 updated_at과 따로 다니고, 글을 읽거나 쓰는 길은 '같은 판 글이 있는 줄'만 쓴다.
const readText = page => page.locator('[data-basket-read-text]');
const editField = page => page.locator('[data-note-detail] [data-note-body-field] .ProseMirror');
const ELSEWHERE = '다른 기기에서 고친 글';
async function allBodies(page, srv, count = 420) {
  await expect.poll(() => srv.reads.filter(wantsBody).reduce((n, r) => n + (r.ids?.size || 0), 0)).toBeGreaterThanOrEqual(count);
  await expect(page.locator('[data-nx-title-wait]')).toHaveCount(0);
  await page.waitForTimeout(300);
}
// 수정을 열 수 있으면 글을 덧붙여 저장해 본다(고치기 전에는 옛 글·빈 글로 열려 저장이 다른 글을 덮었다).
async function trySave(page, extra) {
  await noteMenuAction(page, 'data-note-edit', { width: 412 }).catch(() => {}); // 글을 못 받으면 메뉴가 열리지 않는다
  const opened = await editField(page).waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
  if (!opened) return false;
  await editField(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(extra);
  await page.locator('[data-note-detail] [data-note-save]').click();
  await page.waitForTimeout(600);
  return true;
}
const changeElsewhere = (srv, id) => Object.assign(srv.noteRows.find(x => x.id === id), { title: '다른 기기 제목', raw_text: ELSEWHERE, doc: null, updated_at: '2026-10-06T00:30:00.000+00:00' });

test('다른 기기가 고친 노트를 여기서 고정한 뒤 다시 열면 새 글이고, 저장해도 그 글을 덮지 않는다', async ({ page }) => {
  const { srv, errors } = await boot(page, { held: false, open: [FID(6)] });
  const id = NID(6); await expect(row(page, id)).toBeVisible({ timeout: 15000 });
  await allBodies(page, srv);
  changeElsewhere(srv, id);
  await page.locator(`[data-nx-note="${id}"]:visible`).first().evaluate(el => { const b = el.querySelector('[data-note-row-more]'); if (b) b.click(); else el.querySelector('[data-note-row]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 300 })); });
  await page.locator('#noteDocMenu').getByRole('button', { name: '고정', exact: true }).click();
  await expect.poll(() => srv.noteRows.find(n => n.id === id).metadata.pinned_at || '').not.toBe('');
  await page.waitForTimeout(300);
  await row(page, id).click();
  await expect(readText(page)).toContainText(ELSEWHERE, { timeout: 8000 });
  await expect(readText(page)).not.toContainText('6번째 줄');
  await trySave(page, ' 덧붙임');
  expect(srv.noteRows.find(n => n.id === id).raw_text).toContain(ELSEWHERE);
  expect(errors).toEqual([]);
});

for (const how of ['edit', 'record']) {
  test(`다시 읽는 사이 연 노트의 글을 못 받으면 빈 글로 고치지 않고 [다시 시도]로 받는다 (${how})`, async ({ page }) => {
    const data = manyNotes({ notes: 420, folders: 40, tops: 12, lines: 6 }), id = NID(6);
    if (how === 'record') Object.assign(data.noteRows.find(n => n.id === id), { record_kind: 'org' });
    const { srv, errors } = await boot(page, { held: false, open: [FID(6)], data });
    await expect(row(page, id)).toBeVisible({ timeout: 15000 });
    await allBodies(page, srv);
    changeElsewhere(srv, id);
    const isList = r => r.path === 'notes' && !r.ids && !/(^|,)raw_text(,|$)/.test(r.select);
    let releaseList; const listGate = new Promise(r => { releaseList = r; });
    const lists = srv.reads.filter(isList).length;
    srv.hold = r => (isList(r) ? listGate : undefined);
    await page.evaluate(() => window.KPTURouter.go('home')); await page.waitForTimeout(200);
    await chooseBasketKind(page, 'note');
    await expect.poll(() => srv.reads.filter(isList).length).toBeGreaterThan(lists);
    await row(page, id).click();
    await expect(readText(page)).toContainText('6번째 줄');
    srv.fail = wantsBody; srv.hold = null; releaseList();
    await page.waitForTimeout(1000);
    await expect(readText(page)).not.toContainText('본문이 없는');
    if (how === 'edit') await trySave(page, '새로 친 글');
    else {
      await page.locator('[data-note-detail] [data-note-add-record]').click();
      if (await editField(page).waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) { await page.keyboard.type('새로 친 기록'); await page.locator('[data-note-detail] [data-note-save]').click(); await page.waitForTimeout(600); }
    }
    expect(srv.noteRows.find(n => n.id === id).raw_text, '친 글만 남지 않음').toContain(ELSEWHERE);
    await expect(page.locator('[data-note-detail] [data-note-body-retry]')).toBeVisible();
    srv.fail = null; await page.locator('[data-note-detail] [data-note-body-retry]').click();
    await expect(readText(page)).toContainText(ELSEWHERE);
    expect(errors).toEqual([]);
  });
}

test("글이 덜 온 동안 '[['  목록에 제목 모르는 노트를 '노트'로 넣지 않는다", async ({ page }) => {
  const { srv, release, errors } = await boot(page, { open: [FID(6)] });
  const id = NID(6); await expect(row(page, id)).toBeVisible({ timeout: 15000 });
  srv.pass = r => r.ids?.has(id) && r.ids.size < 20;
  await row(page, id).click();
  await expect(readText(page)).toContainText('6번째 줄', { timeout: 8000 });
  await noteMenuAction(page, 'data-note-edit', { width: 412 });
  await editField(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' [[');
  const pick = page.locator('.ed-notelink');
  await expect(pick).toBeVisible();
  const names = await pick.locator('[data-ed-note-link]').allTextContents();
  expect(names.length).toBeGreaterThan(0);
  expect(names.filter(n => n === '노트' || n === '제목 없음')).toEqual([]);
  release();
  await page.keyboard.type('가상 노트 4 ');
  await expect(pick.locator('[data-ed-note-link]').first()).toBeVisible(); // 글이 오면 제목이 글에서 나오는 노트도 든다
  expect(errors).toEqual([]);
});

test('연 노트를 다른 기기가 고친 뒤 여기서 고정하면 읽기 화면도 새 글로, 못 받으면 [다시 시도]', async ({ page }) => {
  const { srv, errors } = await boot(page, { held: false, open: [FID(6)] });
  const id = NID(6); await expect(row(page, id)).toBeVisible({ timeout: 15000 });
  await allBodies(page, srv);
  await row(page, id).click();
  await expect(readText(page)).toContainText('6번째 줄');
  changeElsewhere(srv, id);
  srv.fail = wantsBody; // 먼저 못 받는 경우
  await page.locator('[data-note-detail] [data-note-more]').click();
  await page.locator('#noteDocMenu').getByRole('button', { name: '고정', exact: true }).click();
  await expect.poll(() => srv.noteRows.find(n => n.id === id).metadata.pinned_at || '').not.toBe('');
  await expect(page.locator('[data-note-detail] [data-note-body-retry]')).toBeVisible({ timeout: 8000 });
  await expect(readText(page)).not.toContainText('6번째 줄');
  srv.fail = null; await page.locator('[data-note-detail] [data-note-body-retry]').click();
  await expect(readText(page)).toContainText(ELSEWHERE);
  // 받을 수 있으면 [다시 시도] 없이 바로 새 글
  const n = srv.noteRows.find(x => x.id === id); Object.assign(n, { raw_text: '두 번째로 고친 글', doc: null, updated_at: '2026-10-06T01:30:00.000+00:00' });
  await page.locator('[data-note-detail] [data-note-more]').click();
  await page.locator('#noteDocMenu').getByRole('button', { name: /고정/ }).first().click();
  await expect(readText(page)).toContainText('두 번째로 고친 글', { timeout: 8000 });
  expect(errors).toEqual([]);
});

test("목록 '글자 수' 칸은 글이 안 온 줄을 0자로 보이지 않는다", async ({ page }) => {
  const { srv } = await boot(page, { width: 1280, held: false, open: [], prefs: { note_cols: ['chars', 'day'] } });
  srv.fail = wantsBody; await page.reload();
  const f = page.locator(`[data-nx-folder="${FID(6)}"]:visible`).first(); await expect(f).toBeVisible({ timeout: 15000 });
  await f.locator('[data-nx-open]').first().click();
  const cells = page.locator('[data-nx-note]:visible [data-nl-cell="chars"]');
  await expect(cells.first()).toBeAttached({ timeout: 10000 });
  const zero = await cells.evaluateAll(els => els.filter(e => e.textContent.trim() === '0').length);
  expect(zero).toBe(0);
});

// 이슈 4876번: 제목이 글에서 나오는 줄(AI 제목·제목 없음)의 글은 목록과 나란히 물어, 첫 나무 직후 폴더를 펼쳐도 응답을 한 번 더 기다리지 않는다. 받는 글은 늘지 않는다.
for (const width of [344, 412, 880, 1280]) {
  test(`첫 나무 직후 폴더를 펼치면 뒤에 묻는 글을 기다리지 않고 제목이 다 보이며, 같은 글을 두 번 받지 않는다 (${width})`, async ({ page }) => {
    // 목록을 받은 뒤에 묻는 글(id로 물음)은 모두 붙들어 둔다. 목록과 나란히 물은 것만 온다.
    const { srv, release, errors } = await boot(page, { width, passTitles: true });
    const f = page.locator(`[data-nx-folder="${FID(3)}"]:visible`).first(); await expect(f).toBeVisible({ timeout: 20000 });
    await (width >= 600 ? f.locator('.ft-tog') : f.locator('[data-nx-open]')).click();
    const inside = page.locator(`[data-nx-note][data-ft-parent="${FID(3)}"]:visible`); await expect(inside.first()).toBeVisible();
    await expect(page.locator(`[data-ft-parent="${FID(3)}"] [data-nx-title-wait]`)).toHaveCount(0);
    release();
    await expect.poll(() => new Set(srv.reads.filter(wantsBody).flatMap(r => [...r.ids])).size, { timeout: 15000 }).toBe(srv.noteRows.length);
    await page.waitForTimeout(300);
    const got = srv.reads.filter(wantsBody), asked = got.flatMap(r => [...r.ids]);
    expect(got.filter(r => r.titles).length).toBe(1); expect(asked.length, '두 번 물은 글이 없다').toBe(srv.noteRows.length);
    expect(errors).toEqual([]);
  });
}
