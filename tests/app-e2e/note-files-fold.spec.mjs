import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { closeNote } from './helpers/note-close.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
// S86-03 NOTE-첨부접기(사용자 12/06): 노트 첨부 목록은 머리 한 줄 '첨부 N개'(꺾쇠) 아래에 두고, 노트를 열 때마다 접혀 있다.
// 누르면 펼침·다시 누르면 접힘(button + aria-expanded), 접혀도 개수는 보임, 첨부 0개 노트엔 머리도 목록도 없다.
// 다른 노트를 열었다 돌아오면 다시 접힘(저장하지 않음). 자료는 모두 가짜(네트워크 없음).
test.use({hasTouch: true});
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const at = '2026-12-05T12:00:00Z';
const pdf = (i, size = 2048) => ({drive_file_id: `drv_${i}`, file_name: `자료 ${i}.pdf`, mime_type: 'application/pdf', size_bytes: size});
const note = (id, title, raw, attachments, updated) => ({id, workspace_id: 'w', kind: 'note', title, raw_text: raw, occurred_at: at, created_at: at, updated_at: updated, archived_at: null, ai_export_allowed: true, attachments, metadata: {}, doc: null});
const NOTES = () => [
  note('n-many', '첨부 많은 노트', '본문 한 줄', Array.from({length: 7}, (_, i) => pdf(i + 1)), '2026-12-05T12:00:00Z'),
  note('n-none', '첨부 없는 노트', '본문만 있어요', [], '2026-12-04T12:00:00Z'),
  note('n-one', '첨부 하나 노트', '본문 둘째', [pdf(9)], '2026-12-03T12:00:00Z'),
];
async function fixture(page, width) {
  await page.setViewportSize({width, height: width > 900 ? 800 : 900});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const rows = NOTES();
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const q = new URL(r.request().url()).searchParams;
    if (r.request().method() !== 'GET') return r.fulfill({status: 500, json: {}});
    if (q.get('metadata')) return r.fulfill({json: []});
    const id = (q.get('id') || '').replace(/^eq\./, '');
    return r.fulfill({json: rows.filter(n => (!q.get('kind') || 'eq.' + n.kind === q.get('kind')) && (!id || n.id === id)).map(x => structuredClone(x))});
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => r.fulfill({json: []}));
  await page.route(SB + '/rest/v1/rpc/app_search_records', r => r.fulfill({json: {words: [], groups: []}}));
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await openKindMenu(page, 'note'); const kind = basketKindButton(page, 'note'); await expect(kind).toBeVisible(); await kind.click();
  await expect(page.locator('[data-note-row="n-many"]')).toBeVisible();
  return {errors};
}
const detail = page => page.locator('[data-note-detail]');
const openNote = async (page, id) => {
  if (await page.locator('[data-note-detail] [data-basket-read-text]').isVisible()) await closeNote(page);
  await expect(page.locator(`[data-note-row="${id}"]`)).toBeVisible();
  await page.locator(`[data-note-row="${id}"]`).click(); await expect(detail(page)).toBeVisible(); return detail(page); };

for (const width of [412, 1280]) {
  test(`첨부 N개 노트는 접힌 채 열리고, 머리 줄을 누르면 펼치고 다시 누르면 접는다 (${width})`, async ({page}) => {
    const f = await fixture(page, width);
    const d = await openNote(page, 'n-many');
    const head = d.locator('[data-note-files-toggle]');
    await expect(head).toBeVisible();
    await expect(head).toHaveText('첨부 7개');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(d.locator('[data-note-files-list]')).toBeHidden();
    await expect(d.locator('[data-note-attachments] .note-file-line')).toHaveCount(7);
    await expect(d.locator('[data-note-attachments] .note-file-line').first()).toBeHidden();
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await expect(head).toHaveText('첨부 7개');
    await expect(d.locator('[data-note-files-list]')).toBeVisible();
    await expect(d.locator('[data-note-attachments] .note-file-line').first()).toBeVisible();
    await expect(d.locator('[data-note-attachments] a.file-line-link').first()).toBeVisible();
    // 키보드: 머리 줄에 초점을 두고 Enter로 접는다.
    await head.focus(); await page.keyboard.press('Enter');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(d.locator('[data-note-files-list]')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(f.errors).toEqual([]);
  });

  test(`첨부 0개 노트에는 머리 줄도 목록도 없고, 다른 노트를 열면 다시 접힌다 (${width})`, async ({page}) => {
    const f = await fixture(page, width);
    let d = await openNote(page, 'n-none');
    await expect(d.locator('[data-note-files-toggle]')).toHaveCount(0);
    await expect(d.locator('[data-note-files-list]')).toHaveCount(0);
    await expect(d.locator('[data-note-attachments]')).toBeHidden();
    d = await openNote(page, 'n-many');
    await d.locator('[data-note-files-toggle]').click();
    await expect(d.locator('[data-note-files-toggle]')).toHaveAttribute('aria-expanded', 'true');
    d = await openNote(page, 'n-one');
    await expect(d.locator('[data-note-files-toggle]')).toHaveText('첨부 1개');
    await expect(d.locator('[data-note-files-toggle]')).toHaveAttribute('aria-expanded', 'false');
    expect(f.errors).toEqual([]);
  });
}
