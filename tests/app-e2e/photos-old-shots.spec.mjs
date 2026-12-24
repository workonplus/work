// PHOTO-더하기 P1 스크린샷 정리(요청 4180번, 고른 모양 docs/design/approved/photo-more.md D①): 거르기 '스크린샷'일 때 목록 위 한 줄
// '30일 지난 스크린샷 n장 [휴지통으로]' — 누르면 앱 휴지통으로 옮기고 알림 [되돌리기]. ★·앨범 사진은 빼고, 서버 허용이 없으면 줄이 없다. 사진은 가짜.
import {test, expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {pickSource} from './helpers/photo-head.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const ago = days => new Date(Date.parse('2026-10-06T01:00:00Z') - days * 86400000); // 시험 시계(home-entry.mjs now)는 2026-10-06 10:00 서울
const seoulDay = d => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 10);
const shot = (id, days) => { const t = ago(days); return {id, name: `Screenshot_${id}.png`, day: seoulDay(t), taken_at: t.toISOString(), size_bytes: 100, approx: false, kind: 'photo', screenshot: true, duration_ms: null, uploaded_at: t.toISOString()}; };
// 40·50·60일 전 스크린샷 셋(S3은 앨범에 든 것) + 3일 전 하나.
const SHOTS = [shot('S0', 3), shot('S1', 40), shot('S2', 50), shot('S3', 60)];

// 서버는 별표를 한 번에 1,000줄까지만 준다(limit이 더 커도).
const starPage = (r, rows) => { const q = new URL(r.request().url()).searchParams, from = Number(q.get('offset') || 0); return r.fulfill({json: rows.slice(from, from + Math.min(1000, Number(q.get('limit') || 1000)))}); };
async function start(page, {features = ['photo_people'], stars = []} = {}) {
  const calls = {deleted: [], restored: [], walks: 0, stars}; // stars: 서버 별표 줄(가짜), 'fail'이면 별표 읽기 실패
  const gone = new Set();
  const {state} = await phonePhotosFixture(page, {before: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES, ...features]}));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars' && u.search.includes('source=eq.onedrive'), r => (calls.stars === 'fail' ? r.fulfill({status: 500, json: {message: 'x'}}) : starPage(r, calls.stars)));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({json: [{id: 'T1', name: '모음', cover_key: null}]}));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tag_items', r => r.fulfill({json: [{tag_id: 'T1', source: 'onedrive', item_key: 'S3', taken_day: SHOTS[3].day}]}));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      if (body.action === 'library' && body.filter === 'shot') {
        if (body.cursor) calls.walks++;
        const list = SHOTS.filter(s => !gone.has(s.id) && (!body.cursor || s.taken_at < body.cursor.t));
        return r.fulfill({json: {items: list, next_cursor: null, indexing: false}});
      }
      if (body.action === 'photo-delete') { calls.deleted.push(body.ids); body.ids.forEach(id => gone.add(id)); return r.fulfill({json: {moved: body.ids, failed: {}}}); }
      if (body.action === 'trash-restore') { calls.restored.push(body.ids); body.ids.forEach(id => gone.delete(id)); return r.fulfill({json: {restored: body.ids, failed: {}}}); }
      return r.fallback();
    });
  }});
  await openPhotos(page, 1280);
  return {state, calls};
}
const root = page => page.locator('#photosRoot'), line = page => root(page).locator('[data-photos-old-shots]');
const ask = page => page.locator('.kptu-ask');
const pickShots = page => page.locator('[data-sf-tools="photos"] [data-photos-filter]').selectOption('shot');

test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});

test('스크린샷 거르기: 30일 지난 것 수(앨범 사진 빼고) 한 줄 → [휴지통으로] → [되돌리기]', async ({page}) => {
  const {state, calls} = await start(page);
  await expect(root(page).locator('[data-photos-open]').first()).toBeVisible();
  await expect(line(page)).toHaveCount(0); // 다른 거르기에서는 줄 없음
  await pickShots(page);
  await expect(line(page).locator('[data-photos-old-shots-text]')).toHaveText('30일 지난 스크린샷 2장');
  await expect(root(page).locator('[data-photos-open]')).toHaveCount(4);
  // 줄은 목록과 함께 한 번에: 줄이 생긴 뒤 목록 첫 칸 자리가 바뀌지 않는다.
  const top = () => root(page).locator('[data-photos-open]').first().evaluate(e => e.getBoundingClientRect().top);
  const y = await top(); await page.waitForTimeout(300); expect(await top()).toBe(y);
  if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/old-shots-1280.png`});
  await line(page).getByRole('button', {name: '휴지통으로'}).click();
  await ask(page).getByRole('button', {name: '휴지통으로', exact: true}).click(); // 작은 확인창
  await expect(page.getByText('2장을 휴지통으로 옮겼어요')).toBeVisible();
  expect(calls.deleted).toEqual([['S1', 'S2']]);
  await expect(root(page).locator('[data-photos-open]')).toHaveCount(2); // 3일 전 것·앨범 것만 남는다
  await expect(line(page)).toHaveCount(0);
  await page.getByRole('button', {name: '되돌리기', exact: true}).click();
  await expect.poll(() => calls.restored).toEqual([['S1', 'S2']]);
  await expect(line(page).locator('[data-photos-old-shots-text]')).toHaveText('30일 지난 스크린샷 2장');
  await expect(root(page).locator('[data-photos-open]')).toHaveCount(4);
  expect(state.errors).toEqual([]);
});

test('별표를 못 읽으면 줄을 내지 않는다 · 줄을 본 뒤 별표가 붙은 사진은 옮기지 않는다 · 누를 때 못 읽으면 옮기지 않는다', async ({page}) => {
  const {state, calls} = await start(page);
  // 줄을 본 뒤 S1에 별표가 붙었다(다른 기기) → 누르면 S2만 옮긴다.
  await pickShots(page);
  await expect(line(page).locator('[data-photos-old-shots-text]')).toHaveText('30일 지난 스크린샷 2장');
  calls.stars = [{source: 'onedrive', item_key: 'S1', taken_day: SHOTS[1].day}];
  await line(page).getByRole('button', {name: '휴지통으로'}).click();
  await expect(ask(page)).toContainText('원드라이브 스크린샷 1장을 휴지통으로 옮길까요?');
  await ask(page).getByRole('button', {name: '휴지통으로', exact: true}).click();
  await expect(page.getByText('1장을 휴지통으로 옮겼어요')).toBeVisible();
  expect(calls.deleted).toEqual([['S2']]);
  await expect(line(page)).toHaveCount(0); // 남은 S1은 별표라 세지 않는다
  // 별표 읽기가 실패하는 동안에는 줄이 없다(지킬 사진을 모르는 채 지우지 않는다).
  calls.stars = 'fail';
  await page.locator('[data-sf-tools="photos"] [data-photos-filter]').selectOption('all'); await pickShots(page);
  await expect(root(page).locator('[data-photos-open]').first()).toBeVisible();
  await expect(line(page)).toHaveCount(0);
  expect(calls.deleted).toEqual([['S2']]); expect(state.errors).toEqual([]);
});

test('줄이 보인 뒤 별표 읽기가 실패하면 [휴지통으로]는 아무것도 옮기지 않고 알린다', async ({page}) => {
  const {calls} = await start(page);
  await pickShots(page);
  await expect(line(page).locator('[data-photos-old-shots-text]')).toHaveText('30일 지난 스크린샷 2장');
  calls.stars = 'fail';
  await line(page).getByRole('button', {name: '휴지통으로'}).click();
  await expect(page.getByText('별표·앨범을 확인하지 못해 옮기지 않았어요')).toBeVisible();
  await expect(ask(page)).toHaveCount(0);
  expect(calls.deleted).toEqual([]);
});

test('서버 허용이 없는 작업공간은 줄이 없고 따로 세지도 않는다', async ({page}) => {
  asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
  const {state, calls} = await start(page, {features: []});
  await pickShots(page);
  await expect(root(page).locator('[data-photos-open]')).toHaveCount(4);
  await expect(line(page)).toHaveCount(0);
  expect(calls.walks).toBe(0); expect(state.errors).toEqual([]);
});

test('별표가 1,000개를 넘어도 끝까지 읽어, 뒤쪽 별표가 붙은 옛 스크린샷도 지킨다', async ({page}) => {
  // 별표는 사진 화면을 열 때 한 번 읽는다 — 화면을 열기 전에 준비한다(연 뒤에 바꾸면 이미 읽은 빈 별표로 셀 수 있다).
  await start(page, {stars: [...Array.from({length: 1500}, (_, i) => ({source: 'onedrive', item_key: `X${i}`, taken_day: '2026-09-30'})), {source: 'onedrive', item_key: 'S1', taken_day: SHOTS[1].day}]});
  await pickShots(page);
  await expect(line(page).locator('[data-photos-old-shots-text]')).toHaveText('30일 지난 스크린샷 1장');
});

// 가져올 곳에서 원드라이브를 끄면 목록은 폰 사진뿐이라 원드라이브 사본을 아직 모른다 → [완전히 삭제]를 누른 뒤 뒤에서 찾은 사본에 별표가 있으면 그 사진은 짝째 남긴다.
test.describe('폰 412', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true});
  test('원드라이브를 꺼 둔 채 [완전히 삭제]: 뒤에서 찾은 사본에 별표가 있으면 폰 사진도 사본도 남긴다', async ({page}) => {
    const deleted = [], P = [['51', 'C1', 40], ['52', 'C2', 50]].map(([id, copy, days], i) => ({copy, row: {...shot(id, days), size_bytes: 500 + i, width: 10, height: 10}}));
    const {state} = await phonePhotosFixture(page, {app: true, before: async () => {
      await page.addInitScript(() => { const send = window.KPTUAppShell.postMessage; window.__trashed = [];
        const listeners = [], add = window.KPTUAppShell.addEventListener;
        window.KPTUAppShell.addEventListener = (type, fn) => { if (type === 'message') listeners.push(fn); add(type, fn); };
        window.KPTUAppShell.postMessage = m => { send(m); if (String(m).startsWith('photos:trash:')) { const ids = String(m).slice(13).split(','); window.__trashed.push(...ids); setTimeout(() => listeners.forEach(fn => fn({data: `photos:trashed:{"ok":true,"count":${ids.length}}`})), 0); } }; });
      await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES, 'photo_people']}));
      await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars' && u.search.includes('source=eq.onedrive'), r => starPage(r, [{source: 'onedrive', item_key: 'C1', taken_day: P[0].row.day}]));
      await page.route(u => u.pathname.includes('/__phone/') && u.pathname.endsWith('/page'), r => {
        const q = new URL(r.request().url()).searchParams, before = Number(q.get('before') || 0), list = P.map(p => p.row).filter(p => !before || Date.parse(p.taken_at) < before);
        return r.fulfill({json: {items: list, next: null, total: list.length}});
      });
      await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
        const body = r.request().postDataJSON();
        if (body.action === 'library') { const list = P.map(p => ({...p.row, id: p.copy})).filter(p => !body.cursor || p.taken_at < body.cursor.t); return r.fulfill({json: {items: list, next_cursor: null, indexing: false}}); }
        if (body.action === 'copy-check') return r.fulfill({json: {ok: body.pairs.map(p => p.id), missing: [], unsure: []}});
        if (body.action === 'photo-delete') { deleted.push(...body.ids); return r.fulfill({json: {moved: body.ids, failed: {}}}); }
        return r.fallback();
      });
    }});
    await openPhotos(page, 412);
    await pickSource(page, 'onedrive'); // 끄기
    await pickShots(page);
    await expect(line(page).locator('[data-photos-old-shots-text]')).toHaveText('30일 지난 스크린샷 2장');
    await line(page).getByRole('button', {name: '휴지통으로'}).tap();
    await page.locator('.kptu-ask').getByRole('button', {name: /^완전히 삭제/}).tap();
    await expect(page.getByText('★·앨범 사진 1장은 남겼어요')).toBeVisible();
    expect(await page.evaluate(() => window.__trashed)).toEqual(['52']);
    expect(deleted).toEqual(['C2']);
    expect(state.errors).toEqual([]);
  });
});
