import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { wheelLanded } from './helpers/scroll-still.mjs';
// S73-128 PHOTO-막대누르기통과: 빠른 이동 막대는 손잡이만 누르기를 받는다(표준 J4). 도우미는 photos-rail-grab.spec.mjs와 같다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const pad = n => String(n).padStart(2, '0');
const newest = (a, b) => b.taken_at.localeCompare(a.taken_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
// years해 동안, 해마다 1·6·12월 10일에 사진 8장(한 날에 두 줄 — 오른쪽 끝 줄 칸이 생기게).
function makeMedia(years) {
  const out = [];
  for (let y = 0; y < years; y++) {
    const year = 2026 - y;
    for (const m of [12, 6, 1]) {
      if (year === 2026 && m > 10) continue;
      const day = `${year}-${pad(m)}-10`;
      for (let i = 0; i < 8; i++) out.push({ id: `P${year}${pad(m)}${i}`, name: 'p.jpg', day, taken_at: `${day}T${pad(i + 1)}:00:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null });
    }
  }
  return out;
}
// hold: 목록 답을 붙들 때 쓴다 — 요청마다 불러 돌려준 약속이 끝난 뒤 답한다.
async function fixture(page, { width, years, hold = null }) {
  const media = makeMedia(years);
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await openHome(page);
  await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'library') {
      await hold?.();
      const c = body.cursor;
      const list = media.filter(m => !c || m.taken_at < c.t || (m.taken_at === c.t && m.id < c.id)).sort(newest);
      const items = list.slice(0, body.limit), more = list.length > body.limit;
      return r.fulfill({ json: { items, next_cursor: more ? { t: items.at(-1).taken_at, id: items.at(-1).id } : null, indexing: false } });
    }
    if (body.action === 'months') {
      const months = {};
      for (const m of media) months[m.day.slice(0, 7)] = (months[m.day.slice(0, 7)] || 0) + 1;
      return r.fulfill({ json: { months, total: media.length } });
    }
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
}
async function openPhotos(page, width) {
  if (width <= 760) {
    // S68-37: 저장된 메뉴 순서가 없는 계정은 [사진]이 기본 하단바 칸, 순서를 저장한 계정은 [메뉴] 창 칸이다.
    { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}
const root = page => page.locator('#photosRoot');
const railOf = page => root(page).locator('[data-photos-rail]');
const box = async loc => (await loc.boundingBox());
// 손잡이가 멈출 때까지(휠 넘기기가 이어지는 동안 손잡이가 따라 움직인다) 기다린 뒤 그 자리 — 움직이는 손잡이 자리를 재고 누르면 빗나간다.
// 막대는 달 목록을 받은 뒤에 나온다(첫 사진보다 늦을 수 있음) — 먼저 보일 때까지 기다린다.
const stillBox = async loc => { await expect(loc).toBeVisible(); let a = await box(loc); await expect.poll(async () => { const b = await box(loc); const same = !!a && !!b && Math.abs(b.y - a.y) < 0.5; a = b; return same; }, { intervals: [120] }).toBe(true); return a; };
// 손잡이를 깨워 둔 채로(막대 초점 = 6초 깨움, 기존 키보드 동작) 누른다. 넘긴 뒤 1.8초면 숨으므로 느린 CI에서는 자리를 재는 사이 숨어
// 누르기가 빗나갔다(CI 반복 실패, 마지막 넘기기에서 누르기까지 1.8~2.8초). 넘겨서 깨우는 동작은 photo-year-bar·photos-rail-hold가 지킨다.
const keepAwake = rail => rail.evaluate(el => { el.blur(); el.focus({ preventScroll: true }); return el.classList.contains('is-awake'); });
const thumbOf = page => railOf(page).locator('[data-photos-rail-thumb]');
const viewer = page => root(page).locator('[data-diary-viewer]');
// 스크롤이 멈춘 뒤 읽는다: `wheel(0, 1)` 같은 작은 넘기기는 값이 내려앉기 전에 읽으면 한 칸(1px) 어긋나
// '사진 열기 전후 같음'·'끌어도 안 움직임' 비교가 실행마다 흔들렸다(#3457·#3468). 연속 6프레임 같은 값이면 멈춘 것.
const scrollY = page => page.evaluate(() => new Promise(resolve => {
  let last = Math.round(window.scrollY), same = 0, frames = 0;
  const tick = () => {
    const now = Math.round(window.scrollY);
    same = now === last ? same + 1 : 0; last = now; frames++;
    if (same >= 6 || frames > 120) resolve(now); else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}));
// 오른쪽 줄(화면 오른쪽 끝에 붙은 칸) 사진 가운데 — 세로 자리 y 근처에 있는 칸. avoid: 이 높이 ±gap 안의 칸은 건너뛴다(손잡이 자리).
const rightCell = (page, { near = null, avoid = null, gap = 50 } = {}) => page.evaluate(([near, avoid, gap]) => {
  const cells = [...document.querySelectorAll('#photosRoot [data-photos-open]')].map(e => e.getBoundingClientRect())
    .filter(r => r.width > 0 && r.right > innerWidth - 64 && r.top >= 0 && r.bottom <= innerHeight - 80 && r.top > 120)
    .map(r => ({ x: Math.round(r.right - 14), y: Math.round(r.top + r.height / 2) }))
    .filter(c => avoid == null || Math.abs(c.y - avoid) > gap);
  if (near != null) cells.sort((a, b) => Math.abs(a.y - near) - Math.abs(b.y - near));
  return cells[0] || null;
}, [near, avoid, gap]);
const hitAt = (page, x, y) => page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return { inRail: !!el?.closest('[data-photos-rail]'), photo: !!el?.closest('[data-photos-open]') }; }, [x, y]);
// 손잡이 눈에 보이는 가운데 높이.
const thumbMid = async page => { const t = await stillBox(thumbOf(page)); return t.y + t.height / 2; };

// S73-128 PHOTO-막대누르기통과(사용자 11/30 "사진 목록에서 화면 우측 열에 있는 사진 클릭하면 옛날로 감. 연도, 월이 인식되는 듯", 표준 J4):
// 빠른 이동 막대는 손잡이(와 깨어 있을 때 그 말풍선·가로 줄)만 누르기를 받는다. 막대 빈 곳·연도 글자·숨은 막대는 아래 사진이 받는다.
test.describe('사진 오른쪽 줄 누르기는 사진으로 412 터치', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('J4 스크롤 없이 오른쪽 줄 사진을 누르면 사진 보기가 열리고 자리는 그대로', async ({ page }) => {
    await fixture(page, { width: 412, years: 10 });
    await openPhotos(page, 412);
    await expect(root(page).locator('[data-photos-day]').first()).toBeVisible();
    await expect(railOf(page)).not.toHaveClass(/is-awake/); // 열자마자 손잡이를 깨우지 않는다(넘기기 전)
    const y0 = await scrollY(page);
    const c = await rightCell(page, { near: await thumbMid(page) });
    expect(c, '오른쪽 줄 사진').not.toBeNull();
    expect(await hitAt(page, c.x, c.y)).toEqual({ inRail: false, photo: true });
    await page.touchscreen.tap(c.x, c.y);
    await expect(viewer(page)).toBeVisible();
    expect(await scrollY(page)).toBe(y0);
  });

  test('J4 넘긴 뒤 손잡이가 깨어 있어도 손잡이가 아닌 오른쪽 줄 사진·연도 글자 자리를 누르면 사진이 열린다', async ({ page }) => {
    await fixture(page, { width: 412, years: 10 });
    await openPhotos(page, 412);
    const rail = railOf(page);
    await expect(root(page).locator('[data-photos-day]').first()).toBeVisible();
    for (const kind of ['cell', 'year']) {
      await page.mouse.move(206, 500); await page.mouse.wheel(0, 200);
      await expect(rail).toHaveClass(/is-awake/);
      const mid = await thumbMid(page);
      expect(await keepAwake(rail)).toBe(true); // 깨어 있는 채로 확인한다(숨어서 통과하는 일 없게)
      let c;
      if (kind === 'cell') c = await rightCell(page, { avoid: mid, gap: 70 });
      else {
        const ys = await rail.locator('.photos-rail-year').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; }));
        c = ys.find(p => Math.abs(p.y - mid) > 70 && p.y < 760);
      }
      expect(c, kind).toBeTruthy();
      expect(await hitAt(page, c.x, c.y), kind).toEqual({ inRail: false, photo: true });
      const y0 = await scrollY(page);
      await page.touchscreen.tap(c.x, c.y);
      await expect(viewer(page)).toBeVisible();
      expect(await scrollY(page)).toBe(y0);
      await page.goBack();
      await expect(viewer(page)).toHaveCount(0);
      await rail.evaluate(el => el.blur());
    }
  });

  // 사용자 결정(11/30 23:28, PR #3416 댓글): "우측 월 바를 꾹 눌러 잡고 이동해야 이동하고 한번 툭 터치한 건 우측 열 사진 누른 걸로 인식해야".
  test('J4 손잡이 위 짧은 누르기 = 그 아래 사진 열림, 꾹 누르지 않고 바로 끌기 = 잡혀서 그 달로 이동, 꾹 눌러 끌기 = 그 달로 이동', async ({ page }) => {
    await fixture(page, { width: 412, years: 10 });
    await openPhotos(page, 412);
    const rail = railOf(page), chip = rail.locator('[data-photos-rail-bubble]');
    await expect(root(page).locator('[data-photos-day]').first()).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await page.mouse.move(206, 500); await page.mouse.wheel(0, 200);
    await expect(rail).toHaveClass(/is-awake/);
    // 누르는 가로 자리: 오른쪽 줄 사진 칸 오른쪽 끝 근처(막대 64px 안 — 손잡이 누르는 영역이면서 아래에 사진이 있는 곳).
    const r = await box(rail), x = (await rightCell(page, { near: await thumbMid(page) })).x;
    // ① 손잡이 위 짧은 누르기: 손잡이가 받지만(깨어 있음) 건너뛰지 않고 그 아래 오른쪽 줄 사진이 열린다.
    let mid = await thumbMid(page);
    expect(await keepAwake(rail)).toBe(true);
    // 손잡이 자리(손잡이 또는 그 가운데 높이의 가로 줄·말풍선 — 같은 끌기로 잡히는 손잡이 일부, 표준 J3).
    expect(await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return !!el?.closest('[data-photos-rail]') && !el.matches('[data-photos-rail]'); }, [x, mid]), '손잡이 위를 누른다').toBe(true);
    const under = await page.evaluate(([x, y]) => !!document.elementsFromPoint(x, y).find(e => !e.closest('[data-photos-rail]'))?.closest('[data-photos-open]'), [x, mid]);
    expect(under, '손잡이 아래에 오른쪽 줄 사진이 있어야 한다').toBe(true);
    const y0 = await scrollY(page);
    await touch('touchStart', x, mid); await touch('touchEnd');
    await expect(viewer(page)).toBeVisible();
    await expect(rail).not.toHaveClass(/is-drag/);
    expect(await scrollY(page)).toBe(y0);
    await page.goBack();
    await expect(viewer(page)).toHaveCount(0);
    await rail.evaluate(el => el.blur());
    // ② 꾹 누르지 않고 바로 끌기(사용자 결정 12/3 07:33 "꾹 누르는 게 아니라 … 막대를 잡고 드래그하면 옛날로 가고"): 바로 잡혀 그 달로 간다(사진은 열리지 않는다).
    await page.mouse.wheel(0, 1); await expect(rail).toHaveClass(/is-awake/);
    mid = await thumbMid(page);
    expect(await keepAwake(rail)).toBe(true);
    await touch('touchStart', x, mid);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', x, mid + (r.y + r.height * 0.7 - mid) * i / 8); await page.waitForTimeout(20); }
    await expect(rail).toHaveClass(/is-drag/); // 움직이는 순간 잡힌다(꾹 누르기 시간 0.5초를 기다리지 않는다)
    const text2 = (await chip.textContent()).trim();
    const [, yy2, mm2] = text2.match(/^(\d{4})년 (\d{1,2})월$/);
    await touch('touchEnd');
    await expect(rail).not.toHaveClass(/is-drag/);
    await expect(root(page).locator(`[data-photos-day^="${yy2}-${pad(Number(mm2))}"]`).first()).toBeInViewport();
    await expect(viewer(page)).toHaveCount(0);
    await rail.evaluate(el => el.blur());
    // ③ 꾹 눌러 잡은 뒤 끌기: 그 달로 간다(사진은 열리지 않는다).
    await page.mouse.wheel(0, 1); await expect(rail).toHaveClass(/is-awake/);
    mid = await thumbMid(page);
    expect(await keepAwake(rail)).toBe(true);
    await touch('touchStart', x, mid);
    await expect(rail).toHaveClass(/is-drag/); // 꾹 누르기(사진 꾹 누르기와 같은 시간)가 지나면 잡힌다
    for (let i = 1; i <= 8; i++) { await touch('touchMove', x, mid + (r.y + r.height * 0.7 - mid) * i / 8); await page.waitForTimeout(30); }
    const text = (await chip.textContent()).trim();
    const [, yy, mm] = text.match(/^(\d{4})년 (\d{1,2})월$/);
    await touch('touchEnd');
    await expect(root(page).locator(`[data-photos-day^="${yy}-${pad(Number(mm))}"]`).first()).toBeInViewport();
    await expect(viewer(page)).toHaveCount(0);
    // 잡았다 놓은 그 한 번의 click만 먹는다: 그다음 사진 누르기는 열린다(요청 4203번).
    await scrollY(page);
    await rail.evaluate(el => el.blur());
    const c = await rightCell(page, { avoid: await thumbMid(page), gap: 70 });
    await page.touchscreen.tap(c.x, c.y);
    await expect(viewer(page)).toBeVisible();
  });
});

// S73-149 PHOTO-막대꾹누르기(사용자 12/2 "막대가 아예 안잡힘 꾹 눌러도"): 폰은 꾹 누르는 동안(손잡이 잡기 시간보다 먼저) 스스로 길게 누르기로 보고
// contextmenu를 보낸 뒤 그 손가락의 포인터를 거둔다(pointercancel). 그래도 손잡이는 잡히고, 이어 끌면 그 달로 간다. 연도 글자는 글자 크게 설정에서도 겹치지 않는다.
test.describe('사진 막대 꾹 누르기 412 터치', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('J4 꾹 누르는 중 폰이 길게 누르기(contextmenu → pointercancel)를 보내도 손잡이가 잡히고 끌면 그 달로 이동', async ({ page }) => {
    await fixture(page, { width: 412, years: 10 });
    await openPhotos(page, 412);
    const rail = railOf(page), chip = rail.locator('[data-photos-rail-bubble]');
    await expect(root(page).locator('[data-photos-day]').first()).toBeVisible();
    await rail.evaluate(el => { window.__railPid = null; el.addEventListener('pointerdown', e => { window.__railPid = e.pointerId; }, true); });
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await page.mouse.move(206, 500); await page.mouse.wheel(0, 200);
    await expect(rail).toHaveClass(/is-awake/);
    const r = await box(rail), mid = await thumbMid(page), x = Math.round(r.x + r.width - 20);
    expect(await keepAwake(rail)).toBe(true);
    await touch('touchStart', x, mid);
    await expect.poll(() => page.evaluate(() => window.__railPid)).not.toBeNull();
    // 폰 브라우저가 하는 일 흉내: 길게 누르기 → contextmenu(막아야 한다) → 그 포인터 거둠.
    const blocked = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y), id = window.__railPid;
      const cm = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y });
      el.dispatchEvent(cm);
      el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y }));
      return cm.defaultPrevented;
    }, [x, mid]);
    expect(blocked, '손잡이 위 길게 누르기 메뉴는 막는다').toBe(true);
    await expect(rail).toHaveClass(/is-drag/);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', x, mid + (r.y + r.height * 0.7 - mid) * i / 8); await page.waitForTimeout(30); }
    await expect(rail).toHaveClass(/is-drag/); // 포인터를 거둔 뒤에도 놓기 전까지 잡혀 있다
    const [, yy, mm] = (await chip.textContent()).trim().match(/^(\d{4})년 (\d{1,2})월$/);
    await touch('touchEnd');
    await expect(rail).not.toHaveClass(/is-drag/);
    await expect(root(page).locator(`[data-photos-day^="${yy}-${pad(Number(mm))}"]`).first()).toBeInViewport();
    await expect(viewer(page)).toHaveCount(0);
  });

  test('연도 글자는 글자가 커져도 서로 겹치지 않는다', async ({ page }) => {
    await fixture(page, { width: 412, years: 30 });
    // 폰 '글자 크게' 설정 흉내: 연도 글자만 크게(사진 화면을 열기 전에).
    await page.addStyleTag({ content: '#appView #photosView .photos-rail-year{font-size:28px !important}' });
    await openPhotos(page, 412);
    const rail = railOf(page);
    await expect(root(page).locator('[data-photos-day]').first()).toBeVisible();
    await page.mouse.move(206, 500); await page.mouse.wheel(0, 200);
    await expect(rail).toHaveClass(/is-awake/);
    await expect(rail.locator('.photos-rail-year').first()).toBeAttached();
    // 글자 칸이 아니라 실제 글자 높이(줄 높이를 고정하면 칸은 그대로인데 글자만 넘쳐 겹쳐 보였다).
    const boxes = await rail.locator('.photos-rail-year').evaluateAll(els => els.map(e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return [r.top, r.bottom]; }).sort((a, b) => a[0] - b[0]));
    expect(boxes.length).toBeGreaterThan(1);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i][0], `연도 ${i}`).toBeGreaterThanOrEqual(boxes[i - 1][1]);
  });
});

// 이슈 3383(12/23): 달로 건너뛴 뒤 위쪽 사진이 붙거나 아래로 더 받기가 끝나 목록을 다시 그리면, 손잡이가 받은 첫 사진의 달로 튀었다가 다음 스크롤 때에야 돌아왔다.
// 그 사이 손잡이 자리를 누르면 손잡이를 놓치고 아래 사진이 골라졌다(막대는 숨음). 답을 붙들어 그 순간을 고정하고, 손잡이가 한 번도 딴 달로 가지 않는지 본다.
test.describe('사진 막대 손잡이는 지금 보는 달에 머문다 412 터치', () => {
  test.use({ hasTouch: true, isMobile: true });
  // 다시 그릴 때마다(손잡이 자리·막대 값이 바뀔 때마다) 화면에 남은 달을 적는다.
  const watchMonth = rail => rail.evaluate(el => { const seen = window.__railMonths = [el.getAttribute('aria-valuetext')]; new MutationObserver(() => seen.push(el.getAttribute('aria-valuetext'))).observe(el, { attributes: true, attributeFilter: ['aria-valuetext', 'aria-valuenow'] }); });
  const seenMonths = page => page.evaluate(() => [...new Set(window.__railMonths)]);
  const gate = () => { let pass = Infinity, open = () => {}, wait = null; return { hold: () => (pass-- > 0 ? null : (wait ||= new Promise(done => { open = done; }))), after: n => { pass = n; }, held: () => !!wait, open: () => { pass = Infinity; open(); } }; };
  const cells = page => root(page).locator('[data-photos-open]').count();

  test('J4 달로 건너뛴 뒤 위쪽 사진이 붙어도 손잡이는 그 달, 그 자리를 꾹 누르면 잡힌다', async ({ page }) => {
    const g = gate();
    await fixture(page, { width: 412, years: 10, hold: g.hold });
    await openPhotos(page, 412);
    const rail = railOf(page);
    await expect(root(page).locator('[data-photos-day]').first()).toBeVisible();
    await expect(rail).toBeVisible();
    g.after(1); // 건너뛴 달의 첫 묶음만 바로, 그 위·아래 묶음은 붙든다
    await rail.focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown');
    const label = await rail.getAttribute('aria-valuetext');
    const [, yy, mm] = label.match(/^(\d{4})년 (\d{1,2})월$/);
    await page.keyboard.press('Enter');
    const day = root(page).locator(`[data-photos-day^="${yy}-${pad(Number(mm))}"]`).first();
    await expect(day).toBeInViewport();
    await expect.poll(g.held).toBe(true);
    await scrollY(page);
    const before = await cells(page);
    await watchMonth(rail);
    g.open();
    await expect(root(page).locator('[data-photos-day]').first()).not.toHaveAttribute('data-photos-day', new RegExp(`^${yy}-${pad(Number(mm))}`)); // 위쪽(더 최근) 사진이 붙었다
    expect(await cells(page)).toBeGreaterThan(before);
    await scrollY(page);
    await expect(day).toBeInViewport();
    expect(await seenMonths(page)).toEqual([label]);
    const mid = await thumbMid(page), r = await box(rail);
    expect(await keepAwake(rail)).toBe(true);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(r.x + r.width - 20), y: mid }] });
    await expect(rail).toHaveClass(/is-drag/);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(rail).not.toHaveClass(/is-drag/);
  });

  test('J4 내려가 멈춘 사이 더 받기가 끝나도 손잡이는 지금 보는 달에 있다', async ({ page }) => {
    const g = gate();
    await fixture(page, { width: 412, years: 30, hold: g.hold });
    g.after(1); // 첫 묶음만 바로
    await openPhotos(page, 412);
    const rail = railOf(page);
    await expect(root(page).locator('[data-photos-day]').first()).toBeVisible();
    await expect(rail).toBeVisible();
    const newestMonth = await rail.getAttribute('aria-valuetext');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await scrollY(page);
    await expect.poll(g.held).toBe(true);
    await expect(rail).not.toHaveAttribute('aria-valuetext', newestMonth);
    const label = await rail.getAttribute('aria-valuetext'), before = await cells(page);
    await watchMonth(rail);
    g.open();
    await expect.poll(() => cells(page)).toBeGreaterThan(before);
    await scrollY(page);
    expect(await seenMonths(page)).toEqual([label]);
  });
});

test.describe('사진 오른쪽 줄 누르기는 사진으로 PC 1280', () => {
  test('J4 마우스: 막대를 깨운 채로도 손잡이가 아닌 오른쪽 줄 사진을 누르면 열리고, 손잡이 끌기는 그대로', async ({ page }) => {
    await fixture(page, { width: 1280, years: 10 });
    await openPhotos(page, 1280);
    const rail = railOf(page);
    await expect(root(page).locator('[data-photos-day]').first()).toBeVisible();
    // 넘기기 전, 손잡이 높이의 오른쪽 줄 사진 오른쪽 끝(깨어 있으면 막대 64px 안쪽인 자리).
    let c = await rightCell(page, { near: await thumbMid(page) });
    expect(c).not.toBeNull();
    expect(await hitAt(page, c.x, c.y)).toEqual({ inRail: false, photo: true });
    await page.mouse.click(c.x, c.y);
    await expect(viewer(page)).toBeVisible();
    await page.goBack();
    await expect(viewer(page)).toHaveCount(0);
    // 마우스를 막대에 대어 깨운 채, 손잡이가 아닌 높이의 오른쪽 줄 사진.
    await page.mouse.move(640, 500); await page.mouse.wheel(0, 200);
    await expect(rail).toHaveClass(/is-awake/);
    const mid = await thumbMid(page);
    c = await rightCell(page, { avoid: mid, gap: 70 });
    expect(c).not.toBeNull();
    await page.mouse.move(c.x, c.y);
    await expect(rail).toHaveClass(/is-awake/);
    expect(await hitAt(page, c.x, c.y)).toEqual({ inRail: false, photo: true });
    await page.mouse.click(c.x, c.y);
    await expect(viewer(page)).toBeVisible();
    await page.goBack();
    await expect(viewer(page)).toHaveCount(0);
    // 손잡이 위 짧은 클릭도 그 아래 사진을 연다(사용자 결정 11/30 23:28).
    // STAB122b: 1px 넘기기가 내려앉은 뒤에 손잡이·자리(y0)를 잰다 — 잰 뒤에 내려앉으면 '열기 전후 자리'가 1px 어긋났다(photos-thumb-tap-sizes와 같은 원인).
    await page.mouse.move(640, 500); await wheelLanded(page, 1, '손잡이 위 누르기 전 작은 넘기기');
    await expect(rail).toHaveClass(/is-awake/);
    const tm = await thumbMid(page), tx = (await rightCell(page, { near: tm })).x; // 손잡이 높이, 오른쪽 줄 사진 칸 오른쪽 끝 근처(막대 64px 안)
    await page.mouse.move(tx, tm);
    expect(await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return !!el?.closest('[data-photos-rail]') && !el.matches('[data-photos-rail]'); }, [tx, tm]), '손잡이 위를 누른다').toBe(true);
    expect(await page.evaluate(([x, y]) => !!document.elementsFromPoint(x, y).find(e => !e.closest('[data-photos-rail]'))?.closest('[data-photos-open]'), [tx, tm]), '손잡이 아래에 오른쪽 줄 사진').toBe(true);
    const y0 = await scrollY(page);
    await page.mouse.click(tx, tm);
    await expect(viewer(page)).toBeVisible();
    expect(await scrollY(page)).toBe(y0);
  });
});
