import { test, expect } from '@playwright/test';
import { id, open, reports, documentRow } from './helpers/list-back.mjs';
// 나가는 데이터 04(요청 #4954): 업무 자료·사업 관리가 목록 한 벌을 함께 쓰고, 다시 들어오면 바뀐 것만 받는다(app/report-list-read.js·list-sync.mjs).
// 다른 기기의 바뀜은 가짜 서버의 줄을 직접 고쳐 흉내 낸다. 보는 것: 요청, 보이는 줄, 순서·찾기·펼친 것·내린 자리, 기다림 없음.
// 사업 관리에 다시 들어오는 시험은 list-meetings-back.spec.mjs(스무 번 되풀이가 제한 시간 안에 끝나게 파일을 나눔).

for (const width of [412, 1280]) {
  test(`${width}: 업무 자료 → 사업 관리: 자료는 한 번만 받고, 자료 판이 늦어도 화면이 기다리지 않는다`, async ({ page }) => {
    const t = await open(page, width);
    await t.go('library'); await t.settled(); expect(t.whole('app_documents')).toBe(1); await t.wait();
    let release; const held = new Promise(r => { release = r; }), log = t.server.gate;
    t.server.gate = (url, body) => { log(url); return /app_list_stamp/.test(url.pathname) && body.p_lists.includes('documents') ? held : null; };
    t.server.tables.app_documents.pop(); // 그 사이 다른 기기에서 하나 지움
    await t.go('meetings'); expect((await reports(page)).length).toBeGreaterThan(20);
    release(); await t.settled(); expect(t.whole('app_documents')).toBe(1); expect(t.whole('app_meetings')).toBe(1);
    expect(t.errors).toEqual([]);
  });

  test(`${width}: 업무 자료에 다시 들어오면 그 자료만 받고, 망이 끊기면 보던 목록 그대로였다가 다음에 맞춰진다`, async ({ page }) => {
    const t = await open(page, width);
    await t.go('library'); await t.settled(); const openAll = () => page.evaluate(() => document.querySelectorAll('#documentList details').forEach(d => { d.open = true; }));
    await openAll(); await expect(documentRow(page, 3)).toBeVisible(); await t.wait(); await t.go('home'); await t.settled(); t.log.length = 0;
    const rows = t.server.tables.app_documents; rows[3].title = '다른 기기에서 고친 자료'; const gone = rows.splice(6, 1)[0].id;
    const log = t.server.gate; t.server.gate = url => { log(url); return /app_list_stamp/.test(url.pathname) ? 'cut' : null; };
    await t.go('library'); await t.settled();
    await openAll(); await expect(documentRow(page, 3)).toContainText('가상 자료 4');
    t.server.gate = log; await t.go('home'); await t.wait(); await t.go('library'); await t.settled(); await openAll();
    await expect(documentRow(page, 3)).toContainText('다른 기기에서 고친 자료'); await expect(page.locator(`#documentList [data-lu-document="${gone}"]`)).toHaveCount(0);
    expect(t.whole('app_documents')).toBe(0); expect(t.log.filter(p => /app_documents\?.*id=in\./.test(p) && /_mark/.test(p))).toHaveLength(1); expect(t.errors.filter(e => !/fetch|network/i.test(e))).toEqual([]);
  });
}
