// PLANTFIND ②(요청 #4187): '이 식물 같은 사진' 물음 시험의 가짜 서버. 식물·기록·사진 올리기는 plants-server.mjs 그대로, 물음 표(app_plant_asks)와 원드라이브 사진만 더한다.
// 가짜 이름·1×1 그림만. 표 규칙은 운영과 같게: 읽기와 state 고치기만(넣기·지우기 거절).
import { expect } from '@playwright/test';
import { openHome } from './home-entry.mjs';
import { plantsServer, garden, plants, logs } from './plants-server.mjs';
import { U, artPng } from './wardrobe-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', CDN = 'https://od-thumb.example.test';
const g = n => [60 + (n * 37) % 90, 110 + (n * 23) % 80, 70 + (n * 11) % 50], pics = new Map(); // 사진마다 잎 색·자리가 조금씩 다른 가짜 그림
const art = n => { if (!pics.has(n)) pics.set(n, artPng([[0, 0, 100, 100, [226 - n % 5 * 6, 224, 214 + n % 3 * 8]], [48, 40, 4, 56, [90, 110, 80]], [20 + n % 4 * 4, 26, 28, 20, g(n)], [52, 14 + n % 5 * 5, 26, 20, g(n + 2)]])); return pics.get(n); };
const pad = n => String(n).padStart(2, '0');
// n번 사진: 하루에 두 장씩 거꾸로(1·2번 = 10월 1일, 3·4번 = 9월 30일 …).
export const shot = n => { const d = new Date(Date.UTC(2026, 9, 1 - Math.floor((n - 1) / 2), 3, n % 60)).toISOString(); return { id: `OD${pad(n)}`, name: `shot${pad(n)}.jpg`, day: d.slice(0, 10), taken_at: d, size_bytes: 100 + n, approx: false, kind: 'photo', screenshot: false, duration_ms: null, width: 60, height: 80, uploaded_at: d }; };
export const asksFor = (count, note = 201) => Array.from({ length: count }, (_, i) => ({ note_id: U(note), item_key: `OD${pad(i + 1)}`, score: Math.round((0.99 - i * 0.001) * 1000) / 1000, state: 'ask' }));

export async function plantAsks(page, { width = 412, height = 860, count = 5, asks = asksFor(count), shots = Array.from({ length: Math.max(count, 5) }, (_, i) => shot(i + 1)), noTable = false, folders = garden(), notes = plants(), rows = logs() } = {}) {
  const errors = [], q = { asks, shots, lib: 0, reads: 0, fail: new Set(), failPhoto: new Set() }; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  const srv = plantsServer(page, { folders, notes, rows });
  await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: async () => {
    await srv.install();
    const json = (r, data, status = 200) => r.fulfill({ status, json: data }), pic = (r, n) => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: art(n) });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_plant_asks', r => {
      const req = r.request(), p = new URL(req.url()).searchParams, id = (p.get('note_id') || '').slice(3);
      if (noTable) return json(r, { code: 'PGRST205', message: "Could not find the table 'public.app_plant_asks'" }, 404);
      if (req.method() === 'GET') { q.reads++; return json(r, q.asks.filter(a => a.note_id === id && a.state === 'ask').map(({ item_key, score }) => ({ item_key, score }))); }
      if (req.method() !== 'PATCH') return json(r, { code: '42501', message: 'permission denied' }, 403);
      const body = req.postDataJSON(), keys = p.get('item_key').slice(4, -1).split(',').map(x => x.replace(/"/g, ''));
      if (q.fail.delete(body.state)) return json(r, { message: 'x' }, 500);
      const hit = q.asks.filter(a => a.note_id === id && keys.includes(a.item_key)); for (const a of hit) a.state = body.state;
      return json(r, hit.map(a => ({ item_key: a.item_key })));
    });
    await page.route(u => u.origin === CDN, r => pic(r, Number(r.request().url().match(/OD(\d+)/)?.[1] || 0)));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
      const b = r.request().postDataJSON();
      if (b.action === 'status') return json(r, { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true });
      if (b.action === 'library') { q.lib++; const all = q.shots.filter(s => b.star_ids.includes(s.id)).sort((x, y) => y.taken_at.localeCompare(x.taken_at)); return json(r, { items: all, next_cursor: null, indexing: false }); }
      if (b.action === 'photo-urls') return json(r, { urls: Object.fromEntries(b.ids.filter(id => b.size !== 'large' || !q.failPhoto.has(id)).map(id => [id, `${CDN}/${b.size}/${id}.png`])), failed: {} });
      if (b.action === 'photo') return q.failPhoto.has(b.id) ? json(r, { error: 'x' }, 502) : pic(r, 1);
      return json(r, {});
    });
  } });
  const open = async (n = 201) => {
    await page.locator(`#plantsView [data-lw-open="${U(n)}"]`).click(); await expect(page.locator('#plantsView [data-lp-log] .lp-item, #plantsView [data-lp-log] [data-wait-empty]').first()).toBeVisible();
  };
  return { ...srv, q, errors, open, states: (note = 201) => Object.fromEntries(q.asks.filter(a => a.note_id === U(note)).map(a => [a.item_key, a.state])) };
}
export const line = page => page.locator('#plantsView [data-pa-open]');
export const sheet = page => page.locator('#plantAskSheet');
export const cells = page => sheet(page).locator('[data-pa-cell]');
export const cell = (page, n) => sheet(page).locator(`[data-pa-cell="OD${pad(n)}"]`);
export const notice = page => page.locator('.kptu-notice:visible');
