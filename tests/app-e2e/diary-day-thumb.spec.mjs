import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import {openDayView,navClick} from './helpers/shell-navigation.mjs';
// DAYTHUMB(요청 4376): 일기에 사진이 있는 날은 달력 칸·목록 줄에 모두 대표 사진이 보인다.
// 대표 사진 순서(diaryCover 한 곳): 사진 칸 첫 장 → 글 속 사진 첫 장 → 그날 원드라이브 첫 장. 합성 데이터, 시계는 2026-10-06.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const at = '2026-10-05T01:00:00Z';
const file = id => ({ drive_file_id: id, file_name: id + '.jpg', mime_type: 'image/jpeg', size_bytes: 100 });
const od = (id, day) => ({ id, name: id + '.jpg', taken_at: `${day}T01:00:00Z`, approx: false });
const row = (id, day, extra) => ({ id, workspace_id: 'w', kind: 'diary', journal_day: day, raw_text: '합성 ' + day, doc: null, title: null, occurred_at: at, created_at: at, updated_at: at, archived_at: null, attachments: [], metadata: {}, ...extra });

async function fixture(page, width, gate) {
  const rows = [
    row('d3', '2026-10-03', { attachments: [file('b1')], metadata: { body_photos: ['b1'] } }), // 글 속 사진만
    row('d5', '2026-10-05', { attachments: [file('p1')] }), // 사진 칸 사진 + 원드라이브도 있음 → 사진 칸이 먼저
    row('d7', '2026-10-07', {}), // 글만 + 원드라이브
    row('d8', '2026-10-08', {}), // 글만
  ];
  const days = { '2026-10-04': [od('O4', '2026-10-04')], '2026-10-05': [od('O5', '2026-10-05')], '2026-10-07': [od('O7', '2026-10-07')] };
  const errors = [], photoReads = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: width >= 1000 ? 900 : 915 });
  await openHome(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams;
    if (q.get('metadata')) return r.fulfill({ json: [] });
    return r.fulfill({ json: rows.filter(x => [...q.entries()].every(([k, v]) => { if (k !== 'journal_day') return true; const [op, ...rest] = v.split('.'), val = rest.join('.'); return op === 'gte' ? x.journal_day >= val : op === 'lte' ? x.journal_day <= val : op === 'eq' ? x.journal_day === val : true; })).map(x => structuredClone(x)) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_record_links', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', r => { const url = new URL(r.request().url()); photoReads.push(url.searchParams.get('file_id')); return r.fulfill({ status: 200, contentType: 'image/png', body: PNG }); });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') { photoReads.push('od:' + body.id); return r.fulfill({ status: 200, contentType: 'image/png', body: PNG }); }
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
    if (body.action === 'photos') { if (gate) await gate; return r.fulfill({ json: { month: body.month, days, truncated: false } }); }
    return r.fulfill({ json: {} });
  });
  return { errors, photoReads };
}
async function openDiary(page, width) {
  if (width <= 760) {
    await openDayView(page);
  } else await navClick(page.locator('.app-nav [data-view="diary"]'));
  await expect(page.locator('#diaryView')).toBeVisible();
  await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
}
const cell = (page, day) => page.locator(`#diaryRoot [data-diary-day="${day}"]`);
const cellPhoto = (page, day) => cell(page, day).locator('> .diary-photo[data-diary-cell-photo]');

for (const width of [412, 884, 1280]) {
  test(`글 속 사진만·원드라이브 사진만 있는 날도 달력 칸과 목록 줄에 사진이 보이고, 사진 칸 사진이 먼저다 ${width}`, async ({ page }) => {
    const f = await fixture(page, width);
    await openDiary(page, width);
    // 달력: 글 속 사진 · 원드라이브만 · 사진 칸(원드라이브보다 먼저) · 글+원드라이브
    await expect(cellPhoto(page, '2026-10-03')).toHaveAttribute('data-diary-cell-photo', 'd3:b1');
    await expect(cellPhoto(page, '2026-10-04')).toHaveAttribute('data-diary-cell-photo', 'od:O4');
    await expect(cellPhoto(page, '2026-10-05')).toHaveAttribute('data-diary-cell-photo', 'd5:p1');
    await expect(cellPhoto(page, '2026-10-07')).toHaveAttribute('data-diary-cell-photo', 'od:O7');
    for (const d of ['2026-10-03', '2026-10-04', '2026-10-05', '2026-10-07']) await expect(cell(page, d)).toHaveClass(/has-photo/);
    // 사진이 보이는 칸은 글 점이 없고, 원드라이브 점 규칙은 그대로, 글만 있는 날은 점만
    await expect(cell(page, '2026-10-03').locator('[data-diary-dot]')).toHaveCount(0);
    await expect(cell(page, '2026-10-07').locator('[data-diary-dot]')).toHaveCount(0);
    await expect(cell(page, '2026-10-07').locator('[data-diary-od-dot]')).toHaveCount(1);
    await expect(cell(page, '2026-10-08').locator('[data-diary-dot]')).toHaveCount(1);
    await expect(cellPhoto(page, '2026-10-08')).toHaveCount(0);
    await expect(cell(page, '2026-10-05').locator('img')).toBeVisible();
    // 사진 칸 사진이 있으면 그날 원드라이브 사진은 달력 칸에 읽지 않는다
    expect(f.photoReads).not.toContain('od:O5');
    // 목록: 같은 기준
    await page.locator('#diaryRoot [data-diary-view="list"]').click();
    const thumb = d => page.locator(`#diaryRoot [data-diary-lv-thumb="${d}"]`);
    await expect(thumb('2026-10-03')).toHaveClass(/has-photo/);
    await expect(thumb('2026-10-05')).toHaveClass(/has-photo/);
    await expect(thumb('2026-10-07')).toHaveClass(/has-photo/);
    await expect(thumb('2026-10-08')).not.toHaveClass(/has-photo/);
    await expect(thumb('2026-10-07').locator('img')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
}

// DAYTHUMB2: 원드라이브 사진이 늦게 도착해도 달력 줄 높이(칸 높이)가 도착 전후 같다 — 칸 모양은 사진과 상관없이 처음부터 고정.
for (const width of [412, 884, 1280]) {
  test(`원드라이브 사진이 늦게 와도 달력 줄 높이가 같다 ${width}`, async ({ page }) => {
    let open; const gate = new Promise(res => { open = res; });
    await fixture(page, width, gate);
    await openDiary(page, width);
    const heights = () => page.evaluate(() => [...document.querySelectorAll('#diaryRoot .diary-days > *')].map(el => Math.round(el.getBoundingClientRect().height)));
    await expect(cell(page, '2026-10-04')).toBeVisible();
    await expect(cellPhoto(page, '2026-10-04')).toHaveCount(0);
    const before = await heights();
    open();
    await expect(cellPhoto(page, '2026-10-04')).toHaveAttribute('data-diary-cell-photo', 'od:O4');
    await expect(cell(page, '2026-10-04')).toHaveClass(/has-photo/);
    expect(await heights()).toEqual(before);
  });
}
