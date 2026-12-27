import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
// 요청 3665 ①: 일기 글 칸도 노트와 같은 편집 도구 — 블록 모드 단추(⋮⋮), PC 사진 우클릭 = 그 사진 메뉴(자르기·보이는 부분·따로 놓기…),
// 묶음 안 사진을 따로 놓으면 저장한 글에서도 따로. 블록 켜기·끄기는 노트와 같은 내 기본값(서버 view_prefs.note_blocks). 합성 데이터, 폰 412·PC 1280.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const at = '2026-10-05T01:00:00Z';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const DAY = '2026-10-05';
const img = id => ({ type: 'image', attrs: { src: 'drive:' + id, alt: '' } });
const DOC = { v: 'ed1', doc: { type: 'doc', content: [
  { type: 'paragraph', attrs: { style: 'body' }, content: [{ type: 'text', text: '합성 하루 첫 줄' }] },
  { type: 'photo_row', content: [img('b1'), img('b2'), img('b3')] },
  { type: 'paragraph', attrs: { style: 'body' }, content: [{ type: 'text', text: '사이 글' }] },
  img('b4'),
  { type: 'paragraph', attrs: { style: 'body' } },
] } };

async function fixture(page, { width }) {
  await page.setViewportSize({ width, height: width >= 1000 ? 900 : 915 });
  const pic = n => ({ drive_file_id: n, file_name: n + '.jpg', mime_type: 'image/jpeg', size_bytes: 100 });
  const rows = [{ id: 'd5', workspace_id: 'w', kind: 'diary', journal_day: DAY, raw_text: '합성 하루 첫 줄 [사진] [사진] [사진] 사이 글 [사진]', doc: DOC, title: null, occurred_at: at, created_at: at,
    updated_at: '2026-10-05T02:00:00Z', archived_at: null, attachments: [pic('b1'), pic('b2'), pic('b3'), pic('b4')], metadata: { body_photos: ['b1', 'b2', 'b3', 'b4'] } }];
  const errors = [], writes = [];
  let stamp = 10;
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  const install = async () => {
    const match = (row, q) => [...q.entries()].every(([k, v]) => { if (['select', 'order', 'limit', 'offset'].includes(k)) return true; const [op, ...rest] = v.split('.'), val = rest.join('.'), cell = k === 'attachments' ? JSON.stringify(row.attachments) : row[k]; return op === 'eq' ? String(cell) === val : op === 'gte' ? String(cell) >= val : op === 'lte' ? String(cell) <= val : true; });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
      const req = r.request(), q = new URL(req.url()).searchParams, method = req.method();
      if (method === 'GET') { if (q.get('metadata')) return r.fulfill({ json: [] }); return r.fulfill({ json: rows.filter(row => match(row, q)).map(x => structuredClone(x)) }); }
      if (method === 'PATCH') { const body = req.postDataJSON(); writes.push(body); const hit = rows.filter(row => match(row, q)); for (const row of hit) Object.assign(row, body, { updated_at: `2026-10-05T03:00:${String(stamp++).padStart(2, '0')}Z` }); return r.fulfill({ json: hit.map(x => structuredClone(x)) }); }
      return r.fulfill({ status: 500, json: {} });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_record_links', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async r => {
      const action = new URL(r.request().url()).searchParams.get('action');
      if (action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (action === 'photo-prune') return r.fulfill({ json: { action: 'photo-prune', ok: true, trashed: 0, kept: 0, failed: 0, unknown: 0 } });
      return r.fulfill({ status: 404, json: {} });
    });
  };
  await openHome(page, { beforeLoad: install });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await expect(page.locator('#diaryView')).toBeVisible();
  await page.locator(`#diaryRoot [data-diary-day="${DAY}"]`).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = page.locator('#diaryRoot [data-diary-editor]'), box = ed.locator('[data-diary-text]');
  await expect(box.locator('.ProseMirror')).toBeVisible();
  await expect(box.locator('.ed-photo-row .ed-photo-img')).toHaveCount(3);
  return { rows, writes, errors, ed, box };
}
const cmd = (page, key) => page.locator(`.ed-block-menu [data-ed-block-cmd="${key}"]`);

for (const width of [412, 1280]) {
  test(`일기 글 칸에도 노트와 같은 블록 모드 단추가 있다 (${width})`, async ({ page }) => {
    const f = await fixture(page, { width });
    await expect(f.box.locator('.ed-blocks-btn')).toHaveCount(1);
    expect(f.errors).toEqual([]);
  });
}

test.describe('PC 1280', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('일기 글 칸 혼자 놓인 사진 우클릭 메뉴에도 노트처럼 [자르기]가 있다', async ({ page }) => {
    const f = await fixture(page, { width: 1280 });
    const solo = f.box.locator('.ProseMirror > .ed-photo');
    await expect(solo).toHaveCount(1);
    await solo.click({ button: 'right' });
    await expect(page.locator('.ed-block-menu')).toHaveAttribute('data-ed-kind', 'photo');
    await expect(cmd(page, 'x:crop')).toBeVisible();
    await expect(cmd(page, 'x:align-left')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('일기 글 칸 묶음 사진 우클릭 = 그 사진 메뉴(자르기·보이는 부분·따로 놓기), 따로 놓기 → 저장하면 글에서도 따로', async ({ page }) => {
    const f = await fixture(page, { width: 1280 });
    const second = f.box.locator('.ed-photo-row .ed-photo').nth(1);
    await second.click({ button: 'right' });
    await expect(page.locator('.ed-block-menu')).toBeVisible();
    await expect(page.locator('.ed-block-menu')).toHaveAttribute('data-ed-kind', 'photo');
    await expect(cmd(page, 'x:crop')).toBeVisible();
    await expect(cmd(page, 'x:pos')).toBeVisible();
    await cmd(page, 'x:apart').click();
    await expect(f.box.locator('.ed-photo-row .ed-photo')).toHaveCount(2);
    await f.ed.locator('[data-diary-save]').click();
    await expect(f.ed).toBeHidden();
    const top = f.rows[0].doc.doc.content.map(n => n.type === 'photo_row' ? '[' + n.content.map(c => c.attrs.src.slice(6)).join(',') + ']' : n.type === 'image' ? n.attrs.src.slice(6) : n.type);
    expect(top).toContain('[b1,b3]');
    expect(top).toContain('b2');
    expect(f.errors).toEqual([]);
  });
});
