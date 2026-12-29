import { test, expect } from '@playwright/test';
import { deflateSync, crc32 } from 'node:zlib';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, DIARY_NOTE } from './helpers/repeat-server.mjs';
import { ANDROID } from './helpers/phone-photos-fixture.mjs';
// PHOTOSPEED(요청 #4379 ①③⑤, 설계 docs/design/repeat-tracks.md 18절): 식사 사진 '사진 남기는 중…' 기다림 없애기.
// ① 고르자마자 칸에 그림 — 사진 남기기는 뒤에서 장마다(흐린 칸 → 그림), 못 남긴 칸은 [다시].
//   MEALPASTE(요청 #4483): 사진은 기록용으로 남기기만 한다(AI로 음식 찾기·계산 없음, 음식 줄 없음).
//   폰 앱 0.5.53+ 사진 선택기(가짜 다리)로 고르면 폰 사진첩을 훑지 않고(page 읽기 0번) 그 번호를 바로 가리킨다.
// ③ 일기 길은 긴 변 1280px JPEG 사본, 2~3장 함께(고른 순서대로 가리킴). AI에는 보내지 않는다.
// 가짜 서버(helpers/repeat-server.mjs)·가짜 AI·가짜 폰 다리·가짜 이름만. 시계 2026-10-06(화) 10:00 KST = 아침.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const meal = page => line(page).locator('.hrp-meal');
const photoPatches = s => s.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_entries') && c.body && 'photo' in c.body);
const AI_ITEMS = [{ name: '가상 볶음밥', amount: '1인분', kcal: 540, carb_g: 84, protein_g: 15, fat_g: 15 }];
const later = () => { let open; const p = new Promise(r => { open = r; }); return { p, open }; };

// 큰 사진 한 장(PNG, 단색) — 줄이기 확인용. 시험 안에서 만든다(사진 파일을 저장소에 두지 않음).
function bigPng(w, h) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = 200; row[2 + x * 3] = 120; row[3 + x * 3] = 60; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// JPEG 바이트에서 가로·세로(SOF). 몸통 안 어디에 있든 첫 JPEG를 찾는다.
function jpegSize(buf) {
  const at = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  if (at < 0) return null;
  for (let i = at + 2; i < buf.length - 9; i++) {
    if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
  }
  return null;
}
const jpegOf = buf => { const a = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff])), b = buf.lastIndexOf(Buffer.from([0xff, 0xd9])); return buf.subarray(a, b + 2); };
const PNG = bigPng(1, 1);
// 올리기 요청 몸통(multipart)의 파일 이름 IMG_MEAL_<n>.jpg → 고른 차례 n(못 찾으면 0).
const photoNo = req => Number(/filename="IMG_MEAL_(\d+)\./.exec(req.postDataBuffer()?.toString('latin1') || '')?.[1] || 0);
const file = (n, buffer = PNG) => ({ name: `IMG_MEAL_${n}.png`, mimeType: 'image/png', buffer });

async function boot(page, { width = 412, height = 915, ai, upload = null, phone = null } = {}) {
  await page.setViewportSize({ width, height });
  const errors = [], phoneReads = [], bridge = [];
  page.on('pageerror', e => errors.push(e.message));
  if (phone) {
    // 폰 앱 0.5.53+ 다리 흉내: 상태에 pick, 'photos:pick:' → 'photos:picked:'(번호만, 바이트 없음).
    await page.addInitScript(({ key, picked }) => {
      const listeners = [], say = d => setTimeout(() => listeners.forEach(fn => fn({ data: d })), 0);
      window.__bridgeSent = [];
      window.KPTUAppShell = {
        postMessage(m) {
          window.__bridgeSent.push(m);
          if (m === 'photos:hello' || m === 'photos:ask') say(`photos:state:{"access":"full","key":"${key}","trash":true,"pick":true}`);
          else if (m.startsWith('photos:pick:')) say('photos:picked:' + JSON.stringify({ ok: true, items: picked, missing: 0, error: '' }));
        },
        addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
      };
    }, phone);
  }
  const srv = repeatServer(page, { tracks: [T('m', '식사', { shape: 'meal', cadence: 'log' })], ai: ai || (async () => ({ body: { ok: true, kind: 'meal_photo', food: true, items: AI_ITEMS } })), upload });
  const phoneRoute = () => page.route('**/__phone/**', r => {
    const u = new URL(r.request().url());
    phoneReads.push(u.pathname.replace(/^.*__phone\/[^/]+\//, '') + u.search);
    if (u.pathname.endsWith('/page')) return r.fulfill({ json: { items: [], next: null } });
    if (u.pathname.includes('/thumb/')) return r.fulfill({ status: 200, contentType: 'image/png', body: bigPng(1600, 1200) });
    return r.fulfill({ status: 404, body: '' });
  });
  await openHome(page, { repeatLine: true, beforeLoad: async () => { await srv.install(); if (phone) await phoneRoute(); } });
  await expect(line(page).locator('[data-repeat-chip]').first()).toBeVisible();
  await chip(page, '식사').click();
  return { ...srv, errors, phoneReads, bridge };
}

test('412: 고르자마자 칸에 그림 — 음식 줄·AI 계산 없이 사진 남기기만(흐린 칸 → 남기면 그림 칸·서버 가리키기)', async ({ page }) => {
  const upGate = later();
  const f = await boot(page, { upload: async () => { await upGate.p; return {}; } });
  await meal(page).locator('[data-meal-file]').setInputFiles(file(1));
  // 올리기 전: '계산 중' 자리 없이 바로 기록 줄 + 사진 칸(흐린 '남기는 중').
  await expect(meal(page).locator('[data-meal-wait]')).toHaveCount(0);
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(0);
  const cell = meal(page).locator('[data-pic-state="wait"]');
  await expect(cell).toHaveCount(1);
  await expect(cell.locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(cell).toHaveAttribute('aria-busy', 'true');
  expect(photoPatches(f.state)).toEqual([]);
  upGate.open();
  // 남기면 그림 칸(크게 보기 단추, 같은 미리보기 그림 — 바꿔 그리지 않음) + 서버 가리키기 한 번.
  const done = meal(page).locator('[data-meal-pic]');
  await expect(done).toHaveCount(1);
  await expect(done.locator('img')).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => photoPatches(f.state).length).toBe(1);
  expect(photoPatches(f.state)[0].body).toEqual({ photo: [{ src: 'att', id: `${DIARY_NOTE}:drv_1` }] });
  await page.waitForTimeout(300);
  expect(photoPatches(f.state)).toHaveLength(1); // 같은 값을 두 번 보내지 않는다
  await done.click();
  await expect(page.locator('[data-basket-photo-view]')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(f.state.aiCalls).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('412: 사진 저장 실패 → 그 칸에 [다시](식사 기록은 남음), 누르면 그 한 장만 다시 올려 가리킨다', async ({ page }) => {
  const f = await boot(page, { upload: async n => (n === 1 ? { fail: true } : {}) });
  await meal(page).locator('[data-meal-file]').setInputFiles(file(1));
  const retry = meal(page).locator('[data-meal-pic-retry]');
  await expect(retry).toHaveText('다시');
  await expect(meal(page).locator('[data-pic-state="fail"] img')).toHaveAttribute('src', /^blob:/);
  await expect(page.locator('.kptu-notice').filter({ hasText: '사진 1장을 남기지 못했어요' })).toBeVisible();
  expect(f.state.entries.filter(e => e.kind === 'meal')).toHaveLength(1);
  await expect.poll(() => f.state.entries.find(e => e.kind === 'meal')?.id?.startsWith?.('tmp') === false).toBe(true);
  await retry.click();
  await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(1);
  await expect(meal(page).locator('[data-meal-pic-retry]')).toHaveCount(0);
  await expect.poll(() => photoPatches(f.state).at(-1)?.body).toEqual({ photo: [{ src: 'att', id: `${DIARY_NOTE}:drv_1` }] });
  expect(f.state.uploadTries).toBe(2);
  expect(f.errors).toEqual([]);
});

test('412: 사진 4장 — 일기 길로 2~3장 함께 올리고(늦게 끝나도) 가리키기는 고른 순서 그대로', async ({ page }) => {
  // 앞 사진일수록 늦게 끝나게: 끝난 차례와 고른 차례가 다르다.
  // STAB113b(main 깨짐 #4458): 늦추기는 받은 차례(n)가 아니라 보낸 사진 이름(IMG_MEAL_<고른 차례>)으로 정한다 — 함께 올리면 장마다 작은 사본을 따로 만들어
  // 요청이 서버에 닿는 차례가 고른 차례와 다를 수 있다(바쁜 기기에서 2번 사진 요청이 먼저 닿으면 600ms가 2번에 걸려 1번이 drv_3이 됐다).
  // 걸린 시간이 아니라 순서로 정한다: 첫 장의 답은 나머지 세 장이 모두 붙은 뒤에 놓는다(전에는 600ms — 바쁜 기기에서 4번째 장이 더 늦게 끝났다).
  // 함께 올리는지도 순서로 본다: 먼저 닿은 요청의 답은 둘째 요청이 닿은 뒤에 놓는다(바쁜 기기에서 사본 만들기가 길어 하나씩 끝나면 겹침이 1로 보였다). 앱이 하나씩만 보내면 둘째가 오지 않아 실패한다.
  const f1 = later(), two = later(); let seen = 0;
  const f = await boot(page, { upload: async (n, req) => { if (++seen === 2) two.open(); return photoNo(req) === 1 ? { wait: f1.p } : { wait: two.p }; } });
  const others = expect.poll(() => f.state.uploads, { timeout: 10000 }).toBe(3).then(() => f1.open());
  await meal(page).locator('[data-meal-file]').setInputFiles([1, 2, 3, 4].map(n => file(n)));
  await others;
  await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(4, { timeout: 10000 });
  await expect.poll(() => photoPatches(f.state).length).toBe(1);
  expect(f.state.uploadPeak).toBeGreaterThanOrEqual(2);
  expect(f.state.uploadPeak).toBeLessThanOrEqual(3);
  // 1번째(가장 늦게 끝남) → drv_4 … 고른 순서대로 그 사진이 받은 첨부를 가리킨다.
  const ids = photoPatches(f.state)[0].body.photo.map(r => r.id.split(':')[1]);
  expect(ids).toHaveLength(4);
  expect(new Set(ids).size).toBe(4);
  expect(ids[0]).toBe('drv_4'); // 답을 붙잡아 둔 첫 장이 마지막으로 붙음
  expect(f.state.aiCalls).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('412: 작은 사본 — 큰 사진(4000×3000)은 긴 변 1280px JPEG로 올리고, AI에는 보내지 않는다', async ({ page }) => {
  const f = await boot(page);
  await meal(page).locator('[data-meal-file]').setInputFiles(file(1, bigPng(4000, 3000)));
  await expect.poll(() => photoPatches(f.state).length).toBe(1);
  expect(f.state.uploadBodies).toHaveLength(1);
  const up = jpegOf(f.state.uploadBodies[0]);
  expect(jpegSize(up)).toEqual({ w: 1280, h: 960 });
  expect(f.state.aiCalls).toEqual([]);
  expect(f.errors).toEqual([]);
});

test.describe('폰 앱 0.5.53+', () => {
  test.use({ userAgent: ANDROID.replace('KPTUAndroid/0.3.9', 'KPTUAndroid/0.5.53') });
  test('412: 폰 앱 사진 선택기로 고르면 사진첩 훑기 0번·올리기 0번 — 그 폰 사진 번호를 바로 가리키고, AI 계산 없음', async ({ page }) => {
    const picked = [{ id: '501', name: 'IMG_501.jpg', taken_at: '2026-10-06T00:30:00.000Z', approx: false, day: '2026-10-06', kind: 'photo', width: 1600, height: 1200, mime: 'image/jpeg', size_bytes: 900 },
      { id: '502', name: 'IMG_502.jpg', taken_at: '2026-10-06T00:31:00.000Z', approx: false, day: '2026-10-06', kind: 'photo', width: 1600, height: 1200, mime: 'image/jpeg', size_bytes: 800 }];
    const f = await boot(page, { phone: { key: 'PhoneKeyForTest_0123456789', picked } });
    // 다리를 미리 불러 둔 뒤 [사진] — 파일 고르기 창 대신 폰 앱 선택기.
    await expect.poll(() => page.evaluate(() => window.__bridgeSent.includes('photos:hello'))).toBe(true);
    await page.waitForTimeout(500);
    const pagesBefore = f.phoneReads.filter(r => r.startsWith('page')).length; // 홈 '오늘 사진' 칸이 따로 읽는 것은 빼고 센다
    const chooser = [];
    page.on('filechooser', c => chooser.push(c));
    await meal(page).locator('[data-meal-photo]').click();
    await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(2);
    await expect(meal(page).locator('[data-meal-pic] img').first()).toHaveAttribute('src', /__phone\/PhoneKeyForTest_0123456789\/thumb\/501\?s=small/);
    await expect.poll(() => photoPatches(f.state).length).toBe(1);
    expect(photoPatches(f.state)[0].body).toEqual({ photo: [{ src: 'ph', id: '501' }, { src: 'ph', id: '502' }] });
    expect(await page.evaluate(() => window.__bridgeSent.filter(m => m.startsWith('photos:pick:')))).toEqual(['photos:pick:{"max":4,"video":false}']);
    expect(chooser).toHaveLength(0);
    expect(f.phoneReads.filter(r => r.startsWith('page')).length).toBe(pagesBefore); // 사진 고르기·남기기에서 사진첩 훑기 0번
    expect(f.state.uploads).toBe(0);
    expect(f.state.diaries).toEqual([]);
    expect(f.state.aiCalls).toEqual([]); // 폰 큰 그림을 받아 AI로 보내지 않는다
    expect(f.phoneReads.filter(r => r.startsWith('thumb/') && r.includes('s=large'))).toEqual([]);
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});
