import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { screenFind } from './helpers/screen-find.mjs';
// S73-126 PHOTO-색인바로보이기(사용자 11/30 "이상한게 왜 안나올까"): 설명 색인에 적힌 낱말로 찾아도 '받은 N장에는 맞는 사진이 없어요'.
// 원인: 설명 색인(content-find)이 돌려준 구글 드라이브 사진을 받아 둔 칸에만 표시했다 — 아직 받지 않은(옛) 사진은 걸려도 안 보였다.
// 지킬 것: 서버가 걸린 사진 정보(items)를 주면 받지 않은 사진도 찾기 결과에 바로 보이고 '맞는 사진이 없어요'는 안 나온다. 다음 쪽 받기는 늘지 않는다.
//   구글 드라이브 출처 칩이 꺼져 있어도 보인다(결정 장부 Q6: 찾기 범위 = 켠 폴더 안 내 사진). 403·실패면 지금처럼 받은 칸만.
// 지어낸 서버: 원드라이브는 끝없이 이어지는 최신 사진(이름에 낱말 없음), 구글 드라이브는 최신 한 장만 목록에 있고 걸린 두 장은 몇 해 전 사진.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const PAGE = 40;
const WORD = '가상지부';
function pageOf(n) {
  const t0 = Date.parse('2026-10-30T12:00:00Z');
  return Array.from({ length: PAGE }, (_, k) => {
    const i = n * PAGE + k, at = new Date(t0 - i * 3600e3).toISOString();
    return { id: `P${i}`, name: `IMG_${i}.jpg`, day: at.slice(0, 10), taken_at: at, uploaded_at: at, size_bytes: 100 + i, approx: false, kind: 'photo', screenshot: false, duration_ms: null };
  });
}
const gdItem = (id, at, size) => ({ id, folder: 'GF1', name: `${id}.jpg`, video: false, size_bytes: size, taken_at: at, approx: false, day: at.slice(0, 10) });
const GD_NEW = gdItem('GNEW1', '2026-10-30T11:30:00Z', 7);
const HITS = [gdItem('GOLD1', '2021-05-02T03:00:00Z', 11), gdItem('GOLD2', '2020-03-01T03:00:00Z', 12)];

async function fixture(page, { content = 'ok', gdChip = true } = {}) {
  const state = { errors: [], lib: [], content: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  const src = { onedrive: true, gdrive: gdChip, phone: false };
  await installViewPrefsServer(page, { photo_sources_phone: src, photo_sources_pc: src });
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({ json: ['calls', 'photo_content'] }));
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true, whole: true } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} } });
      if (body.action === 'library') {
        const n = body.cursor?.id ? Number(String(body.cursor.id).slice(1)) : 0;
        state.lib.push(n);
        const items = pageOf(n);
        return r.fulfill({ json: { items, next_cursor: { t: items[items.length - 1].taken_at, id: `c${n + 1}` }, indexing: false } });
      }
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': 5000 }, total: 5000 } });
      if (body.action === 'calendar') return r.fulfill({ json: { days: {}, covers: {} } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/gdrive-photos', async r => {
      const body = r.request().postDataJSON();
      switch (body.action) {
        case 'status': return r.fulfill({ json: { ok: true, scope: true, folders_on: 1, synced_at: null } });
        case 'sync': return r.fulfill({ json: { ok: true, photos: 0, partial: 0 } });
        case 'list': return r.fulfill({ json: { ok: true, items: [GD_NEW], more: false } });
        case 'thumb': case 'media': return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
        case 'content-find':
          state.content.push(body.q);
          if (content === 'off') return r.fulfill({ status: 403, json: { ok: false, error: 'feature_off' } });
          if (content === 'fail') return r.fulfill({ status: 500, json: { ok: false, error: 'boom' } });
          if (content === 'old') return r.fulfill({ json: { ok: true, index: true, ids: HITS.map(x => x.id), more: false } }); // 고치기 전 서버(items 없음)
          return r.fulfill({ json: { ok: true, index: true, ids: HITS.map(x => x.id), items: HITS, more: false } });
        default: return r.fulfill({ status: 400, json: { ok: false, error: 'action_invalid' } });
      }
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/ai-assist', r => r.fulfill({ json: { ok: true, words: [] } }));
  } });
  return state;
}
async function openPhotos(page, width) {
  if (width <= 760) {
    { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}
const cells = page => page.locator('#photosRoot [data-photos-list] [data-photos-open]');
const ids = page => cells(page).evaluateAll(els => els.map(e => e.dataset.photosId));
const foot = page => page.locator('#photosRoot [data-photos-foot]');
async function settled(page, state) {
  await expect(page.locator('#photosRoot [data-wait]')).toHaveCount(0);
  const n = state.lib.length;
  await page.waitForTimeout(800);
  expect(state.lib.length).toBe(n);
}

for (const [name, viewport, mobile] of [['폰 412', { width: 412, height: 915 }, true], ['PC 1280', { width: 1280, height: 860 }, false]]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: mobile, isMobile: mobile });

    for (const gdChip of [true, false]) {
      test(`색인에 걸린 받지 않은 구글 드라이브 사진 2장이 바로 보임(출처 칩 ${gdChip ? '켬' : '끔'})`, async ({ page }) => {
        const state = await fixture(page, { gdChip });
        await openPhotos(page, viewport.width);
        await expect(cells(page).first()).toBeVisible();
        // 처음 받기(화면을 채우는 몇 쪽)가 멈춘 뒤 센다.
        let last = -1;
        await expect.poll(async () => { const n = state.lib.length, same = n === last; last = n; await page.waitForTimeout(400); return same; }).toBe(true);
        const before = state.lib.length;
        const box = await screenFind(page);
        await box.fill(WORD);
        await expect.poll(() => state.content).toEqual([WORD]);
        await expect.poll(() => ids(page)).toEqual(['gd:GOLD1', 'gd:GOLD2']); // 찍은 날 새것부터
        await expect(foot(page)).not.toContainText('맞는 사진이 없어요');
        await settled(page, state);
        expect(state.lib.length).toBe(before); // 다음 쪽 받기가 늘지 않음
        // 크게 보기도 그 사진으로 열린다(칸 번호 = 목록 자리).
        await cells(page).nth(1).click();
        await expect(page.locator('[data-diary-viewer]').first()).toBeVisible();
        await page.keyboard.press('Escape');
        // 찾기를 지우면 더한 칸은 빠진다.
        await box.fill('');
        await expect.poll(async () => (await ids(page)).some(id => id.startsWith('gd:GOLD'))).toBe(false);
        expect(state.errors).toEqual([]);
      });
    }

    for (const content of ['off', 'fail', 'old']) {
      test(`내용 찾기 ${content}: 지금처럼 받은 칸만 · 맞는 사진이 없어요`, async ({ page }) => {
        const state = await fixture(page, { content });
        await openPhotos(page, viewport.width);
        await expect(cells(page).first()).toBeVisible();
        const box = await screenFind(page);
        await box.fill(WORD);
        await expect.poll(() => state.content).toEqual([WORD]);
        await expect(foot(page)).toContainText('맞는 사진이 없어요');
        await settled(page, state);
        await expect(cells(page)).toHaveCount(0);
        expect(state.errors).toEqual([]);
      });
    }
  });
}
