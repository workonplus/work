import { test, expect } from '@playwright/test';
import { bootLibrary, libFolder, menuButton, folderMenuItem, press } from './helpers/library-folder-server.mjs';
import { expandLibraryTree } from './helpers/library-tree.mjs';
import { notice, failed, retry, holdRest, U, openNotes, folderOrder, folderUp, photos, root, tree, od, gd, shown, block, toFolder, pick, viaMenu, enter } from './helpers/move-at-once-server.mjs';
import { folderSheet, sheetRow, sheetGo } from './helpers/folder-sheet.mjs';

// UI-바로반영(요청 #3885) 남은 곳: 업무 자료 폴더 이름·색·이름 순 정리, 노트 폴더 순서, 사진 여러 장 옮기기·폴더 삭제, 구글 드라이브 폴더 이름·새 폴더.
// 흉내 서버가 쓰기 답을 붙잡은 동안(hold) 이미 바뀌어 보이는지, 거절하면 제자리로 돌아오고 [다시 시도]가 뜨는지 본다. 이름은 모두 지어낸 것.
test.use({ hasTouch: false });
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
