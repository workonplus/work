import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// PHOTO-전체화면확대(요청함 10/31 19:23): 사진 크게 보기 안 확대·축소. 지어낸 서버(네트워크 없음, 사진은 1×1 그림)로 본다.
// 폰 412(터치): 두 손가락 벌리기 = 확대, 확대 중 한 손가락 끌기 = 사진 안 움직이기(넘기기 없음), 두 번 톡 = 확대 ↔ 원래 크기,
//   원래 크기에서 좌우 넘기기 그대로, 다음 사진으로 넘기면 원래 크기. 확대하면 원본 해상도(원드라이브 받기 주소)를 한 번 받아 겹친다.
// PC 1280: 휠 = 확대·축소, 확대 중 끌기, 더블클릭 = 확대 ↔ 원래 크기.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const N = 24;
const pad = (n, w = 3) => String(n).padStart(w, '0');
const MEDIA = Array.from({ length: N }, (_, i) => {
  const day = `2026-10-${pad(30 - Math.floor(i / 12), 2)}`;
  return { id: 'P' + pad(i), name: 'p.jpg', day, taken_at: `${day}T${pad(3 + (12 - (i % 12)), 2)}:00:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null };
});

async function fixture(page, width, { stall = false } = {}) {
  const state = { media: [], originals: [], errors: [], held: [], bytes: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  const routes = async () => {
    state.prefs = await installViewPrefsServer(page, { photo_hint: 3 });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === CDN, async r => {
      const [, size, file] = new URL(r.request().url()).pathname.split('/');
      if (size === 'orig') state.originals.push(file.replace(/\.png$/, ''));
      if (stall && size === 'large') { state.held.push(r); return undefined; } // 답 없이 멈춘 큰 그림
      return r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      if (body.action === 'photo') state.bytes.push(`${body.size}:${body.id}`);
      if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'media-url') { state.media.push({ id: body.id, purpose: body.purpose }); return r.fulfill({ json: { url: `${CDN}/orig/${body.id}.png`, kind: 'photo', name: 'p.jpg', expires_in: 3000 } }); }
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} } });
      if (body.action === 'photos') {
        const days = {};
        if (body.month === '2026-10') for (const m of [...MEDIA].reverse()) (days[m.day] ||= []).push({ id: m.id, name: m.name, taken_at: m.taken_at, approx: false });
        return r.fulfill({ json: { days, truncated: false } });
      }
      if (body.action === 'library') {
        const c = body.cursor;
        const list = MEDIA.filter(m => !c || m.taken_at < c.t || (m.taken_at === c.t && m.id < c.id));
        const items = list.slice(0, body.limit), more = list.length > body.limit;
        return r.fulfill({ json: { items, next_cursor: more ? { t: items.at(-1).taken_at, id: items.at(-1).id } : null, indexing: false } });
      }
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': N }, total: N } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
  };
  await openHome(page, { beforeLoad: routes });
  return state;
}
async function openPhotos(page, width) {
  if (width <= 760) {
    // S68-37: 저장된 메뉴 순서가 없는 계정은 [사진]이 기본 하단바 칸, 순서를 저장한 계정은 [메뉴] 창 칸이다.
    { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
  await expect(page.locator('#photosRoot [data-photos-open="5"] .diary-photo')).toHaveAttribute('data-img-state', 'shown', { timeout: 15000 });
}
const viewer = page => page.locator('[data-diary-viewer]');
const count = page => viewer(page).locator('[data-diary-viewer-count]');
const photo = (page, i) => viewer(page).locator('.diary-slide').nth(i).locator('.diary-photo');
const transformOf = loc => loc.evaluate(el => el.style.transform);
const scaleOf = async loc => Number((/scale\(([\d.]+)\)/.exec(await transformOf(loc)) || [0, 1])[1]);
async function openViewer(page, i = 5) {
  await page.locator(`#photosRoot [data-photos-open="${i}"]`).click();
  await expect(viewer(page)).toBeVisible();
  await expect(count(page)).toHaveText(`${i + 1} / ${N}`);
  await expect(photo(page, i)).toHaveAttribute('data-img-state', 'shown');
}
async function center(page) {
  const b = await page.locator('[data-diary-viewer-strip]').boundingBox();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
}

test.describe('폰 412 터치', () => {
  test.use({ hasTouch: true });
  test('두 손가락 확대·끌기·두 번 톡, 원래 크기에서만 좌우 넘기기, 넘기면 원래 크기', async ({ page }) => {
    const f = await fixture(page, 412);
    await openPhotos(page, 412);
    await openViewer(page, 5);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    const { x, y } = await center(page);
    const tap = async (px = x, py = y) => { await touch('touchStart', [{ x: px, y: py, id: 0 }]); await touch('touchEnd', []); };
    const doubleTap = async (px, py) => { await tap(px, py); await page.waitForTimeout(60); await tap(px, py); };
    // 한 손가락 가로 밀기(천천히 10걸음, 놓으면 가까운 장으로 붙는다).
    const swipeX = async dx => {
      await touch('touchStart', [{ x, y, id: 0 }]);
      for (let i = 1; i <= 10; i++) { await touch('touchMove', [{ x: Math.round(x + dx * i / 10), y, id: 0 }]); await page.waitForTimeout(16); }
      await touch('touchEnd', []);
    };

    // 두 손가락 벌리기 = 확대(사진 칸만 커지고 화면 전체는 그대로).
    await touch('touchStart', [{ x: x - 30, y, id: 0 }, { x: x + 30, y, id: 1 }]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: x - 30 - i * 12, y, id: 0 }, { x: x + 30 + i * 12, y, id: 1 }]);
    await touch('touchEnd', []);
    await expect(viewer(page)).toHaveAttribute('data-strip-zoom', '');
    expect(await scaleOf(photo(page, 5))).toBeGreaterThan(2);
    expect(await page.evaluate(() => window.visualViewport?.scale || 1)).toBe(1);
    // 확대하면 원본 해상도(원드라이브 받기 주소)를 한 번 받아 같은 칸 위에 겹친다.
    await expect.poll(() => f.media).toEqual([{ id: 'P005', purpose: 'download' }]);
    await expect(photo(page, 5).locator('img.diary-viewer-hires')).toHaveCount(1);
    expect(f.originals).toContain('P005');

    // 확대 중 한 손가락 끌기 = 사진 안 움직이기(다음 사진으로 넘어가지 않음).
    const before = await transformOf(photo(page, 5));
    await touch('touchStart', [{ x, y, id: 0 }]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: x - i * 25, y, id: 0 }]);
    await touch('touchEnd', []);
    expect(await transformOf(photo(page, 5))).not.toBe(before);
    await page.waitForTimeout(300);
    await expect(count(page)).toHaveText(`6 / ${N}`);

    // 두 번 톡 = 원래 크기, 다시 두 번 톡 = 2.5배.
    await doubleTap(x, y);
    await expect(viewer(page)).not.toHaveAttribute('data-strip-zoom', '');
    await expect.poll(() => transformOf(photo(page, 5))).toBe('');
    await doubleTap(x + 40, y);
    await expect(viewer(page)).toHaveAttribute('data-strip-zoom', '');
    expect(await scaleOf(photo(page, 5))).toBe(2.5);
    await doubleTap(x, y);
    await expect(viewer(page)).not.toHaveAttribute('data-strip-zoom', '');

    // 원래 크기: 좌우 넘기기 그대로(이 화면의 손동작 처리가 가로 밀기를 막지 않는다).
    await page.evaluate(() => { window.__blocked = 0; document.addEventListener('touchmove', e => { if (e.defaultPrevented) window.__blocked++; }); });
    await swipeX(-300);
    expect(await page.evaluate(() => window.__blocked)).toBe(0);
    await expect(count(page)).toHaveText(`7 / ${N}`);
    await expect(photo(page, 6)).toHaveAttribute('data-img-state', 'shown');
    // 붙는 움직임이 끝날 때까지(7번째 장 자리).
    await expect.poll(() => page.locator('[data-diary-viewer-strip]').evaluate(el => el.scrollLeft - 6 * el.clientWidth)).toBe(0);

    // 확대한 채로는 좌우 넘기기가 쉬고, 다음 사진으로 넘기면(→) 원래 크기로 돌아온다.
    await doubleTap(x, y);
    await expect(viewer(page)).toHaveAttribute('data-strip-zoom', '');
    const left = await page.locator('[data-diary-viewer-strip]').evaluate(el => el.scrollLeft);
    await swipeX(-300);
    await page.waitForTimeout(400);
    expect(await page.locator('[data-diary-viewer-strip]').evaluate(el => el.scrollLeft)).toBe(left);
    await expect(count(page)).toHaveText(`7 / ${N}`);
    await page.keyboard.press('ArrowRight');
    await expect(count(page)).toHaveText(`8 / ${N}`);
    await expect(viewer(page)).not.toHaveAttribute('data-strip-zoom', '');
    expect(await transformOf(photo(page, 6))).toBe('');
    expect(f.errors).toEqual([]);
  });
});

test('PC 1280: 휠 확대·축소, 확대 중 끌기, 더블클릭 확대 ↔ 원래 크기, 넘기면 원래 크기', async ({ page }) => {
  const f = await fixture(page, 1280);
  await openPhotos(page, 1280);
  await openViewer(page, 5);
  const { x, y } = await center(page);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -300);
  await expect(viewer(page)).toHaveAttribute('data-strip-zoom', '');
  const s1 = await scaleOf(photo(page, 5));
  expect(s1).toBeGreaterThan(1.2);
  await page.mouse.wheel(0, -200);
  await expect.poll(() => scaleOf(photo(page, 5))).toBeGreaterThan(s1);
  await expect.poll(() => f.media.map(m => m.id)).toEqual(['P005']);
  // 끌기 = 사진 안 움직이기.
  const before = await transformOf(photo(page, 5));
  await page.mouse.down(); await page.mouse.move(x - 120, y + 40, { steps: 6 }); await page.mouse.up();
  expect(await transformOf(photo(page, 5))).not.toBe(before);
  await expect(count(page)).toHaveText(`6 / ${N}`);
  // 아래로 굴리면 작아져 원래 크기까지.
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 300);
  await expect(viewer(page)).not.toHaveAttribute('data-strip-zoom', '');
  await expect.poll(() => transformOf(photo(page, 5))).toBe('');
  // 더블클릭 = 2.5배, 다시 더블클릭 = 원래 크기.
  await page.mouse.dblclick(x, y);
  await expect(viewer(page)).toHaveAttribute('data-strip-zoom', '');
  expect(await scaleOf(photo(page, 5))).toBe(2.5);
  await page.mouse.dblclick(x, y);
  await expect(viewer(page)).not.toHaveAttribute('data-strip-zoom', '');
  // 확대한 채 → 다음 사진: 원래 크기로.
  await page.mouse.dblclick(x, y);
  await expect(viewer(page)).toHaveAttribute('data-strip-zoom', '');
  await page.keyboard.press('ArrowRight');
  await expect(count(page)).toHaveText(`7 / ${N}`);
  await expect(viewer(page)).not.toHaveAttribute('data-strip-zoom', '');
  expect(await transformOf(photo(page, 5))).toBe('');
  expect(f.errors).toEqual([]);
});

// 큰 그림 주소가 답 없이 멈추면 작은 미리보기가 늘어난 채 남았다 → 20초(URL_SHOW_MS) 뒤 그 사진만 한 장씩 받는 길로, 늦게 온 답은 버린다.
test('크게 보기: 큰 그림 주소가 멈추면 한 장씩 받아 띄우고, 늦게 온 답은 덮지 않는다', async ({ page }) => {
  await page.clock.install();
  const f = await fixture(page, 1280, { stall: true });
  await openPhotos(page, 1280);
  await page.locator('#photosRoot [data-photos-open="5"]').click();
  const box = photo(page, 5), img = box.locator('img:not(.img-slot-preview)');
  await expect(img).toHaveAttribute('src', /\/large\/P005\.png$/);
  expect(f.bytes).not.toContain('large:P005');
  await page.clock.fastForward(21000);
  await expect(box).toHaveAttribute('data-state', 'retry');
  await page.clock.fastForward(4000);
  await expect(box).toHaveAttribute('data-img-state', 'shown');
  await expect(img).toHaveAttribute('src', /^blob:/);
  expect(f.bytes).toContain('large:P005');
  const src = await img.getAttribute('src');
  for (const r of f.held) await r.fulfill({ status: 200, contentType: 'image/png', body: PNG }).catch(() => {});
  await page.waitForTimeout(200);
  await expect(img).toHaveAttribute('src', src);
  expect(f.errors).toEqual([]);
});
