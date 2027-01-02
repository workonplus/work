import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { openHome } from './helpers/home-entry.mjs';

// 작은 사진을 다시 받지 않기(요청 4954): 처음 열 때 요청 수는 전과 같고(묶음), 다시 열 때는 이 기기의 사본을 써서 요청이 없다.
// page.route는 HTTP 캐시를 끄므로 가짜 서버를 진짜로 띄워 요청 수와 바이트를 센다(가짜 자료만).
const TYPES = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };
const WEBP = 'UklGR' + 'A'.repeat(33_999); // 약 25KB 사본 한 장(base64 34,004자)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMmQAAAABJRU5ErkJggg==', 'base64');
const small = Array.from({ length: 20 }, (_, i) => `fakeNotePhoto${String(i).padStart(3, '0')}`); // 사본 표를 쓰지 않는 첨부의 작은 그림
const ids = Array.from({ length: 60 }, (_, i) => `fakeThumbFile${String(i).padStart(3, '0')}`);
let site, api, origin, base, thumbs, hits, age;

const listen = handler => new Promise(done => { const s = createServer(handler); s.listen(0, '127.0.0.1', () => done(s)); });
test.beforeAll(async () => {
  site = await listen(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><meta charset="utf-8"><title>x</title>'); }
    try { const body = await readFile('.' + path); res.writeHead(200, { 'Content-Type': TYPES[path.split('.').pop()] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  // 진짜 서버처럼 다른 주소라 미리 묻기(OPTIONS)도 온다. 미리 묻기 답의 보관 시간은 주지 않는다(운영 값을 몰라 나쁜 쪽으로).
  api = await listen((req, res) => {
    const url = new URL(req.url, 'http://x'), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,apikey', 'Access-Control-Allow-Methods': 'GET,DELETE' };
    const kind = url.pathname === '/functions/v1/basket-files' ? 'note' : 'table', hit = bytes => hits.push({ m: req.method, kind, bytes });
    if (req.method === 'OPTIONS') { hit(0); res.writeHead(204, cors); return res.end(); }
    const user = (req.headers.authorization || '').slice(7), send = (type, body, more = {}) => { hit(Buffer.byteLength(body)); res.writeHead(200, { ...cors, 'Content-Type': type, ...more }); res.end(body); };
    if (kind === 'note') return send('image/png', PNG, { 'Cache-Control': 'private, max-age=3600', Age: String(age) }); // basket-files의 머리말. Age = 받은 지 지난 시간 흉내
    const q = url.searchParams, want = (q.get('file_id') || '').replace(/^eq\./, 'in.(').replace(/\)?$/, ')').slice(4, -1).split(',');
    if (req.method === 'DELETE') { for (const id of want) thumbs.delete(`ws-${user}/${id}`); return send('text/plain', ''); }
    const rows = q.get('workspace_id') !== `eq.ws-${user}` ? [] : want.map(id => ({ file_id: id, ...thumbs.get(`ws-${user}/${id}`) })).filter(r => r.image);
    send('application/json', JSON.stringify(rows.map(r => Object.fromEntries(q.get('select').split(',').map(c => [c, r[c]])))));
  });
  origin = `http://127.0.0.1:${site.address().port}`; base = `http://127.0.0.1:${api.address().port}`;
});
test.afterAll(() => { for (const s of [site, api]) { s?.closeAllConnections(); s?.close(); } });
test.beforeEach(() => {
  hits = []; thumbs = new Map(); age = 0;
  for (const id of ids) thumbs.set(`ws-a/${id}`, { image: WEBP, created_at: '2026-12-01T00:00:00+00:00' });
});

// 화면 한 번 열기: 로그인한 사람(user)이 목록 대표 사진 covers(사본 표)와 첨부의 작은 그림 notes를 찾는다. 돌려주는 값 = 받은 장수와 그 크기 합.
const show = (page, { covers = ids, notes = small, user = 'a' } = {}) => page.evaluate(async ([base, covers, notes, user]) => {
  const D = await import('/app/diary-data.js');
  const rt = window.KPTURuntime = {
    config: { url: base, key: 'k' }, context: { read: () => ({ user: { id: user }, workspace: { id: `ws-${user}` } }) },
    session: { ensure: async () => true, read: () => ({ access_token: user, user: { id: user } }) },
    api: async (path, o = {}) => { const r = await fetch(base + path, { method: o.method || 'GET', headers: { apikey: 'k', Authorization: 'Bearer ' + user }, cache: 'no-store' }); return o.method ? null : r.json(); },
  };
  const got = await Promise.all([...covers.map(id => D.diaryPhotoUrl('n1', id, 'small', { rt, keep: true })), ...notes.map(id => D.diaryPhotoUrl('n1', id, 'small', { rt }))].map(p => p.catch(() => '')));
  await new Promise(done => setTimeout(done, 300)); // 뒤에서 넣는 사본
  return got.filter(Boolean).length;
}, [base, covers, notes, user]);
const count = () => {
  const n = (kind, m) => hits.filter(h => h.kind === kind && (h.m === 'OPTIONS') === (m === 'OPTIONS')).length;
  const got = { table: n('table'), tableAsk: n('table', 'OPTIONS'), note: n('note'), noteAsk: n('note', 'OPTIONS'), bytes: hits.reduce((a, h) => a + h.bytes, 0) }; hits = []; return got;
};
const copies = page => page.evaluate(async () => { await import('/app/od-thumb-cache.js'); return [...await globalThis.ODThumbCache.create({ space: 'photo' }).monthIds('a:ws-a', 'small', 'note')]; }); // 사람 a의 사본
const DAY = 86400000, NONE = { table: 0, tableAsk: 0, note: 0, noteAsk: 0, bytes: 0 };

test('처음 열 때 요청은 묶음 그대로(60장 2번), 새로고침·새 탭은 요청이 없다', async ({ page, context }) => {
  await page.goto(origin);
  expect(await show(page)).toBe(80); const first = count();
  await page.reload(); expect(await show(page)).toBe(80); const reload = count();
  const tab = await context.newPage(); await tab.goto(origin); expect(await show(tab)).toBe(80); const newTab = count();
  console.log('THUMBS', JSON.stringify({ first, reload, newTab }));
  expect(first).toMatchObject({ table: 2, tableAsk: 2, note: 20 });
  for (const got of [reload, newTab]) expect(got).toMatchObject({ ...NONE, noteAsk: expect.any(Number) });
});

test('다음 날 열어도 요청이 없고, 30일이 지나면 묶음으로 한 번 다시 받는다', async ({ page }) => {
  age = DAY / 1000; // 첨부의 작은 그림은 서버가 준 보관 시간(1시간)이 지난 것으로
  const t0 = Date.now(); await page.clock.setFixedTime(t0); await page.goto(origin); expect(await show(page)).toBe(80); count();
  await page.clock.setFixedTime(t0 + DAY); await page.reload(); expect(await show(page)).toBe(80); const nextDay = count();
  await page.clock.setFixedTime(t0 + 31 * DAY); await page.reload(); expect(await show(page)).toBe(80); const later = count();
  console.log('THUMBS', JSON.stringify({ nextDay, later }));
  expect(nextDay).toMatchObject({ table: 0, tableAsk: 0, note: 0 }); expect(later).toMatchObject({ table: 2, note: 0 });
});

test('새로 더한 한 장만 청한다. 지운 그림의 사본은 이 기기에서도 지운다', async ({ page }) => {
  await page.goto(origin); await show(page, { covers: ids.slice(0, 59), notes: [] }); count();
  await page.reload(); expect(await show(page, { notes: [] })).toBe(60); expect(count()).toMatchObject({ table: 1, tableAsk: 1 }); expect(await copies(page)).toHaveLength(60);
  await page.evaluate(async id => { const T = await import('/app/photo-thumbs.js'); await T.dropThumbs([id]); }, ids[0]);
  expect((await copies(page)).includes(ids[0])).toBe(false);
});

test('계정을 바꾸면 앞 사람의 사본이 보이지 않고, 앞 사람 것은 치운다', async ({ page }) => {
  await page.goto(origin); await show(page, { notes: [] }); count(); expect(await copies(page)).toHaveLength(60);
  // 로그아웃을 거치지 않고 다른 사람이 같은 파일 id를 찾는 나쁜 경우: 앞 사람 사본 대신 서버에 묻고, 앞 사람 것은 치운다.
  await page.reload(); await page.route(u => u.pathname === '/functions/v1/basket-files', r => r.abort());
  expect(await show(page, { notes: [], user: 'b' })).toBe(0); expect(count().table).toBe(2);
  await expect.poll(() => copies(page)).toEqual([]);
});

test('사본 칸을 못 쓰거나 망가진 사본이 들어 있어도 사진이 보인다', async ({ page }) => {
  await page.goto(origin); await show(page, { covers: ids.slice(0, 3), notes: [] }); count();
  const real = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8); return c.toDataURL('image/webp').split(',')[1]; });
  thumbs.set(`ws-a/${ids[0]}`, { image: real }); await page.reload(); // 이 기기의 사본(지어낸 글자)은 그림이 아니다
  await show(page, { covers: [], notes: [] });
  await page.evaluate(async id => { const D = await import('/app/diary-data.js'); document.body.replaceChildren(D.photoElement({ id: 'n1' }, { drive_file_id: id }, 'small', { rt: window.KPTURuntime, link: false, keep: true })); }, ids[0]);
  await expect(page.locator('.diary-photo[data-state=shown]')).toHaveCount(1); expect(count().table).toBe(1);
  await page.addInitScript(() => { CacheStorage.prototype.open = () => Promise.reject(new Error('blocked')); });
  await page.reload(); expect(await show(page)).toBe(80); expect(count().table).toBe(2);
});

test('화면 밖 첨부 사진은 받지 않는다', async ({ page }) => {
  await page.goto(origin); await show(page, { covers: [], notes: [] });
  await page.evaluate(async () => {
    const D = await import('/app/diary-data.js'), of = id => D.photoElement({ id: 'n1' }, { drive_file_id: id }, 'small', { rt: window.KPTURuntime, link: false });
    document.body.replaceChildren(of('nearPhotoFile'), Object.assign(document.createElement('div'), { style: 'height:5000px' }), of('farPhotoFile0'));
  });
  await expect(page.locator('.diary-photo[data-state=shown]')).toHaveCount(1); expect(count().note).toBe(1);
});

test('사진 화면을 연 적 없는 새 페이지에서 로그아웃해도 작은 사본이 모두 지워지고, 토큰만 새로 받으면 남는다. 원드라이브 칸도 모두', async ({ page }) => {
  await openHome(page, { menuLayout: null, query: '?view=calendar' });
  const left = () => page.evaluate(async () => { await import('/app/od-thumb-cache.js'); return [await ODThumbCache.create({ space: 'photo' }).count('u:w'), await ODThumbCache.create().count('u:w')]; });
  await page.evaluate(async () => { await import('/app/od-thumb-cache.js'); const pic = () => new Blob([new Uint8Array(9)], { type: 'image/webp' }), photo = ODThumbCache.create({ space: 'photo' }); for (let i = 0; i < 6; i++) await photo.put('u:w', `fake${i}`, 'small', 'v1', pic()); await ODThumbCache.create().put('u:w', 'od1', 'small', '2026-12', pic()); });
  await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
  expect(await page.evaluate(() => performance.getEntriesByType('resource').some(r => /\/app\/diary-data\.js/.test(r.name)))).toBe(false);
  await page.evaluate(() => { const s = window.KPTURuntime.session.read(); window.KPTURuntime.session.write({ ...s, refresh_token: 'renewed' }); }); await page.waitForTimeout(300); expect(await left()).toEqual([6, 1]);
  await page.evaluate(() => { void window.KPTUTeamAuth.logout(); }); await page.waitForURL('**/app/login/**'); expect(await left()).toEqual([0, 0]);
});

// 원드라이브 작은 그림(요청 5623번): 일기·사진을 연 적 없어도 나가는 모든 길에서 달 통과 옛 통이 지워지고, 옛 통을 옮기는 중이어도 되살아나지 않는다.
const odShelves = page => page.evaluate(async () => (await globalThis['cac' + 'hes'].keys()).filter(n => n.startsWith('od-thumb')));
const fillOd = (page, { old = 400, months = 24 } = {}) => page.evaluate(async ([old, months]) => {
  await import('/app/od-thumb-cache.js');
  const s = ODThumbCache.create(), pic = () => new Blob([new Uint8Array(900)], { type: 'image/jpeg' }), ym = i => `${2026 - Math.floor(i / 12)}-${String(1 + i % 12).padStart(2, '0')}`;
  for (let i = 0; i < months; i++) await s.put('u:w', 'M' + i, 'small', ym(i), pic());
  const box = await globalThis['cac' + 'hes'].open(ODThumbCache.NAME);
  await Promise.all(Array.from({ length: old }, (_, i) => box.put(s.keyOf('u:w', 'small', ym(i % months), 'P' + i), new Response(pic(), { headers: { 'X-OD-Bytes': '900', 'X-OD-At': '1000' } }))));
}, [old, months]);
// 옮기기를 시작시키고, 몇 장 옮겨졌을 때 돌아온다.
const moving = page => page.evaluate(async () => {
  const s = ODThumbCache.create(), box = await globalThis['cac' + 'hes'].open(ODThumbCache.NAME), all = (await box.keys()).length;
  window.__moved = s.monthCounts('u:w', 'small');
  while ((await box.keys()).length === all) await new Promise(done => requestAnimationFrame(done));
});
const LEAVE = {
  '로그아웃': () => { void window.KPTUTeamAuth.logout(); },
  '세션 끝': () => { window.KPTURuntime.session.write(null); },
};
for (const [name, leave] of Object.entries(LEAVE)) for (const busy of [false, true]) test(`${name}: 원드라이브 작은 그림이 모두 지워진다${busy ? '(옛 통을 옮기는 중)' : ''}`, async ({ page }) => {
  await openHome(page, { menuLayout: null, query: '?view=calendar' });
  await fillOd(page); expect((await odShelves(page)).length).toBe(25);
  if (busy) await moving(page);
  await page.evaluate(leave); await page.waitForURL('**/app/login/**');
  await expect.poll(() => odShelves(page)).toEqual([]);
});
test('나갈 때 다 지우지 못하고 남았어도 로그인 화면이 지운다', async ({ page }) => {
  await openHome(page, { menuLayout: null, query: '?view=calendar' });
  await page.evaluate(() => { void window.KPTUTeamAuth.logout(); }); await page.waitForURL('**/app/login/**');
  await fillOd(page, { old: 5, months: 3 }); await page.reload();
  await expect.poll(() => odShelves(page)).toEqual([]);
});
test('옛 통을 옮기는 중에 [비우기]: 옮기기가 끝난 뒤에도 0장', async ({ page }) => {
  await openHome(page, { menuLayout: null, query: '?view=calendar' });
  await fillOd(page); await moving(page);
  await page.evaluate(async () => { await (await import('/app/diary-onedrive.js')).odKeepClear(); await window.__moved; });
  expect(await odShelves(page)).toEqual([]);
});
test('다른 탭이 옛 통을 옮기는 중에 [비우기]: 그 탭도 멈추고 0장', async ({ page, context }) => {
  await page.goto(origin); await fillOd(page); const other = await context.newPage(); await other.goto(origin); await other.evaluate(() => import('/app/od-thumb-cache.js'));
  await moving(page); await other.evaluate(() => ODThumbCache.create().clear()); await page.evaluate(() => window.__moved);
  expect(await odShelves(page)).toEqual([]);
});
