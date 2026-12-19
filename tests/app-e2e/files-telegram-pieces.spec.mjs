import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo, enterRow } from './helpers/files-server.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// DBSIZE130(요청 #3646): 텔레그램 자동 수집 글은 서버가 파일 목록에 넣지 않는다. 그 달 폴더를 열면 '비어 있어요'가 아니라 까닭 한 줄이 처음부터 보이고,
// 다른 저장소로 폴더째 옮기면 '원래 폴더에 그대로 두었다'고 알린다('빈 폴더로 남아요'라고 하지 않음). 이름은 모두 가짜.
const TEXT = '텔레그램 수집 글은 여기 보이지 않아요', EMPTY = '이 폴더는 비어 있어요';
const root = page => page.locator('#filesRoot');
const row = (page, key) => root(page).locator(`[data-fx-row="${key}"]`);
const now = page => root(page).locator(':is(.fx-crumb-now, .ft-focus-name)');
const fake = o => ({ source: 'gd', parent_id: null, is_folder: true, mime: null, size_bytes: null, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null, ...o });
async function begin(page, width) {
  const { errors, server } = await start(page, width);
  await installViewPrefsServer(page);
  server.items.push(fake({ item_id: 'gdR', name: '가짜 방' }), fake({ item_id: 'gdH', parent_id: 'gdR', name: 'messages' }),
    fake({ item_id: 'gdM', parent_id: 'gdH', name: '2026-10' }), fake({ item_id: 'gdE', parent_id: 'gdH', name: '가짜 빈 폴더' }),
    fake({ item_id: 'gdA', parent_id: 'gdR', name: '가짜 첨부.pdf', is_folder: false, mime: 'application/pdf', size_bytes: 1000 }));
  server.pieces = { gdM: 12 };
  await page.reload();
  await openFiles(page, width);
  await treeGo(page, 'gd', '');
  return { errors, server };
}

for (const width of [1280, 412]) test(`${width}: 달 폴더는 처음부터 까닭 한 줄, 다른 빈 폴더는 그대로 '비어 있어요'`, async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await begin(page, width);
  // 화면에 '비어 있어요'가 잠깐이라도 보였는지 적어 둔다(달 폴더를 여는 동안).
  const enter = async (key, name) => { await enterRow(page, row(page, key)); await expect(now(page)).toHaveText(name); };
  await enter('gd:gdR', '가짜 방');
  await enter('gd:gdH', 'messages');
  const list = root(page).locator('[data-fx-list]').first();
  await enter('gd:gdE', '가짜 빈 폴더');
  await expect(list).toContainText(EMPTY);
  await expect(list).not.toContainText(TEXT);
  // PC는 위치 줄·나무로, 폰은 뒤로 키로 한 단계 위로.
  if (width > 760) { await treeGo(page, 'gd', ''); await enter('gd:gdR', '가짜 방'); await enter('gd:gdH', 'messages'); } else await page.goBack();
  await expect(now(page)).toHaveText('messages');
  await page.evaluate(text => {
    window.__sawEmpty = false;
    const look = () => { if ([...document.querySelectorAll('#filesRoot .wait-empty')].some(e => e.getClientRects().length && e.textContent.includes(text))) window.__sawEmpty = true; };
    new MutationObserver(look).observe(document.querySelector('#filesRoot'), { childList: true, subtree: true, characterData: true });
  }, EMPTY);
  await enter('gd:gdM', '2026-10');
  await expect(list).toContainText(TEXT);
  await expect.poll(() => server.calls.some(c => c.action === 'folder' && c.body.id === 'gdM')).toBe(true);
  await expect(list).toContainText(TEXT);
  expect(await page.evaluate(() => window.__sawEmpty)).toBe(false);
  expect(errors).toEqual([]);
});

test('PC 1280: 수집 폴더를 원드라이브로 폴더째 옮기면 첨부만 보내고, 수집 글은 그대로 두었다고 알림', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await begin(page, 1280);
  await row(page, 'gd:gdR').click({ modifiers: ['Control'] });
  await root(page).locator('[data-fx-bar] [data-fx-cut]').click();
  const sheet = root(page).locator('[data-fx-dest]');
  await sheet.locator('[data-fx-dest-pick="od:"]').first().click();
  await sheet.locator('[data-fx-dest-go]').click();
  await expect(page.locator('body')).toContainText('텔레그램 수집 글은 함께 보내지 않고 원래 폴더에 그대로 두었어요', { timeout: 30000 });
  await expect(page.locator('body')).not.toContainText('빈 폴더로 남아요');
  const adds = server.calls.filter(c => c.action === 'job_add');
  expect(adds.flatMap(c => c.body.items.map(i => i.id))).toEqual(['gdA']);
  expect(errors).toEqual([]);
});
