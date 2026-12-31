import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { clickSheetSub } from './helpers/shell-navigation.mjs';

// EBK2(요청 4861번): 저장한 글을 읽다 [수정] 칸(제목·매체)을 열고 뒤로가기·[취소]·[저장]하면 읽던 그 글의 읽던 자리로(폰은 한 번 더 = 목록).
// 새로고침 뒤에도 헛도는 뒤로가기가 없다. 글·주소는 모두 지어낸 것.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const D1 = 'c6900000-0000-4000-8000-0000000000e1';
const D2 = 'c6900000-0000-4000-8000-0000000000e2';
const PARAS = Array.from({ length: 120 }, (_, i) => `가상 문단 ${i + 1}. 바다와 산을 걸은 이야기를 적는다.`);
const line = extra => ({ url: 'https://example.com/d/1', title: '직접 넣은 예시 글', site: 'example.com', saved_at: '2026-11-22T00:00:00Z', read_at: '2026-11-22T01:00:00Z', body_state: 'ok', body_at: '2026-11-23T00:30:00Z', business_area_id: null, updated_at: '2026-11-23T00:30:00Z', origin: 'direct', news_article_id: null, outside_article_id: null, ...extra });
async function start(page, width, more = []) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], patches = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const reading = [line({ id: D1 }), ...more];
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const eq = k => (u.searchParams.get(k) || '').replace(/^eq\./, '');
    if (p === '/functions/v1/outside-feed') return ok({ ok: true, sources: [] });
    if (p === '/functions/v1/news-feed') return ok({ ok: true, sources: [], limits: {}, status: 'ok' });
    if (p === '/functions/v1/ai-assist') return ok({ ok: true, detail: null, ran: false, added: 0 });
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table === 'app_reading_items') {
      if (method === 'PATCH') { const body = req.postDataJSON(); patches.push({ id: eq('id'), body }); Object.assign(reading[0], body); return ok([{ ...reading[0], body: PARAS.join('\n\n') }]); }
      if (eq('id')) return ok(reading.filter(r => r.id === eq('id')).map(r => ({ ...r, body: PARAS.join('\n\n') })));
      if (u.searchParams.get('news_article_id') || u.searchParams.get('outside_article_id')) return ok([]);
      return ok([...reading]);
    }
    if (table.startsWith('app_news_') || table.startsWith('app_now_') || table.startsWith('app_outside_') || table === 'app_feed_reads') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    return route.fallback();
  });
  if (width <= 760) { await page.locator('#mobileMenuTab').click(); await clickSheetSub(page, 'reading'); }
  else await page.locator('#appView>.app-nav').getByRole('link', { name: '저장한 글', exact: true }).click();
  await expect(page.locator('#readingView')).toBeVisible();
  await page.locator('#readingView [data-rd-list] .rd-switch [data-filter-value="all"]').click();
  return { errors, patches };
}
const row = page => page.locator(`#readingView [data-rd-list] .rd-row[data-rd-open="${D1}"]`);
const detail = page => page.locator('#readingView [data-rd-detail]');
const form = page => detail(page).locator('[data-rd-edit-form]');
const state = page => page.evaluate(() => ({ layers: history.state?.kptuLayers || [], idx: window.navigation.currentEntry.index }));
const scroller = page => page.evaluate(() => scrollY);
async function openItem(page, width) {
  await row(page).click(); await expect(detail(page).locator('.rd-title')).toBeVisible();
  await expect(detail(page)).toContainText('가상 문단 120.');
  if (width < 600) await page.evaluate(() => window.scrollTo(0, 1500));
  return { y: await scroller(page), st: await state(page) };
}
async function enter(page) {
  await detail(page).locator('[data-rd-head-more]').dispatchEvent('click'); await page.locator('#rdRowMenu [data-rd-act="edit"]').click();
  await expect(form(page)).toBeVisible();
}
const EXIT = {
  browser: page => page.evaluate(() => history.back()),
  cancel: page => detail(page).locator('[data-rd-edit-cancel]').click(),
  save: async page => { await form(page).locator('input[name="title"]').fill('고친 예시 제목'); await form(page).getByRole('button', { name: '저장' }).click(); },
};
for (const width of [412, 1280]) {
  for (const how of ['browser', 'cancel', 'save']) test(`EBK2 저장한 글 [수정] → ${how} → 읽던 그 글${width < 600 ? ' 그 자리' : ''} (${width})`, async ({ page }) => {
    const { errors, patches } = await start(page, width);
    const was = await openItem(page, width); if (width < 600) expect(was.y).toBeGreaterThan(800);
    await enter(page); expect((await state(page)).layers.at(-1)).toBe('reading-edit');
    await EXIT[how](page);
    await expect(form(page)).toHaveCount(0); await expect(detail(page).locator('.rd-title')).toBeVisible();
    await expect(detail(page)).toContainText('가상 문단 120.');
    if (width < 600) await expect.poll(async () => Math.abs(await scroller(page) - was.y)).toBeLessThanOrEqual(3);
    const now = await state(page); expect(now.layers, '수정 겹은 닫힘').toEqual(was.st.layers); expect(now.idx, '기록 칸이 읽던 칸').toBe(was.st.idx);
    if (how === 'save') { expect(patches.length).toBe(1); await expect(detail(page).locator('.rd-title')).toHaveText('고친 예시 제목'); } else expect(patches).toEqual([]);
    if (width < 600) { await page.evaluate(() => history.back()); await expect(detail(page)).toBeHidden(); await expect(row(page)).toBeVisible(); }
    expect(errors).toEqual([]);
  });
  test(`EBK2 수정 중 새로고침하면 열려 있던 글은 닫히고 뒤로가기가 헛돌지 않음 (${width})`, async ({ page }) => {
    const { errors } = await start(page, width);
    await openItem(page, width); await enter(page); expect((await state(page)).layers).toContain('reading-edit');
    await page.reload(); await expect(page.locator('#readingView')).toBeVisible();
    await expect.poll(async () => (await state(page)).layers, { timeout: 8000 }).not.toContain('reading-edit');
    expect(errors).toEqual([]);
  });
}
// 요청 5553번 A-10: 고치던 제목이 있으면 뒤로가기·다른 글 열기가 먼저 묻는다(전에는 묻지 않고 버렸다).
for (const width of [412, 690, 1280]) test(`저장한 글 [수정] 중 고친 제목이 있으면 뒤로가기가 묻는다: [머물기] = 쓰던 글 그대로, [닫기] = 읽던 글 (${width})`, async ({ page }) => {
  const { errors, patches } = await start(page, width);
  await openItem(page, width); await enter(page);
  const title = form(page).locator('input[name="title"]'), ask = page.locator('.kptu-ask-text');
  await title.fill('고치던 예시 제목');
  await page.evaluate(() => history.back());
  await expect(ask).toHaveText('수정하던 내용을 저장하지 않고 닫을까요?');
  await page.getByRole('button', { name: '머물기', exact: true }).click();
  await expect(ask).toHaveCount(0); await expect(title).toHaveValue('고치던 예시 제목');
  expect((await state(page)).layers.at(-1)).toBe('reading-edit');
  await page.evaluate(() => history.back());
  await expect(ask).toBeVisible();
  await page.locator('.kptu-ask-actions .danger').click();
  await expect(form(page)).toHaveCount(0); await expect(detail(page).locator('.rd-title')).toHaveText('직접 넣은 예시 글');
  expect((await state(page)).layers).not.toContain('reading-edit');
  // 고친 것이 없으면 묻지 않는다.
  await enter(page); await page.evaluate(() => history.back()); await expect(form(page)).toHaveCount(0); await expect(ask).toHaveCount(0);
  expect(patches).toEqual([]); expect(errors).toEqual([]);
});
test('저장한 글 [수정] 중 두 칸에서 다른 글을 누르면 묻고, [머물기]면 쓰던 글 그대로 (1280)', async ({ page }) => {
  const { errors } = await start(page, 1280, [line({ id: D2, title: '다른 예시 글', url: 'https://example.com/d/2' })]);
  await openItem(page, 1280); await enter(page);
  const title = form(page).locator('input[name="title"]'), other = page.locator(`#readingView [data-rd-list] .rd-row[data-rd-open="${D2}"]`);
  await title.fill('고치던 예시 제목');
  await other.click(); await page.getByRole('button', { name: '머물기', exact: true }).click();
  await expect(title).toHaveValue('고치던 예시 제목');
  await other.click(); await page.locator('.kptu-ask-actions .danger').click();
  await expect(form(page)).toHaveCount(0); await expect(detail(page).locator('.rd-title')).toHaveText('다른 예시 글');
  expect(errors).toEqual([]);
});
