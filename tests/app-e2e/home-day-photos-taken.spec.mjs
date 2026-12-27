import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
// TODAYPHOTO(요청 #4377): 홈 '오늘 사진' = 그날 찍은 사진. 식사 기록·일기에 옛 사진을 넣어 그날 일기 첨부가 되어도
// 첨부 칸의 찍은 때(taken_at)가 다른 날이면 세지도 그리지도 않는다. 오늘 찍은 사진·찍은 때를 모르는 옛 첨부는 그대로 보인다.
// 가짜 서버만(일기 사진 칸 읽기·사진 보기). 시계는 2026-10-06 10:00 KST(home-entry.mjs). 합성 자료만.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const DAY = '2026-10-06';
const att = (id, taken) => ({ drive_file_id: id, file_name: id + '.jpg', mime_type: 'image/jpeg', size_bytes: 10, ...(taken ? { taken_at: taken } : {}) });
// 오늘 찍음(서울 08:30) · 식사로 넣은 옛 사진(9월) · 일기에 보낸 옛 사진(어제 밤 23:50 서울) · 찍은 때 모르는 옛 첨부
const ROW = { id: 'diary-1', journal_day: DAY, attachments: [att('today1', '2026-10-05T23:30:00.000Z'), att('meal-old', '2026-09-01T03:00:00.000Z'), att('sent-old', '2026-10-05T14:50:00.000Z'), att('unknown1', null)] };

async function boot(page, width) {
  await page.setViewportSize({ width, height: width >= 1000 ? 900 : 915 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
      const u = new URL(r.request().url());
      if (r.request().method() === 'GET' && u.searchParams.get('kind') === 'eq.diary' && u.searchParams.get('journal_day') === `eq.${DAY}`) return r.fulfill({ json: [structuredClone(ROW)] });
      return r.fulfill({ json: [] });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => r.fulfill({ json: { configured: true, connected: false } }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  } });
  return errors;
}

for (const width of [412, 1280]) {
  test(`${width}: 오늘 사진은 오늘 찍은 사진만 — 식사·일기에 넣은 옛 사진(찍은 때 다른 날)은 건수·칸에서 빠짐`, async ({ page }) => {
    const errors = await boot(page, width);
    const box = page.locator('#journalRoot [data-journal-photos]');
    await expect(box).toBeVisible();
    await expect(box.locator('[data-journal-photo]').first()).toBeVisible();
    await expect(box.locator('[data-journal-photos-count]')).toHaveText('2');
    const keys = await box.locator('[data-journal-photo]').evaluateAll(cells => cells.map(c => c.dataset.journalPhotoKey).sort());
    expect(keys).toEqual(['today1', 'unknown1']);
    expect(errors).toEqual([]);
  });
}
