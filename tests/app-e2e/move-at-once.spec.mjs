import { test, expect } from '@playwright/test';
import { bootLibrary, libFolder, SB } from './helpers/library-folder-server.mjs';
import { expandLibraryTree } from './helpers/library-tree.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { enterNoteFolder } from './helpers/note-row-menu.mjs';

// UI-바로반영(요청 #3885): 업무 자료 옮기기(자료·폴더·폴더 순서)와 노트 순서 끌기는 서버 답을 기다리지 않고 바로 옮겨 보인다.
// 거절되면 제자리로 돌아가고 알린다. 흉내 서버가 쓰기 답을 붙잡아 두고(hold) 그동안의 화면을 본다. 이름·글은 지어낸 것.
const FOLDERS = [libFolder('fa', null, { name: '가상 A', sort_order: 1024 }), libFolder('fb', null, { name: '가상 B', sort_order: 2048 }), libFolder('fc', null, { name: '가상 C', sort_order: 3072 })];
const line = page => page.locator('#libraryFolderStatusLine');
const nav = id => `#libraryFolderNav [data-lu-nav="${id}"]`;
const navOrder = page => page.locator('#libraryFolderNav [data-lu-nav^="f"]').evaluateAll(els => els.map(e => e.dataset.luNav));
// 쓰기(PATCH·POST·DELETE)를 붙잡는다: open()을 부를 때까지 답하지 않는다. deny면 풀 때 거절한다.
async function holdWrites(page, path) {
  let open; const gate = new Promise(r => { open = r; }), held = [], mode = { deny: false };
  await page.route(u => u.pathname === path, async route => {
    if (route.request().method() === 'GET') return route.fallback();
    held.push(route.request().method()); await gate;
    return mode.deny ? route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: '23514', message: 'LIB_FOLDER_DEPTH: folders are limited' }) }) : route.fallback();
  });
  return { held, open: ({ deny = false } = {}) => { mode.deny = deny; open(); } };
}
async function drop(page, from, to, edge = 'middle') {
  await page.evaluate(({ from, to, edge }) => {
    const src = document.querySelector(from), dst = document.querySelector(to), dt = new DataTransfer(), r = dst.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: edge === 'top' ? r.top + 2 : r.top + r.height / 2 };
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    dst.dispatchEvent(new DragEvent('dragover', at)); dst.dispatchEvent(new DragEvent('drop', at));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
  }, { from, to, edge });
}
const docRow = id => `#documentList .lu-row[data-lu-document="${id}"]`;

test('업무 자료: 자료를 폴더로 끌면 서버 답 전에 옮겨 보이고, 답이 오면 그대로다', async ({ page }) => {
  const { s, errors } = await bootLibrary(page, 1280, { folders: FOLDERS, items: [], group: '폴더' });
  await expandLibraryTree(page);
  await expect(page.locator(docRow('a-1'))).toBeVisible();
  const hold = await holdWrites(page, '/rest/v1/app_library_folder_items');
  await drop(page, docRow('a-1'), nav('fa'));
  await expect.poll(() => hold.held.length).toBe(1);
  await expect(page.locator(docRow('a-1'))).toHaveCount(0); // '폴더 밖' 목록에서 이미 빠짐
  await expect(line(page)).toContainText('옮겼어요 1개 → 가상 A 폴더');
  expect(s.items).toEqual([]); // 서버는 아직
  // 기다리는 동안 다른 자료도 이어 옮긴다(전에는 막혔다).
  await drop(page, docRow('a-2'), nav('fb'));
  await expect(page.locator(docRow('a-2'))).toHaveCount(0);
  hold.open();
  await expect.poll(() => s.items.map(x => [x.document_id, x.folder_id])).toEqual([['a-1', 'fa'], ['a-2', 'fb']]);
  await expect(page.locator(docRow('a-1'))).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('업무 자료: 거절되면 자료와 폴더가 제자리로 돌아가고 까닭과 [다시 시도]를 알린다', async ({ page }) => {
  const { s, errors } = await bootLibrary(page, 1280, { folders: FOLDERS, items: [], group: '폴더' });
  await expandLibraryTree(page);
  const items = await holdWrites(page, '/rest/v1/app_library_folder_items'), folders = await holdWrites(page, '/rest/v1/app_library_folders');
  await drop(page, docRow('a-1'), nav('fa'));
  await expect(page.locator(docRow('a-1'))).toHaveCount(0);
  items.open({ deny: true });
  await expect(page.locator(docRow('a-1'))).toBeVisible();
  const notice = page.locator('#kptuNotice.error');
  await expect(notice.getByRole('button', { name: '다시 시도' })).toBeVisible();
  // 폴더 순서: 놓는 즉시 바뀌고, 거절되면 처음 순서로.
  await drop(page, nav('fc'), nav('fa'), 'top');
  await expect.poll(() => navOrder(page)).toEqual(['fc', 'fa', 'fb']);
  expect(s.folders.find(f => f.id === 'fc').sort_order).toBe(3072);
  folders.open({ deny: true });
  await expect.poll(() => navOrder(page)).toEqual(['fa', 'fb', 'fc']);
  expect(s.items).toEqual([]); expect(errors).toEqual([]);
});

test('업무 자료: 앞 옮기기의 서버 일이 끝나도 지금 잡은 줄은 새로 만들어지지 않는다(끌기가 끊기지 않음)', async ({ page }) => {
  const { s, errors } = await bootLibrary(page, 1280, { folders: FOLDERS, items: [], group: '폴더' });
  await expandLibraryTree(page);
  const hold = await holdWrites(page, '/rest/v1/app_library_folder_items');
  await drop(page, docRow('a-1'), nav('fa'));
  await expect(page.locator(docRow('a-1'))).toHaveCount(0);
  // 다음 줄을 누른 채: 그사이 다른 기기에서 자료 하나가 옮겨져, 다시 읽은 목록이 화면과 다르다.
  const row = page.locator(docRow('a-2')), box = await row.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await row.evaluate(el => { window.__held = el; });
  s.items.push({ workspace_id: 'workspace-1', document_id: 'n-1', folder_id: 'fb' });
  const read = page.waitForResponse(r => r.url().includes('/app_library_folder_items') && r.request().method() === 'GET');
  hold.open(); await read;
  await expect.poll(() => s.items.length).toBe(2);
  expect(await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(window.__held.isConnected)))))).toBe(true);
  await page.mouse.up();
  await expect(page.locator(docRow('n-1'))).toHaveCount(0); // 놓으면 새 목록으로
  expect(errors).toEqual([]);
});

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function openNotes(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const rows = [1, 2, 3].map(n => ({ id: 'n' + n, workspace_id: 'w', kind: 'note', title: `가상 노트 ${n}`, raw_text: '본문', occurred_at: `2026-10-1${n}T01:00:00Z`, created_at: `2026-10-1${n}T01:00:00Z`, updated_at: `2026-10-1${n}T01:00:00Z`, archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder_id: U(1), folder: '가상 폴더', order: n * 1024 } }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const req = r.request(), id = (new URL(req.url()).searchParams.get('id') || '').replace(/^eq\./, ''), kind = new URL(req.url()).searchParams.get('kind') || '';
    const hit = rows.filter(x => (!id || x.id === id || id.startsWith('in.(') && id.includes(x.id)) && (!kind || kind.includes('note')));
    if (req.method() === 'PATCH') hit.forEach(x => Object.assign(x, req.postDataJSON()));
    return r.fulfill({ json: structuredClone(hit) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [{ id: U(1), workspace_id: 'w', parent_id: null, name: '가상 폴더', sort_order: 1024, created_at: '2026-10-01T00:00:00Z', color: null, note_sort: 'manual' }] }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({ json: [] }) : r.fallback());
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await enterNoteFolder(page, U(1), { root: '[data-nx-tree]' });
  await expect.poll(() => noteOrder(page)).toEqual(['n1', 'n2', 'n3']);
  return { rows, errors };
}
const noteOrder = page => page.locator('#noteRows [data-nx-note]').evaluateAll(els => els.map(el => el.dataset.nxNote));
async function altUp(page, id) {
  await page.locator(`#noteRows [data-nx-note="${id}"] [data-note-row]`).focus();
  await page.keyboard.press('Alt+ArrowUp');
}

for (const deny of [false, true]) test(`노트 순서: 서버 답 전에 바뀌고 ${deny ? '거절되면 처음 순서로 돌아가 알린다' : '되돌리기도 바로 된다'}`, async ({ page }) => {
  const { rows, errors } = await openNotes(page), hold = await holdWrites(page, '/rest/v1/app_notes');
  await altUp(page, 'n3');
  await expect.poll(() => noteOrder(page)).toEqual(['n1', 'n3', 'n2']);
  await expect(page.locator('#kptuNotice')).toContainText('노트 순서를 바꿨어요');
  await expect.poll(() => hold.held.length).toBe(1);
  expect(rows.map(r => r.metadata.order)).toEqual([1024, 2048, 3072]);
  await altUp(page, 'n3'); // 기다리는 동안 한 번 더
  await expect.poll(() => noteOrder(page)).toEqual(['n3', 'n1', 'n2']);
  if (!deny) { await page.keyboard.press('Control+z'); await expect.poll(() => noteOrder(page)).toEqual(['n1', 'n3', 'n2']); } // 되돌리기도 서버를 기다리지 않는다
  hold.open({ deny });
  if (deny) {
    await expect.poll(() => noteOrder(page)).toEqual(['n1', 'n2', 'n3']);
    await expect(page.locator('#kptuNotice.error')).toContainText('순서를 저장하지 못했어요');
  } else {
    await expect.poll(() => rows.slice().sort((a, b) => a.metadata.order - b.metadata.order).map(r => r.id)).toEqual(['n1', 'n3', 'n2']);
    await expect.poll(() => noteOrder(page)).toEqual(['n1', 'n3', 'n2']);
  }
  expect(errors).toEqual([]);
});
