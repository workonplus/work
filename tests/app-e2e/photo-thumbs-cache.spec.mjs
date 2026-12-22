import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

// 작은 사진을 다시 받지 않기(요청 4954): 사본이 있는지는 늘 새로 묻고, 본문은 한 번 받았으면 브라우저 HTTP 캐시 것을 쓴다.
// page.route는 HTTP 캐시를 끄므로 가짜 서버를 진짜로 띄워 요청 수와 바이트를 센다(가짜 자료만).
const TYPES = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };
const WEBP = 'UklGR' + 'A'.repeat(33_999); // 약 25KB 사본 한 장(base64 34,004자)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMmQAAAABJRU5ErkJggg==', 'base64');
const ids = Array.from({ length: 60 }, (_, i) => `fakeThumbFile${String(i).padStart(3, '0')}`);
let site, api, origin, base, thumbs, hits;

const listen = handler => new Promise(done => { const s = createServer(handler); s.listen(0, '127.0.0.1', () => done(s)); });
test.beforeAll(async () => {
  site = await listen(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><meta charset="utf-8"><title>x</title><div id="far"></div>'); }
    try { const body = await readFile('.' + path); res.writeHead(200, { 'Content-Type': TYPES[path.split('.').pop()] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  // 진짜 서버처럼 다른 주소(CORS 미리 묻기), 캐시 머리말 없음.
  api = await listen((req, res) => {
    const url = new URL(req.url, 'http://x'), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,apikey', 'Access-Control-Max-Age': '3600' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    const user = (req.headers.authorization || '').slice(7), send = (type, body) => { hits.push({ path: url.pathname, file: url.searchParams.get('file_id'), select: url.searchParams.get('select'), bytes: Buffer.byteLength(body) }); res.writeHead(200, { ...cors, 'Content-Type': type }); res.end(body); };
    if (url.pathname === '/functions/v1/basket-files') return send('image/png', PNG);
    const q = url.searchParams, f = q.get('file_id') || '', want = f.startsWith('eq.') ? [f.slice(3)] : f.slice(4, -1).split(','), made = q.get('created_at')?.slice(3);
    const rows = q.get('workspace_id') !== `eq.ws-${user}` ? [] : want.map(id => ({ id, ...thumbs.get(`ws-${user}/${id}`) })).filter(r => r.image && (!made || r.created_at === made));
    send('application/json', JSON.stringify(rows.map(r => Object.fromEntries(q.get('select').split(',').map(c => [c, c === 'file_id' ? r.id : r[c]])))));
  });
  origin = `http://127.0.0.1:${site.address().port}`; base = `http://127.0.0.1:${api.address().port}`;
});
test.afterAll(() => { for (const s of [site, api]) { s?.closeAllConnections(); s?.close(); } });
test.beforeEach(() => {
  hits = []; thumbs = new Map();
  for (const user of ['a', 'b']) for (const id of ids) thumbs.set(`ws-${user}/${id}`, { image: WEBP, created_at: '2026-12-01T00:00:00+00:00' });
});

// 화면 한 번 열기: 로그인한 사람(user)이 사진 want를 찾는다. 돌려주는 값 = 받은 장수.
const show = (page, want = ids, user = 'a') => page.evaluate(async ([base, want, user]) => {
  const T = await import('/app/photo-thumbs.js');
  const rt = {
    config: { url: base, key: 'k' }, context: { read: () => ({ user: { id: user }, workspace: { id: `ws-${user}` } }) },
    session: { ensure: async () => true, read: () => ({ access_token: user }) },
    api: async path => (await fetch(base + path, { headers: { apikey: 'k', Authorization: 'Bearer ' + user }, cache: 'no-store' })).json(),
  };
  return (await Promise.all(want.map(id => T.findThumb(id, rt)))).filter(Boolean).length;
}, [base, want, user]);
const count = () => { const got = { list: 0, image: 0, bytes: 0 }; for (const h of hits) { got[h.select === 'file_id,created_at' ? 'list' : 'image']++; got.bytes += h.bytes; } hits = []; return got; };

test('두 번째 열기·새로고침·새 탭에는 사진 본문을 다시 받지 않는다', async ({ page, context }) => {
  await page.goto(origin);
  expect(await show(page)).toBe(60); const first = count();
  expect(await show(page)).toBe(60); const again = count();
  await page.reload(); expect(await show(page)).toBe(60); const reload = count();
  const tab = await context.newPage(); await tab.goto(origin); expect(await show(tab)).toBe(60); const newTab = count();
  console.log('THUMBS', JSON.stringify({ first, again, reload, newTab }));
  expect(first.image).toBe(60);
  for (const got of [again, reload, newTab]) { expect(got.image).toBe(0); expect(got.bytes).toBeLessThan(first.bytes * 0.01); }
});

test('바꾼 사진은 새로 받고, 지운 사진은 보이지 않는다', async ({ page }) => {
  await page.goto(origin); await show(page); count();
  thumbs.set(`ws-a/${ids[0]}`, { image: 'UklGR' + 'B'.repeat(399), created_at: '2026-12-02T00:00:00+00:00' }); thumbs.delete(`ws-a/${ids[1]}`);
  await page.reload(); expect(await show(page)).toBe(59); expect(count().image).toBe(1);
});

test('계정을 바꾸면 앞 사람의 사진을 부르지도 보이지도 않는다', async ({ page }) => {
  await page.goto(origin); await show(page); count();
  for (const id of ids) thumbs.delete(`ws-b/${id}`);
  expect(await show(page, ids, 'b')).toBe(0); expect(count().image).toBe(0);
});

test('첨부의 작은 그림은 새로고침해도 다시 받지 않고, 화면 밖 사진은 받지 않는다', async ({ page }) => {
  await page.goto(origin);
  const open = () => page.evaluate(async ([base]) => {
    const D = await import('/app/diary-data.js');
    const rt = { config: { url: base, key: 'k' }, context: { read: () => ({ user: { id: 'a' }, workspace: { id: 'ws-a' } }) }, session: { ensure: async () => true, read: () => ({ access_token: 'a' }) }, api: async () => [] };
    const near = D.photoElement({ id: 'n1' }, { drive_file_id: 'nearPhotoFile' }, 'small', { rt, link: false });
    const far = D.photoElement({ id: 'n1' }, { drive_file_id: 'farPhotoFile0' }, 'small', { rt, link: false });
    document.body.replaceChildren(near, Object.assign(document.createElement('div'), { style: 'height:5000px' }), far);
    await D.diaryPhotoUrl('n1', 'nearPhotoFile', 'small', { rt }); await new Promise(ok => setTimeout(ok, 300));
  }, [base]);
  const sent = () => { const got = hits.filter(h => h.path === '/functions/v1/basket-files').map(h => h.file); hits = []; return got; };
  await open(); expect(sent()).toEqual(['nearPhotoFile']);
  await page.reload(); await open(); expect(sent()).toEqual([]);
});
