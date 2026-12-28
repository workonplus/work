// PLANTPICK(요청 #4187): 사진 화면 [식물에 넣기] 시험의 가짜 서버. 식물·기록·사진 올리기는 plants-server.mjs 그대로, 사진은 세 출처(폰 앱 다리·원드라이브·구글 드라이브)를 작게 흉내 낸다.
// 가짜 이름·1×1 그림만. 시계 2026-10-06 10:00(서울), 사진은 모두 그 전.
import { spreadNav } from './shell-navigation.mjs';
import { expect } from '@playwright/test';
import { openHome } from './home-entry.mjs';
import { installViewPrefsServer } from './view-prefs-server.mjs';
import { plantsServer, garden, plants, logs, row } from './plants-server.mjs';
import { note, U, PNG } from './wardrobe-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', CDN = 'https://od-thumb.example.test', KEY = 'PhoneKeyForTest_0123456789';
export const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.3.9';
const shot = (id, day, hour, extra = {}) => ({ id, name: `${id}.jpg`, day, taken_at: `${day}T0${hour}:00:00.000Z`, size_bytes: id.charCodeAt(1) * 100 + hour, approx: false, kind: 'photo', video: false, screenshot: false, duration_ms: null, width: 10, height: 10, uploaded_at: `${day}T0${hour}:00:00.000Z`, ...extra });
export const OD = [shot('O1', '2026-10-05', 3), shot('O2', '2026-10-05', 2), shot('O3', '2026-09-20', 1), shot('V1', '2026-09-10', 1, { kind: 'video', video: true, duration_ms: 1000, name: 'V1.mp4' })];
const PHONE = [shot('71', '2026-10-04', 3)], GD = [shot('G1', '2026-10-03', 3, { folder: 'GF1' })];
const SEEN_PROP = { id: 'p_plant009', name: '구분', type: 'select', options: [{ id: 'o_mine0001', name: '내 식물', color: 3 }, { id: 'o_seen0001', name: '길에서 본 식물', color: 5 }] };
// 식물 셋은 내 식물(사진을 넣은 기록이 있는 가상 선인장이 최근), 하나는 길에서 본 식물.
export const garden2 = () => { const f = garden(); f[0].props_def = [...f[0].props_def, SEEN_PROP]; return f; };
export const plants2 = () => [...plants(), note(U(206), '가상 들꽃', U(1), { props: { [SEEN_PROP.id]: 'o_seen0001' } })];
export const logs2 = () => [...logs(), row(4, U(203), '2026-10-02', { marks: [], photo_files: ['f3'], created_at: '2026-10-02T05:00:00.000Z' })];

export async function photoPlant(page, { width = 1280, height = 900, app = false, gdrive = false, folders = garden2(), notes = plants2(), rows = logs2() } = {}) {
  const errors = [], reads = []; page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { const u = new URL(r.url()); if (u.origin === SB && u.pathname === '/rest/v1/app_notes' && u.search.includes('plant_photos')) reads.push(u.search); });
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  if (app) await page.addInitScript(key => {
    const listeners = [], prev = window.KPTUAppShell;
    window.KPTUAppShell = {
      postMessage(m) { if (m === 'photos:hello' || m === 'photos:ask') setTimeout(() => listeners.forEach(fn => fn({ data: `photos:state:{"access":"full","key":"${key}","trash":true}` })), 0); prev?.postMessage?.(m); },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); },
    };
  }, KEY);
  const on = { onedrive: true, gdrive, phone: app };
  await installViewPrefsServer(page, { photo_sources_phone: on, photo_sources_pc: on });
  const srv = plantsServer(page, { folders, notes, rows });
  await openHome(page, { beforeLoad: async () => {
    await srv.install();
    const json = (r, data) => r.fulfill({ json: data }), png = r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG });
    for (const t of ['app_diary_stars', 'app_photo_tags', 'app_photo_tag_items', 'app_photo_words', 'app_photo_word_skips']) await page.route(u => u.origin === SB && u.pathname === `/rest/v1/${t}`, r => json(r, []));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => json(r, ['calls', 'gdrive_photos', 'life'])); // OPS-생활주간운영자만(요청 4882번): 식물 넣기는 생활 키가 있는 계정만
    await page.route(u => u.origin === CDN, png);
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
      const b = r.request().postDataJSON();
      if (b.action === 'photo') return png(r);
      if (b.action === 'status') return json(r, { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true });
      if (b.action === 'sync') return json(r, { more: false, indexing: false, changed: 0 });
      if (b.action === 'photo-urls') return json(r, { urls: Object.fromEntries(b.ids.map(id => [id, `${CDN}/${b.size}/${id}.png`])), failed: {} });
      if (b.action === 'library') return json(r, { items: OD, next_cursor: null, indexing: false });
      if (b.action === 'months') return json(r, { months: { '2026-10': 2, '2026-09': 2 }, total: 4 });
      if (b.action === 'folders-tree') return json(r, { top: { id: 'T', name: '가상 카메라', count: 4, total: 4 }, folders: [], indexing: false });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', r => {
      const b = r.request().postDataJSON();
      if (b.action === 'status') return json(r, { ok: true, scope: true, folders_on: 1, synced_at: null });
      if (b.action === 'thumb') return png(r);
      if (b.action === 'sync') return json(r, { ok: true, photos: 1, partial: 0 });
      if (b.action === 'folders') return json(r, { ok: true, parent: 'root', name: '', up: null, folders: [{ id: 'GF1', name: '가상 백업', enabled: true, count: 1 }], complete: true, total: 1 });
      if (b.action === 'list') return json(r, { ok: true, items: GD, more: false });
      return r.fulfill({ status: 400, json: { ok: false, error: 'action_invalid' } });
    });
    await page.route('**/__phone/**', r => {
      const u = new URL(r.request().url());
      if (u.pathname.endsWith('/page')) return json(r, { items: PHONE, next: null, total: 1 });
      if (u.pathname.endsWith('/folders')) return json(r, { folders: [{ id: 'DCIM/Camera/', name: 'Camera', count: 1, cover: PHONE[0] }] });
      if (u.pathname.endsWith('/months')) return json(r, { months: { '2026-10': 1 } });
      if (u.pathname.endsWith('/days')) return json(r, { days: {} });
      return png(r);
    });
  } });
  if (width <= 760) { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); }
  else { await spreadNav(page); await page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }).click(); }
  await expect(page.locator('#photosRoot [data-photos-id="O1"]')).toBeVisible();
  return { ...srv, errors, reads };
}
export const cell = (page, id) => page.locator(`#photosRoot [data-photos-id="${id}"]`);
export const viewer = page => page.locator('#photosRoot [data-diary-viewer]');
export const sheet = page => page.locator('#photoPlantSheet');
export const notice = page => page.locator('.kptu-notice:visible');
// 크게 보기에서 [공유 ▾] → [식물에 넣기].
export async function openPickFromViewer(page) {
  await viewer(page).locator('[data-diary-share]').click();
  await page.locator('#shareMenu').getByRole('button', { name: '식물에 넣기', exact: true }).click();
  await expect(sheet(page).locator('[data-pp-pick],.kptu-empty,[data-pp-retry]').first()).toBeVisible();
}
