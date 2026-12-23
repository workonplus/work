import { test, expect } from '@playwright/test';
import { start, id, line, lines, enter, otherDevice, readAhead } from './helpers/list-notes.mjs';
// 나가는 데이터 05(요청 #4954): 노트 화면이 노트 목록 한 벌을 쓰고, 다시 읽을 때는 바뀐 줄만 받는다(app/basket-data.js readNoteList·list-sync.mjs).

for (const width of [412, 1280]) {
  test(`${width}: 노트 화면에 다시 들어오면 판만 묻고, 다른 기기의 바뀜은 그 줄만 받아 보던 자리 그대로 맞춘다. 연 노트는 새 글`, async ({ page }) => {
    const t = await start(page, width);
    await t.go('note'); await t.settled(); expect(t.whole()).toBe(2); await enter(page); await t.settled(); await t.stale(); await t.go('home'); await t.settled(); t.log.length = 0;
    const seen = await lines(page).catch(() => []); await page.evaluate(n => { window.__row = document.querySelector(`#basketView [data-note-rows] [data-nx-note="${n}"]`); }, id('b', 2));
    await t.go('note'); await t.settled(); expect(t.whole()).toBe(0); expect(t.log.filter(p => /app_list_stamp/.test(p) && /notes/.test(p))).toHaveLength(1); expect(t.log.filter(p => /kind=eq\.note&(id=|.*_mark)/.test(p))).toEqual([]);
    expect(await page.evaluate(() => !!window.__row && window.__row.isConnected), '바뀐 것이 없으면 다시 그리지 않는다').toBe(true); expect(seen).toEqual([]);
    await t.stale(); await t.go('home'); await t.settled(); t.log.length = 0; otherDevice(t);
    const release = t.hold(), was = await (async () => { await t.go('note'); return lines(page); })(); expect(was).toContain(id('b', 4)); await expect(line(page, 2)).toContainText('가상 노트 3');
    const spot = to => page.evaluate(to => { const el = [...document.querySelectorAll('#basketView [data-note-rows], #basketView [data-note-rows] *')].find(e => e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)) || document.scrollingElement; if (to != null) el.scrollTop = to; return Math.round(el.scrollTop); }, to);
    const top = await spot(240); expect(top).toBeGreaterThan(100); release();
    await expect(line(page, 900)).toBeVisible(); await expect(line(page, 2)).toContainText('다른 기기에서 고친 이름'); await expect(page.locator(`#basketView [data-note-rows] [data-nx-note="${id('b', 4)}"]`)).toHaveCount(0);
    expect(Math.abs(await spot() - top)).toBeLessThan(80); await t.settled(); expect(t.whole()).toBe(0);
    await line(page, 3).click(); await expect(page.locator('#basketView [data-basket-read-text]')).toContainText('바뀐말'); expect(t.errors).toEqual([]);
  });

  test(`${width}: 노트 고르기 창을 먼저 연 뒤 노트 화면을 처음 열면 판이 늦어도 바로 보이고, 답이 오면 맞춰진다`, async ({ page }) => {
    const t = await start(page, width);
    await readAhead(page, t); expect(t.whole()).toBe(2); otherDevice(t);
    const release = t.hold(); await t.go('note'); await enter(page); await expect(line(page, 2)).toContainText('가상 노트 3'); expect(await lines(page)).toContain(id('b', 4));
    release(); await expect(line(page, 900)).toBeVisible(); await expect(line(page, 2)).toContainText('다른 기기에서 고친 이름'); expect(await lines(page)).not.toContain(id('b', 4)); // 들어간 폴더 그대로
    await t.settled(); expect(t.whole()).toBe(2); await line(page, 3).click(); await expect(page.locator('#basketView [data-basket-read-text]')).toContainText('바뀐말'); expect(t.errors).toEqual([]);
  });
}
