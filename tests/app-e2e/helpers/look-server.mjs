// 요청 #5215: 옷장 코디 달력이 읽는 '그날 사진' 길을 흉내 낸다 — 원드라이브 사진(함수 onedrive-photos), 후보 읽기 함수(app_day_looks), 사진 낱말 표(app_photo_words). 지어낸 그림·가짜 이름만.
// looks = {photos: [{s, k, d, r, l}], delay, missing(아직 적용하지 않은 서버)}. words = 화면이 적은 낱말 줄, calls = 함수에 온 물음.
import { artPng } from './wardrobe-server.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', CDN = 'https://od-media.example.test';
// 사람 모양으로 지어낸 사진: 얼굴 자리·윗옷·바지·신발. 풍경은 하늘과 땅만.
export const person = (top, pants) => artPng([[0, 0, 90, 120, [214, 210, 200]], [12, 6, 66, 110, [232, 230, 224]], [37, 14, 16, 16, [222, 190, 165]], [28, 32, 34, 36, top], [32, 68, 26, 34, pants], [30, 102, 12, 6, [240, 240, 240]], [48, 102, 12, 6, [240, 240, 240]]], 90, 120);
export const place = (sky, land) => artPng([[0, 0, 90, 120, sky], [0, 70, 90, 50, land], [20, 50, 22, 24, [90, 110, 80]]], 90, 120);
export const odPhoto = (id, at, name = `${id}.jpg`) => ({ id, name, taken_at: at, approx: false });

export function lookServer(page, { days = {}, pictures = {}, looks = null, connected = true, ids = null } = {}) {
  const s = { days, pictures, looks, connected, words: [], calls: [], photos: [], bytes: [], fail: new Set() };
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) }), png = (r, id) => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: s.pictures[id] || place([170, 196, 220], [150, 160, 120]) });
  const install = async () => {
    await page.route(u => u.origin === CDN, r => png(r, new URL(r.request().url()).pathname.split('/').at(-1).replace('.png', '')));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const b = r.request().postDataJSON();
      if (b.action === 'status') return json(r, s.connected ? { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true } : { configured: true, connected: false, folder: null });
      if (b.action === 'photos') { s.photos.push(b.month); if (s.hold) await s.hold; return json(r, { days: Object.fromEntries(Object.entries(s.days).filter(([d]) => d.startsWith(b.month))) }); }
      if (b.action === 'photo-urls') return json(r, { urls: Object.fromEntries(b.ids.map(id => [id, `${CDN}/${b.size}/${id}.png`])), failed: {} });
      if (b.action === 'photo') { s.bytes.push([b.id, b.size]); if (s.byteHold) await s.byteHold; return s.fail.delete('photo') ? json(r, { error: 'x' }, 502) : png(r, b.id); }
      return json(r, {});
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_day_looks', async r => {
      const b = r.request().postDataJSON(); s.calls.push(b); if (!s.looks || s.looks.missing) return json(r, { message: 'x' }, 404);
      if (s.looks.delay) await new Promise(ok => setTimeout(ok, s.looks.delay));
      const got = (s.looks.photos || []).filter(p => p.d >= b.p_from && p.d <= b.p_to), count = {}; for (const p of got) count[p.d] = (count[p.d] || 0) + 1;
      return json(r, { days: count, ...(b.p_photos ? { photos: got } : {}) });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_words', r => { if (r.request().method() !== 'POST') return json(r, []); s.words.push(...r.request().postDataJSON()); return r.fulfill({ status: 201, body: '' }); });
    if (ids) await page.route('**/__phone/**', r => {
      const u = new URL(r.request().url()); if (u.pathname.endsWith('/ids')) { const want = u.searchParams.get('ids').split(','); return json(r, { items: ids.filter(p => want.includes(p.id)) }); }
      if (u.pathname.endsWith('/page')) return json(r, { items: ids, next: null }); return r.fulfill({ status: 404, body: '' });
    });
  };
  return { s, install };
}
