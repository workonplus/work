import { test, expect } from '@playwright/test';
import { openRowMenuOn, holdTouch } from './helpers/finger.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
// 사진 고르기(2026-12-27 사용자 요청): [전체 선택], 고르는 중 옆으로 밀어도 화면이 안 넘어감, 크게 보기 [폴더로 옮기기]가 늘 창을 연다. 지어낸 서버·지어낸 앱 다리.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.13';
const KEY = 'PhoneKeyForTest_0123456789';
const AB = 'DCIM/B/';
const PHONE = Array.from({ length: 150 }, (_, i) => ({ id: String(i + 1), name: `IMG_${i + 1}.jpg`, day: '2026-10-05', taken_at: new Date(Date.UTC(2026, 9, 5, 3) - i * 60000).toISOString(), size_bytes: 10 + i, folder: AB })).map(m => ({ ...m, approx: false, kind: 'photo', width: 10, height: 10, duration_ms: null, screenshot: false, uploaded_at: m.taken_at }));

async function fixture(page, initial, options = {}) {
  const state = { errors: [], hides: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await page.addInitScript(key => {
    const listeners = [];
    const prev = window.KPTUAppShell;
    window.KPTUAppShell = {
      postMessage(m) {
        if (m === 'photos:hello' || m === 'photos:ask') setTimeout(() => listeners.forEach(fn => fn({ data: `photos:state:{"access":"full","key":"${key}","trash":true,"hide":true,"ops":true}` })), 0);
        prev?.postMessage?.(m);
      },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); },
    };
  }, KEY);
  const prefs = await installViewPrefsServer(page, initial, {});
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
      const body = r.request().postDataJSON();
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: false } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    // 앱이 WebView 안에서 답하는 폰 사진: hide(끈 폴더 JSON 배열)에 든 폴더 사진은 뺀다(앱 0.4.1+와 같음).
    await page.route('**/__phone/**', async r => {
      const u = new URL(r.request().url());
      if (!u.pathname.includes(`/__phone/${KEY}/`)) return r.fulfill({ status: 404, body: '' });
      const hide = JSON.parse(u.searchParams.get('hide') || '[]');
      if (u.pathname.endsWith('/page')) {
        state.hides.push(hide);
        const folder = u.searchParams.get('folder');
        const list = PHONE.filter(m => (folder === null ? !hide.includes(m.folder) : m.folder === folder || m.folder === (options.alias || {})[folder]));
        const offset = Number(u.searchParams.get('offset') || 0), end = offset + 60;
        return r.fulfill({ json: { items: list.slice(offset, end).map(({ folder: _f, ...m }) => m), next: end < list.length ? end : null, total: list.length } });
      }
      if (u.pathname.endsWith('/folders')) { if (options.slow?.on) await options.slow.wait; return r.fulfill({ json: { folders: (options.folders || [
        { id: AB, name: 'B', count: PHONE.length, cover: PHONE[0] },
        { id: 'DCIM/Camera/', name: 'Camera', count: 0, cover: null },
      ]) } });
      }
      if (u.pathname.endsWith('/months')) return r.fulfill({ json: { months: { '2026-10': 3 } } });
      if (u.pathname.endsWith('/days')) return r.fulfill({ json: { days: {} } });
      if (u.pathname.includes('/thumb/')) return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      return r.fulfill({ status: 404, body: '' });
    });
  } });
  return { state, prefs };
}
async function openPhotos(page) {
  await clickView(page, 'photos');
  await expect(page.locator('#photosView')).toBeVisible();
}
const BASE = { photo_sources_phone: { onedrive: false, phone: true } };

const cells = page => page.locator('#photosRoot [data-photos-open]');
const count = page => page.locator('#photosRoot [data-photos-sel-count]');
async function openFolder(page) {
  await openPhotos(page);
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
  await page.evaluate(id => document.querySelector(`#photosRoot [data-photos-pf="${id}"]`), AB);
  await openRowMenuOn(page.locator(`#photosRoot [data-photos-pf="${AB}"]`), '[data-photos-pf-more]');
  await page.locator('#photosPhoneFolderMenu [data-pfm-enter]').click();
  await expect(cells(page).first()).toBeVisible();
}
const swipe = (page, dx) => page.evaluate(async dx => {
  const el = document.querySelectorAll('#photosRoot [data-photos-open]')[9], b = el.getBoundingClientRect(), y = b.y + b.height / 2, x = dx < 0 ? 330 : 60;
  const fire = (type, at) => { const t = new Touch({ identifier: 7, target: el, clientX: at, clientY: y }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
  fire('touchstart', x); for (let i = 1; i <= 10; i++) { await new Promise(requestAnimationFrame); fire('touchmove', x + dx * i / 10); } fire('touchend', x + dx);
  await new Promise(r => setTimeout(r, 500));
}, dx);

test.describe('사진 고르기 폰 390', () => {
  test.use({ viewport: { width: 390, height: 844 }, userAgent: ANDROID, hasTouch: true, isMobile: true });
  test('[전체 선택]은 아직 덜 받은 쪽까지 폴더 전부, 다시 누르면 모두 풀림 · 고르는 중 옆으로 밀어도 사진 화면 그대로', async ({ page }) => {
    const { state } = await fixture(page, BASE);
    await openFolder(page);
    await holdTouch(cells(page).first());
    await expect(count(page)).toHaveText('1개 선택됨');
    for (const dx of [240, -240]) { await swipe(page, dx); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('photos'); }
    const all = page.locator('#photosRoot [data-photos-sel-all]');
    await expect(all).toBeVisible(); await expect(all).toHaveAttribute('aria-checked', 'false');
    await all.click();
    await expect(count(page)).toHaveText('150개 선택됨'); await expect(all).toHaveAttribute('aria-checked', 'true');
    await all.click();
    await expect(count(page)).toHaveText('0개 선택됨'); await expect(all).toHaveAttribute('aria-checked', 'false');
    expect(state.errors).toEqual([]);
  });
  // 2027-01-01 사용자 결정: [파일]도 좌우로 밀어 옆 칸에 가지 않는다.
  test('고르는 중이 아니어도 옆으로 밀면 사진 화면 그대로', async ({ page }) => {
    await fixture(page, BASE); await openFolder(page);
    for (const dx of [240, -240]) { await swipe(page, dx); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('photos'); }
  });
  test('크게 보기 [폴더로 옮기기]: 폴더를 읽는 사이 메뉴 단추가 사라져도, 목록에 없는 한 장이어도 [옮길 곳] 창이 열린다', async ({ page }) => {
    const slow = { on: false }; slow.wait = new Promise(done => { slow.go = done; });
    const { state } = await fixture(page, BASE, { slow });
    await openFolder(page);
    await cells(page).first().click();
    const more = page.locator('[data-strip-act="more"]'); await expect(more).toBeVisible();
    await more.click();
    slow.on = true;
    await page.locator('button:visible', { hasText: '폴더로 옮기기…' }).last().click();
    await more.evaluate(el => el.replaceWith(el.cloneNode(true)));
    slow.go();
    await expect(page.locator('.fx-dest-tree')).toBeVisible();
    expect(state.errors).toEqual([]);
  });
});
