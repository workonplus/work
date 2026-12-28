import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {manyNotes, routeManyNotes} from './helpers/note-many-server.mjs';
// 2026-12-29 사용자 "여백이 없넹": 폰 노트 [폴더]·[목록]의 머리 줄(보기 탭·최근·새 폴더)과 그 아래 첫 둥근 칸이 맞붙어 있었다. 8px 띄운다.
for (const width of [412, 344]) for (const nv of ['folder', 'list']) test(`폰 노트 ${nv} ${width}: 머리 줄과 첫 칸 사이 8px, 내리면 머리 줄이 위에 붙음`, async ({page}) => {
  await page.setViewportSize({width, height: 800});
  await openHome(page, {query: `?view=basket&pane=note&nv=${nv}`, beforeLoad: async () => { await routeManyNotes(page, {data: manyNotes({notes: 60, folders: 12, tops: 12})}); }});
  const head = page.locator('#basketView .note-list-head'), ph = head.locator('.nl-ph');
  await expect(ph).toBeVisible(); await expect(page.locator('#basketView .nx-body :is(.ft-row, .nx-row)').first()).toBeVisible();
  const gap = () => page.evaluate(() => {
    const ph = document.querySelector('#basketView .note-list-head > .nl-ph').getBoundingClientRect().bottom;
    const top = Math.min(...[...document.querySelectorAll('#basketView .nx-body .ft-box, #basketView .nx-body .ft-row, #basketView .nx-body .nx-row')].map(e => e.getBoundingClientRect()).filter(r => r.height > 0).map(r => r.top));
    return Math.round(top - ph);
  });
  await expect.poll(gap).toBeGreaterThanOrEqual(8); expect(await gap()).toBeLessThanOrEqual(14);
  await page.evaluate(() => scrollTo(0, 500));
  await expect.poll(() => head.evaluate(el => Math.round(el.getBoundingClientRect().top))).toBeLessThanOrEqual(1);
});
