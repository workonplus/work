import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { fingerScroll } from './helpers/finger-scroll.mjs';
import { touchDrag } from './helpers/touch-drag.mjs';
import { start as startFiles, openFiles, setFilesView } from './helpers/files-server.mjs';
import { leftoverDeviceKeys, installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { bootLibrary, libFolder, libDoc } from './helpers/library-folder-server.mjs';
import { plantsServer, garden, PL, HOME } from './helpers/plants-server.mjs';
import { note, U, wardrobeServer, closet, folder } from './helpers/wardrobe-server.mjs';
import { habitViewFixture, farSession, HV_NOW } from './helpers/habit-view-fixture.mjs';
import { repeatServer } from './helpers/repeat-server.mjs';
import { openMind } from './helpers/mind-server.mjs';
import { openOccasions } from './helpers/occasion-server.mjs';
import { installRealFrames, useRealFrames } from './helpers/real-frames.mjs';

// 이슈 #5553(사용자 12/31 "폴드펼침 왼쪽 오른쪽 스크롤 구분 안됨"·"폴드펼침 기능 고장 전수조사") 묶음 B: 파일·업무 자료·생활·아스날.
// 펼친 폴드 = CSS 폭 약 690px, 높이 약 770px, 손가락, 하단바와 전환 줄이 있는 폰 틀. 884·1280만 보던 시험이 놓친 폭이다.
// 서버는 흉내, 이름은 모두 지어낸 것.
test.use({ hasTouch: true, isMobile: true, viewport: { width: 690, height: 770 } });
const FOLD = { width: 690, height: 770 }, TURNED = { width: 770, height: 690 };
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
const docY = page => page.evaluate(() => Math.round(scrollY));
// 하단바와 그 위 전환 줄 중 더 위에 있는 것의 위 끝 — 이 아래는 가려진다.
const dockTop = page => page.evaluate(() => Math.min(...[...document.querySelectorAll('.mobile-tabs,.menu-sub-tabs-dock')].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect().top)));
// 화면 크기를 바꾼 소식은 다음 그림에서 칸에 닿으므로 자리가 잡힐 때까지 본다.
const aboveDock = (page, loc) => expect.poll(async () => { const b = await loc.boundingBox(); return b.y + b.height - await dockTop(page); }, '칸 아래 끝이 전환 줄 위').toBeLessThanOrEqual(0);
const top = loc => loc.evaluate(e => Math.round(e.scrollTop));
const push = async (page, x, y, dy = 260) => { await fingerScroll(page, { x, y, dy }); await settle(page); };
const middle = async loc => { const b = await loc.boundingBox(); return b.x + b.width / 2; };

async function library(page, folderCount, width = 690) {
  const folders = Array.from({ length: folderCount }, (_, i) => libFolder('f' + i, null, { name: `가상 폴더 ${i}`, sort_order: 1024 * (i + 1) }));
  const r = await bootLibrary(page, width, { folders, docs: Array.from({ length: 40 }, (_, i) => libDoc('d' + i, null)), group: '폴더' });
  await page.setViewportSize({ width, height: 770 });
  await expect(page.locator('#libraryFolderNav [data-lu-nav]').first()).toBeVisible();
  await settle(page);
  return r;
}

for (const width of [690, 884]) test(`업무 자료 한 칸 ${width}: 왼쪽 나무를 밀면 나무만, 오른쪽을 밀면 목록만 움직인다 · 나무 맨 아래 줄이 가리지 않는다`, async ({ page }) => {
  const { errors } = await library(page, 40, width);
  const nav = page.locator('#libraryFolderNav'), left = await middle(nav), right = await middle(page.locator('#documentList'));
  await push(page, left, 560);
  expect(await top(nav), '왼쪽 나무가 굴러감').toBeGreaterThan(150);
  expect(await docY(page), '오른쪽(화면)은 그대로').toBe(0);
  await nav.evaluate(e => { e.scrollTop = e.scrollHeight; }); await settle(page);
  const last = await nav.locator('.ft-row').last().boundingBox(), dock = width <= 760 ? await dockTop(page) : 770;
  expect(last.y + last.height, '맨 아래 줄이 하단바·전환 줄 위').toBeLessThanOrEqual(dock);
  await push(page, left, 560);
  expect(await docY(page), '나무 끝에 닿아도 화면은 그대로').toBe(0);
  await nav.evaluate(e => { e.scrollTop = 200; }); await settle(page);
  await push(page, right, 560);
  expect(await docY(page), '오른쪽을 밀면 목록이 움직임').toBeGreaterThan(150);
  expect(await top(nav), '나무는 제자리').toBe(200);
  await expect(nav).toBeInViewport({ ratio: 0.9 });
  expect(errors).toEqual([]);
});

test('업무 자료 한 칸 690: 짧은 나무 아래 빈 곳을 밀어도 오른쪽 목록은 그대로', async ({ page }) => {
  const { errors } = await library(page, 2);
  const nav = page.locator('#libraryFolderNav');
  await push(page, await middle(nav), 600);
  expect(await docY(page)).toBe(0);
  expect(errors).toEqual([]);
});

const fakeFolders = n => Array.from({ length: n }, (_, i) => ({ source: 'od', item_id: `OD!F${i}`, parent_id: null, name: `가짜 폴더 ${String(i).padStart(2, '0')}`, is_folder: true,
  mime: null, size_bytes: null, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null }));
async function files(page, width, { two = false } = {}) {
  const r = await startFiles(page, width);
  r.server.items.push(...fakeFolders(60));
  await installViewPrefsServer(page);
  await page.reload();
  await openFiles(page, width, { two });
  if (two && await page.locator('[data-fx-view]').getAttribute('data-fx-view') !== 'two') await page.locator('[data-fx-view]').click();
  await page.setViewportSize({ width, height: 770 });
  await expect(page.locator('#filesRoot [data-fx-row="od:OD!F59"]').first()).toBeAttached();
  await settle(page);
  return r;
}
const fxTree = page => page.locator('#filesRoot [data-fx-tree]');

test('드라이브 한 칸 690: 나무 칸은 전환 줄 위에서 끝나 맨 아래 줄까지 보인다', async ({ page }) => {
  const { errors } = await files(page, 690);
  await aboveDock(page, fxTree(page));
  await push(page, await middle(fxTree(page)), 560);
  expect(await top(fxTree(page))).toBeGreaterThan(150);
  expect(await docY(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('드라이브 두 칸 690: 짧은 칸의 빈 곳을 밀어도 옆 칸·화면은 그대로, 칸은 전환 줄 위에서 끝난다', async ({ page }) => {
  const { errors } = await files(page, 690, { two: true });
  const [L, R] = [0, 1].map(i => page.locator(`#filesRoot [data-fx-pane-i="${i}"]`));
  await expect(R).toBeVisible();
  for (const pane of [L, R]) await aboveDock(page, pane);
  await push(page, await middle(R), 600);
  expect(await docY(page), '짧은 오른쪽 칸 빈 곳').toBe(0);
  expect(await top(L)).toBe(0);
  await push(page, await middle(L), 600);
  expect(await top(L), '긴 왼쪽 칸은 자기만').toBeGreaterThan(150);
  expect(await docY(page)).toBe(0);
  expect(errors).toEqual([]);
});

for (const width of [690, 884]) test(`드라이브 ${width}: 폴더를 옮겨 다닌 뒤 뒤로가기는 직전 폴더, 앞으로 가기도 같은 길`, async ({ page }) => {
  const { errors } = await files(page, width);
  const now = page.locator('#filesRoot [data-fx-crumb] .fx-crumb-now'), go = id => fxTree(page).locator(`[data-fx-go][data-fx-id="${id}"]`).first().click();
  const first = await now.textContent();
  await go('OD!1'); await expect(now).toHaveText('가짜 문서함');
  await go('OD!2'); await expect(now).toHaveText('가짜 사진함');
  await page.goBack(); await expect(now).toHaveText('가짜 문서함');
  await page.goBack(); await expect(now).toHaveText(first);
  await expect(page.locator('#filesView')).toBeVisible();
  await page.goForward(); await expect(now).toHaveText('가짜 문서함');
  await page.goBack(); await expect(now).toHaveText(first);
  await page.goBack(); await expect(page.locator('#filesView')).toBeHidden();
  expect(errors).toEqual([]);
});

test('드라이브 690: 꾹 눌러 하나를 고른 뒤 다른 줄을 누르면 함께 골라진다(열리지 않음), 뒤로가기 한 번이면 모두 풀린다', async ({ page }) => {
  const { errors } = await files(page, 690);
  const list = page.locator('#filesRoot [data-fx-pane-i="0"]'), picked = list.locator('[data-fx-row].fx-picked'), row = id => list.locator(`[data-fx-row="od:${id}"]`);
  await fxTree(page).locator('[data-fx-go][data-fx-id="OD!1"]').first().tap();
  await expect(row('OD!11')).toBeVisible();
  await touchDrag(page, row('OD!11'));
  await expect(picked).toHaveCount(1);
  await row('OD!12').tap(); await row('OD!10').tap();
  await expect(picked).toHaveCount(3);
  await row('OD!12').tap();
  await expect(picked).toHaveCount(2);
  expect(page.context().pages()).toHaveLength(1);
  await page.goBack();
  await expect(picked).toHaveCount(0);
  await expect(row('OD!11')).toBeVisible();
  expect(errors).toEqual([]);
});

const LIFE = {
  plants: { id: 320, name: '식물', open: async page => { const srv = plantsServer(page, { folders: garden(), notes: Array.from({ length: 30 }, (_, i) => note(U(300 + i), `가상 식물 ${i + 1}`, U(1), { props: { [PL.no]: `P-${i + 1}`, [PL.place]: HOME } })), rows: [] }); await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install }); } },
  wardrobe: { id: 420, name: '옷장', open: async page => { const srv = wardrobeServer(page, { folders: closet(), notes: Array.from({ length: 30 }, (_, i) => note(U(400 + i), `가상 옷 ${i + 1}`, U(2))) }); await openHome(page, { menuLayout: null, query: '?view=wardrobe&cloth=all', beforeLoad: srv.install }); } },
};
// 2027-01-01 사용자 결정(docs/design/approved/fold-690-life-two.md): 식물·옷장·아스날도 펼친 폴드에서 하나를 열면 왼쪽에 목록이 남는다. 열기 전에는 목록이 화면을 다 쓴다.
const SHUT = { width: 412, height: 860 };
const TWO = {
  ...Object.fromEntries(Object.entries(LIFE).map(([view, { id, name, open }]) => [view, { name, split: view, open, plus: true, list: `#${view}View [data-lw-list]`, detail: `#${view}View [data-lw-detail]`, back: `#${view}View [data-lw-back]`,
    row: n => `#${view}View [data-lw-open="${U(id - 20 + n)}"]`, shown: `#${view}View [data-lw-title]`, which: page => page.locator(`#${view}View [data-lw-detail]`).getAttribute('data-lw-id'), idOf: n => U(id - 20 + n) }])),
  arsenal: { name: '아스날', split: 'arsenal', open: page => openHome(page, { now: '2026-10-06T01:00:00Z', query: '?view=arsenal' }), list: '#arsenalRoot [data-ars-list]', detail: '#arsenalRoot [data-ars-detail]', back: '#arsenalRoot [data-ars-back]',
    row: n => `#arsenalRoot [data-ars-row] >> nth=${n}`, shown: '#arsenalRoot [data-ars-review]', which: page => page.locator('#arsenalRoot [data-ars-review]').getAttribute('data-ars-review') },
};
const entry = page => page.evaluate(() => navigation.currentEntry.index), roll = page => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
for (const [view, S] of Object.entries(TWO)) test.describe(`${S.name} 펼친 폴드 두 칸`, () => {
  const at = page => ({ list: page.locator(S.list), detail: page.locator(S.detail), find: page.locator(`[placeholder="${S.name}에서 찾기"]:visible`) });
  async function start(page) {
    await installRealFrames(page); await S.open(page);
    await expect(page.locator(S.row(0))).toBeVisible(); await useRealFrames(page); await page.setViewportSize(FOLD); await settle(page);
  }

  test('열기 전에는 목록이 화면을 다 쓰고, 열면 왼쪽 목록 | 오른쪽 연 것, 뒤로 한 번이 보던 자리의 목록', async ({ page }) => {
    await start(page);
    const { list, detail, find } = at(page);
    await expect(detail).toBeHidden(); await expect(page.locator('#appView .split-resize-handle:visible')).toHaveCount(0);
    expect(await wide(list)).toBeGreaterThan(640);
    await page.locator(S.row(20)).evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await settle(page);
    const from = await docY(page), was = await entry(page); expect(from).toBeGreaterThan(100);
    await page.locator(S.row(20)).tap();
    await expect(page.locator(S.shown)).toBeVisible(); await expect(list).toBeVisible();
    await expect.poll(() => wide(list)).toBe(256); expect(await wide(detail)).toBeGreaterThanOrEqual(390);
    const [l, d] = [await list.boundingBox(), await detail.boundingBox()]; expect(d.x).toBeGreaterThanOrEqual(l.x + l.width); expect(Math.abs(d.y - l.y)).toBeLessThanOrEqual(1);
    await expect(page.locator(S.row(20)), '연 것이 목록 칸 안에 보인다').toBeInViewport({ ratio: .9 });
    await expect(find).toHaveCount(1);
    for (const pane of [list, detail]) expect(await pane.evaluate(e => e.scrollWidth - e.clientWidth), '칸이 좌우로 밀리지 않는다').toBe(0);
    if (S.plus) {
      expect(await list.locator('.lw-grid').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(2);
      const plus = await page.locator('#appView button.ds-new:visible').boundingBox(); expect(plus.x).toBeGreaterThan(l.x + l.width / 2); expect(plus.x + plus.width).toBeLessThanOrEqual(l.x + l.width); expect(plus.y + plus.height).toBeLessThanOrEqual(await dockTop(page));
      await list.evaluate(e => { e.scrollTop = e.scrollHeight; }); await settle(page);
      const last = await list.locator('[data-lw-card]').last().boundingBox(); expect(last.y + last.height, '마지막 카드는 [+] 위').toBeLessThanOrEqual(plus.y);
    }
    // 다른 것을 바로 눌러도 뒤로 한 번이 목록이다.
    const now = await S.which(page); await page.locator(S.row(18)).tap(); await expect.poll(() => S.which(page)).not.toBe(now);
    await page.goBack();
    await expect(detail).toBeHidden(); await expect.poll(() => wide(list)).toBeGreaterThan(640);
    await expect.poll(() => entry(page)).toBe(was); await expect.poll(async () => Math.abs(await docY(page) - from)).toBeLessThanOrEqual(2);
    if (view === 'arsenal') { // 앞으로 가면 마지막에 본 경기가 다시 열린다
      const last = await page.locator(S.row(18)).getAttribute('data-ars-row');
      await page.goForward(); await expect(page.locator(S.shown)).toHaveAttribute('data-ars-review', last); await page.goBack(); await expect(detail).toBeHidden();
    }
    // ‹ 목록도 같은 일이고 헛도는 뒤로가기를 남기지 않는다.
    await page.locator(S.row(20)).tap(); await expect(page.locator(S.shown)).toBeVisible();
    await page.locator(S.back).tap(); await expect(detail).toBeHidden(); await expect.poll(() => entry(page)).toBe(was);
  });

  test('두 칸은 따로 굴러가고 화면은 굴러가지 않으며 하단바·전환 줄에 가리지 않는다', async ({ page }) => {
    await start(page); const { list, detail } = at(page);
    await page.locator(S.row(1)).tap(); await expect(page.locator(S.shown)).toBeVisible();
    await detail.evaluate(e => { const f = document.createElement('div'); f.style.height = '1500px'; e.append(f); }); await settle(page);
    await expect.poll(() => roll(page), '화면이 더 굴러갈 몫').toBeLessThanOrEqual(0);
    for (const pane of [list, detail]) await aboveDock(page, pane);
    const before = await top(list);
    await push(page, await middle(list), 560); expect(await top(list)).toBeGreaterThan(before + 100); expect(await top(detail)).toBe(0); expect(await docY(page)).toBe(0);
    const mine = await top(list);
    await push(page, await middle(detail), 560); expect(await top(detail)).toBeGreaterThan(100); expect(await top(list)).toBe(mine); expect(await docY(page)).toBe(0);
  });

  test('접으면 보던 것이 한 칸으로 이어지고, 펴면 다시 두 칸 · 돌린 화면(770)에서도 그대로', async ({ page }) => {
    await start(page); const { list, detail, find } = at(page);
    const was = await entry(page);
    await page.locator(S.row(3)).tap(); await expect(page.locator(S.shown)).toBeVisible(); const id = await S.which(page);
    const title = page.locator(`#${view}View [data-lw-title]`); if (S.plus) await title.fill('쓰다 만 이름');
    await page.setViewportSize(SHUT);
    await expect(list).toBeHidden(); await expect(detail).toBeVisible(); await expect(find).toHaveCount(0); expect(await S.which(page)).toBe(id);
    await expect(page.locator('#appView .kptu-follow-pane:visible')).toHaveCount(0);
    if (S.plus) await expect(title).toHaveValue('쓰다 만 이름');
    await page.setViewportSize(FOLD);
    await expect(list).toBeVisible(); await expect(detail).toBeVisible(); await expect(find).toHaveCount(1); await expect.poll(() => roll(page)).toBeLessThanOrEqual(0); await expect(page.locator(S.row(3))).toBeInViewport({ ratio: .9 });
    if (S.plus) await expect(title).toHaveValue('쓰다 만 이름');
    await page.setViewportSize(TURNED); await expect(list).toBeVisible(); expect(await S.which(page)).toBe(id);
    await page.setViewportSize(FOLD); await expect(list).toBeVisible(); await expect(detail).toBeVisible(); expect(await S.which(page)).toBe(id);
    await page.setViewportSize(SHUT); await expect(list).toBeHidden();
    await page.goBack(); await expect(list).toBeVisible(); await expect(detail).toBeHidden(); await expect.poll(() => entry(page)).toBe(was);
    await expect(page.locator(`#${view}View`)).toBeVisible();
  });

  // 아스날은 폭이 바뀌면 리뷰를 다시 그려 지어낸 줄이 남지 않는다 — 아래 '아스날 690' 시험이 진짜 글로 본다.
  if (S.plus) test('오른쪽을 내려 읽다 접었다 펴도 읽던 줄이 같은 높이에 있다', async ({ page }) => {
    await start(page); const { detail } = at(page);
    await page.locator(S.row(1)).tap(); await expect(page.locator(S.shown)).toBeVisible();
    await detail.evaluate(e => { for (let i = 0; i < 60; i++) { const p = document.createElement('p'); p.dataset.line = i; p.textContent = `가상 줄 ${i}번 이야기`; e.append(p); } });
    await page.evaluate(() => { window.__ends = 0; document.addEventListener('scrollend', () => { window.__ends++; }, true); });
    await detail.evaluate(e => { e.scrollTop = e.querySelector('[data-line="25"]').offsetTop - 100; }); await expect.poll(() => page.evaluate(() => window.__ends)).toBeGreaterThan(0); await settle(page);
    const line = n => detail.evaluate((e, n) => Math.round(e.querySelector(`[data-line="${n}"]`).getBoundingClientRect().top), n);
    const n = await detail.evaluate(e => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll('[data-line]')].find(p => p.getBoundingClientRect().bottom > r.top + r.height * .25).dataset.line; });
    const was = await line(n);
    for (const to of [SHUT, FOLD]) { await page.setViewportSize(to); await settle(page); await expect.poll(async () => Math.abs(await line(n) - was), `${to.width}`).toBeLessThanOrEqual(60); } // 4분의 1 높이는 화면 높이마다 조금 다르다
  });

  test('서버에 적힌 폭으로 열리고, 경계를 끌면 바뀌어 서버에만 기억하며, 두 번 누르면 기본', async ({ page }) => {
    const prefs = await installViewPrefsServer(page, { split_ratio: { [S.split]: .45 } }); await start(page); const { list } = at(page);
    await page.locator(S.row(1)).tap(); await expect(page.locator(S.shown)).toBeVisible();
    const handle = page.locator(`#${view}View .split-resize-handle`); await expect(handle).toBeVisible(); await expect.poll(async () => Math.abs(await wide(list) - 295)).toBeLessThanOrEqual(1); const mine = await wide(list);
    const grip = async () => { const h = await handle.boundingBox(); return { x: h.x + h.width / 2, y: h.y + 200 }; };
    const from = await grip(); await touchDrag(page, from, { x: from.x + 50, y: from.y });
    await expect.poll(async () => Math.abs(await wide(list) - mine - 50)).toBeLessThanOrEqual(4);
    await expect.poll(() => prefs.value?.split_ratio?.[S.split] > .5).toBe(true); expect(await leftoverDeviceKeys(page)).toEqual([]);
    if (S.plus) await expect.poll(async () => { const l = await list.boundingBox(), p = await page.locator('#appView button.ds-new:visible').boundingBox(); return Math.round(l.x + l.width - p.x - p.width); }, '[+]도 따라온다').toBe(6);
    const p = await grip(); await page.touchscreen.tap(p.x, p.y); await page.touchscreen.tap(p.x, p.y);
    await expect.poll(() => wide(list)).toBe(256); await expect.poll(() => prefs.value?.split_ratio?.[S.split] ?? null, '기본이면 적어 두지 않는다').toBeNull();
  });
});

test('아스날 690: 리뷰를 보며 목록을 거르거나 찾아도 읽던 리뷰는 그대로 · 진짜 리뷰 글도 접으면 읽던 줄이 보인다', async ({ page }) => {
  await installRealFrames(page); await TWO.arsenal.open(page); await useRealFrames(page); await page.setViewportSize(FOLD);
  const row = page.locator('#arsenalRoot [data-ars-row]'), review = page.locator('#arsenalRoot [data-ars-review]'), detail = page.locator('#arsenalRoot [data-ars-detail]');
  await row.nth(3).tap(); const id = await review.getAttribute('data-ars-review'), all = await row.count();
  await page.locator('[placeholder="아스날에서 찾기"]:visible').fill('없는 팀 이름'); await expect(row).toHaveCount(0); await expect(review).toHaveAttribute('data-ars-review', id);
  await page.locator('[placeholder="아스날에서 찾기"]:visible').fill(''); await expect(row).toHaveCount(all); await expect(review).toHaveAttribute('data-ars-review', id);
  await page.evaluate(() => { window.__ends = 0; document.addEventListener('scrollend', () => { window.__ends++; }, true); });
  const line = review.locator('.ars-sec li').nth(5);
  await line.evaluate(e => { const d = e.closest('[data-ars-detail]'); d.scrollTop += e.getBoundingClientRect().top - d.getBoundingClientRect().top - d.clientHeight * .25; }); await expect.poll(() => page.evaluate(() => window.__ends)).toBeGreaterThan(0); await settle(page);
  expect(await top(detail)).toBeGreaterThan(100);
  await page.setViewportSize(SHUT); await settle(page); await expect(line).toBeInViewport();
  await page.setViewportSize(FOLD); await settle(page); await expect(line).toBeInViewport();
});

test('아스날 690: 두 칸의 왼쪽 목록은 줄을 바꿔 상대 이름까지 보인다', async ({ page }) => {
  await TWO.arsenal.open(page); await page.setViewportSize(FOLD); await page.locator(TWO.arsenal.row(3)).tap(); await expect(page.locator(TWO.arsenal.shown)).toBeVisible();
  const cut = await page.locator('#arsenalRoot .ars-row-title').evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth || getComputedStyle(e).whiteSpace === 'nowrap').length);
  expect(cut, '잘린 제목').toBe(0);
});

const COATS = (id, t, f) => note(U(id), t, U(f), { metadata: { folder_id: U(f), wardrobe: {} } });
for (const width of [690, 884, 1280]) test(`옷장 코디 ${width}: 내 코디를 열어 왼쪽 칸이 좁으면 오늘 코디는 한 벌씩, 이름과 까닭이 읽히고 [코디로 저장]도 칸 안 · 닫으면 세 벌 나란히`, async ({ page }) => {
  await page.setViewportSize({ width, height: 860 });
  const srv = wardrobeServer(page, { folders: [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))], notes: [...Array.from({ length: 20 }, (_, i) => COATS(120 + i, `가상 옷 ${i}`, [2, 3, 6, 7][i % 4])), note(U(201), '가을 출근', U(4), { metadata: { folder_id: U(4), wardrobe: { outfit: [{ note_id: U(121), layer: 'bottom', order: 0, dx: 0, dy: 0, hidden: false, tuck: false }] } } })] });
  await openHome(page, { menuLayout: null, query: '?view=wardrobe', beforeLoad: srv.install });
  const v = page.locator('#wardrobeView'), list = v.locator('[data-lw-list]'), looks = v.locator('[data-lo-look]');
  await expect(looks).toHaveCount(3);
  const share = () => v.locator('[data-lo-rail]').evaluate(r => r.children[0].offsetWidth / r.clientWidth);
  await expect.poll(share).toBeLessThan(.4);
  await v.locator(`[data-lw-open="${U(201)}"]`).tap(); await expect(v.locator('[data-lw-title]')).toBeVisible();
  if (width === 1280) expect(await share(), '넓은 칸은 전처럼 셋').toBeLessThan(.4);
  else {
    await expect.poll(share).toBeGreaterThan(.9);
    const seen = await looks.first().evaluate(e => ({ names: [...e.querySelectorAll('.lo-look-name .lw-t, .lo-look-name > span')].filter(x => x.scrollWidth > x.clientWidth + 1).length, why: e.querySelector('.lo-why').clientWidth }));
    expect(seen.names, '잘린 이름').toBe(0); expect(seen.why).toBeGreaterThan(90);
    const l = await list.boundingBox(), save = await v.locator('[data-lo-save]').boundingBox(); expect(save.x + save.width).toBeLessThanOrEqual(l.x + l.width);
  }
  await v.locator('[data-lw-back]').tap(); await expect.poll(share).toBeLessThan(.4);
});

test('옷장 [옷] 690: 좁은 왼쪽 칸에서도 보기 단추·[자세히]·⋯가 한 줄', async ({ page }) => {
  await LIFE.wardrobe.open(page); await page.locator(TWO.wardrobe.row(1)).tap(); await expect(page.locator(TWO.wardrobe.shown)).toBeVisible();
  const mids = await page.locator('#wardrobeView .lw-list .lw-head').first().locator('.lw-tabs, [data-lw-look], [data-lw-screen]').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }));
  expect(mids).toHaveLength(3); expect(Math.max(...mids) - Math.min(...mids)).toBeLessThanOrEqual(1);
});

test('습관 690: 식사 카드의 숫자(1,240/1,850)가 잘리지 않는다', async ({ page }) => {
  const srv = repeatServer(page, habitViewFixture());
  await openHome(page, { menuLayout: null, query: '?view=habits', now: HV_NOW, beforeLoad: async () => { await srv.install(); await farSession(page); } });
  const nums = page.locator('.hv-td-v');
  await expect(nums.first()).toBeVisible();
  expect(await nums.evaluateAll(els => els.map(e => e.scrollWidth - e.clientWidth))).toEqual(await nums.evaluateAll(els => els.map(() => 0)));
});

// 요청 5553번: 읽는 폭(640px)이 펼친 폴드에도 걸려 오른쪽만 넓게 비었다. PC 틀(761px~)은 전처럼 640px.
for (const [name, open, sel] of [['휴식', openMind, '.mind-page'], ['경조사', openOccasions, '.occ-home']]) test(`${name}: 펼친 폴드(600·690·760)에서 왼쪽·오른쪽 여백이 같고, PC 틀(884)은 그대로 640`, async ({ page }) => {
  await open(page, { width: 690, height: 770 });
  const box = page.locator(sel); await expect(box).toBeVisible();
  for (const width of [690, 600, 760]) {
    await page.setViewportSize({ width, height: 770 }); await settle(page);
    const [left, right] = await box.evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(document.documentElement.clientWidth - r.right)]; });
    expect(right, `${width} 왼쪽 ${left} · 오른쪽 ${right}`).toBe(left);
  }
  await page.setViewportSize({ width: 884, height: 770 }); await settle(page);
  expect(await box.evaluate(e => Math.round(e.getBoundingClientRect().width))).toBe(640);
});

const wide = loc => loc.evaluate(e => Math.round(e.getBoundingClientRect().width));
test('업무 자료 한 칸: 폴더 나무 처음 폭은 690에서 236(600·760에서도 목록이 300 넘게 남음), PC는 그대로 · 끌어 둔 폭은 지킨다', async ({ page }) => {
  await library(page, 12);
  const nav = page.locator('#libraryFolderNav'), list = page.locator('#documentList');
  for (const width of [690, 600, 760]) {
    await page.setViewportSize({ width, height: 770 }); await settle(page);
    await expect.poll(() => wide(nav), `${width}`).toBe(236);
    expect(await wide(list), `${width} 목록`).toBeGreaterThan(300);
  }
  await page.setViewportSize({ width: 884, height: 770 });
  await expect.poll(() => wide(nav), '884는 전처럼 4분의 1').toBeLessThan(200);
  await page.setViewportSize(FOLD); await expect.poll(() => wide(nav)).toBe(236);
  const handle = page.locator('#libraryListCard > .split-resize-handle'), h = await handle.boundingBox(), from = { x: h.x + h.width / 2, y: h.y + 60 };
  await touchDrag(page, from, { x: from.x - 50, y: from.y });
  await expect.poll(async () => Math.abs(await wide(nav) - 186)).toBeLessThanOrEqual(4);
  const mine = await wide(nav);
  await page.setViewportSize({ width: 684, height: 770 }); await settle(page); await page.setViewportSize(FOLD); await settle(page);
  expect(await wide(nav), '끌어 둔 폭 그대로').toBe(mine);
});

test('드라이브 두 칸 690: 두 목록 사이를 끌어 폭을 바꾸고, 서버에만 기억하며, 나무 폭은 그대로, 두 번 톡이면 반반', async ({ page }) => {
  const { errors } = await startFiles(page, 690);
  const prefs = await installViewPrefsServer(page, { split_ratio: { files: .3 } });
  await page.reload(); await openFiles(page, 690, { two: true }); await page.setViewportSize(FOLD);
  const pane = i => page.locator(`#filesRoot [data-fx-pane-i="${i}"]`), handle = page.locator('#filesRoot [data-fx-main] > .split-resize-handle');
  await setFilesView(page, 'two');
  await expect(pane(1)).toBeVisible(); await expect(handle).toBeVisible(); await settle(page);
  const half = await wide(pane(0)); expect(Math.abs(half - await wide(pane(1)))).toBeLessThanOrEqual(1);
  const at = async () => { const h = await handle.boundingBox(); return { x: h.x + h.width / 2, y: h.y + 200 }; };
  const from = await at(); await touchDrag(page, from, { x: from.x + 90, y: from.y });
  await expect.poll(async () => Math.abs(await wide(pane(0)) - half - 90)).toBeLessThanOrEqual(4);
  expect(await page.evaluate(() => window.KPTURouter.current)).toBe('files');
  // 서버의 수 하나에 나무 몫 30%와 왼쪽 목록 몫이 함께 있다.
  await expect.poll(() => Math.floor(Math.round((prefs.value?.split_ratio?.files || 0) * 1e6) / 1000)).toBe(300);
  await expect.poll(() => Math.round(prefs.value.split_ratio.files * 1e6) % 1000).toBeGreaterThan(600);
  const mine = await wide(pane(0));
  expect(await leftoverDeviceKeys(page)).toEqual([]);
  await page.reload(); await openFiles(page, 690, { two: true });
  await expect(pane(1)).toBeVisible(); await expect.poll(async () => Math.abs(await wide(pane(0)) - mine), '다시 열어도 그 폭').toBeLessThanOrEqual(1);
  const p = await at(); await page.touchscreen.tap(p.x, p.y); await page.touchscreen.tap(p.x, p.y);
  await expect.poll(() => wide(pane(0))).toBe(half);
  await expect.poll(() => prefs.value.split_ratio.files).toBe(.3);
  expect(errors).toEqual([]);
});
