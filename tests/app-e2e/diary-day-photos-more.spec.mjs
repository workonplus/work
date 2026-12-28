import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import {openDayView,navClick} from './helpers/shell-navigation.mjs';
import { testOrigin } from './helpers/test-origin.mjs';
// JOURNAL-일기원드라이브 2단계: [일기]의 원드라이브 사진(날짜별 모아 보기)·스와이프 ☆ 별표·지우기(휴지통)·연결 한 줄.
// 지어낸 Supabase: onedrive-photos(Edge)와 app_diary_stars(별표 표). 시계는 2026-10-06 KST. 사진 바이트는 1x1 그림 하나다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const photo = (id, hour) => ({ id, name: id + '.jpg', taken_at: `2026-10-12T${String(hour).padStart(2, '0')}:00:00Z`, approx: false });

async function fixture(page, { width = 390, status = { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true }, days = null, statusFail = false } = {}) {
  const state = {
    days: days || { '2026-10-12': ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map((id, i) => photo(id, i + 1)) },
    stars: [], edge: [], syncPlan: [], tree: null, toggles: [], starWrites: [], photoReads: [], status: { ...status }, statusFail, errors: [],
  };
  page.on('pageerror', e => state.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) state.errors.push(m.text()); });
  await page.setViewportSize({ width, height: 900 });
  await openHome(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    if (req.method() === 'GET') return r.fulfill({ json: state.stars });
    if (req.method() === 'POST') {
      const body = req.postDataJSON(); state.starWrites.push({ method: 'POST', body });
      if (!state.stars.some(s => s.source === body.source && s.item_key === body.item_key)) state.stars.push({ source: body.source, item_key: body.item_key, taken_day: body.taken_day });
      return r.fulfill({ status: 201, json: [body] });
    }
    if (req.method() === 'DELETE') {
      state.starWrites.push({ method: 'DELETE', query: Object.fromEntries(q) });
      const key = q.get('item_key').replace(/^eq\./, '');
      state.stars = state.stars.filter(s => s.item_key !== key);
      return r.fulfill({ json: [] });
    }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') { state.photoReads.push(body); return r.fulfill({ status: 200, contentType: 'image/png', body: PNG }); }
    state.edge.push(body);
    if (body.action === 'status') return state.statusFail ? r.fulfill({ status: 503, json: { error: 'onedrive_unavailable' } }) : r.fulfill({ json: state.status });
    if (body.action === 'photos') return r.fulfill({ json: { month: body.month, days: state.days, truncated: false } });
    if (body.action === 'photo-delete') {
      for (const day of Object.keys(state.days)) state.days[day] = state.days[day].filter(p => p.id !== body.id);
      return r.fulfill({ json: { deleted: true } });
    }
    if (body.action === 'auth-start') return r.fulfill({ json: { url: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state=s.t' } });
    if (body.action === 'auth-finish') { state.status = { configured: true, connected: true, folder: null, can_delete: true }; return r.fulfill({ json: { connected: true } }); }
    if (body.action === 'sync') { const next = state.syncPlan.shift(); if (next && next.status) return r.fulfill({ status: next.status, json: next.json }); return r.fulfill({ json: next || { more: false, indexing: false } }); }
    if (body.action === 'folders-tree') return r.fulfill({ json: state.tree || { top: { id: 'T', name: '카메라', count: 4, total: 9 }, folders: [], indexing: false } });
    if (body.action === 'folder-toggle') { state.toggles.push(body); const f = state.tree.folders.find(x => x.id === body.folder_id); if (f) f.enabled = body.enabled; return r.fulfill({ json: { folder: { id: body.folder_id, enabled: body.enabled } } }); }
    if (body.action === 'folders') return r.fulfill({ json: { folders: body.parent_id ? [{ id: 'F3', name: '2026' }] : [{ id: 'F1', name: '사진' }, { id: 'F2', name: '문서' }] } });
    if (body.action === 'folder-set') { state.status = { configured: true, connected: true, folder: { name: '사진' }, can_delete: true }; return r.fulfill({ json: { folder: { name: '사진' } } }); }
    if (body.action === 'disconnect') { state.status = { configured: true, connected: false, folder: null, can_delete: false }; return r.fulfill({ json: { connected: false } }); }
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  return state;
}
async function openDiary(page, width) {
  if (width <= 760) {
    await openDayView(page);
  } else await navClick(page.locator('.app-nav [data-view="diary"]'));
  await expect(page.locator('#diaryView')).toBeVisible();
  await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
}
const cell = (page, day) => page.locator(`#diaryRoot [data-diary-day="${day}"]`);

// DAYPICS(요청 #4351): 일기 사진 그물은 처음 두 줄만 보이고, 두 줄째 마지막 칸이 [더 보기 +남은 장 수]다. 누르면 두 줄씩 늘고 다 보이면 버튼이 없어진다.
const twenty = () => ({ '2026-10-12': Array.from({ length: 20 }, (_, i) => photo('P' + (i + 1), (i % 14) + 1)) });
const colsOf = detail => detail.locator('[data-diary-grid]').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
const rowsOf = detail => detail.locator('[data-diary-grid]').evaluate(el => getComputedStyle(el).gridTemplateRows.split(' ').length);

for (const width of [412, 884, 1280]) {
  test(`사진 20장: 두 줄과 [더 보기 +N], 누르면 두 줄씩 늘고 끝나면 더 보기가 없고 [접기]로 돌아온다. 칸 수를 바꾸면 다시 맞는다 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width, days: twenty() });
    await openDiary(page, width);
    await cell(page, '2026-10-12').click();
    const detail = page.locator('#diaryRoot [data-diary-detail]');
    const photos = detail.locator('[data-diary-grid] .diary-grid-item'), more = detail.locator('[data-diary-more]');
    await expect(photos.first()).toBeVisible();
    // 처음부터 최종 모양: 사진 칸 수 = 두 줄 - 1, 더 보기 칸 하나.
    let cols = await colsOf(detail);
    expect(cols).toBe(width < 761 ? 4 : 6);
    await expect(photos).toHaveCount(2 * cols - 1);
    await expect(more).toHaveCount(1);
    await expect(more).toContainText(`+${20 - (2 * cols - 1)}`);
    expect(await rowsOf(detail)).toBe(2);
    // 더 보기: 두 줄 더. 남은 장이 다 들어가면 버튼이 사라진다.
    const moreBox = await more.boundingBox();
    expect(Math.min(moreBox.width, moreBox.height), '[더 보기] 칸은 누름 범위 44px 이상').toBeGreaterThanOrEqual(44);
    await more.click();
    if (4 * cols >= 20) { await expect(photos).toHaveCount(20); await expect(more).toHaveCount(0); }
    else { await expect(photos).toHaveCount(4 * cols - 1); await expect(more).toContainText(`+${20 - (4 * cols - 1)}`); await more.click(); await expect(photos).toHaveCount(20); await expect(more).toHaveCount(0); }
    // 늘린 뒤에는 [접기]가 생기고, 누르면 처음 두 줄과 [더 보기 +N]으로 돌아온다. 다시 더 보기도 된다.
    const less = detail.locator('[data-diary-less]');
    await expect(less).toHaveCount(1);
    // 누름 범위: 보이는 모양은 그대로(높이 작음), 누르는 범위는 44px 이상이고 [접기]를 가리키는 점이 범위 안에 있다.
    await less.scrollIntoViewIfNeeded();
    const hit = await less.evaluate(el => { const r = el.getBoundingClientRect(), a = getComputedStyle(el, '::after'), x = r.left + r.width / 2, top = r.top + parseFloat(a.top), h = parseFloat(a.height), w = r.width + 2 * -Math.min(0, parseFloat(a.left)); const at = y => document.elementFromPoint(x, y)?.closest('button') === el; return { visibleH: r.height, h, w, topOk: at(top + 1), botOk: at(top + h - 1), moreIsSeparate: !el.contains(document.querySelector('[data-diary-more]')) }; });
    expect(hit.visibleH, '보이는 높이는 그대로 작다').toBeLessThan(30);
    expect(hit.h, '누름 높이 44px 이상').toBeGreaterThanOrEqual(44);
    expect(hit.w, '누름 너비 44px 이상').toBeGreaterThanOrEqual(44);
    expect(hit.topOk && hit.botOk, '범위 위·아래 끝에서도 [접기]가 눌린다').toBe(true);
    await less.click();
    await expect(less).toHaveCount(0);
    await expect(photos).toHaveCount(2 * cols - 1);
    await expect(more).toContainText(`+${20 - (2 * cols - 1)}`);
    await more.click();
    await expect(less).toHaveCount(1);
    if (4 * cols < 20) { await more.click(); }
    await expect(photos).toHaveCount(20);
    // 눌러 늘린 줄 수는 접히지 않고 칸 수를 바꿔도 맞는다: [－]로 칸을 늘리면 줄 수는 그대로, 보이는 장 수가 맞게 바뀐다.
    await detail.locator('[data-photo-size="-1"]').click();
    await expect.poll(() => colsOf(detail)).not.toBe(cols);
    cols = await colsOf(detail);
    const shownNow = await photos.count(), hasMore = await more.count();
    if (hasMore) expect((shownNow + 1) % cols).toBe(0); else expect(shownNow).toBe(20);
    // [별표]로 바꿨다가 [전체]로 돌아오면 접힌 처음 모양으로 돌아온다(별표 없음 → 안내).
    await detail.locator('[data-diary-source="star"]').click();
    await expect(detail.locator('[data-diary-star-note]')).toBeVisible();
    await detail.locator('[data-diary-source="all"]').click();
    expect(f.errors).toEqual([]);
  });
}

test('사진이 두 줄 안에 다 들어가면 더 보기가 없고, 폴드를 펼치고 접으면 칸 수에 맞게 다시 맞는다', async ({ page }) => {
  const f = await fixture(page, { width: 412, days: twenty() });
  await openDiary(page, 412);
  await cell(page, '2026-10-12').click();
  const detail = page.locator('#diaryRoot [data-diary-detail]');
  const photos = detail.locator('[data-diary-grid] .diary-grid-item');
  await expect(photos).toHaveCount(7);
  await page.setViewportSize({ width: 884, height: 900 }); // 펼침: 한 줄 6칸
  await expect(photos).toHaveCount(11);
  await expect(detail.locator('[data-diary-more]')).toContainText('+9');
  await page.setViewportSize({ width: 412, height: 900 }); // 접음: 한 줄 4칸
  await expect(photos).toHaveCount(7);
  await expect(detail.locator('[data-diary-more]')).toContainText('+13');
  expect(f.errors).toEqual([]);
});

test('사진이 여섯 장이면 더 보기 없이 모두 보인다', async ({ page }) => {
  await fixture(page, { width: 412 });
  await openDiary(page, 412);
  await cell(page, '2026-10-12').click();
  const detail = page.locator('#diaryRoot [data-diary-detail]');
  await expect(detail.locator('[data-diary-grid] .diary-grid-item')).toHaveCount(6);
  await expect(detail.locator('[data-diary-more]')).toHaveCount(0);
});
