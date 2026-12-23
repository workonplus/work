import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
// 요청 #4954 원드라이브 미리 받기: 앱을 켤 때 사진 달을 끝까지 걷지 않는다. 달별 장수(photo-months)를 한 번 묻고, 기기에 든 장수와 다른 달만 달 목록을 묻는다.
// 10년 치(120달 × 25장) 지어낸 사진을 이 브라우저의 작은 그림 칸(지금 있는 Cache Storage 칸)에 넣어 둔 채 앱을 다시 켠다.
// - 요청 수: 새 서버 = photo-months 1번 + 최근 100장이 든 달 목록만. 기기에 새로 남는 칸은 없다.
// - 하루 기록·사진 화면은 서버가 새 동작을 알 때와 모를 때(예전처럼 걷기) 그림까지 똑같다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const PER = 25, pad = n => String(n).padStart(2, '0');
// 시계는 2026-10-06 10:00 KST: 이번 달 사진은 1~6일, 지난 달들은 1~25일.
const ymAt = back => new Date(Date.UTC(2026, 9 - back, 1)).toISOString().slice(0, 7);
const mediaOf = months => Array.from({ length: months }, (_, b) => Array.from({ length: PER }, (_, i) => {
  const day = `${ymAt(b)}-${pad(1 + (b ? i : i % 6))}`;
  return { id: `P${ymAt(b).replace('-', '')}${pad(i)}`, name: 'p.jpg', day, taken_at: `${day}T${pad(i % 10)}:30:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null };
})).flat().sort((a, b) => b.taken_at.localeCompare(a.taken_at) || b.id.localeCompare(a.id));

async function start(page, { width, knows, months }) {
  const MEDIA = mediaOf(months);
  const state = { on: false, edge: [], bytes: 0, errors: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
      const body = r.request().postDataJSON();
      const out = answer(body);
      if (state.on) { state.edge.push(body); state.bytes += JSON.stringify(out || '').length; }
      return out ? r.fulfill({ json: out }) : r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
  } });
  function answer(body) {
    if (body.action === 'status') return state.on ? { configured: true, connected: true, folder: { name: '카메라' }, whole: true, can_delete: true } : { configured: true, connected: false, folder: null };
    if (body.action === 'photos') return { month: body.month, days: Object.groupBy(MEDIA.filter(m => m.day.startsWith(body.month)).map(({ id, name, taken_at, approx }) => ({ id, name, taken_at, approx })).reverse(), m => m.taken_at.slice(0, 10)), truncated: false };
    if (body.action === 'photo-months' && knows) return { months: Object.fromEntries(Array.from({ length: months }, (_, b) => [ymAt(b), PER])), total: MEDIA.length, indexing: false };
    if (body.action === 'photo-urls') return { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} };
    if (body.action === 'sync') return { more: false, indexing: false, changed: 0 };
    if (body.action === 'months') return { months: Object.fromEntries(Array.from({ length: months }, (_, b) => [ymAt(b), PER])), total: MEDIA.length };
    if (body.action === 'library') {
      const c = body.cursor, list = MEDIA.filter(m => !c || m.taken_at < c.t || (m.taken_at === c.t && m.id < c.id)), items = list.slice(0, body.limit), last = items.at(-1);
      return { items, next_cursor: list.length > body.limit ? { t: last.taken_at, id: last.id } : null, indexing: false };
    }
    return null;
  }
  // 다 받아 둔 폰: 작은 그림을 모두 지금 쓰는 칸에 그 칸의 넣기(put)로 넣는다.
  state.kept = () => page.evaluate(() => { const c = window.KPTURuntime.context.read(); return window.ODThumbCache.create().count(`${c.user.id}:${c.workspace.id}`); });
  await page.evaluate(async list => {
    await import('./od-thumb-cache.js');
    const c = window.KPTURuntime.context.read(), store = window.ODThumbCache.create({ limits: { pruneEvery: Infinity } });
    const px = await (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==')).blob();
    await Promise.all(list.map(m => store.put(`${c.user.id}:${c.workspace.id}`, m.id, 'small', m.day.slice(0, 7), px)));
  }, MEDIA);
  expect(await state.kept()).toBe(MEDIA.length);
  // 연결을 켜고 앱을 다시 연다(여기서부터 센다).
  state.go = async () => { state.on = true; await page.reload(); };
  return state;
}
const lists = state => state.edge.filter(b => b.action === 'photos').map(b => b.month);
async function openMenu(page, width, name) {
  if (width > 760) await page.locator(`#appView>.app-nav [data-view="${name}"]`).click();
  else if (name === 'photos') { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); }
  else { await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click(); await page.locator('#calendarView .schedule-switch [data-view="diary"]').click(); }
  await expect(page.locator(name === 'diary' ? '#diaryView' : '#photosView')).toBeVisible();
}
// 화면에 보이는 사진 칸이 모두 뜬 뒤의 칸 목록(사진·자리·크기).
async function cells(page, root) {
  await expect.poll(() => page.evaluate(sel => { const on = [...document.querySelectorAll(sel + ' .diary-photo')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; }); return on.length > 3 && on.every(e => e.dataset.imgState === 'shown'); }, root), { timeout: 20000 }).toBe(true);
  return page.locator(`${root} .diary-photo`).evaluateAll(list => list.map(e => { const r = e.getBoundingClientRect(); return [e.dataset.diaryPhoto, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(' '); }));
}
const shot = async page => (await page.screenshot({ animations: 'disabled', caret: 'hide' })).toString('base64');
// 두 화면 그림에서 다른 점의 수. 둥근 테두리의 번짐은 같은 화면도 찍을 때마다 1~2단계(256단계 중) 달라져서 4단계까지는 같은 색으로 본다. 크기가 다르면 -1.
const differs = (page, a, b) => page.evaluate(async list => {
  const [x, y] = await Promise.all(list.map(async s => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = new OffscreenCanvas(img.width, img.height).getContext('2d');
    c.drawImage(img, 0, 0); return c.getImageData(0, 0, img.width, img.height);
  }));
  if (x.width !== y.width || x.height !== y.height) return -1;
  let n = 0;
  for (let i = 0; i < x.data.length; i += 4) if ([0, 1, 2, 3].some(k => Math.abs(x.data[i + k] - y.data[i + k]) > 4)) n++;
  return n;
}, [a, b]);

for (const width of [412, 1280]) {
  test(`원드라이브 미리 받기: 10년 치를 받아 둔 채 앱을 켜면 달별 장수 한 번과 최근 100장의 달 목록만 묻는다 ${width}`, async ({ page }) => {
    test.setTimeout(120000);
    const state = await start(page, { width, knows: true, months: 120 });
    await state.go();
    await expect.poll(() => lists(state).length, { timeout: 80000 }).toBe(4);
    await expect.poll(() => page.evaluate(async () => (await import('./diary-onedrive.js')).prefetchState().active), { timeout: 45000 }).toBe(false);
    // 미리 받기가 끝난 뒤에도 더 묻지 않는다(고치기 전에는 144달).
    expect(lists(state)).toEqual([0, 1, 2, 3].map(ymAt));
    expect(state.edge.filter(b => b.action === 'photo-months')).toHaveLength(1);
    expect(state.edge.filter(b => b.action === 'photo-urls' && b.size === 'small'), '받아 둔 작은 그림을 다시 받지 않는다').toEqual([]);
    expect(await state.kept(), '기기에 든 작은 그림은 그대로').toBe(120 * PER);
    expect(state.errors).toEqual([]);
  });

  test(`원드라이브 미리 받기: 서버가 달별 장수를 알 때와 모를 때 하루 기록·사진 화면이 그림까지 같다 ${width}`, async ({ browser }) => {
    test.setTimeout(120000);
    const pages = [];
    for (const knows of [true, false]) {
      const page = await (await browser.newContext()).newPage();
      pages.push({ page, state: await start(page, { width, knows, months: 6 }) });
    }
    for (const { state } of pages) await state.go();
    // 달별 장수를 물은 뒤(아는 서버는 답, 모르는 서버는 거절) 새 길·예전 길이 도는 채로 화면을 연다. 걷는 달 수는 tests/diary-onedrive.test.mjs가 센다.
    for (const { state } of pages) await expect.poll(() => state.edge.some(b => b.action === 'photo-months'), { timeout: 45000 }).toBe(true);
    const looks = {};
    for (const [name, root] of [['diary', '#diaryRoot'], ['photos', '#photosRoot']]) {
      for (const { page } of pages) await openMenu(page, width, name);
      const [now, old] = [await cells(pages[0].page, root), await cells(pages[1].page, root)];
      expect(now).toEqual(old);
      // 맨 위 진행 줄·연결 아이콘처럼 불러오는 동안만 다른 것이 가라앉으면 두 화면의 그림에 다른 점이 없어야 한다(정말 다르면 끝까지 다르다).
      await expect.poll(async () => differs(pages[0].page, looks[name] = await shot(pages[0].page), await shot(pages[1].page)), { timeout: 30000, message: `${name} 화면 그림에서 다른 점` }).toBe(0);
    }
    expect(await differs(pages[0].page, looks.diary, looks.photos), '견주기가 다른 화면은 다르다고 본다').toBeGreaterThan(1000);
    for (const { page, state } of pages) { expect(state.errors).toEqual([]); await page.context().close(); }
  });
}
