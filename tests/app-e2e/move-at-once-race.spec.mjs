import { test, expect } from '@playwright/test';
import { failed, retry, gate, U, openNotes, folderOrder, folderUp, photos, root, tree, od, gd, shown, block, toFolder, pick, viaMenu, enter } from './helpers/move-at-once-server.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
import { folderSheet, sheetRow, sheetGo } from './helpers/folder-sheet.mjs';

// UI-바로반영(요청 #3885) 어긋나기 쉬운 때: 처리 중 새로고침·화면 이동, 다른 기기에서 먼저 바뀜, 늦게 온 옛 목록, 답만 못 받음, 서버 번호가 오기 전의 새 폴더.
// 누르는 즉시 보이고 거절되면 돌아오는 기본은 move-at-once-rest.spec.mjs. 이름은 모두 지어낸 것.
test.use({ hasTouch: false });
const moveTo = async (page, ids, name) => {
  await pick(page, ids); await root(page).locator('[data-photos-act-move]').click();
  await expect(folderSheet(page)).toBeVisible(); await sheetRow(page, name).click(); await sheetGo(page).click();
};
const openA = async page => { await enter(page, od(page, 'A')); await expect.poll(() => shown(page)).toEqual(['p1', 'p2', 'p3', 'p4']); };
const openG1 = async page => { await enter(page, gd(page, 'G1')); await expect.poll(() => shown(page)).toEqual(['gd:q1', 'gd:q2']); };
const nameIt = async (page, name) => { await root(page).locator('[data-photos-name-input]').fill(name); await root(page).locator('[data-photos-name-ok]').click(); };

// ---- 처리 중 새로고침·화면 이동 ----
test('사진을 이어 옮긴 채 새로고침하면 차례를 기다리던 것도 서버로 가고, 다시 열면 옮긴 자리로 보인다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await openA(page);
  await toFolder(page, ['p2'], 'B'); await toFolder(page, ['p3'], 'B');
  await expect.poll(() => shown(page)).toEqual(['p1', 'p4']);
  await expect.poll(() => g.held.length).toBe(1); // 둘째는 차례를 기다리는 중
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide'))); // 진짜 새로고침 때 나가는 요청은 흉내 서버가 볼 수 없어, 떠날 때의 신호로 본다
  await expect.poll(() => g.held.map(b => b.ids.join())).toEqual(['p2', 'p3']);
  await page.reload(); g.open();
  await expect.poll(() => s.od.media.filter(m => m.parent === 'B').map(m => m.id)).toEqual(['p2', 'p3']);
  await clickView(page, 'photos');
  await enter(page, od(page, 'A')); await expect.poll(() => shown(page)).toEqual(['p1', 'p4']);
  await expect(od(page, 'B').locator('.ft-num')).toHaveText('2');
});

test('옮긴 것을 되돌리는 중에 화면을 떠나도 되돌리기보다 옮기기가 나중에 들어가지 않는다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await openA(page);
  await toFolder(page, ['p2'], 'B'); await expect.poll(() => g.held.length).toBe(1);
  await toFolder(page, ['p3'], 'B'); await expect.poll(() => shown(page)).toEqual(['p1', 'p4']);
  await page.locator('.kptu-notice-undo').click(); // p3 되돌리기: 옮기기도 아직 못 나갔다
  await expect.poll(() => shown(page)).toEqual(['p1', 'p3', 'p4']);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await page.evaluate(() => new Promise(r => setTimeout(r, 50)));
  expect(g.held.map(b => b.ids.join())).toEqual(['p2']);
  g.open();
  await expect.poll(() => s.od.media.find(m => m.id === 'p2').parent).toBe('B');
  await expect.poll(() => s.writes.length).toBe(3);
  await expect.poll(() => s.od.media.find(m => m.id === 'p3').parent).toBe('A');
  expect(await shown(page)).toEqual(['p1', 'p3', 'p4']);
  expect(s.errors).toEqual([]);
});

for (const deny of [false, true]) test(`사진을 옮기고 다른 화면에 다녀오면 ${deny ? '거절된 것은 제자리에 있고 까닭이 뜬다' : '옮긴 그대로다'}`, async ({ page }) => {
  const s = await photos(page), g = block(s);
  await openA(page);
  await toFolder(page, ['p2'], 'B'); await expect.poll(() => g.held.length).toBe(1);
  await clickView(page, 'calendar');
  g.open({ deny });
  if (deny) await expect(retry(page)).toBeVisible(); else await expect.poll(() => s.od.media.find(m => m.id === 'p2').parent).toBe('B');
  await clickView(page, 'photos');
  await expect(od(page, 'A')).toBeVisible(); await enter(page, od(page, 'A'));
  await expect.poll(() => shown(page)).toEqual(deny ? ['p1', 'p2', 'p3', 'p4'] : ['p1', 'p3', 'p4']);
  expect(s.errors).toEqual([]);
});

// ---- 다른 기기에서 먼저 바뀜 · 답만 못 받음 ----
test('원드라이브 사진: 다른 기기에서 먼저 지운 사진은 못 옮긴 뒤 목록에서도 빠진다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await openA(page);
  s.partial = ['p2']; s.od.media.find(m => m.id === 'p2').parent = 'gone';
  await moveTo(page, ['p1', 'p2'], '가상 나');
  await expect.poll(() => shown(page)).toEqual(['p3', 'p4']);
  g.open();
  await expect(failed(page)).toContainText('1장은 못 옮겼어요');
  await expect(od(page, 'B').locator('.ft-num')).toHaveText('1');
  await expect.poll(() => shown(page)).toEqual(['p3', 'p4']);
  expect(s.errors).toEqual([]);
});

test('원드라이브 사진: 다른 기기에서 먼저 다른 폴더로 옮긴 사진을 되돌리면 그 폴더로 가고, 보던 목록에 남지 않는다', async ({ page }) => {
  const s = await photos(page);
  await openA(page);
  s.od.media.find(m => m.id === 'p2').parent = 'A1';
  await toFolder(page, ['p2'], 'B');
  await expect(od(page, 'B').locator('.ft-num')).toHaveText('1');
  await page.locator('.kptu-notice-undo').click();
  await expect.poll(() => s.od.media.find(m => m.id === 'p2').parent).toBe('A1');
  await expect.poll(() => shown(page)).toEqual(['p1', 'p3', 'p4']);
  expect(s.errors).toEqual([]);
});

test('구글 드라이브 사진: 일부만 거절되면 그것만 돌아오고 몇 장인지 알리며, 답만 못 받은 것은 서버에 있는 대로 보인다', async ({ page }) => {
  const s = await photos(page); let g = block(s);
  await openG1(page);
  s.partial = ['q2'];
  await moveTo(page, ['gd:q1', 'gd:q2'], '가상 둘');
  await expect.poll(() => shown(page)).toEqual([]);
  g.open();
  await expect.poll(() => shown(page)).toEqual(['gd:q2']);
  await expect(failed(page)).toContainText('1장을 옮겼어요 · 1장은 못 옮겼어요');
  s.partial = []; g = block(s);
  await moveTo(page, ['gd:q2'], '가상 둘');
  g.open({ lost: true });
  await expect(retry(page)).toBeVisible();
  await expect.poll(() => shown(page)).toEqual([]);
  expect(s.gd.photos.map(p => p.folder)).toEqual(['G2', 'G2']); expect(s.errors).toEqual([]);
});

test('구글 드라이브 폴더 이름: 이어 바꾸면 마지막 이름이 남고, 다른 기기에서 먼저 지운 폴더는 목록에서 빠진다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await expect(gd(page, 'G1')).toBeVisible();
  for (const name of ['가상 첫 이름', '가상 끝 이름']) { await viaMenu(page, gd(page, 'G1'), 'data-gfm-rename'); await nameIt(page, name); await expect(gd(page, 'G1')).toContainText(name); }
  g.open();
  await expect.poll(() => s.gd.folders[0].name).toBe('가상 끝 이름');
  await expect(gd(page, 'G1')).toContainText('가상 끝 이름');
  s.g = null; s.gd.folders = s.gd.folders.filter(f => f.id !== 'G2');
  await viaMenu(page, gd(page, 'G2'), 'data-gfm-rename'); await nameIt(page, '가상 없는 폴더');
  await expect(retry(page)).toBeVisible();
  await expect(gd(page, 'G2')).toHaveCount(0);
  expect(s.errors).toEqual([]);
});

// ---- 늦게 온 옛 목록 ----
test('늦게 온 옛 폴더 목록이 방금 지운 원드라이브 폴더와 방금 바꾼 구글 드라이브 이름을 되돌리지 않는다', async ({ page }) => {
  const s = await photos(page);
  await expect(gd(page, 'G1')).toBeVisible();
  await enter(page, od(page, 'B'));
  const old = s.old = gate();
  await viaMenu(page, od(page, 'B'), 'data-fm-rename'); await nameIt(page, '가상 나나'); // 이름이 들어간 뒤 나무를 다시 읽는다 → 그 답을 붙잡는다
  await tree(page).locator('[data-photos-gf-new]').click(); await nameIt(page, '가상 셋'); // 층도 다시 읽는다
  await expect.poll(() => old.held.length).toBe(2);
  s.old = null;
  await viaMenu(page, od(page, 'A'), 'data-fm-delete');
  await page.locator('.kptu-ask').getByRole('button', { name: '삭제', exact: true }).click();
  await expect(od(page, 'A')).toHaveCount(0);
  await viaMenu(page, gd(page, 'G1'), 'data-gfm-rename'); await nameIt(page, '가상 새 이름');
  await expect(gd(page, 'G1')).toContainText('가상 새 이름');
  await expect.poll(() => s.writes.length).toBe(4);
  old.open(); // 지우기·이름 전의 목록이 이제야 온다
  await page.evaluate(() => new Promise(r => setTimeout(r, 150)));
  await expect(od(page, 'A')).toHaveCount(0); await expect(gd(page, 'G1')).toContainText('가상 새 이름');
  await expect(gd(page, 'G9')).toBeVisible(); expect(s.errors).toEqual([]);
});

test('노트 폴더 순서: 늦게 온 옛 목록이 새 순서를 덮지 않고, 다른 기기에서 먼저 지운 폴더는 거절 뒤 목록에서 빠진다', async ({ page }) => {
  const { folders, errors } = await openNotes(page), old = gate();
  let first = true, reads = 0;
  await page.route(u => u.pathname === '/rest/v1/app_note_folders', async r => {
    const method = r.request().method();
    if (method === 'PATCH' && first) { first = false; return r.fulfill({ status: 500, json: { code: 'XX000', message: 'boom' } }); }
    if (method !== 'GET' || first || reads++) return r.fallback();
    const copy = structuredClone(folders).sort((a, b) => a.sort_order - b.sort_order); old.held.push(1); await old.wait; return r.fulfill({ json: copy }); // 거절 뒤 다시 읽는 목록을 떠 둔 채 답하지 않는다
  });
  await folderUp(page, 3);
  await expect.poll(() => old.held.length).toBe(1);
  await expect.poll(() => folderOrder(page)).toEqual([1, 2, 3]);
  await folderUp(page, 2); // 옛 목록이 오기 전에 다른 순서
  await expect.poll(() => folderOrder(page)).toEqual([2, 1, 3]);
  await expect.poll(() => folders.find(f => f.id === U(2)).sort_order < 1024).toBe(true);
  old.open();
  await page.evaluate(() => new Promise(r => setTimeout(r, 150)));
  expect(await folderOrder(page)).toEqual([2, 1, 3]);
  // 다른 기기에서 폴더 3을 지웠다.
  folders.splice(folders.findIndex(f => f.id === U(3)), 1);
  await folderUp(page, 3);
  await expect.poll(() => folderOrder(page)).toEqual([2, 1]);
  await expect(failed(page)).toBeVisible();
  expect(errors).toEqual([]);
});

// ---- 새 폴더: 서버 번호가 오기 전 ----
test('구글 드라이브 새 폴더(접힌 폴더 안): 번호가 오기 전에는 열리지도 받지도 않고, 답이 오면 목록을 다시 읽기 전이라도 바로 열고 넣을 수 있다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await openG1(page);
  await tree(page).locator('[data-photos-gf-new]').click(); await nameIt(page, '가상 셋');
  const made = tree(page).locator('[data-photos-gf]', { hasText: '가상 셋' });
  await expect(made).toBeVisible(); await expect(made).toHaveAttribute('inert', '');
  const box = await made.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // 눌러도 보던 폴더 그대로
  expect(await shown(page)).toEqual(['gd:q1', 'gd:q2']);
  await pick(page, ['gd:q1']); await root(page).locator('[data-photos-act-move]').click();
  await expect(folderSheet(page)).toBeVisible(); await sheetRow(page, '가상 하나').click();
  await expect(sheetRow(page, '가상 셋')).toHaveCount(0); // [옮길 곳]에도 아직 없다
  await page.keyboard.press('Escape'); await expect(folderSheet(page)).toBeHidden();
  const old = s.old = gate(); s.g = null; g.open();
  await expect(made).toHaveAttribute('data-photos-gf', 'G9'); await expect(made).not.toHaveAttribute('inert', '');
  await enter(page, gd(page, 'G9')); await expect(gd(page, 'G9')).toHaveClass(/ft-current/);
  await enter(page, gd(page, 'G1')); await expect.poll(() => shown(page)).toHaveLength(2); await expect(gd(page, 'G9')).toHaveCount(1);
  await gd(page, 'G9').evaluate(el => { el.dataset.before = '1'; });
  s.old = null; old.open();
  await expect(tree(page).locator('[data-before]')).toHaveCount(0); // 다시 읽은 목록으로 새로 그린 뒤에 누른다(그리는 사이 누르면 옛 칸이 사라진다)
  await expect(gd(page, 'G9')).toHaveCount(1);
  await pick(page, ['gd:q1']); await root(page).locator('[data-photos-act-move]').click();
  await sheetRow(page, '가상 하나').click(); await sheetRow(page, '가상 셋').click(); await sheetGo(page).click();
  await expect.poll(() => s.gd.photos.map(p => p.folder)).toEqual(['G9', 'G1']);
  await expect.poll(() => shown(page)).toEqual(['gd:q2']);
  expect(s.errors).toEqual([]);
});

test('구글 드라이브 새 폴더: 답만 못 받았으면 만들어진 폴더가 보이고, [다시 시도]해도 둘이 되지 않는다', async ({ page }) => {
  const s = await photos(page), g = block(s);
  await expect(gd(page, 'G1')).toBeVisible();
  for (const name of ['가상 셋', '가상 넷']) { await tree(page).locator('[data-photos-gf-new]').click(); await nameIt(page, name); } // 이어 둘
  await expect.poll(() => g.held.length).toBe(2);
  s.g = null; g.open({ lost: true });
  await expect(gd(page, 'G9')).toBeVisible(); await expect(gd(page, 'G10')).toBeVisible();
  await expect(retry(page).first()).toBeVisible(); await retry(page).first().click();
  await page.evaluate(() => new Promise(r => setTimeout(r, 150)));
  await expect(tree(page).locator('[data-photos-gf]', { hasText: '가상 넷' })).toHaveCount(1);
  expect(s.gd.folders.map(f => f.id)).toEqual(['G1', 'G2', 'G9', 'G10']); expect(s.errors).toEqual([]);
});
