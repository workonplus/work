import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {openDayView,navClick} from './helpers/shell-navigation.mjs';
import {fingerIfPhone, holdTouch} from './helpers/finger.mjs';
// DIARY-대표사진(2026-12-27 사용자 요청): 그날 사진을 꾹 누르면(PC 우클릭) [이 날 대표 사진으로] → 위 달력 칸 그림이 그 사진이 된다. 가짜 자료만, 시계는 2026-10-06.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', at = '2026-10-05T01:00:00Z';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const od = (id, day, h) => ({id, name:id + '.jpg', taken_at:`${day}T0${h}:00:00Z`, approx:false});
async function fixture(page, width) {
  const s = {errors:[], writes:[], fail:false, rows:[{id:'d5', workspace_id:'w', kind:'diary', journal_day:'2026-10-05', raw_text:'가상 글', doc:null, attachments:[{drive_file_id:'p1', file_name:'p1.jpg', mime_type:'image/jpeg', size_bytes:9}], metadata:{pinned_at:at}, updated_at:at}]};
  page.on('pageerror', e => s.errors.push(e.message));
  await page.setViewportSize({width, height:900}); await fingerIfPhone(page, width); await openHome(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const req = r.request(), q = new URL(req.url()).searchParams, m = req.method(), val = k => (q.get(k) || '').replace(/^eq\./, '');
    if (m === 'GET') { if (q.get('kind') !== 'eq.diary' && !q.get('id')) return r.fulfill({json:[]}); const day = q.getAll('journal_day'); return r.fulfill({json:s.rows.filter(x => (!q.get('id') || x.id === val('id')) && day.every(d => { const [op, v] = d.split('.'); return op === 'gte' ? x.journal_day >= v : op === 'lte' ? x.journal_day <= v : x.journal_day === v; }))}); }
    if (s.fail) return r.fulfill({status:500, json:{message:'x'}});
    const body = req.postDataJSON?.() || null; s.writes.push([m, body]);
    if (m === 'POST') { const row = {id:'n' + s.rows.length, attachments:[], doc:null, metadata:{}, updated_at:at, ...body}; s.rows.push(row); return r.fulfill({status:201, json:[row]}); }
    const row = s.rows.find(x => x.id === val('id')); if (!row) return r.fulfill({json:[]});
    if (m === 'DELETE') { s.rows = s.rows.filter(x => x !== row); return r.fulfill({json:[row]}); }
    Object.assign(row, body); return r.fulfill({json:[row]});
  });
  await page.route(u => u.origin === SB && ['/rest/v1/app_diary_stars', '/rest/v1/app_record_links'].includes(u.pathname), r => r.fulfill({json:[]}));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', r => r.fulfill({status:200, contentType:'image/png', body:PNG}));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const b = r.request().postDataJSON();
    if (b.action === 'photo') return r.fulfill({status:200, contentType:'image/png', body:PNG});
    if (b.action === 'status') return r.fulfill({json:{configured:true, connected:true, folder:{name:'카메라'}, can_delete:true}});
    if (b.action === 'photos') { if (s.gate) await s.gate; return r.fulfill({json:{month:b.month, truncated:false, days:{'2026-10-04':[od('A1', '2026-10-04', 1), od('A2', '2026-10-04', 2)], '2026-10-05':[od('B1', '2026-10-05', 1)]}}}); }
    return r.fulfill({json:{}});
  });
  return s;
}
const cell = (page, day) => page.locator(`#diaryRoot [data-diary-day="${day}"]`), pic = (page, day) => cell(page, day).locator('[data-diary-cell-photo]');
const thumb = (page, i) => page.locator('#diaryRoot [data-diary-detail] .diary-grid-item').nth(i);
async function open(page, width, day) { if (width <= 760) await openDayView(page); else await navClick(page.locator('.app-nav [data-view="diary"]')); await expect(pic(page, '2026-10-04')).toBeVisible(); await cell(page, day).click(); await expect(thumb(page, 0)).toBeVisible(); }
const hold = async (el, width) => { await el.scrollIntoViewIfNeeded(); if (width < 1000) await holdTouch(el); else await el.click({button:'right'}); };
// 기록이 생기거나 없어지면 저장 답이 온 뒤 그날 상세를 다시 그린다. 옛 사진 칸이 새 칸으로 바뀐 뒤에 누른다.
const mark = page => thumb(page, 0).evaluate(el => { el.dataset.testOld = '1'; });
const redrawn = page => expect(page.locator('#diaryRoot [data-test-old]')).toHaveCount(0);
const item = (page, name) => page.locator('#rowMenu').getByText(name, {exact:true});
for (const width of [412, 884, 1280]) {
  test(`글이 있는 날: 고르면 달력 칸이 바로 바뀌고 다른 표시(고정)는 그대로, 다시 열어도 그대로, 빼면 처음 사진 ${width}`, async ({page}) => {
    const s = await fixture(page, width); await open(page, width, '2026-10-05');
    await expect(pic(page, '2026-10-05')).toHaveAttribute('data-diary-cell-photo', 'd5:p1');
    await hold(thumb(page, 1), width); await item(page, '이 날 대표 사진으로').click();
    await expect(pic(page, '2026-10-05')).toHaveAttribute('data-diary-cell-photo', 'od:B1');
    await expect.poll(() => s.rows[0].metadata).toEqual({pinned_at:at, cover_photo:'od:B1'});
    await expect(page.locator('.photo-strip, [data-diary-viewer]').first()).toBeHidden();
    await hold(thumb(page, 1), width); await item(page, '대표 사진 빼기').click();
    await expect(pic(page, '2026-10-05')).toHaveAttribute('data-diary-cell-photo', 'd5:p1');
    await expect.poll(() => s.rows[0].metadata).toEqual({pinned_at:at});
    expect(s.errors).toEqual([]);
  });
  test(`글이 없는 날: 기록을 만들어 적고, 되돌리면 그 기록도 없어진다. 저장이 안 되면 달력도 원래대로 ${width}`, async ({page}) => {
    const s = await fixture(page, width); await open(page, width, '2026-10-04');
    await mark(page);
    await hold(thumb(page, 1), width); await item(page, '이 날 대표 사진으로').click();
    await expect(pic(page, '2026-10-04')).toHaveAttribute('data-diary-cell-photo', 'od:A2');
    await expect.poll(() => s.rows.find(x => x.journal_day === '2026-10-04')?.metadata).toEqual({cover_photo:'od:A2'});
    await redrawn(page); await mark(page);
    await page.locator('.kptu-notice').getByRole('button', {name:'되돌리기'}).click();
    await expect(pic(page, '2026-10-04')).toHaveAttribute('data-diary-cell-photo', 'od:A1');
    await expect.poll(() => s.rows.some(x => x.journal_day === '2026-10-04')).toBe(false);
    await redrawn(page);
    s.fail = true;
    await hold(thumb(page, 1), width); await item(page, '이 날 대표 사진으로').click();
    await expect(page.getByText('대표 사진을 저장하지 못했어요').first()).toBeVisible();
    await expect(pic(page, '2026-10-04')).toHaveAttribute('data-diary-cell-photo', 'od:A1');
    expect(s.errors).toEqual([]);
  });
}
