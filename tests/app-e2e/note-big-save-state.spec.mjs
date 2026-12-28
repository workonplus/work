// SAVE1 노트 [큰 창에서 수정]: 저장해도 창이 남으므로 [저장] 단추만 보고 저장됐는지 안다(12/28 표의 '뒤에').
// 할 일 PC 오른쪽 붙은 칸은 [저장]이 없고(바꾸면 바로 저장, S51-13) 상태 글이 알린다 — enter-save.spec.mjs가 본다.
// 공용 한 곳: app/save-guard.mjs + ui-standard.css 'SAVE1'. 가짜 서버·가짜 글만.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const state = (save, want) => expect(save).toHaveAttribute('data-save-state', want);
const tick = save => save.evaluate(el => { const s = getComputedStyle(el, '::before'); return s.content.includes('✓') && s.display !== 'none'; });
// 폭은 커서가 있는 곳에 따라 단축키 글자(Ctrl+↵)만큼 다르므로(UI-엔터저장) 같은 칸에 커서를 둔 때끼리 견준다.
const box = async save => { const r = await save.boundingBox(); return [r.width, r.height].map(v => Math.round(v * 10) / 10); };

const bg = save => save.evaluate(el => getComputedStyle(el).backgroundColor);
const hold = gate => { let free; gate.wait = new Promise(done => { free = done; }); return () => { gate.wait = null; free(); }; };

// ── 노트 [큰 창에서 수정] ──
const ID = 'f2000000-0000-4000-8000-000000000001', DOC = { v: 'ed1', doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '가상 노트 글' }] }] } };
async function openBig(page, width, height, { before = null } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const at = '2026-10-05T01:00:00Z', gate = { wait: null, fail: false, saves: [] };
  const note = { id: ID, workspace_id: 'w', kind: 'note', title: '가상 노트', raw_text: '가상 노트 글', doc: DOC, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, tags: [] };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const q = new URL(r.request().url()).searchParams;
    if (r.request().method() !== 'PATCH') return r.fulfill({ json: (!q.get('kind') || q.get('kind') === 'eq.note') && (!q.get('id') || q.get('id') === 'eq.' + ID) && !Number(q.get('offset') || 0) ? [note] : [] });
    const body = r.request().postDataJSON(); gate.saves.push(body); if (gate.wait) await gate.wait;
    if (gate.fail) return r.fulfill({ status: 500, json: { message: 'fail' } });
    Object.assign(note, body, { updated_at: `2026-10-05T02:00:0${gate.saves.length}Z` }); return r.fulfill({ json: [note] });
  });
  for (const table of ['app_note_folders', 'app_record_links', 'app_news_highlights']) await page.route(u => u.origin === SB && u.pathname === `/rest/v1/${table}`, r => r.fulfill({ json: [] }));
  await routeMemos(page, { memos: [] });
  await page.evaluate(() => window.KPTURouter.go('basket')); await chooseBasketKind(page, 'note');
  await page.locator(`[data-note-row="${ID}"]`).first().click(); await expect(page.locator('[data-basket-read-text]')).toContainText('가상 노트 글');
  await page.locator('[data-note-detail] [data-note-more]').dispatchEvent('click'); await page.locator('#noteDocMenu').getByRole('button', { name: '수정', exact: true }).click();
  const small = page.locator('[data-note-body-field] .ProseMirror'); await expect(small).toBeVisible();
  await before?.(small);
  await page.locator('[data-note-big-write]').click();
  const win = page.locator('.ed-window'), field = win.locator('.ProseMirror'); await expect(field).toBeVisible();
  return { errors, gate, note, win, field, small, save: win.locator('[data-edw-save]'), title: win.locator('[data-edw-title]') };
}
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`SAVE1 노트 큰 창 ${width}: 열면 꺼짐(✓), 글·제목을 고치면 켜짐, 되돌리면 꺼짐, 저장 중 → 꺼짐, 실패하면 켜짐`, async ({ page }) => {
    const f = await openBig(page, width, height);
    await state(f.save, 'saved'); expect(await tick(f.save)).toBe(true);
    await f.save.click({ force: true }); // 꺼진 단추: 아무것도 보내지 않는다(아래에서 보낸 것 셋)
    await f.field.focus(); const at = await box(f.save), off = await bg(f.save); await f.field.press('End'); await page.keyboard.type('!'); await state(f.save, 'on'); expect(await box(f.save)).toEqual(at); expect(await tick(f.save)).toBe(false); expect(await bg(f.save)).not.toBe(off);
    await page.keyboard.press('Backspace'); await state(f.save, 'saved'); expect(await box(f.save)).toEqual(at);
    await f.title.fill('고친 가상 제목'); await state(f.save, 'on'); await f.title.fill('가상 노트'); await state(f.save, 'saved');
    await f.title.fill('고친 가상 제목');
    const free = hold(f.gate); await f.save.click(); await state(f.save, 'busy');
    await f.field.press('End'); await page.keyboard.type('?'); await state(f.save, 'on'); // 저장 중에 또 고침
    free(); await expect(f.win.locator('.ed-window-status')).toHaveText('저장했어요'); await state(f.save, 'on');
    f.gate.fail = true; await f.save.click(); await expect(f.win.locator('.ed-window-status')).not.toHaveText(/저장했어요|저장 중|^$/); await state(f.save, 'on'); await expect(f.field).toContainText('가상 노트 글?');
    f.gate.fail = false; await f.save.click(); await state(f.save, 'saved');
    expect(f.gate.saves).toHaveLength(3); expect(f.note.title).toBe('고친 가상 제목'); expect(f.note.raw_text).toBe('가상 노트 글?'); await expect(f.win).toBeVisible(); expect(f.errors).toEqual([]);
  });

  test(`SAVE1 노트 큰 창 ${width}: 작은 칸에서 고치던 안 저장된 글을 들고 열리면 처음부터 켜져 있고, 그대로 눌러도 저장된다`, async ({ page }) => {
    const f = await openBig(page, width, height, { before: async small => { await small.press('End'); await page.keyboard.type(' 덧붙임'); } });
    await expect(f.field).toContainText('가상 노트 글 덧붙임'); await state(f.save, 'on'); expect(await tick(f.save)).toBe(false);
    for (let i = 0; i < 4; i++) { await f.field.press('End'); await page.keyboard.press('Backspace'); } // 서버에 있는 글과 같아짐
    await state(f.save, 'saved');
    await page.keyboard.type(' 덧붙임'); await state(f.save, 'on');
    await f.save.click(); await state(f.save, 'saved'); expect(f.gate.saves.map(s => s.raw_text)).toEqual(['가상 노트 글 덧붙임']);
    expect(f.errors).toEqual([]);
  });
}
