import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { wheelLanded } from './helpers/scroll-still.mjs';
//: 빠른 이동 막대는 손잡이만 누르기를 받는다(표준 J4). 도우미는 photos-rail-grab.spec.mjs와 같다.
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
      for (let i = 0; i < 14; i++) out.push({ id: `P${year}${pad(m)}${i}`, name: 'p.jpg', day, taken_at: `${day}T${pad(i + 1)}:00:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null });
    }
  }
  return out;
}
async function fixture(page, { width, years, photoView = null, zoom = null }) {
  const media = makeMedia(years);
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await openHome(page, { beforeLoad: async () => { await installViewPrefsServer(page, { ...(photoView ? { photo_view: photoView } : {}), ...(zoom ? { photo_zoom: { phone: zoom, app: zoom, pc: zoom } } : {}) }); } });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'library') {
      const c = body.cursor;
      const list = media.filter(m => !c || m.taken_at < c.t || (m.taken_at === c.t && m.id < c.id)).sort(newest);
      const items = list.slice(0, body.limit), more = list.length > body.limit;
      return r.fulfill({ json: { items, next_cursor: more ? { t: items.at(-1).taken_at, id: items.at(-1).id } : null, indexing: false } });
    }
    if (body.action === 'days') {
      const days = {};
      for (const m of media.filter(m => m.day.startsWith(body.month))) { days[m.day] = days[m.day] || { count: 0, cover: { id: m.id, kind: 'photo' } }; days[m.day].count++; }
      return r.fulfill({ json: { days } });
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
const stillBox = async loc => { let a = await box(loc); await expect.poll(async () => { const b = await box(loc); const same = Math.abs(b.y - a.y) < 0.5; a = b; return same; }, { intervals: [120] }).toBe(true); return a; };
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



const tapAt = async (page, touch, x, y) => { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };

// PHOTO-섬네일누르기전수(사용자 12/5 "폴드 펼침 화면 사진에서 사진 섬네일을 클릭했는데 과거 어딘가로 가버리는 현상 … 섬네일 모든 크기에서 이러한 일이 반복되는지"):
// 어떤 보기 단계·칸 수·화면 폭에서도 섬네일 짧은 누르기 = 그 사진 열기(스크롤·달 점프 없음). 막대(손잡이)는 꾹 눌러 잡거나 끌 때만 움직인다.
// ① 일별 격자: 폭 × 칸 수 전부 — 오른쪽 끝 줄(막대가 깨어 손잡이가 그 위에 있어도)·왼쪽 끝 줄·가운데 줄.
const WIDTHS = [[360, 'touch'], [390, 'touch'], [412, 'touch'], [700, 'touch'], [768, 'touch'], [884, 'touch'], [960, 'touch'], [1280, 'mouse'], [1920, 'mouse']];
const COLS = w => (w <= 760 ? [3, 4, 5, 6] : [5, 6, 8, 10, 12]);
for (const [width, input] of WIDTHS) {
  test.describe(`섬네일 누르기 일별 격자 ${width} ${input}`, () => {
    test.use({ hasTouch: input === 'touch', isMobile: input === 'touch' && width <= 760, viewport: { width, height: 900 } });
    for (const cols of COLS(width)) test(`${cols}칸: 줄 끝·가운데 사진을 누르면 사진이 열리고 목록 자리는 그대로`, async ({ page }) => {
      const touch = input === 'touch';
      {
        const p = page;
        await fixture(p, { width, years: 6, photoView: { cols } });
        await openPhotos(p, width);
        await expect(root(p).locator('[data-photos-day]').first()).toBeVisible();
        const rail = root(p).locator('[data-photos-rail]');
        const got = await p.evaluate(() => getComputedStyle(document.querySelector('#photosRoot .photos-grid')).gridTemplateColumns.split(' ').length);
        expect(got, `${width}px 칸 수`).toBe(cols);
        // STAB-V92: 막대는 달 목록(months)을 받은 뒤에야 보인다(그 전에는 hidden). 숨은 막대는 넘기기로 깨지 않으므로, 보인 뒤에 넘긴다
        // (전에는 칸이 먼저 그려진 틈에 넘겨 '깨어남'을 영영 못 봄 — CI 간헐 실패).
        await expect(rail).toBeVisible();
        await p.mouse.move(Math.round(width / 2), 500); await p.mouse.wheel(0, 200);
        await expect(rail).toHaveClass(/is-awake/);
        expect(await keepAwake(rail)).toBe(true);
        const mid = await (async () => { const t = await stillBox(rail.locator('[data-photos-rail-thumb]')); return t.y + t.height / 2; })();
        // 같은 줄의 칸 하나씩: 맨 오른쪽(손잡이 높이 · 그 밖), 맨 왼쪽, 가운데. 한 번 누르고 닫고 다음.
        const picks = await p.evaluate(([mid]) => {
          const cells = [...document.querySelectorAll('#photosRoot [data-photos-open]')].map(e => ({ e, r: e.getBoundingClientRect() }))
            .filter(c => c.r.width > 0 && c.r.top > 140 && c.r.bottom < innerHeight - 90);
          const edge = Math.max(...cells.map(c => c.r.right)); const right = cells.filter(c => c.r.right > edge - 4).sort((a, b) => Math.abs(a.r.top + a.r.height / 2 - mid) - Math.abs(b.r.top + b.r.height / 2 - mid));
          const far = right.filter(c => Math.abs(c.r.top + c.r.height / 2 - mid) > 60).at(0);
          const lo = Math.min(...cells.map(c => c.r.left)); const left = cells.filter(c => c.r.left < lo + 4).at(0);
          const center = cells.filter(c => Math.abs((c.r.left + c.r.right) / 2 - innerWidth / 2) < c.r.width).at(0);
          const pt = (c, dx) => c && { x: Math.round(c.r.right - dx), y: Math.round(c.r.top + c.r.height / 2) };
          return { 'rightAtThumb': pt(right[0], 14), 'rightFar': pt(far, 14), 'left': pt(left, c => 0) && { x: Math.round(left.r.left + 14), y: Math.round(left.r.top + left.r.height / 2) }, 'center': center && { x: Math.round((center.r.left + center.r.right) / 2), y: Math.round(center.r.top + center.r.height / 2) } };
        }, [mid]);
        for (const [name, c] of Object.entries(picks)) {
          expect(c, `${width}px ${cols}칸 ${name}`).toBeTruthy();
          // STAB122: 작은 넘기기(1px)가 실제로 내려앉은 뒤에 자리(y0)를 잰다. 막대는 앞 사진에서 이미 깨어 있어 'is-awake'로는
          // 넘기기가 끝났는지 알 수 없었다 — 느린 CI에서 y0를 잰 뒤에야 1px가 내려앉아 '사진 열기 전후 자리'가 1px 어긋났다(merge 줄 3번).
          // STAB122b: 같은 기다림을 공용 도우미(scroll-still.mjs wheelLanded) 한 곳으로.
          await p.mouse.move(Math.round(width / 2), 500); await wheelLanded(p, 1, `${width}px ${cols}칸 ${name} 작은 넘기기`);
          await expect(rail).toHaveClass(/is-awake/);
          expect(await keepAwake(rail)).toBe(true);
          const y0 = await scrollY(p);
          const first = await root(p).locator('[data-photos-day]').first().getAttribute('data-photos-day');
          await tapAt(p, touch, c.x, c.y);
          await expect(viewer(p), `${width}px ${cols}칸 ${name} 누르면 사진이 열린다`).toBeVisible();
          expect(await scrollY(p), `${width}px ${cols}칸 ${name} 자리`).toBe(y0);
          await p.goBack();
          await expect(viewer(p)).toHaveCount(0);
          expect(await root(p).locator('[data-photos-day]').first().getAttribute('data-photos-day')).toBe(first);
          await rail.evaluate(el => el.blur());
        }
      }
    });
  });
}

// ② 월 보기·연 보기: 작은 사진 하나 = 그 사진 열기(그 날 목록 위 크게 보기), 이름·장수 줄 = 그 달(해)로. 뒤로가기는 한 겹씩.
for (const [width, input] of WIDTHS) {
  test.describe(`섬네일 누르기 월·연 보기 ${width} ${input}`, () => {
    test.use({ hasTouch: input === 'touch', isMobile: input === 'touch' && width <= 760, viewport: { width, height: 900 } });
    for (const zoom of ['month', 'year']) {
      test(`${zoom === 'month' ? '월' : '연'} 보기: 작은 사진을 누르면 그 사진이 열리고, 줄 이름을 누르면 한 단계 크게`, async ({ page }) => {
        const touch = input === 'touch';
        await fixture(page, { width, years: 3, zoom });
        await openPhotos(page, width);
        const zoomEl = root(page).locator('[data-photos-zoom]');
        await expect(zoomEl).toHaveAttribute('data-photos-zoom', zoom);
        const thumbs = root(page).locator('.photos-zph.has-photo');
        await expect(thumbs.first()).toBeVisible();
        // 줄 안 작은 사진은 모두 단추(사진 열기), 줄 이름 단추와 겹치지 않는다.
        const per = await root(page).locator('.photos-zrow').first().locator('.photos-zph').count();
        expect(per).toBeGreaterThan(0);
        // 줄 맨 오른쪽 사진도 누르면 열린다(보이는 줄 중 마지막 칸).
        // STAB-V92: 줄이 다 그려져 자리가 멈출 때까지(두 번 잰 값이 같을 때까지) 다시 본다. 첫 칸이 보인 직후 한 번만 재면
        // 아직 그리는 중이라 빈 값이었다(CI 간헐 실패). 움직이는 중에 누르면 빗나가므로 '멈춤'까지 본다.
        let last = null, prev = '';
        await expect.poll(async () => { const now = await page.evaluate(() => {
          const rows = [...document.querySelectorAll('#photosRoot .photos-zrow')];
          for (const row of rows) { const ph = [...row.querySelectorAll('button.photos-zph.has-photo')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top > 120 && r.bottom < innerHeight - 90; }); if (ph.length) { const r = ph.at(-1).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), day: ph.at(-1).dataset.photosZopen }; } }
          return null;
        }); const key = JSON.stringify(now), still = !!now && key === prev; prev = key; last = now; return still; }, { message: '보이는 작은 사진', intervals: [100] }).toBe(true);
        expect(last, '보이는 작은 사진').toBeTruthy();
        await tapAt(page, touch, last.x, last.y);
        await expect(viewer(page)).toBeVisible();
        await expect(zoomEl).toHaveCount(0);
        await expect(root(page).locator(`[data-photos-day="${last.day}"]`).first()).toBeVisible();
        await page.goBack();
        await expect(viewer(page)).toHaveCount(0);
        await page.goBack();
        await expect(zoomEl).toHaveAttribute('data-photos-zoom', zoom);
        // 이름 줄은 사진을 열지 않고 한 단계 크게 들어간다.
        await root(page).locator('.photos-zt').first().click();
        await expect(viewer(page)).toHaveCount(0);
        if (zoom === 'month') await expect(zoomEl).toHaveCount(0);
        else await expect(zoomEl).toHaveAttribute('data-photos-zoom', 'month');
      });
    }
  });
}
