import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
// 요청 #3885 묶음 8(바로 반영): 사진 폴더 이름 바꾸기·옮기기, 텔레그램 방 [고정]은 누르면 100ms 안에 화면이 바뀌고 서버 저장은 뒤에서(흉내 서버 쓰기 2초 지연).
// 서버가 거절하면 원래 모양으로 되돌리고 '저장하지 못했어요 [다시 시도]'. 가짜 서버·가짜 이름만 쓴다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const SLOW = 2000, QUICK = 100;
const wait = ms => new Promise(r => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');

async function photosBoot(page) {
  const srv = { folders: [0, 1, 2].map(i => ({ id: 'S' + i, name: '가상 폴더 ' + i, parent_id: 'T' })), writes: [], fail: false, errors: [] };
  page.on('pageerror', e => srv.errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && ['/rest/v1/app_diary_stars', '/rest/v1/app_photo_tags', '/rest/v1/app_photo_tag_items'].includes(u.pathname), r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'months') return r.fulfill({ json: { months: {}, total: 0 } });
    if (body.action === 'library') return r.fulfill({ json: { items: [], next_cursor: null, indexing: false } });
    if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '가상 카메라', count: 0, total: 9 }, folders: srv.folders.map(f => ({ ...f, enabled: true, count: 3, total: 3 })), indexing: false } });
    if (body.action === 'folder-rename' || body.action === 'folder-move') {
      srv.writes.push({ at: Date.now(), body }); await wait(SLOW);
      if (srv.fail) return r.fulfill({ status: 403, json: { error: 'denied' } });
      const f = srv.folders.find(x => x.id === body.folder_id);
      if (body.action === 'folder-rename') f.name = body.name; else f.parent_id = body.parent_id;
      return r.fulfill({ json: { ok: true, id: f.id, name: f.name } });
    }
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  await clickView(page, 'photos');
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
  await expect(page.locator('#photosRoot [data-photos-fx-tree] [data-photos-folder="S0"]')).toBeVisible();
  return srv;
}
const folderName = (page, id) => page.locator(`#photosRoot [data-photos-fx-tree] [data-photos-folder="${id}"]`).first();

async function renameVia(page, id, to) {
  await folderName(page, id).click({ button: 'right' });
  await page.locator('[data-fm-rename]').click();
  await page.locator('[data-photos-name-input]').fill(to);
  await page.locator('[data-photos-name-ok]').click();
}

test.describe('사진 폴더(PC 1280)', () => {
  test.use({ hasTouch: false });
  test('이름 바꾸기: 서버가 2초 걸려도 100ms 안에 새 이름, 끝난 뒤에도 그대로', async ({ page }) => {
    const srv = await photosBoot(page);
    await renameVia(page, 'S0', '가상 새 이름');
    await expect(folderName(page, 'S0')).toContainText('가상 새 이름', { timeout: QUICK + 400 });
    await expect.poll(() => srv.writes.length).toBe(1);
    await page.waitForTimeout(SLOW + 600);
    await expect(folderName(page, 'S0')).toContainText('가상 새 이름');
    expect(srv.errors).toEqual([]);
  });
  test('이름 바꾸기: 서버가 거절하면 옛 이름으로 돌아오고 [다시 시도] 알림', async ({ page }) => {
    const srv = await photosBoot(page); srv.fail = true;
    await renameVia(page, 'S0', '가상 새 이름');
    await expect(folderName(page, 'S0')).toContainText('가상 새 이름', { timeout: QUICK + 400 });
    await expect(folderName(page, 'S0')).toContainText('가상 폴더 0', { timeout: SLOW + 3000 });
    await expect(page.getByText('저장하지 못했어요').first()).toBeVisible();
    await expect(page.getByRole('button', { name: '다시 시도' }).first()).toBeVisible();
    expect(srv.errors).toEqual([]);
  });
});

async function moveVia(page, id, into) {
  await folderName(page, id).click({ button: 'right' });
  await page.locator('[data-fm-move]').click();
  await page.locator(`[data-fd-sheet] [data-fx-dest-pick="${into}"]`).click();
  await page.locator('[data-fd-sheet] [data-fx-dest-go]').click();
}
// 나무에서 그 폴더 줄의 들여쓰기 깊이(안으로 들어가면 한 단 깊어진다).
const depth = (page, id) => folderName(page, id).evaluate(el => Number(getComputedStyle(el.closest('.ft-row')).getPropertyValue('--ft-depth')));

test.describe('사진 폴더 옮기기(PC 1280)', () => {
  test.use({ hasTouch: false });
  test('옮기기: 서버가 2초 걸려도 100ms 안에 안쪽으로 들어가 보이고, 끝난 뒤에도 그대로', async ({ page }) => {
    const srv = await photosBoot(page);
    const d0 = await depth(page, 'S0');
    await moveVia(page, 'S0', 'S1');
    await expect.poll(() => depth(page, 'S0'), { timeout: QUICK + 400 }).toBe(d0 + 1);
    await expect.poll(() => srv.writes.length).toBe(1);
    await page.waitForTimeout(SLOW + 600);
    expect(await depth(page, 'S0')).toBe(d0 + 1);
    expect(srv.errors).toEqual([]);
  });
  test('옮기기: 서버가 거절하면 원래 자리로 돌아오고 [다시 시도] 알림', async ({ page }) => {
    const srv = await photosBoot(page); srv.fail = true;
    const d0 = await depth(page, 'S0');
    await moveVia(page, 'S0', 'S1');
    await expect.poll(() => depth(page, 'S0'), { timeout: QUICK + 400 }).toBe(d0 + 1);
    await expect.poll(() => depth(page, 'S0'), { timeout: SLOW + 3000 }).toBe(d0);
    await expect(page.getByText('저장하지 못했어요').first()).toBeVisible();
    await expect(page.getByRole('button', { name: '다시 시도' }).first()).toBeVisible();
    expect(srv.errors).toEqual([]);
  });
});
