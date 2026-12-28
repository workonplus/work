import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { srcPick, pickSource } from './helpers/photo-head.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { holdCell } from './helpers/photo-hold.mjs';
// 요청 4249(사용자 결정 "일단 반응 빠릿 후 백그라운드 처리"): 사진 [삭제]
// - '폰 공간만 비우기 / 완전히 삭제' 고르기 창은 서버·폰 답을 기다리지 않고 바로 뜬다(원드라이브 짝 확인 읽기를 붙잡아 둔 가짜 서버로 확인).
// - [완전히 삭제]를 누르면 그 사진은 바로 목록(크게 보기)에서 빠지고 한 줄 알림, 실제 삭제(폰 휴지통·원드라이브 휴지통)는 뒤에서.
// - 뒤에서 실패하면(폰 확인 창 거절·원드라이브 실패) 그 사진은 제자리로 돌아오고 일상어 한 줄.
// 네트워크 없음(지어낸 서버·지어낸 앱), 사진은 1×1 그림.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.11';
const KEY = 'PhoneKeyForTest_0123456789';
const odRow = m => ({ approx: false, kind: 'photo', screenshot: false, duration_ms: null, uploaded_at: m.taken_at, ...m });
// O1 = 폰 1번의 원드라이브 사본(같은 이름·크기·시각), O3 = 폰 짝 없는 원드라이브 사진.
const OD = [
  odRow({ id: 'O1', name: 'IMG_1.jpg', day: '2026-10-31', taken_at: '2026-10-31T03:00:00.000Z', size_bytes: 10 }),
  odRow({ id: 'O3', name: 'IMG_3.jpg', day: '2026-10-30', taken_at: '2026-10-30T03:00:00.000Z', size_bytes: 30 }),
];
const PHONE = [
  { id: '2', name: 'IMG_2.jpg', day: '2026-10-31', taken_at: '2026-10-31T04:00:00.000Z', size_bytes: 20, folder: 'DCIM/Camera/' },
  { id: '1', name: 'IMG_1.jpg', day: '2026-10-31', taken_at: '2026-10-31T03:00:00.000Z', size_bytes: 10, folder: 'DCIM/Camera/' },
].map(m => ({ ...m, approx: false, kind: 'photo', width: 10, height: 10, duration_ms: null, screenshot: false, uploaded_at: m.taken_at }));

// app = 폰 앱(지어낸 다리). 붙잡기 손잡이: state.hang(원드라이브 짝 확인 읽기), window.__trashMs·__refuse(폰 휴지통 답), state.deleteMs·deleteFail(원드라이브 휴지통 답).
async function fixture(page, { app = true } = {}) {
  const state = { errors: [], bodies: [], hang: false, deleteMs: 0, deleteFail: false };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  if (app) {
    await page.addInitScript(({ key }) => {
      const listeners = [];
      window.__photoSent = []; window.__trashed = []; window.__trashMs = 0; window.__refuse = false;
      const say = (data, ms = 0) => setTimeout(() => listeners.forEach(fn => fn({ data })), ms);
      window.KPTUAppShell = {
        postMessage(m) {
          m = String(m);
          window.__photoSent.push(m);
          if (m === 'photos:hello' || m === 'photos:ask') say(`photos:state:{"access":"full","key":"${key}","trash":true,"hide":true,"ops":true,"manage":false,"edit":true,"restore":true}`);
          else if (m.startsWith('photos:trash:')) {
            const ids = m.slice('photos:trash:'.length).split(',');
            if (window.__refuse) say('photos:trashed:{"ok":false,"count":0,"error":"refused"}', window.__trashMs);
            else setTimeout(() => { window.__trashed.push(...ids); say(`photos:trashed:{"ok":true,"count":${ids.length}}`); }, window.__trashMs);
          }
        },
        addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
      };
    }, { key: KEY });
  }
  await installViewPrefsServer(page, { photo_sources_phone: { onedrive: true, gdrive: false, phone: true }, photo_view: { filter: 'all', burst: false } });
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      state.bodies.push(body);
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} } });
      if (body.action === 'library') {
        // 지우기 짝 확인 읽기(첫 자리 id '!')는 hang이면 답하지 않는다(풀릴 때까지 기다림).
        while (body.cursor?.id === '!' && state.hang) await new Promise(ok => setTimeout(ok, 100));
        return r.fulfill({ json: { items: OD, next_cursor: null, indexing: false } }).catch(() => {});
      }
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': OD.length }, total: OD.length } });
      if (body.action === 'days') return r.fulfill({ json: { days: {} } });
      if (body.action === 'trash-watch') return r.fulfill({ json: { gone: 0, checked: 0 } });
      if (body.action === 'kept-list') return r.fulfill({ json: { items: [] } });
      if (body.action === 'copy-check') return r.fulfill({ json: { ok: body.pairs.map(p => p.id), missing: [], unsure: [] } });
      if (body.action === 'trash-log') return r.fulfill({ json: { saved: body.pairs.length } });
      if (body.action === 'photo-delete') {
        if (state.deleteMs) await new Promise(ok => setTimeout(ok, state.deleteMs));
        return r.fulfill({ json: state.deleteFail ? { moved: [], failed: Object.fromEntries(body.ids.map(id => [id, 'locked'])) } : { moved: body.ids, failed: {} } }).catch(() => {});
      }
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    await page.route('**/__phone/**', async r => {
      const u = new URL(r.request().url());
      if (!u.pathname.includes(`/__phone/${KEY}/`)) return r.fulfill({ status: 404, body: '' });
      const gone = await page.evaluate(() => window.__trashed || []).catch(() => []);
      const list = PHONE.filter(p => !gone.includes(p.id));
      if (u.pathname.endsWith('/page')) return r.fulfill({ json: { items: list, next: null, total: list.length } });
      if (u.pathname.endsWith('/months')) return r.fulfill({ json: { months: { '2026-10': list.length } } });
      if (u.pathname.endsWith('/days')) return r.fulfill({ json: { days: {} } });
      if (u.pathname.endsWith('/folders')) return r.fulfill({ json: { folders: [] } });
      if (u.pathname.includes('/thumb/')) return r.fulfill({ status: 200, contentType: 'image/jpeg', body: PNG });
      return r.fulfill({ status: 404, body: '' });
    });
  } });
  return state;
}
async function openPhotos(page, width) {
  if (width <= 760) { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); }
  else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}
const root = page => page.locator('#photosRoot');
const ids = page => root(page).locator('[data-photos-list] [data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosId));
const cellOf = (page, id) => root(page).locator(`[data-photos-list] [data-photos-id="${id}"]`);
const choice = page => page.locator('.kptu-ask.kptu-ask-choice');
const notice = page => page.locator('#kptuNotice');
const sentTrash = page => page.evaluate(() => window.__photoSent.filter(m => m.startsWith('photos:trash:')));
const hold = (page, locator) => holdCell(page, locator);

test.describe('폰 앱 412', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });

  test('원드라이브 짝 확인이 답하지 않아도 고르기 창은 바로 뜨고, [완전히 삭제]는 바로 목록에서 빼고 뒤에서 지운다', async ({ page }, info) => {
    const state = await fixture(page);
    state.hang = true; // 원드라이브 짝 확인 읽기를 붙잡아 둔다(느린 서버)
    await openPhotos(page, 412);
    await expect.poll(() => ids(page)).toEqual(['ph:2', 'O1', 'O3']);
    // 원드라이브 칩을 끈 폰 사진 보기: 폰 1번의 원드라이브 짝은 화면이 모른다(읽어야 찾음).
    await pickSource(page, 'onedrive');
    await expect(srcPick(page)).not.toHaveAttribute('aria-label', /원드라이브/);
    await expect.poll(() => ids(page)).toEqual(['ph:2', 'ph:1']);
    await hold(page, cellOf(page, 'ph:1'));
    await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('1개 선택됨');
    const t = Date.now();
    await root(page).locator('[data-photos-act-delete]').click();
    await expect(choice(page)).toBeVisible({ timeout: 1500 });
    expect(Date.now() - t).toBeLessThan(1500);
    const picks = choice(page).locator('[data-ask-pick]');
    await expect(picks.nth(0)).toContainText('폰 공간만 비우기 · 1장');
    await expect(picks.nth(1)).toContainText('완전히 삭제 · 1장');
    await expect(choice(page).locator('.kptu-ask-foot')).toHaveText('원드라이브에 같은 사진이 없으면 기본으로 삭제하지 않아요');
    await page.screenshot({ path: info.outputPath('photo-delete-choice-412.png') });
    await picks.nth(1).click();
    // 누르자마자 목록에서 빠지고 한 줄. 폰 휴지통 요청은 아직(짝 확인이 붙잡혀 있음).
    await expect(cellOf(page, 'ph:1')).toHaveCount(0, { timeout: 1000 });
    await expect(notice(page)).toContainText('휴지통으로 옮기는 중');
    expect(await sentTrash(page)).toEqual([]);
    // 서버가 답하면 뒤에서: 짝 확인 → 서버 사본 확인 → 폰 휴지통 → 원드라이브 사본도 휴지통.
    state.hang = false;
    await expect.poll(() => sentTrash(page), { timeout: 20000 }).toEqual(['photos:trash:1']);
    await expect.poll(() => state.bodies.filter(b => b.action === 'photo-delete').flatMap(b => b.ids)).toEqual(['O1']);
    await expect(notice(page)).toContainText('1장을 삭제했어요');
    await expect.poll(() => ids(page)).toEqual(['ph:2']);
    expect(state.errors).toEqual([]);
  });

  test('[완전히 삭제] 폰 확인 창을 기다리는 동안 이미 목록에서 빠져 있고, 폰에서 거절하면 제자리로 + 한 줄', async ({ page }) => {
    const state = await fixture(page);
    await page.evaluate(() => { window.__trashMs = 1500; window.__refuse = true; });
    await openPhotos(page, 412);
    await expect.poll(() => ids(page)).toEqual(['ph:2', 'O1', 'O3']);
    // 섞은 목록의 O1은 폰 1번과 같은 사진(화면이 이미 앎) → 두 갈래 창이 바로.
    await hold(page, cellOf(page, 'O1'));
    await root(page).locator('[data-photos-act-delete]').click();
    await expect(choice(page)).toBeVisible({ timeout: 1000 });
    await expect(choice(page).locator('[data-ask-pick]').nth(0)).toContainText('폰 공간만 비우기 · 1장');
    await choice(page).locator('[data-ask-pick]').nth(1).click();
    await expect(cellOf(page, 'O1')).toHaveCount(0, { timeout: 500 });
    await expect.poll(() => sentTrash(page)).toEqual(['photos:trash:1']);
    // 폰 확인 창에서 취소 → 아무것도 지우지 않고 제자리.
    await expect.poll(() => ids(page), { timeout: 5000 }).toEqual(['ph:2', 'O1', 'O3']);
    await expect(notice(page)).toContainText('폰에서 삭제하지 않았어요');
    expect(state.bodies.some(b => b.action === 'photo-delete')).toBe(false);
    expect(state.errors).toEqual([]);
  });

  test('원드라이브 휴지통이 실패하면 그 사진은 제자리로 + 한 줄', async ({ page }) => {
    const state = await fixture(page);
    state.deleteMs = 800; state.deleteFail = true;
    await openPhotos(page, 412);
    await expect.poll(() => ids(page)).toEqual(['ph:2', 'O1', 'O3']);
    await hold(page, cellOf(page, 'O1'));
    await root(page).locator('[data-photos-act-delete]').click();
    await choice(page).locator('[data-ask-pick]').nth(1).click();
    await expect(cellOf(page, 'O1')).toHaveCount(0, { timeout: 500 });
    await expect(notice(page)).toContainText('1장은 원드라이브에서 삭제하지 못했어요', { timeout: 5000 });
    await expect.poll(() => ids(page)).toEqual(['ph:2', 'O1', 'O3']);
    expect(state.errors).toEqual([]);
  });

  test('크게 보기 [삭제]: 창은 바로, [완전히 삭제]는 바로 다음 사진으로(폰 확인 창 답 전에)', async ({ page }, info) => {
    const state = await fixture(page);
    await page.evaluate(() => { window.__trashMs = 1500; });
    await openPhotos(page, 412);
    await expect.poll(() => ids(page)).toEqual(['ph:2', 'O1', 'O3']);
    await cellOf(page, 'O1').click();
    const viewer = page.locator('[data-diary-viewer]');
    await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('2 / 3');
    await viewer.locator('[data-od-delete]').click();
    await expect(choice(page)).toBeVisible({ timeout: 1000 });
    await page.screenshot({ path: info.outputPath('photo-viewer-delete-choice-412.png') });
    await choice(page).locator('[data-ask-pick]').nth(1).click();
    await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText(/\/ 2$/, { timeout: 500 });
    expect(state.bodies.some(b => b.action === 'photo-delete')).toBe(false);
    await expect.poll(() => state.bodies.filter(b => b.action === 'photo-delete').flatMap(b => b.ids), { timeout: 5000 }).toEqual(['O1']);
    expect(state.errors).toEqual([]);
  });
});

test.describe('PC 1280', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test('원드라이브 사진 [삭제]: 창 없이 바로 빠지고, 휴지통 요청이 실패하면 제자리로 + 한 줄', async ({ page }, info) => {
    const state = await fixture(page, { app: false });
    state.deleteFail = true;
    await openPhotos(page, 1280);
    await expect.poll(() => ids(page)).toEqual(['O1', 'O3']);
    await hold(page, cellOf(page, 'O3'));
    await root(page).locator('[data-photos-act-delete]').click();
    await expect(cellOf(page, 'O3')).toHaveCount(0, { timeout: 500 });
    await expect(choice(page)).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('photo-delete-1280.png') });
    // 되돌리기 시간(5초) 뒤 실제로 보내고, 실패하면 제자리.
    await expect(notice(page)).toContainText('삭제하지 못했어요', { timeout: 10000 });
    await expect.poll(() => ids(page)).toEqual(['O1', 'O3']);
    expect(state.errors).toEqual([]);
  });
});
