import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import {routeManyNotes, manyNotes} from './helpers/note-many-server.mjs';
// NOTE-목록찾기수(2026-12-28 모든 화면 사용 점검 #1, docs/qa/weekly-use-2026-12-28-all.md): 노트 [목록] 보기에서 맨 위 칸으로 찾으면
// 줄은 걸러지는데 '노트 N'은 전체 노트 수(433) 그대로라 '안 걸러진다'로 읽혔다. 찾는 중에는 '노트 N'이 맞은 노트 수, 지우면 다시 전체.
// 노트 433개·폴더 30개(note-many-server.mjs, 지어낸 글). 맞는 낱말은 노트 하나에만 있다.
for (const width of [1280, 412]) test(`노트 [목록] 찾기: '노트 N'은 맞은 수, 지우면 전체 (${width})`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page, {query: '?view=basket&pane=note&nv=list', beforeLoad: async () => { await routeManyNotes(page, {data: manyNotes({notes: 433, folders: 30, tops: 8})}); }});
  const count = page.locator(width > 760 ? '#basketView [data-nl-chip-count]' : '#basketView [data-nl-ph-count]');
  const rows = page.locator('#noteRows [data-note-row]');
  await expect(count).toHaveText('노트 433');
  const find = await screenFind(page);
  await find.fill('깊이묻은낱말');
  await expect(rows).toHaveCount(1);
  await expect(count).toHaveText('노트 1');
  await find.fill('');
  await expect(count).toHaveText('노트 433');
  expect(errors).toEqual([]);
});
