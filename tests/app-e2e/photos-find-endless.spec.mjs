import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { screenFind } from './helpers/screen-find.mjs';
// PHOTOFIND(사용자 12/20 "키워드 검색 시 줄을 내려서 옛날로 가는게 안되는 듯"): 사진 찾기 결과를 아래로 내리면 끝까지 옛 사진이 이어진다.
// 지어낸 서버(네트워크 없음): app_photo_find는 진짜와 같은 규칙(날짜 내림차순·날짜 없음 맨 끝·끝 날짜·2000장과 more, supabase/migrations/20261209010000).
// 가짜 사진 7,000장: 하루 2,300장 몰림(2000장을 넘어 끝 날짜만으로는 못 넘어감), 날짜 없음 120장, 나머지는 여러 해에 흩어짐.
// 지킬 것: ① 끝까지 내리면 모두 한 번씩, 최신순, 날짜 없음은 맨 끝 ② 비슷한 말 물음을 합쳐도 같음 ③ 크게 보기를 닫아도 그 자리 ④ 날짜 막대로 옛 달 ⑤ 실패하면 [다시]로 그 자리부터.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const dayAt = n => new Date(Date.UTC(2026, 9, 30) - n * 86400000).toISOString().slice(0, 10);
const id = (p, i) => `${p}${String(i).padStart(5, '0')}`;
// {id, day, none: 찾는 말 줄에 날짜 없음, words}
function photosOf(total, { heap = 2300, none = 120 } = {}) {
  const out = [], spread = total - heap - none;
  for (let i = 0; i < spread; i++) out.push({ id: id('S', i), day: dayAt(1 + Math.floor(i / 3)), words: ['가짜풀'] });
  for (let i = 0; i < heap; i++) out.push({ id: id('H', i), day: dayAt(400), words: ['가짜풀'] });
  for (let i = 0; i < none; i++) out.push({ id: id('N', i), day: dayAt(3000 + i), none: true, words: ['가짜풀'] });
  return out;
}
const itemOf = (p, i) => ({ id: p.id, name: `${p.id}.jpg`, day: p.day, taken_at: new Date(Date.parse(`${p.day}T01:00:00Z`) + (i % 3600) * 1000).toISOString(), uploaded_at: `${p.day}T09:00:00.000Z`, size_bytes: 1000 + i, approx: false, kind: 'photo', screenshot: false, duration_ms: null });

async function fixture(page, photos, { also = [], alsoWait = null, recent = [], hold = {}, drive = null, noOne = false } = {}) {
  const state = { errors: [], finds: [], failLibrary: false, failed: 0 };
  const items = new Map([...photos, ...recent].map((p, i) => [p.id, itemOf(p, i)]));
  const sorted = photos.slice().sort((a, b) => !!a.none - !!b.none || b.day.localeCompare(a.day) || (a.id < b.id ? -1 : 1));
  const hit = (p, words) => words.every(w => p.words.some(x => x.startsWith(w)));
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await installViewPrefsServer(page, { photo_sources_phone: { onedrive: true, gdrive: !!drive, phone: false }, photo_sources_pc: { onedrive: true, gdrive: !!drive, phone: false } });
  await openHome(page, { beforeLoad: async () => {
    for (const t of ['app_diary_stars', 'app_photo_tags', 'app_photo_info_edits']) await page.route(u => u.origin === SB && u.pathname === `/rest/v1/${t}`, r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/ai-assist', async r => { await alsoWait; return r.fulfill({ json: { words: also, from: '', to: '' } }); });
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_find', r => {
      const b = r.request().postDataJSON();
      state.finds.push(b);
      const list = sorted.filter(p => hit(p, b.p_words) && (!b.p_to || (!p.none && p.day <= b.p_to)) && (!b.p_from || (!p.none && p.day >= b.p_from)));
      return r.fulfill({ json: { items: list.slice(0, b.p_limit).map(p => ({ s: 'onedrive', k: p.id, d: p.none ? null : p.day, w: 'word' })), more: list.length > b.p_limit } });
    });
    // 하루치(또는 날짜 없음) 열쇠 읽기: 한 번에 1000줄까지(진짜 서버 상한).
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_words', r => {
      const p = new URL(r.request().url()).searchParams, like = p.get('word_key');
      if (!like) return r.fulfill({ json: [] });
      const w = like.replace(/^like\./, '').replace(/\*$/, ''), day = /taken_day\.eq\.([\d-]+)/.exec(p.get('or') || '')?.[1] || null, at = Number(p.get('offset'));
      const list = photos.filter(x => hit(x, [w]) && (x.none || x.day === day)).sort((a, b) => (a.id < b.id ? -1 : 1));
      return r.fulfill({ json: list.slice(at, at + Math.min(1000, Number(p.get('limit')))).map(x => ({ source: 'onedrive', item_key: x.id, taken_day: x.none ? null : x.day, word_key: x.words.find(y => y.startsWith(w)) })) });
    });
    // drive = {wait: 연결 상태 답이 오는 때, hits: 그 말로 드라이브에서 걸리는 사진}
    if (drive) await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', async r => {
      const body = r.request().postDataJSON();
      if (body.action === 'status') { state.driveAsked = true; await drive.wait; state.driveKnown = true; return r.fulfill({ json: { ok: true, scope: true, folders_on: 1, synced_at: null } }); }
      if (body.action === 'sync') return r.fulfill({ json: { ok: true, photos: 0, partial: 0 } });
      if (body.action === 'list') return r.fulfill({ json: { ok: true, items: [], more: false } });
      if (body.action === 'drive-find') return r.fulfill({ json: { ok: true, ids: drive.hits.map(x => x.id), items: drive.hits, more: false } });
      if (body.action === 'thumb' || body.action === 'media') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      return r.fulfill({ status: 400, json: { ok: false, error: 'action_invalid' } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      // hold = 시험이 풀어 줄 때까지 늦는 답(status = 연결 상태, library = 목록 첫 쪽).
      if (hold[body.action] && !Array.isArray(body.star_ids)) { (state.held ||= []).push(body.action); await hold[body.action]; }
      if (body.action === 'status' && state.failStatus) return r.fulfill({ status: 503, json: { error: 'busy' } });
      if (body.action === 'status' && noOne) return r.fulfill({ json: { configured: true, connected: false, folder: null } });
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true, whole: true } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(x => [x, `${CDN}/${body.size}/${x}.png`])), failed: {} } });
      if (body.action === 'library') {
        if (!Array.isArray(body.star_ids)) return r.fulfill({ json: { items: recent.map(p => items.get(p.id)), next_cursor: null, indexing: false } });
        if (state.failLibrary) { state.failed++; return r.fulfill({ status: 503, json: { error: 'busy' } }); }
        if (body.star_ids.length > 500) return r.fulfill({ status: 400, json: { error: 'onedrive_request_invalid' } });
        // 한 쪽 200장까지, 다음 쪽은 이어 받기(진짜 서버와 같음).
        const list = body.star_ids.map(x => items.get(x)).filter(Boolean).sort((a, b) => b.taken_at.localeCompare(a.taken_at)), at = Number(body.cursor?.id || 0), end = at + (body.limit || 200);
        return r.fulfill({ json: { items: list.slice(at, end), next_cursor: end < list.length ? { t: list[end - 1].taken_at, id: String(end) } : null, indexing: false } });
      }
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': 2, '2026-09': 3 }, total: 5 } });
      if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '카메라', count: 3, total: 3, enabled: true }, folders: [], indexing: false, whole: true } });
      if (body.action === 'calendar') return r.fulfill({ json: { days: {}, covers: {} } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
  } });
  return state;
}
async function openPhotos(page) {
  const wide = (page.viewportSize()?.width || 1280) > 760;
  if (wide) await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  else { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); }
  await expect(page.locator('#photosView')).toBeVisible();
}
const cells = page => page.locator('#photosRoot [data-photos-list] [data-photos-open]');
const foot = page => page.locator('#photosRoot [data-photos-foot]');
const count = page => page.locator('#photosRoot [data-photos-found]');
const shownIds = page => page.evaluate(() => [...document.querySelectorAll('#photosRoot [data-photos-list] [data-photos-id]')].map(x => x.dataset.photosId));
// 손으로 내리듯 화면 맨 아래로 거듭 내린다. 밑 줄이 '찾은 사진 N장'(다 왔다)이 될 때까지, 새 칸이 더 오지 않으면 멈춘다.
async function toEnd(page) {
  await page.evaluate(() => new Promise((done, fail) => {
    const t0 = performance.now(); let last = -1, still = performance.now();
    const tick = () => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const n = document.querySelectorAll('#photosRoot [data-photos-list] [data-photos-id]').length, text = document.querySelector('#photosRoot [data-photos-foot]')?.textContent || '';
      if (n !== last) { last = n; still = performance.now(); }
      if (/^찾은 사진 [\d,]+장$/.test(text.trim())) return done();
      if (performance.now() - still > 8000 || performance.now() - t0 > 60000) return fail(new Error(`더 이어지지 않음: ${n}장, 밑 줄 '${text}'`));
      setTimeout(tick, 60);
    };
    tick();
  }));
}
const SIZES = [['폰 412', 412, 915], ['폴드 884', 884, 1104], ['PC 1280', 1280, 900]];
test.describe.configure({ timeout: 90_000 });

for (const [name, width, height] of SIZES) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });

    test('찾은 사진 7천 장: 아래로 내리면 끝까지 모두 한 번씩, 최신순, 날짜 없음은 맨 끝', async ({ page }) => {
      const photos = photosOf(7000), state = await fixture(page, photos);
      await openPhotos(page);
      await (await screenFind(page)).fill('가짜풀');
      await expect(cells(page).first()).toBeVisible();
      // 내리기 전에 모두 찾은 수가 보인다(7천 장을 다 받기 전).
      await expect(count(page)).toHaveText('찾은 사진 7,000장');
      expect((await shownIds(page)).length).toBeLessThan(700);
      await toEnd(page);
      await expect(foot(page)).toHaveText('찾은 사진 7,000장');
      const ids = await shownIds(page);
      expect(ids.length).toBe(7000);
      expect(new Set(ids).size).toBe(7000);
      const by = new Map(photos.map(p => [p.id, p]));
      const days = ids.slice(0, -120).map(x => by.get(x).day);
      expect(days).toEqual(days.slice().sort().reverse());
      expect(ids.slice(-120).every(x => by.get(x).none)).toBe(true);
      // 칸 번호 = 목록 자리(크게 보기·고르기가 쓴다).
      expect(await page.evaluate(() => [...document.querySelectorAll('#photosRoot [data-photos-open]')].every((b, i) => Number(b.dataset.photosOpen) === i))).toBe(true);
      // 날 머리줄 장수도 맞다(몰린 2,300장 + 흩어진 3장).
      await expect(page.locator(`#photosRoot [data-photos-day="${dayAt(400)}"] [data-photos-day-n]`)).toHaveText('· 2303장');
      expect(state.errors).toEqual([]);
    });

    test('깊이 내려가 사진을 열었다 닫아도 그 자리, 그사이 앞자리로 튀지 않는다', async ({ page }) => {
      const state = await fixture(page, photosOf(1500, { heap: 0, none: 0 }));
      await openPhotos(page);
      await (await screenFind(page)).fill('가짜풀');
      await expect(cells(page).first()).toBeVisible();
      const deep = page.locator('#photosRoot [data-photos-id="S00700"]');
      await expect.poll(async () => { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); return deep.count(); }).toBe(1);
      await deep.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(400); // 밑에서 이어 받던 묶음이 그려질 틈
      const before = (await deep.boundingBox()).y;
      await deep.click();
      const viewer = page.locator('.diary-viewer, [data-diary-viewer]').first();
      await expect(viewer).toBeVisible();
      await page.goBack();
      await expect(viewer).toBeHidden();
      expect(Math.abs((await deep.boundingBox()).y - before)).toBeLessThan(4);
      expect(state.errors).toEqual([]);
    });
  });
}

test.describe('폰 412 — 합쳐 찾기·날짜 막대·실패', () => {
  test.use({ viewport: { width: 412, height: 915 } });

  test('비슷한 말을 함께 찾아도 빠짐·겹침 없이 최신순(한 물음은 2000장을 넘고 한 물음은 듬성)', async ({ page }) => {
    const photos = [];
    for (let i = 0; i < 2600; i++) photos.push({ id: id('A', i), day: dayAt(1 + Math.floor(i / 2)), words: i % 7 ? ['가짜풀'] : ['가짜풀', '가짜나무'] });
    for (let i = 0; i < 300; i++) photos.push({ id: id('B', i), day: dayAt(2 + i * 6), words: ['가짜나무'] });
    const state = await fixture(page, photos, { also: ['가짜나무'] });
    await openPhotos(page);
    await (await screenFind(page)).fill('가짜풀');
    await expect(count(page)).toHaveText('찾은 사진 2,900장', { timeout: 15000 });
    await toEnd(page);
    const ids = await shownIds(page), by = new Map(photos.map(p => [p.id, p])), days = ids.map(x => by.get(x).day);
    expect(ids.length).toBe(2900);
    expect(new Set(ids).size).toBe(2900);
    expect(days).toEqual(days.slice().sort().reverse());
    expect(state.errors).toEqual([]);
  });

  test('비슷한 말이 늦게 와도 보던 자리 그대로, 새로 걸린 사진은 제 날짜에', async ({ page }) => {
    const photos = [];
    for (let i = 0; i < 1500; i++) photos.push({ id: id('A', i), day: dayAt(1 + Math.floor(i / 2)), words: ['가짜풀'] });
    for (let i = 0; i < 200; i++) photos.push({ id: id('B', i), day: dayAt(2 + i * 3), words: ['가짜나무'] });
    let go; const state = await fixture(page, photos, { also: ['가짜나무'], alsoWait: new Promise(ok => { go = ok; }) });
    await openPhotos(page);
    await (await screenFind(page)).fill('가짜풀');
    const deep = page.locator('#photosRoot [data-photos-id="A00500"]');
    await expect.poll(async () => { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); return deep.count(); }).toBe(1);
    await deep.evaluate(el => el.scrollIntoView({ block: 'start' }));
    await page.evaluate(() => window.scrollBy(0, -200));
    await page.waitForTimeout(400);
    const before = (await deep.boundingBox()).y;
    await expect(count(page)).toHaveText('찾은 사진 1,500장');
    go();
    await expect(count(page)).toHaveText('찾은 사진 1,700장');
    // 그 사이 같은 줄 앞에 한 장이 끼면 한 줄(약 100px)까지 밀릴 수 있다 — 맨 앞으로 튀지 않으면 된다.
    expect(Math.abs((await deep.boundingBox()).y - before)).toBeLessThan(130);
    await toEnd(page);
    const ids = await shownIds(page), by = new Map(photos.map(p => [p.id, p])), days = ids.map(x => by.get(x).day);
    expect(new Set(ids).size).toBe(1700);
    expect(days).toEqual(days.slice().sort().reverse());
    expect(state.errors).toEqual([]);
  });

  test('찍은 날 오래된 먼저로 바꿔도 끝까지 모두, 날짜 없음은 맨 끝', async ({ page }) => {
    const photos = photosOf(2300, { heap: 0, none: 30 }), state = await fixture(page, photos);
    await openPhotos(page);
    await (await screenFind(page)).fill('가짜풀');
    await expect(count(page)).toHaveText('찾은 사진 2,300장');
    await page.locator('[data-photos-sort]:visible').click();
    await page.locator('#photosSortMenu [data-sort-pick="taken_asc"]').click();
    await expect(cells(page).first()).toHaveAttribute('data-photos-id', /^S022/);
    await toEnd(page);
    const ids = await shownIds(page), by = new Map(photos.map(p => [p.id, p])), days = ids.slice(0, -30).map(x => by.get(x).day);
    expect(new Set(ids).size).toBe(2300);
    expect(days).toEqual(days.slice().sort());
    expect(ids.slice(-30).every(x => by.get(x).none)).toBe(true);
    expect(state.errors).toEqual([]);
  });

  test('오른쪽 날짜 막대: 찾은 사진의 달만, 아직 안 받은 옛 달로 가면 그 달이 맨 위에', async ({ page }) => {
    const state = await fixture(page, photosOf(3000, { heap: 0, none: 0 }));
    await openPhotos(page);
    await (await screenFind(page)).fill('가짜풀');
    await expect(count(page)).toHaveText('찾은 사진 3,000장');
    const rail = page.locator('#photosRoot [data-photos-rail]');
    await expect(rail).toBeVisible();
    const max = Number(await rail.getAttribute('aria-valuemax'));
    expect(max).toBeGreaterThan(25); // 찾은 사진 약 1000일 = 33달(받아 둔 목록의 달 눈금은 둘뿐)
    await rail.focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const key = '2025-02'; // 2026-10에서 20달 앞
    await expect.poll(() => page.evaluate(() => { const h = [...document.querySelectorAll('#photosRoot [data-photos-day]')].find(d => d.getBoundingClientRect().bottom > 0); return h?.dataset.photosDay.slice(0, 7); }), { timeout: 15000 }).toBe(key);
    await toEnd(page);
    expect((await shownIds(page)).length).toBe(3000);
    expect(state.errors).toEqual([]);
  });

  test('내려가다 못 받으면 실패 줄 + [다시] — 보던 사진은 그대로, 누르면 그 자리부터 이어진다', async ({ page }) => {
    const state = await fixture(page, photosOf(900, { heap: 0, none: 0 }));
    await openPhotos(page);
    await (await screenFind(page)).fill('가짜풀');
    await expect(count(page)).toHaveText('찾은 사진 900장');
    state.failLibrary = true;
    await expect.poll(async () => { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); return foot(page).textContent(); }, { timeout: 15000 }).toContain('사진을 찾지 못했어요');
    const n = await cells(page).count();
    expect(n).toBeGreaterThan(0);
    state.failLibrary = false;
    await foot(page).getByRole('button', { name: '다시' }).click();
    await toEnd(page);
    expect(new Set(await shownIds(page)).size).toBe(900);
    expect(state.errors).toEqual([]);
  });
});

// 요청 4838번 검사에서 본 것: 사진 화면이 아직 연결 상태를 기다리는 동안 찾는 말을 치면 그 말이 버려져 기다려도 결과가 나오지 않았다.
// 지킬 것: 준비되기 전에 친 말은 준비되는 대로 그 말로(마지막에 친 글로) 한 번 찾는다. 준비 전에는 '없음'이라고 하지 않는다.
const gate = () => { let open; const wait = new Promise(ok => { open = ok; }); return { wait, open }; };
for (const [name, width, height] of [SIZES[0], SIZES[2]]) {
  test.describe(`${name} — 준비되기 전에 친 찾는 말`, () => {
    test.use({ viewport: { width, height } });

    test('연결 상태가 늦어도 준비되는 대로 마지막에 친 말로 찾는다', async ({ page }) => {
      const status = gate(), state = await fixture(page, photosOf(300, { heap: 0, none: 0 }), { hold: { status: status.wait } });
      await openPhotos(page);
      const box = await screenFind(page);
      await box.fill('가짜');
      await box.fill('가짜풀');
      await expect.poll(() => (state.held || []).length).toBeGreaterThan(0);
      await page.waitForTimeout(700); // 손을 멈춘 뒤 묻는 때(0.4초)가 지나도록 — 고치기 전에는 여기서 친 말이 버려졌다
      expect(state.finds).toEqual([]);
      await expect(page.locator('#photosRoot')).not.toContainText('맞는 사진이 없어요');
      status.open();
      await expect(cells(page).first()).toBeVisible();
      await toEnd(page);
      await expect(foot(page)).toHaveText('찾은 사진 300장');
      expect(state.finds.map(x => x.p_words)).toEqual([['가짜풀']]);
      expect(state.errors).toEqual([]);
    });

    test('목록 첫 쪽이 늦어도 찾은 사진은 기다리지 않고 나온다', async ({ page }) => {
      const first = gate(), state = await fixture(page, photosOf(300, { heap: 0, none: 0 }), { hold: { library: first.wait } });
      await openPhotos(page);
      await expect.poll(() => (state.held || []).length).toBeGreaterThan(0);
      await (await screenFind(page)).fill('가짜풀');
      await expect(cells(page).first()).toBeVisible();
      first.open();
      await toEnd(page);
      await expect(foot(page)).toHaveText('찾은 사진 300장');
      expect(state.errors).toEqual([]);
    });

    test('준비되기 전에 친 말을 지우면 보통 목록, 찾지 않는다', async ({ page }) => {
      const status = gate(), recent = [{ id: 'R00001', day: dayAt(1), words: [] }];
      const state = await fixture(page, photosOf(30, { heap: 0, none: 0 }), { recent, hold: { status: status.wait } });
      await openPhotos(page);
      const box = await screenFind(page);
      await box.fill('가짜풀'); await box.fill('');
      status.open();
      await expect(page.locator('#photosRoot [data-photos-id="R00001"]')).toBeVisible();
      expect(state.finds).toEqual([]);
      expect(state.errors).toEqual([]);
    });

    test('연결 상태를 못 읽었다가 [다시]로 읽으면 쳐 둔 말로 찾는다', async ({ page }) => {
      const state = await fixture(page, photosOf(300, { heap: 0, none: 0 }));
      state.failStatus = true;
      await openPhotos(page);
      const again = page.locator('#photosRoot [data-photos-retry]');
      await expect(again).toBeVisible({ timeout: 20000 });
      await (await screenFind(page)).fill('가짜풀');
      await expect(again).toBeVisible();
      state.failStatus = false;
      await again.click();
      await expect(cells(page).first()).toBeVisible();
      await toEnd(page);
      await expect(foot(page)).toHaveText('찾은 사진 300장');
      expect(state.errors).toEqual([]);
    });
  });
}

// 구글 드라이브 연결 상태 답만 늦을 때: 원드라이브에서 찾은 사진은 그 답을 기다리지 않고 나오고, 드라이브 사진은 나중에 더해진다(나온 칸은 그대로).
const driveItem = (gid, day) => ({ id: gid, folder: 'GF1', name: `${gid}.jpg`, video: false, size_bytes: 7, taken_at: `${day}T03:00:00Z`, approx: false, day });
const DRIVE_HITS = [driveItem('GMID1', dayAt(5)), driveItem('GOLD1', dayAt(2000))];
// 칸이 빠지거나 '없어요'가 잠깐이라도 보였는지, 밑 줄이 바뀐 차례를 적는다.
const watch = page => page.evaluate(() => {
  const root = document.querySelector('#photosRoot'), log = window.findLog = { gone: 0, none: 0, foot: [] };
  const look = () => {
    if (/맞는 사진이 없어요|사진이 없어요|연결된 클라우드가 없어요/.test(root.textContent)) log.none++;
    const f = root.querySelector('[data-photos-foot]'), t = f ? (f.querySelector('[data-wait]') ? '기다림' : f.textContent.trim()) : '';
    if (t && log.foot.at(-1) !== t) log.foot.push(t);
  };
  new MutationObserver(list => {
    for (const m of list) for (const n of m.removedNodes) if (n.nodeType === 1 && (n.matches('[data-photos-id]') || n.querySelector('[data-photos-id]'))) log.gone++;
    look();
  }).observe(root, { childList: true, subtree: true, characterData: true });
});
const seen = page => page.evaluate(() => window.findLog);
for (const [name, width, height] of [SIZES[0], SIZES[2]]) {
  test.describe(`${name} — 구글 드라이브 답만 늦을 때`, () => {
    test.use({ viewport: { width, height } });

    test('드라이브 답 5초 지연: 찾은 사진이 먼저 나오고, 드라이브 사진은 나온 칸을 그대로 둔 채 더해진다', async ({ page }) => {
      const wait = gate(), state = await fixture(page, photosOf(40, { heap: 0, none: 0 }), { drive: { wait: wait.wait, hits: DRIVE_HITS } });
      await openPhotos(page);
      await expect.poll(() => state.driveAsked).toBe(true);
      const late = setTimeout(wait.open, 5000);
      const box = await screenFind(page);
      await watch(page);
      await box.fill('가짜풀');
      await expect(foot(page)).toHaveText('찾은 사진 40장', { timeout: 4000 });
      expect(state.driveKnown).toBeUndefined(); // 드라이브 답보다 먼저
      await page.evaluate(() => { for (const b of document.querySelectorAll('#photosRoot [data-photos-id]')) b.keepMark = true; });
      await expect(foot(page)).toHaveText('찾은 사진 42장', { timeout: 15000 });
      clearTimeout(late);
      const ids = await shownIds(page);
      expect(ids.at(-1)).toBe('gd:GOLD1');
      expect(ids.indexOf('gd:GMID1')).toBeGreaterThan(0);
      expect(ids.indexOf('gd:GMID1')).toBeLessThan(40);
      await page.waitForTimeout(1200); // 뒤이은 드라이브 목록 새로 받기·다시 묻기까지
      expect(await page.evaluate(() => [...document.querySelectorAll('#photosRoot [data-photos-id]')].filter(b => b.keepMark).length)).toBe(40);
      expect(await page.evaluate(() => [...document.querySelectorAll('#photosRoot [data-photos-open]')].every((b, i) => Number(b.dataset.photosOpen) === i && b.querySelector('.photos-src-mark')))).toBe(true);
      expect(await seen(page)).toEqual({ gone: 0, none: 0, foot: ['기다림', '찾은 사진 40장', '찾은 사진 42장'] });
      expect(state.errors).toEqual([]);
    });

    test('드라이브 답이 안 와도 준비 전에 친 말로 찾은 사진이 끝까지 나온다', async ({ page }) => {
      const status = gate(), never = gate(), state = await fixture(page, photosOf(300, { heap: 0, none: 0 }), { hold: { status: status.wait }, drive: { wait: never.wait, hits: [] } });
      await openPhotos(page);
      await (await screenFind(page)).fill('가짜풀');
      await expect.poll(() => (state.held || []).length).toBeGreaterThan(0);
      await watch(page);
      status.open();
      await expect(cells(page).first()).toBeVisible({ timeout: 4000 });
      await toEnd(page);
      await expect(foot(page)).toHaveText('찾은 사진 300장');
      expect(state.driveKnown).toBeUndefined();
      expect(state.finds.length).toBe(1);
      expect(await seen(page)).toMatchObject({ gone: 0, none: 0 });
      expect(state.errors).toEqual([]);
      never.open();
    });

    test('원드라이브에 맞는 사진이 없으면 드라이브까지 다 본 뒤에 정한다', async ({ page }) => {
      const wait = gate(), state = await fixture(page, photosOf(10, { heap: 0, none: 0 }), { drive: { wait: wait.wait, hits: DRIVE_HITS } });
      await openPhotos(page);
      await expect.poll(() => state.driveAsked).toBe(true);
      const box = await screenFind(page);
      await watch(page);
      await box.fill('없는말');
      await expect.poll(() => state.finds.length).toBe(1);
      await page.waitForTimeout(500);
      await expect(foot(page).locator('[data-wait]')).toBeVisible();
      wait.open();
      await expect(foot(page)).toHaveText('찾은 사진 2장');
      expect(await seen(page)).toEqual({ gone: 0, none: 0, foot: ['기다림', '찾은 사진 2장'] });
      await box.fill('');
      await expect(page.locator('#photosRoot [data-photos-id^="gd:"]')).toHaveCount(0);
      expect(state.errors).toEqual([]);
    });

    test('원드라이브도 안 쓰면 드라이브 답을 기다렸다 찾고, 정말 없으면 그때 없어요', async ({ page }) => {
      const wait = gate(), drive = { wait: wait.wait, hits: DRIVE_HITS }, state = await fixture(page, [], { noOne: true, drive });
      await openPhotos(page);
      await expect.poll(() => state.driveAsked).toBe(true);
      const box = await screenFind(page);
      await watch(page);
      await box.fill('가짜풀');
      await page.waitForTimeout(700);
      expect(state.finds).toEqual([]);
      expect((await seen(page)).none).toBe(0);
      wait.open();
      await expect(foot(page)).toHaveText('찾은 사진 2장');
      expect((await seen(page)).none).toBe(0);
      drive.hits = [];
      await box.fill('없는말');
      await expect(foot(page)).toHaveText(/사진이 없어요/);
      expect(state.errors).toEqual([]);
    });
  });
}
