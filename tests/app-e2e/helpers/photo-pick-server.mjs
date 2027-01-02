// 사진 고르기 창(photo-pick.js) 시험의 지어낸 서버·지어낸 폰 앱: 폰 사진(앱 다리 + __phone 가로채기), 원드라이브 목록, 일기 기록과 올리기.
// 모두 가짜 자료이고 그림은 무늬 JPEG 한 장이다. 네트워크로 나가지 않는다.
import { expect } from '@playwright/test';
import { viewReady } from './view-ready.mjs';
import { openHome } from './home-entry.mjs';
import { installViewPrefsServer } from './view-prefs-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', CDN = 'https://od-thumb.example.test', KEY = 'PhoneKeyForTest_0123456789';
export const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.3.9';
export const DAY = '2026-10-06';
const SVG = n => `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 90 90"><rect width="90" height="90" fill="hsl(${n * 47 % 360},30%,72%)"/><circle cx="${20 + n * 13 % 50}" cy="22" r="9" fill="#fff6d8"/><path d="M0 62L28 38L52 56L72 42L90 58V90H0Z" fill="hsl(${n * 47 % 360 + 110},22%,48%)"/></svg>`;
const dayBack = n => new Date(Date.parse(DAY) - n * 864e5).toISOString().slice(0, 10);
const shot = (id, day, minute, more = {}) => ({ id: String(id), name: `IMG_${id}.jpg`, day, taken_at: new Date(Date.parse(day + 'T00:00:00+09:00') + minute * 60000).toISOString(), size_bytes: 1000 + Number(String(id).replace(/\D/g, '')), approx: false, kind: 'photo', width: 320, height: 320, duration_ms: null, screenshot: false, ...more });
// 폰: 그날 today장(기본 11) + 동영상 1, 그 앞 지난날 하루 5장씩 past일. 지난날 끝 장은 스크린샷.
export function phoneShots({ today = 11, past = 60 } = {}) {
  const out = []; let id = 1;
  for (let i = 0; i < today; i++) out.push(shot(id++, DAY, 900 - i * 10));
  if (today) out.push(shot(id++, DAY, 700, { kind: 'video', name: 'VID_1.mp4', duration_ms: 4000 }));
  for (let d = 1; d <= past; d++) for (let i = 0; i < 5; i++) out.push(shot(id++, dayBack(d), 900 - i * 10, { screenshot: i === 4 }));
  return out;
}
// 원드라이브: 그날 2장(하나는 폰 IMG_1과 같은 사진) + 지난날 둘.
export const OD_SHOTS = [shot('1', DAY, 900, { id: 'O1' }), shot('901', DAY, 875, { id: 'O2', name: 'od_a.jpg' }), shot('902', dayBack(1), 888, { id: 'O3', name: 'od_b.jpg' }), shot('903', dayBack(40), 888, { id: 'O4', name: 'od_c.jpg' })];
const newest = (a, b) => b.taken_at.localeCompare(a.taken_at) || (a.id < b.id ? 1 : -1);

// opts: app(폰 앱), phone·od(사진 목록), connected(원드라이브 연결), sources(view_prefs 가져올 곳), access, rows(일기 행), stars, hold: {od: Promise, phone: Promise}(그 출처 답을 붙듦),
//       fail: {od·phone: 횟수}, blob(요청) → false면 큰 그림을 못 받음, features
export async function openDiaryWithPhotos(page, { app = true, phone = phoneShots(), od = OD_SHOTS, connected = true, sources = { onedrive: true, gdrive: false, phone: true }, access = 'full', rows = [], stars = [], hold = {}, fail = {}, blob = () => true, features = undefined } = {}) {
  const state = { errors: [], uploads: [], writes: [], reads: [], rows, access };
  page.on('pageerror', e => state.errors.push(e.message));
  if (app) await page.addInitScript(({ key, first }) => {
    const listeners = []; window.__access = first;
    window.__sayPhone = () => listeners.forEach(fn => fn({ data: `photos:state:${JSON.stringify({ access: window.__access, key: window.__access === 'none' ? '' : key, trash: true })}` }));
    const prev = window.KPTUAppShell;
    window.KPTUAppShell = {
      postMessage(m) { if (m === 'photos:ask') window.__access = 'full'; if (m === 'photos:hello' || m === 'photos:ask') setTimeout(window.__sayPhone, 0); prev?.postMessage?.(m); },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); },
    };
  }, { key: KEY, first: access });
  await installViewPrefsServer(page, { [app ? 'photo_sources_phone' : 'photo_sources_pc']: sources });
  const pick = (list, filter) => list.filter(m => filter === 'shot' ? m.screenshot : filter === 'video' ? m.kind === 'video' : true).sort(newest);
  const json = (r, v, status = 200) => r.fulfill({ status, json: v });
  await openHome(page, { ...(features ? { features } : {}), beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => json(r, stars));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => json(r, []));
    await page.route(u => u.origin === CDN, r => r.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: SVG(Number(new URL(r.request().url()).pathname.replace(/\D/g, '')) || 1) }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', r => json(r, { ok: false, error: 'drive_not_connected' }, 424));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const b = r.request().postDataJSON();
      if (b.action === 'status') return json(r, { configured: true, connected, folder: connected ? { name: '카메라' } : null });
      if (b.action === 'sync') return json(r, { more: false, indexing: false, changed: 0 });
      if (b.action === 'photo-urls') return json(r, { urls: Object.fromEntries(b.ids.map(id => [id, `${CDN}/${b.size}/${id}.svg`])), failed: {} });
      if (b.action === 'photo') return r.fulfill({ contentType: 'image/png', body: PNG });
      if (b.action === 'library') {
        state.reads.push({ od: b }); await hold.od;
        if (fail.od > 0) { fail.od--; return json(r, { error: 'onedrive_unavailable' }, 502); }
        const list = pick(b.star_ids ? od.filter(m => b.star_ids.includes(m.id)) : od, b.filter).filter(m => !b.cursor || m.taken_at < b.cursor.t || (m.taken_at === b.cursor.t && m.id < b.cursor.id)), items = list.slice(0, b.limit), last = items.at(-1);
        return json(r, { items, next_cursor: list.length > items.length ? { t: last.taken_at, id: last.id } : null, indexing: false });
      }
      return json(r, { error: 'action_invalid' }, 400);
    });
    await page.route('**/__phone/**', async r => {
      const u = new URL(r.request().url()), q = u.searchParams;
      if (u.pathname.endsWith('/page')) {
        state.reads.push({ phone: Object.fromEntries(q) }); await hold.phone;
        if (fail.phone > 0) { fail.phone--; return json(r, { error: 'query' }, 500); }
        const list = pick(phone, q.get('filter')).filter(m => !q.get('before') || Date.parse(m.taken_at) < Number(q.get('before'))), from = Number(q.get('offset')), to = from + Number(q.get('limit'));
        return json(r, { items: list.slice(from, to), next: to < list.length ? to : null });
      }
      if (u.pathname.endsWith('/ids')) return json(r, { items: phone.filter(m => q.get('ids').split(',').includes(m.id)) });
      if (u.pathname.endsWith('/folders')) return json(r, { folders: [] });
      if (/\/(thumb|media)\//.test(u.pathname)) {
        const id = Number(/\/(?:thumb|media)\/(\d+)/.exec(u.pathname)[1]);
        if (q.get('s') === 'large' && !blob(id)) return r.fulfill({ status: 500, json: { error: 'decode' } });
        // 올릴 사진은 그림 파일이어야 한다(줄이기가 진짜로 그린다). 목록 그림은 무늬 SVG.
        if (q.get('s') === 'large' && r.request().resourceType() === 'fetch') return r.fulfill({ contentType: 'image/png', body: PNG });
        return r.fulfill({ contentType: 'image/svg+xml', body: SVG(id) });
      }
      return r.fulfill({ status: 404, body: '' });
    });
  } });
  const match = (row, q) => [...q.entries()].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset'].includes(k)) return true;
    const [op, ...rest] = v.split('.'), val = rest.join('.'), cell = k === 'attachments' ? JSON.stringify(row.attachments) : row[k];
    return op === 'eq' ? String(cell) === val : op === 'gte' ? String(cell) >= val : op === 'lte' ? String(cell) <= val : true;
  });
  let n = 0, stamp = 10; const tick = () => `2026-10-06T02:00:${String(stamp++).padStart(2, '0')}Z`;
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, method = req.method();
    if (method === 'GET') return json(r, q.get('metadata') ? [] : rows.filter(row => match(row, q)));
    const body = req.postDataJSON?.(); state.writes.push({ method, body });
    if (method === 'POST') { const row = { id: 'd-new-' + (++n), workspace_id: 'w', title: null, occurred_at: tick(), created_at: tick(), updated_at: tick(), archived_at: null, attachments: [], metadata: {}, ...body }; rows.push(row); return json(r, [row], 201); }
    const hit = rows.filter(row => match(row, q));
    if (method === 'PATCH') { for (const row of hit) Object.assign(row, body, { updated_at: tick() }); return json(r, hit); }
    for (const row of hit) rows.splice(rows.indexOf(row), 1);
    return json(r, hit.map(row => ({ id: row.id })));
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_record_links', r => json(r, []));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async r => {
    const req = r.request(), action = new URL(req.url()).searchParams.get('action');
    if (action === 'photo') return r.fulfill({ contentType: 'image/png', body: PNG });
    if (action) return json(r, { action, ok: true, trashed: 0, kept: 0, failed: 0, unknown: 0 });
    const raw = req.postDataBuffer().toString('latin1'), name = /filename="([^"]*)"/.exec(raw)?.[1] || '', row = rows.find(x => x.id === /name="note_id"\r\n\r\n([^\r]+)/.exec(raw)?.[1]), id = 'up' + (state.uploads.length + 1);
    state.uploads.push({ name, taken: /name="taken_at"\r\n\r\n([^\r]+)/.exec(raw)?.[1] || '' });
    row.attachments = [...row.attachments, { drive_file_id: id, file_name: name, mime_type: 'image/jpeg', size_bytes: 9 }]; row.updated_at = tick();
    return json(r, { ok: true, note_id: row.id, attachments: row.attachments, added: [id] });
  });
  await page.evaluate(() => window.KPTURouter.go('diary')); await viewReady(page, 'diary');
  await expect(page.locator('#diaryView')).toBeVisible();
  return state;
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
export const pickPng = name => ({ name, mimeType: 'image/png', buffer: PNG });
export const picker = page => page.locator('dialog.ppk');
export const pickCells = page => picker(page).locator('[data-photos-id]');
// 고른 차례대로 사진 id.
export const picked = page => pickCells(page).evaluateAll(l => l.filter(c => c.getAttribute('aria-selected') === 'true').sort((a, b) => a.querySelector('.photos-pick').dataset.n - b.querySelector('.photos-pick').dataset.n).map(c => c.dataset.photosId));
export async function openDiaryEditor(page, { edit = false } = {}) {
  if (edit) { const cell = page.locator(`#diaryRoot [data-diary-day="${DAY}"]`).first(); if (await cell.getAttribute('aria-pressed') !== 'true') await cell.click(); await page.locator('#diaryRoot [data-diary-edit]').click(); }
  else await page.locator('#diaryRoot #newDiaryBtn').click();
  const ed = page.locator('#diaryRoot [data-diary-editor]');
  await expect(ed.locator('[data-diary-text] .ProseMirror')).toBeVisible();
  return ed;
}
export async function openPicker(page, options) { const ed = await openDiaryEditor(page, options); await ed.locator('[data-diary-pick]').click(); await expect(picker(page)).toBeVisible(); return ed; }
