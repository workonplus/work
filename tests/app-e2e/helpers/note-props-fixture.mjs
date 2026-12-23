// 노트 속성 화면 시험의 가짜 서버(요청 4327번 NPSHEET, 4332번): 폴더 3개(갑 > 을, 병)·노트 3개, 칸 세트 저장 함수, 노트 고치기.
// tests/app-e2e/note-props.spec.mjs의 바탕과 같은 모양이고, 저장 거절(rpcFail)·느린 저장(rpcMs)을 고를 수 있다. 자료는 모두 가짜(네트워크 없음).
import { expect } from '@playwright/test';
import { openHome } from './home-entry.mjs';
import { chooseBasketKind } from './basket-kind.mjs';
import { openNoteFolderMenu } from './note-row-menu.mjs';
export const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// rpcFail(body, n): 참이면 n번째(1부터) 칸 세트 저장을 거절한다. extra(page, state): 시험이 더 붙일 가짜 길.
export async function notePropsFixture(page, width, { defs = {}, props = {}, rpcFail = () => false, rpcMs = 0, height = 0, extra = null } = {}) {
  await page.setViewportSize({ width, height: height || (width > 900 ? 800 : 900) });
  const errors = [], patches = [], rpc = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const row = (id, title, folder, at) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: at, created_at: at, updated_at: at, archived_at: null,
    ai_export_allowed: true, attachments: [], metadata: { folder_id: folder }, doc: null, tags: [], props: props[id] ?? null });
  const rows = [row('n1', '가 노트', U(1), '2026-10-16T01:00:00Z'), row('n2', '나 노트', U(2), '2026-10-15T01:00:00Z'), row('n3', '다 노트', U(3), '2026-10-14T01:00:00Z')];
  const mk = (n, name, parent = null) => ({ id: U(n), workspace_id: 'w', parent_id: parent, name, sort_order: n * 1024, created_at: `2026-10-0${n}T00:00:00Z`, color: null, note_sort: null, props_def: defs[n] ?? null, table_view: null });
  const folders = [mk(1, '갑 폴더'), mk(2, '을 폴더', U(1)), mk(3, '병 폴더')];
  const state = { rows, folders, patches, rpc, posts, errors };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, id = (q.get('id') || '').replace(/^eq\./, '');
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON(), hit = rows.find(n => n.id === id);
      patches.push({ id, version: (q.get('updated_at') || '').replace(/^eq\./, ''), body });
      if (state.patchFail?.(body, patches.length)) return r.fulfill({ status: 500, json: { message: 'fail' } });
      if (!hit || (q.get('updated_at') && 'eq.' + hit.updated_at !== q.get('updated_at'))) return r.fulfill({ json: [] });
      Object.assign(hit, structuredClone(body));
      return r.fulfill({ json: [structuredClone(hit)] });
    }
    if (req.method() === 'POST') {
      const body = req.postDataJSON(), at = '2026-10-06T01:00:00Z';
      const made = { id: 'new' + (posts.length + 1), workspace_id: 'w', kind: 'note', title: '', raw_text: '', occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, doc: null, tags: [], props: null, ...structuredClone(Array.isArray(body) ? body[0] : body) };
      posts.push(made); rows.unshift(made);
      return r.fulfill({ status: 201, json: [structuredClone(made)] });
    }
    if (req.method() !== 'GET') return r.fulfill({ status: 500, json: {} });
    if (q.get('metadata')) return r.fulfill({ json: [] });
    return r.fulfill({ json: rows.filter(n => (!q.get('kind') || 'eq.' + n.kind === q.get('kind')) && (!id || n.id === id)).map(x => structuredClone(x)) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_note_folder_set_props_def', async r => {
    const body = r.request().postDataJSON(); rpc.push(body);
    if (rpcMs) await new Promise(res => setTimeout(res, rpcMs));
    if (rpcFail(body, rpc.length)) return r.fulfill({ status: 409, json: { message: 'NOTE_FOLDER_PROPS_CONFLICT' } });
    const x = folders.find(f => f.id === body.p_id); if (!x) return r.fulfill({ status: 403, json: { message: 'NOTE_FOLDER_PROPS_FORBIDDEN' } });
    x.props_def = body.p_def; return r.fulfill({ json: { ok: true, id: body.p_id, props_def: body.p_def } });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => r.fulfill({ json: [] }));
  await page.route(SB + '/rest/v1/rpc/app_search_records', r => r.fulfill({ json: { words: [], groups: [] } }));
  if (extra) await extra(page, state);
  state.show = async () => {
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
    await page.waitForFunction(() => window.KPTURouter?.go); await page.evaluate(() => window.KPTURouter.go('basket'));
    await chooseBasketKind(page, 'note'); await expect(page.locator('[data-nx-count]')).toHaveText(`노트 · ${rows.length}`);
    await expect(page.locator('[data-nx-trash-item] .ft-num')).toHaveCount(1);
  };
  await state.show();
  return state;
}
export const propsEditor = page => page.locator('#notePropsSheet, #notePropsPanel');
export async function openPropsEditor(page, id) {
  await openNoteFolderMenu(page, id, { root: '[data-nx-tree], #noteRows', menu: false });
  await page.locator('#noteDocMenu [data-nx-props]').click();
  await expect(propsEditor(page)).toBeVisible();
}
// 저장이 끝나 창이 다시 그려질 때까지(바쁨 표시가 풀림) 기다린다 — 저장 중 누름은 앱이 받지 않는다.
export const propsSettled = page => expect(propsEditor(page).locator('[data-np-ed-body][aria-busy]')).toHaveCount(0);
