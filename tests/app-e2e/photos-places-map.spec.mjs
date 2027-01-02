// 사진 보기 상자의 [지도](장소별 보기, 이슈 5455번 · 자리 5616번, 설계 docs/design/photo-more-features.md 4절 · 눌러 보는 사이트 docs/design/prototypes/photo-more).
// 지도는 가짜 부품(helpers/fake-maps.mjs), 사진·좌표·장소 이름은 모두 가짜(가상시·가짜동). 바깥을 부르지 않는다.
// - 원드라이브와 폰 사진이 한 지도·한 목록, 같은 사진은 한 장. 목록 장수 합 = 지도 점 장수 합(RC7-06).
// - 지도 스크립트는 [지도]를 볼 때만, 지도는 한 번만 만든다(보기를 오가도 그대로). 지도 위 밀기로 보기가 안 바뀌고(RC3-01), 뒤로가기는 보던 자리(RC3-03), 하단바에 가리지 않음(RC4-01).
// - 옛 앱·PC·아직 켜지 않음·사용량 끝이면 깨지지 않고 되는 것만 보인다. 이름은 받은 뒤 그 자리 글자만 바뀐다(RC5-01).
import {test, expect} from '@playwright/test';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
import {asUser} from './helpers/session-login.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {routeFakeMaps, fakeDots, fakeView} from './helpers/fake-maps.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const T = (day, h = 3) => Date.parse(`${day}T0${h}:00:00.000Z`);
const od = (id, day, lat, lon, name = `${id}.jpg`, size = 100) => [id, name, T(day), day, lat, lon, size, 40, 30, false];
// 가짜 좌표: 한 고장 세 곳(약 2km씩) + 먼 두 곳. 같은 사진 둘(폰 11 = 원드라이브 P1, 폰 12 = 위치 없는 원드라이브 N1).
const A = [10.001, 20.001], B = [10.02, 20.02], C = [10.04, 20.001], FAR = [-30.5, 100.5], FAR2 = [45.2, -70.4];
const OD = [
  ...Array.from({length: 9}, (_, i) => od(`A${i}`, `2026-11-${String(10 + i)}`, ...A)), od('B1', '2026-11-20', ...B), od('B2', '2026-11-21', ...B), od('P1', '2026-11-22', ...C, 'IMG_11.jpg', 1100),
  od('F1', '2026-08-01', ...FAR), od('F2', '2026-08-02', ...FAR), od('N1', '2026-11-23', null, null, 'IMG_12.jpg', 1200), od('N2', '2026-11-24', null, null),
];
const PH = [['11', 'IMG_11.jpg', T('2026-11-22'), '2026-11-22', ...C, 1100, 40, 30, false], ['12', 'IMG_12.jpg', T('2026-11-23'), '2026-11-23', ...B, 1200, 40, 30, false],
  ['13', 'IMG_13.jpg', T('2026-12-01'), '2026-12-01', ...FAR2, 1300, 40, 30, false], ['14', 'IMG_14.jpg', T('2026-12-02'), '2026-12-02', null, null, 1400, 40, 30, false]];
// 위 다섯 곳의 칸(photo-places-model.mjs cellOf와 같은 값 — 단위 시험이 지킨다). 이 파일은 앱 모듈을 부르지 않는다(CI의 Playwright가 app/*.js를 옛 방식으로 읽음).
const CELL = new Map([[A, 's3y0zhs'], [B, 's3y1p84'], [C, 's3y1p5s'], [FAR, 'q4x6qzt'], [FAR2, 'f2jcnh2']]);
const cellOf = place => CELL.get(place);
const NAMES = {[cellOf(A)]: '가상시 가상구 가짜동', [cellOf(B)]: '가상시 가상구 샘동', [cellOf(C)]: '가상시 보기구 물가동', [cellOf(FAR)]: '가짜시티, 가상나라', [cellOf(FAR2)]: '먼시티, 샘나라'};
// 이슈 5627번: 같은 도시가 영어·한글로 섞이고 300m 넘게 떨어진 자리마다 줄이 따로 나오던 것.
const MIXED = {known: [[cellOf(A), 'Oslo, 노르웨이', null], [cellOf(B), '오슬로, 노르웨이', null], [cellOf(FAR), 'Zzmaeul, 스위스', null]], answer: {...NAMES, [cellOf(C)]: 'Oslo, 노르웨이'}};
const svg = seed => { const h = [...String(seed)].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % 360; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90" width="180" height="180"><rect width="90" height="90" fill="hsl(${h},35%,72%)"/><circle cx="62" cy="26" r="10" fill="hsl(${(h + 40) % 360},60%,86%)"/><path d="M0 70 L28 40 L48 60 L64 46 L90 72 V90 H0Z" fill="hsl(${(h + 160) % 360},28%,45%)"/></svg>`; };

async function start(page, width, {app = true, can = {places: true}, features = ['full_app'], config = {ok: true, on: true, names: true, key: 'synthetic-browser-key', map_id: 'DEMO_MAP_ID'}, known = [], phone = {loc: true, run: false, left: 0, rows: PH}, prefs: saved = null, mapFail = false, mapWait = null, slowNames = 0, nameWait = null, answer = NAMES, renameFail = [], points = OD, at = null} = {}) {
  const seen = {rpc: [], asked: [], renamed: [], names: known.map(k => [...k]), phone, reads: 0};
  let maps;
  const {state, prefs} = await phonePhotosFixture(page, {app, can, before: async () => {
    maps = await routeFakeMaps(page, {fail: mapFail, wait: mapWait});
    if (saved) await installViewPrefsServer(page, {photo_view: saved});
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES.filter(f => f !== 'full_app'), ...features]}));
    await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_photo_place'), r => {
      const fn = new URL(r.request().url()).pathname.split('/').pop(), body = r.request().postDataJSON() || {};
      seen.rpc.push([fn, body]);
      if (fn === 'app_photo_place_names_read') return r.fulfill({json: {names: seen.names, left: 200}});
      if (fn === 'app_photo_place_points') {
        const rows = points.filter(x => body.p_all || x[4] !== null), from = body.p_after ? rows.findIndex(x => x[0] === body.p_after) + 1 : 0, part = rows.slice(from, from + 9); // 쪽을 나눠 준다(이어 받기)
        return r.fulfill({json: {on: true, none: body.p_after ? null : 2, next: from + 9 < rows.length ? part.at(-1)[0] : null, rows: part}});
      }
      if (fn === 'app_photo_place_rename') { seen.renamed.push([body.p_cell, body.p_name]); if (renameFail.includes(body.p_cell)) return r.fulfill({status: 500, json: {}}); return r.fulfill({json: body.p_name}); }
      return r.fulfill({status: 404, json: {}});
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/photo-places', async r => {
      const body = r.request().postDataJSON();
      if (body.action === 'config') return config ? r.fulfill({json: config}) : r.fulfill({status: 404, json: {message: 'x'}});
      seen.asked.push(body.cells); await nameWait; if (slowNames) await new Promise(ok => setTimeout(ok, slowNames));
      return r.fulfill({json: {ok: true, on: true, names: body.cells.map(c => [c, answer[c] ?? '']), left: 100, stopped: false}});
    });
    await page.route(u => u.hostname === 'od-thumb.example.test', r => r.fulfill({contentType: 'image/svg+xml', headers: {'access-control-allow-origin': '*'}, body: svg(new URL(r.request().url()).pathname.split('/').pop())}));
    await page.route(u => u.pathname.includes('/__phone/') && u.pathname.includes('/thumb/'), r => r.fulfill({contentType: 'image/svg+xml', body: svg(new URL(r.request().url()).pathname)}));
    await page.route(u => u.pathname.includes('/__phone/') && u.pathname.endsWith('/places'), r => { seen.reads++; return r.fulfill({json: {ok: true, ...seen.phone}}); });
  }});
  // 원드라이브 달력 답(빈 달): 공용 틀은 이 물음을 몰라 달력에 '불러오지 못했어요' 줄이 끼었다 빠졌다 한다.
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => (r.request().postDataJSON()?.action === 'days' ? r.fulfill({json: {days: {}}}) : r.fallback()));
  await openPhotos(page, width);
  if (at) { const u = new URL(page.url()); u.searchParams.set('tab', at); await page.goto(u.href); }
  const wide = width >= 600;
  const sel = page.locator('[data-sf-tools="photos"] [data-photos-view]');
  await expect(sel).toBeVisible();
  const root = page.locator('#photosRoot');
  return {page, state, prefs, seen, maps, root, wide, sel};
}
const place = async ({root, sel}) => { await sel.selectOption('map'); await expect(root.locator('[data-photos-places]')).toBeVisible(); };
// [달력]의 자리·크기: 위 도구 줄과 달력 안 모든 것(글자 굵기·색까지). x는 사진 칸 왼쪽에서 잰다.
const dayLook = async ({page}) => page.evaluate(() => {
  const body = document.querySelector('#photosRoot .photos-cal-head').parentElement, base = body.getBoundingClientRect(), y = scrollY;
  const at = el => { const b = el.getBoundingClientRect(), s = getComputedStyle(el), n = v => Math.round(v * 10) / 10; return {x: n(b.left - base.left), y: n(b.top + y), w: n(b.width), h: n(b.height), look: `${s.font}|${s.color}|${s.backgroundColor}|${s.padding}|${s.margin}`}; };
  return {width: base.width, left: base.left, all: [...document.querySelectorAll('[data-sf-tools="photos"] *'), ...body.querySelectorAll('*')].filter(e => e.getClientRects().length).map(e => ({el: `${e.tagName}.${typeof e.className === 'string' ? e.className : ''}`, ...at(e)}))};
});
const openList = async c => { if (!c.wide) { const l = c.root.locator('[data-pl-line]'); if (await l.getAttribute('aria-expanded') === 'false') await l.click(); } await expect(c.root.locator('[data-pl-place]').first()).toBeVisible(); };
const rows = c => c.root.locator('[data-pl-place]').evaluateAll(els => els.map(e => [e.querySelector('.photos-pl-name').textContent, e.querySelector('.photos-pl-n').textContent]));
const sumDots = async page => (await fakeDots(page)).reduce((s, d) => s + Number(d.n), 0);
const dotImages = page => page.locator('[data-fake-mark]').evaluateAll(els => els.length > 0 && els.every(e => { const i = e.querySelector('.photos-pl-dot-im img'); return !!i && i.complete && i.naturalWidth > 0; }));
const shot = async (page, name) => { if (process.env.SHOT) { await expect(page.locator('#photosRoot [data-state="loading"]')).toHaveCount(0); await page.screenshot({path: `${process.env.SHOT}/${name}.png`}); } };
// 화면 아래 고정 줄(하단바와 그 위 [업무 자료|드라이브|사진] 줄)의 맨 위.
const barTop = page => page.evaluate(() => Math.min(innerHeight, ...[...document.querySelectorAll('nav.mobile-tabs, .menu-sub-tabs-dock')].filter(n => n.getClientRects().length && getComputedStyle(n).position === 'fixed').map(n => n.getBoundingClientRect().top)));

for (const [width, height] of [[1280, 860], [880, 860], [690, 860], [412, 860], [344, 780]]) {
  test.describe(`폭 ${width}`, () => {
    test.use(width >= 1200 ? {viewport: {width, height}, timezoneId: 'Asia/Seoul'} : {userAgent: ANDROID, viewport: {width, height}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
    test(`두 출처가 한 지도·한 목록, 하단바 위까지, 옆으로 넘치지 않음 (${width})`, async ({page}) => {
      const app = width < 1200, c = await start(page, width, {app});
      await expect(c.sel.locator('option')).toHaveText(['사진', '달력', '지도', '폴더', '앨범', '휴지통']);
      // [달력]은 달력만: '날짜 | 장소' 단추가 없고 맨 위가 달 머리다.
      await c.sel.selectOption('calendar'); await expect(c.root.locator('.photos-cal-head')).toBeVisible();
      await expect(c.root.getByRole('button', {name: '장소', exact: true})).toHaveCount(0); expect(await c.root.locator('.photos-cal-head').evaluate(e => e.previousElementSibling)).toBe(null);
      expect(c.maps.loads, '[달력]에서는 지도 스크립트를 부르지 않는다').toBe(0); expect(c.seen.rpc).toEqual([]);
      await shot(page, `day-${width}`);
      await expect(c.root.locator('[data-wait]')).toHaveCount(0); const day = await dayLook(c);
      await place(c); await expect(c.sel).toHaveValue('map'); expect(new URL(page.url()).searchParams.get('tab')).toBe('map');
      const top = (await laidOutBox(c.root.locator('[data-photos-places]'))).y;
      await expect(page.locator('[data-fake-mark]').first()).toBeVisible();
      expect(c.maps.loads).toBe(1); expect(c.maps.urls[0]).toContain('key=synthetic-browser-key'); expect(c.maps.other).toEqual([]);
      // 폰 앱: A 9 · B 2 + 폰 12(위치를 폰에서 빌림) · C 1(같은 사진 한 장) · FAR 2 · FAR2 1 = 16. PC: 폰 없이 14.
      const total = app ? 16 : 14, line = app ? '장소 5곳 · 위치 없는 사진 2장' : '장소 4곳 · 위치 없는 사진 2장';
      await expect(c.root.locator('[data-pl-line]')).toContainText(line);
      await expect.poll(() => sumDots(page)).toBe(total);
      // 보이는 점마다 대표 사진이 실제로 그려진다.
      await expect.poll(() => dotImages(page)).toBe(true);
      await shot(page, `map-${width}`);
      await openList(c);
      const got = await rows(c); expect(got.reduce((s, r) => s + parseInt(r[1], 10), 0), '목록 장수 합 = 지도 점 장수 합').toBe(total);
      expect(got[0]).toEqual(['가상시 가상구 가짜동', '9장']); expect(got[1]).toEqual(['가상시 가상구 샘동', app ? '3장' : '2장']);
      await shot(page, `list-${width}`);
      const box = await c.root.locator('[data-photos-places]').boundingBox(); expect(box.y + box.height).toBeLessThanOrEqual(await barTop(page) + 0.5); expect(box.height).toBeGreaterThan(300);
      expect(await page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, document.documentElement.scrollHeight - innerHeight].map(v => Math.max(0, v)))).toEqual([0, 0]); // 옆으로도 아래로도 화면 전체는 스크롤되지 않는다
      const m = await c.root.locator('.photos-pl-map').boundingBox(), l = await c.root.locator('.photos-pl-side').boundingBox();
      if (c.wide) { expect(l.x).toBeGreaterThanOrEqual(m.x + m.width - 1); expect(m.width).toBeGreaterThan(l.width); } else expect(l.y).toBeGreaterThanOrEqual(m.y + m.height - 1);
      // 목록 줄 → 지도가 그곳으로 가고 장소 판(지도 안쪽 아래)이 열린다.
      await c.root.locator('[data-pl-place]').first().click();
      const sheet = c.root.locator('[data-pl-sheet]'); await expect(sheet).toBeVisible(); await expect(sheet.locator('b')).toHaveText('가상시 가상구 가짜동'); await expect(sheet).toContainText('9장 · 11월 10일~18일');
      const s = await sheet.boundingBox(); expect(s.y + s.height).toBeLessThanOrEqual(await barTop(page) + 0.5);
      await expect(sheet.locator('[data-pl-photo] img').first()).toBeVisible();
      await expect.poll(() => dotImages(page), '묶음이 풀려 나온 점도 그림이 있다').toBe(true);
      await shot(page, `sheet-${width}`);
      // 장소를 연 뒤 늦게 읽힌 모양 파일이 이미 있던 것을 옮기지 않는다: 지도 칸은 처음 자리 그대로, [달력]으로 돌아오면 달력 전체가 처음과 같다.
      expect((await laidOutBox(c.root.locator('[data-photos-places]'))).y, '지도 칸 자리').toBe(top);
      await c.sel.selectOption('calendar'); await expect(c.root.locator('.photos-cal-head')).toBeVisible();
      await expect.poll(() => dayLook(c)).toEqual(day);
      expect(c.state.errors).toEqual([]);
    });
  });
}

test.describe('폰 앱', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});

  test('모두 보기 격자 → 뒤로 = 지도 보던 자리(지도는 다시 만들지 않음) → 판 닫힘 → [사진]. 보기를 오가도 지도는 하나', async ({page}) => {
    const c = await start(page, 412); await place(c);
    await openList(c); await c.root.locator('[data-pl-place]').nth(1).click();
    await expect(c.root.locator('[data-pl-sheet]')).toBeVisible(); await expect(c.root.locator('[data-pl-line]')).toHaveAttribute('aria-expanded', 'false');
    const before = await fakeView(page);
    await c.root.locator('[data-pl-all]').click();
    await expect(c.root.locator('[data-photos-open]')).toHaveCount(3); await expect(c.root.locator('.photos-pp-here')).toContainText('가상시 가상구 샘동 · 3장'); await expect(c.sel).toHaveValue('map');
    await shot(page, 'grid-412');
    // 격자는 사진 화면의 격자 그대로: 누르면 크게 보기, 뒤로 = 격자.
    await c.root.locator('[data-photos-open]').first().click(); await expect(page.locator('[data-diary-viewer]').first()).toBeVisible();
    await page.goBack(); await expect(c.root.locator('[data-photos-open]')).toHaveCount(3);
    await page.goBack(); await expect(c.root.locator('[data-pl-sheet]')).toBeVisible(); expect(await fakeView(page)).toEqual(before); expect(before.maps).toBe(1); expect(c.maps.loads).toBe(1);
    await page.goBack(); await expect(c.root.locator('[data-pl-sheet]')).toHaveCount(0); await expect(c.root.locator('[data-photos-places]')).toBeVisible(); expect(await fakeView(page)).toEqual(before);
    await page.goBack(); await expect(c.sel).toHaveValue('all'); await expect(c.root.locator('[data-photos-places]')).toHaveCount(0);
    // 다른 보기를 오가도 만든 지도 그대로(스크립트도 지도도 더 부르지 않음). 보던 자리도 그대로다.
    for (const v of ['calendar', 'folders', 'albums']) { await place(c); await c.sel.selectOption(v); await expect(c.root.locator('[data-photos-places]')).toHaveCount(0); }
    await page.goBack(); await expect(c.sel).toHaveValue('all');
    await place(c); expect(await fakeView(page)).toEqual(before); await expect(page.locator('[data-fake-mark]').first()).toBeVisible(); expect((await fakeView(page)).maps).toBe(1); expect(c.maps.loads).toBe(1);
    expect(c.state.errors).toEqual([]);
  });

  test('지도 위에서 옆으로 끌면 지도만 움직이고 보기·탭은 그대로, 묶음 점을 누르면 나뉜다', async ({page}) => {
    const c = await start(page, 412); await place(c); await expect(page.locator('[data-fake-mark]').first()).toBeVisible();
    const box = await c.root.locator('.photos-pl-map').boundingBox(), y = box.y + 30, was = await fakeView(page), url = page.url();
    const touch = await page.context().newCDPSession(page), at = x => [{x, y}];
    await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: at(box.x + 320)});
    for (let x = 300; x >= 60; x -= 40) await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: at(box.x + x)});
    const back = [...Array(7)].map((_, i) => 60 + i * 40);
    await expect.poll(async () => (await fakeView(page)).lng).not.toBe(was.lng);
    await expect(c.root.locator('[data-photos-places]')).toBeVisible(); await expect(c.sel).toHaveValue('map'); expect(page.url()).toBe(url);
    for (const x of back) await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: at(box.x + x)});
    await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    const n = (await fakeDots(page)).length, big = page.locator('[data-fake-mark][aria-label^="장소 3곳"]');
    await big.click(); await expect.poll(async () => (await fakeDots(page)).length).toBeGreaterThan(n); await expect.poll(() => sumDots(page)).toBe(16);
    await page.locator('[data-fake-mark][aria-label^="가상시 가상구 가짜동"]').click(); await expect(c.root.locator('[data-pl-sheet] b')).toHaveText('가상시 가상구 가짜동');
    expect(c.state.errors).toEqual([]);
  });

  test('이름은 모르는 칸만 묻고, 받은 뒤 그 자리 글자만 바뀐다(줄 차례·높이 그대로)', async ({page}) => {
    const c = await start(page, 412, {slowNames: 900, known: [[cellOf(A), '가상시 가상구 가짜동', null], [cellOf(FAR), '', '여름 바다']]}); await place(c); await openList(c);
    const look = () => c.root.locator('[data-pl-place]').evaluateAll(els => els.map(e => { const b = e.getBoundingClientRect(); return [e.dataset.plPlace, Math.round(b.top), Math.round(b.height)]; }));
    const names = await rows(c); expect(names.map(r => r[0]).filter(n => n === '')).toHaveLength(3); expect(names.map(r => r[0])).toContain('여름 바다');
    const before = await look();
    await expect.poll(async () => (await rows(c)).map(r => r[0]).includes('')).toBe(false); expect(await look()).toEqual(before);
    expect(c.seen.asked).toHaveLength(1); expect([...c.seen.asked[0]].sort()).toEqual([cellOf(B), cellOf(C), cellOf(FAR2)].sort());
    // 서버로 간 것에 사진 번호·한 장의 좌표가 없다.
    expect(JSON.stringify([c.seen.asked, c.seen.rpc])).not.toMatch(/IMG_|20\.02|100\.5|"13"/);
  });

  test('같은 도시는 목록에서 한글 한 줄, 지도 점은 자리마다 그대로(장수 합 같음). 줄 = 자리들이 모두 보이고 사진 전부, 점 = 그 자리 사진만. 표에 없는 마을은 받은 글자 그대로', async ({page}) => {
    const c = await start(page, 412, {...MIXED, slowNames: 600}); await place(c); await openList(c);
    await expect.poll(() => rows(c)).toEqual([['오슬로, 노르웨이', '13장'], ['Zzmaeul, 스위스', '2장'], ['먼시티, 샘나라', '1장']]);
    await expect(c.root.locator('[data-pl-line]')).toContainText('장소 3곳'); await expect.poll(() => sumDots(page)).toBe(16);
    expect([...c.seen.asked.flat()].sort(), '아는 칸은 다시 묻지 않는다').toEqual([cellOf(C), cellOf(FAR2)].sort());
    await shot(page, 'merged-412');
    await c.root.locator('[data-pl-place]').first().click(); await expect(c.root.locator('[data-pl-sheet]')).toContainText('13장 · 11월 10일~23일');
    await c.root.locator('[data-pl-all]').click(); await expect(c.root.locator('[data-photos-open]')).toHaveCount(13); await expect(c.root.locator('.photos-pp-here')).toContainText('오슬로, 노르웨이 · 13장');
    await page.goBack();
    // 줄을 눌렀으니 그 도시 세 자리의 점이 따로따로, 장소 판에 가리지 않고 모두 보인다.
    const city = page.locator('[data-fake-mark][aria-label^="오슬로, 노르웨이"]'); await expect(city).toHaveCount(3); await expect.poll(async () => (await fakeDots(page)).filter(d => d.label.startsWith('오슬로')).map(d => Number(d.n)).sort((a, b) => a - b)).toEqual([1, 3, 9]);
    const sheet = c.root.locator('[data-pl-sheet]'), map = await laidOutBox(c.root.locator('.photos-pl-canvas')), low = (await laidOutBox(sheet)).y;
    for (const b of await city.evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; }))) { expect(b[0]).toBeGreaterThanOrEqual(map.x); expect(b[1]).toBeLessThanOrEqual(map.x + map.width); expect(b[2]).toBeGreaterThanOrEqual(map.y); expect(b[3]).toBeLessThanOrEqual(low); }
    await shot(page, 'merged-row-412'); expect(await sumDots(page)).toBe(16);
    // 점 하나 = 그 자리 9장만(이름은 목록과 같음), 모두 보기도 9장. 지도는 움직이지 않는다.
    const view = await fakeView(page); await page.locator('[data-fake-mark][aria-label="오슬로, 노르웨이, 사진 9장"]').click();
    await expect(sheet).toContainText('9장 · 11월 10일~18일'); await expect(sheet.locator('b')).toHaveText('오슬로, 노르웨이'); expect(await fakeView(page)).toEqual(view);
    await c.root.locator('[data-pl-all]').click(); await expect(c.root.locator('[data-photos-open]')).toHaveCount(9); await expect(c.root.locator('.photos-pp-here')).toContainText('오슬로, 노르웨이 · 9장');
    expect(c.state.errors).toEqual([]);
  });

  test('처음 합쳐질 때 보던 줄이 그 자리에 있고 줄에 둔 초점이 이어진다', async ({page}) => {
    // 60자리가 둘씩 같은 이름(약 1km 떨어짐). 둘 가운데 작은 쪽 줄을 보고 있다.
    let free; const wait = new Promise(ok => { free = ok; }), points = [], answer = new Proxy({}, {get: (_, cell) => `가상동${latOf(cell)}, 가상나라`});
    // 칸(지오해시) → 위도(정수로 반올림): 위도가 같은 두 자리가 같은 이름을 받는다.
    const latOf = cell => { let lo = -90, hi = 90, lat = false; for (const ch of cell) for (let b = 4, v = '0123456789bcdefghjkmnpqrstuvwxyz'.indexOf(ch); b >= 0; b--) { if (lat) { const mid = (lo + hi) / 2; if ((v >> b) & 1) lo = mid; else hi = mid; } lat = !lat; } return Math.round((lo + hi) / 2); };
    for (let i = 0; i < 60; i++) for (let k = 0; k < (i < 30 ? 2 : 1); k++) points.push(od(`M${i}-${k}`, '2026-11-10', 10 + (i % 30) * 2, i < 30 ? 30 : 30.01));
    const c = await start(page, 412, {points, phone: {loc: true, run: false, left: 0, rows: []}, answer, nameWait: wait}); await place(c); await openList(c);
    await expect(c.root.locator('[data-pl-place]')).toHaveCount(60); await expect.poll(() => c.seen.asked.length).toBeGreaterThan(0);
    const cells = await c.root.locator('[data-pl-place]').evaluateAll(els => els.map(e => e.dataset.plPlace));
    const spot = key => c.root.locator('.photos-pl-list').evaluate((l, k) => { const b = l.querySelector(`[data-pl-place="${k}"]`); return b && Math.round(b.getBoundingClientRect().top - l.getBoundingClientRect().top); }, key);
    const pair = key => cells.find(x => latOf(x) === latOf(key));
    const small = cells[45]; expect(pair(small)).not.toBe(small); await c.root.locator(`[data-pl-place="${small}"]`).focus(); await c.root.locator('.photos-pl-list').evaluate((l, k) => { l.scrollTop += l.querySelector(`[data-pl-place="${k}"]`).getBoundingClientRect().top - l.getBoundingClientRect().top - 100; }, small);
    const top = await spot(small); expect(top).toBe(100);
    free(); await expect(c.root.locator('[data-pl-place]')).toHaveCount(30);
    const big = c.root.locator(`[data-pl-place="${pair(small)}"]`); await expect(big).toBeFocused(); expect(Math.abs(await spot(pair(small)) - top)).toBeLessThanOrEqual(1); expect(c.state.errors).toEqual([]);
  });

  test('옛 앱(places 없음): 원드라이브만 보이고 깨지지 않는다', async ({page}) => {
    const c = await start(page, 412, {can: {}}); await place(c);
    await expect(c.root.locator('[data-pl-line]')).toContainText('장소 4곳 · 위치 없는 사진 2장'); await expect(c.root.locator('[data-pl-phone]')).toHaveCount(0); expect(c.seen.reads).toBe(0);
    expect(c.seen.rpc.filter(r => r[0] === 'app_photo_place_points').every(r => r[1].p_all === false)).toBe(true); expect(c.state.errors).toEqual([]);
  });

  test('폰 위치 권한이 없으면 [허용], 허락 뒤 읽는 수가 보이고 다 읽으면 한 번 다시 받아 폰 사진이 더해진다', async ({page}) => {
    const c = await start(page, 412, {phone: {loc: false, run: false, left: 4, rows: []}}); await place(c);
    const say = c.root.locator('[data-pl-phone]'); await expect(say).toHaveText('폰 사진 위치를 볼 수 있게 허용해 주세요 허용'); await expect(c.root.locator('[data-pl-line]')).toContainText('장소 4곳');
    await say.getByRole('button', {name: '허용'}).click(); expect((await page.evaluate(() => window.__photoSent)).at(-1)).toBe('photos:places:read');
    await page.evaluate(() => window.__photoSay('photos:places:{"loc":true,"run":true,"left":3,"total":4}')); await expect(say).toHaveText('폰 사진 위치 읽기 · 3장 남음');
    c.seen.phone = {loc: true, run: false, left: 0, rows: PH};
    await page.evaluate(() => window.__photoSay('photos:places:{"loc":true,"run":false,"left":0,"total":4}'));
    await expect(c.root.locator('[data-pl-line]')).toContainText('장소 5곳 · 위치 없는 사진 2장'); await expect(say).toHaveCount(0); expect(c.seen.reads).toBe(2); expect(c.state.errors).toEqual([]);
  });

  // PLACE7: 원드라이브에 위치 있는 사진이 없고 폰 사진은 아직(허용 전·읽는 중·덜 읽음) — 지도가 고장 난 것이 아니다.
  for (const [name, state, say, act] of [['허용 전', {loc: false, run: false, left: 4}, '폰 사진 위치를 볼 수 있게 허용해 주세요', '허용'], ['읽는 중', {loc: true, run: true, left: 3}, '폰 사진 위치 읽기 · 3장 남음', null], ['덜 읽음', {loc: true, run: false, left: 4}, '폰 사진 4장은 위치를 아직 안 읽었어요', '지금 읽기']]) {
    test(`장소 0곳 + 폰 사진 ${name}: '열 수 없어요'가 아니라 보일 장소가 없다는 말과 할 일, 다 읽으면 지도`, async ({page}) => {
      const c = await start(page, 412, {points: OD.filter(x => x[4] === null), phone: {...state, rows: []}}); await place(c);
      const off = c.root.locator('.photos-pl-off'), note = c.root.locator('[data-pl-phone]');
      await expect(off).toHaveText('아직 지도에 보일 장소가 없어요'); await expect(note).toHaveText(`${say} ${act || ''}`.trim()); await expect(note.getByRole('button')).toHaveCount(act ? 1 : 0);
      await expect(c.root).not.toContainText('열 수 없어요'); expect(c.maps.loads).toBe(0);
      await shot(page, `empty-${state.loc ? (state.run ? 'run' : 'left') : 'ask'}-412`);
      if (act) { await note.getByRole('button', {name: act}).click(); expect((await page.evaluate(() => window.__photoSent)).at(-1)).toBe('photos:places:read'); }
      c.seen.phone = {loc: true, run: false, left: 0, rows: PH};
      await page.evaluate(() => { window.__photoSay('photos:places:{"loc":true,"run":true,"left":2,"total":4}'); window.__photoSay('photos:places:{"loc":true,"run":false,"left":0,"total":4}'); });
      await expect(page.locator('[data-fake-mark]').first()).toBeVisible(); await expect(off).toHaveCount(0); await expect(note).toHaveCount(0); expect(c.maps.loads).toBe(1); expect(c.state.errors).toEqual([]);
    });
  }

  test('지도를 받는 동안 화면을 펼쳐 다시 그려도 기다림 모양이고 "열 수 없어요"가 뜨지 않는다', async ({page}) => {
    await page.addInitScript(() => { window.__sawOff = 0; new MutationObserver(() => { if (document.querySelector('.photos-pl-off')) window.__sawOff++; }).observe(document, {childList: true, subtree: true}); });
    let give; const c = await start(page, 412, {mapWait: new Promise(ok => { give = ok; })});
    await c.sel.selectOption('map'); await expect.poll(() => c.maps.loads).toBe(1);
    await page.setViewportSize({width: 690, height: 860}); await expect(c.root.locator('[data-wait]').first()).toBeVisible();
    await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)))); expect(await page.evaluate(() => window.__sawOff)).toBe(0);
    give(); await expect(page.locator('[data-fake-mark]').first()).toBeVisible(); expect(await page.evaluate(() => window.__sawOff)).toBe(0); expect(c.maps.loads).toBe(1); expect(c.state.errors).toEqual([]);
  });

  test('폰 읽기가 실패해도 원드라이브는 보인다', async ({page}) => {
    const c = await start(page, 412, {phone: {rows: 'x'}}); await place(c);
    await expect(c.root.locator('[data-pl-line]')).toContainText('장소 4곳'); expect(c.state.errors).toEqual([]);
  });

  test('끝 줄을 위로 끌면 목록이 열리고 아래로 끌면 닫힌다', async ({page}) => {
    const c = await start(page, 412); await place(c); await expect(page.locator('[data-fake-mark]').first()).toBeVisible();
    const line = c.root.locator('[data-pl-line]'), touch = await page.context().newCDPSession(page);
    const drag = async dy => { const b = await line.boundingBox(), x = b.x + 100, y = b.y + 20; await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]}); for (let i = 1; i <= 6; i++) await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y + dy * i / 6}]}); await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); };
    await drag(-90); await expect(line).toHaveAttribute('aria-expanded', 'true'); await drag(90); await expect(line).toHaveAttribute('aria-expanded', 'false');
  });
});

test.describe('PC', () => {
  test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});

  test('목록 줄 우클릭·Shift+F10 = [이름 바꾸기]. 바꾼 이름이 앞서고 되돌리기가 된다. 지도 위 우클릭은 브라우저 메뉴 없음', async ({page}) => {
    const c = await start(page, 1280, {app: false}); await place(c); await expect.poll(async () => (await rows(c))[0][0]).toBe('가상시 가상구 가짜동');
    const row = c.root.locator('[data-pl-place]').first(); await row.click({button: 'right'});
    await page.locator('#rowMenu').getByRole('button', {name: '이름 바꾸기'}).click();
    const box = page.locator('#photosPlaceName'); await expect(box.locator('[data-pl-name]')).toHaveValue('가상시 가상구 가짜동'); await box.locator('[data-pl-name]').fill('우리 텃밭'); await box.getByRole('button', {name: '저장'}).click();
    await expect(row.locator('.photos-pl-name')).toHaveText('우리 텃밭'); expect(c.seen.renamed).toEqual([[cellOf(A), '우리 텃밭']]);
    await page.getByRole('button', {name: '되돌리기'}).click(); await expect(row.locator('.photos-pl-name')).toHaveText('가상시 가상구 가짜동'); expect(c.seen.renamed[1]).toEqual([cellOf(A), null]);
    await row.focus(); await page.keyboard.press('Shift+F10'); await expect(page.locator('#rowMenu')).toBeVisible(); await page.keyboard.press('Escape');
    expect(await c.root.locator('.photos-pl-canvas').evaluate(el => !el.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true})))).toBe(true);
    await expect(c.root.locator('.photos-pl-from')).toHaveText('Google Maps'); expect(c.state.errors).toEqual([]);
  });

  test('합친 줄의 이름을 바꾸면 안의 자리 모두에 붙어 한 줄로 남고 되돌리기도 모두, 일부가 저장되지 않으면 그렇게 말한다', async ({page}) => {
    const fail = [], c = await start(page, 1280, {...MIXED, app: false, renameFail: fail}); await place(c); await expect.poll(async () => (await rows(c))[0]).toEqual(['오슬로, 노르웨이', '12장']);
    const box = page.locator('#photosPlaceName'), row = c.root.locator('[data-pl-place]').first(), cells = [cellOf(A), cellOf(B), cellOf(C)].sort(), ask = async () => { await row.click({button: 'right'}); await page.locator('#rowMenu').getByRole('button', {name: '이름 바꾸기'}).click(); await box.locator('[data-pl-name]').fill('우리 여행'); await box.getByRole('button', {name: '저장'}).click(); };
    await ask(); await expect.poll(async () => (await rows(c))[0]).toEqual(['우리 여행', '12장']); expect(c.seen.renamed.map(r => r[0]).sort()).toEqual(cells);
    await page.getByRole('button', {name: '되돌리기'}).click(); await expect.poll(async () => (await rows(c))[0]).toEqual(['오슬로, 노르웨이', '12장']); expect(c.seen.renamed.slice(3).map(r => r[1])).toEqual([null, null, null]);
    fail.push(cellOf(B)); await ask(); await expect(box).toContainText('저장하지 못했어요'); await expect.poll(async () => (await rows(c)).slice(0, 2)).toEqual([['우리 여행', '10장'], ['오슬로, 노르웨이', '2장']]);
    fail.length = 0; await box.getByRole('button', {name: '저장'}).click(); await expect(box).toHaveCount(0); await expect.poll(async () => (await rows(c))[0]).toEqual(['우리 여행', '12장']);
  });

  test('이름을 받는 중에 연 줄 메뉴·이름 창도 저장할 때는 지금 줄: 그사이 합쳐진 자리 모두에 붙고 초점은 그 줄로 돌아온다', async ({page}) => {
    for (const late of ['menu', 'window']) {
      let free; const wait = new Promise(ok => { free = ok; }), c = await start(page, 1280, {app: false, known: [], answer: {...MIXED.answer, [cellOf(A)]: 'Oslo, 노르웨이', [cellOf(B)]: '오슬로, 노르웨이'}, nameWait: wait}); await place(c); const row = c.root.locator('[data-pl-place]');
      await expect(row).toHaveCount(4); await row.first().click({button: 'right'}); const item = page.locator('#rowMenu').getByRole('button', {name: '이름 바꾸기'}), box = page.locator('#photosPlaceName'); await expect(item).toBeVisible();
      if (late === 'window') { await item.click(); await expect(box).toBeVisible(); }
      free(); await expect(row).toHaveCount(2);
      if (late === 'menu') await item.click();
      await box.locator('[data-pl-name]').fill('우리 여행'); await box.getByRole('button', {name: '저장'}).click(); await expect(box).toHaveCount(0);
      await expect.poll(async () => (await rows(c))[0]).toEqual(['우리 여행', '12장']); await expect.poll(() => c.seen.renamed.map(r => r[0]).sort()).toEqual([cellOf(A), cellOf(B), cellOf(C)].sort());
      await expect(row.first()).toBeFocused(); expect(c.state.errors).toEqual([]);
      await page.goto('about:blank'); await page.unrouteAll({behavior: 'ignoreErrors'});
    }
  });

  test('아직 켜지 않음: 지도 스크립트를 부르지 않고 한 줄 + 목록, 줄을 누르면 그 장소 사진 격자', async ({page}) => {
    const c = await start(page, 1280, {app: false, config: {ok: true, on: false, names: false}}); await place(c);
    await expect(c.root.locator('.photos-pl-off')).toHaveText('지도는 아직 켜지 않았어요 · 목록으로 보여요'); await expect(c.root.locator('[data-pl-place]')).toHaveCount(4); expect(c.maps.loads).toBe(0); expect(c.seen.asked).toEqual([]);
    await shot(page, 'off-1280');
    await c.root.locator('[data-pl-place]').first().click(); await expect(c.root.locator('[data-photos-open]')).toHaveCount(9);
    await c.root.locator('[data-photos-place-back]').click(); await expect(c.root.locator('[data-pl-place]')).toHaveCount(4); expect(c.state.errors).toEqual([]);
  });

  test('지도 스크립트를 못 받음·열쇠나 사용량 거절: 목록으로 이어진다', async ({page}) => {
    const c = await start(page, 1280, {app: false, mapFail: true}); await place(c);
    await expect(c.root.locator('.photos-pl-off')).toHaveText('지금은 지도를 열 수 없어요 · 목록으로 보여요'); await expect(c.root.locator('[data-pl-place]')).toHaveCount(4); expect(c.state.errors).toEqual([]);
  });
  test('열린 뒤 구글이 열쇠를 거절하면(gm_authFailure) 지도 자리만 한 줄로 바뀐다', async ({page}) => {
    const c = await start(page, 1280, {app: false}); await place(c); await expect(page.locator('[data-fake-mark]').first()).toBeVisible();
    await page.evaluate(() => window.gm_authFailure()); await expect(c.root.locator('.photos-pl-off')).toBeVisible(); await expect(c.root.locator('[data-pl-place]')).toHaveCount(4); expect(c.state.errors).toEqual([]);
  });

  test('예전에 기억한 장소 보기가 서버에 남아 있어도 [달력]은 달력으로 열리고 거르기는 그대로, 다음 저장 때 그 값이 빠진다', async ({page}) => {
    const c = await start(page, 1280, {app: false, prefs: {filter: 'video', cal: 'place'}}), filter = page.locator('[data-sf-tools="photos"] [data-photos-filter]');
    await c.sel.selectOption('calendar'); await expect(c.root.locator('.photos-cal-head')).toBeVisible(); await expect(c.root.locator('[data-photos-places]')).toHaveCount(0); await expect(filter).toHaveValue('video');
    expect(c.maps.loads).toBe(0); expect(c.seen.rpc).toEqual([]);
    await filter.selectOption('all'); await expect.poll(() => c.prefs.value?.photo_view).toEqual({filter: 'all'}); await expect(c.root.locator('.photos-cal-head')).toBeVisible();
  });

  test('운영자 기능이 없으면 보기 상자에 [지도]가 없고 주소로 와도 [사진]이 열리며 아무것도 묻지 않는다', async ({page}) => {
    asUser(page); // 시험 계정은 기본이 전체 기능이라 따로 밝힌다
    const c = await start(page, 1280, {app: false, features: ['photo_people'], at: 'map'}); await expect(c.sel).toHaveValue('all'); await expect(c.root.locator('[data-photos-open]').first()).toBeVisible();
    await expect(c.sel.locator('option')).toHaveText(['사진', '달력', '폴더', '앨범', '휴지통']); expect(new URL(page.url()).searchParams.get('tab')).toBe(null); expect(c.seen.rpc).toEqual([]); expect(c.maps.loads).toBe(0);
  });

  test('앞으로 가기: 닫은 장소 판은 [지도]를 볼 때만 다시 열린다', async ({page}) => {
    const c = await start(page, 1280, {app: false}); await place(c); await c.root.locator('[data-pl-place]').first().click(); await expect(c.root.locator('[data-pl-sheet]')).toBeVisible();
    await page.goBack(); await expect(c.root.locator('[data-pl-sheet]')).toHaveCount(0); await page.goForward(); await expect(c.root.locator('[data-pl-sheet]')).toBeVisible();
    await page.goBack(); await page.goBack(); await expect(c.sel).toHaveValue('all'); expect(c.state.errors).toEqual([]);
  });
});

// 이슈 5616번: 폭 넷에서 주소로 바로 열기·새로고침, 장소 하나 → 모두 보기 → 크게 보기 → 뒤로, 지도 위 크게 보기 → 뒤로, 다른 보기 → 뒤로.
for (const [width, height] of [[412, 860], [690, 860], [884, 860], [1280, 860]]) {
  test.describe(`보기 상자의 지도 ${width}`, () => {
    test.use(width >= 1200 ? {viewport: {width, height}, timezoneId: 'Asia/Seoul'} : {userAgent: ANDROID, viewport: {width, height}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
    test(`주소로 바로 열리고(다른 보기가 먼저 번쩍이지 않음) 뒤로가기가 한 겹씩 (${width})`, async ({page}) => {
      await page.addInitScript(() => { window.__sawOther = 0; if (new URL(location.href).searchParams.get('tab') === 'map') new MutationObserver(() => { if (document.querySelector('#photosRoot .photos-cal-head, #photosRoot [data-photos-list]')) window.__sawOther++; }).observe(document, {childList: true, subtree: true}); });
      const c = await start(page, width, {app: width < 1200, at: 'map'}), wrap = c.root.locator('[data-photos-places]'), sheet = c.root.locator('[data-pl-sheet]'), viewer = page.locator('[data-diary-viewer]');
      await expect(wrap).toBeVisible(); await expect(c.sel).toHaveValue('map'); await expect(page.locator('[data-fake-mark]').first()).toBeVisible();
      expect(await page.evaluate(() => window.__sawOther)).toBe(0); expect(c.maps.loads).toBe(1);
      await openList(c); await c.root.locator('[data-pl-place]').first().click(); await expect(sheet).toBeVisible(); const seen = await fakeView(page);
      await sheet.locator('[data-pl-photo]').first().click(); await expect(viewer.first()).toBeVisible(); await page.goBack(); await expect(viewer).toHaveCount(0); await expect(sheet).toBeVisible();
      await sheet.locator('[data-pl-all]').click(); await expect(c.root.locator('[data-photos-open]')).toHaveCount(9);
      await c.root.locator('[data-photos-open]').first().click(); await expect(viewer.first()).toBeVisible(); await page.goBack(); await expect(viewer).toHaveCount(0); await expect(c.root.locator('[data-photos-open]')).toHaveCount(9);
      await page.goBack(); await expect(sheet).toBeVisible(); expect(await fakeView(page)).toEqual(seen);
      await page.goBack(); await expect(sheet).toHaveCount(0); await expect(wrap).toBeVisible();
      // 장소 판이 열린 채 다른 보기로 → 뒤로 = [사진](다른 보기와 같은 규칙), 남은 겹 없음.
      await c.root.locator('[data-pl-line]').isEnabled() && await openList(c); await c.root.locator('[data-pl-place]').first().click(); await expect(sheet).toBeVisible();
      await c.sel.selectOption('calendar'); await expect(c.root.locator('.photos-cal-head')).toBeVisible(); await expect(wrap).toHaveCount(0);
      await page.goBack(); await expect(c.sel).toHaveValue('all'); await expect(wrap).toHaveCount(0);
      await place(c); expect((await fakeView(page)).maps).toBe(1); expect(c.maps.loads).toBe(1); expect(c.state.errors).toEqual([]);
    });
  });
}

test.describe('지도 위 크게 보기에서 지우기', () => {
  test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('지운 사진은 지도·목록에서 바로 빠지고 지도 자리에 사진 목록이 그려지지 않는다, 되돌리면 돌아온다', async ({page}) => {
    const c = await start(page, 1280, {app: false}); await place(c); await expect.poll(() => sumDots(page)).toBe(14);
    await c.root.locator('[data-pl-place]').first().click(); await c.root.locator('[data-pl-photo]').first().click();
    const viewer = page.locator('[data-diary-viewer]'); await viewer.locator('[data-od-delete]').click();
    await expect.poll(async () => (await rows(c))[0][1]).toBe('8장'); await expect(c.root.locator('[data-photos-list]')).toHaveCount(0);
    await page.getByRole('button', {name: '되돌리기'}).click(); await expect.poll(async () => (await rows(c))[0][1]).toBe('9장');
    await page.goBack(); await expect(c.root.locator('[data-pl-sheet]')).toBeVisible(); await expect.poll(() => sumDots(page)).toBe(14); expect(c.state.errors).toEqual([]);
  });
});
