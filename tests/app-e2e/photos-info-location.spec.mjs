import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// PHOTO-정보위치(2026-11-29 사용자 요청 "정보에서 어느 드라이브, 어느 폴더에 있는 사진인지도 보여줘"):
// 사진 크게 보기 [정보] 판 '위치' 줄 — 폰 = 폰 폴더 길(relative_path), 원드라이브 = '원드라이브 › 폴더 › 하위', 구글 드라이브 = '구글 드라이브 › 폴더 › 하위'
// (보드 사진 = '구글 드라이브 › WORK ON+ › 보드 사진'). 긴 길은 앞을 '…'로 줄이고 '…'를 누르면 전체, 길을 누르면 [폴더]에서 그 폴더.
// 폰 사진은 받을 원본 길이 없어 '원본' 빈 줄을 그리지 않는다. 지어낸 서버·지어낸 앱(네트워크 없음), 그림은 1×1.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.7';
const KEY = 'PhoneKeyForTest_0123456789';
const photo = m => ({ approx: false, kind: 'photo', screenshot: false, duration_ms: null, uploaded_at: m.taken_at, size_bytes: 10, ...m });
// 원드라이브(전체 보기): 맨 위 T 아래 F1 '사진' › F2 '가상지부 하반기 행사 사진 기록 모음 폴더'.
const OD = [photo({ id: 'O1', name: 'o1.jpg', day: '2026-10-28', taken_at: '2026-10-28T03:00:00.000Z', folder: 'F2' })];
const OD_TREE = { top: { id: 'T', name: 'root', count: 0, total: 1, enabled: true }, indexing: false, whole: true, folders: [
  { id: 'F1', name: '사진', parent_id: 'T', enabled: true, count: 0, total: 1 },
  { id: 'F2', name: '가상지부 하반기 행사 사진 기록 모음 폴더', parent_id: 'F1', enabled: true, count: 1, total: 1 },
] };
// 구글 드라이브: 맨 위 GW 'WORK ON+' › GB '보드 사진'(보드 사진), 맨 위 GA '업무' › GA1 '2026' › GA2 '11월'.
const GD = [
  { id: 'G1', folder: 'GB', name: 'board.png', day: '2026-10-30', taken_at: '2026-10-30T03:00:00+00:00', size_bytes: 10, video: false, approx: false },
  { id: 'G2', folder: 'GA2', name: 'deep.png', day: '2026-10-29', taken_at: '2026-10-29T03:00:00+00:00', size_bytes: 10, video: false, approx: false },
];
const GD_LEVELS = {
  root: { name: '', up: null, folders: [{ id: 'GW', name: 'WORK ON+', enabled: true }, { id: 'GA', name: '업무', enabled: false }] },
  GW: { name: 'WORK ON+', up: 'REALROOT', folders: [{ id: 'GB', name: '보드 사진', enabled: true }] },
  GB: { name: '보드 사진', up: 'GW', folders: [] },
  GA: { name: '업무', up: 'REALROOT', folders: [{ id: 'GA1', name: '2026', enabled: false }] },
  GA1: { name: '2026', up: 'GA', folders: [{ id: 'GA2', name: '11월', enabled: true }] },
  GA2: { name: '11월', up: 'GA1', folders: [] },
};
const PHONE = [photo({ id: '1', name: 'Screenshot_1.jpg', day: '2026-10-31', taken_at: '2026-10-31T03:00:00.000Z', width: 549, height: 1280, folder: 'DCIM/Screenshots/' })];

async function fixture(page, { app = false } = {}) {
  const state = { errors: [], gd: [], od: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  if (app) {
    await page.addInitScript(key => {
      const listeners = [];
      const prev = window.KPTUAppShell;
      window.KPTUAppShell = {
        postMessage(m) {
          if (m === 'photos:hello' || m === 'photos:ask') setTimeout(() => listeners.forEach(fn => fn({ data: `photos:state:{"access":"full","key":"${key}","trash":true}` })), 0);
          prev?.postMessage?.(m);
        },
        addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); },
      };
    }, KEY);
  }
  const all = { onedrive: true, gdrive: true, phone: true };
  await installViewPrefsServer(page, { photo_sources_phone: all, photo_sources_pc: all });
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.od.push(body.action);
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: 'root' }, can_delete: true, whole: true } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} } });
      if (body.action === 'library') return r.fulfill({ json: { items: body.folder_id && body.folder_id !== 'F2' ? [] : OD, next_cursor: null, indexing: false } });
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': OD.length }, total: OD.length } });
      if (body.action === 'folders-tree') return r.fulfill({ json: OD_TREE });
      if (body.action === 'trash-list') return r.fulfill({ json: { items: [], purged: 0, truncated: false } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.gd.push(body);
      if (body.action === 'status') return r.fulfill({ json: { ok: true, scope: true, folders_on: 2, synced_at: null } });
      if (body.action === 'thumb') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (body.action === 'sync') return r.fulfill({ json: { ok: true, photos: 0, partial: 0 } });
      if (body.action === 'drive-find') return r.fulfill({ json: { ok: true, ids: [], more: false } });
      if (body.action === 'desc') return r.fulfill({ json: { ok: true, items: [] } });
      if (body.action === 'folders') {
        const parent = body.parent || 'root', lv = GD_LEVELS[parent];
        if (!lv) return r.fulfill({ status: 404, json: { ok: false, error: 'folder_not_found' } });
        return r.fulfill({ json: { ok: true, parent, name: lv.name, up: lv.up, folders: lv.folders.map(f => ({ ...f, count: f.enabled ? GD.filter(p => p.folder === f.id).length : null })), complete: true, total: GD.length } });
      }
      if (body.action === 'list') {
        const list = body.folder ? GD.filter(p => p.folder === body.folder) : GD;
        return r.fulfill({ json: { ok: true, items: list, more: false } });
      }
      return r.fulfill({ status: 400, json: { ok: false, error: 'action_invalid' } });
    });
    await page.route('**/__phone/**', r => {
      const u = new URL(r.request().url());
      if (!u.pathname.includes(`/__phone/${KEY}/`)) return r.fulfill({ status: 404, body: '' });
      if (u.pathname.endsWith('/page')) return r.fulfill({ json: { items: PHONE, next: null, total: PHONE.length } });
      if (u.pathname.endsWith('/folders')) return r.fulfill({ json: { folders: [{ id: 'DCIM/Screenshots/', name: 'Screenshots', count: 1, cover: PHONE[0] }] } });
      if (u.pathname.endsWith('/months')) return r.fulfill({ json: { months: { '2026-10': PHONE.length } } });
      if (u.pathname.endsWith('/days')) return r.fulfill({ json: { days: {} } });
      if (u.pathname.includes('/thumb/')) return r.fulfill({ status: 200, contentType: 'image/jpeg', body: PNG });
      return r.fulfill({ status: 404, body: '' });
    });
  } });
  return state;
}
async function openPhotos(page, width) {
  if (width <= 760) {
    { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}
const viewer = page => page.locator('[data-diary-viewer]');
const panel = page => viewer(page).locator('[data-diary-viewer-info]');
const more = page => viewer(page).locator('.diary-viewer-actions [data-strip-act="more"]');
// [정보] 판 열기(아래 줄 [메뉴] 안 [정보]).
async function openInfo(page, id) {
  await page.locator(`#photosRoot [data-photos-list] [data-photos-id="${id}"]`).click();
  await expect(viewer(page)).toBeVisible();
  await more(page).click();
  await page.locator('#photoBarMenu').getByRole('button', { name: '정보', exact: true }).click();
  await expect(panel(page)).toBeVisible();
}
// 판의 [이름, 값] 줄들(값은 보이는 글).
const rows = page => panel(page).evaluate(dl => [...dl.querySelectorAll('dt')].map(dt => [dt.textContent, dt.nextElementSibling?.textContent ?? null]));
const locRow = page => panel(page).locator('dd[data-strip-location]');

for (const [label, width, height, app] of [['폰 412', 412, 915, true], ['PC 1280', 1280, 900, false]]) {
  test.describe(label, () => {
    test.use({ viewport: { width, height }, ...(app ? { userAgent: ANDROID, hasTouch: true, isMobile: true } : {}) });

    test('구글 드라이브 보드 사진: 위치 = 구글 드라이브 › WORK ON+ › 보드 사진 · 누르면 [폴더]에서 그 폴더', async ({ page }) => {
      const state = await fixture(page, { app });
      await openPhotos(page, width);
      await expect(page.locator('#photosRoot [data-photos-id="gd:G1"]')).toBeVisible();
      await openInfo(page, 'gd:G1');
      await expect(locRow(page)).toHaveText('구글 드라이브 › WORK ON+ › 보드 사진');
      const r = await rows(page);
      // 줄 순서: '출처' 바로 아래 '위치', 빈 값 줄 없음
      const names = r.map(x => x[0]);
      expect(names.indexOf('위치')).toBe(names.indexOf('출처') + 1);
      expect(r.filter(([, v]) => !v)).toEqual([]);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/info-gd-${width}.png` });
      await locRow(page).getByRole('button').click();
      await expect(viewer(page)).toHaveCount(0);
      // [폴더] 칩에서 '보드 사진' 폴더가 열렸다(위치 줄 마지막 = 보드 사진, 그 폴더 사진 G1)
      await expect(page.locator('#photosRoot .photos-fx')).toContainText('보드 사진');
      await expect(page.locator('#photosRoot [data-photos-id="gd:G1"]')).toBeVisible();
      // 서버는 이 사람 연결의 gdrive-photos folders만(다른 사람 id·작업공간 값 없음)
      expect(state.gd.filter(b => b.action === 'folders').every(b => Object.keys(b).every(k => ['action', 'parent'].includes(k)))).toBe(true);
      expect(state.errors).toEqual([]);
    });

    test('구글 드라이브 깊은 폴더·원드라이브 긴 길: 앞을 …로 줄이고 … 누르면 전체', async ({ page }) => {
      const state = await fixture(page, { app });
      await openPhotos(page, width);
      await expect(page.locator('#photosRoot [data-photos-id="gd:G2"]')).toBeVisible();
      await openInfo(page, 'gd:G2');
      await expect(locRow(page)).toHaveText('구글 드라이브 › 업무 › 2026 › 11월');
      // 원드라이브: 길이 길어 앞이 줄었다
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await openInfo(page, 'O1');
      const full = '원드라이브 › 사진 › 가상지부 하반기 행사 사진 기록 모음 폴더';
      await expect(locRow(page)).toHaveText('… › 사진 › 가상지부 하반기 행사 사진 기록 모음 폴더');
      await expect(locRow(page).locator('[data-strip-loc-more]')).toHaveAttribute('aria-label', `전체 위치 보기: ${full}`);
      await locRow(page).locator('[data-strip-loc-more]').click();
      await expect(locRow(page)).toHaveText(full);
      // 원드라이브 사진은 '원본' 줄 = 받기 단추
      await expect(panel(page).locator('[data-strip-original]')).toBeVisible();
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/info-od-${width}.png` });
      await locRow(page).locator('[data-strip-loc-open]').click();
      await expect(viewer(page)).toHaveCount(0);
      await expect(page.locator('#photosRoot .photos-fx')).toContainText('가상지부 하반기 행사 사진 기록 모음 폴더');
      expect(state.errors).toEqual([]);
    });

    if (app) test('폰 사진: 위치 = DCIM › Screenshots · 빈 원본 줄 없음 · 누르면 폰 폴더', async ({ page }) => {
      const state = await fixture(page, { app });
      await openPhotos(page, width);
      await expect(page.locator('#photosRoot [data-photos-id="ph:1"]')).toBeVisible();
      await openInfo(page, 'ph:1');
      await expect(locRow(page)).toHaveText('DCIM › Screenshots');
      const r = await rows(page);
      expect(r.map(x => x[0])).not.toContain('원본');
      expect(r.filter(([, v]) => !v)).toEqual([]);
      expect(r).toContainEqual(['크기', '549 × 1280']);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/info-phone-${width}.png` });
      await locRow(page).getByRole('button').click();
      await expect(viewer(page)).toHaveCount(0);
      await expect(page.locator('#photosRoot .photos-fx')).toContainText('Screenshots');
      expect(state.errors).toEqual([]);
    });
  });
}
