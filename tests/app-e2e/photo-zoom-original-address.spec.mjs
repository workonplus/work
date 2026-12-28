import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { deflateSync } from 'node:zlib';
import { openHome } from './helpers/home-entry.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { web2Csp } from '../../cloudflare/web2-csp.mjs';
// 사진 확대 원본이 안 겹치던 고장: 원드라이브 원본 주소가 /content의 302 길에서 오면 '내려받기용' 답(Content-Disposition: attachment,
// application/octet-stream)이다. 그 주소로도 <img> 원본이 겹쳐 보이는지, 화면 정책(CSP img-src)과 호스트가 막지 않는지 본다. 지어낸 서버·단색 그림만.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const FILES = 'https://my.microsoftpersonalcontent.com';
const CSP = web2Csp(`${appOrigin}/__csp-report-test`);

function png(w, h, rgb) {
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), s = Buffer.alloc(4); n.writeUInt32BE(data.length); s.writeUInt32BE(crc(body)); return Buffer.concat([n, body, s]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(w).fill(Buffer.from(rgb)))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
const PIC = { small: png(48, 36, [0, 160, 0]), large: png(160, 120, [0, 0, 200]), orig: png(800, 600, [200, 0, 0]) };
const N = 8;
const MEDIA = Array.from({ length: N }, (_, i) => ({ id: 'P00' + i, name: 'p.jpg', day: '2026-10-05', taken_at: `2026-10-05T${String(20 - i).padStart(2, '0')}:00:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null }));

async function fixture(page, width, { holdLarge = false } = {}) {
  const state = { asked: [], served: [], docs: 0, blocked: [], errors: [], release: () => {} };
  const gate = new Promise(resolve => { state.release = resolve; });
  page.on('pageerror', e => state.errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  await page.exposeFunction('__cspHit', v => { state.blocked.push(v); });
  await page.addInitScript(() => {
    window.KPTUOdWarm = { run: () => null };
    addEventListener('securitypolicyviolation', e => { if (/^img-src/.test(e.effectiveDirective || e.violatedDirective)) window.__cspHit?.(e.blockedURI); }, true);
  });
  await openHome(page, { beforeLoad: async () => {
    await installViewPrefsServer(page, { photo_hint: 3 });
    // 운영과 같은 화면 정책(보고 방식)을 붙인다. img-src에 걸리면 state.blocked에 남는다.
    await page.route(u => u.origin === appOrigin && ['/app/', '/app/index.html'].includes(u.pathname), async r => {
      const response = await r.fetch(); state.docs++;
      await r.fulfill({ response, headers: { ...response.headers(), 'content-security-policy-report-only': CSP } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === FILES, async r => {
      const [, size, id] = new URL(r.request().url()).pathname.split('/');
      if (size === 'large' && holdLarge) await gate;
      state.served.push(size + ':' + id);
      const original = size === 'orig';
      await r.fulfill({ status: 200, contentType: original ? 'application/octet-stream' : 'image/png', body: PIC[size],
        headers: { 'access-control-allow-origin': '*', ...(original ? { 'content-disposition': 'attachment; filename="p.jpg"' } : {}) } }).catch(() => {});
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const b = r.request().postDataJSON();
      if (b.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
      if (b.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (b.action === 'media-url') { state.asked.push(b.id); return r.fulfill({ json: { url: `${FILES}/orig/${b.id}?tempauth=synthetic`, kind: 'photo', name: 'p.jpg', expires_in: 3000 } }); }
      if (b.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(b.ids.map(id => [id, `${FILES}/${b.size}/${id}`])), failed: {} } });
      if (b.action === 'library') return r.fulfill({ json: { items: b.cursor ? [] : MEDIA, next_cursor: null, indexing: false } });
      if (b.action === 'months') return r.fulfill({ json: { months: { '2026-10': N }, total: N } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
  } });
  if (width <= 760) {
    await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click();
    await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click();
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosRoot [data-photos-open="2"] .diary-photo')).toHaveAttribute('data-img-state', 'shown', { timeout: 15000 });
  await page.locator('#photosRoot [data-photos-open="2"]').click();
  await expect(page.locator('[data-diary-viewer]')).toBeVisible();
  return state;
}
const photo = page => page.locator('[data-diary-viewer] .diary-slide').nth(2).locator('.diary-photo');
async function middle(page) {
  const b = await page.locator('[data-diary-viewer-strip]').boundingBox();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
}
// 화면 가운데에 실제로 그려진 색(r·g·b 중 가장 센 것): 작은 그림 g, 큰 그림 b, 원본 r.
async function painted(page) {
  const { x, y } = await middle(page);
  const shot = (await page.screenshot({ clip: { x, y, width: 4, height: 4 } })).toString('base64');
  return page.evaluate(async data => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas').getContext('2d'); c.drawImage(img, 0, 0);
    const [r, g, b] = c.getImageData(1, 1, 1, 1).data; return r > g && r > b ? 'orig' : g > b ? 'small' : 'large';
  }, shot);
}
async function zoomIn(page) { const { x, y } = await middle(page); await page.mouse.dblclick(x, y); await expect(page.locator('[data-diary-viewer]')).toHaveAttribute('data-strip-zoom', ''); }

for (const width of [412, 1280]) {
  test(`${width}px: 내려받기용으로 오는 원본 주소도 확대하면 그림으로 겹쳐 선명해지고 화면 정책에 걸리지 않는다`, async ({ page }) => {
    const f = await fixture(page, width);
    await expect(photo(page)).toHaveAttribute('data-img-state', 'shown');
    await expect.poll(() => painted(page)).toBe('large');
    expect(f.asked).toEqual([]);
    await zoomIn(page);
    const original = photo(page).locator('img.diary-viewer-hires');
    await expect(original).toHaveCount(1);
    expect(await original.evaluate(el => [el.naturalWidth, el.naturalHeight])).toEqual([800, 600]);
    await expect.poll(() => painted(page)).toBe('orig');
    expect(f.asked).toEqual(['P002']);
    expect(f.docs).toBeGreaterThan(0);
    expect(f.blocked).toEqual([]);
    expect(f.errors).toEqual([]);
  });
}

test('큰 그림이 늦어 작은 그림이 늘어난 채여도 확대하면 원본이 겹치고, 큰 그림이 오면 바뀐다', async ({ page }) => {
  const f = await fixture(page, 1280, { holdLarge: true });
  try {
    await expect(photo(page)).toHaveAttribute('data-img-preview', 'shown');
    await expect.poll(() => painted(page)).toBe('small');
    await zoomIn(page);
    await expect.poll(() => painted(page)).toBe('orig');
  } finally { f.release(); }
  await expect(photo(page)).toHaveAttribute('data-img-state', 'shown');
  await expect(photo(page).locator('img.img-slot-preview')).toHaveCount(0);
  expect(f.errors).toEqual([]);
});
