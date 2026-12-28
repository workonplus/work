import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { openNoteFolderMenu, enterNoteFolder } from './helpers/note-row-menu.mjs';

// NQ1(2026-12-09 사용자 결정 요청 3950 '노트 빠른 입력창 안씀 폰 폴드 pc에서 없애줘. 그 대신 노트 입력 창이 필요함. 처음부터 큰 화면으로. + 정도가 적당할 듯',
// 시안 docs/design/mockups/note-new-button.html 안 A): 노트 목록의 빠른 입력 줄(클립·입력칸·⤢·[폴더]·[추가])은 화면에 없고,
// 보기 탭 줄 오른쪽 끝 [+ 새 노트](폰·폴드 접은 화면은 아래 전환 줄 끝 네모 작은 +)가 처음부터 큰 쓰기 창을 연다.
// 새 노트는 지금 보던 폴더에 만들어진다. PC 1280 · 폴드 펼침 884 · 폰 412 · 폴드 접은 화면 344. 가짜 자료만 쓴다.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function fixture(page, width) {
  await page.setViewportSize({ width, height: width < 761 ? 880 : 900 });
  const errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await openHome(page);
  const row = (id, title, updated_at, metadata = {}) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: updated_at, created_at: updated_at, updated_at, archived_at: null, ai_export_allowed: true, attachments: [], metadata });
  const rows = [row('n1', '가 노트', '2026-10-16T01:00:00Z', { folder_id: U(1), folder: '회의' }), row('n2', '나 노트', '2026-10-12T01:00:00Z')];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id')) && (!q.get('updated_at') || 'eq.' + x.updated_at === q.get('updated_at'));
    if (req.method() === 'GET') return r.fulfill({ json: rows.filter(pick).map(x => structuredClone(x)) });
    if (req.method() === 'PATCH') { const body = req.postDataJSON(); writes.push({ method: 'PATCH', body }); const hit = rows.filter(pick); hit.forEach(x => Object.assign(x, structuredClone(body))); return r.fulfill({ json: hit.map(x => structuredClone(x)) }); }
    if (req.method() === 'POST') { const body = req.postDataJSON(); writes.push({ method: 'POST', body }); const x = { ...row('n-new', body.title, '2026-10-20T01:00:00Z'), raw_text: body.raw_text }; rows.unshift(x); return r.fulfill({ status: 201, json: [structuredClone(x)] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  const folders = [{ id: U(1), workspace_id: 'w', parent_id: null, name: '회의', sort_order: 1024, created_at: '2026-10-01T00:00:00Z' }, { id: U(2), workspace_id: 'w', parent_id: null, name: '개발', sort_order: 2048, created_at: '2026-10-01T00:00:00Z' }];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText(`노트 · ${rows.length}`);
  return { rows, writes, errors };
}
const press = async (page, l, width) => { await expect(l).toBeVisible(); if (width < 761) await l.tap(); else await l.click(); };
const newBtn = page => page.locator('[data-note-list] [data-note-new]');
const win = page => page.locator('#edWindow');

for (const width of [1280, 884, 412, 344]) test(`노트 목록에 빠른 입력 줄이 없고 [+ 새 노트] 하나가 제자리에 있다(PC 보기 줄 오른쪽 끝 · 폰 6칸 막대 바로 위) ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  const list = page.locator('[data-note-list]');
  await expect(list.locator('.home-quick, .home-quick-placeholder, [data-quick-input], [data-quick-save], [data-quick-big], [data-quick-folder]')).toHaveCount(0);
  await expect(newBtn(page)).toBeVisible();
  await expect(newBtn(page)).toHaveAccessibleName('새 노트');
  const tabs = page.locator('[data-note-list] .nv-switch:visible'), b = await newBtn(page).boundingBox(), t = await tabs.boundingBox();
  // PC: 보기 줄과 같은 줄(세로 가운데가 같음), 그 오른쪽에 겹치지 않음. 폰(MENU125b): 노트 안 6칸 막대 바로 위 — 막대 칸을 가리지 않는다.
  if (width >= 761) {
    expect(Math.abs((b.y + b.height / 2) - (t.y + t.height / 2))).toBeLessThanOrEqual(2);
    expect(b.x).toBeGreaterThanOrEqual(t.x + t.width);
  } else {
    const bar = await page.locator('[data-read-bar]:visible').boundingBox();
    expect(b.y + b.height).toBeLessThanOrEqual(bar.y);
    expect(bar.y - (b.y + b.height)).toBeLessThanOrEqual(16);
  }
  expect(b.x + b.width).toBeLessThanOrEqual(width);
  // 보기 칸이 모두 줄 안에 다 보인다(좁은 폰에서 잘리거나 넘치지 않음).
  const lastTab = await page.locator('[data-note-view="tag"]').boundingBox();
  expect(lastTab.x + lastTab.width).toBeLessThanOrEqual(t.x + t.width + 1);
  const firstTab = await page.locator('[data-note-view="folder"]').boundingBox();
  expect(firstTab.x).toBeGreaterThanOrEqual(Math.max(0, t.x - 1));
  // LOOK-다섯가지 ③④: PC는 보기 탭 칸과 같은 32px 글자 단추, 폰은 떠 있는 44×44 [+].
  expect(Math.round(b.height)).toBe(width < 761 ? 44 : Math.round((await page.locator('[data-note-view="folder"]').boundingBox()).height));
  if (width < 761) expect(Math.round(b.width)).toBe(44);
  else await expect(newBtn(page)).toHaveText('+ 새 노트');
  expect(f.errors).toEqual([]);
});

for (const width of [1280, 884, 412]) test(`[+ 새 노트] → 처음부터 큰 쓰기 창, 저장하면 보던 폴더에 생긴다 ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  // 폴더 '개발'에 들어가 본다(PC 나무 줄 누르기 / 폰 폴더 줄 ⋯ [이 폴더로 들어가기]).
  if (width >= 761) await page.locator(`[data-nx-open="${U(2)}"]`).first().click();
  else { await enterNoteFolder(page, U(2), { tap: width < 761 }); }
  await press(page, newBtn(page), width);
  await expect(win(page)).toBeVisible();
  // 큰 창: 폰은 화면 전체, PC는 메뉴 옆 본문 자리 전체(높이 거의 화면 전체).
  const w = await win(page).boundingBox(), vp = page.viewportSize();
  expect(w.height).toBeGreaterThan(vp.height * 0.85);
  if (width < 761) expect(w.width).toBeGreaterThanOrEqual(vp.width - 1);
  await expect(win(page).locator('[data-edw-folder]')).toHaveText('개발 ▾');
  await win(page).locator('[data-edw-title]').fill('큰 창 새 노트');
  await win(page).locator('.ed-window-body .ProseMirror').click(); await page.keyboard.type('합성 본문');
  await win(page).locator('[data-edw-save]').click();
  await expect(win(page)).toHaveCount(0);
  await expect.poll(() => f.rows.find(r => r.id === 'n-new')?.metadata?.folder_id).toBe(U(2));
  expect(f.rows.find(r => r.id === 'n-new').metadata.folder).toBe('개발');
  expect(f.writes.filter(x => x.method === 'POST')).toHaveLength(1);
  expect(f.errors).toEqual([]);
});

for (const width of [1280, 412]) test(`폴더 밖(첫 화면)에서 [+ 새 노트]는 폴더 없이 만든다 ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  await press(page, newBtn(page), width);
  await expect(win(page).locator('[data-edw-folder]')).toHaveText('폴더 없음 ▾');
  await win(page).locator('[data-edw-title]').fill('폴더 없는 새 노트');
  await win(page).locator('[data-edw-save]').click();
  await expect(win(page)).toHaveCount(0);
  await expect.poll(() => f.rows.find(r => r.id === 'n-new')?.title).toBe('폴더 없는 새 노트');
  expect(f.rows.find(r => r.id === 'n-new').metadata.folder_id).toBeUndefined();
  expect(f.errors).toEqual([]);
});

// PC는 노트를 연 채로도 목록 옆에 [+ 새 노트]가 보인다: 누르면 열린 노트를 닫고 같은 큰 쓰기 창을 연다(아무것도 저장하지 않음).
test('PC 1280: 노트를 연 채로 [+ 새 노트] → 열린 노트를 닫고 큰 쓰기 창', async ({ page }) => {
  const f = await fixture(page, 1280);
  await page.locator('[data-note-row="n2"]').first().click();
  await expect(page.locator('[data-note-detail]')).toBeVisible();
  await expect(newBtn(page)).toBeVisible();
  await newBtn(page).click();
  await expect(win(page)).toBeVisible();
  await expect(page.locator('[data-note-detail]')).toBeHidden();
  expect(f.writes).toEqual([]);
  expect(f.errors).toEqual([]);
});
