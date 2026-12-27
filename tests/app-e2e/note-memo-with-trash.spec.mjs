import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { noteTrash } from './helpers/note-trash.mjs';
import { openNoteRowMenu } from './helpers/note-row-menu.mjs';
import { noteViewOpen } from './helpers/note-view.mjs';

// 요청 4824번(사용자 결정 2026-12-20):
//  ① 노트를 삭제하면 그 노트의 메모도 [메모] 모아 보기(줄·칩 수)에서 함께 빠지고, 되살리면 돌아온다. 메모 줄은 서버에서 지우지 않는다(보이는 규칙).
//  ② 맨 위 [+ 추가] › [노트]로 저장하면 보던 화면에 그대로 있고 '저장됨 · [열기]' 알림만 뜬다. 노트 화면에서 쓴 것은 전처럼 그 노트가 열린다.
// 이름·글은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const N = n => `e1000000-0000-4000-8000-00000000000${n}`;
const memo = (n, id, title, body) => ({ id: `e3000000-0000-4000-8000-00000000000${n}`, workspace_id: 'w', target_type: 'note', target_id: id, target_title: title, body, quote: null, kind: null, created_at: `2026-10-1${n}T01:00:00Z`, updated_at: `2026-10-1${n}T01:00:00Z` });

async function fixture(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const row = (id, title, at) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, tags: [], doc: null });
  const rows = [row(N(1), '바다 책', '2026-10-16T01:00:00Z'), row(N(2), '산 책', '2026-10-12T01:00:00Z')];
  const trash = await noteTrash(page, SB);
  trash.onRestore = found => { const { link_count: _, deleted_at: __, ...note } = found; rows.push(note); };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const req = r.request(), q = new URL(req.url()).searchParams, id = q.get('id') || '';
    const pick = x => (!q.get('kind') || q.get('kind').includes(x.kind)) && (!id || id === 'eq.' + x.id || id.startsWith('in.(') && id.includes(x.id));
    if (req.method() === 'GET') return r.fulfill({ json: q.get('metadata') ? [] : structuredClone(rows.filter(pick)).slice(Number(q.get('offset') || 0)) });
    if (req.method() === 'POST') { const body = req.postDataJSON(); posts.push(body); const made = { ...row(body.id || N(9), body.title, '2026-10-20T01:00:00Z'), ...body }; rows.unshift(made); return r.fulfill({ status: 201, json: [structuredClone(made)] }); }
    if (req.method() === 'PATCH') { const hit = rows.filter(pick); hit.forEach(x => Object.assign(x, req.postDataJSON())); return r.fulfill({ json: structuredClone(hit) }); }
    if (req.method() === 'DELETE') { const hit = rows.filter(pick); hit.forEach(x => { rows.splice(rows.indexOf(x), 1); trash.take(x, 0); }); return r.fulfill({ json: [] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({ json: [] }) : r.fallback());
  const memos = await routeMemos(page, { memos: [memo(1, N(1), '바다 책', '바다 메모'), memo(2, N(2), '산 책', '산 메모')] });
  return { errors, posts, trash, memos, rows };
}
async function openNotes(page, count) {
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText(`노트 · ${count}`);
}
const press = async (l, width) => { await expect(l).toBeVisible(); if (width < 761) await l.tap(); else await l.click(); };

for (const width of [390, 1280]) test(`노트를 삭제하면 그 메모도 모아 보기에서 빠지고, 되살리면 돌아온다 (${width})`, async ({ page }) => {
  const f = await fixture(page, width);
  await openNotes(page, 2);
  const lines = page.locator('#noteRows [data-memo-line]'), text = page.locator('#noteRows .memo-line-text');
  await noteViewOpen(page, 'comment');
  await expect(text).toHaveText(['산 메모', '바다 메모']);
  await noteViewOpen(page, 'folder');
  await openNoteRowMenu(page, N(1), { width });
  await press(page.locator('#noteDocMenu').getByRole('button', { name: '삭제', exact: true }), width);
  await expect(page.locator(`[data-note-row="${N(1)}"]`)).toHaveCount(0);
  await noteViewOpen(page, 'comment');
  await expect(text).toHaveText(['산 메모']);
  await expect(page.locator('[data-memo-group]')).toHaveText(['전체 1', '노트 1']);
  await expect(lines.filter({ hasText: '원래 기록이 없어요' })).toHaveCount(0);
  expect(f.memos.deletes).toEqual([]); // 메모 줄은 서버에 그대로
  // 휴지통에서 되살린다(다른 기기에서 되살린 것과 같은 길: 목록을 다시 읽으면 돌아온다).
  await noteViewOpen(page, 'folder');
  await press(page.locator('[data-nx-trash-item]:visible').first(), width);
  await press(page.getByRole('button', { name: /되살리기/ }).first(), width);
  await expect.poll(() => f.trash.restored).toEqual([N(1)]);
  await noteViewOpen(page, 'comment');
  await expect(text).toHaveText(['산 메모', '바다 메모']);
  expect(f.memos.deletes).toEqual([]);
  expect(f.errors).toEqual([]);
});

const win = page => page.locator('#edWindow');
async function write(page, title) {
  await page.evaluate(() => window.KPTUQuickWrite.open('note')); // 맨 위 [+ 추가] › [노트]와 같은 길(topbar-actions.js openWriter)
  await expect(win(page).locator('.ed-window-body .ProseMirror')).toBeVisible();
  await win(page).locator('#edwNoteTitle').fill(title);
  await win(page).locator('.ed-window-body .ProseMirror').click();
  await page.keyboard.type('가상 본문');
  await win(page).getByRole('button', { name: '새 노트로 저장' }).click();
  await expect(win(page)).toBeHidden();
}
for (const width of [412, 1280]) test(`[+ 추가] › 노트: 저장하면 보던 화면 그대로 '저장됨 · [열기]', 누르면 그 노트 (${width})`, async ({ page }) => {
  const f = await fixture(page, width);
  await page.evaluate(() => window.KPTURouter.go('calendar'));
  await expect(page.locator('#calendarView')).toBeVisible();
  const url = page.url();
  await page.evaluate(() => { window.__views = []; window.addEventListener('kptu:view-changed', e => window.__views.push(e.detail?.view)); });
  await write(page, '가상 새 노트');
  const notice = page.locator('.kptu-notice, [data-kptu-notice]').filter({ hasText: '저장됨' });
  await expect(notice).toBeVisible();
  await expect(page.locator('#toast')).not.toContainText('노트로 저장했어요'); // 알림은 하나
  const open = notice.getByRole('button', { name: '열기' });
  await open.evaluate(b => b.focus());
  await page.waitForFunction(() => history.state?.kptuOverlay !== 'edWindow'); // 창의 뒤로가기까지 끝난 뒤(전에는 여기서 노트 화면으로 옮겨 갔다)
  expect(await page.evaluate(() => window.__views)).toEqual([]);
  expect(await page.evaluate(() => window.KPTURouter.current)).toBe('calendar');
  expect(page.url()).toBe(url);
  expect(f.posts.map(p => p.title)).toEqual(['가상 새 노트']);
  await press(open, width);
  await expect(page.locator('[data-note-detail]')).toBeVisible();
  await expect(page.locator('[data-note-detail]')).toContainText('가상 본문');
  // 뒤로 한 번 = 보던 화면.
  await page.goBack();
  await expect(page.locator('#calendarView')).toBeVisible();
  expect(f.errors).toEqual([]);
});

test('[+ 추가] › 노트를 노트 화면에서 쓰면 전처럼 그 노트가 열린다 (1280)', async ({ page }) => {
  const f = await fixture(page, 1280);
  await openNotes(page, 2);
  await write(page, '목록에서 쓴 노트');
  await expect(page.locator('[data-note-detail]')).toBeVisible();
  await expect(page.locator('[data-note-detail]')).toContainText('가상 본문');
  expect(f.errors).toEqual([]);
});
