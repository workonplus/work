import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// EBK1(요청 4861번): 업데이트를 읽다 수정 화면으로 들어간 뒤 뒤로가기·‹·Esc·[취소]·[저장]은 모두 읽던 그 글의 읽던 자리로,
// 한 번 더 뒤로가면 들어왔던 목록으로. 안 저장한 글이 있으면 묻는다. 수정 중 새로고침해도 헛도는 뒤로가기가 없다. 글은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', stamp = '2026-10-06T01:00:00Z';
const U = '10000000-0000-4000-8000-0000000000e1';
const LINES = Array.from({ length: 160 }, (_, i) => `가상 문단 ${i + 1}. ${'바다와 산을 걸은 이야기를 적는다. '.repeat(1 + i % 3).trim()}`);
const RAW = LINES.join('\n\n');
async function fixture(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], writes = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const rows = [{ id: U, workspace_id: 'w', kind: 'basket', title: null, raw_text: RAW, occurred_at: stamp, created_at: stamp, updated_at: stamp, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, tags: [] }];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const pick = row => (!q.get('kind') || 'eq.' + row.kind === q.get('kind')) && (!q.get('id') || 'eq.' + row.id === q.get('id'));
    if (req.method() === 'GET') return r.fulfill({ json: q.get('metadata') ? [] : rows.filter(pick).slice(Number(q.get('offset') || 0)) });
    if (req.method() === 'PATCH') { const body = req.postDataJSON(); writes.push(body); const hit = rows.filter(pick); hit.forEach(row => Object.assign(row, body, { updated_at: '2026-10-06T02:00:00Z' })); return r.fulfill({ json: hit }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.route(SB + '/rest/v1/app_documents?**', r => r.fulfill({ json: [] }));
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await expect(page.locator(`[data-basket-row="${U}"]`)).toBeVisible();
  return { errors, writes, rows };
}
const READ = '[data-basket-read-text]', EDIT = '[data-basket-text]';
const state = page => page.evaluate(() => ({ note: new URL(location.href).searchParams.get('note'), layers: history.state?.kptuLayers || [], idx: window.navigation.currentEntry.index }));
async function openUpdate(page) {
  await page.locator(`[data-basket-row="${U}"]`).click(); await expect(page.locator(READ)).toBeVisible(); await expect(page.locator(READ)).toContainText('가상 문단 160.');
  await page.evaluate(() => window.scrollTo(0, 1800));
  return { y: await page.evaluate(() => scrollY), st: await state(page) };
}
async function enter(page) {
  await page.locator('#basketNoteMenu [data-basket-edit]').dispatchEvent('click'); // ⋯ 메뉴를 열면 단추 쪽(맨 위)으로 가므로, 읽던 자리가 그대로 남는 길로 누른다
  await expect(page.locator('[data-basket-edit-actions]')).toBeVisible(); await expect(page.locator(EDIT)).toBeVisible();
}
const EXIT = {
  browser: page => page.evaluate(() => history.back()),
  cancel: page => page.locator('[data-basket-cancel]').click(),
  esc: async page => { await page.locator(EDIT).focus(); await page.keyboard.press('Escape'); },
  save: async page => { await page.locator(EDIT).fill(RAW + '\n새로쓴글'); await page.locator('[data-basket-save]').click(); },
  arrow: page => page.locator('[data-basket-detail] [data-basket-close], #basketDetail [data-basket-close]').first().click(),
};
async function readAgain(page, was, scroll = true) {
  await expect(page.locator(READ)).toBeVisible(); await expect(page.locator('[data-basket-edit-actions]')).toBeHidden();
  if (scroll) await expect.poll(async () => Math.abs(await page.evaluate(() => scrollY) - was.y), { message: '읽던 스크롤 자리 ' + was.y }).toBeLessThanOrEqual(3);
  const now = await state(page);
  expect(now.note, '같은 글 주소').toBe(was.st.note); expect(now.layers, '수정 겹은 닫힘').toEqual(was.st.layers); expect(now.idx, '기록 칸이 읽던 칸').toBe(was.st.idx);
}
for (const width of [412, 1280]) {
  const exits = ['browser', 'cancel', 'esc', 'save', ...(width < 761 ? ['arrow'] : [])];
  for (const how of exits) test(`EBK1 업데이트 수정 → ${how} → 읽던 그 글 그 자리, 한 번 더 뒤로 = 목록 (${width})`, async ({ page }) => {
    const { errors } = await fixture(page, width);
    const was = await openUpdate(page); expect(was.y).toBeGreaterThan(1000); expect(was.st.note).toBe(U);
    await enter(page); expect((await state(page)).layers.at(-1)).toBe('basket-noteedit');
    await EXIT[how](page);
    await readAgain(page, was, true);
    if (how === 'save') await expect(page.locator(READ)).toContainText('새로쓴글');
    await page.evaluate(() => history.back());
    await expect(page.locator(READ)).toBeHidden(); await expect(page.locator(`[data-basket-row="${U}"]`)).toBeVisible();
    expect((await state(page)).note).toBeNull();
    expect(errors).toEqual([]);
  });
  test(`EBK1 쓰던 글이 있으면 뒤로가기는 묻고, 머물면 수정 그대로·닫으면 저장 없이 읽던 자리 (${width})`, async ({ page }) => {
    const { errors, writes } = await fixture(page, width);
    const was = await openUpdate(page); await enter(page); await page.locator(EDIT).fill(RAW + '\n쓰던글');
    await page.evaluate(() => history.back());
    const ask = page.getByText('수정하던 내용을 저장하지 않고 읽기 화면으로', { exact: false }); await expect(ask).toBeVisible();
    await page.getByRole('button', { name: '머물기', exact: true }).click();
    await expect(page.locator('[data-basket-edit-actions]')).toBeVisible(); await expect(page.locator(EDIT)).toHaveValue(/쓰던글/);
    expect((await state(page)).layers.at(-1)).toBe('basket-noteedit');
    await page.evaluate(() => history.back()); await expect(ask).toBeVisible(); await page.getByRole('button', { name: '닫기', exact: true }).click();
    await readAgain(page, was); expect(writes).toEqual([]); await expect(page.locator(READ)).not.toContainText('쓰던글');
    expect(errors).toEqual([]);
  });
  test(`EBK1 수정 중 새로고침하면 읽기로 열리고 뒤로가기 한 번에 목록으로, 다시 수정해도 겹은 하나 (${width})`, async ({ page }) => {
    const { errors } = await fixture(page, width);
    await openUpdate(page); await enter(page); expect((await state(page)).layers).toContain('basket-noteedit');
    await page.reload(); await expect(page.locator(READ)).toBeVisible(); await expect(page.locator('[data-basket-edit-actions]')).toBeHidden();
    await expect.poll(async () => (await state(page)).layers).not.toContain('basket-noteedit');
    expect((await state(page)).note).toBe(U);
    await page.evaluate(() => history.back());
    await expect.poll(async () => (await state(page)).note).toBeNull();
    const was = await openUpdate(page); await enter(page); await page.evaluate(() => history.back()); await readAgain(page, was, false);
    expect(errors).toEqual([]);
  });
  test(`EBK1 목록 줄 ⋯ [수정]으로 바로 수정: 뒤로가기 = 그 글 읽기, 한 번 더 = 목록 (${width})`, async ({ page }) => {
    const { errors } = await fixture(page, width);
    await page.locator(`[data-basket-row-more="${U}"]`).click();
    await page.locator('#basketRowMenu').getByRole('button', { name: '수정', exact: true }).click();
    await expect(page.locator('[data-basket-edit-actions]')).toBeVisible();
    expect((await state(page)).layers).toEqual(['basket-note', 'basket-noteedit']);
    await page.evaluate(() => history.back()); await expect(page.locator(READ)).toBeVisible(); expect((await state(page)).layers).toEqual(['basket-note']);
    await page.evaluate(() => history.back()); await expect(page.locator(READ)).toBeHidden(); expect((await state(page)).note).toBeNull();
    expect(errors).toEqual([]);
  });
}
