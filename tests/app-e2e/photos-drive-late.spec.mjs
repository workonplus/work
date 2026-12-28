// 요청 4854번 사진 첫 그림: 원드라이브·폰이 정해지면 구글 드라이브 연결 답을 기다리지 않고 먼저 그리고, 드라이브 사진은 답이 오면 제자리에 더한다(지어낸 서버, 네트워크 없음).
// 지킬 것: ① 드라이브 답이 5초 늦어도 첫 사진이 1.5초 안에 ② 답이 온 뒤 먼저 그린 칸은 그대로(다시 만들지 않음·스크롤 자리 유지) ③ 머리 줄 가져올 곳 단추가 답 전후로 같음
// ④ 원드라이브를 못 쓰면 지금처럼 드라이브를 기다림(성급한 '사진이 없어요' 없음) ⑤ 화면에 새 안내 글 없음.
import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { srcPick } from './helpers/photo-head.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const OD = [
  { id: 'O1', name: 'a.jpg', day: '2026-10-30', taken_at: '2026-10-30T03:00:00.000Z', size_bytes: 111 },
  { id: 'O2', name: 'b.jpg', day: '2026-10-28', taken_at: '2026-10-28T03:00:00.000Z', size_bytes: 222 },
  { id: 'O3', name: 'c.jpg', day: '2026-10-26', taken_at: '2026-10-26T03:00:00.000Z', size_bytes: 333 },
].map(m => ({ ...m, approx: false, kind: 'photo', screenshot: false, duration_ms: null, uploaded_at: m.taken_at }));
// 구글 드라이브 GF1 폴더: G1(10/31), G2(10/30, 원드라이브 O1과 같은 사진), G3(10/27).
const GD = [
  { id: 'G1', folder: 'GF1', name: 'IMG_1.jpg', day: '2026-10-31', taken_at: '2026-10-31T03:00:00+00:00', size_bytes: 10 },
  { id: 'G2', folder: 'GF1', name: 'a.jpg', day: '2026-10-30', taken_at: '2026-10-30T03:00:00+00:00', size_bytes: 111 },
  { id: 'G3', folder: 'GF1', name: 'IMG_3.jpg', day: '2026-10-27', taken_at: '2026-10-27T03:00:00+00:00', size_bytes: 30 },
].map(m => ({ ...m, video: false, approx: false }));

async function fixture(page, { features = ['calls', 'gdrive_photos'], status = { ok: true, scope: true, folders_on: 0, synced_at: null }, statusCode = 200, prefs = null, counts = true, od = true, content = null, odOff = false, toggleDelay = 0, statusHold = null } = {}) {
  const state = { errors: [], gd: [], od: [], folders: { root: [{ id: 'GF1', name: '카메라 백업', enabled: false }, { id: 'GF2', name: '업무', enabled: false }], GF1: [{ id: 'GF11', name: '2026', enabled: false }] }, photos: GD.slice() };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  const server = await installViewPrefsServer(page, prefs);
  const on = () => new Set(Object.values(state.folders).flat().filter(f => f.enabled).map(f => f.id));
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({ json: features }));
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.od.push(body.action);
      if (body.action === 'status') return r.fulfill({ json: od ? { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true, whole: true } : { configured: true, connected: false } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} } });
      if (body.action === 'library') return r.fulfill({ json: { items: body.folder_id || odOff ? [] : OD, next_cursor: null, indexing: false } });
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': OD.length }, total: OD.length } });
      if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '카메라', count: OD.length, total: OD.length, enabled: !odOff }, folders: [], indexing: false, whole: true } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.gd.push(body);
      if (body.action === 'status') { if (statusHold) await statusHold; return r.fulfill({ status: statusCode, json: status }); }
      if (body.action === 'thumb') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      // S71-21 사진 설명 색인: 지어낸 서버는 찾는 글 → 걸린 드라이브 파일 id만 돌려준다(설명 글 없음). 기능 키가 없으면 403.
      if (body.action === 'content-find') {
        if (!features.includes('photo_content')) return r.fulfill({ status: 403, json: { ok: false, error: 'feature_off' } });
        return r.fulfill({ json: { ok: true, index: true, ids: (content && content[body.q]) || [], more: false } });
      }
      // S71-62 드라이브 글자 찾기(기능 키가 없는 사람): 이 파일의 지어낸 드라이브는 늘 빈 결과(photos-desc.spec.mjs가 결과를 본다).
      if (body.action === 'drive-find') return r.fulfill({ json: { ok: true, ids: [], more: false } });
      if (body.action === 'sync') return r.fulfill({ json: { ok: true, photos: 0, partial: 0 } });
      if (body.action === 'folders') {
        const parent = body.parent || 'root';
        // 서버 새 판: 켠 폴더는 색인 장수(count), 끈 폴더 null, total = 켠 폴더 전체. counts:false = 옛 서버(장수 없음).
        const n = id => state.photos.filter(p => p.folder === id).length;
        const folders = (state.folders[parent] || []).map(f => (counts ? { ...f, count: f.enabled ? n(f.id) : null } : { ...f }));
        const total = [...on()].reduce((a, id) => a + n(id), 0);
        return r.fulfill({ json: { ok: true, parent, name: parent === 'root' ? '' : '카메라 백업', up: null, folders, complete: true, ...(counts ? { total } : {}) } });
      }
      if (body.action === 'folder-toggle') {
        if (toggleDelay) await new Promise(ok => setTimeout(ok, toggleDelay)); // 서버 답이 늦을 때(답 전에 [사진]으로 옮김)
        for (const f of Object.values(state.folders).flat()) if (f.id === body.id) f.enabled = body.enabled;
        return r.fulfill({ json: { ok: true, id: body.id, enabled: body.enabled, indexed: state.photos.filter(p => p.folder === body.id).length, complete: true } });
      }
      if (body.action === 'list') {
        const ids = on();
        const list = state.photos.filter(p => ids.has(p.folder)).sort((a, b) => b.taken_at.localeCompare(a.taken_at));
        return r.fulfill({ json: { ok: true, items: list.slice(0, body.limit || 120), more: false } });
      }
      if (body.action === 'trash') {
        if (body.confirm !== true) return r.fulfill({ status: 400, json: { ok: false, error: 'confirm_required' } });
        state.photos = state.photos.filter(p => !body.ids.includes(p.id));
        return r.fulfill({ json: { ok: true, trashed: body.ids, failed: [], note: '드라이브 휴지통에서 30일 안에 되살릴 수 있어요' } });
      }
      return r.fulfill({ status: 400, json: { ok: false, error: 'action_invalid' } });
    });
  } });
  return { state, server };
}
async function openPhotos(page, width) {
  if (width <= 760) {
    // S68-37: 저장된 메뉴 순서가 없는 계정은 [사진]이 기본 하단바 칸, 순서를 저장한 계정은 [메뉴] 창 칸이다.
    { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}

const rootIds = page => page.locator('#photosRoot [data-photos-list] [data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosId));
const nowIcons = page => srcPick(page).locator('[data-photos-src-now]').evaluate(el => el.innerHTML);
async function holdDrive(page, opts = {}) {
  let go; const statusHold = new Promise(r => { go = r; });
  const f = await fixture(page, { statusHold, od: true, status: { ok: true, scope: true, folders_on: 1, synced_at: null }, prefs: { photo_sources_pc: { onedrive: true, gdrive: true, phone: false } }, ...opts });
  f.state.folders.root[0].enabled = true;
  return { ...f, go };
}
for (const [name, vp, mobile] of [['폰 412', { width: 412, height: 915 }, true], ['PC 1280', { width: 1280, height: 900 }, false]]) {
  test.describe(`${name} · 드라이브 답이 늦어도 먼저 그림`, () => {
    test.use({ viewport: vp, hasTouch: mobile, isMobile: mobile });

    test('드라이브 연결 답이 5초 늦어도 원드라이브 첫 사진이 1.5초 안에 뜨고, 답이 온 뒤에도 그린 칸·머리 줄이 그대로다', async ({ page }) => {
      const { state, go } = await holdDrive(page);
      await openPhotos(page, vp.width);
      const t0 = Date.now();
      await expect.poll(() => rootIds(page), { timeout: 1500 }).toEqual(['O1', 'O2', 'O3']);
      const took = Date.now() - t0; test.info().annotations.push({ type: "첫 사진", description: `${took}ms` }); expect(took).toBeLessThan(1500);
      expect(state.gd.some(b => b.action === 'status')).toBe(true);
      // 답이 오기 전에도 가져올 곳 단추는 드라이브 아이콘 자리를 잡아 둔다.
      const icons = await nowIcons(page);
      expect(icons).toContain('data-src="gdrive"');
      await page.locator('#photosRoot [data-photos-id="O2"]').evaluate(el => { el.dataset.testKeep = '1'; window.__photoNodes = el; });
      const headHtml = () => page.locator('[data-sf-tools="photos"]').evaluate(el => el.innerHTML);
      const head0 = await headHtml();
      const scroll0 = await page.evaluate(() => window.scrollY);
      go();
      // 드라이브 사진이 제자리에 끼워진다(G2는 원드라이브 O1과 같은 사진이라 하나만).
      await expect.poll(() => rootIds(page)).toEqual(['gd:G1', 'O1', 'O2', 'gd:G3', 'O3']);
      await expect(page.locator('#photosRoot [data-photos-id="O2"]')).toHaveAttribute('data-test-keep', '1');
      expect(await page.evaluate(() => window.scrollY)).toBe(scroll0);
      expect(await nowIcons(page)).toBe(icons);
      expect(await headHtml()).toBe(head0); // 머리 줄(가져올 곳·거르기·순서 단추)이 답 전후로 같다
      const open = await page.locator('#photosRoot [data-photos-list] [data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosOpen));
      expect(open).toEqual(['0', '1', '2', '3', '4']);
      await expect(page.locator('#photosRoot [data-photos-foot] [data-wait]')).toHaveCount(0);
      expect(state.errors).toEqual([]);
    });

    test('원드라이브를 못 쓰면 드라이브 답까지 기다리고, 그동안 사진이 없다고 하지 않는다', async ({ page }) => {
      const { state, go } = await holdDrive(page, { od: false });
      await openPhotos(page, vp.width);
      await page.waitForTimeout(1200);
      expect(await rootIds(page)).toEqual([]);
      await expect(page.locator('#photosRoot')).not.toContainText('사진이 없어요');
      go();
      await expect.poll(() => rootIds(page)).toEqual(['gd:G1', 'gd:G2', 'gd:G3']);
      expect(state.errors).toEqual([]);
    });
  });
}
