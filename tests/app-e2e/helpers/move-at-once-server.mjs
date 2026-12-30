import { expect } from '@playwright/test';
import { SB } from './library-folder-server.mjs';
import { openHome } from './home-entry.mjs';
import { chooseBasketKind } from './basket-kind.mjs';
import { installViewPrefsServer } from './view-prefs-server.mjs';
import { clickView } from './shell-navigation.mjs';
import { holdCell } from './photo-hold.mjs';

// UI-바로반영(요청 #3885) 화면 시험의 흉내 서버: 쓰기 답을 붙잡는 문(gate), 노트 폴더, 원드라이브·구글 드라이브 사진. 이름은 모두 지어낸 것.
export const notice = page => page.locator('#kptuNotice'), failed = page => page.locator('#kptuNotice.error');
export const retry = page => failed(page).getByRole('button', { name: '다시 시도' });
// 쓰기를 붙잡는 문: held에 쌓고, open()을 부를 때까지 답하지 않는다. deny = 거절, lost = 서버는 했지만 답을 못 받음.
export function gate() {
  let go; const wait = new Promise(r => { go = r; }), g = { held: [], deny: false, wait, open: ({ deny = false, lost = false } = {}) => { g.deny = deny; g.lost = lost; go(); } };
  return g;
}
export async function holdRest(page, path, answer = { status: 400, body: { code: '23514', message: 'LIB_FOLDER_DEPTH: folders are limited' } }) {
  const g = gate();
  await page.route(u => u.origin === SB && u.pathname === path, async route => {
    if (route.request().method() === 'GET') return route.fallback();
    g.held.push(route.request().postDataJSON()); await g.wait;
    return g.deny ? route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) }) : route.fallback();
  });
  return g;
}

// ---- 노트 폴더 ----
export const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export async function openNotes(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const folders = [1, 2, 3].map(n => ({ id: U(n), workspace_id: 'w', parent_id: null, name: `가상 폴더 ${n}`, sort_order: n * 1024, created_at: '2026-10-01T00:00:00Z', color: null, note_sort: null }));
  // 폴더 표가 생기기 전 노트(이름만): 폴더 순서를 바꾸면 id를 적어 준다.
  const notes = [{ id: 'n1', workspace_id: 'w', kind: 'note', title: '가상 노트', raw_text: '본문', occurred_at: '2026-10-11T01:00:00Z', created_at: '2026-10-11T01:00:00Z', updated_at: '2026-10-11T01:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder: '가상 폴더 3' } }];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const kind = new URL(r.request().url()).searchParams.get('kind') || ''; if (kind && !kind.includes('note')) return r.fulfill({ json: [] });
    if (r.request().method() === 'PATCH') Object.assign(notes[0], r.request().postDataJSON());
    return r.fulfill({ json: structuredClone(notes) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => {
    const req = r.request(), id = (new URL(req.url()).searchParams.get('id') || '').replace(/^eq\./, ''), hit = folders.filter(f => !id || f.id === id);
    if (req.method() === 'PATCH') hit.forEach(f => Object.assign(f, req.postDataJSON()));
    return r.fulfill({ json: structuredClone(hit).sort((a, b) => a.sort_order - b.sort_order) });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({ json: [] }) : r.fallback());
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect.poll(() => folderOrder(page)).toEqual([1, 2, 3]);
  return { folders, notes, errors };
}
export const folderOrder = page => page.locator('[data-nx-tree] [data-nx-folder]').evaluateAll(els => els.map(e => Number(e.dataset.nxFolder.slice(-3))).filter(Boolean));
export async function folderUp(page, n) { await page.locator(`[data-nx-tree] [data-nx-folder="${U(n)}"] [data-nx-open]`).focus(); await page.keyboard.press('Alt+ArrowUp'); }

// ---- 사진(원드라이브·구글 드라이브) ----
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
export const WRITES = ['photos-move', 'folder-delete', 'move', 'folder-create', 'folder-rename', 'folder-trash'];
export async function photos(page) {
  const s = { errors: [], g: null, old: null, writes: [], partial: [], made: 0,
    od: { folders: [{ id: 'A', name: '가상 가', parent_id: 'T' }, { id: 'A1', name: '가상 안쪽', parent_id: 'A' }, { id: 'B', name: '가상 나', parent_id: 'T' }], media: ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({ id, parent: 'A', day: `2026-10-2${8 - i}` })) },
    gd: { folders: [{ id: 'G1', name: '가상 하나', enabled: true }, { id: 'G2', name: '가상 둘', enabled: true }], photos: ['q1', 'q2'].map((id, i) => ({ id, folder: 'G1', name: id + '.jpg', day: `2026-10-1${8 - i}`, taken_at: `2026-10-1${8 - i}T03:00:00+00:00`, size_bytes: 10 + i, video: false, approx: false })) } };
  page.on('pageerror', e => s.errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await installViewPrefsServer(page, { photo_sources_pc: { onedrive: true, phone: false, gdrive: true } });
  const list = (r, json, code = 200) => r.fulfill({ status: code, json });
  // 읽기는 s.old(문)가 있으면 '지금 목록'을 떠 두고 열릴 때까지 답하지 않는다(늦게 온 옛 목록).
  const read = async (r, json) => { const o = s.old, copy = structuredClone(json); if (o) { o.held.push(1); await o.wait; } return list(r, copy); };
  // 쓰기는 s.g(문)가 있으면 열릴 때까지 답하지 않는다. 거절이면 아무것도 바꾸지 않는다.
  const write = async (r, body, apply) => { s.writes.push(body); const g = s.g; if (g) { g.held.push(body); await g.wait; if (g.deny) return list(r, { ok: false, error: 'denied' }, 403); if (g.lost) { apply(); return list(r, { ok: false, error: 'gdrive_unavailable' }, 502); } } const out = apply(); return out ? list(r, { ok: true, ...out }) : list(r, { ok: false, error: 'not_found' }, 404); };
  await openHome(page, { beforeLoad: async () => {
    for (const p of ['app_diary_stars', 'app_photo_tags', 'app_photo_tag_items']) await page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + p, r => list(r, []));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => list(r, ['calls', 'gdrive_photos']));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON(), { od } = s;
      const total = id => od.media.filter(m => m.parent === id).length + od.folders.filter(f => f.parent_id === id).reduce((n, f) => n + total(f.id), 0);
      if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (body.action === 'status') return list(r, { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true, whole: true });
      if (body.action === 'sync') return list(r, { more: false, indexing: false });
      if (body.action === 'months') return list(r, { months: {}, total: 0 });
      if (body.action === 'library') return list(r, { items: od.media.filter(m => !body.folder_id || m.parent === body.folder_id).map(m => ({ id: m.id, name: m.id + '.jpg', day: m.day, taken_at: m.day + 'T03:00:00Z', kind: 'photo' })), next_cursor: null, indexing: false });
      if (body.action === 'folders-tree') return read(r, { top: { id: 'T', name: '가상 카메라', count: 0, total: total('T'), enabled: true }, folders: od.folders.map(f => ({ ...f, enabled: true, count: 0, total: total(f.id) })), indexing: false, whole: true });
      if (body.action === 'photos-move') return write(r, body, () => {
        const failed = Object.fromEntries(body.ids.filter(id => s.partial.includes(id)).map(id => [id, 'busy'])), moved = [];
        for (const id of body.ids) if (!failed[id]) { const m = od.media.find(x => x.id === id); moved.push({ id, from: m.parent }); m.parent = body.parent_id; }
        return { moved, failed };
      });
      if (body.action === 'folder-rename') return write(r, body, () => { const f = od.folders.find(x => x.id === body.folder_id); if (f) f.name = body.name; return f && { name: body.name }; });
      if (body.action === 'folder-delete') return write(r, body, () => { od.folders = od.folders.filter(f => f.id !== body.folder_id && f.parent_id !== body.folder_id); return {}; });
      return list(r, { error: 'action_invalid' }, 400);
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', async r => {
      const body = r.request().postDataJSON(), { gd } = s, find = id => gd.folders.find(f => f.id === id);
      if (body.action === 'thumb') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (body.action === 'status') return list(r, { ok: true, scope: true, folders_on: 2, synced_at: null });
      if (body.action === 'sync') return list(r, { ok: true, photos: 0, partial: 0 });
      if (body.action === 'folders') return read(r, { ok: true, parent: body.parent, name: '', up: null, complete: true, total: gd.photos.length, folders: gd.folders.filter(f => (f.parent || 'root') === body.parent).map(({ parent, ...f }) => ({ ...f, count: f.enabled ? gd.photos.filter(p => p.folder === f.id).length : null })) });
      if (body.action === 'list') return list(r, { ok: true, items: gd.photos, more: false });
      if (WRITES.includes(body.action)) return write(r, body, () => {
        if (body.action === 'move') { const moved = body.ids.filter(id => !s.partial.includes(id)); for (const p of gd.photos) if (moved.includes(p.id)) p.folder = body.to; return { moved, failed: body.ids.filter(id => !moved.includes(id)) }; }
        if (body.action === 'folder-create') { const f = { id: 'G' + (8 + ++s.made), name: body.name, enabled: false, parent: body.parent }; gd.folders.push(f); return f; }
        if (body.action === 'folder-rename') { if (!find(body.id)) return null; find(body.id).name = body.name; return { name: body.name }; }
        gd.folders = gd.folders.filter(f => f.id !== body.id); return {};
      });
      return list(r, { ok: false, error: 'action_invalid' }, 400);
    });
  } });
  await clickView(page, 'photos');
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
  await expect(od(page, 'A')).toBeVisible();
  return s;
}
export const root = page => page.locator('#photosRoot'), tree = page => root(page).locator('[data-photos-fx-tree]');
export const od = (page, id) => tree(page).locator(`[data-photos-folder="${id}"]`), gd = (page, id) => tree(page).locator(`[data-photos-gf="${id}"]`);
export const shown = page => root(page).locator('[data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosId));
export const block = s => (s.g = gate());
export async function toFolder(page, ids, to) { // 끌어 놓기(고르지 않은 칸 하나씩)
  for (const id of ids) await root(page).locator(`[data-photos-id="${id}"]`).dragTo(od(page, to).locator('.ft-main'));
}
export async function pick(page, ids) { // 첫 칸을 꾹 눌러 고르기, 나머지는 누르기
  const cell = id => root(page).locator(`[data-photos-id="${id}"]`);
  await holdCell(page, cell(ids[0])); for (const id of ids.slice(1)) await cell(id).click();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText(`${ids.length}개 선택됨`);
}
export async function viaMenu(page, row, button) { await row.locator('.ft-name').click({ button: 'right' }); await page.locator(`[${button}]:visible`).click(); }
export const enter = (page, row) => row.locator('.ft-main').click();

