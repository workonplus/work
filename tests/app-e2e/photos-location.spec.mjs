// 위치 없는 사진에 위치 넣기(이슈 5619번, 설계 docs/design/photo-location.md, 고른 모양 docs/design/approved/photo-location.md): [지도] 끝 줄 → 묶음·날짜 격자 → 고르기 → 위치 창 → 넣기·되돌리기 → 정보 칸.
// 지도는 가짜 부품(helpers/fake-maps.mjs), 사진·좌표·장소 이름·날짜·카메라 이름은 모두 가짜. 서버 함수(넣기·지도 줄)는 진짜와 같은 규칙으로 흉내 낸다(1,000줄까지, 한 줄이라도 안 되면 모두 거절, 답은 넣기 전 값).
import {test, expect} from '@playwright/test';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {routeFakeMaps, fakeView} from './helpers/fake-maps.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const t0 = (day, hm) => Date.parse(`${day}T${hm}:00+09:00`), dayOf = t => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
const A = [10.001, 20.001], B = [10.02, 20.02];
const row = (id, name, t, at = [null, null], size = 100) => [id, name, t, dayOf(t), ...at, size, 40, 30, false, false];
const CELL_A = 's3y0zhs', CELL_B = 's3y1p84', NAMES = {[CELL_A]: '가상시 가상구 가짜동', [CELL_B]: '가상시 가상구 샘동'};
// 묶음 둘(카메라 big장 · 같은 카메라 다른 날 60장) + 낱장 여섯(사흘) + 위치 있는 사진 다섯.
function photos(big = 70) {
  const run = (n, day, step) => Array.from({length: n}, (_, i) => row(`G${day.slice(5, 7)}-${i}`, `GSA_${String(i).padStart(4, '0')}.JPG`, t0(day, '10:10') + Math.round(i * step), undefined, 5000 + i));
  return [...run(big, '2026-11-14', 8 * 3600000 / big), ...run(60, '2026-08-02', 60000),
    ...[['L1', '2026-11-14', '09:00'], ['L2', '2026-12-01', '09:00'], ['L3', '2026-12-01', '09:30'], ['L4', '2026-12-01', '10:00'], ['L5', '2025-03-05', '09:00'], ['L6', '2025-03-05', '10:00']].map(([id, d, h], i) => row(id, `2026000${i}.jpg`, t0(d, h), undefined, 200 + i)),
    ...[1, 2, 3].map(i => row(`A${i}`, `a${i}.jpg`, t0('2026-10-0' + i, '12:00'), A, 300 + i)), ...[1, 2].map(i => row(`B${i}`, `b${i}.jpg`, t0('2026-10-1' + i, '12:00'), B, 400 + i))];
}
// 제안 시험 자료(4단계): 하루 두 곳(C 12시 · D 16시)에 걸친 카메라 묶음, 낱장 셋(1시간 안 · 3시간 안 · 3시간 넘게), 시계가 8시간 틀려 밤으로 적힌 묶음 96장(그날 C에서 낮에 찍은 사진 셋).
const C = [10.001, 127.001], D = [10.05, 127.05]; NAMES['wcf2cux'] = '가상시 나란구 숲속동'; NAMES['wcf35jd'] = '가상시 나란구 언덕동';
const hints = () => [...Array.from({length: 300}, (_, i) => row(`H${i}`, `GSA_${String(i).padStart(4, '0')}.JPG`, t0('2026-11-14', '11:30') + i * 60000, undefined, 7000 + i)),
  ...Array.from({length: 96}, (_, i) => row(`N${i}`, `YMB_${String(i).padStart(4, '0')}.JPG`, t0('2026-10-20', '23:05') + i * 84000, undefined, 8000 + i)),
  ...[['S1', '2026-12-01', '12:30'], ['S2', '2026-12-01', '14:30'], ['S3', '2026-12-01', '19:00'], ['S4', '2026-12-03', '09:00']].map(([id, d, h], i) => row(id, `2026000${i}.jpg`, t0(d, h), undefined, 200 + i)), row('S5', 'Screenshot_1.png', t0('2026-12-01', '12:31'), undefined, 290),
  ...[['R1', '2026-11-14', '12:00', C], ['R2', '2026-11-14', '16:00', D], ['R3', '2026-12-01', '12:00', C], ['R4', '2026-10-20', '15:25', C], ['R5', '2026-10-20', '16:00', C], ['R6', '2026-10-20', '17:00', C]].map(([id, d, h, p], i) => row(id, `r${i}.jpg`, t0(d, h), p, 600 + i))];
const svg = seed => { const h = [...String(seed)].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % 360; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90" width="180" height="180"><rect width="90" height="90" fill="hsl(${h},30%,74%)"/><path d="M0 70 L28 40 L48 60 L64 46 L90 72 V90 H0Z" fill="hsl(${(h + 160) % 360},24%,48%)"/></svg>`; };
const shot = async (page, name) => { if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/${name}.png`}); };

async function start(page, width, {app = width < 1200, points = photos(), old = false, mine = {}, fail = null, slow = 0, phone = [], extra = null, map = true, names = NAMES, nameWait = null} = {}) {
  const db = new Map(Object.entries(mine)), sent = [], seen = {reads: [], gets: [], failRead: () => false};
  const rowNow = x => { const m = db.get(x[0]); return old ? x.slice(0, 10) : x[4] === null && m ? [...x.slice(0, 4), m[0], m[1], ...x.slice(6, 10), true] : x; };
  const {state} = await phonePhotosFixture(page, {app, can: {places: true}, extra, before: async () => {
    await routeFakeMaps(page);
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES.filter(f => f !== 'full_app'), 'full_app']}));
    await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_photo_place'), r => {
      const fn = new URL(r.request().url()).pathname.split('/').pop(), body = r.request().postDataJSON() || {};
      if (fn === 'app_photo_place_names_read') return r.fulfill({json: {names: Object.entries(names).map(([c, n]) => [c, n, null]), left: 200}});
      seen.reads.push(body); if (seen.failRead(body)) return r.fulfill({status: 500, json: {message: 'x'}});
      const rows = points.map(rowNow).filter(x => (body.p_all || x[4] !== null) && (!body.p_after || x[0] > body.p_after)).sort((a, b) => (a[0] < b[0] ? -1 : 1)), part = rows.slice(0, body.p_limit);
      return r.fulfill({json: {on: true, none: body.p_after ? null : points.map(rowNow).filter(x => x[4] === null).length, next: part.length === body.p_limit ? part.at(-1)[0] : null, rows: part}});
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_user_places_put', async r => {
      const rows = r.request().postDataJSON().p_rows; sent.push(rows); if (slow) await new Promise(ok => setTimeout(ok, slow));
      const how = fail?.(sent.length, points); if (how === 'cut') return r.abort();
      const by = new Map(points.map(x => [x[0], x]));
      if (rows.length > 1000 || new Set(rows.map(x => x[0])).size !== rows.length) return r.fulfill({status: 400, json: {message: 'PHOTO_PLACES_BAD_INPUT'}});
      if (rows.some(([id]) => !by.has(id) || by.get(id)[4] !== null)) return r.fulfill({status: 400, json: {message: 'PHOTO_PLACES_NOT_ELIGIBLE'}});
      const back = rows.map(([id]) => [id, ...(db.get(id) || [null, null])]);
      for (const [id, la, lo] of rows) if (la === null) db.delete(id); else db.set(id, [+la.toFixed(5), +lo.toFixed(5)]);
      return how === 'lost' ? r.abort() : r.fulfill({json: back});
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_user_places', r => {
      const q = new URL(r.request().url()).searchParams; seen.gets.push(q.toString()); if (old) return r.fulfill({status: 404, json: {message: 'x'}});
      const list = [...new Map([...db.values()].map(v => [v.join(), v])).values()];
      return r.fulfill({json: list.map(([lat, lon]) => ({lat, lon, updated_at: '2026-12-01T00:00:00Z'}))});
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/photo-places', async r => {
      const body = r.request().postDataJSON(); if (body.action === 'config') return r.fulfill({json: {ok: true, on: true, names: true, key: 'synthetic-browser-key', map_id: 'DEMO_MAP_ID'}});
      await nameWait; return r.fulfill({json: {ok: true, on: true, names: body.cells.map(c => [c, '가상시 먼동']), left: 100, stopped: false}});
    });
    await page.route(u => u.hostname === 'od-thumb.example.test', r => r.fulfill({contentType: 'image/svg+xml', headers: {'access-control-allow-origin': '*'}, body: svg(new URL(r.request().url()).pathname)}));
    await page.route(u => u.pathname.includes('/__phone/') && u.pathname.endsWith('/places'), r => r.fulfill({json: {ok: true, loc: true, run: false, left: 0, rows: phone}}));
  }});
  await openPhotos(page, width);
  const root = page.locator('#photosRoot'), sel = page.locator('[data-sf-tools="photos"] [data-photos-view]');
  await expect(sel).toBeVisible(); if (map) { await sel.selectOption('map'); await expect(root.locator('[data-photos-places]')).toBeVisible(); }
  const c = {page, root, sel, state, db, sent, seen, points, go: root.locator('[data-pl-noloc]'), total: root.locator('[data-nl-total]'), cells: root.locator('[data-photos-noloc] [data-photos-open]'), win: page.locator('#photosPlacePick'), say: page.locator('#photosPlacePick .photos-pk-say'), ok: page.locator('#photosPlacePick [data-sfm-ok]'), note: page.locator('#kptuNotice'), bar: root.locator('[data-photos-noloc-act]')};
  c.open = async () => { await c.go.click(); await expect(c.root.locator('[data-photos-noloc]')).toBeVisible(); };
  c.often = name => c.win.locator('[data-pk-spot="often"]', {hasText: name});
  return c;
}
const phoneUse = (width, height = 860) => ({userAgent: ANDROID, viewport: {width, height}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
const inside = async (page, l) => { const b = await l.boundingBox(), w = await page.evaluate(() => [innerWidth, innerHeight]); expect(b.x).toBeGreaterThanOrEqual(-0.5); expect(b.x + b.width).toBeLessThanOrEqual(w[0] + 0.5); expect(b.y).toBeGreaterThanOrEqual(-0.5); expect(b.y + b.height).toBeLessThanOrEqual(w[1] + 0.5); };
const side = async (page, l) => { const b = await l.boundingBox(), w = await page.evaluate(() => innerWidth); expect(b.x).toBeGreaterThanOrEqual(-0.5); expect(b.x + b.width).toBeLessThanOrEqual(w + 0.5); };
const barTop = page => page.evaluate(() => Math.min(innerHeight, ...[...document.querySelectorAll('nav.mobile-tabs, .menu-sub-tabs-dock')].filter(n => n.getClientRects().length && getComputedStyle(n).position === 'fixed').map(n => n.getBoundingClientRect().top)));

for (const width of [1280, 884, 690, 412]) {
  test.describe(`폭 ${width}`, () => {
    test.use(width >= 1200 ? {viewport: {width, height: 860}, timezoneId: 'Asia/Seoul'} : phoneUse(width));
    test(`묶음(큰 것부터) → 위치 창 → 접힌 것까지 모두 들어감 → 지도 장수도 같음 → 되돌리기 (${width})`, async ({page}) => {
      const c = await start(page, width, {points: photos(1234)});
      await expect(c.root.locator('[data-pl-line]')).toContainText('장소 2곳'); await expect(c.go).toHaveText('위치 없는 사진 1,300장'); await shot(page, `loc-map-${width}`);
      await c.open(); await expect(c.total).toHaveText('1,300장'); await expect(c.sel).toHaveValue('map');
      const runs = c.root.locator('[data-nl-run]'); await expect(runs).toHaveCount(2); await expect(runs.nth(0)).toContainText('GSA 카메라1,234장 · 10:10~18:09'); await expect(runs.nth(1)).toContainText('60장');
      await expect(c.root.locator('[data-nl-mode="run"]')).toHaveText('묶음 2'); await expect(c.root.locator('[data-nl-mode="run"]')).toHaveAttribute('aria-pressed', 'true');
      // 접힌 묶음은 꽉 찬 두 줄: 마지막 칸이 +n.
      const grid = c.root.locator('[data-nl-part]').first(), look = await grid.evaluate(g => { const r = [...g.children].map(x => x.getBoundingClientRect()); return {tops: new Set(r.map(x => Math.round(x.top))).size, n: g.children.length, cols: getComputedStyle(g).gridTemplateColumns.split(' ').length, last: g.lastElementChild.textContent}; });
      expect([look.tops, look.n]).toEqual([2, look.cols * 2]); expect(look.last).toBe(`+${(1234 - look.n + 1).toLocaleString('ko-KR')}`);
      await expect.poll(() => grid.locator('img').first().evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true); await shot(page, `loc-run-${width}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await runs.nth(0).getByRole('button', {name: /위치 넣기/}).click(); await expect(c.win).toBeVisible(); await expect(c.win.locator('h2')).toHaveText('위치 넣기'); await expect(c.ok).toBeDisabled();
      await expect(c.win.locator('[data-pk-scope]')).toHaveText(['이 묶음 1,234', '이날 전체 1,235', 'GSA 모두(2일) 1,294']);
      await expect(c.win.locator('[data-fake-mark]').first()).toBeVisible(); for (const l of [c.win.locator('.sfm-card'), c.ok, c.win.locator('[data-pk-map]')]) await inside(page, l);
      const list = await c.win.locator('.photos-pk-list').boundingBox(), map = await c.win.locator('[data-pk-map]').boundingBox(); if (width >= 600) expect(map.x).toBeGreaterThanOrEqual(list.x + list.width - 1); else expect(map.y).toBeGreaterThanOrEqual(list.y + list.height - 1); expect(map.height).toBeGreaterThan(200);
      await c.often('샘동').click(); await expect(c.say).toHaveText('1,234장에 가상시 가상구 샘동'); await expect(c.ok).toBeEnabled(); await shot(page, `loc-pick-${width}`);
      await c.win.locator('[data-pk-scope="head"]').click(); await expect(c.say).toHaveText('1,294장에 가상시 가상구 샘동'); await c.win.locator('[data-pk-scope="run"]').click();
      expect(c.sent, '누르지 않으면 쓰기 요청 0번').toEqual([]);
      await c.ok.click(); await expect(c.win).toHaveCount(0); await expect(c.note).toContainText('1,234장을 가상시 가상구 샘동에 넣었어요'); await expect(c.total).toHaveText('66장'); await expect(runs).toHaveCount(1); await shot(page, `loc-done-${width}`);
      expect(c.sent.map(x => x.length)).toEqual([1000, 234]); expect(c.db.size).toBe(1234); expect(c.db.get('G11-700')).toEqual([10.02, 20.02]);
      await c.root.locator('[data-photos-place-back]').click(); await expect(c.go).toHaveText('위치 없는 사진 66장');
      if (width < 600) await c.root.locator('[data-pl-line]').click(); await expect(c.root.locator('[data-pl-place]').first()).toContainText('1,236장'); await expect(c.root.locator('[data-pl-place]').first()).toContainText('샘동');
      await c.note.getByRole('button', {name: '되돌리기'}).click(); await expect(c.go).toHaveText('위치 없는 사진 1,300장'); await expect.poll(() => c.db.size).toBe(0); expect(c.state.errors).toEqual([]);
    });
  });
}

test.describe('폰 412', () => {
  test.use(phoneUse(412));
  const hold = async (page, l) => { const b = await l.boundingBox(), touch = await page.context().newCDPSession(page), p = [{x: b.x + b.width / 2, y: b.y + b.height / 2}]; await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: p}); await expect(page.locator('[data-photos-noloc-act]'), '0.5초 누르면 손을 떼기 전에 켜진다').toBeVisible(); await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); };

  test('꾹 눌러 고르기 → 막대 한 줄(하단바 위) → 지도 누르기 → 넣기. 뒤로가기는 창 → 고르기 → 격자 → 지도 → 사진 한 겹씩', async ({page}) => {
    const c = await start(page, 412); await c.open(); await c.root.locator('[data-nl-mode="all"]').click(); await expect(c.root.locator('[data-nl-day]')).toHaveCount(4);
    await expect(c.root.locator('[data-nl-day] .photos-day b')).toHaveText(['12월 1일', '11월 14일', '8월 2일', '2025년 3월 5일']); await expect(c.root.locator('[data-nl-day="2026-11-14"] [data-nl-part]')).toHaveCount(2);
    await hold(page, c.cells.first()); await expect(c.bar).toBeVisible(); await expect(c.bar).toContainText('1개 선택됨'); await expect(c.root.locator('[data-photos-sel]')).toBeHidden(); await expect(c.root.locator('[data-photos-act]')).toBeHidden();
    const b = await c.bar.boundingBox(); expect(b.y + b.height).toBeLessThanOrEqual(await barTop(page) + 0.5); expect(b.height).toBeLessThan(60);
    await c.root.locator('[data-nl-pick="2026-12-01"]').click(); await expect(c.bar).toContainText('3개 선택됨'); await expect(c.root.locator('[data-nl-pick="2026-12-01"]')).toHaveAttribute('aria-pressed', 'true'); await shot(page, 'loc-sel-412');
    await c.bar.getByRole('button', {name: '위치 넣기'}).click(); await expect(c.win).toBeVisible();
    await page.goBack(); await expect(c.win).toHaveCount(0); await expect(c.bar).toContainText('3개 선택됨');
    await page.goBack(); await expect(c.bar).toBeHidden(); await expect(c.root.locator('[data-photos-noloc]')).toBeVisible();
    await page.goBack(); await expect(c.root.locator('[data-photos-places]')).toBeVisible(); await page.goBack(); await expect(c.sel).toHaveValue('all');
    // 다시 들어와 전체 선택 → 지도 누르기
    await c.sel.selectOption('map'); const view = await fakeView(page); await c.open(); await c.root.locator('[data-nl-mode="all"]').click(); await hold(page, c.cells.first()); await c.bar.getByRole('checkbox', {name: '전체 선택'}).click(); await expect(c.bar).toContainText('136개 선택됨'); await c.bar.getByRole('checkbox', {name: '전체 선택'}).click(); await expect(c.bar).toContainText('0개 선택됨'); await expect(c.bar.getByRole('button', {name: '위치 넣기'})).toBeDisabled();
    await c.cells.nth(1).click(); await c.bar.getByRole('button', {name: '위치 넣기'}).click(); const m = await c.win.locator('[data-pk-map]').boundingBox(); await expect(c.win.locator('[data-fake-mark]').first()).toBeVisible();
    await page.mouse.click(m.x + 30, m.y + 40); await expect(c.say).toHaveText('1장에 가상시 먼동'); await expect(c.win.locator('.photos-pl-drop')).toHaveCount(1); await shot(page, 'loc-tap-412');
    await c.ok.click(); await expect(c.note).toContainText('1장을 가상시 먼동에 넣었어요'); await expect(c.total).toHaveText('135장'); expect(c.sent).toHaveLength(1); expect(c.sent[0]).toHaveLength(1); await expect(c.bar).toBeHidden();
    await page.goBack(); await expect(c.go).toHaveText('위치 없는 사진 135장'); expect(await fakeView(page), '지도는 하나, 보던 자리 그대로').toEqual(view); expect(c.state.errors).toEqual([]);
  });

  test('넣은 뒤 보던 자리 그대로(있던 칸은 다시 만들지 않음), 접었다 펴도 고른 사진·위치가 남는다', async ({page}) => {
    const c = await start(page, 412); await c.open(); await c.root.locator('[data-nl-mode="all"]').click();
    const keep = c.root.locator('[data-photos-id="L5"]'); await keep.scrollIntoViewIfNeeded(); await keep.evaluate(e => { window.__keep = e; });
    await hold(page, c.root.locator('[data-photos-id="L6"]')); await c.bar.getByRole('button', {name: '위치 넣기'}).click(); await c.often('가짜동').click();
    await page.setViewportSize({width: 690, height: 860}); await expect(c.say).toHaveText('1장에 가상시 가상구 가짜동'); await expect(c.win.locator('[data-pk-spot][aria-pressed="true"]')).toHaveCount(1); await page.setViewportSize({width: 412, height: 860}); await expect(c.bar).toContainText('1개 선택됨');
    const y = await page.evaluate(() => scrollY); expect(y).toBeGreaterThan(0); await c.ok.click(); await expect(c.root.locator('[data-photos-id="L6"]')).toHaveCount(0); expect(await keep.evaluate(e => e === window.__keep)).toBe(true); expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(60); expect(c.state.errors).toEqual([]);
  });

  test('같은 사진의 폰 사본에 위치가 있으면 위치 없는 사진이 아니고, 폰에만 있는 것은 아직 못 넣는다고 적는다(지도 장수 = 화면 장수)', async ({page}) => {
    const t = t0('2026-12-01', '09:00'), c = await start(page, 412, {phone: [['21', '20260001.jpg', t, '2026-12-01', ...B, 201, 40, 30, false], ['22', 'IMG_22.jpg', t + 86400000, '2026-12-02', null, null, 999, 40, 30, false]]});
    await expect(c.go).toHaveText('위치 없는 사진 136장'); await c.open(); await expect(c.total).toHaveText('136장'); await expect(c.root.locator('.photos-nl-phone')).toHaveText('폰에만 있는 사진 1장은 아직 여기서 넣을 수 없어요');
    await c.root.locator('[data-nl-mode="all"]').click(); await expect(c.root.locator('[data-photos-id="L2"]')).toHaveCount(0); await expect(c.root.locator('[data-photos-id="L3"]')).toHaveCount(1); expect(c.state.errors).toEqual([]);
  });

  test('정보 칸: 없음 [넣기] → 이름 · 내가 넣음 · [바꾸기] [지우기]. 원본에 적는다는 말은 아직 없다. 원래 위치가 있는 사진에는 단추가 없다', async ({page}) => {
    const c = await start(page, 412); await c.open(); await c.root.locator('[data-nl-mode="all"]').click(); await c.cells.first().click();
    const view = page.locator('[data-diary-viewer]').first(), spot = view.locator('[data-photos-spot]'); await expect(view).toBeVisible();
    await view.getByRole('button', {name: '메뉴', exact: true}).click(); await page.locator('#photoBarMenu').getByRole('button', {name: '정보', exact: true}).click(); await expect(spot).toHaveText('없음넣기'); await shot(page, 'loc-info-none-412');
    await spot.getByRole('button', {name: '위치 넣기'}).click(); await expect(c.win).toBeVisible(); await c.often('샘동').click(); await c.ok.click(); await expect(spot).toHaveText('가상시 가상구 샘동내가 넣음바꾸기지우기'); await expect(view).not.toContainText('원본에'); await shot(page, 'loc-info-mine-412');
    await spot.getByRole('button', {name: '위치 바꾸기'}).click(); await expect(c.win.locator('h2')).toHaveText('위치 바꾸기'); await c.often('가짜동').click(); await c.ok.click(); await expect(spot).toContainText('가짜동'); await expect.poll(() => c.db.size && [...c.db.values()][0]).toEqual([10.001, 20.001]);
    await spot.getByRole('button', {name: '위치 지우기'}).click(); await expect(spot).toHaveText('없음넣기'); await expect.poll(() => c.db.size).toBe(0); await expect(c.note).toContainText('1장의 위치를 지웠어요');
    await c.note.getByRole('button', {name: '되돌리기'}).click(); await expect(spot).toContainText('가짜동'); await expect.poll(() => c.db.size).toBe(1);
    await page.goBack(); await expect(view).toHaveCount(0); await expect(c.total).toHaveText('135장'); await page.goBack(); await expect(c.go).toHaveText('위치 없는 사진 135장'); expect(c.state.errors).toEqual([]);
  });

  test('정보 칸: 지도를 안 열고 [사진]에서 열어도, [위치 없는 사진]을 지나온 뒤에도 같은 답(넣을 것 · 원래 위치 · 폰 사본 위치 · 밖에서 고친 위치). 한 장만 묻는다', async ({page}) => {
    const od = (id, name, day, at, size) => row(id, name, Date.parse(`${day}T03:00:00Z`), at, size), own = [od('O1', 'a.jpg', '2026-10-30', undefined, 111), od('O2', 'b.jpg', '2026-10-28', A, 222), od('O3', 'IMG_9.jpg', '2026-10-26', undefined, 999)];
    const c = await start(page, 412, {points: [...photos(), ...own], phone: [['9', 'IMG_9.jpg', Date.parse('2026-10-26T03:00:00Z'), '2026-10-26', ...B, 999, 40, 30, false]], map: false});
    const view = page.locator('[data-diary-viewer]').first(), spot = view.locator('[data-photos-spot]');
    const look = async id => { await c.root.locator(`[data-photos-id="${id}"]`).first().click(); await expect(view).toBeVisible(); await view.getByRole('button', {name: '메뉴', exact: true}).click(); await page.locator('#photoBarMenu').getByRole('button', {name: '정보', exact: true}).click(); };
    const all = async () => { for (const [id, text] of [['O1', '없음넣기'], ['O2', '가상시 가상구 가짜동'], ['O3', '가상시 가상구 샘동']]) { await look(id); await expect(spot, id).toHaveText(text); await page.goBack(); await expect(view).toHaveCount(0); } };
    await all(); expect(c.seen.reads.length, '한 장씩 세 번').toBe(3); expect(c.seen.reads.every(r => r.p_all && r.p_limit <= 20 && r.p_after)).toBe(true);
    await c.sel.selectOption('map'); await c.open(); await page.goBack(); await c.sel.selectOption('all'); await all();
    // 여기서 바로 넣고 되돌려도 지도 장수와 맞는다.
    await look('O1'); await spot.getByRole('button', {name: '위치 넣기'}).click(); await c.often('샘동').click(); await c.ok.click(); await expect(spot).toHaveText('가상시 가상구 샘동내가 넣음바꾸기지우기'); await expect.poll(() => c.db.size).toBe(1); expect(c.state.errors).toEqual([]);
  });

  test('정보 칸에서 바로 넣기(지도를 연 적 없음): 넣은 사진만 지도에 더해지고 장수가 맞다. 밖에서 원본 위치를 고치면 정보 칸도 원본을 말한다', async ({page}) => {
    const own = row('O1', 'a.jpg', Date.parse('2026-10-30T03:00:00Z'), undefined, 111), c = await start(page, 412, {points: [...photos(), own], mine: {}, map: false});
    const view = page.locator('[data-diary-viewer]').first(), spot = view.locator('[data-photos-spot]'), info = async () => { await c.root.locator('[data-photos-id="O1"]').first().click(); await view.getByRole('button', {name: '메뉴', exact: true}).click(); await page.locator('#photoBarMenu').getByRole('button', {name: '정보', exact: true}).click(); };
    await info(); await spot.getByRole('button', {name: '위치 넣기'}).click(); await c.often('샘동').click(); await c.ok.click(); await expect(spot).toContainText('샘동내가 넣음'); await page.goBack(); await expect(view).toHaveCount(0);
    await c.sel.selectOption('map'); await expect(c.go).toHaveText('위치 없는 사진 136장'); await expect.poll(() => c.db.size).toBe(1);
    own[4] = A[0]; own[5] = A[1]; await page.evaluate(() => window.KPTUPhotos.refresh()); await c.sel.selectOption('all'); await info(); await expect(spot).toHaveText('가상시 가상구 가짜동'); expect(c.state.errors).toEqual([]);
  });

  test('못 읽으면 [다시]와 함께 ‹ 지도가 있다', async ({page}) => {
    const c = await start(page, 412); c.seen.failRead = b => b.p_all; await c.go.click(); await expect(c.root.locator('[data-nl-retry]')).toBeVisible(); await shot(page, 'loc-fail-412'); const back = c.root.locator('[data-photos-place-back]'); await expect(back).toBeVisible();
    c.seen.failRead = () => false; await c.root.locator('[data-nl-retry]').click(); await expect(c.total).toHaveText('136장'); await back.click(); await expect(c.root.locator('[data-photos-places]')).toBeVisible();
    await page.goBack(); await expect(c.sel).toHaveValue('all'); expect(c.state.errors.filter(x => !/photo_places|500/.test(x))).toEqual([]);
  });

  test('고르는 동안 묶음 줄 [위치 넣기]는 쉬고 아래 막대 하나가 고른 것만 넣는다', async ({page}) => {
    const c = await start(page, 412); await c.open(); const put = c.root.locator('[data-nl-put]').first(); await expect(put).toBeEnabled(); await hold(page, c.cells.first()); await expect(put).toBeDisabled(); await shot(page, 'loc-sel-run-412');
    await c.bar.getByRole('button', {name: '위치 넣기'}).click(); await c.often('샘동').click(); await expect(c.say).toHaveText('1장에 가상시 가상구 샘동'); await page.goBack(); await page.goBack(); await expect(c.bar).toBeHidden(); await expect(put).toBeEnabled(); expect(c.state.errors).toEqual([]);
  });

  test('창 단추 줄이 카드 끝에 붙고(빈 띠 없음), 묶음을 연 채 폭을 바꿔도 접힌 묶음은 꽉 찬 두 줄, 344에서 넓이 고르기 글이 잘리지 않는다', async ({page}) => {
    const c = await start(page, 412, {points: photos(1234)}); await c.open(); const grid = c.root.locator('[data-nl-part]').first(), look = () => grid.evaluate(g => [new Set([...g.children].map(x => Math.round(x.getBoundingClientRect().top))).size, g.children.length % getComputedStyle(g).gridTemplateColumns.split(' ').length]);
    for (const w of [412, 884, 690, 344]) { await page.setViewportSize({width: w, height: 860}); await expect.poll(look, `폭 ${w}`).toEqual([2, 0]); }
    await c.root.locator('[data-nl-put]').first().click(); await expect(c.win.locator('[data-fake-mark]').first()).toBeVisible();
    for (const w of [344, 412, 690]) {
      await page.setViewportSize({width: w, height: 860});
      const g = await c.win.evaluate(m => { const box = q => m.querySelector(q).getBoundingClientRect(), b = [...m.querySelectorAll('[data-pk-scope]')]; return {gap: box('.sfm-card').bottom - box('.sfm-foot').bottom, over: b.map(x => x.scrollWidth - x.clientWidth), right: b.at(-1).getBoundingClientRect().right, row: new Set(b.map(x => Math.round(x.getBoundingClientRect().top))).size}; });
      expect(g.gap, `폭 ${w} 단추 줄 아래`).toBeLessThanOrEqual(1); expect(g.right, `폭 ${w} 셋째 칸`).toBeLessThanOrEqual(w - 8); expect(g.row).toBe(1); for (const o of g.over) expect(o).toBeLessThanOrEqual(0); await shot(page, `loc-scope-${w}`);
    }
    expect(c.state.errors).toEqual([]);
  });
});

test.describe('PC 1280', () => {
  test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});

  test('서버가 아직 모르면(적용 전) 예전 그대로: 누를 단추가 없고 표도 묻지 않는다', async ({page}) => {
    const c = await start(page, 1280, {old: true}); await expect(c.root.locator('[data-pl-line]')).toHaveText('장소 2곳 · 위치 없는 사진 136장'); await expect(c.go).toBeHidden(); expect(c.seen.gets).toEqual([]); expect(c.sent).toEqual([]); expect(c.seen.reads.every(r => r.p_all === false)).toBe(true); expect(c.state.errors).toEqual([]);
  });

  test('Shift로 이어 고르면 접힌 것까지, 우클릭은 사진 메뉴 [위치 넣기], 창 우클릭은 브라우저 메뉴 없음', async ({page}) => {
    const c = await start(page, 1280); await c.open(); await c.root.locator('[data-nl-mode="all"]').click();
    await c.cells.first().click({button: 'right'}); await page.locator('#photosPhotoMenu').getByRole('button', {name: '선택', exact: true}).click(); await expect(c.bar).toContainText('1개 선택됨');
    await c.root.locator('[data-photos-id="G08-59"]').click({modifiers: ['Shift']}); await expect(c.bar).toContainText('75개 선택됨'); // 낱장 3 + 1 + 접힌 카메라 묶음 70 + 1
    await c.cells.nth(1).click({button: 'right'}); await page.locator('#photosPhotoMenu').getByRole('button', {name: '위치 넣기'}).click(); await c.often('샘동').click(); await expect(c.say).toHaveText('75장에 가상시 가상구 샘동'); await c.ok.click(); await expect(c.total).toHaveText('61장'); expect(c.db.size).toBe(75); expect(c.state.errors).toEqual([]);
  });

  test('고르는 중 칸에서 칸으로 끌면 이어 고른다. 접힌 묶음을 펼치면 15줄씩, 사진 크기를 바꿔도 접힌 묶음은 꽉 찬 줄', async ({page}) => {
    const c = await start(page, 1280, {points: photos(1234)}); await c.open(); const grid = c.root.locator('[data-nl-part]').first(), full = () => grid.evaluate(g => g.children.length % getComputedStyle(g).gridTemplateColumns.split(' ').length);
    await c.cells.first().click({button: 'right'}); await page.locator('#photosPhotoMenu').getByRole('button', {name: '선택', exact: true}).click();
    const a = await c.cells.nth(1).boundingBox(), b = await c.cells.nth(4).boundingBox(); await page.mouse.move(a.x + 40, a.y + 40); await page.mouse.down(); await page.mouse.move(a.x + 80, a.y + 45, {steps: 3}); await page.mouse.move(b.x + 40, b.y + 40, {steps: 6}); await page.mouse.up(); await expect(c.bar).toContainText('5개 선택됨');
    const was = await c.cells.count(), cols = await grid.evaluate(g => getComputedStyle(g).gridTemplateColumns.split(' ').length); await grid.locator('[data-nl-more]').click(); await expect.poll(() => c.cells.count()).toBe(was + cols * 15); expect(await full()).toBe(0); await expect(c.bar).toContainText('5개 선택됨');
    await page.locator('[data-sf-tools="photos"] [data-photos-head-more]').click(); await page.locator('#photosHeadMenu [data-photo-size="-1"]').click(); await expect.poll(() => grid.evaluate(g => getComputedStyle(g).gridTemplateColumns.split(' ').length)).toBeGreaterThan(cols); expect(await full()).toBe(0); expect(c.state.errors).toEqual([]);
  });

  test('여러 묶음을 적는 중에 새로고침하려 하면 브라우저가 묻고 앱은 저절로 새로 열지 않는다. 다 적으면 묻지 않는다', async ({page}) => {
    const c = await start(page, 1280, {points: photos(2500), slow: 400}); await c.open(); await c.root.locator('[data-nl-put]').first().click(); await c.often('샘동').click();
    const ask = () => page.evaluate(() => [new Event('beforeunload', {cancelable: true}), new CustomEvent('kptu:before-reload', {cancelable: true, detail: {}})].map(e => !window.dispatchEvent(e)));
    expect(await ask()).toEqual([false, false]); await c.ok.click(); await expect(c.root.locator('[data-nl-busy]')).toContainText('저장 중'); expect(await ask()).toEqual([true, true]);
    await expect(c.note).toContainText('2,500장을'); expect(c.db.size).toBe(2500); expect(await ask()).toEqual([false, false]); expect(c.state.errors).toEqual([]);
  });

  test('장소 격자: 내가 넣은 것을 골라 [위치 지우기], 원래 위치가 있는 것은 그대로', async ({page}) => {
    const c = await start(page, 1280, {mine: {L2: A, L3: A}}); await expect(c.go).toHaveText('위치 없는 사진 134장'); await c.root.locator('[data-pl-place]').first().click(); await c.root.locator('[data-pl-all]').click(); const own = c.root.locator('[data-photos-open]'); await expect(own).toHaveCount(5);
    await own.last().click({button: 'right'}); await expect(page.locator('#photosPhotoMenu')).toBeVisible(); await expect(page.locator('#photosPhotoMenu').getByRole('button', {name: /위치/})).toHaveCount(0); await page.locator('#photosPhotoMenu').getByRole('button', {name: '선택', exact: true}).click(); await c.root.locator('[data-photos-sel] [data-photos-sel-all]').click();
    await c.root.locator('[data-photos-act-more]').click(); await page.getByRole('button', {name: '위치 지우기'}).or(page.getByRole('menuitem', {name: '위치 지우기'})).filter({visible: true}).first().click(); await expect(c.note).toContainText('2장의 위치를 지웠어요'); await expect(own).toHaveCount(3); expect(c.db.size).toBe(0);
    await c.root.locator('[data-photos-place-back]').click(); await expect(c.go).toHaveText('위치 없는 사진 136장'); expect(c.state.errors).toEqual([]);
  });

  test('지도 점으로 연 격자는 위치를 지운 뒤에도 그 자리 사진만(같은 이름의 다른 자리가 섞이지 않음), 목록 줄은 합친 장수', async ({page}) => {
    const same = Object.fromEntries(Object.keys(NAMES).map(k => [k, '가상시 한동네'])), c = await start(page, 1280, {mine: {L2: A, L3: A}, names: same}), row = c.root.locator('[data-pl-place]'), own = c.root.locator('[data-photos-open]');
    await expect(row).toHaveCount(1); await expect(row.locator('.photos-pl-n')).toHaveText('7장'); await row.click();
    await page.locator('[data-fake-mark][aria-label="가상시 한동네, 사진 5장"]').click(); await expect(row).toHaveAttribute('aria-current', /.*/); await c.root.locator('[data-pl-all]').click(); await expect(own).toHaveCount(5);
    await own.first().click({button: 'right'}); await page.locator('#photosPhotoMenu').getByRole('button', {name: '선택', exact: true}).click(); await c.root.locator('[data-photos-sel] [data-photos-sel-all]').click();
    await c.root.locator('[data-photos-act-more]').click(); await page.getByRole('button', {name: '위치 지우기'}).or(page.getByRole('menuitem', {name: '위치 지우기'})).filter({visible: true}).first().click(); await expect(c.note).toContainText('2장의 위치를 지웠어요'); await expect(own).toHaveCount(3);
    await c.root.locator('[data-photos-place-back]').click(); await expect(row.locator('.photos-pl-n')).toHaveText('5장'); expect(c.state.errors).toEqual([]);
  });

  for (const all of [false, true]) test(all ? '줄의 사진이 모두 없어지면 장소 판의 뒤로가기 칸까지 거둔다(헛 뒤로가기 없음)' : '합친 줄에서 사진이 가장 많던 자리를 비워도 뒤로 = 남은 자리의 장소 판, 뒤로가기는 한 겹씩', async ({page}) => {
    const same = Object.fromEntries(Object.keys(NAMES).map(k => [k, '가상시 한동네'])), points = photos().filter(x => !/^A/.test(x[0]) && (!all || !/^B/.test(x[0]))), c = await start(page, 1280, {points, mine: {L2: A, L3: A, L4: A}, names: same}), row = c.root.locator('[data-pl-place]'), own = c.root.locator('[data-photos-open]'), sheet = c.root.locator('[data-pl-sheet]');
    await expect(row.locator('.photos-pl-n')).toHaveText(all ? '3장' : '5장'); await row.click(); await c.root.locator('[data-pl-all]').click(); await expect(own).toHaveCount(all ? 3 : 5);
    await own.first().click({button: 'right'}); await page.locator('#photosPhotoMenu').getByRole('button', {name: '선택', exact: true}).click(); await c.root.locator('[data-photos-sel] [data-photos-sel-all]').click();
    await c.root.locator('[data-photos-act-more]').click(); await page.getByRole('button', {name: '위치 지우기'}).or(page.getByRole('menuitem', {name: '위치 지우기'})).filter({visible: true}).first().click(); await expect(c.note).toContainText('3장의 위치를 지웠어요');
    if (!all) { await expect(own).toHaveCount(2); await page.goBack(); await expect(sheet).toContainText('2장'); await expect(sheet.locator('b')).toHaveText('가상시 한동네'); await page.goBack(); }
    await expect(sheet).toHaveCount(0); await expect(c.sel).toHaveValue('map'); await expect(c.go).toBeVisible();
    await page.goBack(); await expect(c.sel).not.toHaveValue('map'); expect(c.state.errors).toEqual([]);
  });

  test("위치 창 '최근'에 같은 동네는 한 번(최근 쓴 자리), 이름을 늦게 받아도 하나로", async ({page}) => {
    let free; const nameWait = new Promise(ok => { free = ok; }), A2 = [A[0] + 0.03, A[1]], c = await start(page, 1280, {mine: {L2: A, L3: B, L4: A2}, names: {[CELL_A]: '가상시 먼동', [CELL_B]: '가상시 먼동'}, nameWait}); await c.open(); await c.root.locator('[data-photos-noloc] [data-nl-put]').first().click(); await expect(c.win).toBeVisible();
    const recent = c.win.locator('[data-pk-spot="recent"]'); await expect(recent).toHaveCount(2); free(); await expect(recent).toHaveCount(1); await expect(recent).toHaveText('가상시 먼동'); await recent.click(); await expect(c.say).toContainText('가상시 먼동'); expect(c.state.errors).toEqual([]);
  });

  test('그사이 원본 위치가 생긴 사진은 빼고 모두 넣는다 · 중간에 끊기면 들어간 장수만 말하고 되돌리기도 그것만', async ({page}) => {
    const c = await start(page, 1280, {points: photos(5270), fail: (n, pts) => { if (n === 2) pts.find(x => x[0] === 'G11-10').splice(4, 2, 50, 60); return n === 6 ? 'cut' : ''; }}); await c.open(); await expect(c.total).toHaveText('5,336장');
    await c.root.locator('[data-nl-put]').first().click(); await c.often('샘동').click(); await expect(c.say).toContainText('5,270장에'); await c.ok.click();
    await expect(c.note).toContainText('넣지 못했어요'); const size = c.db.size, text = await c.note.textContent(); expect(size).toBeGreaterThan(0); expect(text).toContain(`${size.toLocaleString('ko-KR')}장을 가상시 가상구 샘동에 넣었어요`); await expect(c.total).toHaveText(`${(5336 - size - (c.points.find(x => x[0] === 'G11-10')[4] ? 1 : 0)).toLocaleString('ko-KR')}장`);
    await c.note.getByRole('button', {name: '되돌리기'}).click(); await expect.poll(() => c.db.size).toBe(0); expect(c.state.errors).toEqual([]);
  });

  test('첫 묶음이 끊기면 아무것도 안 들어간 것이 그대로 보이고 [되돌리기]가 없다', async ({page}) => {
    const c = await start(page, 1280, {fail: () => 'cut'}); await c.open(); await c.root.locator('[data-nl-put]').first().click(); await c.often('샘동').click(); await c.ok.click(); await expect(c.note).toContainText('70장은 넣지 못했어요'); await expect(c.note.getByRole('button', {name: '되돌리기'})).toHaveCount(0); await expect(c.total).toHaveText('136장'); await expect(c.root.locator('[data-nl-run]')).toHaveCount(2); expect(c.state.errors).toEqual([]);
  });

  test('1만 5천 장: 여는 동안 그리는 칸은 몇백 개, 굴리면 이어 붙고, 고르기 한 번이 한 그림 안에서 끝난다', async ({page}) => {
    const loose = Array.from({length: 9700}, (_, i) => row(`D${i}`, `2026${i}.jpg`, t0('2026-07-30', '12:00') - i * 3600000 * 2, undefined, 90000 + i)), c = await start(page, 1280, {points: [...photos(5270), ...loose]});
    const ms = await page.evaluate(async () => { const t = performance.now(); document.querySelector('[data-pl-noloc]').click(); while (!document.querySelector('[data-nl-run]')) await new Promise(ok => requestAnimationFrame(ok)); return performance.now() - t; });
    expect(await c.cells.count()).toBeLessThan(400); const all = await page.evaluate(async () => { const t = performance.now(); document.querySelector('[data-nl-mode="all"]').click(); await new Promise(ok => requestAnimationFrame(ok)); return performance.now() - t; }); expect(await c.cells.count()).toBeLessThan(400);
    for (let i = 0; i < 4; i++) { await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)))); }
    await expect.poll(() => c.cells.count()).toBeGreaterThan(700); await expect(c.root.locator('[data-photos-park]').first()).toBeAttached();
    await page.evaluate(() => scrollTo(0, 0)); await c.cells.first().click({button: 'right'}); await page.locator('#photosPhotoMenu').getByRole('button', {name: '선택', exact: true}).click();
    const pick = await page.evaluate(() => { const b = document.querySelectorAll('[data-photos-noloc] [data-photos-open]')[3], t = performance.now(); b.click(); void document.body.offsetHeight; return performance.now() - t; });
    console.log(`여는 시간 ${Math.round(ms)}ms · 전체 ${Math.round(all)}ms · 고르기 ${Math.round(pick)}ms`); expect(ms).toBeLessThan(6000); expect(all).toBeLessThan(1500); expect(pick).toBeLessThan(400); expect(c.state.errors).toEqual([]);
  });
});

for (const width of [1280, 690, 412, 344]) {
  test.describe(`제안 · 폭 ${width}`, () => {
    test.use(width >= 1200 ? {viewport: {width, height: 860}, timezoneId: 'Asia/Seoul'} : phoneUse(width));
    test(`제안 줄 [이 위치로] → 그 사진만 들어감 · [한꺼번에 넣기]는 3시간 넘는 것 체크 꺼짐 · 되돌리기 (${width})`, async ({page}) => {
      const c = await start(page, width, {points: hints()}), fits = async l => { for (const b of await l.all()) await side(page, b); }; await c.open(); await expect(c.total).toHaveText('401장');
      const tabs = c.root.locator('[data-nl-mode]'), sg = c.root.locator('[data-nl-sg]'), day = d => c.root.locator(`[data-nl-day="${d}"]`); await expect(tabs).toHaveText(['묶음 2', '제안 2일', '전체']); expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      // 묶음 보기: 묶음 줄은 하나, 그 아래 두 곳으로 나뉜 제안 줄. 시계가 안 맞는 듯한 묶음에는 제안이 없다.
      await expect(day('2026-11-14').locator('[data-nl-run]')).toHaveCount(1); await expect(day('2026-11-14').locator('[data-nl-run]')).toContainText('300장 · 11:30~16:29'); await expect(day('2026-11-14').locator('[data-nl-sg]')).toHaveCount(2);
      await expect(day('2026-11-14').locator('[data-nl-sg]').first()).toContainText('가상시 나란구 언덕동'); await expect(day('2026-10-20').locator('[data-nl-sg]')).toHaveCount(0); await expect(day('2026-10-20').locator('[data-nl-clock]')).toHaveText('시계가 안 맞는 듯'); await expect(day('2026-11-14').locator('[data-nl-clock]')).toHaveCount(0);
      await fits(c.root.locator('[data-nl-give],[data-nl-put],[data-nl-clock],[data-nl-bulk]').filter({visible: true})); await shot(page, `sg-run-${width}`);
      await tabs.nth(1).click(); await expect(c.root.locator('[data-nl-day]')).toHaveCount(2); await expect(day('2026-12-01').locator('[data-nl-sg]')).toHaveCount(2); await expect(c.root.locator('[data-photos-id="S4"],[data-photos-id="S5"]')).toHaveCount(0);
      await expect(day('2026-12-01').locator('[data-nl-sg] > span')).toHaveText(['같은 날 찍음 · 1장', '3시간 안에 찍음 · 2장']); await shot(page, `sg-only-${width}`); expect(c.sent, '누르지 않으면 쓰기 0번').toEqual([]);
      await day('2026-12-01').getByRole('button', {name: '2장 이 위치로'}).click(); await expect(c.note).toContainText('2장을 가상시 나란구 숲속동에 넣었어요'); await expect(c.total).toHaveText('399장'); expect(c.sent).toEqual([[['S2', ...C], ['S1', ...C]]]); await expect(day('2026-12-01').locator('[data-nl-sg]')).toHaveCount(1);
      // 방금 넣은 S2(14:30)는 S3(19:00)의 근거가 되지 않는다.
      await expect(day('2026-12-01').locator('[data-nl-sg] > span')).toHaveText('같은 날 찍음 · 1장'); await c.note.getByRole('button', {name: '되돌리기'}).click(); await expect(c.total).toHaveText('401장'); await expect.poll(() => c.db.size).toBe(0);
      const bulk = page.locator('#photosPlaceBulk'), rows = bulk.getByRole('checkbox').filter({hasText: '찍음'}); await c.root.locator('[data-nl-bulk]').click(); await expect(bulk.locator('h2')).toHaveText('제안 4건'); await expect(rows).toHaveCount(4);
      expect(await rows.evaluateAll(l => l.map(b => [b.getAttribute('aria-checked'), b.querySelector('.photos-bulk-why').textContent]))).toEqual([['false', '12월 1일 · 같은 날 찍음'], ['true', '12월 1일 · 3시간 안에 찍음'], ['true', '11월 14일 · 3시간 안에 찍음'], ['true', '11월 14일 · 3시간 안에 찍음']]);
      await expect(bulk.locator('.photos-pk-say')).toHaveText('3건 · 302장'); await inside(page, bulk.locator('.sfm-card')); await inside(page, bulk.locator('[data-sfm-ok]')); await expect.poll(() => bulk.locator('img').first().evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true); await shot(page, `sg-bulk-${width}`);
      const every = bulk.getByRole('checkbox', {name: '전체 선택'}); await expect(every).toHaveAttribute('aria-checked', 'mixed'); await every.click(); await expect(bulk.locator('.photos-pk-say')).toHaveText('4건 · 303장'); await every.click(); await expect(bulk.locator('[data-sfm-ok]')).toBeDisabled(); await rows.nth(1).click(); await rows.nth(2).click(); const n = Number((await rows.nth(2).locator('.photos-pk-n').textContent()).replace('장', '')) + 2;
      await bulk.locator('[data-sfm-ok]').click(); await expect(bulk).toHaveCount(0); await expect(c.note).toContainText(`${n}장에 위치를 넣었어요`); await expect.poll(() => c.db.size).toBe(n); expect(c.db.get('S1')).toEqual(C); expect(c.db.get('H299')).toEqual(D); expect(c.db.has('S3')).toBe(false); await expect(c.total).toHaveText(`${401 - n}장`);
      await c.note.getByRole('button', {name: '되돌리기'}).click(); await expect.poll(() => c.db.size).toBe(0); await expect(c.total).toHaveText('401장'); await expect(c.root.locator('[data-photos-noloc]')).toBeVisible(); await page.goBack(); await expect(c.root.locator('[data-photos-places]')).toBeVisible(); expect(c.state.errors).toEqual([]);
    });

    test(`시계 맞추기: 처음 값 −8시간, 밀면 맞춘 시각과 제안이 바로 바뀌고, 맞춘 뒤에만 권한다. 찍은 시각은 그대로 (${width})`, async ({page}) => {
      const c = await start(page, width, {points: hints()}); await c.open(); const run = c.root.locator('[data-nl-day="2026-10-20"]'), win = page.locator('#photosClock'), dd = win.locator('dd');
      await run.locator('[data-nl-clock]').click(); await expect(win.locator('.photos-clock-off')).toHaveText('−8시간'); await expect(dd.nth(0)).toHaveText('23:05~01:18'); await expect(dd.nth(2)).toHaveText('15:05~17:18'); await expect(dd.nth(3)).toHaveText('가상시 나란구 숲속동 · 96장'); await inside(page, win.locator('.sfm-card')); await shot(page, `clock-${width}`);
      await win.getByRole('button', {name: '1시간 앞으로'}).click(); await expect(win.locator('.photos-clock-off')).toHaveText('−9시간'); await expect(dd.nth(2)).toHaveText('14:05~16:18'); for (let i = 0; i < 9; i++) await win.getByRole('button', {name: '1시간 뒤로'}).click(); await expect(win.locator('.photos-clock-off')).toHaveText('0시간'); await expect(dd.nth(3)).toHaveText('없음');
      await page.goBack(); await expect(win).toHaveCount(0); await expect(run.locator('[data-nl-sg]')).toHaveCount(0); await run.locator('[data-nl-clock]').click(); await win.getByRole('button', {name: '맞추기', exact: true}).click(); await expect(win).toHaveCount(0);
      await expect(run.locator('[data-nl-clock]')).toHaveText('시계 −8시간'); await expect(run.locator('[data-nl-run]')).toContainText('96장 · 15:05~17:18'); await expect(run.locator('[data-nl-sg]')).toContainText('1시간 안에 찍음 · 96장'); expect(c.sent, '맞추기는 아무것도 적지 않는다').toEqual([]); await shot(page, `clock-done-${width}`);
      await run.getByRole('button', {name: '96장 이 위치로'}).click(); await expect.poll(() => c.db.size).toBe(96); expect(c.db.get('N95')).toEqual(C); await expect(run).toHaveCount(0); expect(c.state.errors).toEqual([]);
    });
  });
}

test.describe('제안 · 좁은 폭 344', () => {
  test.use(phoneUse(344));
  test('묶음 줄의 시각과 근거의 뜻·장수가 잘리지 않는다', async ({page}) => {
    const c = await start(page, 344, {points: hints()}); await c.open(); const run = c.root.locator('[data-nl-day="2026-10-20"] [data-nl-run]'), cut = l => l.evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth && getComputedStyle(e).overflowX !== 'visible').map(e => e.textContent)); await expect(run).toContainText('23:05~01:18');
    expect(await cut(c.root.locator('[data-nl-run] > span'))).toEqual([]); expect(await cut(c.root.locator('[data-nl-sg] span'))).toEqual([]); await side(page, run.locator('[data-nl-clock]')); await side(page, run.locator('[data-nl-put]')); await shot(page, 'sg-narrow-344');
    await c.root.locator('[data-nl-mode="sg"]').click(); const why = c.root.locator('[data-nl-day="2026-12-01"] [data-nl-sg] > span'); await expect(why.first()).toBeVisible(); expect(await why.evaluateAll(l => l.map(e => e.innerText))).toEqual(['같은 날 · 1장', '3시간 안 · 2장']); expect(await cut(c.root.locator('[data-nl-sg] span'))).toEqual([]); expect(c.state.errors).toEqual([]);
  });
});

test.describe('제안 · 빠르기와 고르기', () => {
  test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('고르는 동안 제안 단추는 쉰다. 묶음의 일부에 넣어도 남은 줄은 그대로', async ({page}) => {
    const c = await start(page, 1280, {points: hints()}); await c.open(); await c.cells.first().click({button: 'right'}); await page.locator('#photosPhotoMenu').getByRole('button', {name: '선택', exact: true}).click(); for (const q of ['[data-nl-give]', '[data-nl-bulk]', '[data-nl-put]']) await expect(c.root.locator(q).first()).toBeDisabled();
    await c.root.locator('[data-photos-sel-off]').filter({visible: true}).first().click(); const give = c.root.locator('[data-nl-give]'); await expect(give.first()).toBeEnabled(); await give.first().click(); await expect(c.root.locator('[data-nl-day="2026-11-14"] [data-nl-run]')).toHaveCount(1); await expect(c.root.locator('[data-nl-day="2026-11-14"] [data-nl-sg]')).toHaveCount(1); expect(c.state.errors).toEqual([]);
  });
  test('권하지 않는 사진은 그날 맨 앞에 있어 제안 줄 아래에 붙지 않는다', async ({page}) => {
    const c = await start(page, 1280, {points: hints()}); await c.open(); await c.root.locator('[data-nl-mode="all"]').click(); const day = c.root.locator('[data-nl-day="2026-12-01"]'); await expect(day.locator('[data-photos-id="S5"]')).toBeVisible(); await shot(page, 'sg-all-1280');
    // 사진마다 바로 위에 있는 줄: 스크린샷 위에는 제안 줄이 없고, 제안 줄 아래에는 적힌 장수만큼만 있다.
    expect(await day.evaluate(d => { const out = []; let line = ''; for (const el of d.children) { if (el.dataset.nlSg) line = el.querySelector(':scope > span').textContent; else if (el.dataset.nlPart) out.push([line, [...el.querySelectorAll('[data-photos-id]')].map(x => x.dataset.photosId).join()]); } return out; })).toEqual([['', 'S5'], ['같은 날 찍음 · 1장', 'S3'], ['3시간 안에 찍음 · 2장', 'S2,S1']]); expect(c.state.errors).toEqual([]);
  });
  test('[한꺼번에 넣기]로 넣은 곳도 위치 창 \'최근\'에 나온다', async ({page}) => {
    const c = await start(page, 1280, {points: hints()}), recent = c.win.locator('[data-pk-spot="recent"]'); await c.open(); const put = c.root.locator('[data-nl-day="2026-10-20"] [data-nl-put]'); await put.click(); await expect(c.often('숲속동')).toBeVisible(); await expect(recent).toHaveCount(0); await page.goBack(); await expect(c.win).toHaveCount(0);
    await c.root.locator('[data-nl-bulk]').click(); await page.locator('#photosPlaceBulk [data-sfm-ok]').click(); await expect(c.note).toContainText('302장에 위치를 넣었어요'); await put.click(); await expect(recent).toHaveText([/숲속동/, /언덕동/]); expect(c.state.errors).toEqual([]);
  });
  test('1만 5천 장에 위치 있는 사진 7천 장: 제안을 더해도 여는 시간과 그리는 칸 수가 그대로', async ({page}) => {
    const start0 = t0('2026-07-30', '12:00'), loose = Array.from({length: 9700}, (_, i) => row(`D${i}`, `2026${i}.jpg`, start0 - i * 2 * 3600000, undefined, 90000 + i)), refs = Array.from({length: 7000}, (_, i) => row(`E${i}`, `e${i}.jpg`, start0 - i * 2.7 * 3600000, [10 + (i % 90) / 20, 127 + (i % 70) / 20], 200000 + i));
    const c = await start(page, 1280, {points: [...photos(5270), ...loose, ...refs]}), ms = await page.evaluate(async () => { const t = performance.now(); document.querySelector('[data-pl-noloc]').click(); while (!document.querySelector('[data-nl-run]')) await new Promise(ok => requestAnimationFrame(ok)); return performance.now() - t; });
    const turn = m => page.evaluate(async m => { const t = performance.now(); document.querySelector(`[data-nl-mode="${m}"]`).click(); await new Promise(ok => requestAnimationFrame(ok)); return performance.now() - t; }, m), sg = await turn('sg'); expect(await c.cells.count()).toBeLessThan(400); const all = await turn('all');
    const open = await page.evaluate(async () => { const t = performance.now(); document.querySelector('[data-nl-bulk]').click(); while (!document.querySelector('.photos-bulk-row')) await new Promise(ok => requestAnimationFrame(ok)); return performance.now() - t; }); const rows = await page.locator('.photos-bulk-row').count(); expect(rows).toBeLessThanOrEqual(120);
    await page.locator('.photos-bulk-list').evaluate(l => l.scrollTo(0, l.scrollHeight)); await expect.poll(() => page.locator('.photos-bulk-row').count()).toBeGreaterThan(rows);
    console.log(`여는 시간 ${Math.round(ms)}ms · 제안 ${Math.round(sg)}ms · 전체 ${Math.round(all)}ms · 한꺼번에 ${Math.round(open)}ms`); expect(ms).toBeLessThan(6000); expect(sg).toBeLessThan(1500); expect(all).toBeLessThan(1500); expect(c.state.errors).toEqual([]);
  });
});
