import { test, expect } from '@playwright/test';
import { bootLibrary, libFolder, menuButton, folderMenuItem, press, SB } from './helpers/library-folder-server.mjs';
import { expandLibraryTree } from './helpers/library-tree.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
import { holdCell } from './helpers/photo-hold.mjs';
import { folderSheet, sheetRow, sheetGo } from './helpers/folder-sheet.mjs';

// UI-바로반영(요청 #3885) 남은 곳: 업무 자료 폴더 이름·색·이름 순 정리, 노트 폴더 순서, 사진 여러 장 옮기기·폴더 삭제, 구글 드라이브 폴더 이름·새 폴더.
// 흉내 서버가 쓰기 답을 붙잡은 동안(hold) 이미 바뀌어 보이는지, 거절하면 제자리로 돌아오고 [다시 시도]가 뜨는지 본다. 이름은 모두 지어낸 것.
test.use({ hasTouch: false });
const notice = page => page.locator('#kptuNotice'), failed = page => page.locator('#kptuNotice.error');
const retry = page => failed(page).getByRole('button', { name: '다시 시도' });
// 쓰기를 붙잡는 문: held에 쌓고, open()을 부를 때까지 답하지 않는다.
function gate() {
  let go; const wait = new Promise(r => { go = r; }), g = { held: [], deny: false, wait, open: ({ deny = false } = {}) => { g.deny = deny; go(); } };
  return g;
}
async function holdRest(page, path, answer = { status: 400, body: { code: '23514', message: 'LIB_FOLDER_DEPTH: folders are limited' } }) {
  const g = gate();
  await page.route(u => u.origin === SB && u.pathname === path, async route => {
    if (route.request().method() === 'GET') return route.fallback();
    g.held.push(route.request().postDataJSON()); await g.wait;
    return g.deny ? route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) }) : route.fallback();
  });
  return g;
}

// ---- 업무 자료 ----
const FOLDERS = [libFolder('par', null, { name: '가상 묶음', sort_order: 1024, color: null }), libFolder('k10', null, { name: '가상 10차', parent_id: 'par', sort_order: 1024 }), libFolder('k2', null, { name: '가상 2차', parent_id: 'par', sort_order: 2048 }), libFolder('k1', null, { name: '가상 1차', parent_id: 'par', sort_order: 3072 })];
const nav = (page, id) => page.locator(`#libraryFolderNav [data-lu-nav="${id}"]`);
const kids = page => page.locator('#libraryFolderNav [data-lu-nav^="k"]').evaluateAll(els => els.map(e => e.dataset.luNav));
const status = page => page.locator('#libraryFolderStatusLine');
async function library(page) {
  const got = await bootLibrary(page, 1280, { folders: FOLDERS, items: [], group: '폴더' });
  await expandLibraryTree(page);
  return got;
}
async function menuOf(page, id) { await nav(page, id).click({ button: 'right' }); await expect(page.locator('#luFolderMenu')).toBeVisible(); }
async function rename(page, id, to) {
  await menuOf(page, id); await page.locator('#luFolderMenu [data-lu-folder-action="rename"]').click();
  const input = page.locator('.lu-folder-rename'); await input.fill(to); await input.press('Enter');
}

for (const deny of [false, true]) test(`업무 자료 폴더 이름: 서버 답 전에 바뀌고 ${deny ? '거절되면 옛 이름으로' : '이어 바꾸면 마지막 이름이 남는다'}`, async ({ page }) => {
  const { s, errors } = await library(page), hold = await holdRest(page, '/rest/v1/app_library_folders');
  await rename(page, 'par', '가상 새 이름');
  await expect(nav(page, 'par')).toContainText('가상 새 이름');
  await expect(status(page)).toContainText('이름을 바꿨어요');
  await expect.poll(() => hold.held.length).toBe(1);
  expect(s.folders.find(f => f.id === 'par').name).toBe('가상 묶음');
  if (!deny) { await rename(page, 'par', '가상 또 바꿈'); await expect(nav(page, 'par')).toContainText('가상 또 바꿈'); }
  hold.open({ deny });
  if (deny) { await expect(nav(page, 'par')).toContainText('가상 묶음'); await expect(retry(page)).toBeVisible(); await expect(status(page)).not.toContainText('바꿨어요'); }
  else { await expect.poll(() => s.folders.find(f => f.id === 'par').name).toBe('가상 또 바꿈'); await expect(nav(page, 'par')).toContainText('가상 또 바꿈'); expect(hold.held.map(b => b.name)).toEqual(['가상 새 이름', '가상 또 바꿈']); }
  expect(errors).toEqual([]);
});

for (const deny of [false, true]) test(`업무 자료 폴더 색: 서버 답 전에 칠해지고 ${deny ? '거절되면 처음 색으로' : '그대로 남는다'}`, async ({ page }) => {
  const { s, errors } = await library(page), hold = await holdRest(page, '/rest/v1/rpc/app_library_folder_set_color', { status: 500, body: { code: 'XX000', message: 'boom' } });
  await menuOf(page, 'par'); await page.locator('#luFolderMenu [data-lu-folder-action="paint"]').click();
  await page.locator('#luFolderMenu .fl-choice').getByRole('radio', { name: '자주', exact: true }).click();
  const mark = page.locator('#libraryFolderNav .ft-row', { has: page.locator('[data-lu-nav="par"]') }).locator('[data-fc]');
  await expect(mark.first()).toBeVisible();
  await expect.poll(() => hold.held.length).toBe(1);
  hold.open({ deny });
  if (deny) { await expect(mark).toHaveCount(0); await expect(failed(page)).toContainText('폴더 색을 저장하지 못했어요'); }
  else { await expect.poll(() => s.folders.find(f => f.id === 'par').color > 0).toBe(true); await expect(mark.first()).toBeVisible(); }
  expect(errors).toEqual([]);
});

for (const deny of [false, true]) test(`업무 자료 [이름 순으로 정리]: 서버 답 전에 늘어서고 ${deny ? '거절되면 처음 순서로' : '되돌리기도 바로 된다'}`, async ({ page }) => {
  const { s, errors } = await library(page), hold = await holdRest(page, '/rest/v1/app_library_folders');
  await page.locator('#libraryFolderNav [data-lu-nav-tog="par"]').click(); // 왼쪽 나무의 하위 폴더 줄을 펼친다
  await expect.poll(() => kids(page)).toEqual(['k10', 'k2', 'k1']);
  await menuOf(page, 'par'); await folderMenuItem(page, '이름 순으로 정리').click();
  await expect.poll(() => kids(page)).toEqual(['k1', 'k2', 'k10']);
  await expect.poll(() => hold.held.length).toBe(1);
  expect(s.folders.filter(f => f.parent_id === 'par').map(f => f.sort_order)).toEqual([1024, 2048, 3072]);
  if (!deny) { await status(page).locator('.lu-undo').click(); await expect.poll(() => kids(page)).toEqual(['k10', 'k2', 'k1']); }
  hold.open({ deny });
  await expect.poll(() => kids(page)).toEqual(['k10', 'k2', 'k1']);
  if (deny) await expect(retry(page)).toBeVisible(); else await expect(status(page)).toContainText('되돌렸어요');
  expect(s.folders.filter(f => f.parent_id === 'par').map(f => f.sort_order)).toEqual([1024, 2048, 3072]);
  expect(errors).toEqual([]);
});

// ---- 노트 폴더 순서 ----
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function openNotes(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const folders = [1, 2, 3].map(n => ({ id: U(n), workspace_id: 'w', parent_id: null, name: `가상 폴더 ${n}`, sort_order: n * 1024, created_at: '2026-10-01T00:00:00Z', color: null, note_sort: null }));
  // 폴더 표가 생기기 전 노트(이름만): 폴더 순서를 바꾸면 id를 적어 준다.
  const notes = [{ id: 'n1', workspace_id: 'w', kind: 'note', title: '가상 노트', raw_text: '본문', occurred_at: '2026-10-11T01:00:00Z', created_at: '2026-10-11T01:00:00Z', updated_at: '2026-10-11T01:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder: '가상 폴더 3' } }];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const kind = new URL(r.request().url()).searchParams.get('kind') || ''; if (kind && !kind.includes('note')) return r.fulfill({ json: [] });
    if (r.request().method() === 'PATCH') Object.assign(notes[0], r.request().postDataJSON());
    return r.fulfill({ json: structuredClone(notes) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => {
    const req = r.request(), id = (new URL(req.url()).searchParams.get('id') || '').replace(/^eq\./, ''), hit = folders.filter(f => !id || f.id === id);
    if (req.method() === 'PATCH') hit.forEach(f => Object.assign(f, req.postDataJSON()));
    return r.fulfill({ json: structuredClone(hit).sort((a, b) => a.sort_order - b.sort_order) });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({ json: [] }) : r.fallback());
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect.poll(() => folderOrder(page)).toEqual([1, 2, 3]);
  return { folders, notes, errors };
}
const folderOrder = page => page.locator('[data-nx-tree] [data-nx-folder]').evaluateAll(els => els.map(e => Number(e.dataset.nxFolder.slice(-3))).filter(Boolean));
async function folderUp(page, n) { await page.locator(`[data-nx-tree] [data-nx-folder="${U(n)}"] [data-nx-open]`).focus(); await page.keyboard.press('Alt+ArrowUp'); }

for (const deny of [false, true]) test(`노트 폴더 순서: 서버 답 전에 바뀌고 이어 바꿔도 순서가 뒤집히지 않으며 ${deny ? '거절되면 처음 순서로' : '되돌리기도 바로 된다'}`, async ({ page }) => {
  const { folders, notes, errors } = await openNotes(page), hold = await holdRest(page, '/rest/v1/app_note_folders', { status: 500, body: { code: 'XX000', message: 'boom' } });
  await folderUp(page, 3);
  await expect.poll(() => folderOrder(page)).toEqual([1, 3, 2]);
  await expect(notice(page)).toContainText('폴더 순서를 바꿨어요');
  await expect.poll(() => hold.held.length).toBe(1);
  expect(folders.map(f => f.sort_order)).toEqual([1024, 2048, 3072]);
  expect(notes[0].metadata.folder_id).toBe(U(3)); // 이름만 있던 노트가 폴더 줄보다 먼저 id를 받았다
  await folderUp(page, 3); // 앞 저장이 끝나기 전에 한 번 더
  await expect.poll(() => folderOrder(page)).toEqual([3, 1, 2]);
  if (!deny) { await page.keyboard.press('Control+z'); await expect.poll(() => folderOrder(page)).toEqual([1, 3, 2]); }
  hold.open({ deny });
  if (deny) { await expect.poll(() => folderOrder(page)).toEqual([1, 2, 3]); await expect(failed(page)).toBeVisible(); expect(folders.map(f => f.sort_order)).toEqual([1024, 2048, 3072]); }
  else {
    await expect.poll(() => hold.held.length).toBe(3);
    await expect.poll(() => folders.slice().sort((a, b) => a.sort_order - b.sort_order).map(f => f.id)).toEqual([U(1), U(3), U(2)]);
    expect(await folderOrder(page)).toEqual([1, 3, 2]);
  }
  expect(errors).toEqual([]);
});

// ---- 사진(원드라이브·구글 드라이브) ----
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const WRITES = ['photos-move', 'folder-delete', 'move', 'folder-create', 'folder-rename', 'folder-trash'];
async function photos(page) {
  const s = { errors: [], g: null, writes: [], partial: [],
    od: { folders: [{ id: 'A', name: '가상 가', parent_id: 'T' }, { id: 'A1', name: '가상 안쪽', parent_id: 'A' }, { id: 'B', name: '가상 나', parent_id: 'T' }], media: ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({ id, parent: 'A', day: `2026-10-2${8 - i}` })) },
    gd: { folders: [{ id: 'G1', name: '가상 하나', enabled: true }, { id: 'G2', name: '가상 둘', enabled: true }], photos: ['q1', 'q2'].map((id, i) => ({ id, folder: 'G1', name: id + '.jpg', day: `2026-10-1${8 - i}`, taken_at: `2026-10-1${8 - i}T03:00:00+00:00`, size_bytes: 10 + i, video: false, approx: false })) } };
  page.on('pageerror', e => s.errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await installViewPrefsServer(page, { photo_sources_pc: { onedrive: true, phone: false, gdrive: true } });
  const list = (r, json, code = 200) => r.fulfill({ status: code, json });
  // 쓰기는 s.g(문)가 있으면 열릴 때까지 답하지 않는다. 거절이면 아무것도 바꾸지 않는다.
  const write = async (r, body, apply) => { s.writes.push(body); const g = s.g; if (g) { g.held.push(body); await g.wait; if (g.deny) return list(r, { ok: false, error: 'denied' }, 403); } return list(r, { ok: true, ...apply() }); };
  await openHome(page, { beforeLoad: async () => {
    for (const p of ['app_diary_stars', 'app_photo_tags', 'app_photo_tag_items']) await page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + p, r => list(r, []));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => list(r, ['calls', 'gdrive_photos']));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON(), { od } = s;
      const total = id => od.media.filter(m => m.parent === id).length + od.folders.filter(f => f.parent_id === id).reduce((n, f) => n + total(f.id), 0);
      if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (body.action === 'status') return list(r, { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true, whole: true });
      if (body.action === 'sync') return list(r, { more: false, indexing: false });
      if (body.action === 'months') return list(r, { months: {}, total: 0 });
      if (body.action === 'library') return list(r, { items: od.media.filter(m => !body.folder_id || m.parent === body.folder_id).map(m => ({ id: m.id, name: m.id + '.jpg', day: m.day, taken_at: m.day + 'T03:00:00Z', kind: 'photo' })), next_cursor: null, indexing: false });
      if (body.action === 'folders-tree') return list(r, { top: { id: 'T', name: '가상 카메라', count: 0, total: total('T'), enabled: true }, folders: od.folders.map(f => ({ ...f, enabled: true, count: 0, total: total(f.id) })), indexing: false, whole: true });
      if (body.action === 'photos-move') return write(r, body, () => {
        const failed = Object.fromEntries(body.ids.filter(id => s.partial.includes(id)).map(id => [id, 'busy'])), moved = [];
        for (const id of body.ids) if (!failed[id]) { const m = od.media.find(x => x.id === id); moved.push({ id, from: m.parent }); m.parent = body.parent_id; }
        return { moved, failed };
      });
      if (body.action === 'folder-delete') return write(r, body, () => { od.folders = od.folders.filter(f => f.id !== body.folder_id && f.parent_id !== body.folder_id); return {}; });
      return list(r, { error: 'action_invalid' }, 400);
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', async r => {
      const body = r.request().postDataJSON(), { gd } = s, find = id => gd.folders.find(f => f.id === id);
      if (body.action === 'thumb') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (body.action === 'status') return list(r, { ok: true, scope: true, folders_on: 2, synced_at: null });
      if (body.action === 'sync') return list(r, { ok: true, photos: 0, partial: 0 });
      if (body.action === 'folders') return list(r, { ok: true, parent: body.parent, name: '', up: null, complete: true, total: gd.photos.length, folders: body.parent === 'root' ? gd.folders.map(f => ({ ...f, count: f.enabled ? gd.photos.filter(p => p.folder === f.id).length : null })) : [] });
      if (body.action === 'list') return list(r, { ok: true, items: gd.photos, more: false });
      if (WRITES.includes(body.action)) return write(r, body, () => {
        if (body.action === 'move') { for (const p of gd.photos) if (body.ids.includes(p.id)) p.folder = body.to; return { moved: body.ids, failed: [] }; }
        if (body.action === 'folder-create') { const f = { id: 'G9', name: body.name, enabled: false }; gd.folders.push(f); return f; }
        if (body.action === 'folder-rename') { find(body.id).name = body.name; return { name: body.name }; }
        gd.folders = gd.folders.filter(f => f.id !== body.id); return {};
      });
      return list(r, { ok: false, error: 'action_invalid' }, 400);
    });
  } });
  await clickView(page, 'photos');
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
  await expect(od(page, 'A')).toBeVisible();
  return s;
}
const root = page => page.locator('#photosRoot'), tree = page => root(page).locator('[data-photos-fx-tree]');
const od = (page, id) => tree(page).locator(`[data-photos-folder="${id}"]`), gd = (page, id) => tree(page).locator(`[data-photos-gf="${id}"]`);
const shown = page => root(page).locator('[data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosId));
const block = s => (s.g = gate());
async function toFolder(page, ids, to) { // 끌어 놓기(고르지 않은 칸 하나씩)
  for (const id of ids) await root(page).locator(`[data-photos-id="${id}"]`).dragTo(od(page, to).locator('.ft-main'));
}
async function pick(page, ids) { // 첫 칸을 꾹 눌러 고르기, 나머지는 누르기
  const cell = id => root(page).locator(`[data-photos-id="${id}"]`);
  await holdCell(page, cell(ids[0])); for (const id of ids.slice(1)) await cell(id).click();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText(`${ids.length}개 선택됨`);
}
async function viaMenu(page, row, button) { await row.locator('.ft-name').click({ button: 'right' }); await page.locator(`[${button}]:visible`).click(); }
const enter = (page, row) => row.locator('.ft-main').click();

test('원드라이브 사진: 끌어 놓으면 서버 답 전에 빠지고, 이어 옮긴 것도 순서대로 들어가며, 되돌리기도 바로 된다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await enter(page, od(page, 'A'));
  await expect.poll(() => shown(page)).toEqual(['p1', 'p2', 'p3', 'p4']);
  await toFolder(page, ['p2'], 'B');
  await expect.poll(() => shown(page)).toEqual(['p1', 'p3', 'p4']);
  await expect(notice(page)).toContainText("1장을 '가상 나'(으)로 옮겼어요");
  await toFolder(page, ['p3'], 'B'); // 앞 저장이 끝나기 전 두 번째 끌기
  await expect.poll(() => shown(page)).toEqual(['p1', 'p4']);
  await expect.poll(() => g.held.length).toBe(1); // 하나씩 차례로
  await page.locator('.kptu-notice-undo').click();
  await expect.poll(() => shown(page)).toEqual(['p1', 'p3', 'p4']); // 되돌린 것은 처음 자리로
  expect(s.od.media.every(m => m.parent === 'A')).toBe(true);
  g.open();
  await expect.poll(() => s.writes.map(w => [w.ids.join(), w.parent_id].join('→'))).toEqual(['p2→B', 'p3→B', 'p3→A']);
  await expect(od(page, 'B').locator('.ft-num')).toHaveText('1'); // 다 들어간 뒤 장수를 다시 읽음
  expect(await shown(page)).toEqual(['p1', 'p3', 'p4']);
  expect(s.errors).toEqual([]);
});

test('원드라이브 사진: 거절되면 제자리로 돌아오고 [다시 시도], 일부만 거절되면 그것만 돌아온다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await enter(page, od(page, 'A'));
  await expect.poll(() => shown(page)).toEqual(['p1', 'p2', 'p3', 'p4']);
  await toFolder(page, ['p2'], 'B');
  await expect.poll(() => shown(page)).toEqual(['p1', 'p3', 'p4']);
  await expect.poll(() => g.held.length).toBe(1);
  g.open({ deny: true });
  await expect.poll(() => shown(page)).toEqual(['p1', 'p2', 'p3', 'p4']);
  s.g = null; await retry(page).click();
  await expect.poll(() => s.od.media.filter(m => m.parent === 'B').map(m => m.id)).toEqual(['p2']);
  await expect.poll(() => shown(page)).toEqual(['p1', 'p3', 'p4']);
  await expect(od(page, 'B').locator('.ft-num')).toHaveText('1'); // 다 들어가고 다시 그린 뒤
  // 셋을 골라 [옮기기]: p3만 서버가 못 옮긴다.
  s.partial = ['p3']; const g2 = block(s);
  await pick(page, ['p1', 'p3', 'p4']); await root(page).locator('[data-photos-act-move]').click();
  await expect(folderSheet(page)).toBeVisible(); await sheetRow(page, '가상 나').click(); await sheetGo(page).click();
  await expect.poll(() => shown(page)).toEqual([]);
  g2.open();
  await expect.poll(() => shown(page)).toEqual(['p3']);
  await expect(failed(page)).toContainText("2장을 '가상 나'(으)로 옮겼어요 · 1장은 못 옮겼어요");
  expect(s.errors).toEqual([]);
});

test('원드라이브 사진: 옮기는 중에 받는 폴더를 열면 다 들어간 뒤의 목록이 보인다(옛 목록·멈춘 기다림 없음)', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await enter(page, od(page, 'A'));
  await expect.poll(() => shown(page)).toEqual(['p1', 'p2', 'p3', 'p4']);
  await toFolder(page, ['p2'], 'B');
  await expect.poll(() => g.held.length).toBe(1);
  await enter(page, od(page, 'B'));
  g.open();
  await expect.poll(() => shown(page)).toEqual(['p2']);
  await enter(page, od(page, 'A'));
  await expect.poll(() => shown(page)).toEqual(['p1', 'p3', 'p4']);
  expect(s.errors).toEqual([]);
});

for (const deny of [false, true]) test(`원드라이브 폴더 삭제: 확인 뒤 바로 빠지고 ${deny ? '거절되면 하위 폴더·보던 자리·사진까지 되살아난다' : '서버에서도 삭제된다'}`, async ({ page }) => {
  const s = await photos(page), g = block(s);
  await enter(page, od(page, 'A'));
  await expect.poll(() => shown(page)).toEqual(['p1', 'p2', 'p3', 'p4']);
  await viaMenu(page, od(page, 'A'), 'data-fm-delete');
  await expect(page.locator('.kptu-ask')).toContainText("'가상 가' 폴더를 삭제할까요?"); // 확인 창은 그대로
  expect(s.writes).toEqual([]); await expect(od(page, 'A')).toBeVisible();
  await page.locator('.kptu-ask').getByRole('button', { name: '삭제', exact: true }).click();
  await expect(od(page, 'A')).toHaveCount(0);
  await expect.poll(() => g.held.length).toBe(1);
  expect(s.od.folders).toHaveLength(3);
  g.open({ deny });
  if (deny) {
    await expect(od(page, 'A')).toBeVisible(); await expect(root(page).locator('[data-photos-folder="A1"]').first()).toBeVisible(); await expect(retry(page)).toBeVisible();
    await expect(od(page, 'A')).toHaveClass(/ft-current/); await expect.poll(() => shown(page)).toEqual(['p1', 'p2', 'p3', 'p4']);
  } else { await expect.poll(() => s.od.folders.map(f => f.id)).toEqual(['B']); await expect(od(page, 'B')).toBeVisible(); await expect(od(page, 'A')).toHaveCount(0); }
  expect(s.errors).toEqual([]);
});

test('원드라이브 폴더 삭제: 그 폴더에서 빼낸 사진이 아직 서버에 남았으면 끝나기를 기다렸다 묻는다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await enter(page, od(page, 'A'));
  await expect.poll(() => shown(page)).toEqual(['p1', 'p2', 'p3', 'p4']);
  await toFolder(page, ['p2'], 'B');
  await expect.poll(() => g.held.length).toBe(1);
  await viaMenu(page, od(page, 'A'), 'data-fm-delete');
  await expect(page.locator('#photosFolderMenu')).toBeHidden();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  g.open();
  await expect(page.locator('.kptu-ask')).toContainText('안의 사진 3장'); // 옮긴 한 장이 빠진 수
  expect(s.errors).toEqual([]);
});

for (const deny of [false, true]) test(`구글 드라이브 폴더: 이름·새 폴더·삭제가 바로 보이고 ${deny ? '거절되면 제자리로' : '그대로 남는다'}`, async ({ page }) => {
  const s = await photos(page), settle = async (g, n = 1) => { await expect.poll(() => g.held.length).toBe(n); g.open({ deny }); };
  await expect(gd(page, 'G1')).toBeVisible();
  let g = block(s);
  await viaMenu(page, gd(page, 'G1'), 'data-gfm-rename');
  await root(page).locator('[data-photos-name-input]').fill('가상 새 이름'); await root(page).locator('[data-photos-name-ok]').click();
  await expect(gd(page, 'G1')).toContainText('가상 새 이름');
  await settle(g);
  if (deny) { await expect(gd(page, 'G1')).toContainText('가상 하나'); await expect(retry(page)).toBeVisible(); }
  else { await expect.poll(() => s.gd.folders[0].name).toBe('가상 새 이름'); await expect(gd(page, 'G1')).toContainText('가상 새 이름'); }
  g = block(s);
  await tree(page).locator('[data-photos-gf-new]').click();
  await root(page).locator('[data-photos-name-input]').fill('가상 셋'); await root(page).locator('[data-photos-name-ok]').click();
  const made = tree(page).locator('[data-photos-gf]', { hasText: '가상 셋' });
  await expect(made).toBeVisible(); await expect(made).toHaveAttribute('inert', ''); // 답이 올 때까지 누를 수 없다
  await settle(g);
  if (deny) { await expect(made).toHaveCount(0); await expect(retry(page)).toBeVisible(); }
  else { await expect(gd(page, 'G9')).toBeVisible(); await expect(made).toHaveCount(1); await expect(made).not.toHaveAttribute('inert', ''); }
  g = block(s);
  await viaMenu(page, gd(page, 'G2'), 'data-gfm-delete');
  await page.locator('.kptu-ask').getByRole('button', { name: '드라이브 휴지통으로' }).click();
  await expect(gd(page, 'G2')).toHaveCount(0);
  await settle(g);
  if (deny) { await expect(gd(page, 'G2')).toBeVisible(); await expect(retry(page)).toBeVisible(); expect(s.gd.folders.map(f => f.id)).toEqual(['G1', 'G2']); }
  else { await expect.poll(() => s.gd.folders.map(f => f.id)).toEqual(['G1', 'G9']); await expect(gd(page, 'G2')).toHaveCount(0); }
  expect(s.errors).toEqual([]);
});

for (const deny of [false, true]) test(`구글 드라이브 사진 여러 장: 바로 빠지고 ${deny ? '거절되면 제자리로' : '받는 폴더에 보인다'}`, async ({ page }) => {
  const s = await photos(page), g = block(s);
  await enter(page, gd(page, 'G1'));
  await expect.poll(() => shown(page)).toEqual(['gd:q1', 'gd:q2']);
  await pick(page, ['gd:q1', 'gd:q2']); await root(page).locator('[data-photos-act-move]').click();
  await expect(folderSheet(page)).toBeVisible(); await sheetRow(page, '가상 둘').click(); await sheetGo(page).click();
  await expect.poll(() => shown(page)).toEqual([]);
  await expect.poll(() => g.held.length).toBe(1);
  g.open({ deny });
  if (deny) { await expect.poll(() => shown(page)).toEqual(['gd:q1', 'gd:q2']); await expect(retry(page)).toBeVisible(); }
  else { await expect.poll(() => s.gd.photos.map(p => p.folder)).toEqual(['G2', 'G2']); await enter(page, gd(page, 'G2')); await expect.poll(() => shown(page)).toEqual(['gd:q1', 'gd:q2']); }
  expect(s.errors).toEqual([]);
});
