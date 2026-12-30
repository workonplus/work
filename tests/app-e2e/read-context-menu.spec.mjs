// 이슈 5467 읽는 글 우클릭(기준표 C2·C3·C5·C7): 업무 자료에서 연 노트의 글·제목·머리 줄·아래 바탕 우클릭 = 그 노트의 메뉴([수정] 맨 앞 + 목록 줄 메뉴와 같은 항목),
// 폴더 빈자리 메뉴는 빈자리에서만. 읽는 중 삭제·옮기기·이름 바꾸기 뒤에도 읽기 화면이 어긋나지 않는다. 이름은 모두 지어낸 것, 가짜 서버.
import {test, expect} from '@playwright/test';
import {bootLibrary} from './helpers/library-folder-server.mjs';
import {noteServer, FOLDERS, DOCS, ITEMS, LA, LB, N1, N2} from './helpers/library-notes-server.mjs';
import {openNewsDoc} from './helpers/doc-view.mjs';
import {shownMenuLabels} from './helpers/read-ctx-screens.mjs';
import {treeEnter} from './helpers/tree-enter.mjs';

const W = 1280;
const read = page => page.locator('#documentList [data-lu-note-read]');
const row = page => page.locator(`#documentList .lu-row[data-lu-note="${N1}"]`);
const menu = page => page.locator('#luMorePanel');
const labels = page => menu(page).locator('button:visible').evaluateAll(a => a.map(b => (b.childNodes[0].textContent || '').trim()));
const NOTE_ITEMS = ['이름 바꾸기', '폴더로 옮기기…', '노트에서 보기', '삭제'];
async function boot(page, {two = false, edit = null} = {}) {
  const before = async (p, s) => { await noteServer()(p, s); if (edit) Object.assign(s.notes.find(n => n.id === N1), edit); };
  const r = await bootLibrary(page, W, {folders: FOLDERS, items: ITEMS, docs: DOCS, init: {viewPrefs: {library_two: two}}, before});
  await page.locator('#libraryGroupBy').selectOption({label: '폴더'});
  return r;
}
async function openRead(page, opt) {
  const r = await boot(page, opt);
  await treeEnter(page.locator(`#libraryFolderNav [data-lu-nav="${LA}"]`));
  await row(page).click();
  await expect(read(page)).toBeVisible();
  return r;
}
async function expectNoteMenu(page) {
  await expect(menu(page)).toBeVisible();
  await expect(page.locator('#luAreaMenu:visible')).toHaveCount(0);
  const got = await labels(page);
  expect(got[0]).toBe('수정');
  expect(got.slice(1).map(x => x.replace(/…$/, ''))).toEqual(NOTE_ITEMS.map(x => x.replace(/…$/, '')));
}
const closeMenu = async page => { await page.keyboard.press('Escape'); await expect(menu(page)).toBeHidden(); };

test('C7 업무 자료 노트 1280: 글·제목·길·머리 줄·글 아래 바탕 우클릭 = 그 노트 메뉴, 누른 자리에', async ({page}) => {
  const {errors} = await openRead(page);
  for (const sel of ['[data-lu-nr-text]', '[data-lu-nr-title]', '.lu-nr-crumb-i', '[data-lu-nr-when]', '.lu-nr-head']) {
    const b = await read(page).locator(sel).first().boundingBox();
    const at = sel === '.lu-nr-head' ? {x: b.x + b.width * 0.6, y: b.y + b.height / 2} : {x: b.x + 12, y: b.y + b.height / 2};
    await page.mouse.click(at.x, at.y, {button: 'right'});
    await expectNoteMenu(page);
    const m = await menu(page).boundingBox();
    expect(Math.abs(m.x - at.x)).toBeLessThan(3);
    await closeMenu(page);
  }
  // 글 아래 바탕(읽기 칸 밖 화면 바탕까지).
  const r = await read(page).boundingBox();
  await page.mouse.click(r.x + r.width / 2, Math.min(r.y + r.height + 120, 860), {button: 'right'});
  await expectNoteMenu(page);
  await closeMenu(page);
  await expect(read(page)).toBeVisible();
  // [수정] = 머리의 [수정]과 같은 큰 창.
  await read(page).locator('[data-lu-nr-text]').click({button: 'right'});
  await menu(page).getByRole('button', {name: '수정', exact: true}).click();
  await expect(page.locator('.ed-window [data-edw-title]')).toHaveValue('가상 노트 하나');
  expect(errors).toEqual([]);
});

test('C1 업무 자료 노트 1280: 줄 메뉴와 항목·차례가 같다([열기] 자리만 [수정])', async ({page}) => {
  await boot(page);
  await treeEnter(page.locator(`#libraryFolderNav [data-lu-nav="${LA}"]`));
  await row(page).click({button: 'right'});
  const list = await labels(page);
  await closeMenu(page);
  await row(page).click();
  await read(page).locator('[data-lu-nr-text]').click({button: 'right'});
  await expect(menu(page)).toBeVisible();
  expect(list[0]).toBe('열기');
  expect(await labels(page)).toEqual(['수정', ...list.slice(1)]);
});

test('C5 업무 자료 노트 1280: Shift+F10 = 같은 메뉴', async ({page}) => {
  await openRead(page);
  await expect(read(page)).toBeFocused();
  await page.keyboard.press('Shift+F10');
  await expectNoteMenu(page);
  const r = await read(page).boundingBox(), m = await menu(page).boundingBox();
  expect(m.y).toBeGreaterThanOrEqual(r.y); expect(m.y).toBeLessThan(r.y + 80);
  await closeMenu(page);
  await expect(read(page)).toBeFocused();
});

test('C3 업무 자료 노트 1280: 글을 골라 두고 우클릭 = 노트 항목 + 고른 글 항목([삭제]는 맨 아래), [복사]는 고른 글', async ({page, context}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const {errors} = await openRead(page);
  const text = read(page).locator('[data-lu-nr-text]');
  const at = await text.evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getClientRects()[0]; return {x: b.left + 12, y: b.top + b.height / 2}; });
  await page.mouse.dblclick(at.x, at.y);
  const word = await page.evaluate(() => getSelection().toString().trim());
  expect(word).toBeTruthy();
  await expect(page.locator('.hl-bar:visible')).toHaveCount(0); // 새 막대를 더하지 않는다
  await page.mouse.click(at.x, at.y, {button: 'right'});
  await expect(menu(page)).toBeVisible();
  const got = (await labels(page)).map(x => x.replace(/…$/, ''));
  expect(got.filter(x => x !== '공유')).toEqual(['수정', '이름 바꾸기', '폴더로 옮기기', '노트에서 보기', '복사', '삭제']);
  await menu(page).getByRole('button', {name: '복사', exact: true}).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(word);
  expect(errors).toEqual([]);
});

test('C2 업무 자료 1280: 노트를 연 채 왼쪽 나무 빈 곳, 노트를 닫은 목록 빈 곳은 여전히 빈자리 메뉴', async ({page}) => {
  await openRead(page);
  const nav = await page.locator('#libraryFolderNav').boundingBox();
  await page.mouse.click(nav.x + nav.width / 2, nav.y + nav.height - 6, {button: 'right'});
  await expect(page.locator('#luAreaMenu')).toBeVisible();
  await expect(menu(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#luAreaMenu')).toBeHidden();
  await read(page).locator('[data-lu-nr-back]').click();
  await expect(row(page)).toBeVisible();
  const last = await page.locator('#documentList .lu-row').last().boundingBox();
  await page.mouse.click(last.x + last.width / 2, last.y + last.height + 60, {button: 'right'});
  await expect(page.locator('#luAreaMenu')).toBeVisible();
  await expect(page.locator('#luAreaMenu').getByRole('button', {name: '새 폴더', exact: true})).toBeVisible();
});

test('C7 업무 자료 두 칸 1280: 누른 칸의 노트 메뉴, 다른 칸 빈 곳은 빈자리 메뉴', async ({page}) => {
  await boot(page, {two: true});
  const pane = i => page.locator(`#documentList [data-lu-pane-i="${i}"]`);
  await pane(1).locator(`[data-lu-nav="${LA}"]`).click({button: 'right'});
  await page.locator('#luFolderMenu [data-lu-folder-action="enter"]').click();
  await pane(1).locator(`[data-lu-note="${N1}"]`).click();
  await expect(pane(1).locator('[data-lu-note-read]')).toBeVisible();
  await pane(1).locator('[data-lu-nr-text]').click({button: 'right'});
  await expectNoteMenu(page);
  await closeMenu(page);
  const b = await pane(0).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height - 6, {button: 'right'});
  await expect(page.locator('#luAreaMenu')).toBeVisible();
  await expect(menu(page)).toBeHidden();
});

test('C4 업무 자료 노트 1280: 이름 칸 위와 Shift+우클릭은 브라우저 메뉴 그대로', async ({page}) => {
  await openRead(page);
  await page.evaluate(() => { window.__ctx = []; window.addEventListener('contextmenu', e => setTimeout(() => window.__ctx.push(e.defaultPrevented))); });
  await page.keyboard.press('F2');
  const box = read(page).locator('input.lu-rename-input');
  await expect(box).toBeFocused();
  await box.click({button: 'right'});
  await expect.poll(() => page.evaluate(() => window.__ctx)).toEqual([false]);
  await expect(menu(page)).toBeHidden();
});

const act = async (page, name) => { await read(page).locator('[data-lu-nr-text]').click({button: 'right'}); await menu(page).getByRole('button', {name}).click(); };

test('읽는 중 [이름 바꾸기] 1280: 제목 자리에서 바꾸고 제목·길·목록 줄이 바로 바뀐다 · 되돌리기 · Esc 취소', async ({page}) => {
  const {errors, s} = await openRead(page);
  await act(page, /^이름 바꾸기/);
  const box = read(page).locator('input.lu-rename-input');
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('가상 노트 하나');
  await box.fill('버릴 이름'); await page.keyboard.press('Escape');
  await expect(read(page).locator('[data-lu-nr-title]')).toHaveText('가상 노트 하나');
  await expect(read(page)).toBeVisible();
  await act(page, /^이름 바꾸기/);
  await box.fill('가상 노트 새 이름'); await page.keyboard.press('Enter');
  await expect(read(page).locator('[data-lu-nr-title]')).toHaveText('가상 노트 새 이름');
  await expect(read(page).locator('.lu-nr-crumb-i').last()).toHaveText('가상 노트 새 이름');
  await page.getByRole('button', {name: '되돌리기'}).first().click(); // 알림은 저장 답이 온 뒤에 뜬다
  await expect(read(page).locator('[data-lu-nr-title]')).toHaveText('가상 노트 하나');
  await expect(read(page).locator('.lu-nr-crumb-i').last()).toHaveText('가상 노트 하나');
  expect(s.noteWrites.filter(w => w.method === 'PATCH').map(w => w.body.title)).toEqual(['가상 노트 새 이름', '가상 노트 하나']);
  await page.goBack();
  await expect(read(page)).toHaveCount(0);
  await expect(row(page).locator('.lu-row-title')).toHaveText('가상 노트 하나');
  expect(errors).toEqual([]);
});

test('읽는 중 [폴더로 옮기기] 1280: 읽던 글은 그대로, 길만 새 폴더 · 뒤로가기 = 열었던 폴더(그 노트는 없음)', async ({page}) => {
  const {errors, s} = await openRead(page);
  await act(page, /^폴더로 옮기기/);
  const sheet = page.getByRole('dialog').filter({hasText: '옮길 곳'});
  await expect(sheet).toBeVisible();
  await sheet.getByText('가상 B', {exact: true}).first().click();
  await sheet.getByRole('button', {name: /여기로|옮기기/}).last().click();
  await expect(read(page).locator('.lu-nr-crumb-i')).toHaveText(['업무 자료', '가상 B', '가상 노트 하나']);
  await expect(read(page).locator('[data-lu-nr-text]')).toContainText('가상 노트 하나 본문');
  await expect.poll(() => s.noteWrites.length).toBeGreaterThan(0);
  await page.goBack();
  await expect(read(page)).toHaveCount(0);
  await expect(page.locator('#documentList')).toContainText('파일 가');
  await expect(row(page)).toHaveCount(0);
  await treeEnter(page.locator(`#libraryFolderNav [data-lu-nav="${LB}"]`));
  await expect(row(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('읽는 중 [삭제] 1280: 읽기 화면이 닫히고 그 폴더 목록(그 줄 없음) · 되돌리기 · 뒤로가기는 업무 자료 안', async ({page}) => {
  const {errors, s} = await openRead(page);
  await act(page, '삭제');
  await expect(read(page)).toHaveCount(0);
  await expect(row(page)).toHaveCount(0);
  await expect(page.locator('#documentList')).toContainText('파일 가');
  await expect.poll(() => s.noteTrash).toEqual([N1]);
  await expect(page.locator('#libraryView')).toBeVisible();
  await expect(page.locator('#libraryPath')).toBeVisible();
  await page.getByRole('button', {name: '되돌리기'}).first().click();
  await expect(row(page)).toBeVisible();
  await expect(read(page)).toHaveCount(0);
  // 다시 열고 뒤로가기 한 번 = 그 폴더 목록(기록 칸이 남거나 모자라지 않음).
  await row(page).click(); await expect(read(page)).toBeVisible();
  await page.goBack();
  await expect(read(page)).toHaveCount(0); await expect(row(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('읽는 중 [노트에서 보기] 1280: 노트 화면 그 노트로', async ({page}) => {
  const {errors} = await openRead(page);
  await act(page, '노트에서 보기');
  await expect(page.locator('#libraryView')).toBeHidden();
  expect(errors).toEqual([]);
});

test('C4 업무 자료 노트 1280: 글 속 링크·첨부 링크 위는 브라우저 메뉴, 첨부 줄은 그 노트 메뉴', async ({page}) => {
  await openRead(page, {edit: {raw_text: '가상 글 [가상 링크](https://example.com/a) 끝', attachments: [{drive_file_id: 'drv-1', file_name: '가상 붙임.pdf', mime_type: 'application/pdf', size_bytes: 1000}]}});
  await page.evaluate(() => { window.__ctx = []; window.addEventListener('contextmenu', e => setTimeout(() => window.__ctx.push(e.defaultPrevented))); });
  await expect(read(page).locator('a[href]').first()).toBeVisible();
  const n = await read(page).locator('a[href]').count();
  for (let i = 0; i < n; i++) await read(page).locator('a[href]').nth(i).click({button: 'right'});
  await expect.poll(() => page.evaluate(() => window.__ctx)).toEqual(Array(n).fill(false));
  await expect(menu(page)).toBeHidden();
  await read(page).locator('[data-lu-nr-files] .note-file-line').getByText('가상 붙임').click({button: 'right'});
  await expectNoteMenu(page);
});

test('C7 업무 자료 노트 1280: 사진만 있는 노트의 사진 위도 그 노트 메뉴(빈 메뉴 아님)', async ({page}) => {
  await openRead(page, {edit: {raw_text: '', attachments: [{drive_file_id: 'drv-2', file_name: '가상 사진.png', mime_type: 'image/png', size_bytes: 1000}]}});
  await read(page).locator('.note-photo').click({button: 'right'});
  await expectNoteMenu(page);
});

test('C7 업무 자료 전체에서 연 노트 1280: 줄 메뉴처럼 [폴더로 가기]도 있고, 누르면 읽기를 닫고 그 자리의 그 줄로', async ({page}) => {
  const {errors} = await boot(page);
  const out = page.locator(`#documentList .lu-row[data-lu-note="${N2}"]`);
  await out.click();
  await expect(read(page)).toBeVisible();
  await read(page).locator('[data-lu-nr-text]').click({button: 'right'});
  await expect(menu(page)).toBeVisible();
  expect((await labels(page)).slice(0, 2)).toEqual(['수정', '폴더로 가기']);
  await menu(page).getByRole('button', {name: '폴더로 가기'}).click();
  await expect(read(page)).toHaveCount(0);
  await expect(out).toBeVisible();
  await expect(page.locator('#libraryView')).toBeVisible();
  expect(errors).toEqual([]);
});

// 같은 뿌리(화면 메뉴가 읽는 글을 삼킴): 원문 ⋯가 잠시 없는 동안(번역 중)에도 '읽을 거리 메뉴'([지금 채우기]…)가 글 위에 뜨지 않는다.
test('C2 읽을 거리 글 1280: 번역하는 동안 글 우클릭에 화면 메뉴가 뜨지 않는다', async ({page}) => {
  const {errors, detail} = await openNewsDoc(page, W);
  await page.locator('#outsideRoot [data-nc-item="e1"]').click({position: {x: 60, y: 12}});
  await expect(detail.locator('[data-nd-ob-more]')).toBeVisible();
  let go; const held = new Promise(r => { go = r; });
  await page.route(u => u.pathname === '/functions/v1/news-feed' && u.searchParams.get('action') === 'translate', async r => { await held; await r.fallback(); });
  await detail.locator('[data-nd-translate]').click();
  await expect(detail.locator('[data-nd-ob-more]')).toHaveCount(0);
  await detail.locator('.nd-title').click({button: 'right'});
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await shownMenuLabels(page)).toEqual([]);
  await expect(page.locator('[data-os-more]')).toHaveAttribute('aria-expanded', 'false');
  go();
  await expect(detail.locator('[data-nd-ob-more]')).toBeVisible();
  await detail.locator('.nd-title').click({button: 'right'});
  await expect.poll(() => shownMenuLabels(page)).toContain('수정');
  expect(errors).toEqual([]);
});
