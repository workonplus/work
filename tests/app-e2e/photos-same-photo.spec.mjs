import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { screenFind } from './helpers/screen-find.mjs';
// PHO1(요청 3652번 ①②): 같은 사진이 두 곳(원드라이브·구글 드라이브)에 있으면 사진 목록에 한 장.
// - 다른 사진(이름만 같고 찍은 때·크기가 다름)은 합치지 않는다.
// - 크게 보기 [정보] '출처'에 있는 곳 둘('원드라이브 · 구글 드라이브'), '찾는 말'은 숨은 사본에 붙은 말도 함께.
// - 지우기는 어느 곳 것을 지우는지 분명하게: 크게 보기 [삭제] 단추 설명·지운 뒤 알림에 '원드라이브 것만 삭제해요 · 같은 사진이 구글 드라이브에 남아요'.
// - 숨은 구글 드라이브 사본의 설명 색인(content-find)으로 찾아도 보이는 원드라이브 칸이 걸린다(전에는 아무 칸도 안 나왔다).
// 지어낸 서버만(네트워크 없음, 가짜 이름·가짜 낱말, 그림은 1×1).
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const OD = [
  { id: 'O1', name: 'a.jpg', day: '2026-10-30', taken_at: '2026-10-30T03:00:00.000Z', size_bytes: 111 },
  { id: 'O2', name: 'b.jpg', day: '2026-10-28', taken_at: '2026-10-28T03:00:00.000Z', size_bytes: 222 },
].map(m => ({ ...m, approx: false, kind: 'photo', screenshot: false, duration_ms: null, uploaded_at: m.taken_at }));
// G2 = 원드라이브 O1과 같은 사진(이름·크기·찍은 때 같음). G4 = 이름만 O2와 같은 다른 사진(찍은 때·크기 다름).
const GD = [
  { id: 'G1', folder: 'GF1', name: 'IMG_1.jpg', day: '2026-10-31', taken_at: '2026-10-31T03:00:00+00:00', size_bytes: 10 },
  { id: 'G2', folder: 'GF1', name: 'a.jpg', day: '2026-10-30', taken_at: '2026-10-30T03:00:00+00:00', size_bytes: 111 },
  { id: 'G4', folder: 'GF1', name: 'b.jpg', day: '2026-10-29', taken_at: '2026-10-29T03:00:00+00:00', size_bytes: 999 },
].map(m => ({ ...m, video: false, approx: false }));
const WORDS = [
  { workspace_id: 'w', source: 'onedrive', item_key: 'O1', word: '가짜개', origin: 'auto', hidden_at: null, created_at: '2026-11-01T00:00:00Z' },
  { workspace_id: 'w', source: 'gdrive', item_key: 'gd:G2', word: '가짜바다', origin: 'auto', hidden_at: null, created_at: '2026-11-02T00:00:00Z' },
  { workspace_id: 'w', source: 'gdrive', item_key: 'gd:G2', word: '가짜개', origin: 'auto', hidden_at: null, created_at: '2026-11-03T00:00:00Z' },
];

async function fixture(page) {
  const state = { errors: [], od: [], gd: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  const both = { onedrive: true, gdrive: true, phone: false };
  await installViewPrefsServer(page, { photo_sources_pc: both, photo_sources_phone: both });
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_info_edits', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({ json: ['gdrive_photos', 'photo_content'] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_find', r => r.fulfill({ json: { items: [], more: false } }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_words', r => {
      const u = new URL(r.request().url());
      const eq = name => (u.searchParams.get(name) || '').replace(/^eq\./, '');
      if (r.request().method() !== 'GET') return r.fulfill({ status: 405, body: '' });
      if ((u.searchParams.get('select') || '').split(',').includes('id')) return r.fulfill({ status: 400, json: { code: '42703' } }); // DBSIZE130: 줄 번호 칸 없음
      return r.fulfill({ json: WORDS.filter(x => x.source === eq('source') && x.item_key === eq('item_key')) });
    });
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.od.push(body);
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true, whole: true } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} } });
      if (body.action === 'library') return r.fulfill({ json: { items: body.folder_id ? [] : OD, next_cursor: null, indexing: false } });
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': OD.length }, total: OD.length } });
      if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '카메라', count: OD.length, total: OD.length, enabled: true }, folders: [], indexing: false, whole: true } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.gd.push(body);
      if (body.action === 'status') return r.fulfill({ json: { ok: true, scope: true, folders_on: 1, synced_at: null } });
      if (body.action === 'thumb') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (body.action === 'content-find') return r.fulfill({ json: { ok: true, index: true, ids: body.q === '가짜바닷가' ? ['G2'] : [], more: false } });
      if (body.action === 'drive-find') return r.fulfill({ json: { ok: true, ids: [], more: false } });
      if (body.action === 'sync') return r.fulfill({ json: { ok: true, photos: 0, partial: 0 } });
      if (body.action === 'folders') return r.fulfill({ json: { ok: true, parent: body.parent || 'root', name: '', up: null, folders: [{ id: 'GF1', name: '카메라 백업', enabled: true, count: GD.length }], complete: true, total: GD.length } });
      if (body.action === 'list') return r.fulfill({ json: { ok: true, items: GD.slice().sort((a, b) => b.taken_at.localeCompare(a.taken_at)), more: false } });
      if (body.action === 'desc-get') return r.fulfill({ json: { ok: true, desc: '' } });
      return r.fulfill({ status: 400, json: { ok: false, error: 'action_invalid' } });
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
const ids = page => page.locator('#photosRoot [data-photos-list] [data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosId));
const viewer = page => page.locator('[data-diary-viewer]');
const panel = page => viewer(page).locator('[data-diary-viewer-info]');
const rows = page => panel(page).evaluate(dl => [...dl.querySelectorAll('dt')].map(dt => [dt.textContent, dt.nextElementSibling?.textContent ?? null]));
const REMAIN = '원드라이브 것만 삭제해요 · 같은 사진이 구글 드라이브에 남아요';

for (const [label, width, height] of [['폰 412', 412, 915], ['PC 1280', 1280, 900]]) {
  test.describe(label, () => {
    test.use({ viewport: { width, height } });

    test('같은 사진 두 곳 → 목록 한 장 · 다른 사진은 안 합쳐짐 · 정보 칸에 있는 곳 둘 · 찾는 말 합침 · 지우기 대상 분명', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page, width);
      // G2는 O1과 같은 사진이라 빠지고, G4(이름만 O2와 같음)는 따로 보인다.
      await expect.poll(() => ids(page)).toEqual(['gd:G1', 'O1', 'gd:G4', 'O2']);
      // 크게 보기 [정보]: 출처 = 있는 곳 둘, 찾는 말 = 원드라이브 말 + 구글 드라이브 사본 말(같은 말 한 번).
      await page.locator('#photosRoot [data-photos-list] [data-photos-id="O1"]').click();
      await expect(viewer(page)).toBeVisible();
      await viewer(page).locator('.diary-viewer-actions [data-strip-act="more"]').click();
      await page.locator('#photoBarMenu').getByRole('button', { name: '정보', exact: true }).click();
      await expect(panel(page)).toBeVisible();
      await expect.poll(async () => Object.fromEntries(await rows(page))['출처']).toBe('원드라이브 · 구글 드라이브');
      await expect(panel(page).locator('[data-strip-word]')).toHaveCount(2);
      await expect(panel(page).locator('[data-strip-word]')).toHaveText([/가짜개/, /가짜바다/]);
      // [삭제] 단추 설명에 '원드라이브 것만 삭제해요 · 같은 사진이 구글 드라이브에 남아요'.
      await expect(viewer(page).locator('.diary-viewer-actions [data-od-delete]')).toHaveAttribute('title', new RegExp(REMAIN));
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await expect(viewer(page)).toBeHidden();
      // 다른 사진(G4)의 정보 칸은 한 곳뿐.
      await page.locator('#photosRoot [data-photos-list] [data-photos-id="gd:G4"]').click();
      await viewer(page).locator('.diary-viewer-actions [data-strip-act="more"]').click();
      await page.locator('#photoBarMenu').getByRole('button', { name: '정보', exact: true }).click();
      await expect.poll(async () => Object.fromEntries(await rows(page))['출처']).toBe('구글 드라이브');
      await expect(viewer(page).locator('.diary-viewer-actions [data-od-delete]')).not.toHaveAttribute('title', /남아요/);
      expect(state.errors).toEqual([]);
    });

    test('숨은 구글 드라이브 사본의 설명 색인으로 찾아도 보이는 원드라이브 칸이 걸림', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page, width);
      await expect.poll(() => ids(page)).toEqual(['gd:G1', 'O1', 'gd:G4', 'O2']);
      const box = await screenFind(page);
      await box.fill('가짜바닷가');
      await expect.poll(() => state.gd.filter(b => b.action === 'content-find').map(b => b.q)).toContain('가짜바닷가');
      await expect.poll(() => ids(page)).toEqual(['O1']);
      await expect(page.locator('#photosRoot [data-photos-id="O1"] [data-photos-content-mark]')).toHaveText('설명');
      expect(state.errors).toEqual([]);
    });
  });
}

test.describe('PC 1280 지우기', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test('원드라이브 칸 지우기 → 알림에 어느 곳 것을 지웠고 어디에 남는지', async ({ page }) => {
    const state = await fixture(page);
    await openPhotos(page, 1280);
    await expect.poll(() => ids(page)).toEqual(['gd:G1', 'O1', 'gd:G4', 'O2']);
    await page.locator('#photosRoot [data-photos-id="O1"]').click({ button: 'right' });
    await page.locator('#photosPhotoMenu').getByRole('button', { name: '삭제' }).click();
    await expect(page.locator('.kptu-notice')).toContainText(`1장을 휴지통으로 옮겼어요 · ${REMAIN}`);
    // 다른 사진(O2) 지우기에는 그 한 줄이 없다.
    await page.locator('.kptu-notice').getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => ids(page)).toContain('O1');
    await page.locator('#photosRoot [data-photos-id="O2"]').click({ button: 'right' });
    await page.locator('#photosPhotoMenu').getByRole('button', { name: '삭제' }).click();
    await expect(page.locator('.kptu-notice')).toContainText('1장을 휴지통으로 옮겼어요');
    await expect(page.locator('.kptu-notice')).not.toContainText('남아요');
    expect(state.errors).toEqual([]);
  });
});

// PHO2(요청 3652번 ①, 검증 의견): 폰에서 사진을 지우는 주된 길은 크게 보기 [삭제]다. 그 알림에도 어느 곳 것을 지웠고 어디에 남는지 한 줄.
// (전에는 '휴지통으로 옮겼어요'뿐이고 그 한 줄은 단추 설명 — 폰에서는 안 보임 — 에만 있었다.)
for (const [label, width, height] of [['폰 412', 412, 915], ['PC 1280', 1280, 900]]) {
  test.describe(`${label} 크게 보기 지우기`, () => {
    test.use({ viewport: { width, height } });
    test('크게 보기 [삭제] 알림에 지우기 대상·남는 곳 한 줄 · 다른 사진은 없음', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page, width);
      await expect.poll(() => ids(page)).toEqual(['gd:G1', 'O1', 'gd:G4', 'O2']);
      const noteText = viewer(page).locator('[data-diary-viewer-note-text]');
      await page.locator('#photosRoot [data-photos-list] [data-photos-id="O1"]').click();
      await expect(viewer(page)).toBeVisible();
      await viewer(page).locator('.diary-viewer-actions [data-od-delete]').click();
      await expect(noteText).toHaveText(`휴지통으로 옮겼어요 · ${REMAIN}`);
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await expect(viewer(page)).toBeHidden();
      await page.locator('#photosRoot [data-photos-list] [data-photos-id="O2"]').click();
      await expect(viewer(page)).toBeVisible();
      await viewer(page).locator('.diary-viewer-actions [data-od-delete]').click();
      await expect(noteText).toHaveText('휴지통으로 옮겼어요');
      expect(state.errors).toEqual([]);
    });
  });
}

// STAB122(merge 줄 간헐 실패 원인): 크게 보기를 닫으면 되돌리기를 기다리던 지우기를 그때 보낸다. 그 실패가 늦게 와서
// 그 사이 다른 사진(O2)으로 연 크게 보기가 있으면, 전에는 그 화면이 되돌아온 사진(O1)으로 건너뛰어 다음 [삭제]가 O1을 지웠다.
// 실패 답을 O2를 연 뒤로 붙잡아 두고 풀어, 새 크게 보기가 보던 사진에 머무는지 본다.
test.describe('폰 412 크게 보기 지우기 늦은 실패', () => {
  test.use({ viewport: { width: 412, height: 915 } });
  test('닫으며 보낸 지우기가 늦게 실패해도 새로 연 크게 보기는 보던 사진에 머문다', async ({ page }) => {
    const state = await fixture(page);
    let release = null, asked = 0;
    const held = new Promise(r => { release = r; });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      if (r.request().postDataJSON().action !== 'photo-delete') return r.fallback();
      asked++;
      await held;
      return r.fulfill({ status: 503, json: { error: 'onedrive_unavailable' } });
    });
    await openPhotos(page, 412);
    await expect.poll(() => ids(page)).toEqual(['gd:G1', 'O1', 'gd:G4', 'O2']);
    const noteText = viewer(page).locator('[data-diary-viewer-note-text]');
    await page.locator('#photosRoot [data-photos-list] [data-photos-id="O1"]').click();
    await expect(viewer(page)).toBeVisible();
    await viewer(page).locator('.diary-viewer-actions [data-od-delete]').click();
    await expect(noteText).toHaveText(`휴지통으로 옮겼어요 · ${REMAIN}`);
    await viewer(page).locator('[data-diary-viewer-close]').click();
    await expect(viewer(page)).toBeHidden();
    await expect.poll(() => asked).toBe(1);
    await page.locator('#photosRoot [data-photos-list] [data-photos-id="O2"]').click();
    await expect(viewer(page)).toBeVisible();
    release();
    await expect.poll(() => ids(page)).toEqual(['gd:G1', 'O1', 'gd:G4', 'O2']);
    await viewer(page).locator('.diary-viewer-actions [data-od-delete]').click();
    await expect(noteText).toHaveText('휴지통으로 옮겼어요');
    expect(state.errors).toEqual([]);
  });
});
