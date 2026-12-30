// 노트 [큰 창에서 수정]을 여는 공용 준비(가짜 서버·가짜 글만). SAVE1 note-big-save-state.spec.mjs · SAVE2 note-big-save-close.spec.mjs가 같이 쓴다.
import { expect } from '@playwright/test';
import { openHome } from './home-entry.mjs';
import { chooseBasketKind } from './basket-kind.mjs';
import { routeMemos } from './memo-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
// 저장(PATCH) 답을 붙잡아 둔다. 돌려준 함수를 부르면 답이 간다.
export const hold = gate => { let free; gate.wait = new Promise(done => { free = done; }); return () => { gate.wait = null; free(); }; };

export const place = page => page.evaluate(() => ({ doc: new URL(location.href).searchParams.get('doc'), layers: history.state?.kptuLayers || [], idx: window.navigation.currentEntry.index }));

// ── 노트 [큰 창에서 수정] ──
const ID = 'f2000000-0000-4000-8000-000000000001', DOC = { v: 'ed1', doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '가상 노트 글' }] }] } };
export async function openBig(page, width, height, { before = null } = {}) {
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
  const read = await place(page); // 읽던 화면의 주소·겹·기록 칸(창을 닫은 뒤 같은 곳인지 견준다)
  await page.locator('[data-note-detail] [data-note-more]').dispatchEvent('click'); await page.locator('#noteDocMenu').getByRole('button', { name: '수정', exact: true }).click();
  const small = page.locator('[data-note-body-field] .ProseMirror'); await expect(small).toBeVisible();
  await before?.(small);
  await page.locator('[data-note-big-write]').click();
  const win = page.locator('.ed-window'), field = win.locator('.ProseMirror'); await expect(field).toBeVisible();
  return { errors, gate, note, read, win, field, small, save: win.locator('[data-edw-save]'), title: win.locator('[data-edw-title]'), saveClose: win.locator('[data-edw-save-close]') };
}
