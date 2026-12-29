import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { folderSheet, sheetRow, sheetGo, pickInSheet } from './helpers/folder-sheet.mjs';
import { openNoteBlankMenu, noteBlankPoint } from './helpers/note-blank-menu.mjs';
import { closeNote } from './helpers/note-close.mjs';
import { openNoteFolderMenu, enterNoteFolder } from './helpers/note-row-menu.mjs';
import { noteViewOpen } from './helpers/note-view.mjs';

// NOTE-추가폴더표시 → NOTE-탐색기 (2026-10-28) → NQ1(2026-12-09, 노트 입력 줄 없앰): a NEW note goes into the entered folder
// (folder ⋯ [이 폴더로 들어가기]); the big write window's [폴더 ▾] shows it and can pick another (the shared folder sheet).
// A new note is put there with the folder id and name. PC 1280 and phone 390.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function fixture(page, width, made = null) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], writes = [], failOnce = new Set();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await openHome(page);
  const row = (id, title, updated_at, metadata = {}) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: updated_at, created_at: updated_at, updated_at, archived_at: null, ai_export_allowed: true, attachments: [], metadata });
  const rows = made ? made(row) : [
    row('n1', '가 노트', '2026-10-16T01:00:00Z', { tasks: [{ task_id: 't1' }] }),
    row('n2', '나 노트', '2026-10-12T01:00:00Z'),
    row('n3', '다 노트', '2026-10-10T01:00:00Z'),
  ];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const metaOk = (x, key) => !q.has('metadata->>' + key) || (q.get('metadata->>' + key) === 'is.null' ? x.metadata[key] == null : 'eq.' + x.metadata[key] === q.get('metadata->>' + key));
    const pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'))
      && (!q.get('updated_at') || 'eq.' + x.updated_at === q.get('updated_at')) && metaOk(x, 'pinned_at') && metaOk(x, 'folder');
    if (req.method() === 'GET') return r.fulfill({ json: rows.filter(pick).slice(Number(q.get('offset') || 0)).map(x => structuredClone(x)) });
    if (req.method() === 'PATCH') {
      const id = (q.get('id') || '').slice(3);
      if (failOnce.has(id)) { failOnce.delete(id); return r.fulfill({ status: 503, json: { message: 'busy' } }); }
      const body = req.postDataJSON(); writes.push({ query: Object.fromEntries(q), body });
      const hit = rows.filter(pick); hit.forEach(x => Object.assign(x, structuredClone(body))); return r.fulfill({ json: hit.map(x => structuredClone(x)) });
    }
    if (req.method() === 'POST') { const body = req.postDataJSON(); writes.push({ method: 'POST', body }); const x = { ...row('n-new', body.title, '2026-10-20T01:00:00Z'), raw_text: body.raw_text }; rows.unshift(x); return r.fulfill({ status: 201, json: [structuredClone(x)] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  const folders = [{ id: U(1), workspace_id: 'w', parent_id: null, name: '회의', sort_order: 1024, created_at: '2026-10-01T00:00:00Z' }, { id: U(2), workspace_id: 'w', parent_id: null, name: '개발', sort_order: 2048, created_at: '2026-10-01T00:00:00Z' }];
  // S61-46: [새 폴더]는 노트 폴더 표에 한 줄 POST(return=representation) — 같은 서버 길.
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ json: structuredClone(folders) });
    if (req.method() === 'POST') { const body = req.postDataJSON(); writes.push({ method: 'POST', folder: true, body }); const x = { id: U(9), workspace_id: 'w', parent_id: body.parent_id ?? null, name: body.name, sort_order: body.sort_order, created_at: '2026-11-14T00:00:00Z' }; folders.push(x); return r.fulfill({ status: 201, json: [structuredClone(x)] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page,'note');
  // 10/28 17:55: the phone's first screen is the folder list (no note rows), so wait on the count in the head.
  await expect(page.locator('[data-nx-count]')).toHaveText(`노트 · ${rows.length}`);
  return { rows, writes, errors, failOnce };
}

const press = async (page, l, width) => { await expect(l).toBeVisible(); if (width < 761) await l.tap(); else await l.click(); };
// NQ1: 새 노트는 보기 탭 줄 [+ 새 노트] → 큰 쓰기 창. 폴더는 창 [폴더 ▾](data-edw-folder).
const newWin = async (page, width) => { await press(page, page.locator('[data-note-list] [data-note-new]'), width); await expect(page.locator('#edWindow')).toBeVisible(); };
const winFolder = page => page.locator('#edWindow [data-edw-folder]');
// S69-62: [폴더 ▾] = [파일] '옮길 곳' 창과 같은 창. 줄 누르기 = 고르기, [이 폴더로 정하기]로만 정한다. 맨 위 줄 '노트' = 폴더 없음.
const picker = page => folderSheet(page);
async function saveWin(page, title) {
  const w = page.locator('#edWindow');
  await w.locator('[data-edw-title]').fill(title);
  await w.locator('.ed-window-body .ProseMirror').click(); await page.keyboard.type('합성 본문');
  await w.locator('[data-edw-save]').click();
  await expect(w).toHaveCount(0);
}

for (const width of [1280, 390]) test(`the write window [폴더 ▾] names the folder a new note goes into and picks another ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  // At the top: 폴더 없음.
  await newWin(page, width);
  await expect(winFolder(page)).toHaveText('폴더 없음 ▾');
  await page.locator('#edWindow [data-edw-cancel]').click();
  await expect(page.locator('#edWindow')).toHaveCount(0);
  // Entering a folder → that folder.
  await openNoteFolderMenu(page, U(2), { tap: width < 761 });
  await press(page, page.locator('#noteDocMenu [data-nx-enter]'), width);
  await newWin(page, width);
  await expect(winFolder(page)).toHaveText('개발 ▾');
  // [폴더 ▾] opens the shared folder list; picking 회의 changes this new note only.
  await press(page, winFolder(page), width);
  await expect(picker(page)).toBeVisible();
  await expect(sheetGo(page)).toHaveText('이 폴더로 정하기');
  await pickInSheet(page, ['회의'], { go: false });
  await expect(winFolder(page)).toHaveText('개발 ▾'); // 고르기만으로는 바뀌지 않는다
  await sheetGo(page).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(winFolder(page)).toHaveText('회의 ▾');
  // The new note goes into 회의 with the folder id and name (one metadata write after the save).
  await saveWin(page, '새 노트 글');
  await expect.poll(() => f.rows.find(r => r.id === 'n-new')?.metadata).toEqual({ folder_id: U(1), folder: '회의' });
  expect(f.errors).toEqual([]);
});

// NOTE-폴더메뉴새노트(11/07): 폴더 줄 ⋯ 맨 위 [새 노트] → 기존 새 노트 창이 그 폴더가 골라진 채로 열리고, 저장하면 그 폴더에 들어간다.
// 폴더 안 화면의 머리 ⋯ 에도 같은 이름 [새 노트](NN1 2026-12-08: 옛 '이 폴더에 새 노트'를 '새 노트' 하나로 통일). 폰 412 · PC 1280.
for (const width of [1280, 412]) test(`folder ⋯ [새 노트] opens the new note window in that folder and saves there ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  const win = page.locator('#edWindow');
  await openNoteFolderMenu(page, U(2), { tap: width < 761 });
  // UI-폴더이름펼치기(사용자 11/24 18:09): 폴더 ⋯ 첫 줄은 [이 폴더로 들어가기], 그다음 [새 노트].
  await expect(page.locator('#noteDocMenu button').first()).toHaveText('이 폴더로 들어가기');
  await expect(page.locator('#noteDocMenu button').nth(1)).toHaveText('새 노트');
  await press(page, page.locator('#noteDocMenu [data-nx-new-note]'), width);
  await expect(page.locator('#noteDocMenu')).toBeHidden();
  await expect(win).toBeVisible();
  await expect(win.locator('[data-edw-folder]')).toHaveText('개발 ▾');
  await win.locator('[data-edw-title]').fill('폴더 메뉴 새 노트');
  await win.locator('.ed-window-body .ProseMirror').click(); await page.keyboard.type('합성 본문');
  await win.locator('[data-edw-save]').click();
  await expect(win).toHaveCount(0);
  await expect.poll(() => f.rows.find(r => r.id === 'n-new')?.metadata?.folder_id).toBe(U(2));
  expect(f.rows.find(r => r.id === 'n-new').metadata.folder).toBe('개발');
  expect(f.writes.filter(w => w.method === 'POST' && !w.folder)).toHaveLength(1);
  expect(f.errors).toEqual([]);
});

for (const width of [1280, 412]) test(`inside a folder the blank-spot menu has [새 노트] ${width}`, async ({ page }) => {
  await fixture(page, width);
  await openNoteFolderMenu(page, U(1), { tap: width < 761 });
  await press(page, page.locator('#noteDocMenu [data-nx-enter]'), width);
  await openNoteBlankMenu(page);
  await expect(page.locator('#noteDocMenu button').first()).toHaveText('새 노트');
  await expect(page.locator('#noteDocMenu button').nth(1)).toHaveText('새 폴더');
  await press(page, page.locator('#noteDocMenu [data-nx-new-note]'), width);
  await expect(page.locator('#edWindow [data-edw-folder]')).toHaveText('회의 ▾');
});

// NN1(이슈 #3779, 사용자 2026-12-08 "폴더 없음 줄이나 폴더 안 목록 빈 곳 메뉴에 새 노트가 없다 / 새 노트가 필요한 곳엔 다 넣어줘"):
// 빈 곳 메뉴(V91-NM1부터 머리 ⋯ 없음 — PC 우클릭·폰 꾹 누르기)의 맨 위 [새 노트], '폴더 없음' 줄 ⋯의 [새 노트] — 모두 [추가] 옆 [크게]와 같은 큰 노트 창 하나.
// 폴더 밖·'폴더 없음'이면 폴더 없이(창 [폴더 ▾] = 폴더 없음), 저장하면 폴더 칸 없이 들어간다.
const win = page => page.locator('#edWindow');
async function saveInWindow(page, title) {
  await win(page).locator('[data-edw-title]').fill(title);
  await win(page).locator('.ed-window-body .ProseMirror').click(); await page.keyboard.type('합성 본문');
  await win(page).locator('[data-edw-save]').click();
  await expect(win(page)).toHaveCount(0);
}
const menuTop = page => page.locator('#noteDocMenu button');

for (const width of [1280, 412]) test(`top level blank-spot menu has [새 노트] first; it opens the same window with no folder ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  await openNoteBlankMenu(page);
  await expect(menuTop(page).first()).toHaveText('새 노트');
  await expect(menuTop(page).nth(1)).toHaveText('새 폴더');
  await press(page, page.locator('#noteDocMenu [data-nx-new-note]'), width);
  await expect(page.locator('#noteDocMenu')).toBeHidden();
  await expect(win(page)).toBeVisible();
  await expect(win(page).locator('[data-edw-folder]')).toHaveText('폴더 없음 ▾');
  await saveInWindow(page, '맨 위 새 노트');
  await expect.poll(() => f.rows.find(r => r.id === 'n-new')?.title).toBe('맨 위 새 노트');
  expect(f.rows.find(r => r.id === 'n-new').metadata.folder_id).toBeUndefined();
  expect(f.writes.filter(w => w.method === 'POST' && !w.folder)).toHaveLength(1);
  expect(f.errors).toEqual([]);
});

for (const width of [1280, 412]) test(`[폴더 없음] row menu has [새 노트]; inside [폴더 없음] the blank-spot menu has it too, both with no folder ${width}`, async ({ page }) => {
  const f = await fixture(page, width, row => [row('n1', '가 노트', '2026-10-16T01:00:00Z'), row('n2', '나 노트', '2026-10-12T01:00:00Z', { folder_id: U(1), folder: '회의' })]);
  const outsideRow = page.locator('[data-nx-outside]').first();
  // PC: '폴더 없음' 줄 우클릭(이 줄은 ⋯가 없다) = 폰 그 줄 ⋯와 같은 메뉴(V91-NM1: 머리 ⋯가 없어져 빈 곳 메뉴가 아니라 그 줄 메뉴, 기준표 C1).
  // 폰: '폴더 없음' 줄 ⋯ = [이 폴더로 들어가기] 다음 [새 노트] (다른 폴더 줄과 같은 차례).
  if (width >= 761) await outsideRow.click({ button: 'right' });
  else await openNoteFolderMenu(page, 'out', { tap: width < 761 });
  await expect(menuTop(page).first()).toHaveText('이 폴더로 들어가기');
  await expect(menuTop(page).nth(1)).toHaveText('새 노트');
  await press(page, page.locator('#noteDocMenu [data-nx-new-note]'), width);
  await expect(win(page).locator('[data-edw-folder]')).toHaveText('폴더 없음 ▾');
  await win(page).locator('[data-edw-cancel]').click();
  await expect(win(page)).toHaveCount(0);
  // '폴더 없음' 안으로 들어가 머리 ⋯.
  if (width >= 761) await page.locator('[data-nx-open="out"]').first().click();
  else await enterNoteFolder(page, 'out', { tap: width < 761 });
  await openNoteBlankMenu(page);
  await expect(menuTop(page).first()).toHaveText('새 노트');
  await press(page, page.locator('#noteDocMenu [data-nx-new-note]'), width);
  await expect(win(page).locator('[data-edw-folder]')).toHaveText('폴더 없음 ▾');
  await saveInWindow(page, '폴더 없음 새 노트');
  await expect.poll(() => f.rows.find(r => r.id === 'n-new')?.title).toBe('폴더 없음 새 노트');
  expect(f.rows.find(r => r.id === 'n-new').metadata.folder_id).toBeUndefined();
  expect(f.errors).toEqual([]);
});

// PC 1280: 폴더 안 목록 빈 곳을 마우스로 우클릭 = 머리 ⋯와 같은 메뉴(맨 위 [새 노트]).
test('PC right-click on the empty list area opens the head menu with [새 노트] at the top 1280', async ({ page }) => {
  const f = await fixture(page, 1280);
  await page.mouse.click(1, 1); // 초점 정리
  const last = page.locator('[data-note-row]').last();
  await expect(last).toBeVisible();
  const b = await last.boundingBox(), lane = await page.locator('#noteRows').boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height + 40, { button: 'right' }); // 마지막 줄 아래 빈 곳
  await expect(page.locator('#noteDocMenu')).toBeVisible();
  await expect(menuTop(page).first()).toHaveText('새 노트');
  await expect(menuTop(page).nth(1)).toHaveText('새 폴더');
  await press(page, page.locator('#noteDocMenu [data-nx-new-note]'), 1280);
  await expect(win(page).locator('[data-edw-folder]')).toHaveText('폴더 없음 ▾');
  expect(f.errors).toEqual([]);
});

// 보기 탭마다(목록·보드·태그·메모·밑줄·달력) 빈 곳 메뉴 맨 위가 [새 노트] — 눌러 열리는 창은 같은 큰 노트 창, 폴더 없음. 폴더 보기는 위 시험들.
// (보드 보기는 [배경색]이 있으면 그 아래 — 이 시험의 보드는 이름 없는 판이라 [배경색]이 없다.)
for (const width of [1280, 412]) for (const v of ['list', 'board', 'tag', 'comment', 'highlight', 'calendar']) test(`${v} view blank-spot menu has [새 노트] that opens the same window ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  await noteViewOpen(page, v); // MENU125b: 보드·달력·밑줄·댓글은 [노트] 안 칸
  await expect(page.locator('[data-note-list]')).toHaveAttribute('data-notes-view', v);
  await openNoteBlankMenu(page);
  await expect(page.locator('#noteDocMenu [data-nx-new-note]')).toHaveText('새 노트');
  await expect(page.locator('#noteDocMenu [data-nx-form-new]')).toHaveCount(0);
  const names = await menuTop(page).allTextContents();
  expect(names.indexOf('새 노트')).toBeLessThan(2);
  await press(page, page.locator('#noteDocMenu [data-nx-new-note]'), width);
  await expect(win(page).locator('[data-edw-folder]')).toHaveText('폴더 없음 ▾');
  expect(f.errors).toEqual([]);
});

// S69-62(사용자 11/24 18:16 "파일 메뉴에서 사용하는 게 제일 좋아"): 새 노트 창 [폴더 ▾] 창도 [파일] '옮길 곳' 창과 같은 창(NQ1: 입력 줄은 없음) —
// 폰은 아래에서 올라오는 창(화면 폭 전체, 하단바 위), PC·폴드는 가운데 아래 창. 화면 밖으로 넘치지 않는다.
for (const width of [390, 884, 1280]) test(`노트 [폴더 ▾] 고르기 창은 [파일] 옮길 곳 창과 같은 자리 ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  await newWin(page, width);
  await press(page, winFolder(page), width);
  await expect(picker(page)).toBeVisible();
  const box = await picker(page).boundingBox(), vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
  if (width < 761) expect(Math.round(box.width)).toBe(vp.width);
  else expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThan(2);
  await pickInSheet(page, ['회의']);
  await expect(winFolder(page)).toHaveText('회의 ▾');
  expect(f.errors).toEqual([]);
});

// S61-46 UI-새폴더넣기안됨(11/14 고장 제보): [폴더 ▾]의 [새 폴더]가 흐린 채 눌러도 안 되던 것 —
// 이제 이름을 받아 새 폴더를 만들고(노트 폴더 표 POST 한 번) 그 폴더를 고른 상태로 둔다. 저장하면 노트가 그 폴더에 들어간다. 폰 390 · 폴드 884 · PC 1280.
// (NQ1: 옛 입력 줄 [폴더 ▾]는 없고 새 노트 창 [폴더 ▾] 하나 — 옛 '크게 쓰기 창 [폴더 ▾] → [새 폴더]' 시험과 합쳤다.)
const nameAndMake = async (page, width, name) => {
  const field = page.locator('.kptu-ask-field');
  await expect(field).toBeVisible();
  await field.fill(name);
  await press(page, page.locator('.kptu-ask-actions .primary'), width);
};
for (const width of [390, 412, 884, 1280]) test(`새 노트 창 [폴더 ▾] → [새 폴더] → 새 폴더에 노트 ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  await newWin(page, width);
  await press(page, winFolder(page), width);
  // S69-62: [새 폴더]는 고른 곳(처음은 맨 위 줄 '노트') 안에 만들고 그 폴더를 고른다 — 정하기는 [이 폴더로 정하기].
  const make = picker(page).locator('[data-fx-dest-mkdir]');
  await expect(make).toHaveText('새 폴더');
  await expect(make).toBeEnabled();
  await press(page, make, width);
  await nameAndMake(page, width, '새 회의');
  await expect(sheetRow(page, '새 회의')).toHaveAttribute('aria-current', 'true');
  await sheetGo(page).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(winFolder(page)).toHaveText('새 회의 ▾');
  const made = f.writes.filter(w => w.folder);
  expect(made).toHaveLength(1);
  expect(made[0].body).toMatchObject({ name: '새 회의', parent_id: null, sort_order: 3072 });
  await saveWin(page, '새 폴더 노트');
  await expect.poll(() => f.rows.find(r => r.id === 'n-new')?.metadata).toEqual({ folder_id: U(9), folder: '새 회의' });
  // 다시 열면 새 폴더가 목록에 있다(폰은 저장한 노트가 화면 전체로 열리므로 먼저 닫는다 — PC는 노트를 연 채로 [+ 새 노트]).
  if (width < 761) { await closeNote(page); await expect(page.locator('[data-note-detail]')).toBeHidden(); }
  await newWin(page, width);
  await press(page, winFolder(page), width);
  await expect(sheetRow(page, '새 회의')).toBeVisible();
  expect(f.errors).toEqual([]);
});

// 이름 칸에서 [취소]하면 아무것도 만들지 않고 고른 폴더도 그대로.
test('[새 폴더] 취소는 아무것도 만들지 않는다', async ({ page }) => {
  const f = await fixture(page, 1280);
  await newWin(page, 1280);
  await press(page, winFolder(page), 1280);
  await press(page, picker(page).locator('[data-fx-dest-mkdir]'), 1280);
  await expect(page.locator('.kptu-ask-field')).toBeVisible();
  await page.locator('.kptu-ask-actions .secondary').click();
  await expect(page.locator('.kptu-ask-field')).toHaveCount(0);
  await expect(picker(page).locator('.fx-dest-tree [data-fx-dest-pick]')).toHaveText(['노트', '회의', '개발']);
  await picker(page).locator('[data-fx-dest-close]').click();
  await expect(picker(page)).toHaveCount(0);
  await expect(winFolder(page)).toHaveText('폴더 없음 ▾');
  expect(f.writes.filter(w => w.folder)).toHaveLength(0);
});

// V91-NM1(이슈 #3788, 2026-12-08 사용자 "이 ... 은 거의 쓰질 않아 아예 없애줘" / "빈칸에서 우클릭하면 다 나와" /
// "서식으로 새 노트는 없애고 … 걍 새 폴더로 통일 / … 새 노트로 통일 / 위 폴더로 이런거 없애 / 노트 정렬: 내가 정한 순서로 이것도 없애 / 이 폴더 삭제도 / 걍 삭제"):
// 노트 화면 머리 ⋯ 단추는 없다. 빈 곳 메뉴(PC 우클릭·폰 꾹 누르기)의 항목·순서, 바뀐 말, 지운 항목.
const NO_MORE_WORDS = ['서식으로 새 노트', '위 폴더로', '쓰는 법', '이 폴더에 새 노트', '이 폴더에 새 폴더', '이 폴더 삭제', '폴더 삭제'];
const noSortManual = names => expect(names.filter(n => n.startsWith('노트 정렬'))).toEqual([]);
for (const width of [1280, 412]) test(`V91-NM1 no head ⋯; the blank-spot menu items and order at the top and inside a folder ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  // ⋯ 단추는 노트 화면 어디에도 없다(숨김이 아니라 없음) — 맨 위 줄 단추 상자·보기 탭 줄 모두.
  await expect(page.locator('[data-note-folder-more]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '노트 목록 메뉴' })).toHaveCount(0);
  // 맨 위: [새 노트][새 폴더][선택][HWP 편집] — 삭제는 폴더 안에서만.
  await openNoteBlankMenu(page);
  expect(await menuTop(page).allTextContents()).toEqual(['새 노트', '새 폴더', '선택', 'HWP 편집']);
  await page.keyboard.press('Escape');
  await expect(page.locator('#noteDocMenu')).toBeHidden();
  // 폴더 안: 맨 아래 위험 색 [삭제](옛 '이 폴더 삭제'), [위 폴더로]·[서식으로 새 노트]·[노트 정렬 …]·[쓰는 법] 없음.
  await openNoteFolderMenu(page, U(1), { tap: width < 761 });
  await press(page, page.locator('#noteDocMenu [data-nx-enter]'), width);
  await openNoteBlankMenu(page);
  const names = await menuTop(page).allTextContents();
  expect(names).toEqual(['새 노트', '새 폴더', '선택', 'HWP 편집', '삭제']);
  for (const w of NO_MORE_WORDS) expect(names).not.toContain(w);
  noSortManual(names);
  await expect(page.locator('#noteDocMenu [data-nx-delete-folder]')).toHaveClass(/basket-menu-danger/);
  await expect(page.locator('#noteDocMenu [data-nx-up], #noteDocMenu [data-nx-form-new], #noteDocMenu [data-nx-sort], #noteDocMenu [data-nx-help]')).toHaveCount(0);
  // [새 폴더] = 이 폴더 안에 새 폴더(이름 받기 창) — 이름만 짧아졌고 하는 일은 같다.
  await press(page, page.locator('#noteDocMenu [data-nx-new-in]'), width);
  const field = page.locator('.kptu-ask-field');
  await expect(field).toBeVisible();
  await field.fill('안 폴더');
  await page.keyboard.press('Enter');
  await expect.poll(() => f.writes.find(w => w.folder)?.body).toMatchObject({ name: '안 폴더', parent_id: U(1) });
  expect(f.errors).toEqual([]);
});

for (const width of [1280, 412]) test(`V91-NM1 folder row menu says [삭제] (danger, last) not [폴더 삭제] ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  await openNoteFolderMenu(page, U(2), { tap: width < 761 });
  const names = await menuTop(page).allTextContents();
  expect(names.at(-1)).toBe('삭제');
  expect(names).not.toContain('폴더 삭제');
  await expect(page.locator('#noteDocMenu [data-nx-delete-folder]')).toHaveText('삭제');
  await expect(page.locator('#noteDocMenu [data-nx-delete-folder]')).toHaveClass(/basket-menu-danger/);
  expect(f.errors).toEqual([]);
});

// PC: 자판 Shift+F10(초점이 보기 탭)도 같은 빈 곳 메뉴(기준표 C5). 줄 우클릭은 그 줄 메뉴 그대로(빈 곳 메뉴가 아님).
test('V91-NM1 PC Shift+F10 on the view tabs opens the blank-spot menu; a row right-click keeps its own menu 1280', async ({ page }) => {
  const f = await fixture(page, 1280);
  await page.locator('[data-note-view="folder"]').first().focus();
  await page.keyboard.press('Shift+F10');
  await expect(page.locator('#noteDocMenu')).toBeVisible();
  await expect(menuTop(page).first()).toHaveText('새 노트');
  await page.keyboard.press('Escape');
  await expect(page.locator('#noteDocMenu')).toBeHidden();
  await page.locator('[data-note-row]').first().click({ button: 'right' });
  await expect(page.locator('#noteDocMenu')).toBeVisible();
  await expect(page.locator('#noteDocMenu [data-nx-new-note]')).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

// 폰: 빈 곳을 짧게 누르면 메뉴가 뜨지 않는다(꾹 눌렀다 뗄 때만), 꾹 누른 뒤 뗀 누름이 다른 일을 하지 않는다.
test('V91-NM1 phone: a short tap on the blank spot opens nothing, a long press opens the menu 412', async ({ page }) => {
  const f = await fixture(page, 412);
  const { x, y } = await noteBlankPoint(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1, id: 1 }] });
  await page.waitForTimeout(120);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
  await expect(page.locator('#noteDocMenu')).toBeHidden();
  await openNoteBlankMenu(page);
  await page.waitForTimeout(300);
  await expect(page.locator('#noteDocMenu')).toBeVisible(); // 뗀 뒤 따라오는 누름에 닫히지 않는다
  await expect(page.locator('[data-nx-select-bar]')).toBeHidden(); // 고르기 모드가 켜지지 않는다
  expect(await menuTop(page).allTextContents()).toEqual(['새 노트', '새 폴더', '선택', 'HWP 편집']);
  expect(f.errors).toEqual([]);
});
