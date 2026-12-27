import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { installViewPrefsServer, leftoverDeviceKeys } from './helpers/view-prefs-server.mjs';
import { boardListScope, boardRowIn, pickBoard, currentBoardName } from './helpers/note-board-list.mjs';

// NOTE-보드폴더(사용자 12/5 14:54 "보드도 폴더 관리해주고 목록과 보드 본문을 구분 목록은 접었다 펼 수 있게"): 보드 목록 = PC·폴드 왼쪽 칸 '보드' 상자, 폰은 ≡ 서랍.
// 보드·보드 폴더는 서버 표(app_note_boards·app_note_board_folders)에 저장하고 기기에는 남기지 않는다. 이름은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const FA = '00000000-0000-4000-8000-0000000000a1';
async function fixture(page, width, { boards = [], folders = [], last = null } = {}) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const server = await installViewPrefsServer(page, { note_view: 'board', ...(last ? { note_board: last } : {}) });
  const bRows = boards.map((b, i) => ({ folder_id: null, sort_order: (i + 1) * 1024, bg: null, created_at: '2026-10-01T00:00:00Z', ...b }));
  const fRows = folders.map((f, i) => ({ parent_id: null, sort_order: (i + 1) * 1024, created_at: '2026-10-01T00:00:00Z', ...f }));
  const writes = [];
  await openHome(page);
  const handler = (rows, table) => async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, method = req.method(), id = (q.get('id') || '').slice(3);
    const body = method === 'POST' || method === 'PATCH' ? req.postDataJSON() : null;
    if (method === 'GET') return r.fulfill({ json: structuredClone(rows) });
    writes.push({ table, method, id, body });
    if (method === 'POST') { const row = { created_at: '2026-10-02T00:00:00Z', ...(table === 'folders' ? { id: crypto.randomUUID(), parent_id: null } : { folder_id: null, bg: null }), ...body }; delete row.workspace_id; rows.push(row); return r.fulfill({ status: 201, json: [structuredClone(row)] }); }
    if (method === 'PATCH') { const hit = rows.find(b => b.id === id); Object.assign(hit, body); return r.fulfill({ json: [structuredClone(hit)] }); }
    if (method === 'DELETE') {
      const i = rows.findIndex(b => b.id === id), [gone] = rows.splice(i, 1);
      if (table === 'folders') { for (const b of bRows) if (b.folder_id === gone.id) b.folder_id = gone.parent_id; for (const f of fRows) if (f.parent_id === gone.id) f.parent_id = gone.parent_id; }
      return r.fulfill({ json: [{ id: gone.id }] });
    }
    return r.fulfill({ status: 500, json: {} });
  };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_boards', handler(bRows, 'boards'));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_board_folders', handler(fRows, 'folders'));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && (u.pathname === '/rest/v1/app_note_board_texts' || u.pathname === '/rest/v1/app_note_board_links'), r => r.fulfill({ json: [] }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-note-board]')).toBeVisible();
  return { errors, server, bRows, fRows, writes };
}
async function answerText(page, value) {
  const ask = page.locator('.kptu-ask');
  await ask.waitFor({ state: 'visible' });
  await ask.locator('.kptu-ask-field').fill(value);
  await ask.locator('.kptu-ask-actions button').nth(1).click();
  await ask.waitFor({ state: 'detached' });
}
const rowMenu = async (page, scope, name, kind) => {
  const row = scope.locator(kind === 'f' ? '[data-nbb-bfolder]' : '[data-nbb-board]', { hasText: name }).first();
  await row.locator('xpath=..').locator('[data-nbb-more]').click();
};

test('PC 1280: 폴더 만들기 → 폴더 안에 새 보드 → 다른 폴더로 옮기기 → 이름 바꾸기 → 삭제 확인 → 폴더 지우면 보드는 한 단계 위로 (서버 표에 저장)', async ({ page }) => {
  const { errors, bRows, fRows, writes } = await fixture(page, 1280, { boards: [{ id: 'bsolo0001', name: '단독 보드' }], last: 'bsolo0001' });
  const side = page.locator('[data-nbb-side]');
  await expect(side).toBeVisible();
  await expect(currentBoardName(page)).toHaveText('단독 보드');
  await side.locator('[data-nbb-new-folder]').click();
  await answerText(page, '교섭 보드');
  await expect.poll(() => fRows.length).toBe(1);
  expect(fRows[0]).toMatchObject({ name: '교섭 보드', parent_id: null });
  // 폴더 줄 ⋯ → [새 보드]: 그 폴더 안에 만들어지고 폴더가 펼쳐진다.
  await rowMenu(page, side, '교섭 보드', 'f');
  await page.locator('[data-nbb-menu] [data-nbb-newboard]').click();
  await answerText(page, '1차 협상');
  await expect(currentBoardName(page)).toHaveText('1차 협상');
  await expect.poll(() => bRows.find(b => b.name === '1차 협상')?.folder_id).toBe(fRows[0].id);
  await expect(boardRowIn(side, '1차 협상')).toBeVisible();
  // 단독 보드를 그 폴더로 옮기기(공용 '옮길 곳' 창).
  await rowMenu(page, side, '단독 보드', 'b');
  await page.locator('[data-nbb-menu] [data-nbb-moveto]').click();
  const sheet = page.locator('[data-fd-sheet]');
  await expect(sheet).toBeVisible();
  await sheet.locator('[data-fx-dest-pick][data-fx-dest-name="교섭 보드"]').click();
  await sheet.locator('[data-fx-dest-go]').click();
  await expect.poll(() => bRows.find(b => b.id === 'bsolo0001')?.folder_id).toBe(fRows[0].id);
  // 우클릭도 ⋯와 같은 메뉴(줄 메뉴 하나).
  await boardRowIn(side, '둘째 보드').or(boardRowIn(side, '단독 보드')).first().click({ button: 'right' });
  await expect(page.locator('[data-nbb-menu] [data-nbb-rename]')).toBeVisible();
  await page.keyboard.press('Escape');
  // 이름 바꾸기.
  await rowMenu(page, side, '단독 보드', 'b');
  await page.locator('[data-nbb-menu] [data-nbb-rename]').click();
  await answerText(page, '둘째 보드');
  await expect.poll(() => bRows.find(b => b.id === 'bsolo0001')?.name).toBe('둘째 보드');
  // 보드 삭제는 한 번 확인한다.
  await rowMenu(page, side, '둘째 보드', 'b');
  await page.locator('[data-nbb-menu] [data-nbb-delete]').click();
  await page.locator('.kptu-ask .danger').click();
  await expect.poll(() => bRows.some(b => b.id === 'bsolo0001')).toBe(false);
  // 폴더를 지우면 안의 보드는 지워지지 않고 한 단계 위(맨 위)로 올라온다.
  await rowMenu(page, side, '교섭 보드', 'f');
  await page.locator('[data-nbb-menu] [data-nbb-delete]').click();
  await page.locator('.kptu-ask .danger').click();
  await expect.poll(() => fRows.length).toBe(0);
  expect(bRows).toHaveLength(1);
  expect(bRows[0]).toMatchObject({ name: '1차 협상', folder_id: null });
  await expect(boardRowIn(side, '1차 협상')).toBeVisible();
  // 쓰기는 모두 서버 표로 갔다(기기 저장 없음).
  expect(writes.length).toBeGreaterThan(0);
  expect(await leftoverDeviceKeys(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('PC 1280: 처음 열면 지금 보드가 든 폴더만 펼쳐 있고, 폴더 줄을 눌러 접고 펼친다 · 열 때 목록 구성이 바뀌지 않는다', async ({ page }) => {
  const { errors } = await fixture(page, 1280, {
    folders: [{ id: FA, name: '가 폴더' }, { id: '00000000-0000-4000-8000-0000000000a2', name: '나 폴더' }],
    boards: [{ id: 'bin00001', name: '가 안 보드', folder_id: FA }, { id: 'bin00002', name: '나 안 보드', folder_id: '00000000-0000-4000-8000-0000000000a2' }], last: 'bin00001' });
  const side = page.locator('[data-nbb-side]');
  await expect(boardRowIn(side, '가 안 보드')).toBeVisible();
  await expect(boardRowIn(side, '나 안 보드')).toHaveCount(0);
  const count = await side.locator('[data-nbb-blist] .ft-row, [data-nbb-blist] [data-nbb-board], [data-nbb-blist] [data-nbb-bfolder]').count();
  await page.waitForTimeout(300);
  expect(await side.locator('[data-nbb-blist] .ft-row, [data-nbb-blist] [data-nbb-board], [data-nbb-blist] [data-nbb-bfolder]').count()).toBe(count); // U1: 열린 뒤 구성이 바뀌지 않음
  await side.locator('[data-nbb-bfolder]', { hasText: '나 폴더' }).click();
  await expect(boardRowIn(side, '나 안 보드')).toBeVisible();
  await side.locator('[data-nbb-bfolder]', { hasText: '가 폴더' }).click();
  await expect(boardRowIn(side, '가 안 보드')).toHaveCount(0);
  // 목록 상자 전체 접기·펼치기(본문과 구분).
  await side.locator('[data-nbb-box-toggle]').click();
  await expect(side.locator('[data-nbb-blist] .ft-box-body')).toBeHidden();
  await side.locator('[data-nbb-box-toggle]').click();
  await expect(side.locator('[data-nbb-blist] .ft-box-body')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const width of [412, 884, 1280]) {
  test(`보드 40개: 목록이 가로로 넘치지 않고 모두 고를 수 있다 (${width})`, async ({ page }) => {
    const boards = Array.from({ length: 40 }, (_, i) => ({ id: `bmany${String(i).padStart(3, '0')}`, name: `보드 ${i + 1}번 이름이 꽤 긴 보드` }));
    const { errors } = await fixture(page, width, { boards, last: 'bmany000' });
    const scope = await boardListScope(page);
    await expect(scope.locator('[data-nbb-board]')).toHaveCount(40);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    await boardRowIn(scope, '보드 40번').scrollIntoViewIfNeeded();
    await boardRowIn(scope, '보드 40번').click();
    await expect(currentBoardName(page)).toContainText('보드 40번');
    expect(errors).toEqual([]);
  });
}

test('폰 412: ≡로 서랍을 열어 보드를 고르면 서랍이 닫히고, 뒤로가기는 서랍만 닫는다', async ({ page }) => {
  const { errors } = await fixture(page, 412, { boards: [{ id: 'bp000001', name: '첫 보드' }, { id: 'bp000002', name: '둘째 보드' }], last: 'bp000001' });
  await expect(page.locator('[data-nbb-side]')).toBeHidden();
  await page.locator('[data-nbb] [data-nbb-drawer]').click();
  await expect(page.locator('dialog.nbb-drawer')).toBeVisible();
  await page.goBack();
  await expect(page.locator('dialog.nbb-drawer')).toBeHidden();
  await expect(page.locator('[data-note-board]')).toBeVisible(); // 화면은 그대로
  await pickBoard(page, '둘째 보드');
  await expect(page.locator('dialog.nbb-drawer')).toBeHidden();
  await expect(currentBoardName(page)).toHaveText('둘째 보드');
  expect(errors).toEqual([]);
});
