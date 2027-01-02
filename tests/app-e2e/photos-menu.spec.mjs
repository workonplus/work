import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { srcPick, openSrcMenu, openHeadMenu, sizeBtn } from './helpers/photo-head.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { holdCell } from './helpers/photo-hold.mjs';
import { phonePhotosFixture, openPhotos as openPhonePhotos, ANDROID } from './helpers/phone-photos-fixture.mjs';
// PHOTO-사진메뉴(docs/design/photo-menu.md): '사진' 메뉴 = 원드라이브 사진·동영상 최신순 격자(서버 library 쪽 읽기)·날짜 머리줄·[달력](days)·[휴지통](trash-*)·
// 거르기(전체·★·동영상·스크린샷, view_prefs.photo_view)·크게 보기(일기와 같은 부품)·길게 눌러 여러 장 고르기·설정 창(일기와 같은 부품, 이 화면 안에서).
// 지어낸 Supabase: onedrive-photos(Edge)·app_diary_stars·프로필 view_prefs. 시계는 2026-10-06 KST.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const media = (day, id, hour, extra = {}) => ({ id, name: id + '.jpg', day, taken_at: `${day}T${String(hour).padStart(2, '0')}:00:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null, ...extra });
const newest = (a, b) => b.taken_at.localeCompare(a.taken_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

async function fixture(page, { width = 390, status = { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } } = {}) {
  const state = {
    media: [
      ...['A1', 'A2', 'A3'].map((id, i) => media('2026-10-05', id, i + 1)), media('2026-10-02', 'B1', 3, { screenshot: true }),
      media('2026-09-20', 'V1', 4, { kind: 'video', duration_ms: 42000, name: 'V1.mp4' }),
      ...['C1', 'C2'].map((id, i) => media('2026-08-15', id, i + 1)),
    ],
    trash: [], stars: [], edge: [], starWrites: [], deletes: [], status: { ...status }, errors: [],
  };
  page.on('pageerror', e => state.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) state.errors.push(m.text()); });
  await page.setViewportSize({ width, height: 900 });
  // OD-미리받기(od-warm.js)는 앱을 켠 뒤 한가할 때 일기용 이번 달 목록(action 'photos')을 뒤에서 받는다. 이 시험은 사진 메뉴가 그 목록을
  // 쓰지 않는지만 보므로, 시각에 따라 끼어드는 미리 받기를 끈다(installOdWarm은 이미 있으면 다시 설치하지 않는다).
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await openHome(page);
  state.prefs = await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    if (req.method() === 'GET') return r.fulfill({ json: state.stars });
    if (req.method() === 'POST') {
      const body = req.postDataJSON(); state.starWrites.push({ method: 'POST', body });
      if (!state.stars.some(s => s.item_key === body.item_key)) state.stars.push({ source: body.source, item_key: body.item_key, taken_day: body.taken_day });
      return r.fulfill({ status: 201, json: [body] });
    }
    if (req.method() === 'DELETE') {
      const key = q.get('item_key').replace(/^eq\./, ''); state.starWrites.push({ method: 'DELETE', key });
      state.stars = state.stars.filter(s => s.item_key !== key);
      return r.fulfill({ json: [] });
    }
    return r.fulfill({ status: 500, json: {} });
  });
  const passes = (m, body) => body.filter === 'video' ? m.kind === 'video' : body.filter === 'shot' ? m.screenshot : body.filter === 'star' ? (body.star_ids || []).includes(m.id) : true;
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    state.edge.push(body);
    if (body.action === 'status') return r.fulfill({ json: state.status });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'library') {
      const c = body.cursor;
      const list = state.media.filter(m => passes(m, body) && (!c || m.taken_at < c.t || (m.taken_at === c.t && m.id < c.id))).sort(newest);
      const items = list.slice(0, body.limit), more = list.length > body.limit;
      return r.fulfill({ json: { items, next_cursor: more ? { t: items.at(-1).taken_at, id: items.at(-1).id } : null, indexing: false } });
    }
    if (body.action === 'months') {
      const months = {};
      for (const m of state.media.filter(x => passes(x, body))) months[m.day.slice(0, 7)] = (months[m.day.slice(0, 7)] || 0) + 1;
      return r.fulfill({ json: { months, total: Object.values(months).reduce((a, b) => a + b, 0) } });
    }
    if (body.action === 'days') {
      const days = {};
      for (const m of state.media.filter(x => passes(x, body) && x.day.startsWith(body.month)).sort((a, b) => a.taken_at.localeCompare(b.taken_at))) {
        if (!days[m.day]) days[m.day] = { count: 0, cover: { id: m.id, kind: m.kind } };
        days[m.day].count++;
      }
      return r.fulfill({ json: { month: body.month, days } });
    }
    if (body.action === 'photo-delete') {
      const ids = body.ids || [body.id];
      state.deletes.push(...ids);
      for (const id of ids) { const m = state.media.find(x => x.id === id); if (m) { state.media = state.media.filter(x => x !== m); state.trash.push(m); } }
      return r.fulfill({ json: body.ids ? { deleted: true, moved: ids, failed: {} } : { deleted: true, trashed: true } });
    }
    if (body.action === 'trash-list') return r.fulfill({ json: { items: state.trash.map(m => ({ ...m, trashed_at: '2026-10-06T00:00:00.000Z', purge_at: '2026-11-05T00:00:00.000Z', from: null })), purged: 0, truncated: false } });
    if (body.action === 'trash-restore') {
      const back = state.trash.filter(m => body.ids.includes(m.id));
      state.trash = state.trash.filter(m => !body.ids.includes(m.id)); state.media.push(...back);
      return r.fulfill({ json: { restored: back.map(m => m.id), failed: {} } });
    }
    if (body.action === 'trash-purge') {
      const gone = state.trash.filter(m => body.ids.includes(m.id));
      state.trash = state.trash.filter(m => !body.ids.includes(m.id));
      return r.fulfill({ json: { purged: gone.map(m => m.id), failed: {} } });
    }
    if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '카메라', count: 7, total: 7 }, folders: [{ id: 'F1', name: '여행', parent_id: 'T', enabled: true, count: 0, total: 0 }], indexing: false } });
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  return state;
}
async function openPhotos(page, width) {
  if (width <= 760) {
    // S68-37: 저장된 메뉴 순서가 없는 계정은 [사진]이 기본 하단바 칸, 순서를 저장한 계정은 [메뉴] 창 칸이다.
    { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}
const root = page => page.locator('#photosRoot');
const items = page => root(page).locator('[data-photos-open]');

for (const width of [390, 1280]) {
  test(`사진 메뉴: 최신순 격자(서버 쪽 읽기)·동영상 표시·크게 보기 ☆·★ 거르기·달력 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openPhotos(page, width);
    await expect(page.locator('[data-sf-tools="photos"] [data-photos-view] option')).toHaveText(['사진', '달력', '지도', '폴더', '앨범', '휴지통']);
    await expect(srcPick(page)).toHaveAttribute('aria-label', /원드라이브/);
    await expect(items(page)).toHaveCount(7);
    await expect(root(page).locator('.photos-day b')).toHaveText(['10월 5일 (월)', '10월 2일 (금)', '9월 20일 (일)', '8월 15일 (토)']);
    await expect(root(page).locator('.photos-day').first()).toContainText('· 3장');
    await expect(items(page).first().locator('img')).toBeVisible();
    expect(f.edge.find(b => b.action === 'library')).toMatchObject({ filter: 'all', limit: 120 });
    expect(f.edge.some(b => b.action === 'photos')).toBe(false);
    // 동영상 칸: 오른쪽 아래 '▶ 0:42'.
    await expect(root(page).locator('[data-photos-id="V1"] .photos-dur')).toHaveText('▶ 0:42');
    // 빠른 이동 막대: 달이 셋이라 보인다.
    await expect(root(page).locator('[data-photos-rail]')).toBeVisible();
    // 크게 보기: 일기와 같은 부품. 최신 사진(A3)부터, S 키 = 별표(서버 저장), Esc = 닫기.
    await items(page).first().click();
    const viewer = root(page).locator('[data-diary-viewer]');
    await expect(viewer).toBeVisible();
    await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('1 / 7');
    await expect(viewer.locator('.diary-viewer-actions button:not([hidden])')).toHaveText(['별표', '공유▾', '수정▾', '삭제', '메뉴']); // S49-34 PHOTO-아래줄정돈: 다섯 칸까지([수정 ▾]에는 이슈 5643번부터 모든 사진의 '설명')
    await viewer.locator('[data-strip-act="more"]').click(); await page.locator('#photoBarMenu').getByRole('button', { name: '정보', exact: true }).click();
    await expect(viewer.locator('[data-strip-original]')).toHaveText('⤓ 원본 다운로드');
    await page.keyboard.press('s');
    await expect.poll(() => f.starWrites.length).toBe(1);
    expect(f.starWrites[0].body).toMatchObject({ source: 'onedrive', item_key: 'A3', taken_day: '2026-10-05' });
    await expect(viewer.locator('[data-diary-star]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    await expect(items(page).first().locator('.diary-star-mark')).toBeVisible();
    // ★ 거르기: 서버에 별표 id를 보내 그것만. 고른 거르기는 서버(view_prefs.photo_view)에 기억.
    await page.locator('[data-sf-tools="photos"] [data-photos-filter]').selectOption('star');
    await expect(items(page)).toHaveCount(1);
    expect(f.edge.filter(b => b.action === 'library').at(-1)).toMatchObject({ filter: 'star', star_ids: ['A3'] });
    await expect.poll(() => f.prefs.value?.photo_view?.filter).toBe('star');
    await page.locator('[data-sf-tools="photos"] [data-photos-filter]').selectOption('video');
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).first()).toHaveAttribute('data-photos-id', 'V1');
    await page.locator('[data-sf-tools="photos"] [data-photos-filter]').selectOption('all');
    await expect(items(page)).toHaveCount(7);
    // [달력]: 칸마다 대표 사진과 장수(서버 days), 누르면 [사진]의 그날로. 뒤로가기 = 이전 칩.
    await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('calendar');
    await expect(root(page).locator('.photos-cal-head b')).toHaveText('2026년 10월');
    const day5 = root(page).locator('[data-photos-cal-day="2026-10-05"]');
    await expect(day5).toHaveAttribute('aria-label', '10월 5일 (월), 사진 3장');
    await expect(day5.locator('.photos-cal-c')).toHaveText('3');
    await page.goBack();
    await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('all');
    await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('calendar');
    await root(page).locator('[data-photos-cal="-1"]').click();
    await root(page).locator('[data-photos-cal="-1"]').click();
    await expect(root(page).locator('.photos-cal-head b')).toHaveText('2026년 8월');
    await root(page).locator('[data-photos-cal-day="2026-08-15"]').click();
    await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('all');
    await expect(root(page).locator('[data-photos-day="2026-08-15"]')).toBeInViewport();
    expect(f.errors).toEqual([]);
  });
}

// PHOTO-연월보기(S49-48): [사진] 탭 일별 격자 → [－] → 월 보기 → [－] → 연 보기. 줄을 누르면 한 단계 크게, 뒤로가기는 이전 단계, 단계는 서버(photo_zoom, 기기 종류 칸). 달력 탭에는 연·월 단계가 없다.
for (const width of [412, 884, 1440]) {
  test(`사진 메뉴: 연도 눈금(일별만) · [－]로 월 → 연 보기 · 줄 누르기 · 뒤로가기 = 이전 단계 · 서버 기억 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openPhotos(page, width);
    await expect(items(page)).toHaveCount(7);
    await expect(root(page).locator('[data-photos-rail] .photos-rail-year')).toHaveText(['2026']);
    const kind = width <= 760 ? 'phone' : 'pc';
    // S71-25 PHOTO-머리한줄: [－][＋]는 맨 위 줄 ⋯ 메뉴 안(눌러도 메뉴는 열린 채).
    const minus = sizeBtn(page, '-1'), plus = sizeBtn(page, '1');
    // 칸 수 단계 끝까지 작게 → 월 보기
    for (let k = 0; k < 8 && !(await root(page).locator('[data-photos-zoom]').count()); k++) { await openHeadMenu(page); await minus.click(); }
    const zoom = root(page).locator('[data-photos-zoom]');
    await expect(zoom).toHaveAttribute('data-photos-zoom', 'month');
    await expect.poll(() => f.prefs.value?.photo_zoom?.[kind]).toBe('month');
    await expect(root(page).locator('[data-photos-rail]')).toBeHidden();
    await expect(root(page).locator('[data-photos-zgo^="month:"]')).toHaveCount(3);
    await expect(root(page).locator('[data-photos-zgo="month:2026-08"]')).toHaveAttribute('aria-label', '2026년 8월, 사진 2장');
    await expect(root(page).locator('.photos-zrow:has([data-photos-zgo="month:2026-10"]) .photos-zph.has-photo')).toHaveCount(2);
    // 연 보기: 해 줄 하나, [－]는 끝
    await openHeadMenu(page); await minus.click();
    await expect(zoom).toHaveAttribute('data-photos-zoom', 'year');
    await expect(root(page).locator('[data-photos-zgo="year:2026"]')).toHaveAttribute('aria-label', '2026년, 사진 7장');
    await expect(minus).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('#photosHeadMenu')).toBeHidden();
    await expect.poll(() => f.prefs.value?.photo_zoom?.[kind]).toBe('year');
    // 해 줄 → 그 해 월 보기 → 달 줄 → 그 달 일별
    await root(page).locator('[data-photos-zgo="year:2026"]').click();
    await expect(zoom).toHaveAttribute('data-photos-zoom', 'month');
    await root(page).locator('[data-photos-zgo="month:2026-08"]').click();
    await expect(root(page).locator('[data-photos-zoom]')).toHaveCount(0);
    await expect(root(page).locator('[data-photos-day^="2026-08"]').first()).toBeVisible();
    await expect.poll(() => f.prefs.value?.photo_zoom?.[kind]).toBe('day');
    // 뒤로가기 = 이전 단계 (일별 → 월 → 연)
    await page.goBack();
    await expect(zoom).toHaveAttribute('data-photos-zoom', 'month');
    await page.goBack();
    await expect(zoom).toHaveAttribute('data-photos-zoom', 'year');
    // [＋]: 연 → 월 → 일별
    await openHeadMenu(page); await plus.click();
    await expect(zoom).toHaveAttribute('data-photos-zoom', 'month');
    await plus.click();
    await expect(root(page).locator('[data-photos-zoom]')).toHaveCount(0);
    await expect(items(page).first()).toBeVisible();
    // 달력 탭에는 연·월 단계가 없다(날짜 칸만)
    await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('calendar');
    await expect(root(page).locator('.photos-cal-head b')).toBeVisible();
    await expect(root(page).locator('[data-photos-lv], [data-photos-lv-go]')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
}

test('사진 메뉴: 길게 눌러 여러 장 선택 → [☆ 별표]·[🗑 삭제](묻지 않음, 되돌리기 뒤 한 번에) → [휴지통]에서 되살리기 390', async ({ page }) => {
  const f = await fixture(page, { width: 390 });
  await openPhotos(page, 390);
  await expect(items(page)).toHaveCount(7);
  const hold = locator => holdCell(page, locator);
  await hold(items(page).nth(0));
  await expect(root(page).locator('[data-photos-sel]')).toBeVisible();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('1개 선택됨');
  await expect(root(page).locator('[data-diary-viewer]')).toHaveCount(0);
  await items(page).nth(1).click();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('2개 선택됨');
  await expect(items(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  // 날짜 머리줄 ○ = 그날 전체 고르기.
  await root(page).locator('[data-photos-day-pick="2026-10-05"]').click();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('3개 선택됨');
  await root(page).locator('[data-photos-act-star]').click();
  await expect.poll(() => f.stars.map(s => s.item_key).sort()).toEqual(['A1', 'A2', 'A3']);
  // S49-9 PHOTO-보낸뒤선택풀기: 별표는 그 자리 표시만 바뀌어 고른 채 둔다. 풀기는 ✕.
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('3개 선택됨');
  await root(page).locator('[data-photos-sel-off]').click();
  await expect(root(page).locator('[data-photos-sel]')).toBeHidden();
  // 다시 고르고 지우기: 바로 목록에서 빠지고, 되돌리기 시간(5초) 뒤 한 번에(ids) 서버로 간다.
  await hold(items(page).nth(3));
  await items(page).nth(5).click();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('2개 선택됨');
  await root(page).locator('[data-photos-act-delete]').click();
  await expect(items(page)).toHaveCount(5);
  await expect(page.locator('.kptu-notice-undo')).toBeVisible();
  expect(f.deletes).toEqual([]);
  await expect.poll(() => f.deletes.slice().sort(), { timeout: 10000 }).toEqual(['B1', 'C2']);
  const del = f.edge.filter(b => b.action === 'photo-delete');
  expect(del).toHaveLength(1);
  expect(del[0]).toMatchObject({ confirm: true });
  expect(del[0].ids.slice().sort()).toEqual(['B1', 'C2']);
  // [휴지통]: 지운 두 장. 고르고 [되살리기] → 휴지통에서 빠지고 [사진]으로 돌아오면 다시 보인다.
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('trash');
  await expect(root(page).locator('.photos-top')).toContainText('30일 뒤 원드라이브 휴지통으로 가요');
  await expect(items(page)).toHaveCount(2);
  await items(page).nth(0).click();
  await expect(root(page).locator('[data-photos-trash-act]')).toBeVisible();
  await items(page).nth(1).click();
  await root(page).locator('[data-photos-restore]').click();
  await expect(items(page)).toHaveCount(0);
  expect(f.edge.find(b => b.action === 'trash-restore').ids.slice().sort()).toEqual(['B1', 'C2']);
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('all');
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('all');
  await expect(items(page)).toHaveCount(7);
  // 뒤로가기 = 선택 해제(화면 이동 아님).
  await hold(items(page).nth(0));
  await expect(root(page).locator('[data-photos-sel]')).toBeVisible();
  await page.goBack();
  await expect(root(page).locator('[data-photos-sel]')).toBeHidden();
  await expect(page.locator('#photosView')).toBeVisible();
  expect(f.errors).toEqual([]);
});

// PHOTO-핀치꾹누르기: 두 번째 손가락이 닿으면 꾹 누르기(선택 모드)·끌어 고르기를 바로 취소, 손 뗀 직후 누르기는 사진 열기가 아니다. 한 손가락 꾹 누르기는 그대로.
test('사진 메뉴: 핀치로 칸 수를 바꿔도 선택 모드·크게 보기가 켜지지 않고, 한 손가락 꾹 누르기는 선택 모드 390', async ({ page }) => {
  const f = await fixture(page, { width: 390 });
  await openPhotos(page, 390);
  await expect(items(page)).toHaveCount(7);
  const grid = root(page).locator('[data-diary-grid]').first();
  const cols = () => grid.evaluate(el => el.style.getPropertyValue('--photo-cols'));
  const before = await cols();
  // 첫 손가락(꾹 누르기 타이머가 걸림) → 0.1초 뒤 두 번째 손가락 → 0.5초 넘게 대고 있기 → 벌리기 → 모두 떼고 그 자리 누르기.
  const fingers = (phase, d = 0) => grid.evaluate((el, [phase, d]) => {
    const cells = el.querySelectorAll('[data-photos-open]'), a = cells[0], b = cells[1];
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const pa = { x: ra.left + ra.width / 2 - d, y: ra.top + ra.height / 2 }, pb = { x: rb.left + rb.width / 2 + d, y: rb.top + rb.height / 2 };
    const P = (t, n, id, primary, p) => n.dispatchEvent(new PointerEvent(t, { pointerId: id, isPrimary: primary, pointerType: 'touch', clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }));
    const T = (id, n, p) => new Touch({ identifier: id, target: n, clientX: p.x, clientY: p.y });
    const TE = (t, list) => a.dispatchEvent(new TouchEvent(t, { touches: list, changedTouches: list.length ? list : [T(1, a, pa)], bubbles: true, cancelable: true }));
    if (phase === 'one') { P('pointerdown', a, 1, true, pa); TE('touchstart', [T(1, a, pa)]); }
    if (phase === 'two') { P('pointerdown', b, 2, false, pb); TE('touchstart', [T(1, a, pa), T(2, b, pb)]); }
    if (phase === 'move') { TE('touchmove', [T(1, a, pa), T(2, b, pb)]); P('pointermove', b, 2, false, pb); }
    if (phase === 'up') { P('pointerup', b, 2, false, pb); TE('touchend', [T(1, a, pa)]); P('pointerup', a, 1, true, pa); TE('touchend', []); a.click(); }
  }, [phase, d]);
  await fingers('one');
  await page.waitForTimeout(100);
  await fingers('two');
  await page.waitForTimeout(700); // 두 손가락을 대고 움직이기 전(꾹 누르기 시간 0.5초가 지남)
  await expect(root(page).locator('[data-photos-sel]')).toBeHidden();
  await fingers('move', 60);
  await fingers('up', 60);
  await expect.poll(cols).not.toBe(before); // 핀치는 그대로 칸 수를 바꾼다
  await expect(root(page).locator('[data-photos-sel]')).toBeHidden();
  await expect(root(page).locator('[data-diary-viewer]')).toHaveCount(0);
  // 잠시 뒤 한 손가락 꾹 누르기 = 선택 모드(지금처럼).
  await page.waitForTimeout(500);
  await items(page).nth(0).evaluate(el => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: r.left + 5, clientY: r.top + 5, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(700);
  await items(page).nth(0).evaluate(el => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: r.left + 5, clientY: r.top + 5, bubbles: true, cancelable: true }));
    el.click();
  });
  await expect(root(page).locator('[data-photos-sel]')).toBeVisible();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('1개 선택됨');
  await expect(root(page).locator('[data-diary-viewer]')).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

// PHOTO-꾹누르고끌기(요청함 11/03 00:04): 꾹 눌러 선택 모드를 켠 손가락을 떼지 않고 아래로 끌면 그 사이 사진이 모두 골라진다(위아래도 고르기).
// 선택 모드에서 새로 눌러 옆으로 끌어 고르기는 지금처럼, 새로 눌러 위아래로 끌면 넘기기(고르기 아님). 손 뗀 뒤 누르기는 크게 보기를 열지 않는다.
test('사진 메뉴: 꾹 누른 손가락 그대로 아래로 끌면 이어 선택, 선택 모드 새 누르기 옆 끌기는 그대로 412', async ({ page }) => {
  const f = await fixture(page, { width: 412 });
  await openPhotos(page, 412);
  await expect(items(page)).toHaveCount(7);
  // 보이는 차례: A3 A2 A1 | B1 | V1 | C2 C1 (날짜마다 줄이 나뉨). 터치 포인터·터치 이벤트를 같은 손가락으로 보낸다.
  const finger = (type, index, { id = 5, dx = 0.5, dy = 0.5 } = {}) => page.evaluate(([type, index, id, dx, dy]) => {
    const el = document.querySelectorAll('#photosRoot [data-photos-open]')[index], r = el.getBoundingClientRect();
    const x = r.left + r.width * dx, y = r.top + r.height * dy;
    const target = document.elementFromPoint(x, y) || el;
    target.dispatchEvent(new PointerEvent(type, { pointerId: id, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }));
    if (type === 'pointermove') {
      const t = new Touch({ identifier: id, target, clientX: x, clientY: y });
      const ev = new TouchEvent('touchmove', { touches: [t], changedTouches: [t], bubbles: true, cancelable: true });
      target.dispatchEvent(ev);
      return ev.defaultPrevented;
    }
    if (type === 'pointerup') target.click();
    return null;
  }, [type, index, id, dx, dy]);
  await finger('pointerdown', 0);
  await page.waitForTimeout(700); // 꾹 누르기 0.5초
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('1개 선택됨');
  // 떼지 않고 아래로: A3 → B1(아래 줄). 이 손가락의 touchmove는 막혀 화면 넘기기가 아니다.
  expect(await finger('pointermove', 0, { dy: 0.9 })).toBe(true);
  expect(await finger('pointermove', 3, { dy: 0.3 })).toBe(true);
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('4개 선택됨');
  for (const i of [0, 1, 2, 3]) await expect(items(page).nth(i)).toHaveAttribute('aria-pressed', 'true');
  await expect(items(page).nth(4)).toHaveAttribute('aria-pressed', 'false');
  await finger('pointerup', 3);
  await expect(root(page).locator('[data-diary-viewer]')).toHaveCount(0);
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('4개 선택됨');
  // 선택 모드에서 새로 눌러 위아래로 끌면 넘기기: 고르기는 그대로, touchmove도 막지 않는다.
  await finger('pointerdown', 4, { id: 6 });
  expect(await finger('pointermove', 4, { id: 6, dy: 0.95 })).toBe(false);
  expect(await finger('pointermove', 5, { id: 6, dy: 0.5 })).toBe(false);
  await finger('pointercancel', 5, { id: 6 });
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('4개 선택됨');
  // 선택 모드에서 새로 눌러 옆으로 끌기 = 지금처럼 이어 고르기(C2 → C1).
  await finger('pointerdown', 5, { id: 7, dx: 0.2 });
  await finger('pointermove', 5, { id: 7, dx: 0.9 });
  await finger('pointermove', 6, { id: 7, dx: 0.5 });
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('6개 선택됨');
  await finger('pointerup', 6, { id: 7 });
  // 고르는 중 안 고른 칸을 꾹 누른 채 둘째 손가락을 대도 그 칸은 고른 채다.
  await finger('pointerdown', 4, { id: 8 }); await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('7개 선택됨');
  await page.evaluate(() => { const el = document.querySelectorAll('#photosRoot [data-photos-open]')[1], r = el.getBoundingClientRect(), o = { pointerId: 9, isPrimary: false, pointerType: 'touch', clientX: r.left + 9, clientY: r.top + 9, bubbles: true, cancelable: true }; for (const t of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(t, o)); });
  await finger('pointerup', 4, { id: 8 }); await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('7개 선택됨');
  await expect(root(page).locator('[data-diary-viewer]')).toHaveCount(0);
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('7개 선택됨');
  expect(f.errors).toEqual([]);
});

// PHOTO-실제아이콘(요청함 11/03 00:28): 원드라이브 아이콘은 공식 아이콘 원래 색, 꺼지면 같은 아이콘을 회색조로 엷게(바탕에 색을 칠하지 않음).
test('사진 메뉴: 원드라이브 아이콘은 공식 아이콘 원래 색, 바탕은 칠하지 않음 412', async ({ page }) => {
  const f = await fixture(page, { width: 412 });
  await openPhotos(page, 412);
  await expect(items(page)).toHaveCount(7);
  // S71-25 PHOTO-머리한줄: 원드라이브 아이콘은 [가져올 곳] 단추 안(켠 곳 아이콘).
  const link = srcPick(page).locator('[data-src="onedrive"]');
  await expect(link).toBeVisible();
  await expect(link.locator('svg.brand-ic-onedrive path')).toHaveCount(4);
  await expect(link.locator('svg.brand-ic-onedrive path').nth(1)).toHaveAttribute('fill', '#0078d4');
  const look = () => link.evaluate(el => ({ bg: getComputedStyle(el).backgroundColor, filter: getComputedStyle(el.querySelector('svg')).filter }));
  const on = await look();
  expect(on.filter).toBe('none');
  expect(on.bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  expect(f.errors).toEqual([]);
});

test('사진 메뉴: 원드라이브 설정 창(하위 폴더)을 일기로 넘어가지 않고 이 화면 안에서 연다 390', async ({ page }) => {
  const f = await fixture(page, { width: 390 });
  await openPhotos(page, 390);
  await expect(items(page)).toHaveCount(7);
  // S71-25 PHOTO-머리한줄: 연결 메뉴는 [가져올 곳] 고르기 맨 아래 [원드라이브 연결 설정](예전 아이콘 꾹 누르기·우클릭).
  await openSrcMenu(page);
  await page.locator('#photosSrcMenu [data-photos-src-od]').click();
  const menu = page.locator('#photosOdMenu');
  await expect(menu).toBeVisible();
  await menu.locator('button', { hasText: '하위 폴더 켜고 끄기' }).click();
  const sheet = root(page).locator('[data-od-modal] [role="dialog"]');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('원드라이브 · 카메라');
  await expect(sheet.locator('[data-od-sw="F1"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#photosView')).toBeVisible();
  await expect(page.locator('#diaryView')).toBeHidden();
  // [취소] = 창 닫기.
  await sheet.locator('[data-od-cancel]').click();
  await expect(root(page).locator('[data-od-modal]')).toHaveCount(0);
  await expect(page.locator('#photosView')).toBeVisible();
  expect(f.edge.some(b => b.action === 'folders-tree')).toBe(true);
  expect(f.errors).toEqual([]);
});

test('사진 메뉴: 원드라이브 연결 전에는 한 줄 안내와 [원드라이브 연결]만', async ({ page }) => {
  const f = await fixture(page, { width: 390, status: { configured: true, connected: false, folder: null, can_delete: false } });
  await openPhotos(page, 390);
  await expect(root(page).locator('[data-photos-body]')).toHaveText('원드라이브 연결 뒤 쓸 수 있어요.원드라이브 연결');
  await expect(items(page)).toHaveCount(0);
  expect(f.edge.some(b => b.action === 'library')).toBe(false);
  expect(f.errors).toEqual([]);
});

// UI-뒤로가기겹규칙(S47-4): [달력]에서 날짜를 누르면 달력 겹 위에 '그날 사진' 겹이 쌓인다.
// 뒤로가기 = 같은 달·같은 스크롤 위치의 [달력], 한 번 더 = [사진]. 폰 앱 뒤로(KPTURouter.back)도 같은 기록을 되돌린다.
test('사진 메뉴: 달력 → 날짜 → 뒤로가기 = 같은 달 달력(폴드 접은 화면 412)', async ({ page }) => {
  const f = await fixture(page, { width: 412 });
  await page.setViewportSize({ width: 412, height: 560 });
  await openPhotos(page, 412);
  await expect(items(page)).toHaveCount(7);
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('calendar');
  await root(page).locator('[data-photos-cal="-1"]').click();
  await root(page).locator('[data-photos-cal="-1"]').click();
  await expect(root(page).locator('.photos-cal-head b')).toHaveText('2026년 8월');
  const day = root(page).locator('[data-photos-cal-day="2026-08-15"]');
  await day.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => Math.round(window.scrollY));
  await day.click();
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('all');
  await expect(root(page).locator('[data-photos-day="2026-08-15"]')).toBeInViewport();
  // 브라우저 뒤로 = 같은 달 달력, 같은 스크롤 위치.
  await page.goBack();
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('calendar');
  await expect(root(page).locator('.photos-cal-head b')).toHaveText('2026년 8월');
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(y);
  await expect(page).toHaveURL(/tab=calendar/);
  // 폰 앱 뒤로와 같은 길(KPTURouter.back): 날짜 → 한 번 = 달력, 한 번 더 = [사진].
  await root(page).locator('[data-photos-cal-day="2026-08-15"]').click();
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('all');
  await page.evaluate(() => window.KPTURouter.back());
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('calendar');
  await expect(root(page).locator('.photos-cal-head b')).toHaveText('2026년 8월');
  await page.evaluate(() => window.KPTURouter.back());
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('all');
  await expect(page.locator('#photosView')).toBeVisible();
  // 그날 사진에서 다른 칩([휴지통])으로 가면 '그날 사진' 겹은 닫히고, 뒤로 한 번 = [사진]. 달력은 마지막에 본 달(8월) 그대로.
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('calendar');
  await expect(root(page).locator('.photos-cal-head b')).toHaveText('2026년 8월');
  await root(page).locator('[data-photos-cal-day="2026-08-15"]').click();
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('all');
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('trash');
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('trash');
  await page.goBack();
  await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('all');
  await expect(page.locator('#photosView')).toBeVisible();
  expect(f.errors).toEqual([]);
});

// UI-고르기줄(S48-54, 요청함 11/03 07:43·07:44 ②③④): 여러 장 고르기 아래 줄·크게 보기 아래 줄은 공용 부품(.kptu-actbar) 하나.
// 칸은 같은 너비로 줄 폭을 나누고(넓은 화면은 칸 최대 120px), 간격이 같고, 글자가 잘리지 않는다. 버튼마다 선 아이콘(📁·🗑 없음), 지우기도 다른 버튼과 같은 색.
// 세 폭(폰 412·폴드 펼침 768·PC 1280) 사진은 test-results/ui-audit/s48-54-*.png, 잰 값은 '::notice title=s48-54'.
for (const width of [412, 768, 1280]) test(`UI-선택줄: 사진 선택 줄·크게 보기 줄 같은 칸·같은 간격 ${width}`, async ({ page }) => {
  const { measureActBar, checkActBar } = await import('./helpers/act-bar-measure.mjs');
  const { mkdirSync } = await import('node:fs');
  const DIR = 'test-results/ui-audit'; mkdirSync(DIR, { recursive: true });
  const check = (a, e, l) => expect(a, l).toEqual(e);
  const f = await fixture(page, { width });
  await openPhotos(page, width);
  await expect(items(page)).toHaveCount(7);
  const b = await items(page).nth(0).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
  await expect(root(page).locator('[data-photos-sel]')).toBeVisible();
  const bar = root(page).locator('[data-photos-act]');
  await expect(bar).toBeVisible();
  const sel = await measureActBar(page, '#photosRoot [data-photos-act]');
  checkActBar(sel, check, `선택 줄 ${width}`);
  // 폭을 꽉 쓴다: 칸이 120px보다 좁으면 양 끝 여백은 줄 안쪽 여백(4px)뿐, 120px이면 양 끝 여백이 같다(가운데 정렬·같은 간격).
  if (sel.maxWidth < 119.5) { expect(sel.leftGap, '왼쪽 여백').toBeLessThanOrEqual(2); expect(sel.rightGap, '오른쪽 여백').toBeLessThanOrEqual(2); }
  else expect(Math.abs(sel.leftGap - sel.rightGap), '양 끝 여백 같음').toBeLessThanOrEqual(2);
  expect(sel.rows, '한 줄').toBe(1);
  expect(sel.minHeight, '누르는 높이').toBeGreaterThanOrEqual(32);
  expect(sel.svgCount, '선 아이콘 버튼(옮기기·삭제 포함)').toBeGreaterThanOrEqual(2);
  await expect(bar.locator('[data-photos-act-delete] .kptu-act-ic svg')).toHaveCount(1);
  expect(sel.iconColors.length, '아이콘 색 하나').toBe(1);
  expect(sel.dangerText, '삭제 글자도 다른 버튼과 같은 색(빨강 아님)').toBe(sel.dangerIcon);
  await expect(bar.locator('[data-photos-act-delete] .kptu-act-tx')).toHaveText('삭제');
  await page.screenshot({ path: `${DIR}/s48-54-photos-select-${width}.png` });
  await root(page).locator('[data-photos-sel-off]').click();
  await expect(bar).toBeHidden();
  // 크게 보기 아래 줄
  await items(page).first().click();
  const viewer = root(page).locator('[data-diary-viewer]');
  await expect(viewer).toBeVisible();
  const act = await measureActBar(page, '#photosRoot [data-diary-viewer] .diary-viewer-actions');
  // S49-23: 크게 보기 줄도 고르기 줄 목록(9개 안팎)이라 폭 412에서는 칸 몫(≈44px)보다 긴 이름([업데이트])의 칸만 글자 폭만큼 넓다(공용 규칙 min-width:min-content).
  // 그 한 칸 말고는 같은 폭이고, 칸이 더 많아지면 줄이 옆으로 밀린다(overflow-x:auto) — 폭이 넉넉한 폭에서는 예전처럼 모두 같다.
  const viewerCheck = (a, e, l) => { if (/칸 폭 같음/.test(l) && act.n >= 9) { expect(act.widthSpread, l).toBeLessThanOrEqual(6); return; } check(a, e, l); };
  checkActBar(act, viewerCheck, `크게 보기 줄 ${width}`);
  if (act.maxWidth < 119.5) { expect(act.leftGap).toBeLessThanOrEqual(6); expect(act.rightGap).toBeLessThanOrEqual(6); }
  else expect(Math.abs(act.leftGap - act.rightGap)).toBeLessThanOrEqual(2);
  expect(act.n, '크게 보기 줄은 다섯 칸까지').toBeLessThanOrEqual(5);
  expect(act.svgCount, '모든 칸이 같은 선 아이콘').toBe(act.n);
  await page.screenshot({ path: `${DIR}/s48-54-photos-viewer-${width}.png` });
  const esc = t => t.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  process.stdout.write(`::notice title=s48-54 photos ${width}::${esc(JSON.stringify({select: {n: sel.n, widths: sel.widths, left: Math.round(sel.leftGap), right: Math.round(sel.rightGap), bar: sel.barWidth}, viewer: {n: act.n, widths: act.widths, left: Math.round(act.leftGap), right: Math.round(act.rightGap)}}))}\n`);
  expect(f.errors).toEqual([]);
});

// C15 휴지통 우클릭(이슈 3636번): PC [휴지통] 보기 머리 줄('30일 뒤 원드라이브 휴지통으로 가요')을 우클릭하면 공용 줄 메뉴에 [휴지통 비우기] 한 줄.
// 고르면 [모두 비우기]와 같은 확인(N장) → 확인하면 휴지통의 모든 장을 trash-purge로 보낸다. 취소면 그대로.
test('C15 사진 휴지통 머리 줄 우클릭 = [휴지통 비우기] 한 줄 (1280)', async ({ page }) => {
  const f = await fixture(page, { width: 1280 });
  for (const id of ['B1', 'C2']) { const m = f.media.find(x => x.id === id); f.media = f.media.filter(x => x !== m); f.trash.push(m); }
  await openPhotos(page, 1280);
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('trash');
  await expect(items(page)).toHaveCount(2);
  const head = root(page).locator('.photos-top');
  await head.click({ button: 'right', position: { x: 10, y: 5 } });
  const menu = page.locator('#rowMenu');
  await expect(menu).toBeVisible();
  expect(await menu.locator('[data-row-item]').allInnerTexts()).toEqual(['휴지통 비우기']);
  await menu.locator('[data-row-item="trash-empty"]').click();
  const ask = page.locator('.kptu-ask');
  await expect(ask).toContainText('2장');
  await ask.locator('.kptu-ask-actions button').nth(0).click();
  await expect(ask).toHaveCount(0);
  expect(f.edge.some(b => b.action === 'trash-purge')).toBe(false);
  await head.click({ button: 'right', position: { x: 10, y: 5 } });
  await menu.locator('[data-row-item="trash-empty"]').click();
  await ask.locator('.kptu-ask-actions button').nth(1).click();
  await expect(items(page)).toHaveCount(0);
  expect(f.edge.find(b => b.action === 'trash-purge').ids.slice().sort()).toEqual(['B1', 'C2']);
  expect(f.errors).toEqual([]);
});

// 사진 우클릭 [다운로드](2026-12-25): 고르기 아래 줄 [공유] › [다운로드]와 같은 길. 원드라이브 원본 주소를 브라우저가 바로 받는다.
test('사진 우클릭 [다운로드] 1280: 한 장·선택한 여러 장(고르기 그대로)·동영상, 휴지통에는 없음', async ({ page }) => {
  const f = await fixture(page, { width: 1280 }), asked = [];
  await page.route('https://od-file.example.test/**', r => {
    const name = new URL(r.request().url()).pathname.slice(1);
    return r.fulfill({ status: 200, contentType: 'application/octet-stream', headers: { 'content-disposition': `attachment; filename="${name}"` }, body: PNG });
  });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
    const body = r.request().postDataJSON();
    if (body.action !== 'media-url') return r.fallback();
    asked.push(`${body.purpose}:${body.id}`);
    return r.fulfill({ json: { url: `https://od-file.example.test/${body.id}.bin`, kind: 'photo', name: `${body.id}.bin` } });
  });
  const files = [];
  page.on('download', d => files.push(d.suggestedFilename()));
  await openPhotos(page, 1280);
  await expect(items(page)).toHaveCount(7);
  const cell = id => root(page).locator(`[data-photos-id="${id}"]`), pm = page.locator('#photosPhotoMenu'), down = pm.getByRole('button', { name: '다운로드' });
  await cell('A3').click({ button: 'right' });
  expect((await pm.locator('button').allTextContents()).slice(0, 4)).toEqual(['선택', '별표', '공유', '다운로드']);
  await down.click();
  await expect.poll(() => files).toEqual(['A3.bin']);
  await expect(root(page).locator('[data-photos-sel]')).toBeHidden();
  // 맨 아래 줄 사진에서 열어도 메뉴가 화면 안.
  await cell('C1').click({ button: 'right' });
  const box = await pm.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(900);
  await page.keyboard.press('Escape');
  // 동영상은 선택·다운로드(보내기 줄 없음).
  await cell('V1').click({ button: 'right' });
  await expect(pm.getByRole('button', { name: '공유' })).toHaveCount(0);
  await down.click();
  await expect.poll(() => files).toEqual(['A3.bin', 'V1.bin']);
  // 선택한 사진 위에서 = 선택한 것 모두.
  await cell('A1').click({ button: 'right' });
  await pm.getByRole('button', { name: '선택' }).click();
  await cell('A2').click();
  await cell('A2').click({ button: 'right' });
  await down.click();
  await expect.poll(() => files.slice(2).sort()).toEqual(['A1.bin', 'A2.bin']);
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('2개 선택됨');
  expect(asked.slice().sort()).toEqual(['download:A1', 'download:A2', 'download:A3', 'download:V1']);
  await root(page).locator('[data-photos-sel-off]').click();
  // 휴지통 사진은 우클릭 메뉴가 없다(지금 규칙).
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('trash');
  await expect(pm).toBeHidden();
  expect(f.errors).toEqual([]);
});

test('폰 412: 사진 선택 [공유] 메뉴·크게 보기 [공유]의 글자는 다운로드', async ({ page }) => {
  await fixture(page, { width: 412 });
  await openPhotos(page, 412);
  await expect(items(page)).toHaveCount(7);
  await holdCell(page, items(page).nth(0));
  await root(page).locator('[data-photos-act-share]').click();
  await expect(page.locator('#shareMenu').getByRole('button', { name: '다운로드' })).toBeVisible();
  await expect(page.locator('#shareMenu')).not.toContainText('내려받기');
  await page.keyboard.press('Escape');
  await root(page).locator('[data-photos-sel-off]').click();
  await items(page).first().click();
  await root(page).locator('[data-diary-viewer] [data-diary-share]').click();
  await expect(page.locator('#shareMenu').getByRole('button', { name: '다운로드' })).toBeVisible();
});

test.describe('폰 사진', () => {
  test.use({ userAgent: ANDROID, viewport: { width: 1280, height: 900 } });
  test('우클릭 메뉴: 폰 사진에는 [다운로드] 없음(이미 폰에 있음), 원드라이브 사진에는 있음', async ({ page }) => {
    await phonePhotosFixture(page, { app: true });
    await openPhonePhotos(page, 1280);
    const pm = page.locator('#photosPhotoMenu');
    await page.locator('#photosRoot [data-photos-id="ph:1"]').click({ button: 'right' });
    await expect(pm.getByRole('button', { name: '선택' })).toBeVisible();
    await expect(pm.getByRole('button', { name: '다운로드' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.locator('#photosRoot [data-photos-id="O1"]').click({ button: 'right' });
    await expect(pm.getByRole('button', { name: '다운로드' })).toBeVisible();
  });
});
