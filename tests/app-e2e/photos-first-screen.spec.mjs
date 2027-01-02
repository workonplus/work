import { test, expect } from '@playwright/test';
import { navClick } from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// 사진 첫 화면과 기기 보관본(요청 5623번). 지어낸 서버에 늦는 시간을 넣어 첫 화면 사진이 뜰 때까지의 차례를 본다(네트워크 없음).
// - 사진을 본 적 있는 기기(작은 그림 사본이 있음)에서는 연결 확인(status)과 목록(library)이 함께 나간다. 사본이 없으면 확인 답을 기다린 뒤 묻는다.
// - 한 번 본 사진은 다시 열면 주소를 묻지 않고(photo-urls 0) 그림도 다시 받지 않는다. 옛 보관 통(한 통)에 든 것도 그대로 쓴다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const MS = { status: 500, library: 600, urls: 800, image: 50 };
const pad = (n, w = 3) => String(n).padStart(w, '0');
const MEDIA = Array.from({ length: 240 }, (_, i) => {
  const day = `2026-10-${pad(30 - Math.floor(i / 30), 2)}`, m = 180 + (30 - (i % 30)) * 5;
  return { id: 'P' + pad(i), name: 'p.jpg', day, taken_at: `${day}T${pad(Math.floor(m / 60), 2)}:${pad(m % 60, 2)}:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null };
});
const wait = ms => new Promise(done => setTimeout(done, ms));
async function fixture(page, { connected = true } = {}) {
  const f = { log: [], bytes: 0, images: 0 }, t = () => Date.now();
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await openHome(page); await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === CDN, async r => { f.images++; await wait(MS.image); await r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }); });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON(), row = { action: body.action, at: t(), n: body.ids?.length || 0, ids: body.ids || [], done: 0 }; f.log.push(row);
    const send = async (json, ms, status = 200) => { await wait(ms); row.done = t(); const text = JSON.stringify(json); f.bytes += text.length; await r.fulfill({ status, contentType: 'application/json', body: text }); };
    if (body.action === 'status') return send({ configured: true, connected, folder: connected ? { name: '카메라' } : null, whole: true, can_delete: true }, MS.status);
    if (!connected) return send({ error: 'onedrive_not_connected' }, 50, 424);
    if (body.action === 'sync') return send({ more: false, indexing: false, changed: 0 }, 50);
    if (body.action === 'months') return send({ months: { '2026-10': MEDIA.length }, total: MEDIA.length }, 200);
    if (body.action === 'photo-urls') return send({ urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} }, MS.urls);
    if (body.action === 'library') { const list = MEDIA.filter(m => !body.cursor || m.taken_at < body.cursor.t), items = list.slice(0, body.limit); return send({ items, next_cursor: list.length > items.length ? { t: items.at(-1).taken_at, id: items.at(-1).id } : null, indexing: false }, MS.library); }
    return send({ error: 'action_invalid' }, 0, 400);
  });
  return f;
}
async function openPhotos(page, width) {
  if (width <= 760) { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); }
  else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}
const now = page => page.evaluate(() => performance.now());
// 첫 줄·보이는 칸이 모두 그림이 된 때까지(밀리초).
const shownAt = (page, from) => page.evaluate(from => new Promise(done => {
  let row = 0;
  const look = () => {
    const cells = [...document.querySelectorAll('#photosRoot [data-photos-list] [data-photos-open]')].map(b => ({ r: b.getBoundingClientRect(), ok: b.querySelector('.diary-photo')?.dataset.imgState === 'shown' })).filter(c => c.r.width && c.r.bottom > 0 && c.r.top < innerHeight);
    const top = Math.min(...cells.map(c => c.r.top)), first = cells.filter(c => Math.abs(c.r.top - top) < 3);
    if (!row && first.length && first.every(c => c.ok)) row = Math.round(performance.now() - from);
    if (cells.length && cells.every(c => c.ok)) return done({ row, screen: Math.round(performance.now() - from), cells: cells.length });
    requestAnimationFrame(look);
  };
  look();
}), from);

for (const width of [412, 1280]) test(`사진 첫 화면: 연결 확인과 목록을 함께 묻고, 다시 열면 주소를 묻지 않는다 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const f = await fixture(page);
  await page.evaluate(async () => { const { ownerScope } = await import('/app/diary-data.js'); await import('/app/od-thumb-cache.js'); await ODThumbCache.create().put(ownerScope(window.KPTURuntime), 'seen', 'small', '2026-01', new Blob([new Uint8Array(9)], { type: 'image/jpeg' })); });
  const from = await now(page);
  await openPhotos(page, width);
  const first = await shownAt(page, from), status = f.log.find(x => x.action === 'status'), list = f.log.find(x => x.action === 'library');
  const urls = f.log.filter(x => x.action === 'photo-urls');
  console.log(`[first-screen ${width}]`, JSON.stringify({ ...first, urls: urls.map(x => x.n), images: f.images, bytes: f.bytes }));
  expect(list.at, '목록은 연결 확인 답을 기다리지 않는다').toBeLessThan(status.done);
  expect(f.log.filter(x => x.action === 'library' && x.at < urls[0].at)).toHaveLength(1);
  // 물은 사진이 모두 이 기기에 보관될 때까지.
  const asked = new Set(urls.flatMap(x => x.ids)).size;
  await expect.poll(() => page.evaluate(async () => (await import('/app/diary-onedrive.js')).odKeepCount())).toBe(asked + 1);
  f.log.length = 0; f.bytes = 0; f.images = 0;
  await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/); // 보던 사진 화면이 그대로 열린다
  const again = await now(page);
  const second = await shownAt(page, again);
  console.log(`[again ${width}]`, JSON.stringify({ ...second, images: f.images, bytes: f.bytes, log: f.log.map(x => x.action) }));
  expect(f.log.filter(x => x.action === 'photo-urls')).toEqual([]); expect(f.images).toBe(0);
});

test('사진 첫 화면: 연결 전이면 연결 안내가 그대로 보인다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const f = await fixture(page, { connected: false });
  await openPhotos(page, 1280);
  await expect(page.locator('#photosRoot')).toContainText('원드라이브 연결');
  expect(f.log.some(x => ['library', 'photo-urls'].includes(x.action))).toBe(false);
});

test('옛 보관 통에 든 그림은 달 통으로 옮겨 그대로 쓴다(진짜 브라우저 저장소)', async ({ page }) => {
  await openHome(page);
  const got = await page.evaluate(async () => {
    await import('/app/od-thumb-cache.js');
    const s = ODThumbCache.create(), cs = globalThis['cac' + 'hes'], old = await cs.open(ODThumbCache.NAME), pic = () => new Blob([new Uint8Array(900)], { type: 'image/jpeg' });
    for (let i = 0; i < 300; i++) await old.put(s.keyOf('u:w', 'small', `2026-0${1 + i % 9}`, 'P' + i), new Response(pic(), { headers: { 'X-OD-Bytes': '900', 'X-OD-At': '1000' } }));
    const before = (await s.get('u:w', 'P5', 'small', '2026-06'))?.size; await s.prune('u:w');
    return { before, names: (await cs.keys()).filter(n => n.startsWith(ODThumbCache.NAME)).sort(), count: await s.count('u:w'), after: (await s.get('u:w', 'P5', 'small', '2026-06'))?.size };
  });
  expect(got).toMatchObject({ before: 900, count: 300, after: 900 }); expect(got.names).toEqual(Array.from({ length: 9 }, (_, i) => `od-thumb-v1/2026-0${i + 1}`));
});
