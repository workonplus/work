import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { testOrigin } from './helpers/test-origin.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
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
    await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();
    await expect(page.locator('#calendarView')).toBeVisible();
    await page.locator('#calendarView .schedule-switch [data-view="diary"]').click();
  } else await page.locator('.app-nav [data-view="diary"]').click();
  await expect(page.locator('#diaryView')).toBeVisible();
  await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
}
const cell = (page, day) => page.locator(`#diaryRoot [data-diary-day="${day}"]`);
// OD-연결아이콘: 연결 표시는 [오늘] 오른쪽 아이콘 하나, 누르면 드롭다운(#diaryOdMenu).
const odIcon = page => page.locator('#diaryRoot [data-od-link]');
const odMenu = page => page.locator('#diaryOdMenu');
async function odPick(page, name) {
  await odIcon(page).click();
  await expect(odMenu(page)).toBeVisible();
  await odMenu(page).locator('button', { hasText: name }).click();
  await expect(odMenu(page)).toBeHidden();
}
// 크게 보기 사진 위 한 손가락 세로 밀기(dy<0 위, dy>0 아래). 터치 이벤트를 직접 보낸다.
async function swipe(page, dy) {
  await page.locator('#diaryRoot [data-diary-viewer-strip]').evaluate((el, dy) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const t = (cy) => new Touch({ identifier: 1, target: el, clientX: x, clientY: cy });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(y)], changedTouches: [t(y)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchmove', { touches: [t(y + dy)], changedTouches: [t(y + dy)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(y + dy)], bubbles: true }));
  }, dy);
}

for (const width of [390, 1280]) {
  test(`원드라이브 사진이 찍은 날짜에 모이고, 크게 보기에서 넘기며 ☆(버튼·위로 밀기·S키), [별표]에 모이고, 🗑은 묻지 않고 되돌리기 뒤 휴지통으로 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openDiary(page, width);
    const day = cell(page, '2026-10-12');
    await expect(day.locator('[data-diary-od-dot]')).toBeVisible();
    await expect(day).toHaveAttribute('aria-label', '10월 12일, 원드라이브 사진 6장');
    await expect(cell(page, '2026-10-11').locator('[data-diary-od-dot]')).toHaveCount(0);
    expect(f.edge.some(b => b.action === 'photos' && b.month === '2026-10')).toBe(true);
    await day.click();
    const detail = page.locator('#diaryRoot [data-diary-detail]'), grid = detail.locator('[data-diary-grid] .diary-grid-item');
    await expect(detail).toContainText('하루 기록 없음');
    await expect(grid).toHaveCount(6);
    await expect(grid.first().locator('img')).toBeVisible();
    // OD-사진크기: [－]는 칸을 늘리고 [＋]는 줄인다(폰 4→6, 넓은 화면 6→8). 끝 단계 버튼은 누를 수 없다. 격자를 다시 그리지 않는다.
    const cols = () => detail.locator('[data-diary-grid]').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    const firstImg = await grid.first().locator('img').elementHandle();
    expect(await cols()).toBe(width < 761 ? 4 : 6);
    await expect(detail.locator('[data-photo-size="1"]')).toBeEnabled({ enabled: width < 761 });
    await detail.locator('[data-photo-size="-1"]').click();
    await expect.poll(cols).toBe(width < 761 ? 6 : 8);
    expect(await firstImg.evaluate(el => el.isConnected)).toBe(true);
    await detail.locator('[data-photo-size="1"]').click();
    await expect.poll(cols).toBe(width < 761 ? 4 : 6);
    // 격자 위 두 손가락: 벌리면 크게(칸 줄임), 오므리면 작게(칸 늘림). 격자는 touch-action:pan-y라 화면 확대가 되지 않는다.
    const pinch = (from, to) => detail.locator('[data-diary-grid]').evaluate((el, [from, to]) => {
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + 20;
      const T = (id, x) => new Touch({ identifier: id, target: el, clientX: x, clientY: cy });
      const ev = (type, d) => el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [T(1, cx - d), T(2, cx + d)], changedTouches: [T(1, cx - d), T(2, cx + d)], bubbles: true, cancelable: true }));
      ev('touchstart', from); ev('touchmove', to); ev('touchend', to);
    }, [from, to]);
    expect(await detail.locator('[data-diary-grid]').evaluate(el => getComputedStyle(el).touchAction)).toBe('pan-y');
    await pinch(40, 70);
    await expect.poll(cols).toBe(width < 761 ? 3 : 6);
    await pinch(70, 40);
    await expect.poll(cols).toBe(width < 761 ? 4 : 8);
    // PHOTO-핀치꾹누르기: 핀치 손을 뗀 바로 뒤 오는 누르기는 사진 열기가 아니다(공용 attachPinch가 먹음).
    await detail.locator('[data-diary-grid]').evaluate(el => {
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + 20;
      const T = (id, x) => new Touch({ identifier: id, target: el, clientX: x, clientY: cy });
      const ev = (type, d) => el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [T(1, cx - d), T(2, cx + d)], changedTouches: [T(1, cx - d), T(2, cx + d)], bubbles: true, cancelable: true }));
      ev('touchstart', 40); ev('touchmove', 45); ev('touchend', 45);
      el.querySelector('[data-diary-open]').click();
    });
    await expect(page.locator('#diaryRoot [data-diary-viewer]')).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(detail.locator('.diary-star-mark:not([hidden])')).toHaveCount(0);
    expect(f.photoReads.every(r => r.size === 'small')).toBe(true);

    await grid.nth(0).click();
    const viewer = page.locator('#diaryRoot [data-diary-viewer]'), star = viewer.locator('[data-diary-star]'), count = viewer.locator('[data-diary-viewer-count]');
    await expect(viewer).toBeVisible();
    await expect(count).toHaveText('1 / 6');
    // 위 줄 오른쪽에 찍은 날짜·시각(아래 가운데 글은 직접 올린 사진의 설명만).
    await expect(viewer.locator('[data-diary-viewer-when]')).toContainText('10:00');
    await expect(viewer.locator('[data-diary-viewer-caption]')).toHaveText('');
    await expect(viewer.locator('.diary-viewer-more, [data-diary-viewer-stars]')).toHaveCount(0);
    await expect(viewer.locator('.diary-slide').first().locator('img:not(.img-slot-preview)')).toBeVisible();
    // 가까운 사진만 크게 받는다(6장 중 처음 3장).
    expect(new Set(f.photoReads.filter(r => r.size === 'large').map(r => r.id))).toEqual(new Set(['A1', 'A2', 'A3']));
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => f.starWrites.length).toBe(1);
    expect(f.starWrites[0].body).toEqual({ workspace_id: 'w', source: 'onedrive', item_key: 'A1', taken_day: '2026-10-12' });
    // 넘기기 + S 키
    await page.keyboard.press('ArrowRight');
    await expect(count).toHaveText('2 / 6');
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('s');
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    // 위로 밀기 = 별표(한 손가락, 충분히 길게). 짧게 밀면 아무 일도 없다.
    await page.keyboard.press('ArrowRight');
    await expect(count).toHaveText('3 / 6');
    await swipe(page, -30);
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await swipe(page, -160);
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => f.stars.map(s => s.item_key).sort()).toEqual(['A1', 'A2', 'A3']);
    await viewer.locator('[data-diary-viewer-close]').click();
    await expect(viewer).toHaveCount(0);
    await expect(detail.locator('.diary-star-mark:not([hidden])')).toHaveCount(3);

    // [별표]에는 별표한 3장만. 거기서 하나 풀면 닫을 때 목록에서 빠진다.
    await detail.locator('[data-diary-source="star"]').click();
    await expect(grid).toHaveCount(3);
    await grid.nth(0).click();
    await page.keyboard.press('s');
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => f.stars.map(s => s.item_key).sort()).toEqual(['A2', 'A3']);
    await viewer.locator('[data-diary-viewer-close]').click();
    await expect(grid).toHaveCount(2);
    await detail.locator('[data-diary-source="all"]').click();
    await expect(grid).toHaveCount(6);

    // 🗑 지우기: 묻지 않고 바로 목록에서 빠지고 '되돌리기'가 보인다. 되돌리면 같은 자리로, 요청은 없다.
    await grid.nth(0).click();
    await expect(count).toHaveText('1 / 6');
    await page.keyboard.press('ArrowRight');
    await expect(count).toHaveText('2 / 6');
    const writesBefore = f.starWrites.length;
    const dialogs = []; page.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
    const undo = viewer.locator('[data-diary-undo]');
    await viewer.locator('[data-od-delete]').click();
    await expect(count).toHaveText('2 / 5');
    await expect(viewer.locator('[data-diary-viewer-note]')).toContainText('휴지통으로 옮겼어요');
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(count).toHaveText('2 / 6');
    await expect(undo).toBeHidden();
    expect(f.edge.filter(b => b.action === 'photo-delete').length).toBe(0);
    // 다시 지우고 닫으면(되돌리기 시간 안이라도) 그때 휴지통 이동 요청 한 번, 별표 기록은 그대로.
    await viewer.locator('[data-od-delete]').click();
    await expect(count).toHaveText('2 / 5');
    await swipe(page, 160); // 아래로 밀기 = 닫기
    await expect(viewer).toHaveCount(0);
    await expect.poll(() => f.edge.filter(b => b.action === 'photo-delete').length).toBe(1);
    expect(f.edge.find(b => b.action === 'photo-delete')).toEqual({ action: 'photo-delete', id: 'A2', confirm: true });
    expect(f.starWrites.length).toBe(writesBefore);
    expect(f.stars.some(s => s.item_key === 'A2')).toBe(true);
    expect(dialogs).toEqual([]);
    await expect(grid).toHaveCount(5);
    await expect(day).toHaveAttribute('aria-label', '10월 12일, 원드라이브 사진 5장');
    expect(f.errors).toEqual([]);
  });
}

test('연결 전: 한 줄 안내 → 연결 버튼은 마이크로소프트 로그인으로, 돌아오면 폴더를 선택하고, 연결 끊기는 확인 뒤', async ({ page }) => {
  const f = await fixture(page, { status: { configured: true, connected: false, folder: null, can_delete: false }, days: {} });
  await page.route('https://login.microsoftonline.com/**', r => r.fulfill({ contentType: 'text/html', body: '<p>ms</p>' }));
  await openDiary(page, 390);
  await expect(odIcon(page)).toBeVisible();
  await expect(odIcon(page)).toHaveAttribute('data-state', 'off');
  await expect(odIcon(page)).toHaveAttribute('aria-label', '원드라이브 · 연결 안 됨');
  // 옛 연결 줄은 없다(아이콘 하나만).
  await expect(page.locator('#diaryRoot .diary-od-line')).toHaveCount(0);
  await expect(page.locator('#diaryRoot [data-diary-od]')).toBeHidden();
  await odIcon(page).click();
  await expect(odMenu(page)).toContainText('연결 안 됨');
  await odMenu(page).getByRole('button', { name: '원드라이브 연결' }).click();
  await page.waitForURL(/login\.microsoftonline\.com/);
  expect(f.edge.some(b => b.action === 'auth-start')).toBe(true);
  // 돌아오는 페이지: 코드를 # 뒤로 옮겨 일기로 보낸다.
  await page.goto(`${testOrigin}/app/onedrive-return.html?code=abc12345&state=s.t`);
  await expect(page.locator('#diaryRoot [data-diary-od]')).toContainText('연결됐어요. 사진을 읽을 폴더를 선택해 주세요.');
  expect(f.edge.find(b => b.action === 'auth-finish')).toEqual({ action: 'auth-finish', code: 'abc12345', state: 's.t' });
  expect(new URL(page.url()).hash).toBe('');
  const panel = page.locator('#diaryRoot [data-diary-od]');
  await expect(panel.getByRole('button', { name: '사진', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: '사진', exact: true }).click();
  await expect(panel).toContainText('맨 위 › 사진');
  await panel.getByRole('button', { name: '이 폴더 쓰기' }).click();
  await expect(odIcon(page)).toHaveAttribute('aria-label', '원드라이브 · 연결됨 · 사진');
  await expect(odIcon(page)).toHaveAttribute('data-state', 'ok');
  expect(f.edge.find(b => b.action === 'folder-set')).toEqual({ action: 'folder-set', folder_id: 'F3' });
  await odPick(page, '연결 끊기');
  await expect(page.locator('.kptu-ask .kptu-ask-note')).toContainText('별표 기록도 남아요');
  await answerAsk(page, true);
  await expect(odIcon(page)).toHaveAttribute('data-state', 'off');
  expect(f.edge.some(b => b.action === 'disconnect')).toBe(true);
  expect(f.errors).toEqual([]);
});

test('원드라이브 준비가 안 된 서버에서는 연결 줄이 없고 하루 기록은 그대로다', async ({ page }) => {
  const f = await fixture(page, { status: { configured: false, connected: false, folder: null }, days: {} });
  await openDiary(page, 390);
  await expect(page.locator('#diaryRoot [data-diary-od]')).toBeHidden();
  await expect(odIcon(page)).toBeHidden();
  await cell(page, '2026-10-12').click();
  await expect(page.locator('#diaryRoot [data-diary-detail]')).toContainText('하루 기록 없음');
  await expect(page.locator('#diaryRoot [data-diary-detail] [data-diary-source]')).toHaveCount(0);
  // 원드라이브에는 연결 확인만 묻는다(OD-미리받기: 앱을 켤 때 한 번 + 일기를 열 때 한 번까지. '연결 안 됨'은 다시 쓰지 않는다).
  const actions = f.edge.map(b => b.action);
  expect(actions.length).toBeGreaterThanOrEqual(1); expect(actions.length).toBeLessThanOrEqual(2);
  expect(actions.every(a => a === 'status')).toBe(true);
  expect(f.errors).toEqual([]);
});

const TREE = () => ({
  top: { id: 'T', name: '카메라', count: 4, total: 30 },
  folders: [
    { id: 'A', name: '봄', parent_id: 'T', enabled: true, count: 5, total: 12 },
    { id: 'A1', name: '봄 여행', parent_id: 'A', enabled: true, count: 7, total: 7 },
    { id: 'B', name: '여름', parent_id: 'T', enabled: true, count: 14, total: 14 },
  ],
  indexing: false,
});
for (const width of [390, 1280]) {
  test(`설정 창: 하위 폴더 스위치를 펼치고 끈 뒤 [저장]하면 바뀐 폴더만 보내고 달 사진을 다시 읽는다. [취소]·뒤로가기는 보내지 않는다 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    f.tree = TREE();
    await openDiary(page, width);
    const panel = page.locator('#diaryRoot [data-diary-od]');
    await odPick(page, '하위 폴더 켜고 끄기');
    const sheet = panel.locator('[data-od-modal] [role="dialog"]');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('원드라이브 · 카메라');
    await expect(sheet).toContainText('하위 폴더도 함께 읽어요.');
    await expect(sheet.getByRole('button', { name: '위 폴더 바꾸기' })).toBeVisible();
    await expect(sheet.locator('.diary-od-toprow')).toHaveText('카메라 (이 폴더 바로 안)4장');
    const rows = sheet.locator('.diary-od-row');
    await expect(rows).toHaveCount(2);
    await expect(sheet.locator('[role="switch"][aria-checked="true"]')).toHaveCount(2);
    // 팝업이 하단바에 가리지 않는다.
    const box = await sheet.boundingBox(), tabs = await page.locator('.mobile-tabs').boundingBox().catch(() => null);
    if (width <= 760 && tabs) expect(box.y + box.height).toBeLessThanOrEqual(tabs.y + 1);
    // ▸ 펼치면 하위 폴더가 들여쓰기로 나온다.
    await sheet.getByRole('button', { name: '봄 하위 폴더' }).click();
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toHaveAttribute('data-depth', '1');
    // 상위를 끄면 하위는 흐려진다.
    await sheet.getByRole('switch', { name: '봄 사진 보기' }).click();
    await expect(rows.nth(1)).toHaveClass(/is-dim/);
    await sheet.getByRole('switch', { name: '봄 여행 사진 보기' }).click();
    // 취소: 아무것도 보내지 않는다.
    await sheet.getByRole('button', { name: '취소' }).click();
    await expect(sheet).toHaveCount(0);
    expect(f.toggles).toEqual([]);
    // 뒤로가기도 창 닫기.
    await odPick(page, '하위 폴더 켜고 끄기');
    await expect(sheet).toBeVisible();
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    // 저장: 바뀐 것만.
    await odPick(page, '하위 폴더 켜고 끄기');
    await sheet.getByRole('button', { name: '봄 하위 폴더' }).click();
    await sheet.getByRole('switch', { name: '봄 여행 사진 보기' }).click();
    await sheet.getByRole('switch', { name: '여름 사진 보기' }).click();
    await sheet.getByRole('switch', { name: '여름 사진 보기' }).click();
    const before = f.edge.filter(b => b.action === 'photos').length;
    await sheet.getByRole('button', { name: '저장' }).click();
    await expect(sheet).toHaveCount(0);
    expect(f.toggles).toEqual([{ action: 'folder-toggle', folder_id: 'A1', enabled: false }]);
    await expect.poll(() => f.edge.filter(b => b.action === 'photos').length).toBeGreaterThan(before);
    expect(f.errors).toEqual([]);
  });
  // STAB-메뉴닫힘(흔들림 묶음 B, 이슈 4821 — 뒤로가기 뒤 다시 연 창에서 '봄 하위 폴더' 30초 초과): 폴더 목록 답이 늦은 채 창을 뒤로가기로 닫고
  // 바로 다시 열면, 전에는 앞 창의 읽기가 끝날 때까지 '바쁨'이 남아 [하위 폴더 켜고 끄기]가 아무 일도 하지 않았다. 앞 창의 답을 붙잡아
  // 같은 차례를 만든다(시간이 아니라 순서로): 다시 연 창은 곧바로 뜨고, 앞 창의 늦은 답이 와도 새 창은 그대로다.
  test(`설정 창: 폴더 목록 답이 오기 전에 뒤로가기로 닫고 다시 열어도 창이 뜬다(앞 창의 늦은 답은 새 창에 닿지 않음) ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    f.tree = TREE();
    let release; const gate = new Promise(r => { release = r; }); let trees = 0;
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      if (r.request().postDataJSON()?.action === 'folders-tree' && trees++ === 0) await gate;
      await r.fallback();
    });
    await openDiary(page, width);
    const panel = page.locator('#diaryRoot [data-diary-od]'), sheet = panel.locator('[data-od-modal] [role="dialog"]');
    await odPick(page, '하위 폴더 켜고 끄기');
    await expect(sheet).toBeVisible(); // 창은 뜨고 폴더 목록은 아직(답을 붙잡음)
    await expect(sheet.locator('.diary-od-row')).toHaveCount(0);
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await odPick(page, '하위 폴더 켜고 끄기');
    await expect(sheet.locator('.diary-od-row')).toHaveCount(2);
    await sheet.getByRole('button', { name: '봄 하위 폴더' }).click();
    await expect(sheet.locator('.diary-od-row')).toHaveCount(3);
    // 앞 창의 답을 놓는다: 새 창(펼친 하위 폴더·단추)은 그대로, 바쁨 표시 없음.
    const answered = page.waitForResponse(r => r.url().includes('/functions/v1/onedrive-photos') && r.request().postDataJSON()?.action === 'folders-tree');
    release(); await answered;
    await expect(sheet.locator('.diary-od-row')).toHaveCount(3);
    await sheet.getByRole('switch', { name: '봄 여행 사진 보기' }).click();
    await expect(sheet.getByRole('switch', { name: '봄 여행 사진 보기' })).toHaveAttribute('aria-checked', 'false');
    await sheet.getByRole('button', { name: '저장' }).click();
    await expect(sheet).toHaveCount(0);
    expect(f.toggles).toEqual([{ action: 'folder-toggle', folder_id: 'A1', enabled: false }]);
    expect(f.errors).toEqual([]);
  });
}

test('사진 목록 받는 중: 429면 retry_after초 뒤, 409면 몇 초 뒤 다시 부르고 more:false에서 멈춘다. 화면을 떠나면 반복이 멈춘다', async ({ page }) => {
  const f = await fixture(page, { width: 390 });
  f.tree = TREE();
  f.syncPlan = [{ more: true, indexing: true }, { status: 429, json: { error: 'onedrive_throttled', retry_after: 1 } }, { more: true, indexing: true }, { more: false, indexing: false }];
  await openDiary(page, 390);
  const panel = page.locator('#diaryRoot [data-diary-od]');
  // UI-기다림표시통일 2차: 받는 중 글자 대신 회색 칸(wait-state.js) + 받은 장수.
  await expect(panel.locator('[data-od-sync] [data-wait]')).toHaveCount(1);
  await expect(panel.locator('[data-od-sync]')).toContainText('30장');
  await expect(panel.locator('[data-od-sync]')).toHaveCount(0, { timeout: 15000 });
  expect(f.edge.filter(b => b.action === 'sync')).toHaveLength(4);
  expect(f.errors).toEqual([]);
});

test('사진 목록 받기를 알 수 없는 오류가 막으면 알려진 문구로 보이고 반복하지 않는다', async ({ page }) => {
  const f = await fixture(page, { width: 390 });
  f.syncPlan = [{ status: 424, json: { error: 'onedrive_auth_expired' } }];
  await openDiary(page, 390);
  await expect(page.locator('#diaryRoot [data-diary-od]')).toContainText('원드라이브 연결이 풀렸어요. 다시 연결해 주세요.');
  expect(f.edge.filter(b => b.action === 'sync')).toHaveLength(1);
  // 오류는 아이콘의 작은 빨간 점, 드롭다운에도 같은 문구.
  await expect(odIcon(page)).toHaveAttribute('data-state', 'error');
  await expect(odIcon(page).locator('.od-link-dot')).toBeVisible();
  await odIcon(page).click();
  await expect(odMenu(page)).toContainText('원드라이브 연결이 풀렸어요. 다시 연결해 주세요.');
});

for (const width of [390, 1280]) {
  test(`원드라이브 아이콘: [오늘] 오른쪽 작은 아이콘, 드롭다운 항목, '하루 기록에서 사진 보이기'를 끄면 원드라이브 사진만 빠지고 다시 켜면 돌아온다 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openDiary(page, width);
    const icon = odIcon(page), today = page.locator('#diaryRoot [data-diary-today]');
    await expect(icon).toHaveAttribute('data-state', 'ok');
    await expect(icon).toHaveAttribute('aria-label', '원드라이브 · 연결됨 · 카메라');
    const a = await today.boundingBox(), b = await icon.boundingBox();
    expect(b.x).toBeGreaterThan(a.x + a.width - 1);
    expect(Math.abs((b.y + b.height / 2) - (a.y + a.height / 2))).toBeLessThanOrEqual(4);
    expect(b.height).toBeLessThanOrEqual(40);
    await expect(cell(page, '2026-10-12').locator('[data-diary-od-dot]')).toBeVisible();
    await icon.click();
    const menu = odMenu(page);
    await expect(menu).toContainText('연결됨 · 카메라');
    await expect(menu.locator('button')).toHaveText(['폴더 바꾸기', '하위 폴더 켜고 끄기', '✓하루 기록에서 사진 보이기', '연결 끊기']);
    // 뒤로가기로 닫힌다.
    await page.goBack();
    await expect(menu).toBeHidden();
    await odPick(page, '하루 기록에서 사진 보이기');
    await expect(cell(page, '2026-10-12').locator('[data-diary-od-dot]')).toHaveCount(0);
    await icon.click();
    await expect(menu.locator('[data-od-act="show"]')).toHaveAttribute('aria-checked', 'false');
    await menu.locator('[data-od-act="show"]').click();
    await expect(cell(page, '2026-10-12').locator('[data-diary-od-dot]')).toBeVisible();
    // 폴더 바꾸기 = 폴더 고르기 창.
    await odPick(page, '폴더 바꾸기');
    await expect(page.locator('#diaryRoot [data-od-modal]')).toContainText('맨 위');
    expect(f.errors).toEqual([]);
  });
}

test('원드라이브 상태 확인이 실패하면 아이콘에 빨간 점, 드롭다운 [다시 확인]', async ({ page }) => {
  const f = await fixture(page, { width: 390, statusFail: true });
  await openDiary(page, 390);
  await expect(odIcon(page)).toHaveAttribute('data-state', 'error');
  f.statusFail = false;
  await odPick(page, '다시 확인');
  await expect(odIcon(page)).toHaveAttribute('data-state', 'ok');
});

// DIARY-넣은사진표시: 그날 사진 모음에서 일기에 넣은 사진(일기 첨부)에만 왼쪽 위 '일기' 띠, 오른쪽 위 별표와 겹치지 않는다.
for (const width of [390, 1280]) {
  test(`하루 기록에 넣은 사진에만 왼쪽 위 '하루 기록' 띠가 보이고 별표와 겹치지 않는다 ${width}`, async ({ page }) => {
    const at = '2026-10-05T01:00:00Z';
    const att = id => ({ drive_file_id: id, file_name: id + '.jpg', mime_type: 'image/jpeg', size_bytes: 1200 });
    const diary = { id: 'd12', workspace_id: 'w', kind: 'diary', title: null, journal_day: '2026-10-12', raw_text: '', occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: false, attachments: [att('U1'), att('U2')], metadata: {} };
    const f = await fixture(page, { width });
    f.stars.push({ source: 'upload', item_key: 'U1', taken_day: '2026-10-12' }, { source: 'onedrive', item_key: 'A1', taken_day: '2026-10-12' });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.fulfill({ json: [diary] }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
    await openDiary(page, width);
    await cell(page, '2026-10-12').click();
    const grid = page.locator('#diaryRoot [data-diary-detail] [data-diary-grid] .diary-grid-item');
    await expect(grid).toHaveCount(8);
    const marks = page.locator('#diaryRoot [data-diary-grid] .diary-in-mark');
    await expect(marks).toHaveCount(2);
    await expect(marks.first()).toHaveText('하루 기록');
    for (let i = 0; i < 8; i++) await expect(grid.nth(i).locator('.diary-in-mark')).toHaveCount(i < 2 ? 1 : 0);
    // 세 칸 위치를 따로 읽으면 그 사이 화면이 밀릴 때(사진·덧글 줄 배치) 서로 다른 순간 값이 섞인다. 한 번에 같이 읽는다.
    const { m, s, g } = await grid.nth(0).evaluate(el => {
      const r = n => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
      return { m: r(el.querySelector('.diary-in-mark')), s: r(el.querySelector('.diary-star-mark')), g: r(el) };
    });
    expect(m.x).toBeLessThan(g.x + g.width / 2); expect(m.y).toBeLessThan(g.y + 12);
    expect(m.x + m.width).toBeLessThanOrEqual(s.x + 1);
    expect(m.height).toBeGreaterThanOrEqual(16); expect(m.height).toBeLessThanOrEqual(18);
    await expect(grid.nth(0)).toHaveAttribute('aria-label', /하루 기록에 넣은 사진, 별표/);
    await expect(grid.nth(2)).not.toHaveAttribute('aria-label', /하루 기록에 넣은/);
    expect(f.errors).toEqual([]);
  });
}

// DIARY-넣은사진원본: 사진 화면 [일기에 넣기]로 넣은 원드라이브·폰 사진은 줄인 사본이 일기 첨부가 되므로, 넣을 때 원본 식별값을
// 일기 행 metadata.photo_origins에 함께 적고(서버 저장), 그날 사진 모음의 원본 칸에도 '일기' 띠가 붙는다. 옛 일기(식별값 없음)는 그대로 띠가 없다.
test.describe('DIARY-넣은사진원본', () => {
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.7';
  const KEY = 'PhoneKeyForTest_0123456789';
  test.use({ userAgent: ANDROID });
  const PHONE = [{ id: '5', name: 'P5.jpg', day: '2026-10-12', taken_at: '2026-10-12T03:30:00.000Z', size_bytes: 10 }, { id: '6', name: 'P6.jpg', day: '2026-10-12', taken_at: '2026-10-12T04:30:00.000Z', size_bytes: 10 }]
    .map(m => ({ ...m, approx: false, kind: 'photo', width: 10, height: 10, duration_ms: null, screenshot: false, uploaded_at: m.taken_at }));
  async function phoneApp(page) {
    await page.addInitScript(key => {
      const listeners = [], say = data => setTimeout(() => listeners.forEach(fn => fn({ data })), 0);
      window.KPTUAppShell = {
        postMessage(m) { m = String(m); if (m === 'photos:hello' || m === 'photos:ask') say(`photos:state:{"access":"full","key":"${key}","trash":true,"hide":true,"ops":true,"manage":false}`); },
        addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
      };
    }, KEY);
  }
  async function diaryServer(page, f) {
    const rows = [];
    const at = '2026-10-12T01:00:00Z';
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
      const req = r.request(), q = new URL(req.url()).searchParams;
      const pick = x => q.getAll('journal_day').every(v => !v.startsWith('eq.') || v === 'eq.' + x.journal_day) && (!q.get('id') || 'eq.' + x.id === q.get('id')) && (!q.get('updated_at') || 'eq.' + x.updated_at === q.get('updated_at'));
      if (req.method() === 'GET') return r.fulfill({ json: rows.filter(pick) });
      if (req.method() === 'POST') { const b = req.postDataJSON(); const row = { id: 'd12', created_at: at, updated_at: at, archived_at: null, attachments: [], metadata: {}, doc: null, title: null, ...b }; rows.push(row); f.writes.push({ method: 'POST', body: b }); return r.fulfill({ status: 201, json: [row] }); }
      if (req.method() === 'PATCH') { const b = req.postDataJSON(); f.writes.push({ method: 'PATCH', body: b }); const hit = rows.filter(pick); hit.forEach(x => Object.assign(x, b)); return r.fulfill({ json: hit }); }
      return r.fulfill({ status: 500, json: {} });
    });
    let n = 0;
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async r => {
      if (r.request().method() !== 'POST') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      const row = rows[0]; n++; const att = { drive_file_id: 'U' + n, file_name: 'u' + n + '.jpg', mime_type: 'image/jpeg', size_bytes: 1200 };
      row.attachments = [...row.attachments, att]; row.updated_at = '2026-10-12T02:0' + n + ':00Z';
      return r.fulfill({ json: { ok: true, note_id: row.id, attachments: row.attachments } });
    });
    await page.route('**/__phone/**', r => {
      const u = new URL(r.request().url());
      if (!u.pathname.includes(`/__phone/${KEY}/`)) return r.fulfill({ status: 404, body: '' });
      if (u.pathname.endsWith('/page')) return r.fulfill({ json: { items: PHONE, next: null, total: PHONE.length } });
      if (u.pathname.endsWith('/months')) return r.fulfill({ json: { months: { '2026-10': PHONE.length } } });
      if (u.pathname.endsWith('/days')) return r.fulfill({ json: { days: {} } });
      if (u.pathname.includes('/thumb/')) return r.fulfill({ status: 200, contentType: 'image/jpeg', body: PNG });
      return r.fulfill({ status: 404, body: '' });
    });
    return rows;
  }
  // 사진 화면이 넘기는 것과 같은 모양: 받은 큰 그림 파일들 + 같은 순서의 원본 식별값.
  const putIn = (page, origins) => page.evaluate(async origins => {
    const m = await import('/app/diary-send.js');
    const mk = async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 20, 15); const blob = await new Promise(res => c.toBlob(res, 'image/jpeg')); return new File([blob], 'p.jpg', { type: 'image/jpeg' }); };
    const files = []; for (const _ of origins) files.push(await mk());
    return m.putPhotosInDiary(files, { day: '2026-10-12', origins });
  }, origins);
  const frame = async (page, width) => {
    await phoneApp(page);
    const state = await fixture(page, { width });
    state.writes = [];
    const rows = await diaryServer(page, state);
    return { state, rows };
  };

  test('원드라이브·폰 사진을 하루 기록에 넣으면 원본 식별값이 하루 기록 행에 저장되고, 두 원본 칸에 띠가 붙고 같은 날 다른 사진 칸에는 안 붙는다', async ({ page }) => {
    const { state, rows } = await frame(page, 390);
    const r = await putIn(page, ['onedrive:A1', 'phone:ms:5', '']);
    expect(r).toMatchObject({ ok: true, count: 3 });
    // 저장: 붙은 첨부 U1·U2(원본 id 있는 둘)만 photo_origins에 들어가고, 원본 식별값 없는 U3은 안 들어간다. 다른 metadata 칸은 그대로.
    expect(rows[0].metadata).toEqual({ photo_origins: { U1: 'onedrive:A1', U2: 'phone:ms:5' } });
    expect(rows[0].attachments.map(a => a.drive_file_id)).toEqual(['U1', 'U2', 'U3']);
    await openDiary(page, 390);
    await cell(page, '2026-10-12').click();
    const grid = page.locator('#diaryRoot [data-diary-detail] [data-diary-grid] .diary-grid-item');
    await page.locator('#diaryRoot [data-diary-detail] [data-diary-more]').click(); // DAYPICS: 처음엔 두 줄(7장+더 보기), 한 번 눌러 모두 보이게
    await expect(grid).toHaveCount(3 + 6 + 2);
    // 직접 올린 3장(U1~U3) 뒤에 원드라이브 6장(A1~A6), 폰 2장(P5·P6)
    const marked = await grid.evaluateAll(els => els.map(el => el.querySelectorAll('.diary-in-mark').length));
    expect(marked).toEqual([1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0]);
    await expect(grid.nth(3)).toHaveAttribute('aria-label', /하루 기록에 넣은 사진/);
    await expect(grid.nth(9)).toHaveAttribute('aria-label', /하루 기록에 넣은 사진/);
    // 띠와 별표 위치를 같은 순간에 한 번에 읽는다
    const { m, g } = await grid.nth(3).evaluate(el => { const r = n => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width }; }; return { m: r(el.querySelector('.diary-in-mark')), g: r(el) }; });
    expect(m.x).toBeLessThan(g.x + g.width / 2); expect(m.y).toBeLessThan(g.y + 12);
    expect(state.errors).toEqual([]);
  });

  test('같은 사진을 두 번 넣어도 깨지지 않고 각 사본과 원본 칸에 띠가 붙는다', async ({ page }) => {
    const { state, rows } = await frame(page, 390);
    await putIn(page, ['onedrive:A1']); await putIn(page, ['onedrive:A1']);
    expect(rows[0].metadata).toEqual({ photo_origins: { U1: 'onedrive:A1', U2: 'onedrive:A1' } });
    await openDiary(page, 390);
    await cell(page, '2026-10-12').click();
    const grid = page.locator('#diaryRoot [data-diary-detail] [data-diary-grid] .diary-grid-item');
    await page.locator('#diaryRoot [data-diary-detail] [data-diary-more]').click(); // DAYPICS: 처음엔 두 줄(7장+더 보기), 한 번 눌러 모두 보이게
    await expect(grid).toHaveCount(2 + 6 + 2);
    expect(await grid.evaluateAll(els => els.map(el => el.querySelectorAll('.diary-in-mark').length))).toEqual([1, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
    expect(state.errors).toEqual([]);
  });
});
