import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo, enterRow } from './helpers/files-server.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// 이슈 #5218: [파일] 화면은 뒤에서 온 답(목록·폴더 바로 읽기·전송 진행)마다 다시 그린다. 그때 누르려던 단추의 키보드 초점,
// 펼친 목록, 체크한 값이 사라지면 안 된다(같은 단추는 같은 노드로 남는다 — 공용 dom-patch.mjs). 서버는 흉내, 파일 이름은 모두 가짜.
const root = page => page.locator('#filesRoot');
const pane = (page, i) => root(page).locator(`[data-fx-pane-i="${i}"]`);
const row = (page, key) => root(page).locator(`[data-fx-row="${key}"]`);
const bar = page => root(page).locator('[data-fx-bar]');
const sheet = page => root(page).locator('[data-fx-dest]');
const prev = page => root(page).locator('[data-fx-prev]');
const fake = o => ({ parent_id: null, is_folder: false, mime: null, size_bytes: 1000, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null, ...o });
async function begin(page, width, value = null) {
  const { errors, server } = await start(page, width);
  await installViewPrefsServer(page, value);
  await page.reload();
  return { errors, server };
}
// 화면 전체를 다시 읽고 다시 그린다(끝까지 기다림).
const redraw = page => page.evaluate(async () => { await window.KPTUFiles.refresh(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
async function keeps(page, target) {
  await target.focus();
  await expect(target).toBeFocused();
  await redraw(page);
  await expect(target).toBeFocused();
}
const TWO = { files_two: { pc: { wide: true, fold: true } } };

test('PC 1440 두 칸: 출처 목록을 Esc로 닫은 뒤 늦은 폴더 읽기 답이 와도 칸 머리 단추에 초점이 남는다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await begin(page, 1440, TWO);
  let asked = 0, answered = 0, release;
  const held = new Promise(r => { release = r; });
  await page.route(u => u.pathname === '/functions/v1/cloud-files', async r => {
    if (r.request().postDataJSON()?.action !== 'folder') return r.fallback();
    asked++; await held; await r.fallback(); answered++;
  });
  await openFiles(page, 1440);
  await expect.poll(() => asked).toBeGreaterThanOrEqual(2); // 두 칸 모두 폴더 바로 읽기를 물어 둠
  const head = pane(page, 1).locator('[data-fx-psrc]');
  await head.click();
  await expect(pane(page, 1).locator('[data-fx-psrc-menu]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pane(page, 1).locator('[data-fx-psrc-menu]')).toHaveCount(0);
  await expect(head).toBeFocused();
  release();
  await expect.poll(() => answered).toBe(asked);
  await redraw(page);
  await expect(head).toBeFocused();
  expect(errors).toEqual([]);
});

test('PC 1440 두 칸: 다시 그려도 출처 목록의 줄·정렬 고르기에 초점이 남는다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await begin(page, 1440, TWO);
  await openFiles(page, 1440);
  await expect(row(page, 'od:OD!1')).toBeVisible();
  await pane(page, 0).locator('[data-fx-psrc]').click();
  await keeps(page, pane(page, 0).locator('[data-fx-psrc-pick="gd"]'));
  await expect(pane(page, 0).locator('[data-fx-psrc-menu]')).toBeVisible();
  await page.keyboard.press('Escape');
  // 정렬: 다시 그려도 초점이 남고, 고른 값도 그대로.
  const sort = pane(page, 0).locator('[data-fx-sort]'), value = await sort.locator('option').nth(3).getAttribute('value');
  await sort.selectOption(value);
  await keeps(page, sort);
  await expect(sort).toHaveValue(value);
  expect(errors).toEqual([]);
});

test('PC 1440 한 칸: 다시 그려도 고르기 막대·받을 곳 창·같은 이름 묻기의 초점과 체크가 남는다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await begin(page, 1440);
  server.items.push(fake({ source: 'gd', item_id: 'gdSame1', parent_id: 'gdFolder1', name: '가짜 안내문.pdf' }), fake({ source: 'gd', item_id: 'gdSame2', parent_id: 'gdFolder1', name: '가짜 메모.txt' }));
  await openFiles(page, 1440);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!1'));
  await row(page, 'od:OD!11').click({ modifiers: ['Control'] });
  await row(page, 'od:OD!13').click({ modifiers: ['Control'] });
  await keeps(page, bar(page).locator('[data-fx-copy]'));
  await page.keyboard.press('Enter');
  const twist = sheet(page).locator('[data-fx-dest-twist="gd:"]').first();
  await twist.click();
  const to = sheet(page).locator('[data-fx-dest-pick="gd:gdFolder1"]').first();
  await keeps(page, to);
  // 키보드로 고르면 고른 줄에 초점이 남는다(창을 다시 그림).
  await page.keyboard.press('Enter');
  await expect(sheet(page).locator('.fx-dest-at')).toContainText('가짜 업무 공간');
  await expect(to).toBeFocused();
  await sheet(page).locator('[data-fx-dest-go]').click();
  const all = sheet(page).locator('[data-fx-ask-all]');
  await all.check();
  await keeps(page, all);
  await expect(all).toBeChecked();
  expect(errors).toEqual([]);
});

test('PC 1440 상세 칸: 다시 그려도 별표 단추 초점·글 스크롤·받은 사진이 남는다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await begin(page, 1440);
  await openFiles(page, 1440);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!2'));
  await root(page).locator('[data-fx-list] [data-fx-photos]').click();
  await row(page, 'od:OD!20').click();
  const img = prev(page).locator('.fx-pv-img');
  await expect(img).toBeVisible();
  await img.evaluate(el => { el.dataset.oldDraw = '1'; });
  await keeps(page, prev(page).locator('[data-fx-star-one]'));
  await expect(prev(page).locator('.fx-pv-img')).toHaveCount(1);
  await expect(img).toHaveAttribute('data-old-draw', '1');
  expect(errors).toEqual([]);
});
