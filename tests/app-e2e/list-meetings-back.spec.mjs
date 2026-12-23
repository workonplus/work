import { test, expect } from '@playwright/test';
import { id, open, reports } from './helpers/list-back.mjs';
// 나가는 데이터 04(요청 #4954): 사업 관리에 다시 들어오면 판만 묻고 바뀐 줄만 받는다. 짝 시험은 list-docs-meetings.spec.mjs.

for (const width of [412, 1280]) {
  test(`${width}: 사업 관리에 다시 들어오면 판만 묻고, 다른 기기에서 고침·지움·새 보고가 순서대로 보이며 내린 자리는 그대로`, async ({ page }) => {
    const t = await open(page, width);
    await t.go('library'); await t.go('meetings'); await t.settled(); const before = await reports(page); expect(before.length).toBeGreaterThan(20);
    if (width > 1000) await page.locator(`#meetingList .mcol-cards [data-meeting-round="${before[7]}"]`).first().click(); // PC: 고른 보고
    await t.settled(); await t.wait();
    await t.go('home'); await t.settled(); t.log.length = 0; t.server.take();
    await page.evaluate(() => { const el = document.querySelector('#meetingList'); window.__first = el.firstElementChild; });
    await t.go('meetings'); await expect.poll(() => t.log.some(p => /app_list_stamp/.test(p))).toBe(true); await t.settled();
    const lists = t.log.filter(p => /app_list_stamp|_mark|app_record_links\?.*source_meeting_id=not/.test(p)); expect(lists).toEqual(['/rest/v1/rpc/app_list_stamp']);
    expect(await reports(page)).toEqual(before); expect(await page.evaluate(() => window.__first === document.querySelector('#meetingList').firstElementChild), '바뀐 것이 없으면 다시 그리지 않는다').toBe(true);
    // 다른 기기: 이름 고침(고친 시각은 그대로) · 지움 · 새 보고(맨 위)
    await t.wait(); await t.go('home'); await t.settled(); const rows = t.server.tables.app_meetings;
    rows[2].title = rows[2].series_name = '다른 기기에서 고친 이름'; const gone = rows.splice(5, 1)[0].id;
    rows.push({...rows[0], id: id('9', 1), title: '새로 온 보고', series_name: '새로 온 보고', meeting_at: new Date(Date.parse(rows[0].meeting_at) + 60000).toISOString()});
    let release; const held = new Promise(r => { release = r; }), log = t.server.gate; t.server.gate = url => { log(url); return /app_list_stamp/.test(url.pathname) ? held : null; };
    await t.go('meetings'); expect(await reports(page), '답이 오기 전에는 보던 목록').toEqual(before);
    const spot = at => page.evaluate(at => { const box = document.querySelector('#meetingList .mcol-cards'), el = box && box.scrollHeight > box.clientHeight ? box : document.scrollingElement; if (at != null) el.scrollTop = at; return Math.round(el.scrollTop); }, at);
    const top = await spot(300); expect(top).toBeGreaterThan(100); release();
    await expect.poll(() => reports(page)).toEqual([id('9', 1), ...before.filter(x => x !== gone)]);
    await expect(page.locator('#meetingList')).toContainText('다른 기기에서 고친 이름');
    expect(Math.abs(await spot() - top)).toBeLessThan(80);
    if (width > 1000) await expect(page.locator('#meetingList .mcol-cards .on, #meetingList .mcol-cards [aria-current="true"], #meetingList .mcol-cards [aria-pressed="true"]').first()).toHaveAttribute('data-meeting-round', before[7]);
    // 되살림
    await t.settled(); await t.wait(); await t.go('home'); await t.settled(); rows.push({...rows[4], id: gone, title: '되살린 보고', series_name: '되살린 보고'}); await t.go('meetings');
    await expect(page.locator('#meetingList')).toContainText('되살린 보고'); expect(t.whole('app_meetings')).toBe(0); expect(t.errors).toEqual([]);
  });
}
