import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { srcPick, srcRow, openSrcMenu, pickSource } from './helpers/photo-head.mjs';
// PHOTO-출처 ①(요청함 10/30 17:30): 사진 메뉴 위 줄 오른쪽 출처 아이콘 + 폰 사진 섞어 보기.
// - PC(1440, 웹 브라우저): 원드라이브 아이콘 + 구글 드라이브 칩(S62-11부터 모두에게, Drive 연결 전이면 '연결 전'·꺼짐 — 자세한 것은 photos-gdrive.spec.mjs), 폰 사진 아이콘 없음, 출처 표시 없음.
// - 폰 앱(412, 앱 다리 흉내 + __phone 가로채기 흉내): 폰 사진이 원드라이브 사진과 찍은 날 순서로 섞이고 칸 오른쪽 아래 출처 표시,
//   같은 사진(이름·크기 같음)은 한 장만. 폰 아이콘을 누르면 꺼지고(서버 view_prefs.photo_sources_phone) 원드라이브 사진만 남는다.
// 네트워크 없음(지어낸 서버·지어낸 앱), 사진은 1×1 그림.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.3.9';
const KEY = 'PhoneKeyForTest_0123456789';
// 원드라이브: 10/30·10/28·10/26 (O3은 폰의 IMG_9.jpg와 같은 사진).
const OD = [
  { id: 'O1', name: 'a.jpg', day: '2026-10-30', taken_at: '2026-10-30T03:00:00.000Z', size_bytes: 111 },
  { id: 'O2', name: 'b.jpg', day: '2026-10-28', taken_at: '2026-10-28T03:00:00.000Z', size_bytes: 222 },
  { id: 'O3', name: 'IMG_9.jpg', day: '2026-10-26', taken_at: '2026-10-26T03:00:00.000Z', size_bytes: 999 },
].map(m => ({ ...m, approx: false, kind: 'photo', screenshot: false, duration_ms: null, uploaded_at: m.taken_at }));
// 폰: 10/31·10/29·10/26(같은 사진)·10/25.
const PHONE = [
  { id: '1', name: 'IMG_1.jpg', day: '2026-10-31', taken_at: '2026-10-31T03:00:00.000Z', size_bytes: 10 },
  { id: '2', name: 'IMG_2.jpg', day: '2026-10-29', taken_at: '2026-10-29T03:00:00.000Z', size_bytes: 20 },
  { id: '9', name: 'IMG_9.jpg', day: '2026-10-26', taken_at: '2026-10-26T03:00:00.000Z', size_bytes: 999 },
  { id: '4', name: 'IMG_4.jpg', day: '2026-10-25', taken_at: '2026-10-25T03:00:00.000Z', size_bytes: 40 },
].map(m => ({ ...m, approx: false, kind: 'photo', width: 10, height: 10, duration_ms: null, screenshot: false, uploaded_at: m.taken_at }));

async function fixture(page, { app = false } = {}) {
  const state = { errors: [], phoneReads: [], sent: [], edge: [], gd: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  if (app) {
    // 앱 다리 흉내: photos:hello에 '전체 허용 + 열쇠'로 답하고, 보낸 말을 남긴다.
    await page.addInitScript(key => {
      const listeners = [];
      window.__photoSent = [];
      const prev = window.KPTUAppShell;
      window.KPTUAppShell = {
        postMessage(m) {
          window.__photoSent.push(String(m));
          if (m === 'photos:hello' || m === 'photos:ask') setTimeout(() => listeners.forEach(fn => fn({ data: `photos:state:{"access":"full","key":"${key}","trash":true}` })), 0);
          prev?.postMessage?.(m);
        },
        addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); },
      };
    }, KEY);
  }
  // PHOTO-기기별출처(S49-5): 폰 앱은 photo_sources_phone, 그 밖은 photo_sources_pc. 폰 앱 시험은 원드라이브·폰 둘 다 켠 채 시작한다.
  const prefs = await installViewPrefsServer(page, app ? { photo_sources_phone: { onedrive: true, gdrive: false, phone: true } } : null);
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.edge.push(body.action);
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} } });
      if (body.action === 'library') return r.fulfill({ json: { items: OD, next_cursor: null, indexing: false } });
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': OD.length }, total: OD.length } });
      if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '카메라', count: OD.length, total: OD.length + 0 }, folders: [{ id: 'S1', name: 'OneSyncFiles', parent_id: 'T', enabled: true, count: 0, total: 0 }], indexing: false } });
      if (body.action === 'trash-list') return r.fulfill({ json: { items: [], purged: 0, truncated: false } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    // S62-11: 구글 드라이브 칩은 모두에게. 이 지어낸 작업공간은 Drive 연결 전(서버 424 drive_not_connected).
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.gd.push(body.action);
      return r.fulfill({ status: 424, json: { ok: false, error: 'drive_not_connected' } });
    });
    // 앱이 WebView 안에서 답하는 폰 사진(서버로 나가지 않음).
    await page.route('**/__phone/**', r => {
      const u = new URL(r.request().url());
      state.phoneReads.push(u.pathname.replace(/^.*__phone\//, '') + u.search);
      if (!u.pathname.includes(`/__phone/${KEY}/`)) return r.fulfill({ status: 404, body: '' });
      if (u.pathname.endsWith('/page')) {
        // PHOTO-출처모든칩: folder= 면 그 폰 폴더 사진만(Camera = 1·2, Screenshots = 9·4).
        const folder = u.searchParams.get('folder');
        const list = folder === null ? PHONE : PHONE.filter(m => (folder === 'DCIM/Camera/') === ['1', '2'].includes(m.id));
        return r.fulfill({ json: { items: list, next: null, total: list.length } });
      }
      if (u.pathname.endsWith('/folders')) return r.fulfill({ json: { folders: [
        { id: 'DCIM/Camera/', name: 'Camera', count: 2, cover: PHONE[0] },
        { id: 'Pictures/Screenshots/', name: 'Screenshots', count: 2, cover: PHONE[2] },
      ] } });
      if (u.pathname.endsWith('/months')) return r.fulfill({ json: { months: { '2026-10': PHONE.length } } });
      if (u.pathname.endsWith('/days')) return r.fulfill({ json: { days: {} } });
      if (u.pathname.includes('/thumb/')) return r.fulfill({ status: 200, contentType: 'image/jpeg', body: PNG });
      // PHOTO-폰사진선명빨리(앱 0.5.37): 크게 보기는 원본(media/<번호>)을 바로 받는다.
      if (/\/media\/\d+$/.test(u.pathname)) return r.fulfill({ status: 200, contentType: 'image/jpeg', body: PNG });
      return r.fulfill({ status: 404, body: '' });
    });
  } });
  return { state, prefs };
}
async function openPhotos(page, width) {
  if (width <= 760) {
    // S68-37: 저장된 메뉴 순서가 없는 계정은 [사진]이 기본 하단바 칸, 순서를 저장한 계정은 [메뉴] 창 칸이다.
    { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}
const ids = page => page.locator('#photosRoot [data-photos-list] [data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosId));
// S71-25 PHOTO-머리한줄: 출처는 맨 위 줄 [가져올 곳] 단추 하나 → 고르기 메뉴(#photosSrcMenu) 줄.
const src = page => page.locator('#photosSrcMenu [data-photos-src]');

test.describe('PC 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('사진 출처: PC는 원드라이브 + 구글 드라이브 칩(연결 전·꺼짐), 폰 사진 아이콘·출처 표시 없음', async ({ page }) => {
    const { state } = await fixture(page);
    await openPhotos(page, 1440);
    await expect.poll(() => ids(page)).toEqual(['O1', 'O2', 'O3']);
    await expect(srcPick(page)).toHaveAttribute('aria-label', '가져올 곳: 원드라이브');
    await openSrcMenu(page);
    await expect(src(page)).toHaveCount(2);
    await expect(srcRow(page, 'onedrive')).toHaveAttribute('aria-pressed', 'true');
    // S62-11: 칩은 모두에게. 처음엔 꺼져 있고(SOURCE_DEFAULT gdrive:false) Drive 연결 전이라 '연결 전' — 사진 목록은 부르지 않는다.
    await expect(srcRow(page, 'gdrive')).toBeVisible();
    await expect(srcRow(page, 'gdrive')).toHaveAttribute('aria-label', '구글 드라이브 · 연결 전');
    expect(state.gd).toEqual(['status']);
    await expect(srcRow(page, 'phone')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('#photosRoot .photos-src-mark')).toHaveCount(0);
    expect(state.phoneReads).toEqual([]);
    expect(state.errors).toEqual([]);
  });
});

test.describe('폰 앱 412', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });
  test('사진 출처: 폰 사진이 찍은 날 순서로 섞이고 출처 표시, 같은 사진은 한 장, 폰 아이콘으로 끄기(서버 저장)', async ({ page }) => {
    const { state, prefs } = await fixture(page, { app: true });
    await openPhotos(page, 412);
    // 10/31(폰) · 10/30(원) · 10/29(폰) · 10/28(원) · 10/26(원, 폰의 같은 사진은 빠짐) · 10/25(폰)
    await expect.poll(() => ids(page)).toEqual(['ph:1', 'O1', 'ph:2', 'O2', 'O3', 'ph:4']);
    await openSrcMenu(page);
    await expect(srcRow(page, 'phone')).toBeVisible();
    await expect(srcRow(page, 'phone')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('#photosRoot [data-photos-id="ph:1"] .photos-src-mark')).toHaveAttribute('data-src', 'phone');
    await expect(page.locator('#photosRoot [data-photos-id="O1"] .photos-src-mark')).toHaveAttribute('data-src', 'onedrive');
    await expect(page.locator('#photosRoot [data-photos-id="ph:1"] .diary-photo')).toHaveAttribute('data-img-state', 'shown');
    expect(state.phoneReads.some(p => p.startsWith(`${KEY}/page?`))).toBe(true);
    expect(await page.evaluate(() => window.__photoSent.filter(m => m.startsWith('photos:')))).toContain('photos:hello');
    // 끄기: 원드라이브 사진만, 출처 표시 없음, 서버에 photo_sources_phone.phone=false.
    await pickSource(page, 'phone');
    await expect(srcPick(page)).toHaveAttribute('aria-label', '가져올 곳: 원드라이브');
    await expect.poll(() => ids(page)).toEqual(['O1', 'O2', 'O3']);
    await expect(page.locator('#photosRoot .photos-src-mark')).toHaveCount(0);
    await expect.poll(() => prefs.patches.at(-1)?.photo_sources_phone).toEqual({ onedrive: true, gdrive: false, phone: false });
    // 크게 보기는 폰 사진도 같은 부품.
    await pickSource(page, 'phone');
    await expect.poll(() => ids(page)).toEqual(['ph:1', 'O1', 'ph:2', 'O2', 'O3', 'ph:4']);
    await page.locator('#photosRoot [data-photos-id="ph:1"]').click();
    const viewer = page.locator('[data-diary-viewer]');
    await expect(viewer).toBeVisible();
    await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('1 / 6');
    // PHOTO-폰사진선명빨리(S73-139): 첫 그림부터 원본(다시 만든 큰 그림을 거치지 않음).
    await expect.poll(() => state.phoneReads.some(p => /media\/1$/.test(p))).toBe(true);
    expect(state.phoneReads.some(p => /thumb\/1\?s=large/.test(p))).toBe(false);
    expect(state.errors).toEqual([]);
  });
});

// PHOTO-출처모든칩(요청함 10/31 00:01): 출처 켜기/끄기가 [폴더]·[휴지통]·[앨범]에도, 폰 폴더 보기.
test.describe('폰 앱 412 · 모든 칩', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });
  test('원드라이브를 끄면 [폴더]는 폰 폴더만·[휴지통]은 안내 한 줄, 다시 켜면 두 묶음, 모두 끄면 한 줄', async ({ page }) => {
    const { state } = await fixture(page, { app: true });
    await openPhotos(page, 412);
    await expect.poll(() => ids(page)).toEqual(['ph:1', 'O1', 'ph:2', 'O2', 'O3', 'ph:4']);
    const tab = name => page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption(name);
    const bodyEl = page.locator('#photosRoot [data-photos-body]');
    // 둘 다 켜짐: [폴더]에 '원드라이브'·'폰' 두 상자(FOLDER-나무새기준 ③: 출처마다 상자, 폴더 줄은 공용 줄).
    await tab('folders');
    await expect(bodyEl.locator('[data-photos-box="onedrive"] .ft-box-toggle')).toHaveText('원드라이브');
    await expect(bodyEl.locator('[data-photos-box="phone"] .ft-box-toggle')).toHaveText('폰');
    await expect(bodyEl.locator('[data-photos-folder="S1"]')).toBeVisible();
    // PHOTO-폰폴더나무: 폰 폴더는 경로로 만든 나무 — 'DCIM'·'Pictures' 묶음 줄(펼친 채 시작) 아래에 사진이 든 폴더 줄.
    await expect(bodyEl.locator('[data-photos-pf]:not([data-photos-pf-group])')).toHaveCount(2);
    await expect(bodyEl.locator('[data-photos-pf][data-photos-pf-group]')).toHaveCount(2);
    // 원드라이브 끄기: 폰 폴더만(원드라이브 폴더·⋯·새 폴더 없음).
    await pickSource(page, 'onedrive');
    await expect(srcPick(page)).toHaveAttribute('aria-label', '가져올 곳: 폰 폴더');
    await expect(bodyEl.locator('[data-photos-folder]')).toHaveCount(0);
    await expect(bodyEl.locator('[data-photos-fx-more], [data-photos-fx-new]')).toHaveCount(0);
    await expect(bodyEl.locator('[data-photos-pf] .ft-main')).toHaveText(['DCIM2', 'Camera2', 'Pictures2', 'Screenshots2']); // PHOTO-폴더장수합계(요청 4223번): 묶음 줄도 하위 합계
    // 폰 폴더 ⋯ [이 폴더로 들어가기] → 그 폴더만(사진 격자), 뒤로가기로 나무(S69-99: 두 손가락은 줄 크기).
    await bodyEl.locator('[data-photos-pf="DCIM/Camera/"] [data-photos-pf-more]').click();
    await page.locator('#photosPhoneFolderMenu [data-pfm-enter]').click();
    await expect(bodyEl.locator('.photos-fx-here')).toContainText('Camera');
    await expect.poll(() => bodyEl.locator('[data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosId))).toEqual(['ph:1', 'ph:2']);
    expect(state.phoneReads.some(p => /page\?.*folder=DCIM%2FCamera%2F/.test(p))).toBe(true);
    await page.goBack();
    await expect(bodyEl.locator('[data-photos-pf]:not([data-photos-pf-group])')).toHaveCount(2);
    // [휴지통]: 원드라이브 휴지통을 읽지 않고 안내 한 줄.
    const trashReads = state.edge.filter(a => a === 'trash-list').length;
    await tab('trash');
    await expect(bodyEl.locator('[data-photos-phone-trash]')).toHaveText('폰 휴지통은 갤러리 앱에서');
    await expect(bodyEl.locator('[data-photos-open]')).toHaveCount(0);
    expect(state.edge.filter(a => a === 'trash-list').length).toBe(trashReads);
    // 모두 끄기: 모든 칩에서 한 줄.
    await pickSource(page, 'phone');
    for (const name of ['trash', 'folders', 'albums', 'all']) {
      await tab(name);
      await expect(bodyEl.locator('[data-photos-no-source]')).toHaveText('위 출처 아이콘을 켜 주세요.');
    }
    // 원드라이브만 다시 켜기: [폴더]는 원드라이브 상자 하나.
    await pickSource(page, 'onedrive');
    await tab('folders');
    await expect(bodyEl.locator('[data-photos-folder="S1"]')).toBeVisible();
    await expect(bodyEl.locator('[data-photos-pf], [data-photos-box="phone"]')).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });
});
