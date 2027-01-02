import {test, expect} from '@playwright/test';
import {openFold} from './helpers/fold-rich.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {openSavedDoc} from './helpers/doc-view.mjs';
import {newsServer, openNews} from './helpers/news-server.mjs';
import {manyNotes, routeManyNotes} from './helpers/note-many-server.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {bootLibrary, libFolder, libDoc} from './helpers/library-folder-server.mjs';
import {start as startFiles, openFiles} from './helpers/files-server.mjs';
import {fingerScroll} from './helpers/finger-scroll.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
import {installRealFrames, useRealFrames} from './helpers/real-frames.mjs';

// 요청 5553번 A-9·A-13: 펼친 폴드(690, 폰 틀·하단바·손가락)에서 두 칸이 모두 붙은 화면은 화면 자체가 굴러가지 않는다.
// 전에는 아래 여백이 남아 화면이 74~138px 더 굴러가며 두 칸이 같이 올라갔다. 칸 끝 줄은 하단바·전환 줄·[+]에 가리지 않는다. 폰 412·PC는 그대로.
// 노트 목록은 접었다 펴도 보던 줄이 같은 높이에 있다. 서버는 흉내, 이름은 지어낸 것.
const FOLD = {width: 690, height: 770}, SHUT = {width: 412, height: 860};
test.use({hasTouch: true, isMobile: true, viewport: FOLD});
test.beforeEach(({page}) => installRealFrames(page));
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
const range = page => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
const dockTop = page => page.evaluate(() => Math.min(...[...document.querySelectorAll('.mobile-tabs,.menu-sub-tabs-dock,.orgbiz-tabs,.home-quick[data-home-quick]')].filter(e => e.getClientRects().length && getComputedStyle(e).position === 'fixed').map(e => e.getBoundingClientRect().top)));
// 화면은 굴러가지 않고(머리 줄을 밀어도), 보이는 칸은 모두 하단바·전환 줄 위에서 끝난다.
async function still(page, count = 2) {
  await expect.poll(() => range(page), '화면이 더 굴러갈 몫').toBeLessThanOrEqual(0);
  const panes = page.locator('.view-panel:not(.hidden) .kptu-follow-narrow:visible');
  await expect(panes).toHaveCount(count);
  const before = await panes.evaluateAll(els => els.map(e => e.getBoundingClientRect().top));
  await fingerScroll(page, {x: 400, y: 40, dy: 25}); await settle(page);
  expect(await panes.evaluateAll(els => els.map(e => e.getBoundingClientRect().top)), '머리 줄을 밀어도 두 칸은 제자리').toEqual(before);
  const dock = await dockTop(page);
  for (const b of await panes.evaluateAll(els => els.map(e => e.getBoundingClientRect().bottom))) expect(b, '칸은 떠 있는 줄 위에서 끝난다').toBeLessThanOrEqual(dock);
}
// 칸(또는 칸 안 목록)을 끝까지 내렸을 때 마지막 줄이 떠 있는 [+] 위에 있다.
async function clearOfPlus(page, box, last) {
  const plus = page.locator('#appView button.ds-new:visible').first();
  await expect(plus).toBeVisible();
  await box.evaluate(e => { e.scrollTop = e.scrollHeight; }); await settle(page);
  const [l, p] = [await last.boundingBox(), await plus.boundingBox()];
  expect(l.y + l.height, '마지막 줄이 [+] 위').toBeLessThanOrEqual(p.y);
}
const go = (page, view) => page.evaluate(v => window.KPTURouter.go(v), view);

test('할 일·조직 관리 690: 두 칸은 따로 굴러가고 화면은 굴러가지 않는다', async ({page}) => {
  const {errors} = await openFold(page);
  await go(page, 'tasks'); await expect(page.locator('#gtTaskBody [data-gt-edit]').first()).toBeVisible();
  await still(page);
  await page.locator('#gtTaskBody [data-gt-edit]').first().tap(); await expect(page.locator('#gtDetailPane #gtTaskModal')).toBeVisible();
  await still(page);
  await go(page, 'team'); await expect(page.locator('#wdDetailPane #wdModal #wdUpdates')).toContainText('가상 기록 0');
  await still(page);
  // 접으면 앞처럼 화면 하나로 굴러가고, 펴면 다시 멈춘다.
  await page.setViewportSize(SHUT); await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('main')).paddingBottom)).toBe('78px');
  await page.setViewportSize(FOLD); await still(page);
  expect(errors).toEqual([]);
});
test('사업 관리 690: 위 상자가 길면 화면은 두 칸이 붙는 자리까지만 올라간다', async ({page}) => {
  await openFold(page); await go(page, 'meetings');
  const panes = page.locator('#meetingList .kptu-follow-narrow'); await expect(panes).toHaveCount(2);
  await expect(page.locator('#meetingRoundDetailModal')).toContainText('가상 결과 0');
  await expect.poll(async () => { await page.evaluate(() => scrollTo(0, 99999)); await settle(page); return panes.evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top))); }, '두 칸 위 끝 = 붙는 자리').toEqual([12, 12]);
  const dock = await dockTop(page);
  for (const b of await panes.evaluateAll(els => els.map(e => e.getBoundingClientRect().bottom))) expect(b).toBeLessThanOrEqual(dock);
});
test('저장한 글 690: 글을 연 두 칸에서 화면은 굴러가지 않고, 글 끝은 [+] 위에 보인다', async ({page}) => {
  const long = Array.from({length: 60}, (_, i) => `예시 문단 ${i + 1}번 이야기가 조금 길게 이어지는 글이에요.`).join('\n\n');
  await openSavedDoc(page, FOLD.width, {body: long}); await page.setViewportSize(FOLD);
  const pane = page.locator('#readingView [data-rd-detail]');
  await expect(pane).toContainText('예시 문단 60번');
  await still(page);
  await clearOfPlus(page, pane, pane.locator('[data-rd-prose] p').last());
});
test('읽을 거리 690: 긴 목록과 긴 글 두 칸에서 화면은 굴러가지 않는다', async ({page}) => {
  await openHome(page);
  const server = await newsServer(page), base = server.items[0];
  server.items = Array.from({length: 40}, (_, i) => { const t = new Date(Date.UTC(2026, 9, 6) - i * 36e5).toISOString(); return {...base, id: `c5000000-0000-4000-8000-${String(i).padStart(12, '0')}`, url: `https://example.org/z${i}`, title: `${['바다', '산책', '나무', '별빛'][i % 4]}${i} 소식 ${i * 7}`, publisher: `가짜매체${i}`, published_at: t, created_at: t, scrapped_at: null, body_kind: 'full', _body: '긴 예시 글이 이어진다.\n\n'.repeat(60)}; });
  await openNews(page, FOLD.width);
  await page.locator('#outsideRoot [data-nc-item]').nth(3).click({position: {x: 60, y: 12}});
  await expect(page.locator('#outsideRoot [data-now-detail] .nd-prose')).toContainText('긴 예시 글');
  await still(page);
});
test('업무 자료 두 칸 690: 화면은 굴러가지 않고, 칸 마지막 줄은 [+] 위에 보인다', async ({page}) => {
  await bootLibrary(page, FOLD.width, {folders: Array.from({length: 30}, (_, i) => libFolder('f' + i, null, {name: `가상 폴더 ${i}`, sort_order: 1024 * (i + 1)})), docs: [libDoc('d0', null)], group: '폴더', init: {viewPrefs: null}});
  await page.setViewportSize(FOLD);
  await expect(page.locator('#documentList [data-lu-two]')).toBeVisible();
  await still(page, 1);
  const list = page.locator('#documentList [data-lu-pane-i="1"] .lu-pane-list');
  await clearOfPlus(page, list, list.locator('.ft-row').last());
});
test('드라이브 두 칸 690: 화면은 굴러가지 않는다', async ({page}) => {
  const {server} = await startFiles(page, FOLD.width);
  server.items.push(...Array.from({length: 60}, (_, i) => ({source: 'od', item_id: `OD!F${i}`, parent_id: null, name: `가짜 폴더 ${i}`, is_folder: true, mime: null, size_bytes: null, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null})));
  await installViewPrefsServer(page); await page.reload(); await openFiles(page, FOLD.width, {two: true});
  if (await page.locator('[data-fx-view]').getAttribute('data-fx-view') !== 'two') await page.locator('[data-fx-view]').click();
  await page.setViewportSize(FOLD);
  await still(page);
});

async function notes(page, view, {count, folders = 8, inFolder = () => null}) {
  await installViewPrefsServer(page, {note_view: view});
  await openHome(page);
  const data = manyNotes({notes: count, folders, tops: folders, lines: 0});
  data.noteRows.forEach((n, i) => { n.title = `가상 노트 ${i + 1} ${'긴 이름 '.repeat(i % 5)}`; n.metadata = inFolder(i, data) ? {folder_id: inFolder(i, data)} : {}; n.parent_note_id = null; });
  await routeManyNotes(page, {data});
  await go(page, 'basket'); await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-note-rows] [data-note-row]').first()).toBeVisible(); await settle(page);
}
test('노트 폴더 690: 오른쪽이 짧으면 긴 나무가 있어도 화면은 굴러가지 않는다', async ({page}) => {
  await notes(page, 'folder', {count: 3, folders: 40});
  await expect(page.locator('[data-nx-tree]')).toHaveClass(/kptu-follow-narrow/);
  await still(page, 1);
});
test('노트 폴더 690: 오른쪽이 길면 마지막 줄이 [+] 위로 올라온다', async ({page}) => {
  await notes(page, 'folder', {count: 60});
  await page.evaluate(() => scrollTo(0, 99999)); await settle(page);
  const [l, p] = [await page.locator('.nx-pane [data-note-row]').last().boundingBox(), await page.locator('#appView button.ds-new:visible').first().boundingBox()];
  expect(l.y + l.height).toBeLessThanOrEqual(p.y);
});
test('노트 목록: 내린 채 접었다 펴기를 되풀이해도 보던 줄이 같은 높이에 있다', async ({page}) => {
  await notes(page, 'list', {count: 120, folders: 0});
  await page.evaluate(() => { window.__ends = 0; document.addEventListener('scrollend', () => { window.__ends++; }); });
  for (let i = 1; i <= 4; i++) { await fingerScroll(page, {x: 300, y: 600, dy: 350}); await expect.poll(() => page.evaluate(() => window.__ends)).toBeGreaterThanOrEqual(i); }
  const at = id => page.locator(`[data-note-rows] [data-nx-note="${id}"]`).evaluate(e => Math.round(e.getBoundingClientRect().top));
  const id = await page.locator('[data-note-rows] [data-nx-note]').evaluateAll(els => els.find(e => e.getBoundingClientRect().bottom > innerHeight * .25).dataset.nxNote), was = await at(id);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(800);
  for (const to of [SHUT, FOLD, SHUT, FOLD]) {
    await page.setViewportSize(to); await settle(page); await settle(page);
    expect(Math.abs(await at(id) - was), `${to.width}`).toBeLessThanOrEqual(2);
  }
});
// 옆 본문이 길어 화면이 굴러가는 화면: 맨 끝까지 내려도 왼쪽 나무는 붙은 자리 그대로다. 전에는 화면 끝 여백만큼(34~98px) 틀에 밀려 올라갔다.
const odFolders = n => Array.from({length: 60}, (_, i) => ({source: 'od', item_id: `OD!F${i}`, parent_id: null, name: `가짜 이름 ${i}`, is_folder: i < n, mime: null, size_bytes: null, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null}));
const LONG = {
  '노트 폴더': {tree: '[data-nx-tree]', row: '.nx-pane [data-note-row]', open: (page, n) => notes(page, 'folder', {count: 60, folders: n})},
  '업무 자료 한 칸': {tree: '#libraryFolderNav', row: '#documentList .document-row, #documentList [data-lu-row], #documentList .ft-row', open: page => bootLibrary(page, FOLD.width, {folders: Array.from({length: 30}, (_, i) => libFolder('f' + i, null, {name: `가상 폴더 ${i}`, sort_order: 1024 * (i + 1)})), docs: Array.from({length: 40}, (_, i) => libDoc('d' + i, null)), group: '폴더'})},
  '드라이브 한 칸': {noPlus: true, tree: '#filesRoot [data-fx-tree]', row: '#filesRoot [data-fx-row]', open: async (page, n) => { const {server} = await startFiles(page, FOLD.width); server.items.push(...odFolders(n)); await installViewPrefsServer(page); await page.reload(); await openFiles(page, FOLD.width); }},
};
// 화면이 자리를 잡은 때: 내용이 차기 전에 빈 곳을 채우려고 늘려 둔 높이(gesture-fill.js의 min-height)가 걷혔다 — 이 화면들은 내용이 창보다 길다.
const filled = page => expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.gesture-fill')].filter(e => e.getClientRects().length && e.style.minHeight).length), '늘려 둔 높이가 걷힘').toBe(0);
for (const [name, S] of Object.entries(LONG)) test(`${name} 690: 오른쪽을 맨 끝까지 내려도 왼쪽 나무는 올라가지 않는다`, async ({page}) => {
  await S.open(page, 40); await useRealFrames(page); await page.setViewportSize(FOLD);
  const tree = page.locator(S.tree); await expect(tree).toHaveClass(/kptu-follow-narrow/); await expect(page.locator(S.row).first()).toBeVisible();
  const to = async y => { await page.evaluate(y => scrollTo({top: y, behavior: 'instant'}), y); await settle(page); return tree.evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }); };
  await expect.poll(() => range(page)).toBeGreaterThan(600); await filled(page); await settle(page);
  // 창 높이를 줄인 직후엔 하단바 높이 값이 다시 서는 중일 수 있다 — 칸 아래 끝이 떠 있는 줄 위로 잡힌 뒤부터 본다.
  await expect.poll(async () => { const b = await laidOutBox(tree); return b.y + b.height - await dockTop(page); }).toBeLessThanOrEqual(0); await settle(page);
  const all = await range(page), mid = await to(all - 200);
  for (const gap of [60, 20, 0]) expect(await to(all - gap), `끝에서 ${gap}px`).toEqual(mid);
  expect(await range(page), '화면 길이는 굴리는 동안 그대로').toBe(all);
  // 나무 맨 아래 줄도 떠 있는 줄 위에 보이고, 오른쪽 마지막 줄은 [+] 위에 있다.
  await tree.evaluate(e => { e.scrollTop = e.scrollHeight; }); await settle(page);
  const dock = await dockTop(page), seen = await tree.evaluate(e => { const r = [...e.querySelectorAll('.ft-row,.nx-folder')].filter(x => x.getClientRects().length).at(-1).getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return {bottom: r.bottom, hit: e.contains(at)}; });
  expect(seen.bottom).toBeLessThanOrEqual(dock); expect(seen.hit, '나무 맨 아래 줄이 잘리지 않음').toBe(true);
  const last = await laidOutBox(page.locator(S.row).last()), floor = S.noPlus ? dock : (await laidOutBox(page.locator('#appView button.ds-new:visible').first())).y;
  expect(last.y + last.height).toBeLessThanOrEqual(floor);
  if (S.noPlus) expect(dock - last.y - last.height, '[+]가 없으면 마지막 줄 아래가 더 비지 않는다').toBeLessThanOrEqual(14);
  // 접으면 옮긴 여백이 남지 않고, 펴면 다시 제자리다.
  const moved = () => page.evaluate(() => [...document.querySelectorAll('[data-follow-over],[data-follow-body]')].filter(e => e.getClientRects().length).length);
  await page.setViewportSize({width: 884, height: 770}); await expect.poll(moved, 'PC 틀에서는 표시가 없다').toBe(0);
  await page.setViewportSize(SHUT); await expect.poll(moved, '접은 폰에서는 표시가 없다').toBe(0);
  await page.setViewportSize(FOLD); await expect.poll(moved).toBe(2);
  await expect.poll(async () => { const end = await range(page); return (await to(end))[0]; }).toBe(mid[0]);
});
test('드라이브 한 칸 690: 하단바가 숨은 때(자판)에도 맨 끝에서 왼쪽 나무는 올라가지 않는다', async ({page}) => {
  const S = LONG['드라이브 한 칸']; await S.open(page, 40); await useRealFrames(page); await page.setViewportSize(FOLD);
  const tree = page.locator(S.tree), root = name => page.evaluate(n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  await expect(page.locator(S.row).first()).toBeVisible(); await expect.poll(() => range(page)).toBeGreaterThan(600); await filled(page);
  // 떠 있는 줄이 비운 값 그대로 흉내 낸다(자판이 열리면 하단바·전환 줄 높이가 0).
  await page.evaluate(() => { for (const v of ['--kptu-mobile-tab-height', '--kptu-switch-dock']) document.documentElement.style.setProperty(v, '0px', 'important'); dispatchEvent(new Event('resize')); });
  await settle(page); expect(await root('--kptu-switch-dock')).toBe('0px');
  const at = async gap => { await page.evaluate(g => scrollTo({top: document.documentElement.scrollHeight - innerHeight - g, behavior: 'instant'}), gap); await settle(page); return tree.evaluate(e => Math.round(e.getBoundingClientRect().top)); };
  const mid = await at(200); expect(await at(0)).toBe(mid);
});
